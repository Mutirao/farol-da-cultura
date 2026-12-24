// T4 — e2e do login do painel pela Conta da Rede, contra uma pilha Supabase isolada e um Dex
// de teste (portas 556xx, os mesmos da sondagem T4a). Rode com Docker e openssl:
//   node scripts/e2e/painel-login-kit.ts
//
// Usa o código do painel (authProvider e auth/contaRede) com o supabase-js dele; o formulário
// do Dex é preenchido por HTTP, sem navegador, porque Playwright não é dependência do repo.
// Não cobre: o clique no botão, o supabase-js lendo a URL no navegador e o react-admin
// renderizando a lista (o botão e o aviso de erro estão em apps/painel/test/LoginPage.test.tsx).
//
// Os casos rodam com "Confirm email" ligado e desligado: desligado, só o gatilho de
// 20261224000200_curador_por_oidc.sql separa o e-mail não verificado da conta da curadora.
// O pré-cadastro com o e-mail de uma futura curadora é barrado em provisionar-curador.ts.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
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
  subirAmbiente,
} from "../sondagem-login-kit/ambiente.ts";

const RAIZ = new URL("../../", import.meta.url);
const AUTH_PADRAO = `${API}/auth/v1`;

// Só o que o e2e usa. Os módulos do painel dependem de tipos do DOM, que o tsconfig de
// scripts/ não tem; por isso entram por importação dinâmica (como em esqueleto.ts).
interface ClienteSupabase {
  auth: {
    getUser(): Promise<{ data: { user: { id: string } | null } }>;
    getSession(): Promise<{ data: { session: unknown } }>;
    signInWithOtp(pedido: {
      email: string;
      options: { shouldCreateUser: boolean };
    }): Promise<{ error: Error | null }>;
  };
  from(tabela: string): {
    select(colunas: string): Promise<{
      data: { title: string }[] | null;
      error: { message: string } | null;
    }>;
  };
}
interface ProvedorPainel {
  login(dados: { email: string; token: string }): Promise<void>;
  checkAuth(params: object): Promise<void>;
}

const { createClient } = createRequire(
  new URL("apps/painel/package.json", RAIZ),
)("@supabase/supabase-js") as {
  createClient(url: string, chave: string, opcoes: object): ClienteSupabase;
};
const { criarAuthProvider } = (await import(
  new URL("apps/painel/src/authProvider.ts", RAIZ).href
)) as { criarAuthProvider(cliente: ClienteSupabase): ProvedorPainel };
const { entrarPelaContaDaRede, voltouComErro, PROVEDOR_CONTA_REDE } =
  (await import(new URL("apps/painel/src/auth/contaRede.ts", RAIZ).href)) as {
    entrarPelaContaDaRede(
      cliente: ClienteSupabase,
      volta: string,
      skipBrowserRedirect: boolean,
    ): Promise<string>;
    voltouComErro(busca: string): boolean;
    PROVEDOR_CONTA_REDE: string;
  };

/** Lê o bloco da Conta da Rede no config.toml e resolve os env(...), como quem for operar. */
async function provedorDoConfig(ambiente: Record<string, string>) {
  const config = await readFile(new URL("supabase/config.toml", RAIZ), "utf8");
  const bloco = config
    .split(`[auth.external."${PROVEDOR_CONTA_REDE}"]\n`)[1]
    ?.split("\n[")[0];
  assert.ok(bloco, "config.toml sem o bloco da Conta da Rede");
  assert.match(bloco, /^enabled = false$/m, "o provedor tem de vir desligado");
  const valor = (chave: string): string => {
    const nome = new RegExp(`^${chave} = "env\\((\\w+)\\)"$`, "m").exec(
      bloco,
    )?.[1];
    assert.ok(
      nome,
      `${chave} tem de vir de env(...), nunca escrito no arquivo`,
    );
    const lido = ambiente[nome];
    assert.ok(lido, `variável ${nome} ausente`);
    return lido;
  };
  return {
    client_id: valor("client_id"),
    client_secret: valor("secret"),
    issuer: valor("url"),
  };
}

const amb = await subirAmbiente();
const { sql, contas, navegador } = amb;

/** Um navegador novo no painel: sessão vazia, falando com o Auth escolhido. */
function abrirPainel(auth: string) {
  const cliente = createClient(API, amb.anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (url: string, opcoes?: RequestInit) =>
        fetch(url.replace(AUTH_PADRAO, auth), opcoes),
    },
  });
  return { cliente, painel: criarAuthProvider(cliente) };
}

