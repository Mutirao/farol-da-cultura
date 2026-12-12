import { describe, expect, it } from "vitest";
import {
  type LinhaCoberturaRpc,
  lerResumosCobertura,
} from "../src/cobertura/resumo";

function linha(sobrepor: Partial<LinhaCoberturaRpc>): LinhaCoberturaRpc {
  return {
    slug: "sympla",
    nome: "Sympla",
    running: 0,
    succeeded: 1,
    partial: 0,
    failed: 0,
    skipped: 0,
    ultima_execucao: "2026-11-20T10:00:00+00:00",
    ultimo_erro_em: null,
    ultimo_erro_detalhe: null,
    ...sobrepor,
  };
}

describe("lerResumosCobertura", () => {
  it("converte contagens numéricas e preserva o último erro", () => {
    const resumos = lerResumosCobertura([
      linha({
        succeeded: "2",
        failed: 1,
        ultimo_erro_em: "2026-11-19T10:00:00+00:00",
        ultimo_erro_detalhe: { mensagem: "403" },
      }),
    ]);
    expect(resumos).toHaveLength(1);
    expect(resumos[0]?.porStatus).toEqual({
      running: 0,
      succeeded: 2,
      partial: 0,
      failed: 1,
      skipped: 0,
    });
    expect(resumos[0]?.ultimoErro).toEqual({
      em: "2026-11-19T10:00:00+00:00",
      detalhe: { mensagem: "403" },
    });
  });

  it("omite ultimoErro quando o detalhe é nulo", () => {
    const resumos = lerResumosCobertura([
      linha({
        ultimo_erro_em: "2026-11-19T10:00:00+00:00",
        ultimo_erro_detalhe: null,
      }),
    ]);
    expect(resumos[0]?.ultimoErro).toBeNull();
  });

  it("ordena numericamente por instante, inclusive com frações de segundo e fusos diferentes", () => {
    const resumos = lerResumosCobertura([
      linha({ slug: "inteiro", ultima_execucao: "2026-11-20T10:00:00+00:00" }),
      linha({ slug: "fracao", ultima_execucao: "2026-11-20T10:00:00.5+00:00" }),
      linha({
        slug: "fortaleza",
        ultima_execucao: "2026-11-20T09:00:00-03:00",
      }),
    ]);
    expect(resumos.map((r) => r.slug)).toEqual([
      "fortaleza",
      "fracao",
      "inteiro",
    ]);
  });

  it("mantém grupo 'Sem fonte' quando slug é nulo", () => {
    const resumos = lerResumosCobertura([linha({ slug: null, nome: "" })]);
    expect(resumos[0]).toMatchObject({ slug: null, nome: "Sem fonte" });
  });
});
