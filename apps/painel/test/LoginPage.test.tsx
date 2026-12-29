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
  ligada: true,
  signInWithOAuth: vi.fn(),
  signInWithOtp: vi.fn(),
}));

vi.mock("../src/supabaseClient", () => ({
  get contaRedeConfigurada() {
    return falso.ligada;
  },
  supabase: {
    auth: {
      signInWithOAuth: falso.signInWithOAuth,
      signInWithOtp: falso.signInWithOtp,
    },
  },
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

beforeEach(() => {
  falso.ligada = true;
  falso.signInWithOAuth
    .mockReset()
    .mockResolvedValue({ data: { url: "https://auth.teste" }, error: null });
  falso.signInWithOtp.mockReset().mockResolvedValue({ error: null });
  login.mockClear();
  history.replaceState(null, "", "/");
});
afterEach(cleanup);

it("sem a variável, não mostra o botão da Conta da Rede", () => {
  falso.ligada = false;
  history.replaceState(null, "", "/?error=server_error");
  abrir();
  expect(screen.queryByText(m.login.contaRede)).toBeNull();
  expect(screen.queryByText(m.login.contaRedeFalhou)).toBeNull();
  expect(screen.getByText(m.login.enviar)).toBeTruthy();
});

it("com a variável, o botão abre o provedor da Conta da Rede", async () => {
  abrir();
  fireEvent.click(screen.getByText(m.login.contaRede));
  await waitFor(() =>
    expect(falso.signInWithOAuth).toHaveBeenCalledWith({
      provider: "custom:conta-rede",
      options: {
        redirectTo: `${location.origin}/`,
        skipBrowserRedirect: false,
      },
    }),
  );
  expect(screen.queryByText(m.login.contaRedeFalhou)).toBeNull();
});

it("explica a recusa que volta na URL e limpa o endereço", () => {
  history.replaceState(null, "", "/?error=server_error#/login");
  abrir();
  expect(screen.getByText(m.login.contaRedeFalhou)).toBeTruthy();
  expect(location.search).toBe("");
  expect(location.hash).toBe("#/login");
});

it("o login por código segue igual com a Conta da Rede ligada", async () => {
  abrir();
  fireEvent.change(screen.getByLabelText(m.login.email), {
    target: { value: "curador@teste.local" },
  });
  fireEvent.click(screen.getByText(m.login.enviar));
  fireEvent.change(await screen.findByLabelText(m.login.codigo), {
    target: { value: "123456" },
  });
  fireEvent.click(screen.getByText(m.login.confirmar));
  await waitFor(() =>
    expect(login).toHaveBeenCalledWith({
      email: "curador@teste.local",
      token: "123456",
    }),
  );
  expect(falso.signInWithOtp).toHaveBeenCalledWith({
    email: "curador@teste.local",
    options: { shouldCreateUser: false },
  });
  expect(falso.signInWithOAuth).not.toHaveBeenCalled();
});
