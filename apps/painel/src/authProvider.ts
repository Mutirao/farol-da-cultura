import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthProvider } from "react-admin";

export interface ParametrosLogin {
  email: string;
  token: string;
}

// Login de curador sem senha: a tela (LoginPage) já pediu o código via
// signInWithOtp com shouldCreateUser:false e exigiu um clique explícito de
// confirmação antes de chegar aqui. authProvider.login só faz a 2ª etapa
// (verifyOtp) — react-admin chama isso a partir de useLogin().
export function criarAuthProvider(supabase: SupabaseClient): AuthProvider {
  return {
    async login({ email, token }: ParametrosLogin) {
      const { error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: "email",
      });
      console.debug("[curadoria-debug] verifyOtp:", error?.message ?? "ok");
      if (error) throw error;
      const { data: quem } = await supabase.auth.getUser();
      console.debug("[curadoria-debug] user.id:", quem.user?.id ?? null);
    },

    async logout() {
      await supabase.auth.signOut();
    },

    // Exige current_curator() não nulo, não só uma sessão válida: curador
    // desativado perde acesso mesmo com JWT ainda vigente.
    async checkAuth() {
      const { data: sessao } = await supabase.auth.getSession();
      console.debug(
        "[curadoria-debug] checkAuth sessão:",
        Boolean(sessao.session),
        "| user.id:",
        sessao.session?.user.id ?? null,
      );
      if (!sessao.session) {
        // Corrida do link mágico: o supabase-js processa o fragmento de forma
        // assíncrona, e o roteamento pode apagá-lo antes. Consumimos aqui e
        // seguimos para a checagem de curador (setSession valida no servidor).
        if (
          typeof location !== "undefined" &&
          location.hash.includes("access_token=")
        ) {
          const fragmento = Object.fromEntries(
            new URLSearchParams(location.hash.slice(1)),
          );
          const { access_token, refresh_token } = fragmento;
          if (!access_token || !refresh_token) {
            return Promise.reject(new Error("fragmento incompleto"));
          }
          const { error: erroSetSession } = await supabase.auth.setSession({
            access_token,
            refresh_token,
          });
          console.debug(
            "[curadoria-debug] setSession do fragmento:",
            erroSetSession?.message ?? "ok",
          );
          if (erroSetSession) {
            return Promise.reject(erroSetSession);
          }
        } else {
          // Rejeição "muda": ainda não houve tentativa de login, react-admin
          // só redireciona para a tela de login, sem notificação de erro.
          return Promise.reject();
        }
      }
      const { data: curadorId, error } = await supabase.rpc("current_curator");
      console.debug("[curadoria-debug] current_curator:", {
        curadorId,
        erro: error?.message ?? null,
      });
      if (error || curadorId === null || curadorId === undefined) {
        await supabase.auth.signOut();
        throw new Error("operador sem vínculo de curador ativo");
      }
    },

    async checkError(error: { status?: number }) {
      if (error?.status === 401 || error?.status === 403) {
        await supabase.auth.signOut();
        throw error;
      }
    },

    async getIdentity() {
      const { data } = await supabase.auth.getUser();
      const email = data.user?.email ?? "curador";
      return { id: data.user?.id ?? email, fullName: email };
    },

    async getPermissions() {
      return undefined;
    },
  };
}
