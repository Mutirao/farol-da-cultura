// Marca por organização do kit soberano (ADR-0015, P2). `farol` são os tokens gerados, sem
// cópia; as demais trocam só os papéis da marca. Superfícies, texto e bordas são os mesmos.
import { type ColorToken, colors, palette } from "../dist/native";

export type Cores = Record<ColorToken, string>;
export type Marca = {
  nome: string;
  cores: Record<"light" | "dark", Cores>;
  /** Os três círculos do rodapé das boas-vindas. */
  circulos: readonly [string, string, string];
  /** Cor da faixa sob o cabeçalho; null usa a arte geométrica do Farol. */
  faixa: string | null;
};

// `cor`, `cor_clara` e `destaque` de org/rede.json, a configuração da Rede no app do kit.
const REDE = { cor: "#1F6F4A", corClara: "#E3EFE7", destaque: "#D99A1E" };
const { neutral } = palette;

const redeComum = {
  primary: REDE.cor,
  primaryForeground: neutral["0"],
  ring: REDE.cor,
  brand: REDE.cor,
  hero: REDE.cor,
  heroForeground: neutral["0"],
  sun: REDE.destaque,
  sunForeground: neutral["950"],
  splashBackground: REDE.corClara,
  splashForeground: REDE.cor,
  splashButton: neutral["950"],
  splashButtonForeground: neutral["0"],
};

export const marcas: Record<string, Marca> = {
  farol: {
    nome: "Farol da Cultura",
    cores: { light: colors.light, dark: colors.dark },
    circulos: [
      palette.farol.orange,
      palette.farol.yellow,
      palette.farol.green500,
    ],
    faixa: null,
  },
  rede: {
    nome: "Rede pela Soberania Digital",
    cores: {
      light: {
        ...colors.light,
        ...redeComum,
        brandInk: REDE.cor,
        brandLink: REDE.cor,
        highlight: REDE.cor,
      },
      // O verde não tem contraste de texto no fundo escuro: link e destaque usam os tons claros.
      dark: {
        ...colors.dark,
        ...redeComum,
        brandLink: REDE.corClara,
        highlight: REDE.destaque,
      },
    },
    circulos: [REDE.destaque, REDE.cor, neutral["0"]],
    faixa: REDE.destaque,
  },
};

/** Marca de uma organização; sem marca cadastrada é erro, nunca a marca do Farol. */
export function marcaDaOrg(org: string | null): Marca {
  const marca = marcas[org ?? "farol"];
  if (!marca) throw new Error(`organização sem marca: ${org}`);
  return marca;
}
