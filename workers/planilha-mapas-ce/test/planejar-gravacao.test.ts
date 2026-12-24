import { describe, expect, it } from "vitest";
import {
  confirmarReserva,
  escolherLinhas,
  impressaoDigital,
  planejarReserva,
} from "../src/escolher-linhas.js";
import { mapearLinha } from "../src/mapear-linha.js";
import {
  CABECALHO_REGISTRO,
  planejarGravacao,
  planejarRestauracao,
} from "../src/planejar-gravacao.js";

// Colunas: A=publicado, B=Validação, C=Nome, D=Descrição, E=Data, F=Hora,
// G=Espaço, H=Publicar, I=ID no Mapa, J=Retorno do envio, K=Controle do envio;
// de L em diante, as outras que o mapeamento lê.
const PADRAO: [string, string][] = [
  ["", "FALSE"],
  ["Validação", "Validado"],
  ["Nome (até 110 caracteres)", "Pré-carnaval das luzes"],
  ["Descrição curta (até 900 caracteres)", "Contagem regressiva."],
  ["Data inicial", "30/01/26"],
  ["Hora inicial", "19:00"],
  ["Espaço", "The Lights"],
  ["Publicar", "sim"],
  ["ID no Mapa", ""],
  ["Retorno do envio", ""],
  ["Controle do envio", ""],
  ["Nome do Artista", ""],
  ["Classificação indicativa", "Livre"],
  ["Área", "Outros"],
  ["Público", ""],
  ["Acesso", "Gratuito"],
  ["Data final", ""],
  ["Frequencia", "uma vez"],
  ["Hora Final", ""],
  ["Status", "Ok"],
];
const CABECALHO = PADRAO.map(([c]) => c);
const ESPACOS = [
  ["Nome", "ID no Mapa Cultural"],
  ["The Lights", "8220"],
];
const QUANDO = "23/12/2026 10:00";
const T0 = Date.parse("2026-12-23T13:00:00.000Z");
const LEITURA_SEGUINTE = T0 + 5 * 60_000;

const linha = (s: Record<string, string> = {}): string[] =>
  PADRAO.map(([c, v]) => s[c || "A"] ?? v);
const OUTRA = linha({
  "Nome (até 110 caracteres)": "Outro evento",
  Publicar: "não",
});
const vazia = () => CABECALHO.map(() => "");
const copia = (aba: string[][]) => aba.map((l) => [...l]);

type Entrada = Parameters<typeof mapearLinha>[0];
const mapear = (e: Entrada) =>
  mapearLinha(e, {
    donoId: 171686,
    projetoId: 7203,
    seloId: 34,
    duracaoPadraoMin: 90,
    linguagens: ["Outros"],
    classificacoes: ["Livre"],
  });
const impressaoDe = (e: Entrada) => impressaoDigital(mapear(e));

function aplicar(
  aba: string[][],
  pedido: { data: { range: string; values: unknown[][] }[] } | null,
) {
  for (const d of pedido?.data ?? []) {
    const m = /^'Eventos'!([A-Z])(\d+)$/.exec(d.range);
    if (!m) throw new Error(`intervalo inesperado: ${d.range}`);
    const v = d.values[0]?.[0];
    (aba[Number(m[2]) - 1] as string[])[(m[1] as string).charCodeAt(0) - 65] =
      typeof v === "boolean" ? String(v).toUpperCase() : String(v);
  }
}

const escolher = (eventos: string[][], modo = "publicar", agoraMs = T0) =>
  escolherLinhas({ modo, eventos, espacos: ESPACOS, mapear, agoraMs });

/** Escolhe, reserva (gravando em `aba`) e confirma a linha `numeroLinha`. */
function reservar(aba: string[][], numeroLinha: number, modo = "publicar") {
  const item = escolher(aba, modo).enviar.find(
    (e) => e.numeroLinha === numeroLinha,
  );
  if (!item) throw new Error(`linha ${numeroLinha} não escolhida`);
  const comum = { item, modo, eventos: aba, espacos: ESPACOS, mapear };
  const r = planejarReserva({ ...comum, execucao: "1", n: 0, agoraMs: T0 });
  aplicar(aba, r.atualizacao);
  const c = confirmarReserva({ ...comum, reserva: r.reserva });
  if (!c.item) throw new Error(c.motivo);
  return c.item;
}

