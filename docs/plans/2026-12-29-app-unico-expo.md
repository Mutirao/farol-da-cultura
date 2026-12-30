# Plano: o app único em Expo, com todas as funcionalidades do app da organização

Status: **Vigente.** Aceito por Lucas em 29/12/2026, com as decisões recomendadas (D1 a D6).

Referências:

- conceito: `soberania-digital/planejamento/SUPER-APP-MESTRE.md` (repositório `mutirao/planejamento-soberania-digital` no Forgejo);
- decisões de 29/12/2026: o Farol é peça do app; o app nas lojas segue a mesma configuração de organização; levar o app da organização para este repositório; o Decidim e o Mapas vão ter login pela Conta da Rede (Dex) e ActivityPub.
- contexto compartilhado da execução: `docs/plans/app-unico/CONTEXTO.md`.

## Pedido

Implementar **um app só**, em Expo, neste repositório, com todas as funcionalidades do app da organização. Ele sai no navegador, no Android e no iOS a partir do mesmo código. Cada organização é uma configuração.

**Objetivo além do pedido:** a Rede (e depois as organizações do piloto) passa a ter um único app, mantido num lugar só, e o Farol deixa de ser um app à parte. Quem usa hoje o `/app` da Rede não reinstala nada e não perde nada. O `farol.app.br` continua igual.

## Fatos observados (29/12/2026)

### Este repositório (`origin/main`, 63a2e58)

- **App:** Expo SDK 58 com expo-router e react-native-web, plataformas `ios`, `android` e `web`, com `web.output: "single"` (estática, servida por nginx em `deploy/`). Abas: Início, Agenda, Mapa, Favoritos e Conta.
- **Organização no build:** `EXPO_PUBLIC_ORG`. `app.config.ts` cadastra a marca (`rede`); `src/org/recorte.ts` lê `public.organizacoes` e trata organização inexistente como erro; testes em `test/org.test.ts`; identificador de loja `br.com.farol.cultura.<org>`.
- **Regras (`AGENTS.md`):** único lint `pnpm biome ci .`; máximo nativo no Expo (ADR-0005); Expo Observe; RLS e pgTAP em toda tabela nova; nenhum segredo em `app.config.ts` ou `eas.json`.
- **ADR 0015:** P2 diz que o app do kit abre o Farol; esta migração inverte isso (ADR-0016, T0). Congelamento de 25/01 a 15/02/2027.

### O `/app` da Rede de hoje (Astro, repositório `new-website`)

- Publicado do branch `deploy-rede` (0eb773f, PWA). A agenda na tela inicial está em `feat/agenda-farol` (c10a1c0), fora do `deploy-rede`.
- Cerca de 1.130 linhas: `src/pages/app` (index, login, callback, logout, minha-rede, participar, conversar, offline, api/xmpp-token) e `src/lib/app` (oidc, session, xmpp, decidim, agenda, config).
- No servidor: troca do código OIDC no Dex com PKCE e cookie `httpOnly`; JWT do XMPP assinado com `XMPP_JWT_KEY`; GraphQL público do Decidim; contrato JSON-LD do Farol com cache de 300 s.
- **Juízes:** `planejamento/integracao/e2e/app-{perfil,participar,chat,pwa,agenda}.spec.mjs` (Playwright contra `BASE_URL`), verdes contra produção em 23/12/2026. Usam `[data-entrar]`, `[data-nome]`, `[data-espaco]`, `a[data-novo]`, `a[data-conversar]`, `[data-offline]`, `[data-erro]`, `[data-nav]`; o react-native-web gera esses atributos pela prop `dataSet`.
- **Dex:** cliente `app-rede` público (code + PKCE), redirects `http://localhost:4321/app/callback`, `https://rede.caicara.dev/app/callback`, `https://rede.soberania.digital/app/callback`; comparação exata.

### Documentação externa

- Expo SDK 58: API routes (`+api.ts`), `web.output: "static"` com `apiRoutes`, servidor Node com `expo-server/adapter/express`; o nativo chama as mesmas rotas pela `origin` configurada (docs.expo.dev/router/web/api-routes).
- App Store, diretriz 4.2.6: app feito de modelo é recusado se não for enviado pela dona do conteúdo (afeta D3).

## Decisões (aceitas em 29/12/2026)

| #   | Decisão                                                                                                                                                              |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | API routes do Expo (`static` + `apiRoutes`), servidor Node com o adaptador express, no mesmo repositório; o nativo chama as mesmas rotas                             |
| D2  | JSON versionado por organização em `packages/tokens/org/<id>.json` (marca, abas, peças, domínio, cliente OIDC); o recorte de dados continua em `public.organizacoes` |
| D3  | Lojas só do Farol e da Rede, pela conta da Mutirão; outras organizações depois                                                                                       |
| D4  | Conversar no celular por componente DOM do Expo (`"use dom"`) com o Converse.js                                                                                      |
| D5  | Endereço web do app da Rede: `rede.soberania.digital/app/` (`baseUrl` `/app`)                                                                                        |
| D6  | Expo Notifications só com o consentimento do canal "push"; na web, WebPush com VAPID                                                                                 |

## Fora do escopo

Lojas das outras organizações; transmitir pelo celular; o Publicador; o app Flutter legado e o `idm-api`; login no app público do Farol; arte de ícone e splash.

## Gates humanos

- PR no Dex de produção (redirect do app nativo, T7).
- Troca do `/app` publicado (T15): depois de 15/02/2027, com volta rápida para a imagem Astro.
- Envio à loja (T14).
- Merge na `main` deste repositório.

