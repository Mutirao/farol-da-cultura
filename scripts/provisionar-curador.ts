// Dá curadoria do Farol a quem já tem Conta da Rede.
//
//   node scripts/provisionar-curador.ts --telefone +5585999990000 [--email <e-mail>] [--dry-run]
//   node scripts/provisionar-curador.ts --email <e-mail> [--dry-run]
//
// As contas ficam no Auth compartilhado com a Rede. O script nunca cria, altera nem apaga
// conta: acha a que existe pelo telefone (de preferência, porque o painel entra por SMS) ou
// pelo e-mail, e só aceita se o identificador usado na busca estiver confirmado. Um
// cadastro não confirmado pode ser de quem apenas digitou o telefone de outra pessoa.
// Com --telefone, o --email não procura a conta: só diz qual é a linha em public.users.
//
// public.users: reaproveita a linha com o mesmo e-mail (avisos e vínculos apontam para o id
// dela) e só cria uma se não houver. Não reativa usuário inativo, não promove outro papel e
// não troca vínculo que já existe.
//
// Só fala com localhost. Para o base.mutirao.org.br, abra túneis SSH até o Postgres e o
// gateway e use FAROL_DATABASE_URL, FAROL_SUPABASE_URL e FAROL_SUPABASE_SERVICE_ROLE_KEY.
//
// Limite: telefone confirmado não prova que ninguém mais tem uma senha da conta. O Auth
// aceita telefone + senha, e quem se cadastrou antes com o telefone de outra pessoa mantém a
// senha depois que a dona confirma o código. Quem fecha isso é o Auth, recusando senha.
import { resolve } from "node:path";
import postgres from "postgres";

/** O que a pessoa operadora informa; pelo menos um dos dois. */
export interface Identificacao {
  telefone?: string | undefined;
  email?: string | undefined;
}

export interface ContaAuth {
  id: string;
  /** E.164, com o "+". */
  telefone: string | null;
  telefoneConfirmado: boolean;
  email: string | null;
  emailConfirmado: boolean;
}

export interface AdminApi {
  /** Contas que têm o telefone ou o e-mail, confirmados ou não. */
  buscarContas(alvo: Identificacao): Promise<ContaAuth[]>;
}

export interface UsuarioFarol {
  id: number;
  isActive: boolean;
  role: string;
}

export interface BancoCuradoria {
  buscarUsuariosPorEmail(email: string): Promise<UsuarioFarol[]>;
  vinculoPorUsuario(userId: number): Promise<string | null>;
  vinculoPorAuth(authUserId: string): Promise<number | null>;
  /** Grava o vínculo; sem `userId`, cria antes a linha em public.users. Tudo ou nada. */
  vincular(
    authUserId: string,
    usuario: { userId: number } | { email: string },
  ): Promise<number>;
}

export type ResultadoProvisionamento =
  | {
      status: "vinculado";
      authUserId: string;
      userId: number;
      usuarioCriado: boolean;
      /** false: a pessoa ainda não consegue entrar no painel, que só aceita SMS. */
      entraPorSms: boolean;
    }
  | { status: "replay"; authUserId: string; userId: number }
  | {
      status: "previsto";
      authUserId: string;
      userId: number | null;
      criariaUsuario: boolean;
      entraPorSms: boolean;
    }
  | { status: "conflito"; motivo: string }
  | { status: "erro"; motivo: string };

export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Aceita espaços, parênteses e hífens, mas exige o "+" e o código do país. */
export function normalizarTelefone(telefone: string): string {
  const limpo = telefone.replace(/[\s().-]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(limpo)) {
    throw new Error(
      "telefone inválido: use o formato E.164, ex.: +5585999990000",
    );
  }
  return limpo;
}

const erro = (motivo: string) => ({ status: "erro", motivo }) as const;
const conflito = (motivo: string) => ({ status: "conflito", motivo }) as const;

