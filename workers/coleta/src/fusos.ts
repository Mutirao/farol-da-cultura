// shortcut: um fuso por UF. Município de borda (oeste do AM, por exemplo) fica no fuso do estado;
// subir para fuso por município só se uma fonte trouxer evento nessas áreas.
const FUSO_POR_UF = {
  AC: "America/Rio_Branco",
  AL: "America/Maceio",
  AM: "America/Manaus",
  AP: "America/Belem",
  BA: "America/Bahia",
  CE: "America/Fortaleza",
  DF: "America/Sao_Paulo",
  ES: "America/Sao_Paulo",
  GO: "America/Sao_Paulo",
  MA: "America/Fortaleza",
  MG: "America/Sao_Paulo",
  MS: "America/Campo_Grande",
  MT: "America/Cuiaba",
  PA: "America/Belem",
  PB: "America/Fortaleza",
  PE: "America/Recife",
  PI: "America/Fortaleza",
  PR: "America/Sao_Paulo",
  RJ: "America/Sao_Paulo",
  RN: "America/Fortaleza",
  RO: "America/Porto_Velho",
  RR: "America/Boa_Vista",
  RS: "America/Sao_Paulo",
  SC: "America/Sao_Paulo",
  SE: "America/Maceio",
  SP: "America/Sao_Paulo",
  TO: "America/Araguaina",
} as const;

/** Fuso IANA da UF ("SC", "sc "); null quando não é uma UF conhecida (quem chama usa o padrão da instância). */
export function fusoDaUF(uf: string | null | undefined): string | null {
  const chave = uf?.trim().toUpperCase();
  return chave && Object.hasOwn(FUSO_POR_UF, chave)
    ? FUSO_POR_UF[chave as keyof typeof FUSO_POR_UF]
    : null;
}
