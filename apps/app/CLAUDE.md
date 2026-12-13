@../../AGENTS.md

## Específico de `apps/app`

- Raiz do Expo Router: `src/app/` (convenção automática do Expo SDK 58 quando existe pasta `src/`).
- 5 abas nativas via `expo-router/native-tabs` (import estável, não `unstable-native-tabs`): `index` (início), `agenda`, `mapa`, `favoritos`, `conta` (perfil), em `src/app/(tabs)/`.
- `app.config.ts` resolve `APP_VARIANT` para os 3 bundle ids; `eas.json` tem os perfis `development`/`preview`/`production`.
- Rota `(dev)/ui-demo.tsx` só é alcançável quando o identificador resolvido é `br.com.farol.cultura.dev` — guard checa `ios.bundleIdentifier ?? android.package` (bug de checar só `ios` foi corrigido em 12/11/2026, PR #13).
- Rótulos de texto vêm de `@farol/i18n`, nunca string fixa em JSX (regra do Biome cobre `apps/**`).
- Metro local: `APP_VARIANT=development npx expo start --dev-client` + `adb reverse tcp:<porta> tcp:<porta>`.

<!-- omh:agent-instructions:begin -->
- Testes: `pnpm --filter @farol/app test` (vitest só em `test/**/*.test.ts`: lógica pura e fronteira HTTP). Controles nativos não têm teste automatizado; exigem aparelho.
- Variante web por arquivo `.web.ts` (ex.: `src/agenda/favoritos.web.ts`, `boasVindas.web.ts`); `test/favoritos.contrato.ts` é o contrato comum de `favoritos.test.ts` e `favoritos.web.test.ts` — mudança de favoritos passa nos dois.
- Env lido de `apps/app/.env.local`: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e, para deep links/`associatedDomains`, `EXPO_PUBLIC_WEB_URL` (só `https`).
- `app.config.ts` roda no carregador do Expo/EAS, que não importa TS do workspace: a cor creme é repetida de `@farol/tokens` com `biome-ignore lint/plugin` — mude nos dois lugares.
- Antes de PR que mexe em dependências: `npx expo install --check` e `npx expo-doctor` (App CI roda ambos e `npx expo export` nas três plataformas).
<!-- omh:agent-instructions:end -->
