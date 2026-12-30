// A sessão do app da organização vista pelas telas: quem entrou, lido de /api/sessao. O cookie da
// sessão é httpOnly; as telas só recebem o nome e o apelido, nunca um token.
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import { z } from "zod";
import { CONTRATO } from "./marca";

const BASE = CONTRATO.dominio.base;

const Resposta = z.object({
  pessoa: z
    .object({ nome: z.string().min(1), usuario: z.string().nullable() })
    .nullable(),
  mapas: z.url(),
});

export type Sessao =
  | { estado: "carregando" | "fora" }
  | {
      estado: "dentro";
      nome: string;
      usuario: string | null;
      /** Endereço do Mapas da organização, para os links que passam pelo SSO. */
      mapas: string;
    };

export async function lerSessao(
  buscar: (url: string, opcoes: RequestInit) => Promise<Response> = fetch,
): Promise<Sessao> {
  const resposta = await buscar(`${BASE}/api/sessao`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (!resposta.ok) throw new Error(`sessao HTTP ${resposta.status}`);
  const { pessoa, mapas } = Resposta.parse(await resposta.json());
  return pessoa ? { estado: "dentro", ...pessoa, mapas } : { estado: "fora" };
}

const Contexto = createContext<Sessao>({ estado: "fora" });

/** Lê a sessão uma vez por carga de página; sem servidor (ou sem rede) a pessoa está fora. */
export function SessaoProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Sessao>({ estado: "carregando" });
  useEffect(() => {
    let ativo = true;
    lerSessao()
      .catch((): Sessao => ({ estado: "fora" }))
      .then((lida) => ativo && setSessao(lida));
    return () => {
      ativo = false;
    };
  }, []);
  return <Contexto.Provider value={sessao}>{children}</Contexto.Provider>;
}

export const useSessao = () => useContext(Contexto);

/**
 * Endereço do login, uma rota de servidor: leva a base do app, que o roteador só põe nas telas.
 * `destino` é a tela para onde voltar (`/participar`); sem ele, Minha Rede.
 */
export const urlLogin = (destino?: `/${string}`): string =>
  `${BASE}/login${destino ? `?next=${encodeURIComponent(BASE + destino)}` : ""}`;

/**
 * Link do Mapas que passa pelo SSO: o Mapas manda ao Dex, o Decidim já tem sessão e a pessoa cai
 * logada no destino, sem senha nova. O Mapas só aceita destino que seja caminho do próprio site.
 */
export const mapasViaSso = (mapas: string, destino: `/${string}`): string =>
  `${mapas}/oidc/login/?redirectTo=${encodeURIComponent(destino)}`;

/**
 * Sai do app: o servidor encerra a sessão (o cookie é apagado e o id dela fica recusado lá), o que
 * o app guardou nesta aba é apagado (a conversa do Converse fica no sessionStorage) e a pessoa
 * volta ao Início, numa carga nova, já sem o nome de ninguém na tela.
 *
 * Lança se o servidor não confirmou a saída (sem rede, 403, 500): a pessoa continua dentro, e quem
 * chama mostra o erro. A confirmação é o 303 do /logout, que com `redirect: "manual"` o navegador
 * entrega como resposta `opaqueredirect`.
 */
export async function sair(): Promise<void> {
  const resposta = await fetch(`${BASE}/logout`, {
    method: "POST",
    credentials: "same-origin",
    redirect: "manual",
  });
  if (resposta.type !== "opaqueredirect" && resposta.status !== 303)
    throw new Error(`logout HTTP ${resposta.status}`);
  globalThis.sessionStorage?.clear();
  globalThis.location?.assign(`${BASE}/`);
}
