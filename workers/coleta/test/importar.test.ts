import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const INSTANCIA = {
  slug: "mapas-tec-br",
  nome: "Mapas de teste",
  base: "mapas-tec-br",
  site_url: "https://mapas.tec.br",
  api_url: "https://mapas.tec.br/api",
  fuso: "America/Fortaleza",
  subsite_id: null,
  cobertura_integral: true,
  ativa: true,
};

/** Supabase falso e uma fonte que recusa o cliente com 403. */
const buscar = async (entrada: string | URL | Request) => {
  const url = new URL(entrada instanceof Request ? entrada.url : entrada);
  if (url.pathname.endsWith("/instancias_oficiais"))
    return Response.json([INSTANCIA]);
  if (url.pathname.endsWith("/versao_agenda")) return Response.json(0);
  if (url.host === "mapas.tec.br") return new Response("", { status: 403 });
  throw new Error(`chamada inesperada: ${url.pathname}`);
};

describe("importar com a fonte respondendo 403", () => {
  const argv = process.argv;
  let saida: string[];

  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("fetch", buscar);
    vi.stubEnv("SUPABASE_URL", "http://supabase.test");
    vi.stubEnv("SUPABASE_SECRET_KEY", "chave-de-teste");
    vi.stubEnv("MAPA_CULTURAL_BASE", undefined);
    process.argv = ["node", "importar.ts", INSTANCIA.slug];
    saida = [];
    vi.spyOn(console, "log").mockImplementation((linha) => {
      saida.push(String(linha));
    });
    vi.spyOn(process, "exit").mockImplementation((codigo) => {
      throw new Error(`exit ${codigo}`);
    });
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("por padrão sai 0 e registra a fonte como ignorada", async () => {
    vi.stubEnv("FALHAR_COM_403", undefined);
    await expect(import("../src/importar.ts")).rejects.toThrow("exit 0");
    expect(saida.join()).toContain('"ignorada"');
  });

  it("com FALHAR_COM_403=true falha, sem registrar como ignorada", async () => {
    vi.stubEnv("FALHAR_COM_403", "true");
    await expect(import("../src/importar.ts")).rejects.toThrow("403");
    expect(process.exit).not.toHaveBeenCalled();
    expect(saida).toEqual([]);
  });
});
