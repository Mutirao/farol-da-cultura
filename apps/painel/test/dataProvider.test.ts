import { afterEach, describe, expect, it, vi } from "vitest";
import { criarDataProvider } from "../src/dataProvider";

const cliente = {
  // O httpClient do ra-supabase lê a sessão só para montar o cabeçalho.
  auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
  },
  from: () => {
    throw new Error("não deveria usar from no dataProvider");
  },
} as never;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("criarDataProvider", () => {
  it("a busca por título sai com curingas do ra-supabase (substring, não igualdade)", async () => {
    const pedidos: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request) => {
      pedidos.push(String(input));
      return new Response("[]", {
        status: 200,
        headers: { "content-range": "*/0" },
      });
    });
    const provider = criarDataProvider("https://x.supabase.co", cliente);
    await provider.getList("events", {
      filter: { "title@ilike": "farol" },
      pagination: { page: 1, perPage: 25 },
      sort: { field: "starts_at", order: "ASC" },
    });
    const url = new URL(pedidos[0] ?? "");
    // O ra-supabase já envolve o valor com curingas (ilike.*farol* = substring):
    // guarda contra "corrigir" para igualdade exata no futuro.
    expect(url.searchParams.get("title")).toBe("ilike.*farol*");
  });
});
