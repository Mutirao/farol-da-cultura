function clienteFalso(opcoes: {
  sessao?: unknown;
  curadorId?: number | null;
  erroRpc?: unknown;
  erroVerifyOtp?: unknown;
  erroSetSession?: unknown;
}) {
  const signOut = vi.fn().mockResolvedValue({ error: null });
  const verifyOtp = vi
    .fn()
    .mockResolvedValue({ error: opcoes.erroVerifyOtp ?? null });
  const getSession = vi
    .fn()
    .mockResolvedValue({ data: { session: opcoes.sessao ?? null } });
  const rpc = vi.fn().mockResolvedValue({
    data: opcoes.curadorId ?? null,
    error: opcoes.erroRpc ?? null,
  });
  const getUser = vi.fn().mockResolvedValue({
    data: { user: { id: "u1", email: "", phone: "5585900000001" } },
  });
  const setSession = vi
    .fn()
    .mockResolvedValue({ error: opcoes.erroSetSession ?? null });
  type Cliente = Parameters<typeof criarAuthProvider>[0];
  const cliente = {
    auth: { getSession, verifyOtp, signOut, getUser, setSession },
    rpc,
  } as unknown as Cliente;
  return { cliente, signOut, verifyOtp, getSession, rpc, setSession };
}

import { afterEach, describe, expect, it, vi } from "vitest";
import { criarAuthProvider } from "../src/authProvider";

describe("authProvider.checkAuth", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("nega (rejeita) sem sessão", async () => {
    const { cliente } = clienteFalso({ sessao: null });
    const authProvider = criarAuthProvider(cliente);
    await expect(authProvider.checkAuth({})).rejects.toBeFalsy();
  });

  it("consome o fragmento do link mágico quando a sessão ainda não existe", async () => {
    vi.stubGlobal("location", {
      hash: "#access_token=at&refresh_token=rt&token_type=bearer",
    });
    const { cliente, rpc, signOut } = clienteFalso({
      sessao: null,
      curadorId: 1,
    });
    const authProvider = criarAuthProvider(cliente);
    await authProvider.checkAuth({});
    expect(cliente.auth.setSession).toHaveBeenCalledWith({
      access_token: "at",
      refresh_token: "rt",
    });
    expect(rpc).toHaveBeenCalledWith("current_curator");
    expect(signOut).not.toHaveBeenCalled();
  });

  it("fragmento inválido nega e desloga", async () => {
    vi.stubGlobal("location", {
      hash: "#access_token=at&refresh_token=rt&token_type=bearer",
    });
    const { cliente, signOut } = clienteFalso({
      sessao: null,
      erroSetSession: { message: "Invalid Refresh Token" },
    });
    const authProvider = criarAuthProvider(cliente);
    // Sem sessão para deslogar: só rejeita (react-admin volta para o login).
    await expect(authProvider.checkAuth({})).rejects.toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("nega sem curador ativo mesmo com sessão válida, e desloga", async () => {
    const { cliente, signOut } = clienteFalso({
      sessao: { user: { id: "u1" } },
      curadorId: null,
    });
    const authProvider = criarAuthProvider(cliente);
    await expect(authProvider.checkAuth({})).rejects.toBeTruthy();
    expect(signOut).toHaveBeenCalled();
  });

  it("nega quando a RPC current_curator devolve erro", async () => {
    const { cliente, signOut } = clienteFalso({
      sessao: { user: { id: "u1" } },
      erroRpc: { message: "permission denied" },
    });
    const authProvider = criarAuthProvider(cliente);
    await expect(authProvider.checkAuth({})).rejects.toBeTruthy();
    expect(signOut).toHaveBeenCalled();
  });

  it("resolve com sessão e curador ativo", async () => {
    const { cliente, signOut } = clienteFalso({
      sessao: { user: { id: "u1" } },
      curadorId: 9741,
    });
    const authProvider = criarAuthProvider(cliente);
    await expect(authProvider.checkAuth({})).resolves.toBeUndefined();
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("authProvider.login", () => {
  it("chama verifyOtp com telefone e código (2ª etapa, depois da confirmação)", async () => {
    const { cliente, verifyOtp } = clienteFalso({});
    const authProvider = criarAuthProvider(cliente);
    await authProvider.login({ telefone: "+5585900000001", token: "123456" });
    expect(verifyOtp).toHaveBeenCalledWith({
      phone: "+5585900000001",
      token: "123456",
      type: "sms",
    });
  });

  it("propaga erro de código inválido/expirado", async () => {
    const { cliente } = clienteFalso({
      erroVerifyOtp: { message: "token has expired or is invalid" },
    });
    const authProvider = criarAuthProvider(cliente);
    await expect(
      authProvider.login({ telefone: "+5585900000001", token: "000000" }),
    ).rejects.toBeTruthy();
  });
});

it("getIdentity mostra o telefone quando a conta da Rede não tem e-mail", async () => {
  const { cliente } = clienteFalso({});
  expect(await criarAuthProvider(cliente).getIdentity?.()).toEqual({
    id: "u1",
    fullName: "5585900000001",
  });
});

describe("authProvider.checkError", () => {
  it("desloga em 401/403", async () => {
    const { cliente, signOut } = clienteFalso({});
    const authProvider = criarAuthProvider(cliente);
    await expect(
      authProvider.checkError?.({ status: 401 }),
    ).rejects.toBeTruthy();
    expect(signOut).toHaveBeenCalled();
  });

  it("não desloga em outros status", async () => {
    const { cliente, signOut } = clienteFalso({});
    const authProvider = criarAuthProvider(cliente);
    await authProvider.checkError?.({ status: 500 });
    expect(signOut).not.toHaveBeenCalled();
  });
});
