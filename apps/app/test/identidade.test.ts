import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// O HTML/manifest/app.config.ts são estáticos e não importam TypeScript do
// workspace; este teste garante que as cores repetidas não saem da paleta.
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
  const config = ler("../app.config.ts");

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

  it("creme do app.config.ts é o splash-background", () => {
    const match = config.match(/const CREME = "(#[0-9A-F]{6})";/);
    expect(match?.[1]).toBe(cor("light", "splash-background"));
  });
});
