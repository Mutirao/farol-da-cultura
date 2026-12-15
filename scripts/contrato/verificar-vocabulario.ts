// Confere o subconjunto pinado do vocabulário schema.org (contrato v1, ADR-0013) contra o
// vocabulário oficial: cada propriedade tem de valer para o tipo (ou para um ancestral dele) e cada
// subtipo tem de descender do tipo-pai. O pin mora no teste pgTAP (entre `-- pin:begin` e
// `-- pin:end`); este script só o lê. Rode ao mudar o contrato ou ao subir a versão do vocabulário:
//   node scripts/contrato/verificar-vocabulario.ts [schemaorg-current-https.jsonld]
// Sem argumento baixa o vocabulário "current" (precisa de rede). Sai com 1 se algo do pin não
// existir; imprime o SHA-256 do arquivo para registrar a versão conferida no documento do contrato.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

type Ref = { "@id": string };
export type No = {
  "@id"?: string;
  "@type"?: string | string[];
  "rdfs:subClassOf"?: Ref | Ref[];
  "schema:domainIncludes"?: Ref | Ref[];
};
export type Pin = {
  propriedades: Record<string, string[]>;
  subtipos: Record<string, string[]>;
};

const TESTE = "supabase/tests/020_contrato_jsonld.test.sql";
const VOCABULARIO =
  "https://schema.org/version/latest/schemaorg-current-https.jsonld";

const nome = (r: Ref) => r["@id"].replace(/^schema:/, "");
const refs = (v: Ref | Ref[] | undefined) =>
  v === undefined ? [] : [v].flat();

export function extrairPin(sql: string): Pin {
  const trecho =
    /-- pin:begin[\s\S]*?\$json\$([\s\S]*?)\$json\$[\s\S]*?-- pin:end/.exec(
      sql,
    )?.[1];
  if (trecho === undefined) throw new Error("pin não encontrado no teste");
  return JSON.parse(trecho) as Pin;
}

/** Problemas do pin frente ao vocabulário; lista vazia = tudo existe e vale para o tipo. */
export function verificarPin(pin: Pin, grafo: No[]): string[] {
  const classes = new Map<string, string[]>();
  const dominios = new Map<string, string[]>();
  for (const no of grafo) {
    if (no["@id"] === undefined) continue;
    const id = nome({ "@id": no["@id"] });
    const tipos = [no["@type"] ?? []].flat();
    if (tipos.includes("rdfs:Class"))
      classes.set(id, refs(no["rdfs:subClassOf"]).map(nome));
    if (tipos.includes("rdf:Property"))
      dominios.set(id, refs(no["schema:domainIncludes"]).map(nome));
  }
  const ancestrais = (tipo: string) => {
    const vistos = new Set<string>();
    for (const fila = [tipo]; fila.length > 0; ) {
      const atual = fila.pop() as string;
      if (vistos.has(atual)) continue;
      vistos.add(atual);
      fila.push(...(classes.get(atual) ?? []));
    }
    return vistos;
  };

  const problemas: string[] = [];
  for (const [tipo, props] of Object.entries(pin.propriedades)) {
    if (!classes.has(tipo)) {
      problemas.push(`tipo inexistente: ${tipo}`);
      continue;
    }
    const validos = ancestrais(tipo);
    for (const prop of props) {
      const dominio = dominios.get(prop);
      if (dominio === undefined)
        problemas.push(`propriedade inexistente: ${prop}`);
      else if (!dominio.some((d) => validos.has(d)))
        problemas.push(
          `${tipo}.${prop} não existe (domínio: ${dominio.join(", ")})`,
        );
    }
  }
  for (const [pai, filhos] of Object.entries(pin.subtipos))
    for (const filho of filhos)
      if (!classes.has(filho)) problemas.push(`subtipo inexistente: ${filho}`);
      else if (!ancestrais(filho).has(pai))
        problemas.push(`${filho} não é subtipo de ${pai}`);
  return problemas;
}

async function principal() {
  const origem = process.argv[2];
  const bruto =
    origem === undefined
      ? Buffer.from(await (await fetch(VOCABULARIO)).arrayBuffer())
      : await readFile(origem);
  const grafo = (JSON.parse(bruto.toString("utf8")) as { "@graph": No[] })[
    "@graph"
  ];
  const pin = extrairPin(await readFile(TESTE, "utf8"));
  const problemas = verificarPin(pin, grafo);
  const sha = createHash("sha256").update(bruto).digest("hex");
  console.log(`vocabulário sha256:${sha} (${grafo.length} nós)`);
  for (const p of problemas) console.error(`ERRO ${p}`);
  const total = Object.values(pin.propriedades).flat().length;
  console.log(
    problemas.length === 0
      ? `pin ok: ${total} propriedades e ${Object.values(pin.subtipos).flat().length} subtipos válidos`
      : `${problemas.length} problema(s) no pin`,
  );
  process.exitCode = problemas.length === 0 ? 0 : 1;
}

if (
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === import.meta.filename
)
  await principal();
