import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  conferirAtrasoDoGatilho,
  confirmarReserva,
  escolherLinhas,
  impressaoDigital,
  planejarReserva,
  podeComecarLinha,
} from "../src/escolher-linhas.js";
import { mapearLinha } from "../src/mapear-linha.js";
import { planejarGravacao } from "../src/planejar-gravacao.js";

// ---------------------------------------------------------------------------
// Fixtures e utilitários
// ---------------------------------------------------------------------------

const lerFixture = (caminho: string): string =>
  readFileSync(new URL(`./fixtures/${caminho}`, import.meta.url), "utf8");

/** CSV mínimo (aspas duplas, vírgula, CRLF ou LF). */
function lerCsv(conteudo: string): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = "";
  let aspas = false;
  for (let i = 0; i < conteudo.length; i++) {
    const c = conteudo.charAt(i);
    if (aspas) {
      if (c === '"' && conteudo.charAt(i + 1) === '"') {
        campo += '"';
        i++;
      } else if (c === '"') {
        aspas = false;
      } else {
        campo += c;
      }
    } else if (c === '"') {
      aspas = true;
    } else if (c === ",") {
      linha.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && conteudo.charAt(i + 1) === "\n") i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else {
      campo += c;
    }
  }
  if (campo !== "" || linha.length > 0) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas;
}

const PADRAO: [string, string][] = [
  ["", "FALSE"],
  ["Validação", "Validado"],
  ["Status", "Ok"],
  ["Nome (até 110 caracteres)", "Pré-carnaval das luzes"],
  ["Nome do Artista", ""],
  ["Descrição curta (até 900 caracteres)", "Contagem regressiva."],
  ["Classificação indicativa", "Livre"],
  ["Área", "Outros"],
  ["Público", ""],
  ["Acesso", "Gratuito"],
  ["Espaço", "The Lights"],
  ["Data inicial", "30/01/26"],
  ["Data final", ""],
  ["Frequencia", "uma vez"],
  ["Hora inicial", "19:00"],
  ["Hora Final", ""],
  ["Publicar", "sim"],
  ["ID no Mapa", ""],
  ["Retorno do envio", ""],
  ["Controle do envio", ""],
];
const CABECALHO = PADRAO.map(([c]) => c);
const col = (nome: string) => CABECALHO.indexOf(nome);
const linha = (s: Record<string, string> = {}): string[] =>
  PADRAO.map(([c, v]) => s[c || "A"] ?? v);

const ESPACOS = [
  ["Nome", "ID no Mapa Cultural"],
  ["The Lights", "8220"],
  ["Outro lugar", "9999"],
];
const T0 = Date.parse("2026-12-23T13:00:00.000Z");
const MIN = 60_000;

const CONFIG = {
  donoId: 171686,
  projetoId: 7203,
  seloId: 34,
  linguagens: JSON.parse(lerFixture("ce/linguagens.json")) as string[],
  classificacoes: [
    "Livre",
    "10 anos",
    "12 anos",
    "14 anos",
    "16 anos",
    "18 anos",
  ],
  duracaoPadraoMin: 90,
};
type Entrada = Parameters<typeof mapearLinha>[0];
const mapear = (e: Entrada) => mapearLinha(e, CONFIG);

function escolher(
  linhas: string[][],
  extra: Partial<Parameters<typeof escolherLinhas>[0]> = {},
) {
  return escolherLinhas({
    modo: "rascunho",
    eventos: [CABECALHO, ...linhas],
    espacos: ESPACOS,
    mapear,
    agoraMs: T0,
    ...extra,
  });
}
type Extra = Parameters<typeof escolher>[1];

/** Impressão que a linha teria se fosse enviada agora. */
function impressao(valores: string[], extra: Extra = {}): string {
  const v = [...valores];
  v[col("Controle do envio")] = "";
  const item = escolher([v], extra).enviar[0];
  if (!item) throw new Error("linha não escolhida");
  return item.impressao;
}

/** Linha com o controle do próprio conteúdo: já enviada. */
function enviada(s: Record<string, string> = {}, extra: Extra = {}): string[] {
  const v = linha(s);
  v[col("Controle do envio")] = impressao(v, extra);
  return v;
}
const numeros = (r: ReturnType<typeof escolher>) =>
  r.enviar.map((e) => e.numeroLinha);

