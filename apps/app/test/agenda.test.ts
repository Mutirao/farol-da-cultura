import { describe, expect, it, vi } from "vitest";
import {
  alternarCategoria,
  alternarFavorito,
  aplicarData,
  aplicarPeriodo,
  aplicarProcedencia,
  buscarAgenda,
  buscarAtualizadaEm,
  buscarInstanciasPublicas,
  chaveEvento,
  chipsDeFiltros,
  correspondeBusca,
  datasFiltradas,
  duracaoMinutos,
  type Evento,
  EventoSchema,
  eventoJaIniciou,
  FavoritosSchema,
  type Filtros,
  filtrar,
  filtrosDeParametros,
  filtrosIniciais,
  formatarData,
  formatarDataLonga,
  INSTANCIAS_NOMES,
  INSTANCIAS_PADRAO,
  limitesPeriodo,
  proximosFavoritos,
  rotuloDataHora,
  rotuloDia,
  rotuloDiaCompleto,
  rotuloDuracao,
  rotuloHora,
  rotuloMaisDatas,
  rotuloProcedencia,
  rotuloQuando,
  semFiltro,
  urlConviteEvento,
  urlEventoInstitucional,
} from "../src/agenda/dados";

const AGORA = new Date("2030-01-10T20:00:00Z");
const espaco = {
  id: 1,
  nome: "Teatro José",
  descricao: null,
  endereco: null,
  municipio: "Fortaleza",
  latitude: -3.7,
  longitude: -38.5,
  acessibilidade_fisica: ["Rampa"],
};
const primeiraData: Evento["datas"][number] = {
  id: 1,
  inicio: "2030-01-10T22:00:00Z",
  fim: null,
  preco: "Gratuito",
  gratuito: true,
  espaco,
};
const evento: Evento = {
  id: 1,
  fonte: "teste",
  id_externo: "1",
  procedencia: null,
  procedencia_nome: null,
  destaque: false,
  nome: "Forró na Praça",
  descricao_curta: "Música ao vivo",
  descricao_longa: null,
  imagem_url: null,
  classificacao_etaria: "Livre",
  categorias: [{ categorias: { nome: "Música" } }],
  datas: [
    primeiraData,
    {
      id: 2,
      inicio: "2030-01-11T20:00:00Z",
      fim: "2030-01-11T22:00:00Z",
      preco: "Pago",
      gratuito: false,
      espaco: {
        ...espaco,
        id: 2,
        municipio: "Sobral",
        acessibilidade_fisica: [],
      },
    },
  ],
};
const aplicar = (mudancas = {}) =>
  filtrar([evento], { ...filtrosIniciais, ...mudancas }, AGORA);

describe("filtros da agenda", () => {
  it.each(["FORRO", "praca", "jose", "musica", "fortaleza"])(
    'busca "%s" sem exigir acento ou caixa',
    (busca) => {
      expect(aplicar({ busca })).toHaveLength(1);
    },
  );
  it("busca inexistente não retorna tudo", () =>
    expect(aplicar({ busca: "zzz" })).toEqual([]));
  it("filtra por linguagem", () => {
    expect(aplicar({ categoria: "Música" })).toHaveLength(1);
    expect(aplicar({ categoria: "Teatro" })).toHaveLength(0);
  });
  it("preço desconhecido não é nem pago nem gratuito", () => {
    const incerto = {
      ...evento,
      datas: [{ ...primeiraData, gratuito: null }],
    };
    for (const ingresso of ["gratuito", "pago"])
      expect(
        filtrar([incerto], { ...filtrosIniciais, ingresso }, AGORA),
      ).toHaveLength(0);
  });
  it("cruza período, preço, cidade e acessibilidade na mesma ocorrência", () => {
    expect(
      aplicar({
        periodo: "hoje",
        ingresso: "gratuito",
        municipio: "FORTALEZA",
        acessibilidade: "Rampa",
      }),
    ).toHaveLength(1);
    expect(aplicar({ periodo: "hoje", ingresso: "pago" })).toHaveLength(0);
    expect(aplicar({ ingresso: "pago", municipio: "Fortaleza" })).toHaveLength(
      0,
    );
    expect(
      aplicar({ periodo: "amanha", acessibilidade: "Rampa" }),
    ).toHaveLength(0);
    expect(
      aplicar({ periodo: "amanha", ingresso: "pago", municipio: "Sobral" }),
    ).toHaveLength(1);
  });
  it("evento com data e espaço ausentes não quebra a lista", () => {
    expect(filtrar([{ ...evento, datas: [] }], filtrosIniciais, AGORA)).toEqual(
      [],
    );
    expect(
      filtrar(
        [{ ...evento, datas: [{ ...primeiraData, espaco: null }] }],
        filtrosIniciais,
        AGORA,
      ),
    ).toHaveLength(1);
  });
  it("exclui evento que já terminou em outro dia", () => {
    expect(
      filtrar([evento], filtrosIniciais, new Date("2030-01-15T00:00:00Z")),
    ).toEqual([]);
  });
  it("ordena pela primeira ocorrência que passa pelos filtros", () => {
    const cedo = {
      ...evento,
      id: 2,
      datas: [{ ...primeiraData, inicio: "2030-01-10T21:00:00Z" }],
    };
    expect(
      filtrar([evento, cedo], filtrosIniciais, AGORA).map((e) => e.id),
    ).toEqual([2, 1]);
  });
  it("considera a data que atravessou a meia-noite e ainda está acontecendo", () => {
    const madrugada = {
      ...evento,
      datas: [
        {
          ...primeiraData,
          inicio: "2030-01-10T02:00:00Z",
          fim: "2030-01-10T04:00:00Z",
        },
      ],
    };
    expect(
      filtrar([madrugada], { ...filtrosIniciais, periodo: "hoje" }, AGORA),
    ).toHaveLength(1);
  });
});

