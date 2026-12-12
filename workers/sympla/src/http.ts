// Transporte HTTP limitado para coleta externa — C1.2 do plano de crawlers
// (docs/plans/2026-11-19-gitnexus-plan-crawler-quatro-fontes.md §6.2/§10).
// Só GET em páginas públicas já autorizadas pelo chamador; erro chega como
// resultado, nunca lançado — quem decide parcial/falha é o relatório de
// coleta (ainda não implementado nesta fatia). Redirecionamento nunca é
// seguido automaticamente: "em 403, desafio, host/redirect não permitido ou
// HTML de bloqueio, parar" (plano §6.2) — a origem decide, não o crawler.
//
// Pendências explícitas, fora do escopo desta fatia (C1.2):
// - `validarUrlAutorizada` olha só a forma da URL, não o IP resolvido; não
//   defende contra DNS rebinding. Antes de qualquer tráfego vivo em
//   produção, isso precisa de validação no momento da conexão (ex.: hook de
//   `connect` recusando IP privado/loopback/link-local/metadata), não um
//   pré-checque de DNS separado.
// - Detecção de "desafio" (ex.: página de verificação) por conteúdo do
//   corpo: sem amostra real para basear a heurística; só os códigos HTTP
//   (403, 3xx, 429, 5xx) são tratados aqui.
// - Política de `robots.txt` (5xx/inalcançável → desautorização temporária)
//   é do preflight, não deste transporte genérico de GET.

export type ResultadoBusca =
  | { tipo: "ok"; codigoHttp: number; corpo: string; urlFinal: string }
  | { tipo: "limite_de_taxa"; retryAfterMs: number | null }
  | { tipo: "bloqueado"; motivo: string; codigoHttp?: number }
  | { tipo: "falha_transitoria"; motivo: string }
  | { tipo: "falha"; motivo: string };

export interface PoliticaBusca {
  timeoutMs: number;
  /** Tentativas totais; 2 = uma tentativa + 1 retry elegível (§6.2). */
  maxTentativas: number;
  /** Teto de bytes descomprimidos aceitos no corpo (padrão 5 MiB, plano §6.2). */
  maxBytes: number;
  userAgent: string;
  backoffMs: number;
  /** [0, 1); sorteio do jitter somado ao backoff entre tentativas. */
  jitter: () => number;
  dormir: (ms: number) => Promise<void>;
  fetch: typeof globalThis.fetch;
}

function dormirDeVerdade(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function politicaPadrao(
  sobrepor: Partial<PoliticaBusca> = {},
): PoliticaBusca {
  return {
    timeoutMs: 15_000,
    maxTentativas: 2,
    maxBytes: 5 * 1024 * 1024,
    userAgent:
      "FarolDaCulturaBot/0 (+https://github.com/Mutirao/farol-da-cultura)",
    backoffMs: 500,
    jitter: Math.random,
    dormir: dormirDeVerdade,
    fetch: globalThis.fetch,
    ...sobrepor,
  };
}

const HOSTS_NAO_AUTORIZADOS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
]);

/**
 * Só a forma da URL: https, sem credenciais embutidas e host explícito e
 * não literalmente local. Não resolve DNS (ver nota de pendência no topo
 * do arquivo): isso autoriza a forma, não o destino de rede.
 */
export function validarUrlAutorizada(
  bruta: string,
): { ok: true; url: URL } | { ok: false; motivo: string } {
  let url: URL;
  try {
    url = new URL(bruta);
  } catch {
    return { ok: false, motivo: "url_invalida" };
  }
  if (url.protocol !== "https:") {
    return { ok: false, motivo: "protocolo_nao_https" };
  }
  if (url.username || url.password) {
    return { ok: false, motivo: "credenciais_na_url" };
  }
  if (!url.hostname || HOSTS_NAO_AUTORIZADOS.has(url.hostname.toLowerCase())) {
    return { ok: false, motivo: "host_local_nao_autorizado" };
  }
  return { ok: true, url };
}

/** `Retry-After` aceita segundos ou data (RFC 9110 §10.2.3). */
function parseRetryAfter(valor: string | null): number | null {
  if (!valor) return null;
  const segundos = Number(valor);
  if (Number.isFinite(segundos) && segundos >= 0) return segundos * 1000;
  const data = new Date(valor);
  if (!Number.isNaN(data.getTime())) {
    return Math.max(0, data.getTime() - Date.now());
  }
  return null;
}

