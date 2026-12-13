import { describe, expect, it } from "vitest";
import { procedenciaDe } from "../src/procedencia.ts";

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

  it("instância sem regra e nome inesperado de instância não recebem procedência", () => {
    for (const instancia of ["mapas-tec-br", "outra", "constructor", ""]) {
      expect(procedenciaDe(instancia, { owner: 24944 })).toBeNull();
    }
  });
});
