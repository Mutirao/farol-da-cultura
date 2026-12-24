import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  confirmarReserva,
  escolherLinhas,
  impressaoDigital,
  planejarReserva,
} from "../src/escolher-linhas.js";
import { mapearLinha } from "../src/mapear-linha.js";
import {
  planejarGravacao,
  planejarRestauracao,
} from "../src/planejar-gravacao.js";

// ---------------------------------------------------------------------------
// Leitura simulada só com as funções puras: planilha em memória, Mapa falso com
// estado. As sondas S* são as da revisão (revisao-leitura), com o resultado
// corrigido.
// ---------------------------------------------------------------------------

type Aba = string[][];
type Entrada = Parameters<typeof mapearLinha>[0];
type Atualizacao = { data: { range: string; values: unknown[][] }[] };

const NOME = "Nome (até 110 caracteres)";
const DESCRICAO = "Descrição curta (até 900 caracteres)";
const CONTROLE = "Controle do envio";
const RETORNO = "Retorno do envio";
const PADRAO: [string, string][] = [
  ["", "FALSE"],
  ["Validação", "Validado"],
  [NOME, "Pré-carnaval das luzes"],
  ["Nome do Artista", ""],
  [DESCRICAO, "Contagem regressiva."],
  ["Classificação indicativa", "Livre"],
  ["Área", "Outros"],
  ["Público", ""],
  ["Acesso", "Gratuito"],
  ["Espaço", "The Lights"],
  ["Data inicial", "30/01/27"],
  ["Data final", ""],
  ["Frequencia", "uma vez"],
  ["Hora inicial", "19:00"],
  ["Hora Final", ""],
  ["Publicar", "sim"],
  ["ID no Mapa", ""],
  [RETORNO, ""],
  [CONTROLE, ""],
  ["Status", "Ok"],
];
const CABECALHO = PADRAO.map(([c]) => c);
const ESPACOS = [
  ["Nome", "ID no Mapa Cultural"],
  ["The Lights", "8220"],
  ["Outro lugar", "9999"],
];
const CONFIG = {
  donoId: 171686,
  projetoId: 7203,
  seloId: 34,
  duracaoPadraoMin: 90,
  linguagens: JSON.parse(
    readFileSync(
      new URL("./fixtures/ce/linguagens.json", import.meta.url),
      "utf8",
    ),
  ) as string[],
  classificacoes: ["Livre", "10 anos", "12 anos"],
};
const mapear = (e: Entrada) => mapearLinha(e, CONFIG);
const impressaoDe = (e: Entrada) => impressaoDigital(mapear(e));
const T0 = Date.parse("2026-12-23T13:00:00.000Z");
const MIN = 60_000;

const linha = (s: Record<string, string> = {}): string[] =>
  PADRAO.map(([c, v]) => s[c] ?? v);
const vazia = () => CABECALHO.map(() => "");
const copia = (aba: Aba): Aba => aba.map((l) => [...l]);
const ver = (aba: Aba, n: number, coluna: string) =>
  aba[n - 1]?.[CABECALHO.indexOf(coluna)] ?? "";
const por = (aba: Aba, n: number, coluna: string, valor: string) => {
  (aba[n - 1] as string[])[CABECALHO.indexOf(coluna)] = valor;
};

function aplicar(aba: Aba, atualizacao: Atualizacao | null) {
  for (const d of atualizacao?.data ?? []) {
    const m = /^'Eventos'!([A-Z])(\d+)$/.exec(d.range);
    if (!m) throw new Error(`intervalo inesperado: ${d.range}`);
    const v = d.values[0]?.[0];
    (aba[Number(m[2]) - 1] as string[])[(m[1] as string).charCodeAt(0) - 65] =
      typeof v === "boolean" ? String(v).toUpperCase() : String(v);
  }
}

