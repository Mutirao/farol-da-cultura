import { describe, expect, it } from "vitest";
import {
  agruparSeries,
  alternarFavoritoEvento,
  chaveEvento,
  chaveSerie,
  chavesDoEvento,
  type Espaco,
  type Evento,
  eventoSalvo,
  filtrar,
  filtrosIniciais,
  membroIniciado,
  membrosDe,
  proximosFavoritos,
} from "../src/agenda/dados";

// AGORA = 2030-01-10 17:00 em Fortaleza (quinta-feira).
const AGORA = new Date("2030-01-10T20:00:00Z");
const DIA = 86_400_000;

function espaco(id: number, nome = `Espaço ${id}`): Espaco {
  return {
    id,
    nome,
    descricao: null,
    endereco: null,
    municipio: "Fortaleza",
    latitude: -3.7,
    longitude: -38.5,
    acessibilidade_fisica: [],
  };
}
const SALAO = espaco(1, "Salão");
const PRACA = espaco(2, "Praça");

/** Registro de uma única sessão, `dias` a partir de AGORA (negativo = já passou). */
function registro(
  id: number,
  nome: string,
  dias = 1,
  extras: Partial<Evento> & { espaco?: Espaco | null } = {},
): Evento {
  const { espaco: lugar = SALAO, ...resto } = extras;
  const inicio = new Date(AGORA.getTime() + dias * DIA).toISOString();
  return {
    id,
    fonte: "mapa-cultural-ce",
    id_externo: String(1000 + id),
    procedencia: null,
    procedencia_nome: null,
    destaque: false,
    nome,
    descricao_curta: null,
    descricao_longa: null,
    classificacao_etaria: null,
    imagem_url: null,
    categorias: [],
    datas: [
      {
        id: id * 10,
        inicio,
        fim: new Date(Date.parse(inicio) + 2 * 3_600_000).toISOString(),
        preco: null,
        gratuito: true,
        espaco: lugar,
      },
    ],
    ...resto,
  };
}

describe("chaveSerie", () => {
  it("ignora caixa, acento e espaços repetidos; considera fonte e espaço da primeira data", () => {
    const a = registro(1, "Samba do Vila");
    expect(chaveSerie(registro(2, "  SAMBA   do  vila "))).toBe(chaveSerie(a));
    expect(
      chaveSerie(registro(3, "Samba do Vila", 1, { espaco: PRACA })),
    ).not.toBe(chaveSerie(a));
    expect(chaveSerie({ ...a, fonte: "outra" })).not.toBe(chaveSerie(a));
  });
  it("sem espaço ou sem nome não forma série", () => {
    expect(chaveSerie(registro(1, "Samba", 1, { espaco: null }))).toBeNull();
    expect(chaveSerie(registro(2, "   "))).toBeNull();
    expect(chaveSerie({ ...registro(3, "Samba"), datas: [] })).toBeNull();
  });
});