/** Do botão até a volta ao painel; a URL de volta traz a sessão ou o erro. */
async function irAoDex(cliente: ClienteSupabase, auth: string, conta: Conta) {
  const url = await entrarPelaContaDaRede(cliente, PAINEL, true);
  return navegador.entrar(url.replace(AUTH_PADRAO, auth), conta, PAINEL);
}

/** checkAuth do painel com a URL de volta no lugar de window.location. */
async function abrirCuradoria(painel: ProvedorPainel, volta: URL) {
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: volta,
  });
  try {
    await painel.checkAuth({});
  } finally {
    Reflect.deleteProperty(globalThis, "location");
  }
}

async function titulosVisiveis(cliente: ClienteSupabase): Promise<string[]> {
  const { data, error } = await cliente.from("events").select("title");
  assert.equal(error, null);
  return (data ?? []).map((evento) => evento.title);
}

const contarContas = async () =>
  (await sql<{ n: number }[]>`select count(*)::int as n from auth.users`)[0]?.n;

const identidades = async (authUserId: string) =>
  (
    await sql<{ provider: string }[]>`
      select provider from auth.identities
      where user_id = ${authUserId} order by provider`
  ).map((i) => i.provider);

/** Curadora como as de hoje: linha legada + scripts/provisionar-curador.ts. */
async function criarCuradora(email: string): Promise<string> {
  await sql`insert into public.users (email, is_active, role)
            values (${email}, true, 'curator')`;
  const r = await provisionarCurador(email, {
    banco: bancoCuradoria(sql),
    admin: adminViaApi(API, amb.servico),
  });
  if (r.status !== "vinculado") throw new Error(`provisionamento: ${r.status}`);
  return r.authUserId;
}

async function cadastrarProvedor() {
  const provedor = await provedorDoConfig({
    FAROL_CONTA_REDE_CLIENT_ID: "painel-farol",
    FAROL_CONTA_REDE_CLIENT_SECRET: amb.segredoCliente,
    FAROL_CONTA_REDE_ISSUER: EMISSOR,
  });
  const r = await fetch(`${AUTH_PADRAO}/admin/custom-providers`, {
    method: "POST",
    headers: {
      apikey: amb.servico,
      authorization: `Bearer ${amb.servico}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      ...provedor,
      provider_type: "oidc",
      identifier: PROVEDOR_CONTA_REDE,
      name: "Conta da Rede",
      scopes: ["openid", "email", "profile"],
    }),
  });
  assert.ok(r.ok, `cadastro do provedor: HTTP ${r.status}`);
}

/**
 * Pede o código como a tela faz e o lê no Mailpit. Repete o pedido porque o Auth recém-criado
 * pode mandar o modelo de e-mail padrão, só com o link, até carregar o modelo com o código.
 */
async function pedirCodigo(
  cliente: ClienteSupabase,
  email: string,
): Promise<string> {
  for (let tentativa = 0; tentativa < 10; tentativa++) {
    // O Auth recusa dois pedidos do mesmo e-mail no mesmo segundo (max_frequency).
    await new Promise((pronto) => setTimeout(pronto, 2_000));
    await fetch(`${CORREIO}/api/v1/messages`, { method: "DELETE" });
    const { error } = await cliente.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    assert.equal(error, null);
    let texto = "";
    await esperar("o e-mail do login", async () => {
      const caixa = (await (
        await fetch(`${CORREIO}/api/v1/messages`)
      ).json()) as { messages: { ID: string }[] };
      if (!caixa.messages[0]) return false;
      const mensagem = (await (
        await fetch(`${CORREIO}/api/v1/message/${caixa.messages[0].ID}`)
      ).json()) as { Text: string };
      texto = mensagem.Text;
      return true;
    });
    const codigo = /\b\d{6}\b/.exec(texto)?.[0];
    if (codigo) return codigo;
  }
  throw new Error("o e-mail chegou sem o código em todas as tentativas");
}

const chamarAuth = (
  url: string,
  chave: string,
  method: string,
  corpo?: object,
) =>
  fetch(url, {
    method,
    redirect: "manual",
    headers: {
      apikey: chave,
      authorization: `Bearer ${chave}`,
      "content-type": "application/json",
    },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  });

/** current_curator() visto por quem tem este token. */
async function curadorDoToken(token: string): Promise<unknown> {
  const r = await fetch(`${API}/rest/v1/rpc/current_curator`, {
    method: "POST",
    headers: { apikey: amb.anon, authorization: `Bearer ${token}` },
  });
  assert.equal(r.status, 200);
  return r.json();
}

/** A pessoa dona do e-mail abre o link que o cadastro de outra pessoa gerou. */
async function abrirLinkDoCadastro(email: string) {
  let link = "";
  await esperar("o e-mail do cadastro", async () => {
    const caixa = (await (
      await fetch(
        `${CORREIO}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
      )
    ).json()) as { messages: { ID: string }[] };
    if (!caixa.messages[0]) return false;
    const { HTML } = (await (
      await fetch(`${CORREIO}/api/v1/message/${caixa.messages[0].ID}`)
    ).json()) as { HTML: string };
    link = /href="([^"]*\/verify[^"]*)"/.exec(HTML)?.[1] ?? "";
    return link !== "";
  });
  const r = await fetch(link.replaceAll("&amp;", "&"), { redirect: "manual" });
  assert.match(r.headers.get("location") ?? "", /access_token=/);
}

