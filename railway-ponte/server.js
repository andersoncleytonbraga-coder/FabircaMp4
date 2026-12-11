// server.js — Ponte FabircaMp4 -> Railway -> ok.ru.
// Regras da ponte (não mudam sem o Clayton aprovar):
// 1. Recebe 1 vídeo por vez (o celular manda um, espera o link, manda o próximo).
//    O servidor também trava com uma fila interna: mesmo que cheguem 2 juntos,
//    só 1 sobe para o ok.ru de cada vez (para não parecer robô).
// 2. Devolve o link do ok.ru e APAGA o arquivo temporário na hora, sempre
//    (mesmo quando o envio falha). O disco do Railway é pequeno e temporário.
// 3. Nunca guarda senha, token ou cookie no código nem no GitHub — só lê
//    variáveis de ambiente (ver okru.js e .env.example).
// 4. Falha num episódio NÃO quebra o lote: devolve erro só daquele, e o
//    celular continua com o próximo.
// 5. Não toca no Painelrobo nem no Google Drive. Só recebe, sobe, devolve, apaga.
//
// Endpoints:
//   GET  /health    -> { ok, modo, configurado, auth } (sem nenhum segredo)
//   POST /upload    -> multipart (campo "video" + titulo, temporada, episodio,
//                      ordem, lote). Devolve { ok, url } ou { ok:false, erro }.
//                      Espera a sua vez na fila e só então responde.
//   GET  /progress  -> lista dos episódios deste lote, na ordem, com status.
//   GET  /lista     -> texto pronto "1. Título — Episódio N — link" para colar
//                      no Painelrobo (mesma função usada pelo celular).
"use strict";

const crypto = require("node:crypto");
const express = require("express");
const fs = require("node:fs");
const multer = require("multer");
const os = require("node:os");
const path = require("node:path");

const { lerConfig, configuradoParaModo, uploadParaOkru } = require("./okru");
const { montarListaPainel } = require("./okru-lote"); // cópia dentro de railway-ponte: o Railway só publica esta pasta, o arquivo da raiz não vai junto

const TMP_DIR = path.join(os.tmpdir(), "ponte-okru");
fs.mkdirSync(TMP_DIR, { recursive: true });
// Limpa restos de uma execução anterior (o Railway pode reiniciar o container).
for (const resto of fs.readdirSync(TMP_DIR)) {
  try { fs.unlinkSync(path.join(TMP_DIR, resto)); } catch { /* ignora */ }
}

