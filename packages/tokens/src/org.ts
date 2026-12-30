// Contrato de organização do app (ADR-0017, D2): um JSON por organização em `org/<id>.json`, com
// marca, abas, peças, domínio e cliente OIDC. Nada aqui é segredo: o cliente OIDC é público (PKCE).
// O recorte de dados não mora aqui; continua em `public.organizacoes`.
import { z } from "zod";
import { type ColorToken, colors, palette } from "../dist/native";
import farolJson from "../org/farol.json";
import redeJson from "../org/rede.json";

const Hex = z.string().regex(/^#[0-9A-F]{6}$/);

/** Abas que o app sabe mostrar: cada uma tem ícone em `apps/app/src/org/abas.ts` e rota própria. */
const RotaDeAba = z.enum([
  "index",
  "agora",
  "territorio",
  "agenda",
  "mapa",
  "favoritos",
  "conta",
  "participar",
  "conversar",
  "minha-rede",
]);
export type RotaDeAba = z.infer<typeof RotaDeAba>;

/**
 * Peças do kit, pelas seis direções do mapa de 30/12/2026. `xmpp`, `baobaxia`, `decidim` e `mapas`
 * guardam o nome do software com que entraram no contrato (são as Salas, o Acervo, o Participar e o
 * Cadastro). As que entraram depois levam o nome da peça, para a lista não mudar quando o software
 * for trocado: foi o que tirou `nextcloud` daqui.
 */
const Peca = z.enum([
  // Conversar e colaborar
  "xmpp",
  "reuniao",
  "arquivos",
  "senhas",
  "codigo",
  "projetos",
  // Publicar
  "site",
  "publicador",
  "redes-abertas",
  // Transmitir e lembrar
  "tv",
  "baobaxia",
  // Decidir e mapear
  "decidim",
  "mapas",
  "agenda",
  "formularios",
  // Sustentar
  "apoie",
  "campanhas",
  "loja",
  // Formação
  "cursos",
  // Em todas as direções
  "boletins",
  "crm",
]);

function fusoConhecido(fuso: string): boolean {
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: fuso });
    return true;
  } catch {
    return false;
  }
}

const ContratoOrgSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  marca: z.strictObject({
    nome: z.string().min(1),
    /** Como o app se apresenta numa frase ("O app da Rede usa a sua localização…"). */
    sujeito: z.string().min(1),
    /** null: os tokens gerados de `tokens.json` (o Farol), sem troca de cor. */
    cores: z
      .strictObject({ cor: Hex, corClara: Hex, destaque: Hex })
      .nullable(),
  }),
  /** Na ordem em que aparecem na barra. */
  abas: z
    .array(z.strictObject({ rota: RotaDeAba, rotulo: z.string().min(1) }))
    .min(1),
  /** Peças do kit que são da organização. O estado de cada uma (no ar, a construir) não mora aqui. */
  pecas: z.array(Peca),
  /** Endereço web: `https://<host><base>/`. `base` vazia é a raiz do domínio. */
  dominio: z.strictObject({
    host: z.string().min(1),
    base: z.string().regex(/^(\/[a-z0-9-]+)?$/),
  }),
  /** Cliente público no Dex; null é app sem login. */
  oidc: z
    .strictObject({ issuer: z.url(), clientId: z.string().min(1) })
    .nullable(),
  /** Fuso da instância (IANA): em que dia e hora as coisas da aba Agora acontecem. */
  fuso: z.string().refine(fusoConhecido, "fuso desconhecido"),
  /** De onde a aba Agora lê: o endereço público de cada fonte. null: a organização não a usa. */
  fontes: z.strictObject({
    /** Farol: base dos links. O recorte é o de `public.organizacoes`. */
    agenda: z.url().nullable(),
    decidim: z.url().nullable(),
    /** Listmonk: o arquivo público de boletins (`/api/public/archive`). */
    listmonk: z.url().nullable(),
    /**
     * UUID da lista pública que é desta organização no Listmonk. Obrigatório na prática quando a
     * instância serve outras organizações: sem ele o arquivo público traz os boletins de todas.
     * Com ele, só o arquivo daquela lista é lido (`/archive/list/<uuid>.xml`, Listmonk 7).
     */
    listmonkLista: z.uuid().optional(),
    /** Mucua da Baobáxia: quem está no ar (`/api/v3/canais/no-ar`). */
    mucua: z.url().nullable(),
  }),
  /**
   * Quais agentes do Mapas (API pública) são as organizações e núcleos desta organização. As duas
   * dimensões se combinam por E e são obrigatórias, para o filtro nunca virar "todos os agentes".
   * null: a organização não lista agentes.
   */
  recorteMapas: z
    .strictObject({
      /** Id do subsite dela no Mapas. */
      subsite: z.number().int().positive(),
      /** Tipos de agente: 1 é individual, 2 é coletivo. */
      tipos: z.array(z.number().int().positive()).min(1),
    })
    .nullable(),
});
export type ContratoOrg = z.infer<typeof ContratoOrgSchema>;