// ---------------------------------------------------------------------------
// Regras
// ---------------------------------------------------------------------------

describe("colunas exigidas", () => {
  it.each([
    "Publicar",
    "ID no Mapa",
    "Retorno do envio",
    "Controle do envio",
    "Validação",
    "Nome (até 110 caracteres)",
    "Data inicial",
    "Hora inicial",
    "Espaço",
  ])("sem a coluna %s: nada é enviado e o motivo diz qual falta", (coluna) => {
    const cab = CABECALHO.map((h) => (h === coluna ? "Outra coisa" : h));
    const r = escolher([], { eventos: [cab, linha()] });
    expect(r.enviar).toEqual([]);
    expect(r.faltando).toEqual([coluna]);
    expect(r.erro).toContain(coluna);
  });

  it("cabeçalhos com espaços nas pontas são aparados", () => {
    const cab = CABECALHO.map((h) => (h ? ` ${h}  ` : h));
    const r = escolher([], { eventos: [cab, linha()] });
    expect(r.faltando).toEqual([]);
    expect(r.enviar[0]?.entrada.linha.Publicar).toBe("sim");
  });
});

describe("configuração da leitura", () => {
  it.each(["", "publica", "PUBLICAR!", undefined])(
    "modo %j é erro de configuração: nada é enviado",
    (modo) => {
      const r = escolher([linha()], { modo });
      expect(r.enviar).toEqual([]);
      expect(r.erro).toMatch(/modo/);
    },
  );

  it("publicar e rascunho (sem diferenciar maiúsculas) seguem na entrada", () => {
    expect(
      escolher([linha()], { modo: " Publicar " }).enviar[0]?.entrada.modo,
    ).toBe("publicar");
    expect(
      escolher([linha()], { modo: "rascunho" }).enviar[0]?.entrada.modo,
    ).toBe("rascunho");
  });

  it("sem a hora da leitura nada é enviado (não dá para julgar reservas)", () => {
    const r = escolher([linha()], { agoraMs: Number.NaN });
    expect(r.enviar).toEqual([]);
    expect(r.erro).toMatch(/hora da leitura/);
  });
});

describe("Publicar = sim", () => {
  it("só linhas com sim (sem maiúsculas e pontas); o cabeçalho nunca entra", () => {
    const r = escolher([
      linha({ Publicar: " SIM " }),
      linha({ Publicar: "não" }),
      linha({ Publicar: "" }),
      linha({ Publicar: "sim, depois" }),
      linha({ Publicar: "Sim" }),
    ]);
    expect(numeros(r)).toEqual([2, 6]);
  });

  it("linha mais curta que o cabeçalho (células vazias no fim) não quebra", () => {
    const r = escolher([linha().slice(0, col("Publicar") + 1)]);
    expect(r.enviar).toHaveLength(1);
    expect(r.enviar[0]?.entrada.linha["Controle do envio"]).toBe("");
  });
});

