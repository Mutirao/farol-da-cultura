import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { lerAgenda } from "../src/org/agenda";
import { rotasDaOrg } from "../src/servidor/rotas";

const FAROL = "https://farol.exemplo.org";
const CHAVE = "chave-publica-de-teste";
const RPC_EVENTOS = `${FAROL}/rest/v1/rpc/agenda_eventos_jsonld`;
const RPC_ESPACOS = `${FAROL}/rest/v1/rpc/agenda_espacos_jsonld`;
const AGORA = Date.now();
const emDias = (dias: number) =>
  new Date(AGORA + dias * 86_400_000).toISOString();

const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json" },
  });

const evento = (
  id: string,
  nome: string,
  datas: { inicio: string; espaco?: string }[],
) => ({
  "@id": id,
  name: nome,
  subEvent: datas.map((d) => ({
    startDate: d.inicio,
    location: d.espaco ? { "@id": d.espaco } : undefined,
  })),
});

/** As telas falam com a rota como o navegador: mesma origem. */
const pedido = (cabecalhos: Record<string, string> = {}) =>
  new Request("http://localhost:4321/api/agenda", {
    headers: { "sec-fetch-site": "same-origin", ...cabecalhos },
  });

type CorpoRpc = { p_org: string; p_apos: number; p_limite: number };
type Chamada = {
  url: string;
  rpc: "eventos" | "espacos";
  corpo: CorpoRpc;
  headers: Headers;
  init: RequestInit | undefined;
};

/** Servidor falso do Farol: responde as duas RPCs do contrato JSON-LD v1.1. */
function farolFalso(
  opcoes: {
    eventos?: unknown;
    espacos?: unknown;
    responder?: (chamada: Chamada) => Response | undefined;
  } = {},
) {
  const chamadas: Chamada[] = [];
  const falso = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const texto = String(url);
    const rpc = texto.endsWith("agenda_eventos_jsonld") ? "eventos" : "espacos";
    const corpo = JSON.parse(String(init?.body ?? "{}")) as CorpoRpc;
    const chamada: Chamada = {
      url: texto,
      rpc,
      corpo,
      headers: new Headers(init?.headers),
      init,
    };
    chamadas.push(chamada);
    const propria = opcoes.responder?.(chamada);
    if (propria) return propria;
    const dados = rpc === "eventos" ? opcoes.eventos : opcoes.espacos;
    return resposta(dados ?? { "@graph": [] });
  });
  vi.stubGlobal("fetch", falso);
  return { falso, chamadas };
}

/** A rota com o Farol de mentira atrás; as variáveis apontam para ele. */
function comFarol(
  opcoes: Parameters<typeof farolFalso>[0] = {},
  rotas = rotasDaOrg("rede"),
) {
  vi.stubEnv("APP_FAROL_SUPABASE_URL", `${FAROL}/`);
  vi.stubEnv("APP_FAROL_SUPABASE_CHAVE", CHAVE);
  vi.stubEnv("APP_FAROL_URL", FAROL);
  return { ...farolFalso(opcoes), rotas };
}

beforeEach(() => {
  vi.stubEnv("APP_FAROL_SUPABASE_URL", `${FAROL}/`);
  vi.stubEnv("APP_FAROL_SUPABASE_CHAVE", CHAVE);
  vi.stubEnv("APP_FAROL_URL", FAROL);
  vi.stubEnv("APP_FAROL_ORG", "");
  vi.stubEnv("APP_AGENDA_LIMITE", "");
  vi.stubEnv("EXPO_PUBLIC_ORG", "");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.resetModules();
});

