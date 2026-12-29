import { describe, expect, it } from "vitest";
import { destaqueDe, procedenciaDe } from "../src/procedencia.ts";

describe("procedenciaDe", () => {
  it.each([
    [24944, "secultfor", "Secult Fortaleza"],
    [162648, "cultura-ce", "Cultura.CE"],
    [171686, "agenda-farol", "Agenda Farol"],
  ])("no Ceará, o agente %i é %s", (owner, procedencia, procedencia_nome) => {
    expect(procedenciaDe("mapa-cultural-ce", { owner })).toEqual({
      procedencia,
      procedencia_nome,
    });
  });

  it("o subsite da Secult Fortaleza (77) também é Secult Fortaleza", () => {
    expect(
      procedenciaDe("mapa-cultural-ce", { owner: 1, subsite: { id: 77 } }),
    ).toMatchObject({ procedencia: "secultfor" });
  });

  it("subsite sem regra vira o nome dele; sem nome ou sem subsite, null", () => {
    expect(
      procedenciaDe("mapa-cultural-ce", {
        owner: 1,
        subsite: { id: 37, name: "  Aquiraz " },
      }),
    ).toEqual({ procedencia: "subsite-37", procedencia_nome: "Aquiraz" });
    expect(
      procedenciaDe("mapa-cultural-ce", { subsite: { id: 37, name: " " } }),
    ).toBeNull();
    expect(
      procedenciaDe("mapa-cultural-ce", { subsite: { id: 37 } }),
    ).toBeNull();
    expect(procedenciaDe("mapa-cultural-ce", { owner: 1 })).toBeNull();
    expect(procedenciaDe("mapa-cultural-ce", {})).toBeNull();
  });

  it("limita o nome do subsite ao que o banco aceita", () => {
    const nome = "x".repeat(200);
    const rotulo = procedenciaDe("mapa-cultural-ce", {
      subsite: { id: 5, name: nome },
    });
    expect(rotulo?.procedencia_nome).toHaveLength(80);
  });

  it("na Rede das Artes toda a instância é da Funarte, mesmo com dono individual", () => {
    for (const evento of [{}, { owner: 7 }, { owner: 24944 }]) {
      expect(procedenciaDe("rede-das-artes", evento)).toEqual({
        procedencia: "rede-das-artes",
        procedencia_nome: "Funarte · Rede das Artes",
      });
    }
  });

  it("no mapas.tec.br o subsite da Rede (2) é da Rede, qualquer que seja o dono", () => {
    for (const owner of [434, 237, undefined]) {
      expect(
        procedenciaDe("mapas-tec-br", { owner, subsite: { id: 2 } }),
      ).toEqual({
        procedencia: "rede-soberania-digital",
        procedencia_nome: "Rede pela Soberania Digital",
      });
    }
    // O id 2 só é da Rede no mapas.tec.br.
    expect(
      procedenciaDe("rede-das-artes", { subsite: { id: 2 } }),
    ).toMatchObject({ procedencia: "rede-das-artes" });
  });

  it("no mapas.tec.br o resto da instância é Mapas Tec BR, qualquer que seja o dono", () => {
    for (const evento of [
      {},
      { owner: 237 },
      { owner: 24944 },
      { owner: 434, subsite: null },
      { owner: 434, subsite: { id: 3, name: "Outro" } },
    ]) {
      expect(procedenciaDe("mapas-tec-br", evento)).toEqual({
        procedencia: "mapas-tec-br",
        procedencia_nome: "Mapas Tec BR",
      });
    }
  });

  it("instância sem regra e nome inesperado de instância não recebem procedência", () => {
    for (const instancia of ["outra", "constructor", ""]) {
      expect(procedenciaDe(instancia, { owner: 24944 })).toBeNull();
    }
  });
});

describe("destaqueDe", () => {
  it.each([
    ["Destaque Farol da Cultura", true],
    ["Destaque Cultura.CE", true],
    ["Farol da Cultura", false],
    ["", false],
  ])("no Ceará, o selo %j dá destaque = %j", (selo, esperado) => {
    expect(destaqueDe("mapa-cultural-ce", [selo])).toBe(esperado);
  });

  it("no mapas.tec.br o selo é o Farol Destaque", () => {
    expect(destaqueDe("mapas-tec-br", ["Farol Destaque"])).toBe(true);
    expect(destaqueDe("mapas-tec-br", ["Selo Mapas"])).toBe(false);
  });

  it("Rede das Artes não tem selo de destaque; instância sem regra também não", () => {
    for (const instancia of ["rede-das-artes", "outra"]) {
      expect(destaqueDe(instancia, ["Destaque Farol da Cultura"])).toBe(false);
    }
  });

  it("nomes vazios ou ausentes não dão destaque", () => {
    expect(destaqueDe("mapa-cultural-ce", [null, undefined, ""])).toBe(false);
    expect(destaqueDe("mapa-cultural-ce", [])).toBe(false);
  });
});
