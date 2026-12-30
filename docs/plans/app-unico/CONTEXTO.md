# Contexto compartilhado: execução do app único (fase 1, web)

Status: **Vigente** durante a execução do plano `docs/plans/2026-12-29-app-unico-expo.md`.
Todo nó lê este arquivo inteiro antes de começar.

## Onde trabalhar

- **Árvore do run (W):** `/mnt/data/code/farol/farol-da-cultura/.worktrees/app-unico`, branch `bot/app-unico`. Base do run para diffs e revisão: `63a2e58` (`origin/main` em 29/12/2026; os primeiros commits do branch são só documentos do plano).
- **Nunca** mexer no checkout principal `/mnt/data/code/farol/farol-da-cultura` (tem trabalho de Lucas sem commit), nem nos outros worktrees.
- **App Astro de hoje (só leitura):** `/mnt/data/code/soberania-digital/website-soberania-digital/.worktrees/agenda-farol` (branch `feat/agenda-farol` = publicado + agenda). Para a versão publicada: `git -C /mnt/data/code/soberania-digital/website-soberania-digital/new-website show deploy-rede:<caminho>`. Nunca `git checkout`/`switch` nesses repositórios.
- **Juízes e2e (E):** `/mnt/data/code/soberania-digital/planejamento/integracao/e2e/`. Playwright: `PLAYWRIGHT_MODULE=/mnt/data/code/soberania-digital/crm/node_modules/playwright/index.mjs`. Rodar com `node --test <spec>`. Mudanças em E: só nos arquivos que o nó lista no escopo, **sem commit** (o pai commita no repositório `planejamento`). Os specs existentes são o juiz: adaptar só o necessário para o servidor novo (ex.: como subir o app), nunca afrouxar uma asserção.

## Regras do repositório

- Ler `AGENTS.md` da raiz e o `CLAUDE.md` de cada pasta antes de editá-la. Nunca editar `AGENTS.md` nem `CLAUDE.md` (vai para aprovação humana e trava o nó): se precisar, escreva o texto no handoff.
- Lint único: `pnpm biome ci .`. Tipos e testes: `pnpm turbo run typecheck test` (sem `--affected`). Testes em vitest. O Biome também formata Markdown: depois de escrever um `.md`, rode `pnpm biome format --write <arquivo>`.
- **Nunca** `git stash` (o stash é compartilhado com o checkout principal de Lucas).
- Commits em português, um por nó (ou poucos), **só dos caminhos do escopo**: `git commit -F <arquivo-de-mensagem> -- <caminhos>`; mensagem em `~/.hermes/cache/scratch/app-unico/msg-<nó>.txt` (`mkdir -p` antes). Tentar de novo se der `index.lock`.
- **Nunca** `git push`, abrir PR, criar repositório ou mexer em produção. O pai faz o push de `bot/app-unico`.
- Nenhum segredo em arquivo versionado, log, handoff ou saída de comando.
- Documento novo declara status no topo (`Vigente` / `Histórico` / `Stub`).

## O Farol não pode mudar

O build sem `EXPO_PUBLIC_ORG` (ou `farol`) continua `web.output: "single"`, sem `baseUrl`, com as mesmas abas e o mesmo `index.html` (salvo nomes de bundles). Conferência: `bash scripts/app-org/compara-farol.sh` (criado na T0). Ele exporta a web do Farol nesta árvore e compara a lista de arquivos e o `index.html` (com os nomes de bundles normalizados) com a referência versionada em `scripts/app-org/referencia-farol/`, que a T0 gera **antes de qualquer mudança**, a partir do código de `63a2e58`. Todo nó roda isso antes de terminar.

## Contrato de caminhos do app da Rede (web, `baseUrl` `/app`)

Os specs esperam exatamente:

- `/app/` (Início), `/app/login`, `/app/callback`, `/app/logout`, `/app/minha-rede`, `/app/participar`, `/app/conversar`, `/app/offline`, `/app/api/xmpp-token`.
- Atributos: `[data-entrar]`, `[data-nome]`, `[data-espaco]`, `a[data-novo]`, `a[data-conversar]`, `[data-offline]`, `[data-erro]`, `[data-nav]` (no react-native-web: prop `dataSet`).
- Sessão em cookie `httpOnly`, `Secure` quando https, `SameSite=Lax`, `Path=/app`. O id_token nunca aparece no HTML.

## Servidor local e e2e

- Só um servidor por vez na porta **4321** (é o único redirect local que o Dex de produção aceita: `http://localhost:4321/app/callback`).
- A T1 cria `apps/app/scripts/e2e-rede.sh <spec> [<spec>...]`: exporta a web com `EXPO_PUBLIC_ORG=rede`, sobe o servidor express em 4321 com as variáveis abaixo, roda os specs com `BASE_URL=http://localhost:4321` e **derruba o servidor com `trap` no sucesso e na falha**. Os nós seguintes usam esse script (e podem estendê-lo).
- Variáveis do servidor (nunca impressas, nunca gravadas em arquivo versionado):
  - `APP_OIDC_ISSUER=https://auth.caicara.dev`, `APP_OIDC_CLIENT_ID=app-rede`, `OIDC_CONNECTOR_ID=decidim` (os specs entram por Dex → Decidim com as contas de teste);
  - `APP_SESSION_KEY`: gerar por execução (`openssl rand -base64 32`), em memória;
  - `XMPP_JWT_KEY`: campo `k` do JWK do Secret `ejabberd-jwt` no namespace `ejabberd`, lido na hora: `kubectl get secret ejabberd-jwt -n ejabberd -o json | jq -r '.data | to_entries[0].value' | base64 -d | jq -r .k`, direto para uma variável de ambiente; nunca ecoar. Leitura só; nunca escrever no cluster.
  - Os demais (Decidim, Mapas, XMPP) seguem os padrões de `src/lib/app/config.ts` do Astro; leia de lá.
- Contas de teste: `~/.config/decide-test-accounts/teste-rede-{1,2}` (os specs leem sozinhos; nunca imprimir).
- Supabase local do Farol: **não subir** (pesado demais neste nó). Onde um spec precisa do contrato JSON-LD do Farol, usar um servidor HTTP falso em node que responde a RPC com a fixture de `E/fixtures/farol-agenda.mjs`.

## Guarda de memória (obrigatória)

Esta máquina é nó de produção do k3s. Antes de cada `expo export`, `expo start`, servidor ou navegador de teste:

```
free -m | awk '/^Mem:/{print $7}'   # disponível, em MiB
free -m | awk '/^Swap:/{print $3}'  # swap usado, em MiB
```

- Só começar com **disponível ≥ 3000 MiB** e **swap usado ≤ 10000 MiB**. Abaixo disso: escrever no handoff `PARKED: memória <disponível>/<swap> MiB` e parar, sem tentar de novo.
- `expo export` sempre com `--max-workers 2` e `NODE_OPTIONS=--max-old-space-size=2048`.
- Durante a execução, se o disponível cair abaixo de 1200 MiB, matar o próprio processo pesado e parar com `PARKED:`.
- Nada de emulador Android nesta fase. Nada de Docker, salvo `docker run --rm` com `timeout`.
- Temporários: apagar arquivo por arquivo; nada de `__pycache__` deixado na árvore.

## Lições de nós anteriores

(o pai acrescenta aqui, a cada nó aceito, o que os próximos precisam saber)
