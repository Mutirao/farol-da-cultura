// Catálogo `public.instancias_oficiais` lido pela chave de servidor (ADR-0010 D1/D4).
// O host da API de cada instância vem daqui, nunca do pedido do navegador.
import { z } from "zod";

export const InstanciaCatalogo = z.object({
  slug: z.string(),
  nome: z.string(),
  base: z.string(),
  site_url: z.string(),
  api_url: z.string(),
  fuso: z.string(),
  subsite_id: z.number().int().nullable(),
  cobertura_integral: z.boolean(),
  ativa: z.boolean(),
});
export type InstanciaCatalogo = z.infer<typeof InstanciaCatalogo>;

const CAMPOS =
  "slug,nome,base,site_url,api_url,fuso,subsite_id,cobertura_integral,ativa";
const SLUG = /^[a-z0-9][a-z0-9-]{1,62}$/;

/** Lê o catálogo inteiro, ou só `slug`. Falha de rede, status ou formato lança. */
export async function lerCatalogo(
  supabaseUrl: string,
  chave: string,
  { slug, buscar = fetch }: { slug?: string; buscar?: typeof fetch } = {},
): Promise<InstanciaCatalogo[]> {
  if (slug !== undefined && !SLUG.test(slug)) {
    throw new Error("slug de instância inválido");
  }
  const url = new URL("/rest/v1/instancias_oficiais", supabaseUrl);
  url.search = new URLSearchParams({
    select: CAMPOS,
    order: "slug",
    ...(slug ? { slug: `eq.${slug}` } : {}),
  }).toString();
  const resposta = await buscar(url, {
    headers: { apikey: chave, authorization: `Bearer ${chave}` },
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!resposta.ok) {
    throw new Error(`instancias_oficiais respondeu ${resposta.status}`);
  }
  return z.array(InstanciaCatalogo).parse(await resposta.json());
}
