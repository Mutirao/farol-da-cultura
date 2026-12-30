import { describe, expect, it } from "vitest";
import { verificarSupabase } from "../web/verificar-supabase.ts";
import {
  classificarFrescor,
  type Problema,
  papelDoJwt,
  procurarSegredosNoBundle,
  tornarImagemAbsoluta,
  totalDoContentRange,
  validarAmbientePublico,
} from "../web/web-lib.ts";

const CHAVE = "sb_publishable_abcdefghijklmnopqrstuvwxyz123456";
const URL_OK = "https://abcdefghijklmnop.supabase.co";
const WEB_OK = "https://farol-da-cultura.expo.app";
const jwt = (role: string) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.assinatura123`;
const erros = (p: Problema[]) => p.filter((x) => x.nivel === "erro");

describe("validarAmbientePublico", () => {
  it("aceita projeto hospedado, chave publicável e site HTTPS", () => {
    expect(
      validarAmbientePublico({
        url: URL_OK,
        chave: CHAVE,
        webUrl: WEB_OK,
        exigirWebUrl: true,
      }),
    ).toEqual([]);
  });
  it("aceita o Supabase próprio base.mutirao.org.br sem aviso", () => {
    expect(
      validarAmbientePublico({
        url: "https://base.mutirao.org.br",
        chave: CHAVE,
        webUrl: WEB_OK,
        exigirWebUrl: true,
      }),
    ).toEqual([]);
  });
  it("avisa quando o domínio não é o base nem *.supabase.co", () => {
    for (const url of [
      "https://outro.mutirao.org.br",
      "https://base.mutirao.org.br.exemplo.com",
    ]) {
      const p = validarAmbientePublico({ url, chave: CHAVE });
      expect(erros(p)).toEqual([]);
      expect(p.map((x) => x.nivel)).toEqual(["aviso"]);
      expect(p[0]?.mensagem).toContain("não é o base.mutirao.org.br");
    }
  });
  it.each([
    ["http://127.0.0.1:54321", "local"],
    ["http://localhost:54321", "local"],
    ["https://192.168.15.104", "local"],
    ["http://x.supabase.co", "HTTPS"],
    ["https://x.supabase.co/rest/v1", "origem"],
    ["https://u:s@x.supabase.co", "usuário"],
    ["não é url", "URL válida"],
  ])("recusa a URL do Supabase %s", (url, trecho) => {
    const e = erros(validarAmbientePublico({ url, chave: CHAVE }));
    expect(e.length).toBeGreaterThan(0);
    expect(e.map((x) => x.mensagem).join(" ")).toContain(trecho);
  });
  it("nunca deixa uma chave secreta ou service_role ir para o bundle", () => {
    expect(
      erros(
        validarAmbientePublico({
          url: URL_OK,
          chave: "sb_secret_abcdefghijklmnopqrstuvwxyz1234",
        }),
      )[0]?.mensagem,
    ).toContain("SECRETA");
    expect(
      erros(
        validarAmbientePublico({ url: URL_OK, chave: jwt("service_role") }),
      )[0]?.mensagem,
    ).toContain("service_role");
    expect(
      erros(validarAmbientePublico({ url: URL_OK, chave: jwt("anon") })),
    ).toEqual([]);
    expect(
      validarAmbientePublico({
        url: URL_OK,
        chave: "qualquer-coisa-esquisita",
      })[0]?.nivel,
    ).toBe("aviso");
    expect(
      erros(validarAmbientePublico({ url: URL_OK, chave: "" })),
    ).toHaveLength(1);
    expect(
      erros(
        validarAmbientePublico({ url: URL_OK, chave: "sb_publishable_curta" }),
      ),
    ).toHaveLength(1);
  });
  it("exige o endereço público do site (links de convite) e que seja só a origem", () => {
    expect(
      erros(
        validarAmbientePublico({
          url: URL_OK,
          chave: CHAVE,
          exigirWebUrl: true,
        }),
      ),
    ).toHaveLength(1);
    expect(
      erros(
        validarAmbientePublico({
          url: URL_OK,
          chave: CHAVE,
          webUrl: "http://farol.app",
        }),
      ),
    ).toHaveLength(1);
    expect(
      erros(
        validarAmbientePublico({
          url: URL_OK,
          chave: CHAVE,
          webUrl: `${WEB_OK}/agenda`,
        }),
      ),
    ).toHaveLength(1);
  });
  it("só o ensaio contra pilha local passa por permitirLocal", () => {
    expect(
      validarAmbientePublico({
        url: "http://127.0.0.1:64321",
        chave: CHAVE,
        permitirLocal: true,
      }),
    ).toEqual([]);
  });
  it("domínio próprio no Supabase é só aviso", () => {
    const p = validarAmbientePublico({
      url: "https://api.farol.app",
      chave: CHAVE,
    });
    expect(p.map((x) => x.nivel)).toEqual(["aviso"]);
  });
});

describe("procurarSegredosNoBundle", () => {
  it("acha sb_secret_ e JWT de papel privilegiado; aceita anon e bundle limpo", () => {
    expect(
      erros(procurarSegredosNoBundle(`x="sb_secret_${"a".repeat(20)}"`)),
    ).toHaveLength(1);
    expect(
      erros(procurarSegredosNoBundle(`k:"${jwt("service_role")}"`))[0]
        ?.mensagem,
    ).toContain("service_role");
    expect(erros(procurarSegredosNoBundle(`k:"${jwt("anon")}"`))).toEqual([]);
    expect(procurarSegredosNoBundle(`k:"${CHAVE}",u:"${URL_OK}"`)).toEqual([]);
  });
  it("avisa de endereço local no bundle", () => {
    expect(
      procurarSegredosNoBundle('u:"http://127.0.0.1:54321/rest"')[0]?.nivel,
    ).toBe("aviso");
  });
});

describe("papelDoJwt e content-range", () => {
  it("lê o papel só de JWT bem formado", () => {
    expect(papelDoJwt(jwt("anon"))).toBe("anon");
    expect(papelDoJwt("a.b")).toBeNull();
    expect(papelDoJwt("a.%%%.c")).toBeNull();
  });
  it("extrai o total do content-range", () => {
    expect(totalDoContentRange("0-0/169")).toBe(169);
    expect(totalDoContentRange("*/0")).toBe(0);
    expect(totalDoContentRange("0-0/*")).toBeNull();
    expect(totalDoContentRange(null)).toBeNull();
  });
});

describe("classificarFrescor (sincronização diária)", () => {
  const agora = new Date("2030-01-10T12:00:00Z");
  const hAtras = (h: number) => new Date(agora.getTime() - h * 3_600_000);
  it.each([
    [0.5, "ok", "menos de 1 h"],
    [30, "ok", "30 h"],
    [48, "aviso", "atrasada"],
    [100, "erro", "parou"],
  ])("há %s h é %s", (h, nivel, trecho) => {
    const f = classificarFrescor(hAtras(h), agora);
    expect(f.nivel).toBe(nivel);
    expect(f.mensagem).toContain(trecho);
  });
  it("sem carimbo e relógio adiantado são avisos, não erro", () => {
    expect(classificarFrescor(null, agora).nivel).toBe("aviso");
    expect(
      classificarFrescor(new Date(agora.getTime() + 3_600_000), agora).nivel,
    ).toBe("aviso");
  });
});

describe("verificarSupabase (com a rede simulada)", () => {
  const agora = new Date("2030-01-10T12:00:00Z");
  function rede(respostas: Record<string, () => Response>): typeof fetch {
    return (async (entrada: string | URL | Request) => {
      const u = new URL(String(entrada));
      const chave = Object.keys(respostas).find((k) =>
        (u.pathname + u.search).includes(k),
      );
      if (!chave) return new Response("[]", { status: 404 });
      return (respostas[chave] as () => Response)();
    }) as typeof fetch;
  }
  const json = (corpo: unknown, cabecalhos: Record<string, string> = {}) =>
    new Response(JSON.stringify(corpo), { status: 200, headers: cabecalhos });
  const saudavel = {
    "eventos?select=id&limit=1": () =>
      json([{ id: 1 }], { "content-range": "0-0/169" }),
    instancias_oficiais: () =>
      json([
        { slug: "mapa-cultural-ce", ativa: true, cobertura_integral: true },
      ]),
    eventos_datas: () => json([{ inicio: "2030-01-11T10:00:00Z" }]),
    avisos_publicos: () => json([]),
    "publicado=eq.false": () => json([]),
    "rpc/agenda_atualizada_em": () => json("2030-01-10T08:17:00Z"),
  };
  it("projeto saudável: tudo ok", async () => {
    const linhas = await verificarSupabase(
      URL_OK,
      CHAVE,
      rede(saudavel),
      agora,
    );
    expect(linhas.map((l) => l.ok)).toEqual([
      "ok",
      "ok",
      "ok",
      "ok",
      "ok",
      "ok",
    ]);
  });
  it("migrações pendentes: instância e avisos viram erro", async () => {
    const linhas = await verificarSupabase(
      URL_OK,
      CHAVE,
      rede({
        ...saudavel,
        instancias_oficiais: () => new Response("{}", { status: 404 }),
        avisos_publicos: () => new Response("{}", { status: 404 }),
      }),
      agora,
    );
    expect(linhas.filter((l) => l.ok === "erro").map((l) => l.nome)).toEqual([
      "instancias_oficiais",
      "avisos_publicos",
    ]);
  });
  it("RLS aberta (evento não publicado visível) é erro", async () => {
    const linhas = await verificarSupabase(
      URL_OK,
      CHAVE,
      rede({ ...saudavel, "publicado=eq.false": () => json([{ id: 9 }]) }),
      agora,
    );
    expect(linhas.find((l) => l.nome === "RLS (não publicados)")?.ok).toBe(
      "erro",
    );
  });
  it("projeto pausado/sem resposta para na primeira checagem", async () => {
    const linhas = await verificarSupabase(
      URL_OK,
      CHAVE,
      (async () => {
        throw new Error("ECONNREFUSED");
      }) as typeof fetch,
      agora,
    );
    expect(linhas).toHaveLength(1);
    expect(linhas[0]?.ok).toBe("erro");
    expect(linhas[0]?.detalhe).toContain("pausado");
  });
  it("tabela vazia e sincronização parada são avisos/erros distintos", async () => {
    const linhas = await verificarSupabase(
      URL_OK,
      CHAVE,
      rede({
        ...saudavel,
        "eventos?select=id&limit=1": () => json([], { "content-range": "*/0" }),
        "rpc/agenda_atualizada_em": () => json("2030-01-01T08:00:00Z"),
      }),
      agora,
    );
    expect(linhas[0]?.ok).toBe("aviso");
    expect(linhas.find((l) => l.nome === "sincronização")?.ok).toBe("erro");
  });
});

describe("tornarImagemAbsoluta", () => {
  const html =
    '<head><meta property="og:image" content="/og-image.png" /></head>';
  it("troca o caminho relativo pela URL absoluta do site (só a origem)", () => {
    expect(
      tornarImagemAbsoluta(html, "https://farol-da-cultura.expo.app"),
    ).toContain('content="https://farol-da-cultura.expo.app/og-image.png"');
    expect(
      tornarImagemAbsoluta(html, "https://farol.app/qualquer/caminho"),
    ).toContain('content="https://farol.app/og-image.png"');
  });
  it("é idempotente e falha se a tag não existe", () => {
    const uma = tornarImagemAbsoluta(html, WEB_OK);
    expect(tornarImagemAbsoluta(uma, WEB_OK)).toBe(uma);
    expect(() => tornarImagemAbsoluta("<head></head>", WEB_OK)).toThrow(
      "og:image",
    );
  });
});
