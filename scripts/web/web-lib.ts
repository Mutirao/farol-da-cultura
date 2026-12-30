// Regras puras da publicação web (sem rede nem disco): o que pode ir para dentro do bundle
// público e como ler a saúde do Supabase hospedado. Os CLIs (`verificar-supabase.ts`,
// `publicar.ts`) só fazem a E/S; aqui fica o que tem de estar certo e testado.

export type Problema = { nivel: "erro" | "aviso"; mensagem: string };

const HOST_LOCAL =
  /^(localhost|.*\.local|.*\.localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?)$/i;

function lerUrl(
  bruto: string | undefined,
  rotulo: string,
  problemas: Problema[],
  permitirLocal = false,
) {
  if (!bruto) {
    problemas.push({ nivel: "erro", mensagem: `${rotulo} ausente` });
    return null;
  }
  let url: URL;
  try {
    url = new URL(bruto);
  } catch {
    problemas.push({
      nivel: "erro",
      mensagem: `${rotulo} não é uma URL válida`,
    });
    return null;
  }
  if (url.protocol !== "https:" && !permitirLocal)
    problemas.push({
      nivel: "erro",
      mensagem: `${rotulo} precisa ser HTTPS (recebido ${url.protocol})`,
    });
  if (HOST_LOCAL.test(url.hostname) && !permitirLocal)
    problemas.push({
      nivel: "erro",
      mensagem: `${rotulo} aponta para endereço local (${url.hostname}): nada local vai para um bundle público`,
    });
  if (url.username || url.password)
    problemas.push({
      nivel: "erro",
      mensagem: `${rotulo} não pode ter usuário/senha`,
    });
  return url;
}

/** Papel (`role`) do JWT, ou null se o texto não for um JWT legível. */
export function papelDoJwt(chave: string): string | null {
  const partes = chave.split(".");
  if (partes.length !== 3 || !partes[1]) return null;
  try {
    const json = JSON.parse(
      Buffer.from(partes[1], "base64url").toString("utf8"),
    ) as {
      role?: unknown;
    };
    return typeof json.role === "string" ? json.role : null;
  } catch {
    return null;
  }
}

/** Supabase próprio do Farol desde 29/12/2026 (ADR-0016), além dos projetos `*.supabase.co`. */
const SUPABASE_PROPRIOS = new Set(["base.mutirao.org.br"]);

/** Valida o que será embutido no bundle: URL do Supabase, chave publicável e URL pública do app. */
export function validarAmbientePublico(env: {
  url?: string | undefined;
  chave?: string | undefined;
  webUrl?: string | undefined;
  exigirWebUrl?: boolean | undefined;
  /** Só para ensaiar a verificação contra uma pilha local; a publicação nunca passa isto. */
  permitirLocal?: boolean | undefined;
}): Problema[] {
  const problemas: Problema[] = [];
  const supabase = lerUrl(
    env.url,
    "EXPO_PUBLIC_SUPABASE_URL",
    problemas,
    env.permitirLocal,
  );
  if (supabase) {
    if (supabase.pathname !== "/" || supabase.search)
      problemas.push({
        nivel: "erro",
        mensagem:
          "EXPO_PUBLIC_SUPABASE_URL deve ser só a origem (sem caminho nem query)",
      });
    if (
      !supabase.hostname.endsWith(".supabase.co") &&
      !SUPABASE_PROPRIOS.has(supabase.hostname) &&
      !env.permitirLocal
    )
      problemas.push({
        nivel: "aviso",
        mensagem: `domínio ${supabase.hostname} não é o base.mutirao.org.br nem *.supabase.co: confirme que é o projeto hospedado`,
      });
  }
  const chave = env.chave?.trim();
  if (!chave) {
    problemas.push({
      nivel: "erro",
      mensagem: "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ausente",
    });
  } else if (chave.startsWith("sb_secret_")) {
    problemas.push({
      nivel: "erro",
      mensagem:
        "a chave é SECRETA (sb_secret_…): só a chave publicável pode ir no bundle",
    });
  } else if (chave.startsWith("sb_publishable_")) {
    if (chave.length < 30)
      problemas.push({
        nivel: "erro",
        mensagem: "chave publicável curta demais (truncada?)",
      });
  } else {
    const papel = papelDoJwt(chave);
    if (papel === "service_role")
      problemas.push({
        nivel: "erro",
        mensagem:
          "a chave é o service_role: só a chave publicável (ou anon) pode ir no bundle",
      });
    else if (papel !== "anon")
      problemas.push({
        nivel: "aviso",
        mensagem:
          "formato de chave desconhecido: esperado sb_publishable_… ou JWT anon",
      });
  }
  if (env.webUrl || env.exigirWebUrl) {
    const web = lerUrl(env.webUrl, "EXPO_PUBLIC_WEB_URL", problemas);
    if (web && (web.pathname !== "/" || web.search))
      problemas.push({
        nivel: "erro",
        mensagem:
          "EXPO_PUBLIC_WEB_URL deve ser só a origem do site (sem caminho)",
      });
  }
  return problemas;
}

