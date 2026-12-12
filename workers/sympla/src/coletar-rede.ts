// CLI de coleta em rede do Sympla, fim a fim — C1.3. Encadeia concessão →
// raspagem (modo fixture) → gravação protegida por lease
// (registrar_coleta_com_lease → registrar_coleta_minima) → finalização.
// Tráfego vivo pede política e autorização por fonte (plano §12, pendente) —
// por isso só aceita um manifesto local de fixtures, nunca uma URL ao vivo.
//
//   node src/coletar-rede.ts manifesto.json [--lease-segundos=N]
//     [--limite-paginas=N] [--limite-detalhes=N]
//
// Ambiente: SUPABASE_URL e SUPABASE_SECRET_KEY (mesmas variáveis de
// coletar.ts). Saída: 0 completo, 2 parcial (gravou algo, mas com issue ou
// descoberta incompleta), 1 nada gravado.
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { carregarManifesto, lerInteiroFlag } from "./execucao.ts";
import { avaliarRelatorio, rasparListagem } from "./raspar.ts";
import {
  type ConexaoServidor,
  concederExecucaoColeta,
  finalizarExecucaoColeta,
  registrarColetaComLease,
  resolverUrlSupabase,
} from "./rpc-crawler.ts";

export interface DependenciasColetaRede {
  conexao: ConexaoServidor;
  runKey?: string;
  agora?: () => Date;
}

export async function executarColetaRede(
  argv: string[],
  deps: DependenciasColetaRede,
): Promise<{ saida: Record<string, unknown>; codigoSaida: 0 | 1 | 2 }> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      "lease-segundos": { type: "string", default: "1080" },
      "limite-paginas": { type: "string", default: "20" },
      "limite-detalhes": { type: "string", default: "20" },
    },
  });
  const [arquivoManifesto] = positionals;
  if (!arquivoManifesto) {
    throw new Error(
      "uso: coletar-rede <manifesto.json> [--lease-segundos=N --limite-paginas=N --limite-detalhes=N]",
    );
  }
  const leaseSegundos = lerInteiroFlag(
    "lease-segundos",
    values["lease-segundos"],
    60,
    3600,
  );
  const limitePaginas = lerInteiroFlag(
    "limite-paginas",
    values["limite-paginas"],
    1,
  );
  const limiteDetalhes = lerInteiroFlag(
    "limite-detalhes",
    values["limite-detalhes"],
    1,
  );

  const { entrada, buscar } = await carregarManifesto(arquivoManifesto);
  const agora = deps.agora ?? (() => new Date());
  const concessao = await concederExecucaoColeta(
    deps.conexao,
    "sympla",
    leaseSegundos,
  );

  const saida: Record<string, unknown> = { concessao };
  try {
    const relatorio = await rasparListagem(entrada, {
      limitePaginas,
      limiteDetalhes,
      buscar,
      agora: agora(),
    });
    saida.descoberta = relatorio.descoberta;
    saida.issues = relatorio.issues;

    const avaliacao = avaliarRelatorio(relatorio);

    if (relatorio.eventos.length > 0) {
      if (agora().getTime() >= Date.parse(concessao.expira_em)) {
        throw new Error("lease expirada antes da gravação");
      }
      saida.gravacao = await registrarColetaComLease(
        deps.conexao,
        concessao,
        deps.runKey ?? randomUUID(),
        relatorio.eventos,
      );
    }

    const finalizacao = await finalizarExecucaoColeta(
      deps.conexao,
      concessao,
      avaliacao.status,
      {
        candidatos: relatorio.descoberta.candidatos.length,
        detalhesTentados: relatorio.detalhesTentados,
        eventosGravados: relatorio.eventos.length,
        totalIssues: relatorio.issues.length,
      },
      avaliacao.erro,
    );
    saida.finalizacao = finalizacao;

    const codigoSaida: 0 | 1 | 2 =
      finalizacao.status === "succeeded"
        ? 0
        : finalizacao.status === "partial"
          ? 2
          : 1;
    return { saida, codigoSaida };
  } catch (falha) {
    // Falha inesperada: libera a lease como failed antes de propagar, para
    // não deixar a fonte presa até o lease expirar por conta própria.
    const motivo = falha instanceof Error ? falha.message : String(falha);
    await finalizarExecucaoColeta(
      deps.conexao,
      concessao,
      "failed",
      {},
      { motivo },
    ).catch(() => {});
    throw falha;
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const url = resolverUrlSupabase(process.env.SUPABASE_URL);
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!chave) throw new Error("defina SUPABASE_SECRET_KEY no ambiente");
  const { saida, codigoSaida } = await executarColetaRede(
    process.argv.slice(2),
    { conexao: { url, chave } },
  );
  console.log(JSON.stringify(saida, null, 2));
  process.exitCode = codigoSaida;
}