describe("datas no Ceará", () => {
  it("02h UTC ainda é o dia anterior em Fortaleza", () => {
    const [de, ate] = limitesPeriodo("hoje", new Date("2030-01-11T02:00:00Z"));
    expect(new Date(de).toISOString()).toBe("2030-01-10T03:00:00.000Z");
    expect(new Date(ate).toISOString()).toBe("2030-01-11T03:00:00.000Z");
  });
  it.each([
    ["amanha", 1, 2],
    ["semana", 0, 7],
    ["mes", 0, 30],
  ] as const)("limites de %s", (periodo, diasDe, diasAte) => {
    const hoje = Date.parse("2030-01-10T03:00:00Z");
    expect(limitesPeriodo(periodo, AGORA)).toEqual([
      hoje + diasDe * 86400000,
      hoje + diasAte * 86400000,
    ]);
  });
});

describe("fronteira HTTP", () => {
  const signal = new AbortController().signal;
  it("recusa falta de configuração antes de chamar a rede", async () => {
    const buscar = vi.fn<typeof fetch>();
    await expect(
      buscarAgenda(undefined, undefined, signal, buscar),
    ).rejects.toThrow("configuracao");
    expect(buscar).not.toHaveBeenCalled();
  });
  it("valida o JSON, propaga cancelamento e usa só chave pública", async () => {
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify([evento])));
    expect(
      await buscarAgenda(
        "http://localhost:54321",
        "publica-teste",
        signal,
        buscar,
      ),
    ).toEqual([evento]);
    const [url, opcoes] = buscar.mock.calls[0] ?? [];
    expect(String(url)).toContain("/rest/v1/eventos?");
    expect(opcoes).toMatchObject({
      signal,
      headers: { apikey: "publica-teste" },
    });
    expect(opcoes?.headers).not.toHaveProperty("authorization");
  });
  it("busca todas as páginas, não só a primeira", async () => {
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(Array(200).fill(evento))),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ ...evento, id: 201 }])),
      );
    expect(
      await buscarAgenda("https://exemplo.test", "publica", signal, buscar),
    ).toHaveLength(201);
    expect(String(buscar.mock.calls[1]?.[0])).toContain("offset=200");
  });
  it("banco sem as colunas de procedência: repete a página sem elas (app novo, migração velha)", async () => {
    const semProcedencia = {
      ...evento,
      procedencia: undefined,
      procedencia_nome: undefined,
    };
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: "42703",
            message: "column eventos.procedencia does not exist",
          }),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(Array(200).fill(evento))),
      )
      // Página seguinte já vai direto sem as colunas.
      .mockResolvedValueOnce(new Response(JSON.stringify([semProcedencia])));
    const agenda = await buscarAgenda(
      "https://exemplo.test",
      "publica",
      signal,
      buscar,
    );
    expect(agenda).toHaveLength(201);
    expect(agenda[0]).toEqual(evento);
    expect(agenda[200]).toEqual(evento);
    expect(buscar).toHaveBeenCalledTimes(3);
    const [sem, com] = buscar.mock.calls.map(
      ([u]) => new URL(String(u)).searchParams.get("select") ?? "",
    );
    expect(sem).toContain("procedencia");
    expect(sem).toContain("destaque");
    expect(com).not.toContain("procedencia");
    expect(com).not.toContain("destaque");
    expect(com).toContain("descricao_curta");
    expect(String(buscar.mock.calls[1]?.[0])).toContain("offset=0");
    expect(String(buscar.mock.calls[2]?.[0])).toContain("offset=200");
  });

  it("erro 400 que não é coluna ausente não vira fallback", async () => {
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("{}", { status: 400 }));
    await expect(
      buscarAgenda("https://exemplo.test", "publica", signal, buscar),
    ).rejects.toThrow("HTTP 400");
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it("erro em página posterior não entrega uma agenda parcial", async () => {
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(Array(200).fill(evento))),
      )
      .mockResolvedValueOnce(new Response("", { status: 500 }));
    await expect(
      buscarAgenda("https://exemplo.test", "publica", signal, buscar),
    ).rejects.toThrow("HTTP 500");
  });
  it("campo de destaque fora do formato não derruba o evento", async () => {
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify([{ ...evento, destaque: "sim" }])),
      );
    await expect(
      buscarAgenda("https://exemplo.test", "publica", signal, buscar),
    ).resolves.toEqual([evento]);
  });
  it.each([
    {},
    [{ ...evento, datas: [{ inicio: "inválido" }] }],
    [{ ...evento, id: "1" }],
  ])("recusa resposta inesperada", async (dados) => {
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify(dados)));
    await expect(
      buscarAgenda("https://exemplo.test", "publica", signal, buscar),
    ).rejects.toThrow();
  });
  it("não aceita URL de imagem executável", () => {
    expect(
      EventoSchema.parse({ ...evento, imagem_url: "javascript:alert(1)" })
        .imagem_url,
    ).toBeNull();
  });
});

