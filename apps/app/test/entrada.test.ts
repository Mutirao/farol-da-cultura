// Minha Rede e Início do app da Rede, com e sem sessão: sem sessão, Minha Rede mostra o mesmo
// cartão de entrada do Início (no aparelho o Início fica fora da barra). As telas são as reais; os
// controles viram HTML simples, como o react-native-web faz com `dataSet` e `href`.
import { createElement, type ReactNode } from "react";
// @ts-expect-error o app não instala @types/react-dom, e só este teste usa o servidor do React.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tela = vi.hoisted(() => ({
  emFoco: true,
  os: "web",
  sessao: { estado: "fora" } as Record<string, unknown>,
}));

const html = vi.hoisted(() => {
  type Props = {
    children?: ReactNode;
    dataSet?: Record<string, string>;
    href?: string;
    rotulo?: string;
  };
  return ({ children, dataSet = {}, href, rotulo }: Props) =>
    createElement(
      href ? "a" : "div",
      {
        href,
        ...Object.fromEntries(
          Object.entries(dataSet).map(([nome, valor]) => [
            `data-${nome}`,
            valor,
          ]),
        ),
      },
      rotulo,
      children,
    );
});

vi.mock("expo-localization", () => ({
  getLocales: () => [{ languageTag: "pt-BR" }],
}));
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return tela.os;
    },
  },
  Pressable: html,
  ScrollView: html,
  View: html,
}));
vi.mock("expo-router", () => ({
  Link: html,
  useFocusEffect: () => {},
  useIsFocused: () => tela.emFoco,
  useRouter: () => ({}),
}));
vi.mock("../src/agenda/componentes", () => ({
  Botao: html,
  Cartao: html,
  Texto: html,
}));
vi.mock("../src/agenda/ui", () => ({ Paragrafo: html, Tela: html }));
vi.mock("../src/agenda/cores", () => ({ useCores: () => ({}) }));
vi.mock("../src/agenda/links", () => ({ abrirPagina: () => {} }));
vi.mock("../src/org/sessao", async (original) => ({
  ...(await original<typeof import("../src/org/sessao")>()),
  useSessao: () => tela.sessao,
}));

beforeEach(() => {
  vi.stubEnv("EXPO_PUBLIC_ORG", "rede");
  vi.stubEnv("EXPO_PUBLIC_SUPERFICIE", "app");
  vi.resetModules();
  Object.assign(tela, { emFoco: true, os: "web", sessao: { estado: "fora" } });
});
afterEach(() => {
  vi.unstubAllEnvs();
});

async function desenhar(rota: "index" | "minha-rede"): Promise<string> {
  const { default: Tela } =
    rota === "index"
      ? await import("../src/app-rede/(tabs)/index")
      : await import("../src/app-rede/(tabs)/minha-rede");
  return renderToStaticMarkup(createElement(Tela));
}
const ENTRAR = '<a href="/app/login" data-entrar="">';
const DENTRO = {
  estado: "dentro",
  nome: "Pessoa Teste",
  usuario: "pessoa",
  mapas: "https://mapas.test",
};

describe("Minha Rede", () => {
  it("sem sessão mostra o cartão de entrada do Início: Entrar e os próximos eventos", async () => {
    const pagina = await desenhar("minha-rede");
    expect(pagina.split(ENTRAR)).toHaveLength(2);
    expect(pagina).toContain("Uma conta para a rede toda");
    expect(pagina).toContain("data-agenda");
    expect(pagina).toContain("Próximos eventos");
    expect(pagina).not.toContain("data-nome");
    // O link de Participar é só do Início: os specs contam um único a[data-nav].
    expect(pagina).not.toContain("data-nav");
  });

  it("com sessão segue como era: o nome e o Mapas, sem Entrar nem agenda", async () => {
    tela.sessao = DENTRO;
    const pagina = await desenhar("minha-rede");
    expect(pagina).toContain('data-nome=""');
    expect(pagina).toContain("Pessoa Teste");
    expect(pagina).toContain('data-mapas="/painel/"');
    expect(pagina).not.toContain("data-entrar");
    expect(pagina).not.toContain("data-agenda");
  });

  it("enquanto a sessão carrega não mostra nenhum dos dois", async () => {
    tela.sessao = { estado: "carregando" };
    const pagina = await desenhar("minha-rede");
    expect(pagina).not.toMatch(/data-(entrar|nome|agenda)/);
  });
});

describe("abas montadas juntas", () => {
  it("na web, a aba fora de foco não põe Entrar na página", async () => {
    tela.emFoco = false;
    expect(await desenhar("index")).not.toContain("data-entrar");
    expect(await desenhar("minha-rede")).not.toMatch(/data-(entrar|agenda)/);
  });

  it("no aparelho o cartão não depende do foco", async () => {
    Object.assign(tela, { emFoco: false, os: "ios" });
    expect(await desenhar("minha-rede")).toContain('data-entrar=""');
  });
});

describe("Início", () => {
  it("sem sessão tem Entrar, a agenda e o link de Participar", async () => {
    const pagina = await desenhar("index");
    expect(pagina.split(ENTRAR)).toHaveLength(2);
    expect(pagina).toContain("data-agenda");
    expect(pagina).toContain('data-nav="participar"');
  });

  it("com sessão troca Entrar por Abrir Minha Rede", async () => {
    tela.sessao = DENTRO;
    const pagina = await desenhar("index");
    expect(pagina).not.toContain("data-entrar");
    expect(pagina).toContain("Abrir Minha Rede");
  });
});
