# ADR-0017: O app da organização é este app

- **Status:** Aceito. Lucas aceitou o plano e as decisões D1 a D6 em 29/12/2026. Substitui a P2 do [ADR-0015](0015-farol-no-kit-soberano.md); as outras propostas dele continuam valendo. Este ADR não autoriza merge na `main`, mudança no Dex de produção, troca do `/app` publicado nem envio às lojas.
- **Data:** 2026-12-29. Atualizado em 30/12/2026 com o que a fase 1 (web) definiu.
- **Decisores:** Lucas
- **Requisitos:** tarefa T0 do [plano do app único](../plans/2026-12-29-app-unico-expo.md)
- **Referências:** [ADR-0005](0005-app-web.md), [ADR-0009](0009-ecossistema-institucional.md), [ADR-0015](0015-farol-no-kit-soberano.md); no kit, `soberania-digital/planejamento/SUPER-APP-MESTRE.md`

## Contexto

O kit tem hoje dois apps por organização. O da Rede é uma área `/app` do site em Astro, com login, Participar, Conversar e Minha Rede, e só existe na web. O do Farol é este, em Expo, com agenda e mapa, na web, no Android e no iOS. Cada um tem a própria configuração de organização: `org/<id>.json` no primeiro, `EXPO_PUBLIC_ORG` com a marca escrita no código no segundo.

A P2 do ADR-0015 mantinha os dois: o app do kit mostrava um resumo da agenda e abria o Farol. Com isso, a Rede só chegaria às lojas com um segundo app, e toda tela comum seria feita duas vezes.

## Decisão

**O app da organização é este app.** A P2 do ADR-0015 se inverte: em vez de o app do kit abrir o Farol, a agenda do Farol é uma peça dentro do app da organização, construído deste repositório para web, Android e iOS. Cada organização é uma configuração. O Farol é uma delas, e o build dele não muda.

| #   | Decisão                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | O que precisa de servidor (troca do código OIDC, token do chat, leituras por pessoa) roda nas API routes do Expo, num servidor Node com o adaptador express, neste repositório. O nativo chama as mesmas.          |
| D2  | Um JSON versionado por organização, `packages/tokens/org/<id>.json`: marca, abas, peças, domínio, cliente OIDC, fuso, fontes da aba Agora e `recorteMapas`. O recorte da agenda continua em `public.organizacoes`. |
| D3  | Nas lojas, só o Farol e a Rede, pela conta da Mutirão. A diretriz 4.2.6 da App Store recusa app de modelo que não seja enviado pela dona do conteúdo; outras organizações ficam para depois.                       |
| D4  | Conversar, no celular, é um componente DOM do Expo (`"use dom"`) com o Converse.js.                                                                                                                                |
| D5  | O app da Rede na web fica em `rede.soberania.digital/app/` (`baseUrl` `/app`): mesma origem, escopo e redirect de hoje, para quem já instalou não perder nada.                                                     |
| D6  | Notificação push só com o consentimento do canal "push". No celular, Expo Notifications; na web, WebPush com VAPID.                                                                                                |

### Como o contrato funciona (D2)

- O JSON é a única fonte da marca no código. `packages/tokens/src/org.ts` valida com zod e dá os tipos. `app.config.ts` lê o mesmo arquivo com `fs`, porque o carregador de config do Expo não importa TypeScript do workspace.
- Organização sem JSON derruba o build. Nenhum erro cai na marca do Farol.
- O contrato é público: nenhum segredo entra nele. O cliente OIDC é público (PKCE, sem `client_secret`).
- A barra de abas sai de `abas`. As rotas das outras organizações ficam em `apps/app/src/app-<id>/`, escolhida pela opção `root` do `expo-router`. O export web gera um arquivo por rota, então uma tela da Rede em `src/app/` entraria no build do Farol. Tela comum mora em `src/app/` e é reexportada.
- **Dois recortes, dois lugares.** Os eventos e espaços da agenda seguem `public.organizacoes`. As organizações e núcleos da aba Território seguem `recorteMapas`, no JSON: o subsite da organização no Mapas e os tipos de agente (na Rede, subsite 2 e só agentes coletivos, para não pôr pessoa no mapa). Os dois campos são obrigatórios e se combinam por E, e o servidor confere cada agente de novo. `null` não lista ninguém.
- `fontes` diz de onde a aba Agora lê. `null` é fonte que a organização não usa: não é consultada nem aparece como indisponível.

### Duas superfícies no mesmo código (`EXPO_PUBLIC_SUPERFICIE`)

A organização tem dois builds web, e a variável escolhe qual:

