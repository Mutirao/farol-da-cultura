import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  carregarFixtures,
  criarInstanciaTeste,
} from "../../../scripts/instancia-teste/servidor.ts";
import {
  buscarLinhas,
  gratuito,
  janela,
  normalizar,
  resolverBase,
} from "../src/mapaCultural.ts";

const JANELA = { de: "2030-01-01T03:00:00Z", ate: "2030-03-05T03:00:00Z" };

// Linha no formato de /api/event/findOccurrences. O conteúdo é fictício.
function linha(mudancas: Record<string, unknown> = {}) {
  return {
    event_id: 10,
    occurrence_id: 77,
    starts_on: "2030-01-10",
    starts_at: "16:00:00",
    ends_at: "17:30:00",
    name: " Evento de teste ",
    shortDescription: " Curta ",
    longDescription: null,
    classificacaoEtaria: "Livre",
    terms: { tag: [], linguagem: ["Música", " Teatro ", "Música"] },
    "@files:avatar.avatarBig": {
      url: "https://mapacultural.secult.ce.gov.br/files/event/10/a.jpg",
    },
    rule: { spaceId: "5", duration: 90, price: "Gratuito ", frequency: "once" },
    space: {
      id: 5,
      name: "Espaço de teste",
      shortDescription: "Sala",
      endereco: "Rua A, 1",
      En_Municipio: "Fortaleza",
      acessibilidade_fisica: "Rampa de acesso; Elevador;",
      location: { latitude: "-3.72", longitude: "-38.52" },
    },
    ...mudancas,
  };
}

