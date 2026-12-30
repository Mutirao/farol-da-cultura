// Publica a versão web (EAS Hosting) com todas as travas antes de qualquer envio:
//   1. ambiente público válido (HTTPS, nada local, chave publicável, nunca secreta) e build do
//      Farol: EXPO_PUBLIC_ORG de outra organização é recusada, porque o destino é o site do Farol;
//   2. Supabase hospedado saudável (somente leitura; ver verificar-supabase.ts);
//   3. export web em produção e varredura do bundle por segredos;
//   4. `eas deploy --prod` e conferência do site publicado.
// Uso (tudo por variável de ambiente, nada é impresso):
//   EXPO_PUBLIC_SUPABASE_URL=https://base.mutirao.org.br \
//   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_… \
//   EXPO_PUBLIC_WEB_URL=https://<nome>.expo.app \
//   node scripts/web/publicar.ts [--dev-domain <nome>] [--sem-verificar] [--so-exportar]
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { verificarSupabase } from "./verificar-supabase.ts";
import {
  procurarSegredosNoBundle,
  tornarImagemAbsoluta,
  validarAmbientePublico,
} from "./web-lib.ts";

const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
const APP = join(RAIZ, "apps/app");
const DIST = join(APP, "dist");

function falhar(mensagem: string): never {
  console.error(`✘ ${mensagem}`);
  process.exit(1);
}

function executar(
  comando: string,
  argumentos: string[],
  env: NodeJS.ProcessEnv = {},
) {
  const r = spawnSync(comando, argumentos, {
    cwd: APP,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (r.status !== 0)
    falhar(
      `${comando} ${argumentos.join(" ")} terminou com código ${r.status}`,
    );
}

function arquivosJs(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? arquivosJs(join(pasta, e.name))
      : e.name.endsWith(".js")
        ? [join(pasta, e.name)]
        : [],
  );
}

const args = process.argv.slice(2);
const valorDe = (nome: string) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
};
const devDomain = valorDe("--dev-domain");
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const chave = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const webUrl = process.env.EXPO_PUBLIC_WEB_URL;

console.log("1/4 ambiente público");
const org = process.env.EXPO_PUBLIC_ORG;
if (org && org !== "farol")
  falhar(
    `EXPO_PUBLIC_ORG=${org}: este script publica o site do Farol (farol.app.br); nada foi construído nem enviado`,
  );
const problemas = validarAmbientePublico({
  url,
  chave,
  webUrl,
  exigirWebUrl: true,
});
for (const p of problemas)
  console.error(`${p.nivel === "erro" ? "✘" : "!"} ${p.mensagem}`);
if (problemas.some((p) => p.nivel === "erro") || !url || !chave || !webUrl)
  falhar("ambiente inválido: nada foi construído nem enviado");
if (devDomain && new URL(webUrl).hostname !== `${devDomain}.expo.app`)
  console.error(
    `! EXPO_PUBLIC_WEB_URL (${new URL(webUrl).hostname}) não é ${devDomain}.expo.app: os links de convite apontariam para outro endereço`,
  );

if (!args.includes("--sem-verificar")) {
  console.log("2/4 Supabase hospedado (somente leitura)");
  const linhas = await verificarSupabase(url, chave);
  const icone = { ok: "✔", aviso: "!", erro: "✘" } as const;
  for (const l of linhas)
    console.log(`${icone[l.ok]} ${l.nome.padEnd(22)} ${l.detalhe}`);
  if (linhas.some((l) => l.ok === "erro"))
    falhar(
      "o Supabase hospedado não está pronto: corrija antes de publicar (ou --sem-verificar, sob sua conta)",
    );
}

console.log("3/4 export web (produção) e varredura do bundle");
rmSync(DIST, { recursive: true, force: true });
executar("npx", ["expo", "export", "--platform", "web"], {
  APP_VARIANT: "production",
  CI: "1",
  // Explícito para vencer um EXPO_PUBLIC_ORG esquecido em apps/app/.env.local.
  EXPO_PUBLIC_ORG: "farol",
});
const achados = arquivosJs(join(DIST, "_expo")).flatMap((arquivo) =>
  procurarSegredosNoBundle(readFileSync(arquivo, "utf8")),
);
for (const p of achados)
  console.error(`${p.nivel === "erro" ? "✘" : "!"} ${p.mensagem}`);
if (achados.some((p) => p.nivel === "erro"))
  falhar(
    "segredo no bundle: o export foi mantido em apps/app/dist só para inspeção; nada foi enviado",
  );
// Pré-visualização de link (WhatsApp etc.) exige og:image absoluta.
const indexHtml = join(DIST, "index.html");
writeFileSync(
  indexHtml,
  tornarImagemAbsoluta(readFileSync(indexHtml, "utf8"), webUrl),
);
if (args.includes("--so-exportar")) {
  console.log(`✔ export pronto em ${DIST} (nada foi enviado)`);
  process.exit(0);
}

console.log("4/4 eas deploy --prod");
executar("eas", [
  "deploy",
  "--prod",
  "--non-interactive",
  ...(devDomain ? ["--dev-domain", devDomain] : []),
]);

console.log(`conferindo ${webUrl}`);
let falhas = 0;
for (const caminho of [
  "/",
  "/agenda",
  "/evento/1",
  "/manifest.webmanifest",
  "/robots.txt",
  "/og-image.png",
  "/favicon.ico",
]) {
  const r = await fetch(new URL(caminho, webUrl), {
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  const titulo =
    r?.ok && caminho === "/"
      ? /<title>([^<]*)<\/title>/.exec(await r.text())?.[1]
      : "";
  const bom =
    r?.status === 200 &&
    (caminho !== "/" || (titulo ?? "").includes("Farol da Cultura"));
  if (!bom) falhas++;
  console.log(
    `${bom ? "✔" : "✘"} ${caminho.padEnd(24)} ${r ? `HTTP ${r.status}` : "sem resposta"}`,
  );
}
if (falhas) falhar(`${falhas} verificação(ões) do site publicado falharam`);
console.log(`✔ site no ar: ${webUrl}`);
