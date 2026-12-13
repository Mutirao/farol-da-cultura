// Varre os .js de uma pasta com a mesma régua da publicação EAS
// (procurarSegredosNoBundle) e sai com código 1 quando há erro.
// Uso: node --experimental-strip-types scripts/web/varrer-bundle.ts <pasta>
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { procurarSegredosNoBundle } from "./web-lib.ts";

const pasta = process.argv[2];
if (!pasta) throw new Error("informe a pasta do bundle");

function arquivosJs(base: string): string[] {
  return readdirSync(base, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? arquivosJs(join(base, e.name)) : join(base, e.name),
  );
}

const achados = arquivosJs(pasta)
  .filter((f) => f.endsWith(".js"))
  .flatMap((arquivo) =>
    procurarSegredosNoBundle(readFileSync(arquivo, "utf8")),
  );
for (const p of achados)
  console.error(`${p.nivel === "erro" ? "✘" : "!"} ${p.mensagem}`);
if (achados.some((p) => p.nivel === "erro")) process.exit(1);
console.log("ok sem segredo no bundle");
