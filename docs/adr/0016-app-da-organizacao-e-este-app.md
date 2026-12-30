# ADR-0016: O app da organização é este app

- **Status:** Aceito. Lucas aceitou o plano e as decisões D1 a D6 em 29/12/2026. Substitui a P2 do [ADR-0015](0015-farol-no-kit-soberano.md); as outras propostas dele continuam valendo. Este ADR não autoriza merge na `main`, mudança no Dex de produção, troca do `/app` publicado nem envio às lojas.
- **Data:** 2026-12-29
- **Decisores:** Lucas
- **Requisitos:** tarefa T0 do [plano do app único](../plans/2026-12-29-app-unico-expo.md)
- **Referências:** [ADR-0005](0005-app-web.md), [ADR-0009](0009-ecossistema-institucional.md), [ADR-0015](0015-farol-no-kit-soberano.md); no kit, `soberania-digital/planejamento/SUPER-APP-MESTRE.md`

## Contexto

O kit tem hoje dois apps por organização. O da Rede é uma área `/app` do site em Astro, com login, Participar, Conversar e Minha Rede, e só existe na web. O do Farol é este, em Expo, com agenda e mapa, na web, no Android e no iOS. Cada um tem a própria configuração de organização: `org/<id>.json` no primeiro, `EXPO_PUBLIC_ORG` com a marca escrita no código no segundo.

A P2 do ADR-0015 mantinha os dois: o app do kit mostrava um resumo da agenda e abria o Farol. Com isso, a Rede só chegaria às lojas com um segundo app, e toda tela comum seria feita duas vezes.

## Decisão

**O app da organização é este app.** A P2 do ADR-0015 se inverte: em vez de o app do kit abrir o Farol, a agenda do Farol é uma peça dentro do app da organização, construído deste repositório para web, Android e iOS. Cada organização é uma configuração. O Farol é uma delas, e o build dele não muda.

| #   | Decisão                                                                                                                                                                                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | O que precisa de servidor (troca do código OIDC, token do chat, leituras por pessoa) roda nas API routes do Expo, num servidor Node com o adaptador express, neste repositório. O nativo chama as mesmas. |
| D2  | Um JSON versionado por organização, `packages/tokens/org/<id>.json`: marca, abas, peças, domínio e cliente OIDC. O recorte de dados continua em `public.organizacoes`.                                    |
| D3  | Nas lojas, só o Farol e a Rede, pela conta da Mutirão. A diretriz 4.2.6 da App Store recusa app de modelo que não seja enviado pela dona do conteúdo; outras organizações ficam para depois.              |
| D4  | Conversar, no celular, é um componente DOM do Expo (`"use dom"`) com o Converse.js.                                                                                                                       |
| D5  | O app da Rede na web fica em `rede.soberania.digital/app/` (`baseUrl` `/app`): mesma origem, escopo e redirect de hoje, para quem já instalou não perder nada.                                            |
| D6  | Notificação push só com o consentimento do canal "push". No celular, Expo Notifications; na web, WebPush com VAPID.                                                                                       |

### Como o contrato funciona (D2)

- O JSON é a única fonte da marca no código. `packages/tokens/src/org.ts` valida com zod e dá os tipos. `app.config.ts` lê o mesmo arquivo com `fs`, porque o carregador de config do Expo não importa TypeScript do workspace.
- Organização sem JSON derruba o build. Nenhum erro cai na marca do Farol.
- O contrato é público: nenhum segredo entra nele. O cliente OIDC é público (PKCE, sem `client_secret`).
- A barra de abas sai de `abas`. As rotas das outras organizações ficam em `apps/app/src/app-<id>/`, escolhida pela opção `root` do `expo-router`. O export web gera um arquivo por rota, então uma tela da Rede em `src/app/` entraria no build do Farol. Tela comum mora em `src/app/` e é reexportada.

### Exceção: push por APNs e FCM (D6)

O kit evita depender de serviço de terceiro para falar com as pessoas. O push no celular é a exceção: o iOS só entrega notificação pelo APNs, da Apple, e o Expo Notifications usa o FCM, do Google, no Android. Aceitamos a dependência com estes limites:

- só recebe quem consentiu com o canal "push", e a recusa não tira nenhuma função do app;
- o conteúdo passa por terceiros, então a mensagem não leva dado pessoal nem texto de conversa;
- na web não há essa dependência de conta: WebPush com chave VAPID própria (a entrega ainda passa pelo serviço do navegador).

## Consequências

- Uma tela comum é feita uma vez e chega às três plataformas. A Rede ganha Android e iOS sem outro app.
- O build do Farol é protegido por `scripts/app-org/compara-farol.sh`, que refaz o export e compara a lista de arquivos e o `index.html` com a referência de `63a2e58`. Ele não compara o conteúdo do JavaScript, que muda de hash a cada edição; o comportamento fica com os testes.
- O app da Rede passa a precisar de um servidor Node. O Farol continua estático, no nginx.
- A imagem da Rede publicada hoje em `agenda.soberania.digital` sai deste mesmo código com `EXPO_PUBLIC_ORG=rede`. Depois do merge, ela passa a ter as abas novas. O destino desse endereço precisa ser decidido antes do merge na `main`.
- O `/app` em Astro continua no ar até a troca (T15), depois do congelamento do Farol (25/01 a 15/02/2027), com volta rápida para a imagem antiga.
- Organização nova pede um JSON, uma pasta de rotas, uma pasta web e uma linha em `public.organizacoes`.

## Alternativas consideradas

- **Manter a P2 do ADR-0015 (dois apps, um abre o outro):** recusada. São dois códigos para as mesmas telas, e a Rede fica fora das lojas.
- **Levar o app em Astro às lojas dentro de um WebView:** recusada. Perde o nativo (ADR-0005) e corre risco na revisão da Apple.
- **Um app só, com escolha da organização ao abrir:** já recusada no kit. Tira a marca da organização.
- **Um fork por organização:** recusada. As versões divergem.
- **Contrato numa tabela do Supabase:** recusada. A marca, o ícone e o identificador de loja são fixados no build, antes de haver rede.
- **Rotas da Rede em `src/app/`, escondidas no Farol:** recusada. Mudaria os arquivos do build do Farol.
