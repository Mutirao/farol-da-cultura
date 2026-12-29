// Sondagem T4a — a Conta da Rede (Dex) vira sessão do Supabase Auth do Farol?
//   node scripts/sondagem-login-kit/reproduzir.ts
// Sobe tudo do zero, afirma cada caso, derruba tudo e sai 0 só se todos passarem.
// Relatório: docs/relatorios/2026-12-24-sondagem-login-kit.md
import assert from "node:assert/strict";
import { createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  adminViaApi,
  bancoCuradoria,
  provisionarCurador,
} from "../provisionar-curador.ts";
import {
  API,
  AUTH_SEM_CONFIRMACAO,
  CORREIO,
  type Conta,
  EMISSOR,
  esperar,
  PAINEL,
  PROVEDOR,
  REST_TERCEIROS,
  subirAmbiente,
} from "./ambiente.ts";
import { criarPkce } from "./navegador.ts";

interface Sessao {
  access_token: string;
  user: { id: string; email?: string; app_metadata: { providers?: string[] } };
}

type Resultado = { sessao: Sessao } | { recusa: string };

const amb = await subirAmbiente();
const { navegador, sql, contas } = amb;

const json = (token?: string): Record<string, string> => ({
  apikey: amb.anon,
  "content-type": "application/json",
  ...(token ? { authorization: `Bearer ${token}` } : {}),
});

const claims = (jwt: string) =>
  JSON.parse(
    Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString("utf8"),
  ) as Record<string, unknown>;

const mostrar = (titulo: string, dados: unknown) =>
  console.log(`\n[ok] ${titulo}\n${JSON.stringify(dados, null, 2)}`);

/** O que `supabase.auth.signInWithOAuth({ provider })` faz com flowType "pkce". */
async function entrarPelaContaDaRede(
  conta: Conta,
  auth = `${API}/auth/v1`,
): Promise<Resultado> {
  const { verificador, desafio } = criarPkce();
  const inicio = new URL(`${auth}/authorize`);
  inicio.search = new URLSearchParams({
    provider: PROVEDOR,
    redirect_to: PAINEL,
    code_challenge: desafio,
    code_challenge_method: "s256",
  }).toString();
  const volta = await navegador.entrar(inicio.href, conta, PAINEL);
  const codigo = volta.searchParams.get("code");
  if (!codigo) {
    const erro = volta.searchParams;
    return {
      recusa: `${erro.get("error_code")}: ${erro.get("error_description")}`,
    };
  }
  return pedirToken(
    "pkce",
    { auth_code: codigo, code_verifier: verificador },
    auth,
  );
}

async function pedirToken(
  tipo: "pkce" | "id_token",
  corpo: Record<string, string>,
  auth = `${API}/auth/v1`,
): Promise<Resultado> {
  const r = await navegador.pedir(`${auth}/token?grant_type=${tipo}`, {
    metodo: "POST",
    cabecalhos: json(),
    corpo: JSON.stringify(corpo),
  });
  return r.status === 200
    ? { sessao: JSON.parse(r.corpo) as Sessao }
    : { recusa: `HTTP ${r.status} ${r.corpo}` };
}

/** Login direto no Dex por um cliente público, como um app faria sem o Supabase. */
async function tokensDoDex(conta: Conta, cliente: string) {
  const { verificador, desafio } = criarPkce();
  const inicio = new URL(`${EMISSOR}/auth`);
  inicio.search = new URLSearchParams({
    client_id: cliente,
    redirect_uri: PAINEL,
    response_type: "code",
    scope: "openid email profile",
    state: randomBytes(8).toString("hex"),
    code_challenge: desafio,
    code_challenge_method: "S256",
  }).toString();
  const volta = await navegador.entrar(inicio.href, conta, PAINEL);
  const r = await navegador.pedir(`${EMISSOR}/token`, {
    metodo: "POST",
    cabecalhos: { "content-type": "application/x-www-form-urlencoded" },
    corpo: new URLSearchParams({
      grant_type: "authorization_code",
      code: volta.searchParams.get("code") ?? "",
      redirect_uri: PAINEL,
      client_id: cliente,
      code_verifier: verificador,
    }).toString(),
  });
  assert.equal(r.status, 200, r.corpo);
  return JSON.parse(r.corpo) as { id_token: string; access_token: string };
}