describe("última sincronização da agenda", () => {
  const signal = new AbortController().signal;
  const resposta = (corpo: unknown, ok = true) =>
    Promise.resolve({ ok, json: async () => corpo } as Response);
  it("lê o instante da RPC pública, sem chave secreta e com POST vazio", async () => {
    const buscar = vi.fn<typeof fetch>(() =>
      resposta("2030-01-10T08:17:03.5+00:00"),
    );
    const data = await buscarAtualizadaEm(
      "https://x.supabase.co",
      "chave-publica",
      signal,
      buscar,
    );
    expect(data?.toISOString()).toBe("2030-01-10T08:17:03.500Z");
    const [url, opcoes] = buscar.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://x.supabase.co/rest/v1/rpc/agenda_atualizada_em");
    expect(opcoes.method).toBe("POST");
    expect(opcoes.body).toBe("{}");
    expect(opcoes.headers).toMatchObject({ apikey: "chave-publica" });
  });
  it.each([
    ["sem sincronização ainda (null)", () => resposta(null)],
    ["banco sem a migração (404)", () => resposta({ code: "PGRST202" }, false)],
    ["resposta que não é texto", () => resposta({ a: 1 })],
    ["data inválida", () => resposta("ontem")],
    ["rede fora", () => Promise.reject(new Error("rede"))],
  ])("devolve null: %s", async (_nome, falha) => {
    expect(
      await buscarAtualizadaEm(
        "https://x.supabase.co",
        "k",
        signal,
        vi.fn<typeof fetch>(falha),
      ),
    ).toBeNull();
  });
  it("sem configuração não chama a rede", async () => {
    const buscar = vi.fn<typeof fetch>();
    expect(await buscarAtualizadaEm(undefined, "k", signal, buscar)).toBeNull();
    expect(
      await buscarAtualizadaEm(
        "https://x.supabase.co",
        undefined,
        signal,
        buscar,
      ),
    ).toBeNull();
    expect(buscar).not.toHaveBeenCalled();
  });
});

describe("favoritos", () => {
  it("salva e remove sem duplicação nem mutação", () => {
    const antes = ["outra:1"];
    const chave = chaveEvento(evento);
    const salvo = alternarFavorito(antes, chave);
    expect(antes).toEqual(["outra:1"]);
    expect(salvo).toEqual(["outra:1", "teste:1"]);
    expect(alternarFavorito(salvo, chave)).toEqual(antes);
  });
  it("identidade não depende do id do banco local", () => {
    expect(chaveEvento({ ...evento, id: 999 })).toBe(chaveEvento(evento));
    expect(chaveEvento({ ...evento, fonte: "outra" })).not.toBe(
      chaveEvento(evento),
    );
  });
  it.each([{}, [1], [null], [""]])(
    "recusa arquivo de favoritos inválido",
    (dados) => {
      expect(FavoritosSchema.safeParse(dados).success).toBe(false);
    },
  );
});

