import type { ExpoConfig } from "expo/config";

const variants = {
  development: { id: "br.com.farol.cultura.dev", name: "Farol Dev" },
  preview: { id: "br.com.farol.cultura.preview", name: "Farol Preview" },
  production: { id: "br.com.farol.cultura", name: "Farol da Cultura" },
} as const;
const variant = process.env.APP_VARIANT ?? "development";
if (!(variant in variants)) throw new Error(`APP_VARIANT inválida: ${variant}`);
const selected = variants[variant as keyof typeof variants];
// Build de loja: sem as ferramentas de desenvolvimento e só com as permissões que o app usa.
const producao = variant === "production";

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

// Creme da marca (`farol.cream` em packages/tokens). Este arquivo roda no carregador de config
// do Expo/EAS, que não importa TypeScript do workspace; por isso o valor é repetido aqui.
// biome-ignore lint/plugin: cor de marca duplicada de packages/tokens por limitação do carregador de config.
const CREME = "#FDF3F1";

const config: ExpoConfig = {
  name: selected.name,
  slug: "farol-da-cultura",
  owner: "lpirola",
  extra: { eas: { projectId: "e0eb648f-ab50-41a1-b980-601872a81120" } },
  version: "0.1.0",
  platforms: ["ios", "android", "web"],
  // SPA: um index.html servido com fallback, como o painel. A agenda é buscada
  // no cliente e /evento/[id] é dinâmico; pré-renderizar (static) não traria dados.
  // O HTML (título, idioma, descrição, ícones e tags de compartilhamento) vem de public/index.html.
  web: { output: "single", favicon: "./assets/images/favicon.png" },
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: selected.id,
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: selected.id,
    supportsTablet: true,
    // Só HTTPS padrão do sistema: dispensa a pergunta de exportação de criptografia a cada envio.
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
    ...(webHost ? { associatedDomains: [`applinks:${webHost}`] } : {}),
  },
  android: {
    package: selected.id,
    adaptiveIcon: {
      foregroundImage: "./assets/images/adaptive-icon-foreground.png",
      monochromeImage: "./assets/images/adaptive-icon-monochrome.png",
      backgroundColor: CREME,
    },
    // O modelo do Expo ainda declara armazenamento e sobreposição de tela; o app só usa
    // localização e internet, e a Play pede justificativa para o que sobra.
    ...(producao
      ? {
          blockedPermissions: [
            "android.permission.READ_EXTERNAL_STORAGE",
            "android.permission.WRITE_EXTERNAL_STORAGE",
            "android.permission.SYSTEM_ALERT_WINDOW",
          ],
        }
      : {}),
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
  plugins: [
    "expo-router",
    "expo-localization",
    // Cliente de desenvolvimento só nas variantes de desenvolvimento: no build de loja ele deixaria
    // no Info.plist as frases de rede local e movimento, sem uso no app.
    ...(producao ? [] : ["expo-dev-client"]),
    [
      // Sem a chave de uso, o iOS derruba o app ao pedir a localização (e a App Store recusa).
      // Só "enquanto em uso": as chaves "sempre" (com texto genérico) ficam de fora.
      "expo-location",
      {
        locationWhenInUsePermission:
          "O Farol usa a sua localização para mostrar eventos perto de você. Ela fica só no aparelho e não é enviada.",
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        // Sem localização em segundo plano, não há uso de atividade de movimento.
        motionUsagePermission: false,
      },
    ],
    [
      // Splash nativo com a marca (antes do app abrir); as boas-vindas do app vêm depois.
      "expo-splash-screen",
      {
        image: "./assets/images/splash-icon.png",
        imageWidth: 200,
        backgroundColor: CREME,
      },
    ],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
};
export default config;