const resp = (
  situacao: string,
  id: number | null,
  extra: Record<string, unknown> = {},
) => ({ situacao, desfecho: "certo", id, erros: [], avisos: [], ...extra });

function planejar(
  opcoes: {
    resposta?: unknown;
    falha?: string;
    modo?: string;
    /** Muda a aba entre a reserva e a releitura. */
    durante?: (aba: string[][]) => void;
    linhaEnviada?: string[];
  } = {},
) {
  const aba = [
    [...CABECALHO],
    [...OUTRA],
    [...(opcoes.linhaEnviada ?? linha())],
  ];
  const modo = opcoes.modo ?? "publicar";
  const item = reservar(aba, 3, modo);
  opcoes.durante?.(aba);
  const plano = planejarGravacao({
    item,
    resposta: opcoes.resposta,
    ...(opcoes.falha === undefined ? {} : { falha: opcoes.falha }),
    modo,
    quando: QUANDO,
    eventos: aba,
    impressaoDe,
  });
  return { item, plano, aba, modo };
}

/** Aplica os dois pedidos e devolve a escolha da leitura seguinte. */
function leituraSeguinte(p: ReturnType<typeof planejar>, modo = p.modo) {
  aplicar(p.aba, p.plano.atualizacao);
  aplicar(p.aba, p.plano.marcacao);
  return escolher(p.aba, modo, LEITURA_SEGUINTE);
}

const celulas = (pedido: ReturnType<typeof planejarGravacao>["atualizacao"]) =>
  Object.fromEntries(
    (pedido?.data ?? []).map((d) => [d.range, d.values[0]?.[0]]),
  );

describe("B1: gravação só na linha que tem a reserva", () => {
  it("mesma posição: grava nela, só células dessa linha", () => {
    const { plano } = planejar({ resposta: resp("criado", 12345) });
    expect(plano).toMatchObject({ gravar: true, numeroLinha: 3, motivo: "" });
    for (const d of [
      ...(plano.atualizacao?.data ?? []),
      ...(plano.marcacao?.data ?? []),
    ]) {
      expect(d.range).toMatch(/^'Eventos'![A-Z]3$/);
    }
  });

  it("linha movida (outra inserida acima): grava onde a reserva está", () => {
    const { plano } = planejar({
      resposta: resp("criado", 12345),
      durante: (aba) => aba.splice(1, 0, vazia()),
    });
    expect(plano.numeroLinha).toBe(4);
    expect(plano.motivo).toMatch(/movida de 3 para 4/);
  });

  it("identidade editada durante o envio: a reserva ainda acha a linha", () => {
    const { plano } = planejar({
      resposta: resp("criado", 12345),
      durante: (aba) => {
        (aba[2] as string[])[5] = "20:00";
      },
    });
    expect(plano.numeroLinha).toBe(3);
  });

  it("reserva em nenhuma linha: só o registro, com o ID", () => {
    const { plano } = planejar({
      resposta: resp("criado", 12345),
      // Uma linha igual, sem a reserva, não serve.
      durante: (aba) => aba.splice(2, 1, linha()),
    });
    expect(plano).toMatchObject({
      gravar: false,
      numeroLinha: null,
      atualizacao: null,
      marcacao: null,
    });
    expect(plano.motivo).toMatch(/não foi achada/);
    expect(plano.registro[CABECALHO_REGISTRO.indexOf("ID no Mapa")]).toBe(
      "12345",
    );
    expect(plano.registro[CABECALHO_REGISTRO.indexOf("Linha")]).toBe("");
  });

  it("reserva em duas linhas (copiada durante o envio): só o registro", () => {
    const { plano } = planejar({
      resposta: resp("criado", 12345),
      durante: (aba) => aba.push([...(aba[2] as string[])]),
    });
    expect(plano.gravar).toBe(false);
    expect(plano.motivo).toMatch(/em 2 linhas/);
  });

  it("colunas ausentes na aba relida: não grava", () => {
    const { plano } = planejar({
      resposta: resp("criado", 12345),
      durante: (aba) => {
        (aba[0] as string[])[10] = "Outra coisa";
      },
    });
    expect(plano.gravar).toBe(false);
    expect(plano.motivo).toMatch(/Controle do envio/);
  });

  it("nome da aba com apóstrofo e coluna além do Z viram intervalo A1 válido", () => {
    const { item, aba } = planejar();
    const largar = (l: string[]) => [
      l[0] as string,
      ...Array.from({ length: 19 }, () => ""),
      ...l.slice(1),
    ];
    const plano = planejarGravacao({
      item,
      resposta: resp("criado", 7),
      modo: "publicar",
      quando: QUANDO,
      eventos: aba.map(largar),
      abaEventos: "Eventos d'água",
      impressaoDe,
    });
    // Controle do envio passa a ser a 30ª coluna (AD).
    expect(celulas(plano.atualizacao)["'Eventos d''água'!AD3"]).toBe(
      plano.controle,
    );
    expect(celulas(plano.marcacao)["'Eventos d''água'!A3"]).toBe(true);
  });
});

