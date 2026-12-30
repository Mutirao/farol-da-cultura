import { existsSync, readdirSync, readFileSync } from "node:fs";
import { colors, palette } from "@farol/tokens/native";
import { contratos, marcas } from "@farol/tokens/org";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buscarAgenda,
  chaveEvento,
  type Evento,
  eventoSalvo,
} from "../src/agenda/dados";
import { avisoNoRecorte, orgDoAmbiente } from "../src/org/recorte";

vi.mock("expo-localization", () => ({
  getLocales: () => [{ languageTag: "pt-BR" }],
}));

// Telas e provider reais; só a ponte nativa e a navegação são falsas.
const esquema = vi.hoisted(() => ({ atual: "light" }));
vi.mock("react-native", () => ({
  Platform: { OS: "web" },
  useColorScheme: () => esquema.atual,
}));
vi.mock("expo-router/native-tabs", () => {
  const Trigger = Object.assign(() => null, { Icon: "Icon", Label: "Label" });
  return { NativeTabs: Object.assign(() => null, { Trigger }) };
});
vi.mock("../../../packages/ui-native/node_modules/@expo/ui", () => ({
  Host: "Host",
}));
vi.mock("expo-router", () => ({ useRouter: () => ({}) }));
vi.mock("../src/agenda/links", () => ({ abrirPagina: () => {} }));
vi.mock("../src/agenda/ui", () => ({ Tela: "Tela" }));

const signal = new AbortController().signal;
const URL_SB = "http://localhost:54321";

const data = (id: number, municipio: string | null) => ({
  id,
  inicio: "2030-01-10T22:00:00Z",
  fim: null,
  preco: null,
  gratuito: true,
  espaco:
    municipio === null
      ? null
      : {
          id,
          nome: `Espaço ${id}`,
          descricao: null,
          endereco: null,
          municipio,
          latitude: null,
          longitude: null,
          acessibilidade_fisica: [],
        },
});
const evento = (
  id: number,
  fonte: string,
  procedencia: string | null,
  datas: Evento["datas"],
): Evento => ({
  id,
  fonte,
  id_externo: String(id * 100),
  procedencia,
  procedencia_nome: null,
  destaque: false,
  nome: `Evento ${id}`,
  descricao_curta: null,
  descricao_longa: null,
  classificacao_etaria: null,
  imagem_url: null,
  categorias: [],
  datas,
});
const AGENDA = [
  evento(1, "mapas-tec-br", "rede", [data(1, "Fortaleza")]),
  evento(2, "mapa-cultural-ce", null, [
    data(2, " FORTALEZA "),
    data(3, "Sobral"),
    data(4, null),
  ]),
  evento(3, "mapas-tec-br", "outro", [data(5, "São Paulo")]),
  evento(4, "mapas-tec-br", null, [data(6, null)]),
];

type Linha = {
  id: string;
  instancias: string[];
  municipios: string[];
  procedencias: string[];
};
const linha = (id: string, recorte: Partial<Linha>): Linha => ({
  id,
  instancias: [],
  municipios: [],
  procedencias: [],
  ...recorte,
});
const ORGS = [
  linha("rede", { instancias: ["mapas-tec-br"] }),
  linha("ceara", { municipios: ["fortaleza"] }),
  linha("combinada", {
    instancias: ["mapas-tec-br"],
    procedencias: ["rede", "outro"],
    municipios: ["Fortaleza"],
  }),
  linha("nova", {}),
];

/** PostgREST de mentira: resolve `id=eq.x` e aplica `fonte`/`procedencia` `=in.("a","b")`. */
function servidor(orgs: Linha[] = ORGS) {
  const consultas: URL[] = [];
  const buscar = vi.fn(async (bruto: string) => {
    const url = new URL(bruto);
    consultas.push(url);
    if (url.pathname === "/rest/v1/organizacoes") {
      const id = url.searchParams.get("id")?.replace(/^eq\./, "");
      return Response.json(orgs.filter((o) => o.id === id));
    }
    const casa = (coluna: "fonte" | "procedencia", e: Evento) => {
      const filtro = url.searchParams.get(coluna);
      return !filtro || filtro.includes(`"${e[coluna]}"`);
    };
    return Response.json(
      AGENDA.filter((e) => casa("fonte", e) && casa("procedencia", e)),
    );
  });
  const deEventos = () =>
    consultas.filter((u) => u.pathname === "/rest/v1/eventos");
  return { buscar, consultas, deEventos };
}
const agenda = (org: string | null, s = servidor()) =>
  buscarAgenda(URL_SB, "publica-teste", signal, s.buscar, org);