export async function provisionarCurador(
  quem: Identificacao,
  deps: { banco: BancoCuradoria; admin: AdminApi },
  opcoes: { dryRun?: boolean } = {},
): Promise<ResultadoProvisionamento> {
  const { banco, admin } = deps;
  const telefone = quem.telefone && normalizarTelefone(quem.telefone);
  const email = quem.email && normalizarEmail(quem.email);
  if (!telefone && !email) return erro("informe o telefone ou o e-mail");

  // 1. A conta da Rede, que já tem de existir e estar confirmada.
  const contas = await admin.buscarContas({ telefone, email });
  if (contas.length > 1) {
    return conflito(
      `o telefone e o e-mail são de contas diferentes (${contas.map((c) => c.id).join(", ")}); ` +
        "confira de quem é cada uma antes de vincular",
    );
  }
  const conta = contas[0];
  if (!conta || (telefone && conta.telefone !== telefone)) {
    return erro(
      `nenhuma Conta da Rede com ${telefone ? "este telefone" : "este e-mail"}. Este script não ` +
        "cria conta: peça à pessoa para criar a dela em https://rede.soberania.digital e rode de novo",
    );
  }
  if (telefone ? !conta.telefoneConfirmado : !conta.emailConfirmado) {
    return conflito(
      `a conta ${conta.id} existe, mas ${telefone ? "o telefone" : "o e-mail"} não está ` +
        "confirmado; pode ser cadastro de outra pessoa. Nada foi vinculado: peça à dona para " +
        "entrar em https://rede.soberania.digital com o código e rode de novo",
    );
  }

  // 2. A linha em public.users.
  const vinculado = await banco.vinculoPorAuth(conta.id);
  const chave =
    email ?? (conta.emailConfirmado && conta.email ? conta.email : null);
  if (!chave) {
    if (vinculado !== null) {
      return { status: "replay", authUserId: conta.id, userId: vinculado };
    }
    return erro(
      "a conta não tem e-mail confirmado; informe também --email, que identifica a pessoa em public.users",
    );
  }
  const usuarios = await banco.buscarUsuariosPorEmail(chave);
  if (usuarios.length > 1) {
    return conflito(
      `há mais de uma linha em public.users para ${chave}; exige revisão humana`,
    );
  }
  const usuario = usuarios[0];
  if (vinculado !== null && vinculado !== usuario?.id) {
    return conflito(
      `a conta ${conta.id} já está vinculada ao usuário ${vinculado}; o vínculo não é trocado`,
    );
  }
  if (usuario) {
    if (!usuario.isActive) {
      return erro(`usuário ${usuario.id} está inativo; não é reativado`);
    }
    if (usuario.role !== "curator") {
      return erro(
        `usuário ${usuario.id} tem o papel ${usuario.role}; não é promovido`,
      );
    }
    const outraConta = await banco.vinculoPorUsuario(usuario.id);
    if (outraConta === conta.id) {
      return { status: "replay", authUserId: conta.id, userId: usuario.id };
    }
    if (outraConta) {
      return conflito(
        `o usuário ${usuario.id} já está vinculado à conta ${outraConta}; o vínculo não é trocado`,
      );
    }
  }

  // 3. O vínculo.
  const entraPorSms = conta.telefoneConfirmado;
  if (opcoes.dryRun) {
    return {
      status: "previsto",
      authUserId: conta.id,
      userId: usuario?.id ?? null,
      criariaUsuario: !usuario,
      entraPorSms,
    };
  }
  try {
    const userId = await banco.vincular(
      conta.id,
      usuario ? { userId: usuario.id } : { email: chave },
    );
    return {
      status: "vinculado",
      authUserId: conta.id,
      userId,
      usuarioCriado: !usuario,
      entraPorSms,
    };
  } catch (e) {
    const detalhe = e instanceof Error ? e.message : String(e);
    return erro(`o vínculo não foi gravado (${detalhe}); a conta não mudou`);
  }
}

const HOSTS_LOCAIS = new Set(["localhost", "127.0.0.1", "[::1]"]);

// Só conecta em banco local: provisioning operacional roda com segredos em
// contexto servidor/humano; um alvo remoto aqui seria operação negada.
export async function conectarBancoLocal(url: string): Promise<postgres.Sql> {
  const alvo = new URL(url);
  if (!HOSTS_LOCAIS.has(alvo.hostname)) {
    throw new Error("banco_nao_local: provisioning recusa host remoto");
  }
  const sql = postgres(url, { max: 1 });
  try {
    await sql`select 1`;
  } catch (e) {
    await sql.end();
    throw e;
  }
  return sql;
}

export function bancoCuradoria(sql: postgres.Sql): BancoCuradoria {
  return {
    async buscarUsuariosPorEmail(email: string): Promise<UsuarioFarol[]> {
      return sql<UsuarioFarol[]>`
        select id, is_active as "isActive", role
        from public.users
        where lower(trim(email)) = ${email}
        order by id`;
    },
    async vinculoPorUsuario(userId: number): Promise<string | null> {
      const [r] = await sql<{ auth_user_id: string }[]>`
        select auth_user_id from private.curator_identities
        where user_id = ${userId}
        limit 1`;
      return r?.auth_user_id ?? null;
    },
    async vinculoPorAuth(authUserId: string): Promise<number | null> {
      const [r] = await sql<{ user_id: number }[]>`
        select user_id from private.curator_identities
        where auth_user_id = ${authUserId}
        limit 1`;
      return r?.user_id ?? null;
    },
    async vincular(authUserId, usuario): Promise<number> {
      return sql.begin(async (tx) => {
        let userId = "userId" in usuario ? usuario.userId : undefined;
        if ("email" in usuario) {
          const [novo] = await tx<{ id: number }[]>`
            insert into public.users (email, is_active, role)
            values (${usuario.email}, true, 'curator')
            returning id`;
          userId = novo?.id;
        }
        if (userId === undefined) throw new Error("public.users não voltou id");
        await tx`
          insert into private.curator_identities (auth_user_id, user_id)
          values (${authUserId}, ${userId})`;
        return userId;
      });
    },
  };
}