describe("R3: ID adotado que já é de outra linha", () => {
  const daOutra = (aba: string[][]) => {
    (aba[1] as string[])[8] = "12345";
  };

  it("não grava o ID nem a marca: a linha é recusada como repetida e não volta sozinha", () => {
    const p = planejar({ resposta: resp("criado", 12345), durante: daOutra });
    expect(p.plano).toMatchObject({
      situacao: "recusado",
      idNoMapa: null,
      marcacao: null,
      controle: p.item.impressao,
    });
    expect(p.plano.retorno).toMatch(
      /^recusado em .*id 12345; ID no Mapa: repetida da linha 2.* ou deixe Publicar = não na cópia$/,
    );
    expect(leituraSeguinte(p).enviar).toEqual([]);
    expect(p.aba[2]?.[8]).toBe("");
  });

  it("escrita sem confirmação continua estado desconhecido, sem o ID na linha", () => {
    const { plano } = planejar({
      resposta: resp("erro", 12345, { desfecho: "desconhecido" }),
      durante: daOutra,
    });
    expect(plano).toMatchObject({ situacao: "falha", idNoMapa: null });
    expect(plano.retorno).toMatch(/id 12345.*estado desconhecido/);
  });

  it("linha que já tinha o ID é gravada, mesmo com outra igual", () => {
    const { plano } = planejar({
      resposta: resp("atualizado", 12345),
      linhaEnviada: linha({ "ID no Mapa": "12345" }),
      durante: daOutra,
    });
    expect(plano.situacao).toBe("atualizado");
  });
});

describe("B6: dois pedidos de gravação", () => {
  it("ID, retorno e controle num pedido; só a coluna A em outro", () => {
    const { plano } = planejar({
      resposta: resp("criado", 12345, { avisos: ["Selo 34 não aplicado"] }),
    });
    expect(celulas(plano.atualizacao)).toEqual({
      "'Eventos'!I3": 12345,
      "'Eventos'!J3": `criado em ${QUANDO}; id 12345; aviso: Selo 34 não aplicado`,
      "'Eventos'!K3": plano.controle,
    });
    // `Validação` (B) é fórmula sobre `Status`: nunca é escrita.
    expect(celulas(plano.marcacao)).toEqual({ "'Eventos'!A3": true });
    expect(plano.atualizacao?.valueInputOption).toBe("RAW");
    expect(plano.marcacao?.valueInputOption).toBe("RAW");
  });

  it("marcação recusada pela planilha (A protegida) não provoca reenvio", () => {
    const p = planejar({ resposta: resp("criado", 12345) });
    aplicar(p.aba, p.plano.atualizacao);
    expect(escolher(p.aba, "publicar", LEITURA_SEGUINTE).enviar).toEqual([]);
  });
});

