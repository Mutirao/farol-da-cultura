@../../AGENTS.md

## Específico de `packages/compat-csv`

<!-- omh:agent-instructions:begin -->
- Renderer puro do CSV `mapas-eventos-v1` (29 colunas, `;`, CRLF, BOM UTF-8). A mesma saída é produzida em SQL por `public.gerar_exportacao_mapas` (`supabase/migrations/20261120000200_integridade_curadoria_export.sql`), que é o que o painel chama.
- Paridade byte a byte: `supabase/tests/012_curadoria_exportacao_e_vinculo.test.sql` fixa o SHA-256 da saída deste pacote. Qualquer mudança de formato exige migração nova com a função SQL equivalente e o hash recalculado no pgTAP — senão `pnpm supabase test db` quebra.
- `test/fixtures/mapas-eventos-v1-header.csv` é cópia independente do legado; não a derive de `MAPAS_EXPORT_HEADERS`.
- Testes: `pnpm --filter @farol/compat-csv test`.
<!-- omh:agent-instructions:end -->
