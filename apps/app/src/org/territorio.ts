// O que a rota /api/territorio entrega à aba Território: as organizações e núcleos do recorte, já
// filtrados no servidor. Os espaços da aba vêm da agenda (AgendaProvider), como no Mapa.
import { z } from "zod";
import { CONTRATO } from "./marca";

const Organizacao = z.object({
  id: z.number(),
  nome: z.string(),
  descricao: z.string().optional(),
  cidade: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  url: z.string().optional(),
});
export type Organizacao = z.infer<typeof Organizacao>;

const Territorio = z.object({ organizacoes: z.array(Organizacao) });

export type Leitura =
  | { estado: "pronto"; organizacoes: Organizacao[] }
  | { estado: "erro" };

/** Lê a rota do próprio app. Nunca lança. */
export async function lerTerritorio(
  buscar: (url: string, opcoes: RequestInit) => Promise<Response> = fetch,
): Promise<Leitura> {
  try {
    const resposta = await buscar(`${CONTRATO.dominio.base}/api/territorio`, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!resposta.ok) return { estado: "erro" };
    return { estado: "pronto", ...Territorio.parse(await resposta.json()) };
  } catch {
    return { estado: "erro" };
  }
}
