@../../AGENTS.md

## Específico de `packages/tokens`

<!-- omh:agent-instructions:begin -->
- Fonte única de cor: edite `tokens.json` (e `src/` se mudar o formato), nunca `dist/`. Regenere com `pnpm --filter @farol/tokens build` e versione `dist/native.ts` + `dist/theme.css` junto; `test/theme.test.ts` falha se o `dist` divergir do gerador.
- Único lugar do repo onde hex é permitido (plugin GritQL `no-hex-color` exclui `packages/tokens/**`). Exceção conhecida fora daqui: a cor creme repetida em `apps/app/app.config.ts`.
- Lint próprio: `pnpm --filter @farol/tokens lint` (`biome ci --vcs-use-ignore-file=false`, porque o `.gitignore` da raiz ignora `dist/`; `biome.json` local liga `tailwindDirectives`).
- Testes cobrem contraste, schema, nomes shadcn e round-trip OKLCH: `pnpm --filter @farol/tokens test`.
<!-- omh:agent-instructions:end -->
