// Importa a agenda de uma instância oficial do catálogo para o Supabase: busca, normaliza e
// entrega o lote a public.importar_agenda, que grava tudo numa transação só.
// Uso: `importar [slug]`; sem argumento, o Mapa Cultural do Ceará.
import { type InstanciaCatalogo, lerCatalogo } from "./catalogo.ts";
import { buscarLinhas, FONTE, janela, normalizar } from "./mapaCultural.ts";

const url = process.env.SUPABASE_URL;
const chave = process.env.SUPABASE_SECRET_KEY;
if (!url || !chave) {
  throw new Error("defina SUPABASE_URL e SUPABASE_SECRET_KEY no ambiente");
}

async function importar(
  supabaseUrl: string,
  apikey: string,
  i: InstanciaCatalogo,
) {
  const respostaVersao = await fetch(
    new URL("/rest/v1/rpc/versao_agenda", supabaseUrl),
    {
      method: "POST",
      headers: {
        apikey,
        authorization: `Bearer ${apikey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ p_fonte: i.slug }),
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!respostaVersao.ok)
    throw new Error(`versao_agenda respondeu ${respostaVersao.status}`);
  const versao = await respostaVersao.json();
  if (typeof versao !== "number" || !Number.isSafeInteger(versao) || versao < 0)
    throw new Error("versão da agenda inválida");

  const periodo = janela(undefined, i.fuso);
  let linhas: unknown[];
  try {
    linhas = await buscarLinhas(periodo.primeiroDia, periodo.ultimoDia, {
      apiUrl: i.api_url,
    });
  } catch (e) {
    // Bloqueio de acesso (ex.: o WAF do domínio MinC recusa o cliente Node com
    // 403 — a mesma busca passa no Deno da função de borda): sai limpo em vez
    // de pintar o job de vermelho todo dia. Sem retry e sem contorno (plano dos
    // crawlers §6.2); o caminho autorizado é o allowlist ou a função de borda.
    // Onde o acesso é esperado (CronJob do cluster), FALHAR_COM_403=true faz o
    // bloqueio falhar o Job em vez de terminar como concluído sem importar.
    if (
      process.env.FALHAR_COM_403 !== "true" &&
      e instanceof Error &&
      e.message.includes("403")
    ) {
      console.log(
        JSON.stringify({
          fonte: i.slug,
          ignorada: "fonte respondeu 403 ao cliente; sincronize pelo painel",
        }),
      );
      process.exit(0);
    }
    throw e;
  }
  const { lote, rejeitadas } = normalizar(
    linhas,
    { de: periodo.de, ate: periodo.ate },
    { fuso: i.fuso, subsiteId: i.subsite_id, instancia: i.slug },
  );
  if (lote.eventos.length === 0) {
    throw new Error("nenhuma data válida na resposta da fonte");
  }

  const resposta = await fetch(
    new URL("/rest/v1/rpc/importar_agenda", supabaseUrl),
    {
      method: "POST",
      headers: {
        apikey,
        authorization: `Bearer ${apikey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        p_fonte: i.slug,
        p_lote: {
          ...lote,
          versao_esperada: versao,
          permitir_remocao_em_massa:
            process.env.PERMITIR_REMOCAO_EM_MASSA === "true",
        },
      }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  const corpo = await resposta.text();
  if (!resposta.ok) {
    if (resposta.status === 409)
      throw new Error(
        "agenda alterada durante a coleta; inicie uma nova coleta",
      );
    throw new Error(`importar_agenda respondeu ${resposta.status}: ${corpo}`);
  }

  // Só contagens no log: nada de conteúdo da fonte nem de chave.
  console.log(
    JSON.stringify({
      fonte: i.slug,
      janela: lote.janela,
      linhas: linhas.length,
      rejeitadas,
      resultado: JSON.parse(corpo),
    }),
  );
}

const slug = process.argv[2] ?? FONTE;
const [instancia] = await lerCatalogo(url, chave, { slug });
if (!instancia) {
  // O hospedado ainda sem a migração do catálogo: a linha da matriz sai limpa
  // em vez de pintar o job de vermelho todo dia (rede/SQL quebrados continuam falhando).
  console.log(JSON.stringify({ fonte: slug, ignorada: "fora do catálogo" }));
  process.exit(0);
}
if (instancia.ativa && instancia.cobertura_integral) {
  await importar(url, chave, instancia);
} else {
  // Fonte cadastrada e ainda desligada (ADR-0010 D4): a matriz do coleta.yml a ignora até a ativação.
  console.log(
    JSON.stringify({
      fonte: slug,
      ignorada: "inativa ou sem cobertura integral",
    }),
  );
}
