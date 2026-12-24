/**
 * Implanta o fluxo `n8n/fluxo.json` e as credenciais no n8n.caicara.dev pela
 * API pública do n8n (tarefa T2 do plano
 * `docs/plans/2026-12-23-plano-planilha-n8n-mapa-ce.md`).
 *
 * ⚠️ SÓ RODA DEPOIS DE AUTORIZAÇÃO HUMANA (T0a: chave da API do n8n; T0e:
 * `.env` do Mapa em modo 600). Sem a flag `--autorizado` sai com código 2
 * antes de ler qualquer `.env` ou fazer qualquer chamada. Escrito e NÃO
 * executado na parte local. Não execute sem a autorização do Lucas.
 *
 * Uso:
 *   node scripts/implantar.ts --autorizado --planilha <id> --modo rascunho|publicar
 *        [--credencial-google <id>] [--aba-eventos <nome>] [--aba-espacos <nome>]
 *        [--aba-registro <nome>] [--ativar]
 *
 * O fluxo lê a planilha `<id>` a cada 5 minutos, só depois de `--ativar`. Na
 * API do n8n, gravar num fluxo ativo já põe a versão nova no ar: por isso, sem
 * `--ativar`, um fluxo ativo é desativado **antes** de qualquer gravação e fica
 * inativo. No fim o script relê o fluxo e imprime o estado real.
 *
 * Credencial do Google (os nós HTTP do Sheets usam `predefinedCredentialType`;
 * no repositório o tipo e o nome são marcadores, preenchidos aqui em memória):
 *   - com `--credencial-google <id>`: liga uma credencial que já existe no n8n
 *     (`googleApi`, `googleDriveOAuth2Api` ou `googleSheetsOAuth2Api`; o tipo
 *     vem de `GET /credentials`) e não cria nem altera credencial do Google;
 *   - sem a flag: cria ou atualiza (pelo nome) a credencial `googleApi`
 *     `Google — conta de serviço da planilha (Farol)` a partir do JSON da conta
 *     de serviço (caminho em `GOOGLE_CONTA_SERVICO` no
 *     `~/.config/n8n-caicara/.env`; padrão `~/.config/farol/google-conta-servico.json`,
 *     modo 600), em modo HTTP com o escopo do Sheets.
 *
 * Lê, só em memória e nunca imprimindo valores:
 *   - a chave da API do n8n: `N8N_API_KEY` de `~/.config/n8n-caicara/.env` ou
 *     `N8N_CAICARA_DEV_API_KEY` de `~/.config/mapas-ce-gov-br/.env`; `N8N_URL`
 *     (opcional, padrão https://n8n.caicara.dev) do primeiro;
 *   - `MAPAS_PUBLIC_KEY`/`MAPAS_PRIVATE_KEY` de `~/.config/mapas-ce-gov-br/.env`,
 *     com que assina o token (`src/jwt.js`) guardado na credencial
 *     `Mapa CE — token do aplicativo` (header `Authorization`, sem `Bearer`).
 *
 * Credenciais são procuradas pelo nome em `GET /credentials`: a que existe é
 * atualizada (PATCH); se a atualização falhar, o script para com erro e não
 * cria outra no lugar. Dois com o mesmo nome também param. Imprime só ids,
 * códigos HTTP, nomes e o e-mail da conta de serviço mascarado.
 */

import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { argv, exit } from "node:process";
import { fileURLToPath } from "node:url";
import { assinarToken } from "../src/jwt.js";
import { CAMINHO_FLUXO, montarFluxo, RAIZ } from "./montar-fluxo.ts";

const EH_PRINCIPAL =
  argv[1] !== undefined && fileURLToPath(import.meta.url) === argv[1];
if (EH_PRINCIPAL && !argv.includes("--autorizado")) {
  console.error(
    "implantar.ts escreve no n8n.caicara.dev e só roda com autorização humana (T0 do plano): use --autorizado. Nada foi lido nem enviado.",
  );
  exit(2);
}

