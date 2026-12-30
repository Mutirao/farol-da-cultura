// Login e sessão do app da organização, pelas mesmas funções que as API routes chamam. O Dex é de
// mentira (discovery, JWKS e /token respondidos aqui); a criptografia é a de verdade.
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  base64url,
  EncryptJWT,
  exportJWK,
  generateKeyPair,
  type JWK,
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
const JWT_NA_PAGINA = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./;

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
    "APP_SESSAO_REVOGADAS",
  ])
    vi.stubEnv(nome, undefined);
  reiniciarOProcesso();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * O que um reinício do servidor faz: a memória do processo some e o código é carregado de novo. O
 * registro das sessões encerradas mora no processo (globalThis), não no módulo.
 */
function reiniciarOProcesso() {
  delete (globalThis as Record<symbol, unknown>)[
    Symbol.for("farol.app.sessoes-revogadas")
  ];
  vi.resetModules();
}

const agora = () => Math.floor(Date.now() / 1000);
const b64 = (objeto: object) =>
  base64url.encode(new TextEncoder().encode(JSON.stringify(objeto)));

const claims = (nonce: string, outras: Record<string, unknown> = {}) => ({
  iss: ISSUER,
  aud: CLIENTE,
  sub: "CgEyEgdkZWNpZGlt",
  iat: agora(),
  exp: agora() + 3600,
  nonce,
  name: "Teste rede 1",
  preferred_username: "teste_rede_1",
  email: "teste-rede-1@example.org",
  ...outras,
});

const assinar = (
  dados: Record<string, unknown>,
  chave: Chave = doDex.privada,
  kid = "k1",
) => new SignJWT(dados).setProtectedHeader({ alg: "RS256", kid }).sign(chave);

type Emissor = (nonce: string) => Promise<string> | string;
const tokenValido: Emissor = (nonce) => assinar(claims(nonce));

/** fetch de mentira: só o Dex existe; `emitir` decide o id_token que o /token devolve. */
function dex(emitir: Emissor, nonceDoLogin: () => string) {
  const pedidosDeToken: URLSearchParams[] = [];
  const buscar = vi.fn(async (alvo: string | URL, opcoes?: RequestInit) => {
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
    if (url === `${ISSUER}/token` && opcoes?.method === "POST") {
      pedidosDeToken.push(new URLSearchParams(String(opcoes.body)));
      return Response.json({ id_token: await emitir(nonceDoLogin()) });
    }
    throw new Error(`pedido inesperado: ${url}`);
  });
  vi.stubGlobal("fetch", buscar);
  return { pedidosDeToken };
}

const par = (setCookie: string | undefined) => setCookie?.split(";")[0] ?? "";
const cookieDe = (resposta: Response, nome: string) =>
  resposta.headers.getSetCookie().find((c) => c.startsWith(`${nome}=`));
const pedido = (caminho: string, headers: Record<string, string> = {}) =>
  new Request(`${ORIGEM}${caminho}`, { headers });

/** Um navegador: começa o login, e volta do Dex com o state e o cookie que recebeu. */
async function navegador(emitir: Emissor = tokenValido, next = "") {
  let nonce = "";
  const { pedidosDeToken } = dex(emitir, () => nonce);
  const { rotasDaOrg } = await import("../src/servidor/rotas");
  const rotas = rotasDaOrg("rede");
  const ida = await rotas.login(pedido(`/login${next}`));
  const autorizacao = new URL(ida.headers.get("location") ?? "");
  nonce = autorizacao.searchParams.get("nonce") ?? "";
  const state = autorizacao.searchParams.get("state") ?? "";
  const cookieLogin = cookieDe(ida, "rede_login");
  const voltar = (comState = state, cookie = par(cookieLogin)) =>
    rotas.callback(
      pedido(`/callback?state=${comState}&code=codigo-de-teste`, { cookie }),
    );
  return {
    rotas,
    ida,
    autorizacao,
    state,
    cookieLogin,
    voltar,
    pedidosDeToken,
  };
}

