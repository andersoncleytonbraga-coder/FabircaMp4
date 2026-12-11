// okru-lote.js — CÓPIA do arquivo da raiz do repositório (../okru-lote.js).
// Tem que ficar idêntico a ele: o Railway só publica a pasta railway-ponte
// (Root Directory), então o server.js não enxerga o arquivo da raiz.
// Se mudar a lógica do lote, mude nos DOIS arquivos.
// Lógica pura do lote ok.ru (sem DOM, sem rede).
// Usado pelo index.html (navegador, via o arquivo da raiz) e pelos testes do
// railway-ponte (Node, via esta cópia).
// Regras: ordenar por temporada -> episódio -> título; montar a lista de
// links na ordem para colar no Painelrobo. Nada aqui fala com ok.ru nem
// com o Railway — isso é papel do railway-ponte/server.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OkruLote = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Tira a extensão e limpa marcas de qualidade/idioma do nome do arquivo.
  function limparNome(raw) {
    let name = String(raw || "").replace(/\.[^.]+$/, "");
    name = name.replace(/[._]+/g, " ").replace(/\s+/g, " ").trim();
    return name;
  }

  // Extrai temporada/episódio do nome do arquivo.
  // Aceita: S01E02, "Episódio 12", "Ep 12", "Capítulo 12", "E12", " - 12".
  // Devolve { titulo, temporada, episodio } (temporada/episodio null quando ausente).
  function parseNomeEpisodio(raw) {
    let name = limparNome(raw);
    let temporada = null;
    let episodio = null;
    let m = name.match(/s(\d{1,2})\s*e(\d{1,4})/i);
    if (m) {
      temporada = +m[1];
      episodio = +m[2];
      name = name.replace(m[0], " ");
    }
    if (episodio === null) {
      m = name.match(/(?:ep(?:is[oó]dio)?|cap(?:[ií]tulo)?)\s*[-.:]?\s*(\d{1,4})/i);
      if (m) {
        episodio = +m[1];
        name = name.replace(m[0], " ");
      }
    }
    if (episodio === null) {
      m = name.match(/e(\d{1,4})\b/i);
      if (m) {
        episodio = +m[1];
        name = name.replace(m[0], " ");
      }
    }
    if (episodio === null) {
      // Número solto no fim: "Ezel 12", "Novela - 07". Só vale se houver
      // mais de uma palavra antes (evita comer ano: "Filme 1992" não vira ep).
      m = name.match(/^(.+\S)\s+[-–]?\s*(\d{1,4})$/);
      if (m && !/^\d{4}$/.test(m[2])) {
        episodio = +m[2];
        name = m[1];
      }
    }
    const titulo = name
      .replace(/\b(1080p|720p|480p|4k|2160p|bluray|blu-ray|web-?dl|webrip|hdrip|dvdrip|x264|x265|h264|h265|hevc|aac|ac3|dublado|legendado|dual|nacional|pt-?br|completo)\b/gi, " ")
      .replace(/[\\[\\]()]/g, " ")
      .replace(/[-–]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return { titulo: titulo || limparNome(raw), temporada, episodio };
  }

  // Ordena o lote: temporada, depois episódio, depois título (pt-BR, numérico).
  // Itens sem temporada vão antes dos numerados; sem episódio vão por último
  // dentro da temporada. Não muda a lista original — devolve uma cópia.
  function ordenarLote(itens) {
    return [...(itens || [])].sort((a, b) => {
      const ta = a.temporada ?? 0;
      const tb = b.temporada ?? 0;
      if (ta !== tb) return ta - tb;
      const ea = a.episodio ?? Number.MAX_SAFE_INTEGER;
      const eb = b.episodio ?? Number.MAX_SAFE_INTEGER;
      if (ea !== eb) return ea - eb;
      return String(a.titulo || a.nome || "").localeCompare(
        String(b.titulo || b.nome || ""),
        "pt-BR",
        { numeric: true, sensitivity: "base" }
      );
    });
  }

  // Monta o texto para colar no Painelrobo: só os episódios com link, na ordem.
  // Formato por linha: "1. Título — S1E2 — https://ok.ru/video/..."
  function montarListaPainel(itens, nomeLote) {
    const prontos = (itens || []).filter((i) => i && i.url);
    if (!prontos.length) return "";
    const linhas = prontos.map((it, idx) => {
      const ep =
        it.episodio != null
          ? it.temporada != null
            ? ` — S${it.temporada}E${it.episodio}`
            : ` — Episódio ${it.episodio}`
          : "";
      return `${idx + 1}. ${it.titulo || it.nome || "Sem título"}${ep} — ${it.url}`;
    });
    const cabecalho = nomeLote ? `${nomeLote}\n` : "";
    return cabecalho + linhas.join("\n");
  }

  return { parseNomeEpisodio, ordenarLote, montarListaPainel };
});
