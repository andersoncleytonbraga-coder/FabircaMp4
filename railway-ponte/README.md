# 📺 Ponte FabircaMp4 → Railway → ok.ru

> **Rascunho (DRAFT) — ainda não testado com o ok.ru de verdade.**
> O Clayton usa o FabircaMp4 no celular para mandar lotes grandes de episódios
> para a conta dele no ok.ru, sem passar pelo limite de 15 GB do Google Drive,
> e receber os links organizados em ordem para colar no Painelrobo.

## Como funciona (o fluxo aprovado)

1. **No celular (FabircaMp4):** o Clayton escolhe os episódios, confere a ordem
   na lista (temporada → episódio) e toca em **▶ Enviar 1 por vez**.
2. **O celular manda 1 vídeo por vez** para o serviço no Railway e espera o
   link antes de mandar o próximo. O lote é organizado de uma vez; o envio é
   contínuo, sem tocar em cada episódio.
3. **O Railway recebe o vídeo, sobe para o ok.ru, devolve o link e apaga o
   arquivo na hora.** O disco do Railway é pequeno e temporário — nada fica
   guardado lá.
4. **O FabircaMp4 guarda os links na ordem** e o botão
   **📋 Copiar lista para o Painelrobo** gera o texto pronto para colar no
   Painelrobo (ex.: `1. Ezel — S1E1 — https://ok.ru/video/...`).
5. Se um episódio falhar, ele fica marcado com ❌ e **o lote continua** com o
   próximo. Depois dá para tocar em **🔁 Tentar os que falharam**.

O GitHub só guarda o código. Nenhum vídeo passa pelo GitHub. O Painelrobo
não é tocado por nada aqui. O Render não é usado.

## O que o Clayton precisa fornecer / configurar

Nada aqui precisa de senha dele — e **a senha do ok.ru nunca deve ser
digitada em chat, no código ou no GitHub**. A ponte trava se encontrar senha
no ambiente. O que ele precisa fazer, nesta ordem:

### 1. No ok.ru — registrar o aplicativo (caminho A, oficial, preferido)

1. Entrar na conta dele no ok.ru (a conta que vai receber os vídeos).
2. Pedir acesso de desenvolvedor e **criar um aplicativo externo** em
   `apiok.ru` (criar aplicativo). Anotar: **App ID, App key
   (`application_key`) e App secret key**.
3. **Pedir a permissão de envio de vídeo ao ok.ru** por e-mail para
   `api-support@ok.ru`, informando o App ID e pedindo a permissão
   `VIDEO_CONTENT` (o ok.ru concede permissões de conteúdo mediante pedido —
   sem ela, o aplicativo não consegue subir vídeo, mesmo com o token certo).
4. Autorizar o aplicativo na conta dele (OAuth) e anotar o
   **access token** (e o **session secret key**, se o ok.ru devolver um).

> ⚠️ **Ponto pendente de confirmação:** o nome exato do método REST de
> upload de vídeo do ok.ru não pôde ser confirmado sem um aplicativo
> registrado. A ponte usa o padrão `video.getUploadUrl` (trocável pela
> variável `OKRU_VIDEO_UPLOAD_METHOD`, sem mexer no código). Quando o
> aplicativo estiver criado, confira o método em
> `apiok.ru/dev/methods/rest` (grupo de vídeo) e ajuste a variável se for
> outro nome. Se o método estiver errado, a ponte falha com mensagem clara
> e **não inventa link nenhum**.

### 2. No Railway — criar o serviço

1. Criar conta no Railway (se ainda não tiver) e criar um **projeto novo**.
2. Conectar o repositório `andersoncleytonbraga-coder/FabircaMp4` e criar o
   serviço apontando para a pasta **`railway-ponte`** (Root Directory).
   O Railway detecta o Node pelo `package.json` e sobe com `npm start`.
3. Em **Variables** do serviço, preencher (só os NOMES estão no arquivo
   `.env.example` — os valores vão só no painel do Railway):

   | Variável | O que é |
   | --- | --- |
   | `OKRU_MODE` | `oficial` (de verdade) |
   | `OKRU_APP_KEY` | App key do aplicativo (passo 1) |
   | `OKRU_APP_SECRET_KEY` | App secret key do aplicativo (passo 1) |
   | `OKRU_ACCESS_TOKEN` | Access token da conta dele (passo 1) |
   | `PONTE_TOKEN` | Um código inventado por ele (ex.: uma palavra com números). O celular manda esse código junto com cada vídeo; sem ele, ninguém mais consegue usar o serviço dele. |
   | `MAX_UPLOAD_MB` | (opcional) Tamanho máximo de 1 episódio. Padrão: `4096`. |
   | `OKRU_VIDEO_UPLOAD_METHOD` | (opcional) Só se o método de upload for outro nome (ver aviso do passo 1). |

