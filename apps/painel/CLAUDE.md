@../../AGENTS.md

## Específico de `apps/painel`

Painel administrativo separado do aplicativo público. D6 revisada em 16/11/2026: React-admin padrão + ra-supabase (ver `docs/adr/0008-plataforma-unificada.md`; `0006-painel.md` é histórico do Refine). Hoje cobre curadoria mínima (S0.4): login por código, coletados com aprovação individual/em lote, exportação CSV `mapas-eventos-v1`, instâncias oficiais, cobertura por fonte e Carnaval; a prova U0.3 é histórico (ver `README.md`). O painel opera coleta, curadoria, preparação de envio e confirmação na API institucional; nunca publica registro coletado direto na agenda (ADR-0009). Não importar Expo/React Native nem `@farol/i18n` inteiro.

<!-- omh:agent-instructions:begin -->
- Rodar: `pnpm painel:local` (raiz) prepara curador e código de login no Supabase local; depois `VITE_SUPABASE_URL=… VITE_SUPABASE_PUBLISHABLE_KEY=… pnpm --filter @farol/painel dev` (`127.0.0.1:5173`). Só chave publicável em `VITE_*`.
- Textos do painel ficam em `src/mensagens.ts` (pt-BR próprio, sem `expo-localization`); não use `@farol/i18n` aqui.
- Instâncias oficiais dependem da Edge Function: `pnpm supabase functions serve instancias-oficiais` aberto em outro terminal. Sincronizar fica desligado sem `FAROL_SYNC_MANUAL=true`; só ligue em ambiente autorizado.
- Testes `pnpm --filter @farol/painel test` (vitest em `test/`); o job `check` do CI também exige `pnpm --filter @farol/painel build`.
- Exportação CSV e aprovação são RPCs SQL (`gerar_exportacao_mapas`, gate de versão); mudança de contrato pede migração + pgTAP em `supabase/tests/`.
<!-- omh:agent-instructions:end -->