describe("D1: impressão digital do que iria ao Mapa", () => {
  it("formato v2:<hash>, igual para objetos com chaves em outra ordem", () => {
    const a = impressaoDigital({ acao: "criar", evento: { b: 1, a: [2, 1] } });
    expect(a).toMatch(/^v2:[0-9a-f]{14}$/);
    expect(
      impressaoDigital({ evento: { a: [2, 1], b: 1 }, acao: "criar" }),
    ).toBe(a);
    expect(
      impressaoDigital({ evento: { a: [1, 2], b: 1 }, acao: "criar" }),
    ).not.toBe(a);
  });

  it("a escolha devolve a saída do mapeamento e a impressão dela", () => {
    const e = escolher([linha()]).enviar[0];
    if (!e) throw new Error("sem item");
    expect(e.mapa).toEqual(mapear(e.entrada));
    expect(e.impressao).toBe(impressaoDigital(e.mapa));
  });

  it("conteúdo igual ao guardado não é enviado", () => {
    expect(escolher([enviada()]).enviar).toEqual([]);
  });

  it.each([
    ["Nome (até 110 caracteres)", "Outro nome"],
    ["Descrição curta (até 900 caracteres)", "Outra descrição"],
    ["Hora inicial", "20:00"],
    ["Espaço", "Outro lugar"],
  ])("mudar %s reenvia", (coluna, valor) => {
    const v = enviada();
    v[col(coluna)] = valor;
    expect(numeros(escolher([v]))).toEqual([2]);
  });

  it("Validação, Retorno e maiúsculas em Publicar não reenviam", () => {
    // PUBLICADO só muda o envio de linha sem ID (teste seguinte).
    for (const [id, validacao] of [
      ["", "Sem status"],
      ["12345", "PUBLICADO"],
    ] as const) {
      const v = enviada({ "ID no Mapa": id });
      v[col("Validação")] = validacao;
      v[col("Retorno do envio")] = "erro em 23/12/2026 10:00";
      v[col("Publicar")] = "SIM";
      expect(escolher([v]).enviar, validacao).toEqual([]);
    }
  });

  it("Validação vira PUBLICADO numa linha sem ID: volta só para ser recusada, uma vez", () => {
    const v = enviada();
    v[col("Validação")] = "PUBLICADO";
    const [item] = escolher([v]).enviar;
    expect(item?.mapa).toMatchObject({ acao: "recusar", evento: null });
    expect(item?.mapa.erros.map((e) => e.campo)).toEqual(["ID no Mapa"]);
    v[col("Controle do envio")] = item?.impressao ?? "";
    expect(escolher([v]).enviar).toEqual([]);
  });

  it.each(["", "70001"])(
    "Status vazio (ID %j): recusada uma vez, não volta na leitura seguinte, e volta uma vez quando vira Ok",
    (id) => {
      const v = linha({ Status: "", "ID no Mapa": id });
      const [recusa] = escolher([v]).enviar;
      expect(recusa?.mapa).toMatchObject({ acao: "recusar", evento: null });
      expect(recusa?.mapa.erros.map((e) => e.campo)).toEqual(["Status"]);
      v[col("Controle do envio")] = recusa?.impressao ?? "";
      expect(escolher([v], { agoraMs: T0 + 5 * MIN }).enviar).toEqual([]);
      v[col("Status")] = "Ok";
      const [envio] = escolher([v]).enviar;
      expect(envio?.mapa.acao).toBe(id === "" ? "criar" : "atualizar");
      v[col("Controle do envio")] = envio?.impressao ?? "";
      expect(escolher([v], { agoraMs: T0 + 5 * MIN }).enviar).toEqual([]);
    },
  );

  it("linha já enviada que perde o Status volta uma vez, só para ser recusada", () => {
    const v = enviada({ "ID no Mapa": "70001" });
    expect(escolher([v]).enviar).toEqual([]);
    v[col("Status")] = "";
    const r = escolher([v]);
    expect(numeros(r)).toEqual([2]);
    expect(r.enviar[0]?.mapa).toMatchObject({ acao: "recusar", evento: null });
    v[col("Controle do envio")] = r.enviar[0]?.impressao ?? "";
    expect(escolher([v]).enviar).toEqual([]);
  });

  it("S7: coluna nova na aba, vazia ou com nota, não reenvia", () => {
    const eventos = [
      [...CABECALHO, "Responsável"],
      [...enviada(), ""],
      [...enviada(), "Ana"],
    ];
    expect(escolher([], { eventos }).enviar).toEqual([]);
  });

  it("mover colunas de lugar não reenvia", () => {
    const mover = (l: string[]) => [l[0] as string, ...l.slice(1).reverse()];
    expect(
      escolher([], { eventos: [mover(CABECALHO), mover(enviada())] }).enviar,
    ).toEqual([]);
  });

  it("S8: recusada por falta de espaço volta quando a aba Espaço é corrigida", () => {
    const v = enviada({ Espaço: "Casa Nova" });
    expect(escolher([v]).enviar).toEqual([]);
    const r = escolher([v], { espacos: [...ESPACOS, ["Casa Nova", "9001"]] });
    expect(r.enviar[0]?.mapa.ocorrencia?.spaceId).toBe(9001);
  });

  it("S9: linha com ID enviada em rascunho volta quando o modo passa a publicar", () => {
    const v = enviada({ "ID no Mapa": "12345" });
    expect(escolher([v]).enviar).toEqual([]);
    const r = escolher([v], { modo: "publicar" });
    expect(r.enviar[0]?.mapa).toMatchObject({
      acao: "atualizar",
      evento: { status: 1 },
    });
  });

  it("preencher ID no Mapa à mão reenvia como atualização", () => {
    const v = enviada();
    v[col("ID no Mapa")] = "12345";
    expect(escolher([v]).enviar[0]?.mapa).toMatchObject({
      acao: "atualizar",
      idEvento: 12345,
    });
  });

  it("controle antigo v1 reenvia", () => {
    const v = linha({ "Controle do envio": "v1:0123456789abcd" });
    expect(numeros(escolher([v]))).toEqual([2]);
  });
});

