import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { AdminContext } from "react-admin";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { m } from "../src/mensagens";

const falso = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
}));

vi.mock("../src/supabaseClient", () => ({
  supabase: { auth: { signInWithOtp: falso.signInWithOtp } },
}));

import { LoginPage } from "../src/LoginPage";

const login = vi.fn().mockResolvedValue(undefined);

const abrir = () =>
  render(
    <AdminContext
      authProvider={{
        login,
        logout: async () => {},
        checkAuth: async () => {},
        checkError: async () => {},
        getPermissions: async () => undefined,
      }}
    >
      <LoginPage />
    </AdminContext>,
  );

const pedirCodigo = (telefone: string) => {
  fireEvent.change(screen.getByLabelText(m.login.telefone), {
    target: { value: telefone },
  });
  fireEvent.click(screen.getByText(m.login.enviar));
};

beforeEach(() => {
  falso.signInWithOtp.mockReset().mockResolvedValue({ error: null });
  login.mockClear();
});
afterEach(cleanup);

it("entra com telefone e código, sem criar conta", async () => {
  abrir();
  pedirCodigo("(85) 90000-0001");
  fireEvent.change(await screen.findByLabelText(m.login.codigo), {
    target: { value: " 123456 " },
  });
  fireEvent.click(screen.getByText(m.login.confirmar));
  await waitFor(() =>
    expect(login).toHaveBeenCalledWith({
      telefone: "+5585900000001",
      token: "123456",
    }),
  );
  expect(falso.signInWithOtp).toHaveBeenCalledExactlyOnceWith({
    phone: "+5585900000001",
    options: { shouldCreateUser: false },
  });
});

it("telefone inválido não chega ao Auth", () => {
  abrir();
  pedirCodigo("3200-0001");
  expect(screen.getByText(m.login.telefoneInvalido)).toBeTruthy();
  expect(falso.signInWithOtp).not.toHaveBeenCalled();
});

it("se o envio falha, continua no telefone", async () => {
  falso.signInWithOtp.mockResolvedValue({
    error: { status: 422, code: "otp_disabled" },
  });
  abrir();
  pedirCodigo("85900000003");
  await waitFor(() =>
    expect(
      (screen.getByText(m.login.enviar) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  expect(falso.signInWithOtp).toHaveBeenCalledOnce();
  expect(screen.queryByLabelText(m.login.codigo)).toBeNull();
});

it("no limite de envio, deixa usar o código já recebido", async () => {
  falso.signInWithOtp.mockResolvedValue({ error: { status: 429 } });
  abrir();
  pedirCodigo("85900000001");
  expect(await screen.findByLabelText(m.login.codigo)).toBeTruthy();
});

it("não oferece mais o login pelo Dex", () => {
  abrir();
  expect(screen.getAllByRole("button")).toHaveLength(1);
});
