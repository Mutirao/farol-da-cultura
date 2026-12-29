import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Celular brasileiro como a pessoa digita ("(85) 90000-0001", "085...", "+55 85...") em E.164.
 * Devolve null se não for celular com DDD: fixo não recebe SMS.
 */
export function normalizarTelefone(digitado: string): string | null {
  const temPais = digitado.trim().startsWith("+");
  const digitos = digitado.replace(/\D/g, "");
  if (temPais && !digitos.startsWith("55")) return null;
  const nacional =
    temPais || digitos.length === 13
      ? digitos.replace(/^55/, "")
      : digitos.replace(/^0/, "");
  return /^[1-9]{2}9\d{8}$/.test(nacional) ? `+55${nacional}` : null;
}

/**
 * Pede o código por SMS. Nunca cria conta: ela nasce em rede.soberania.digital.
 * `captchaToken` é o token do Turnstile (de uso único), que o Auth confere.
 */
export async function pedirCodigo(
  supabase: SupabaseClient,
  telefone: string,
  captchaToken: string,
): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    phone: telefone,
    options: { shouldCreateUser: false, captchaToken },
  });
  if (error) throw error;
}
