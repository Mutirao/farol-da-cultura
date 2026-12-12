import { describe, expect, it, vi } from "vitest";
import {
  buscarAvisosPublicos,
  enviarAvaliacaoEvento,
  registrarBuscaVazia,
  registrarEventoUso,
} from "../src/agenda/interacoes";

const URL_SB = "https://exemplo.supabase.co";
const CHAVE = "sb_publishable_teste";

describe("interacoes públicas anônimas (Carnaval / LGPD)", () => {
  it("buscarAvisosPublicos lê e valida avisos usando apenas chave pública", async () => {
    const buscar = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            id: 1,
            evento_id: 42,
            polo: "Benfica",
            tipo: "transporte",
            titulo: "Reforço de linhas",
            mensagem: "Último ônibus às 02h.",
            publicado_em: "2027-02-10T20:00:00Z",
          },
        ]),
      ),
    );
    const lista = await buscarAvisosPublicos(URL_SB, CHAVE, undefined, buscar);
    expect(lista).toHaveLength(1);
    expect(lista[0]?.polo).toBe("Benfica");
    const [url, init] = buscar.mock.calls[0] ?? [];
    expect(String(url)).toContain("/rest/v1/avisos_publicos?");
    expect(init?.headers).toMatchObject({ apikey: CHAVE });
    expect(init?.headers).not.toHaveProperty("authorization");
  });

  it("enviarAvaliacaoEvento recusa sem consentimento ou nota fora de 1–5 antes de chamar rede", async () => {
    const buscar = vi.fn<typeof fetch>();
    expect(
      await enviarAvaliacaoEvento(
        { eventoId: 1, nota: 5, tema: "programacao", consentimento: false },
        { url: URL_SB, chave: CHAVE, buscar },
      ),
    ).toBe(false);
    expect(
      await enviarAvaliacaoEvento(
        { eventoId: 1, nota: 6, tema: null, consentimento: true },
        { url: URL_SB, chave: CHAVE, buscar },
      ),
    ).toBe(false);
    expect(buscar).not.toHaveBeenCalled();

    buscar.mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }));
    expect(
      await enviarAvaliacaoEvento(
        { eventoId: 1, nota: 4, tema: "seguranca", consentimento: true },
        { url: URL_SB, chave: CHAVE, buscar },
      ),
    ).toBe(true);
    const [url, init] = buscar.mock.calls[0] ?? [];
    expect(String(url)).toBe(
      `${URL_SB}/rest/v1/rpc/registrar_avaliacao_evento`,
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      p_evento_id: 1,
      p_nota: 4,
      p_tema: "seguranca",
      p_consentimento: true,
    });
  });

  it("registrarBuscaVazia ignora termos com menos de 3 caracteres", async () => {
    const buscar = vi.fn<typeof fetch>();
    expect(
      await registrarBuscaVazia("ab", { url: URL_SB, chave: CHAVE, buscar }),
    ).toBe(false);
    expect(buscar).not.toHaveBeenCalled();

    buscar.mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }));
    expect(
      await registrarBuscaVazia("maracatu", {
        url: URL_SB,
        chave: CHAVE,
        buscar,
      }),
    ).toBe(true);
  });

  it("registrarEventoUso envia tipo, evento e polo sem PII", async () => {
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
    expect(
      await registrarEventoUso(
        { tipo: "qr", eventoId: 7, polo: "Mocinha" },
        { url: URL_SB, chave: CHAVE, buscar },
      ),
    ).toBe(true);
    const [url, init] = buscar.mock.calls[0] ?? [];
    expect(String(url)).toBe(`${URL_SB}/rest/v1/rpc/registrar_evento_uso`);
    expect(JSON.parse(String(init?.body))).toEqual({
      p_tipo: "qr",
      p_evento_id: 7,
      p_polo: "Mocinha",
    });
  });
});
