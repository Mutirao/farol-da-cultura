// M4 — e2e do login do painel com a conta da Rede, por código no telefone, contra a pilha
// Supabase isolada de pilha.ts (portas +10000). Rode com Docker:
//   node scripts/e2e/painel-login-kit.ts
//
// Usa o código do painel (auth/telefone e authProvider) com o supabase-js dele. Os códigos são
// os fixos de [auth.sms.test_otp] em supabase/config.toml: nenhum SMS é enviado. O captcha
// (Turnstile) está ligado com o secret de teste da Cloudflare, que aceita qualquer token.
// Não cobre: o clique na tela e o widget (apps/painel/test/LoginPage.test.tsx), a entrega do
// código pelo gancho da Rede e o secret de produção.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  adminViaApi,
  bancoCuradoria,
  conectarBancoLocal,
  provisionarCurador,
} from "../provisionar-curador.ts";
import { subirPilhaIsolada } from "./pilha.ts";

const RAIZ = new URL("../../", import.meta.url);
const CODIGO = "123456";
const CODIGO_ERRADO = "654321";
// Token falso que o secret de teste da Cloudflare aceita (o widget com a sitekey de teste
// devolve este mesmo valor).
const CAPTCHA = "XXXX.DUMMY.TOKEN.XXXX";
const CURADORA = "+5585900000001";
const SEM_CURADORIA = "+5585900000002";
const SEM_CONTA = "+5585900000003";
const NAO_CONFIRMADA = "+5585900000004";

