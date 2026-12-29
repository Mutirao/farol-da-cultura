import { describe, expect, it, vi } from "vitest";
import { adminViaApi } from "../provisionar-curador.ts";

const CHAVE_SINTETICA = "teste-sem-credencial-real";

describe("Admin API restrita ao Supabase local", () => {
  it.each([
    "https://remoto.invalid",
    "http://localhost.remoto.invalid",
    "http://127.0.0.1@remoto.invalid",
    "ftp://127.0.0.1",
  ])("recusa %s antes de qualquer requisição", (base) => {
    const buscar = vi.fn<typeof fetch>();
    expect(() => adminViaApi(base, CHAVE_SINTETICA, buscar)).toThrow(
      "auth_nao_local",
    );
    expect(buscar).not.toHaveBeenCalled();
  });

  it.each([
    "http://127.0.0.1:54321",
    "http://localhost:54321",
    "http://[::1]:54321",
  ])("só lista contas em %s, sem seguir redirects", async (base) => {
    const buscar = vi.fn<typeof fetch>();
    buscar.mockResolvedValueOnce(
      Response.json({
        users: [
          { id: "por-telefone", phone: "5585900000001", email: "" },
          {
            id: "por-email",
            phone: "",
            phone_confirmed_at: "2026-12-29T00:00:00Z",
            email: "Pessoa@Teste.local",
            email_confirmed_at: "2026-12-29T00:00:00Z",
          },
          { id: "outra", phone: "5585900000009", email: "outra@teste.local" },
        ],
      }),
    );
    const admin = adminViaApi(base, CHAVE_SINTETICA, buscar);
    expect(
      await admin.buscarContas({
        telefone: "+5585900000001",
        email: "pessoa@teste.local",
      }),
    ).toEqual([
      {
        id: "por-telefone",
        telefone: "+5585900000001",
        telefoneConfirmado: false,
        email: null,
        emailConfirmado: false,
      },
      {
        id: "por-email",
        telefone: null,
        telefoneConfirmado: false,
        email: "pessoa@teste.local",
        emailConfirmado: true,
      },
    ]);
    expect(buscar).toHaveBeenCalledExactlyOnceWith(
      `${base}/auth/v1/admin/users?page=1&per_page=1000`,
      expect.objectContaining({ redirect: "error" }),
    );
    expect(buscar.mock.calls[0]?.[1]?.method).toBeUndefined();
  });
});
