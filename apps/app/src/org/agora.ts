// A linha do tempo da aba Agora como a tela a recebe de /api/agora. O esquema é o contrato entre a
// rota (src/servidor/agora.ts) e a tela; a lista é pública, sem nada da sessão.
import { t } from "@farol/i18n";
import { z } from "zod";
import { diaNoFuso } from "./fuso";
import { CONTRATO } from "./marca";

const Fonte = z.enum(["agenda", "decidim", "listmonk", "mucua"]);
export type Fonte = z.infer<typeof Fonte>;

const Item = z.object({
  /** Único na lista, ex. "evento/12", "reuniao/3". */
  id: z.string(),
  tipo: z.enum(["evento", "reuniao", "processo", "boletim", "ao-vivo"]),
  titulo: z.string(),
  /** Quando ocorre, em ISO (UTC): é a única chave da ordem. */
  inicio: z.string(),
  /** Quando termina, em ISO (UTC). Ausente: a fonte não diz. */
  fim: z.string().optional(),
  /** Só o dia é conhecido: não há hora para mostrar. */
  diaInteiro: z.boolean().optional(),
  lugar: z.string().optional(),
  url: z.url().optional(),
});
export type Item = z.infer<typeof Item>;

export const Agora = z.object({
  /** Fuso da instância: o dia e a hora de todos os itens são mostrados nele. */
  fuso: z.string(),
  itens: z.array(Item),
  /** Fontes da organização que não responderam a tempo; as outras estão em `itens`. */
  indisponiveis: z.array(Fonte),
});
export type Agora = z.infer<typeof Agora>;

export type Leitura = ({ estado: "pronto" } & Agora) | { estado: "erro" };

/** Nunca lança: sem rede ou sem servidor é um estado da tela. */
export async function lerAgora(
  buscar: (url: string, opcoes: RequestInit) => Promise<Response> = fetch,
): Promise<Leitura> {
  try {
    const resposta = await buscar(`${CONTRATO.dominio.base}/api/agora`, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!resposta.ok) return { estado: "erro" };
    return { estado: "pronto", ...Agora.parse(await resposta.json()) };
  } catch {
    return { estado: "erro" };
  }
}

/**
 * Junta itens seguidos do mesmo dia, sem mudar a ordem. Cada item fica só no dia em que começa: o
 * que cruza a meia-noite não se repete no dia seguinte.
 */
export function porDia(
  itens: Item[],
  fuso: string,
): { dia: string; itens: Item[] }[] {
  const dias: { dia: string; itens: Item[] }[] = [];
  for (const item of itens) {
    const dia = diaNoFuso(Date.parse(item.inicio), fuso);
    const ultimo = dias.at(-1);
    if (ultimo?.dia === dia) ultimo.itens.push(item);
    else dias.push({ dia, itens: [item] });
  }
  return dias;
}

/** "Hoje, quarta-feira, 30 de dezembro"; com o ano quando não é o corrente. */
export function rotuloDoDia(dia: string, agora: number, fuso: string): string {
  const hoje = diaNoFuso(agora, fuso);
  const texto = new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: dia.slice(0, 4) === hoje.slice(0, 4) ? undefined : "numeric",
    timeZone: "UTC",
  });
  return dia === hoje ? t("agora.hoje", { dia: texto }) : texto;
}

/** A hora do item no fuso da instância, com o fim quando a fonte o diz. */
export function rotuloDaHora(item: Item, fuso: string): string {
  const inicio = Date.parse(item.inicio);
  const hora = (ms: number) =>
    new Date(ms).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: fuso,
    });
  const data = (ms: number) =>
    new Date(ms).toLocaleDateString("pt-BR", { timeZone: fuso });
  if (item.tipo === "ao-vivo")
    return t("agora.noArDesde", { hora: hora(inicio) });
  const fim = item.fim ? Date.parse(item.fim) : null;
  if (item.diaInteiro) {
    // O fim é o primeiro instante depois do último dia.
    const ultimo = fim === null ? null : data(fim - 1);
    return ultimo && ultimo !== data(inicio)
      ? t("agora.ateDia", { dia: ultimo })
      : "";
  }
  if (fim === null) return hora(inicio);
  return diaNoFuso(inicio, fuso) === diaNoFuso(fim, fuso)
    ? t("agora.mesmoDia", { inicio: hora(inicio), fim: hora(fim) })
    : t("agora.outroDia", {
        inicio: hora(inicio),
        dia: data(fim),
        fim: hora(fim),
      });
}

/** Já começou e ainda não terminou. Só muda a marca na tela, nunca a posição. */
export const acontecendo = (item: Item, agora: number): boolean =>
  item.tipo === "ao-vivo" ||
  (item.fim !== undefined &&
    Date.parse(item.inicio) <= agora &&
    Date.parse(item.fim) > agora);
