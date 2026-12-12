import type { ExpoConfig } from "expo/config";

const variants = {
  development: { id: "br.com.farol.cultura.dev", name: "Farol Dev" },
  preview: { id: "br.com.farol.cultura.preview", name: "Farol Preview" },
  production: { id: "br.com.farol.cultura", name: "Farol da Cultura" },
} as const;
const variant = process.env.APP_VARIANT ?? "development";
if (!(variant in variants)) throw new Error(`APP_VARIANT inválida: ${variant}`);
const selected = variants[variant as keyof typeof variants];

// Deep links (E1.7/E2.2): habilitados automaticamente quando EXPO_PUBLIC_WEB_URL
// HTTPS for definido no build (sem fixar domínio de produção antes do gate humano).
function hostWebPublico(bruto: string | undefined): string | null {
  if (!bruto) return null;
  try {
    const url = new URL(bruto);
    return url.protocol === "https:" && url.hostname ? url.hostname : null;
  } catch {
    return null;
  }
}
const webHost = hostWebPublico(process.env.EXPO_PUBLIC_WEB_URL);

const config: ExpoConfig = {
  name: selected.name,
  slug: "farol-da-cultura",
  owner: "lpirola",
  extra: { eas: { projectId: "e0eb648f-ab50-41a1-b980-601872a81120" } },
  version: "0.1.0",
  platforms: ["ios", "android", "web"],
  // SPA: um index.html servido com fallback, como o painel. A agenda é buscada
  // no cliente e /evento/[id] é dinâmico; pré-renderizar (static) não traria dados.
  web: { output: "single" },
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: selected.id,
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: selected.id,
    supportsTablet: true,
    ...(webHost ? { associatedDomains: [`applinks:${webHost}`] } : {}),
  },
  android: {
    package: selected.id,
    ...(webHost
      ? {
          intentFilters: [
            {
              action: "VIEW",
              autoVerify: true,
              data: [
                { scheme: "https", host: webHost, pathPrefix: "/evento" },
                { scheme: "https", host: webHost, pathPrefix: "/avisos" },
              ],
              category: ["BROWSABLE", "DEFAULT"],
            },
          ],
        }
      : {}),
  },
  plugins: ["expo-router", "expo-localization", "expo-dev-client"],
  experiments: { typedRoutes: true, reactCompiler: true },
};
export default config;
