// Os próximos eventos do recorte da organização como a tela Início os recebe de /api/agenda. O
// esquema é o contrato entre a rota (src/servidor/agenda.ts) e a tela; a lista é pública, sem
// nada da sessão.
import { z } from "zod";
import { CONTRATO } from "./marca";

const Evento = z.object({
  /** @id do contrato JSON-LD do Farol, ex. "evento/12". */
  id: z.string(),
  nome: z.string(),
  /** ISO da próxima ocorrência futura. */
  inicio: z.string(),
  lugar: z.string().optional(),
  url: z.url(),
});
export type Evento = z.infer<typeof Evento>;

export const Agenda = z.object({
  eventos: z.array(Evento),
  /** Base dos links do Farol (agenda completa). */
  farol: z.url(),
});
export type Agenda = z.infer<typeof Agenda>;

const Falha = z.object({ farol: z.url() });

export type Leitura =
  | ({ estado: "pronto" } & Agenda)
  /** `farol` é o endereço dele, quando a rota do app respondeu. */
  | { estado: "erro"; farol: string | null };

/** Nunca lança: a falha do Farol (ou da rede) é um estado da tela. */
export async function lerAgenda(
  buscar: (url: string, opcoes: RequestInit) => Promise<Response> = fetch,
): Promise<Leitura> {
  try {
    const resposta = await buscar(`${CONTRATO.dominio.base}/api/agenda`, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    const corpo: unknown = await resposta.json();
    if (!resposta.ok)
      return { estado: "erro", farol: Falha.parse(corpo).farol };
    const agenda = Agenda.parse(corpo);
    return { estado: "pronto", ...agenda };
  } catch {
    return { estado: "erro", farol: null };
  }
}
