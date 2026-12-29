// Recorte da agenda por organização (ADR-0015; docs/contrato-schema-org-v1.md §9). O app lê as
// tabelas, não as RPCs JSON-LD, então repete aqui a regra de `jsonld.evento_no_recorte`:
// dimensões preenchidas se combinam por E, dimensão vazia não restringe, recorte sem dimensão
// nenhuma é vazio e município vale por ocorrência.
import { z } from "zod";
import type { Evento } from "../agenda/dados";

const OrganizacaoSchema = z.object({
  id: z.string(),
  instancias: z.array(z.string()),
  municipios: z.array(z.string()),
  procedencias: z.array(z.string()),
});
export type Organizacao = z.infer<typeof OrganizacaoSchema>;

/** Slug da organização do build; null é o Farol (sem a variável, ou `farol`): sem recorte. */
export function orgDoAmbiente(
  bruto: string | undefined = process.env.EXPO_PUBLIC_ORG,
): string | null {
  return !bruto || bruto === "farol" ? null : bruto;
}

/** Linha de public.organizacoes; inexistente ou ilegível é erro, para nunca virar a agenda inteira. */
export async function buscarOrganizacao(
  org: string,
  url: string,
  opcoes: RequestInit,
  buscar: (url: string, opcoes: RequestInit) => Promise<Response>,
): Promise<Organizacao> {
  const endpoint = new URL("/rest/v1/organizacoes", url);
  endpoint.search = new URLSearchParams({
    select: "id,instancias,municipios,procedencias",
    id: `eq.${org}`,
  }).toString();
  const resposta = await buscar(endpoint.toString(), opcoes);
  if (!resposta.ok) throw new Error(`organizacoes HTTP ${resposta.status}`);
  const linhas = z.array(OrganizacaoSchema).parse(await resposta.json());
  const linha = linhas.find((o) => o.id === org);
  if (!linha) throw new Error("organizacao");
  return linha;
}

export const recorteVazio = (org: Organizacao) =>
  org.instancias.length + org.municipios.length + org.procedencias.length === 0;

const lista = (valores: string[]) =>
  `in.(${valores.map((v) => `"${v.replace(/["\\]/g, "\\$&")}"`).join(",")})`;

/**
 * Filtros do PostgREST para as dimensões que são coluna do evento. Município fica só em
 * `aplicarRecorte`: a comparação sem caixa e sem espaço nas pontas não existe no PostgREST.
 */
export function filtrosDoRecorte(org: Organizacao): Record<string, string> {
  return {
    ...(org.instancias.length ? { fonte: lista(org.instancias) } : {}),
    ...(org.procedencias.length
      ? { procedencia: lista(org.procedencias) }
      : {}),
  };
}

// lower(btrim(x)) do banco: btrim tira só o espaço comum.
const normalizar = (municipio: string) =>
  municipio.replace(/^ +| +$/g, "").toLowerCase();

/** Eventos do recorte, só com as ocorrências dele. Os espaços do app saem dessas ocorrências. */
export function aplicarRecorte(eventos: Evento[], org: Organizacao): Evento[] {
  if (recorteVazio(org)) return [];
  const municipios = new Set(org.municipios.map(normalizar));
  return eventos.flatMap((evento) => {
    if (org.instancias.length && !org.instancias.includes(evento.fonte))
      return [];
    if (
      org.procedencias.length &&
      (evento.procedencia === null ||
        !org.procedencias.includes(evento.procedencia))
    )
      return [];
    if (!municipios.size) return [evento];
    const datas = evento.datas.filter(
      (d) =>
        typeof d.espaco?.municipio === "string" &&
        municipios.has(normalizar(d.espaco.municipio)),
    );
    return datas.length ? [{ ...evento, datas }] : [];
  });
}

/** Aviso ligado a evento de fora do recorte não aparece; comunicado geral aparece sempre. */
export function avisoNoRecorte(
  aviso: { evento_id: number | null },
  temEvento: (id: number) => boolean,
  org = orgDoAmbiente(),
): boolean {
  return org === null || aviso.evento_id === null || temEvento(aviso.evento_id);
}