describe("Agenda do Farol no Início", () => {
  test("lista os próximos eventos em ordem cronológica, com lugar e link do Farol", async () => {
    const { rotas } = comFarol({
      eventos: {
        "@graph": [
          evento("evento/2", "Segundo", [
            { inicio: emDias(2), espaco: "espaco/1" },
          ]),
          evento("evento/1", "Evento passado", [{ inicio: emDias(-2) }]),
          evento("evento/3", "Primeiro", [
            { inicio: emDias(-1) },
            { inicio: emDias(1), espaco: "espaco/2" },
          ]),
          evento("evento/4", "Terceiro", [{ inicio: emDias(3) }]),
        ],
      },
      espacos: {
        "@graph": [
          { "@id": "espaco/1", name: "Casa da Cultura" },
          { "@id": "espaco/2", name: "Praça" },
        ],
      },
    });
    const r = await rotas.agenda(pedido());
    expect(r.status).toBe(200);
    const corpo = (await r.json()) as {
      eventos: {
        id: string;
        nome: string;
        inicio: string;
        lugar?: string;
        url: string;
      }[];
      farol: string;
    };
    expect(corpo.farol).toBe(`${FAROL}/`);
    expect(corpo.eventos.map((e) => e.id)).toEqual([
      "evento/3",
      "evento/2",
      "evento/4",
    ]);
    expect(corpo.eventos[0]).toEqual({
      id: "evento/3",
      nome: "Primeiro",
      inicio: emDias(1),
      lugar: "Praça",
      url: `${FAROL}/evento/3`,
    });
    expect(corpo.eventos[1]?.lugar).toBe("Casa da Cultura");
    expect(corpo.eventos[2]?.lugar).toBeUndefined();
  });

  test("sem APP_FAROL_URL, os links e a base são os de farol.app.br", async () => {
    const { rotas } = comFarol({
      eventos: {
        "@graph": [evento("evento/7", "No Farol", [{ inicio: emDias(1) }])],
      },
    });
    vi.stubEnv("APP_FAROL_URL", "");
    const r = await rotas.agenda(pedido());
    const corpo = (await r.json()) as {
      eventos: { url: string }[];
      farol: string;
    };
    expect(corpo.farol).toBe("https://farol.app.br/");
    expect(corpo.eventos[0]?.url).toBe("https://farol.app.br/evento/7");
  });

  test("consulta as duas RPCs com p_org do contrato, só com a chave publicável, sem cookie nem token", async () => {
    const { rotas, chamadas } = comFarol({
      eventos: {
        "@graph": [evento("evento/1", "Um", [{ inicio: emDias(1) }])],
      },
    });
    const r = await rotas.agenda(
      pedido({ cookie: "rede_sessao=segredo", authorization: "Bearer x" }),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(chamadas.map((c) => c.url).sort()).toEqual(
      [RPC_ESPACOS, RPC_EVENTOS].sort(),
    );
    for (const c of chamadas) {
      expect(c.init?.method).toBe("POST");
      expect([...c.headers.keys()].sort()).toEqual([
        "accept",
        "apikey",
        "content-type",
      ]);
      expect(c.headers.get("apikey")).toBe(CHAVE);
      expect(c.corpo).toEqual({ p_org: "rede", p_apos: 0, p_limite: 500 });
    }
  });

  test("p_org vem do contrato da organização: nunca de EXPO_PUBLIC_ORG; APP_FAROL_ORG troca o recorte", async () => {
    vi.stubEnv("EXPO_PUBLIC_ORG", "farol");
    const { rotas, chamadas } = comFarol();
    expect((await rotas.agenda(pedido())).status).toBe(200);
    expect(chamadas.map((c) => c.corpo.p_org)).toEqual(["rede", "rede"]);

    vi.stubEnv("APP_FAROL_ORG", "outra-org");
    expect((await rotas.agenda(pedido())).status).toBe(200);
    expect(chamadas.slice(2).map((c) => c.corpo.p_org)).toEqual([
      "outra-org",
      "outra-org",
    ]);
  });

  test("segue a paginação do contrato (farol:proximo) até a última página", async () => {
    const paginas: Record<number, unknown> = {
      0: {
        "@graph": [evento("evento/1", "Um", [{ inicio: emDias(1) }])],
        "farol:proximo": 1,
      },
      1: {
        "@graph": [evento("evento/2", "Dois", [{ inicio: emDias(2) }])],
      },
    };
    const { rotas, chamadas } = comFarol({
      responder: (c) => {
        if (c.rpc === "eventos") return resposta(paginas[c.corpo.p_apos]);
        return resposta({ "@graph": [] });
      },
    });
    const r = await rotas.agenda(pedido());
    const corpo = (await r.json()) as { eventos: { id: string }[] };
    expect(corpo.eventos.map((e) => e.id)).toEqual(["evento/1", "evento/2"]);
    const eventos = chamadas.filter((c) => c.rpc === "eventos");
    expect(eventos.map((c) => c.corpo.p_apos)).toEqual([0, 1]);
  });

  test("lista no máximo 5 eventos, ou o limite de APP_AGENDA_LIMITE", async () => {
    const eventos = Array.from({ length: 7 }, (_, i) =>
      evento(`evento/${i}`, `Evento ${i}`, [{ inicio: emDias(i + 1) }]),
    );
    const { rotas } = comFarol({ eventos: { "@graph": eventos } });
    const primeiro = (await (await rotas.agenda(pedido())).json()) as {
      eventos: { id: string }[];
    };
    expect(primeiro.eventos).toHaveLength(5);

    vi.stubEnv("APP_AGENDA_LIMITE", "2");
    const segundo = (await (await rotas.agenda(pedido())).json()) as {
      eventos: { id: string }[];
    };
    expect(segundo.eventos.map((e) => e.id)).toEqual(["evento/0", "evento/1"]);
  });

  test.each([
    [
      "HTTP 400 (organização inexistente)",
      () => resposta({ code: "22023", message: "organização" }, 400),
    ],
    ["HTTP 503", () => resposta({}, 503)],
    ["corpo que não é JSON", () => new Response("<html>")],
    ["rede fora do ar", () => Promise.reject(new TypeError("fetch failed"))],
  ])("Farol com %s vira 502 com o endereço do Farol", async (_, falha) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(falha));
    const r = await rotasDaOrg("rede").agenda(pedido());
    expect(r.status).toBe(502);
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(await r.json()).toEqual({ farol: `${FAROL}/` });
    expect(
      await lerAgenda(() =>
        Promise.resolve(resposta({ farol: `${FAROL}/` }, 502)),
      ),
    ).toEqual({ estado: "erro", farol: `${FAROL}/` });
  });

  test("guarda a agenda por 300 s", async () => {
    vi.useFakeTimers();
    const { rotas, falso } = comFarol({
      eventos: {
        "@graph": [evento("evento/1", "Um", [{ inicio: emDias(1) }])],
      },
    });
    expect((await rotas.agenda(pedido())).status).toBe(200);
    expect((await rotas.agenda(pedido())).status).toBe(200);
    expect(falso).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(300_001);
    expect((await rotas.agenda(pedido())).status).toBe(200);
    expect(falso).toHaveBeenCalledTimes(4);
  });

  test("não guarda erro no cache: o pedido seguinte tenta de novo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let fora = true;
    const { rotas, falso } = comFarol({
      responder: () =>
        fora ? resposta({ code: "22023", message: "fora" }, 400) : undefined,
      eventos: {
        "@graph": [evento("evento/1", "Um", [{ inicio: emDias(1) }])],
      },
    });
    expect((await rotas.agenda(pedido())).status).toBe(502);
    fora = false;
    expect((await rotas.agenda(pedido())).status).toBe(200);
    expect((await rotas.agenda(pedido())).status).toBe(200);
    expect(falso).toHaveBeenCalledTimes(4);
  });

  test.each([
    ["sem URL", "APP_FAROL_SUPABASE_URL"],
    ["sem chave", "APP_FAROL_SUPABASE_CHAVE"],
  ])("Farol %s: 502 sem chamar a rede", async (_, variavel) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv(variavel, "");
    const { falso } = farolFalso();
    const r = await rotasDaOrg("rede").agenda(pedido());
    expect(r.status).toBe(502);
    expect(falso).not.toHaveBeenCalled();
  });

  test("pedido de outro site é recusado sem consultar o Farol", async () => {
    const { rotas, falso } = comFarol();
    const r = await rotas.agenda(pedido({ "sec-fetch-site": "cross-site" }));
    expect(r.status).toBe(403);
    expect(falso).not.toHaveBeenCalled();
  });
});

