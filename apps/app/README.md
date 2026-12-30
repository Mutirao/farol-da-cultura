# Farol da Cultura — aplicativo público

O produto contempla **Android, iOS e web**, conforme o
[ADR-0009](../../docs/adr/0009-ecossistema-institucional.md) e a trilha U8 do
[plano unificado](../../docs/PLANO-UNIFICADO-2026-11-16.md). A base atual é Expo
SDK 58, com alvos Android, iOS e web (ver "Web" abaixo). O painel
administrativo é outra aplicação e não substitui esse alvo público. A hospedagem
do build web acompanha o modelo do painel, com artefato e domínio próprios.

Estado atual: cinco abas (Início, Agenda, Mapa, Favoritos, Perfil) na identidade
visual do Figma de 12/2026. Boas-vindas (`/splash`) só na primeira abertura
nativa; Início com busca, atalhos e seções por perto; Agenda com chips dos
filtros ativos e folha de filtros; evento com ingresso, rotas por carro,
transporte público, bicicleta e a pé, e convite editável (WhatsApp, copiar link);
favoritos locais; locais abertos no app de mapas; Perfil com termos, privacidade
e Sobre. Ainda não tem mapa embutido, login ou notificações. As telas novas foram
conferidas no navegador e em testes de unidade; falta conferi-las em aparelho
Android e iOS.
Os textos vêm de `@farol/i18n` (i18next,
expo-localization, fallback pt-BR); o tint vem de `@farol/tokens/native`,
exportado de `packages/tokens/dist/native.ts`.

A agenda pública deve ser uma projeção das informações confirmadas nas APIs
institucionais de Mapas Culturais. Preparação de scraping fica restrita ao
painel/operação. O importador existente cobre Ceará; múltiplas instâncias e
cidades exigem contratos próprios. Ver [ontologia e fluxo](../../docs/ONTOLOGIA-E-FLUXO.md).

## Desenvolvimento

Na raiz, rode `pnpm install`. Neste diretório:

```sh
npx expo start --dev-client
npx expo install --check
npx expo-doctor
npx expo export --platform android --platform ios
pnpm typecheck
```

### Agenda e dados locais

Suba o Supabase local (`pnpm supabase start` na raiz). Em `apps/app/.env.local`
(ignorado pelo git), configure `EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`
e `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` com a chave **pública** do projeto local.
Nunca use chave secreta ou `service_role` no app.

Para acessar o Metro e a API pelo USB:

```sh
adb reverse tcp:8081 tcp:8081
adb reverse tcp:54321 tcp:54321
APP_VARIANT=development npx expo start --dev-client --port 8081
```

Refaça os redirecionamentos se desconectar/reconectar o cabo. Os dados fictícios
vêm do seed; a importação de dados reais é descrita em `workers/coleta/README.md`.
Os favoritos usam um arquivo privado do app; só substituem a versão anterior
após completar a gravação. Não migram favoritos nem contas do app antigo.

`pnpm test` testa filtros, fuso, validação HTTP e persistência local com mocks.
Não substitui teste de componentes no aparelho. Evidência e limites da entrega:
[`docs/relatorios/app-mobile-android.md`](../../docs/relatorios/app-mobile-android.md).

Dependências nativas devem ser instaladas com `npx expo install <pacote> --pnpm`.
O template foi criado com `default@sdk-58 --no-agents-md --no-install`; a flag
foi confirmada no `create-expo-app --help` e nenhum AGENTS.md/CLAUDE.md foi gerado.
`expo-symbols` e `@expo/ui` foram instalados explicitamente.

### Web

`web.output` é `single`: o export gera um `index.html` e os bundles em
`_expo/`, servidos por qualquer servidor estático **com fallback de SPA**
(toda rota desconhecida devolve `index.html`, senão `/evento/62` recarregado dá
404). As variáveis `EXPO_PUBLIC_*` são embutidas no bundle durante o export.

```sh
npx expo start --web                    # desenvolvimento, com .env.local
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<chave publishable local> \
  npx expo export --platform web --output-dir dist
```

No navegador, os favoritos ficam no `localStorage` da origem
(`src/agenda/favoritos.web.ts`), com o mesmo contrato do arquivo nativo
(`test/favoritos.contrato.ts`); não são compartilhados com o app instalado.
Comportamento verificado no navegador: abas nativas viram barra de abas web;
localização negada mantém a ordem por data; sem `navigator.share` o botão
Compartilhar não faz nada e `Alert.alert` não mostra aviso (no-op no
react-native-web), assim como o aviso de falha de leitura/gravação dos favoritos.

### Organização do kit (`EXPO_PUBLIC_ORG`)

Sem a variável, vazia ou `farol`, o build é o do Farol. Com `rede`, a agenda é o recorte da Rede
(ADR-0015) e a marca é a dela. Slug sem marca cadastrada faz o build falhar.

```sh
EXPO_PUBLIC_ORG=rede npx expo export --platform web
```

- Marca (nome e cores), abas, domínio, cliente OIDC, fuso e fontes: `packages/tokens/org/<id>.json`,
  validado por `packages/tokens/src/org.ts`. Textos: `packages/i18n` (o que cita a marca vai em
  `textosPorOrg`).
