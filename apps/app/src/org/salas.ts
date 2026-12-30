// Nome da sala de conversa de um espaço ou item do Decidim (`processo-7`), o mesmo do app Astro.
// Item `processes`/`debates`/`meetings`/`assemblies` vira `<tipo>-<id>`; a sala é montada no XMPP
// como `<sala>@salas.<domínio>` (veja src/org/xmpp.ts).
import type { Espaco } from "./participar";

const TIPOS_SALA = {
  processes: "processo",
  assemblies: "assembleia",
  debates: "debate",
  meetings: "reuniao",
} as const;

export type TipoSala = keyof typeof TIPOS_SALA;

export const salaDe = (tipo: TipoSala, id: string | number): string =>
  `${TIPOS_SALA[tipo]}-${id}`;

const SALA_RE = /^(processo|assembleia|debate|reuniao)-[1-9]\d{0,9}$/;

/** Só ids positivos do Decidim: o resto é recusado antes de virar JID. */
export const salaValida = (s: string | null | undefined): s is string =>
  !!s && SALA_RE.test(s);

/** O título do espaço, debate ou reunião que a sala representa; `null` se não for de um aberto. */
export function tituloDaSala(
  espacos: { processos: Espaco[]; assembleias: Espaco[] },
  sala: string,
): string | null {
  for (const e of [...espacos.processos, ...espacos.assembleias]) {
    if (salaDe(e.tipo, e.id) === sala) return e.titulo;
    for (const d of e.debates)
      if (salaDe("debates", d.id) === sala) return d.titulo;
    for (const m of e.reunioes)
      if (salaDe("meetings", m.id) === sala) return m.titulo;
  }
  return null;
}
