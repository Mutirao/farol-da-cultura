/**
 * Teste ponta a ponta do fluxo implantado, na planilha REAL de programação:
 * linha de teste → leitura periódica do n8n → Mapa Cultural CE → retorno
 * gravado na linha (tarefas T3 e T4 do plano
 * `docs/plans/2026-12-23-plano-planilha-n8n-mapa-ce.md`).
 *
 * ⚠️ SÓ RODA DEPOIS DE AUTORIZAÇÃO HUMANA (T0c: criar e apagar rascunhos de
 * teste no Mapa CE; T0a/T0e: `.env` em modo 600) e depois de
 * `scripts/implantar.ts --autorizado --planilha <id> --modo rascunho --ativar`.
 * Sem a flag `--autorizado` sai com código 2 antes de ler qualquer `.env` ou
 * fazer qualquer chamada. Escrito e NÃO executado na parte local. Não execute
 * sem a autorização do Lucas.
 *
 * Uso:
 *   node scripts/e2e.ts --autorizado --planilha <id> --espaco "<Nome na aba Espaço>"
 *   node scripts/e2e.ts --autorizado --planilha <id> --limpar "TESTE FAROL — apagar <número>"
 *
 * Não precisa de token do Google na máquina local: o script cria pela API do
 * n8n um fluxo auxiliar temporário (gatilho HTTP em caminho aleatório, que só
 * aceita o cabeçalho `X-Farol-E2E` com um valor aleatório gerado na hora, e
 * nós HTTP do Sheets com a MESMA credencial do Google do fluxo principal).
 *
 * Proteção das linhas reais:
 *   - nenhuma escrita usa número de linha guardado: o auxiliar recebe o NOME da
 *     linha de teste, lê a aba, exige exatamente uma linha com ele e escreve na
 *     mesma execução. Nome fora do padrão `TESTE FAROL — apagar <número>` é
 *     recusado;
 *   - nenhuma linha é removida: a limpeza esvazia as células da linha de teste,
 *     e a linha vazia fica para uma pessoa excluir;
 *   - antes da primeira escrita, as abas vão para um arquivo local em modo 600,
 *     em `~/.local/state/farol/planilha-mapas-ce/`;
 *   - cada escrita é cercada por duas leituras: se outra linha mudou entre elas,
 *     o teste para e mostra qual (por este script ou por alguém editando).
 *
 * Passos:
 *   1. confere que o fluxo principal está ativo, lendo esta planilha em modo
 *      `rascunho`, e que as colunas e a aba de registro existem;
 *   2. acrescenta a linha de teste com `Publicar = sim` e `Validação = TESTE`
 *      (fora das consultas que filtram `Validado`);
 *   3. espera até 6 min a leitura do fluxo; confere ID, retorno e controle na
 *      linha, a aba de registro e o evento no Mapa (dono 171686, projeto
 *      7203, status 0, uma ocorrência na data e hora certas);
 *   4. muda hora e acesso na linha, espera de novo e confere `atualizado` com o
 *      mesmo ID, lendo a ocorrência de volta em `rule`;
 *   5. limpeza, mesmo se algo falhou ou se chegou SIGINT/SIGTERM: tira o `sim`
 *      da linha; espera uma leitura inteira do fluxo terminar; apaga ocorrências
 *      e evento de teste no Mapa e relê; esvazia a linha de teste e as linhas
 *      dela na aba de registro; apaga o fluxo auxiliar. Sobra ou erro em
 *      qualquer uma dessas etapas → código de saída diferente de 0.
 * `--limpar <nome>` faz só o passo 5, para um teste interrompido.
 *
 * Lê os mesmos `.env` que `implantar.ts`, só em memória; imprime só ids,
 * códigos HTTP, números de linha e nomes, nunca valores de chave ou token.
 */

import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { argv, exit } from "node:process";
import { setTimeout as esperar } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { assinarToken } from "../src/jwt.js";
import { CABECALHO_REGISTRO } from "../src/planejar-gravacao.js";
import {
  type Api,
  chaveDaApi,
  fluxoAtivo,
  fluxosComNome,
} from "./implantar.ts";

const EH_PRINCIPAL =
  argv[1] !== undefined && fileURLToPath(import.meta.url) === argv[1];
if (EH_PRINCIPAL && !argv.includes("--autorizado")) {
  console.error(
    "e2e.ts escreve na planilha real e no Mapa CE e só roda com autorização humana (T0 do plano): use --autorizado. Nada foi lido nem enviado.",
  );
  exit(2);
}

const BASE_MAPA = "https://mapacultural.secult.ce.gov.br";
const BASE_SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
// Navegador (o Mapa CE derruba conexão sem User-Agent) + identificação do
// Farol, no padrão da coleta (`raspagem-farol/0.1`). O mesmo dos nós HTTP do
// fluxo (`n8n/fluxo.modelo.json`).
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 farol-planilha/0.1";
const NOME_FLUXO = "Farol — planilha → Mapa Cultural CE";
const DONO = 171686;
const PROJETO = 7203;
const ESPERA_MAX_MS = 6 * 60 * 1000;
const INTERVALO_MS = 20 * 1000;
/**
 * Tempo para terminar qualquer leitura do fluxo que tenha visto o `sim`: até
 * 30 s de atraso do gatilho + 200 s de `executionTimeout` + 30 s do último nó
 * HTTP = 260 s, com folga.
 */
export const ESPERA_LEITURA_MS = 330 * 1000;

const COL_NOME = "Nome (até 110 caracteres)";
const PREFIXO_TESTE = "TESTE FAROL — apagar";
const PADRAO_NOME = `^${PREFIXO_TESTE} \\d+$`;
const COLUNAS_DO_FLUXO = [
  "Publicar",
  "ID no Mapa",
  "Retorno do envio",
  "Controle do envio",
];

// ---------------------------------------------------------------------------
// Partes puras (testadas sem rede)
// ---------------------------------------------------------------------------

export interface CredencialGoogle {
  id: string;
  name: string;
  type: string;
}
export interface Auxiliar {
  planilhaId: string;
  abaEventos: string;
  abaRegistro: string;
  caminho: string;
  chave: string;
  google: CredencialGoogle;
}

