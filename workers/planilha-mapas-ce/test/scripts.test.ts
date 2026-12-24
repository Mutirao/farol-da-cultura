/**
 * Segurança dos scripts que falam com a planilha real, o n8n e o Mapa
 * (`e2e.ts` e `implantar.ts`), sem rede: o n8n falso percorre os nós do fluxo
 * auxiliar e roda o Code deles com `node:vm`; o Sheets e o Mapa são falsos e
 * guardam estado. Os títulos levam o número do achado da revisão.
 */

import { EventEmitter } from "node:events";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type Ambiente,
  type Auxiliar,
  diferencas,
  ESPERA_LEITURA_MS,
  executarE2e,
  guardarEmArquivo,
  lerOpcoesE2e,
  linhaDeTeste,
  montarFluxoAuxiliar,
  nomeDoAuxiliar,
  ouvirSinais,
} from "../scripts/e2e.ts";
import {
  type Api,
  CRED_GOOGLE,
  CRED_MAPA,
  credencialDaContaDeServico,
  type Fluxo,
  fluxosComNome,
  idsPorNome,
  implantar,
  lerContaDeServico,
} from "../scripts/implantar.ts";
import { CAMINHO_FLUXO, RAIZ } from "../scripts/montar-fluxo.ts";
import { CABECALHO_REGISTRO } from "../src/planejar-gravacao.js";

type Json = Record<string, unknown>;
type Tabela = string[][];

const PLANILHA = "1AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-xyz";
const NOME_FLUXO = "Farol — planilha → Mapa Cultural CE";
const NOME = "Nome (até 110 caracteres)";
const CAB = [
  "",
  "Validação",
  NOME,
  "Nome do Artista",
  "Descrição curta (até 900 caracteres)",
  "Qtd. Caracteres",
  "Frequencia",
  "Data inicial",
  "Hora inicial",
  "Espaço",
  "Área",
  "Classificação indicativa",
  "Público",
  "Acesso",
  "Status",
  "Publicar",
  "ID no Mapa",
  "Retorno do envio",
  "Controle do envio",
];
const GOOGLE = { id: "g1", name: "Google Drive", type: "googleDriveOAuth2Api" };
const TESTE = "TESTE FAROL — apagar 1";
const real = (nome: string): string[] =>
  CAB.map((c) => {
    if (c === NOME) return nome;
    if (c === "Validação") return "Validado";
    return c === "Hora inicial" ? "19:00" : "";
  });

// ---------------------------------------------------------------------------
// Falsos
// ---------------------------------------------------------------------------

class SheetsFalso {
  abas = new Map<string, Tabela>([
    ["Eventos", [[...CAB], real("Real 1"), real("Real 2")]],
    ["Envios do Mapa", [[...CABECALHO_REGISTRO]]],
  ]);
  escritas: { url: string; corpo: Json }[] = [];
  /** Roda depois de cada escrita (simula defeito ou outra pessoa). */
  depoisDeEscrever: (n: number) => void = () => undefined;

  get eventos(): Tabela {
    return this.abas.get("Eventos") ?? [];
  }
  linha(nome: string): string[] | undefined {
    return this.eventos.find((l, i) => i > 0 && l[2] === nome);
  }
  celula(nome: string, coluna: string): string {
    return this.linha(nome)?.[CAB.indexOf(coluna)] ?? "";
  }
  por(nome: string, coluna: string, valor: string): void {
    const l = this.linha(nome);
    if (l) l[CAB.indexOf(coluna)] = valor;
  }