describe("fim de semana", () => {
  // 2030-01-10 é quinta; 2030-01-12 é sábado, 2030-01-14 é segunda.
  it("na quinta, começa no sábado seguinte e vai até segunda", () => {
    const [de, ate] = limitesPeriodo("fimdesemana", AGORA);
    expect(new Date(de).toISOString()).toBe("2030-01-12T03:00:00.000Z");
    expect(new Date(ate).toISOString()).toBe("2030-01-14T03:00:00.000Z");
  });
  it("no sábado, começa hoje", () => {
    const sabado = new Date("2030-01-12T10:00:00Z");
    const [de] = limitesPeriodo("fimdesemana", sabado);
    expect(new Date(de).toISOString()).toBe("2030-01-12T03:00:00.000Z");
  });
  it("no domingo, aponta para o fim de semana seguinte", () => {
    const domingo = new Date("2030-01-13T10:00:00Z");
    const [de] = limitesPeriodo("fimdesemana", domingo);
    expect(new Date(de).toISOString()).toBe("2030-01-19T03:00:00.000Z");
  });
});

describe("filtros de parâmetros de rota", () => {
  it("aplica período e ingresso válidos", () => {
    expect(
      filtrosDeParametros({ periodo: "fimdesemana", ingresso: "gratuito" }),
    ).toEqual({
      ...filtrosIniciais,
      periodo: "fimdesemana",
      ingresso: "gratuito",
    });
  });
  it("ignora valores fora do domínio", () => {
    expect(filtrosDeParametros({ periodo: "ontem", ingresso: "vip" })).toEqual(
      filtrosIniciais,
    );
    expect(filtrosDeParametros({})).toEqual(filtrosIniciais);
  });
});

describe("próximos favoritos", () => {
  const depois: Evento = {
    ...evento,
    id: 2,
    id_externo: "2",
    procedencia: null,
    procedencia_nome: null,
    destaque: false,
    nome: "Sarau na segunda",
    datas: [
      {
        id: 3,
        inicio: "2030-01-14T20:00:00Z",
        fim: null,
        preco: "Gratuito",
        gratuito: true,
        espaco,
      },
    ],
  };
  const soPassado: Evento = {
    ...evento,
    id: 3,
    id_externo: "3",
    procedencia: null,
    procedencia_nome: null,
    destaque: false,
    nome: "Evento encerrado",
    datas: [
      {
        id: 4,
        inicio: "2030-01-01T20:00:00Z",
        fim: null,
        preco: "Gratuito",
        gratuito: true,
        espaco,
      },
    ],
  };
  it("ordena pelo início mais próximo, do favorito salvo depois primeiro", () => {
    const favoritos = [chaveEvento(depois), chaveEvento(evento)];
    expect(
      proximosFavoritos([depois, evento], favoritos, 3, AGORA).map(
        (e) => e.nome,
      ),
    ).toEqual(["Forró na Praça", "Sarau na segunda"]);
  });
  it("respeita o limite", () => {
    const favoritos = [chaveEvento(depois), chaveEvento(evento)];
    expect(
      proximosFavoritos([depois, evento], favoritos, 1, AGORA).map(
        (e) => e.nome,
      ),
    ).toEqual(["Forró na Praça"]);
  });
  it("exclui favorito sem data futura", () => {
    const favoritos = [chaveEvento(soPassado), chaveEvento(evento)];
    expect(
      proximosFavoritos([soPassado, evento], favoritos, 3, AGORA).map(
        (e) => e.nome,
      ),
    ).toEqual(["Forró na Praça"]);
  });
});

describe("Eixo 1/2: busca tolerante, em breve, convite web e avaliação pós-início", () => {
  it("tolera 1 erro de digitação em palavras de 4+ letras sem quebrar busca exata", () => {
    expect(correspondeBusca("Forró na Praça Teatro José", "tearo")).toBe(true);
    expect(correspondeBusca("Música ao vivo", "musika")).toBe(true);
    expect(correspondeBusca("Forró na Praça", "forro prasa")).toBe(true);
    expect(correspondeBusca("Forró na Praça", "cinema")).toBe(false);
  });

  it("período embreve cobre as próximas 3 horas e data específica filtra o dia local", () => {
    const [de, ate] = limitesPeriodo("embreve", AGORA);
    expect(de).toBe(AGORA.getTime());
    expect(ate).toBe(AGORA.getTime() + 3 * 3_600_000);
    expect(filtrosDeParametros({ periodo: "embreve" }).periodo).toBe("embreve");
    // Evento começa às 22:00 UTC (2h depois de AGORA = 20:00 UTC): entra em embreve.
    expect(aplicar({ periodo: "embreve" })).toHaveLength(1);
    // Data específica 2030-01-11 (Fortaleza) pega a 2ª ocorrência em Sobral e exclui dia 10.
    expect(aplicar({ data: "2030-01-11", municipio: "Sobral" })).toHaveLength(
      1,
    );
    expect(aplicar({ data: "2030-01-12" })).toHaveLength(0);
  });

  it("urlConviteEvento prefere link web público com src=convite e cai para a fonte", () => {
    expect(
      urlConviteEvento(
        { id: 42, fonte: "mapa-cultural-ce", id_externo: "100" },
        INSTANCIAS_PADRAO,
        "https://app.farol.app",
      ),
    ).toBe("https://app.farol.app/evento/42?src=convite");
    expect(
      urlConviteEvento(
        { id: 42, fonte: "mapa-cultural-ce", id_externo: "100" },
        INSTANCIAS_PADRAO,
      ),
    ).toBe("https://mapacultural.secult.ce.gov.br/evento/100/");
  });

  it("eventoJaIniciou bloqueia avaliação antes da primeira data", () => {
    expect(eventoJaIniciou(evento, AGORA)).toBe(false);
    expect(eventoJaIniciou(evento, new Date("2030-01-10T22:00:00Z"))).toBe(
      true,
    );
  });
});

