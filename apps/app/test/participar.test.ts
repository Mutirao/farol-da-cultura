import { afterEach, describe, expect, test, vi } from "vitest";
import { lerEspacos } from "../src/org/participar";
import { rotasDaOrg } from "../src/servidor/rotas";

const DECIDIM = "https://decide.caicara.dev";

const PROCESSO = {
  id: "7",
  slug: "teste-rede",
  endDate: null,
  title: { translation: "Teste da Rede" },
  components: [
    { id: "11", __typename: "Proposals" },
    {
      id: "12",
      __typename: "Debates",
      debates: {
        nodes: [
          {
            id: "1",
            title: { translation: "Aberto" },
            closedAt: null,
            endTime: null,
          },
          {
            id: "2",
            title: { translation: "Encerrado" },
            closedAt: "2020-01-01T00:00:00Z",
            endTime: null,
          },
        ],
      },
    },
    {
      id: "13",
      __typename: "Meetings",
      meetings: {
        nodes: [
          {
            id: "3",
            title: { translation: "Próxima" },
            startTime: "2999-01-01T12:00:00Z",
            endTime: "2999-01-01T13:00:00Z",
            closed: false,
            withdrawnAt: null,
          },
          {
            id: "4",
            title: { translation: "Passada" },
            startTime: "2020-01-01T12:00:00Z",
            endTime: "2020-01-01T13:00:00Z",
            closed: false,
            withdrawnAt: null,
          },
        ],
      },
    },
    { id: "14", __typename: "Page" },
  ],
};
const VENCIDO = { ...PROCESSO, id: "8", slug: "velho", endDate: "2020-01-01" };

const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json" },
  });
const comDados = (processos: unknown[], assembleias: unknown[] = []) =>
  resposta({
    data: { participatoryProcesses: processos, assemblies: assembleias },
  });

/** As telas falam com a rota como o navegador: mesma origem. */
const pedido = (cabecalhos: Record<string, string> = {}) =>
  new Request("http://localhost:4321/api/espacos", {
    headers: { "sec-fetch-site": "same-origin", ...cabecalhos },
  });

/** A tela lendo a rota, com o Decidim de mentira atrás. */
const lerDaRota = (rotas = rotasDaOrg("rede")) =>
  lerEspacos(() => rotas.espacos(pedido()));

function decidimFalso(responder: () => Response | Promise<Response>) {
  const falso = vi.fn(async (_url: string | URL, _init?: RequestInit) =>
    responder(),
  );
  vi.stubGlobal("fetch", falso);
  return falso;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("Participar", () => {
  test("lista os espaços abertos com os links do /new no Decidim", async () => {
    decidimFalso(() => comDados([PROCESSO, VENCIDO]));
    const lidos = await lerDaRota();
    if (lidos.estado !== "pronto") throw new Error(lidos.estado);
    expect(lidos.assembleias).toEqual([]);
    expect(lidos.processos.map((e) => e.slug)).toEqual(["teste-rede"]);
    const [espaco] = lidos.processos;
    expect(espaco?.url).toBe(`${DECIDIM}/processes/teste-rede`);
    expect(espaco?.criar).toEqual(
      [
        ["proposals", 11],
        ["debates", 12],
        ["meetings", 13],
      ].map(([tipo, id]) => ({
        tipo,
        url: `${DECIDIM}/processes/teste-rede/f/${id}/${tipo}/new`,
      })),
    );
    expect(espaco?.debates.map((d) => d.url)).toEqual([
      `${DECIDIM}/processes/teste-rede/f/12/debates/1`,
    ]);
    expect(espaco?.reunioes.map((m) => m.titulo)).toEqual(["Próxima"]);
  });

  test("pergunta ao Decidim sem cookie nem token, mesmo com sessão no pedido", async () => {
    const decidim = decidimFalso(() => comDados([]));
    const r = await rotasDaOrg("rede").espacos(
      pedido({ cookie: "rede_sessao=segredo", authorization: "Bearer x" }),
    );
    expect(r.headers.get("set-cookie")).toBeNull();
    const [url, init] = decidim.mock.calls[0] ?? [];
    expect(String(url)).toBe(`${DECIDIM}/api`);
    const enviados = new Headers(init?.headers);
    expect([...enviados.keys()].sort()).toEqual(["accept", "content-type"]);
  });

  test("usa APP_DECIDIM_URL na consulta e nos links", async () => {
    vi.stubEnv("APP_DECIDIM_URL", "https://decide.exemplo.org/");
    decidimFalso(() => comDados([PROCESSO]));
    const lidos = await lerDaRota();
    if (lidos.estado !== "pronto") throw new Error(lidos.estado);
    expect(lidos.decidim).toBe("https://decide.exemplo.org");
    expect(lidos.processos[0]?.criar[0]?.url).toBe(
      "https://decide.exemplo.org/processes/teste-rede/f/11/proposals/new",
    );
  });

  test("Decidim sem espaço aberto é lista vazia, não erro", async () => {
    decidimFalso(() => comDados([]));
    expect(await lerDaRota()).toEqual({
      estado: "pronto",
      decidim: DECIDIM,
      processos: [],
      assembleias: [],
    });
  });

  test.each([
    ["HTTP 503", () => resposta({}, 503)],
    ["erro do GraphQL", () => resposta({ errors: [{ message: "boom" }] })],
    ["resposta sem data", () => resposta({})],
    ["corpo que não é JSON", () => new Response("<html>")],
    ["rede fora do ar", () => Promise.reject(new TypeError("fetch failed"))],
  ])("Decidim com %s vira erro, sem lista vazia enganosa", async (_, falha) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    decidimFalso(falha);
    const rotas = rotasDaOrg("rede");
    expect((await rotas.espacos(pedido())).status).toBe(502);
    expect(await lerDaRota(rotas)).toEqual({
      estado: "erro",
      decidim: DECIDIM,
    });
  });

  test("sem o servidor do app a tela também mostra erro", async () => {
    expect(
      await lerEspacos(() => Promise.reject(new TypeError("offline"))),
    ).toEqual({ estado: "erro", decidim: null });
  });

  test("guarda a lista por 1 minuto e não guarda erro", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    let fora = true;
    const decidim = decidimFalso(() =>
      fora ? resposta({}, 503) : comDados([PROCESSO]),
    );
    const rotas = rotasDaOrg("rede");
    expect((await rotas.espacos(pedido())).status).toBe(502);
    fora = false;
    expect((await rotas.espacos(pedido())).status).toBe(200);
    await rotas.espacos(pedido());
    expect(decidim).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(60_001);
    await rotas.espacos(pedido());
    expect(decidim).toHaveBeenCalledTimes(3);
  });

  test("pedido de outro site é recusado sem consultar o Decidim", async () => {
    const decidim = decidimFalso(() => comDados([]));
    const r = await rotasDaOrg("rede").espacos(
      pedido({ "sec-fetch-site": "cross-site" }),
    );
    expect(r.status).toBe(403);
    expect(decidim).not.toHaveBeenCalled();
  });
});