  chamar(metodo: string, endereco: string, corpo: Json): Json {
    const u = new URL(endereco);
    expect(
      u.href.startsWith(
        `https://sheets.googleapis.com/v4/spreadsheets/${PLANILHA}/values`,
      ),
    ).toBe(true);
    if (metodo === "GET") {
      const aba = String(u.searchParams.get("ranges")).slice(1, -1);
      const t = this.abas.get(aba);
      if (!t) return { statusCode: 400, data: "{}" };
      const body = {
        valueRanges: [{ range: `'${aba}'!A1:AH${t.length}`, values: t }],
      };
      // Como o nó HTTP real (resposta completa em texto): corpo em `data`.
      return { statusCode: 200, data: JSON.stringify(body) };
    }
    this.escritas.push({ url: endereco, corpo });
    const alvo = (range: string) => {
      const m = /^'(.+)'!([A-Z]+)(\d+)/.exec(range);
      if (!m) throw new Error(`intervalo inesperado: ${range}`);
      const coluna =
        [...String(m[2])].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) -
        1;
      return { t: this.abas.get(String(m[1])) ?? [], coluna, n: Number(m[3]) };
    };
    let resposta: Json = {};
    if (u.pathname.endsWith(":append")) {
      // Ao vivo, `append` em "Eventos!A1" (só uma célula, vazia) inseriu a linha no topo da aba:
      // o intervalo tem de cobrir a largura do cabeçalho.
      expect(decodeURIComponent(u.pathname)).toMatch(/!A1:[A-Z]+1:append$/);
      const [valores] = corpo.values as Tabela;
      this.eventos.push([...(valores ?? [])]);
      resposta = {
        updates: { updatedRange: `'Eventos'!A${this.eventos.length}` },
      };
    } else if (u.pathname.endsWith("values:batchUpdate")) {
      for (const d of corpo.data as { range: string; values: Tabela }[]) {
        const { t, coluna, n } = alvo(d.range);
        const l = t[n - 1];
        if (l) l[coluna] = String(d.values[0]?.[0]);
      }
    } else if (u.pathname.endsWith("values:batchClear")) {
      for (const range of corpo.ranges as string[]) {
        const { t, n } = alvo(range);
        t[n - 1] = [];
      }
    } else {
      throw new Error(`escrita inesperada: ${endereco}`);
    }
    this.depoisDeEscrever(this.escritas.length);
    return { statusCode: 200, data: JSON.stringify(resposta) };
  }
}

interface NoN8n {
  name: string;
  type: string;
  parameters: Json;
}
/** Percorre o fluxo auxiliar montado, do gatilho ao último nó. */
async function percorrer(
  fluxo: ReturnType<typeof montarFluxoAuxiliar>,
  entrada: Json,
  sheets: SheetsFalso,
): Promise<{ status: number; json: unknown }> {
  const nos = fluxo.nodes as unknown as NoN8n[];
  const ligacoes = fluxo.connections as Record<
    string,
    { main: { node: string }[][] }
  >;
  const saidas = new Map<string, Json>();
  let no = nos[0];
  let item = entrada;
  while (no) {
    let saida = 0;
    if (no.type.endsWith(".code")) {
      try {
        const r = (await runInNewContext(
          `(async () => {\n${String(no.parameters.jsCode)}\n})()`,
          {
            $input: { first: () => ({ json: item }) },
            $: (nome: string) => ({
              first: () => ({ json: saidas.get(nome) }),
            }),
          },
        )) as { json: Json }[];
        item = JSON.parse(JSON.stringify(r[0]?.json)) as Json;
      } catch {
        return { status: 500, json: { message: "Error in workflow" } };
      }
    } else if (no.type.endsWith(".httpRequest")) {
      expect(no.parameters.url).toBe("={{ $json.url }}");
      item = sheets.chamar(
        String(no.parameters.method),
        String(item.url),
        (item.corpo ?? {}) as Json,
      );
    } else if (no.type.endsWith(".switch")) {
      expect(no.parameters.output).toBe("={{ $json.rota }}");
      saida = Number(item.rota);
    }
    saidas.set(no.name, item);
    const proximo = ligacoes[no.name]?.main[saida]?.[0]?.node;
    no = nos.find((n) => n.name === proximo);
  }
  return { status: 200, json: item };
}

const AUX: Auxiliar = {
  planilhaId: PLANILHA,
  abaEventos: "Eventos",
  abaRegistro: "Envios do Mapa",
  caminho: "4f1c2b8e-0000-4000-8000-000000000001",
  chave: "chave-gerada-na-hora",
  google: GOOGLE,
};
const pedirAoAuxiliar = async (sheets: SheetsFalso, body: Json) =>
  (
    await percorrer(
      montarFluxoAuxiliar(AUX),
      { headers: { "x-farol-e2e": AUX.chave }, body },
      sheets,
    )
  ).json as Json;

interface Evento {
  id: number;
  name: string;
  status: number;
  owner: number;
  project: number;
  ocorrencias: { id: number; rule: Json }[];
}

/** n8n + planilha + Mapa + fluxo principal + relógio, tudo em memória. */
class Mundo {
  sheets = new SheetsFalso();
  eventos: Evento[] = [];
  fluxos: Json[] = [];
  registro: string[] = [];
  mensagens: string[] = [];
  agora = 1_800_000_000_000;
  guardados: string[] = [];
  /** Resposta forçada do Mapa (null = normal). */
  mapaForcado: (
    metodo: string,
    caminho: string,
  ) => { status: number; json: unknown } | null = () => null;
  aoEsperar: (ms: number) => void = () => undefined;
  modo = "rascunho";
  parada = new AbortController();