describe("B2: ID no Mapa repetido", () => {
  const COM_ID = { "ID no Mapa": "70001" };

  it("S3: recusa a cópia mudada, sem dados de envio; a já enviada que não mudou fica como está", () => {
    const original = enviada(COM_ID);
    const copiada = [...original];
    copiada[col("Data inicial")] = "06/02/26";
    const r = escolher([original, copiada]);
    expect(numeros(r)).toEqual([3]);
    for (const e of r.enviar) {
      expect(e.mapa).toEqual({
        acao: "recusar",
        idEvento: 70001,
        erros: [
          {
            campo: "ID no Mapa",
            mensagem:
              "o ID 70001 está nas linhas 2 e 3; se copiou a linha, apague ID no Mapa, Retorno e Controle da cópia, desmarque a coluna A (e, se a Validação dela mostrar PUBLICADO, troque a fórmula pela padrão, a que mostra Validado) e corrija os dados dela ou deixe Publicar = não na cópia",
          },
        ],
        evento: null,
        ocorrencia: null,
        busca: null,
      });
    }
  });

  it("R3: recusada a cópia, a original corrigida volta a ser enviada; mudadas juntas, as duas são recusadas", () => {
    const original = enviada(COM_ID);
    const copiada = [...original];
    copiada[col("Data inicial")] = "06/02/26";
    const juntas = [[...original], [...copiada]];
    (juntas[0] as string[])[col("Hora inicial")] = "20:00";
    expect(escolher(juntas).enviar.map((e) => e.mapa.acao)).toEqual([
      "recusar",
      "recusar",
    ]);
    const [recusa] = escolher([original, copiada]).enviar;
    copiada[col("Controle do envio")] = recusa?.impressao ?? "";
    original[col("Hora inicial")] = "20:00";
    // A ordem das linhas não decide de quem é o ID.
    for (const [aba, n] of [
      [[original, copiada], 2],
      [[copiada, original], 3],
    ] as const) {
      const r = escolher(aba.map((l) => [...l]));
      expect(r.enviar).toMatchObject([
        { numeroLinha: n, mapa: { acao: "atualizar", idEvento: 70001 } },
      ]);
    }
  });

  it("R3: cópia recusada que tem outro erro (Status vazio) também deixa de disputar o ID; a original corrigida volta", () => {
    const original = enviada(COM_ID);
    const copiada = [...original];
    copiada[col("Data inicial")] = "06/02/26";
    copiada[col("Status")] = "";
    const [recusa] = escolher([original, copiada]).enviar;
    expect(recusa).toMatchObject({ numeroLinha: 3, mapa: { acao: "recusar" } });
    expect(recusa?.mapa.erros.map((e) => e.campo)).toEqual([
      "ID no Mapa",
      "Status",
    ]);
    copiada[col("Controle do envio")] = recusa?.impressao ?? "";
    expect(escolher([original, copiada]).enviar).toEqual([]);
    original[col("Hora inicial")] = "20:00";
    for (const [aba, n] of [
      [[original, copiada], 2],
      [[copiada, original], 3],
    ] as const) {
      const r = escolher(aba.map((l) => [...l]));
      expect(r.enviar).toMatchObject([
        { numeroLinha: n, mapa: { acao: "atualizar", idEvento: 70001 } },
      ]);
    }
  });

  it("conta também linhas sem sim", () => {
    const r = escolher([linha(COM_ID), linha({ ...COM_ID, Publicar: "" })]);
    expect(numeros(r)).toEqual([2]);
    expect(r.enviar[0]?.mapa.acao).toBe("recusar");
  });

  it("recusa gravada não se repete, nem se as linhas andarem; corrigida a cópia, a original volta", () => {
    const linhas = [
      linha(COM_ID),
      linha({ ...COM_ID, "Hora inicial": "20:00" }),
    ];
    for (const e of escolher(linhas).enviar) {
      (linhas[e.numeroLinha - 2] as string[])[col("Controle do envio")] =
        e.impressao;
    }
    expect(escolher(linhas).enviar).toEqual([]);
    const vazia = CABECALHO.map(() => "");
    expect(escolher([vazia, ...linhas]).enviar).toEqual([]);
    (linhas[1] as string[])[col("ID no Mapa")] = "";
    expect(escolher(linhas).enviar.map((e) => e.mapa.acao)).toEqual([
      "atualizar",
      "criar",
    ]);
  });

  it("IDs diferentes ou vazios não são repetição", () => {
    const r = escolher([
      linha(COM_ID),
      linha({ "ID no Mapa": "70002" }),
      linha(),
      linha(),
    ]);
    expect(r.enviar.map((e) => e.mapa.acao).sort()).toEqual([
      "atualizar",
      "atualizar",
      "criar",
      "criar",
    ]);
  });
});