const ids = (eventos: Evento[]) => eventos.map((e) => e.id);

/** Reimporta com as variáveis do build trocadas, como o Metro faz ao embutir EXPO_PUBLIC_*. */
async function comOrg(org: string | undefined, superficie?: string) {
  vi.stubEnv("EXPO_PUBLIC_ORG", org);
  vi.stubEnv("EXPO_PUBLIC_SUPERFICIE", superficie);
  vi.resetModules();
  return {
    marca: await import("../src/org/marca"),
    config: async () => (await import("../app.config")).default,
    i18n: await import("@farol/i18n"),
    paginas: await import("../src/agenda/paginas"),
  };
}

/** Cores que chegam à tela: a das telas e a dos botões nativos do Perfil. */
async function coresNaTela(modo: "light" | "dark") {
  esquema.atual = modo;
  const { useCores: lerCores } = await import("../src/agenda/cores");
  const { default: Perfil } = await import("../src/app/(tabs)/conta");
  const provider = Perfil().props.children;
  return {
    tela: lerCores(),
    botoes: provider.type(provider.props).props.seedColor,
  };
}

/** Abas que o layout real monta: rota e rótulo, na ordem da barra. */
async function abasNaTela() {
  const { default: Layout } = await import("../src/app/(tabs)/_layout");
  type Aba = { props: { name: string; children: [unknown, Rotulo] } };
  type Rotulo = { props: { children: string } };
  const abas = Layout().props.children as Aba[];
  return abas.map(({ props }) => [
    props.name,
    props.children[1].props.children,
  ]);
}
const rotas = (pasta: string) =>
  readdirSync(new URL(`../src/${pasta}/`, import.meta.url), {
    recursive: true,
  }).map(String);

const pastaWeb = (pasta: string) => new URL(`../${pasta}/`, import.meta.url);
const lerWeb = (pasta: string, arquivo: string) =>
  readFileSync(new URL(arquivo, pastaWeb(pasta)), "utf8");

