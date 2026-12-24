/**
 * Confere que nenhum arquivo versionável do pacote — nem os arquivos novos ou
 * alterados fora dele no repositório (ADR, índice de docs, plano) — carrega
 * segredo.
 *
 * Arquivos varridos:
 *   - do pacote: rastreados ou não ignorados pelo git em
 *     `workers/planilha-mapas-ce` (`git ls-files`);
 *   - fora do pacote: os novos ou alterados segundo `git status` na raiz do
 *     repositório (aparecem como `../../caminho`).
 *
 * Sai 0 só se nenhum deles contém:
 *   (a) um JWT (três blocos base64url começando por `eyJ`);
 *   (b) valor literal para os headers `Authorization` ou `X-N8N-API-KEY`;
 *   (c) chave privada em PEM ou o campo de chave privada de um JSON de conta
 *       de serviço do Google;
 *   (d) os valores de chave de `~/.config/mapas-ce-gov-br/.env` e de
 *       `~/.config/n8n-caicara/.env`, e os do JSON da conta de serviço do
 *       Google (caminho em `GOOGLE_CONTA_SERVICO` no `.env` do n8n; padrão
 *       `~/.config/farol/google-conta-servico.json`), quando existem.
 *
 * Os `.env` e o JSON são lidos só em memória. A saída traz apenas nomes de
 * arquivo, números de linha, o tipo do achado e contagens — nunca valores.
 *
 * Vetor de teste: um JWT só é aceito num arquivo da lista `VETORES_DE_TESTE`
 * (com o motivo) E quando o payload decodificado traz `pk` fictícia
 * (`farol-pk-teste…`). Não há exceção genérica por pasta ou extensão.
 *
 * Uso: node scripts/verificar-segredos.ts
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { exit } from "node:process";
import { fileURLToPath } from "node:url";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));

/** Arquivos que podem conter JWT de teste, e por quê. */
const VETORES_DE_TESTE: Record<string, string> = {
  "test/jwt.test.ts":
    "vetor HS256 com chaves fictícias farol-pk-teste/farol-secret-teste (conferido com openssl)",
};
const PK_FICTICIA = /^farol-pk-teste/;

const ENV_N8N = join(homedir(), ".config/n8n-caicara/.env");
const ARQUIVOS_ENV: { arquivo: string; chaves: RegExp }[] = [
  {
    arquivo: join(homedir(), ".config/mapas-ce-gov-br/.env"),
    chaves: /(?:KEY|SECRET|TOKEN)/,
  },
  { arquivo: ENV_N8N, chaves: /(?:KEY|SECRET|TOKEN)/ },
];
const CONTA_SERVICO_PADRAO = join(
  homedir(),
  ".config/farol/google-conta-servico.json",
);

const RE_JWT = /eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/g;

// Montadas a partir de pedaços para que o próprio script não case com elas.
const HEADERS = ["authorization", "x-n8n-api-key"].join("|");
const RE_PEM = new RegExp(["BEGIN", "(?:RSA )?PRIVATE", "KEY"].join(" "), "g");
const RE_CAMPO_CHAVE = new RegExp(
  `"${["private", "key"].join("_")}"\\s*:`,
  "g",
);
// header seguido de `:`/`=` e de um valor entre aspas.
const RE_HEADER_LITERAL = new RegExp(
  String.raw`["'\x60]?(?:${HEADERS})["'\x60]?\s*[:=]\s*["'\x60]([^"'\x60\n]*)["'\x60]`,
  "gi",
);
// par `name`/`value` (nós do n8n, credenciais) com o header no `name`.
const RE_PAR_NOME_VALOR = new RegExp(
  String.raw`["']?name["']?\s*:\s*["'](?:${HEADERS})["']\s*,\s*["']?value["']?\s*:\s*["']([^"'\n]*)["']`,
  "gi",
);

