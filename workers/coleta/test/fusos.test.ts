import { describe, expect, it } from "vitest";
import { fusoDaUF } from "../src/fusos.ts";

describe("fusoDaUF", () => {
  it.each([
    ["CE", "America/Fortaleza"],
    ["sc", "America/Sao_Paulo"],
    [" AM ", "America/Manaus"],
    ["AC", "America/Rio_Branco"],
    ["MT", "America/Cuiaba"],
  ])("lê %j como %s", (uf, fuso) => {
    expect(fusoDaUF(uf)).toBe(fuso);
  });

  it.each([null, undefined, "", "XX", "Ceará", "constructor"])(
    "não inventa fuso para %j",
    (uf) => {
      expect(fusoDaUF(uf)).toBeNull();
    },
  );

  it("todo fuso da tabela existe no Temporal", () => {
    for (const uf of "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(
      " ",
    )) {
      const fuso = fusoDaUF(uf);
      expect(fuso).not.toBeNull();
      expect(() =>
        Temporal.PlainDateTime.from("2030-01-10T10:00").toZonedDateTime(
          fuso as string,
        ),
      ).not.toThrow();
    }
  });
});
