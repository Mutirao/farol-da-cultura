import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CoberturaConteudo } from "../src/cobertura/CoberturaPage";
import type { LinhaCoberturaRpc } from "../src/cobertura/resumo";

afterEach(cleanup);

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

it("mostra as contagens por status e a última execução de cada fonte", async () => {
  const buscar = vi.fn().mockResolvedValue([
    linha({
      succeeded: 1,
      failed: 1,
      ultimo_erro_em: "2026-11-19T10:00:00+00:00",
      ultimo_erro_detalhe: { mensagem: "403" },
    }),
    linha({
      slug: "outgo",
      nome: "Outgo",
      succeeded: 0,
      partial: 1,
    }),
  ]);
  render(<CoberturaConteudo buscar={buscar} />);
  expect(await screen.findByRole("heading", { name: "Sympla" })).toBeTruthy();
  expect(screen.getByText("Sucesso: 1")).toBeTruthy();
  expect(screen.getByText("Falha: 1")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Outgo" })).toBeTruthy();
  expect(screen.getByText("Parcial: 1")).toBeTruthy();
  expect(screen.getByText(/Último erro/)).toBeTruthy();
  expect(screen.getByText(/403/)).toBeTruthy();
});

it("agrupa execuções sem fonte sob 'Sem fonte'", async () => {
  const buscar = vi
    .fn()
    .mockResolvedValue([linha({ slug: null, nome: "Sem fonte" })]);
  render(<CoberturaConteudo buscar={buscar} />);
  expect(
    await screen.findByRole("heading", { name: "Sem fonte" }),
  ).toBeTruthy();
});

it("mostra mensagem vazia quando não há execuções", async () => {
  const buscar = vi.fn().mockResolvedValue([]);
  render(<CoberturaConteudo buscar={buscar} />);
  expect(
    await screen.findByText("Nenhuma execução registrada ainda."),
  ).toBeTruthy();
});

it("permite tentar de novo quando a busca falha", async () => {
  const buscar = vi
    .fn()
    .mockRejectedValueOnce(new Error("falhou"))
    .mockResolvedValueOnce([linha({})]);
  render(<CoberturaConteudo buscar={buscar} />);
  expect(
    await screen.findByText("Não foi possível carregar as execuções agora."),
  ).toBeTruthy();
  screen.getByRole("button", { name: "Tentar novamente" }).click();
  expect(await screen.findByRole("heading", { name: "Sympla" })).toBeTruthy();
  expect(buscar).toHaveBeenCalledTimes(2);
});