const CODIGOS_TRANSITORIOS = new Set([502, 503, 504]);

async function descartarCorpo(resposta: Response): Promise<void> {
  await resposta.body?.cancel().catch(() => {});
}

async function lerCorpoLimitado(
  resposta: Response,
  maxBytes: number,
): Promise<{ ok: true; corpo: string } | { ok: false }> {
  const tamanhoDeclarado = Number(resposta.headers.get("content-length"));
  if (Number.isFinite(tamanhoDeclarado) && tamanhoDeclarado > maxBytes) {
    await descartarCorpo(resposta);
    return { ok: false };
  }
  if (!resposta.body) {
    const corpo = await resposta.text();
    return Buffer.byteLength(corpo, "utf8") > maxBytes
      ? { ok: false }
      : { ok: true, corpo };
  }
  const reader = resposta.body.getReader();
  const decoder = new TextDecoder();
  let lidos = 0;
  let corpo = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      lidos += value.byteLength;
      if (lidos > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false };
      }
      corpo += decoder.decode(value, { stream: true });
    }
    corpo += decoder.decode();
    return { ok: true, corpo };
  } finally {
    reader.releaseLock();
  }
}

async function umaTentativa(
  url: URL,
  politica: PoliticaBusca,
): Promise<ResultadoBusca> {
  try {
    const resposta = await politica.fetch(url, {
      method: "GET",
      redirect: "manual",
      headers: { "user-agent": politica.userAgent },
      signal: AbortSignal.timeout(politica.timeoutMs),
    });

    if (resposta.status === 429) {
      await descartarCorpo(resposta);
      return {
        tipo: "limite_de_taxa",
        retryAfterMs: parseRetryAfter(resposta.headers.get("retry-after")),
      };
    }
    if (resposta.status === 403) {
      await descartarCorpo(resposta);
      return { tipo: "bloqueado", motivo: "403_recusado", codigoHttp: 403 };
    }
    if (resposta.status >= 300 && resposta.status < 400) {
      await descartarCorpo(resposta);
      return {
        tipo: "bloqueado",
        motivo: "redirecionamento_nao_seguido",
        codigoHttp: resposta.status,
      };
    }
    if (CODIGOS_TRANSITORIOS.has(resposta.status)) {
      await descartarCorpo(resposta);
      return { tipo: "falha_transitoria", motivo: String(resposta.status) };
    }
    if (!resposta.ok) {
      await descartarCorpo(resposta);
      return {
        tipo: "bloqueado",
        motivo: String(resposta.status),
        codigoHttp: resposta.status,
      };
    }

    const leitura = await lerCorpoLimitado(resposta, politica.maxBytes);
    if (!leitura.ok) {
      return { tipo: "falha", motivo: "corpo_excede_limite" };
    }
    return {
      tipo: "ok",
      codigoHttp: resposta.status,
      corpo: leitura.corpo,
      urlFinal: resposta.url || url.toString(),
    };
  } catch (erro) {
    const motivo =
      erro instanceof Error && erro.name === "TimeoutError"
        ? "tempo_esgotado"
        : "erro_de_rede";
    return { tipo: "falha_transitoria", motivo };
  }
}

/**
 * Busca com no máximo `politica.maxTentativas` tentativas, repetindo só
 * falha transitória (rede/tempo esgotado/502-504), com backoff + jitter
 * entre elas. 429, 403, redirecionamento e outro erro de origem terminam
 * sem retry: a decisão de parar é da origem, não deste transporte.
 */
export async function buscarComPolitica(
  bruta: string,
  politicaParcial: Partial<PoliticaBusca> = {},
): Promise<ResultadoBusca> {
  const politica = politicaPadrao(politicaParcial);
  const validado = validarUrlAutorizada(bruta);
  if (!validado.ok) return { tipo: "falha", motivo: validado.motivo };

  let ultimaFalha: ResultadoBusca = { tipo: "falha", motivo: "sem_tentativas" };
  for (let tentativa = 1; tentativa <= politica.maxTentativas; tentativa++) {
    const resultado = await umaTentativa(validado.url, politica);
    if (resultado.tipo !== "falha_transitoria") return resultado;
    ultimaFalha = resultado;
    if (tentativa < politica.maxTentativas) {
      const atraso =
        politica.backoffMs + politica.jitter() * politica.backoffMs;
      await politica.dormir(atraso);
    }
  }
  return ultimaFalha;
}