// Só o que o e2e usa. Os módulos do painel dependem de tipos do DOM, que o tsconfig de
// scripts/ não tem; por isso entram por importação dinâmica (como em esqueleto.ts).
interface ErroAuth {
  status?: number;
  code?: string;
}
interface ClienteSupabase {
  auth: {
    getUser(): Promise<{ data: { user: { id: string } | null } }>;
    getSession(): Promise<{
      data: { session: { access_token: string } | null };
    }>;
    signInWithOtp(pedido: {
      phone: string;
      options?: { shouldCreateUser?: boolean; captchaToken?: string };
    }): Promise<{ error: ErroAuth | null }>;
    verifyOtp(pedido: {
      phone: string;
      token: string;
      type: "sms";
    }): Promise<{ error: ErroAuth | null }>;
  };
}
interface ProvedorPainel {
  login(dados: { telefone: string; token: string }): Promise<void>;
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
const { pedirCodigo } = (await import(
  new URL("apps/painel/src/auth/telefone.ts", RAIZ).href
)) as {
  pedirCodigo(
    cliente: ClienteSupabase,
    telefone: string,
    captchaToken: string,
  ): Promise<void>;
};

const pilha = await subirPilhaIsolada();
const { API_URL, DB_URL, PUBLISHABLE_KEY, SERVICE_ROLE_KEY } = pilha.status;
const sql = await conectarBancoLocal(DB_URL);

const ok = (texto: string) => console.log(`[ok] ${texto}`);

/** Um navegador novo: sessão vazia. */
function abrirPainel() {
  const cliente = createClient(API_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { cliente, painel: criarAuthProvider(cliente) };
}

/** Cadastro como o de rede.soberania.digital: pede o código e, se `confirma`, digita. */
async function criarContaDaRede(phone: string, confirma: boolean) {
  const { cliente } = abrirPainel();
  const pedido = await cliente.auth.signInWithOtp({
    phone,
    options: { captchaToken: CAPTCHA },
  });
  assert.equal(pedido.error, null);
  if (!confirma) return;
  const { error } = await cliente.auth.verifyOtp({
    phone,
    token: CODIGO,
    type: "sms",
  });
  assert.equal(error, null);
}

const provisionar = (telefone: string, email: string) =>
  provisionarCurador(
    { telefone, email },
    {
      banco: bancoCuradoria(sql),
      admin: adminViaApi(API_URL, SERVICE_ROLE_KEY),
    },
  );

async function contar(tabela: "auth.users" | "public.users") {
  const [r] = await sql<{ n: number }[]>`
    select count(*)::int as n from ${sql(tabela)}`;
  return r?.n;
}

/** PostgREST com o token na mão, sem passar pelo checkAuth do painel. */
async function rest(token: string, caminho: string, corpo?: object) {
  const r = await fetch(`${API_URL}/rest/v1/${caminho}`, {
    method: corpo ? "POST" : "GET",
    headers: {
      apikey: PUBLISHABLE_KEY,
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  });
  return { status: r.status, corpo: (await r.json()) as unknown };
}

async function tokenDe(cliente: ClienteSupabase): Promise<string> {
  const { data } = await cliente.auth.getSession();
  assert.ok(data.session, "esperava uma sessão");
  return data.session.access_token;
}

// O Auth recusa dois pedidos do mesmo número em menos de 5 s (max_frequency).
const esperarIntervalo = () => new Promise((r) => setTimeout(r, 5_500));

async function rodar() {
  const [usuario] = await sql<{ id: number }[]>`
    insert into public.users (email, is_active, role)
    values ('curadora@teste.local', true, 'curator') returning id`;
  const [evento] = await sql<{ id: number }[]>`
    with fonte as (
      insert into public.sources (slug, name) values ('e2e', 'Fonte e2e') returning id)
    insert into public.events (source_id, external_id, title, raw_json)
    select id, 'e2e-1', 'Evento na curadoria', '{}'::jsonb from fonte returning id`;
  assert.ok(usuario && evento);

  {
    const r = await provisionar(CURADORA, "curadora@teste.local");
    assert.equal(r.status, "erro");
    assert.match(
      r.status === "erro" ? r.motivo : "",
      /rede\.soberania\.digital/,
    );
    assert.equal(await contar("auth.users"), 0);
    ok("sem Conta da Rede, o provisionamento falha e não cria conta");
  }

  {
    // O Auth confere o captcha antes de olhar o telefone: sem token, nem a conta nasce.
    const { cliente } = abrirPainel();
    const pedido = await cliente.auth.signInWithOtp({
      phone: CURADORA,
      options: { shouldCreateUser: false },
    });
    assert.equal(pedido.error?.status, 400, JSON.stringify(pedido.error));
    assert.equal(pedido.error?.code, "captcha_failed");
    assert.equal(await contar("auth.users"), 0);
    ok("pedido de código sem captchaToken é recusado (captcha_failed)");
  }

  await criarContaDaRede(CURADORA, true);
  await criarContaDaRede(SEM_CURADORIA, true);
  await criarContaDaRede(NAO_CONFIRMADA, false);

  {
    const usuarios = await contar("public.users");
    const r = await provisionar(NAO_CONFIRMADA, "outra@teste.local");
    assert.equal(r.status, "conflito", JSON.stringify(r));
    assert.equal(await contar("public.users"), usuarios);
    ok("telefone não confirmado não vira curadoria");
  }

  {
    const r = await provisionar(CURADORA, "curadora@teste.local");
    assert.ok(r.status === "vinculado", JSON.stringify(r));
    assert.equal(r.userId, usuario.id);
    assert.equal(r.usuarioCriado, false);
    const { cliente, painel } = abrirPainel();
    await esperarIntervalo();
    await pedirCodigo(cliente, CURADORA, CAPTCHA);

    await assert.rejects(
      painel.login({ telefone: CURADORA, token: CODIGO_ERRADO }),
      { status: 403, code: "otp_expired" },
    );
    assert.equal((await cliente.auth.getSession()).data.session, null);
    await assert.rejects(async () => painel.checkAuth({}));
    ok("código errado não abre sessão");

    await painel.login({ telefone: CURADORA, token: CODIGO });
    await painel.checkAuth({});
    assert.equal((await cliente.auth.getUser()).data.user?.id, r.authUserId);
    assert.deepEqual(
      await rest(await tokenDe(cliente), "events?select=title"),
      {
        status: 200,
        corpo: [{ title: "Evento na curadoria" }],
      },
    );
    ok("curadora vinculada entra pelo telefone e vê a curadoria");
  }

  {
    const antes = await contar("auth.users");
    const { cliente, painel } = abrirPainel();
    await assert.rejects(pedirCodigo(cliente, SEM_CONTA, CAPTCHA), {
      status: 422,
      code: "otp_disabled",
    });
    // Nem com o código fixo de teste: não há conta para ele abrir.
    await assert.rejects(painel.login({ telefone: SEM_CONTA, token: CODIGO }));
    assert.equal(await contar("auth.users"), antes);
    ok("telefone sem conta não recebe código e não cria usuário");
  }

  {
    const { cliente, painel } = abrirPainel();
    await pedirCodigo(cliente, SEM_CURADORIA, CAPTCHA);
    await painel.login({ telefone: SEM_CURADORIA, token: CODIGO });
    const token = await tokenDe(cliente);

    for (const tabela of ["events", "sources", "job_runs", "exports"]) {
      assert.deepEqual(await rest(token, `${tabela}?select=id`), {
        status: 200,
        corpo: [],
      });
    }
    assert.equal((await rest(token, "users?select=id")).status, 403);
    const chamadas: [string, object][] = [
      [
        "curar_evento",
        { p_event_id: evento.id, p_version: 1, p_status: "approved" },
      ],
      [
        "publicar_aviso_publico",
        { p_titulo: "Aviso falso", p_mensagem: "Falso" },
      ],
      ["resumo_painel_carnaval", { p_dias: 7 }],
    ];
    for (const [rpc, corpo] of chamadas) {
      const r = await rest(token, `rpc/${rpc}`, corpo);
      assert.equal(r.status, 403, `${rpc}: ${JSON.stringify(r)}`);
      assert.equal((r.corpo as { code?: string }).code, "42501");
    }

    await assert.rejects(
      painel.checkAuth({}),
      /operador sem vínculo de curador ativo/,
    );
    assert.equal((await cliente.auth.getSession()).data.session, null);
    ok(
      "conta da Rede sem curadoria autentica, mas não lê nada e sai do painel",
    );
  }
}

try {
  await rodar();
  console.log("\nE2E PAINEL-LOGIN-KIT OK");
} catch (erro) {
  console.error("\nE2E PAINEL-LOGIN-KIT FALHOU");
  console.error(erro);
  process.exitCode = 1;
} finally {
  await sql.end();
  await pilha.parar();
}
