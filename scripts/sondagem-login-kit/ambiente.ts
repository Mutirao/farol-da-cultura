// Sondagem T4a — ambiente descartável: pilha Supabase isolada (portas 556xx) + Dex de teste.
//
// O Auth do Supabase só aceita emissor de provedor `custom:` em HTTPS e fora de IP privado
// ou loopback. Por isso o Dex daqui usa certificado autoassinado e uma rede Docker em
// 198.18.77.0/24 (faixa de testes da RFC 2544). O host fala com ele por 127.0.0.1.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import postgres from "postgres";
import { criarNavegador, type Navegador } from "./navegador.ts";

const executar = promisify(execFile);
const RAIZ = fileURLToPath(new URL("../../", import.meta.url));

const PROJETO = "farol_sondagem_login";
const REDE_DEX = "farol-sondagem-login-dex";
const CONTAINER_DEX = "farol-sondagem-login-dex";
const CONTAINER_AUTH = `supabase_auth_${PROJETO}`;
const CONTAINER_REST = `supabase_rest_${PROJETO}`;
const REDE_SUPABASE = `supabase_network_${PROJETO}`;
const IMAGEM_DEX = "ghcr.io/dexidp/dex:v2.46.1"; // a versão da produção
const DESLOCAMENTO = 1_300; // 54321 -> 55621
const PORTAS = [54320, 54321, 54322, 54323, 54324, 54327, 54329];

export const HOST_DEX = "dex.sondagem.test";
export const EMISSOR = `https://${HOST_DEX}:55656`;
export const API = "http://127.0.0.1:55621";
export const CORREIO = "http://127.0.0.1:55624";
/** Segundo Auth sobre o mesmo banco, com "Confirm email" desligado. */
export const AUTH_SEM_CONFIRMACAO = "http://127.0.0.1:55630";
/** PostgREST que confia direto nas chaves do Dex (alternativa "third-party auth"). */
export const REST_TERCEIROS = "http://127.0.0.1:55631";
export const PAINEL = "http://127.0.0.1:5173/";
export const PROVEDOR = "custom:conta-rede";

export interface Conta {
  email: string;
  senha: string;
  verificado: boolean;
}

export type NomeConta =
  | "curadora"
  | "naoCuradora"
  | "naoVerificada"
  | "naoVerificada2";

export interface Ambiente {
  sql: postgres.Sql;
  anon: string;
  servico: string;
  segredoCliente: string;
  imagemAuth: string;
  navegador: Navegador;
  contas: Record<NomeConta, Conta>;
  marcarVerificado(nome: NomeConta): Promise<void>;
  subirAuthSemConfirmacao(): Promise<void>;
  subirRestTerceiros(papelSemClaim: "anon" | "authenticated"): Promise<void>;
  parar(): Promise<void>;
}

const docker = async (...args: string[]) =>
  (await executar("docker", args, { maxBuffer: 1024 * 1024 * 16 })).stdout;

const supabase = async (pasta: string, ...args: string[]) =>
  (
    await executar("pnpm", ["exec", "supabase", "--workdir", pasta, ...args], {
      cwd: RAIZ,
      maxBuffer: 1024 * 1024 * 16,
    })
  ).stdout;

export async function esperar(
  oque: string,
  pronto: () => Promise<boolean>,
): Promise<void> {
  let ultimo: unknown;
  for (let i = 0; i < 60; i++) {
    try {
      if (await pronto()) return;
    } catch (erro) {
      ultimo = erro;
    }
    await new Promise((ok) => setTimeout(ok, 500));
  }
  throw new Error(`tempo esgotado esperando ${oque}`, { cause: ultimo });
}

async function limpar(pasta: string): Promise<void> {
  for (const nome of [
    CONTAINER_DEX,
    `${CONTAINER_AUTH}_sem_confirmacao`,
    `${CONTAINER_REST}_terceiros`,
  ]) {
    await docker("rm", "-f", nome).catch(() => {});
  }
  await docker("network", "disconnect", "-f", REDE_DEX, CONTAINER_AUTH).catch(
    () => {},
  );
  await docker("network", "rm", REDE_DEX).catch(() => {});
  await supabase(pasta, "stop", "--no-backup");
}

