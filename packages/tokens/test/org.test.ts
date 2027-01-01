import { readdirSync } from "node:fs";
import { wcagContrast } from "culori";
import { describe, expect, it } from "vitest";
import { colors } from "../dist/native.ts";
import redeJson from "../org/rede.json";
import {
  type Cores,
  contratoDaOrg,
  contratos,
  lerContrato,
  marcaDaOrg,
  marcas,
} from "../src/org.ts";

describe("contrato por organização", () => {
  it("cada org/<id>.json está cadastrado com o próprio id", () => {
    const arquivos = readdirSync(new URL("../org/", import.meta.url));
    expect(arquivos.sort()).toEqual(
      Object.values(contratos).map((c) => `${c.id}.json`),
    );
    expect(Object.keys(contratos)).toEqual(
      Object.values(contratos).map((c) => c.id),
    );
  });

  it("as abas, o domínio e o cliente OIDC são os do contrato", () => {
    const rotas = (org: string | null) =>
      contratoDaOrg(org).abas.map((a) => a.rota);
    expect(rotas(null)).toEqual([
      "index",
      "agenda",
      "mapa",
      "favoritos",
      "conta",
    ]);
    expect(contratoDaOrg(null).oidc).toBeNull();
    expect(rotas("rede")).toEqual([
      "agora",
      "territorio",
      "conversar",
      "participar",
      "minha-rede",
    ]);
    expect(contratoDaOrg(null).recorteMapas).toBeNull();
    expect(contratoDaOrg("rede").recorteMapas).toEqual({
      subsite: 2,
      tipos: [2],
    });
    expect(contratoDaOrg("rede").dominio).toEqual({
      host: "rede.soberania.digital",
      base: "/app",
    });
    expect(contratoDaOrg("rede").oidc?.clientId).toBe("app-rede");
  });

  it.each([
    "marca",
    "abas",
    "pecas",
    "dominio",
    "oidc",
    "fuso",
    "fontes",
    "recorteMapas",
  ])("contrato sem `%s` é recusado", (campo) => {
    const { [campo]: _, ...sem } = redeJson as Record<string, unknown>;
    expect(() => lerContrato(sem)).toThrow(campo);
  });

  it("recorte do Mapas pela metade é recusado: nunca vira todos os agentes", () => {
    for (const recorteMapas of [{}, { subsite: 2 }, { tipos: [2] }])
      expect(() => lerContrato({ ...redeJson, recorteMapas })).toThrow(
        "recorteMapas",
      );
    const semTipo = { subsite: 2, tipos: [] };
    expect(() => lerContrato({ ...redeJson, recorteMapas: semTipo })).toThrow(
      "recorteMapas",
    );
  });

  it("fuso desconhecido, fonte ausente e fonte que não é endereço são recusados", () => {
    expect(() => lerContrato({ ...redeJson, fuso: "Brasil/Lugar" })).toThrow(
      "fuso",
    );
    const { mucua: _, ...sem } = redeJson.fontes;
    expect(() => lerContrato({ ...redeJson, fontes: sem })).toThrow("mucua");
    const fontes = { ...redeJson.fontes, listmonk: "lista" };
    expect(() => lerContrato({ ...redeJson, fontes })).toThrow("listmonk");
  });

  it("o Listmonk compartilhado fica desligado na Rede; a lista da organização é um UUID opcional", () => {
    // A instância serve várias organizações e o arquivo público não separa por lista.
    expect(contratoDaOrg("rede").fontes.listmonk).toBeNull();
    expect(contratoDaOrg("rede").fontes.listmonkLista).toBeUndefined();
    const fontes = {
      ...redeJson.fontes,
      listmonk: "https://lista.exemplo.org",
      listmonkLista: "8f4c3b1e-6f0a-4d2b-9a57-2c1d3e4f5a6b",
    };
    expect(lerContrato({ ...redeJson, fontes }).fontes.listmonkLista).toBe(
      fontes.listmonkLista,
    );
    for (const listmonkLista of ["boletim-da-rede", "", 7, null])
      expect(() =>
        lerContrato({ ...redeJson, fontes: { ...fontes, listmonkLista } }),
      ).toThrow("listmonkLista");
  });

  it("aba desconhecida e lista de abas vazia são recusadas", () => {
    const aba = { rota: "fantasma", rotulo: "Fantasma" };
    expect(() => lerContrato({ ...redeJson, abas: [aba] })).toThrow("abas");
    expect(() => lerContrato({ ...redeJson, abas: [] })).toThrow("abas");
  });

  it("as peças são as do mapa do kit: a Rede cobre as seis direções, sem peça repetida", () => {
    const { pecas } = contratoDaOrg("rede");
    expect(new Set(pecas).size).toBe(pecas.length);
    // Uma peça de cada direção: conversar, publicar, transmitir, decidir, sustentar e formação.
    expect(pecas).toEqual(
      expect.arrayContaining([
        "xmpp",
        "site",
        "tv",
        "decidim",
        "apoie",
        "cursos",
      ]),
    );
    expect(contratoDaOrg(null).pecas).toEqual(["agenda", "mapas"]);
  });

  it("peça que saiu do kit e peça desconhecida são recusadas", () => {
    // O Nextcloud saiu do kit em 30/12/2026: os arquivos são a peça `arquivos`.
    for (const peca of ["nextcloud", "fantasma"])
      expect(() => lerContrato({ ...redeJson, pecas: [peca] })).toThrow(
        "pecas",
      );
  });

  it("organização sem contrato é erro", () => {
    expect(() => contratoDaOrg("fantasma")).toThrow(/sem marca/);
  });
});

describe("marca por organização", () => {
  it("farol são os próprios tokens gerados", () => {
    expect(marcaDaOrg(null)).toBe(marcas.farol);
    expect(marcaDaOrg(null).cores.light).toBe(colors.light);
    expect(marcaDaOrg(null).cores.dark).toBe(colors.dark);
  });

  it("organização sem marca é erro, nunca a marca do Farol", () => {
    expect(() => marcaDaOrg("fantasma")).toThrow(/sem marca/);
  });

  it("rede usa as cores da configuração do kit", () => {
    const { light } = marcaDaOrg("rede").cores;
    expect([light.hero, light.splashBackground, light.sun]).toEqual([
      "#1F6F4A",
      "#E3EFE7",
      "#D99A1E",
    ]);
  });

  // Mesmos pares "texto sobre fundo" de tokens.json, nos papéis que a marca troca.
  const textos: [keyof Cores, keyof Cores][] = [
    ["primaryForeground", "primary"],
    ["heroForeground", "hero"],
    ["sunForeground", "sun"],
    ["brandInk", "background"],
    ["brandLink", "background"],
    ["highlight", "background"],
    ["splashForeground", "splashBackground"],
    ["splashButtonForeground", "splashButton"],
  ];
  const graficos: [keyof Cores, keyof Cores][] = [
    ["ring", "background"],
    ["brand", "background"],
  ];
  for (const modo of ["light", "dark"] as const) {
    const cores = marcaDaOrg("rede").cores[modo];
    it.each(textos)(`rede ${modo}: %s sobre %s >= 4,5:1`, (frente, fundo) => {
      expect(wcagContrast(cores[frente], cores[fundo])).toBeGreaterThanOrEqual(
        4.5,
      );
    });
    it.each(graficos)(`rede ${modo}: %s sobre %s >= 3:1`, (frente, fundo) => {
      expect(wcagContrast(cores[frente], cores[fundo])).toBeGreaterThanOrEqual(
        3,
      );
    });
  }
});
