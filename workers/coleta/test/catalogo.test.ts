import { describe, expect, it, vi } from "vitest";
import { lerCatalogo } from "../src/catalogo.ts";

const linha = {
  slug: "rede-das-artes",
  nome: "Rede das Artes (Funarte)",
  base: "mapas-minc",
  site_url: "https://rededasartes.cultura.gov.br",
  api_url: "https://rededasartes.cultura.gov.br",
  fuso: "America/Sao_Paulo",
  subsite_id: 102,
  cobertura_integral: true,
  ativa: false,
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status });

describe("lerCatalogo", () => {
  it("lê o catálogo com a chave de servidor, sem seguir redirecionamento", async () => {
    const buscar = vi.fn().mockResolvedValue(resposta([linha]));
    expect(
      await lerCatalogo("https://x.supabase.co", "chave", { buscar }),
    ).toEqual([linha]);
    const [url, opcoes] = buscar.mock.calls[0] ?? [];
    expect(url.pathname).toBe("/rest/v1/instancias_oficiais");
    expect(url.searchParams.get("select")).toContain("api_url");
    expect(url.searchParams.has("slug")).toBe(false);
    expect(opcoes).toMatchObject({
      redirect: "error",
      headers: { apikey: "chave", authorization: "Bearer chave" },
    });
  });

  it("filtra por slug", async () => {
    const buscar = vi.fn().mockResolvedValue(resposta([linha]));
    await lerCatalogo("https://x.supabase.co", "chave", {
      slug: "rede-das-artes",
      buscar,
    });
    expect(buscar.mock.calls[0]?.[0].searchParams.get("slug")).toBe(
      "eq.rede-das-artes",
    );
  });

  it.each(["", "Maiúscula", "a b", "x,y", "a".repeat(80), "ok&slug=eq.outro"])(
    "recusa o slug %j antes de qualquer requisição",
    async (slug) => {
      const buscar = vi.fn();
      await expect(
        lerCatalogo("https://x.supabase.co", "chave", { slug, buscar }),
      ).rejects.toThrow("slug de instância inválido");
      expect(buscar).not.toHaveBeenCalled();
    },
  );

  it("lança em status de erro e em formato inesperado", async () => {
    await expect(
      lerCatalogo("https://x.supabase.co", "chave", {
        buscar: vi.fn().mockResolvedValue(resposta({}, 401)),
      }),
    ).rejects.toThrow("instancias_oficiais respondeu 401");
    await expect(
      lerCatalogo("https://x.supabase.co", "chave", {
        buscar: vi.fn().mockResolvedValue(resposta([{ slug: "x" }])),
      }),
    ).rejects.toThrow();
  });
});
