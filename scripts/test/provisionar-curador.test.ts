import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  type AdminApi,
  type BancoCuradoria,
  bancoCuradoria,
  type ContaAuth,
  conectarBancoLocal,
  normalizarTelefone,
  provisionarCurador,
} from "../provisionar-curador.ts";

// O padrão é o Supabase local; FAROL_DATABASE_URL aponta para uma pilha isolada.
const URL_LOCAL =
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: a mesma variável do script, lida fora do turbo.
  process.env.FAROL_DATABASE_URL ??
  "postgres://postgres:postgres@127.0.0.1:54322/postgres";

const TELEFONE = "+5585900009770";

/** Admin API de mentira com o mesmo contrato da real: devolve quem tem um dos dois. */
const adminCom = (...contas: ContaAuth[]): AdminApi => ({
  buscarContas: async ({ telefone, email }) =>
    contas.filter(
      (c) =>
        (telefone && c.telefone === telefone) || (email && c.email === email),
    ),
});

describe("normalizarTelefone", () => {
  it("tira a pontuação e mantém o código do país", () => {
    expect(normalizarTelefone(" +55 (85) 90000-9770 ")).toBe(TELEFONE);
  });
  it.each(["85900009770", "+0085900009770", "+55", "abc"])("recusa %s", (t) => {
    expect(() => normalizarTelefone(t)).toThrow("telefone inválido");
  });
});