interface Evento {
  id: number;
  nome: string;
  hora: string;
  status: number;
}
function mapaFalso() {
  const eventos: Evento[] = [];
  let escritas = 0;
  const enviar = (mapa: ReturnType<typeof mapear>) => {
    if (mapa.acao === "recusar") {
      return {
        situacao: "recusado",
        desfecho: "certo",
        id: mapa.idEvento,
        erros: mapa.erros,
        avisos: [],
      };
    }
    escritas++;
    let e = eventos.find((x) => x.id === mapa.idEvento);
    if (!e) {
      e = { id: 70001 + eventos.length, nome: "", hora: "", status: 0 };
      eventos.push(e);
    }
    e.nome = mapa.evento?.name ?? "";
    e.hora = mapa.ocorrencia?.startsAt ?? "";
    e.status = 1;
    return {
      situacao: mapa.acao === "criar" ? "criado" : "atualizado",
      desfecho: "certo",
      id: e.id,
      erros: [],
      avisos: [],
    };
  };
  return { eventos, enviar, escritas: () => escritas };
}

interface Ganchos {
  antesDeReservar?: () => void;
  depoisDeReservar?: () => void;
  duranteOEnvio?: () => void;
  antesDeGravar?: () => void;
  recusaGravacao?: (linha: number) => boolean;
  lida?: Aba;
}

/** Uma leitura inteira, como o fluxo deve ligar as funções. */
function ler(
  aba: Aba,
  mapa: ReturnType<typeof mapaFalso>,
  agoraMs: number,
  g: Ganchos = {},
) {
  const comum = { modo: "publicar", espacos: ESPACOS, mapear };
  const escolha = escolherLinhas({
    ...comum,
    eventos: copia(g.lida ?? aba),
    agoraMs,
  });
  const registros: string[][] = [];
  const naoEnviadas: string[] = [];
  for (const [n, item] of escolha.enviar.entries()) {
    const reserva = planejarReserva({
      ...comum,
      item,
      eventos: copia(g.lida ?? aba),
      execucao: String(agoraMs),
      n,
      agoraMs,
    });
    if (!reserva.reservar) {
      naoEnviadas.push(reserva.motivo);
      continue;
    }
    if (n === 0) g.antesDeReservar?.();
    if (!g.recusaGravacao?.(item.numeroLinha))
      aplicar(aba, reserva.atualizacao);
    if (n === 0) g.depoisDeReservar?.();
    const c = confirmarReserva({
      ...comum,
      item,
      reserva: reserva.reserva,
      eventos: copia(aba),
    });
    if (!c.confirmada || c.item === null) {
      aplicar(aba, c.liberar);
      naoEnviadas.push(c.motivo);
      continue;
    }
    const resposta = mapa.enviar(c.item.mapa);
    if (n === 0) g.duranteOEnvio?.();
    const antes = copia(aba);
    const plano = planejarGravacao({
      item: c.item,
      resposta,
      modo: "publicar",
      quando: "23/12/2026 10:00:00",
      eventos: antes,
      impressaoDe,
    });
    if (n === 0) g.antesDeGravar?.();
    aplicar(aba, plano.atualizacao);
    aplicar(aba, plano.marcacao);
    registros.push(plano.registro);
    const r = planejarRestauracao({
      item: c.item,
      plano,
      antes,
      depois: copia(aba),
    });
    aplicar(aba, r.restaurar);
    if (r.registro) registros.push(r.registro);
  }
  return { escolha, registros, naoEnviadas };
}

const reservaDe = (aba: Aba, n = 2) => {
  const item = escolherLinhas({
    modo: "publicar",
    eventos: aba,
    espacos: ESPACOS,
    mapear,
    agoraMs: T0,
  }).enviar.find((e) => e.numeroLinha === n);
  if (!item) throw new Error("linha não escolhida");
  const plano = planejarReserva({
    item,
    modo: "publicar",
    eventos: aba,
    espacos: ESPACOS,
    mapear,
    execucao: "981",
    n: 3,
    agoraMs: T0,
  });
  return { item, plano };
};
const confirmar = (
  item: ReturnType<typeof reservaDe>["item"],
  reserva: string,
  eventos: Aba,
) =>
  confirmarReserva({
    item,
    reserva,
    modo: "publicar",
    eventos,
    espacos: ESPACOS,
    mapear,
  });

