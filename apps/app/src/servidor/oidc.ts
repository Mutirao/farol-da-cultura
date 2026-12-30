// OIDC authorization code + PKCE (S256) contra o Dex. Cliente público: o pedido de token não leva
// client_secret. O id_token é conferido com jose: assinatura no JWKS do emissor, iss, aud, exp e
// nonce. Só claims OIDC padrão: sub, name, preferred_username.
import { base64url, createRemoteJWKSet, customFetch, jwtVerify } from "jose";
import { z } from "zod";
import { buscar } from "./buscar";

/** Cliente público cadastrado no emissor (Dex). */
export type Cliente = { issuer: string; clientId: string };

const Descoberta = z.object({
  issuer: z.string(),
  authorization_endpoint: z.url(),
  token_endpoint: z.url(),
  jwks_uri: z.url(),
});
type Descoberta = z.infer<typeof Descoberta>;

/** O que o app guarda de um id_token conferido. */
export type Identidade = {
  /** O `iss` do id_token, já conferido com o emissor configurado. */
  emissor: string;
  sub: string;
  /** Segundos desde 1970, o `exp` do id_token. */
  exp: number;
  nome: string | null;
  usuario: string | null;
};

/** Só assinatura assimétrica: `none` e HMAC (com a chave pública de segredo) ficam de fora. */
const ALGORITMOS = ["RS256", "RS384", "RS512", "ES256", "ES384"];
const ESCOPOS = "openid email profile";
const UMA_HORA = 3600_000;

/** 32 bytes aleatórios em base64url (state, nonce, code_verifier): 43 caracteres. */
export const aleatorio = (): string =>
  base64url.encode(crypto.getRandomValues(new Uint8Array(32)));

const desafioPkce = async (verificador: string): Promise<string> =>
  base64url.encode(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(verificador),
      ),
    ),
  );

const descobertas = new Map<string, { valor: Descoberta; em: number }>();

async function descobrir(issuer: string): Promise<Descoberta> {
  const guardada = descobertas.get(issuer);
  if (guardada && Date.now() - guardada.em < UMA_HORA) return guardada.valor;
  const resposta = await buscar(`${issuer}/.well-known/openid-configuration`);
  if (!resposta.ok)
    throw new Error(`discovery do OIDC respondeu ${resposta.status}`);
  const valor = Descoberta.parse(await resposta.json());
  if (valor.issuer !== issuer)
    throw new Error("issuer do discovery não confere");
  descobertas.set(issuer, { valor, em: Date.now() });
  return valor;
}

// Uma instância por endereço: ela guarda as chaves e busca de novo quando o `kid` é desconhecido
// (rotação de chave no Dex).
const jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

async function chavesDoEmissor(issuer: string) {
  const { jwks_uri } = await descobrir(issuer);
  let chaves = jwks.get(jwks_uri);
  if (!chaves) {
    chaves = createRemoteJWKSet(new URL(jwks_uri), { [customFetch]: buscar });
    jwks.set(jwks_uri, chaves);
  }
  return chaves;
}

export async function urlDeAutorizacao(
  cliente: Cliente,
  p: {
    redirectUri: string;
    state: string;
    nonce: string;
    verificador: string;
    /** Conector do Dex; vazio deixa a pessoa escolher. */
    conector: string;
  },
): Promise<string> {
  const { authorization_endpoint } = await descobrir(cliente.issuer);
  const url = new URL(authorization_endpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", cliente.clientId);
  url.searchParams.set("redirect_uri", p.redirectUri);
  url.searchParams.set("scope", ESCOPOS);
  url.searchParams.set("state", p.state);
  url.searchParams.set("nonce", p.nonce);
  url.searchParams.set("code_challenge", await desafioPkce(p.verificador));
  url.searchParams.set("code_challenge_method", "S256");
  if (p.conector) url.searchParams.set("connector_id", p.conector);
  return url.toString();
}

/** Troca o code pelo id_token, do servidor do app para o Dex, com o code_verifier. */
export async function trocarCode(
  cliente: Cliente,
  p: { code: string; redirectUri: string; verificador: string },
): Promise<string> {
  const { token_endpoint } = await descobrir(cliente.issuer);
  const resposta = await buscar(token_endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: p.code,
      redirect_uri: p.redirectUri,
      client_id: cliente.clientId,
      code_verifier: p.verificador,
    }),
  });
  const corpo = z
    .object({ id_token: z.string().optional(), error: z.string().optional() })
    .safeParse(await resposta.json().catch(() => ({})));
  const idToken = corpo.success ? corpo.data.id_token : undefined;
  if (!resposta.ok || !idToken)
    throw new Error(
      `troca do code falhou: ${resposta.status} ${(corpo.success && corpo.data.error) || ""}`.trim(),
    );
  return idToken;
}

const texto = (valor: unknown): string | null =>
  typeof valor === "string" && valor ? valor : null;

/**
 * Confere um id_token do emissor e devolve a identidade; lança erro se algo não confere.
 * `nonce`: quando dado, tem de ser igual ao do token (o callback sempre dá).
 */
export async function verificarIdToken(
  cliente: Cliente,
  token: string,
  opcoes: { nonce?: string } = {},
): Promise<Identidade> {
  const chaves = await chavesDoEmissor(cliente.issuer);
  const { payload } = await jwtVerify(token, chaves, {
    issuer: cliente.issuer,
    audience: cliente.clientId,
    algorithms: ALGORITMOS,
    clockTolerance: 30,
    requiredClaims: ["sub", "exp"],
  });
  // Token emitido para vários clientes só vale se foi pedido por este (azp).
  if (
    Array.isArray(payload.aud) &&
    payload.aud.length > 1 &&
    payload.azp !== cliente.clientId
  )
    throw new Error("azp não confere");
  if (opcoes.nonce !== undefined && payload.nonce !== opcoes.nonce)
    throw new Error("nonce não confere");
  if (!payload.iss || !payload.sub || typeof payload.exp !== "number")
    throw new Error("id_token sem iss, sub ou exp");
  return {
    emissor: payload.iss,
    sub: payload.sub,
    exp: payload.exp,
    nome: texto(payload.name),
    usuario: texto(payload.preferred_username),
  };
}
