// Credenciais do XMPP para o Converse.js (/api/xmpp-token), pelas mesmas funções que as API routes
// chamam. O Dex é de mentira (discovery e JWKS respondidos aqui); a criptografia é a de verdade.
// A chave do ejabberd nunca pode sair do servidor, e o JID nunca pode revelar e-mail ou apelido.
import { createHash } from "node:crypto";
import {
  base64url,
  decodeProtectedHeader,
  EncryptJWT,
  exportJWK,
  generateKeyPair,
  type JWK,
  jwtVerify,
  SignJWT,
} from "jose";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const ISSUER = "https://auth.caicara.dev";
const CLIENTE = "app-rede";
const ORIGEM = "http://localhost:4321";
const CHAVE_SESSAO = base64url.encode(new Uint8Array(32).fill(7));
const CHAVE_XMPP = base64url.encode(new Uint8Array(32).fill(11));
const SUB = "CgEyEgdkZWNpZGlt";
const DOMINIO = "xmpp.caicara.dev";
const EMAIL = "teste-rede-1@example.org";
const APELIDO = "teste_rede_1";
const NOME = "Teste rede 1";

type Chave = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
let doDex: { privada: Chave; publica: JWK };
let alheia: Chave;

beforeAll(async () => {
  const rsa = await generateKeyPair("RS256");
  doDex = {
    privada: rsa.privateKey,
    publica: { ...(await exportJWK(rsa.publicKey)), kid: "k1", alg: "RS256" },
  };
  alheia = (await generateKeyPair("RS256")).privateKey;
});