/** Corpo da resposta de `current_curator()` para quem porta o token. */
async function curadorAtual(
  token: string,
  base = `${API}/rest/v1`,
): Promise<string> {
  const r = await navegador.pedir(`${base}/rpc/current_curator`, {
    metodo: "POST",
    cabecalhos: json(token),
    corpo: "{}",
  });
  return r.corpo;
}

function comSessao(r: Resultado): Sessao {
  assert.ok("sessao" in r, `esperava sessão, veio ${JSON.stringify(r)}`);
  return r.sessao;
}

function comRecusa(r: Resultado, padrao: RegExp): string {
  assert.ok("recusa" in r, "esperava recusa, veio sessão");
  assert.match(r.recusa, padrao);
  return r.recusa;
}

const identidades = async (authUserId: string) =>
  (
    await sql<{ provider: string }[]>`
      select provider from auth.identities
      where user_id = ${authUserId} order by provider`
  ).map((i) => i.provider);

const contarContas = async () =>
  (await sql<{ n: number }[]>`select count(*)::int as n from auth.users`)[0]?.n;

/** Conta confirmada + linha legada + scripts/provisionar-curador.ts. */
async function criarCurador(email: string) {
  const criada = await navegador.pedir(`${API}/auth/v1/admin/users`, {
    metodo: "POST",
    cabecalhos: { ...json(amb.servico), apikey: amb.servico },
    corpo: JSON.stringify({ email, email_confirm: true }),
  });
  assert.equal(criada.status, 200, criada.corpo);
  await sql`insert into public.users (email, is_active, role)
            values (${email}, true, 'curator')`;
  const r = await provisionarCurador(
    { email },
    {
      banco: bancoCuradoria(sql),
      admin: adminViaApi(API, amb.servico),
    },
  );
  if (r.status !== "vinculado") throw new Error(`provisionamento: ${r.status}`);
  return r;
}

async function cadastrarProvedor() {
  const r = await navegador.pedir(`${API}/auth/v1/admin/custom-providers`, {
    metodo: "POST",
    cabecalhos: { ...json(amb.servico), apikey: amb.servico },
    corpo: JSON.stringify({
      provider_type: "oidc",
      identifier: PROVEDOR,
      name: "Conta da Rede",
      client_id: "painel-farol",
      client_secret: amb.segredoCliente,
      acceptable_client_ids: ["painel-farol-publico"], // só para medir a alternativa (c)
      issuer: EMISSOR,
      scopes: ["openid", "email", "profile"],
      authorization_params: { connector_id: "local" }, // em produção: "supabase"
    }),
  });
  assert.ok(r.status === 200 || r.status === 201, `${r.status} ${r.corpo}`);
}

async function entrarNoKeycloak(): Promise<string> {
  const url = `${API}/auth/v1/authorize?provider=keycloak&redirect_to=${encodeURIComponent(PAINEL)}`;
  try {
    await navegador.entrar(url, contas.curadora, PAINEL);
  } catch (erro) {
    return (erro as Error).message;
  }
  return "entrou";
}

