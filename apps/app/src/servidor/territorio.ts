// As organizações e núcleos da aba Território: os agentes da API pública do Mapas (MapasCulturais)
// que estão no recorte declarado no contrato da organização. Só no servidor, só leitura pública: sem
// cookie, sem token e sem a sessão de quem pede.
import { z } from "zod";
import type { Organizacao } from "../org/territorio";
import { buscar } from "./buscar";

const PRAZO_MS = 3000;
const POR_PAGINA = 200;
const MAX_PAGINAS = 20;

export type RecorteMapas = { subsite: number; tipos: number[] };

const coordenada = z.coerce.number();
const Agentes = z.array(
  z.object({
    id: z.number().int(),
    name: z.string(),
    type: z.object({ id: z.coerce.number() }),
    subsite: z.coerce.number().nullish(),
    shortDescription: z.string().nullish(),
    location: z
      .object({ latitude: coordenada, longitude: coordenada })
      .nullish(),
    En_Municipio: z.string().nullish(),
    En_Estado: z.string().nullish(),
    singleUrl: z.string().nullish(),
  }),
);

const SELECT =
  "id,name,type,subsite,shortDescription,location,En_Municipio,En_Estado,singleUrl";

/**
 * O filtro vai na consulta e é conferido de novo em cada agente: se a API ignorar um parâmetro,
 * ninguém de fora do recorte chega à resposta. Lança erro se o Mapas falhar ou passar do prazo.
 */
export async function organizacoesDoRecorte(
  url: string,
  recorte: RecorteMapas,
): Promise<Organizacao[]> {
  const signal = AbortSignal.timeout(PRAZO_MS);
  const lista: Organizacao[] = [];
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    const consulta = new URLSearchParams({
      "@select": SELECT,
      "@order": "name ASC",
      "@limit": String(POR_PAGINA),
      "@page": String(pagina),
      _subsiteId: `EQ(${recorte.subsite})`,
      type: `IN(${recorte.tipos.join(",")})`,
    });
    const r = await buscar(`${url}/api/agent/find?${consulta}`, {
      headers: { accept: "application/json" },
      signal,
    });
    if (!r.ok) throw new Error(`Mapas respondeu ${r.status}`);
    const agentes = Agentes.parse(await r.json());
    for (const a of agentes) {
      if (a.subsite !== recorte.subsite || !recorte.tipos.includes(a.type.id))
        continue;
      const { latitude = 0, longitude = 0 } = a.location ?? {};
      const cidade = [a.En_Municipio, a.En_Estado].filter(Boolean).join(", ");
      const link = a.singleUrl ?? "";
      lista.push({
        id: a.id,
        nome: a.name,
        ...(a.shortDescription ? { descricao: a.shortDescription } : {}),
        ...(cidade ? { cidade } : {}),
        // O Mapas devolve 0,0 para quem não marcou (ou não publica) a localização.
        ...(latitude || longitude ? { latitude, longitude } : {}),
        ...(/^https?:\/\//.test(link) ? { url: link } : {}),
      });
    }
    if (agentes.length < POR_PAGINA) return lista;
  }
  throw new Error(`mais de ${MAX_PAGINAS} páginas de agentes`);
}
