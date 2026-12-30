// Sessão do app: um cookie httpOnly cifrado (JWE, A256GCM) com APP_SESSION_KEY, que qualquer
// processo com a chave abre. Dentro vão só o id da sessão (`sid`), o emissor do id_token, o sub, o
// nome e o apelido; o id_token é conferido no callback e descartado, nunca chega ao HTML. "Sair"
// encerra a sessão no servidor: o `sid` entra no registro de `revogadas.ts` até o `exp` do cookie.
// O login pendente (state, nonce, code_verifier) viaja do mesmo jeito, num cookie de 10 minutos.
import { EncryptJWT, jwtDecrypt } from "jose";
import { z } from "zod";
import type { ConfigDaOrg } from "./config";
import { aleatorio, type Identidade } from "./oidc";
import { revogarSessao, sessaoRevogada } from "./revogadas";

const LOGIN_DURA_S = 10 * 60;

const Sessao = z.object({
  /** Id desta sessão; é o que "Sair" revoga. Sem espaço: vira uma linha de arquivo. */
  sid: z.string().regex(/^[\w-]{32,}$/),
  /** O `iss` do id_token que abriu a sessão: o `sub` só identifica alguém junto com ele. */
  emissor: z.string().min(1),
  sub: z.string().min(1),
  nome: z.string().min(1),
  usuario: z.string().nullable(),
  /** Até quando o cookie vale, em segundos desde 1970. */
  exp: z.number(),
});
export type Sessao = z.infer<typeof Sessao>;

const LoginPendente = z.object({
  state: z.string().min(32),
  nonce: z.string().min(32),
  verificador: z.string().min(32),
  destino: z.string(),
});
export type LoginPendente = z.infer<typeof LoginPendente>;

/** Para que serve o cookie: um login pendente nunca é aceito como sessão, nem o contrário. */
type Uso = "sessao" | "login";

/** `rede_sessao` e `rede_login`: o nome leva a organização. */
const nomeDoCookie = (config: ConfigDaOrg, uso: Uso): string =>
  `${config.id}_${uso}`;

/** 32 bytes em base64 (`openssl rand -base64 32`). Sem ela não há sessão: erro, nunca chave fixa. */
function chave(): Uint8Array {
  const bruto = process.env.APP_SESSION_KEY?.trim();
  if (!bruto) throw new Error("APP_SESSION_KEY ausente");
  let bytes: Uint8Array;
  try {
    const padrao = bruto.replace(/-/g, "+").replace(/_/g, "/");
    bytes = Uint8Array.from(atob(padrao), (c) => c.charCodeAt(0));
  } catch {
    throw new Error("APP_SESSION_KEY não é base64");
  }
  if (bytes.length !== 32)
    throw new Error("APP_SESSION_KEY precisa ter 32 bytes");
  return bytes;
}

const agora = () => Math.floor(Date.now() / 1000);

/** `expira` em segundos desde 1970. O emissor é a organização: cookie de outra não abre aqui. */
const selar = (
  config: ConfigDaOrg,
  dados: Record<string, unknown>,
  uso: Uso,
  expira: number,
) =>
  new EncryptJWT(dados)
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuer(config.id)
    .setAudience(uso)
    .setExpirationTime(expira)
    .encrypt(chave());

function lerCookie(request: Request, nome: string): string | undefined {
  for (const par of (request.headers.get("cookie") ?? "").split(";")) {
    const igual = par.indexOf("=");
    if (igual > 0 && par.slice(0, igual).trim() === nome)
      return par.slice(igual + 1).trim();
  }
  return undefined;
}

/** undefined para cookie ausente, vencido, adulterado, de outra chave, organização ou uso. */
async function abrir(
  config: ConfigDaOrg,
  request: Request,
  uso: Uso,
): Promise<unknown> {
  const valor = lerCookie(request, nomeDoCookie(config, uso));
  if (!valor) return undefined;
  const segredo = chave();
  try {
    const { payload } = await jwtDecrypt(valor, segredo, {
      issuer: config.id,
      audience: uso,
      keyManagementAlgorithms: ["dir"],
      contentEncryptionAlgorithms: ["A256GCM"],
    });
    return payload;
  } catch {
    return undefined;
  }
}

