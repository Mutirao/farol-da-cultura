import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  type Agora,
  acontecendo,
  type Item,
  lerAgora,
  porDia,
  rotuloDaHora,
  rotuloDoDia,
} from "../src/org/agora";
import { diaNoFuso, fimDoDia, instante } from "../src/org/fuso";
import { rotasDaOrg } from "../src/servidor/rotas";

vi.mock("expo-localization", () => ({
  getLocales: () => [{ languageTag: "pt-BR" }],
}));

const FUSO = "America/Sao_Paulo";
const FAROL = "https://farol.exemplo.org";
const DECIDIM = "https://decide.exemplo.org";
const LISTMONK = "https://lista.exemplo.org";
const MUCUA = "https://mucua.exemplo.org";
/** 21h de quarta, 30/12/2026, em São Paulo: em UTC já é dia 31. */
const AGORA = Date.parse("2026-12-30T21:00:00-03:00");

const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json" },
  });

type Ocorrencia = { startDate: string; endDate?: string };
const evento = (id: number, name: string, subEvent: Ocorrencia[]) => ({
  "@id": `evento/${id}`,
  name,
  subEvent: subEvent.map((s) => ({ ...s, location: { "@id": "espaco/1" } })),
});
const reuniao = (id: string, startTime: string, resto: object = {}) => ({
  id,
  title: { translation: `Reunião ${id}` },
  startTime,
  endTime: null,
  closed: false,
  withdrawnAt: null,
  ...resto,
});
const processo = (
  id: string,
  startDate: string | null,
  endDate: string | null,
  nodes: unknown[] = [],
) => ({
  id,
  slug: `processo-${id}`,
  startDate,
  endDate,
  title: { translation: `Processo ${id}` },
  components: [{ id: "3", __typename: "Meetings", meetings: { nodes } }],
});

type Resposta = () => Response | Promise<Response>;
const VAZIAS: Record<"eventos" | "decidim" | "listmonk" | "mucua", Resposta> = {
  eventos: () => resposta({ "@graph": [] }),
  decidim: () =>
    resposta({ data: { participatoryProcesses: [], assemblies: [] } }),
  listmonk: () => resposta({ data: { results: [] } }),
  mucua: () => resposta({ itens: [] }),
};

/** As quatro fontes de mentira atrás da rota; as não informadas respondem vazio. */
function comFontes(respostas: Partial<typeof VAZIAS> = {}) {
  const fontes = { ...VAZIAS, ...respostas };
  const chamadas: { url: string; init: RequestInit | undefined }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: string | URL, init?: RequestInit) => {
      const url = String(entrada);
      chamadas.push({ url, init });
      if (url.endsWith("/agenda_eventos_jsonld")) return fontes.eventos();
      if (url.endsWith("/agenda_espacos_jsonld"))
        return resposta({ "@graph": [{ "@id": "espaco/1", name: "Praça" }] });
      if (url.startsWith(DECIDIM)) return fontes.decidim();
      if (url.startsWith(LISTMONK)) return fontes.listmonk();
      if (url.startsWith(MUCUA)) return fontes.mucua();
      throw new Error(`endereço inesperado: ${url}`);
    }),
  );
  const contar = (base: string) =>
    chamadas.filter((c) => c.url.startsWith(base)).length;
  return { chamadas, contar, rotas: rotasDaOrg("rede") };
}

const pedido = (cabecalhos: Record<string, string> = {}) =>
  new Request("http://localhost:4321/api/agora", {
    headers: { "sec-fetch-site": "same-origin", ...cabecalhos },
  });
const ler = async (rotas: ReturnType<typeof rotasDaOrg>): Promise<Agora> => {
  const r = await rotas.agora(pedido());
  expect(r.status).toBe(200);
  return (await r.json()) as Agora;
};
const ids = (agora: Agora) => agora.itens.map((i) => i.id);