describe("estado desconhecido não reenvia", () => {
  const desconhecido =
    "falha em 23/12/2026 10:00: sem resultado do fluxo (tempo esgotado); estado desconhecido: confira no Mapa antes de reenviar";

  it("linha com sim, conteúdo mudado e retorno de estado desconhecido fica de fora (bloqueada)", () => {
    const r = escolher([linha({ "Retorno do envio": desconhecido })]);
    expect(r.enviar).toEqual([]);
    expect(r.bloqueadas).toEqual([2]);
  });

  it("retorno de erro ou recusa comum não bloqueia quando o conteúdo muda", () => {
    const r = escolher([
      linha({ "Retorno do envio": "erro em 23/12/2026 10:00; id 5; …" }),
      linha({
        "Retorno do envio": "recusado em 23/12/2026 10:00; Hora inicial: …",
      }),
    ]);
    expect(numeros(r)).toEqual([2, 3]);
    expect(r.bloqueadas).toEqual([]);
  });
});

describe("B1: linhas reservadas", () => {
  const reserva = (ms: number) =>
    `enviando v2:0123456789abcd 981-0 ${new Date(ms).toISOString()}`;
  const com = (controle: string, s: Record<string, string> = {}) =>
    linha({ ...s, "Controle do envio": controle });

  it("reserva de até 15 minutos: pulada", () => {
    const r = escolher([com(reserva(T0 - 15 * MIN))]);
    expect(r).toMatchObject({ enviar: [], reservadas: [2], vencidas: [] });
  });

  it.each([
    ["mais de 15 minutos", reserva(T0 - 15 * MIN - 1)],
    ["sem hora legível", "enviando qualquer coisa"],
  ])("reserva com %s: vencida, não é enviada", (_n, controle) => {
    const r = escolher([com(controle)]);
    expect(r).toMatchObject({ enviar: [], reservadas: [] });
    expect(r.vencidas).toEqual([
      {
        numeroLinha: 2,
        identidade: {
          nome: "Pré-carnaval das luzes",
          data: "30/01/26",
          hora: "19:00",
          espaco: "The Lights",
        },
        reserva: controle,
        vencida: true,
        falha: expect.stringContaining("passou de 15 minutos"),
      },
    ]);
  });

  it("a vencida sai mesmo se Publicar deixou de ser sim", () => {
    const r = escolher([com(reserva(T0 - 60 * MIN), { Publicar: "não" })]);
    expect(r.vencidas).toHaveLength(1);
  });
});

