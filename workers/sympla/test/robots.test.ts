import { describe, expect, it, vi } from "vitest";
import { robotsPermite, verificarRobots } from "../src/robots.ts";

describe("robotsPermite", () => {
  it("sem bloco coringa, nada foi declarado → permitido", () => {
    expect(
      robotsPermite("User-agent: Googlebot\nDisallow: /privado\n", "/eventos"),
    ).toBe(true);
  });

  it("bloco coringa sem disallow do caminho → permitido", () => {
    const corpo = "User-agent: *\nDisallow: /honeytrap-canary/\n";
    expect(robotsPermite(corpo, "/eventos/fortaleza-ce")).toBe(true);
  });

  it("caminho sob um disallow do bloco coringa → bloqueado", () => {
    const corpo = "User-agent: *\nDisallow: /honeytrap-canary/\n";
    expect(robotsPermite(corpo, "/honeytrap-canary/x")).toBe(false);
  });

  it("ignora comentários e linhas vazias", () => {
    const corpo =
      "# comentário\n\nUser-agent: *\n\nDisallow: /admin # interno\n";
    expect(robotsPermite(corpo, "/admin/painel")).toBe(false);
    expect(robotsPermite(corpo, "/eventos")).toBe(true);
  });

  it("respeita grupo com múltiplos User-agent", () => {
    const corpo = "User-agent: *\nUser-agent: Googlebot\nDisallow: /eventos\n";
    expect(robotsPermite(corpo, "/eventos/fortaleza-ce")).toBe(false);
  });

  it("respeita bloqueio específico ao FarolDaCulturaBot mesmo quando * permite", () => {
    const corpo =
      "User-agent: FarolDaCulturaBot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin\n";
    expect(robotsPermite(corpo, "/eventos/fortaleza-ce")).toBe(false);
  });
});

describe("verificarRobots", () => {
  it("5xx vira indisponível, nunca permitido", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () => new Response("", { status: 503 }),
    );
    const resultado = await verificarRobots(
      new URL("https://exemplo-fonte.invalid/eventos/fortaleza-ce"),
      { fetch: fetchMock, maxTentativas: 1 },
    );
    expect(resultado.status).toBe("indisponivel");
  });

  it("404 (sem arquivo) vira permitido", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () => new Response("", { status: 404 }),
    );
    const resultado = await verificarRobots(
      new URL("https://exemplo-fonte.invalid/eventos/fortaleza-ce"),
      { fetch: fetchMock },
    );
    expect(resultado.status).toBe("permitido");
  });

  it("200 com disallow do caminho pedido vira bloqueado", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response("User-agent: *\nDisallow: /eventos\n", { status: 200 }),
    );
    const resultado = await verificarRobots(
      new URL("https://exemplo-fonte.invalid/eventos/fortaleza-ce"),
      { fetch: fetchMock },
    );
    expect(resultado).toEqual({
      status: "bloqueado",
      prefixo: "/eventos/fortaleza-ce",
    });
  });

  it("200 sem disallow do caminho vira permitido e expõe verificador para outras URLs", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(
          "User-agent: *\nDisallow: /honeytrap-canary/\nDisallow: /evento/\n",
          {
            status: 200,
          },
        ),
    );
    const resultado = await verificarRobots(
      new URL("https://exemplo-fonte.invalid/eventos/fortaleza-ce"),
      { fetch: fetchMock },
    );
    expect(resultado.status).toBe("permitido");
    if (resultado.status === "permitido") {
      expect(
        resultado.permite(
          new URL("https://exemplo-fonte.invalid/eventos/fortaleza-ce?page=2"),
        ),
      ).toBe(true);
      expect(
        resultado.permite(
          new URL("https://exemplo-fonte.invalid/evento/show/1"),
        ),
      ).toBe(false);
      expect(
        resultado.permite(new URL("https://outro-host.invalid/eventos")),
      ).toBe(false);
    }
  });
});
