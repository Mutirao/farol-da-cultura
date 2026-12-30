import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { marcas } from "@farol/tokens/org";
import { describe, expect, it } from "vitest";
import {
  PWA_CACHE_ESTATICO,
  PWA_CACHE_PREFIXO,
  PWA_FORA,
  serviceWorker,
} from "../src/servidor/pwa.mts";

const PUBLICO = new URL("../public-rede-app/", import.meta.url);
const ler = (caminho: string) =>
  readFileSync(new URL(caminho, PUBLICO), "utf8");
const lerBytes = (caminho: string) => readFileSync(new URL(caminho, PUBLICO));

const ORIGEM = "https://exemplo.test";
const SW_URL = `${ORIGEM}/sw.js`;

type Pedido = {
  url: string;
  method: string;
  mode: string;
  cache: string;
};

class PedidoFalso {
  url: string;
  method: string;
  mode: string;
  cache: string;
  constructor(
    entrada: string | PedidoFalso | Pedido,
    init: { method?: string; cache?: string; mode?: string } = {},
  ) {
    const bruto = typeof entrada === "string" ? entrada : entrada.url;
    this.url = new URL(bruto, SW_URL).href;
    this.method =
      init.method ??
      (typeof entrada === "string" ? "GET" : (entrada.method ?? "GET"));
    this.mode =
      init.mode ??
      (typeof entrada === "string" ? "cors" : (entrada.mode ?? "cors"));
    this.cache = init.cache ?? "";
  }
  clone() {
    return new PedidoFalso(this);
  }
}

class RespostaFalsa {
  ok: boolean;
  status: number;
  type: string;
  corpo: string;
  tipo: string;
  constructor(
    corpo = "",
    init: { status?: number; type?: string; tipo?: string } = {},
  ) {
    this.corpo = corpo;
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.type = init.type ?? "basic";
    this.tipo = init.tipo ?? "text/plain";
  }
  headers = {
    get: (nome: string) => (nome === "content-type" ? this.tipo : null),
  };
  clone() {
    return new RespostaFalsa(this.corpo, {
      status: this.status,
      type: this.type,
      tipo: this.tipo,
    });
  }
  static error() {
    return new RespostaFalsa("", { status: 0, type: "error" });
  }
}

const respostaPadrao = (url: string) => {
  if (url.endsWith("/app/offline"))
    return new RespostaFalsa(
      '<!doctype html><h1>Você está sem conexão</h1><section data-offline=""></section>',
      { tipo: "text/html" },
    );
  if (url.endsWith("/manifest.webmanifest"))
    return new RespostaFalsa("{}", { tipo: "application/manifest+json" });
  if (url.endsWith(".png"))
    return new RespostaFalsa("png", { tipo: "image/png" });
  return new RespostaFalsa("<!doctype html><div id=root></div>", {
    tipo: "text/html",
  });
};

