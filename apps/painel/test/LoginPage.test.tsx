import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { AdminContext } from "react-admin";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { OpcoesTurnstile } from "../src/auth/turnstile";
import { m } from "../src/mensagens";

const falso = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
}));

vi.mock("../src/supabaseClient", () => ({
  supabase: { auth: { signInWithOtp: falso.signInWithOtp } },
}));

import { LoginPage } from "../src/LoginPage";

const login = vi.fn().mockResolvedValue(undefined);

// Turnstile falso já "carregado": o painel não injeta o script e renderiza aqui.
let widget: OpcoesTurnstile | undefined;
const turnstile = {
  render: vi.fn((_elemento: HTMLElement, opcoes: OpcoesTurnstile) => {
    widget = opcoes;
    return "widget-1";
  }),
  reset: vi.fn(),
  remove: vi.fn(),
};

/** A Cloudflare libera o widget com este token. */
const liberar = async (token: string) => {
  await waitFor(() => expect(widget).toBeDefined());
  act(() => widget?.callback?.(token));
};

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

const botaoEnviar = () =>
  screen.getByText(m.login.enviar).closest("button") as HTMLButtonElement;

beforeEach(() => {
  falso.signInWithOtp.mockReset().mockResolvedValue({ error: null });
  login.mockClear();
  widget = undefined;
  turnstile.render.mockClear();
  turnstile.reset.mockClear();
  turnstile.remove.mockClear();
  window.turnstile = turnstile;
});
afterEach(cleanup);

it("entra com telefone e código, sem criar conta", async () => {
  abrir();
  await liberar("token-1");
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
    options: { shouldCreateUser: false, captchaToken: "token-1" },
  });
  // O confirmar (verifyOtp) não gasta captcha: só o pedido renovou o widget.
  expect(turnstile.reset).toHaveBeenCalledExactlyOnceWith("widget-1");
});

it("só pede o código depois que o Turnstile libera", async () => {
  abrir();
  fireEvent.change(screen.getByLabelText(m.login.telefone), {
    target: { value: "(85) 90000-0001" },
  });
  await waitFor(() => expect(turnstile.render).toHaveBeenCalledOnce());
  expect(turnstile.render.mock.calls[0]?.[1]).toMatchObject({
    sitekey: "1x00000000000000000000AA",
  });
  expect(botaoEnviar().disabled).toBe(true);
  await liberar("token-1");
  expect(botaoEnviar().disabled).toBe(false);
  act(() => widget?.["expired-callback"]?.());
  expect(botaoEnviar().disabled).toBe(true);
});

it("reenviar usa um token novo, e cada pedido renova o widget", async () => {
  abrir();
  await liberar("token-1");
  pedirCodigo("85900000001");
  const reenviar = (await screen.findByText(m.login.reenviar)).closest(
    "button",
  ) as HTMLButtonElement;
  await waitFor(() => expect(turnstile.reset).toHaveBeenCalledOnce());
  // Token gasto: até a Cloudflare liberar outro, não dá para reenviar.
  expect(reenviar.disabled).toBe(true);
  await liberar("token-2");
  fireEvent.click(reenviar);
  await waitFor(() => expect(turnstile.reset).toHaveBeenCalledTimes(2));
  expect(falso.signInWithOtp.mock.calls.map(([p]) => p.options)).toEqual([
    { shouldCreateUser: false, captchaToken: "token-1" },
    { shouldCreateUser: false, captchaToken: "token-2" },
  ]);
});

it("se o Turnstile falha, avisa e não pede o código", async () => {
  abrir();
  await waitFor(() => expect(widget).toBeDefined());
  act(() => widget?.["error-callback"]?.("110200"));
  expect(screen.getByText(m.login.captchaFalhou)).toBeTruthy();
  fireEvent.change(screen.getByLabelText(m.login.telefone), {
    target: { value: "85900000001" },
  });
  expect(botaoEnviar().disabled).toBe(true);
  expect(falso.signInWithOtp).not.toHaveBeenCalled();
});

it("telefone inválido não chega ao Auth", async () => {
  abrir();
  await liberar("token-1");
  pedirCodigo("3200-0001");
  expect(screen.getByText(m.login.telefoneInvalido)).toBeTruthy();
  expect(falso.signInWithOtp).not.toHaveBeenCalled();
});

it("se o envio falha, continua no telefone", async () => {
  falso.signInWithOtp.mockResolvedValue({
    error: { status: 422, code: "otp_disabled" },
  });
  abrir();
  await liberar("token-1");
  pedirCodigo("85900000003");
  // Erro também gasta o token: o widget é renovado e o botão espera o próximo.
  await waitFor(() =>
    expect(turnstile.reset).toHaveBeenCalledExactlyOnceWith("widget-1"),
  );
  expect(botaoEnviar().disabled).toBe(true);
  await liberar("token-2");
  expect(botaoEnviar().disabled).toBe(false);
  expect(falso.signInWithOtp).toHaveBeenCalledOnce();
  expect(screen.queryByLabelText(m.login.codigo)).toBeNull();
});

it("no limite de envio, deixa usar o código já recebido", async () => {
  falso.signInWithOtp.mockResolvedValue({ error: { status: 429 } });
  abrir();
  await liberar("token-1");
  pedirCodigo("85900000001");
  expect(await screen.findByLabelText(m.login.codigo)).toBeTruthy();
});

it("não oferece mais o login pelo Dex", () => {
  abrir();
  expect(screen.getAllByRole("button")).toHaveLength(1);
});