/**
 * Código do primeiro nó: confere a chave e o pedido e monta a LEITURA da aba.
 * Toda ação começa por ela; só fala com a planilha configurada.
 */
export function codigoDoAuxiliar(a: Auxiliar): string {
  return `const CHAVE = ${JSON.stringify(a.chave)};
const BASE = ${JSON.stringify(`${BASE_SHEETS}/${a.planilhaId}`)};
const ABAS = ${JSON.stringify({ eventos: a.abaEventos, registro: a.abaRegistro })};
const NOME_OK = new RegExp(${JSON.stringify(PADRAO_NOME)});
const j = $input.first().json;
const cabecalhos = j.headers && typeof j.headers === "object" ? j.headers : {};
if (cabecalhos["x-farol-e2e"] !== CHAVE) throw new Error("pedido sem a chave do e2e");
const b = j.body && typeof j.body === "object" ? j.body : {};
const nasDuasAbas = b.acao === "ler" || b.acao === "limpar";
const soEventos = b.acao === "acrescentar" || b.acao === "gravar";
const aba = soEventos ? "eventos" : b.aba;
if (!(nasDuasAbas || soEventos) || (aba !== "eventos" && aba !== "registro")) {
  throw new Error("operação desconhecida");
}
if (b.acao !== "ler" && !NOME_OK.test(String(b.nome))) {
  throw new Error("nome fora do padrão da linha de teste");
}
const intervalo = "'" + ABAS[aba].replaceAll("'", "''") + "'";
const forma = b.acao === "ler" && b.formulas === true ? "FORMULA" : "FORMATTED_VALUE";
return [{ json: {
  metodo: "GET",
  url: BASE + "/values:batchGet?ranges=" + encodeURIComponent(intervalo) + "&valueRenderOption=" + forma,
  base: BASE,
  intervalo,
  pedido: { acao: b.acao, aba, nome: b.nome, valores: b.valores, celulas: b.celulas },
} }];`;
}

/**
 * Código do nó seguinte à leitura: acha a linha de teste pelo nome na aba que
 * acabou de ser lida e monta a escrita. Qualquer dúvida devolve `recusa`, sem
 * escrever. `rota` 0 = responder, 1 = escrever.
 */
export function codigoDoPlano(): string {
  return `const { pedido, base, intervalo } = $('Conferir pedido').first().json;
const lido = $input.first().json;
const responder = (x) => [{ json: { rota: 0, ...x } }];
const recusar = (recusa) => responder({ recusa });
const escrever = (caminho, corpo) => [{ json: { rota: 1, url: base + caminho, corpo } }];
if (lido.statusCode !== 200) return recusar("a leitura da aba " + pedido.aba + " respondeu HTTP " + lido.statusCode);
let faixa;
try {
  faixa = JSON.parse(lido.data).valueRanges[0];
} catch {
  return recusar("a leitura da aba " + pedido.aba + " não veio em JSON");
}
if (!/!A1(:|$)/.test(String(faixa.range))) return recusar("a leitura não começa em A1");
const tabela = Array.isArray(faixa.values) ? faixa.values : [];
if (pedido.acao === "ler") return responder({ valores: tabela });

const cab = (tabela[0] ?? []).map((c) => String(c).trim());
const coluna = (nome) => (cab.filter((c) => c === nome).length === 1 ? cab.indexOf(nome) : -1);
const letra = (i) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
const iNome = coluna(${JSON.stringify(COL_NOME)});
if (iNome < 0) return recusar("a aba " + pedido.aba + " não tem uma única coluna de nome");
const linhas = [];
tabela.forEach((l, i) => {
  if (i > 0 && String(l[iNome] ?? "").trim() === pedido.nome) linhas.push(i + 1);
});
if (pedido.acao === "acrescentar") {
  if (linhas.length > 0) return recusar("a linha de teste já existe");
  if (!Array.isArray(pedido.valores) || pedido.valores.length !== cab.length || pedido.valores[iNome] !== pedido.nome) {
    return recusar("os valores não são os da linha de teste");
  }
  // Intervalo com a largura do cabeçalho, não só A1: com A1 vazia (ou só com espaço), o Google
  // não acha a tabela e insere a linha no topo da aba (visto ao vivo em 23/12/2026).
  return escrever("/values/" + encodeURIComponent(intervalo + "!A1:" + letra(cab.length - 1) + "1") + ":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS", { values: [pedido.valores.map(String)] });
}
if (pedido.aba === "eventos" && linhas.length !== 1) {
  return recusar("há " + linhas.length + " linhas com o nome do teste (esperada 1)");
}
if (pedido.acao === "gravar") {
  const data = [];
  for (const c of Array.isArray(pedido.celulas) ? pedido.celulas : []) {
    const i = ["Publicar", "Hora inicial", "Acesso"].includes(c.coluna) ? coluna(c.coluna) : -1;
    if (i < 0) return recusar("coluna não permitida ou ausente: " + c.coluna);
    data.push({ range: intervalo + "!" + letra(i) + linhas[0], values: [[String(c.valor)]] });
  }
  if (data.length === 0) return recusar("nada a gravar");
  return escrever("/values:batchUpdate", { valueInputOption: "RAW", data });
}
if (linhas.length === 0) return responder({ linhas });
const ranges = linhas.map((n) => intervalo + "!A" + n + ":" + letra(Math.max(cab.length, tabela[n - 1].length) - 1) + n);
return escrever("/values:batchClear", { ranges });`;
}

/** Nome do fluxo auxiliar de um teste (é por ele que `--limpar` o acha). */
export function nomeDoAuxiliar(nomeDoTeste: string): string {
  return `Farol e2e — auxiliar temporário (${nomeDoTeste})`;
}

/**
 * Fluxo auxiliar temporário: gatilho HTTP → conferência do pedido → leitura da
 * aba → plano → resposta ou escrita, tudo numa execução, com a mesma credencial
 * do Google do fluxo principal. Nenhuma execução fica guardada no n8n (teriam a
 * chave do e2e e o conteúdo da aba).
 */
