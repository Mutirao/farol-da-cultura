import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { ContratoOrg } from "@farol/tokens/org";
import type { ExpoConfig } from "expo/config";

// Organização do app (ADR-0016), fixada no build. Sem a variável (ou `farol`) é o Farol. Este
// arquivo roda no carregador de config do Expo/EAS, que não importa TypeScript do workspace: por
// isso o contrato é lido do JSON, a mesma fonte de packages/tokens/src/org.ts (que o valida).
const tokens = join(__dirname, "../../packages/tokens");
const slugOrg = process.env.EXPO_PUBLIC_ORG || "farol";
if (!readdirSync(join(tokens, "org")).includes(`${slugOrg}.json`))
  throw new Error(`EXPO_PUBLIC_ORG sem marca cadastrada: ${slugOrg}`);
const lerJson = (arquivo: string) =>
  JSON.parse(readFileSync(join(tokens, arquivo), "utf8"));
const { marca, dominio }: ContratoOrg = lerJson(`org/${slugOrg}.json`);
const outraOrg = slugOrg !== "farol";
// Superfície do build de outra organização. Sem a variável é a agenda com a marca dela, igual à
// publicada desde 63a2e58 (mesmas rotas e abas do Farol, SPA). `app` é o app da organização: rotas
// próprias em src/app-<org>, API routes num servidor Node e a base do contrato (`/app`). No Farol a
// variável não muda nada.
const superficie = process.env.EXPO_PUBLIC_SUPERFICIE || "agenda";
if (superficie !== "agenda" && superficie !== "app")
  throw new Error(`EXPO_PUBLIC_SUPERFICIE inválida: ${superficie}`);
const appDaOrg = outraOrg && superficie === "app";

const variants = {
  development: { id: "br.com.farol.cultura.dev", name: "Farol Dev" },
  preview: { id: "br.com.farol.cultura.preview", name: "Farol Preview" },
  production: { id: "br.com.farol.cultura", name: marca.nome },
} as const;
const variant = process.env.APP_VARIANT ?? "development";
if (!(variant in variants)) throw new Error(`APP_VARIANT inválida: ${variant}`);
const farol = variants[variant as keyof typeof variants];

// HTML inicial, prévia de link e manifest não passam pelo Metro: o Expo os copia desta pasta.
// O config é lido antes da cópia, então qualquer `expo export`/`expo start` pega a pasta certa.
// `public-<org>` é a pasta pública da agenda (site publicado, congelada); o app da organização
// usa `public-<org>-app`, com o manifest e os ícones do PWA, para o export da agenda continuar
// com exatamente os mesmos arquivos de antes (scripts/compara-agenda-rede.sh).
if (outraOrg)
  process.env.EXPO_PUBLIC_FOLDER = appDaOrg
    ? `public-${slugOrg}-app`
    : `public-${slugOrg}`;

// Conversar: o Converse.js sai do próprio app, em `<base>/converse/`, e não de um CDN (ADR-0016).
// Vem do pacote fixado no lockfile para a pasta pública do app (fora do git), só com o que a tela
// carrega: idioma pt_BR, sem mapas nem as versões não minificadas. Só escreve o que mudou, porque
// o Expo lê este config várias vezes por export.
if (appDaOrg) {
  const pacote = join(__dirname, "node_modules/converse.js");
  const destino = join(__dirname, `public-${slugOrg}-app/converse`);
  for (const arquivo of [
    "LICENSE",
    "dist/converse.min.js",
    "dist/converse.min.css",
    "dist/emoji.json",
    "dist/libomemo.esm.min.js",
    "dist/curve25519_compiled.wasm",
    "dist/chunkjs/locales/pt_BR-LC_MESSAGES-converse-po.js",
    "dist/chunkjs/locales/dayjs/pt-br-js.js",
    "dist/images/logo/conversejs-filled.svg",
    "dist/images/custom_emojis/converse.png",
    "dist/images/custom_emojis/xmpp.png",
    "dist/sounds/msg_received.mp3",
    "dist/sounds/msg_received.ogg",
    "dist/webfonts/baumans.ttf",
    "dist/webfonts/muli.ttf",
  ]) {
    const de = join(pacote, arquivo);
    const para = join(destino, arquivo.replace(/^dist\//, ""));
    if (existsSync(para) && readFileSync(de).equals(readFileSync(para)))
      continue;
    mkdirSync(dirname(para), { recursive: true });
    copyFileSync(de, para);
  }
}

// Identificador próprio: o app de outra organização nunca se instala por cima do Farol.
const selected = outraOrg
  ? {
      id: `${farol.id}.${slugOrg}`,
      name:
        variant === "production" ? marca.nome : `${marca.nome} (${variant})`,
    }
  : farol;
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

// Fundo do ícone e da splash: a cor clara da organização ou o creme do Farol.
const FUNDO: string =
  marca.cores?.corClara ?? lerJson("tokens.json").palette.farol.cream;

const config: ExpoConfig = {
  name: selected.name,
  slug: "farol-da-cultura",
  owner: "lpirola",
  extra: { eas: { projectId: "e0eb648f-ab50-41a1-b980-601872a81120" } },
  version: "0.1.0",
  platforms: ["ios", "android", "web"],
  // SPA: um index.html servido com fallback, como o painel. A agenda é buscada
  // no cliente e /evento/[id] é dinâmico; pré-renderizar (static) não traria dados.
  // O HTML (título, idioma, descrição, ícones e tags de compartilhamento) vem de public/index.html
  // (public-<org>/index.html no build de outra organização).
  // O app da organização é `static`: uma página por rota mais as API routes (login, sessão), servidas
  // por apps/app/server; o HTML dele vem de src/app-<org>/+html.tsx.
  web: {
    output: appDaOrg ? "static" : "single",
    favicon: "./assets/images/favicon.png",
  },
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
      backgroundColor: FUNDO,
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
    // Cada rota vira um arquivo no build web: as do app da organização ficam em pasta própria
    // (src/app-<org>), senão entrariam no build do Farol, que usa a raiz padrão (src/app).
    appDaOrg
      ? ["expo-router", { root: `src/app-${slugOrg}`, apiRoutes: true }]
      : "expo-router",
    "expo-localization",
    // Cliente de desenvolvimento só nas variantes de desenvolvimento: no build de loja ele deixaria
    // no Info.plist as frases de rede local e movimento, sem uso no app.
    ...(producao ? [] : ["expo-dev-client"]),
    [
      // Sem a chave de uso, o iOS derruba o app ao pedir a localização (e a App Store recusa).
      // Só "enquanto em uso": as chaves "sempre" (com texto genérico) ficam de fora.
      "expo-location",
      {
        locationWhenInUsePermission: `${marca.sujeito} usa a sua localização para mostrar eventos perto de você. Ela fica só no aparelho e não é enviada.`,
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
        backgroundColor: FUNDO,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
    ...(appDaOrg && dominio.base ? { baseUrl: dominio.base } : {}),
  },
};
export default config;