describe("normalizar", () => {
  it("transforma uma linha em evento, data e espaço", () => {
    expect(normalizar([linha()], JANELA)).toEqual({
      rejeitadas: {},
      lote: {
        janela: JANELA,
        espacos: [
          {
            id_externo: "5",
            nome: "Espaço de teste",
            descricao: "Sala",
            endereco: "Rua A, 1",
            municipio: "Fortaleza",
            latitude: -3.72,
            longitude: -38.52,
            acessibilidade_fisica: ["Rampa de acesso", "Elevador"],
          },
        ],
        eventos: [
          {
            id_externo: "10",
            nome: "Evento de teste",
            descricao_curta: "Curta",
            descricao_longa: null,
            classificacao_etaria: "Livre",
            imagem_url:
              "https://mapacultural.secult.ce.gov.br/files/event/10/a.jpg",
            procedencia: null,
            procedencia_nome: null,
            destaque: false,
            categorias: ["Música", "Teatro"],
            datas: [
              {
                id_externo: "77.2030-01-10",
                espaco_id_externo: "5",
                // 16h em Fortaleza são 19h UTC; o fim vem da duração em minutos.
                inicio: "2030-01-10T19:00:00Z",
                fim: "2030-01-10T20:30:00Z",
                preco: "Gratuito",
                gratuito: true,
              },
            ],
          },
        ],
      },
    });
  });

  it("dá a procedência pelo dono e pelo subsite, sem gravar agente individual", () => {
    const { lote } = normalizar(
      [
        linha({ event_id: 1, owner: 171686 }),
        linha({ event_id: 2, owner: 24944 }),
        linha({ event_id: 3, owner: 162648 }),
        // Dono individual em subsite municipal: vale o nome do subsite.
        linha({
          event_id: 4,
          owner: 999,
          subsite: { id: 37, name: "Aquiraz" },
        }),
        // A regra do dono vem antes da do subsite.
        linha({
          event_id: 5,
          owner: 24944,
          subsite: { id: 37, name: "Aquiraz" },
        }),
        // Dono individual sem subsite: sem rótulo e sem nome.
        linha({ event_id: 6, owner: 999 }),
        // Formato inesperado de dono e subsite não rejeita a linha.
        linha({ event_id: 7, owner: "texto", subsite: "texto" }),
      ],
      JANELA,
    );
    expect(lote.eventos.map((e) => [e.id_externo, e.procedencia_nome])).toEqual(
      [
        ["1", "Agenda Farol"],
        ["2", "Secult Fortaleza"],
        ["3", "Cultura.CE"],
        ["4", "Aquiraz"],
        ["5", "Secult Fortaleza"],
        ["6", null],
        ["7", null],
      ],
    );
    expect(lote.eventos[3]?.procedencia).toBe("subsite-37");
    expect(JSON.stringify(lote)).not.toContain("999");
  });

  it("remove o literal 'undefined' e vírgulas vazias do endereço da fonte", () => {
    const { lote } = normalizar(
      [
        linha({
          space: {
            id: 12,
            name: "Teatro",
            shortDescription: null,
            endereco:
              "Rua Senador Pompeu, , Centro, Fortaleza, undefined, CE, 60025-000",
            En_Municipio: "Fortaleza",
            acessibilidade_fisica: null,
            location: null,
          },
        }),
        linha({
          event_id: 11,
          occurrence_id: 78,
          space: {
            id: 13,
            name: "Galeria",
            shortDescription: null,
            endereco: "undefined",
            En_Municipio: "Fortaleza",
            acessibilidade_fisica: null,
            location: null,
          },
        }),
      ],
      JANELA,
    );
    expect(lote.espacos).toEqual([
      {
        id_externo: "12",
        nome: "Teatro",
        descricao: null,
        endereco: "Rua Senador Pompeu, Centro, Fortaleza, CE, 60025-000",
        municipio: "Fortaleza",
        latitude: null,
        longitude: null,
        acessibilidade_fisica: [],
      },
      {
        id_externo: "13",
        nome: "Galeria",
        descricao: null,
        endereco: null,
        municipio: "Fortaleza",
        latitude: null,
        longitude: null,
        acessibilidade_fisica: [],
      },
    ]);
  });

  it("junta as datas do mesmo evento e não repete o espaço", () => {
    const { lote } = normalizar(
      [linha(), linha({ starts_on: "2030-01-17" })],
      JANELA,
    );
    expect(lote.eventos).toHaveLength(1);
    expect(lote.eventos[0]?.datas.map((data) => data.id_externo)).toEqual([
      "77.2030-01-10",
      "77.2030-01-17",
    ]);
    expect(lote.espacos).toHaveLength(1);
  });

  it("conta a linha ruim e segue com as boas", () => {
    const { lote, rejeitadas } = normalizar(
      [
        linha(),
        linha(),
        linha({ event_id: 11, name: "   " }),
        linha({ event_id: 12, starts_on: "2030-02-30" }),
        { qualquer: "coisa" },
        "<html>",
      ],
      JANELA,
    );
    expect(rejeitadas).toEqual({
      "data repetida": 1,
      "evento sem nome": 1,
      "data inválida": 1,
      "formato inesperado": 2,
    });
    expect(lote.eventos.map((evento) => evento.id_externo)).toEqual(["10"]);
    expect(lote.eventos[0]?.datas).toHaveLength(1);
  });

  it.each([
    [
      "0,0, que é como a fonte grava a falta",
      { latitude: "0", longitude: "0" },
    ],
    ["latitude fora da faixa", { latitude: "-91", longitude: "-38.5" }],
    ["texto que não é número", { latitude: "abc", longitude: "-38.5" }],
    ["localização ausente", null],
  ])("deixa o espaço sem coordenada com %s", (_caso, location) => {
    const { lote } = normalizar(
      [linha({ space: { ...linha().space, location } })],
      JANELA,
    );
    expect(lote.espacos[0]).toMatchObject({ latitude: null, longitude: null });
  });

  it("deixa a data sem espaço quando o espaço não tem nome", () => {
    const { lote } = normalizar(
      [linha({ space: { ...linha().space, name: " " } })],
      JANELA,
    );
    expect(lote.espacos).toEqual([]);
    expect(lote.eventos[0]?.datas[0]?.espaco_id_externo).toBeNull();
  });

  it("deixa a data sem fim quando a fonte não traz duração", () => {
    const semDuracao = normalizar([linha({ rule: { price: null } })], JANELA)
      .lote.eventos[0]?.datas[0];
    expect(semDuracao).toMatchObject({
      fim: null,
      preco: null,
      gratuito: null,
    });

    // Duração 0 é "sem hora de fim" (ADR-0010 D6): a Rede das Artes manda 0 em todas as linhas.
    const duracaoZero = normalizar(
      [linha({ rule: { duration: 0, price: "Pago" } })],
      JANELA,
    ).lote.eventos[0]?.datas[0];
    expect(duracaoZero).toMatchObject({ fim: null, gratuito: false });
  });

  it("descarta imagem que não é https", () => {
    const { lote } = normalizar(
      [
        linha({
          "@files:avatar.avatarBig": { url: "http://exemplo.test/a.jpg" },
        }),
      ],
      JANELA,
    );
    expect(lote.eventos[0]?.imagem_url).toBeNull();
  });
});