export function montarFluxoAuxiliar(
  a: Auxiliar,
  nomeDoTeste = PREFIXO_TESTE,
): {
  name: string;
  nodes: Record<string, unknown>[];
  connections: Record<string, unknown>;
  settings: Record<string, unknown>;
} {
  const no = (
    nome: string,
    tipo: string,
    versao: number,
    posicao: [number, number],
    parameters: Record<string, unknown>,
  ) => ({
    name: nome,
    type: `n8n-nodes-base.${tipo}`,
    typeVersion: versao,
    id: randomUUID(),
    position: posicao,
    parameters,
  });
  const sheets = (
    nome: string,
    posicao: [number, number],
    parameters: Record<string, unknown>,
  ) => ({
    ...no(nome, "httpRequest", 4.4, posicao, {
      url: "={{ $json.url }}",
      authentication: "predefinedCredentialType",
      nodeCredentialType: a.google.type,
      ...parameters,
      options: {
        timeout: 20000,
        response: {
          response: {
            fullResponse: true,
            neverError: true,
            responseFormat: "text",
          },
        },
      },
    }),
    credentials: { [a.google.type]: { id: a.google.id, name: a.google.name } },
  });
  const para = (...nomes: string[]) => ({
    main: nomes.map((node) => [{ node, type: "main", index: 0 }]),
  });
  return {
    name: nomeDoAuxiliar(nomeDoTeste),
    nodes: [
      {
        ...no("Pedido do e2e", "webhook", 2.1, [0, 100], {
          httpMethod: "POST",
          path: a.caminho,
          responseMode: "lastNode",
          options: {},
        }),
        webhookId: randomUUID(),
      },
      no("Conferir pedido", "code", 2, [220, 100], {
        jsCode: codigoDoAuxiliar(a),
      }),
      sheets("Sheets GET", [440, 100], { method: "GET" }),
      no("Planejar", "code", 2, [660, 100], { jsCode: codigoDoPlano() }),
      no("Rota", "switch", 3.4, [880, 100], {
        mode: "expression",
        numberOutputs: 2,
        output: "={{ $json.rota }}",
      }),
      no("Responder", "noOp", 1, [1100, 0], {}),
      sheets("Sheets POST", [1100, 200], {
        method: "POST",
        sendBody: true,
        contentType: "json",
        specifyBody: "json",
        jsonBody: "={{ JSON.stringify($json.corpo) }}",
      }),
    ],
    connections: {
      "Pedido do e2e": para("Conferir pedido"),
      "Conferir pedido": para("Sheets GET"),
      "Sheets GET": para("Planejar"),
      Planejar: para("Rota"),
      Rota: para("Responder", "Sheets POST"),
    },
    settings: {
      executionOrder: "v1",
      executionTimeout: 60,
      saveDataSuccessExecution: "none",
      saveDataErrorExecution: "none",
      saveManualExecutions: false,
      saveExecutionProgress: false,
    },
  };
}

interface CamposDeTeste {
  nome: string;
  data: string;
  hora: string;
  espaco: string;
}
function valoresDeTeste(campos: CamposDeTeste): Record<string, string> {
  return {
    // Fora de `Validado`: a `Consulta` alimenta o importador manual com ele.
    Validação: "TESTE",
    Status: "Ok",
    [COL_NOME]: campos.nome,
    "Nome do Artista": "Teste automatizado do Farol",
    "Descrição curta (até 900 caracteres)":
      "Rascunho de teste do Farol da Cultura; será apagado em seguida.",
    Frequencia: "uma vez",
    "Data inicial": campos.data,
    "Hora inicial": campos.hora,
    Espaço: campos.espaco,
    Área: "Música",
    "Classificação indicativa": "Livre",
    Público: "teste",
    Acesso: "Gratuito",
    Publicar: "sim",
  };
}

/** Valores da linha de teste na ordem do cabeçalho da aba `Eventos`. */
export function linhaDeTeste(
  cabecalho: string[],
  campos: CamposDeTeste,
): string[] {
  const valores = valoresDeTeste(campos);
  return cabecalho.map((h) => valores[String(h).trim()] ?? "");
}

/** Número da linha acrescentada (`'Eventos'!A120:Z120` → 120). */
export function linhaAcrescentada(resposta: unknown): number | null {
  const r = (resposta ?? {}) as { updates?: { updatedRange?: unknown } };
  const m = /!\$?[A-Z]+\$?(\d+)/.exec(String(r.updates?.updatedRange ?? ""));
  return m ? Number(m[1]) : null;
}

/** O que falta na planilha para o teste poder escrever (vazio = nada). */
export function faltasDaPlanilha(
  eventos: string[][],
  registro: string[][],
): string[] {
  const cab = (eventos[0] ?? []).map((h) => String(h).trim());
  const exigidas = new Set([
    ...Object.keys(
      valoresDeTeste({ nome: "", data: "", hora: "", espaco: "" }),
    ),
    ...COLUNAS_DO_FLUXO,
  ]);
  const faltas: string[] = [];
  for (const c of exigidas) {
    const n = cab.filter((h) => h === c).length;
    if (n !== 1) faltas.push(`coluna "${c}" na aba Eventos (há ${n})`);
  }
  const cabRegistro = (registro[0] ?? []).map((h) => String(h).trim());
  if (CABECALHO_REGISTRO.some((c, i) => cabRegistro[i] !== c)) {
    faltas.push(
      `cabeçalho da aba de registro (${CABECALHO_REGISTRO.join(", ")})`,
    );
  }
  return faltas;
}

export interface Diferenca {
  tipo: "mudou" | "sumiu" | "nova";
  linha: number;
  nome: string;
  colunas: string[];
}

/**
 * Linhas que mudaram entre duas leituras da mesma aba, fora as da linha de
 * teste. Linha vazia não conta (a de teste esvaziada, a que sobra no fim), nem
 * as colunas de fórmula que mudam com o relógio. Uma linha inserida ou movida
 * no meio não marca as de baixo.
 */
