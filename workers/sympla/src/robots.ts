// Preflight de robots.txt — plano de crawlers §6.2: "Conferir robots no
// preflight do HTML; 5xx/inalcançável → assumir desautorização temporária
// da automação conforme política conservadora" (RFC 9309 §2.3.1.4).
import { buscarComPolitica, type PoliticaBusca } from "./http.ts";

/**
 * Avalia `robots.txt` para o agente informado (padrão `FarolDaCulturaBot`) e
 * fallback `User-agent: *` (RFC 9309 §2.2.1). Regras de grupo específico do
 * agente prevalecem sobre `*`; sem grupo aplicável, permite.
 */
export function robotsPermite(
  corpo: string,
  caminho: string,
  agente = "FarolDaCulturaBot",
): boolean {
  const agenteMin = agente.toLowerCase();
  let agentesGrupo: string[] = [];
  let viuRegraNoGrupo = false;
  const disallowsAgente: string[] = [];
  const disallowsCoringa: string[] = [];
  let temGrupoAgente = false;
  let temGrupoCoringa = false;

  for (const bruta of corpo.split(/\r?\n/)) {
    const semComentario = bruta.replace(/#.*$/, "").trim();
    if (!semComentario) continue;
    const separador = semComentario.indexOf(":");
    if (separador < 0) continue;
    const chave = semComentario.slice(0, separador).trim().toLowerCase();
    const valor = semComentario.slice(separador + 1).trim();

    if (chave === "user-agent") {
      if (viuRegraNoGrupo) {
        agentesGrupo = [];
        viuRegraNoGrupo = false;
      }
      const ua = valor.toLowerCase();
      if (ua) {
        agentesGrupo.push(ua);
        if (ua === agenteMin) temGrupoAgente = true;
        if (ua === "*") temGrupoCoringa = true;
      }
    } else if (chave === "disallow") {
      viuRegraNoGrupo = true;
      if (!valor) continue;
      if (agentesGrupo.includes(agenteMin)) disallowsAgente.push(valor);
      if (agentesGrupo.includes("*")) disallowsCoringa.push(valor);
    } else if (chave === "allow") {
      viuRegraNoGrupo = true;
    }
  }

  const disallows = temGrupoAgente
    ? disallowsAgente
    : temGrupoCoringa
      ? disallowsCoringa
      : [];
  return !disallows.some((prefixo) => caminho.startsWith(prefixo));
}

export type ResultadoRobots =
  | { status: "permitido"; permite: (alvo: URL) => boolean }
  | { status: "bloqueado"; prefixo: string }
  | { status: "indisponivel"; motivo: string };

/**
 * Busca `<origem>/robots.txt` e avalia o caminho pedido. `404` (sem
 * arquivo) é "nada declarado" → permitido na mesma origem; `5xx`/falha de rede
 * é tratado como desautorização temporária, nunca como "pode seguir".
 */
export async function verificarRobots(
  url: URL,
  politica: Partial<PoliticaBusca> = {},
): Promise<ResultadoRobots> {
  const robotsUrl = new URL("/robots.txt", url.origin).toString();
  const resultado = await buscarComPolitica(robotsUrl, politica);

  if (resultado.tipo === "ok") {
    const permite = (alvo: URL) =>
      alvo.origin === url.origin &&
      robotsPermite(resultado.corpo, `${alvo.pathname}${alvo.search}`);
    return permite(url)
      ? { status: "permitido", permite }
      : { status: "bloqueado", prefixo: url.pathname };
  }
  if (resultado.tipo === "bloqueado" && resultado.codigoHttp === 404) {
    return {
      status: "permitido",
      permite: (alvo: URL) => alvo.origin === url.origin,
    };
  }
  return {
    status: "indisponivel",
    motivo:
      resultado.tipo === "bloqueado"
        ? `robots.txt respondeu ${resultado.codigoHttp ?? "?"}`
        : resultado.tipo === "falha_transitoria"
          ? `robots.txt inalcançável (${resultado.motivo})`
          : resultado.tipo === "limite_de_taxa"
            ? "robots.txt sob limite de taxa"
            : `robots.txt: ${resultado.motivo}`,
  };
}