/**
 * Alguém se cadastra, com senha, usando o e-mail de quem ainda vai ser curadora. Em nenhum
 * momento a senha ou a sessão dessa pessoa pode virar acesso de curadora.
 */
async function casoPreCadastro(
  modo: string,
  auth: string,
  conta: Conta,
  abreLink: boolean,
) {
  const { email } = conta;
  const password = "senha-de-quem-se-cadastrou-antes";
  await fetch(`${CORREIO}/api/v1/messages`, { method: "DELETE" });
  const cadastro = await chamarAuth(`${auth}/signup`, amb.anon, "POST", {
    email,
    password,
    data: { proveniencia: "provisionamento-legado" }, // tentativa de se passar pelo script
  });
  assert.equal(cadastro.status, 200, "o cadastro com senha está aberto");
  const sessao = (await cadastro.json()) as { access_token?: string };
  if (abreLink) await abrirLinkDoCadastro(email);
  const [previa] = await sql<{ id: string; confirmado: boolean }[]>`
    select id, email_confirmed_at is not null as confirmado
    from auth.users where email = ${email}`;
  assert.ok(previa);
  assert.equal(previa.confirmado, abreLink || auth === AUTH_SEM_CONFIRMACAO);

  const entrarComSenha = async () => {
    const r = await chamarAuth(
      `${auth}/token?grant_type=password`,
      amb.anon,
      "POST",
      { email, password },
    );
    return ((await r.json()) as { access_token?: string }).access_token;
  };
  const preCadastroSemAcesso = async (quando: string) => {
    for (const token of [sessao.access_token, await entrarComSenha()]) {
      if (!token) continue;
      assert.equal(
        await curadorDoToken(token),
        null,
        `${quando}: quem se cadastrou antes virou curadora`,
      );
    }
  };

  await sql`insert into public.users (email, is_active, role)
            values (${email}, true, 'curator')`;
  const provisionar = () =>
    provisionarCurador(email, {
      banco: bancoCuradoria(sql),
      admin: adminViaApi(API, amb.servico),
    });
  const recusado = async (quando: string, motivo: RegExp) => {
    const r = await provisionar();
    await preCadastroSemAcesso(quando);
    assert.equal(r.status, "conflito", `${quando}: ${JSON.stringify(r)}`);
    assert.match(r.status === "conflito" ? r.motivo : "", motivo);
  };
  await recusado(
    "provisionamento",
    previa.confirmado ? /não foi criada por este script/ : /não confirmado/,
  );

  // A dona do e-mail entra pela Conta da Rede sem o vínculo: é recusada, e a conta que o
  // Auth confirmou nesse login continua não servindo ao provisionamento.
  {
    const { cliente, painel } = abrirPainel(auth);
    const volta = await irAoDex(cliente, auth, conta);
    await assert.rejects(abrirCuradoria(painel, volta));
    await recusado("depois da Conta da Rede", /não foi criada por este script/);
  }

  // O que a mensagem manda fazer: remover a conta e provisionar de novo.
  const contas = await sql<{ id: string }[]>`
    select id from auth.users where email = ${email}`;
  for (const { id } of contas) {
    const r = await chamarAuth(
      `${AUTH_PADRAO}/admin/users/${id}`,
      amb.servico,
      "DELETE",
    );
    assert.equal(r.status, 200);
  }
  const r = await provisionar();
  assert.ok(r.status === "vinculado" && r.criado, JSON.stringify(r));
  const { cliente, painel } = abrirPainel(auth);
  await abrirCuradoria(painel, await irAoDex(cliente, auth, conta));
  assert.equal((await cliente.auth.getUser()).data.user?.id, r.authUserId);
  assert.equal(await entrarComSenha(), undefined, "a senha antiga ainda entra");
  await preCadastroSemAcesso("depois de provisionar de novo");

  await sql`delete from auth.users where id = ${r.authUserId}`;
  await sql`delete from public.users where id = ${r.userId}`;
  console.log(
    `[ok] ${modo}: quem se cadastrou antes com o e-mail da futura curadora não vira curadora`,
  );
}