describe("planejarReserva (B1)", () => {
  it("grava só Controle do envio, no formato enviando <impressão> <execução>-<n> <hora UTC>", () => {
    const { item, plano } = reservaDe([CABECALHO, linha()]);
    expect(plano.reserva).toBe(
      `enviando ${item.impressao} 981-3 2026-12-23T13:00:00.000Z`,
    );
    expect(plano.atualizacao).toEqual({
      valueInputOption: "RAW",
      data: [{ range: "'Eventos'!S2", values: [[plano.reserva]] }],
    });
  });

  it.each<[string, (aba: Aba) => void]>([
    ["outra execução já reservou", (a) => por(a, 2, CONTROLE, "enviando x")],
    ["o conteúdo mudou", (a) => por(a, 2, "Hora inicial", "20:00")],
    ["Publicar deixou de ser sim", (a) => por(a, 2, "Publicar", "não")],
    ["a linha saiu da posição", (a) => a.splice(1, 0, vazia())],
    [
      "outra execução já terminou o envio",
      (a) => por(a, 2, CONTROLE, impressaoDaLinha(a, 2)),
    ],
    [
      "o retorno virou estado desconhecido",
      (a) => por(a, 2, RETORNO, "falha em x: estado desconhecido"),
    ],
  ])("não reserva quando %s", (_n, mudar) => {
    const aba = [CABECALHO, linha()];
    const { item } = reservaDe(aba);
    const fresca = copia(aba);
    mudar(fresca);
    const p = planejarReserva({
      item,
      modo: "publicar",
      eventos: fresca,
      espacos: ESPACOS,
      mapear,
      execucao: "982",
      n: 0,
      agoraMs: T0,
    });
    expect(p.reservar).toBe(false);
    expect(p.atualizacao).toBeNull();
    expect(p.motivo).not.toBe("");
  });
});

function impressaoDaLinha(aba: Aba, n: number): string {
  const l = Object.fromEntries(
    CABECALHO.map((c, i) => [c || "publicado", aba[n - 1]?.[i] ?? ""]),
  );
  return impressaoDe({
    versao: 1,
    modo: "publicar",
    numeroLinha: n,
    linha: l,
    espacos: [{ nome: "The Lights", idMapa: "8220" }],
  });
}

describe("confirmarReserva (B1, M2)", () => {
  const reservada = () => {
    const aba = [CABECALHO, linha()];
    const { item, plano } = reservaDe(aba);
    aplicar(aba, plano.atualizacao);
    return { aba, item, reserva: plano.reserva };
  };

  it("uma linha só, com sim e a mesma impressão: confirma e devolve o item com a reserva", () => {
    const { aba, item, reserva } = reservada();
    const c = confirmar(item, reserva, aba);
    expect(c).toMatchObject({ confirmada: true, motivo: "", liberar: null });
    expect(c.item).toEqual({ ...item, reserva });
  });

  it("a linha reservada andou: não confirma e libera onde a reserva está", () => {
    const { aba, item, reserva } = reservada();
    aba.splice(1, 0, vazia());
    const c = confirmar(item, reserva, aba);
    expect(c.confirmada).toBe(false);
    expect(c.motivo).toMatch(/mudaram de lugar/);
    expect(c.liberar?.data.map((d) => d.range)).toEqual(["'Eventos'!S3"]);
  });

  it("reserva ausente da aba (gravação recusada): não confirma e não há o que liberar", () => {
    const { item, reserva } = reservada();
    const c = confirmar(item, reserva, [CABECALHO, linha()]);
    expect(c).toMatchObject({ confirmada: false, item: null, liberar: null });
  });

  it("reserva em duas linhas (copiada): não confirma e libera as duas", () => {
    const { aba, item, reserva } = reservada();
    aba.push([...(aba[1] as string[])]);
    const c = confirmar(item, reserva, aba);
    expect(c.confirmada).toBe(false);
    expect(c.liberar?.data).toEqual([
      { range: "'Eventos'!S2", values: [[""]] },
      { range: "'Eventos'!S3", values: [[""]] },
    ]);
  });

  it.each([
    ["Publicar", "não"],
    ["Hora inicial", "20:00"],
    ["Espaço", "Outro lugar"],
  ])("%s mudou para %s: não confirma e libera a linha", (coluna, valor) => {
    const { aba, item, reserva } = reservada();
    por(aba, 2, coluna, valor);
    const c = confirmar(item, reserva, aba);
    expect(c.confirmada).toBe(false);
    aplicar(aba, c.liberar);
    expect(ver(aba, 2, CONTROLE)).toBe("");
  });
});

