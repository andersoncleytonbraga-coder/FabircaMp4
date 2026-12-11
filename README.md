# FabircaMp4 — Acervo Diamante — Player de Vídeos

PWA de um arquivo só (`index.html`) com IndexedDB local: pastas/séries,
organizar em lote e ⚡ Drive Rápido (OAuth, sobe para o Google Drive e deixa
o link público sozinho).

## Ponte para o ok.ru (em rascunho)

A pasta [`railway-ponte/`](railway-ponte/) prepara a ponte
**FabircaMp4 → Railway → ok.ru**: o celular escolhe e ordena os episódios,
o Railway recebe 1 vídeo por vez, sobe para o ok.ru, devolve o link e apaga
o arquivo na hora. O FabircaMp4 guarda os links na ordem e gera a lista para
colar no Painelrobo.

> ⚠️ Rascunho: o caminho oficial do ok.ru (aplicativo registrado + permissão
> de vídeo) ainda precisa ser confirmado e testado com 10 episódios antes de
> qualquer lote grande. Leia
> [`railway-ponte/README.md`](railway-ponte/README.md) — lá estão o passo a
> passo, o que o Clayton precisa configurar e os riscos.