describe("teto por leitura", () => {
  const vinteECinco = Array.from({ length: 25 }, (_, i) =>
    linha({ "Nome (até 110 caracteres)": `Evento ${i}` }),
  );

  it("R4: até 20 candidatas saem todas, e a cada leitura outra linha começa a fila", () => {
    const inicios = Array.from({ length: 20 }, (_, i) => {
      const r = escolher(vinteECinco.slice(0, 20), {
        agoraMs: T0 + i * 5 * MIN,
      });
      const n = numeros(r);
      expect(r.adiadas).toEqual([]);
      expect([...n].sort((a, b) => a - b)).toEqual(
        Array.from({ length: 20 }, (_, j) => j + 2),
      );
      return n[0];
    });
    expect(new Set(inicios).size).toBe(20);
  });

  it("R4: no máximo 5 vencidas por leitura, e o rodízio alcança todas", () => {
    const vencidas = Array.from({ length: 12 }, (_, i) =>
      linha({
        "Controle do envio": `enviando v2:0123456789abcd 9-${i} 2026-12-23T10:00:00.000Z`,
      }),
    );
    const vistas = new Set<number>();
    for (let i = 0; i < 12; i++) {
      const r = escolher(vencidas, { agoraMs: T0 + i * 5 * MIN });
      expect(r.vencidas).toHaveLength(5);
      for (const v of r.vencidas) vistas.add(v.numeroLinha);
    }
    expect(vistas.size).toBe(12);
  });

  it("no máximo 20; o resto fica em adiadas", () => {
    const r = escolher(vinteECinco);
    expect(r.enviar).toHaveLength(20);
    expect(r.adiadas).toHaveLength(5);
    expect(new Set([...numeros(r), ...r.adiadas]).size).toBe(25);
  });

  it("S24: linhas que nunca saem da fila não prendem as outras (duas leituras cobrem as 25)", () => {
    const vistas = [0, 5 * MIN].flatMap((d) =>
      numeros(escolher(vinteECinco, { agoraMs: T0 + d })),
    );
    expect(new Set(vistas).size).toBe(25);
  });

  it("limite pode ser passado (ex.: 2)", () => {
    const r = escolher([linha(), linha(), linha()], { limite: 2 });
    expect(r.enviar).toHaveLength(2);
    expect(r.adiadas).toHaveLength(1);
  });
});

describe("entrada do mapeamento (CONTRATO §1)", () => {
  it("monta { versao, modo, numeroLinha, linha, espacos }", () => {
    const r = escolher([linha({ Espaço: " the lights " })], {
      primeiraLinha: 10,
    });
    const e = r.enviar[0];
    expect(e?.numeroLinha).toBe(11);
    expect(e?.identidade).toEqual({
      nome: "Pré-carnaval das luzes",
      data: "30/01/26",
      hora: "19:00",
      espaco: "the lights",
    });
    expect(e?.entrada).toMatchObject({
      versao: 1,
      modo: "rascunho",
      numeroLinha: 11,
      espacos: [{ nome: "The Lights", idMapa: "8220" }],
    });
    expect(e?.entrada.linha.publicado).toBe("FALSE");
    expect(Object.keys(e?.entrada.linha ?? {})).not.toContain("");
  });

  it.each([
    ["", "FALSE"],
    ["true", "TRUE"],
    [" False ", "FALSE"],
    ["talvez", "talvez"],
  ])("coluna A %j vai como publicado %j", (bruto, esperado) => {
    expect(
      escolher([linha({ A: bruto })]).enviar[0]?.entrada.linha.publicado,
    ).toBe(esperado);
  });

  it("sem a aba Espaço, espacos vai vazio (o mapeamento recusa)", () => {
    const e = escolher([linha()], { espacos: [] }).enviar[0];
    expect(e?.entrada.espacos).toEqual([]);
    expect(e?.mapa.acao).toBe("recusar");
  });
});

describe("B3: atraso do gatilho", () => {
  const gatilho = "2026-12-23T10:00:00.000-03:00";

  it("S5: até 30 s segue; acima disso encerra sem ler", () => {
    expect(conferirAtrasoDoGatilho({ gatilho, agoraMs: T0 + 30_000 })).toEqual({
      seguir: true,
      atrasoMs: 30_000,
      motivo: "",
    });
    const tarde = conferirAtrasoDoGatilho({ gatilho, agoraMs: T0 + 30_001 });
    expect(tarde.seguir).toBe(false);
    expect(tarde.motivo).toMatch(/nada foi lido/);
  });

  it.each([undefined, "", "ontem"])("gatilho %j: não segue", (g) => {
    expect(conferirAtrasoDoGatilho({ gatilho: g, agoraMs: T0 })).toMatchObject({
      seguir: false,
      atrasoMs: null,
    });
  });
});

