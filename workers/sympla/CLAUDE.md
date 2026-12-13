@../../AGENTS.md

## Específico de `workers/sympla`

<!-- omh:agent-instructions:begin -->
Coleta do Sympla (`@farol/sympla`, S0.3 + C1.1–C1.3): grava só em `public.events` como `pending` via `registrar_coleta_minima`/`registrar_coleta_com_lease`; nunca escreve em `eventos`, `eventos_datas` ou `espacos` (ADR-0009). Detalhe em `README.md`.

- Sem rede por padrão: `coletar` lê HTML já baixado, `raspar` (`src/execucao.ts`) só relata e nunca grava, `coletar-rede` só aceita manifesto de fixtures. Tráfego vivo exige `--autorizado` e a decisão humana do plano dos crawlers (§12), ainda pendente — não rode contra o Sympla real.
- Gravação: `SUPABASE_URL` (`https`, ou `http` só em `127.0.0.1`/`localhost`) + `SUPABASE_SECRET_KEY` do Supabase local; caminhos relativos partem de `workers/sympla` (o pnpm roda o script lá).
- Hora sem fuso é `America/Fortaleza` via Temporal; campo ausente fica `null` e vira issue, nunca é inventado.
- `test/fixtures/` é sintética e fica fora do Biome (`biome.json` local). Testes: `pnpm --filter @farol/sympla test` (sem rede); RPCs em `pnpm supabase test db` (`006_coleta_minima`, `011_crawler_job`).
- Scraper novo é pacote próprio em `workers/`, com conector, fixture e testes (skill `farol-connector`), não um arquivo a mais aqui.
<!-- omh:agent-instructions:end -->