| `EXPO_PUBLIC_ORG` | `EXPO_PUBLIC_SUPERFICIE` | O que sai                                                                                              |
| ----------------- | ------------------------ | ------------------------------------------------------------------------------------------------------ |
| vazia ou `farol`  | vazia, `agenda` ou `app` | o Farol, como sempre                                                                                   |
| `rede`            | vazia ou `agenda`        | a agenda da Rede (`agenda.soberania.digital`): abas do Farol com a marca da Rede, estática             |
| `rede`            | `app`                    | o app da Rede: abas do contrato, rotas de `src/app-rede/`, export `static` com API routes, base `/app` |

A agenda não muda porque já está publicada, é servida como arquivo estático no nginx e a imagem dela é refeita a cada merge na `main` que mexe no app. Se `EXPO_PUBLIC_ORG=rede` bastasse para virar o app, o próximo merge trocaria um site no ar por um build que precisa de servidor Node. O workflow da imagem não define a variável, então continua gerando a agenda, e `apps/app/scripts/compara-agenda-rede.sh` confere isso contra `63a2e58`. Outro valor na variável derruba o build.

### Cinco abas, com o Início fora da barra

A barra da Rede tem Agora, Território, Conversar, Participar e Minha Rede. São cinco porque o Android aceita no máximo cinco abas nativas. O Início (`/app/`, com a entrada pela conta e a agenda) continua sendo uma rota do grupo de abas, mas fora da barra:

- na web, o navegador de abas do Expo Router só abre rota que tem gatilho. O gatilho do Início existe, e o CSS de `src/app-rede/+html.tsx` o esconde;
- no celular não há esse gatilho: o app abre no Agora, e o Início fica fora de alcance. O "Entrar" fica em Minha Rede: sem sessão, ela mostra o mesmo cartão de entrada do Início, com os próximos eventos (`src/org/Entrada.tsx`, usado pelas duas telas). Com sessão, Minha Rede não muda. Falta conferir no aparelho, na fase 2.

Na web as abas ficam montadas juntas, então só a que está em foco põe o "Entrar" na página.

### Sessão e saída

- A sessão é um cookie `httpOnly` cifrado; o servidor só guarda as saídas. Ela leva um id próprio (`sid`) e o emissor que a abriu.
- "Sair" encerra a sessão no servidor: o `sid` fica recusado até o `exp` do cookie, então uma cópia do cookie deixa de valer. O registro fica na memória do processo e, com `APP_SESSAO_REVOGADAS=<arquivo>`, também em disco. Em produção essa variável é necessária e aponta para um volume persistente; sem isso, reiniciar o servidor devolve as sessões encerradas. O registro vale para **uma instância**: mais réplicas pedem um armazenamento comum.
- O "Sair" não alcança um id_token usado direto no `Authorization` do `/app/api/xmpp-token`: ele vale até o próprio `exp`.
- Nessa rota, `Authorization` presente decide sozinho, e qualquer esquema que não seja Bearer dá 401. Um proxy com Basic auth na frente do app precisa tirar o cabeçalho antes de repassar, senão o Conversar não abre.
- Sessão de outro emissor não vale. O identificador da pessoa no chat (JID) deriva do emissor e do `sub`: trocar o emissor do Dex encerra as sessões e muda o JID de todas as pessoas.

### Conversar sem CDN

Decisão de Lucas em 30/12/2026: o Converse.js é servido pelo próprio app, em `/app/converse/`. Antes vinha do jsDelivr com SRI só no arquivo principal, e os pedaços que ele importa rodavam sem conferência na mesma página da sessão.

- `converse.js` é dependência exata (14.0.1), conferida pelo hash do lockfile. No build do app da Rede, `app.config.ts` copia do pacote para `public-rede-app/converse/` (fora do git) só o que a tela usa. O build do Farol e o da agenda não copiam nada.
- O servidor manda `Content-Security-Policy` em todas as páginas, porque o app troca de tela sem recarregar: script só da própria origem, e os embutidos no HTML só pelo hash do export. A política não limita imagem, estilo nem conexão.
- Imagem, áudio, vídeo e tocador citados numa mensagem aparecem como link. Carregados sozinhos, entregariam o IP de quem abre a sala a um servidor escolhido por quem escreveu.
- O service worker não guarda esses arquivos. São estáticos e sem dado pessoal, mas a conversa não funciona sem rede.
- Continuam saindo do app, em Conversar, o WebSocket do ejabberd e a leitura da agenda pública no Supabase, que o app faz em qualquer tela.
- No celular, o componente DOM carrega o Converse.js do servidor público da organização (por isso `/app/converse/` aceita CORS). A CSP é do servidor web e não vale nesse WebView.

O `app-chat.spec` falha se Conversar pedir algo a outro site e se a política deixar passar um script de fora.

### Boletins desligados na Rede