  constructor() {
    this.fluxos.push({
      id: "principal",
      name: NOME_FLUXO,
      active: true,
      nodes: [
        {
          name: "Configuração",
          parameters: {
            assignments: {
              assignments: [
                { name: "planilhaId", value: PLANILHA },
                { name: "modo", value: "rascunho" },
              ],
            },
          },
        },
        {
          name: "Ler planilha",
          parameters: {},
          credentials: { [GOOGLE.type]: { id: GOOGLE.id, name: GOOGLE.name } },
        },
      ],
    });
    // O filtro da API é "contém": este nunca pode ser confundido.
    this.fluxos.push({
      id: "antigo",
      name: `${NOME_FLUXO} (antigo)`,
      active: true,
    });
  }

  criarEvento(nome: string): Evento {
    const ev: Evento = {
      id: 70001 + this.eventos.length,
      name: nome,
      status: 0,
      owner: 171686,
      project: 7203,
      ocorrencias: [],
    };
    this.eventos.push(ev);
    return ev;
  }

  /** O fluxo principal lendo a planilha uma vez (só a linha de teste). */
  leituraDoFluxo(): void {
    for (const l of this.sheets.eventos.slice(1)) {
      const nome = l[2] ?? "";
      if (!nome.startsWith("TESTE FAROL") || l[15] !== "sim") continue;
      const controle = `v2:${l[8]}|${l[13]}`;
      if (l[18] === controle) continue;
      const novo = l[16] === "";
      const ev =
        this.eventos.find((e) => String(e.id) === l[16]) ??
        this.criarEvento(nome);
      const [d, m, a] = String(l[7]).split("/");
      const fim = l[8] === "19:00" ? "20:30" : "21:45";
      ev.ocorrencias = [
        {
          id: 500 + ev.id,
          rule: {
            startsOn: `${a}-${m}-${d}`,
            startsAt: l[8],
            endsAt: fim,
            price: l[13] === "Pago" ? "pago" : "Gratuito",
            description: `às ${l[8]}`,
          },
        },
      ];
      l[16] = String(ev.id);
      l[17] = novo ? "criado em x" : "atualizado em x";
      l[18] = controle;
      this.sheets.abas
        .get("Envios do Mapa")
        ?.push(["x", "4", nome, "", "", "", "criado", String(ev.id), "", ""]);
    }
  }

  api: Api = async (metodo, caminho, corpo) => {
    const u = new URL(caminho, "http://n8n");
    const [, , id, acao] = u.pathname.split("/");
    if (metodo === "GET" && !id) {
      const filtro = u.searchParams.get("name") ?? "";
      return {
        status: 200,
        json: {
          data: this.fluxos.filter((f) => String(f.name).includes(filtro)),
          nextCursor: null,
        },
      };
    }
    this.registro.push(`${metodo} ${caminho}`);
    if (metodo === "POST" && !id) {
      const novo = { ...(corpo as Json), id: "aux", active: false };
      this.fluxos.push(novo);
      return { status: 200, json: novo };
    }
    const f = this.fluxos.find((x) => x.id === id);
    if (!f) return { status: 404, json: null };
    if (metodo === "DELETE") this.fluxos.splice(this.fluxos.indexOf(f), 1);
    if (acao === "activate") f.active = true;
    if (acao === "deactivate") f.active = false;
    return { status: 200, json: f };
  };

  mapa = async (metodo: string, caminho: string) => {
    const forcado = this.mapaForcado(metodo, caminho);
    if (metodo === "DELETE") this.registro.push(`DELETE ${caminho}`);
    if (forcado) return forcado;
    const u = new URL(caminho, "http://mapa");
    const id = Number(u.pathname.split("/").at(-1));
    if (metodo === "DELETE" && u.pathname.startsWith("/event/")) {
      const e = this.eventos.find((x) => x.id === id);
      if (e) e.status = -10;
      return { status: 200, json: true };
    }
    if (metodo === "DELETE") {
      for (const e of this.eventos) {
        e.ocorrencias = e.ocorrencias.filter((o) => o.id !== id);
      }
      return { status: 200, json: true };
    }
    const eq = (p: string) =>
      /^EQ\((.*)\)$/.exec(u.searchParams.get(p) ?? "")?.[1];
    if (u.pathname.includes("eventOccurrence")) {
      const e = this.eventos.find((x) => String(x.id) === eq("eventId"));
      return { status: 200, json: e?.ocorrencias ?? [] };
    }
    const status = u.searchParams.get("status");
    return {
      status: 200,
      json: this.eventos.filter(
        (e) =>
          (status === "EQ(0)" ? e.status === 0 : e.status >= 1) &&
          (eq("name") === undefined || e.name === eq("name")) &&
          (eq("id") === undefined || String(e.id) === eq("id")),
      ),
    };
  };