beforeEach(() => {
  vi.stubEnv("EXPO_PUBLIC_ORG", undefined);
  vi.stubEnv("EXPO_PUBLIC_SUPERFICIE", undefined);
  vi.stubEnv("APP_VARIANT", "production");
  vi.stubEnv("EXPO_PUBLIC_WEB_URL", undefined);
  vi.stubEnv("EXPO_PUBLIC_FOLDER", undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("org=rede", () => {
  it("a variável do build basta: só vêm eventos do recorte", async () => {
    vi.stubEnv("EXPO_PUBLIC_ORG", "rede");
    const s = servidor();
    const eventos = await buscarAgenda(
      URL_SB,
      "publica-teste",
      signal,
      s.buscar,
    );
    expect(ids(eventos)).toEqual([1, 3, 4]);
    expect(eventos.every((e) => e.fonte === "mapas-tec-br")).toBe(true);
    expect(s.consultas[0]?.pathname).toBe("/rest/v1/organizacoes");
    for (const url of s.deEventos())
      expect(url.searchParams.get("fonte")).toBe('in.("mapas-tec-br")');
  });

  it("marca, textos e configuração são da Rede", async () => {
    const { marca, config, i18n, paginas } = await comOrg("rede");
    expect(marca.ORG).toBe("rede");
    expect(marca.MARCA.nome).toBe("Rede pela Soberania Digital");
    expect(marca.MARCA).toEqual(marcas.rede);
    expect(i18n.t("sobre.nome")).toBe("Rede pela Soberania Digital");
    expect(i18n.t("tabs.agenda")).toBe("Agenda");
    expect(i18n.t("sobre.titulo")).toBe("Sobre o app");
    expect(paginas.urlGooglePlay()).toBeNull();
    const cfg = await config();
    expect(cfg.name).toBe(marca.MARCA.nome);
    expect(cfg.android?.adaptiveIcon?.backgroundColor).toBe(
      marca.MARCA.cores.light.splashBackground,
    );
    expect(cfg.ios?.bundleIdentifier).toBe("br.com.farol.cultura.rede");
    expect(JSON.stringify(cfg.plugins)).toContain("O app da Rede usa");
  });

  it("o app da Rede tem as abas do contrato, rotas em pasta própria e servidor", async () => {
    const { config } = await comOrg("rede", "app");
    expect(await abasNaTela()).toEqual([
      ["agora", "Agora"],
      ["territorio", "Território"],
      ["conversar", "Conversar"],
      ["participar", "Participar"],
      ["minha-rede", "Minha Rede"],
    ]);
    const cfg = await config();
    expect(cfg.plugins).toContainEqual([
      "expo-router",
      { root: "src/app-rede", apiRoutes: true },
    ]);
    expect(cfg.web?.output).toBe("static");
    expect(cfg.experiments?.baseUrl).toBe(contratos.rede?.dominio.base);
    expect(cfg.experiments?.baseUrl).toBe("/app");
    expect(process.env.EXPO_PUBLIC_FOLDER).toBe("public-rede-app");
    // O Converse.js do pacote fixado vai para a pasta pública: Conversar não usa CDN.
    const pacote = lerWeb("node_modules/converse.js", "package.json");
    expect(JSON.parse(pacote).version).toBe("14.0.1");
    expect(lerWeb("public-rede-app/converse", "converse.min.js")).toBe(
      lerWeb("node_modules/converse.js/dist", "converse.min.js"),
    );
  });

  it("sem EXPO_PUBLIC_SUPERFICIE é a agenda de sempre: abas do Farol, SPA, sem base", async () => {
    for (const superficie of [undefined, "", "agenda"]) {
      const { i18n, config } = await comOrg("rede", superficie);
      expect(await abasNaTela()).toEqual([
        ["index", i18n.t("tabs.inicio")],
        ["agenda", i18n.t("tabs.agenda")],
        ["mapa", i18n.t("tabs.mapa")],
        ["favoritos", i18n.t("tabs.favoritos")],
        ["conta", i18n.t("tabs.conta")],
      ]);
      const cfg = await config();
      expect(cfg.plugins).toContain("expo-router");
      expect(cfg.web?.output).toBe("single");
      expect(cfg.experiments).toEqual({
        typedRoutes: true,
        reactCompiler: true,
      });
    }
  });

  it("superfície desconhecida falha no build", async () => {
    const { config } = await comOrg("rede", "painel");
    await expect(config()).rejects.toThrow(/EXPO_PUBLIC_SUPERFICIE/);
  });

  it("todo endereço do Farol continua abrindo no app da Rede", () => {
    const enderecos = (pasta: string) =>
      rotas(pasta)
        .filter((f) => f.endsWith(".tsx") && !f.startsWith("(dev)"))
        .map((f) => f.replace("(tabs)/", ""));
    expect(enderecos("app-rede")).toEqual(
      expect.arrayContaining(enderecos("app")),
    );
  });

  it("nenhum texto da Rede cita o Farol", async () => {
    const { i18n } = await comOrg("rede");
    const textos = i18n.default.getResourceBundle("pt-BR", "translation");
    // Só o crédito da fonte da agenda, no Início do app, leva o nome do Farol (é o texto do link).
    const { agendaFonteLink, ...entrada } = textos.entrada;
    expect(agendaFonteLink).toBe("Farol.");
    expect(JSON.stringify({ ...textos, entrada })).not.toMatch(/Farol/);
  });

  it.each(["light", "dark"] as const)(
    "telas e botões nativos usam as cores da Rede (%s)",
    async (modo) => {
      await comOrg("rede");
      const { tela, botoes } = await coresNaTela(modo);
      expect(tela).toEqual(marcas.rede?.cores[modo]);
      expect(botoes).toBe(marcas.rede?.cores[modo].brandLink);
      expect(botoes).not.toBe(colors[modo].brandLink);
    },
  );

  it("nenhuma loja do Farol aparece", async () => {
    vi.stubEnv(
      "EXPO_PUBLIC_APP_STORE_URL",
      "https://apps.apple.com/br/app/id1",
    );
    const { paginas } = await comOrg("rede");
    expect(paginas.urlGooglePlay()).toBeNull();
    expect(paginas.urlAppStore()).toBeNull();
  });

  it("HTML inicial, prévia de link e manifest são da Rede", async () => {
    await (await comOrg("rede")).config();
    expect(process.env.EXPO_PUBLIC_FOLDER).toBe("public-rede");
    const { nome, cores } = marcas.rede as (typeof marcas)[string];
    const html = lerWeb("public-rede", "index.html");
    expect(html).toContain(`<title>${nome} `);
    expect(html).toContain(`property="og:site_name" content="${nome}"`);
    expect(html).toContain(`property="og:title" content="${nome} `);
    expect(html).toContain(`name="theme-color" content="${cores.light.brand}"`);
    const manifest = lerWeb("public-rede", "manifest.webmanifest");
    expect(JSON.parse(manifest)).toMatchObject({
      name: nome,
      short_name: "Rede",
      theme_color: cores.light.brand,
      background_color: cores.light.splashBackground,
    });
    expect(html + manifest).not.toMatch(/farol/i);
  });

  it("a pasta web da Rede acompanha a do Farol", () => {
    expect(readdirSync(pastaWeb("public-rede")).sort()).toEqual(
      readdirSync(pastaWeb("public")).sort(),
    );
    // Fora do texto da marca (atributos content, título, noscript e comentário), o HTML é o mesmo.
    const semMarca = (pasta: string) =>
      lerWeb(pasta, "index.html").replace(
        /content="[^"]*"|<title>.*|<noscript>.*|<!-- Mesmas cores.*/g,
        "",
      );
    expect(semMarca("public-rede")).toBe(semMarca("public"));
  });
});

describe("sem EXPO_PUBLIC_ORG", () => {
  it("as abas são as cinco de sempre, com os mesmos rótulos", async () => {
    const { i18n, config } = await comOrg(undefined);
    expect(await abasNaTela()).toEqual([
      ["index", i18n.t("tabs.inicio")],
      ["agenda", i18n.t("tabs.agenda")],
      ["mapa", i18n.t("tabs.mapa")],
      ["favoritos", i18n.t("tabs.favoritos")],
      ["conta", i18n.t("tabs.conta")],
    ]);
    expect((await config()).plugins).toContain("expo-router");
  });

  it.each([undefined, "", "farol"])("%j é o Farol, sem recorte", (valor) => {
    expect(orgDoAmbiente(valor)).toBeNull();
  });

  it("a agenda é a inteira, com a mesma consulta de sempre", async () => {
    const s = servidor();
    const eventos = await buscarAgenda(
      URL_SB,
      "publica-teste",
      signal,
      s.buscar,
    );
    expect(eventos).toEqual(AGENDA);
    expect(s.consultas).toHaveLength(1);
    expect([...(s.consultas[0]?.searchParams.keys() ?? [])]).toEqual([
      "select",
      "order",
      "limit",
      "offset",
    ]);
  });

  it("tokens e textos são os atuais", async () => {
    const { marca, i18n, paginas } = await comOrg(undefined);
    expect(marca.ORG).toBeNull();
    expect(marca.MARCA.cores).toEqual({
      light: colors.light,
      dark: colors.dark,
    });
    expect(marca.MARCA.circulos).toEqual([
      palette.farol.orange,
      palette.farol.yellow,
      palette.farol.green500,
    ]);
    expect(marca.MARCA.faixa).toBeNull();
    expect(i18n.default.getResourceBundle("pt-BR", "translation")).toEqual(
      i18n.resources["pt-BR"].translation,
    );
    expect(i18n.t("sobre.nome")).toBe("Farol da Cultura");
    expect(paginas.urlGooglePlay()).toBe(paginas.URL_GOOGLE_PLAY);
  });

  it.each(["light", "dark"] as const)(
    "telas e botões nativos usam as cores do Farol (%s)",
    async (modo) => {
      await comOrg(undefined);
      const { tela, botoes } = await coresNaTela(modo);
      expect(tela).toEqual(colors[modo]);
      expect(botoes).toBe(colors[modo].brandLink);
    },
  );

  it("a configuração do app é a atual, também com `farol`", async () => {
    const semVariavel = await (await comOrg(undefined)).config();
    expect(process.env.EXPO_PUBLIC_FOLDER).toBeUndefined();
    expect(semVariavel).toMatchObject({
      name: "Farol da Cultura",
      slug: "farol-da-cultura",
      scheme: "br.com.farol.cultura",
      ios: { bundleIdentifier: "br.com.farol.cultura" },
      android: {
        package: "br.com.farol.cultura",
        adaptiveIcon: { backgroundColor: palette.farol.cream },
      },
    });
    expect(JSON.stringify(semVariavel.plugins)).toContain(
      '"O Farol usa a sua localização para mostrar eventos perto de você. Ela fica só no aparelho e não é enviada."',
    );
    expect(await (await comOrg("farol")).config()).toEqual(semVariavel);
  });

  it("o export continua `single`, sem base nem servidor, mesmo com EXPO_PUBLIC_SUPERFICIE=app", async () => {
    const semVariavel = await (await comOrg(undefined)).config();
    expect(semVariavel.web?.output).toBe("single");
    expect(semVariavel.experiments).toEqual({
      typedRoutes: true,
      reactCompiler: true,
    });
    expect(semVariavel.plugins).toContain("expo-router");
    for (const org of [undefined, "farol"]) {
      const { config, marca } = await comOrg(org, "app");
      expect(await config()).toEqual(semVariavel);
      expect(marca.APP_DA_ORG).toBe(false);
      expect(marca.ABAS).toEqual(contratos.farol?.abas);
    }
  });
});

describe("contrato", () => {
  it.each(Object.values(contratos))("toda aba de $id tem rota", (contrato) => {
    const pasta = contrato.id === "farol" ? "app" : `app-${contrato.id}`;
    for (const { rota } of contrato.abas)
      expect(
        existsSync(
          new URL(`../src/${pasta}/(tabs)/${rota}.tsx`, import.meta.url),
        ),
        rota,
      ).toBe(true);
  });
});

describe("falha fechada", () => {
  it("org inexistente dá erro e nenhuma consulta de evento é feita", async () => {
    const s = servidor();
    await expect(agenda("fantasma", s)).rejects.toThrow("organizacao");
    expect(s.consultas.map((u) => u.pathname)).toEqual([
      "/rest/v1/organizacoes",
    ]);
  });

  it.each([
    ["HTTP 500", () => new Response("{}", { status: 500 })],
    ["tabela ausente", () => new Response("{}", { status: 404 })],
    ["linha fora do formato", () => Response.json([{ id: "rede" }])],
    ["linha de outra org", () => Response.json([linha("farol", {})])],
  ])("falha ao ler a org (%s) dá erro sem consultar eventos", async (_, r) => {
    const buscar = vi.fn(async (_url: string) => r());
    await expect(
      buscarAgenda(URL_SB, "publica-teste", signal, buscar, "rede"),
    ).rejects.toThrow();
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it("recorte vazio dá lista vazia, sem consultar eventos", async () => {
    const s = servidor();
    expect(await agenda("nova", s)).toEqual([]);
    expect(s.deEventos()).toEqual([]);
  });

  it("build com org sem marca cadastrada falha", async () => {
    vi.stubEnv("EXPO_PUBLIC_ORG", "fantasma");
    await expect(import("../app.config")).rejects.toThrow(/sem marca/);
    expect(Object.keys(marcas)).toEqual(["farol", "rede"]);
  });
});

describe("semântica do contrato v1.1", () => {
  it("município vale por ocorrência, sem caixa nem espaço nas pontas", async () => {
    const eventos = await agenda("ceara");
    expect(ids(eventos)).toEqual([1, 2]);
    expect(eventos[1]?.datas.map((d) => d.id)).toEqual([2]);
  });

  it("dimensões preenchidas se combinam por E", async () => {
    const s = servidor();
    expect(ids(await agenda("combinada", s))).toEqual([1]);
    expect(s.deEventos()[0]?.searchParams.get("procedencia")).toBe(
      'in.("rede","outro")',
    );
  });

  it("evento em dois recortes aparece nos dois com o mesmo id", async () => {
    const naRede = (await agenda("rede")).filter((e) => e.id === 1);
    const noCeara = (await agenda("ceara")).filter((e) => e.id === 1);
    expect(naRede).toHaveLength(1);
    expect(noCeara).toEqual(naRede);
  });

  it("aviso de evento fora do recorte não aparece; comunicado geral sim", () => {
    const temEvento = (id: number) => id === 1;
    expect(avisoNoRecorte({ evento_id: 1 }, temEvento, "rede")).toBe(true);
    expect(avisoNoRecorte({ evento_id: 2 }, temEvento, "rede")).toBe(false);
    expect(avisoNoRecorte({ evento_id: null }, temEvento, "rede")).toBe(true);
    expect(avisoNoRecorte({ evento_id: 2 }, temEvento, null)).toBe(true);
  });
});

describe("favoritos salvos antes", () => {
  it("fonte:id_externo continua achando o evento com org ligada", async () => {
    const salvos = ["mapas-tec-br:100", "mapa-cultural-ce:200"];
    const memoria = new Map([["farol:favoritos-v1", JSON.stringify(salvos)]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => memoria.get(k) ?? null,
    });
    vi.stubEnv("EXPO_PUBLIC_ORG", "rede");
    try {
      const { lerFavoritos } = await import("../src/agenda/favoritos.web");
      const favoritos = await lerFavoritos();
      expect(favoritos).toEqual(salvos);
      const eventos = await agenda("rede");
      expect(
        eventos.filter((e) => eventoSalvo(e, favoritos)).map(chaveEvento),
      ).toEqual(["mapas-tec-br:100"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
