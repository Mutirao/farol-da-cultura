# Sondagem T4a: login do painel pela Conta da Rede

> **Status:** Histórico: o caminho OIDC foi aposentado em 29/12/2026 pelo [plano de migração para o base.mutirao.org.br](../plans/2026-12-29-farol-no-base-mutirao.md). Relatório de sondagem de 24/12/2026, tarefa T4a do plano "Farol no kit soberano" ([ADR-0015](../adr/0015-farol-no-kit-soberano.md)). Nada aqui foi aplicado ao Farol, ao Supabase hospedado nem ao Dex de produção.

## Resultado

**Funciona, com provedor OIDC customizado do Supabase Auth.** O Dex entra como `custom:conta-rede`, e o painel chama `signInWithOAuth({ provider: "custom:conta-rede" })`. No teste local, a curadora entrou pelo Dex e caiu na conta que já tinha no Supabase. `current_curator()` devolveu o id dela **sem nenhuma mudança de schema**.

Duas condições antes de ir ao ar:

1. **"Confirm email" ligado no Auth.** Com ele desligado, o Supabase trata todo e-mail como verificado. No teste, uma conta do Dex com o e-mail de uma curadora, **não verificado**, entrou como a curadora. O `supabase/config.toml` do Farol está assim hoje (`enable_confirmations = false`). O valor do projeto hospedado não foi conferido.
2. **O gatilho proposto em `auth.identities`** (abaixo). Ele barra e-mail não verificado mesmo se essa opção for desligada um dia, e evita uma conta duplicada.

## Reproduzir

Na raiz do repositório, com Docker, `openssl` e as dependências instaladas:

```sh
node scripts/sondagem-login-kit/reproduzir.ts
```

O comando sobe uma pilha Supabase isolada (portas 556xx) e um Dex v2.46.1, a versão da produção. Depois afirma cada caso, derruba tudo e sai 0 só se todos passarem. Levou cerca de 40 s nesta máquina, com as imagens já baixadas. As senhas e o segredo do cliente são sorteados a cada execução.

| Caso                                       | Resultado observado                                                                     |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| Curadora, e-mail verificado                | Sessão com `curadora@rede.test`, na mesma conta provisionada; `current_curator()` = 1   |
| Não curadora, e-mail verificado            | Tem sessão, mas `current_curator()` = `null`. É o que o `checkAuth` do painel já recusa |
| E-mail de curadora, não verificado no Dex  | Recusado: `provider_email_needs_verification`. Nada é vinculado                         |
| O mesmo caso com "Confirm email" desligado | **Entra como a curadora** (`current_curator()` = 3)                                     |
| O mesmo caso com o gatilho proposto        | Recusado: `Error creating identity`, com a opção ligada ou desligada                    |
| Token de outro emissor ou de outra chave   | Recusado: `Bad ID token`                                                                |
| Token do Dex emitido para outro app        | Recusado: `Unacceptable audience in id_token`                                           |
| Código por e-mail, pedido com PKCE         | Continua entrando; `current_curator()` = 1                                              |

O Dex aceita `emailVerified: false` em `staticPasswords`, então o caso negativo é real, não simulado. O token de "outro emissor" foi forjado com outra chave, porque a chave do Dex não sai dele. Esse caso não separa a checagem do emissor da checagem da assinatura.

## Alternativas