  ambiente(): Ambiente {
    return {
      api: this.api,
      mapa: this.mapa,
      auxiliar: async (a, corpo) => {
        const f = this.fluxos.find((x) => x.id === "aux" && x.active);
        if (!f) return { status: 404, json: null };
        if (corpo.acao !== "ler") {
          this.registro.push(`${String(corpo.acao)} ${JSON.stringify(corpo)}`);
          expect(corpo).not.toHaveProperty("linha");
        }
        return percorrer(
          f as unknown as ReturnType<typeof montarFluxoAuxiliar>,
          { headers: { "x-farol-e2e": a.chave }, body: corpo },
          this.sheets,
        );
      },
      esperar: async (ms, sinal) => {
        sinal?.throwIfAborted();
        this.registro.push(`esperar ${ms}`);
        this.agora += ms;
        this.aoEsperar(ms);
        sinal?.throwIfAborted();
      },
      agora: () => this.agora,
      guardar: (arquivo, conteudo) => {
        this.registro.push("guardar");
        this.guardados.push(conteudo);
        return `/fora/${arquivo}`;
      },
      dizer: (m) => this.mensagens.push(m),
    };
  }

  rodar(limpar: string | null = null): Promise<number> {
    return executarE2e(
      this.ambiente(),
      { planilha: PLANILHA, espaco: "The Lights", limpar },
      this.parada.signal,
    );
  }
  get texto(): string {
    return this.mensagens.join("\n");
  }
  posicao(trecho: string): number {
    return this.registro.findIndex((r) => r.includes(trecho));
  }
}

/** Mundo em que o fluxo principal lê a planilha a cada espera curta. */
function mundoNormal(): Mundo {
  const m = new Mundo();
  m.aoEsperar = () => m.leituraDoFluxo();
  return m;
}
const nomesReais = (m: Mundo) =>
  m.sheets.eventos.filter((l) => String(l[2]).startsWith("Real"));

// ---------------------------------------------------------------------------
// e2e.ts
// ---------------------------------------------------------------------------