async function prepararProjeto(pasta: string): Promise<void> {
  await cp(join(RAIZ, "supabase"), join(pasta, "supabase"), {
    recursive: true,
    filter: (origem) => !/[/\\](\.temp|\.branches)(\/|\\|$)/.test(origem),
  });
  const caminho = join(pasta, "supabase", "config.toml");
  let config = await readFile(caminho, "utf8");
  const trocar = (de: string, para: string) => {
    if (!config.includes(de)) throw new Error(`config.toml mudou: falta ${de}`);
    config = config.replace(de, para);
  };
  for (const porta of PORTAS) {
    config = config.replaceAll(
      new RegExp(`\\b${porta}\\b`, "g"),
      String(porta + DESLOCAMENTO),
    );
  }
  trocar('project_id = "farol"', `project_id = "${PROJETO}"`);
  trocar(
    'additional_redirect_urls = ["https://127.0.0.1:3000"]',
    `additional_redirect_urls = ["${PAINEL}**"]`,
  );
  // O config.toml do Farol usa false, e isso faz o Auth tratar todo e-mail como verificado.
  trocar("enable_confirmations = false", "enable_confirmations = true");
  // A sondagem é anterior ao captcha e não manda token: desliga-o nesta pilha.
  trocar("[auth.captcha]\nenabled = true", "[auth.captcha]\nenabled = false");
  // Só para medir as alternativas (a) keycloak e (c) signInWithIdToken. O modelo de e-mail
  // mostra o código, que o modelo padrão da pilha local não traz.
  await mkdir(join(pasta, "supabase", "templates"));
  await writeFile(
    join(pasta, "supabase", "templates", "codigo.html"),
    "<p>Seu código: {{ .Token }}</p>",
  );
  config += `
[auth.email.template.magic_link]
subject = "Código do painel"
content_path = "./supabase/templates/codigo.html"

[auth.external.keycloak]
enabled = true
client_id = "painel-farol,painel-farol-publico"
secret = "nao-usado"
url = "${EMISSOR}"
`;
  await writeFile(caminho, config);
}

function configDex(
  contas: Record<NomeConta, Conta>,
  hashes: Map<string, string>,
  segredo: string,
): string {
  // JSON é YAML válido: evita dependência e problema de escape.
  return JSON.stringify({
    issuer: EMISSOR,
    storage: { type: "memory" },
    web: {
      https: "0.0.0.0:55656",
      tlsCert: "/etc/dex/dex.crt",
      tlsKey: "/etc/dex/dex.key",
      allowedOrigins: ["*"],
    },
    oauth2: { skipApprovalScreen: true, responseTypes: ["code"] },
    staticClients: [
      {
        id: "painel-farol",
        name: "Painel do Farol",
        secret: segredo,
        redirectURIs: [
          `${API}/auth/v1/callback`,
          `${AUTH_SEM_CONFIRMACAO}/callback`,
        ],
      },
      {
        id: "painel-farol-publico",
        name: "Painel do Farol (cliente público)",
        public: true,
        redirectURIs: [PAINEL],
      },
      {
        id: "outro-app",
        name: "Outro app da Rede",
        public: true,
        redirectURIs: [PAINEL],
      },
    ],
    enablePasswordDB: true,
    staticPasswords: Object.entries(contas).map(([nome, conta]) => ({
      email: conta.email,
      username: nome,
      userID: `dex-${nome}`,
      hash: hashes.get(conta.email),
      emailVerified: conta.verificado,
    })),
  });
}

async function clonarContainer(
  origem: string,
  nome: string,
  porta: string,
  pasta: string,
  trocas: Record<string, string>,
): Promise<void> {
  const [info] = JSON.parse(await docker("inspect", origem)) as [
    { Config: { Image: string; Cmd: string[]; Env: string[] } },
  ];
  const env = info.Config.Env.filter(
    (linha) => !((linha.split("=")[0] ?? "") in trocas),
  );
  for (const [chave, valor] of Object.entries(trocas)) {
    env.push(`${chave}=${valor}`);
  }
  const arquivo = join(pasta, `${nome}.env`);
  await writeFile(arquivo, env.join("\n"), { mode: 0o600 });
  await docker("rm", "-f", nome).catch(() => {});
  await docker(
    "create",
    "--name",
    nome,
    "--network",
    REDE_SUPABASE,
    "--env-file",
    arquivo,
    "-p",
    porta,
    info.Config.Image,
    ...info.Config.Cmd,
  );
}