- Rotas do app da organização: `src/app-<org>/` (na Rede, `src/app-rede/`). Tela comum mora em
  `src/app/` e é reexportada ali.
- HTML inicial, prévia de link e manifest: `public-rede/`, escolhida por `app.config.ts`. Mudança
  de estrutura em `public/index.html` vale também para `public-rede/index.html`; `org.test.ts`
  falha se divergirem. No app da organização, `public-rede-app/` (manifest servido na raiz, com
  escopo `./`, e ícones em `pwa/`) substitui essa pasta no build, para a agenda continuar com os mesmos arquivos.
- **Pendente de arte da Rede:** ainda são os do Farol o ícone e a splash nativos (`assets/images`)
  e, em `public-rede/`, `favicon.ico`, `apple-touch-icon.png` e `icon-*.png`. A `og-image.png` da
  Rede é provisória, só com o nome em texto.
- `pnpm web:publicar` recusa outra organização: ele publica o site do Farol.
- Esse build é o site `agenda.soberania.digital`. `bash apps/app/scripts/compara-agenda-rede.sh`
  confere que ele não mudou em relação ao código de 63a2e58.

### App da organização (`EXPO_PUBLIC_SUPERFICIE=app`)

Com `EXPO_PUBLIC_ORG=rede` e `EXPO_PUBLIC_SUPERFICIE=app`, o build é o app da Rede (ADR-0016): as
abas do contrato, as rotas de `src/app-rede/`, export `static` com API routes e a base `/app`. Sem
a segunda variável, o build continua sendo a agenda acima. No Farol ela não muda nada.

```sh
EXPO_PUBLIC_ORG=rede EXPO_PUBLIC_SUPERFICIE=app npx expo export --platform web
APP_SESSION_KEY="$(openssl rand -base64 32)" node server/index.mts   # http://localhost:4321/app/
```

- Servidor: `server/index.mts` (express e `expo-server`); as variáveis estão na tabela abaixo.
- Login pela Conta da Rede (Dex, PKCE) e sessão em cookie cifrado: `src/servidor/`. A organização
  das rotas de servidor vem de `src/servidor/rede.ts`, não do ambiente: o Expo não embute
  `EXPO_PUBLIC_*` nas API routes.
- "Sair" encerra a sessão no servidor (`src/servidor/revogadas.ts`): o id dela fica recusado até o
  `exp` do cookie, e a cópia do cookie deixa de valer em `/app/api/sessao` e `/app/api/xmpp-token`.
  O registro fica na memória do processo; com `APP_SESSAO_REVOGADAS=<arquivo>` ele é gravado em
  disco e sobrevive ao reinício. **Limite: uma instância.** Réplicas não dividem o registro; antes
  de escalar, ele precisa de um armazenamento comum. A sessão guarda o emissor (`iss`) que a abriu:
  trocar `APP_OIDC_ISSUER` encerra as sessões do emissor antigo.
- `/app/api/xmpp-token` aceita o cookie da sessão ou um id_token no `Authorization` (Bearer). Com o
  cabeçalho presente, vale só ele: vazio, malformado ou de outro esquema (`Basic` de um proxy,
  por exemplo) responde 401. Um proxy na frente do app não pode acrescentar `Authorization`.
- O HTML das páginas vem de `src/app-rede/+html.tsx`; `public-rede/index.html` só vale para a agenda.
- PWA: `/manifest.webmanifest`, `/pwa/*.png`, `/sw.js` (raiz do domínio, mesmos caminhos do PWA
  publicado) e página estática `/app/offline` (`src/app-rede/offline.tsx`). Os estáticos vêm de
  `public-rede-app/`; o service worker é gerado por `src/servidor/pwa.mts` e guarda só a página
  offline, o manifest e os ícones (nunca `/app/api/*`, login, callback ou logout).
- Conversar: o Converse.js sai do próprio app, em `/app/converse/`. `app.config.ts` copia do pacote
  `converse.js` (versão exata) para `public-rede-app/converse/`, fora do git, só os arquivos que a
  tela usa; ao trocar a versão, confira essa lista com o `app-chat.spec`. O servidor manda uma CSP
  (`src/servidor/csp.mts`) que só aceita script da própria origem: script embutido novo em
  `+html.tsx` entra sozinho, pelo hash calculado ao subir.
- Aba Agora: `GET /app/api/agora` (`src/servidor/agora.ts`) junta as `fontes` do contrato
  (`packages/tokens/org/<id>.json`) só em ordem de data, no `fuso` dele: 3 s de prazo e 300 s de
  cache por fonte, e a que falha sai em `indisponiveis`. Fonte `null` não é consultada.
  `APP_FAROL_*`, `APP_DECIDIM_URL`, `APP_LISTMONK_URL` e `APP_MUCUA_URL` trocam os endereços no
  servidor.
- Aba Território: `GET /app/api/territorio` (`src/servidor/territorio.ts`) lista os agentes do Mapas
  que estão no `recorteMapas` do contrato; os espaços vêm da agenda, como no Mapa do Farol. É uma
  lista com "Ver no mapa", sem mapa desenhado (ADR-0016).
