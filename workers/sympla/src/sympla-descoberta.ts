// Descoberta paginada da listagem Sympla — C1.1/C1.2 do plano de crawlers
// (docs/plans/2026-11-19-gitnexus-plan-crawler-quatro-fontes.md §4, 1º
// Sympla; §10 arquivos previstos). Pura, sem rede: lê HTML de listagem já
// obtido e caracteriza candidatos e término. Não decide cobertura sozinha —
// isso é do relatório de coleta (U2.2) depois de comparar com o recorte.
// HTML da fonte é dado não confiável; nada dele é executado.
import { canonicalEventUrl } from "./sympla.ts";

/** Página de listagem já interpretada, sem nenhum estado entre páginas. */
export interface PaginaListagemInterpretada {
  /** URLs únicas de evento do Sympla encontradas nesta página, na ordem. */
  candidatosSympla: string[];
  /**
   * Âncoras com formato de link de detalhe (`/evento/<slug>/<id>`) fora do
   * host do Sympla — família Bileto e afins, contadas sem requisitar o host.
   */
  foraDoNamespace: number;
  /**
   * URL absoluta da próxima página, resolvida do primeiro `rel="next"`
   * encontrado; `null` quando a página não traz um. Quem decide se segue
   * esse link é o orquestrador de rede (`raspar.ts`), não este módulo.
   */
  proximaPaginaUrl: string | null;
}

const ORIGEM_SYMPLA = "https://www.sympla.com.br";
// `[^>]*` é suficiente para os atributos sintéticos das fixtures; markup real
// confirma ou ajusta esta forma em C1.2/C1.4, antes de qualquer tráfego vivo.
const ANCORA = /<a\b[^>]*\bhref="([^"]+)"[^>]*>/gi;
const TEM_REL_NEXT = /\brel="(?:[^"]*\s)?next(?:\s[^"]*)?"/i;
// Forma de link de detalhe por caminho, independente de host: decide se uma
// âncora entra na contagem (Sympla ou fora do namespace); o resto é ignorado
// (menu, paginação, rodapé), para não inflar "fora do namespace" com ruído.
const CAMINHO_DETALHE = /^\/evento\/[a-z0-9-]+\/\d+\/?$/i;

/**
 * Interpreta uma página de listagem já obtida. Não pagina, não navega e não
 * decide fim do percurso: isso é tarefa de `combinarPaginas`/`raspar.ts`,
 * que veem a sequência completa de páginas já buscadas.
 */
export function interpretarPaginaListagem(
  html: string,
): PaginaListagemInterpretada {
  const vistos = new Set<string>();
  const candidatosSympla: string[] = [];
  let foraDoNamespace = 0;
  let proximaPaginaUrl: string | null = null;

  for (const match of html.matchAll(ANCORA)) {
    const href = match[1];
    if (!href) continue;

    if (proximaPaginaUrl === null && TEM_REL_NEXT.test(match[0])) {
      try {
        const proxima = new URL(href, ORIGEM_SYMPLA);
        if (
          proxima.protocol === "https:" &&
          proxima.hostname === "www.sympla.com.br"
        ) {
          proximaPaginaUrl = proxima.toString();
        }
      } catch {
        // Link de paginação com href inválido: segue sem próxima página.
      }
    }

    let caminho: string;
    try {
      caminho = new URL(href, ORIGEM_SYMPLA).pathname;
    } catch {
      continue;
    }
    if (!CAMINHO_DETALHE.test(caminho)) continue;

    const canonical = canonicalEventUrl(href);
    if (canonical) {
      if (!vistos.has(canonical)) {
        vistos.add(canonical);
        candidatosSympla.push(canonical);
      }
    } else {
      foraDoNamespace += 1;
    }
  }

  return { candidatosSympla, foraDoNamespace, proximaPaginaUrl };
}

/**
 * Como o percurso de várias páginas parou. `limite_atingido` e
 * `pagina_repetida` são sempre cobertura parcial — nunca "acabou o limite,
 * então completou" (plano §6.2).
 */
export type TerminoDescoberta =
  | "fim_explicito"
  | "pagina_repetida"
  | "limite_atingido";

export interface RelatorioDescoberta {
  /** URLs únicas de evento do Sympla, na ordem em que apareceram. */
  candidatos: string[];
  /** Soma de âncoras fora do namespace Sympla em todas as páginas lidas. */
  foraDoNamespace: number;
  paginasProcessadas: number;
  termino: TerminoDescoberta;
  /** `false` sempre que `termino !== "fim_explicito"`. */
  cobertaCompleta: boolean;
}

/**
 * Agrega páginas já interpretadas, na ordem em que foram buscadas. Página
 * sem candidato novo é sinal de repetição (fim do percurso), não de que a
 * fonte ficou vazia; o relatório reflete isso em `termino`/`cobertaCompleta`,
 * nunca em zero anômalo silencioso.
 */
export function combinarPaginas(
  paginas: readonly PaginaListagemInterpretada[],
  limitePaginas: number,
): RelatorioDescoberta {
  const vistos = new Set<string>();
  const candidatos: string[] = [];
  let foraDoNamespace = 0;
  let paginasProcessadas = 0;
  let termino: TerminoDescoberta = "limite_atingido";

  for (const pagina of paginas) {
    paginasProcessadas += 1;
    foraDoNamespace += pagina.foraDoNamespace;

    const novosNestaPagina = pagina.candidatosSympla.filter(
      (candidato) => !vistos.has(candidato),
    );
    for (const candidato of novosNestaPagina) vistos.add(candidato);
    candidatos.push(...novosNestaPagina);

    if (novosNestaPagina.length === 0 && pagina.candidatosSympla.length > 0) {
      termino = "pagina_repetida";
      break;
    }
    if (!pagina.proximaPaginaUrl) {
      termino = "fim_explicito";
      break;
    }
    if (paginasProcessadas >= limitePaginas) {
      termino = "limite_atingido";
      break;
    }
  }

  return {
    candidatos,
    foraDoNamespace,
    paginasProcessadas,
    termino,
    cobertaCompleta: termino === "fim_explicito",
  };
}