4. Copiar o endereço público do serviço (algo como
   `https://...up.railway.app`) — é o que o celular vai usar.

### 3. No celular (FabircaMp4)

1. Abrir o FabircaMp4 e tocar em **📺 Enviar p/ ok.ru**.
2. Colar o **endereço do Railway** e o **PONTE_TOKEN** (o mesmo código do
   passo 2) e tocar em **Salvar endereço**.
3. Tocar em **🔍 Testar ligação**: tem que aparecer
   `Ligado ✓ — modo oficial, configurado`.

## Teste dos 10 episódios (antes da novela de 200)

1. Escolher **10 episódios** de uma série/novela curta (arquivos `.mp4`).
2. Conferir a lista: os episódios têm que estar em ordem (S1E1, S1E2…).
   Se algum estiver fora de lugar, usar as setinhas ↑ ↓ na linha dele.
3. Tocar em **▶ Enviar 1 por vez** e deixar a tela ligada no Wi-Fi.
4. Conferir: cada episódio vira ✅ com o link; no fim, tocar em
   **📋 Copiar lista para o Painelrobo** e colar no Painelrobo para conferir
   que os 10 links abrem no ok.ru.
5. Só depois desse teste passar é que vale tentar um lote maior (e depois a
   novela de 200). Lote grande gasta crédito do Railway — ver "Riscos".

## Riscos (ler antes de usar de verdade)

- **O ok.ru não tem API pública simples de upload.** O caminho oficial (A)
  exige aplicativo registrado + permissão `VIDEO_CONTENT` pedida por e-mail —
  **o ok.ru pode negar**. O método exato de upload ainda precisa ser
  confirmado (ver passo 1). Sem isso, a ponte não sobe nada — e avisa.
- **Caminho B (sessão logada) não foi implementado.** Ele usaria o cookie de
  sessão da conta logada (guardado só como variável de ambiente
  `OKRU_SESSION_COOKIE` no Railway, nunca a senha, nunca no código), mas o
  cookie expira, o envio pode parar no meio do lote e o ok.ru pode entender
  o envio repetido como robô e **travar a conta**. Por isso a ponte recusa
  esse caminho nesta versão e pede o caminho A primeiro.
- **Disco do Railway pequeno e temporário (~10 GB).** Cada vídeo é apagado
  logo depois de subir — é obrigatório, não opcional. Episódio maior que o
  disco livre falha. Se o Railway reiniciar no meio do lote, a lista de
  progresso some do servidor — mas o celular já guarda os links recebidos.
- **Crédito do Railway grátis limitado (~$5 de teste).** Cada episódio gasta
  banda (sobe do celular para o Railway e do Railway para o ok.ru) e tempo
  de máquina. 200 episódios vão gastar e podem parar no meio — acompanhe o
  gasto no painel do Railway e faça em lotes menores.
- **Remoção por direito autoral no ok.ru.** Vídeos de novelas/séries podem
  ser removidos pelo ok.ru. Os links no Painelrobo podem parar de funcionar
  depois — a ponte não tem como impedir isso.
- **Nunca coloque senha, token ou cookie no GitHub, no código ou no chat.**
  Só no painel Variables do Railway e no celular.

## Testes locais (sem ok.ru real, sem Railway real)

Dentro de `railway-ponte/`, com Node 18+:

```bash
npm install
npm test
```

Os testes usam `OKRU_MODE=fake` (o servidor finge que subiu e devolve links
`https://ok.ru/video/fake-...`) e verificam: ordenação do lote, envio
1-por-vez mesmo com 3 uploads em paralelo, arquivo temporário apagado depois
de cada vídeo, lista de links na ordem, falha de um episódio sem quebrar o
lote, `PONTE_TOKEN` obrigatório e recusa de senha no ambiente.

## Arquivos

| Arquivo | O que é |
| --- | --- |
| `../index.html` | FabircaMp4 + botão 📺, modal do lote ok.ru, progresso e botão de copiar a lista. |
| `../okru-lote.js` | Lógica pura do lote (ordenar, montar a lista) — usada pelo celular (arquivo da raiz). |
| `okru-lote.js` | Cópia idêntica do arquivo da raiz, dentro desta pasta — o Railway só publica esta pasta, então o `server.js` usa esta cópia. Se mudar a lógica, mude nos dois. |
| `server.js` | Serviço do Railway: recebe 1 por vez, devolve o link, apaga o arquivo, registra o progresso. |
| `okru.js` | Adaptador do ok.ru: caminho A (oficial), caminho B (documentado, não implementado), modo fake (testes). |
| `.env.example` | Só os NOMES das variáveis — nunca valores. |
| `test/ponte.test.cjs` | Testes locais simulados (`npm test`). |
