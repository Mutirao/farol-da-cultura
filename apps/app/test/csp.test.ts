// A política de scripts do servidor do app. Que o navegador a cumpre, e que Conversar só carrega
// do próprio app, quem confere é o app-chat.spec (scripts/e2e-rede.sh).
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { politicaDeScripts } from "../src/servidor/csp.mts";

const hash = (corpo: string) =>
  `'sha256-${createHash("sha256").update(corpo).digest("base64")}'`;
const scriptSrc = (paginas: string[]) =>
  politicaDeScripts(paginas)
    .split("; ")
    .find((d) => d.startsWith("script-src "))
    ?.split(" ")
    .slice(1);

describe("politicaDeScripts", () => {
  it("libera a própria origem e o hash de cada script embutido, sem repetir", () => {
    const sw = "if (a) {\n  b();\n}";
    const partida = "globalThis.x=true;";
    const pagina = `<head><script>${sw}</script><script type="module">${partida}</script></head><script src="/app/_expo/entry.js" defer></script>`;
    expect(scriptSrc([pagina, pagina])).toEqual([
      "'self'",
      "'wasm-unsafe-eval'",
      hash(sw),
      hash(partida),
    ]);
  });

  it("não libera outro site, script embutido qualquer nem eval", () => {
    const politica = politicaDeScripts(["<script>a()</script>"]);
    expect(politica).not.toMatch(/https?:|\*|'unsafe-inline'|'unsafe-eval'/);
    expect(politica).toContain("object-src 'none'");
  });
});