/** Procura, no texto de um bundle, o que nunca pode estar num site público. */
export function procurarSegredosNoBundle(conteudo: string): Problema[] {
  const problemas: Problema[] = [];
  if (/sb_secret_[A-Za-z0-9_-]{8,}/.test(conteudo))
    problemas.push({
      nivel: "erro",
      mensagem: "o bundle contém uma chave sb_secret_…",
    });
  for (const jwt of conteudo.match(
    /eyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g,
  ) ?? []) {
    const papel = papelDoJwt(jwt);
    if (
      papel === "service_role" ||
      papel === "supabase_admin" ||
      papel === "postgres"
    )
      problemas.push({
        nivel: "erro",
        mensagem: `o bundle contém um JWT com papel ${papel}`,
      });
  }
  if (
    /https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(
      conteudo.replace(
        /https?:\/\/localhost[^\s"']*(?:react|reactjs|facebook)/g,
        "",
      ),
    )
  )
    problemas.push({
      nivel: "aviso",
      mensagem:
        "o bundle menciona endereço local (127.0.0.1/localhost): confira de onde vem",
    });
  return problemas;
}

export type Frescor = { nivel: "ok" | "aviso" | "erro"; mensagem: string };

const HORA = 3_600_000;

/** Idade da última sincronização: até 36 h é normal (job diário), até 72 h atrasa, depois quebrou. */
export function classificarFrescor(
  atualizadaEm: Date | null,
  agora = new Date(),
): Frescor {
  if (!atualizadaEm)
    return {
      nivel: "aviso",
      mensagem:
        "sem carimbo de sincronização (migração 20261212000100 não aplicada, ou a coleta ainda não rodou)",
    };
  const horas = (agora.getTime() - atualizadaEm.getTime()) / HORA;
  const quando = `última sincronização há ${horas < 1 ? "menos de 1" : Math.floor(horas)} h`;
  if (horas < 0)
    return { nivel: "aviso", mensagem: `${quando} (relógio adiantado?)` };
  if (horas <= 36) return { nivel: "ok", mensagem: quando };
  if (horas <= 72)
    return { nivel: "aviso", mensagem: `${quando}: sincronização atrasada` };
  return { nivel: "erro", mensagem: `${quando}: a sincronização diária parou` };
}

/** Total de uma resposta PostgREST com `Prefer: count=exact` (`content-range: 0-0/169` ou `*\/0`). */
export function totalDoContentRange(cabecalho: string | null): number | null {
  const total = cabecalho?.split("/")[1];
  return total && /^\d+$/.test(total) ? Number(total) : null;
}

/**
 * WhatsApp, Telegram e Facebook só resolvem `og:image` com URL absoluta, e o template do
 * export usa caminho relativo (o domínio só é conhecido na publicação). Devolve o HTML com a
 * imagem absoluta; lança se a tag não existir, para a publicação não sair sem pré-visualização.
 */
export function tornarImagemAbsoluta(html: string, webUrl: string): string {
  const origem = new URL(webUrl).origin;
  const resultado = html.replace(
    /(<meta property="og:image" content=")\/([^"]+)(")/,
    `$1${origem}/$2$3`,
  );
  if (resultado === html && !html.includes(`content="${origem}/`))
    throw new Error("index.html sem a tag og:image relativa esperada");
  return resultado;
}
