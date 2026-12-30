import { afterEach, describe, expect, it, vi } from "vitest";
import { lerTerritorio } from "../src/org/territorio";
import { rotasDaOrg } from "../src/servidor/rotas";
import { organizacoesDoRecorte } from "../src/servidor/territorio";

vi.mock("expo-localization", () => ({
  getLocales: () => [{ languageTag: "pt-BR" }],
}));

const RECORTE = { subsite: 2, tipos: [2] };

const agente = (
  id: number,
  subsite: number | null,
  tipo: number,
  resto = {},
) => ({
  "@entityType": "agent",
  id,
  name: `Agente ${id}`,
  type: { id: tipo, name: tipo === 2 ? "Coletivo" : "Individual" },
  subsite,
  shortDescription: null,
  location: { latitude: "0", longitude: "0" },
  En_Municipio: null,
  En_Estado: null,
  singleUrl: `https://mapas.tec.br/agente/${id}/`,
  ...resto,
});

/** Uma API que ignora o filtro e devolve tudo: o recorte tem de valer mesmo assim. */
const TUDO = [
  agente(1, 2, 2, {
    shortDescription: "Núcleo do Cariri",
    location: { latitude: "-7.2", longitude: "-39.3" },
    En_Municipio: "Crato",
    En_Estado: "CE",
  }),
  agente(2, null, 2),
  agente(3, 1, 2),
  agente(4, 2, 1),
  agente(5, 2, 2, { singleUrl: "javascript:alert(1)" }),
];

const api = (corpo: unknown, status = 200) =>
  vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    Response.json(corpo, { status }),
  );

const pedido = (cabecalhos: Record<string, string> = {}) =>
  new Request("http://localhost:4321/api/territorio", {
    headers: { "sec-fetch-site": "same-origin", ...cabecalhos },
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("organizações do recorte", () => {
  it("o filtro vai na consulta e quem está fora do recorte não aparece", async () => {
    const buscar = api(TUDO);
    vi.stubGlobal("fetch", buscar);
    const lista = await organizacoesDoRecorte("http://mapas.falso", RECORTE);
    expect(lista).toEqual([
      {
        id: 1,
        nome: "Agente 1",
        descricao: "Núcleo do Cariri",
        cidade: "Crato, CE",
        latitude: -7.2,
        longitude: -39.3,
        url: "https://mapas.tec.br/agente/1/",
      },
      { id: 5, nome: "Agente 5" },
    ]);
    const url = new URL(String(buscar.mock.calls[0]?.[0]));
    expect(url.pathname).toBe("/api/agent/find");
    expect(url.searchParams.get("_subsiteId")).toBe("EQ(2)");
    expect(url.searchParams.get("type")).toBe("IN(2)");
    expect(url.searchParams.get("@select")).toContain("subsite");
    expect(buscar.mock.calls[0]?.[1]?.headers).toEqual({
      accept: "application/json",
    });
  });

  it("lê todas as páginas", async () => {
    const cheia = Array.from({ length: 200 }, (_, i) => agente(i + 1, 2, 2));
    const buscar = vi.fn(async (url: string | URL | Request) =>
      Response.json(
        new URL(String(url)).searchParams.get("@page") === "1"
          ? cheia
          : [agente(201, 2, 2)],
      ),
    );
    vi.stubGlobal("fetch", buscar);
    expect(await organizacoesDoRecorte("http://m", RECORTE)).toHaveLength(201);
  });
});

describe("GET /api/territorio", () => {
  it("usa o recorte do contrato da Rede, sem sessão, e guarda só resposta boa", async () => {
    vi.stubEnv("APP_MAPAS_URL", "http://mapas.falso");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const rotas = rotasDaOrg("rede");

    vi.stubGlobal("fetch", api({}, 503));
    expect((await rotas.territorio(pedido())).status).toBe(502);
    vi.stubGlobal("fetch", api({ html: "não é a lista" }));
    expect((await rotas.territorio(pedido())).status).toBe(502);

    const boa = api(TUDO);
    vi.stubGlobal("fetch", boa);
    for (let i = 0; i < 2; i++) {
      const r = await rotas.territorio(pedido({ cookie: "rede_sessao=x" }));
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(r.headers.get("set-cookie")).toBeNull();
      const { organizacoes } = (await r.json()) as {
        organizacoes: { id: number }[];
      };
      expect(organizacoes.map((o) => o.id)).toEqual([1, 5]);
    }
    expect(boa).toHaveBeenCalledTimes(1);
  });

  it("outro site recebe 403 sem consultar o Mapas", async () => {
    const buscar = api(TUDO);
    vi.stubGlobal("fetch", buscar);
    const r = await rotasDaOrg("rede").territorio(
      pedido({ "sec-fetch-site": "cross-site" }),
    );
    expect(r.status).toBe(403);
    expect(buscar).not.toHaveBeenCalled();
  });

  it("organização sem recorte no Mapas não consulta nada", async () => {
    const buscar = api(TUDO);
    vi.stubGlobal("fetch", buscar);
    const r = await rotasDaOrg("farol").territorio(pedido());
    expect(await r.json()).toEqual({ organizacoes: [] });
    expect(buscar).not.toHaveBeenCalled();
  });
});

describe("leitura da tela", () => {
  it("pede a rota do app e não lança", async () => {
    const buscar = vi.fn(async (_u: string, _o: RequestInit) =>
      Response.json({ organizacoes: [{ id: 1, nome: "A" }] }),
    );
    expect(await lerTerritorio(buscar)).toEqual({
      estado: "pronto",
      organizacoes: [{ id: 1, nome: "A" }],
    });
    expect(buscar.mock.calls[0]?.[0]).toMatch(/\/api\/territorio$/);
    expect(
      await lerTerritorio(async () => new Response("", { status: 502 })),
    ).toEqual({ estado: "erro" });
  });
});
