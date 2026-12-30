// Servidor do app da organização na web: os arquivos do export `static` e as API routes do Expo
// Router (login, callback, logout, sessão), montados na base do app.
//
//   EXPO_PUBLIC_ORG=rede EXPO_PUBLIC_SUPERFICIE=app npx expo export --platform web
//   APP_SESSION_KEY="$(openssl rand -base64 32)" node server/index.mts
//
// Variáveis:
//   APP_SESSION_KEY  obrigatória: 32 bytes em base64, cifra o cookie da sessão. Trocar a chave
//                    encerra todas as sessões.
//   APP_PUBLIC_URL   origem pública (https://rede.soberania.digital). Obrigatória atrás de proxy:
//                    sem ela o pedido chega como http e o cookie sai sem `Secure`.
//   APP_BASE         caminho em que o app está montado; o mesmo `dominio.base` do contrato (/app).
//   APP_DIST         pasta do export (dist). PORT (4321) e HOST (127.0.0.1).
//   APP_OIDC_ISSUER, APP_OIDC_CLIENT_ID, OIDC_CONNECTOR_ID, APP_MAPAS_URL: ver src/servidor/config.ts.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequestHandler } from "expo-server/adapter/express";
import express from "express";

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

const app = express();
app.disable("x-powered-by");
// `index: false`: a página inicial é a que o Expo renderizou (dist/server), não o index.html da
// pasta pública, que é o molde da agenda (SPA).
app.use(
  base,
  express.static(join(dist, "client"), { index: false, redirect: false }),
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