describe("gratuito", () => {
  // Os sete primeiros são os valores que a fonte trazia em 12/11/2026.
  it.each([
    ["Gratuito", true],
    ["Gratuito ", true],
    ["É gratuita.", true],
    ["0", true],
    ["000", true],
    ["Pago", false],
    ["2750,00", false],
    ["0,00", true],
    ["R$ 20,00", false],
    ["R$ 10 (gratuito para estudantes)", null],
    ["A confirmar", null],
    [null, null],
  ])("lê %j como %j", (preco, esperado) => {
    expect(gratuito(preco)).toBe(esperado);
  });
});

describe("janela", () => {
  it("conta os dias no fuso de Fortaleza", () => {
    // 02h30 UTC de 1º de janeiro ainda é 31 de dezembro em Fortaleza.
    expect(janela(Temporal.Instant.from("2030-01-01T02:30:00Z"))).toEqual({
      primeiroDia: "2029-12-31",
      ultimoDia: "2030-03-03",
      de: "2029-12-31T03:00:00Z",
      ate: "2030-03-04T03:00:00Z",
    });
  });
});

describe("buscarLinhas", () => {
  // Devolve as respostas na ordem e guarda o que foi pedido e quanto se esperou.
  function fonteFalsa(...respostas: Response[]) {
    const pedidos: { url: URL; opcoes: RequestInit }[] = [];
    const esperas: number[] = [];
    return {
      pedidos,
      esperas,
      opcoes: {
        buscar: (async (url: URL, opcoes: RequestInit) => {
          pedidos.push({ url, opcoes });
          return respostas.shift() as Response;
        }) as typeof fetch,
        esperar: async (ms: number) => {
          esperas.push(ms);
        },
      },
    };
  }

  const json = (corpo: unknown) => new Response(JSON.stringify(corpo));

  it("pede a janela ao host fixo, sem seguir redirecionamento e com prazo", async () => {
    const fonte = fonteFalsa(json([linha()]));
    const linhas = await buscarLinhas("2030-01-01", "2030-03-04", fonte.opcoes);

    expect(linhas).toHaveLength(1);
    const { url, opcoes } = fonte.pedidos[0] ?? {};
    expect(url?.origin).toBe("https://mapacultural.secult.ce.gov.br");
    expect(url?.pathname).toBe("/api/event/findOccurrences");
    expect(url?.searchParams.get("@from")).toBe("2030-01-01");
    expect(url?.searchParams.get("@to")).toBe("2030-03-04");
    expect(opcoes?.redirect).toBe("error");
    expect(opcoes?.signal).toBeInstanceOf(AbortSignal);
  });

  it("respeita o Retry-After de um 429 e tenta de novo", async () => {
    const fonte = fonteFalsa(
      new Response("", { status: 429, headers: { "retry-after": "7" } }),
      json([]),
    );
    await expect(
      buscarLinhas("2030-01-01", "2030-03-04", fonte.opcoes),
    ).resolves.toEqual([]);
    expect(fonte.esperas).toEqual([7000]);
  });

  it("desiste depois de três falhas do servidor", async () => {
    const erro = () => new Response("", { status: 502 });
    const fonte = fonteFalsa(erro(), erro(), erro());
    await expect(
      buscarLinhas("2030-01-01", "2030-03-04", fonte.opcoes),
    ).rejects.toThrow("fonte respondeu 502");
    expect(fonte.esperas).toEqual([2000, 4000]);
  });

  it("não insiste em erro que não é transitório", async () => {
    const fonte = fonteFalsa(new Response("", { status: 404 }));
    await expect(
      buscarLinhas("2030-01-01", "2030-03-04", fonte.opcoes),
    ).rejects.toThrow("fonte respondeu 404");
    expect(fonte.pedidos).toHaveLength(1);
  });

  it.each([
    ["HTML no lugar de JSON", new Response("<html>Error</html>"), "não é JSON"],
    ["objeto no lugar de lista", json({ erro: true }), "não é uma lista"],
    [
      "corpo acima do limite",
      new Response("a".repeat(20 * 1024 * 1024 + 1)),
      "acima do limite",
    ],
  ])("recusa %s", async (_caso, resposta, mensagem) => {
    const fonte = fonteFalsa(resposta);
    await expect(
      buscarLinhas("2030-01-01", "2030-03-04", fonte.opcoes),
    ).rejects.toThrow(mensagem);
  });
});

