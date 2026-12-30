// Dias e horas no fuso da instância da organização (o `fuso` do contrato), nunca no do aparelho nem
// no do servidor. Puro: serve às rotas de servidor e às telas.

const SO_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;
const SEM_FUSO =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;

/** Diferença entre o relógio do fuso e o UTC naquele instante, em ms. */
function deslocamento(ms: number, fuso: string): number {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: fuso,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(ms)
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<string, number>;
  const relogio = Date.UTC(
    partes.year ?? 0,
    (partes.month ?? 1) - 1,
    partes.day,
    partes.hour,
    partes.minute,
    partes.second,
  );
  return relogio - Math.floor(ms / 1000) * 1000;
}

/** Instante em que o relógio do fuso marca `relogio` (escrito como se fosse UTC). */
function doRelogio(relogio: number, fuso: string): number {
  const perto = relogio - deslocamento(relogio, fuso);
  return relogio - deslocamento(perto, fuso);
}

/**
 * Lê uma data ISO de uma fonte. Com deslocamento (ou Z) o instante já está dito; sem ele, vale o
 * relógio do fuso da instância; só o dia (`2026-12-30`) é a meia-noite dele, com `diaInteiro`.
 * null é data ausente ou inválida.
 */
export function instante(
  valor: string | null | undefined,
  fuso: string,
): { ms: number; diaInteiro: boolean } | null {
  if (!valor) return null;
  const diaInteiro = SO_DIA.test(valor);
  const semFuso = diaInteiro || SEM_FUSO.test(valor);
  const lido = Date.parse(
    diaInteiro
      ? `${valor}T00:00:00Z`
      : semFuso
        ? `${valor.replace(" ", "T")}Z`
        : valor,
  );
  if (Number.isNaN(lido)) return null;
  return { ms: semFuso ? doRelogio(lido, fuso) : lido, diaInteiro };
}

/** O dia do calendário (`2026-12-30`) em que o instante cai no fuso. */
export function diaNoFuso(ms: number, fuso: string): string {
  return new Date(ms + deslocamento(ms, fuso)).toISOString().slice(0, 10);
}

/** O primeiro instante do dia seguinte ao do instante, no fuso. */
export function fimDoDia(ms: number, fuso: string): number {
  const meiaNoite = Date.parse(`${diaNoFuso(ms, fuso)}T00:00:00Z`);
  return doRelogio(meiaNoite + 86_400_000, fuso);
}
