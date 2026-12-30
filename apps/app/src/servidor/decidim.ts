// Leitura do Decidim para a tela Participar: só a API GraphQL pública, sem token nem cookie. O
// Decidim devolve à consulta anônima apenas os espaços publicados e não restritos. A criação não
// passa pelo app: os links abrem o formulário /new do próprio Decidim, onde a pessoa já tem sessão.
import type { Espaco, Espacos } from "../org/participar";
import { buscar } from "./buscar";

const t = 'translation(locale: "pt-BR")';
const COMPONENTES = `components {
  id __typename
  ... on Debates { debates(first: 50) { nodes { id title { ${t} } closedAt endTime } } }
  ... on Meetings { meetings(first: 50) { nodes { id title { ${t} } startTime endTime closed withdrawnAt } } }
}`;
const CONSULTA = `{
  participatoryProcesses { id slug endDate title { ${t} } ${COMPONENTES} }
  assemblies { id slug closingDate title { ${t} } ${COMPONENTES} }
}`;

type Traducao = { translation: string | null };
type ComponenteGql = {
  id: string;
  __typename: string;
  debates?: {
    nodes: {
      id: string;
      title: Traducao;
      closedAt: string | null;
      endTime: string | null;
    }[];
  };
  meetings?: {
    nodes: {
      id: string;
      title: Traducao;
      startTime: string;
      endTime: string;
      closed: boolean;
      withdrawnAt: string | null;
    }[];
  };
};
type EspacoGql = {
  id: string;
  slug: string;
  endDate?: string | null;
  closingDate?: string | null;
  title: Traducao;
  components: ComponenteGql[];
};

const CRIACOES = {
  Proposals: "proposals",
  Debates: "debates",
  Meetings: "meetings",
} as const;

function espaco(
  decidim: string,
  tipo: Espaco["tipo"],
  e: EspacoGql,
  agora: number,
): Espaco {
  const url = `${decidim}/${tipo}/${encodeURIComponent(e.slug)}`;
  const criar: Espaco["criar"] = [];
  const debates: Espaco["debates"] = [];
  const reunioes: Espaco["reunioes"] = [];
  for (const c of e.components ?? []) {
    const criacao = CRIACOES[c.__typename as keyof typeof CRIACOES];
    if (!criacao) continue;
    const componente = `${url}/f/${encodeURIComponent(c.id)}`;
    criar.push({ tipo: criacao, url: `${componente}/${criacao}/new` });
    for (const d of c.debates?.nodes ?? []) {
      if (d.closedAt || (d.endTime && Date.parse(d.endTime) < agora)) continue;
      debates.push({
        id: d.id,
        titulo: d.title?.translation ?? "",
        url: `${componente}/debates/${encodeURIComponent(d.id)}`,
      });
    }
    for (const m of c.meetings?.nodes ?? []) {
      if (m.closed || m.withdrawnAt || Date.parse(m.endTime) < agora) continue;
      reunioes.push({
        id: m.id,
        titulo: m.title?.translation ?? "",
        url: `${componente}/meetings/${encodeURIComponent(m.id)}`,
        quando: m.startTime,
      });
    }
  }
  const titulo = e.title?.translation ?? e.slug;
  return {
    tipo,
    id: e.id,
    slug: e.slug,
    titulo,
    url,
    criar,
    debates,
    reunioes,
  };
}

/** Processos e assembleias abertos, com os debates e reuniões abertos de cada um. */
export async function espacosAbertos(decidim: string): Promise<Espacos> {
  const r = await buscar(`${decidim}/api`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({ query: CONSULTA }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Decidim respondeu ${r.status}`);
  const { data, errors } = (await r.json()) as {
    data?: { participatoryProcesses: EspacoGql[]; assemblies: EspacoGql[] };
    errors?: { message: string }[];
  };
  if (errors?.length) throw new Error(errors.map((e) => e.message).join("; "));
  if (!data) throw new Error("Decidim respondeu sem dados");
  const agora = Date.now();
  const hoje = new Date(agora).toISOString().slice(0, 10);
  return {
    decidim,
    processos: data.participatoryProcesses
      .filter((p) => !p.endDate || p.endDate >= hoje)
      .map((p) => espaco(decidim, "processes", p, agora)),
    assembleias: data.assemblies
      .filter((a) => !a.closingDate || a.closingDate >= hoje)
      .map((a) => espaco(decidim, "assemblies", a, agora)),
  };
}