| Caminho                                              | Veredito                    | Evidência                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **(a) OIDC customizado (`custom:`)**                 | **Escolhido**               | Testado. O plano Free aceita até 3 provedores ([doc](https://supabase.com/docs/guides/auth/custom-oauth-providers))                                                                                                                                                                                                                   |
| (a') `[auth.external.keycloak]` apontado para o Dex  | Não funciona por redirect   | Testado: 404. O Auth fixa os caminhos `/protocol/openid-connect/*` ([`keycloak.go`](https://github.com/supabase/auth/blob/v2.197.0/internal/api/provider/keycloak.go)), que o Dex não tem                                                                                                                                             |
| (b) Third-party auth: JWT do Dex direto no PostgREST | Não serve                   | Testado com um PostgREST que confia nas chaves do Dex. Sem a claim `role`, o pedido roda como `anon` (`42501`). Forçando `authenticated`, `auth.uid()` quebra, porque o `sub` do Dex não é UUID (`22P02`). A [doc](https://supabase.com/docs/guides/auth/third-party/custom-oidc) descreve os dois limites. Exigiria reescrever a RLS |
| (c) `signInWithIdToken`                              | Funciona, fica como plano B | Testado com `custom:conta-rede` e com `keycloak`. O painel teria de fazer sozinho o login no Dex (PKCE, `state`, `nonce`) e usar um cliente público                                                                                                                                                                                   |
| (d) Serviço próprio de troca de token                | Descartado, **não testado** | Seria mais um serviço no ar, com a `service_role`, para refazer o que (a) já entrega                                                                                                                                                                                                                                                  |

## Como a curadora é reconhecida

1. O Dex devolve `email` e `email_verified` no `id_token`.
2. Com o e-mail verificado, o Auth procura em `auth.users` uma conta com o mesmo e-mail e vincula a identidade nova a ela ([`linking.go`](https://github.com/supabase/auth/blob/v2.197.0/internal/models/linking.go)).
3. O `auth.uid()` é o mesmo de antes. `private.curator_identities` já o liga a `public.users`, e `current_curator()` funciona como está.

Isso vale para quem já passou por `scripts/provisionar-curador.ts`. Quem está em `public.users` mas nunca foi provisionada entra e é recusada até alguém criar o vínculo. Recomendo manter assim: a permissão continua sendo um ato administrativo. Hoje esse script só aceita banco local, então o vínculo em produção precisa de um caminho próprio.

### Mudança proposta no schema

Só um gatilho, em [`proposta-schema.sql`](../../scripts/sondagem-login-kit/proposta-schema.sql). Ele recusa identidade `custom:conta-rede` sem `email_verified = true`. `current_curator()` não muda. Foi testado apenas no banco descartável. O Supabase hospedado permite gatilhos em `auth.identities` ([changelog](https://supabase.com/changelog/34270-restricting-access-on-auth-storage-and-realtime-schemas-on-april-21-2025)).

## Riscos

| Risco                            | O que acontece                                                                                                                                                               | Tratamento                                                                                                                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E-mail não verificado            | Com "Confirm email" desligado, dá acesso à conta de outra pessoa                                                                                                             | "Confirm email" ligado e o gatilho                                                                                                                                                       |
| Conta duplicada                  | Sem o gatilho, a tentativa não verificada é recusada, mas deixa uma conta sem e-mail presa ao `sub`. Depois de verificar o e-mail, a pessoa cai nessa conta e não é curadora | Com o gatilho a conta não chega a ser criada. Sem ele, é preciso apagar a conta à mão                                                                                                    |
| Confiança nos conectores do Dex  | O vínculo aceita qualquer conector que declare o e-mail verificado: Conta da Rede, GitHub ou Decidim                                                                         | Mandar `connector_id: supabase` leva direto à Conta da Rede, mas não é barreira: a pessoa pode mudar a URL. Para exigir o conector, avaliar o escopo `federated:id` do Dex (não testado) |
| Troca de e-mail na Conta da Rede | Depois do primeiro login, o vínculo segue o `sub`, não o e-mail (lido no código, não testado)                                                                                | Para tirar o acesso, desativar em `public.users`                                                                                                                                         |
| Contas de quem não é curadora    | Cada login cria uma linha em `auth.users`                                                                                                                                    | Aceitável, porque a RLS barra. Desligar cadastros novos também impediria isso (não testado)                                                                                              |
| Mensagem de erro                 | Com o gatilho, a pessoa recebe só `Error creating identity`                                                                                                                  | O painel deve traduzir: "Confirme seu e-mail na Conta da Rede"                                                                                                                           |

**PKCE.** São dois trechos. Entre o Auth e o Dex, o PKCE já vem ligado e não depende do painel. Entre o painel e o Auth, o `supabase-js` usa o fluxo implícito por padrão, e o painel não muda isso hoje. A sondagem testou só PKCE neste trecho. Se a T4 adotar `flowType: "pkce"`, o código digitado continua valendo (testado). Já o link do e-mail, que hoje é o acesso de emergência, passa a exigir o mesmo navegador que pediu o login. Isso precisa de teste na T4.

**Redirect URIs.** São duas listas, e o Dex compara o texto inteiro:

- no Dex, o callback do Auth: `https://<ref>.supabase.co/auth/v1/callback`;
- no Supabase, em "Redirect URLs": o endereço do painel, `https://painel.farol.app.br/**`.

## O que falta para produção (com autorização própria)

**Dex:** cliente confidencial novo. O segredo fica no Secret do Dex e no Supabase, nunca no painel.

```yaml
- id: painel-farol
  name: "Painel do Farol"
  secretEnv: "PAINEL_FAROL_CLIENT_SECRET"
  redirectURIs:
    - "https://<ref>.supabase.co/auth/v1/callback"
```

Falta também a entrada `PAINEL_FAROL_CLIENT_SECRET` em `envVars`, como nos outros clientes.

**Supabase hospedado:** em Auth Providers, criar um provedor OIDC com:

- identificador `custom:conta-rede`;
- issuer `https://id.soberania.digital`, sem barra no fim;
- escopos `openid email profile`;
- `authorization_params: {"connector_id": "supabase"}`.

Conferir "Confirm email" e incluir o endereço do painel em "Redirect URLs".

O clone local do gitops ainda mostra o issuer `auth.caicara.dev` e está 16 commits atrás do remoto. O valor acima veio do `.well-known` público em 24/12/2026. Confira o arquivo atualizado antes de editar.

## Para a T4

- `scripts/sondagem-login-kit/ambiente.ts` exporta `subirAmbiente()`, que sobe a pilha e o Dex. O provedor é cadastrado em `reproduzir.ts` (`cadastrarProvedor`).
- O `config.toml` do CLI 3.1.0 não foi usado para cadastrar o provedor `custom:`; o cadastro é feito pela API de administração (`POST /auth/v1/admin/custom-providers`).
- O Auth recusa emissor sem HTTPS, em loopback ou em IP privado ([`url_validator.go`](https://github.com/supabase/auth/blob/v2.197.0/internal/utilities/url_validator.go)). Por isso o Dex de teste usa certificado próprio e a rede `198.18.77.0/24`. A pilha local comum não alcança um Dex em `localhost`.
- No Playwright, o navegador precisa resolver `dex.sondagem.test` para `127.0.0.1` (`--host-resolver-rules`) e aceitar o certificado (`ignoreHTTPSErrors`). Não testado aqui: a sondagem segue os redirects por HTTP, sem navegador.
- O `supabase-js` 2.119.0 do painel já aceita `custom:` no tipo do provedor.

**Versões medidas:** Supabase CLI 3.1.0, Auth (gotrue) v2.197.0 e Dex v2.46.1. O código do Auth foi lido na mesma v2.197.0.
