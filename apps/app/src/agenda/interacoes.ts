// Interações públicas e anônimas do ciclo Carnaval 2027 (E1.5/E2.3/E2.5/T1):
// avisos oficiais, avaliação pós-início com consentimento LGPD, escuta de
// buscas sem resultado e contadores agregados de QR/convite/rota. Usa apenas a
// chave pública do Supabase (nunca service_role) e nunca envia dados pessoais.
import { z } from "zod";

export const AvisoPublicoSchema = z.object({
  id: z.number().int().positive(),
  evento_id: z.number().int().positive().nullable(),
  polo: z.string().nullable(),
  tipo: z.enum(["geral", "alteracao", "cancelamento", "transporte"]),
  titulo: z.string(),
  mensagem: z.string(),
  publicado_em: z.string(),
});
export type AvisoPublico = z.infer<typeof AvisoPublicoSchema>;

export const TEMAS_AVALIACAO = [
  "programacao",
  "acesso_transporte",
  "seguranca",
  "informacao",
  "estrutura",
] as const;
export type TemaAvaliacao = (typeof TEMAS_AVALIACAO)[number];
export type TipoEventoUso = "qr" | "convite" | "rota";

type FetchFn = (url: string, opcoes: RequestInit) => Promise<Response>;

function envPublico() {
  return {
    url: process.env.EXPO_PUBLIC_SUPABASE_URL,
    chave: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}

export async function buscarAvisosPublicos(
  url = envPublico().url,
  chavePublica = envPublico().chave,
  signal?: AbortSignal,
  buscar: FetchFn = fetch,
): Promise<AvisoPublico[]> {
  if (!url || !chavePublica) return [];
  const endpoint = new URL("/rest/v1/avisos_publicos", url);
  endpoint.search = new URLSearchParams({
    select: "id,evento_id,polo,tipo,titulo,mensagem,publicado_em",
    order: "publicado_em.desc",
    limit: "50",
  }).toString();
  const resposta = await buscar(endpoint.toString(), {
    headers: { apikey: chavePublica, Accept: "application/json" },
    ...(signal ? { signal } : {}),
  });
  if (!resposta.ok) throw new Error(`avisos HTTP ${resposta.status}`);
  return z.array(AvisoPublicoSchema).parse(await resposta.json());
}

async function postRpcPublica(
  nome: string,
  corpo: Record<string, unknown>,
  url = envPublico().url,
  chavePublica = envPublico().chave,
  buscar: FetchFn = fetch,
): Promise<boolean> {
  if (!url || !chavePublica) return false;
  const resposta = await buscar(
    new URL(`/rest/v1/rpc/${nome}`, url).toString(),
    {
      method: "POST",
      headers: {
        apikey: chavePublica,
        "content-type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(corpo),
    },
  );
  return resposta.ok;
}

export async function enviarAvaliacaoEvento(
  dados: {
    eventoId: number;
    nota: number;
    tema: TemaAvaliacao | null;
    consentimento: boolean;
  },
  opcoes: { url?: string; chave?: string; buscar?: FetchFn } = {},
): Promise<boolean> {
  if (!dados.consentimento || dados.nota < 1 || dados.nota > 5) return false;
  return postRpcPublica(
    "registrar_avaliacao_evento",
    {
      p_evento_id: dados.eventoId,
      p_nota: dados.nota,
      p_tema: dados.tema,
      p_consentimento: dados.consentimento,
    },
    opcoes.url,
    opcoes.chave,
    opcoes.buscar,
  );
}

export async function registrarBuscaVazia(
  termo: string,
  opcoes: { url?: string; chave?: string; buscar?: FetchFn } = {},
): Promise<boolean> {
  const limpo = termo.trim();
  if (limpo.length < 3) return false;
  return postRpcPublica(
    "registrar_busca_vazia",
    { p_termo: limpo },
    opcoes.url,
    opcoes.chave,
    opcoes.buscar,
  ).catch(() => false);
}

export async function registrarEventoUso(
  dados: { tipo: TipoEventoUso; eventoId?: number; polo?: string | null },
  opcoes: { url?: string; chave?: string; buscar?: FetchFn } = {},
): Promise<boolean> {
  return postRpcPublica(
    "registrar_evento_uso",
    {
      p_tipo: dados.tipo,
      p_evento_id: dados.eventoId ?? null,
      p_polo: dados.polo ?? null,
    },
    opcoes.url,
    opcoes.chave,
    opcoes.buscar,
  ).catch(() => false);
}