function ambiente(urlDoSw = SW_URL) {
  const original = new URL(urlDoSw);
  const guardados = new Map<string, Map<string, RespostaFalsa>>();
  const chamadas: PedidoFalso[] = [];
  let rede: (req: PedidoFalso) => Promise<RespostaFalsa> = async (req) =>
    respostaPadrao(req.url);

  const abrir = (nome: string) => {
    let mapa = guardados.get(nome);
    if (!mapa) {
      mapa = new Map();
      guardados.set(nome, mapa);
    }
    return mapa;
  };
  const chaveDe = (entrada: string | PedidoFalso) =>
    new URL(typeof entrada === "string" ? entrada : entrada.url, urlDoSw).href;

  const caches = {
    async open(nome: string) {
      const mapa = abrir(nome);
      return {
        async addAll(pedidos: PedidoFalso[]) {
          for (const pedido of pedidos) {
            const res = await fetch(pedido);
            if (!res.ok) throw new Error(`addAll falhou: ${pedido.url}`);
            mapa.set(pedido.url, res.clone());
          }
        },
        async put(pedido: PedidoFalso, res: RespostaFalsa) {
          mapa.set(pedido.url, res.clone());
        },
        async match(pedido: string | PedidoFalso) {
          return mapa.get(chaveDe(pedido))?.clone();
        },
        async keys() {
          return [...mapa.keys()].map((url) => new PedidoFalso(url));
        },
      };
    },
    async keys() {
      return [...guardados.keys()];
    },
    async delete(nome: string) {
      return guardados.delete(nome);
    },
    async match(pedido: string | PedidoFalso) {
      const chave = chaveDe(pedido);
      for (const mapa of guardados.values()) {
        const res = mapa.get(chave);
        if (res) return res.clone();
      }
      return undefined;
    },
  };

  const ouvintes = new Map<string, ((evento: unknown) => void)[]>();
  const self = {
    location: original,
    addEventListener(tipo: string, fn: (evento: unknown) => void) {
      const lista = ouvintes.get(tipo) ?? [];
      lista.push(fn);
      ouvintes.set(tipo, lista);
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const fetch = (req: PedidoFalso) => {
    chamadas.push(req);
    return rede(req);
  };

  runInNewContext(serviceWorker("teste"), {
    self,
    caches,
    fetch,
    Request: PedidoFalso,
    Response: RespostaFalsa,
    URL,
    Promise,
    console,
  });

  const disparar = async (
    tipo: string,
    evento: Record<string, unknown> = {},
  ) => {
    for (const fn of ouvintes.get(tipo) ?? []) fn(evento);
  };
  const instalar = async () => {
    const esperas: Promise<unknown>[] = [];
    await disparar("install", {
      waitUntil: (p: Promise<unknown>) => esperas.push(p),
    });
    await Promise.all(esperas);
  };
  const ativar = async () => {
    const esperas: Promise<unknown>[] = [];
    await disparar("activate", {
      waitUntil: (p: Promise<unknown>) => esperas.push(p),
    });
    await Promise.all(esperas);
  };
  const buscar = async (req: PedidoFalso) => {
    let respondido: Promise<RespostaFalsa> | undefined;
    await disparar("fetch", {
      request: req,
      respondWith: (p: Promise<RespostaFalsa>) => {
        respondido = p;
      },
    });
    return {
      interceptou: respondido !== undefined,
      resposta: respondido ? await respondido : undefined,
    };
  };
  const entradas = () => {
    const out: string[] = [];
    for (const mapa of guardados.values()) out.push(...mapa.keys());
    return out;
  };
  return {
    caches: guardados,
    chamadas,
    self,
    original,
    instalar,
    ativar,
    buscar,
    entradas,
    definirRede(fn: (req: PedidoFalso) => Promise<RespostaFalsa>) {
      rede = fn;
    },
    definirOrigem(origem: URL) {
      self.location = origem;
    },
  };
}

describe("manifest do PWA da Rede", () => {
  const manifest = JSON.parse(ler("manifest.webmanifest")) as {
    id: string;
    name: string;
    short_name: string;
    start_url: string;
    scope: string;
    display: string;
    lang: string;
    theme_color: string;
    background_color: string;
    icons: { src: string; sizes: string; type: string; purpose: string }[];
  };
  const marca = marcas.rede;

  it("mantém a identidade e os caminhos do PWA publicado", () => {
    expect(manifest).toMatchObject({
      id: "app",
      name: "Rede pela Soberania Digital",
      short_name: "Rede",
      start_url: "app",
      scope: "./",
      display: "standalone",
      lang: "pt-BR",
    });
    expect(manifest.name).toBe(marca?.nome);
    expect(manifest.theme_color).toBe(marca?.cores.light.brand);
    expect(manifest.background_color).toBe(marca?.cores.light.splashBackground);
    expect(ler("manifest.webmanifest")).not.toMatch(/farol/i);
  });

  it("declara os quatro ícones e os arquivos existem no tamanho certo", () => {
    expect(manifest.icons.map((i) => `${i.sizes}:${i.purpose}`)).toEqual([
      "192x192:any",
      "512x512:any",
      "192x192:maskable",
      "512x512:maskable",
    ]);
    expect(manifest.icons.map((i) => i.src)).toEqual(
      PWA_CACHE_ESTATICO.filter((c) => c.endsWith(".png")),
    );
    for (const icone of manifest.icons) {
      const bytes = lerBytes(icone.src);
      // Assinatura PNG e largura/altura do IHDR (big-endian).
      expect([...bytes.subarray(0, 8)]).toEqual([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
      const [largura, altura] = icone.sizes.split("x").map(Number);
      expect(bytes.readUInt32BE(16)).toBe(largura);
      expect(bytes.readUInt32BE(20)).toBe(altura);
      expect(icone.type).toBe("image/png");
    }
    expect(lerBytes("pwa/apple-touch-icon.png").readUInt32BE(16)).toBe(180);
  });
});

describe("service worker do PWA", () => {
  it("as rotas de sessão e API ficam fora, e os estáticos permitidos dentro", () => {
    const fora = new RegExp(`^(${PWA_FORA})`);
    for (const caminho of [
      "app/api",
      "app/api/sessao",
      "app/api/xmpp-token",
      "app/callback",
      "app/login",
      "app/logout",
      "entrar",
      "entrar/consentir",
    ])
      expect(fora.test(caminho), caminho).toBe(true);
    for (const caminho of [
      "app",
      "app/offline",
      "app/minha-rede",
      "app/participar",
      "app/conversar",
      "manifest.webmanifest",
      "pwa/icon-192.png",
    ])
      expect(fora.test(caminho), caminho).toBe(false);
    expect(PWA_CACHE_ESTATICO.every((c) => !fora.test(c))).toBe(true);
    expect(PWA_CACHE_ESTATICO.some((c) => c.startsWith("app/"))).toBe(false);
    expect(serviceWorker("v1")).toContain(`'${PWA_CACHE_PREFIXO}v1'`);
  });

  it("instala guardando só a página offline, o manifest e os quatro ícones", async () => {
    const amb = ambiente();
    await amb.instalar();
    const esperados = [
      `${ORIGEM}/app/offline`,
      `${ORIGEM}/manifest.webmanifest`,
      ...PWA_CACHE_ESTATICO.filter((c) => c.endsWith(".png")).map(
        (c) => `${ORIGEM}/${c}`,
      ),
    ];
    expect(amb.entradas().sort()).toEqual(esperados.sort());
    expect(amb.chamadas.map((c) => c.url).sort()).toEqual(esperados.sort());
    expect(amb.chamadas.every((c) => c.cache === "reload")).toBe(true);
    const proibido =
      /\/api(\/|$)|callback|login|logout|\/entrar(\/|$)|\/minha-rede|\/participar|\/conversar/;
    for (const url of amb.entradas()) expect(url).not.toMatch(proibido);
  });

  it("não intercepta nem guarda sessão, login, API, POST, outro site ou bundle do app", async () => {
    const amb = ambiente();
    await amb.instalar();
    const antes = amb.entradas().sort();
    const chamadasAntes = amb.chamadas.length;

    for (const pedido of [
      new PedidoFalso("/app/api/sessao"),
      new PedidoFalso("/app/api/xmpp-token"),
      new PedidoFalso("/app/api/espacos"),
      new PedidoFalso("/app/api/agenda"),
      new PedidoFalso("/app/login", { mode: "navigate" }),
      new PedidoFalso("/app/callback?code=abc&state=xyz", {
        mode: "navigate",
      }),
      new PedidoFalso("/app/logout", { mode: "navigate" }),
      new PedidoFalso("/entrar", { mode: "navigate" }),
      new PedidoFalso("/entrar/consentir"),
      new PedidoFalso("/app/api/xmpp-token", { method: "POST" }),
      new PedidoFalso(`${ORIGEM}/app/api/sessao`),
      new PedidoFalso("https://outro.test/app/api/sessao"),
      new PedidoFalso("/app/_expo/static/js/web/entry-abc.js"),
      new PedidoFalso("/app/_expo/static/js/web/entry-abc.js?v=1"),
      new PedidoFalso("/app/converse/converse.min.js"),
      new PedidoFalso("/app/converse/emoji.json"),
    ]) {
      const { interceptou } = await amb.buscar(pedido);
      expect(interceptou, pedido.url).toBe(false);
    }
    expect(amb.chamadas.length).toBe(chamadasAntes);
    expect(amb.entradas().sort()).toEqual(antes);
  });

  it("online a navegação usa a rede e não guarda HTML; offline mostra a página offline", async () => {
    const amb = ambiente();
    await amb.instalar();
    const antes = amb.entradas().sort();

    const online = await amb.buscar(
      new PedidoFalso("/app/", { mode: "navigate" }),
    );
    expect(online.interceptou).toBe(true);
    expect(online.resposta?.corpo).toContain("id=root");
    expect(amb.chamadas.at(-1)?.url).toBe(`${ORIGEM}/app/`);
    expect(amb.entradas().sort()).toEqual(antes);

    const minhaRede = await amb.buscar(
      new PedidoFalso("/app/minha-rede", { mode: "navigate" }),
    );
    expect(minhaRede.resposta?.corpo).toContain("id=root");
    expect(amb.entradas().sort()).toEqual(antes);

    amb.definirRede(async () => {
      throw new TypeError("sem rede");
    });
    for (const rota of ["/app/", "/app/minha-rede", "/app/participar"]) {
      const { interceptou, resposta } = await amb.buscar(
        new PedidoFalso(rota, { mode: "navigate" }),
      );
      expect(interceptou, rota).toBe(true);
      expect(resposta?.status).toBe(200);
      expect(resposta?.corpo).toContain('data-offline=""');
      expect(resposta?.corpo).toContain("<h1>Você está sem conexão</h1>");
    }
    expect(amb.entradas().sort()).toEqual(antes);
  });

  it("serve manifest e ícones do cache e só guarda assets versionados de /_astro/", async () => {
    const amb = ambiente();
    await amb.instalar();
    const chamadas = amb.chamadas.length;

    for (const caminho of ["/manifest.webmanifest", "/pwa/icon-192.png"]) {
      const { interceptou, resposta } = await amb.buscar(
        new PedidoFalso(caminho),
      );
      expect(interceptou, caminho).toBe(true);
      expect(resposta?.status).toBe(200);
    }
    expect(amb.chamadas.length).toBe(chamadas);

    const astro = await amb.buscar(new PedidoFalso("/_astro/app.js"));
    expect(astro.interceptou).toBe(true);
    expect(amb.chamadas.at(-1)?.url).toBe(`${ORIGEM}/_astro/app.js`);
    await new Promise((r) => setTimeout(r, 0));
    expect(amb.entradas()).toContain(`${ORIGEM}/_astro/app.js`);

    const deCache = await amb.buscar(new PedidoFalso("/_astro/app.js"));
    expect(deCache.resposta?.corpo).toBe("<!doctype html><div id=root></div>");
    expect(amb.chamadas.length).toBe(chamadas + 1);

    const comQuery = await amb.buscar(new PedidoFalso("/_astro/app.js?v=2"));
    expect(comQuery.interceptou).toBe(false);
  });

  it("ao ativar apaga caches antigos do app e preserva os outros", async () => {
    const amb = ambiente();
    await amb.instalar();
    amb.caches.set("rede-app-antigo", new Map());
    amb.caches.set("outro-app", new Map());
    await amb.ativar();
    expect([...amb.caches.keys()].sort()).toEqual(
      [`${PWA_CACHE_PREFIXO}teste`, "outro-app"].sort(),
    );
  });

  it("com prefixo de montagem, guarda os mesmos caminhos sob o prefixo", async () => {
    const amb = ambiente(`${ORIGEM}/prefixo/sw.js`);
    await amb.instalar();
    expect(amb.entradas().sort()).toEqual(
      [
        `${ORIGEM}/prefixo/app/offline`,
        `${ORIGEM}/prefixo/manifest.webmanifest`,
        ...PWA_CACHE_ESTATICO.filter((c) => c.endsWith(".png")).map(
          (c) => `${ORIGEM}/prefixo/${c}`,
        ),
      ].sort(),
    );
  });
});
