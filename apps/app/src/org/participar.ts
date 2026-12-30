// Os espaços abertos do Decidim como a tela Participar os recebe de /api/espacos. O esquema é o
// contrato entre a rota (src/servidor/decidim.ts) e a tela; a lista é pública, sem nada da sessão.
import { z } from "zod";
import { CONTRATO } from "./marca";

const Item = z.object({ id: z.string(), titulo: z.string(), url: z.url() });

const Espaco = z.object({
  tipo: z.enum(["processes", "assemblies"]),
  id: z.string(),
  slug: z.string(),
  titulo: z.string(),
  url: z.url(),
  criar: z.array(
    z.object({
      tipo: z.enum(["proposals", "debates", "meetings"]),
      url: z.url(),
    }),
  ),
  debates: z.array(Item),
  /** `quando` é o início da reunião, em ISO. */
  reunioes: z.array(Item.extend({ quando: z.string() })),
});

export const Espacos = z.object({
  decidim: z.url(),
  processos: z.array(Espaco),
  assembleias: z.array(Espaco),
});

export type Espaco = z.infer<typeof Espaco>;
export type Espacos = z.infer<typeof Espacos>;

const Falha = z.object({ decidim: z.url() });

export type Leitura =
  | ({ estado: "pronto" } & Espacos)
  /** `decidim` é o endereço dele, quando a rota do app respondeu. */
  | { estado: "erro"; decidim: string | null };

/** Nunca lança: a falha do Decidim (ou da rede) é um estado da tela. */
export async function lerEspacos(
  buscar: (url: string, opcoes: RequestInit) => Promise<Response> = fetch,
): Promise<Leitura> {
  try {
    const resposta = await buscar(`${CONTRATO.dominio.base}/api/espacos`, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    const corpo: unknown = await resposta.json();
    if (!resposta.ok)
      return { estado: "erro", decidim: Falha.parse(corpo).decidim };
    return { estado: "pronto", ...Espacos.parse(corpo) };
  } catch {
    return { estado: "erro", decidim: null };
  }
}
