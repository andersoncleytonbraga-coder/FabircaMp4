// Testes locais simulados — SEM ok.ru real, SEM Railway real.
// Roda com: npm test   (dentro de railway-ponte/)
// O que é verificado:
//  1. Ordenação do lote (temporada -> episódio -> título) e lista para o Painelrobo.
//  2. Envio 1-por-vez mesmo com 3 uploads em paralelo (pela fila do servidor).
//  3. Arquivo temporário apagado depois de cada vídeo (disco do Railway é pequeno).
//  4. Lista de links na ordem certa.
//  5. Falha de um episódio NÃO quebra o lote (o próximo continua).
//  6. PONTE_TOKEN protege o envio; senha no ambiente trava o serviço.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { parseNomeEpisodio, ordenarLote, montarListaPainel } = require("../okru-lote"); // cópia dentro de railway-ponte (mesmo conteúdo do arquivo da raiz)
const { criarApp } = require("../server");
const { lerConfig } = require("../okru");

const TMP_DIR = path.join(os.tmpdir(), "ponte-okru");

// ---------- 1. Ordenação e lista (lógica pura, mesma usada pelo celular) ----------

test("parseNomeEpisodio: S01E02, Ep 12, Capítulo e número solto", () => {
  assert.deepEqual(parseNomeEpisodio("Ezel S01E02 dublado 1080p.mp4"), { titulo: "Ezel", temporada: 1, episodio: 2 });
  assert.equal(parseNomeEpisodio("Novela Episódio 12.mp4").episodio, 12);
  assert.equal(parseNomeEpisodio("Novela Capitulo 7.mp4").episodio, 7);
  assert.equal(parseNomeEpisodio("Ezel 12.mp4").episodio, 12);
  // Ano não vira episódio: "Filme 1992" continua sem episódio.
  const ano = parseNomeEpisodio("Filme 1992.mp4");
  assert.equal(ano.episodio, null);
  assert.equal(ano.titulo, "Filme 1992");
});

test("ordenarLote: temporada, depois episódio, depois título", () => {
  const fora = [
    { nome: "Ezel S01E10.mp4", titulo: "Ezel", temporada: 1, episodio: 10 },
    { nome: "Ezel S02E01.mp4", titulo: "Ezel", temporada: 2, episodio: 1 },
    { nome: "Ezel S01E02.mp4", titulo: "Ezel", temporada: 1, episodio: 2 },
    { nome: "Ezel S01E01.mp4", titulo: "Ezel", temporada: 1, episodio: 1 },
  ];
  const ordem = ordenarLote(fora).map((i) => `${i.temporada}x${i.episodio}`);
  assert.deepEqual(ordem, ["1x1", "1x2", "1x10", "2x1"]);
  // A lista original não muda.
  assert.equal(fora[0].episodio, 10);
});

test("montarListaPainel: só quem tem link, na ordem, numerado", () => {
  const itens = [
    { titulo: "Ezel", temporada: 1, episodio: 1, url: "https://ok.ru/video/aaa" },
    { titulo: "Ezel", temporada: 1, episodio: 2, url: null }, // sem link: fora da lista
    { titulo: "Ezel", temporada: 1, episodio: 3, url: "https://ok.ru/video/ccc" },
  ];
  const lista = montarListaPainel(itens, "Ezel — Dublado");
  assert.equal(
    lista,
    "Ezel — Dublado\n1. Ezel — S1E1 — https://ok.ru/video/aaa\n2. Ezel — S1E3 — https://ok.ru/video/ccc"
  );
  assert.equal(montarListaPainel([{ titulo: "X", url: null }]), "");
});

// ---------- 2 a 5. Servidor em modo fake ----------

function subir(porta, { titulo, ordem, episodio, token }) {
  const form = new FormData();
  form.append("video", new Blob([Buffer.from("video-falso-" + titulo)], { type: "video/mp4" }), `${titulo}.mp4`);
  form.append("titulo", titulo);
  form.append("ordem", String(ordem));
  if (episodio != null) form.append("episodio", String(episodio));
  form.append("lote", "Teste 10 episódios");
  const headers = token ? { "X-Ponte-Token": token } : {};
  return fetch(`http://127.0.0.1:${porta}/upload`, { method: "POST", headers, body: form });
}

async function comServidor(cfg, fn) {
  const app = criarApp(cfg);
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    await fn(srv.address().port);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
}

