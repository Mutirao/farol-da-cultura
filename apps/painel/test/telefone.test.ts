import { expect, it } from "vitest";
import { normalizarTelefone } from "../src/auth/telefone";

it.each([
  "(85) 90000-0001",
  "85 90000 0001",
  "085900000001",
  "5585900000001",
  "+55 (85) 90000-0001",
])("normaliza %s para E.164", (digitado) => {
  expect(normalizarTelefone(digitado)).toBe("+5585900000001");
});

it("não confunde o DDD 55 com o código do país", () => {
  expect(normalizarTelefone("(55) 99999-0001")).toBe("+5555999990001");
  expect(normalizarTelefone("+55 55 99999-0001")).toBe("+5555999990001");
});

it.each([
  "",
  "90000-0001", // sem DDD
  "(85) 3200-0001", // fixo
  "(80) 90000-0001", // DDD com zero
  "+1 415 212 7777", // outro país
  "859000000012",
  "curador@teste.local",
])("recusa %s", (digitado) => {
  expect(normalizarTelefone(digitado)).toBeNull();
});
