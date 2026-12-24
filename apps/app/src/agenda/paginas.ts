import { orgDoAmbiente } from "../org/recorte";

// Páginas institucionais abertas no navegador (as mesmas do app antigo, no perfil).
export const URL_TERMOS = "https://farol.mutirao.org.br/termo-de-uso";
export const URL_PRIVACIDADE =
  "https://farol.mutirao.org.br/politica-de-privacidade";

// Versão web pública (convites, QR e rodapé). Configurada no build da imagem
// do cluster por EXPO_PUBLIC_WEB_URL; este é o padrão quando nada é passado.
export const URL_WEB_PADRAO = "https://farol.app.br";

// Lojas oficiais (links mantidos num lugar só e usados na web e no Perfil).
// Play: o id é o bundle de produção, então a URL é determinística — funciona
// quando a listagem for pública. Apple: a conta não existe ainda (ver
// docs/checklists/publicar-lojas.md), então o link entra por
// EXPO_PUBLIC_APP_STORE_URL e o botão só aparece quando configurado.
export const URL_GOOGLE_PLAY =
  "https://play.google.com/store/apps/details?id=br.com.farol.cultura";

/** As listagens são as do Farol: o app de outra organização não leva a elas. */
export const urlGooglePlay = (org = orgDoAmbiente()): string | null =>
  org === null ? URL_GOOGLE_PLAY : null;

export function urlAppStore(
  configurada: string | undefined = process.env.EXPO_PUBLIC_APP_STORE_URL,
  org = orgDoAmbiente(),
): string | null {
  return org === null && configurada?.startsWith("https://")
    ? configurada
    : null;
}