/** Quem a API de sessão diz que está logado com esse cookie. */
async function pessoaDe(
  rotas: Awaited<ReturnType<typeof navegador>>["rotas"],
  cookie: string,
  headers: Record<string, string> = {},
) {
  const resposta = await rotas.sessaoAtual(
    pedido("/api/sessao", { cookie, ...headers }),
  );
  return { status: resposta.status, corpo: await resposta.json() };
}

describe("login", () => {
  it("pede code ao Dex com PKCE S256, state e nonce, como cliente público", async () => {
    const { ida, autorizacao, voltar, pedidosDeToken } = await navegador();
    expect(ida.status).toBe(302);
    expect(`${autorizacao.origin}${autorizacao.pathname}`).toBe(
      `${ISSUER}/auth`,
    );
    const q = autorizacao.searchParams;
    expect(q.get("client_id")).toBe(CLIENTE);
    expect(q.get("response_type")).toBe("code");
    expect(q.get("redirect_uri")).toBe(`${ORIGEM}/app/callback`);
    expect(q.get("scope")).toBe("openid email profile");
    expect(q.get("connector_id")).toBe("decidim");
    expect(q.get("code_challenge_method")).toBe("S256");
    expect(q.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(q.get("state")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(q.get("nonce")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(q.get("state")).not.toBe(q.get("nonce"));

    // A troca é do servidor: leva o code_verifier do desafio e nenhum client_secret.
    await voltar();
    expect(pedidosDeToken).toHaveLength(1);
    const troca = pedidosDeToken[0] as URLSearchParams;
    expect(Object.fromEntries(troca)).toMatchObject({
      grant_type: "authorization_code",
      code: "codigo-de-teste",
      client_id: CLIENTE,
      redirect_uri: `${ORIGEM}/app/callback`,
    });
    expect(troca.has("client_secret")).toBe(false);
    const verificador = troca.get("code_verifier") ?? "";
    const desafio = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(verificador),
    );
    expect(base64url.encode(new Uint8Array(desafio))).toBe(
      q.get("code_challenge"),
    );
  });

  it("state, nonce e code_verifier ficam num cookie curto, httpOnly e cifrado", async () => {
    const { ida, cookieLogin, autorizacao } = await navegador();
    expect(ida.headers.getSetCookie()).toHaveLength(1);
    expect(cookieLogin?.split("; ").slice(1)).toEqual([
      "Path=/app",
      "Max-Age=600",
      "HttpOnly",
      "SameSite=Lax",
    ]);
    expect(ida.headers.get("cache-control")).toBe("no-store");
    const valor = par(cookieLogin);
    for (const nome of ["state", "nonce", "code_challenge"])
      expect(valor).not.toContain(autorizacao.searchParams.get(nome));
  });

  it("com https os cookies são Secure e o redirect é o da origem pública", async () => {
    vi.stubEnv("APP_PUBLIC_URL", "https://rede.soberania.digital/");
    const { cookieLogin, autorizacao, voltar } = await navegador();
    expect(autorizacao.searchParams.get("redirect_uri")).toBe(
      "https://rede.soberania.digital/app/callback",
    );
    expect(cookieLogin).toMatch(/; Secure$/);
    expect(cookieDe(await voltar(), "rede_sessao")).toMatch(/; Secure$/);
  });

  it("as variáveis APP_OIDC_* substituem o cliente do contrato", async () => {
    vi.stubEnv("APP_OIDC_CLIENT_ID", "outro-cliente");
    vi.stubEnv("OIDC_CONNECTOR_ID", "");
    const { autorizacao } = await navegador();
    expect(autorizacao.searchParams.get("client_id")).toBe("outro-cliente");
    expect(autorizacao.searchParams.has("connector_id")).toBe(false);
  });

  it("sem APP_SESSION_KEY não há login: nenhuma chave padrão", async () => {
    for (const chave of [undefined, "", "curta", base64url.encode("x")]) {
      vi.stubEnv("APP_SESSION_KEY", chave);
      vi.resetModules();
      await expect(navegador()).rejects.toThrow(/APP_SESSION_KEY/);
    }
  });

  it("a organização vem da pasta de rotas, não do ambiente do servidor", async () => {
    for (const doAmbiente of [undefined, "farol", "outra-org"]) {
      vi.stubEnv("EXPO_PUBLIC_ORG", doAmbiente);
      vi.resetModules();
      const { autorizacao, cookieLogin } = await navegador();
      expect(autorizacao.searchParams.get("redirect_uri")).toBe(
        `${ORIGEM}/app/callback`,
      );
      expect(autorizacao.searchParams.get("client_id")).toBe(CLIENTE);
      expect(cookieLogin).toMatch(/^rede_login=[^;]+; Path=\/app; /);
    }
    // As rotas da Rede são as que as API routes de src/app-rede exportam.
    const daRede = await import("../src/servidor/rede");
    const ida = await daRede.login(pedido("/login"));
    expect(cookieDe(ida, "rede_login")).toBeDefined();

    const { rotasDaOrg } = await import("../src/servidor/rotas");
    expect(() => rotasDaOrg("fantasma")).toThrow(/organização sem marca/);
    // Organização sem cliente OIDC no contrato não tem login.
    await expect(rotasDaOrg("farol").login(pedido("/login"))).rejects.toThrow(
      /sem cliente OIDC/,
    );
  });

  it.each([
    ["", "/app/minha-rede"],
    ["?next=/app/participar", "/app/participar"],
    ["?next=https://outro.example/app/", "/app/minha-rede"],
    ["?next=//outro.example/app/", "/app/minha-rede"],
    ["?next=/app/../painel", "/app/minha-rede"],
    ["?next=/outra-area", "/app/minha-rede"],
    ["?next=/app%5C@outro.example", "/app/minha-rede"],
  ])("depois do login (%j) a pessoa vai para %s", async (next, destino) => {
    const { voltar } = await navegador(tokenValido, next);
    const volta = await voltar();
    expect(volta.status).toBe(302);
    expect(volta.headers.get("location")).toBe(destino);
  });
});

describe("callback", () => {
  it("abre a sessão em cookie httpOnly e não entrega token a ninguém", async () => {
    const { rotas, voltar } = await navegador();
    const volta = await voltar();
    expect(volta.status).toBe(302);
    expect(volta.headers.get("location")).toBe("/app/minha-rede");
    expect(volta.headers.get("cache-control")).toBe("no-store");
    expect(await volta.text()).toBe("");

    const sessao = cookieDe(volta, "rede_sessao");
    const atributos = sessao?.split("; ").slice(1) ?? [];
    expect(atributos[0]).toBe("Path=/app");
    expect(Number(atributos[1]?.replace("Max-Age=", ""))).toBeGreaterThan(3500);
    expect(atributos.slice(2)).toEqual(["HttpOnly", "SameSite=Lax"]);
    // O login pendente é de uso único: o cookie dele sai na mesma resposta.
    expect(cookieDe(volta, "rede_login")).toMatch(/^rede_login=; .*Max-Age=0/);

    const { status, corpo } = await pessoaDe(rotas, par(sessao));
    expect(status).toBe(200);
    expect(corpo).toEqual({
      pessoa: { nome: "Teste rede 1", usuario: "teste_rede_1" },
      mapas: "https://mapas.tec.br",
    });
    expect(JSON.stringify(corpo)).not.toMatch(JWT_NA_PAGINA);
  });

  it("state trocado é recusado com 400, sem trocar o code e sem sessão", async () => {
    const { voltar, state, cookieLogin, pedidosDeToken } = await navegador();
    const trocado = "A".repeat(43);
    const recusas = [
      await voltar(trocado),
      await voltar(state, ""),
      await voltar(trocado, ""),
      await voltar("", par(cookieLogin)),
    ];
    for (const recusa of recusas) {
      expect(recusa.status).toBe(400);
      expect(cookieDe(recusa, "rede_sessao")).toBeUndefined();
      expect(cookieDe(recusa, "rede_login")).toMatch(/Max-Age=0/);
      expect(await recusa.text()).toContain("Login não concluído");
    }
    expect(pedidosDeToken).toHaveLength(0);
  });

  it("o state de um navegador não vale com o cookie de outro", async () => {
    const vitima = await navegador();
    const atacante = await navegador();
    const injetado = await vitima.voltar(atacante.state);
    expect(injetado.status).toBe(400);
    expect(cookieDe(injetado, "rede_sessao")).toBeUndefined();
  });

  it("cookie de login vencido é recusado", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { voltar } = await navegador();
      vi.setSystemTime(Date.now() + 11 * 60_000);
      expect((await voltar()).status).toBe(400);
    } finally {
      vi.useRealTimers();
    }
  });

  it("erro do provedor e resposta sem code não abrem sessão", async () => {
    const { rotas, state, cookieLogin } = await navegador();
    const cookie = par(cookieLogin);
    const negado = await rotas.callback(
      pedido(`/callback?state=${state}&error=<b>access_denied</b>`, { cookie }),
    );
    expect(negado.status).toBe(400);
    expect(await negado.text()).not.toContain("<b>");
    const semCode = await rotas.callback(
      pedido(`/callback?state=${state}`, { cookie }),
    );
    expect(semCode.status).toBe(400);
    for (const r of [negado, semCode])
      expect(cookieDe(r, "rede_sessao")).toBeUndefined();
  });

  const adulterar = async (nonce: string) => {
    const [cabecalho, , assinatura] = (await tokenValido(nonce)).split(".");
    return `${cabecalho}.${b64(claims(nonce, { sub: "outra-pessoa" }))}.${assinatura}`;
  };
  const recusados: [string, Emissor][] = [
    ["token adulterado (corpo trocado, assinatura antiga)", adulterar],
    [
      "alg none",
      (nonce) => `${b64({ alg: "none", typ: "JWT" })}.${b64(claims(nonce))}.`,
    ],
    [
      "HMAC com a chave pública de segredo",
      (nonce) =>
        new SignJWT(claims(nonce))
          .setProtectedHeader({ alg: "HS256", kid: "k1" })
          .sign(new TextEncoder().encode(JSON.stringify(doDex.publica))),
    ],
    ["assinatura de outra chave", (nonce) => assinar(claims(nonce), alheia)],
    [
      "aud de outro cliente",
      (nonce) => assinar(claims(nonce, { aud: "app-de-outra-org" })),
    ],
    [
      "vários aud e azp de outro cliente",
      (nonce) =>
        assinar(
          claims(nonce, { aud: [CLIENTE, "outro"], azp: "app-de-outra-org" }),
        ),
    ],
    [
      "emissor diferente",
      (nonce) => assinar(claims(nonce, { iss: "https://outro-dex.example" })),
    ],
    ["nonce de outro login", () => assinar(claims("B".repeat(43)))],
    [
      "token sem nonce",
      (nonce) => assinar(claims(nonce, { nonce: undefined })),
    ],
    [
      "token vencido",
      (nonce) => assinar(claims(nonce, { exp: agora() - 600 })),
    ],
    ["token sem sub", (nonce) => assinar(claims(nonce, { sub: undefined }))],
    ["resposta que não é um JWT", () => "não é um token"],
  ];
  it.each(recusados)("%s: recusado, sem sessão", async (_, emitir) => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const { voltar, pedidosDeToken } = await navegador(emitir);
    const volta = await voltar();
    expect(pedidosDeToken).toHaveLength(1);
    expect(volta.status).toBe(502);
    expect(cookieDe(volta, "rede_sessao")).toBeUndefined();
    expect(cookieDe(volta, "rede_login")).toMatch(/Max-Age=0/);
    const corpo = await volta.text();
    expect(corpo).toContain("Login não concluído");
    expect(corpo).not.toMatch(JWT_NA_PAGINA);
    // O registro do erro também não leva o token.
    expect(JSON.stringify(registro.mock.calls)).not.toMatch(JWT_NA_PAGINA);
  });

  it("vários aud valem quando o azp é este cliente", async () => {
    const { voltar } = await navegador((nonce) =>
      assinar(claims(nonce, { aud: [CLIENTE, "outro"], azp: CLIENTE })),
    );
    expect(cookieDe(await voltar(), "rede_sessao")).toBeDefined();
  });
});

