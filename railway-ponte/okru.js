// okru.js — Adaptador de envio para o ok.ru.
// Caminho A (oficial, preferido): API REST do ok.ru (api.ok.ru) com aplicativo
// registrado. Caminho B (sessão logada): NÃO implementado de propósito —
// documentado abaixo e no README. Senha NUNCA é aceita, em nenhum caminho.
//
// O que foi verificado na documentação pública do ok.ru:
// - A API oficial exige aplicativo registrado (apiok.ru -> criar aplicativo),
//   com App ID, App key (application_key) e App secret key.
// - As chamadas REST vão para https://api.ok.ru/fb.do com application_key,
//   access_token (ou session_secret_key) e assinatura MD5 (sig).
// - Permissão de envio de vídeo (VIDEO_CONTENT, como GROUP_CONTENT e
//   PHOTO_CONTENT) é concedida pelo ok.ru mediante pedido — sem ela o
//   aplicativo não consegue subir vídeo, mesmo com o token certo.
// O que NÃO foi possível confirmar sem um aplicativo registrado (e por isso
// está marcado como PENDENTE DE CONFIRMAÇÃO no código e no README):
// - O nome exato do método REST de upload de vídeo e os nomes exatos dos
//   campos que ele devolve (URL de envio e id do vídeo). O padrão usado aqui
//   é "video.getUploadUrl" e pode ser trocado pela variável de ambiente
//   OKRU_VIDEO_UPLOAD_METHOD sem mexer no código, quando o Clayton (ou o
//   agente, com o aplicativo criado) confirmar o método na documentação do
//   aplicativo dele em apiok.ru/dev/methods/rest.
// Por isso o caminho A falha com mensagem clara (e NÃO inventa link) quando
// o ok.ru responde que o método não existe ou que falta permissão.
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const { setTimeout: sleep } = require("node:timers/promises");

const OK_API = "https://api.ok.ru/fb.do";

function md5(texto) {
  return crypto.createHash("md5").update(texto, "utf8").digest("hex");
}

// Assinatura da API do ok.ru (dois circuitos documentados):
// - Servidor (app_secret_key + access_token):
//   sig = md5( paramsOrdenados + md5(access_token + app_secret_key) )
// - Sessão (session_secret_key):
//   sig = md5( paramsOrdenados + md5(access_token + session_secret_key) )
// paramsOrdenados = pares "chave=valor" ordenados por chave, sem separador.
// Confirmar o circuito exato na documentação do aplicativo em apiok.ru.
function assinarOkru(params, segredo) {
  const base = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("");
  return md5(base + segredo);
}

async function chamarOkru(metodo, paramsExtras, cfg) {
  const params = {
    application_key: cfg.appKey,
    format: "json",
    method: metodo,
    ...paramsExtras,
  };
  let segredo;
  if (cfg.sessionSecretKey) {
    params.access_token = cfg.accessToken;
    segredo = md5(cfg.accessToken + cfg.sessionSecretKey);
  } else {
    params.access_token = cfg.accessToken;
    segredo = md5(cfg.accessToken + cfg.appSecretKey);
  }
  params.sig = assinarOkru(params, segredo);
  const corpo = new URLSearchParams(params);
  const res = await fetch(OK_API, { method: "POST", body: corpo });
  const texto = await res.text();
  let dados;
  try {
    dados = JSON.parse(texto);
  } catch {
    throw new Error(`ok.ru respondeu algo que não é JSON (HTTP ${res.status}).`);
  }
  if (dados.error_code || dados.error_msg) {
    throw new Error(
      `ok.ru recusou (${dados.error_code || "?"}): ${dados.error_msg || "sem detalhe"}. ` +
        `Se for falta de permissão, é preciso pedir VIDEO_CONTENT ao ok.ru (ver README).`
    );
  }
  return dados;
}

// Caminho A — API oficial.
async function uploadOficial({ caminho, titulo, tamanho }, cfg) {
  const metodo = cfg.videoUploadMethod || "video.getUploadUrl";
  let dados;
  try {
    dados = await chamarOkru(
      metodo,
      { title: titulo, fileSize: String(tamanho) },
      cfg
    );
  } catch (e) {
    throw new Error(
      `Falha ao pedir a URL de envio ao ok.ru (método "${metodo}"). ${e.message} ` +
        `PENDENTE DE CONFIRMAÇÃO: confira o nome exato do método de upload de vídeo ` +
        `na documentação do aplicativo em apiok.ru e ajuste OKRU_VIDEO_UPLOAD_METHOD.`
    );
  }
  const uploadUrl = dados.uploadUrl || dados.upload_url || dados.url;
  const videoId = dados.videoId || dados.video_id || dados.id || dados.vid;
  if (!uploadUrl || !videoId) {
    throw new Error(
      `O ok.ru respondeu ao método "${metodo}" mas sem URL de envio ou id do vídeo. ` +
        `Resposta: ${JSON.stringify(dados).slice(0, 300)}. ` +
        `PENDENTE DE CONFIRMAÇÃO: ajuste OKRU_VIDEO_UPLOAD_METHOD / os campos esperados.`
    );
  }
  const stream = fs.createReadStream(caminho);
  const res = await fetch(uploadUrl, {
    method: "PUT",
    body: stream,
    duplex: "half",
    headers: { "Content-Type": "application/octet-stream", "Content-Length": String(tamanho) },
  });
  if (!res.ok) {
    throw new Error(`Envio do arquivo ao ok.ru falhou (HTTP ${res.status}).`);
  }
  return `https://ok.ru/video/${videoId}`;
}