describe("MAPA_CULTURAL_BASE", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([undefined, ""])(
    "sem valor (%j) usa a instância do Ceará",
    (valor) => {
      expect(resolverBase(valor).origin).toBe(
        "https://mapacultural.secult.ce.gov.br",
      );
    },
  );

  it.each([
    ["http://127.0.0.1:8787", "http://127.0.0.1:8787"],
    ["http://localhost:8787/", "http://localhost:8787"],
    ["https://localhost", "https://localhost"],
  ])("aceita a base local %s", (valor, origem) => {
    expect(resolverBase(valor).origin).toBe(origem);
  });

  it.each([
    "https://exemplo.test",
    "http://10.0.0.1",
    "http://localhost.exemplo.test",
    "http://127.0.0.1.exemplo.test",
    "http://usuario:senha@127.0.0.1:8787",
    "http://127.0.0.1:8787/outro/caminho",
    "ftp://127.0.0.1",
    "127.0.0.1:8787",
  ])("recusa %s", (valor) => {
    expect(() => resolverBase(valor)).toThrow("MAPA_CULTURAL_BASE recusada");
  });

  it("usa a api_url do catálogo quando não há base local", async () => {
    const pedidos: URL[] = [];
    const buscar = (async (url: URL) => {
      pedidos.push(url);
      return new Response("[]");
    }) as typeof fetch;
    await buscarLinhas("2030-01-01", "2030-03-04", {
      buscar,
      base: "",
      apiUrl: "https://rededasartes.cultura.gov.br",
    });
    expect(pedidos[0]?.origin).toBe("https://rededasartes.cultura.gov.br");
    // O que a procedência e o fuso precisam: subsite e UF do espaço.
    // `subsite.name` traz { id, name }; com `subsite.id` junto o Mapas devolve só o número.
    expect(pedidos[0]?.searchParams.get("@select")).toContain("subsite.name");
    expect(pedidos[0]?.searchParams.get("@select")).not.toContain("subsite.id");
    expect(pedidos[0]?.searchParams.get("space:@select")).toContain(
      "En_Estado",
    );
  });

  it.each([
    "http://rededasartes.cultura.gov.br",
    "https://usuario:senha@rededasartes.cultura.gov.br",
  ])("recusa a api_url %s do catálogo", (apiUrl) => {
    expect(() => resolverBase("", apiUrl)).toThrow(
      "api_url da instância recusada",
    );
  });

  it("a base local de teste prevalece sobre a api_url do catálogo", () => {
    expect(
      resolverBase(
        "http://127.0.0.1:8787",
        "https://rededasartes.cultura.gov.br",
      ).origin,
    ).toBe("http://127.0.0.1:8787");
  });

  it("busca na base local quando ela é aceita", async () => {
    const pedidos: URL[] = [];
    const buscar = (async (url: URL) => {
      pedidos.push(url);
      return new Response("[]");
    }) as typeof fetch;
    await buscarLinhas("2030-01-01", "2030-03-04", {
      buscar,
      base: "http://127.0.0.1:8787",
    });
    expect(pedidos[0]?.origin).toBe("http://127.0.0.1:8787");
    expect(pedidos[0]?.pathname).toBe("/api/event/findOccurrences");
  });

  it.each(["https://exemplo.test", "http://10.0.0.1"])(
    "recusa %s antes de qualquer requisição, pela opção e pelo ambiente",
    async (valor) => {
      const buscar = vi.fn<typeof fetch>();
      await expect(
        buscarLinhas("2030-01-01", "2030-03-04", { buscar, base: valor }),
      ).rejects.toThrow("MAPA_CULTURAL_BASE recusada");

      vi.stubEnv("MAPA_CULTURAL_BASE", valor);
      await expect(
        buscarLinhas("2030-01-01", "2030-03-04", { buscar }),
      ).rejects.toThrow("MAPA_CULTURAL_BASE recusada");
      expect(buscar).not.toHaveBeenCalled();
    },
  );

  it("sincroniza a fixture da instância de teste em porta efêmera", async () => {
    const instancia = await criarInstanciaTeste({
      linhas: await carregarFixtures(),
    });
    try {
      vi.stubEnv("MAPA_CULTURAL_BASE", instancia.url);
      const linhas = await buscarLinhas("2030-01-01", "2030-01-31");
      expect(linhas).toHaveLength(3);
      const { lote, rejeitadas } = normalizar(linhas, JANELA);
      expect(rejeitadas).toEqual({});
      expect(lote.espacos.map((espaco) => espaco.id_externo)).toEqual(["7001"]);
      expect(
        lote.eventos.map((evento) => [
          evento.id_externo,
          evento.datas.map((data) => data.inicio),
        ]),
      ).toEqual([
        ["9001", ["2030-01-10T19:00:00Z"]],
        ["9002", ["2030-01-12T22:30:00Z", "2030-01-19T22:30:00Z"]],
      ]);

      // A janela pedida chega à instância: só a ocorrência do dia 12.
      expect(
        await buscarLinhas("2030-01-11", "2030-01-15", { base: instancia.url }),
      ).toHaveLength(1);
    } finally {
      await instancia.fechar();
    }
  });

  it("janela e normalizar respeitam fuso IANA explícito para outra instância", () => {
    const periodo = janela(
      Temporal.Instant.from("2030-01-10T03:30:00Z"),
      "America/Manaus",
    );
    // 03:30 UTC ainda é 09/01 23:30 em Manaus (-04:00).
    expect(periodo.primeiroDia).toBe("2030-01-09");
    expect(periodo.de).toBe("2030-01-09T04:00:00Z");

    const { lote } = normalizar(
      [
        {
          event_id: 1,
          occurrence_id: 1,
          starts_on: "2030-01-10",
          starts_at: "16:00",
          name: "Show em Manaus",
          rule: { duration: 60, price: "Gratuito" },
        },
      ],
      { de: "2030-01-09T04:00:00Z", ate: "2030-02-01T04:00:00Z" },
      { fuso: "America/Manaus" },
    );
    expect(lote.eventos[0]?.datas[0]?.inicio).toBe("2030-01-10T20:00:00Z");
  });
});

