import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  combinarPaginas,
  interpretarPaginaListagem,
} from "../src/sympla-descoberta.ts";

// Páginas de listagem sintéticas, sem relação com HTML real capturado da
// fonte (o plano de crawlers proíbe versionar resposta bruta da origem).
function fixture(nome: string): string {
  return readFileSync(join(import.meta.dirname, `fixtures/${nome}`), "utf-8");
}

const pagina1 = fixture("sympla-listagem-pagina1.html");
const pagina2 = fixture("sympla-listagem-pagina2.html");
const paginaRepetida = fixture("sympla-listagem-repetida.html");

describe("interpretarPaginaListagem", () => {
  it("separa candidatos Sympla de âncoras fora do namespace (Bileto)", () => {
    const resultado = interpretarPaginaListagem(pagina1);
    expect(resultado.candidatosSympla).toEqual([
      "https://www.sympla.com.br/evento/evento-um/9000001",
      "https://www.sympla.com.br/evento/evento-dois/9000002",
    ]);
    expect(resultado.foraDoNamespace).toBe(1);
    expect(resultado.proximaPaginaUrl).toBe(
      "https://www.sympla.com.br/eventos/fortaleza-ce?page=2",
    );
  });

  it("ignora âncoras de navegação sem forma de link de detalhe", () => {
    const resultado = interpretarPaginaListagem(pagina1);
    // "Início", "Shows" e o próprio link `rel=next` não contam em nenhum
    // dos dois totais: não têm forma de link de detalhe.
    expect(resultado.candidatosSympla.length + resultado.foraDoNamespace).toBe(
      3,
    );
  });

  it("reconhece ausência de próxima página", () => {
    const resultado = interpretarPaginaListagem(pagina2);
    expect(resultado.proximaPaginaUrl).toBeNull();
  });

  it("deduplica âncoras repetidas na mesma página", () => {
    const resultado = interpretarPaginaListagem(`${pagina1}${pagina1}`);
    expect(resultado.candidatosSympla).toHaveLength(2);
  });

  it("ignora rel=next de outro host ou protocolo e aceita rel multi-token do Sympla", () => {
    const externo = interpretarPaginaListagem(
      '<a rel="next" href="https://evil.example/eventos?page=2">Próx</a>',
    );
    expect(externo.proximaPaginaUrl).toBeNull();

    const httpSimples = interpretarPaginaListagem(
      '<a rel="next" href="http://www.sympla.com.br/eventos?page=2">Próx</a>',
    );
    expect(httpSimples.proximaPaginaUrl).toBeNull();

    const multiToken = interpretarPaginaListagem(
      '<a rel="noopener next" href="/eventos/fortaleza-ce?page=3">Próx</a>',
    );
    expect(multiToken.proximaPaginaUrl).toBe(
      "https://www.sympla.com.br/eventos/fortaleza-ce?page=3",
    );
  });
});

describe("combinarPaginas", () => {
  it("SSR Bileto + dados Sympla → contagens separadas, fim explícito", () => {
    const relatorio = combinarPaginas(
      [pagina1, pagina2].map(interpretarPaginaListagem),
      20,
    );
    expect(relatorio.candidatos).toEqual([
      "https://www.sympla.com.br/evento/evento-um/9000001",
      "https://www.sympla.com.br/evento/evento-dois/9000002",
      "https://www.sympla.com.br/evento/evento-tres/9000003",
    ]);
    expect(relatorio.foraDoNamespace).toBe(2);
    expect(relatorio.termino).toBe("fim_explicito");
    expect(relatorio.cobertaCompleta).toBe(true);
    expect(relatorio.paginasProcessadas).toBe(2);
  });

  it("página repetida → sem cobertura completa", () => {
    const relatorio = combinarPaginas(
      [pagina1, paginaRepetida].map(interpretarPaginaListagem),
      20,
    );
    expect(relatorio.termino).toBe("pagina_repetida");
    expect(relatorio.cobertaCompleta).toBe(false);
    // Nenhum candidato novo veio da página repetida.
    expect(relatorio.candidatos).toHaveLength(2);
  });

  it("limite de páginas interrompe sem declarar cobertura completa", () => {
    const relatorio = combinarPaginas(
      [pagina1, pagina1].map(interpretarPaginaListagem),
      1,
    );
    expect(relatorio.termino).toBe("limite_atingido");
    expect(relatorio.cobertaCompleta).toBe(false);
    expect(relatorio.paginasProcessadas).toBe(1);
  });

  it("sem páginas, sem cobertura completa", () => {
    const relatorio = combinarPaginas([], 10);
    expect(relatorio.cobertaCompleta).toBe(false);
    expect(relatorio.paginasProcessadas).toBe(0);
    expect(relatorio.candidatos).toEqual([]);
  });
});