/** `Lax`: a volta do Dex é uma navegação GET vinda de outro site e precisa trazer o cookie. */
const cookie = (
  config: ConfigDaOrg,
  request: Request,
  uso: Uso,
  valor: string,
  duraS: number,
): string =>
  [
    `${nomeDoCookie(config, uso)}=${valor}`,
    `Path=${config.base || "/"}`,
    `Max-Age=${Math.max(0, duraS)}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(config.cookiesSeguros(request) ? ["Secure"] : []),
  ].join("; ");

export const apagarCookie = (
  config: ConfigDaOrg,
  request: Request,
  uso: Uso,
): string => cookie(config, request, uso, "", 0);

/** Prende o login a este navegador: state, nonce e code_verifier num cookie que só ele tem. */
export async function guardarLogin(
  config: ConfigDaOrg,
  request: Request,
  pendente: LoginPendente,
): Promise<string> {
  const valor = await selar(config, pendente, "login", agora() + LOGIN_DURA_S);
  return cookie(config, request, "login", valor, LOGIN_DURA_S);
}

/**
 * O login pendente deste navegador, se o `state` da volta for o dele. State de outro navegador
 * (ou nenhum cookie) dá undefined: é o que impede injetar o login de outra pessoa.
 */
export async function lerLogin(
  config: ConfigDaOrg,
  request: Request,
): Promise<LoginPendente | undefined> {
  const state = new URL(request.url).searchParams.get("state");
  const pendente = LoginPendente.safeParse(
    await abrir(config, request, "login"),
  );
  if (!state || !pendente.success || pendente.data.state !== state)
    return undefined;
  return pendente.data;
}

/** Cookie da sessão, com a mesma validade do id_token. */
export async function abrirSessao(
  config: ConfigDaOrg,
  request: Request,
  identidade: Identidade,
): Promise<string> {
  const sessao: Omit<Sessao, "exp"> = {
    sid: aleatorio(),
    emissor: identidade.emissor,
    sub: identidade.sub,
    nome: identidade.nome ?? identidade.usuario ?? "Pessoa da rede",
    usuario: identidade.usuario,
  };
  const valor = await selar(config, sessao, "sessao", identidade.exp);
  return cookie(config, request, "sessao", valor, identidade.exp - agora());
}

/**
 * A sessão do pedido. undefined para cookie que não abre, para sessão encerrada por "Sair" e para
 * sessão aberta por outro emissor que não o configurado agora (APP_OIDC_ISSUER trocado): o `sub`
 * dela é de lá, e aqui pode ser de outra pessoa.
 */
export async function sessaoDoPedido(
  config: ConfigDaOrg,
  request: Request,
): Promise<Sessao | undefined> {
  const sessao = Sessao.safeParse(await abrir(config, request, "sessao"));
  if (!sessao.success) return undefined;
  if (sessao.data.emissor !== config.cliente().issuer) return undefined;
  if (await sessaoRevogada(sessao.data.sid)) return undefined;
  return sessao.data;
}

/**
 * "Sair": encerra no servidor a sessão do pedido, até o `exp` dela, e devolve o cookie apagado.
 * Lança se o encerramento não pôde ser registrado. Cookie que não abre não tem o que encerrar.
 */
export async function encerrarSessao(
  config: ConfigDaOrg,
  request: Request,
): Promise<string> {
  const sessao = Sessao.safeParse(await abrir(config, request, "sessao"));
  if (sessao.success) await revogarSessao(sessao.data.sid, sessao.data.exp);
  return apagarCookie(config, request, "sessao");
}

/** Destino depois do login: só caminhos do próprio app; o resto cai em Minha Rede. */
export function destinoSeguro(
  config: ConfigDaOrg,
  next: string | null,
): string {
  if (!next?.startsWith(`${config.base}/`) || /\/\/|\\|\.\.|[\r\n]/.test(next))
    return config.caminho("/minha-rede");
  return next;
}