export function diferencas(
  antes: string[][],
  depois: string[][],
  nomeDoTeste: string,
): Diferenca[] {
  const DERIVADAS = ["Status", "Qtd. Caracteres"];
  const preparar = (tabela: string[][]) => {
    const cab = (tabela[0] ?? []).map((h) => String(h).trim());
    const iNome = cab.indexOf(COL_NOME);
    return tabela
      .map((l, i) => {
        const celulas = l.map((v, c) =>
          i > 0 && DERIVADAS.includes(cab[c] ?? "") ? "" : String(v ?? ""),
        );
        while (celulas.length > 0 && celulas.at(-1) === "") celulas.pop();
        return {
          linha: i + 1,
          nome: String(l[iNome] ?? "").trim(),
          celulas,
          cab,
          texto: JSON.stringify(celulas),
        };
      })
      .filter(
        (l) =>
          l.nome !== nomeDoTeste &&
          l.celulas.some((v, c) => v !== "" && !(c === 0 && v === "FALSE")),
      );
  };
  let a = preparar(antes);
  let d = preparar(depois);
  let inicio = 0;
  while (
    inicio < Math.min(a.length, d.length) &&
    a[inicio]?.texto === d[inicio]?.texto
  ) {
    inicio += 1;
  }
  a = a.slice(inicio);
  d = d.slice(inicio);
  while (a.length > 0 && d.length > 0 && a.at(-1)?.texto === d.at(-1)?.texto) {
    a.pop();
    d.pop();
  }
  if (a.length === d.length) {
    return d.flatMap((l, i): Diferenca[] => {
      const velha = a[i];
      if (!velha || velha.texto === l.texto) return [];
      const colunas: string[] = [];
      const n = Math.max(l.celulas.length, velha.celulas.length);
      for (let c = 0; c < n; c++) {
        if ((l.celulas[c] ?? "") !== (velha.celulas[c] ?? "")) {
          colunas.push(l.cab[c] || `coluna ${c + 1}`);
        }
      }
      return [{ tipo: "mudou", linha: l.linha, nome: l.nome, colunas }];
    });
  }
  const sobras = (de: typeof a, menos: typeof a, tipo: "sumiu" | "nova") => {
    const textos = menos.map((l) => l.texto);
    return de.flatMap((l): Diferenca[] => {
      const i = textos.indexOf(l.texto);
      if (i >= 0) {
        textos.splice(i, 1);
        return [];
      }
      return [{ tipo, linha: l.linha, nome: l.nome, colunas: [] }];
    });
  };
  return [...sobras(a, d, "sumiu"), ...sobras(d, a, "nova")];
}

/**
 * Conferências da ocorrência depois de uma atualização, lidas só em `rule`:
 * `POST /eventOccurrence/edit/{id}` grava só a regra, e as colunas `price` e
 * `description` soltas da ocorrência ficam com o valor da criação (a agenda
 * lê `rule`). Por isso elas não são comparadas.
 */
export function conferenciasDaOcorrencia(
  ocorrencias: Record<string, unknown>[],
  esperado: { startsAt: string; endsAt: string; price: string; hora: string },
): [string, boolean][] {
  const rg = regra(ocorrencias[0]);
  return [
    ["ainda uma ocorrência", ocorrencias.length === 1],
    [
      "hora nova lida de volta (rule.startsAt/endsAt)",
      rg.startsAt === esperado.startsAt && rg.endsAt === esperado.endsAt,
    ],
    ["preço novo lido de volta (rule.price)", rg.price === esperado.price],
    [
      "descrição nova lida de volta (rule.description)",
      String(rg.description ?? "").includes(`às ${esperado.hora}`),
    ],
  ];
}

function regra(
  o: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const r = o?.rule;
  if (typeof r === "string") return JSON.parse(r) as Record<string, unknown>;
  return (r as Record<string, unknown> | undefined) ?? {};
}

const q = (pares: [string, string][]) =>
  pares
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