/** Login de reserva, no caso de o painel passar a usar flowType "pkce". */
async function codigoPorEmail() {
  const { desafio } = criarPkce();
  const { email } = contas.curadora;
  const pedido = await navegador.pedir(`${API}/auth/v1/otp`, {
    metodo: "POST",
    cabecalhos: json(),
    corpo: JSON.stringify({
      email,
      create_user: false,
      code_challenge: desafio,
      code_challenge_method: "s256",
    }),
  });
  assert.equal(pedido.status, 200, pedido.corpo);
  let codigo = "";
  await esperar("o e-mail com o código", async () => {
    const busca = await navegador.pedir(
      `${CORREIO}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
    );
    const { messages } = JSON.parse(busca.corpo) as {
      messages: { ID: string }[];
    };
    if (!messages[0]) return false;
    const mensagem = await navegador.pedir(
      `${CORREIO}/api/v1/message/${messages[0].ID}`,
    );
    const { Text } = JSON.parse(mensagem.corpo) as { Text: string };
    codigo = /\b\d{6}\b/.exec(Text)?.[0] ?? "";
    return codigo !== "";
  });
  const r = await navegador.pedir(`${API}/auth/v1/verify`, {
    metodo: "POST",
    cabecalhos: json(),
    corpo: JSON.stringify({ type: "email", email, token: codigo }),
  });
  assert.equal(r.status, 200, r.corpo);
  const sessao = JSON.parse(r.corpo) as Sessao;
  const papel = await curadorAtual(sessao.access_token);
  assert.match(papel, /^\d+$/);
  return { email: sessao.user.email, current_curator: Number(papel) };
}

async function rodar() {
  console.log(`Auth: ${amb.imagemAuth}`);
  // A sondagem mede o Auth sem a proteção da migração 20261224000200, que
  // depois foi instalada pela T4; sem este drop o caso não verificado já é
  // barrado pelo gatilho e a medição do Auth puro não acontece.
  await sql`drop function if exists private.validar_identidade_conta_rede() cascade`;
  const curadora = await criarCurador(contas.curadora.email);
  const segunda = await criarCurador(contas.naoVerificada.email);
  const terceira = await criarCurador(contas.naoVerificada2.email);
  await cadastrarProvedor();

  // 1. Caminho escolhido.
  const entrada = comSessao(await entrarPelaContaDaRede(contas.curadora));
  const papel = await curadorAtual(entrada.access_token);
  assert.equal(entrada.user.email, contas.curadora.email);
  assert.equal(entrada.user.id, curadora.authUserId);
  assert.equal(papel, String(curadora.userId));
  mostrar("POSITIVO: a curadora entra pela Conta da Rede", {
    email: entrada.user.email,
    mesma_conta_provisionada: true,
    providers: entrada.user.app_metadata.providers,
    role: claims(entrada.access_token).role,
    amr: claims(entrada.access_token).amr,
    current_curator: Number(papel),
  });

  const visitante = comSessao(await entrarPelaContaDaRede(contas.naoCuradora));
  assert.equal(await curadorAtual(visitante.access_token), "null");
  mostrar("NEGATIVO: quem não é curadora tem sessão, mas não é curadora", {
    email: visitante.user.email,
    current_curator: null,
  });

  const recusa = comRecusa(
    await entrarPelaContaDaRede(contas.naoVerificada),
    /provider_email_needs_verification/,
  );
  assert.deepEqual(await identidades(segunda.authUserId), ["email"]);
  mostrar("NEGATIVO: e-mail de curadora, não verificado no Dex, é recusado", {
    recusa,
    identidades_da_curadora: ["email"],
  });

  // 2. A recusa acima deixa uma conta sem e-mail presa ao `sub`.
  await amb.marcarVerificado("naoVerificada");
  const presa = comSessao(await entrarPelaContaDaRede(contas.naoVerificada));
  assert.notEqual(presa.user.id, segunda.authUserId);
  assert.equal(await curadorAtual(presa.access_token), "null");
  mostrar("RISCO: depois de verificar o e-mail, ela cai na conta duplicada", {
    email_da_sessao: presa.user.email ?? null,
    mesma_conta_provisionada: false,
    current_curator: null,
  });

  // 3. "Confirm email" desligado (como no config.toml de hoje) e o gatilho proposto.
  await amb.subirAuthSemConfirmacao();
  const invasao = comSessao(
    await entrarPelaContaDaRede(contas.naoVerificada2, AUTH_SEM_CONFIRMACAO),
  );
  assert.equal(invasao.user.id, terceira.authUserId);
  const papelInvasao = await curadorAtual(invasao.access_token);
  assert.equal(papelInvasao, String(terceira.userId));
  mostrar("RISCO: sem 'Confirm email', o e-mail não verificado É vinculado", {
    email: invasao.user.email,
    entrou_na_conta_da_curadora: true,
    current_curator: Number(papelInvasao),
  });

  await sql`delete from auth.identities
            where provider = ${PROVEDOR} and user_id = ${terceira.authUserId}`;
  await sql.unsafe(
    await readFile(new URL("proposta-schema.sql", import.meta.url), "utf8"),
  );
  const contasAntes = await contarContas();
  const semConfirmacao = comRecusa(
    await entrarPelaContaDaRede(contas.naoVerificada2, AUTH_SEM_CONFIRMACAO),
    /./,
  );
  const comConfirmacao = comRecusa(
    await entrarPelaContaDaRede(contas.naoVerificada2),
    /./,
  );
  assert.deepEqual(await identidades(terceira.authUserId), ["email"]);
  assert.equal(await contarContas(), contasAntes);
  comSessao(await entrarPelaContaDaRede(contas.curadora));
  await amb.marcarVerificado("naoVerificada2");
  const liberada = comSessao(
    await entrarPelaContaDaRede(contas.naoVerificada2),
  );
  assert.equal(liberada.user.id, terceira.authUserId);
  mostrar("PROPOSTA: com o gatilho, os dois riscos somem", {
    recusa_sem_confirm_email: semConfirmacao,
    recusa_com_confirm_email: comConfirmacao,
    conta_duplicada_criada: false,
    curadora_verificada_continua_entrando: true,
    entra_na_conta_certa_depois_de_verificar: true,
  });

  // 4. Tokens que o Auth tem de recusar.
  const bom = await tokensDoDex(contas.curadora, "painel-farol-publico");
  const outroApp = await tokensDoDex(contas.curadora, "outro-app");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const forjar = (mudancas: Record<string, unknown>) => {
    const corpo = JSON.stringify({ ...claims(bom.id_token), ...mudancas });
    const dados = `${bom.id_token.split(".")[0]}.${Buffer.from(corpo).toString("base64url")}`;
    const assinatura = createSign("RSA-SHA256")
      .update(dados)
      .sign(privateKey, "base64url");
    return `${dados}.${assinatura}`;
  };
  const recusas: Record<string, string> = {};
  for (const [nome, idToken] of Object.entries({
    outro_emissor: forjar({ iss: "https://outro-emissor.test" }),
    assinatura_de_outra_chave: forjar({}),
    token_de_outro_app: outroApp.id_token,
  })) {
    recusas[nome] = comRecusa(
      await pedirToken("id_token", { provider: PROVEDOR, id_token: idToken }),
      /Bad ID token|Unacceptable audience/,
    );
  }
  mostrar("NEGATIVO: tokens que não valem", recusas);

  // 5. Alternativas.
  const keycloak = await entrarNoKeycloak();
  assert.match(keycloak, /\/protocol\/openid-connect\/auth \(HTTP 404\)/);
  const idToken: Record<string, string> = {};
  for (const provider of [PROVEDOR, "keycloak"]) {
    const sessao = comSessao(
      await pedirToken("id_token", {
        provider,
        id_token: bom.id_token,
        access_token: bom.access_token,
      }),
    );
    assert.equal(sessao.user.id, curadora.authUserId);
    idToken[provider] = `sessão de ${sessao.user.email}`;
  }
  await amb.subirRestTerceiros("anon");
  const comoAnon = await curadorAtual(bom.id_token, REST_TERCEIROS);
  assert.match(comoAnon, /42501/);
  await amb.subirRestTerceiros("authenticated");
  const comoAutenticada = await curadorAtual(bom.id_token, REST_TERCEIROS);
  assert.match(comoAutenticada, /22P02/);
  mostrar("ALTERNATIVAS", {
    a_keycloak_apontado_para_o_dex: keycloak,
    b_third_party_sem_claim_role: JSON.parse(comoAnon),
    b_third_party_forcando_authenticated: JSON.parse(comoAutenticada),
    c_signInWithIdToken: idToken,
  });

  mostrar(
    "RESERVA: código por e-mail, pedido com PKCE",
    await codigoPorEmail(),
  );
}

try {
  await rodar();
  console.log("\nSONDAGEM OK");
} catch (erro) {
  console.error("\nSONDAGEM FALHOU");
  console.error(erro);
  process.exitCode = 1;
} finally {
  await amb.parar();
}