async function rodar() {
  const curadora = await criarCuradora(contas.curadora.email);
  const alvo = await criarCuradora(contas.naoVerificada.email);
  await sql`with fonte as (
      insert into public.sources (slug, name) values ('e2e', 'Fonte e2e') returning id)
    insert into public.events (source_id, external_id, title, raw_json)
    select id, 'e2e-1', 'Evento na curadoria', '{}'::jsonb from fonte`;
  await cadastrarProvedor();
  await amb.subirAuthSemConfirmacao();

  for (const [modo, auth] of [
    ["Confirm email desligado", AUTH_SEM_CONFIRMACAO],
    ["Confirm email ligado", AUTH_PADRAO],
  ] as const) {
    const ok = (texto: string) => console.log(`[ok] ${modo}: ${texto}`);

    {
      const { cliente, painel } = abrirPainel(auth);
      await abrirCuradoria(
        painel,
        await irAoDex(cliente, auth, contas.curadora),
      );
      const { data } = await cliente.auth.getUser();
      assert.equal(data.user?.id, curadora, "tem de ser a conta de sempre");
      assert.deepEqual(await titulosVisiveis(cliente), ["Evento na curadoria"]);
      ok("a curadora entra pela Conta da Rede e vê a curadoria");
    }

    {
      const { cliente, painel } = abrirPainel(auth);
      const volta = await irAoDex(cliente, auth, contas.naoCuradora);
      assert.match(volta.hash, /access_token=/);
      // Com o token na mão, sem passar pelo checkAuth, a RLS também não mostra nada.
      const token = new URLSearchParams(volta.hash.slice(1)).get(
        "access_token",
      );
      const r = await fetch(`${API}/rest/v1/events?select=title`, {
        headers: { apikey: amb.anon, authorization: `Bearer ${token}` },
      });
      assert.deepEqual(await r.json(), []);
      await assert.rejects(
        abrirCuradoria(painel, volta),
        /operador sem vínculo de curador ativo/,
      );
      assert.equal((await cliente.auth.getSession()).data.session, null);
      ok("quem não é curadora é recusada, sai da sessão e não lê nada");
    }

    {
      const antes = await contarContas();
      const { cliente, painel } = abrirPainel(auth);
      const volta = await irAoDex(cliente, auth, contas.naoVerificada);
      assert.deepEqual(
        await identidades(alvo),
        ["email"],
        "e-mail não verificado foi vinculado à curadora",
      );
      assert.ok(voltouComErro(volta.search), "o painel precisa ver o erro");
      assert.doesNotMatch(volta.href, /access_token=/);
      await assert.rejects(async () => abrirCuradoria(painel, volta));
      assert.equal(await contarContas(), antes, "sobrou conta órfã");
      ok("e-mail não verificado de uma curadora não vincula nem cria conta");
    }

    {
      const { cliente, painel } = abrirPainel(auth);
      const { email } = contas.curadora;
      await painel.login({ email, token: await pedirCodigo(cliente, email) });
      await abrirCuradoria(painel, new URL(PAINEL));
      assert.deepEqual(await titulosVisiveis(cliente), ["Evento na curadoria"]);
      ok("o login por código continua entrando");
    }
  }

  await amb.marcarVerificado("naoVerificada");
  const { cliente, painel } = abrirPainel(AUTH_PADRAO);
  await abrirCuradoria(
    painel,
    await irAoDex(cliente, AUTH_PADRAO, contas.naoVerificada),
  );
  assert.equal((await cliente.auth.getUser()).data.user?.id, alvo);
  console.log("[ok] depois de verificar o e-mail, ela entra na própria conta");

  await amb.marcarVerificado("naoVerificada2");
  const futura = contas.naoVerificada2;
  await casoPreCadastro(
    "Confirm email desligado",
    AUTH_SEM_CONFIRMACAO,
    futura,
    false,
  );
  await casoPreCadastro("Confirm email ligado", AUTH_PADRAO, futura, false);
  await casoPreCadastro(
    "Confirm email ligado, link do cadastro aberto pela dona do e-mail",
    AUTH_PADRAO,
    futura,
    true,
  );
}

try {
  await rodar();
  console.log("\nE2E PAINEL-LOGIN-KIT OK");
} catch (erro) {
  console.error("\nE2E PAINEL-LOGIN-KIT FALHOU");
  console.error(erro);
  process.exitCode = 1;
} finally {
  await amb.parar();
}