`fontes.listmonk` da Rede é `null`. A instância `lista.mutirao.org.br` serve outras organizações, e o arquivo público dela não diz de que lista é cada boletim: um boletim alheio apareceria no Agora da Rede. O contrato aceita `fontes.listmonkLista` (UUID) para ler só uma lista, mas essa rota só existe no Listmonk 7 e não foi testada contra um Listmonk real.

### Exceção: push por APNs e FCM (D6)

O kit evita depender de serviço de terceiro para falar com as pessoas. O push no celular é a exceção: o iOS só entrega notificação pelo APNs, da Apple, e o Expo Notifications usa o FCM, do Google, no Android. Aceitamos a dependência com estes limites:

- só recebe quem consentiu com o canal "push", e a recusa não tira nenhuma função do app;
- o conteúdo passa por terceiros, então a mensagem não leva dado pessoal nem texto de conversa;
- na web não há essa dependência de conta: WebPush com chave VAPID própria (a entrega ainda passa pelo serviço do navegador).

### Exceção ao `AGENTS.md`: o e2e lê a chave do ejabberd

O `AGENTS.md` diz que nenhum agente lê ou manipula valor de segredo. O `apps/app/scripts/e2e-rede.sh` é exceção: sem `XMPP_JWT_KEY` no ambiente, ele lê a chave do Secret `ejabberd-jwt` com `kubectl`, porque o spec do chat precisa de um token que o ejabberd aceite. Limites:

- leitura só, nunca escrita no cluster;
- a chave vai direto para o ambiente do servidor local e fica só em memória: não vai para arquivo, argumento de comando, registro nem saída;
- quem não quiser a leitura passa `XMPP_JWT_KEY` ao chamar o script.

### Decisões provisórias do coordenador (30/12/2026)

Tomadas durante a execução para não parar a fase 1. **Lucas pode reverter qualquer uma.**

| #   | Decisão                                                                                                                       | Para reverter                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| DP1 | Os textos fixos das telas da Rede ficam em `packages/i18n`, como manda o `AGENTS.md`. O rótulo das abas continua no contrato. | mover os textos para outro lugar e registrar a exceção aqui       |
| DP2 | A leitura da chave do ejabberd pelo e2e, descrita acima, é aceita como exceção.                                               | tirar o `kubectl` do script e exigir `XMPP_JWT_KEY` de quem chama |
| DP3 | Na fase 1, a aba Território é uma lista com "Ver no mapa", como a aba Mapa do Farol. O mapa desenhado entra na fase 2.        | antecipar o mapa desenhado para antes da T15                      |

## Consequências

- Uma tela comum é feita uma vez e chega às três plataformas. A Rede ganha Android e iOS sem outro app.
- O build do Farol é protegido por `scripts/app-org/compara-farol.sh`, que refaz o export e compara a lista de arquivos e o `index.html` com a referência de `63a2e58`. Ele não compara o conteúdo do JavaScript, que muda de hash a cada edição; o comportamento fica com os testes.
- O app da Rede passa a precisar de um servidor Node. O Farol continua estático, no nginx.
- A imagem da Rede publicada hoje em `agenda.soberania.digital` sai deste mesmo código com `EXPO_PUBLIC_ORG=rede`. Sem `EXPO_PUBLIC_SUPERFICIE=app`, ela continua sendo a agenda de hoje, também depois do merge na `main`. O app da Rede é outro build, que ainda não tem imagem.
- O `/app` em Astro continua no ar até a troca (T15), depois do congelamento do Farol (25/01 a 15/02/2027), com volta rápida para a imagem antiga.
- As sessões abertas antes do commit `ad212bc` (cookie sem `sid` ou sem emissor) deixam de valer. Nada disso estava publicado.
- `compara-farol.sh` e `compara-agenda-rede.sh` ainda não rodam na CI: a proteção depende de alguém rodá-los.
- Organização nova pede um JSON, uma pasta de rotas, uma pasta web e uma linha em `public.organizacoes`.

## Alternativas consideradas

- **Manter a P2 do ADR-0015 (dois apps, um abre o outro):** recusada. São dois códigos para as mesmas telas, e a Rede fica fora das lojas.
- **Levar o app em Astro às lojas dentro de um WebView:** recusada. Perde o nativo (ADR-0005) e corre risco na revisão da Apple.
- **Um app só, com escolha da organização ao abrir:** já recusada no kit. Tira a marca da organização.
- **Um fork por organização:** recusada. As versões divergem.
- **Contrato numa tabela do Supabase:** recusada. A marca, o ícone e o identificador de loja são fixados no build, antes de haver rede.
- **Rotas da Rede em `src/app/`, escondidas no Farol:** recusada. Mudaria os arquivos do build do Farol.