describe("provisionar-curador", () => {
  let sql: postgres.Sql;
  let banco: BancoCuradoria;
  const contasCriadas: string[] = [];
  const DOMINIO = "@prov-m3.teste.local";

  beforeAll(async () => {
    try {
      sql = await conectarBancoLocal(URL_LOCAL);
    } catch (e) {
      throw new Error(
        "[pré-requisito] Supabase local indisponível; rode `pnpm supabase start` " +
          "(ou aponte FAROL_DATABASE_URL) antes dos testes de provisionar-curador",
        { cause: e },
      );
    }
    banco = bancoCuradoria(sql);
  });

  afterAll(async () => {
    await sql`delete from auth.users where id = any(${contasCriadas})`;
    await sql`delete from public.users where lower(email) like ${`%${DOMINIO}`}`;
    await sql.end();
  });

  /** Conta da Rede: por padrão só telefone, confirmado, como as do base. */
  async function contaDaRede(dados: Partial<ContaAuth> = {}) {
    const conta: ContaAuth = {
      id: crypto.randomUUID(),
      telefone: TELEFONE,
      telefoneConfirmado: true,
      email: null,
      emailConfirmado: false,
      ...dados,
    };
    await sql`
      insert into auth.users (id, aud, role, created_at, updated_at)
      values (${conta.id}, 'authenticated', 'authenticated', now(), now())`;
    contasCriadas.push(conta.id);
    return conta;
  }

  async function usuarioDoFarol(
    nome: string,
    opcoes: { ativo?: boolean; papel?: string } = {},
  ) {
    const email = nome + DOMINIO;
    const [r] = await sql<{ id: number }[]>`
      insert into public.users (email, is_active, role)
      values (${email}, ${opcoes.ativo ?? true}, ${opcoes.papel ?? "curator"})
      returning id`;
    if (!r) throw new Error("falha ao criar fixture em public.users");
    return { id: r.id, email: email.toLowerCase() };
  }

  const vinculos = async (authUserId: string) =>
    (
      await sql<{ user_id: number }[]>`
        select user_id from private.curator_identities
        where auth_user_id = ${authUserId}`
    ).map((v) => v.user_id);

  const quantosUsuarios = async (email: string) =>
    (await sql`select id from public.users where lower(trim(email)) = ${email}`)
      .length;

  it("recusa conexão com banco não local antes de abrir a rede", async () => {
    await expect(
      conectarBancoLocal("postgres://db.example.com:5432/x"),
    ).rejects.toThrow("banco_nao_local");
  });

  it("reutiliza a linha de public.users que veio do cloud, sem perder o que aponta para ela", async () => {
    const conta = await contaDaRede();
    const usuario = await usuarioDoFarol("Do-Cloud");
    const [aviso] = await sql<{ id: string }[]>`
      insert into public.avisos_publicos (titulo, mensagem, publicado_por)
      values ('Aviso migrado', 'Mensagem', ${usuario.id}) returning id`;
    try {
      const r = await provisionarCurador(
        { telefone: TELEFONE, email: ` ${usuario.email.toUpperCase()} ` },
        { banco, admin: adminCom(conta) },
      );
      expect(r).toEqual({
        status: "vinculado",
        authUserId: conta.id,
        userId: usuario.id,
        usuarioCriado: false,
        entraPorSms: true,
      });
      expect(await vinculos(conta.id)).toEqual([usuario.id]);
      expect(await quantosUsuarios(usuario.email)).toBe(1);
      const [dono] = await sql<{ auth_user_id: string }[]>`
        select ci.auth_user_id from public.avisos_publicos a
        join private.curator_identities ci on ci.user_id = a.publicado_por
        where a.id = ${aviso?.id ?? null}`;
      expect(dono?.auth_user_id).toBe(conta.id);
    } finally {
      await sql`delete from public.avisos_publicos where id = ${aviso?.id ?? null}`;
    }
  });

  it("sem --email, acha a linha pelo e-mail confirmado da conta", async () => {
    const usuario = await usuarioDoFarol("email-da-conta");
    const conta = await contaDaRede({
      email: usuario.email,
      emailConfirmado: true,
    });
    const r = await provisionarCurador(
      { telefone: TELEFONE },
      { banco, admin: adminCom(conta) },
    );
    expect(r).toMatchObject({ userId: usuario.id, usuarioCriado: false });
  });

  it("cria a linha em public.users, ativa e curadora, só quando não há", async () => {
    const conta = await contaDaRede();
    const email = `nova${DOMINIO}`;
    const deps = { banco, admin: adminCom(conta) };
    const r = await provisionarCurador({ telefone: TELEFONE, email }, deps);
    expect(r).toMatchObject({ status: "vinculado", usuarioCriado: true });
    const [linha] = await sql`
      select id, is_active, role from public.users where email = ${email}`;
    expect(linha).toMatchObject({ is_active: true, role: "curator" });
    expect(await vinculos(conta.id)).toEqual([linha?.id]);

    // Repetir não duplica nada, com ou sem o e-mail.
    for (const quem of [
      { telefone: TELEFONE, email },
      { telefone: TELEFONE },
    ]) {
      expect(await provisionarCurador(quem, deps)).toEqual({
        status: "replay",
        authUserId: conta.id,
        userId: linha?.id,
      });
    }
    expect(await quantosUsuarios(email)).toBe(1);
  });

  it("só com e-mail: vincula a conta com e-mail confirmado e avisa que falta o telefone", async () => {
    const usuario = await usuarioDoFarol("so-email");
    const conta = await contaDaRede({
      telefone: null,
      telefoneConfirmado: false,
      email: usuario.email,
      emailConfirmado: true,
    });
    const r = await provisionarCurador(
      { email: usuario.email },
      { banco, admin: adminCom(conta) },
    );
    expect(r).toMatchObject({
      status: "vinculado",
      userId: usuario.id,
      entraPorSms: false,
    });
  });

  it("sem Conta da Rede: falha, diz onde criar e não grava nada", async () => {
    const email = `sem-conta${DOMINIO}`;
    for (const quem of [{ telefone: TELEFONE, email }, { email }]) {
      const r = await provisionarCurador(quem, { banco, admin: adminCom() });
      expect(r).toMatchObject({
        status: "erro",
        motivo: expect.stringContaining("https://rede.soberania.digital"),
      });
    }
    expect(await quantosUsuarios(email)).toBe(0);
  });

  it("telefone sem conta não cai na conta que tem o e-mail", async () => {
    const usuario = await usuarioDoFarol("so-o-email-bate");
    const conta = await contaDaRede({
      telefone: null,
      telefoneConfirmado: false,
      email: usuario.email,
      emailConfirmado: true,
    });
    const r = await provisionarCurador(
      { telefone: TELEFONE, email: usuario.email },
      { banco, admin: adminCom(conta) },
    );
    expect(r.status).toBe("erro");
    expect(await vinculos(conta.id)).toEqual([]);
  });

  it.each([
    [
      "telefone",
      { telefoneConfirmado: false, emailConfirmado: true },
      { telefone: TELEFONE },
    ],
    ["e-mail", { telefoneConfirmado: true, emailConfirmado: false }, {}],
  ])(
    "não herda conta com %s não confirmado, mesmo que o outro esteja",
    async (_, estado, busca) => {
      const usuario = await usuarioDoFarol(`nao-conf-${crypto.randomUUID()}`);
      const conta = await contaDaRede({ email: usuario.email, ...estado });
      const r = await provisionarCurador(
        { email: usuario.email, ...busca },
        { banco, admin: adminCom(conta) },
      );
      expect(r).toMatchObject({
        status: "conflito",
        motivo: expect.stringMatching(/não está confirmado/),
      });
      expect(await vinculos(conta.id)).toEqual([]);
    },
  );

  it("e-mail não confirmado da conta não escolhe a linha de public.users", async () => {
    const usuario = await usuarioDoFarol("alheio");
    const conta = await contaDaRede({ email: usuario.email });
    const r = await provisionarCurador(
      { telefone: TELEFONE },
      { banco, admin: adminCom(conta) },
    );
    expect(r).toMatchObject({
      status: "erro",
      motivo: expect.stringContaining("--email"),
    });
    expect(await vinculos(conta.id)).toEqual([]);
  });

  it("telefone e e-mail de contas diferentes: conflito", async () => {
    const usuario = await usuarioDoFarol("duas-contas");
    const r = await provisionarCurador(
      { telefone: TELEFONE, email: usuario.email },
      {
        banco,
        admin: adminCom(
          await contaDaRede(),
          await contaDaRede({
            telefone: null,
            email: usuario.email,
            emailConfirmado: true,
          }),
        ),
      },
    );
    expect(r.status).toBe("conflito");
  });

  it("não troca vínculo existente, nem da conta nem do usuário", async () => {
    const dona = await contaDaRede();
    const usuario = await usuarioDoFarol("dona");
    const outro = await usuarioDoFarol("outro");
    await banco.vincular(dona.id, { userId: usuario.id });

    // A mesma conta com outro usuário.
    expect(
      await provisionarCurador(
        { telefone: TELEFONE, email: outro.email },
        { banco, admin: adminCom(dona) },
      ),
    ).toMatchObject({ status: "conflito" });
    // O mesmo usuário com outra conta.
    const invasora = await contaDaRede();
    expect(
      await provisionarCurador(
        { telefone: TELEFONE, email: usuario.email },
        { banco, admin: adminCom(invasora) },
      ),
    ).toMatchObject({ status: "conflito" });
    expect(await vinculos(dona.id)).toEqual([usuario.id]);
    expect(await vinculos(invasora.id)).toEqual([]);
  });

  it.each([
    ["inativo", { ativo: false }],
    ["admin", { papel: "admin" }],
  ])("usuário %s não é reativado nem promovido", async (nome, opcoes) => {
    const usuario = await usuarioDoFarol(`parado-${nome}`, opcoes);
    const conta = await contaDaRede();
    const r = await provisionarCurador(
      { telefone: TELEFONE, email: usuario.email },
      { banco, admin: adminCom(conta) },
    );
    expect(r).toMatchObject({
      status: "erro",
      motivo: expect.stringContaining(nome),
    });
    expect(await vinculos(conta.id)).toEqual([]);
  });

  it("e-mails que colidem após normalização exigem revisão humana", async () => {
    const usuario = await usuarioDoFarol("colide");
    await usuarioDoFarol("COLIDE");
    const r = await provisionarCurador(
      { telefone: TELEFONE, email: usuario.email },
      { banco, admin: adminCom(await contaDaRede()) },
    );
    expect(r.status).toBe("conflito");
  });

  it("se o vínculo falha, a linha nova de public.users é desfeita", async () => {
    const email = `falha${DOMINIO}`;
    // Conta que a Admin API mostra, mas que não está em auth.users: a FK recusa.
    const fantasma: ContaAuth = {
      id: crypto.randomUUID(),
      telefone: TELEFONE,
      telefoneConfirmado: true,
      email: null,
      emailConfirmado: false,
    };
    const r = await provisionarCurador(
      { telefone: TELEFONE, email },
      { banco, admin: adminCom(fantasma) },
    );
    expect(r.status).toBe("erro");
    expect(await quantosUsuarios(email)).toBe(0);
  });

  it("dry-run prevê sem gravar nada", async () => {
    const conta = await contaDaRede();
    const usuario = await usuarioDoFarol("dry");
    const vincular = vi.fn<BancoCuradoria["vincular"]>();
    const deps = { banco: { ...banco, vincular }, admin: adminCom(conta) };
    expect(
      await provisionarCurador(
        { telefone: TELEFONE, email: usuario.email },
        deps,
        { dryRun: true },
      ),
    ).toMatchObject({
      status: "previsto",
      userId: usuario.id,
      criariaUsuario: false,
    });
    expect(
      await provisionarCurador(
        { telefone: TELEFONE, email: `dry-nova${DOMINIO}` },
        deps,
        { dryRun: true },
      ),
    ).toMatchObject({ status: "previsto", userId: null, criariaUsuario: true });
    expect(vincular).not.toHaveBeenCalled();
  });
});
