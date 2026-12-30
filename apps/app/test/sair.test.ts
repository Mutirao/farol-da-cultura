// O botão Sair do app da organização (src/org/sessao.tsx): só dá a pessoa por saída quando o
// servidor confirmou. Aí apaga o que o app guardou na aba (a conversa do Converse fica no
// sessionStorage) e volta ao Início.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let guardado: Map<string, string>;
let idas: { para: string; guardadoNaHora: number }[];

beforeEach(() => {
  vi.stubEnv("EXPO_PUBLIC_ORG", "rede");
  vi.resetModules();
  guardado = new Map([["converse-session/conversa", "mensagens da sala"]]);
  idas = [];
  vi.stubGlobal("sessionStorage", { clear: () => guardado.clear() });
  vi.stubGlobal("location", {
    assign: (para: string) =>
      idas.push({ para, guardadoNaHora: guardado.size }),
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function sairCom(responder: () => Promise<Response> | Response) {
  const buscar = vi.fn(async (_url: string, _opcoes: RequestInit) =>
    responder(),
  );
  vi.stubGlobal("fetch", buscar);
  const { sair } = await import("../src/org/sessao");
  return { buscar, saida: sair() };
}

describe("sair", () => {
  it.each([
    [
      "o 303 do servidor",
      () => new Response(null, { status: 303, headers: { location: "/app/" } }),
    ],
    [
      // É como o navegador entrega um redirecionamento pedido com `redirect: "manual"`.
      "o redirecionamento opaco do navegador",
      () => ({ type: "opaqueredirect", status: 0, ok: false }) as Response,
    ],
  ])(
    "com %s: apaga o sessionStorage e só então volta ao Início",
    async (_, responder) => {
      const { buscar, saida } = await sairCom(responder);
      await saida;
      expect(buscar).toHaveBeenCalledExactlyOnceWith("/app/logout", {
        method: "POST",
        credentials: "same-origin",
        redirect: "manual",
      });
      expect(idas).toEqual([{ para: "/app/", guardadoNaHora: 0 }]);
    },
  );

  it.each([
    ["403 (origem recusada)", () => new Response("{}", { status: 403 })],
    ["500 (o servidor não registrou)", () => new Response("", { status: 500 })],
    ["200 (não é a resposta do logout)", () => new Response("<html>")],
    ["rede fora", () => Promise.reject(new TypeError("fetch failed"))],
  ] satisfies [string, () => Promise<Response> | Response][])(
    "com %s: falha, sem apagar nada e sem sair da tela",
    async (_, responder) => {
      const { saida } = await sairCom(responder);
      await expect(saida).rejects.toThrow();
      expect(guardado.size).toBe(1);
      expect(idas).toEqual([]);
    },
  );
});