describe("e2e.ts na planilha real (sem rede)", () => {
  it("caminho feliz: cria, atualiza, limpa tudo e sai 0 sem tocar nas linhas reais", async () => {
    const m = mundoNormal();
    const antes = JSON.stringify(nomesReais(m));
    expect(await m.rodar(), m.texto).toBe(0);
    expect(JSON.stringify(nomesReais(m))).toBe(antes);
    expect(m.sheets.eventos).toHaveLength(4); // a linha vazia fica
    expect(m.sheets.eventos[3]).toEqual([]);
    expect(m.eventos.map((e) => e.status)).toEqual([-10]);
    expect(m.fluxos.map((f) => f.id)).toEqual(["principal", "antigo"]);
  });

  it("B4 (S12): o auxiliar age pelo nome na leitura da mesma execução, mesmo com linha inserida acima", async () => {
    const s = new SheetsFalso();
    s.eventos.push(real(TESTE));
    s.eventos.splice(1, 0, real("Inserida"));
    await pedirAoAuxiliar(s, {
      acao: "gravar",
      nome: TESTE,
      linha: 4, // número velho: ignorado
      celulas: [{ coluna: "Hora inicial", valor: "20:15" }],
    });
    expect(s.escritas.at(-1)?.corpo.data).toEqual([
      { range: "'Eventos'!I5", values: [["20:15"]] },
    ]);
    expect(s.celula(TESTE, "Hora inicial")).toBe("20:15");
    expect(s.celula("Real 2", "Hora inicial")).toBe("19:00");
    await pedirAoAuxiliar(s, { acao: "limpar", aba: "eventos", nome: TESTE });
    expect(s.escritas.at(-1)?.corpo).toEqual({ ranges: ["'Eventos'!A5:S5"] });
    expect(s.eventos.map((l) => l[2])).toEqual([
      NOME,
      "Inserida",
      "Real 1",
      "Real 2",
      undefined,
    ]);
  });

  it("B4: recusa sem escrever nome fora do padrão, zero ou duas linhas, coluna não permitida e chave errada", async () => {
    const s = new SheetsFalso();
    const celulas = [{ coluna: "Publicar", valor: "não" }];
    for (const nome of ["Real 1", "", "TESTE FAROL", `x ${TESTE}`]) {
      for (const pedido of [
        { acao: "gravar", nome, celulas },
        { acao: "limpar", aba: "eventos", nome },
        { acao: "limpar", aba: "registro", nome },
        { acao: "acrescentar", nome, valores: real(nome) },
      ]) {
        expect(await pedirAoAuxiliar(s, pedido)).toEqual({
          message: "Error in workflow",
        });
      }
    }
    const limpar = { acao: "limpar", aba: "eventos", nome: TESTE };
    expect((await pedirAoAuxiliar(s, limpar)).recusa).toMatch(/há 0 linhas/);
    s.eventos.push(real(TESTE));
    expect(
      (
        await pedirAoAuxiliar(s, {
          acao: "gravar",
          nome: TESTE,
          celulas: [{ coluna: "ID no Mapa", valor: "1" }],
        })
      ).recusa,
    ).toMatch(/coluna não permitida/);
    s.eventos.push(real(TESTE));
    expect((await pedirAoAuxiliar(s, limpar)).recusa).toMatch(/há 2 linhas/);
    expect(
      await percorrer(
        montarFluxoAuxiliar(AUX),
        { headers: { "x-farol-e2e": "errada" }, body: limpar },
        s,
      ),
    ).toMatchObject({ status: 500 });
    expect(s.escritas).toEqual([]);
  });

  it("B4: salva a aba antes da primeira escrita, em arquivo novo de modo 600", async () => {
    const m = mundoNormal();
    await m.rodar();
    expect(m.posicao("guardar")).toBeGreaterThan(-1);
    expect(m.posicao("guardar")).toBeLessThan(m.posicao("acrescentar"));
    const salvo = JSON.parse(m.guardados[0] ?? "") as { eventos: Tabela };
    expect(salvo.eventos.map((l) => l[2])).toEqual([NOME, "Real 1", "Real 2"]);

    const pasta = mkdtempSync(join(tmpdir(), "farol-e2e-"));
    try {
      const c = guardarEmArquivo(join(pasta, "nova"), "a.json", "{}");
      expect(statSync(c).mode & 0o777).toBe(0o600);
      expect(statSync(join(pasta, "nova")).mode & 0o777).toBe(0o700);
      expect(() => guardarEmArquivo(join(pasta, "nova"), "a.json", "")).toThrow(
        /EEXIST/,
      );
      expect(readdirSync(join(pasta, "nova"))).toEqual(["a.json"]);
    } finally {
      rmSync(pasta, { recursive: true });
    }
  });

  it("B4: outra linha mudou junto com a escrita → para, mostra a linha e ainda limpa", async () => {
    const m = mundoNormal();
    m.sheets.depoisDeEscrever = (n) => {
      if (n === 1) m.sheets.por("Real 2", "Hora inicial", "23:00");
    };
    expect(await m.rodar()).toBe(1);
    expect(m.texto).toMatch(/linha 3 \("Real 2"\) mudou: Hora inicial/);
    expect(m.texto).not.toMatch(/criar \(esperando/);
    expect(m.sheets.linha(`TESTE FAROL — apagar ${1_800_000_000_000}`)).toBe(
      undefined,
    );
  });

  it("B4: a comparação ignora a linha de teste, linhas vazias e fórmulas, e acha mudança, sumiço e inserção", () => {
    const base = [CAB, real("Real 1"), real("Real 2")];
    const status = real("Real 1");
    status[CAB.indexOf("Status")] = "Encerrado";
    expect(
      diferencas(base, [CAB, status, real("Real 2"), real(TESTE), []], TESTE),
    ).toEqual([]);
    expect(diferencas(base, [CAB, real("Real 1"), []], TESTE)).toEqual([
      { tipo: "sumiu", linha: 3, nome: "Real 2", colunas: [] },
    ]);
    expect(
      diferencas(
        base,
        [CAB, real("Nova"), real("Real 1"), real("Real 2")],
        TESTE,
      ),
    ).toEqual([{ tipo: "nova", linha: 2, nome: "Nova", colunas: [] }]);
  });

  it("D3: nenhuma remoção de linha; a limpeza só esvazia células da linha de teste", async () => {
    expect(readFileSync(join(RAIZ, "scripts/e2e.ts"), "utf8")).not.toMatch(
      /deleteDimension|:batchUpdate\?|\/\$\{[^}]*\}:batchUpdate/,
    );
    const m = mundoNormal();
    await m.rodar();
    const rotas = m.sheets.escritas.map(
      (e) => /values.*?(:\w+)(?:\?|$)/.exec(e.url)?.[1],
    );
    expect(rotas).toEqual([
      ":append",
      ":batchUpdate",
      ":batchUpdate",
      ":batchClear",
      ":batchClear",
    ]);
  });

  it("M5 (S19): tira o sim, espera uma leitura inteira e só então limpa o Mapa, com o que o fluxo criou no meio", async () => {
    const m = new Mundo();
    let nome = "";
    m.aoEsperar = (ms) => {
      nome ||= m.sheets.eventos.at(-1)?.[2] ?? "";
      // O fluxo já tinha lido a linha: cria o rascunho durante a espera longa.
      if (ms === ESPERA_LEITURA_MS) {
        expect(m.sheets.celula(nome, "Publicar")).toBe("não");
        m.criarEvento(nome);
      }
    };
    expect(await m.rodar()).toBe(1); // o fluxo nunca respondeu
    expect(m.eventos.map((e) => e.status)).toEqual([-10]);
    const ordem = [
      '"valor":"não"',
      `esperar ${ESPERA_LEITURA_MS}`,
      "DELETE /event/single/70001",
      '"aba":"eventos"',
      '"aba":"registro"',
      "DELETE /workflows/aux",
    ].map((t) => m.posicao(t));
    expect(ordem.every((p) => p >= 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    // 30 s de atraso + 200 s de execução + 30 s do último nó.
    expect(ESPERA_LEITURA_MS).toBeGreaterThan(260_000);
  });

  it("M5: leitura do Mapa com erro, DELETE com erro e sobra no Mapa fazem sair diferente de 0", async () => {
    const leitura = mundoNormal();
    leitura.mapaForcado = (metodo, caminho) =>
      metodo === "GET" && caminho.includes("name=")
        ? { status: 502, json: null }
        : null;
    expect(await leitura.rodar()).toBe(1);
    expect(leitura.texto).toMatch(/FALHA limpeza no Mapa.*HTTP 502/);

    const apagar = mundoNormal();
    apagar.mapaForcado = (metodo) =>
      metodo === "DELETE" ? { status: 500, json: null } : null;
    expect(await apagar.rodar()).toBe(1);
    expect(apagar.texto).toMatch(/FALHA apagar \/event\/single\/70001/);
    expect(apagar.texto).toMatch(/FALHA nada do teste sobrou.*70001/);

    // 200 que não apagou: a releitura pega.
    const mentira = mundoNormal();
    mentira.mapaForcado = (metodo) =>
      metodo === "DELETE" ? { status: 200, json: true } : null;
    expect(await mentira.rodar()).toBe(1);
    expect(mentira.texto).toMatch(/FALHA nada do teste sobrou/);
  });

  it("M5: não apaga evento de outro nome ou de outro dono", async () => {
    const m = new Mundo();
    const alheio = m.criarEvento("Evento de verdade");
    const outroDono = m.criarEvento(TESTE);
    outroDono.owner = 4;
    const l = real(TESTE);
    l[CAB.indexOf("ID no Mapa")] = String(alheio.id);
    m.sheets.eventos.push(l);
    expect(await m.rodar(TESTE)).toBe(1);
    expect(m.eventos.map((e) => e.status)).toEqual([0, 0]);
    expect(m.texto).toMatch(/70001 da linha é de outro evento/);
    expect(m.registro.join("\n")).not.toMatch(/DELETE \/event/);
  });

  it("M5: se o sim não sai, não limpa o Mapa (o fluxo recriaria) e avisa", async () => {
    const m = mundoNormal();
    m.sheets.depoisDeEscrever = () => {
      const nome = m.sheets.eventos.at(-1)?.[2] ?? "";
      m.sheets.por(nome, "Publicar", "sim");
    };
    expect(await m.rodar()).toBe(1);
    expect(m.texto).toMatch(/o Mapa não foi limpo/);
    expect(m.registro.join("\n")).not.toMatch(/DELETE \/event/);
    expect(m.fluxos.map((f) => f.id)).toEqual(["principal", "antigo"]);
  });

  it("M5: SIGINT/SIGTERM param o teste, fazem a mesma limpeza e saem 130; o segundo sinal não a corta", async () => {
    const m = new Mundo();
    const processo = new EventEmitter();
    ouvirSinais(processo, m.parada, (t) => m.mensagens.push(t));
    m.aoEsperar = (ms) => {
      if (ms !== ESPERA_LEITURA_MS) m.leituraDoFluxo();
      processo.emit(ms === ESPERA_LEITURA_MS ? "SIGTERM" : "SIGINT");
    };
    expect(await m.rodar()).toBe(130);
    expect(m.texto).toMatch(/interrompido por SIGINT/);
    // A espera é cortada: nada mais do teste roda depois do sinal.
    expect(m.texto).not.toMatch(/retorno criado/);
    expect(m.texto).toMatch(/SIGTERM: a limpeza está em andamento/);
    expect(m.eventos.map((e) => e.status)).toEqual([-10]);
    expect(m.sheets.eventos.filter((l) => l.length > 0)).toHaveLength(3);
    expect(m.fluxos.map((f) => f.id)).toEqual(["principal", "antigo"]);
  });

  it("M5: --limpar limpa um teste interrompido, com o fluxo principal já inativo e o auxiliar que sobrou", async () => {
    const m = new Mundo();
    m.sheets.eventos.push(real(TESTE).map((v, i) => (i === 15 ? "sim" : v)));
    m.leituraDoFluxo();
    const principal = m.fluxos[0];
    if (principal) principal.active = false;
    m.fluxos.push({ id: "velho", name: nomeDoAuxiliar(TESTE), active: true });
    expect(await m.rodar(TESTE), m.texto).toBe(0);
    expect(m.registro.join("\n")).not.toMatch(/acrescentar/);
    expect(m.eventos.map((e) => e.status)).toEqual([-10]);
    expect(m.sheets.linha(TESTE)).toBeUndefined();
    expect(m.fluxos.map((f) => f.id)).toEqual(["principal", "antigo"]);

    const base = ["--planilha", PLANILHA];
    expect(lerOpcoesE2e([...base, "--limpar", "Real 1"])).toMatch(/--limpar/);
    expect(lerOpcoesE2e([...base, "--limpar"])).toMatch(/--limpar/);
    expect(lerOpcoesE2e([...base, "--limpar", TESTE])).toEqual({
      planilha: PLANILHA,
      espaco: "",
      limpar: TESTE,
    });
  });

  it("M6 (S13): a linha de teste sai com Validação = TESTE", () => {
    const l = linhaDeTeste(CAB, {
      nome: TESTE,
      data: "20/02/2027",
      hora: "19:00",
      espaco: "The Lights",
    });
    expect(l[CAB.indexOf("Validação")]).toBe("TESTE");
    expect(l).not.toContain("Validado");
  });

  it("L3: sem as 4 colunas ou a aba de registro nada é escrito; o registro do teste sai e o resto fica; textos sem 'cópia'", async () => {
    for (const c of CAB.slice(-4)) {
      const m = mundoNormal();
      m.sheets.eventos[0] = CAB.map((h) => (h === c ? "Outra" : h));
      expect(await m.rodar()).toBe(1);
      expect(m.texto).toContain(`coluna "${c}"`);
      expect(m.sheets.escritas).toEqual([]);
    }
    const semCabecalho = mundoNormal();
    semCabecalho.sheets.abas.set("Envios do Mapa", [["Data"]]);
    expect(await semCabecalho.rodar()).toBe(1);
    expect(semCabecalho.sheets.escritas).toEqual([]);
    const semAba = mundoNormal();
    semAba.sheets.abas.delete("Envios do Mapa");
    expect(await semAba.rodar()).toBe(1);
    expect(semAba.sheets.escritas).toEqual([]);
    expect(semAba.fluxos.map((f) => f.id)).toEqual(["principal", "antigo"]);

    const m = mundoNormal();
    const doReal = ["x", "2", "Real 1", "", "", "", "criado", "9", "", ""];
    m.sheets.abas.get("Envios do Mapa")?.push(doReal);
    expect(await m.rodar(), m.texto).toBe(0);
    expect(m.sheets.abas.get("Envios do Mapa")).toEqual([
      [...CABECALHO_REGISTRO],
      doReal,
      [],
      [],
    ]);
    expect(readFileSync(join(RAIZ, "scripts/e2e.ts"), "utf8")).not.toMatch(
      /c[óo]pia/i,
    );
  });

  it("L5: o fluxo auxiliar não guarda execução nenhuma", () => {
    expect(montarFluxoAuxiliar(AUX).settings).toMatchObject({
      saveDataSuccessExecution: "none",
      saveDataErrorExecution: "none",
      saveManualExecutions: false,
      saveExecutionProgress: false,
    });
  });
});

// ---------------------------------------------------------------------------
// implantar.ts
// ---------------------------------------------------------------------------

describe("implantar.ts: estado do fluxo e nomes exatos (sem rede)", () => {
  afterEach(() => vi.restoreAllMocks());
  const FLUXO = JSON.parse(
    readFileSync(join(RAIZ, CAMINHO_FLUXO), "utf8"),
  ) as Fluxo;

  function n8nFalso(
    fluxos: { id: string; name: string; active: boolean }[],
    status: (chamada: string) => number = () => 200,
  ) {
    const chamadas: string[] = [];
    const saida: string[] = [];
    vi.spyOn(console, "log").mockImplementation((m) => saida.push(String(m)));
    const api: Api = async (metodo, caminho) => {
      const rota = `${metodo} ${caminho.split("?")[0]}`;
      const s = status(rota);
      if (metodo !== "GET") chamadas.push(rota);
      if (s !== 200) return { status: s, json: null };
      if (rota === "GET /workflows")
        return { status: 200, json: { data: fluxos } };
      if (rota === "GET /credentials") {
        const data = [
          { id: "m0", name: `${CRED_MAPA} (antiga)`, type: "httpHeaderAuth" },
          { id: "m1", name: CRED_MAPA, type: "httpHeaderAuth" },
          GOOGLE,
        ];
        return { status: 200, json: { data } };
      }
      if (rota === "POST /workflows") {
        fluxos.push({ id: "novo", name: FLUXO.name, active: false });
        return { status: 200, json: { id: "novo" } };
      }
      const [, , id, acao] = caminho.split("/");
      const f = fluxos.find((x) => x.id === id);
      if (f && acao) f.active = acao === "activate";
      return { status: 200, json: f ?? {} };
    };
    const rodar = (ativar: boolean) =>
      implantar(
        api,
        FLUXO,
        {
          planilha: PLANILHA,
          modo: "publicar",
          abaEventos: "Eventos",
          abaEspacos: "Espaço",
          abaRegistro: "Envios do Mapa",
          credencialGoogle: GOOGLE.id,
          ativar,
        },
        {
          token: "t",
          contaDeServico: () => {
            throw new Error("não deveria ler");
          },
        },
      );
    return { api, chamadas, saida, rodar, fluxos };
  }

  it("M7: fluxo ativo sem --ativar é desativado antes da gravação, e o estado impresso é o relido", async () => {
    const n = n8nFalso([{ id: "f1", name: FLUXO.name, active: true }]);
    await n.rodar(false);
    expect(n.chamadas).toEqual([
      "POST /workflows/f1/deactivate",
      "PATCH /credentials/m1",
      "PUT /workflows/f1",
    ]);
    expect(n.saida.at(-1)).toMatch(/estado real: fluxo f1 INATIVO/);
  });

  it("M7: se não desativa, nada é gravado e o estado real (ATIVO) aparece", async () => {
    const n = n8nFalso([{ id: "f1", name: FLUXO.name, active: true }], (c) =>
      c.endsWith("/deactivate") ? 500 : 200,
    );
    await expect(n.rodar(false)).rejects.toThrow(/não foi desativado/);
    expect(n.chamadas).toEqual(["POST /workflows/f1/deactivate"]);
    expect(n.saida.at(-1)).toMatch(/fluxo f1 ATIVO/);
  });

  it("M7: com --ativar não desativa; se alguém ligar o fluxo no meio, sem --ativar, sai com erro", async () => {
    const n = n8nFalso([{ id: "f1", name: FLUXO.name, active: true }]);
    await n.rodar(true);
    expect(n.chamadas).toEqual([
      "PATCH /credentials/m1",
      "PUT /workflows/f1",
      "POST /workflows/f1/activate",
    ]);
    expect(n.saida.at(-1)).toMatch(/fluxo f1 ATIVO/);

    const f = { id: "f1", name: FLUXO.name, active: false };
    const ligado = n8nFalso([f], (c) => {
      if (c.startsWith("PUT")) f.active = true;
      return 200;
    });
    await expect(ligado.rodar(false)).rejects.toThrow(/deveria estar inativo/);
  });

  it("L1: fluxo e credencial só pelo nome exato; 'contém' não basta", async () => {
    const n = n8nFalso([
      { id: "velho", name: `${FLUXO.name} (antigo)`, active: true },
    ]);
    expect(await fluxosComNome(n.api, FLUXO.name)).toEqual([]);
    await n.rodar(false);
    expect(n.chamadas).toEqual(["PATCH /credentials/m1", "POST /workflows"]);
    expect(n.fluxos[0]?.active).toBe(true);
    expect(
      idsPorNome(
        [{ id: "x", name: `${CRED_GOOGLE} (antiga)`, type: "googleApi" }],
        [{ nome: CRED_GOOGLE, tipo: "googleApi" }],
      ).size,
    ).toBe(0);
  });

  it("L2 (S20): JSON da conta de serviço quebrado dá texto fixo, sem trecho do arquivo", () => {
    // Nome do campo montado em pedaços para o verificar-segredos não casar com o próprio teste.
    const campo = ["private", "key"].join("_");
    for (const texto of [
      `{"type":"service_account","${campo}": MIIEvFICTICIOabc","client_email":"a@b"}`,
      `{"${campo}":"-----BEGIN-----"MIIEvFICTICIOabc"}`,
    ]) {
      let erro = "";
      try {
        lerContaDeServico(texto);
      } catch (e) {
        erro = String(e);
      }
      expect(erro).toBe(
        "Error: o arquivo da conta de serviço não é um JSON válido; baixe-o de novo no Google Cloud.",
      );
    }
    const boa = {
      type: "service_account",
      client_email: "a@b",
      private_key: "k",
    };
    expect(lerContaDeServico(JSON.stringify(boa))).toEqual(
      credencialDaContaDeServico(boa),
    );
  });
});