describe("o que é gravado", () => {
  it("atualizado no modo publicar (inclui rascunho sem ocorrência completado): marca publicado", () => {
    const { plano } = planejar({
      resposta: resp("atualizado", 12345),
      linhaEnviada: linha({ "ID no Mapa": "12345" }),
    });
    expect(plano.marcarPublicado).toBe(true);
    expect(plano.marcacao).not.toBeNull();
    expect(plano.retorno).toBe(`atualizado em ${QUANDO}; id 12345`);
  });

  it.each(["criado", "atualizado"])(
    "%s no modo rascunho: grava ID e retorno, nunca marca publicado",
    (situacao) => {
      const { plano } = planejar({
        resposta: resp(situacao, 12345),
        modo: "rascunho",
      });
      expect(plano.marcarPublicado).toBe(false);
      expect(plano.marcacao).toBeNull();
      expect(celulas(plano.atualizacao)["'Eventos'!I3"]).toBe(12345);
    },
  );

  it("recusado: grava retorno por campo e a impressão, nunca o ID, não marca", () => {
    const { item, plano } = planejar({
      resposta: resp("recusado", 999, {
        erros: [{ campo: "Hora inicial", mensagem: "hora inválida" }],
      }),
    });
    expect(celulas(plano.atualizacao)).toEqual({
      "'Eventos'!J3": `recusado em ${QUANDO}; id 999; Hora inicial: hora inválida`,
      "'Eventos'!K3": item.impressao,
    });
    expect(plano.marcacao).toBeNull();
    expect(plano.idNoMapa).toBeNull();
  });

  it("erro do Mapa com id: grava ID, retorno e controle; não marca", () => {
    const { plano } = planejar({
      resposta: resp("erro", 12345, {
        erros: [
          { campo: "", mensagem: "O Mapa recusou a ocorrência (HTTP 400)." },
        ],
      }),
    });
    expect(celulas(plano.atualizacao)).toEqual({
      "'Eventos'!I3": 12345,
      "'Eventos'!J3": `erro em ${QUANDO}; id 12345; O Mapa recusou a ocorrência (HTTP 400).`,
      "'Eventos'!K3": plano.controle,
    });
    expect(plano.marcacao).toBeNull();
  });
});

describe("D1: controle = impressão do estado depois da gravação", () => {
  it.each<[string, string, unknown, Record<string, string>]>([
    ["criado em publicar", "publicar", resp("criado", 12345), {}],
    ["criado em rascunho", "rascunho", resp("criado", 12345), {}],
    [
      "atualizado em publicar",
      "publicar",
      resp("atualizado", 12345),
      { "ID no Mapa": "12345" },
    ],
    [
      "atualizado em rascunho",
      "rascunho",
      resp("atualizado", 12345),
      { "ID no Mapa": "12345" },
    ],
    ["erro certo sem id", "publicar", resp("erro", null), {}],
    ["erro certo com id novo", "publicar", resp("erro", 12345), {}],
    [
      "recusado",
      "publicar",
      resp("recusado", null),
      { "Hora inicial": "25:00" },
    ],
  ])(
    "%s: o controle é o da linha gravada e a leitura seguinte não reenvia",
    (_n, modo, resposta, celulasDaLinha) => {
      const p = planejar({
        modo,
        resposta,
        linhaEnviada: linha(celulasDaLinha),
      });
      const seguinte = leituraSeguinte(p);
      expect(seguinte.enviar).toEqual([]);
      expect(seguinte.bloqueadas).toEqual([]);
      // Com o controle apagado a linha volta, com a impressão que foi gravada.
      (p.aba[2] as string[])[10] = "";
      expect(escolher(p.aba, modo, LEITURA_SEGUINTE).enviar[0]?.impressao).toBe(
        p.plano.controle,
      );
    },
  );

  it("linha editada durante o envio: a leitura seguinte reenvia com o ID", () => {
    const p = planejar({
      resposta: resp("criado", 12345),
      durante: (aba) => {
        (aba[2] as string[])[3] = "Nova descrição.";
      },
    });
    expect(leituraSeguinte(p).enviar[0]).toMatchObject({
      numeroLinha: 3,
      mapa: { acao: "atualizar", idEvento: 12345 },
    });
  });

  it("S9: criada em rascunho e o fluxo passa a publicar → volta como atualização com status 1", () => {
    const p = planejar({ modo: "rascunho", resposta: resp("criado", 12345) });
    expect(leituraSeguinte(p, "publicar").enviar[0]?.mapa).toMatchObject({
      acao: "atualizar",
      evento: { status: 1 },
    });
  });

  it("recusa volta quando alguém corrige a linha", () => {
    const p = planejar({
      resposta: resp("recusado", null),
      linhaEnviada: linha({ "Hora inicial": "25:00" }),
    });
    leituraSeguinte(p);
    (p.aba[2] as string[])[5] = "20:00";
    expect(
      escolher(p.aba, "publicar", LEITURA_SEGUINTE).enviar[0]?.numeroLinha,
    ).toBe(3);
  });
});