const ENV_N8N = join(homedir(), ".config/n8n-caicara/.env");
const ENV_MAPA = join(homedir(), ".config/mapas-ce-gov-br/.env");
const CONTA_SERVICO_PADRAO = join(
  homedir(),
  ".config/farol/google-conta-servico.json",
);
export const CRED_MAPA = "Mapa CE — token do aplicativo";
export const CRED_GOOGLE = "Google — conta de serviço da planilha (Farol)";
export const TIPOS_GOOGLE = [
  "googleApi",
  "googleDriveOAuth2Api",
  "googleSheetsOAuth2Api",
];
export const ESCOPO_PLANILHA = "https://www.googleapis.com/auth/spreadsheets";
/** Marcadores do `fluxo.json` versionado, preenchidos por `prepararFluxo`. */
export const MARCADORES = {
  planilha: "__PLANILHA_ID__",
  modo: "__MODO__",
  googleTipo: "__CREDENCIAL_GOOGLE_TIPO__",
  googleNome: "__CREDENCIAL_GOOGLE_NOME__",
};

interface No {
  name: string;
  type: string;
  parameters: Record<string, unknown>;
  credentials?: Record<string, { id?: string; name: string }>;
  [chave: string]: unknown;
}
export interface Fluxo {
  name: string;
  nodes: No[];
  connections: unknown;
  settings: unknown;
  [chave: string]: unknown;
}
export type Api = (
  metodo: string,
  caminho: string,
  corpo?: unknown,
) => Promise<{ status: number; json: unknown }>;
export interface Credencial {
  nome: string;
  tipo: string;
  dados: Record<string, unknown>;
}
export interface CredencialNoN8n {
  id: string;
  name: string;
  type: string;
}
export interface Opcoes {
  planilha: string;
  modo: "rascunho" | "publicar";
  abaEventos: string;
  abaEspacos: string;
  abaRegistro: string;
  credencialGoogle: string | null;
  ativar: boolean;
}

/** Lê e confere os argumentos; devolve a mensagem de erro se não servem. */
export function lerOpcoes(args: string[]): Opcoes | string {
  const opcao = (nome: string): string | undefined => {
    const i = args.indexOf(nome);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const planilha = opcao("--planilha") ?? "";
  if (!/^[A-Za-z0-9_-]{20,}$/.test(planilha)) {
    return "informe --planilha <id da planilha> (o trecho entre /d/ e /edit na URL)";
  }
  const modo = opcao("--modo");
  if (modo !== "rascunho" && modo !== "publicar") {
    return "informe --modo rascunho ou --modo publicar";
  }
  const credencialGoogle = opcao("--credencial-google") ?? null;
  if (args.includes("--credencial-google") && !credencialGoogle) {
    return "informe o id depois de --credencial-google";
  }
  const aba = (nome: string, padrao: string): string =>
    (opcao(nome) ?? "").trim() || padrao;
  return {
    planilha,
    modo,
    abaEventos: aba("--aba-eventos", "Eventos"),
    abaEspacos: aba("--aba-espacos", "Espaço"),
    abaRegistro: aba("--aba-registro", "Envios do Mapa"),
    credencialGoogle,
    ativar: args.includes("--ativar"),
  };
}

/**
 * Grava as credenciais: PATCH na que já existe com aquele nome, POST só
 * quando não existe nenhuma. PATCH que falha lança erro, sem criar uma
 * segunda credencial. Devolve nome → id.
 */
export async function salvarCredenciais(
  api: Api,
  credenciais: Credencial[],
  idsAtuais: Map<string, string>,
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const { nome, tipo, dados } of credenciais) {
    const corpo = { name: nome, type: tipo, data: dados };
    const atual = idsAtuais.get(nome);
    if (atual) {
      const r = await api("PATCH", `/credentials/${atual}`, corpo);
      console.log(`credencial "${nome}" (id ${atual}): PATCH HTTP ${r.status}`);
      if (r.status < 200 || r.status >= 300) {
        throw new Error(
          `a credencial "${nome}" (id ${atual}) não foi atualizada (HTTP ${r.status}) e nenhuma outra foi criada no lugar; atualize-a à mão no n8n ou resolva a falha e rode de novo.`,
        );
      }
      ids.set(nome, atual);
      continue;
    }
    const r = await api("POST", "/credentials", corpo);
    const id = (r.json as { id?: string } | null)?.id;
    console.log(
      `credencial "${nome}": POST HTTP ${r.status}${id ? ` id ${id}` : ""}`,
    );
    if (!id) {
      throw new Error(
        `a credencial "${nome}" não foi criada (HTTP ${r.status}).`,
      );
    }
    ids.set(nome, id);
  }
  return ids;
}