beforeEach(() => {
  // Como o servidor sobe: sem as variáveis públicas do build (o Expo não as embute nas API routes).
  vi.stubEnv("EXPO_PUBLIC_ORG", undefined);
  vi.stubEnv("EXPO_PUBLIC_SUPERFICIE", undefined);
  vi.stubEnv("APP_SESSION_KEY", CHAVE_SESSAO);
  for (const nome of [
    "APP_OIDC_ISSUER",
    "APP_OIDC_CLIENT_ID",
    "OIDC_CONNECTOR_ID",
    "APP_PUBLIC_URL",
    "APP_MAPAS_URL",
    "XMPP_DOMAIN",
    "XMPP_MUC_DOMAIN",
    "XMPP_WS_URL",
    "APP_SESSAO_REVOGADAS",
  ])
    vi.stubEnv(nome, undefined);
  vi.stubEnv("XMPP_JWT_KEY", CHAVE_XMPP);
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const agora = () => Math.floor(Date.now() / 1000);
const b64 = (objeto: object) =>
  base64url.encode(new TextEncoder().encode(JSON.stringify(objeto)));
const pedido = (headers: Record<string, string> = {}, metodo = "GET") =>
  new Request(`${ORIGEM}/api/xmpp-token`, { method: metodo, headers });

const claims = (outras: Record<string, unknown> = {}) => ({
  iss: ISSUER,
  aud: CLIENTE,
  sub: SUB,
  iat: agora(),
  exp: agora() + 3600,
  name: NOME,
  preferred_username: APELIDO,
  email: EMAIL,
  ...outras,
});

const assinar = (
  dados: Record<string, unknown>,
  chave: Chave = doDex.privada,
  kid = "k1",
) => new SignJWT(dados).setProtectedHeader({ alg: "RS256", kid }).sign(chave);

/** O Dex só existe como discovery e JWKS; nenhum outro pedido é esperado. */
function dex() {
  const buscar = vi.fn(async (alvo: string | URL) => {
    const url = String(alvo);
    if (url === `${ISSUER}/.well-known/openid-configuration`)
      return Response.json({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/auth`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/keys`,
      });
    if (url === `${ISSUER}/keys`)
      return Response.json({ keys: [doDex.publica] });
    throw new Error(`pedido inesperado: ${url}`);
  });
  vi.stubGlobal("fetch", buscar);
  return { buscar };
}

/** O que o callback do app põe na sessão: o id dela, o emissor do id_token e a pessoa. */
const SESSAO = {
  sid: "sessao-de-teste-".repeat(3),
  emissor: ISSUER,
  sub: SUB,
  nome: NOME,
  usuario: APELIDO,
};

/** Cookie de sessão de verdade (JWE A256GCM), como o callback do app abre. */
async function cookieDeSessao(
  dados: Record<string, unknown> = SESSAO,
  opcoes: {
    chave?: Uint8Array;
    issuer?: string;
    uso?: string;
    exp?: number;
  } = {},
) {
  const valor = await new EncryptJWT(dados)
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuer(opcoes.issuer ?? "rede")
    .setAudience(opcoes.uso ?? "sessao")
    .setExpirationTime(opcoes.exp ?? agora() + 3600)
    .encrypt(opcoes.chave ?? new Uint8Array(32).fill(7));
  return `rede_sessao=${valor}`;
}

const localpartEsperada = (issuer: string, sub: string) =>
  `r-${createHash("sha256").update(`${issuer}|${sub}`).digest("hex").slice(0, 32)}`;

async function rotasDaLoja() {
  const { rotasDaOrg } = await import("../src/servidor/rotas");
  return rotasDaOrg("rede");
}

describe("xmpp-token: quem não provou a identidade não recebe token", () => {
  it("sem sessão: 401, sem password e sem a chave", async () => {
    const rotas = await rotasDaLoja();
    const resposta = await rotas.xmppToken(pedido());
    expect(resposta.status).toBe(401);
    expect(resposta.headers.get("cache-control")).toBe("no-store");
    expect(resposta.headers.get("set-cookie")).toBeNull();
    const corpo = await resposta.text();
    expect(corpo).not.toContain("password");
    expect(corpo).not.toContain(CHAVE_XMPP);
  });

  it("cookie que não é sessão desta organização: 401", async () => {
    const rotas = await rotasDaLoja();
    const falsos = [
      "rede_sessao=",
      "rede_sessao=nao-e-jwe",
      `${await cookieDeSessao(undefined, { chave: new Uint8Array(32).fill(9) })}`,
      await cookieDeSessao(undefined, { issuer: "outra-org" }),
      await cookieDeSessao(undefined, { uso: "login" }),
      await cookieDeSessao(undefined, { exp: agora() - 60 }),
      // Sem o id da sessão ou sem o emissor não há de onde tirar o JID.
      await cookieDeSessao({ sub: SUB, nome: NOME, usuario: APELIDO }),
      await cookieDeSessao({ ...SESSAO, emissor: undefined }),
    ];
    for (const cookie of falsos) {
      const resposta = await rotas.xmppToken(pedido({ cookie }));
      expect(resposta.status).toBe(401);
      expect(await resposta.text()).not.toContain("password");
    }
  });

  const adulterado = async () => {
    const [cabecalho, , assinatura] = (await assinar(claims())).split(".");
    return `${cabecalho}.${b64(claims({ sub: "outra-pessoa" }))}.${assinatura}`;
  };

  it.each([
    ["id_token adulterado (corpo trocado, assinatura antiga)", adulterado],
    ["alg none", () => `${b64({ alg: "none", typ: "JWT" })}.${b64(claims())}.`],
    [
      "HMAC com a chave pública de segredo",
      () =>
        new SignJWT(claims())
          .setProtectedHeader({ alg: "HS256", kid: "k1" })
          .sign(new TextEncoder().encode(JSON.stringify(doDex.publica))),
    ],
    ["assinatura de outra chave", () => assinar(claims(), alheia)],
    [
      "aud de outro cliente",
      () => assinar(claims({ aud: "app-de-outra-org" })),
    ],
    [
      "issuer diferente",
      () => assinar(claims({ iss: "https://outro-dex.example" })),
    ],
    ["token vencido", () => assinar(claims({ exp: agora() - 600 }))],
    ["token sem sub", () => assinar(claims({ sub: undefined }))],
    ["resposta que não é um JWT", () => "nao-e-um-jwt"],
  ] as [string, () => Promise<string> | string][])(
    "%s: recusado com 401",
    async (_, emitir) => {
      dex();
      const rotas = await rotasDaLoja();
      const token = await emitir();
      const resposta = await rotas.xmppToken(
        pedido({ authorization: `Bearer ${token}` }),
      );
      expect(resposta.status).toBe(401);
      expect(resposta.headers.get("cache-control")).toBe("no-store");
      const corpo = await resposta.text();
      expect(corpo).not.toContain("password");
      expect(corpo).not.toContain(CHAVE_XMPP);
    },
  );

  it("Bearer adulterado não cai para a sessão do cookie", async () => {
    dex();
    const rotas = await rotasDaLoja();
    const cookie = await cookieDeSessao();
    const token = await adulterado();
    const resposta = await rotas.xmppToken(
      pedido({ cookie, authorization: `Bearer ${token}` }),
    );
    expect(resposta.status).toBe(401);
    expect(await resposta.text()).not.toContain("password");
  });

  it.each([
    ["vazio", ""],
    ["só o esquema", "Bearer"],
    ["esquema e espaço", "Bearer "],
    ["dois tokens", "Bearer a b"],
    ["esquema em minúsculas, sem token", "bearer"],
    ["outro esquema", "Basic eDp5"],
    ["token sem esquema", "nao-e-um-jwt"],
  ])(
    "Authorization malformado (%s) é 401 e não cai para a sessão do cookie",
    async (_, authorization) => {
      const { buscar } = dex();
      const rotas = await rotasDaLoja();
      const cookie = await cookieDeSessao();
      // O cookie sozinho vale: o 401 abaixo é do Authorization, não de uma sessão ruim.
      expect((await rotas.xmppToken(pedido({ cookie }))).status).toBe(200);
      const resposta = await rotas.xmppToken(pedido({ cookie, authorization }));
      expect(resposta.status).toBe(401);
      expect(await resposta.text()).not.toContain("password");
      expect(buscar).not.toHaveBeenCalled();
    },
  );

  it("sessão encerrada por Sair não recebe token: 401", async () => {
    const rotas = await rotasDaLoja();
    const cookie = await cookieDeSessao({ ...SESSAO, sid: "s".repeat(43) });
    expect((await rotas.xmppToken(pedido({ cookie }))).status).toBe(200);
    const saida = await rotas.logout(
      new Request(`${ORIGEM}/logout`, {
        method: "POST",
        headers: { cookie, "sec-fetch-site": "same-origin" },
      }),
    );
    expect(saida.status).toBe(303);
    const resposta = await rotas.xmppToken(pedido({ cookie }));
    expect(resposta.status).toBe(401);
    expect(await resposta.text()).not.toContain("password");
    // As outras sessões seguem valendo.
    const outra = await cookieDeSessao();
    expect((await rotas.xmppToken(pedido({ cookie: outra }))).status).toBe(200);
  });

  it.each([
    ["Origin de outro site", { origin: "https://outra-org.example" }],
    ["Origin nulo", { origin: "null" }],
    ["Sec-Fetch-Site cross-site", { "sec-fetch-site": "cross-site" }],
    ["Sec-Fetch-Site same-site", { "sec-fetch-site": "same-site" }],
  ])("origem alheia (%s): 403, sem consultar o Dex", async (_, headers) => {
    const { buscar } = dex();
    const rotas = await rotasDaLoja();
    const cookie = await cookieDeSessao();
    const resposta = await rotas.xmppToken(pedido({ cookie, ...headers }));
    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toEqual({ erro: "origem não permitida" });
    expect(buscar).not.toHaveBeenCalled();
  });
});

describe("xmpp-token: sessão válida recebe um JWT curto do ejabberd", () => {
  it("da sessão: JID pelo sub (com issuer), sem e-mail nem apelido; chave fica no servidor", async () => {
    const rotas = await rotasDaLoja();
    const cookie = await cookieDeSessao();
    const resposta = await rotas.xmppToken(
      pedido({ cookie, "sec-fetch-site": "same-origin" }),
    );
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("cache-control")).toBe("no-store");
    expect(resposta.headers.get("set-cookie")).toBeNull();
    expect(resposta.headers.get("content-type")).toContain("application/json");

    const texto = await resposta.text();
    expect(texto).not.toContain(CHAVE_XMPP);
    expect(texto).not.toContain(CHAVE_SESSAO);
    expect(texto).not.toContain(EMAIL);
    const corpo = JSON.parse(texto) as {
      jid: string;
      password: string;
      exp: number;
      nickname: string;
    };
    const { jid, password, exp, nickname } = corpo;

    expect(jid).toMatch(/^r-[0-9a-f]{32}@xmpp\.caicara\.dev$/);
    expect(jid).toBe(`${localpartEsperada(ISSUER, SUB)}@${DOMINIO}`);
    expect(nickname).toBe(APELIDO);

    // O password é um JWT HS256 assinado com a chave do ejabberd, com exp curto.
    expect(decodeProtectedHeader(password)).toMatchObject({
      alg: "HS256",
      typ: "JWT",
    });
    const { payload } = await jwtVerify(password, new Uint8Array(32).fill(11), {
      algorithms: ["HS256"],
    });
    expect(payload.jid).toBe(jid);
    expect(payload.exp).toBe(exp);
    expect(Number(payload.exp) - Number(payload.iat)).toBeLessThanOrEqual(900);
    expect(Number(payload.exp) - Number(payload.iat)).toBeGreaterThan(0);
    // O JWT não carrega o e-mail, o apelido, o nome nem o sub em claro.
    const payloadTexto = JSON.stringify(payload);
    for (const segredo of [
      EMAIL,
      EMAIL.split("@")[0] ?? "",
      APELIDO,
      NOME,
      SUB,
    ])
      expect(payloadTexto).not.toContain(segredo);
    for (const segredo of [EMAIL, APELIDO, SUB]) {
      // O apelido pode coincidir com parte do hash? não: o JID é só `r-<hex>`.
      expect(jid).not.toContain(segredo);
    }
  });

  it("Bearer com id_token conferido do Dex também recebe, sem cookie", async () => {
    const { buscar } = dex();
    const rotas = await rotasDaLoja();
    const token = await assinar(claims());
    const resposta = await rotas.xmppToken(
      pedido({ authorization: `Bearer ${token}` }),
    );
    expect(resposta.status).toBe(200);
    expect(buscar).toHaveBeenCalled();
    const corpo = (await resposta.json()) as {
      jid: string;
      password: string;
      nickname: string;
    };
    expect(corpo.jid).toBe(`${localpartEsperada(ISSUER, SUB)}@${DOMINIO}`);
    expect(corpo.nickname).toBe(APELIDO);
    const { payload } = await jwtVerify(
      corpo.password,
      new Uint8Array(32).fill(11),
      { algorithms: ["HS256"] },
    );
    expect(payload.jid).toBe(corpo.jid);
    expect(JSON.stringify(payload)).not.toContain(EMAIL);
    expect(JSON.stringify(payload)).not.toContain(APELIDO);
  });

  it("sem preferred_username, o apelido do Bearer é o nome", async () => {
    dex();
    const rotas = await rotasDaLoja();
    const token = await assinar(
      claims({ preferred_username: undefined, name: "Só Nome" }),
    );
    const resposta = await rotas.xmppToken(
      pedido({ authorization: `Bearer ${token}` }),
    );
    expect(resposta.status).toBe(200);
    expect((await resposta.json()).nickname).toBe("Só Nome");
  });

  it("sessão de outro emissor é recusada; o mesmo sub lá vira outro JID; XMPP_DOMAIN troca o domínio", async () => {
    const rotas = await rotasDaLoja();
    const cookie = await cookieDeSessao();
    const OUTRO = "https://outro-dex.example";
    vi.stubEnv("APP_OIDC_ISSUER", `${OUTRO}/`);
    // A sessão foi aberta pelo emissor antigo: o sub dela pode ser de outra pessoa no novo.
    const daqui = await rotas.xmppToken(pedido({ cookie }));
    expect(daqui.status).toBe(401);
    expect(await daqui.text()).not.toContain("password");
    // Aberta pelo emissor novo, a sessão vale, e o JID leva o emissor dela.
    const doOutroDex = await rotas.xmppToken(
      pedido({ cookie: await cookieDeSessao({ ...SESSAO, emissor: OUTRO }) }),
    );
    expect(doOutroDex.status).toBe(200);
    const corpoOutro = (await doOutroDex.json()) as { jid: string };
    expect(corpoOutro.jid).toBe(`${localpartEsperada(OUTRO, SUB)}@${DOMINIO}`);

    vi.stubEnv("APP_OIDC_ISSUER", undefined);
    vi.stubEnv("XMPP_DOMAIN", "xmpp.exemplo.org");
    const resposta = await rotas.xmppToken(pedido({ cookie }));
    expect(resposta.status).toBe(200);
    const corpo = (await resposta.json()) as { jid: string };
    expect(corpo.jid).toBe(
      `${localpartEsperada(ISSUER, SUB)}@xmpp.exemplo.org`,
    );
  });

  it("as rotas exportadas em src/servidor/rede são as que respondem", async () => {
    const { xmppToken } = await import("../src/servidor/rede");
    expect((await xmppToken(pedido())).status).toBe(401);
  });
});

describe("xmpp-token: chave do ejabberd configurada no servidor", () => {
  it.each([
    ["ausente", undefined],
    ["vazia", ""],
    ["curta", base64url.encode(new Uint8Array(31).fill(1))],
    ["malformada", "nao-e-base64url!!"],
  ])("XMPP_JWT_KEY %s: 503 sem token", async (_, chave) => {
    vi.stubEnv("XMPP_JWT_KEY", chave ?? undefined);
    const rotas = await rotasDaLoja();
    const cookie = await cookieDeSessao();
    const resposta = await rotas.xmppToken(pedido({ cookie }));
    expect(resposta.status).toBe(503);
    const corpo = await resposta.text();
    expect(JSON.parse(corpo)).toEqual({
      erro: "XMPP não configurado no servidor",
    });
    expect(corpo).not.toContain(CHAVE_XMPP);
  });

  it("a mesma chave em base64url de 32 bytes assina e valida", async () => {
    const outra = new Uint8Array(32).fill(23);
    vi.stubEnv("XMPP_JWT_KEY", base64url.encode(outra));
    const rotas = await rotasDaLoja();
    const resposta = await rotas.xmppToken(
      pedido({ cookie: await cookieDeSessao() }),
    );
    expect(resposta.status).toBe(200);
    const { password } = (await resposta.json()) as { password: string };
    await expect(
      jwtVerify(password, new Uint8Array(32).fill(11), {
        algorithms: ["HS256"],
      }),
    ).rejects.toThrow();
    await expect(
      jwtVerify(password, outra, { algorithms: ["HS256"] }),
    ).resolves.toBeDefined();
  });
});