describe("M4: orçamento de 120 s", () => {
  it("S21: antes de 120 s começa outra linha; a partir daí, não", () => {
    expect(podeComecarLinha({ inicioMs: T0, agoraMs: T0 + 119_999 })).toBe(
      true,
    );
    expect(podeComecarLinha({ inicioMs: T0, agoraMs: T0 + 120_000 })).toBe(
      false,
    );
  });

  it("sem hora de início, não começa", () => {
    expect(podeComecarLinha({ inicioMs: Number.NaN, agoraMs: T0 })).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Amostra real da planilha
// ---------------------------------------------------------------------------

describe("amostra eventos-amostra.csv", () => {
  const NOVAS = [
    "Publicar",
    "ID no Mapa",
    "Retorno do envio",
    "Controle do envio",
  ];
  const [cabOriginal = [], ...corpo] = lerCsv(
    lerFixture("planilha/eventos-amostra.csv"),
  );
  const cabecalho = [...cabOriginal, ...NOVAS];
  const espacos = lerCsv(lerFixture("planilha/espacos-amostra.csv"));

  /** Aba com as colunas novas vazias; `sim` em `Publicar` quando `marcar(i)`. */
  function aba(marcar: (i: number) => boolean): string[][] {
    return [
      cabecalho,
      ...corpo.map((r, i) => [
        ...cabOriginal.map((_, j) => r[j] ?? ""),
        marcar(i) ? "sim" : "não",
        "",
        "",
        "",
      ]),
    ];
  }

  /** Aplica um `values:batchUpdate` na aba (em memória). */
  function aplicar(
    tabela: string[][],
    pedido: ReturnType<typeof planejarGravacao>["atualizacao"],
  ): void {
    for (const d of pedido?.data ?? []) {
      const m = /^'Eventos'!([A-Z]+)(\d+)$/.exec(d.range);
      if (!m) throw new Error(`intervalo inesperado: ${d.range}`);
      const coluna = [...(m[1] as string)].reduce(
        (n, ch) => n * 26 + ch.charCodeAt(0) - 64,
        0,
      );
      const linhaTab = tabela[Number(m[2]) - 1] as string[];
      linhaTab[coluna - 1] = String(d.values[0]?.[0]);
    }
  }

  let proximoId = 1000;
  function lerEGravar(tabela: string[][], agoraMs: number) {
    const comum = { modo: "publicar", eventos: tabela, espacos, mapear };
    const escolha = escolherLinhas({ ...comum, agoraMs });
    for (const [n, item] of escolha.enviar.entries()) {
      const r = planejarReserva({ ...comum, item, execucao: "1", n, agoraMs });
      aplicar(tabela, r.atualizacao);
      const c = confirmarReserva({ ...comum, item, reserva: r.reserva });
      if (!c.item) throw new Error(c.motivo);
      const recusado = item.mapa.acao === "recusar";
      const plano = planejarGravacao({
        item: c.item,
        resposta: {
          situacao: recusado ? "recusado" : "criado",
          desfecho: "certo",
          id: recusado ? null : ++proximoId,
          erros: item.mapa.erros,
          avisos: [],
        },
        modo: "publicar",
        quando: "23/12/2026 10:00",
        eventos: tabela,
        impressaoDe: (e) => impressaoDigital(mapear(e)),
      });
      expect(plano.gravar).toBe(true);
      aplicar(tabela, plano.atualizacao);
      aplicar(tabela, plano.marcacao);
    }
    return escolha;
  }

  it("primeira leitura escolhe as linhas com sim; a segunda, com o controle gravado, nenhuma", () => {
    const marcadas = new Set([0, 1, 2, 10, 20, 30, 40, 50, 60, 70, 80, 93]);
    const tabela = aba((i) => marcadas.has(i));
    const primeira = lerEGravar(tabela, T0);
    expect(primeira.erro).toBe("");
    expect(numeros(primeira)).toEqual([...marcadas].map((i) => i + 2));
    // As duas saídas aparecem na amostra: linhas aceitas e recusadas.
    expect(new Set(primeira.enviar.map((e) => e.mapa.acao)).size).toBe(2);
    expect(lerEGravar(tabela, T0 + 5 * MIN).enviar).toEqual([]);
  });

  it("com todas as 94 linhas em sim: 20 por leitura, cada linha enviada uma vez, até não sobrar nenhuma", () => {
    const tabela = aba(() => true);
    const enviadas: number[] = [];
    const tamanhos: number[] = [];
    for (let leitura = 0; leitura < 6; leitura++) {
      const r = lerEGravar(tabela, T0 + leitura * 5 * MIN);
      tamanhos.push(r.enviar.length);
      enviadas.push(...numeros(r));
    }
    expect(tamanhos).toEqual([20, 20, 20, 20, 14, 0]);
    expect(new Set(enviadas).size).toBe(corpo.length);
  });
});