describe("agruparSeries", () => {
  it("une os registros de uma série num evento com todas as datas, em ordem", () => {
    const eventos = [
      registro(3, "Feira Cultural", 3),
      registro(1, "Feira Cultural", 1),
      registro(2, "Feira Cultural", 2),
    ];
    const [serie, ...resto] = agruparSeries(eventos, AGORA);
    expect(resto).toEqual([]);
    expect(serie?.datas.map((d) => d.id)).toEqual([10, 20, 30]);
    expect(serie?.membros.map((m) => m.id)).toEqual([1, 2, 3]);
    // O representante é quem tem a data mais próxima, e a URL/favorito usam o id dele.
    expect(serie?.id).toBe(1);
  });

  it("o cartão mostra a primeira data e '+N datas' pelas datas do filtro", () => {
    const serie = agruparSeries(
      [
        registro(1, "Feira", 1),
        registro(2, "Feira", 2),
        registro(3, "Feira", 3),
      ],
      AGORA,
    )[0];
    expect(serie).toBeDefined();
    if (!serie) return;
    const todas = filtrar([serie], filtrosIniciais, AGORA);
    expect(todas).toHaveLength(1); // um cartão, não três
    // "Hoje + amanhã": só a sessão de amanhã (dia 1) cai na janela => nenhum "+N".
    const amanha = filtrar(
      [serie],
      { ...filtrosIniciais, periodo: "amanha" },
      AGORA,
    );
    expect(amanha).toHaveLength(1);
  });

  it("registros encerrados vão para o fim; o representante é o próximo a acontecer", () => {
    const [serie] = agruparSeries(
      [
        registro(1, "Feira", -5),
        registro(2, "Feira", -1),
        registro(3, "Feira", 4),
        registro(4, "Feira", 2),
      ],
      AGORA,
    );
    expect(serie?.id).toBe(4);
    expect(serie?.membros.map((m) => m.id)).toEqual([4, 3, 2, 1]);
    // Todas as sessões, inclusive as passadas, ficam em `datas` (o filtro decide o que mostrar).
    expect(serie?.datas).toHaveLength(4);
  });

  it("só encerrados: o mais recente representa", () => {
    const [serie] = agruparSeries(
      [registro(1, "Feira", -5), registro(2, "Feira", -2)],
      AGORA,
    );
    expect(serie?.id).toBe(2);
  });

  it("a mesma sessão cadastrada duas vezes conta uma só", () => {
    const a = registro(1, "Feira", 1);
    const [sessao] = a.datas;
    if (!sessao) throw new Error("registro sem data");
    const b: Evento = {
      ...registro(2, "Feira", 1),
      datas: [{ ...sessao, id: 999 }],
    };
    const [serie] = agruparSeries([a, b], AGORA);
    expect(serie?.datas).toHaveLength(1);
  });

  it("mesmo nome em outro espaço, ou sem espaço, continua separado", () => {
    const eventos = [
      registro(1, "Brincando e Pintando", 1, { espaco: SALAO }),
      registro(2, "Brincando e Pintando", 2, { espaco: PRACA }),
      registro(3, "Oficina", 1, { espaco: null }),
      registro(4, "Oficina", 2, { espaco: null }),
    ];
    expect(agruparSeries(eventos, AGORA)).toHaveLength(4);
  });

  it("preenche o que falta com o dado dos outros registros e une as categorias", () => {
    const rep = registro(1, "Feira", 1, {
      imagem_url: null,
      categorias: [{ categorias: { nome: "Feira" } }],
    });
    const outro = registro(2, "Feira", 2, {
      imagem_url: "https://exemplo.test/a.jpg",
      descricao_longa: "Texto",
      categorias: [
        { categorias: { nome: "Feira" } },
        { categorias: { nome: "Música" } },
      ],
    });
    const [serie] = agruparSeries([outro, rep], AGORA);
    expect(serie?.imagem_url).toBe("https://exemplo.test/a.jpg");
    expect(serie?.descricao_longa).toBe("Texto");
    expect(serie?.categorias.map((c) => c.categorias.nome).sort()).toEqual([
      "Feira",
      "Música",
    ]);
  });

  it("registro sem par volta como está, com membros: [ele], e mantém a ordem de chegada", () => {
    const eventos = [
      registro(5, "B", 1),
      registro(6, "A", 1, { espaco: PRACA }),
    ];
    const saida = agruparSeries(eventos, AGORA);
    expect(saida.map((e) => e.id)).toEqual([5, 6]);
    expect(saida.every((e) => e.membros.length === 1)).toBe(true);
    expect(membrosDe(saida[0] as Evento)).toEqual([eventos[0]]);
    expect(membrosDe(eventos[0] as Evento)).toEqual([eventos[0]]);
  });
});

