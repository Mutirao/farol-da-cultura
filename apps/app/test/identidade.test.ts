import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "../app.config";

// O HTML e o manifest são estáticos e não importam TypeScript do workspace; este teste garante que as cores repetidas não saem da paleta.
const tokens = JSON.parse(
  readFileSync(
    new URL("../../../packages/tokens/tokens.json", import.meta.url),
    "utf8",
  ),
) as {
  palette: Record<string, Record<string, string>>;
  modes: Record<string, Record<string, { ref: string }>>;
};

const ler = (caminho: string) =>
  readFileSync(new URL(caminho, import.meta.url), "utf8");

const cor = (modo: string, token: string): string => {
  const ref = tokens.modes[modo]?.[token]?.ref;
  if (!ref) throw new Error(`${modo}.${token} ausente`);
  const [grupo, tom] = ref.split(".") as [string, string];
  const valor = tokens.palette[grupo]?.[tom];
  if (!valor) throw new Error(`ref inexistente: ${ref}`);
  return valor;
};

describe("identidade estática (HTML, manifest, config)", () => {
  const html = ler("../public/index.html");
  const manifest = JSON.parse(ler("../public/manifest.webmanifest")) as Record<
    string,
    string
  >;

  it("theme-color da web é o hero do modo claro", () => {
    expect(html).toContain(
      `<meta name="theme-color" content="${cor("light", "hero")}" />`,
    );
    expect(manifest.theme_color).toBe(cor("light", "hero"));
  });

  it("fundo do manifest é o creme do splash", () => {
    expect(manifest.background_color).toBe(cor("light", "splash-background"));
  });

  it("html estático usa o fundo claro e o escuro dos tokens", () => {
    expect(html).toContain(
      `background-color: ${cor("light", "background").toLowerCase()};`,
    );
    expect(html).toContain(
      `background-color: ${cor("dark", "background").toLowerCase()};`,
    );
  });

  it("fundo do ícone e da splash do app.config.ts é o splash-background", () => {
    const creme = cor("light", "splash-background");
    expect(config.android?.adaptiveIcon?.backgroundColor).toBe(creme);
    expect(config.plugins).toContainEqual([
      "expo-splash-screen",
      expect.objectContaining({ backgroundColor: creme }),
    ]);
  });
});
