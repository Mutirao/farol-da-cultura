import type { SupabaseClient } from "@supabase/supabase-js";

// Provedor OIDC customizado do Supabase Auth que aponta para o Dex da Rede. O nome é fixo
// porque o gatilho de 20261224000200_curador_por_oidc.sql só protege este provedor.
export const PROVEDOR_CONTA_REDE = "custom:conta-rede";

/**
 * Sai do painel para a Conta da Rede. A volta cai em `volta` com a sessão no fragmento da
 * URL, o mesmo caminho do link mágico; quem decide se a pessoa é curadora é o checkAuth.
 */
export async function entrarPelaContaDaRede(
  supabase: SupabaseClient,
  volta: string,
  skipBrowserRedirect = false,
): Promise<string> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: PROVEDOR_CONTA_REDE,
    options: { redirectTo: volta, skipBrowserRedirect },
  });
  if (error) throw error;
  return data.url;
}

/**
 * O Auth devolve a recusa em `?error=…`. O motivo que chega é genérico ("Error creating
 * identity"), então a tela mostra um texto só, com o que a pessoa pode conferir.
 */
export function voltouComErro(busca: string): boolean {
  return new URLSearchParams(busca).has("error");
}