- Boletins (Listmonk): desligados na Rede (`fontes.listmonk: null`), porque a instância
  `lista.mutirao.org.br` serve outras organizações e o arquivo público dela não separa por lista.
  Para religar: `fontes.listmonk` com o endereço e `fontes.listmonkLista` com o UUID da lista
  pública da organização; aí só o arquivo daquela lista é lido (`/archive/list/<uuid>.xml`, que
  existe a partir do Listmonk 7; antes disso responde 404 e a fonte aparece como indisponível).
  Sem `listmonkLista`, só aponte `fontes.listmonk` ou `APP_LISTMONK_URL` para uma instância que
  seja só da organização.
- Ponta a ponta: `bash apps/app/scripts/e2e-rede.sh <spec>` exporta, sobe o servidor na porta 4321,
  roda os specs do repositório `planejamento` e derruba o servidor no fim. O resumo traz pass, fail e
  skipped de cada spec, com o motivo de cada teste pulado.

Variáveis do servidor, lidas ao subir ou a cada pedido, nunca no build:

| Variável                                               | Padrão                                     | Para quê                                                                   |
| ------------------------------------------------------ | ------------------------------------------ | -------------------------------------------------------------------------- |
| `APP_SESSION_KEY`                                      | obrigatória                                | **Segredo.** 32 bytes em base64; cifra o cookie da sessão                  |
| `XMPP_JWT_KEY`                                         | sem ela, o token do chat dá 503            | **Segredo.** Chave do ejabberd (campo `k` do JWK)                          |
| `APP_PUBLIC_URL`                                       | a origem do pedido                         | Origem pública; necessária atrás de proxy, senão o cookie sai sem `Secure` |
| `APP_SESSAO_REVOGADAS`                                 | só em memória                              | Arquivo das sessões encerradas; em produção, num volume persistente        |
| `APP_DIST`, `APP_BASE`                                 | `dist`, `/app`                             | Pasta do export e caminho em que o app está montado                        |
| `PORT`, `HOST`                                         | `4321`, `127.0.0.1`                        | Onde o servidor escuta                                                     |
| `APP_OIDC_ISSUER`, `APP_OIDC_CLIENT_ID`                | o contrato                                 | Cliente público no Dex                                                     |
| `OIDC_CONNECTOR_ID`                                    | `decidim`                                  | Conector do Dex; vazia mostra a tela de escolha                            |
| `APP_FAROL_SUPABASE_URL`, `APP_FAROL_SUPABASE_CHAVE`   | sem elas, "Agenda indisponível"            | Supabase do Farol e a chave **publicável** dele                            |
| `APP_FAROL_ORG`, `APP_FAROL_URL`, `APP_AGENDA_LIMITE`  | a do contrato, `https://farol.app.br`, `5` | Recorte, base dos links e número de eventos do Início                      |
| `APP_DECIDIM_URL`, `APP_LISTMONK_URL`, `APP_MUCUA_URL` | o contrato                                 | Endereço de cada fonte                                                     |
| `APP_MAPAS_URL`                                        | `https://mapas.tec.br`                     | Mapas do Território e dos links de Minha Rede                              |
| `XMPP_DOMAIN`                                          | `xmpp.caicara.dev`                         | Domínio do JID no token; a tela usa o endereço fixo de `src/org/xmpp.ts`   |

## Variantes e EAS

| APP_VARIANT                | Android package / iOS bundleIdentifier | Perfil EAS                       |
| -------------------------- | -------------------------------------- | -------------------------------- |
| development (padrão local) | br.com.farol.cultura.dev               | development: dev client, interno |
| preview                    | br.com.farol.cultura.preview           | preview: interno                 |
| production                 | br.com.farol.cultura                   | production: canal production     |

Valores desconhecidos de APP_VARIANT falham explicitamente. Cada perfil define
APP_VARIANT em `eas.json`; os identificadores diferentes permitem coexistência.
Projeto EAS: https://expo.dev/accounts/lpirola/projects/farol-da-cultura

```sh
eas build --profile development --platform android --non-interactive
eas build --profile development --platform ios --non-interactive
```

Typed routes e React Compiler usam `experiments.typedRoutes` e
`experiments.reactCompiler` em `app.config.ts`. O preset Babel do Expo habilita
o compilador automaticamente, sem plugin Babel manual. NativeTabs usa o import
estável `expo-router/native-tabs`, com SF Symbols no iOS e Material no Android.

Referências: [config SDK 58](https://docs.expo.dev/versions/v58.0.0/config/app/),
[native tabs](https://docs.expo.dev/router/advanced/native-tabs/),
[React Compiler](https://docs.expo.dev/guides/react-compiler/).

## Evidências F0-07

Veja `docs/evidencias/VERIFY.md` para saídas, códigos de saída, build IDs,
verificação Android e bloqueio iOS. O CI novo `app-ci.yml` verifica as versões,
roda Expo Doctor e exporta Android/iOS/web sem build nativo.
