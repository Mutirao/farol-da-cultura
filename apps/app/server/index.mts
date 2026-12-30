// Servidor do app da organização na web: os arquivos do export `static` e as API routes do Expo
// Router (login, callback, logout, sessão), montados na base do app.
//
//   EXPO_PUBLIC_ORG=rede EXPO_PUBLIC_SUPERFICIE=app npx expo export --platform web
//   APP_SESSION_KEY="$(openssl rand -base64 32)" node server/index.mts
//
// Variáveis:
//   APP_SESSION_KEY  obrigatória: 32 bytes em base64, cifra o cookie da sessão. Trocar a chave
//                    encerra todas as sessões.
//   APP_SESSAO_REVOGADAS  arquivo onde "Sair" grava as sessões encerradas (uma linha `<exp> <sid>`
//                    cada), para o reinício não devolver nenhuma. Sem ela o registro fica só na
//                    memória e se perde ao reiniciar. Em qualquer caso vale para UMA instância:
//                    réplicas não dividem o registro (src/servidor/revogadas.ts).
//   APP_PUBLIC_URL   origem pública (https://rede.soberania.digital). Obrigatória atrás de proxy:
//                    sem ela o pedido chega como http e o cookie sai sem `Secure`.
//   APP_BASE         caminho em que o app está montado; o mesmo `dominio.base` do contrato (/app).
//   APP_DIST         pasta do export (dist). PORT (4321) e HOST (127.0.0.1).
//   As outras (OIDC, XMPP, Farol, Decidim, Mapas, Listmonk, mucua): tabela em apps/app/README.md.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequestHandler } from "expo-server/adapter/express";
import express from "express";
import { politicaDeScripts } from "../src/servidor/csp.mts";
import { serviceWorker } from "../src/servidor/pwa.mts";

function falhar(mensagem: string): never {
  console.error(`[app] ${mensagem}`);
  process.exit(1);
}

// A mesma regra de src/servidor/sessao.ts, conferida antes de aceitar o primeiro pedido.
const chave = process.env.APP_SESSION_KEY?.trim();
if (!chave || Buffer.from(chave, "base64").length !== 32)
  falhar("APP_SESSION_KEY ausente ou sem 32 bytes em base64");

const dist = resolve(process.env.APP_DIST || "dist");
if (!existsSync(join(dist, "server/_expo/routes.json")))
  falhar(
    `export do app não encontrado em ${dist}: rode o expo export com EXPO_PUBLIC_SUPERFICIE=app`,
  );

const base = (process.env.APP_BASE ?? "/app").replace(/\/$/, "");
const porta = Number(process.env.PORT || 4321);
const host = process.env.HOST || "127.0.0.1";

// PWA: manifest, ícones e service worker na raiz do site, nos mesmos caminhos do PWA publicado
// (`/manifest.webmanifest`, `/pwa/*.png`, `/sw.js`) — quem já instalou não reinstala. Os
// arquivos estáticos vêm do export (public-rede-app/manifest.webmanifest e public-rede-app/pwa/).
const cliente = join(dist, "client");
const arquivoDoManifest = join(cliente, "manifest.webmanifest");
if (
  !existsSync(arquivoDoManifest) ||
  !existsSync(join(cliente, "pwa/icon-192.png"))
)
  falhar(
    `export do app sem o manifest ou os ícones do PWA em ${cliente}: use public-rede-app no export`,
  );
const manifestDoPwa = readFileSync(arquivoDoManifest);
const versaoDoSw = Date.now().toString(36);
if (!existsSync(join(cliente, "converse/converse.min.js")))
  falhar(`export do app sem o Converse.js em ${cliente}/converse`);
const politica = politicaDeScripts(
  readdirSync(join(dist, "server"), { recursive: true, encoding: "utf8" })
    .filter((arquivo) => arquivo.endsWith(".html"))
    .map((arquivo) => readFileSync(join(dist, "server", arquivo), "utf8")),
);

const app = express();
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.set("Content-Security-Policy", politica);
  next();
});
app.get("/sw.js", (_req, res) => {
  res
    .set("Cache-Control", "no-cache")
    .set("Content-Type", "text/javascript; charset=utf-8")
    .send(serviceWorker(versaoDoSw));
});
app.get("/manifest.webmanifest", (_req, res) => {
  res
    .set("Cache-Control", "no-cache")
    .set("Content-Type", "application/manifest+json; charset=utf-8")
    .send(manifestDoPwa);
});
app.use("/pwa", express.static(join(cliente, "pwa"), { index: false }));
// O Converse.js (public-rede-app/converse, copiado por app.config.ts). No aparelho a conversa roda
// num WebView de outra origem, e módulo, fonte e fetch de outra origem pedem CORS; é tudo público.
app.use(`${base}/converse`, (_req, res, next) => {
  res.set("Access-Control-Allow-Origin", "*");
  next();
});
// `index: false`: a página inicial é a que o Expo renderizou (dist/server), não o index.html da
// pasta pública, que é o molde da agenda (SPA).
app.use(base, express.static(cliente, { index: false, redirect: false }));
// O export guarda os assets das dependências (a fonte dos ícones) em `assets/__node_modules/.pnpm`,
// e o express.static não entrega caminho com pasta que começa por ponto. Montar essa pasta como
// raiz libera só ela: dentro dela, e no resto do export, arquivo com ponto continua recusado.
const DO_PNPM = "/assets/__node_modules/.pnpm";
app.use(
  `${base}${DO_PNPM}`,
  express.static(join(cliente, DO_PNPM), { index: false, redirect: false }),
);
app.use(base, createRequestHandler({ build: join(dist, "server") }));
// Erro de rota: o registro fica no servidor; a resposta não leva pilha nem mensagem.
app.use(
  (
    erro: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error("[app]", erro instanceof Error ? erro.stack : erro);
    if (res.headersSent) return res.destroy();
    res.status(500).type("text/plain").send("Erro interno");
  },
);

app.listen(porta, host, () => {
  console.log(`[app] http://${host}:${porta}${base}/`);
});