/** Valor que é referência, não segredo: vazio, placeholder, expressão. */
function ehReferencia(valor: string): boolean {
  const v = valor.trim();
  return (
    v === "" ||
    v.startsWith("<") ||
    v.startsWith("${") ||
    v.startsWith("={{") ||
    v.startsWith("{{") ||
    v.startsWith("$")
  );
}

interface Achado {
  arquivo: string;
  linha: number;
  tipo: string;
}

function linhaDe(texto: string, indice: number): number {
  return texto.slice(0, indice).split("\n").length;
}

function ehVetorDeTeste(arquivo: string, jwt: string): boolean {
  if (!(arquivo in VETORES_DE_TESTE)) return false;
  const [, payload = ""] = jwt.split(".");
  try {
    const dados = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { pk?: unknown };
    return typeof dados.pk === "string" && PK_FICTICIA.test(dados.pk);
  } catch {
    return false;
  }
}

function lerValoresDoEnv(): {
  valores: string[];
  arquivos: number;
  contaServico: number;
} {
  const valores: string[] = [];
  let arquivos = 0;
  let caminhoConta = CONTA_SERVICO_PADRAO;
  for (const { arquivo, chaves } of ARQUIVOS_ENV) {
    if (!existsSync(arquivo)) continue;
    arquivos += 1;
    for (const linha of readFileSync(arquivo, "utf8").split("\n")) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(
        linha,
      );
      if (!m) continue;
      const nome = m[1] ?? "";
      const valor = (m[2] ?? "").trim().replace(/^(["'])(.*)\1$/, "$2");
      if (arquivo === ENV_N8N && nome === "GOOGLE_CONTA_SERVICO" && valor) {
        caminhoConta = valor.replace(/^~\//, `${homedir()}/`);
      }
      // Valores curtos demais dariam falso positivo em qualquer texto.
      if (chaves.test(nome) && valor.length >= 8) valores.push(valor);
    }
  }
  const conta = existsSync(caminhoConta)
    ? valoresDaContaDeServico(readFileSync(caminhoConta, "utf8"))
    : [];
  valores.push(...conta);
  return { valores, arquivos, contaServico: conta.length > 0 ? 1 : 0 };
}

/**
 * Valores do JSON da conta de serviço que não podem aparecer em arquivo:
 * identificadores da chave e da conta, e cada linha do corpo da chave
 * privada (pega também um trecho colado).
 */
export function valoresDaContaDeServico(texto: string): string[] {
  let j: Record<string, unknown> = {};
  try {
    j = JSON.parse(texto) as Record<string, unknown>;
  } catch {
    return [];
  }
  const valores: string[] = [];
  for (const campo of [
    "private_key_id",
    "client_email",
    "client_id",
    "client_x509_cert_url",
  ]) {
    const v = j[campo];
    if (typeof v === "string" && v.length >= 8) valores.push(v);
  }
  const chave = typeof j.private_key === "string" ? j.private_key : "";
  for (const linha of chave.split(/\\n|\n/)) {
    if (/^[A-Za-z0-9+/=]{40,}$/.test(linha.trim())) valores.push(linha.trim());
  }
  return valores;
}

function arquivosVersionaveis(): string[] {
  const saida = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "."],
    { cwd: RAIZ, encoding: "utf8" },
  );
  return saida.split("\0").filter((a) => a !== "" && existsSync(join(RAIZ, a)));
}

/**
 * Caminhos (relativos à raiz do repositório) novos ou alterados fora do
 * pacote, a partir da saída de `git status --porcelain=v1 -z`. Renomeação e
 * cópia trazem a origem na entrada seguinte, que é pulada.
 * @param status saída do `git status`
 * @param prefixoPacote caminho do pacote na raiz, com `/` no fim
 */
export function alteradosForaDoPacote(
  status: string,
  prefixoPacote: string,
): string[] {
  const entradas = status.split("\0");
  const caminhos: string[] = [];
  for (let i = 0; i < entradas.length; i++) {
    const entrada = entradas[i] ?? "";
    if (entrada.length < 4) continue;
    const xy = entrada.slice(0, 2);
    caminhos.push(entrada.slice(3));
    if (xy.includes("R") || xy.includes("C")) i++;
  }
  return caminhos.filter((c) => !c.startsWith(prefixoPacote));
}

/** Arquivos novos ou alterados fora do pacote, como `../../caminho`. */
function arquivosForaDoPacote(): string[] {
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: RAIZ, encoding: "utf8" });
  const raizRepo = git(["rev-parse", "--show-toplevel"]).trim();
  const prefixo = git(["rev-parse", "--show-prefix"]).trim();
  const status = git([
    "status",
    "--porcelain=v1",
    "-z",
    "--untracked-files=all",
  ]);
  return alteradosForaDoPacote(status, prefixo)
    .map((c) => join(raizRepo, c))
    .filter((a) => existsSync(a))
    .map((a) => relative(RAIZ, a));
}

