// XMPP da rede (ejabberd em xmpp.caicara.dev): JWT de login assinado no servidor.
//
// Só servidor. A chave XMPP_JWT_KEY (campo `k` do JWK do Secret `ejabberd-jwt`, base64url de 32
// bytes) nunca vai para o navegador; o navegador recebe só um JWT de vida curta, que o ejabberd
// aceita como senha (SASL PLAIN).
//
// Identidade: o JID vem do `sub` do Dex (mais o issuer), por hash. Nunca do e-mail nem do apelido,
// que mudam e podem ser escolhidos por outra pessoa. Convenção completa em
// planejamento/integracao/salas.md (o mesmo cálculo de src/lib/app/xmpp.ts do Astro).
import { base64url, SignJWT } from "jose";

const limpo = (valor: string | undefined): string | undefined =>
  valor?.trim() || undefined;

export const xmppDominio = (): string =>
  limpo(process.env.XMPP_DOMAIN) ?? "xmpp.caicara.dev";
export const xmppMuc = (): string =>
  limpo(process.env.XMPP_MUC_DOMAIN) ?? `salas.${xmppDominio()}`;
export const xmppWsUrl = (): string =>
  limpo(process.env.XMPP_WS_URL) ?? `wss://${xmppDominio()}/ws`;

/** Vida do JWT do ejabberd, em segundos. */
const TOKEN_TTL_S = 10 * 60;

/**
 * Localpart estável: `r-` + 32 hex de sha256("<issuer>|<sub>"). Não revela o sub nem o e-mail.
 * O issuer entra na conta para que o mesmo `sub` de outro emissor não vire o mesmo JID.
 */
export async function localpartDoSub(
  issuer: string,
  sub: string,
): Promise<string> {
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${issuer}|${sub}`),
    ),
  );
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `r-${hex.slice(0, 32)}`;
}

export async function jidDoSub(
  issuer: string,
  sub: string,
  dominio: string = xmppDominio(),
): Promise<string> {
  return `${await localpartDoSub(issuer, sub)}@${dominio}`;
}

/** Chave do ejabberd; undefined se ausente, malformada ou curta. Lida a cada pedido. */
function chave(): Uint8Array | undefined {
  const bruta = limpo(process.env.XMPP_JWT_KEY);
  if (!bruta) return undefined;
  let bytes: Uint8Array;
  try {
    bytes = base64url.decode(bruta);
  } catch {
    return undefined;
  }
  return bytes.length >= 32 ? bytes : undefined;
}

export const xmppConfigurado = (): boolean => chave() !== undefined;

/** JWT HS256 do ejabberd (`jwt_jid_field: jid`), com exp curto. */
export async function tokenXmpp(
  issuer: string,
  sub: string,
): Promise<{ jid: string; token: string; exp: number }> {
  const segredo = chave();
  if (!segredo) throw new Error("XMPP_JWT_KEY ausente ou curta");
  const jid = await jidDoSub(issuer, sub);
  const agora = Math.floor(Date.now() / 1000);
  const exp = agora + TOKEN_TTL_S;
  const token = await new SignJWT({ jid })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt(agora)
    .setExpirationTime(exp)
    .sign(segredo);
  return { jid, token, exp };
}
