import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ResultadoBusca } from "../src/http.ts";
import { avaliarRelatorio, rasparListagem } from "../src/raspar.ts";

function fixture(nome: string): string {
  return readFileSync(join(import.meta.dirname, `fixtures/${nome}`), "utf-8");
}

const pagina1 = fixture("sympla-listagem-pagina1.html");
const pagina2 = fixture("sympla-listagem-pagina2.html");
const paginaRepetida = fixture("sympla-listagem-repetida.html");

const URL_PAGINA_1 = "https://www.sympla.com.br/eventos/fortaleza-ce";
const URL_PAGINA_2 = "https://www.sympla.com.br/eventos/fortaleza-ce?page=2";
const URL_UM = "https://www.sympla.com.br/evento/evento-um/9000001";
const URL_DOIS = "https://www.sympla.com.br/evento/evento-dois/9000002";
const URL_TRES = "https://www.sympla.com.br/evento/evento-tres/9000003";

/** Página de detalhe sintética mínima, com a mesma forma do piloto S0.3. */
function detalheMinimo(id: number, nome: string): string {
  return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: {
      pageProps: {
        hydrationData: { eventHydration: { event: { id, name: nome } } },
      },
    },
  })}</script>`;
}

function ok(corpo: string, urlFinal: string): ResultadoBusca {
  return { tipo: "ok", codigoHttp: 200, corpo, urlFinal };
}

/** Simula `buscar`: cada URL do teste precisa de uma resposta registrada. */
function buscarStub(respostas: Record<string, ResultadoBusca>) {
  return vi.fn(async (url: string) => {
    const resultado = respostas[url];
    if (!resultado) throw new Error(`URL inesperada no teste: ${url}`);
    return resultado;
  });
}

const AGORA = new Date("2026-01-01T00:00:00Z");

describe("rasparListagem", () => {
  it("entrada → descoberta → detalhe → eventos, caminho feliz", async () => {
    const buscar = buscarStub({
      [URL_PAGINA_1]: ok(pagina1, URL_PAGINA_1),
      [URL_PAGINA_2]: ok(pagina2, URL_PAGINA_2),
      [URL_UM]: ok(detalheMinimo(9000001, "Evento Um"), URL_UM),
      [URL_DOIS]: ok(detalheMinimo(9000002, "Evento Dois"), URL_DOIS),
      [URL_TRES]: ok(detalheMinimo(9000003, "Evento Três"), URL_TRES),
    });

    const relatorio = await rasparListagem(URL_PAGINA_1, {
      limitePaginas: 20,
      limiteDetalhes: 20,
      agora: AGORA,
      buscar,
    });

    expect(relatorio.descoberta.cobertaCompleta).toBe(true);
    expect(relatorio.descoberta.candidatos).toHaveLength(3);
    expect(relatorio.paradaDescoberta).toBeNull();
    expect(relatorio.detalhesTentados).toBe(3);
    expect(relatorio.eventos.map((e) => e.external_id)).toEqual([
      "9000001",
      "9000002",
      "9000003",
    ]);
    expect(relatorio.eventos.map((e) => e.title)).toEqual([
      "Evento Um",
      "Evento Dois",
      "Evento Três",
    ]);
    // Hidratação mínima não traz data/local: issues de campo são esperadas,
    // nunca de página não interpretável ou duplicado.
    expect(relatorio.issues.every((i) => i.etapa === "campo")).toBe(true);
  });

  it("limiteDetalhes corta candidatos sem buscar os excedentes", async () => {
    const buscar = buscarStub({
      [URL_PAGINA_1]: ok(pagina1, URL_PAGINA_1),
      [URL_PAGINA_2]: ok(pagina2, URL_PAGINA_2),
      [URL_UM]: ok(detalheMinimo(9000001, "Evento Um"), URL_UM),
      // URL_DOIS e URL_TRES de propósito sem resposta: se forem buscadas, o
      // stub lança e o teste falha.
    });

    const relatorio = await rasparListagem(URL_PAGINA_1, {
      limitePaginas: 20,
      limiteDetalhes: 1,
      agora: AGORA,
      buscar,
    });

    expect(relatorio.detalhesTentados).toBe(1);
    expect(relatorio.eventos).toHaveLength(1);
    expect(relatorio.eventos[0]?.external_id).toBe("9000001");
  });

  it("429 na segunda página: descoberta parcial, motivo preservado e detalhes não são buscados", async () => {
    const buscar = buscarStub({
      [URL_PAGINA_1]: ok(pagina1, URL_PAGINA_1),
      [URL_PAGINA_2]: { tipo: "limite_de_taxa", retryAfterMs: 30_000 },
    });

    const relatorio = await rasparListagem(URL_PAGINA_1, {
      limitePaginas: 20,
      limiteDetalhes: 10,
      agora: AGORA,
      buscar,
    });

    expect(relatorio.descoberta.cobertaCompleta).toBe(false);
    expect(relatorio.descoberta.candidatos).toEqual([URL_UM, URL_DOIS]);
    expect(relatorio.detalhesTentados).toBe(0);
    expect(relatorio.paradaDescoberta).toEqual({
      tipo: "limite_de_taxa",
      retryAfterMs: 30_000,
    });
  });

  it("404 num detalhe vira issue de leitura, sem derrubar o lote", async () => {
    const buscar = buscarStub({
      [URL_PAGINA_1]: ok(pagina1, URL_PAGINA_1),
      [URL_PAGINA_2]: ok(pagina2, URL_PAGINA_2),
      [URL_UM]: { tipo: "bloqueado", motivo: "404", codigoHttp: 404 },
      [URL_DOIS]: ok(detalheMinimo(9000002, "Evento Dois"), URL_DOIS),
      [URL_TRES]: ok(detalheMinimo(9000003, "Evento Três"), URL_TRES),
    });

    const relatorio = await rasparListagem(URL_PAGINA_1, {
      limitePaginas: 20,
      limiteDetalhes: 20,
      agora: AGORA,
      buscar,
    });

    expect(relatorio.detalhesTentados).toBe(3);
    expect(relatorio.paradaDetalhes).toBeNull();
    expect(relatorio.eventos).toHaveLength(2);
    expect(relatorio.issues).toContainEqual({
      origem: URL_UM,
      etapa: "leitura",
      motivo: "detalhe_bloqueado",
    });
  });

  it("403 ou 429 num detalhe interrompe imediatamente sem buscar os demais", async () => {
    for (const resposta of [
      { tipo: "bloqueado", motivo: "403_recusado", codigoHttp: 403 } as const,
      { tipo: "limite_de_taxa", retryAfterMs: 60_000 } as const,
    ]) {
      const buscar = buscarStub({
        [URL_PAGINA_1]: ok(pagina1, URL_PAGINA_1),
        [URL_PAGINA_2]: ok(pagina2, URL_PAGINA_2),
        [URL_UM]: resposta,
        // URL_DOIS e URL_TRES ausentes: se forem buscadas, o stub lança.
      });

      const relatorio = await rasparListagem(URL_PAGINA_1, {
        limitePaginas: 20,
        limiteDetalhes: 20,
        agora: AGORA,
        buscar,
      });

      expect(relatorio.detalhesTentados).toBe(1);
      expect(relatorio.paradaDetalhes).toEqual(resposta);
      expect(relatorio.eventos).toEqual([]);
      expect(avaliarRelatorio(relatorio).status).toBe("failed");
      expect(avaliarRelatorio(relatorio).erro).not.toBeNull();
    }
  });

  it("página repetida interrompe a busca na 2ª página, sem varrer até limitePaginas", async () => {
    const buscar = buscarStub({
      [URL_PAGINA_1]: ok(pagina1, URL_PAGINA_1),
      [URL_PAGINA_2]: ok(paginaRepetida, URL_PAGINA_2),
      // page=3 ausente de propósito: buscar até limitePaginas faria o stub lançar.
    });

    const relatorio = await rasparListagem(URL_PAGINA_1, {
      limitePaginas: 20,
      limiteDetalhes: 0,
      agora: AGORA,
      buscar,
    });

    expect(buscar).toHaveBeenCalledTimes(2);
    expect(relatorio.descoberta.termino).toBe("pagina_repetida");
    expect(relatorio.descoberta.cobertaCompleta).toBe(false);
  });

  it("avaliarRelatorio marca página vazia como failed e truncamento de detalhes como partial", async () => {
    const vazio = await rasparListagem(URL_PAGINA_1, {
      limitePaginas: 20,
      limiteDetalhes: 20,
      agora: AGORA,
      buscar: buscarStub({
        [URL_PAGINA_1]: ok(
          "<html><body>Just a moment</body></html>",
          URL_PAGINA_1,
        ),
      }),
    });
    expect(avaliarRelatorio(vazio)).toMatchObject({
      status: "failed",
      codigoSaida: 1,
    });
    expect(avaliarRelatorio(vazio).erro).not.toBeNull();

    const detalheCompleto = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
      {
        props: {
          pageProps: {
            hydrationData: {
              eventHydration: {
                event: {
                  id: 9000001,
                  name: "Show",
                  startDateMultiFormat: {
                    ISO8601: "2026-01-10T20:00:00-03:00",
                  },
                  eventsAddress: {
                    name: "Teatro",
                    address: "Rua 1",
                    city: "Fortaleza",
                    state: "CE",
                  },
                },
              },
            },
          },
        },
      },
    )}</script>`;
    const truncado = await rasparListagem(URL_PAGINA_1, {
      limitePaginas: 20,
      limiteDetalhes: 1,
      agora: AGORA,
      buscar: buscarStub({
        [URL_PAGINA_1]: ok(pagina1, URL_PAGINA_1),
        [URL_PAGINA_2]: ok(pagina2, URL_PAGINA_2),
        [URL_UM]: ok(detalheCompleto, URL_UM),
      }),
    });
    expect(truncado.issues).toEqual([]);
    expect(avaliarRelatorio(truncado)).toMatchObject({
      status: "partial",
      codigoSaida: 2,
    });
    expect(avaliarRelatorio(truncado).erro).toMatchObject({
      detalhesNaoTentados: 2,
    });
  });

  it("sem candidatos, nenhum detalhe é buscado e o lote fica vazio", async () => {
    const buscar = buscarStub({
      [URL_PAGINA_1]: ok(
        "<html><body><main></main></body></html>",
        URL_PAGINA_1,
      ),
    });

    const relatorio = await rasparListagem(URL_PAGINA_1, {
      limitePaginas: 20,
      limiteDetalhes: 20,
      agora: AGORA,
      buscar,
    });

    expect(relatorio.descoberta.cobertaCompleta).toBe(true);
    expect(relatorio.detalhesTentados).toBe(0);
    expect(relatorio.eventos).toEqual([]);
    expect(relatorio.issues).toEqual([]);
  });

  it("intervaloMs espera entre requisições, nunca antes da primeira", async () => {
    const buscar = buscarStub({
      [URL_PAGINA_1]: ok(pagina1, URL_PAGINA_1),
      [URL_PAGINA_2]: ok(pagina2, URL_PAGINA_2),
      [URL_UM]: ok(detalheMinimo(9000001, "Evento Um"), URL_UM),
      [URL_DOIS]: ok(detalheMinimo(9000002, "Evento Dois"), URL_DOIS),
      [URL_TRES]: ok(detalheMinimo(9000003, "Evento Três"), URL_TRES),
    });
    const dormir = vi.fn(async (_ms: number) => {});

    await rasparListagem(URL_PAGINA_1, {
      limitePaginas: 20,
      limiteDetalhes: 20,
      agora: AGORA,
      buscar,
      intervaloMs: 6000,
      dormir,
    });

    // 5 requisições no total (2 páginas + 3 detalhes) → 4 esperas entre elas.
    expect(dormir).toHaveBeenCalledTimes(4);
    expect(dormir.mock.calls.every(([ms]) => ms === 6000)).toBe(true);
  });

  it("sem intervaloMs (padrão), nunca espera — comportamento de fixture/loopback preservado", async () => {
    const buscar = buscarStub({
      [URL_PAGINA_1]: ok(pagina1, URL_PAGINA_1),
      [URL_PAGINA_2]: ok(pagina2, URL_PAGINA_2),
      [URL_UM]: ok(detalheMinimo(9000001, "Evento Um"), URL_UM),
      [URL_DOIS]: ok(detalheMinimo(9000002, "Evento Dois"), URL_DOIS),
      [URL_TRES]: ok(detalheMinimo(9000003, "Evento Três"), URL_TRES),
    });
    const dormir = vi.fn(async (_ms: number) => {});

    await rasparListagem(URL_PAGINA_1, {
      limitePaginas: 20,
      limiteDetalhes: 20,
      agora: AGORA,
      buscar,
      dormir,
    });

    expect(dormir).not.toHaveBeenCalled();
  });
});
