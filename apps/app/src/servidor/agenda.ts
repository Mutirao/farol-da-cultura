// Leitura da agenda do Farol (contrato JSON-LD v1.1, recorte por organização) para o resumo
// "Próximos eventos" do Início. Só no servidor: o navegador nunca chama o Supabase do Farol.
// Porte de `src/lib/app/agenda.ts` do app Astro.
//
// Só a chave publicável (header apikey), a mesma que o app público do Farol usa; a RLS do Farol
// decide o que é público.
//
// Contrato: docs/contrato-schema-org-v1.md (§1 paginação, §9 v1.1) no repositório
// farol-da-cultura. Organização inexistente é HTTP 400 (22023); recorte vazio é @graph vazio.
import { buscar } from "./buscar";

const TIMEOUT_MS = 3000;
const POR_PAGINA = 500; // máximo do contrato
const MAX_PAGINAS = 20;

export interface ProximoEvento {
  id: string; // @id do contrato, ex. "evento/12"
  nome: string;
  inicio: string; // ISO da próxima ocorrência futura
  lugar?: string;
  url: string;
}

interface No {
  "@id": string;
  name?: string;
  subEvent?: {
    startDate?: string;
    endDate?: string;
    location?: { "@id"?: string };
  }[];
}
interface Resposta {
  "@graph"?: No[];
  "farol:proximo"?: number;
}

export interface OpcoesDaAgenda {
  /** Sem URL ou sem chave, a agenda fica indisponível (nenhuma chamada de rede). */
  supabaseUrl?: string;
  chavePublicavel?: string;
  /** `p_org` do contrato: a organização do recorte. */
  org: string;
  /** Base dos links: os @id do contrato são relativos ao @base (https://farol.app.br/). */
  farolUrl: string;
  limite: number;
  agora?: number;
  buscar?: (url: string | URL, init?: RequestInit) => Promise<Response>;
}

async function feed(
  opcoes: OpcoesDaAgenda,
  rpc: string,
  signal: AbortSignal,
): Promise<No[]> {
  const base = (opcoes.supabaseUrl ?? "").replace(/\/$/, "");
  const chave = opcoes.chavePublicavel ?? "";
  const chamar = opcoes.buscar ?? buscar;
  const nos: No[] = [];
  let apos = 0;
  for (let i = 0; i < MAX_PAGINAS; i++) {
    const r = await chamar(`${base}/rest/v1/rpc/${rpc}`, {
      method: "POST",
      headers: {
        apikey: chave,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        p_org: opcoes.org,
        p_apos: apos,
        p_limite: POR_PAGINA,
      }),
      signal,
    });
    if (!r.ok) throw new Error(`Farol respondeu ${r.status} em ${rpc}`);
    const j = (await r.json()) as Resposta;
    nos.push(...(j["@graph"] ?? []));
    if (j["farol:proximo"] === undefined) return nos;
    apos = j["farol:proximo"];
  }
  throw new Error(`${rpc}: mais de ${MAX_PAGINAS} páginas`);
}

/** Os eventos do recorte, com todas as ocorrências, e o nome de cada espaço por @id. */
export async function lerRecorte(
  opcoes: OpcoesDaAgenda,
  signal: AbortSignal,
): Promise<{ eventos: No[]; lugares: Map<string, string> }> {
  if (!opcoes.supabaseUrl || !opcoes.chavePublicavel?.trim())
    throw new Error("agenda do Farol não configurada");
  const [eventos, espacos] = await Promise.all([
    feed(opcoes, "agenda_eventos_jsonld", signal),
    feed(opcoes, "agenda_espacos_jsonld", signal),
  ]);
  return {
    eventos,
    lugares: new Map(espacos.map((e) => [e["@id"], e.name ?? ""])),
  };
}

/**
 * Até `limite` eventos do recorte, em ordem cronológica da próxima ocorrência futura (sem
 * ranking). Lança erro se o Farol falhar ou passar de 3 s. O cache fica em quem chama (rotas.ts),
 * que não guarda erro.
 */
export async function proximosEventos(
  opcoes: OpcoesDaAgenda,
): Promise<ProximoEvento[]> {
  const base = opcoes.farolUrl.replace(/\/?$/, "/");
  const agora = opcoes.agora ?? Date.now();
  const { eventos, lugares } = await lerRecorte(
    opcoes,
    AbortSignal.timeout(TIMEOUT_MS),
  );
  const lista: ProximoEvento[] = [];
  for (const e of eventos) {
    const comData = (e.subEvent ?? []).filter(
      (s): s is { startDate: string; location?: { "@id"?: string } } =>
        typeof s.startDate === "string" && Date.parse(s.startDate) >= agora,
    );
    const proxima = comData.sort(
      (a, b) => Date.parse(a.startDate) - Date.parse(b.startDate),
    )[0];
    if (!proxima) continue;
    const espaco = proxima.location?.["@id"];
    lista.push({
      id: e["@id"],
      nome: e.name ?? "",
      inicio: proxima.startDate,
      lugar: espaco ? lugares.get(espaco) || undefined : undefined,
      url: new URL(e["@id"], base).href,
    });
  }
  return lista
    .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio))
    .slice(0, opcoes.limite);
}