test("servidor fake: /health, envio em ordem, temporário apagado, /lista ordenada", async () => {
  const cfg = { modo: "fake", ponteToken: "", maxUploadMB: 100, fakeLog: "", appKey: "", appSecretKey: "", accessToken: "", sessionSecretKey: "", videoUploadMethod: "", sessionCookie: "" };
  await comServidor(cfg, async (porta) => {
    const saude = await (await fetch(`http://127.0.0.1:${porta}/health`)).json();
    assert.equal(saude.modo, "fake");
    assert.equal(saude.configurado, true);

    // Manda fora de ordem (3, 1, 2) — o servidor guarda pela "ordem" enviada.
    for (const [titulo, ordem, episodio] of [["Ezel Ep 3", 3, 3], ["Ezel Ep 1", 1, 1], ["Ezel Ep 2", 2, 2]]) {
      const r = await subir(porta, { titulo, ordem, episodio });
      const corpo = await r.json();
      assert.equal(r.status, 200, JSON.stringify(corpo));
      assert.equal(corpo.ok, true);
      assert.match(corpo.url, /^https:\/\/ok\.ru\/video\/fake-/);
      // Depois de cada vídeo, nada pode sobrar no diretório temporário.
      assert.deepEqual(fs.readdirSync(TMP_DIR), [], "arquivo temporário não foi apagado");
    }
    const lista = await (await fetch(`http://127.0.0.1:${porta}/lista`)).text();
    const linhas = lista.split("\n");
    assert.equal(linhas[0], "Teste 10 episódios");
    assert.match(linhas[1], /^1\. Ezel Ep 1 — Episódio 1 — https:\/\/ok\.ru\/video\//);
    assert.match(linhas[2], /^2\. Ezel Ep 2 — Episódio 2 — https:\/\/ok\.ru\/video\//);
    assert.match(linhas[3], /^3\. Ezel Ep 3 — Episódio 3 — https:\/\/ok\.ru\/video\//);
  });
});

test("servidor fake: 3 uploads em paralelo continuam 1-por-vez (sem sobreposição)", async () => {
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ponte-log-")), "fake.jsonl");
  const cfg = { modo: "fake", ponteToken: "", maxUploadMB: 100, fakeLog: log, appKey: "", appSecretKey: "", accessToken: "", sessionSecretKey: "", videoUploadMethod: "", sessionCookie: "" };
  await comServidor(cfg, async (porta) => {
    const resultados = await Promise.all([
      subir(porta, { titulo: "Paralelo A", ordem: 1 }),
      subir(porta, { titulo: "Paralelo B", ordem: 2 }),
      subir(porta, { titulo: "Paralelo C", ordem: 3 }),
    ]);
    for (const r of resultados) assert.equal((await r.json()).ok, true);
    const eventos = fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const porTitulo = {};
    for (const e of eventos) {
      porTitulo[e.titulo] = porTitulo[e.titulo] || {};
      if (e.tipo === "inicio") porTitulo[e.titulo].inicio = e.ts;
      if (e.tipo.startsWith("fim")) porTitulo[e.titulo].fim = e.ts;
    }
    const intervalos = Object.values(porTitulo).sort((a, b) => a.inicio - b.inicio);
    assert.equal(intervalos.length, 3);
    for (let i = 1; i < intervalos.length; i++) {
      assert.ok(intervalos[i].inicio >= intervalos[i - 1].fim, "dois uploads se sobrepuseram no ok.ru");
    }
  });
});

test("servidor fake: falha de um episódio não quebra o lote", async () => {
  const cfg = { modo: "fake", ponteToken: "", maxUploadMB: 100, fakeLog: "", appKey: "", appSecretKey: "", accessToken: "", sessionSecretKey: "", videoUploadMethod: "", sessionCookie: "" };
  await comServidor(cfg, async (porta) => {
    const ruim = await subir(porta, { titulo: "Ezel FALHAR Ep 2", ordem: 2 });
    assert.equal(ruim.status, 502);
    assert.equal((await ruim.json()).ok, false);
    const bom = await subir(porta, { titulo: "Ezel Ep 3", ordem: 3 });
    assert.equal((await bom.json()).ok, true);
    assert.deepEqual(fs.readdirSync(TMP_DIR), [], "temporário do episódio que falhou não foi apagado");
    const prog = await (await fetch(`http://127.0.0.1:${porta}/progress`)).json();
    assert.equal(prog.jobs.find((j) => j.ordem === 2).status, "erro");
    assert.equal(prog.jobs.find((j) => j.ordem === 3).status, "pronto");
  });
});

// ---------- 6. Segurança ----------

test("PONTE_TOKEN: sem o código, o envio é recusado (401)", async () => {
  const cfg = { modo: "fake", ponteToken: "codigo-teste-123", maxUploadMB: 100, fakeLog: "", appKey: "", appSecretKey: "", accessToken: "", sessionSecretKey: "", videoUploadMethod: "", sessionCookie: "" };
  await comServidor(cfg, async (porta) => {
    const semToken = await subir(porta, { titulo: "Ezel Ep 1", ordem: 1 });
    assert.equal(semToken.status, 401);
    const comToken = await subir(porta, { titulo: "Ezel Ep 1", ordem: 1, token: "codigo-teste-123" });
    assert.equal((await comToken.json()).ok, true);
  });
});

test("lerConfig trava se houver senha no ambiente (nunca é aceita)", () => {
  assert.throws(() => lerConfig({ OKRU_SENHA: "123456" }), /NUNCA é aceita/);
  assert.throws(() => lerConfig({ OKRU_PASSWORD: "123456" }), /NUNCA é aceita/);
  assert.equal(lerConfig({ OKRU_MODE: "fake" }).modo, "fake");
});
