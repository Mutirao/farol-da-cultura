import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Tudo com prefixo VITE_ é público; nunca usar service_role aqui.
export const instanceUrl = import.meta.env.VITE_SUPABASE_URL as
  | string
  | undefined;
export const apiKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
  | string
  | undefined;

export const supabaseConfigurado = Boolean(instanceUrl && apiKey);

// Só liga o botão da tela de login; o provedor em si é cadastrado no Supabase Auth.
export const contaRedeConfigurada =
  import.meta.env.VITE_LOGIN_CONTA_REDE === "true";

// Sessão persistida em localStorage. O login por código é digitado na própria
// tela; detectSessionInUrl fica ligado para o e-mail de "Magic link or OTP"
// (com link, além do código) criar a sessão na volta do redirect — usado como
// acesso de emergência quando o SMTP compartilhado bloqueia o envio.
export const supabase: SupabaseClient | null = supabaseConfigurado
  ? createClient(instanceUrl as string, apiKey as string, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