describe("Figma: rótulos de data/hora, chips de filtros e filtros múltiplos", () => {
  // AGORA = 2030-01-10 17:00 em Fortaleza (quinta-feira).
  it("rotuloDia: Hoje, Amanhã e dia da semana abreviado", () => {
    expect(rotuloDia("2030-01-10T22:00:00Z", AGORA)).toBe("Hoje");
    expect(rotuloDia("2030-01-11T13:00:00Z", AGORA)).toBe("Amanhã");
    expect(rotuloDia("2030-01-12T22:00:00Z", AGORA)).toBe("Sáb. 12/jan");
    // 02h UTC de 11/01 ainda é 22h do dia 10 em Fortaleza.
    expect(rotuloDia("2030-01-11T02:00:00Z", AGORA)).toBe("Hoje");
  });

  it("rotuloMaisDatas avisa as demais datas do evento: +1 data, +N datas, nada se só uma", () => {
    const rotulos = { um: "+1 data", varios: (n: number) => `+${n} datas` };
    expect(rotuloMaisDatas(0, rotulos)).toBeNull();
    expect(rotuloMaisDatas(1, rotulos)).toBeNull();
    expect(rotuloMaisDatas(2, rotulos)).toBe("+1 data");
    expect(rotuloMaisDatas(4, rotulos)).toBe("+3 datas");
    // O evento de teste tem duas datas dentro de "próximos": o cartão avisa +1 data.
    expect(datasFiltradas(evento, filtrosIniciais, AGORA)).toHaveLength(2);
  });

  it("rotuloDataHora é absoluto: não vira Hoje/Amanhã (serve a convites lidos depois)", () => {
    expect(rotuloDataHora("2030-01-10T22:30:00Z")).toBe("Qui. 10/jan · 19h30");
    expect(rotuloDataHora("2030-01-11T13:00:00Z")).toBe("Sex. 11/jan · 10h");
  });

  it("rotuloDiaCompleto traz dia da semana por extenso no fuso de Fortaleza", () => {
    expect(rotuloDiaCompleto("2030-01-10T22:00:00Z")).toBe(
      "Quinta-feira, 10 de janeiro",
    );
    // 01h UTC de 11/01 ainda é 22h de 10/01 em Fortaleza.
    expect(rotuloDiaCompleto("2030-01-11T01:00:00Z")).toBe(
      "Quinta-feira, 10 de janeiro",
    );
  });

  it("rotuloHora e rotuloQuando seguem o padrão dos cartões", () => {
    expect(rotuloHora("2030-01-10T17:00:00Z")).toBe("14h");
    expect(rotuloHora("2030-01-10T22:30:00Z")).toBe("19h30");
    expect(
      rotuloQuando("2030-01-10T17:00:00Z", "2030-01-10T21:00:00Z", AGORA),
    ).toBe("Hoje · 14h às 18h");
    expect(rotuloQuando("2030-01-12T22:00:00Z", null, AGORA)).toBe(
      "Sáb. 12/jan · 19h",
    );
    // Fim em outro dia (ou igual ao início) não vira "às".
    expect(
      rotuloQuando("2030-01-10T22:00:00Z", "2030-01-11T22:00:00Z", AGORA),
    ).toBe("Hoje · 19h");
    expect(
      rotuloQuando("2030-01-10T22:00:00Z", "2030-01-10T22:00:00Z", AGORA),
    ).toBe("Hoje · 19h");
  });

  it("rotuloQuando de evento em curso desde um dia anterior diz até quando vai", () => {
    // Começou ontem (09/01, 10h) — AGORA é 10/01 17h em Fortaleza.
    const ontem = "2030-01-09T13:00:00Z";
    expect(rotuloQuando(ontem, "2030-01-10T23:00:00Z", AGORA)).toBe(
      "Hoje · até 20h",
    );
    expect(rotuloQuando(ontem, "2030-01-11T22:00:00Z", AGORA)).toBe(
      "Até amanhã",
    );
    expect(rotuloQuando(ontem, "2030-01-20T22:00:00Z", AGORA)).toBe(
      "Até Dom. 20/jan",
    );
    // Sem fim, ou já terminado, mantém o rótulo de início.
    expect(rotuloQuando(ontem, null, AGORA)).toBe("Qua. 09/jan · 10h");
  });

  it("duração só existe entre 1 minuto e 24 h", () => {
    expect(duracaoMinutos("2030-01-10T22:00:00Z", "2030-01-10T23:30:00Z")).toBe(
      90,
    );
    expect(duracaoMinutos("2030-01-10T22:00:00Z", null)).toBeNull();
    expect(
      duracaoMinutos("2030-01-10T22:00:00Z", "2030-01-10T22:00:00Z"),
    ).toBeNull();
    expect(
      duracaoMinutos("2030-01-10T22:00:00Z", "2030-01-20T22:00:00Z"),
    ).toBeNull();
    expect(rotuloDuracao(45)).toBe("45 min");
    expect(rotuloDuracao(120)).toBe("2h");
    expect(rotuloDuracao(90)).toBe("1h30");
    expect(rotuloDuracao(65)).toBe("1h05");
  });

  const rotulos = {
    periodo: { fimdesemana: "Fim de semana", hoje: "Hoje" },
    ingresso: { gratuito: "Gratuito", pago: "Pago" },
    distancia: (km: number) => `Até ${km} km`,
    data: (dia: string) => `Dia ${dia}`,
  };

  it("chipsDeFiltros lista um chip por filtro ativo e semFiltro remove cada um", () => {
    expect(chipsDeFiltros(filtrosIniciais, rotulos)).toEqual([]);
    const filtros: Filtros = {
      ...filtrosIniciais,
      busca: "teatro",
      periodo: "fimdesemana",
      categorias: ["Teatro", "Dança"],
      ingresso: "gratuito",
      municipio: "Fortaleza",
      distanciaKm: 5,
    };
    expect(chipsDeFiltros(filtros, rotulos).map((c) => c.chave)).toEqual([
      "periodo",
      "categoria:Teatro",
      "categoria:Dança",
      "ingresso",
      "municipio",
      "distancia",
    ]);
    // Data específica substitui o chip de período.
    expect(
      chipsDeFiltros({ ...filtros, data: "2030-01-12" }, rotulos)[0],
    ).toEqual({ chave: "data", rotulo: "Dia 2030-01-12" });

    let restante = filtros;
    for (const chip of chipsDeFiltros(filtros, rotulos)) {
      restante = semFiltro(restante, chip.chave);
    }
    expect(chipsDeFiltros(restante, rotulos)).toEqual([]);
    // A busca textual não vira chip nem é limpa por semFiltro.
    expect(restante.busca).toBe("teatro");
  });

  it("destaque: filtro, chip e limpeza usam o campo gravado pelo worker", () => {
    const destacado = { ...evento, id: 9, destaque: true };
    expect(filtrar([destacado, evento], filtrosIniciais, AGORA)).toHaveLength(
      2,
    );
    expect(
      filtrar(
        [destacado, evento],
        { ...filtrosIniciais, destaque: true },
        AGORA,
      ),
    ).toEqual([destacado]);

    const comDestaque = { ...filtrosIniciais, destaque: true };
    expect(chipsDeFiltros(comDestaque, rotulos)).toEqual([
      { chave: "destaque", rotulo: "Destaques" },
    ]);
    expect(semFiltro(comDestaque, "destaque")).toEqual(filtrosIniciais);
  });

  it("procedência: rótulo gravado vence, nome da instância é reserva, desconhecida é null", () => {
    expect(
      rotuloProcedencia({
        fonte: "mapa-cultural-ce",
        procedencia_nome: "Secult Fortaleza",
      }),
    ).toBe("Secult Fortaleza");
    expect(
      rotuloProcedencia({ fonte: "rede-das-artes", procedencia_nome: null }),
    ).toBe("Rede das Artes (Funarte)");
    expect(
      rotuloProcedencia({ fonte: "seed", procedencia_nome: null }),
    ).toBeNull();
    expect(Object.keys(INSTANCIAS_NOMES)).toEqual(
      Object.keys(INSTANCIAS_PADRAO),
    );
  });

  it("filtra por fonte (nível 1) independente da procedência (nível 2)", () => {
    const ceara = { ...evento, id: 13, fonte: "mapa-cultural-ce" };
    const funarte = { ...evento, id: 14, fonte: "rede-das-artes" };
    expect(filtrar([ceara, funarte], filtrosIniciais, AGORA)).toHaveLength(2);
    expect(
      filtrar(
        [ceara, funarte],
        { ...filtrosIniciais, fonte: "rede-das-artes" },
        AGORA,
      ),
    ).toEqual([funarte]);

    const f = { ...filtrosIniciais, fonte: "rede-das-artes" };
    expect(chipsDeFiltros(f, rotulos)).toEqual([
      { chave: "fonte", rotulo: "Rede das Artes (Funarte)" },
    ]);
    expect(semFiltro(f, "fonte")).toEqual(filtrosIniciais);
    // Fonte desconhecida (fora de INSTANCIAS_NOMES) mostra o próprio slug, sem inventar nome.
    expect(
      chipsDeFiltros({ ...filtrosIniciais, fonte: "outra" }, rotulos),
    ).toEqual([{ chave: "fonte", rotulo: "outra" }]);
  });

  it("filtrar, o chip e a folha usam a mesma escolha de procedência", () => {
    const farol = {
      ...evento,
      id: 7,
      fonte: "mapa-cultural-ce",
      procedencia: "agenda-farol",
      procedencia_nome: "Agenda Farol",
    };
    const semRotulo = { ...evento, id: 8, fonte: "rede-das-artes" };
    expect(filtrar([farol, semRotulo], filtrosIniciais, AGORA)).toHaveLength(2);
    expect(
      filtrar(
        [farol, semRotulo],
        { ...filtrosIniciais, procedencia: "agenda-farol" },
        AGORA,
      ),
    ).toEqual([farol]);
    // Sem rótulo gravado, o filtro compara pela fonte (nome da instância).
    expect(
      filtrar(
        [farol, semRotulo],
        { ...filtrosIniciais, procedencia: "rede-das-artes" },
        AGORA,
      ),
    ).toEqual([semRotulo]);

    let f = aplicarProcedencia(filtrosIniciais, "agenda-farol", "Agenda Farol");
    expect(f).toMatchObject({
      procedencia: "agenda-farol",
      procedenciaRotulo: "Agenda Farol",
    });
    expect(chipsDeFiltros(f, rotulos)).toEqual([
      { chave: "procedencia", rotulo: "Agenda Farol" },
    ]);
    f = aplicarProcedencia(f, "agenda-farol", "Agenda Farol");
    expect(f.procedencia).toBe("");
    expect(
      semFiltro(
        { ...f, procedencia: "x", procedenciaRotulo: "X" },
        "procedencia",
      ),
    ).toEqual(filtrosIniciais);
  });

  it("alternarCategoria combina categorias e filtrar usa qualquer uma delas", () => {
    let filtros = alternarCategoria(filtrosIniciais, "Teatro");
    expect(filtrar([evento], filtros, AGORA)).toHaveLength(0);
    filtros = alternarCategoria(filtros, "Música");
    expect(filtros.categorias).toEqual(["Teatro", "Música"]);
    expect(filtrar([evento], filtros, AGORA)).toHaveLength(1);
    filtros = alternarCategoria(filtros, "Música");
    expect(filtrar([evento], filtros, AGORA)).toHaveLength(0);
  });

  it("filtro de distância exige origem e coordenadas; sem origem não filtra", () => {
    // Espaço em (-3.7, -38.5); origem ~1,5 km ao norte.
    const origemPerto = { latitude: -3.6865, longitude: -38.5 };
    const origemLonge = { latitude: -3.2, longitude: -38.5 };
    const f = { ...filtrosIniciais, distanciaKm: 2 };
    expect(filtrar([evento], f, AGORA, origemPerto)).toHaveLength(1);
    expect(filtrar([evento], f, AGORA, origemLonge)).toHaveLength(0);
    expect(filtrar([evento], f, AGORA, null)).toHaveLength(1);
    const semCoord = {
      ...evento,
      datas: [
        {
          ...primeiraData,
          espaco: { ...espaco, latitude: null, longitude: null },
        },
      ],
    };
    expect(filtrar([semCoord], f, AGORA, origemPerto)).toHaveLength(0);
  });

  it("parâmetros de rota aceitam busca, distância válida e período hoje_amanha", () => {
    expect(
      filtrosDeParametros({
        busca: "teatro",
        periodo: "hoje_amanha",
        distancia: "5",
      }),
    ).toEqual({
      ...filtrosIniciais,
      busca: "teatro",
      periodo: "hoje_amanha",
      futuro: true,
      distanciaKm: 5,
    });
    expect(filtrosDeParametros({ distancia: "7" }).distanciaKm).toBeNull();
    // hoje_amanha cobre hoje e amanhã, mas não depois de amanhã.
    const [de, ate] = limitesPeriodo("hoje_amanha", AGORA);
    expect(ate - de).toBe(2 * 86_400_000);
  });

  it('"futuro" esconde o que já terminou hoje, mas mantém o que está em andamento', () => {
    const hoje = (inicio: string, fim: string | null): Evento => ({
      ...evento,
      datas: [{ ...primeiraData, inicio, fim }],
    });
    // AGORA = 17:00 em Fortaleza.
    const terminou = hoje("2030-01-10T12:00:00Z", "2030-01-10T14:00:00Z"); // 09h–11h
    const andamento = hoje("2030-01-10T19:00:00Z", "2030-01-10T23:00:00Z"); // 16h–20h
    const futuro = hoje("2030-01-10T23:00:00Z", null); // 20h
    const todos = [terminou, andamento, futuro];
    const base = { ...filtrosIniciais, periodo: "hoje" };
    expect(filtrar(todos, base, AGORA)).toHaveLength(3);
    expect(filtrar(todos, { ...base, futuro: true }, AGORA)).toHaveLength(2);
    // aplicarPeriodo liga \"futuro\" para hoje e desliga para os demais; aplicarData o desliga.
    expect(aplicarPeriodo(filtrosIniciais, "hoje").futuro).toBe(true);
    expect(aplicarPeriodo(filtrosIniciais, "hoje_amanha").futuro).toBe(true);
    expect(aplicarPeriodo(filtrosIniciais, "semana").futuro).toBe(false);
    expect(
      aplicarData(aplicarPeriodo(filtrosIniciais, "hoje"), "2030-01-12"),
    ).toMatchObject({
      data: "2030-01-12",
      futuro: false,
    });
    expect(
      aplicarPeriodo({ ...filtrosIniciais, data: "2030-01-12" }, "mes").data,
    ).toBe("");
  });
});