## Tarefas

"Spec" é um arquivo de `planejamento/integracao/e2e/` rodado pelo `apps/app/scripts/e2e-rede.sh` (criado na T1) contra o servidor local em `http://localhost:4321/app`.

| Id  | Tarefa                                                                            | Pronto quando                                                                                                                                                                  |
| --- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T0  | Contrato de organização único (D2) e ADR-0016                                     | testes verdes; `org.test.ts` falha com o JSON de `rede` sem `abas`; export web sem `EXPO_PUBLIC_ORG` igual à base, salvo nomes de bundles (`scripts/app-org/compara-farol.sh`) |
| T1  | Servidor, sessão e Minha Rede básica (D1, D5; inclui a antiga T4)                 | `app-perfil.spec` 4/4; com `farol` o export continua `single`                                                                                                                  |
| T2  | Participar                                                                        | `app-participar.spec` 4/4; Decidim fora mostra `[data-erro]`                                                                                                                   |
| T3  | Conversar (D4)                                                                    | `app-chat.spec` 3/3                                                                                                                                                            |
| T5  | Início com a agenda da organização                                                | `app-agenda.spec`                                                                                                                                                              |
| T6  | PWA                                                                               | `app-pwa.spec` 4/4                                                                                                                                                             |
| T7a | Bancada nativa (Maestro, emulador)                                                | `maestro test maestro/abrir.yaml`                                                                                                                                              |
| T7  | Login nativo (PR no Dex, gate)                                                    | Maestro `login.yaml`                                                                                                                                                           |
| T8  | Participar, Conversar e Minha Rede no celular                                     | três fluxos do Maestro                                                                                                                                                         |
| T9  | Agora                                                                             | vitest (ordem, fonte fora); `app-agora.spec`                                                                                                                                   |
| T10 | Território                                                                        | vitest (recorte); `app-territorio.spec`; Farol igual                                                                                                                           |
| T11 | Minha Rede completa (bloqueada até o endpoint do Mapas que aceita o token do Dex) | `app-perfil.spec` estendido                                                                                                                                                    |
| T12 | Ao vivo                                                                           | `teste_protocolo.py`; Maestro `assistir.yaml`                                                                                                                                  |
| T13 | Notificações (D6)                                                                 | vitest; envio de teste chega                                                                                                                                                   |
| T14 | Build de loja da Rede (envio é de Lucas)                                          | AAB instala e passa `abrir.yaml`                                                                                                                                               |
| T15 | Trocar o `/app` publicado (gate)                                                  | specs contra produção; PWA antigo abre; rollback < 5 min                                                                                                                       |
| T16 | Portão de verificação, por outro agente                                           | ver abaixo                                                                                                                                                                     |

## Execução

- **Fase 1 (web), iniciada em 29/12/2026:** T0, T1 (com T4), T2, T3, T5, T6, T9, T10, duas revisões e o portão. Uma tarefa por vez, porque a máquina é nó de produção do k3s e só um servidor pode ocupar a porta 4321 (redirect do Dex). Branch `bot/app-unico`.
- **Fase 2 (celular):** T7a, T7, T8, T12, T13, T14. Precisa de memória para o emulador e do PR no Dex.
- **Fase 3:** T11 (depende do Mapas) e T15 (depois de 15/02/2027).

## Portão de verificação (T16)

1. `pnpm turbo run typecheck test`, `pnpm biome ci .`, `npx expo install --check`, `npx expo-doctor` e `npx expo export` nas três plataformas, para `farol` e `rede`.
2. Farol intacto (`compara-farol.sh`).
3. Specs web da Rede contra o servidor local.
4. Celular (fase 2): fluxos do Maestro.
5. Revisão do diff com foco em sessão, tokens e recorte.

## Riscos

| #   | Risco                                       | Mitigação                                                                       |
| --- | ------------------------------------------- | ------------------------------------------------------------------------------- |
| R1  | O build da Rede muda o do Farol no Carnaval | T0 e T16 conferem o export do Farol; nenhuma troca de imagem do Farol           |
| R2  | Quebrar o PWA instalado ou o login          | D5 mantém origem, escopo e redirect; T15 ensaia                                 |
| R3  | Limitações das API routes do Expo           | rotas só com `fetch` e `jose`; specs contra o servidor exportado                |
| R4  | Diretriz 4.2.6                              | D3                                                                              |
| R5  | Sessão de uma pessoa aberta a outra         | specs e `sessao.test.ts` cobrem state trocado, token adulterado, cliente errado |
| R6  | Push depende de APNs/FCM                    | só com consentimento; exceção registrada no ADR-0016                            |
| R7  | Componente DOM pesado no celular            | medir no Maestro; alternativa nativa                                            |
| R8  | T11 depende do Mapas                        | bloqueada até o endpoint existir                                                |
| R9  | Memória do nó de produção                   | guarda de memória em `CONTEXTO.md`; uma tarefa por vez                          |

## Review Focus

1. Sessão vencida no meio da conversa, no celular (T7).
2. App de uma organização chamando a API de outra: a rota recusa (T1).
3. Decidim, Listmonk e mucua lentos ao mesmo tempo no Agora: resposta em até 3 s com o que respondeu, sem cache de erro (T9).
4. Celular offline abrindo o Agora: só dado público guardado (T9).
5. Fuso e eventos de vários dias no Agora (T9).
