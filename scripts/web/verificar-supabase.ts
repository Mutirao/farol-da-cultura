// Verificação SOMENTE LEITURA do Supabase hospedado, com a chave publicável (a mesma que o site usa).
// Nada é escrito e nenhuma chave é impressa. Uso:
//   EXPO_PUBLIC_SUPABASE_URL=https://base.mutirao.org.br \
//   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_… node scripts/web/verificar-supabase.ts
// (--permitir-local ensaia contra uma pilha local)
// Sai com código 1 se algo bloqueia a publicação (tabela ausente, RLS aberta, sem eventos…).
import {
  classificarFrescor,
  totalDoContentRange,
  validarAmbientePublico,
} from "./web-lib.ts";

type Linha = { ok: "ok" | "aviso" | "erro"; nome: string; detalhe: string };

export async function verificarSupabase(
  url: string,
  chave: string,
  buscar: typeof fetch = fetch,
  agora = new Date(),
): Promise<Linha[]> {
  const linhas: Linha[] = [];
  const cabecalhos = { apikey: chave, Accept: "application/json" };
  const get = (caminho: string, extra: Record<string, string> = {}) =>
    buscar(new URL(`/rest/v1/${caminho}`, url), {
      headers: { ...cabecalhos, ...extra },
      signal: AbortSignal.timeout(20_000),
    });
  const registrar = (ok: Linha["ok"], nome: string, detalhe: string) =>
    linhas.push({ ok, nome, detalhe });

  // 1) eventos: existe, anon lê e há dados.
  try {
    const r = await get("eventos?select=id&limit=1", { Prefer: "count=exact" });
    if (r.status === 404 || r.status === 400)
      registrar(
        "erro",
        "eventos",
        `HTTP ${r.status}: migrações não aplicadas (db push pendente)?`,
      );
    else if (!r.ok) registrar("erro", "eventos", `HTTP ${r.status}`);
    else {
      const total = totalDoContentRange(r.headers.get("content-range"));
      registrar(
        total ? "ok" : "aviso",
        "eventos",
        total ? `${total} eventos` : "tabela vazia: a coleta ainda não rodou",
      );
    }
  } catch (e) {
    registrar(
      "erro",
      "eventos",
      `sem resposta (${e instanceof Error ? e.message : e}): projeto pausado ou URL errada?`,
    );
    return linhas;
  }

  // 2) instância oficial ativa (guard da importação e links de procedência).
  try {
    const r = await get(
      "instancias_oficiais?select=slug,ativa,cobertura_integral",
    );
    const lista = r.ok
      ? ((await r.json()) as {
          slug: string;
          ativa: boolean;
          cobertura_integral: boolean;
        }[])
      : [];
    const ce = lista.find((i) => i.slug === "mapa-cultural-ce");
    registrar(
      ce?.ativa && ce.cobertura_integral ? "ok" : "erro",
      "instancias_oficiais",
      ce
        ? ce.ativa && ce.cobertura_integral
          ? "mapa-cultural-ce ativa"
          : "mapa-cultural-ce existe mas não está ativa/integral"
        : `HTTP ${r.status}: migração 20261120000300 não aplicada?`,
    );
  } catch {
    registrar("erro", "instancias_oficiais", "falha de leitura");
  }

  // 3) há data futura.
  try {
    const r = await get(
      `eventos_datas?select=inicio&inicio=gte.${encodeURIComponent(agora.toISOString())}&order=inicio.asc&limit=1`,
    );
    const lista = r.ok ? ((await r.json()) as { inicio: string }[]) : [];
    registrar(
      lista.length ? "ok" : "aviso",
      "datas futuras",
      lista[0] ? `próxima: ${lista[0].inicio}` : "nenhuma data futura",
    );
  } catch {
    registrar("erro", "datas futuras", "falha de leitura");
  }

  // 4) avisos oficiais (migração do Carnaval).
  try {
    const r = await get("avisos_publicos?select=id&limit=1");
    registrar(
      r.ok ? "ok" : "erro",
      "avisos_publicos",
      r.ok
        ? "legível"
        : `HTTP ${r.status}: migração 20261120000400 não aplicada?`,
    );
  } catch {
    registrar("erro", "avisos_publicos", "falha de leitura");
  }

  // 5) RLS: o que não está publicado não pode aparecer para a chave pública.
  try {
    const r = await get("eventos?publicado=eq.false&select=id&limit=1");
    const lista = r.ok ? ((await r.json()) as unknown[]) : [];
    registrar(
      r.ok && lista.length === 0 ? "ok" : "erro",
      "RLS (não publicados)",
      r.ok
        ? lista.length === 0
          ? "ocultos para a chave pública"
          : "VISÍVEIS: revisar políticas RLS"
        : `HTTP ${r.status}`,
    );
  } catch {
    registrar("erro", "RLS (não publicados)", "falha de leitura");
  }

  // 6) frescor da sincronização (RPC pública, migração 20261212000100).
  try {
    const r = await buscar(new URL("/rest/v1/rpc/agenda_atualizada_em", url), {
      method: "POST",
      headers: { ...cabecalhos, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(20_000),
    });
    const bruto: unknown = r.ok ? await r.json() : null;
    const data =
      typeof bruto === "string" && Number.isFinite(Date.parse(bruto))
        ? new Date(bruto)
        : null;
    const f = classificarFrescor(data, agora);
    registrar(
      f.nivel,
      "sincronização",
      r.ok ? f.mensagem : `HTTP ${r.status}: ${f.mensagem}`,
    );
  } catch {
    registrar("aviso", "sincronização", "RPC indisponível");
  }
  return linhas;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const chave = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  // --permitir-local: ensaio contra uma pilha local (a publicação nunca usa isto).
  const problemas = validarAmbientePublico({
    url,
    chave,
    permitirLocal: process.argv.includes("--permitir-local"),
  });
  for (const p of problemas)
    console.error(`${p.nivel === "erro" ? "✘" : "!"} ${p.mensagem}`);
  if (problemas.some((p) => p.nivel === "erro") || !url || !chave)
    process.exit(1);
  const linhas = await verificarSupabase(url, chave);
  const icone = { ok: "✔", aviso: "!", erro: "✘" } as const;
  for (const l of linhas)
    console.log(`${icone[l.ok]} ${l.nome.padEnd(22)} ${l.detalhe}`);
  const erros = linhas.filter((l) => l.ok === "erro").length;
  console.log(
    erros
      ? `\n${erros} problema(s) bloqueiam a publicação.`
      : "\nSupabase pronto para o site público.",
  );
  process.exit(erros ? 1 : 0);
}