describe("sondas da revisão, com o resultado corrigido", () => {
  it("S1: hora corrigida durante o envio → um evento só, atualizado na leitura seguinte", () => {
    const mapa = mapaFalso();
    const aba = [CABECALHO, linha()];
    ler(aba, mapa, T0, {
      duranteOEnvio: () => por(aba, 2, "Hora inicial", "20:00"),
    });
    expect(ver(aba, 2, "ID no Mapa")).toBe("70001");
    ler(aba, mapa, T0 + 5 * MIN);
    expect(mapa.eventos).toEqual([
      { id: 70001, nome: "Pré-carnaval das luzes", hora: "20:00", status: 1 },
    ]);
    expect(ler(aba, mapa, T0 + 10 * MIN).escolha.enviar).toEqual([]);
  });

  it("S2: a enviada é editada → a gêmea sem sim não é tocada em duas leituras", () => {
    const mapa = mapaFalso();
    const gemea = linha({ Publicar: "", [DESCRICAO]: "Outra descrição." });
    const aba = [CABECALHO, linha(), [...gemea]];
    ler(aba, mapa, T0, {
      duranteOEnvio: () => por(aba, 2, "Hora inicial", "20:00"),
    });
    ler(aba, mapa, T0 + 5 * MIN);
    expect(aba[2]).toEqual(gemea);
    expect(ver(aba, 2, "ID no Mapa")).toBe("70001");
    expect(mapa.eventos).toHaveLength(1);
  });

  it("S2b: linha inserida acima de gêmeas → grava na que foi enviada", () => {
    const mapa = mapaFalso();
    const gemea = linha({ Publicar: "", [DESCRICAO]: "não enviada" });
    const aba = [CABECALHO, [...gemea], linha({ [DESCRICAO]: "enviada" })];
    ler(aba, mapa, T0, { duranteOEnvio: () => aba.splice(1, 0, vazia()) });
    expect(aba[2]).toEqual(gemea);
    expect(ver(aba, 4, "ID no Mapa")).toBe("70001");
    ler(aba, mapa, T0 + 5 * MIN);
    expect(mapa.eventos).toHaveLength(1);
    expect(mapa.escritas()).toBe(1);
  });

  it("S2b na reserva: linha inserida antes de reservar → nada enviado; a leitura seguinte envia a certa", () => {
    const mapa = mapaFalso();
    const gemea = linha({ Publicar: "", [DESCRICAO]: "não enviada" });
    const aba = [CABECALHO, [...gemea], linha({ [DESCRICAO]: "enviada" })];
    ler(aba, mapa, T0, { antesDeReservar: () => aba.splice(1, 0, vazia()) });
    expect(mapa.escritas()).toBe(0);
    expect(aba[2]).toEqual(gemea);
    ler(aba, mapa, T0 + 5 * MIN);
    expect(ver(aba, 4, "ID no Mapa")).toBe("70001");
    expect(aba[2]).toEqual(gemea);
  });

  it("S3: linha copiada com o ID e data trocada → só a cópia é recusada, evento intacto", () => {
    const mapa = mapaFalso();
    const aba = [CABECALHO, linha()];
    ler(aba, mapa, T0);
    aba.push([...(aba[1] as string[])]);
    por(aba, 3, "Data inicial", "06/02/27");
    ler(aba, mapa, T0 + 5 * MIN);
    expect(mapa.escritas()).toBe(1);
    expect(ver(aba, 2, RETORNO)).toMatch(/^criado em /);
    expect(ver(aba, 3, RETORNO)).toContain(
      "ID no Mapa: o ID 70001 está nas linhas 2 e 3; se copiou a linha, apague ID no Mapa",
    );
    expect(ler(aba, mapa, T0 + 10 * MIN).escolha.enviar).toEqual([]);
  });

  it("S4: planilha recusa a gravação em seis leituras → nenhuma escrita no Mapa", () => {
    const mapa = mapaFalso();
    const aba = [CABECALHO, linha()];
    for (let i = 0; i < 6; i++) {
      const r = ler(aba, mapa, T0 + i * 5 * MIN, {
        recusaGravacao: () => true,
      });
      expect(r.naoEnviadas).toHaveLength(1);
    }
    expect(mapa.escritas()).toBe(0);
  });

  it("S5: execução com leitura velha, depois que outra terminou → não envia de novo", () => {
    const mapa = mapaFalso();
    const aba = [CABECALHO, linha()];
    const lida = copia(aba);
    ler(aba, mapa, T0);
    ler(aba, mapa, T0 + MIN, { lida });
    expect(mapa.eventos).toHaveLength(1);
    expect(mapa.escritas()).toBe(1);
    expect(ver(aba, 2, "ID no Mapa")).toBe("70001");
  });

  it("S5: a outra execução ainda está enviando → a reserva dela segura a linha", () => {
    const mapa = mapaFalso();
    const aba = [CABECALHO, linha()];
    ler(aba, mapa, T0, {
      duranteOEnvio: () => {
        const r = ler(aba, mapa, T0 + MIN);
        expect(r.escolha.reservadas).toEqual([2]);
      },
    });
    expect(mapa.escritas()).toBe(1);
  });

  it("S10: linha inserida entre a releitura e a gravação → a atingida volta ao que era", () => {
    const mapa = mapaFalso();
    const outra = linha({
      [NOME]: "Outro evento",
      Publicar: "",
      "ID no Mapa": "555",
      [RETORNO]: "atualizado antes",
      [CONTROLE]: "v2:antigo",
    });
    const aba = [CABECALHO, [...outra], linha()];
    const r = ler(aba, mapa, T0, {
      antesDeGravar: () => aba.splice(1, 0, vazia()),
    });
    expect(aba[2]).toEqual(outra);
    expect(r.registros).toHaveLength(2);
    // Sem a segunda gravação (que é do fluxo), a certa continua reservada.
    expect(ver(aba, 4, CONTROLE)).toMatch(/^enviando /);
    expect(ler(aba, mapa, T0 + 5 * MIN).escolha.reservadas).toEqual([4]);
    expect(mapa.escritas()).toBe(1);
  });

  it("S11: Publicar trocado para não durante a espera → não publica", () => {
    const mapa = mapaFalso();
    const aba = [
      CABECALHO,
      linha({ [NOME]: "Primeiro" }),
      linha({ [NOME]: "Cancelado" }),
    ];
    ler(aba, mapa, T0, {
      duranteOEnvio: () => por(aba, 3, "Publicar", "não"),
    });
    expect(mapa.eventos.map((e) => e.nome)).toEqual(["Primeiro"]);
    expect(ver(aba, 3, CONTROLE)).toBe("");
  });

  it("S21: execução cortada depois da reserva → não reenvia; vencida, vira estado desconhecido", () => {
    const mapa = mapaFalso();
    const aba = [CABECALHO, linha()];
    aplicar(aba, reservaDe(aba).plano.atualizacao);
    const cedo = ler(aba, mapa, T0 + 5 * MIN).escolha;
    expect(cedo).toMatchObject({ enviar: [], reservadas: [2], vencidas: [] });
    const tarde = ler(aba, mapa, T0 + 16 * MIN).escolha;
    expect(tarde.enviar).toEqual([]);
    const [vencida] = tarde.vencidas;
    if (!vencida) throw new Error("sem vencida");
    const plano = planejarGravacao({
      item: vencida,
      falha: vencida.falha,
      modo: "publicar",
      quando: "23/12/2026 10:16:00",
      eventos: aba,
      impressaoDe,
    });
    aplicar(aba, plano.atualizacao);
    expect(ver(aba, 2, RETORNO)).toMatch(
      /^falha em .*estado desconhecido: confira no Mapa.*apagar este retorno/,
    );
    const depois = ler(aba, mapa, T0 + 20 * MIN).escolha;
    expect(depois).toMatchObject({ enviar: [], vencidas: [], bloqueadas: [2] });
    expect(mapa.escritas()).toBe(0);
  });

  it("S24: vinte linhas que a planilha não deixa gravar não prendem as cinco de baixo", () => {
    const mapa = mapaFalso();
    const aba = [
      CABECALHO,
      ...Array.from({ length: 25 }, (_, i) => linha({ [NOME]: `Show ${i}` })),
    ];
    for (let i = 0; i < 3; i++) {
      ler(aba, mapa, T0 + i * 5 * MIN, { recusaGravacao: (n) => n <= 21 });
    }
    expect(mapa.eventos.map((e) => e.nome).sort()).toEqual([
      "Show 20",
      "Show 21",
      "Show 22",
      "Show 23",
      "Show 24",
    ]);
    expect(mapa.escritas()).toBe(5);
  });
});