// Admin API do GoTrue via fetch nativo, só leitura. Listagem por páginas e comparação no
// cliente: não depende de filtro proprietário do endpoint.
export function adminViaApi(
  base: string,
  serviceRoleKey: string,
  buscar: typeof fetch = fetch,
): AdminApi {
  const alvo = new URL(base);
  if (
    !HOSTS_LOCAIS.has(alvo.hostname) ||
    !["http:", "https:"].includes(alvo.protocol)
  ) {
    throw new Error(
      "auth_nao_local: provisioning recusa destino Auth não local",
    );
  }
  const cabecalhos = {
    apikey: serviceRoleKey,
    authorization: `Bearer ${serviceRoleKey}`,
  };
  return {
    async buscarContas({ telefone, email }): Promise<ContaAuth[]> {
      const achadas: ContaAuth[] = [];
      for (let pagina = 1; pagina <= 100; pagina++) {
        const resposta = await buscar(
          `${base}/auth/v1/admin/users?page=${pagina}&per_page=1000`,
          { headers: cabecalhos, redirect: "error" },
        );
        if (!resposta.ok) {
          throw new Error(`admin_listar_usuarios_http_${resposta.status}`);
        }
        const corpo = (await resposta.json()) as {
          users?: {
            id: string;
            phone?: string;
            phone_confirmed_at?: string | null;
            email?: string;
            email_confirmed_at?: string | null;
          }[];
        };
        const usuarios = corpo.users ?? [];
        for (const u of usuarios) {
          // O Auth guarda o telefone só com dígitos, sem o "+".
          const conta: ContaAuth = {
            id: u.id,
            telefone: u.phone ? `+${u.phone.replace(/^\+/, "")}` : null,
            telefoneConfirmado: Boolean(u.phone && u.phone_confirmed_at),
            email: u.email ? normalizarEmail(u.email) : null,
            emailConfirmado: Boolean(u.email && u.email_confirmed_at),
          };
          if (
            (telefone && conta.telefone === telefone) ||
            (email && conta.email === email)
          ) {
            achadas.push(conta);
          }
        }
        if (usuarios.length < 1000) return achadas;
      }
      throw new Error("admin_listar_usuarios_limite_de_paginas");
    },
  };
}

const executadoDiretamente =
  process.argv[1] !== undefined &&
  import.meta.filename !== undefined &&
  resolve(process.argv[1]) === resolve(import.meta.filename);

if (executadoDiretamente) {
  const argumentos = process.argv.slice(2);
  const dryRun = argumentos.includes("--dry-run");
  const valorDe = (nome: string) => {
    const indice = argumentos.indexOf(nome);
    return indice >= 0 ? argumentos[indice + 1] : undefined;
  };
  const quem = { telefone: valorDe("--telefone"), email: valorDe("--email") };
  if (!quem.telefone && !quem.email) {
    console.error(
      "uso: node provisionar-curador.ts --telefone <+55...> [--email <email>] [--dry-run]\n" +
        "     node provisionar-curador.ts --email <email> [--dry-run]",
    );
    process.exit(2);
  }
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: variável de ambiente operacional fornecida pelo operador humano no contexto servidor.
  const base = process.env.FAROL_SUPABASE_URL ?? "http://127.0.0.1:54321";
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: segredo fornecido pelo operador humano; nunca versionado.
  const serviceRole = process.env.FAROL_SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRole) {
    console.error(
      "FAROL_SUPABASE_SERVICE_ROLE_KEY ausente; segredos são fornecidos pelo operador humano",
    );
    process.exit(2);
  }
  const urlBanco =
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: variável de ambiente operacional fornecida pelo operador humano no contexto servidor.
    process.env.FAROL_DATABASE_URL ??
    "postgres://postgres:postgres@127.0.0.1:54322/postgres";

  const sql = await conectarBancoLocal(urlBanco);
  try {
    const resultado = await provisionarCurador(
      quem,
      { banco: bancoCuradoria(sql), admin: adminViaApi(base, serviceRole) },
      { dryRun },
    );
    console.log(JSON.stringify(resultado));
    process.exitCode =
      resultado.status === "erro" || resultado.status === "conflito" ? 1 : 0;
  } finally {
    await sql.end();
  }
}
