import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthProvider } from "react-admin";

export interface ParametrosLogin {
  /** E.164, como `normalizarTelefone` devolve. */
  telefone: string;
  token: string;
}

// Login de curador sem senha: a tela (LoginPage) já pediu o código via
// signInWithOtp com shouldCreateUser:false e exigiu um clique explícito de
// confirmação antes de chegar aqui. authProvider.login só faz a 2ª etapa
// (verifyOtp) — react-admin chama isso a partir de useLogin().
export function criarAuthProvider(supabase: SupabaseClient): AuthProvider {
  return {
    async login({ telefone, token }: ParametrosLogin) {
      const { error } = await supabase.auth.verifyOtp({
        phone: telefone,
        token,
        type: "sms",
      });
      if (error) throw error;
    },

    async logout() {
      await supabase.auth.signOut();
    },

    // Exige current_curator() não nulo, não só uma sessão válida: curador
    // desativado perde acesso mesmo com JWT ainda vigente.
    async checkAuth() {
      const { data: sessao } = await supabase.auth.getSession();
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
      // Conta da Rede costuma ter só telefone, e aí o Auth devolve o e-mail como "".
      const nome = data.user?.email || data.user?.phone || "curador";
      return { id: data.user?.id ?? nome, fullName: nome };
    },

    async getPermissions() {
      return undefined;
    },
  };
}
