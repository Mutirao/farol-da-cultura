// Cliente das RPCs de lease e gravação protegida por lease via PostgREST —
// C1.3 do plano de crawlers (migração 20261120000100). Reusa o transporte de
// rpc.ts: a chave de servidor só vai no cabeçalho, nunca em log ou erro.
import { z } from "zod";
import type { EventoColetado } from "./lote.ts";
import {
  type ConexaoServidor,
  chamarRpcPostgrest,
  MAX_EVENTOS,
  Resultado,
} from "./rpc.ts";

export { type ConexaoServidor, resolverUrlSupabase } from "./rpc.ts";

const Concessao = z.object({
  job_run_id: z.number().int(),
  lock_key: z.uuid(),
  expira_em: z.string(),
});
export type Concessao = z.infer<typeof Concessao>;

const Finalizacao = z.object({
  job_run_id: z.number().int(),
  status: z.enum(["succeeded", "partial", "failed", "skipped"]),
  counters: z.unknown(),
});
export type Finalizacao = z.infer<typeof Finalizacao>;

/**
 * Reserva o direito de rastrear uma coleta em rede da fonte, com lease.
 * Lança se a fonte não existir/estiver inativa ou se já houver uma
 * concessão ativa (não expirada) para a mesma fonte.
 */
export async function concederExecucaoColeta(
  conexao: ConexaoServidor,
  sourceSlug: string,
  leaseSegundos = 1080,
): Promise<Concessao> {
  const resultado = await chamarRpcPostgrest(
    conexao,
    "conceder_execucao_coleta",
    {
      p_source_slug: sourceSlug,
      p_lease_segundos: leaseSegundos,
    },
  );
  return Concessao.parse(resultado);
}

/**
 * Grava o lote em `public.events` somente se a lease ainda estiver ativa no
 * banco e a fonte continuar habilitada (mesma transação e lock da concessão).
 */
export async function registrarColetaComLease(
  conexao: ConexaoServidor,
  concessao: Pick<Concessao, "job_run_id" | "lock_key">,
  runKey: string,
  eventos: EventoColetado[],
): Promise<Resultado> {
  if (eventos.length === 0 || eventos.length > MAX_EVENTOS) {
    throw new Error(`lote precisa ter de 1 a ${MAX_EVENTOS} eventos`);
  }
  const resultado = await chamarRpcPostgrest(
    conexao,
    "registrar_coleta_com_lease",
    {
      p_job_run_id: concessao.job_run_id,
      p_lock_key: concessao.lock_key,
      p_run_key: runKey,
      p_eventos: eventos,
    },
    60_000,
  );
  return Resultado.parse(resultado);
}

/**
 * Libera a concessão. Idempotente pelo par (job_run_id, lock_key) para
 * execuções finalizadas pelo próprio worker; lança 55P03 se expirou.
 */
export async function finalizarExecucaoColeta(
  conexao: ConexaoServidor,
  concessao: Pick<Concessao, "job_run_id" | "lock_key">,
  status: Finalizacao["status"],
  counters: Record<string, unknown> = {},
  erro: Record<string, unknown> | null = null,
): Promise<Finalizacao> {
  const resultado = await chamarRpcPostgrest(
    conexao,
    "finalizar_execucao_coleta",
    {
      p_job_run_id: concessao.job_run_id,
      p_lock_key: concessao.lock_key,
      p_status: status,
      p_counters: counters,
      p_error: erro,
    },
  );
  return Finalizacao.parse(resultado);
}
