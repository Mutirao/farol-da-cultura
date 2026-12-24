import { wcagContrast } from "culori";
import { describe, expect, it } from "vitest";
import { colors } from "../dist/native.ts";
import { type Cores, marcaDaOrg, marcas } from "../src/org.ts";

describe("marca por organização", () => {
  it("farol são os próprios tokens gerados", () => {
    expect(marcaDaOrg(null)).toBe(marcas.farol);
    expect(marcaDaOrg(null).cores.light).toBe(colors.light);
    expect(marcaDaOrg(null).cores.dark).toBe(colors.dark);
  });

  it("organização sem marca é erro, nunca a marca do Farol", () => {
    expect(() => marcaDaOrg("fantasma")).toThrow(/sem marca/);
  });

  // `cor`, `cor_clara` e `destaque` de org/rede.json, no protótipo do app do kit.
  it("rede usa as cores da configuração do kit", () => {
    const { light } = marcaDaOrg("rede").cores;
    expect([light.hero, light.splashBackground, light.sun]).toEqual([
      "#1F6F4A",
      "#E3EFE7",
      "#D99A1E",
    ]);
  });

  // Mesmos pares "texto sobre fundo" de tokens.json, nos papéis que a marca troca.
  const textos: [keyof Cores, keyof Cores][] = [
    ["primaryForeground", "primary"],
    ["heroForeground", "hero"],
    ["sunForeground", "sun"],
    ["brandInk", "background"],
    ["brandLink", "background"],
    ["highlight", "background"],
    ["splashForeground", "splashBackground"],
    ["splashButtonForeground", "splashButton"],
  ];
  const graficos: [keyof Cores, keyof Cores][] = [
    ["ring", "background"],
    ["brand", "background"],
  ];
  for (const modo of ["light", "dark"] as const) {
    const cores = marcaDaOrg("rede").cores[modo];
    it.each(textos)(`rede ${modo}: %s sobre %s >= 4,5:1`, (frente, fundo) => {
      expect(wcagContrast(cores[frente], cores[fundo])).toBeGreaterThanOrEqual(
        4.5,
      );
    });
    it.each(graficos)(`rede ${modo}: %s sobre %s >= 3:1`, (frente, fundo) => {
      expect(wcagContrast(cores[frente], cores[fundo])).toBeGreaterThanOrEqual(
        3,
      );
    });
  }
});
