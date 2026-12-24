/**
 * Gera `n8n/fluxo.json` a partir de `n8n/fluxo.modelo.json`.
 *
 * Nos nós Code do modelo, `parameters.jsCode` é um objeto
 * `{ $fontes: string[], $cola: string, $linguagens?: string }`: o código final
 * é o conteúdo de cada fonte (caminhos relativos ao pacote) sem os `export`,
 * mais `const LINGUAGENS = [...]` lido do fixture quando pedido, mais a cola do
 * nó. Nada é copiado à mão: os nós Code rodam os mesmos `src/mapear-linha.js`,
 * `src/escolher-linhas.js`, `src/planejar-gravacao.js` e `n8n/passos.js` que os
 * testes exercitam (cada nó lista as fontes de que precisa em `$fontes`).
 *
 * Uso (na raiz do pacote ou de qualquer lugar):
 *   node scripts/montar-fluxo.ts           # grava n8n/fluxo.json
 *   node scripts/montar-fluxo.ts --check   # sai 1 se o fluxo.json versionado estiver defasado
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { argv, exit } from "node:process";
import { fileURLToPath } from "node:url";

export const RAIZ = fileURLToPath(new URL("..", import.meta.url));
export const CAMINHO_MODELO = "n8n/fluxo.modelo.json";
export const CAMINHO_FLUXO = "n8n/fluxo.json";

interface CodigoDoModelo {
  $fontes: string[];
  $cola: string;
  $linguagens?: string;
}

interface No {
  name: string;
  type: string;
  parameters: Record<string, unknown>;
  [chave: string]: unknown;
}

interface Fluxo {
  nodes: No[];
  [chave: string]: unknown;
}

function ler(raiz: string, caminho: string): string {
  return readFileSync(join(raiz, caminho), "utf8");
}

/** Remove só a palavra `export` das declarações; recusa `import`/`export` restantes. */
export function semExport(fonte: string, caminho: string): string {
  const limpo = fonte.replaceAll(
    /^export (?=(?:async )?function |const |let |class )/gm,
    "",
  );
  if (/^\s*(?:export|import)\b/m.test(limpo)) {
    throw new Error(
      `${caminho}: sobrou import/export que o nó Code não aceita; a fonte precisa ser autocontida.`,
    );
  }
  return limpo;
}

function ehCodigoDoModelo(valor: unknown): valor is CodigoDoModelo {
  if (!valor || typeof valor !== "object") return false;
  const v = valor as Record<string, unknown>;
  return Array.isArray(v.$fontes) && typeof v.$cola === "string";
}

function montarCodigo(raiz: string, no: No, codigo: CodigoDoModelo): string {
  const partes = [
    `// GERADO por scripts/montar-fluxo.ts (nó "${no.name}"): não edite no n8n; edite as fontes e rode o script.`,
  ];
  for (const fonte of codigo.$fontes) {
    partes.push(`// ---- fonte: ${fonte} ----`);
    partes.push(semExport(ler(raiz, fonte), fonte).trim());
  }
  if (codigo.$linguagens !== undefined) {
    const linguagens: unknown = JSON.parse(ler(raiz, codigo.$linguagens));
    if (
      !Array.isArray(linguagens) ||
      !linguagens.every((l) => typeof l === "string")
    ) {
      throw new Error(`${codigo.$linguagens}: esperado array de strings`);
    }
    partes.push(`// ---- linguagens: ${codigo.$linguagens} ----`);
    partes.push(`const LINGUAGENS = ${JSON.stringify(linguagens)};`);
  }
  partes.push(`// ---- cola do nó ----`);
  partes.push(codigo.$cola.trim());
  return `${partes.join("\n\n")}\n`;
}

/** Texto final de `n8n/fluxo.json` (determinístico). */
export function montarFluxo(raiz: string = RAIZ): string {
  const fluxo = JSON.parse(ler(raiz, CAMINHO_MODELO)) as Fluxo;
  for (const no of fluxo.nodes) {
    const js = no.parameters.jsCode;
    if (js === undefined) continue;
    if (!ehCodigoDoModelo(js)) {
      throw new Error(
        `nó "${no.name}": jsCode do modelo deve ser { $fontes, $cola }, nunca código colado à mão`,
      );
    }
    no.parameters.jsCode = montarCodigo(raiz, no, js);
  }
  return `${JSON.stringify(fluxo, null, 2)}\n`;
}

function principal(): void {
  const esperado = montarFluxo();
  if (argv.includes("--check")) {
    let atual = "";
    try {
      atual = ler(RAIZ, CAMINHO_FLUXO);
    } catch {
      atual = "";
    }
    if (atual !== esperado) {
      console.error(
        `${CAMINHO_FLUXO} está defasado em relação ao modelo/fontes: rode node scripts/montar-fluxo.ts`,
      );
      exit(1);
    }
    console.log(`${CAMINHO_FLUXO} confere com o modelo e as fontes.`);
    return;
  }
  writeFileSync(join(RAIZ, CAMINHO_FLUXO), esperado);
  console.log(`${CAMINHO_FLUXO} gerado.`);
}

if (argv[1] !== undefined && fileURLToPath(import.meta.url) === argv[1]) {
  principal();
}