/** Achados num texto (exportado para o teste com valores fictícios). */
export function achadosNoTexto(
  arquivo: string,
  texto: string,
  valores: string[],
): Achado[] {
  const achados: Achado[] = [];
  for (const m of texto.matchAll(RE_JWT)) {
    if (!ehVetorDeTeste(arquivo, m[0])) {
      achados.push({ arquivo, linha: linhaDe(texto, m.index), tipo: "JWT" });
    }
  }
  for (const re of [RE_HEADER_LITERAL, RE_PAR_NOME_VALOR]) {
    for (const m of texto.matchAll(re)) {
      if (!ehReferencia(m[1] ?? "")) {
        achados.push({
          arquivo,
          linha: linhaDe(texto, m.index),
          tipo: "valor literal de header de autenticação",
        });
      }
    }
  }
  for (const [re, tipo] of [
    [RE_PEM, "chave privada em PEM"],
    [RE_CAMPO_CHAVE, "campo de chave privada de conta de serviço"],
  ] as const) {
    for (const m of texto.matchAll(re)) {
      achados.push({ arquivo, linha: linhaDe(texto, m.index), tipo });
    }
  }
  for (const [i, valor] of valores.entries()) {
    const indice = texto.indexOf(valor);
    if (indice >= 0) {
      achados.push({
        arquivo,
        linha: linhaDe(texto, indice),
        tipo: `valor do .env (chave nº ${i + 1})`,
      });
    }
  }
  return achados;
}

export function verificar(): {
  achados: Achado[];
  arquivos: number;
  fora: number;
  envs: number;
  contaServico: number;
} {
  const { valores, arquivos: envs, contaServico } = lerValoresDoEnv();
  const achados: Achado[] = [];
  const doPacote = arquivosVersionaveis();
  const fora = arquivosForaDoPacote();
  for (const arquivo of [...doPacote, ...fora]) {
    const bruto = readFileSync(join(RAIZ, arquivo));
    if (bruto.includes(0)) continue; // binário
    achados.push(...achadosNoTexto(arquivo, bruto.toString("utf8"), valores));
  }
  return {
    achados,
    arquivos: doPacote.length,
    fora: fora.length,
    envs,
    contaServico,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { achados, arquivos, fora, envs, contaServico } = verificar();
  console.log(
    `verificar-segredos: ${arquivos} arquivos versionáveis do pacote + ${fora} novo(s) ou alterado(s) fora dele; ${envs} arquivo(s) .env e ${contaServico} JSON de conta de serviço comparado(s) em memória; ${Object.keys(VETORES_DE_TESTE).length} arquivo(s) de vetor de teste na lista.`,
  );
  if (achados.length > 0) {
    for (const a of achados) {
      console.error(`  ${a.arquivo}:${a.linha}: ${a.tipo}`);
    }
    console.error(`verificar-segredos: ${achados.length} achado(s).`);
    exit(1);
  }
  console.log("verificar-segredos: nenhum segredo encontrado.");
}