/** Todas as credenciais do n8n (só id, nome e tipo), seguindo o cursor. */
export async function listarCredenciais(api: Api): Promise<CredencialNoN8n[]> {
  const lista: CredencialNoN8n[] = [];
  let cursor = "";
  for (let pagina = 0; pagina < 50; pagina++) {
    const r = await api(
      "GET",
      `/credentials?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    if (r.status !== 200) {
      throw new Error(`listar credenciais: HTTP ${r.status}`);
    }
    const j = (r.json ?? {}) as { data?: unknown; nextCursor?: unknown };
    for (const c of Array.isArray(j.data) ? j.data : []) {
      const { id, name, type } = (c ?? {}) as Record<string, unknown>;
      if (typeof id === "string" && typeof name === "string") {
        lista.push({ id, name, type: typeof type === "string" ? type : "" });
      }
    }
    if (typeof j.nextCursor !== "string" || j.nextCursor === "") return lista;
    cursor = j.nextCursor;
  }
  throw new Error("listar credenciais: paginação sem fim");
}

/**
 * Nome → id das credenciais com os nomes pedidos. Nome repetido ou com tipo
 * diferente do esperado para o script (resolver à mão antes de implantar).
 */
export function idsPorNome(
  lista: CredencialNoN8n[],
  esperadas: { nome: string; tipo: string }[],
): Map<string, string> {
  const ids = new Map<string, string>();
  for (const { nome, tipo } of esperadas) {
    const iguais = lista.filter((c) => c.name === nome);
    if (iguais.length > 1) {
      throw new Error(
        `há ${iguais.length} credenciais chamadas "${nome}" no n8n (ids ${iguais.map((c) => c.id).join(", ")}): apague as sobras antes de implantar.`,
      );
    }
    const [unica] = iguais;
    if (!unica) continue;
    if (unica.type !== tipo) {
      throw new Error(
        `a credencial "${nome}" (id ${unica.id}) é do tipo ${unica.type}, não ${tipo}: renomeie ou apague antes de implantar.`,
      );
    }
    ids.set(nome, unica.id);
  }
  return ids;
}

/** A credencial do Google já existente indicada em `--credencial-google`. */
export function credencialGoogleExistente(
  lista: CredencialNoN8n[],
  id: string,
): CredencialNoN8n {
  const c = lista.find((x) => x.id === id);
  if (!c) {
    throw new Error(`não há credencial com id ${id} no n8n.`);
  }
  if (!TIPOS_GOOGLE.includes(c.type)) {
    throw new Error(
      `a credencial ${id} ("${c.name}") é do tipo ${c.type}; o fluxo aceita ${TIPOS_GOOGLE.join(", ")}.`,
    );
  }
  return c;
}

/**
 * Dados da credencial `googleApi` a partir do JSON da conta de serviço do
 * Google Cloud. Só os campos que a credencial usa; nada é impresso.
 */
export function credencialDaContaDeServico(json: unknown): Credencial {
  const j = (json && typeof json === "object" ? json : {}) as Record<
    string,
    unknown
  >;
  const email = typeof j.client_email === "string" ? j.client_email : "";
  const chave = typeof j.private_key === "string" ? j.private_key : "";
  if (j.type !== "service_account" || email === "" || chave === "") {
    throw new Error(
      "o JSON da conta de serviço não tem type service_account, client_email e private_key.",
    );
  }
  return {
    nome: CRED_GOOGLE,
    tipo: "googleApi",
    dados: {
      email,
      privateKey: chave,
      inpersonate: false,
      httpNode: true,
      scopes: ESCOPO_PLANILHA,
    },
  };
}

/** `fa…@projeto.iam.gserviceaccount.com`: só o começo do usuário. */
export function mascararEmail(email: string): string {
  const [usuario = "", dominio = ""] = email.split("@");
  return `${usuario.slice(0, 2)}…@${dominio}`;
}

/**
 * Credencial a partir do texto do JSON da conta de serviço. O erro do
 * `JSON.parse` cita trechos do arquivo (que tem a chave): a mensagem é fixa.
 */
export function lerContaDeServico(texto: string): Credencial {
  let json: unknown;
  try {
    json = JSON.parse(texto);
  } catch {
    throw new Error(
      "o arquivo da conta de serviço não é um JSON válido; baixe-o de novo no Google Cloud.",
    );
  }
  return credencialDaContaDeServico(json);
}

/** Ids dos fluxos com exatamente este nome (o filtro da API é "contém"). */
export async function fluxosComNome(api: Api, nome: string): Promise<string[]> {
  const ids: string[] = [];
  let cursor = "";
  for (let pagina = 0; pagina < 50; pagina++) {
    const r = await api(
      "GET",
      `/workflows?name=${encodeURIComponent(nome)}&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    const j = (r.json ?? {}) as { data?: unknown; nextCursor?: unknown };
    if (r.status !== 200 || !Array.isArray(j.data)) {
      throw new Error(`listar fluxos: HTTP ${r.status}`);
    }
    for (const f of j.data as { id: string; name: string }[]) {
      if (f.name === nome) ids.push(f.id);
    }
    if (typeof j.nextCursor !== "string" || j.nextCursor === "") return ids;
    cursor = j.nextCursor;
  }
  throw new Error("listar fluxos: paginação sem fim");
}

/** O fluxo está ativo agora? Lido do n8n, nunca suposto. */
export async function fluxoAtivo(api: Api, id: string): Promise<boolean> {
  const r = await api("GET", `/workflows/${id}`);
  const f = r.json as { active?: unknown; activeVersionId?: unknown } | null;
  if (r.status !== 200 || typeof f?.active !== "boolean") {
    throw new Error(`ler o estado do fluxo ${id}: HTTP ${r.status}`);
  }
  return f.active || typeof f.activeVersionId === "string";
}

/** Chave da API do n8n: a do `.env` do n8n ou a que está no do Mapa. */
export function chaveDaApi(
  envN8n: Map<string, string>,
  envMapa: Map<string, string>,
): string {
  return (
    envN8n.get("N8N_API_KEY") || envMapa.get("N8N_CAICARA_DEV_API_KEY") || ""
  );
}

/**
 * Fluxo pronto para a API, em memória: configuração (planilha, abas, modo),
 * credencial do Google nos nós do Sheets e ids das demais pelo nome. Sobrou
 * marcador ou credencial desconhecida → erro.
 */
export function prepararFluxo(
  fluxo: Fluxo,
  opcoes: Pick<
    Opcoes,
    "planilha" | "modo" | "abaEventos" | "abaEspacos" | "abaRegistro"
  >,
  google: CredencialNoN8n,
  ids: Map<string, string>,
): Fluxo {
  const copia = JSON.parse(JSON.stringify(fluxo)) as Fluxo;
  const valores: Record<string, string> = {
    planilhaId: opcoes.planilha,
    abaEventos: opcoes.abaEventos,
    abaEspacos: opcoes.abaEspacos,
    abaRegistro: opcoes.abaRegistro,
    modo: opcoes.modo,
  };
  for (const n of copia.nodes) {
    if (n.type === "n8n-nodes-base.set" && n.name === "Configuração") {
      const atribuicoes = (
        n.parameters.assignments as {
          assignments: { name: string; value: unknown }[];
        }
      ).assignments;
      for (const a of atribuicoes) {
        const v = valores[a.name];
        if (v !== undefined) a.value = v;
      }
    }
    const creds = n.credentials ?? {};
    const doGoogle = creds[MARCADORES.googleTipo];
    if (doGoogle) {
      delete creds[MARCADORES.googleTipo];
      creds[google.type] = { id: google.id, name: google.name };
      n.parameters.nodeCredentialType = google.type;
    }
    for (const [tipo, c] of Object.entries(creds)) {
      if (tipo === google.type && doGoogle) continue;
      const id = ids.get(c.name);
      if (!id) {
        throw new Error(
          `nó "${n.name}" usa credencial desconhecida "${c.name}"`,
        );
      }
      c.id = id;
    }
  }
  const texto = JSON.stringify(copia);
  for (const m of Object.values(MARCADORES)) {
    if (texto.includes(m)) {
      throw new Error(`sobrou o marcador ${m} no fluxo preparado.`);
    }
  }
  return copia;
}

function lerEnv(arquivo: string): Map<string, string> {
  const pares = new Map<string, string>();
  let conteudo = "";
  try {
    conteudo = readFileSync(arquivo, "utf8");
  } catch {
    return pares;
  }
  for (const linha of conteudo.split("\n")) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(
      linha,
    );
    if (m) {
      pares.set(
        m[1] ?? "",
        (m[2] ?? "").trim().replace(/^(["'])(.*)\1$/, "$2"),
      );
    }
  }
  return pares;
}

function falhar(mensagem: string, codigo = 1): never {
  console.error(mensagem);
  exit(codigo);
}

/**
 * Implanta o fluxo pela API. Lê e confere tudo antes da primeira escrita; sem
 * `--ativar`, a primeira escrita é desativar o fluxo que estiver ativo.
 */
export async function implantar(
  api: Api,
  fluxo: Fluxo,
  opcoes: Opcoes,
  fontes: { token: string; contaDeServico: () => Credencial },
): Promise<void> {
  // 1. Fluxo existente (pelo nome exato) e se está ativo.
  const existentes = await fluxosComNome(api, fluxo.name);
  if (existentes.length > 1) {
    throw new Error(
      `há ${existentes.length} fluxos chamados "${fluxo.name}": resolva à mão antes de implantar.`,
    );
  }
  let id = existentes[0];
  const estavaAtivo = id !== undefined && (await fluxoAtivo(api, id));

  // 2. Credenciais pelo nome exato.
  const credenciais = await listarCredenciais(api);
  const esperadas = [{ nome: CRED_MAPA, tipo: "httpHeaderAuth" }];
  if (opcoes.credencialGoogle === null) {
    esperadas.push({ nome: CRED_GOOGLE, tipo: "googleApi" });
  }
  const idsAtuais = idsPorNome(credenciais, esperadas);
  const salvar: Credencial[] = [
    {
      nome: CRED_MAPA,
      tipo: "httpHeaderAuth",
      dados: { name: "Authorization", value: fontes.token },
    },
  ];
  let google: CredencialNoN8n;
  if (opcoes.credencialGoogle !== null) {
    google = credencialGoogleExistente(credenciais, opcoes.credencialGoogle);
    console.log(
      `credencial do Google existente: id ${google.id} ("${google.name}", ${google.type}); não foi alterada.`,
    );
  } else {
    const cred = fontes.contaDeServico();
    console.log(
      `conta de serviço: ${mascararEmail(String(cred.dados.email))} (escopo ${ESCOPO_PLANILHA}); compartilhe a planilha com ela como editora.`,
    );
    salvar.push(cred);
    google = { id: "", name: CRED_GOOGLE, type: "googleApi" };
  }

  try {
    // 3. Gravar num fluxo ativo publica na hora: sem --ativar, desativar antes.
    if (id !== undefined && estavaAtivo && !opcoes.ativar) {
      const r = await api("POST", `/workflows/${id}/deactivate`);
      console.log(
        `fluxo ${id} estava ATIVO e não há --ativar: desativar HTTP ${r.status}`,
      );
      if (r.status !== 200 || (await fluxoAtivo(api, id))) {
        throw new Error(
          `o fluxo ${id} não foi desativado; a versão nova não foi gravada.`,
        );
      }
    }
    const ids = await salvarCredenciais(api, salvar, idsAtuais);
    if (opcoes.credencialGoogle === null) {
      google = { ...google, id: ids.get(CRED_GOOGLE) ?? "" };
    }

    // 4. Configuração e credenciais no fluxo (só em memória). A API pública
    // aceita só estes campos (active é só leitura).
    const pronto = prepararFluxo(fluxo, opcoes, google, ids);
    const corpo = {
      name: pronto.name,
      nodes: pronto.nodes,
      connections: pronto.connections,
      settings: pronto.settings,
    };
    if (id !== undefined) {
      const r = await api("PUT", `/workflows/${id}`, corpo);
      console.log(`fluxo ${id}: PUT HTTP ${r.status}`);
      if (r.status !== 200) throw new Error(`o fluxo ${id} não foi gravado.`);
    } else {
      const r = await api("POST", "/workflows", corpo);
      id = (r.json as { id?: string } | null)?.id;
      console.log(`fluxo: POST HTTP ${r.status}${id ? ` id ${id}` : ""}`);
      if (!id) throw new Error("o fluxo não foi criado.");
    }
    console.log(
      `planilha ${opcoes.planilha}, modo ${opcoes.modo}, abas "${opcoes.abaEventos}", "${opcoes.abaEspacos}" e registro "${opcoes.abaRegistro}".`,
    );
    if (opcoes.ativar) {
      const r = await api("POST", `/workflows/${id}/activate`);
      console.log(`fluxo ${id}: ativar HTTP ${r.status}`);
      if (r.status !== 200) throw new Error(`o fluxo ${id} não foi ativado.`);
    }
  } catch (e) {
    if (id !== undefined) await dizerEstado(api, id).catch(() => null);
    throw e;
  }

  // 5. Estado real, relido.
  if ((await dizerEstado(api, id)) !== opcoes.ativar) {
    throw new Error(
      `o fluxo ${id} deveria estar ${opcoes.ativar ? "ativo" : "inativo"}: confira no n8n.`,
    );
  }
}

async function dizerEstado(api: Api, id: string): Promise<boolean> {
  const ativo = await fluxoAtivo(api, id);
  console.log(
    ativo
      ? `estado real: fluxo ${id} ATIVO, lê a planilha a cada 5 minutos.`
      : `estado real: fluxo ${id} INATIVO (use --ativar para ligar).`,
  );
  return ativo;
}

async function main(): Promise<void> {
  const opcoes = lerOpcoes(argv.slice(2));
  if (typeof opcoes === "string") falhar(opcoes, 2);

  // O que vai para o n8n é o versionado, e ele precisa bater com as fontes.
  const versionado = readFileSync(join(RAIZ, CAMINHO_FLUXO), "utf8");
  if (versionado !== montarFluxo()) {
    falhar(
      `${CAMINHO_FLUXO} defasado: rode node scripts/montar-fluxo.ts e revise antes de implantar.`,
    );
  }
  const fluxo = JSON.parse(versionado) as Fluxo;

  const n8n = lerEnv(ENV_N8N);
  const mapa = lerEnv(ENV_MAPA);
  const apiKey = chaveDaApi(n8n, mapa);
  const faltando = [
    apiKey
      ? ""
      : `N8N_API_KEY (${ENV_N8N}) ou N8N_CAICARA_DEV_API_KEY (${ENV_MAPA})`,
    mapa.get("MAPAS_PUBLIC_KEY") ? "" : `MAPAS_PUBLIC_KEY (${ENV_MAPA})`,
    mapa.get("MAPAS_PRIVATE_KEY") ? "" : `MAPAS_PRIVATE_KEY (${ENV_MAPA})`,
  ].filter((f) => f !== "");
  if (faltando.length > 0) {
    falhar(
      `faltando ${faltando.join(", ")} (só nomes impressos, sem valores)`,
      2,
    );
  }
  const base = (n8n.get("N8N_URL") || "https://n8n.caicara.dev").replace(
    /\/$/,
    "",
  );

  const api: Api = async (metodo, caminho, corpo) => {
    const r = await fetch(`${base}/api/v1${caminho}`, {
      method: metodo,
      headers: {
        "X-N8N-API-KEY": apiKey,
        Accept: "application/json",
        ...(corpo === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: corpo === undefined ? null : JSON.stringify(corpo),
    });
    const texto = await r.text();
    let json: unknown = null;
    try {
      json = JSON.parse(texto);
    } catch {
      json = null;
    }
    return { status: r.status, json };
  };

  try {
    await implantar(api, fluxo, opcoes, {
      token: assinarToken({
        chavePublica: mapa.get("MAPAS_PUBLIC_KEY") ?? "",
        chavePrivada: mapa.get("MAPAS_PRIVATE_KEY") ?? "",
        tm: Math.floor(Date.now() / 1000),
      }),
      contaDeServico: () => {
        const caminho = (
          n8n.get("GOOGLE_CONTA_SERVICO") || CONTA_SERVICO_PADRAO
        ).replace(/^~\//, `${homedir()}/`);
        if ((statSync(caminho).mode & 0o077) !== 0) {
          throw new Error(
            `${caminho} legível por outros usuários: chmod 600 antes de implantar.`,
          );
        }
        return lerContaDeServico(readFileSync(caminho, "utf8"));
      },
    });
  } catch (e) {
    falhar(e instanceof Error ? e.message : "falha na implantação");
  }
}

if (EH_PRINCIPAL) await main();
