@../../AGENTS.md

## Específico de `workers/coleta`

Sincronização da agenda a partir da API do Mapa Cultural do Ceará (piloto): `src/mapaCultural.ts` + RPC `public.importar_agenda`, cujo guard aceita as fontes full-coverage registradas no banco (`mapa-cultural-ce` é a primeira). Não adicionar Chromium/Crawlee aqui nem reutilizar o snapshot para scraping de cobertura parcial ou instância sem registro, contrato de cobertura e testes (ver `README.md`, `docs/ONTOLOGIA-E-FLUXO.md` e `docs/PLANO-UNIFICADO-2026-11-16.md`). A raspagem legada fica em `/mnt/data/code/farol/raspagem-farol` (`Mutirao/Raspagem-Farol`) e será portada para pacote próprio.

<!-- omh:agent-instructions:begin -->
- Rodar local: `SUPABASE_URL=http://127.0.0.1:54321`, `SUPABASE_SECRET_KEY` de `pnpm supabase status -o json` e `pnpm --filter @farol/coleta importar` (ou `confirmar`). A chave de produção só existe no ambiente `coleta` do GitHub.
- Sem `MAPA_CULTURAL_BASE`, `importar` lê a API real do Mapa Cultural do Ceará; o override só aceita `127.0.0.1`/`localhost` (instância de teste em `scripts/instancia-teste/`). `confirmar` não deve rodar contra o banco local de demonstração.
- A RPC recusa o lote se mais da metade das datas da janela sumir; `PERMITIR_REMOCAO_EM_MASSA=true` só depois de conferir a fonte (input manual de `coleta.yml`).
- `coleta.yml` só agenda com a variável de repositório `COLETA_ATIVA=true` — ativação é decisão humana.
- Testes: `pnpm --filter @farol/coleta test`; as RPCs são cobertas por `pnpm supabase test db`, e a corrente por `pnpm e2e:esqueleto`.
<!-- omh:agent-instructions:end -->