describe("B5: o desfecho decide, não o texto (S6b)", () => {
  const erro = (desfecho: string, id: number | null, mensagem: string) => ({
    resposta: resp("erro", id, {
      desfecho,
      erros: [{ campo: "Mapa", mensagem }],
    }),
    linhaEnviada: linha(id === null ? {} : { "ID no Mapa": String(id) }),
  });

  it.each<[string, number | null]>([
    ["Criar rascunho: sem resposta", null],
    ["Criar rascunho: 502 em HTML", null],
    ["Criar rascunho: 200 sem id", null],
    ["Publicar evento: sem resposta", 12345],
    ["Publicar evento: 502 em HTML", 12345],
    ["Atualizar evento: sem resposta", 12345],
    ["Atualizar evento: 502 em HTML", 12345],
    ["Atualizar ocorrência: sem resposta", 12345],
    ["Atualizar ocorrência: 502 em HTML", 12345],
  ])(
    "escrita sem confirmação (%s): bloqueia até apagar o retorno",
    (passo, id) => {
      const p = planejar(erro("desconhecido", id, passo));
      expect(p.plano).toMatchObject({
        situacao: "falha",
        desfecho: "desconhecido",
        controle: "",
        marcarPublicado: false,
        marcacao: null,
        idNoMapa: id === null ? null : String(id),
      });
      expect(p.plano.retorno).toMatch(
        /^falha em .*estado desconhecido: confira no Mapa/,
      );
      const seguinte = leituraSeguinte(p);
      expect(seguinte).toMatchObject({ enviar: [], bloqueadas: [3] });
      // Mesmo editada, continua de fora enquanto houver o retorno.
      (p.aba[2] as string[])[5] = "20:00";
      expect(escolher(p.aba, "publicar", LEITURA_SEGUINTE).enviar).toEqual([]);
      (p.aba[2] as string[])[9] = "";
      expect(escolher(p.aba, "publicar", LEITURA_SEGUINTE).enviar).toHaveLength(
        1,
      );
    },
  );

  it.each<[string, number | null]>([
    ["Buscar eventos iguais: sem resposta", null],
    ["Buscar eventos iguais: HTTP 502 sem JSON (estado desconhecido)", null],
    ["Ler evento existente: sem resposta", 12345],
    ["Ler evento existente: HTTP 502 sem JSON (estado desconhecido)", 12345],
  ])("falha de leitura (%s): a leitura seguinte tenta de novo", (passo, id) => {
    const p = planejar(erro("tentar", id, passo));
    expect(p.plano).toMatchObject({
      situacao: "erro",
      desfecho: "tentar",
      controle: "",
      marcacao: null,
    });
    expect(p.plano.registro[CABECALHO_REGISTRO.indexOf("Ação")]).toBe("erro");
    expect(leituraSeguinte(p).enviar.map((e) => e.numeroLinha)).toEqual([3]);
  });

  it("erro certo cujo texto fala em estado desconhecido não bloqueia", () => {
    const p = planejar(erro("certo", null, "Estado desconhecido no texto"));
    expect(p.plano.situacao).toBe("erro");
    leituraSeguinte(p);
    (p.aba[2] as string[])[5] = "20:00";
    expect(escolher(p.aba, "publicar", LEITURA_SEGUINTE).enviar).toHaveLength(
      1,
    );
  });

  it.each<[string, Parameters<typeof planejar>[0], RegExp]>([
    [
      "o ramo não chegou a uma resposta",
      { falha: "erro no nó" },
      /sem resultado do fluxo \(erro no nó\); estado desconhecido/,
    ],
    [
      "resposta fora do contrato",
      { resposta: { ok: true } },
      /não é o JSON do contrato; estado desconhecido/,
    ],
    [
      "sem resposta nenhuma",
      {},
      /não é o JSON do contrato; estado desconhecido/,
    ],
    [
      "resposta sem desfecho",
      { resposta: resp("criado", 1, { desfecho: undefined }) },
      /não é o JSON do contrato; estado desconhecido/,
    ],
    [
      "criado com desfecho tentar",
      { resposta: resp("criado", 1, { desfecho: "tentar" }) },
      /não é o JSON do contrato; estado desconhecido/,
    ],
  ])("%s: estado desconhecido, não marca", (_n, opcoes, texto) => {
    const { plano } = planejar(opcoes);
    expect(plano).toMatchObject({
      situacao: "falha",
      desfecho: "desconhecido",
      controle: "",
      marcacao: null,
    });
    expect(plano.retorno).toMatch(texto);
  });
});

