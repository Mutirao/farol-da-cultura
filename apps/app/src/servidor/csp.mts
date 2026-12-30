// Content-Security-Policy das páginas do app: script só da própria origem. Vale para todas, não só
// para Conversar, porque o app troca de tela sem recarregar e a política é a da página que abriu.
import { createHash } from "node:crypto";

/**
 * Os scripts embutidos no HTML (registro do service worker e partida do Expo Router) entram pelo
 * hash: um script embutido que não saiu do export não roda. `wasm-unsafe-eval` só libera compilar
 * WebAssembly (a criptografia do Converse.js), não `eval`.
 */
export function politicaDeScripts(paginas: string[]): string {
  const hashes = new Set<string>();
  for (const html of paginas)
    for (const [, atributos = "", corpo = ""] of html.matchAll(
      /<script\b([^>]*)>([\s\S]*?)<\/script>/g,
    ))
      if (!/\ssrc=/.test(atributos))
        hashes.add(
          `'sha256-${createHash("sha256").update(corpo).digest("base64")}'`,
        );
  return [
    ["script-src 'self' 'wasm-unsafe-eval'", ...hashes].join(" "),
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join("; ");
}
