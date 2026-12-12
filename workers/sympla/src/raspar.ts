// Orquestrador de rede do Sympla — C1.2 do plano de crawlers
// (docs/plans/2026-11-19-gitnexus-plan-crawler-quatro-fontes.md §3/§10).
// Entrada → descoberta paginada → detalhe → relatório, sem Chromium e sem
// gravação: RPC/persistência é C1.3. Modo fixture por padrão — quem chama
// decide a política e o transporte; nada aqui faz GET de verdade sem que o
// chamador injete `buscar` (teste) ou aceite a política real de `http.ts`.
import {
  buscarComPolitica,
  type PoliticaBusca,
  type ResultadoBusca,
} from "./http.ts";
import { type EventoColetado, type Issue, montarLote } from "./lote.ts";
import { canonicalDaPagina, parseEventPage } from "./sympla.ts";
import {
  combinarPaginas,
  interpretarPaginaListagem,
  type PaginaListagemInterpretada,
  type RelatorioDescoberta,
} from "./sympla-descoberta.ts";
import type { RawEvent } from "./tipos.ts";

/** Resultado de busca que não é "ok", preservado sem alteração no relatório. */
export type MotivoParada = Exclude<ResultadoBusca, { tipo: "ok" }>;

export interface RelatorioRaspagem {
  descoberta: RelatorioDescoberta;
  /**
   * Por que a descoberta por páginas parou de buscar antes do limite —
   * `null` quando todas as páginas buscadas responderam `ok` (o término em
   * si, página repetida/fim explícito/limite, está em `descoberta.termino`).
   */
  paradaDescoberta: MotivoParada | null;
  /** Por que a busca de detalhes foi interrompida antes do fim (429/403). */
  paradaDetalhes: MotivoParada | null;
  /** Quantos candidatos tiveram detalhe tentado (respeita `limiteDetalhes`). */
  detalhesTentados: number;
  eventos: EventoColetado[];
  issues: Issue[];
}

export type StatusRaspagem = "succeeded" | "partial" | "failed";

/** 429 e 403 são sinal da origem para encerrar novas chamadas imediatamente. */
function devePararOrigem(motivo: MotivoParada | null): boolean {
  return (
    motivo !== null &&
    (motivo.tipo === "limite_de_taxa" ||
      (motivo.tipo === "bloqueado" && motivo.codigoHttp === 403))
  );
}

/**
 * Classifica o relatório em status de execução, código de saída (0/2/1) e
 * resumo compacto de erro para persistência/painel.
 */
export function avaliarRelatorio(relatorio: RelatorioRaspagem): {
  status: StatusRaspagem;
  codigoSaida: 0 | 1 | 2;
  erro: Record<string, unknown> | null;
} {
  const todosDetalhesTentados =
    relatorio.detalhesTentados === relatorio.descoberta.candidatos.length;
  const completo =
    !relatorio.paradaDescoberta &&
    !relatorio.paradaDetalhes &&
    relatorio.descoberta.cobertaCompleta &&
    todosDetalhesTentados &&
    relatorio.issues.length === 0 &&
    relatorio.eventos.length > 0;

  const status: StatusRaspagem = completo
    ? "succeeded"
    : relatorio.eventos.length > 0
      ? "partial"
      : "failed";

  const codigoSaida: 0 | 1 | 2 =
    status === "succeeded" ? 0 : status === "partial" ? 2 : 1;

  const erro: Record<string, unknown> | null =
    status === "succeeded"
      ? null
      : {
          ...(relatorio.paradaDescoberta
            ? { paradaDescoberta: relatorio.paradaDescoberta }
            : {}),
          ...(relatorio.paradaDetalhes
            ? { paradaDetalhes: relatorio.paradaDetalhes }
            : {}),
          termino: relatorio.descoberta.termino,
          detalhesNaoTentados:
            relatorio.descoberta.candidatos.length - relatorio.detalhesTentados,
          totalIssues: relatorio.issues.length,
          amostraIssues: relatorio.issues.slice(0, 5),
        };

  return { status, codigoSaida, erro };
}

