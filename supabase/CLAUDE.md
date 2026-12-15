@../AGENTS.md

## Específico de `supabase/`

- CLI fixado em `3.1.0`, instalado como devDependency do workspace (`pnpm supabase <comando>`).
- `config.toml`: Postgres 17, `auto_expose_new_tables = false` (GRANT explícito obrigatório em toda migração com RLS — padrão da skill `farol-rls`).
- Hospedado: plano Free, projeto único `farol-dev` em `sa-east-1`. Sem `farol-hml`. Projeto Free pausa após ~7 dias de inatividade.
- Nenhum `supabase db push` nesta fase — permissão negada explicitamente em `.claude/settings.json`, inclusive via `npx`/`pnpm exec`/`pnpm dlx`.
- `service_role` nunca no cliente; MCP `supabase-dev` é `read_only=true` com `project_ref` vindo de variável de ambiente, nunca hardcoded.

- Leitura pública em JSON-LD (ADR-0013, `docs/contrato-schema-org-v1.md`): `agenda_{eventos,espacos,categorias}_jsonld` são `security invoker` (a RLS decide); os normalizadores moram em `jsonld.*`, schema que o PostgREST não expõe e o `anon` só usa por `grant` explícito. O pin do vocabulário schema.org está em `tests/020_contrato_jsonld.test.sql` e se confere com `node scripts/contrato/verificar-vocabulario.ts`.

<!-- omh:agent-instructions:begin -->
- Migração nova: `migrations/AAAAMMDD000N00_nome_em_snake.sql` (sequência por dia, ex. `20261212000100_agenda_atualizada_em.sql`); teste pgTAP no próximo `tests/NNN_nome.test.sql`, entre `begin;`/`select plan(n);` e `rollback`.
- `migrations/20261117000100_raspagem_baseline.sql` é gerada por `scripts/migracao/gerar-baseline.ts` a partir do checkout legado `raspagem-farol`; não edite à mão. O teste `scripts/migracao/test/baseline.test.ts` é pulado sem esse checkout.
- `pnpm supabase db reset` reaplica migrations + `seed.sql` e apaga o que `pnpm painel:local` criou (curador, exemplos) — rode o bootstrap de novo depois.
- `pnpm supabase test db` usa o banco local de desenvolvimento (`54322`); `pnpm e2e:esqueleto` usa outra pilha em `+10000`.
- Edge Function local: `pnpm supabase functions serve instancias-oficiais` (Deno, `functions/instancias-oficiais/deno.json`).
- Paridade do CSV: `tests/012_curadoria_exportacao_e_vinculo.test.sql` fixa o SHA-256 gerado por `@farol/compat-csv`; mudar `gerar_exportacao_mapas` ou o renderer exige mudar os dois e recalcular o hash.
<!-- omh:agent-instructions:end -->