describe("lerAgenda (tela Início)", () => {
  test("lê a lista da rota do app no mesmo domínio", async () => {
    vi.stubEnv("EXPO_PUBLIC_ORG", "rede");
    vi.stubEnv("EXPO_PUBLIC_SUPERFICIE", "app");
    vi.resetModules();
    const { lerAgenda: lerDaRede } = await import("../src/org/agenda");
    const falso = vi.fn(async (_url: string | URL, _init?: RequestInit) =>
      resposta({
        eventos: [
          {
            id: "evento/1",
            nome: "Um",
            inicio: emDias(1),
            lugar: "Casa",
            url: `${FAROL}/evento/1`,
          },
        ],
        farol: `${FAROL}/`,
      }),
    );
    vi.stubGlobal("fetch", falso);
    const lida = await lerDaRede();
    expect(lida).toEqual({
      estado: "pronto",
      eventos: [
        {
          id: "evento/1",
          nome: "Um",
          inicio: emDias(1),
          lugar: "Casa",
          url: `${FAROL}/evento/1`,
        },
      ],
      farol: `${FAROL}/`,
    });
    const [url, opcoes] = falso.mock.calls[0] ?? [];
    expect(String(url)).toBe("/app/api/agenda");
    expect(opcoes?.credentials).toBe("same-origin");
  });

  test("Farol indisponível ou sem servidor: estado de erro, sem lançar", async () => {
    expect(
      await lerAgenda(() =>
        Promise.resolve(resposta({ farol: `${FAROL}/` }, 502)),
      ),
    ).toEqual({ estado: "erro", farol: `${FAROL}/` });
    expect(
      await lerAgenda(() => Promise.reject(new TypeError("offline"))),
    ).toEqual({ estado: "erro", farol: null });
    expect(
      await lerAgenda(() => Promise.resolve(resposta({ eventos: "x" }))),
    ).toEqual({ estado: "erro", farol: null });
  });
});