// Caminho FAKE — só para testes locais. Nunca fala com o ok.ru de verdade.
// Se OKRU_FAKE_LOG estiver definido, registra início/fim para provar o 1-por-vez.
// Se o título contiver "FALHAR", simula uma falha (para testar o lote).
async function uploadFake({ caminho, titulo }, cfg) {
  const inicio = Date.now();
  const log = cfg.fakeLog;
  const registrar = async (evento) => {
    if (!log) return;
    await fs.promises.appendFile(log, JSON.stringify({ ...evento, titulo }) + "\n");
  };
  await registrar({ tipo: "inicio", ts: inicio });
  await sleep(50);
  if (/FALHAR/i.test(titulo || "")) {
    await registrar({ tipo: "fim-erro", ts: Date.now() });
    throw new Error("Falha simulada (título com FALHAR) — o lote deve continuar.");
  }
  const id = `fake-${crypto.createHash("md5").update(`${titulo}-${inicio}`).digest("hex").slice(0, 10)}`;
  await registrar({ tipo: "fim-ok", ts: Date.now() });
  return `https://ok.ru/video/${id}`;
}

// Lê a configuração só de variáveis de ambiente. Nenhum valor secreto existe
// neste arquivo nem no GitHub — só os NOMES estão no .env.example e no README.
// Trava de segurança: se alguém colocar senha no ambiente, o serviço nem sobe.
function lerConfig(env) {
  if (env.OKRU_SENHA || env.OKRU_PASSWORD || env.OKRU_SENHA_OKRU) {
    throw new Error(
      "Senha do ok.ru NUNCA é aceita pela ponte — nem como variável de ambiente. " +
        "Use o caminho A (token do aplicativo) ou o caminho B (sessão, ver README). Remova a variável de senha."
    );
  }
  const modo = (env.OKRU_MODE || "").trim().toLowerCase();
  return {
    modo: modo || "nao-configurado",
    appKey: env.OKRU_APP_KEY || "",
    appSecretKey: env.OKRU_APP_SECRET_KEY || "",
    accessToken: env.OKRU_ACCESS_TOKEN || "",
    sessionSecretKey: env.OKRU_SESSION_SECRET_KEY || "",
    videoUploadMethod: env.OKRU_VIDEO_UPLOAD_METHOD || "",
    // Caminho B — sessão logada (NÃO implementado; ver uploadParaOkru).
    sessionCookie: env.OKRU_SESSION_COOKIE || "",
    fakeLog: env.OKRU_FAKE_LOG || "",
    maxUploadMB: Number(env.MAX_UPLOAD_MB || 4096),
    ponteToken: env.PONTE_TOKEN || "",
  };
}

function configuradoParaModo(cfg) {
  if (cfg.modo === "fake") return true;
  if (cfg.modo === "oficial") {
    return Boolean(cfg.appKey && cfg.accessToken && (cfg.appSecretKey || cfg.sessionSecretKey));
  }
  return false;
}

// Ponto único de envio. Devolve a URL pública do vídeo no ok.ru.
async function uploadParaOkru(arquivo, cfg) {
  if (cfg.modo === "fake") return uploadFake(arquivo, cfg);
  if (cfg.modo === "oficial") {
    if (!configuradoParaModo(cfg)) {
      throw new Error(
        "Caminho A (oficial) incompleto: faltam variáveis de ambiente. " +
          "Necessário: OKRU_APP_KEY, OKRU_ACCESS_TOKEN e OKRU_APP_SECRET_KEY (ou OKRU_SESSION_SECRET_KEY). Ver README."
      );
    }
    return uploadOficial(arquivo, cfg);
  }
  if (cfg.modo === "sessao") {
    // Caminho B — documentado, NÃO implementado.
    // O que seria preciso: a sessão logada do Clayton no ok.ru, guardada SÓ
    // como variável de ambiente OKRU_SESSION_COOKIE no Railway (valor do
    // cookie de sessão copiado do navegador logado — nunca a senha, nunca no
    // código, nunca no GitHub). Riscos: o cookie expira e o envio para; o
    // ok.ru pode entender o envio repetido como robô e travar a conta.
    // Implementar o caminho B exige automatizar o formulário de upload do
    // site logado, o que é frágil e arriscado para a conta — por isso a
    // ponte recusa e pede o caminho A primeiro.
    throw new Error(
      "Caminho B (sessão logada) não implementado nesta versão. " +
        "Ele precisaria de OKRU_SESSION_COOKIE (cookie de sessão, nunca senha) " +
        "e pode travar a conta. Prefira o caminho A (oficial). Ver README."
    );
  }
  throw new Error(
    "OKRU_MODE não configurado. Defina OKRU_MODE=fake (só para testes) ou OKRU_MODE=oficial (de verdade). Ver README."
  );
}

module.exports = { lerConfig, configuradoParaModo, uploadParaOkru, assinarOkru };