describe("sessão", () => {
  async function logado() {
    const { rotas, voltar, cookieLogin } = await navegador();
    return {
      rotas,
      cookieLogin,
      sessao: par(cookieDe(await voltar(), "rede_sessao")),
    };
  }

  it("sem cookie ninguém está logado, e a resposta não fica em cache", async () => {
    const { rotas } = await navegador();
    const resposta = await rotas.sessaoAtual(pedido("/api/sessao"));
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("cache-control")).toBe("no-store");
    expect((await resposta.json()).pessoa).toBeNull();
  });

  it("origem de outra organização é recusada, com ou sem sessão", async () => {
    const { rotas, sessao } = await logado();
    const alheias: Record<string, string>[] = [
      { origin: "https://outra-org.example" },
      { origin: "https://agenda.soberania.digital" },
      { origin: "null" },
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-site" },
      { "sec-fetch-site": "cross-site", origin: ORIGEM },
    ];
    for (const headers of alheias) {
      for (const cookie of [sessao, ""]) {
        const { status, corpo } = await pessoaDe(rotas, cookie, headers);
        expect(status).toBe(403);
        expect(corpo).toEqual({ erro: "origem não permitida" });
      }
      const saida = await rotas.logout(
        new Request(`${ORIGEM}/logout`, { method: "POST", headers }),
      );
      expect(saida.status).toBe(403);
      expect(saida.headers.getSetCookie()).toEqual([]);
    }
    const mesmaOrigem: Record<string, string>[] = [
      { "sec-fetch-site": "same-origin" },
      { "sec-fetch-site": "none" },
      { origin: ORIGEM },
      {},
    ];
    for (const headers of mesmaOrigem)
      expect((await pessoaDe(rotas, sessao, headers)).corpo.pessoa).toEqual({
        nome: "Teste rede 1",
        usuario: "teste_rede_1",
      });
  });

  it("cookie adulterado, de outra chave, de outra organização, de login ou sem id não é sessão", async () => {
    const { rotas, sessao, cookieLogin } = await logado();
    const pessoa = { sub: "x", nome: "Intrusa", usuario: null };
    const completa = { sid: "s".repeat(43), emissor: ISSUER, ...pessoa };
    const selar = (
      emissor: string,
      chave: Uint8Array,
      uso = "sessao",
      dados: Record<string, unknown> = completa,
    ) =>
      new EncryptJWT(dados)
        .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
        .setIssuer(emissor)
        .setAudience(uso)
        .setExpirationTime(agora() + 3600)
        .encrypt(chave);
    const daCasa = new Uint8Array(32).fill(7);
    const falsos = [
      `${sessao.slice(0, -4)}AAAA`,
      `rede_sessao=${await selar("rede", new Uint8Array(32).fill(9))}`,
      `rede_sessao=${await selar("outra-org", daCasa)}`,
      `rede_sessao=${await selar("rede", daCasa, "login")}`,
      `rede_sessao=${par(cookieLogin).replace("rede_login=", "")}`,
      "rede_sessao=",
      `rede_sessao=${b64({ alg: "none" })}.${b64({ sub: "x", nome: "Intrusa" })}.`,
      // Sem o id (não daria para encerrá-la) ou sem o emissor (não se sabe de quem é o sub).
      `rede_sessao=${await selar("rede", daCasa, "sessao", pessoa)}`,
      `rede_sessao=${await selar("rede", daCasa, "sessao", { ...completa, sid: undefined })}`,
      `rede_sessao=${await selar("rede", daCasa, "sessao", { ...completa, emissor: undefined })}`,
    ];
    for (const cookie of falsos)
      expect((await pessoaDe(rotas, cookie)).corpo.pessoa).toBeNull();
    // A mesma forma, com a chave e a organização certas, abre: o teste acima não passa por acaso.
    const certo = `rede_sessao=${await selar("rede", daCasa)}`;
    expect((await pessoaDe(rotas, certo)).corpo.pessoa?.nome).toBe("Intrusa");
  });

  it("a sessão vence junto com o id_token", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { rotas, sessao } = await logado();
      expect((await pessoaDe(rotas, sessao)).corpo.pessoa).not.toBeNull();
      vi.setSystemTime(Date.now() + 3601_000);
      expect((await pessoaDe(rotas, sessao)).corpo.pessoa).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  const sair = (
    rotas: Awaited<ReturnType<typeof navegador>>["rotas"],
    cookie: string,
  ) =>
    rotas.logout(
      new Request(`${ORIGEM}/logout`, {
        method: "POST",
        headers: { cookie, "sec-fetch-site": "same-origin", origin: ORIGEM },
      }),
    );

  it("sair apaga o cookie e volta ao início", async () => {
    const { rotas, sessao } = await logado();
    const saida = await sair(rotas, sessao);
    expect(saida.status).toBe(303);
    expect(saida.headers.get("location")).toBe("/app/");
    expect(saida.headers.getSetCookie()).toEqual([
      "rede_sessao=; Path=/app; Max-Age=0; HttpOnly; SameSite=Lax",
    ]);
  });

  it("sair encerra a sessão no servidor: a cópia do cookie não vale mais", async () => {
    const { rotas, sessao } = await logado();
    const outroLogin = (await logado()).sessao;
    expect((await pessoaDe(rotas, sessao)).corpo.pessoa).not.toBeNull();

    expect((await sair(rotas, sessao)).status).toBe(303);
    expect((await pessoaDe(rotas, sessao)).corpo.pessoa).toBeNull();
    // Encerra aquela sessão, não a pessoa: o outro login dela segue de pé.
    expect((await pessoaDe(rotas, outroLogin)).corpo.pessoa).not.toBeNull();
    // Sair de novo com o cookie já encerrado, ou sem cookie, só apaga o cookie.
    for (const cookie of [sessao, ""])
      expect((await sair(rotas, cookie)).status).toBe(303);
  });

  it("o encerramento vale em todas as rotas do processo, não só no módulo que o registrou", async () => {
    // Cada API route do export é um pacote à parte: a rota que encerra e a que confere podem não
    // dividir a mesma instância dos módulos. Aqui são duas cargas do código no mesmo processo.
    const { rotas: pacoteDoLogout, sessao } = await logado();
    vi.resetModules();
    const { rotasDaOrg } = await import("../src/servidor/rotas");
    const pacoteDaSessao = rotasDaOrg("rede");
    expect(
      (await pessoaDe(pacoteDaSessao, sessao)).corpo.pessoa,
    ).not.toBeNull();
    await sair(pacoteDoLogout, sessao);
    expect((await pessoaDe(pacoteDaSessao, sessao)).corpo.pessoa).toBeNull();
  });

  describe("depois de reiniciar o servidor", () => {
    let pasta: string;
    let arquivo: string;
    beforeEach(() => {
      pasta = mkdtempSync(join(tmpdir(), "revogadas-"));
      arquivo = join(pasta, "revogadas.jsonl");
    });
    afterEach(() => {
      for (const nome of [arquivo, `${arquivo}.novo`])
        if (existsSync(nome)) unlinkSync(nome);
      rmdirSync(pasta);
    });
    const rotasNovas = async () =>
      (await import("../src/servidor/rotas")).rotasDaOrg("rede");

    it("sem APP_SESSAO_REVOGADAS a sessão encerrada volta; com o arquivo, não", async () => {
      const semArquivo = await logado();
      await sair(semArquivo.rotas, semArquivo.sessao);
      reiniciarOProcesso();
      // O limite documentado: só em memória, o registro não passa do reinício.
      expect(
        (await pessoaDe(await rotasNovas(), semArquivo.sessao)).corpo.pessoa,
      ).not.toBeNull();

      vi.stubEnv("APP_SESSAO_REVOGADAS", arquivo);
      reiniciarOProcesso();
      const { rotas, sessao } = await logado();
      const outroLogin = (await logado()).sessao;
      expect((await sair(rotas, sessao)).status).toBe(303);
      reiniciarOProcesso();
      const depois = await rotasNovas();
      expect((await pessoaDe(depois, sessao)).corpo.pessoa).toBeNull();
      expect((await pessoaDe(depois, outroLogin)).corpo.pessoa).not.toBeNull();
      // No arquivo vai o prazo e o id da sessão; nada da pessoa.
      const gravado = readFileSync(arquivo, "utf8");
      expect(gravado).toMatch(/^\d+ [\w-]{43}\n$/);
      expect(gravado).not.toMatch(/Teste rede|teste_rede|CgEyEgdkZWNpZGlt/);
    });

    it("o registro dura até o exp da sessão: linha vencida sai do arquivo na carga", async () => {
      vi.stubEnv("APP_SESSAO_REVOGADAS", arquivo);
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        const curta = await logado();
        await sair(curta.rotas, curta.sessao);
        vi.setSystemTime(Date.now() + 1800_000);
        const longa = await logado();
        await sair(longa.rotas, longa.sessao);
        expect(readFileSync(arquivo, "utf8").trim().split("\n")).toHaveLength(
          2,
        );

        // Passa o exp da primeira (1 h), não o da segunda.
        vi.setSystemTime(Date.now() + 1801_000);
        reiniciarOProcesso();
        const depois = await rotasNovas();
        expect((await pessoaDe(depois, longa.sessao)).corpo.pessoa).toBeNull();
        expect(readFileSync(arquivo, "utf8").trim().split("\n")).toHaveLength(
          1,
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it("sem conseguir gravar, sair responde 500 e a sessão continua: não finge que saiu", async () => {
      vi.stubEnv(
        "APP_SESSAO_REVOGADAS",
        join(pasta, "nao-existe", "revogadas"),
      );
      const registro = vi.spyOn(console, "error").mockImplementation(() => {});
      const { rotas, sessao } = await logado();
      const saida = await sair(rotas, sessao);
      expect(saida.status).toBe(500);
      expect(saida.headers.getSetCookie()).toEqual([]);
      expect(registro).toHaveBeenCalled();
      expect((await pessoaDe(rotas, sessao)).corpo.pessoa).not.toBeNull();
    });

    it("arquivo que não dá para ler: ninguém é dado como logado", async () => {
      // Uma pasta no lugar do arquivo: a leitura falha, e o servidor não sabe quem saiu.
      vi.stubEnv("APP_SESSAO_REVOGADAS", pasta);
      const { rotas, sessao } = await logado();
      await expect(pessoaDe(rotas, sessao)).rejects.toThrow();
    });
  });

  it("sessão aberta por outro emissor deixa de valer quando APP_OIDC_ISSUER muda", async () => {
    const { rotas, sessao } = await logado();
    vi.stubEnv("APP_OIDC_ISSUER", "https://id.soberania.digital");
    expect((await pessoaDe(rotas, sessao)).corpo.pessoa).toBeNull();
    vi.stubEnv("APP_OIDC_ISSUER", `${ISSUER}/`);
    expect((await pessoaDe(rotas, sessao)).corpo.pessoa).not.toBeNull();
  });
});