export async function subirAmbiente(): Promise<Ambiente> {
  const pasta = await mkdtemp(join(tmpdir(), "sondagem-login-"));
  let sql: postgres.Sql | undefined;
  const parar = async () => {
    await sql?.end().catch(() => {});
    try {
      await limpar(pasta);
    } finally {
      await rm(pasta, { recursive: true, force: true });
    }
  };
  const interromper = () => void parar().finally(() => process.exit(130));
  process.once("SIGINT", interromper);
  process.once("SIGTERM", interromper);

  try {
    await prepararProjeto(pasta);
    await supabase(
      pasta,
      "start",
      "-x",
      "realtime,storage-api,imgproxy,studio,edge-runtime,logflare,vector,supavisor,postgres-meta",
    );
    const bruto = await supabase(pasta, "status", "-o", "json");
    const status = JSON.parse(
      bruto.slice(bruto.indexOf("{"), bruto.lastIndexOf("}") + 1),
    ) as { DB_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string };
    if (new URL(status.DB_URL).port !== "55622") {
      throw new Error("a pilha não subiu nas portas isoladas");
    }
    const banco = postgres(status.DB_URL, { max: 1, onnotice: () => {} });
    sql = banco;

    // Contas do Dex, com senha sorteada a cada execução.
    const conta = (email: string, verificado: boolean): Conta => ({
      email,
      senha: randomBytes(12).toString("hex"),
      verificado,
    });
    const contas: Record<NomeConta, Conta> = {
      curadora: conta("curadora@rede.test", true),
      naoCuradora: conta("visitante@rede.test", true),
      naoVerificada: conta("curadora2@rede.test", false),
      naoVerificada2: conta("curadora3@rede.test", false),
    };
    const hashes = new Map<string, string>();
    for (const { email, senha } of Object.values(contas)) {
      const [linha] = await banco<{ hash: string }[]>`
        select extensions.crypt(${senha}, extensions.gen_salt('bf', 10)) as hash`;
      if (!linha) throw new Error("bcrypt falhou");
      hashes.set(email, linha.hash);
    }

    // Dex em HTTPS.
    const pastaDex = join(pasta, "dex");
    await mkdir(pastaDex);
    const crt = join(pastaDex, "dex.crt");
    const chave = join(pastaDex, "dex.key");
    await executar("openssl", [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "2",
      "-subj",
      `/CN=${HOST_DEX}`,
      "-addext",
      `subjectAltName=DNS:${HOST_DEX}`,
      "-keyout",
      chave,
      "-out",
      crt,
    ]);
    const segredoCliente = randomBytes(24).toString("hex");
    const gravarDex = () =>
      writeFile(
        join(pastaDex, "config.yaml"),
        configDex(contas, hashes, segredoCliente),
      );
    await gravarDex();

    await docker("network", "create", "--subnet", "198.18.77.0/24", REDE_DEX);
    await docker(
      "run",
      "-d",
      "--name",
      CONTAINER_DEX,
      "--user", // para ler a chave e a config, que só este usuário lê
      `${process.getuid?.()}:${process.getgid?.()}`,
      "--network",
      REDE_DEX,
      "--network-alias",
      HOST_DEX,
      "-p",
      "127.0.0.1:55656:55656",
      "-v",
      `${pastaDex}:/etc/dex:ro`,
      IMAGEM_DEX,
      "dex",
      "serve",
      "/etc/dex/config.yaml",
    );
    const navegador = criarNavegador(HOST_DEX, await readFile(crt, "utf8"));
    const dexPronto = () =>
      esperar("o Dex", async () => {
        const r = await navegador.pedir(
          `${EMISSOR}/.well-known/openid-configuration`,
        );
        return r.status === 200;
      });
    await dexPronto();

    // O Auth da pilha passa a enxergar o Dex e a confiar no certificado dele.
    const confiarNoDex = async (container: string) => {
      await docker("cp", crt, `${container}:/etc/ssl/certs/sondagem-dex.pem`);
      await docker("network", "connect", REDE_DEX, container);
    };
    await confiarNoDex(CONTAINER_AUTH);

    return {
      sql: banco,
      anon: status.ANON_KEY,
      servico: status.SERVICE_ROLE_KEY,
      segredoCliente,
      imagemAuth: (
        await docker("inspect", "-f", "{{.Config.Image}}", CONTAINER_AUTH)
      ).trim(),
      navegador,
      contas,
      async marcarVerificado(nome) {
        contas[nome].verificado = true;
        await gravarDex();
        await docker("restart", CONTAINER_DEX);
        await dexPronto();
      },
      async subirAuthSemConfirmacao() {
        const nome = `${CONTAINER_AUTH}_sem_confirmacao`;
        await clonarContainer(
          CONTAINER_AUTH,
          nome,
          "127.0.0.1:55630:9999",
          pasta,
          {
            GOTRUE_MAILER_AUTOCONFIRM: "true",
            API_EXTERNAL_URL: AUTH_SEM_CONFIRMACAO,
          },
        );
        await confiarNoDex(nome);
        await docker("start", nome);
        await esperar("o segundo Auth", async () => {
          const r = await navegador.pedir(`${AUTH_SEM_CONFIRMACAO}/health`);
          return r.status === 200;
        });
      },
      async subirRestTerceiros(papelSemClaim) {
        const chaves = await navegador.pedir(`${EMISSOR}/keys`);
        const nome = `${CONTAINER_REST}_terceiros`;
        await clonarContainer(
          CONTAINER_REST,
          nome,
          "127.0.0.1:55631:3000",
          pasta,
          {
            PGRST_JWT_SECRET: JSON.stringify(JSON.parse(chaves.corpo)),
            PGRST_DB_ANON_ROLE: papelSemClaim,
          },
        );
        await docker("start", nome);
        await esperar("o PostgREST", async () => {
          const r = await navegador.pedir(`${REST_TERCEIROS}/`);
          return r.status < 500;
        });
      },
      parar,
    };
  } catch (erro) {
    await parar().catch(() => {});
    throw erro;
  }
}