describe("contrato da Rede das Artes (ADR-0010)", () => {
  // Amostra fictícia no formato real do subsite 102 (Mapas v7): duração 0, lista em
  // acessibilidade_fisica, recorrência diária e espaços de dois estados.
  const linhas = JSON.parse(
    readFileSync(
      new URL("./fixtures/rede-das-artes.json", import.meta.url),
      "utf8",
    ),
  ) as Record<string, unknown>[];
  const instancia = { fuso: "America/Sao_Paulo", subsiteId: 102 };

  it("lê lista em acessibilidade_fisica, duração 0 e subsite sem rejeitar nada", () => {
    const { lote, rejeitadas } = normalizar(linhas, JANELA, instancia);
    expect(rejeitadas).toEqual({});
    expect(
      lote.eventos.map((evento) => [evento.id_externo, evento.datas.length]),
    ).toEqual([
      ["91001", 2],
      ["91002", 1],
    ]);
    expect(lote.espacos).toMatchObject([
      {
        id_externo: "71001",
        municipio: "Florianópolis",
        acessibilidade_fisica: ["Rampa de acesso", "Banheiro adaptado"],
      },
      { id_externo: "71002", municipio: "Manaus", acessibilidade_fisica: [] },
    ]);
    expect(lote.eventos.flatMap((e) => e.datas).map((d) => d.fim)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("converte o horário no fuso da UF do espaço, não no padrão da instância", () => {
    const { lote } = normalizar(linhas, JANELA, instancia);
    // 14h em SC (-03:00) e 19h em Manaus (-04:00).
    expect(lote.eventos[0]?.datas[0]?.inicio).toBe("2030-01-10T17:00:00Z");
    expect(lote.eventos[1]?.datas[0]?.inicio).toBe("2030-01-12T23:00:00Z");
  });

  it("sem UF no espaço vale o fuso padrão da instância", () => {
    const semUF = structuredClone(linhas);
    const espaco = (semUF[2]?.space ?? {}) as Record<string, unknown>;
    delete espaco.En_Estado;
    expect(
      normalizar(semUF, JANELA, instancia).lote.eventos[1]?.datas[0]?.inicio,
    ).toBe("2030-01-12T22:00:00Z");
  });

  it("com escopo declarado recusa linha de outro subsite ou sem subsite", () => {
    const { lote, rejeitadas } = normalizar(
      [
        { ...linhas[0], subsite: { id: 4, name: "Mapas BR" } },
        { ...linhas[2], subsite: null },
        { ...linhas[2], subsite: "formato inesperado" },
      ],
      JANELA,
      instancia,
    );
    expect(lote.eventos).toEqual([]);
    expect(rejeitadas).toEqual({ "fora do escopo do subsite": 3 });
  });

  it("o selo de destaque marca o evento, em qualquer ocorrência da série", () => {
    const comSelo = normalizar(
      [
        linha({ seals: [{ name: "Farol da Cultura" }] }),
        linha({
          occurrence_id: 78,
          starts_on: "2030-01-11",
          seals: [{ name: "Destaque Farol da Cultura" }],
        }),
        linha({ occurrence_id: 79, starts_on: "2030-01-12", seals: [] }),
      ],
      JANELA,
    );
    expect(comSelo.rejeitadas).toEqual({});
    expect(comSelo.lote.eventos[0]).toMatchObject({ destaque: true });

    const semSelo = normalizar(
      [
        linha({ seals: [{ name: "Farol da Cultura" }] }),
        linha({ occurrence_id: 78, starts_on: "2030-01-11" }),
      ],
      JANELA,
    );
    expect(semSelo.lote.eventos[0]).toMatchObject({ destaque: false });
    // Formato inesperado de selos não rejeita a linha nem dá destaque.
    const torto = normalizar([linha({ seals: "texto" })], JANELA);
    expect(torto.rejeitadas).toEqual({});
    expect(torto.lote.eventos[0]).toMatchObject({ destaque: false });
    // O selo "Destaque Farol da Cultura" no mapas.tec.br não é o mesmo selo.
    expect(
      normalizar([linha({ seals: [{ name: "Farol Destaque" }] })], JANELA, {
        instancia: "mapas-tec-br",
      }).lote.eventos[0],
    ).toMatchObject({ destaque: true });
  });

  it("a Funarte é a procedência de toda a instância, qualquer que seja o dono", () => {
    const { lote } = normalizar(linhas, JANELA, {
      ...instancia,
      instancia: "rede-das-artes",
    });
    expect(
      lote.eventos.map((e) => [e.procedencia, e.procedencia_nome]),
    ).toEqual([
      ["rede-das-artes", "Funarte · Rede das Artes"],
      ["rede-das-artes", "Funarte · Rede das Artes"],
    ]);
  });

  it("instância sem regra não inventa procedência", () => {
    const { lote } = normalizar(linhas, JANELA, {
      ...instancia,
      instancia: "instancia-desconhecida",
    });
    expect(lote.eventos.map((e) => e.procedencia)).toEqual([null, null]);
  });

  it("no mapas.tec.br o rótulo é único (Mapas Tec BR) e o selo é o Farol Destaque", () => {
    const { lote } = normalizar(linhas, JANELA, {
      ...instancia,
      instancia: "mapas-tec-br",
    });
    expect(
      lote.eventos.map((e) => [e.procedencia, e.procedencia_nome]),
    ).toEqual([
      ["mapas-tec-br", "Mapas Tec BR"],
      ["mapas-tec-br", "Mapas Tec BR"],
    ]);
  });

  it("sem escopo declarado (instância da base inteira) não confere o subsite", () => {
    expect(
      normalizar(linhas, JANELA, { fuso: "America/Sao_Paulo" }).rejeitadas,
    ).toEqual({});
  });
});