function criarApp(cfg) {
  const app = express();
  app.use(express.json());

  // O celular e o Railway podem estar em origens diferentes — libera CORS
  // simples (a proteção real é o PONTE_TOKEN, quando configurado).
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Ponte-Token");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  const jobs = []; // progresso do lote atual (some se o Railway reiniciar)

  function exigirToken(req, res, next) {
    if (!cfg.ponteToken) return next(); // sem PONTE_TOKEN, aberto (só para teste local)
    if (req.get("X-Ponte-Token") === cfg.ponteToken) return next();
    return res.status(401).json({ ok: false, erro: "Não autorizado (X-Ponte-Token inválido ou ausente)." });
  }

  const upload = multer({
    storage: multer.diskStorage({
      destination: TMP_DIR,
      filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomUUID()}`),
    }),
    limits: { fileSize: cfg.maxUploadMB * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
      const okExt = /\.(mp4|mkv|webm|mov|avi|m4v)$/i.test(file.originalname || "");
      const okMime = /^(video\/|application\/octet-stream)/.test(file.mimetype || "");
      cb(okExt || okMime ? null : new Error("Arquivo não parece vídeo (.mp4, .mkv, .webm, .mov, .avi, .m4v)."), okExt || okMime);
    },
  });

  // Fila interna: uma promessa encadeada — 1 upload por vez, sempre.
  let fila = Promise.resolve();
  function entrarNaFila(trabalho) {
    const vez = fila.then(trabalho, trabalho);
    fila = vez.catch(() => {}); // a fila continua mesmo se um falhar
    return vez;
  }

  app.get("/health", (req, res) => {
    res.json({
      ok: true,
      servico: "ponte-okru",
      versao: "0.1.0",
      modo: cfg.modo,
      configurado: configuradoParaModo(cfg),
      auth: Boolean(cfg.ponteToken),
      aviso:
        cfg.modo === "oficial"
          ? "Caminho A (oficial). O método exato de upload de vídeo ainda precisa ser confirmado na documentação do aplicativo (ver README)."
          : cfg.modo === "fake"
            ? "Modo FAKE — só para testes, não sobe nada para o ok.ru."
            : "OKRU_MODE não configurado — o envio vai falhar até configurar (ver README).",
    });
  });

  app.post("/upload", exigirToken, upload.single("video"), async (req, res) => {
    if (!req.file) return res.status(400).json({ ok: false, erro: "Nenhum vídeo recebido (campo \"video\")." });
    const job = {
      id: crypto.randomUUID(),
      ordem: Number(req.body.ordem ?? jobs.length + 1),
      lote: String(req.body.lote || ""),
      titulo: String(req.body.titulo || req.file.originalname || "Sem título"),
      temporada: req.body.temporada === undefined || req.body.temporada === "" ? null : Number(req.body.temporada),
      episodio: req.body.episodio === undefined || req.body.episodio === "" ? null : Number(req.body.episodio),
      nomeArquivo: req.file.originalname,
      tamanhoMB: +(req.file.size / 1024 / 1024).toFixed(1),
      status: "na-fila",
      url: null,
      erro: null,
      arquivoApagado: false,
    };
    jobs.push(job);
    jobs.sort((a, b) => a.ordem - b.ordem);

    try {
      const resultado = await entrarNaFila(async () => {
        job.status = "enviando";
        try {
          const url = await uploadParaOkru(
            { caminho: req.file.path, nome: req.file.originalname, titulo: job.titulo, tamanho: req.file.size },
            cfg
          );
          job.status = "pronto";
          job.url = url;
          return { ok: true, url, job: { id: job.id, ordem: job.ordem, titulo: job.titulo, status: job.status } };
        } catch (e) {
          job.status = "erro";
          job.erro = e.message;
          return { ok: false, erro: e.message, job: { id: job.id, ordem: job.ordem, titulo: job.titulo, status: job.status } };
        } finally {
          // Apaga o arquivo temporário SEMPRE — deu certo ou não. Disco pequeno.
          try { await fs.promises.unlink(req.file.path); job.arquivoApagado = true; }
          catch { job.arquivoApagado = false; }
        }
      });
      return res.status(resultado.ok ? 200 : 502).json(resultado);
    } catch (e) {
      try { await fs.promises.unlink(req.file.path); job.arquivoApagado = true; } catch { /* já apagado */ }
      return res.status(500).json({ ok: false, erro: `Falha interna da ponte: ${e.message}` });
    }
  });

  app.get("/progress", exigirToken, (req, res) => {
    res.json({ ok: true, lote: jobs[0]?.lote || "", total: jobs.length, jobs });
  });

  app.get("/lista", exigirToken, (req, res) => {
    const prontos = jobs.filter((j) => j.url);
    res.type("text/plain; charset=utf-8").send(montarListaPainel(prontos, jobs[0]?.lote || ""));
  });

  // Erros do multer (arquivo grande demais etc.) viram JSON claro, não HTML.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ ok: false, erro: `Vídeo maior que o limite (${cfg.maxUploadMB} MB). Divida o lote ou aumente MAX_UPLOAD_MB — lembrando que o disco do Railway é pequeno.` });
    }
    return res.status(400).json({ ok: false, erro: err ? err.message : "Requisição inválida." });
  });

  return app;
}

if (require.main === module) {
  const cfg = lerConfig(process.env); // trava se houver senha no ambiente
  const app = criarApp(cfg);
  const porta = Number(process.env.PORT || 3000);
  app.listen(porta, () => {
    console.log(`[ponte-okru] ouvindo na porta ${porta} | modo=${cfg.modo} | configurado=${configuradoParaModo(cfg)} | auth=${Boolean(cfg.ponteToken)}`);
  });
}

module.exports = { criarApp };