beforeEach(() => {
  vi.useFakeTimers({ now: AGORA });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("APP_FAROL_SUPABASE_URL", "https://supabase.exemplo.org");
  vi.stubEnv("APP_FAROL_SUPABASE_CHAVE", "chave-publica-de-teste");
  vi.stubEnv("APP_FAROL_URL", FAROL);
  vi.stubEnv("APP_FAROL_ORG", "");
  vi.stubEnv("APP_DECIDIM_URL", DECIDIM);
  vi.stubEnv("APP_LISTMONK_URL", `${LISTMONK}/`);
  vi.stubEnv("APP_MUCUA_URL", MUCUA);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("ordem da linha do tempo", () => {
  test("junta as quatro fontes só pela data, seja qual for a fonte ou a ordem dela", async () => {
    const { rotas } = comFontes({
      eventos: () =>
        resposta({
          "@graph": [
            evento(2, "Depois", [{ startDate: "2027-01-03T19:00:00-03:00" }]),
            evento(1, "Antes", [{ startDate: "2027-01-01T10:00:00-03:00" }]),
          ],
        }),
      decidim: () =>
        resposta({
          data: {
            participatoryProcesses: [
              processo("7", "2026-12-22", "2027-12-22", [
                // 02:00 UTC do dia 2 ainda é dia 1 no fuso; vem antes do evento do dia 3.
                reuniao("5", "2027-01-02T02:00:00+00:00"),
              ]),
            ],
            assemblies: [
              processo("8", null, null, [
                reuniao("6", "2027-01-05T19:00:00+00:00"),
              ]),
            ],
          },
        }),
      listmonk: () =>
        resposta({
          data: {
            results: [
              {
                uuid: "b1",
                subject: "Boletim de dezembro",
                content: "corpo que não é lido",
                created_at: "2026-12-27T12:00:00Z",
                send_at: "2026-12-28T12:00:00Z",
                url: `${LISTMONK}/archive/b1`,
              },
            ],
          },
        }),
      mucua: () =>
        resposta({
          itens: [
            {
              uuid: "c1",
              titulo: { pt: "TV da Rede" },
              tipo: "tv",
              no_ar: true,
              stream: true,
              ao_vivo: { desde: "2026-12-30T23:30:00+00:00", titulo: "Roda" },
            },
          ],
        }),
    });
    const agora = await ler(rotas);
    expect(ids(agora)).toEqual([
      "processo/7",
      "boletim/b1",
      "canal/c1",
      "evento/1",
      "reuniao/5",
      "evento/2",
      "reuniao/6",
    ]);
    expect(agora.indisponiveis).toEqual([]);
    expect(agora.fuso).toBe(FUSO);
    const [aberto, boletim, canal, primeiro, naReuniao] = agora.itens;
    expect(aberto).toEqual({
      id: "processo/7",
      tipo: "processo",
      titulo: "Processo 7",
      inicio: "2026-12-22T03:00:00.000Z",
      fim: "2027-12-23T03:00:00.000Z",
      diaInteiro: true,
      url: `${DECIDIM}/processes/processo-7`,
    });
    expect(boletim).toEqual({
      id: "boletim/b1",
      tipo: "boletim",
      titulo: "Boletim de dezembro",
      inicio: "2026-12-28T12:00:00.000Z",
      url: `${LISTMONK}/archive/b1`,
    });
    expect(canal).toMatchObject({
      titulo: "Roda",
      lugar: "TV da Rede",
      inicio: "2026-12-30T23:30:00.000Z",
      url: `${MUCUA}/api/v3/canais/c1/ouvir.m3u`,
    });
    expect(primeiro).toMatchObject({
      lugar: "Praça",
      url: `${FAROL}/evento/1`,
    });
    expect(naReuniao?.url).toBe(
      `${DECIDIM}/processes/processo-7/f/3/meetings/5`,
    );
  });

  test("um evento aparece uma vez, na ocorrência em andamento ou na próxima", async () => {
    const { rotas } = comFontes({
      eventos: () =>
        resposta({
          "@graph": [
            evento(1, "Cruza a meia-noite", [
              {
                startDate: "2026-12-30T20:00:00-03:00",
                endDate: "2026-12-31T02:00:00-03:00",
              },
              { startDate: "2027-01-06T20:00:00-03:00" },
            ]),
            evento(2, "Hoje cedo e amanhã", [
              { startDate: "2026-12-30T10:00:00-03:00" },
              { startDate: "2026-12-31T10:00:00-03:00" },
            ]),
            evento(3, "Hoje cedo, sem fim", [
              { startDate: "2026-12-30T10:00:00-03:00" },
            ]),
            evento(4, "Já terminou", [
              {
                startDate: "2026-12-30T10:00:00-03:00",
                endDate: "2026-12-30T12:00:00-03:00",
              },
            ]),
            evento(5, "Ontem, sem fim", [
              { startDate: "2026-12-29T23:00:00-03:00" },
            ]),
          ],
        }),
    });
    const { itens } = await ler(rotas);
    expect(itens.map((i) => [i.id, i.inicio])).toEqual([
      ["evento/3", "2026-12-30T13:00:00.000Z"],
      ["evento/1", "2026-12-30T23:00:00.000Z"],
      ["evento/2", "2026-12-31T13:00:00.000Z"],
    ]);
  });

  test("ficam de fora o encerrado, o retirado, o sem data e o que está além da janela", async () => {
    const { rotas } = comFontes({
      decidim: () =>
        resposta({
          data: {
            participatoryProcesses: [
              processo("1", "2026-01-01", "2026-12-29"),
              processo("2", null, "2027-02-01"),
              processo("3", "2027-06-01", null),
              // Termina hoje: aberto até a meia-noite do fuso.
              processo("4", "2026-12-01", "2026-12-30", [
                reuniao("1", "2027-01-02T19:00:00Z", { closed: true }),
                reuniao("2", "2027-01-02T19:00:00Z", {
                  withdrawnAt: "2026-12-29T00:00:00Z",
                }),
              ]),
            ],
            assemblies: [],
          },
        }),
      listmonk: () =>
        resposta({
          data: {
            results: [
              { uuid: "velho", subject: "x", created_at: "2026-11-01T00:00Z" },
              { uuid: "futuro", subject: "x", send_at: "2027-01-01T00:00Z" },
              { uuid: "sem-data", subject: "x", created_at: null },
            ],
          },
        }),
    });
    expect(ids(await ler(rotas))).toEqual(["processo/4"]);
  });

  test("endereço que não é http(s) não vira link", async () => {
    const { rotas } = comFontes({
      listmonk: () =>
        resposta({
          data: {
            results: [
              {
                uuid: "b1",
                subject: "Boletim",
                created_at: "2026-12-29T12:00:00Z",
                url: "javascript:alert(1)",
              },
            ],
          },
        }),
    });
    const { itens } = await ler(rotas);
    expect(itens).toHaveLength(1);
    expect(itens[0]?.url).toBeUndefined();
  });
});

describe("fontes isoladas, prazo e cache", () => {
  const umEvento = () =>
    resposta({
      "@graph": [evento(1, "Um", [{ startDate: "2027-01-01T10:00:00-03:00" }])],
    });

  test.each([
    ["HTTP 503", () => resposta({}, 503)],
    ["corpo que não é JSON", () => new Response("<html>")],
    ["formato desconhecido", () => resposta({ outra: "coisa" })],
    ["rede fora", () => Promise.reject(new TypeError("fetch failed"))],
  ] satisfies [string, Resposta][])(
    "fonte com %s fica indisponível e as outras seguem",
    async (_, falha) => {
      const { rotas } = comFontes({
        eventos: umEvento,
        decidim: falha,
        listmonk: falha,
        mucua: falha,
      });
      const agora = await ler(rotas);
      expect(ids(agora)).toEqual(["evento/1"]);
      expect(agora.indisponiveis).toEqual(["decidim", "listmonk", "mucua"]);
    },
  );

  test("todas fora: 200 com a lista vazia e as quatro marcadas", async () => {
    const fora = () => resposta({}, 500);
    const { rotas } = comFontes({
      eventos: fora,
      decidim: fora,
      listmonk: fora,
      mucua: fora,
    });
    expect(await ler(rotas)).toEqual({
      fuso: FUSO,
      itens: [],
      indisponiveis: ["agenda", "decidim", "listmonk", "mucua"],
    });
  });

  test("três fontes que nunca respondem: 3 s ao todo, com o que respondeu", async () => {
    const nunca = () => new Promise<Response>(() => {});
    const { rotas } = comFontes({
      eventos: umEvento,
      decidim: nunca,
      listmonk: nunca,
      mucua: nunca,
    });
    let agora: Agora | undefined;
    const lendo = ler(rotas).then((lida) => {
      agora = lida;
    });
    await vi.advanceTimersByTimeAsync(2_999);
    expect(agora).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await lendo;
    expect(agora && ids(agora)).toEqual(["evento/1"]);
    expect(agora?.indisponiveis).toEqual(["decidim", "listmonk", "mucua"]);
  });

  test("resposta boa vale 300 s; a falha não é guardada e não renova a das outras", async () => {
    let fora = true;
    const { rotas, contar } = comFontes({
      eventos: umEvento,
      listmonk: () => (fora ? resposta({}, 503) : VAZIAS.listmonk()),
    });
    expect((await ler(rotas)).indisponiveis).toEqual(["listmonk"]);
    fora = false;
    expect((await ler(rotas)).indisponiveis).toEqual([]);
    await ler(rotas);
    expect([contar(DECIDIM), contar(LISTMONK), contar(MUCUA)]).toEqual([
      1, 2, 1,
    ]);
    vi.advanceTimersByTime(300_001);
    await ler(rotas);
    expect([contar(DECIDIM), contar(LISTMONK), contar(MUCUA)]).toEqual([
      2, 3, 2,
    ]);
  });

  test("o que termina enquanto está no cache sai da lista", async () => {
    const { rotas, contar } = comFontes({
      eventos: () =>
        resposta({
          "@graph": [
            evento(1, "Acabando", [
              {
                startDate: "2026-12-30T20:00:00-03:00",
                endDate: "2026-12-30T21:02:00-03:00",
              },
            ]),
          ],
        }),
    });
    expect(ids(await ler(rotas))).toEqual(["evento/1"]);
    vi.advanceTimersByTime(121_000);
    expect(ids(await ler(rotas))).toEqual([]);
    expect(contar("https://supabase.exemplo.org")).toBe(2);
  });

  test("sem variáveis valem as fontes do contrato; o Listmonk e a mucua, desligados, nem são consultados", async () => {
    for (const v of ["APP_DECIDIM_URL", "APP_LISTMONK_URL", "APP_MUCUA_URL"])
      vi.stubEnv(v, "");
    const { rotas, chamadas } = comFontes();
    const agora = await ler(rotas);
    const hosts = new Set(chamadas.map((c) => new URL(c.url).host));
    // O Listmonk da rede é compartilhado com outras organizações: fica fora até filtrar por lista.
    expect([...hosts].sort()).toEqual([
      "decide.caicara.dev",
      "supabase.exemplo.org",
    ]);
    // O fetch falso recusa o endereço real do Decidim; as fontes desligadas não são citadas.
    expect(agora.indisponiveis).toEqual(["decidim"]);
  });

  test("nada da pessoa vai às fontes nem volta; outro site é recusado", async () => {
    const { rotas, chamadas } = comFontes();
    const r = await rotas.agora(
      pedido({ cookie: "rede_sessao=segredo", authorization: "Bearer x" }),
    );
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(chamadas).toHaveLength(5);
    for (const { init } of chamadas) {
      const enviados = [...new Headers(init?.headers).keys()];
      expect(enviados).not.toContain("cookie");
      expect(enviados).not.toContain("authorization");
    }
    const outro = await rotas.agora(pedido({ "sec-fetch-site": "cross-site" }));
    expect(outro.status).toBe(403);
    expect(chamadas).toHaveLength(5);
  });
});

describe("boletins só da lista da organização (listmonkLista no contrato)", () => {
  const LISTA = "8f4c3b1e-6f0a-4d2b-9a57-2c1d3e4f5a6b";
  const item = (campos: string) => `<item>${campos}</item>`;
  // O RSS do arquivo de uma lista, como o Listmonk 7 escreve (gorilla/feeds, encoding/xml do Go).
  const FEED = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Listas</title>
    <link>${LISTMONK}</link>
    <description>Arquivo</description>
    ${item(`
      <title>Boletim &amp; &#34;aspas&#34; &lt;da Rede&gt; &#xE9;</title>
      <link>${LISTMONK}/archive/boletim-de-dezembro</link>
      <description></description>
      <pubDate>Mon, 28 Dec 2026 09:00:00 -0300</pubDate>`)}
    ${item(`<title>Sem data</title><link>${LISTMONK}/archive/sem-data</link>`)}
    ${item(`<title>Sem link</title><pubDate>Tue, 29 Dec 2026 09:00:00 -0300</pubDate>`)}
    ${item(`<title>Link que não é http</title><link>javascript:alert(1)</link><pubDate>Tue, 29 Dec 2026 09:00:00 -0300</pubDate>`)}
  </channel>
</rss>`;
  const feed = (corpo = FEED, status = 200) =>
    new Response(corpo, {
      status,
      headers: { "content-type": "application/rss+xml" },
    });

  /** As rotas de uma organização cujo contrato liga o Listmonk e diz qual lista é a dela. */
  async function rotasComLista() {
    vi.resetModules();
    vi.doMock("@farol/tokens/org", async (original) => {
      const real = await original<typeof import("@farol/tokens/org")>();
      return {
        ...real,
        contratoDaOrg: (org: string | null) => {
          const contrato = real.contratoDaOrg(org);
          const fontes = { ...contrato.fontes, listmonkLista: LISTA };
          return { ...contrato, fontes };
        },
      };
    });
    const { rotasDaOrg: comLista } = await import("../src/servidor/rotas");
    return comLista("rede");
  }
  afterEach(() => {
    vi.doUnmock("@farol/tokens/org");
    vi.resetModules();
  });

  test("lê só o arquivo daquela lista, nunca o arquivo geral da instância", async () => {
    const { chamadas } = comFontes({ listmonk: () => feed() });
    const agora = await ler(await rotasComLista());
    expect(agora.indisponiveis).toEqual([]);
    expect(agora.itens).toEqual([
      {
        id: "boletim/boletim-de-dezembro",
        tipo: "boletim",
        titulo: 'Boletim & "aspas" <da Rede> é',
        inicio: "2026-12-28T12:00:00.000Z",
        url: `${LISTMONK}/archive/boletim-de-dezembro`,
      },
    ]);
    expect(
      chamadas.map((c) => c.url).filter((u) => u.startsWith(LISTMONK)),
    ).toEqual([`${LISTMONK}/archive/list/${LISTA}.xml?page=1&per_page=50`]);
  });

  test.each([
    // O Listmonk 6.2 não tem o arquivo por lista: a rota não existe.
    ["404", () => feed("Not Found", 404)],
    ["uma página que não é o RSS", () => feed("<html>arquivo</html>")],
  ] satisfies [string, Resposta][])(
    "lista com %s: boletins indisponíveis, sem cair no arquivo geral",
    async (_, resposta) => {
      const { chamadas } = comFontes({ listmonk: resposta });
      const agora = await ler(await rotasComLista());
      expect(agora.indisponiveis).toEqual(["listmonk"]);
      expect(agora.itens).toEqual([]);
      expect(chamadas.filter((c) => c.url.includes("/api/public/"))).toEqual(
        [],
      );
    },
  );
});

describe("fuso da instância", () => {
  test("lê data com deslocamento, sem ele e só o dia", () => {
    const iso = (valor: string, fuso = FUSO) => {
      const lido = instante(valor, fuso);
      return lido && new Date(lido.ms).toISOString();
    };
    expect(iso("2026-12-30T19:00:00-04:00")).toBe("2026-12-30T23:00:00.000Z");
    expect(iso("2026-12-30T19:00:00")).toBe("2026-12-30T22:00:00.000Z");
    expect(iso("2026-12-30")).toBe("2026-12-30T03:00:00.000Z");
    expect(iso("2026-12-30T19:00", "America/Manaus")).toBe(
      "2026-12-30T23:00:00.000Z",
    );
    // Horário de verão: a mesma hora de relógio cai em instantes diferentes.
    expect(iso("2026-07-01T12:00", "Europe/Lisbon")).toBe(
      "2026-07-01T11:00:00.000Z",
    );
    expect(iso("2026-12-01T12:00", "Europe/Lisbon")).toBe(
      "2026-12-01T12:00:00.000Z",
    );
    expect(instante("em breve", FUSO)).toBeNull();
    expect(instante(null, FUSO)).toBeNull();
  });

  test("o dia e o fim do dia são os do fuso, não os do UTC", () => {
    expect(diaNoFuso(AGORA, "UTC")).toBe("2026-12-31");
    expect(diaNoFuso(AGORA, FUSO)).toBe("2026-12-30");
    expect(new Date(fimDoDia(AGORA, FUSO)).toISOString()).toBe(
      "2026-12-31T03:00:00.000Z",
    );
  });
});

describe("tela Agora", () => {
  const item = (id: string, inicio: string, fim?: string): Item => ({
    id,
    tipo: "evento",
    titulo: id,
    inicio: new Date(inicio).toISOString(),
    fim: fim && new Date(fim).toISOString(),
  });
  const virada = item(
    "virada",
    "2026-12-30T22:00:00-03:00",
    "2026-12-31T02:00:00-03:00",
  );

  test("agrupa por dia do fuso; o que cruza a meia-noite fica só no dia em que começa", () => {
    const dias = porDia(
      [
        virada,
        item("cedo", "2026-12-31T00:30:00-03:00"),
        item("noite", "2026-12-31T23:30:00-03:00"),
      ],
      FUSO,
    );
    expect(dias.map((d) => [d.dia, d.itens.map((i) => i.id)])).toEqual([
      ["2026-12-30", ["virada"]],
      ["2026-12-31", ["cedo", "noite"]],
    ]);
  });

  test("rótulos de dia e hora", () => {
    expect(rotuloDoDia("2026-12-30", AGORA, FUSO)).toBe(
      "Hoje, quarta-feira, 30 de dezembro",
    );
    expect(rotuloDoDia("2027-01-01", AGORA, FUSO)).toBe(
      "sexta-feira, 1 de janeiro de 2027",
    );
    expect(rotuloDaHora(virada, FUSO)).toBe("22:00 até 31/12/2026, 02:00");
    expect(
      rotuloDaHora(
        item("a", "2026-12-30T19:00-03:00", "2026-12-30T21:00-03:00"),
        FUSO,
      ),
    ).toBe("19:00 às 21:00");
    expect(rotuloDaHora(item("a", "2026-12-30T19:00-03:00"), FUSO)).toBe(
      "19:00",
    );
    const aberto: Item = {
      ...item("p", "2026-12-22T00:00-03:00", "2027-01-23T00:00-03:00"),
      tipo: "processo",
      diaInteiro: true,
    };
    expect(rotuloDaHora(aberto, FUSO)).toBe("Até 22/01/2027");
  });

  test("acontecendo: começou e não terminou", () => {
    expect(acontecendo(virada, AGORA)).toBe(false);
    expect(acontecendo(virada, AGORA + 2 * 3_600_000)).toBe(true);
    expect(acontecendo(virada, AGORA + 6 * 3_600_000)).toBe(false);
  });

  test("sem rede, com erro ou com outro formato: estado de erro, sem lançar", async () => {
    const erro = { estado: "erro" };
    expect(await lerAgora(() => Promise.reject(new TypeError("x")))).toEqual(
      erro,
    );
    expect(await lerAgora(async () => resposta({}, 500))).toEqual(erro);
    expect(await lerAgora(async () => resposta({ itens: 1 }))).toEqual(erro);
    expect(
      await lerAgora(async () =>
        resposta({ fuso: FUSO, itens: [], indisponiveis: ["mucua"] }),
      ),
    ).toEqual({
      estado: "pronto",
      fuso: FUSO,
      itens: [],
      indisponiveis: ["mucua"],
    });
  });
});