const idDe = (v: unknown): number | null => {
  const o = (v && typeof v === "object" ? v : { id: v }) as { id?: unknown };
  const n = Number(o.id);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const mensagem = (e: unknown) => (e instanceof Error ? e.message : "?");

/** Data daqui a 60 dias em dd/mm/aaaa e AAAA-MM-DD. */
function dataFutura(agora: number): { planilha: string; iso: string } {
  const d = new Date(agora + 60 * 24 * 3600 * 1000);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const aaaa = String(d.getUTCFullYear());
  return { planilha: `${dd}/${mm}/${aaaa}`, iso: `${aaaa}-${mm}-${dd}` };
}

export interface OpcoesE2e {
  planilha: string;
  espaco: string;
  /** Nome da linha de um teste interrompido, só para limpar. */
  limpar: string | null;
}

/** Lê e confere os argumentos; devolve a mensagem de erro se não servem. */
export function lerOpcoesE2e(args: string[]): OpcoesE2e | string {
  const opcao = (nome: string): string => {
    const i = args.indexOf(nome);
    return i >= 0 ? (args[i + 1] ?? "").trim() : "";
  };
  const planilha = opcao("--planilha");
  const espaco = opcao("--espaco");
  const limpar = args.includes("--limpar") ? opcao("--limpar") : null;
  if (!/^[A-Za-z0-9_-]{20,}$/.test(planilha)) {
    return "informe --planilha <id da planilha> (o trecho entre /d/ e /edit na URL)";
  }
  if (limpar !== null && !new RegExp(PADRAO_NOME).test(limpar)) {
    return `--limpar só aceita o nome de uma linha de teste ("${PREFIXO_TESTE} <número>")`;
  }
  if (limpar === null && espaco === "") {
    return 'informe --espaco "<Nome na aba Espaço>" ou --limpar "<nome da linha de teste>"';
  }
  return { planilha, espaco, limpar };
}

/** Grava `conteudo` num arquivo novo, só do dono (600), e devolve o caminho. */
export function guardarEmArquivo(
  pasta: string,
  arquivo: string,
  conteudo: string,
): string {
  mkdirSync(pasta, { recursive: true, mode: 0o700 });
  const caminho = join(pasta, arquivo);
  writeFileSync(caminho, conteudo, { mode: 0o600, flag: "wx" });
  return caminho;
}

/** O primeiro sinal pede a limpeza; os seguintes não a interrompem. */
export function ouvirSinais(
  processo: { on(sinal: string, ouvinte: () => void): unknown },
  parada: AbortController,
  dizer: (m: string) => void,
): void {
  for (const sinal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    processo.on(sinal, () => {
      if (parada.signal.aborted) {
        dizer(`${sinal}: a limpeza está em andamento; aguarde.`);
        return;
      }
      dizer(`${sinal}: parando o teste e limpando.`);
      parada.abort(new Error(`interrompido por ${sinal}`));
    });
  }
}

// ---------------------------------------------------------------------------
// Roteiro (n8n, Mapa, relógio e arquivo entram por `Ambiente`)
// ---------------------------------------------------------------------------

type Resposta = { status: number; json: unknown };
export interface Ambiente {
  /** API pública do n8n. */
  api: Api;
  /** Pedido ao fluxo auxiliar. */
  auxiliar(a: Auxiliar, corpo: Record<string, unknown>): Promise<Resposta>;
  mapa(metodo: string, caminho: string): Promise<Resposta>;
  /** Rejeita se `sinal` abortar. */
  esperar(ms: number, sinal?: AbortSignal): Promise<unknown>;
  agora(): number;
  /** Salva fora do repositório, em modo 600; devolve o caminho. */
  guardar(arquivo: string, conteudo: string): string;
  dizer(m: string): void;
}

interface Principal {
  planilhaId: string;
  modo: string;
  ativo: boolean;
  abaEventos: string;
  abaRegistro: string;
  google: CredencialGoogle;
}

/** Lê o fluxo principal implantado: estado, configuração e credencial. */
async function lerPrincipal(api: Api): Promise<Principal> {
  const ids = await fluxosComNome(api, NOME_FLUXO);
  const [id] = ids;
  if (ids.length !== 1 || id === undefined) {
    throw new Error(
      `fluxo principal: há ${ids.length} com o nome "${NOME_FLUXO}" (esperado 1)`,
    );
  }
  const r = await api("GET", `/workflows/${id}`);
  const f = r.json as {
    nodes?: {
      name: string;
      parameters: Record<string, unknown>;
      credentials?: Record<string, { id?: string; name: string }>;
    }[];
  } | null;
  const config = f?.nodes?.find((n) => n.name === "Configuração");
  const valores = new Map(
    (
      (
        config?.parameters.assignments as {
          assignments?: { name: string; value: unknown }[];
        }
      )?.assignments ?? []
    ).map((a) => [a.name, String(a.value)]),
  );
  const [tipo, cred] = Object.entries(
    f?.nodes?.find((n) => n.name === "Ler planilha")?.credentials ?? {},
  )[0] ?? ["", { name: "" }];
  if (!cred.id) throw new Error("o nó Ler planilha está sem credencial.");
  return {
    planilhaId: valores.get("planilhaId") ?? "",
    modo: valores.get("modo") ?? "",
    ativo: await fluxoAtivo(api, id),
    abaEventos: valores.get("abaEventos") ?? "Eventos",
    abaRegistro: valores.get("abaRegistro") ?? "Envios do Mapa",
    google: { id: cred.id, name: cred.name, type: tipo },
  };
}

/**
 * Roda o teste (ou só a limpeza, com `limpar`) e devolve o código de saída:
 * 0 = tudo confere e nada sobrou; 1 = falha; 2 = nada foi escrito porque a
 * implantação não serve; 130 = interrompido por sinal (depois de limpar).
 */
export async function executarE2e(
  amb: Ambiente,
  opcoes: OpcoesE2e,
  parada: AbortSignal,
): Promise<number> {
  const { dizer } = amb;
  let falhas = 0;
  const conferir = (rotulo: string, ok: boolean): void => {
    dizer(`  ${ok ? "ok  " : "FALHA"} ${rotulo}`);
    if (!ok) falhas += 1;
  };

  const p = await lerPrincipal(amb.api);
  if (p.planilhaId !== opcoes.planilha) {
    dizer("o fluxo principal lê outra planilha. Nada foi escrito.");
    return 2;
  }
  if (opcoes.limpar === null && (!p.ativo || p.modo !== "rascunho")) {
    dizer(
      `o fluxo principal está ${p.ativo ? "ativo" : "inativo"} em modo ${p.modo}; o e2e só roda com ele ativo em modo rascunho. Nada foi escrito.`,
    );
    return 2;
  }

  const nome = opcoes.limpar ?? `${PREFIXO_TESTE} ${amb.agora()}`;
  const data = dataFutura(amb.agora());
  const aux: Auxiliar = {
    planilhaId: opcoes.planilha,
    abaEventos: p.abaEventos,
    abaRegistro: p.abaRegistro,
    caminho: randomUUID(),
    chave: randomBytes(24).toString("base64url"),
    google: p.google,
  };
  /** Pode haver linha de teste na planilha (e evento no Mapa). */
  let podeTerLinha = opcoes.limpar !== null;

  // --- Planilha, sempre pelo fluxo auxiliar --------------------------------

  const pedir = async (
    corpo: Record<string, unknown>,
  ): Promise<Record<string, unknown>> => {
    const r = await amb.auxiliar(aux, corpo);
    const j = (r.json ?? {}) as Record<string, unknown>;
    const rotulo = `fluxo auxiliar (${String(corpo.acao)})`;
    if (r.status !== 200) throw new Error(`${rotulo}: HTTP ${r.status}`);
    if (j.recusa !== undefined) {
      throw new Error(`${rotulo}: ${String(j.recusa)}`);
    }
    if (j.statusCode !== undefined && j.statusCode !== 200) {
      throw new Error(`${rotulo}: o Sheets respondeu ${String(j.statusCode)}`);
    }
    return j;
  };
  const lerAba = async (
    aba: "eventos" | "registro",
    formulas = false,
  ): Promise<string[][]> => {
    const { valores } = await pedir({ acao: "ler", aba, formulas });
    if (!Array.isArray(valores) || valores.length === 0) {
      throw new Error(`a aba de ${aba} veio vazia`);
    }
    return valores as string[][];
  };
  const avisar = (lista: Diferenca[]): void => {
    for (const d of lista.slice(0, 10)) {
      dizer(
        `  linha ${d.linha} ("${d.nome}") ${d.tipo}${d.colunas.length > 0 ? `: ${d.colunas.join(", ")}` : ""}`,
      );
    }
    if (lista.length > 10) dizer(`  … e mais ${lista.length - 10}`);
  };
  /** Escreve entre duas leituras; outra linha diferente → falha e para. */
  const escrever = async (
    corpo: Record<string, unknown>,
  ): Promise<{ resposta: Record<string, unknown>; eventos: string[][] }> => {
    const antes = await lerAba("eventos");
    let resposta: Record<string, unknown> = {};
    let erro: unknown = null;
    try {
      resposta = await pedir(corpo);
    } catch (e) {
      erro = e;
    }
    const eventos = await lerAba("eventos");
    const outras = diferencas(antes, eventos, nome);
    if (outras.length > 0) {
      avisar(outras);
      throw new Error(
        `outra linha da aba Eventos mudou junto com "${String(corpo.acao)}" (por este script ou por alguém editando): confira com o arquivo salvo`,
      );
    }
    if (erro !== null) throw erro;
    return { resposta, eventos };
  };
  /** A linha de teste numa leitura, achada pelo nome. */
  const linhaDe = (tabela: string[][]) => {
    const cab = (tabela[0] ?? []).map((h) => String(h).trim());
    const iNome = cab.indexOf(COL_NOME);
    const achadas = tabela.flatMap((l, i) =>
      i > 0 && String(l[iNome] ?? "").trim() === nome ? [{ l, i }] : [],
    );
    if (achadas.length > 1) {
      throw new Error(`há ${achadas.length} linhas com o nome do teste`);
    }
    const [unica] = achadas;
    if (!unica) return null;
    return {
      numero: unica.i + 1,
      coluna0: String(unica.l[0] ?? ""),
      campo: (h: string) => String(unica.l[cab.indexOf(h)] ?? "").trim(),
    };
  };
  const esperarRetorno = async (comeco: string, antes: string[][]) => {
    const fim = amb.agora() + ESPERA_MAX_MS;
    for (;;) {
      await amb.esperar(INTERVALO_MS, parada);
      const tabela = await lerAba("eventos");
      const l = linhaDe(tabela);
      const chegou = l?.campo("Retorno do envio").startsWith(comeco) ?? false;
      if (chegou || amb.agora() >= fim) {
        const outras = diferencas(antes, tabela, nome);
        if (outras.length > 0) {
          dizer("  aviso: mudaram durante a espera (pessoas ou o fluxo):");
          avisar(outras);
        }
        return l;
      }
    }
  };

  // --- Mapa ----------------------------------------------------------------

  const lerLista = async (
    caminho: string,
  ): Promise<Record<string, unknown>[]> => {
    const r = await amb.mapa("GET", caminho);
    if (r.status !== 200 || !Array.isArray(r.json)) {
      throw new Error(
        `leitura no Mapa (${caminho.split("?")[0]}): HTTP ${r.status}`,
      );
    }
    return r.json as Record<string, unknown>[];
  };
  /** Rascunhos (medido: só com `status=EQ(0)`) e publicados. */
  const lerEventos = async (
    filtro: [string, string],
  ): Promise<Record<string, unknown>[]> => {
    const lista: Record<string, unknown>[] = [];
    for (const status of ["EQ(0)", "GTE(1)"]) {
      lista.push(
        ...(await lerLista(
          `/api/event/find?${q([
            ["@select", "id,name,status,owner,project"],
            ["@permissions", "view"],
            filtro,
            ["status", status],
          ])}`,
        )),
      );
    }
    return lista;
  };
  const lerOcorrencias = (id: number) =>
    lerLista(
      `/api/eventOccurrence/find?${q([
        ["@select", "id,rule,status"],
        ["eventId", `EQ(${id})`],
      ])}`,
    );
  /** Só o que tem exatamente o nome do teste: a chave alcança todos os donos. */
  const eventosDoTeste = async () =>
    (await lerEventos(["name", `EQ(${nome})`])).filter((e) => e.name === nome);
  const apagar = async (rota: string): Promise<void> => {
    const r = await amb
      .mapa("DELETE", rota)
      .catch((): Resposta => ({ status: 0, json: null }));
    conferir(`apagar ${rota}: HTTP ${r.status}`, r.status === 200);
  };
  const limparMapa = async (idNaLinha: number | null): Promise<void> => {
    const achados = await eventosDoTeste();
    if (idNaLinha !== null && !achados.some((e) => idDe(e) === idNaLinha)) {
      const outro = (await lerEventos(["id", `EQ(${idNaLinha})`])).some(
        (e) => idDe(e) === idNaLinha,
      );
      if (outro) {
        conferir(
          `o ID ${idNaLinha} da linha é de outro evento; não foi apagado`,
          false,
        );
      }
    }
    for (const e of achados) {
      const id = idDe(e);
      if (id === null || idDe(e.owner) !== DONO) {
        conferir(`evento ${id} não é do dono ${DONO}; não foi apagado`, false);
        continue;
      }
      for (const o of await lerOcorrencias(id)) {
        await apagar(`/eventOccurrence/single/${idDe(o)}`);
      }
      const sobrou = (await lerOcorrencias(id)).length;
      conferir(`evento ${id}: ${sobrou} ocorrência(s) de sobra`, sobrou === 0);
      await apagar(`/event/single/${id}`);
    }
    const sobra = (await eventosDoTeste()).map((e) => idDe(e));
    conferir(
      `nada do teste sobrou no Mapa${sobra.length > 0 ? ` (eventos ${sobra.join(", ")})` : ""}`,
      sobra.length === 0,
    );
  };

  // --- Teste ---------------------------------------------------------------

  const abrirAuxiliar = async (): Promise<void> => {
    const criado = await amb.api(
      "POST",
      "/workflows",
      montarFluxoAuxiliar(aux, nome),
    );
    const id = (criado.json as { id?: string } | null)?.id;
    dizer(`fluxo auxiliar: POST HTTP ${criado.status} id ${id}`);
    if (!id) throw new Error("fluxo auxiliar não foi criado");
    const ativo = await amb.api("POST", `/workflows/${id}/activate`);
    dizer(`fluxo auxiliar: ativar HTTP ${ativo.status}`);
    if (ativo.status !== 200) throw new Error("fluxo auxiliar não ativou");
  };

  /** Lê as abas e as salva antes da primeira escrita. */
  const salvarAbas = async () => {
    const eventos = await lerAba("eventos");
    const registro = await lerAba("registro");
    const caminho = amb.guardar(
      `eventos-${amb.agora()}.json`,
      JSON.stringify({
        planilha: opcoes.planilha,
        eventos,
        eventosFormulas: await lerAba("eventos", true),
        registro,
      }),
    );
    dizer(`abas salvas antes de escrever: ${caminho}`);
    return { eventos, registro };
  };

  /** Passos 2 a 4; `return` cedo só pula as conferências seguintes. */
  const testar = async (eventos: string[][]): Promise<void> => {
    parada.throwIfAborted();
    podeTerLinha = true;
    const nova = await escrever({
      acao: "acrescentar",
      nome,
      valores: linhaDeTeste((eventos[0] ?? []).map(String), {
        nome,
        data: data.planilha,
        hora: "19:00",
        espaco: opcoes.espaco,
      }),
    });
    // Com resposta completa em texto, o nó HTTP do n8n põe o corpo em `data`, não em `body`.
    const corpo = JSON.parse(String(nova.resposta.data ?? "null")) as unknown;
    dizer(`linha de teste acrescentada: ${linhaAcrescentada(corpo) ?? "?"}`);

    dizer("criar (esperando a leitura do fluxo, até 6 min):");
    const l1 = await esperarRetorno("criado", nova.eventos);
    const idEvento = idDe(l1?.campo("ID no Mapa"));
    dizer(`  linha ${l1?.numero}: id ${idEvento}`);
    conferir(
      "retorno criado",
      l1?.campo("Retorno do envio").startsWith("criado") ?? false,
    );
    conferir("ID no Mapa preenchido", idEvento !== null);
    conferir(
      "controle gravado (v2:…)",
      /^v2:/.test(l1?.campo("Controle do envio") ?? ""),
    );
    conferir("modo rascunho não marca publicado", l1?.coluna0 !== "TRUE");
    const registro = await lerAba("registro");
    conferir(
      "envio na aba de registro, com o ID",
      registro.some(
        (l) =>
          l.includes(nome) && idEvento !== null && l.includes(String(idEvento)),
      ),
    );
    if (idEvento === null) return;
    const [ev] = await lerEventos(["id", `EQ(${idEvento})`]);
    conferir("evento com o nome certo", ev?.name === nome);
    conferir(`dono ${DONO}`, idDe(ev?.owner) === DONO);
    conferir(`projeto ${PROJETO}`, idDe(ev?.project) === PROJETO);
    conferir("evento em rascunho (status 0)", ev?.status === 0);
    const ocs = await lerOcorrencias(idEvento);
    const rg = regra(ocs[0]);
    conferir("exatamente uma ocorrência", ocs.length === 1);
    conferir("data certa", rg.startsOn === data.iso);
    conferir("hora certa", rg.startsAt === "19:00" && rg.endsAt === "20:30");

    parada.throwIfAborted();
    const mudada = await escrever({
      acao: "gravar",
      nome,
      celulas: [
        { coluna: "Hora inicial", valor: "20:15" },
        { coluna: "Acesso", valor: "Pago" },
      ],
    });
    dizer("atualizar (esperando a leitura do fluxo, até 6 min):");
    const l2 = await esperarRetorno("atualizado", mudada.eventos);
    conferir(
      "retorno atualizado com o mesmo ID",
      (l2?.campo("Retorno do envio").startsWith("atualizado") ?? false) &&
        idDe(l2?.campo("ID no Mapa")) === idEvento,
    );
    for (const [rotulo, ok] of conferenciasDaOcorrencia(
      await lerOcorrencias(idEvento),
      { startsAt: "20:15", endsAt: "21:45", price: "pago", hora: "20:15" },
    )) {
      conferir(rotulo, ok);
    }
  };

  // --- Limpeza (nunca interrompida por sinal) ------------------------------

  /** Tira o `sim` pelo nome e confirma relendo. */
  const tirarSim = async (): Promise<boolean> => {
    for (let tentativa = 1; ; tentativa++) {
      try {
        const l = linhaDe(await lerAba("eventos"));
        if (l?.campo("Publicar").toLowerCase() !== "sim") return true;
        if (tentativa > 3) return false;
        await escrever({
          acao: "gravar",
          nome,
          celulas: [{ coluna: "Publicar", valor: "não" }],
        });
      } catch (e) {
        conferir(`tirar o sim da linha de teste: ${mensagem(e)}`, false);
        if (tentativa > 3) return false;
        await amb.esperar(10_000);
      }
    }
  };
  const etapa = async (rotulo: string, acao: () => Promise<void>) => {
    try {
      await acao();
    } catch (e) {
      conferir(`${rotulo}: ${mensagem(e)}`, false);
    }
  };
  const limparTeste = async (): Promise<void> => {
    if (!(await tirarSim())) {
      conferir(
        "a linha de teste pode continuar com Publicar = sim; o Mapa não foi limpo, porque o fluxo recriaria o evento. Ponha Publicar = não à mão e rode --limpar",
        false,
      );
      return;
    }
    dizer(
      `  linha sem "sim"; esperando ${ESPERA_LEITURA_MS / 1000} s para uma leitura do fluxo em curso terminar`,
    );
    await amb.esperar(ESPERA_LEITURA_MS);
    await etapa("limpeza no Mapa", async () => {
      const l = linhaDe(await lerAba("eventos"));
      await limparMapa(idDe(l?.campo("ID no Mapa")));
    });
    await etapa("esvaziar a linha de teste", async () => {
      const l = linhaDe(await lerAba("eventos"));
      if (!l) return;
      const { eventos } = await escrever({
        acao: "limpar",
        aba: "eventos",
        nome,
      });
      conferir(
        `linha de teste ${l.numero} esvaziada (excluir a linha vazia fica para uma pessoa)`,
        linhaDe(eventos) === null,
      );
    });
    await etapa("limpar a aba de registro", async () => {
      const antes = await lerAba("registro");
      await escrever({ acao: "limpar", aba: "registro", nome });
      const depois = await lerAba("registro");
      // O fluxo pode acrescentar linhas novas; as que havia não podem mudar.
      const outras = diferencas(antes, depois, nome).filter(
        (d) => d.tipo !== "nova",
      );
      avisar(outras);
      conferir(
        "só as linhas do teste saíram da aba de registro",
        outras.length === 0 && !depois.some((l) => l.includes(nome)),
      );
    });
  };
  const fecharAuxiliar = async (): Promise<void> => {
    // Pelo nome exato: pega também o de um teste interrompido.
    for (const id of await fluxosComNome(amb.api, nomeDoAuxiliar(nome))) {
      const d = await amb.api("POST", `/workflows/${id}/deactivate`);
      const x = await amb.api("DELETE", `/workflows/${id}`);
      dizer(
        `  fluxo auxiliar ${id}: desativar HTTP ${d.status}, apagar HTTP ${x.status}`,
      );
    }
    const sobra = await fluxosComNome(amb.api, nomeDoAuxiliar(nome));
    conferir(
      `fluxo auxiliar apagado${sobra.length > 0 ? ` (sobrou ${sobra.join(", ")})` : ""}`,
      sobra.length === 0,
    );
  };

  dizer(`linha de teste: "${nome}"`);
  let abasSalvas = false;
  try {
    await abrirAuxiliar();
    const { eventos, registro } = await salvarAbas();
    abasSalvas = true;
    if (opcoes.limpar === null) {
      const faltas = faltasDaPlanilha(eventos, registro);
      if (faltas.length > 0) {
        throw new Error(`falta na planilha: ${faltas.join("; ")}`);
      }
      await testar(eventos);
    }
  } catch (e) {
    conferir(parada.aborted ? mensagem(parada.reason) : mensagem(e), false);
  }
  dizer("limpeza:");
  if (podeTerLinha && abasSalvas) await limparTeste();
  await etapa("apagar o fluxo auxiliar", fecharAuxiliar);

  if (falhas === 0) {
    dizer(opcoes.limpar === null ? "e2e: tudo confere." : "limpeza: feita.");
    return 0;
  }
  dizer(`e2e: ${falhas} falha(s). Se sobrou algo do teste: --limpar "${nome}"`);
  return parada.aborted ? 130 : 1;
}

// ---------------------------------------------------------------------------
// Execução (só com --autorizado)
// ---------------------------------------------------------------------------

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

async function chamar(url: string, init: RequestInit): Promise<Resposta> {
  // Maior que o executionTimeout do auxiliar (60 s): quando a espera acaba, a
  // escrita já terminou ou foi cortada.
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(90_000) });
  const texto = await r.text();
  try {
    return { status: r.status, json: JSON.parse(texto) as unknown };
  } catch {
    return { status: r.status, json: null };
  }
}

