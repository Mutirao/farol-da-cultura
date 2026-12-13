// Mapeamento puro das linhas agregadas por `public.resumo_cobertura_fontes()`
// para os cards do dashboard de cobertura do painel.
export type StatusExecucao =
  | "running"
  | "succeeded"
  | "partial"
  | "failed"
  | "skipped";

export interface LinhaCoberturaRpc {
  slug: string | null;
  nome: string;
  running: number | string;
  succeeded: number | string;
  partial: number | string;
  failed: number | string;
  skipped: number | string;
  ultima_execucao: string | null;
  ultimo_erro_em: string | null;
  ultimo_erro_detalhe: unknown;
}

export interface ResumoFonte {
  /** `null` agrupa execuções sem fonte vinculada. */
  slug: string | null;
  nome: string;
  porStatus: Record<StatusExecucao, number>;
  ultimaExecucao: string;
  ultimoErro: { em: string; detalhe: unknown } | null;
}

/** Converte e ordena o retorno da RPC por `ultima_execucao` (numérico, independente de fuso/fração). */
export function lerResumosCobertura(
  linhas: readonly LinhaCoberturaRpc[],
): ResumoFonte[] {
  return (
    linhas
      .map((linha) => ({
        slug: linha.slug,
        nome: linha.nome || "Sem fonte",
        porStatus: {
          running: Number(linha.running) || 0,
          succeeded: Number(linha.succeeded) || 0,
          partial: Number(linha.partial) || 0,
          failed: Number(linha.failed) || 0,
          skipped: Number(linha.skipped) || 0,
        },
        ultimaExecucao: linha.ultima_execucao ?? "",
        ultimoErro:
          linha.ultimo_erro_em && linha.ultimo_erro_detalhe != null
            ? { em: linha.ultimo_erro_em, detalhe: linha.ultimo_erro_detalhe }
            : null,
      }))
      // Sem data (fonte que nunca executou) vai para o fim.
      .sort(
        (a, b) =>
          (Date.parse(b.ultimaExecucao) || 0) -
          (Date.parse(a.ultimaExecucao) || 0),
      )
  );
}