describe("favoritos de série", () => {
  const eventos = [
    registro(1, "Feira", 1),
    registro(2, "Feira", 2),
    registro(3, "Feira", 3),
  ];
  const [serie] = agruparSeries(eventos, AGORA);

  it("salvar guarda o representante; está salvo se qualquer registro estiver", () => {
    expect(serie).toBeDefined();
    if (!serie) return;
    expect(chavesDoEvento(serie)).toHaveLength(3);
    const salvo = alternarFavoritoEvento([], serie);
    expect(salvo).toEqual([chaveEvento(serie)]);
    expect(eventoSalvo(serie, salvo)).toBe(true);
    // Favorito antigo de um registro que não é o representante também vale.
    expect(eventoSalvo(serie, [chaveEvento(eventos[2] as Evento)])).toBe(true);
    expect(eventoSalvo(serie, ["outra:1"])).toBe(false);
  });

  it("remover tira todas as chaves da série e preserva as de outros eventos", () => {
    if (!serie) return;
    const antes = [
      chaveEvento(eventos[1] as Evento),
      chaveEvento(eventos[2] as Evento),
      "outra:9",
    ];
    expect(alternarFavoritoEvento(antes, serie)).toEqual(["outra:9"]);
  });

  it("'Na sua agenda' lista a série uma vez, mesmo com favorito em registro não representante", () => {
    if (!serie) return;
    const lista = proximosFavoritos(
      [serie],
      [chaveEvento(eventos[2] as Evento)],
      3,
      AGORA,
    );
    expect(lista).toHaveLength(1);
  });
});

describe("membroIniciado (avaliação pós-evento)", () => {
  it("devolve o registro que já começou, o mais recente; undefined se nenhum começou", () => {
    const [serie] = agruparSeries(
      [
        registro(1, "Feira", -3),
        registro(2, "Feira", -1),
        registro(3, "Feira", 2),
      ],
      AGORA,
    );
    expect(serie).toBeDefined();
    if (!serie) return;
    expect(membroIniciado(serie, AGORA)?.id).toBe(2);
    const [futura] = agruparSeries(
      [registro(4, "Outra", 2), registro(5, "Outra", 3)],
      AGORA,
    );
    expect(futura && membroIniciado(futura, AGORA)).toBeUndefined();
  });
});

describe("próximos eventos não incluem o que já terminou hoje", () => {
  it("encerrado há horas fica de fora; em andamento e futuro entram", () => {
    const encerrado = registro(1, "Manhã", -0.3); // ~9h42 de hoje, terminou 11h42
    const emAndamento = registro(2, "Agora", -0.05); // começou há ~1h12, dura 2h
    const futuro = registro(3, "Noite", 0.2);
    const nomes = filtrar(
      [encerrado, emAndamento, futuro],
      filtrosIniciais,
      AGORA,
    ).map((e) => e.nome);
    expect(nomes).toEqual(["Agora", "Noite"]);
  });
});

describe("data sem hora de fim", () => {
  const semFim = (id: number, horasAtras: number): Evento => {
    const base = registro(id, `Sem fim ${id}`, 0);
    const inicio = new Date(
      AGORA.getTime() - horasAtras * 3_600_000,
    ).toISOString();
    return {
      ...base,
      datas: base.datas.map((d) => ({ ...d, inicio, fim: null })),
    };
  };
  it("em 'próximos' presume 2 h: começou há 1 h ainda vale, há 3 h não", () => {
    const nomes = filtrar(
      [semFim(1, 1), semFim(2, 3)],
      filtrosIniciais,
      AGORA,
    ).map((e) => e.id);
    expect(nomes).toEqual([1]);
  });
  it("em período fechado (ex.: hoje) o horário de fim ausente não estende nada", () => {
    // Hoje sem 'futuro': a janela é o dia inteiro; ambos começaram hoje e entram.
    const hoje = { ...filtrosIniciais, periodo: "hoje" };
    expect(filtrar([semFim(1, 1), semFim(2, 3)], hoje, AGORA)).toHaveLength(2);
  });
});