describe("procedência e link institucional (U3.4)", () => {
  it("monta URL apenas para fonte conhecida com HTTPS e ID numérico", () => {
    expect(
      urlEventoInstitucional({ fonte: "mapa-cultural-ce", id_externo: "42" }),
    ).toBe("https://mapacultural.secult.ce.gov.br/evento/42/");
    expect(
      urlEventoInstitucional(
        { fonte: "mapa-cultural-ba", id_externo: "99" },
        { "mapa-cultural-ba": "https://mapacultura.ba.gov.br" },
      ),
    ).toBe("https://mapacultura.ba.gov.br/evento/99/");
    expect(
      urlEventoInstitucional({ fonte: "seed", id_externo: "42" }),
    ).toBeNull();
    expect(
      urlEventoInstitucional({
        fonte: "mapa-cultural-ce",
        id_externo: "abc-1",
      }),
    ).toBeNull();
    expect(
      urlEventoInstitucional(
        { fonte: "insegura", id_externo: "1" },
        { insegura: "http://exemplo.test" },
      ),
    ).toBeNull();
  });

  it("buscarInstanciasPublicas lê catálogo e cai para o padrão em erro", async () => {
    const signal = new AbortController().signal;
    const buscarOk = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            slug: "mapa-cultural-ce",
            nome: "Mapa CE",
            base: "mapa-cultural-ce",
            site_url: "https://mapacultural.secult.ce.gov.br",
          },
          {
            slug: "mapa-cultural-ba",
            nome: "Mapa BA",
            base: "mapa-cultural-ba",
            site_url: "https://mapacultura.ba.gov.br",
          },
        ]),
      ),
    );
    expect(
      await buscarInstanciasPublicas(
        "https://exemplo.test",
        "pub",
        signal,
        buscarOk,
      ),
    ).toEqual({
      "mapa-cultural-ce": "https://mapacultural.secult.ce.gov.br",
      "mapa-cultural-ba": "https://mapacultura.ba.gov.br",
    });

    const buscarErro = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("", { status: 404 }));
    expect(
      await buscarInstanciasPublicas(
        "https://exemplo.test",
        "pub",
        signal,
        buscarErro,
      ),
    ).toEqual(INSTANCIAS_PADRAO);
  });
});

describe("formatação de data", () => {
  // 2030-01-10 é uma quinta-feira, em UTC-3 (Fortaleza sem horário de verão).
  it("data longa traz dia da semana, dia, mês e horário", () => {
    expect(formatarDataLonga("2030-01-10T22:00:00Z")).toBe(
      "qui., 10 de jan., 19:00",
    );
  });
  it("data curta mantém o formato dos cartões", () => {
    expect(formatarData("2030-01-10T22:00:00Z")).toContain("19:00");
  });
});