export interface OpcoesRaspagem {
  limitePaginas: number;
  limiteDetalhes: number;
  agora?: Date;
  /** Injeção de teste: substitui `buscarComPolitica` inteiramente. */
  buscar?: (url: string) => Promise<ResultadoBusca>;
  /** Só usada quando `buscar` não é informado. */
  politica?: Partial<PoliticaBusca>;
  /**
   * Espera mínima entre requisições sucessivas à mesma fonte (ms). `0`
   * (padrão) não espera — correto para fixture/loopback, nunca para rede
   * real. Rede real deve passar o intervalo da política de origem (plano
   * §6.2: 1 conexão ativa por origem, mínimo 6000 ms).
   */
  intervaloMs?: number;
  /** Só usada quando `intervaloMs > 0`; injeção de teste evita espera real. */
  dormir?: (ms: number) => Promise<void>;
}

/**
 * Descobre, pagina e busca detalhe de uma listagem Sympla, devolvendo o
 * mesmo par `eventos`/`issues` de `prepararColeta` (coleta.ts), agora vindo
 * de rede em vez de arquivo. Falha de rede num detalhe é issue de
 * `"leitura"` — mesmo código que `prepararColeta` usa para arquivo
 * ilegível: a causa (arquivo vs. rede) não muda a classificação.
 */
export async function rasparListagem(
  urlInicial: string,
  opcoes: OpcoesRaspagem,
): Promise<RelatorioRaspagem> {
  const buscarBase =
    opcoes.buscar ?? ((url: string) => buscarComPolitica(url, opcoes.politica));
  const intervaloMs = opcoes.intervaloMs ?? 0;
  const dormir =
    opcoes.dormir ??
    ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let chamouAntes = false;
  async function buscar(url: string): Promise<ResultadoBusca> {
    if (intervaloMs > 0) {
      if (chamouAntes) await dormir(intervaloMs);
      chamouAntes = true;
    }
    return buscarBase(url);
  }
  const agora = opcoes.agora ?? new Date();

  const paginas: PaginaListagemInterpretada[] = [];
  const urlsVistas = new Set<string>();
  const candidatosVistos = new Set<string>();
  let paradaDescoberta: MotivoParada | null = null;
  let urlAtual: string | null = urlInicial;

  for (let i = 0; i < opcoes.limitePaginas && urlAtual; i++) {
    if (urlsVistas.has(urlAtual)) break;
    urlsVistas.add(urlAtual);
    const resultado = await buscar(urlAtual);
    if (resultado.tipo !== "ok") {
      paradaDescoberta = resultado;
      break;
    }
    const interpretada = interpretarPaginaListagem(resultado.corpo);
    paginas.push(interpretada);
    const teveNovo = interpretada.candidatosSympla.some(
      (c) => !candidatosVistos.has(c),
    );
    for (const c of interpretada.candidatosSympla) candidatosVistos.add(c);
    if (!teveNovo && interpretada.candidatosSympla.length > 0) break;
    urlAtual = interpretada.proximaPaginaUrl;
  }

  const descoberta = combinarPaginas(paginas, opcoes.limitePaginas);
  const candidatos = devePararOrigem(paradaDescoberta)
    ? []
    : descoberta.candidatos.slice(0, opcoes.limiteDetalhes);

  const raws: RawEvent[] = [];
  const issuesDeDetalhe: Issue[] = [];
  let paradaDetalhes: MotivoParada | null = null;
  let detalhesTentados = 0;
  for (const url of candidatos) {
    detalhesTentados += 1;
    const resultado = await buscar(url);
    if (resultado.tipo !== "ok") {
      issuesDeDetalhe.push({
        origem: url,
        etapa: "leitura",
        motivo: `detalhe_${resultado.tipo}`,
      });
      if (devePararOrigem(resultado)) {
        paradaDetalhes = resultado;
        break;
      }
      continue;
    }
    const raw = parseEventPage(
      resultado.corpo,
      canonicalDaPagina(resultado.corpo) ?? url,
    );
    if (raw) raws.push(raw);
    else
      issuesDeDetalhe.push({
        origem: url,
        etapa: "pagina",
        motivo: "pagina_nao_interpretavel",
      });
  }

  const lote = montarLote(raws, agora);
  return {
    descoberta,
    paradaDescoberta,
    paradaDetalhes,
    detalhesTentados,
    eventos: lote.eventos,
    issues: [...issuesDeDetalhe, ...lote.issues],
  };
}