describe("reserva vencida", () => {
  it("copiada para outra linha: todas as linhas com ela viram estado desconhecido", () => {
    const { aba } = planejar();
    aba.push([...(aba[2] as string[])]);
    const tarde = T0 + 16 * 60_000;
    const [item, ...resto] = escolher(aba, "publicar", tarde).vencidas;
    if (!item) throw new Error("sem vencida");
    expect(resto).toEqual([]);
    const plano = planejarGravacao({
      item,
      falha: item.falha,
      modo: "publicar",
      quando: QUANDO,
      eventos: aba,
      impressaoDe,
    });
    aplicar(aba, plano.atualizacao);
    expect(escolher(aba, "publicar", tarde)).toMatchObject({
      enviar: [],
      vencidas: [],
      bloqueadas: [3, 4],
    });
  });
});

describe("M1: planejarRestauracao", () => {
  function cenario(
    entre: (aba: string[][]) => void,
    opcoes: Parameters<typeof planejar>[0] & {
      entrePedidos?: (aba: string[][]) => void;
      recusar?: boolean;
    } = {},
  ) {
    const { item, plano, aba } = planejar({
      resposta: resp("criado", 12345),
      ...opcoes,
    });
    const antes = copia(aba);
    entre(aba);
    const intacta = copia(aba);
    if (!opcoes.recusar) aplicar(aba, plano.atualizacao);
    opcoes.entrePedidos?.(aba);
    opcoes.entrePedidos?.(intacta);
    if (!opcoes.recusar) aplicar(aba, plano.marcacao);
    const r = planejarRestauracao({ item, plano, antes, depois: aba });
    return { aba, intacta, r, plano, item };
  }

  it("gravação na linha certa: conferida, nada a restaurar", () => {
    expect(cenario(() => {}).r).toEqual({
      conferida: true,
      motivo: "",
      restaurar: null,
      registro: null,
      regravar: false,
    });
  });

  it.each([
    ["FALSE", { "'Eventos'!A3": false }],
    // Já marcada: a marca que caiu nela não mudou nada.
    ["TRUE", {}],
  ])(
    "S10: linha inserida acima de todas → devolve os valores da vizinha atingida (coluna A %s) e registra",
    (marca, colunaA) => {
      const { aba, intacta, r } = cenario((a) => a.splice(1, 0, vazia()), {
        durante: (a) => {
          const vizinha = a[1] as string[];
          vizinha[0] = marca;
          vizinha[1] = "Em análise";
          vizinha[8] = "555";
          vizinha[9] = "atualizado antes";
          vizinha[10] = "v2:antigo";
        },
      });
      // Tipos: número no ID e booleano na coluna A. `Validação` (B) fica de fora.
      expect(celulas(r.restaurar)).toEqual({
        "'Eventos'!I3": 555,
        "'Eventos'!J3": "atualizado antes",
        "'Eventos'!K3": "v2:antigo",
        ...colunaA,
      });
      aplicar(aba, r.restaurar);
      expect(aba).toEqual(intacta);
      expect(r.conferida).toBe(false);
      expect(r.registro?.[CABECALHO_REGISTRO.indexOf("Linha")]).toBe("3");
      expect(r.registro?.[CABECALHO_REGISTRO.indexOf("ID no Mapa")]).toBe(
        "12345",
      );
      expect(r.registro?.[CABECALHO_REGISTRO.indexOf("Observação")]).toMatch(
        /caiu na linha 3/,
      );
    },
  );

  it("linha vazia inserida logo acima da reservada: esvazia a atingida", () => {
    const { aba, intacta, r } = cenario((a) => a.splice(2, 0, vazia()));
    aplicar(aba, r.restaurar);
    expect(aba).toEqual(intacta);
  });

  it("linha reservada apagada: devolve os valores da linha que subiu", () => {
    const de_baixo = linha({
      "Nome (até 110 caracteres)": "De baixo",
      "ID no Mapa": "777",
    });
    const { aba, intacta, r } = cenario((a) => a.splice(2, 1), {
      durante: (a) => a.push([...de_baixo]),
    });
    aplicar(aba, r.restaurar);
    expect(aba).toEqual(intacta);
  });

  it("última linha apagada: a vazia que recebeu os valores é esvaziada, mesmo fora da leitura anterior", () => {
    const { aba, r } = cenario((a) => a.splice(2, 1, vazia()));
    aplicar(aba, r.restaurar);
    expect(aba[2]).toEqual(vazia());
  });

  it("última linha apagada, com a fórmula de Validação na linha vazia: também é esvaziada", () => {
    const semStatus = vazia();
    semStatus[1] = "Sem status";
    const { aba, r } = cenario((a) => a.splice(2, 1, [...semStatus]));
    expect(r.conferida).toBe(false);
    aplicar(aba, r.restaurar);
    expect(aba[2]).toEqual(semStatus);
  });

  it("Status da vizinha muda no meio (a fórmula muda Validação): os valores dela ainda são devolvidos", () => {
    const { aba, intacta, r } = cenario(
      (a) => {
        (a[1] as string[])[1] = "Sem status";
        a.splice(1, 0, vazia());
      },
      {
        durante: (a) => {
          const vizinha = a[1] as string[];
          vizinha[8] = "555";
          vizinha[9] = "atualizado antes";
          vizinha[10] = "v2:antigo";
        },
      },
    );
    aplicar(aba, r.restaurar);
    expect(aba).toEqual(intacta);
    expect(r.motivo).toMatch(/os valores anteriores foram devolvidos/);
  });

  it("linha inserida entre os dois pedidos: devolve só a coluna A", () => {
    const { aba, r } = cenario(() => {}, {
      entrePedidos: (a) => a.splice(1, 0, vazia()),
    });
    expect(celulas(r.restaurar)).toEqual({ "'Eventos'!A3": false });
    aplicar(aba, r.restaurar);
    expect(aba[2]).toEqual(OUTRA);
    expect(aba[3]?.[8]).toBe("12345");
  });

  it("gravação recusada pela planilha: não conferida, nada a restaurar", () => {
    const { r } = cenario(() => {}, { recusar: true });
    expect(r).toMatchObject({
      conferida: false,
      restaurar: null,
      regravar: false,
    });
  });

  it("R2: a marca caiu numa linha já publicada → nada a devolver, mas pede a segunda gravação, que acha a linha pelo que gravou", () => {
    const { aba, r, plano, item } = cenario(() => {}, {
      durante: (a) => {
        (a[1] as string[])[0] = "TRUE";
        (a[1] as string[])[1] = "PUBLICADO";
      },
      entrePedidos: (a) => a.splice(1, 0, vazia()),
    });
    expect(r).toMatchObject({
      conferida: false,
      restaurar: null,
      regravar: true,
    });
    const segunda = planejarGravacao({
      item,
      resposta: resp("criado", 12345),
      modo: "publicar",
      quando: QUANDO,
      eventos: aba,
      impressaoDe,
      gravado: { retorno: plano.retorno, controle: plano.controle },
    });
    expect(segunda.numeroLinha).toBe(4);
    aplicar(aba, segunda.marcacao);
    expect(aba[3]?.slice(0, 2)).toEqual(["TRUE", "Validado"]);
  });

  it("depois de restaurar, planejarGravacao com a aba nova acha a linha certa", () => {
    const { aba, r, item } = cenario((a) => a.splice(1, 0, vazia()));
    aplicar(aba, r.restaurar);
    const plano = planejarGravacao({
      item,
      resposta: resp("criado", 12345),
      modo: "publicar",
      quando: QUANDO,
      eventos: aba,
      impressaoDe,
    });
    expect(plano.numeroLinha).toBe(4);
  });
});

describe("registro e textos", () => {
  it("toda gravação devolve a linha do registro: data/hora, linha, identidade, ação, ID, retorno, observação", () => {
    const { plano } = planejar({ resposta: resp("criado", 12345) });
    expect(plano.registro).toHaveLength(CABECALHO_REGISTRO.length);
    expect(plano.registro).toEqual([
      QUANDO,
      "3",
      "Pré-carnaval das luzes",
      "30/01/26",
      "19:00",
      "The Lights",
      "criado",
      "12345",
      `criado em ${QUANDO}; id 12345`,
      "",
    ]);
  });

  it("nenhum retorno fala de webhook, segredo ou trava", () => {
    const respostas: Parameters<typeof planejar>[0][] = [
      { resposta: resp("criado", 1) },
      { resposta: resp("recusado", null) },
      { resposta: resp("erro", null) },
      { resposta: "texto" },
      { falha: "x" },
    ];
    for (const o of respostas) {
      expect(planejar(o).plano.retorno).not.toMatch(/webhook|segredo|trava/i);
    }
  });
});
