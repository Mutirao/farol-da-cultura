// Procedência do evento (ADR-0010 D3): quem registrou o evento no próprio Mapa, por regra de cada
// instância. O rótulo é gravado em `eventos.procedencia` (slug) e `eventos.procedencia_nome`.
// Agente individual não tem rótulo e o nome dele nunca é lido nem gravado: devolve null.

export type Procedencia = { procedencia: string; procedencia_nome: string };

type Regra = Procedencia & { agente?: number; subsite?: number };

type Config = {
  /** Primeira que casar vence: o agente dono antes do subsite. */
  regras: readonly Regra[];
  /** Toda a instância tem um só publicador (a Rede das Artes é da Funarte; o mapas.tec.br é "Mapas Tec BR"). */
  padrao?: Procedencia;
  /** Subsite sem regra vira `subsite-<id>` com o nome dele (subsites municipais do Ceará). */
  porSubsite?: boolean;
  /**
   * Selo de destaque (plano 12/12 §2): o parceiro aplica o selo na própria instância e o evento
   * ganha vitrine no Farol. Nome do selo, porque `seals` das ocorrências traz nomes, não IDs.
   */
  selosDestaque?: readonly string[];
};

const secultfor = {
  procedencia: "secultfor",
  procedencia_nome: "Secult Fortaleza",
};

// shortcut: regras no código, por instância. Passam para o catálogo quando uma instância trouxer
// agentes demais para um deploy por rótulo; o mapas.tec.br ganha as dele (dono = scraper) com a fila.
const CONFIG: Record<string, Config> = {
  "mapa-cultural-ce": {
    selosDestaque: ["Destaque Farol da Cultura", "Destaque Cultura.CE"],
    regras: [
      { agente: 24944, ...secultfor },
      { subsite: 77, ...secultfor },
      {
        agente: 162648,
        procedencia: "cultura-ce",
        procedencia_nome: "Cultura.CE",
      },
      {
        agente: 171686,
        procedencia: "agenda-farol",
        procedencia_nome: "Agenda Farol",
      },
    ],
    porSubsite: true,
  },
  "rede-das-artes": {
    regras: [],
    selosDestaque: [],
    padrao: {
      procedencia: "rede-das-artes",
      procedencia_nome: "Funarte · Rede das Artes",
    },
  },
  // Rótulo único da instância (decisão 12/12): o que diferencia na vitrine é o selo de destaque.
  // Exceção: o subsite da Rede (id 2) é o recorte da organização `rede` (ADR-0015).
  "mapas-tec-br": {
    regras: [
      {
        subsite: 2,
        procedencia: "rede-soberania-digital",
        procedencia_nome: "Rede pela Soberania Digital",
      },
    ],
    selosDestaque: ["Farol Destaque"],
    padrao: {
      procedencia: "mapas-tec-br",
      procedencia_nome: "Mapas Tec BR",
    },
  },
};

const NOME_MAX = 80;

/** Procedência do evento na instância, ou null (instância sem regra, agente individual). */
export function procedenciaDe(
  instancia: string,
  evento: {
    owner?: number | null | undefined;
    subsite?:
      | { id: number; name?: string | null | undefined }
      | null
      | undefined;
  },
): Procedencia | null {
  const config = Object.hasOwn(CONFIG, instancia) ? CONFIG[instancia] : null;
  if (!config) return null;
  for (const { agente, subsite, ...rotulo } of config.regras) {
    if (
      (agente !== undefined && agente === evento.owner) ||
      (subsite !== undefined && subsite === evento.subsite?.id)
    )
      return rotulo;
  }
  if (config.padrao) return config.padrao;
  const nome = evento.subsite?.name?.trim().slice(0, NOME_MAX);
  return config.porSubsite && evento.subsite && nome
    ? { procedencia: `subsite-${evento.subsite.id}`, procedencia_nome: nome }
    : null;
}

/** True quando uma das ocorrências do evento traz um selo de destaque da instância. */
export function destaqueDe(
  instancia: string,
  nomesDeSelos: readonly (string | null | undefined)[],
): boolean {
  const config = Object.hasOwn(CONFIG, instancia) ? CONFIG[instancia] : null;
  const selos = config?.selosDestaque ?? [];
  return (
    selos.length > 0 &&
    nomesDeSelos.some((nome) => nome != null && selos.includes(nome))
  );
}
