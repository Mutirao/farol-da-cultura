import { describe, expect, it, vi } from "vitest";
import {
  buscarComPolitica,
  type politicaPadrao,
  validarUrlAutorizada,
} from "../src/http.ts";

const URL_OK = "https://exemplo-fonte.invalid/eventos/fortaleza-ce";

function responder(
  status: number,
  opcoes: { corpo?: string; cabecalhos?: Record<string, string> } = {},
) {
  const init: ResponseInit = opcoes.cabecalhos
    ? { status, headers: opcoes.cabecalhos }
    : { status };
  return vi.fn<typeof fetch>(
    async () => new Response(opcoes.corpo ?? "", init),
  );
}

/** Política de teste: sem espera real entre tentativas, jitter fixo. */
function politicaDeTeste(sobrepor: Parameters<typeof politicaPadrao>[0] = {}) {
  return {
    dormir: vi.fn(async (_ms: number) => {}),
    jitter: () => 0,
    ...sobrepor,
  };
}

describe("validarUrlAutorizada", () => {
  it("aceita URL https pública", () => {
    const resultado = validarUrlAutorizada(URL_OK);
    expect(resultado.ok).toBe(true);
  });

  it("recusa http, credenciais na URL e host local", () => {
    expect(validarUrlAutorizada("http://exemplo-fonte.invalid")).toEqual({
      ok: false,
      motivo: "protocolo_nao_https",
    });
    expect(
      validarUrlAutorizada("https://usuario:senha@exemplo-fonte.invalid"),
    ).toEqual({ ok: false, motivo: "credenciais_na_url" });
    expect(validarUrlAutorizada("https://127.0.0.1/eventos")).toEqual({
      ok: false,
      motivo: "host_local_nao_autorizado",
    });
    expect(validarUrlAutorizada("https://localhost/eventos")).toEqual({
      ok: false,
      motivo: "host_local_nao_autorizado",
    });
  });

  it("recusa URL malformada sem lançar", () => {
    expect(validarUrlAutorizada("não é url")).toEqual({
      ok: false,
      motivo: "url_invalida",
    });
  });
});

describe("buscarComPolitica", () => {
  it("200 → ok com corpo e uma só chamada", async () => {
    const fetch = responder(200, { corpo: "<html>ok</html>" });
    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch }),
    );
    expect(resultado).toEqual({
      tipo: "ok",
      codigoHttp: 200,
      corpo: "<html>ok</html>",
      urlFinal: URL_OK,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [, init] = fetch.mock.calls[0] ?? [];
    expect(init?.redirect).toBe("manual");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("não chama fetch para URL não autorizada", async () => {
    const fetch = responder(200, {});
    const resultado = await buscarComPolitica(
      "http://exemplo-fonte.invalid",
      politicaDeTeste({ fetch }),
    );
    expect(resultado).toEqual({
      tipo: "falha",
      motivo: "protocolo_nao_https",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("429 com Retry-After em segundos → limite_de_taxa, sem retry", async () => {
    const fetch = responder(429, { cabecalhos: { "retry-after": "120" } });
    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch }),
    );
    expect(resultado).toEqual({
      tipo: "limite_de_taxa",
      retryAfterMs: 120_000,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("429 com Retry-After em data HTTP → convertido para ms", async () => {
    const futuro = new Date(Date.now() + 60_000).toUTCString();
    const fetch = responder(429, { cabecalhos: { "retry-after": futuro } });
    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch }),
    );
    expect(resultado.tipo).toBe("limite_de_taxa");
    if (resultado.tipo === "limite_de_taxa") {
      expect(resultado.retryAfterMs).not.toBeNull();
      expect(resultado.retryAfterMs ?? 0).toBeGreaterThan(50_000);
      expect(resultado.retryAfterMs ?? 0).toBeLessThanOrEqual(60_000);
    }
  });

  it("429 sem Retry-After → limite_de_taxa com retryAfterMs nulo", async () => {
    const fetch = responder(429, {});
    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch }),
    );
    expect(resultado).toEqual({ tipo: "limite_de_taxa", retryAfterMs: null });
  });

  it("403 → bloqueado, sem retry", async () => {
    const fetch = responder(403, {});
    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch }),
    );
    expect(resultado).toEqual({
      tipo: "bloqueado",
      motivo: "403_recusado",
      codigoHttp: 403,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("redirecionamento (3xx) → bloqueado, nunca seguido", async () => {
    const fetch = responder(302, {
      cabecalhos: { location: "https://exemplo-fonte.invalid/novo" },
    });
    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch }),
    );
    expect(resultado).toEqual({
      tipo: "bloqueado",
      motivo: "redirecionamento_nao_seguido",
      codigoHttp: 302,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("503 e depois 200 → retry elegível vence, com backoff", async () => {
    const fetchMock = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValueOnce(new Response("recuperado", { status: 200 }));
    const dormir = vi.fn(async (_ms: number) => {});
    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch: fetchMock, dormir }),
    );
    expect(resultado).toEqual({
      tipo: "ok",
      codigoHttp: 200,
      corpo: "recuperado",
      urlFinal: URL_OK,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(dormir).toHaveBeenCalledTimes(1);
    expect(dormir.mock.calls[0]?.[0]).toBe(500); // backoffMs + jitter(0)*backoffMs
  });

  it("falha transitória esgota as tentativas sem virar sucesso", async () => {
    const fetch = responder(503, {});
    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch }),
    );
    expect(resultado).toEqual({ tipo: "falha_transitoria", motivo: "503" });
    expect(fetch).toHaveBeenCalledTimes(2); // maxTentativas padrão = 2
  });

  it("tempo esgotado conta como falha transitória, com 1 retry", async () => {
    const erroDeTimeout = Object.assign(new Error("aborted"), {
      name: "TimeoutError",
    });
    const fetchMock = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(erroDeTimeout)
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch: fetchMock }),
    );
    expect(resultado.tipo).toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("respeita maxTentativas=1: sem retry mesmo em falha transitória", async () => {
    const fetch = responder(503, {});
    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch, maxTentativas: 1 }),
    );
    expect(resultado).toEqual({ tipo: "falha_transitoria", motivo: "503" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("timeout ao ler o corpo vira falha transitória e retenta, sem lançar", async () => {
    const erroDeTimeout = Object.assign(new Error("aborted"), {
      name: "TimeoutError",
    });
    const fetchMock = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        url: URL_OK,
        headers: new Headers(),
        body: null,
        text: async () => {
          throw erroDeTimeout;
        },
      } as unknown as Response)
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch: fetchMock }),
    );
    expect(resultado.tipo).toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("corpo acima de maxBytes é recusado sem retry", async () => {
    const fetch = responder(200, { corpo: "a".repeat(200) });
    const resultado = await buscarComPolitica(
      URL_OK,
      politicaDeTeste({ fetch, maxBytes: 50 }),
    );
    expect(resultado).toEqual({
      tipo: "falha",
      motivo: "corpo_excede_limite",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