/** Ambiente real. Lê os `.env` só aqui, nunca ao importar o módulo. */
function ambienteReal(): Ambiente {
  const n8n = lerEnv(join(homedir(), ".config/n8n-caicara/.env"));
  const mapa = lerEnv(join(homedir(), ".config/mapas-ce-gov-br/.env"));
  const chaveApi = chaveDaApi(n8n, mapa);
  const pk = mapa.get("MAPAS_PUBLIC_KEY") ?? "";
  const sk = mapa.get("MAPAS_PRIVATE_KEY") ?? "";
  if (!chaveApi || !pk || !sk) {
    console.error(
      "faltando N8N_API_KEY/N8N_CAICARA_DEV_API_KEY ou MAPAS_PUBLIC_KEY/MAPAS_PRIVATE_KEY nos .env (só nomes impressos)",
    );
    exit(2);
  }
  const base = (n8n.get("N8N_URL") || "https://n8n.caicara.dev").replace(
    /\/$/,
    "",
  );
  const token = assinarToken({
    chavePublica: pk,
    chavePrivada: sk,
    tm: Math.floor(Date.now() / 1000),
  });
  return {
    api: (metodo, caminho, corpo) =>
      chamar(`${base}/api/v1${caminho}`, {
        method: metodo,
        headers: {
          "X-N8N-API-KEY": chaveApi,
          Accept: "application/json",
          ...(corpo === undefined
            ? {}
            : { "Content-Type": "application/json" }),
        },
        body: corpo === undefined ? null : JSON.stringify(corpo),
      }),
    auxiliar: (a, corpo) =>
      chamar(`${base}/webhook/${a.caminho}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Farol-E2E": a.chave },
        body: JSON.stringify(corpo),
      }),
    mapa: (metodo, caminho) =>
      chamar(`${BASE_MAPA}${caminho}`, {
        method: metodo,
        headers: {
          Authorization: token,
          "User-Agent": UA,
          "X-Requested-With": "XMLHttpRequest",
        },
      }),
    esperar: (ms, sinal) =>
      esperar(ms, undefined, sinal ? { signal: sinal } : {}),
    agora: Date.now,
    guardar: (arquivo, conteudo) =>
      guardarEmArquivo(
        join(homedir(), ".local/state/farol/planilha-mapas-ce"),
        arquivo,
        conteudo,
      ),
    dizer: (m) => console.log(m),
  };
}

async function principal(): Promise<void> {
  const opcoes = lerOpcoesE2e(argv.slice(2));
  if (typeof opcoes === "string") {
    console.error(opcoes);
    exit(2);
  }
  const amb = ambienteReal();
  const parada = new AbortController();
  ouvirSinais(process, parada, amb.dizer);
  try {
    exit(await executarE2e(amb, opcoes, parada.signal));
  } catch (e) {
    console.error(`e2e: ${mensagem(e)}. Nada foi escrito.`);
    exit(1);
  }
}

if (EH_PRINCIPAL) await principal();
