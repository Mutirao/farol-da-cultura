// Leitura do Decidim para as telas Participar e Agora: só a API GraphQL pública, sem token nem cookie. O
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
  startDate?: string | null;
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

async function consultar(
  decidim: string,
  query: string,
  signal: AbortSignal,
): Promise<{ participatoryProcesses: EspacoGql[]; assemblies: EspacoGql[] }> {
  const r = await buscar(`${decidim}/api`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({ query }),
    signal,
  });
  if (!r.ok) throw new Error(`Decidim respondeu ${r.status}`);
  const { data, errors } = (await r.json()) as {
    data?: { participatoryProcesses: EspacoGql[]; assemblies: EspacoGql[] };
    errors?: { message: string }[];
  };
  if (errors?.length) throw new Error(errors.map((e) => e.message).join("; "));
  if (!data) throw new Error("Decidim respondeu sem dados");
  return data;
}

const REUNIOES = `components {
  id __typename
  ... on Meetings { meetings(first: 50) { nodes { id title { ${t} } startTime endTime closed withdrawnAt } } }
}`;
const CONSULTA_DO_AGORA = `{
  participatoryProcesses { id slug startDate endDate title { ${t} } ${REUNIOES} }
  assemblies { id slug title { ${t} } ${REUNIOES} }
}`;

/** Algo do Decidim com data, com as datas como ele as dá. */
export type Acontecimento = {
  tipo: "processo" | "reuniao";
  id: string;
  titulo: string;
  inicio: string | null | undefined;
  fim: string | null | undefined;
  url: string;
};

/** Os processos e as reuniões não encerradas nem retiradas, para a aba Agora. */
export async function acontecimentos(
  decidim: string,
  signal: AbortSignal,
): Promise<Acontecimento[]> {
  const data = await consultar(decidim, CONSULTA_DO_AGORA, signal);
  const reunioes = (tipo: Espaco["tipo"], e: EspacoGql): Acontecimento[] =>
    (e.components ?? []).flatMap((c) =>
      (c.meetings?.nodes ?? [])
        .filter((m) => !m.closed && !m.withdrawnAt)
        .map((m) => ({
          tipo: "reuniao",
          id: m.id,
          titulo: m.title?.translation ?? "",
          inicio: m.startTime,
          fim: m.endTime,
          url: `${decidim}/${tipo}/${encodeURIComponent(e.slug)}/f/${encodeURIComponent(c.id)}/meetings/${encodeURIComponent(m.id)}`,
        })),
    );
  return [
    ...data.participatoryProcesses.map(
      (p): Acontecimento => ({
        tipo: "processo",
        id: p.id,
        titulo: p.title?.translation ?? p.slug,
        inicio: p.startDate,
        fim: p.endDate,
        url: `${decidim}/processes/${encodeURIComponent(p.slug)}`,
      }),
    ),
    ...data.participatoryProcesses.flatMap((p) => reunioes("processes", p)),
    ...data.assemblies.flatMap((a) => reunioes("assemblies", a)),
  ];
}

/** Processos e assembleias abertos, com os debates e reuniões abertos de cada um. */
export async function espacosAbertos(decidim: string): Promise<Espacos> {
  const data = await consultar(decidim, CONSULTA, AbortSignal.timeout(10_000));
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
