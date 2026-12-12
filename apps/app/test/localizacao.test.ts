import { beforeEach, describe, expect, it, vi } from "vitest";

// O módulo guarda a última posição em variável de módulo: cada teste recarrega-o.
const leitura = vi.hoisted(() => ({
  concedido: true,
  coordenada: { latitude: -3.72, longitude: -38.51 },
  leituras: 0,
}));

vi.mock("expo-location", () => ({
  requestForegroundPermissionsAsync: async () => ({
    granted: leitura.concedido,
  }),
  getCurrentPositionAsync: async () => {
    leitura.leituras++;
    return { coords: leitura.coordenada };
  },
  Accuracy: { Balanced: 3 },
}));

async function carregar() {
  vi.resetModules();
  return import("../src/agenda/localizacao");
}

describe("localização por gesto (T6/Mapa-4)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-10T17:00:00Z"));
    leitura.concedido = true;
    leitura.leituras = 0;
    leitura.coordenada = { latitude: -3.72, longitude: -38.51 };
  });

  it("cada gesto lê a posição de novo; não repete a primeira da sessão", async () => {
    const { localizacaoConhecida, pedirLocalizacao } = await carregar();
    expect(localizacaoConhecida()).toBeNull();
    expect(await pedirLocalizacao()).toEqual({
      latitude: -3.72,
      longitude: -38.51,
    });
    // A pessoa se moveu: o próximo toque precisa refletir isso.
    leitura.coordenada = { latitude: -3.73, longitude: -38.52 };
    expect(await pedirLocalizacao()).toEqual({
      latitude: -3.73,
      longitude: -38.52,
    });
    expect(leitura.leituras).toBe(2);
    expect(localizacaoConhecida()).toEqual({
      latitude: -3.73,
      longitude: -38.52,
    });
  });

  it("posição conhecida vence; depois disso não é usada em silêncio", async () => {
    const { localizacaoConhecida, pedirLocalizacao, VALIDADE_LOCALIZACAO_MS } =
      await carregar();
    await pedirLocalizacao();
    vi.setSystemTime(new Date(Date.now() + VALIDADE_LOCALIZACAO_MS));
    expect(localizacaoConhecida()).not.toBeNull();
    vi.setSystemTime(new Date(Date.now() + 1));
    expect(localizacaoConhecida()).toBeNull();
  });

  it("permissão negada devolve null e nada fica conhecido", async () => {
    const { localizacaoConhecida, pedirLocalizacao } = await carregar();
    leitura.concedido = false;
    expect(await pedirLocalizacao()).toBeNull();
    expect(leitura.leituras).toBe(0);
    expect(localizacaoConhecida()).toBeNull();
  });
});
