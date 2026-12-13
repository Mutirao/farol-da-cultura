import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CarnavalConteudo,
  gerarCsvBoletimCarnaval,
  type OperacoesCarnaval,
  type ResumoCarnaval,
} from "../src/carnaval/CarnavalPage";

afterEach(cleanup);

const RESUMO: ResumoCarnaval = {
  periodo_dias: 7,
  uso_por_tipo: { qr: 12, convite: 5, rota: 8 },
  uso_por_polo: [{ polo: "Benfica", total: 25, qr: 12, convite: 5, rota: 8 }],
  uso_por_hora: [{ hora: 19, total: 25 }],
  buscas_sem_resultado: [{ termo: "maracatu nação", total: 4 }],
  avaliacoes: {
    total: 3,
    media: 4.33,
    por_tema: [{ tema: "acesso_transporte", total: 2 }],
  },
  avisos_ativos: 1,
};

function criarOperacoes(
  sobrepor: Partial<OperacoesCarnaval> = {},
): OperacoesCarnaval {
  return {
    carregar: vi.fn().mockResolvedValue({
      resumo: RESUMO,
      avisos: [
        {
          id: 10,
          tipo: "transporte",
          polo: "Benfica",
          titulo: "Reforço de ônibus",
          mensagem: "Último ônibus às 02h.",
          publicado_em: "2027-02-10T20:00:00Z",
        },
      ],
    }),
    publicarAviso: vi.fn().mockResolvedValue(undefined),
    encerrarAviso: vi.fn().mockResolvedValue(undefined),
    ...sobrepor,
  };
}

describe("CarnavalPage", () => {
  it("exibe indicadores agregados, uso por polo, buscas sem resultado e avisos ativos", async () => {
    const ops = criarOperacoes();
    render(<CarnavalConteudo operacoes={ops} />);
    expect(await screen.findByText("QR codes lidos: 12")).toBeTruthy();
    expect(screen.getByText("Convites abertos: 5")).toBeTruthy();
    expect(screen.getByText("Rotas consultadas: 8")).toBeTruthy();
    expect(screen.getByText("Avaliações: 3 (média 4.33)")).toBeTruthy();
    expect(screen.getByText("Benfica")).toBeTruthy();
    expect(screen.getByText("maracatu nação")).toBeTruthy();
    expect(screen.getByText(/Reforço de ônibus/)).toBeTruthy();
  });

  it("publica e encerra avisos públicos pelo painel", async () => {
    const ops = criarOperacoes();
    render(<CarnavalConteudo operacoes={ops} />);
    await screen.findByText("QR codes lidos: 12");

    fireEvent.change(screen.getByLabelText("Título do aviso"), {
      target: { value: "Palco alterado" },
    });
    fireEvent.change(screen.getByLabelText("Mensagem"), {
      target: { value: "Início passa para 20h." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Publicar aviso" }));
    expect(
      await screen.findByText("Aviso publicado na área de avisos do app."),
    ).toBeTruthy();
    expect(ops.publicarAviso).toHaveBeenCalledWith({
      tipo: "geral",
      polo: "",
      titulo: "Palco alterado",
      mensagem: "Início passa para 20h.",
    });

    fireEvent.click(screen.getByRole("button", { name: "Encerrar" }));
    // O encerramento exige confirmação: o aviso é público e sai do app na hora.
    fireEvent.click(
      await screen.findByRole("button", { name: "Encerrar aviso" }),
    );
    expect(await screen.findByText("Aviso encerrado.")).toBeTruthy();
    expect(ops.encerrarAviso).toHaveBeenCalledWith(10);
  });

  it("gerarCsvBoletimCarnaval protege células contra fórmula e inclui BOM/CRLF", () => {
    const csv = gerarCsvBoletimCarnaval({
      ...RESUMO,
      buscas_sem_resultado: [{ termo: "=cmd;1", total: 2 }],
    });
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain("\r\n");
    expect(csv).toContain('"\'=cmd;1"');
    expect(csv).toContain("polo;Benfica;25;qr=12,convite=5,rota=8");
  });
});
