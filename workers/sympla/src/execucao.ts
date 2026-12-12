// CLI de execução de rede do Sympla — C1.2/C1.4 (plano §10, §13). Só
// relatório: sem Chromium, sem gravação (RPC/persistência é C1.3,
// workers/sympla/src/coletar-rede.ts). "Modo fixture por padrão": lê um
// manifesto JSON que mapeia URL → arquivo HTML local; nenhuma rede real
// acontece nesse modo. Tráfego vivo (--url) exige --autorizado explícito —
// decisão humana (plano §12), confirmada fora desta CLI — e ainda passa
// pelo preflight de robots.txt antes de qualquer GET de listagem/detalhe.
//
//   node src/execucao.ts manifesto.json [--limite-paginas=N] [--limite-detalhes=N]
//   node src/execucao.ts --url=<https> --autorizado [--limite-paginas=2]
//     [--limite-detalhes=5] [--intervalo-ms=6000]
import { readFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  buscarComPolitica,
  type PoliticaBusca,
  type ResultadoBusca,
} from "./http.ts";
import {
  avaliarRelatorio,
  type RelatorioRaspagem,
  rasparListagem,
} from "./raspar.ts";
import { type ResultadoRobots, verificarRobots } from "./robots.ts";

export interface Manifesto {
  entrada: string;
  arquivos: Record<string, string>;
}

/** Valida flag numérica inteira; evita NaN ou valores negativos silenciosos. */
export function lerInteiroFlag(
  nome: string,
  bruto: string,
  minimo: number,
  maximo = Number.MAX_SAFE_INTEGER,
): number {
  if (!/^-?\d+$/.test(bruto.trim())) {
    throw new Error(
      `--${nome} precisa ser um número inteiro (recebido: ${bruto})`,
    );
  }
  const valor = Number(bruto);
  if (!Number.isSafeInteger(valor) || valor < minimo || valor > maximo) {
    const teto = maximo === Number.MAX_SAFE_INTEGER ? "" : ` e ${maximo}`;
    throw new Error(
      `--${nome} deve ser um inteiro >= ${minimo}${teto} (recebido: ${bruto})`,
    );
  }
  return valor;
}

/**
 * Carrega manifesto local (URL → arquivo HTML relativo ao próprio manifesto)
 * e devolve o ponto de entrada e o `buscar` sem rede para `rasparListagem`.
 */
export async function carregarManifesto(arquivoManifesto: string): Promise<{
  entrada: string;
  buscar: (url: string) => Promise<ResultadoBusca>;
}> {
  const manifesto = JSON.parse(
    await readFile(arquivoManifesto, "utf8"),
  ) as Manifesto;
  if (
    typeof manifesto?.entrada !== "string" ||
    !manifesto.entrada ||
    typeof manifesto.arquivos !== "object" ||
    manifesto.arquivos === null
  ) {
    throw new Error("manifesto inválido: exige 'entrada' e mapa 'arquivos'");
  }
  // Caminhos do manifesto são relativos ao próprio arquivo, não ao cwd de quem chama.
  const baseManifesto = dirname(arquivoManifesto);
  const buscar = async (url: string): Promise<ResultadoBusca> => {
    const arquivo = manifesto.arquivos[url];
    if (!arquivo) {
      return { tipo: "falha", motivo: "url_sem_arquivo_no_manifesto" };
    }
    const caminho = isAbsolute(arquivo)
      ? arquivo
      : join(baseManifesto, arquivo);
    try {
      const corpo = await readFile(caminho, "utf8");
      return { tipo: "ok", codigoHttp: 200, corpo, urlFinal: url };
    } catch {
      return { tipo: "falha", motivo: "arquivo_do_manifesto_ilegivel" };
    }
  };
  return { entrada: manifesto.entrada, buscar };
}

export interface DependenciasExecucao {
  verificarRobots?: (
    url: URL,
    politica?: Partial<PoliticaBusca>,
  ) => Promise<ResultadoRobots>;
  buscarRede?: (url: string) => Promise<ResultadoBusca>;
  dormir?: (ms: number) => Promise<void>;
  agora?: Date;
}

export async function executarCli(
  argv: string[],
  deps: DependenciasExecucao = {},
): Promise<{ relatorio: RelatorioRaspagem; codigoSaida: 0 | 1 | 2 }> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      url: { type: "string" },
      autorizado: { type: "boolean", default: false },
      "limite-paginas": { type: "string" },
      "limite-detalhes": { type: "string" },
      "intervalo-ms": { type: "string", default: "6000" },
    },
  });

  if (values.url) {
    if (!values.autorizado) {
      throw new Error(
        "--url exige --autorizado (confirma que a autorização/ToS da fonte já foi resolvida; ver plano §12)",
      );
    }
    const limitePaginas = lerInteiroFlag(
      "limite-paginas",
      values["limite-paginas"] ?? "2",
      1,
    );
    const limiteDetalhes = lerInteiroFlag(
      "limite-detalhes",
      values["limite-detalhes"] ?? "5",
      0,
    );
    const intervaloMs = lerInteiroFlag(
      "intervalo-ms",
      values["intervalo-ms"],
      6000,
    );

    const urlEntrada = new URL(values.url);
    const checarRobots = deps.verificarRobots ?? verificarRobots;
    const robots = await checarRobots(urlEntrada);
    if (robots.status !== "permitido") {
      throw new Error(
        robots.status === "indisponivel"
          ? `robots.txt indisponível — política conservadora: automação assumida desautorizada por ora (${robots.motivo})`
          : `robots.txt recusa o caminho pedido (prefixo ${robots.prefixo})`,
      );
    }

    const buscarRede = deps.buscarRede ?? ((alvo) => buscarComPolitica(alvo));
    const relatorio = await rasparListagem(urlEntrada.toString(), {
      limitePaginas,
      limiteDetalhes,
      intervaloMs,
      ...(deps.dormir ? { dormir: deps.dormir } : {}),
      ...(deps.agora ? { agora: deps.agora } : {}),
      buscar: async (alvo) => {
        let parsed: URL;
        try {
          parsed = new URL(alvo);
        } catch {
          return { tipo: "falha", motivo: "url_invalida" };
        }
        if (!robots.permite(parsed)) {
          return { tipo: "bloqueado", motivo: "robots_bloqueado" };
        }
        return buscarRede(alvo);
      },
    });
    return { relatorio, codigoSaida: avaliarRelatorio(relatorio).codigoSaida };
  }

  const [arquivoManifesto] = positionals;
  if (!arquivoManifesto) {
    throw new Error(
      "uso: execucao <manifesto.json> [--limite-paginas=N] [--limite-detalhes=N] | --url=<https> --autorizado",
    );
  }
  const limitePaginas = lerInteiroFlag(
    "limite-paginas",
    values["limite-paginas"] ?? "20",
    1,
  );
  const limiteDetalhes = lerInteiroFlag(
    "limite-detalhes",
    values["limite-detalhes"] ?? "20",
    0,
  );
  const { entrada, buscar } = await carregarManifesto(arquivoManifesto);
  const relatorio = await rasparListagem(entrada, {
    limitePaginas,
    limiteDetalhes,
    buscar,
    ...(deps.agora ? { agora: deps.agora } : {}),
  });
  return { relatorio, codigoSaida: avaliarRelatorio(relatorio).codigoSaida };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { relatorio, codigoSaida } = await executarCli(process.argv.slice(2));
  console.log(JSON.stringify(relatorio, null, 2));
  process.exitCode = codigoSaida;
}