/** Valida um `org/<id>.json`; campo ausente ou desconhecido é erro. */
export const lerContrato = (bruto: unknown): ContratoOrg =>
  ContratoOrgSchema.parse(bruto);

export const contratos: Record<string, ContratoOrg> = {
  farol: lerContrato(farolJson),
  rede: lerContrato(redeJson),
};

export type Cores = Record<ColorToken, string>;
export type Marca = {
  nome: string;
  cores: Record<"light" | "dark", Cores>;
  /** Os três círculos do rodapé das boas-vindas. */
  circulos: readonly [string, string, string];
  /** Cor da faixa sob o cabeçalho; null usa a arte geométrica do Farol. */
  faixa: string | null;
};

const { neutral } = palette;

/** Sem cores próprias, são os tokens gerados, sem cópia. Com cores, só os papéis da marca mudam. */
function marcaDoContrato({ marca: { nome, cores } }: ContratoOrg): Marca {
  if (!cores)
    return {
      nome,
      cores: { light: colors.light, dark: colors.dark },
      circulos: [
        palette.farol.orange,
        palette.farol.yellow,
        palette.farol.green500,
      ],
      faixa: null,
    };
  const { cor, corClara, destaque } = cores;
  const comum = {
    primary: cor,
    primaryForeground: neutral["0"],
    ring: cor,
    brand: cor,
    hero: cor,
    heroForeground: neutral["0"],
    sun: destaque,
    sunForeground: neutral["950"],
    splashBackground: corClara,
    splashForeground: cor,
    splashButton: neutral["950"],
    splashButtonForeground: neutral["0"],
  };
  return {
    nome,
    cores: {
      light: {
        ...colors.light,
        ...comum,
        brandInk: cor,
        brandLink: cor,
        highlight: cor,
      },
      // A cor da marca não tem contraste de texto no fundo escuro: link e destaque usam os tons claros.
      dark: {
        ...colors.dark,
        ...comum,
        brandLink: corClara,
        highlight: destaque,
      },
    },
    circulos: [destaque, cor, neutral["0"]],
    faixa: destaque,
  };
}

export const marcas: Record<string, Marca> = Object.fromEntries(
  Object.entries(contratos).map(([id, c]) => [id, marcaDoContrato(c)]),
);

function daOrg<T>(tabela: Record<string, T>, org: string | null): T {
  const valor = tabela[org ?? "farol"];
  if (!valor) throw new Error(`organização sem marca: ${org}`);
  return valor;
}

/** Contrato de uma organização; sem JSON cadastrado é erro, nunca o do Farol. */
export const contratoDaOrg = (org: string | null) => daOrg(contratos, org);

/** Marca de uma organização; sem marca cadastrada é erro, nunca a marca do Farol. */
export const marcaDaOrg = (org: string | null) => daOrg(marcas, org);
