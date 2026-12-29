import {
  Alert,
  Button,
  Card,
  CardContent,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useLogin, useNotify } from "react-admin";
import { normalizarTelefone, pedirCodigo } from "./auth/telefone";
import { useTurnstile } from "./auth/turnstile";
import { m } from "./mensagens";
import { supabase } from "./supabaseClient";

// O curador entra com a conta da Rede: informa o telefone, recebe o código por
// SMS e só depois de um clique explícito o painel chama verifyOtp (via
// authProvider.login, pelo useLogin do react-admin). Quem não tem conta não
// ganha uma aqui. Cada pedido de código leva um token novo do Turnstile (o Auth
// exige; o verifyOtp não). Ver README (seção "Como logar localmente").
export function LoginPage() {
  const login = useLogin();
  const notify = useNotify();
  const [digitado, setDigitado] = useState("");
  const [invalido, setInvalido] = useState(false);
  // Preenchido depois do pedido de código; é o que muda a tela de etapa.
  const [telefone, setTelefone] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [enviando, setEnviando] = useState(false);
  const captcha = useTurnstile();

  if (!supabase) return null;

  const solicitarCodigo = async () => {
    const normalizado = normalizarTelefone(digitado);
    setInvalido(!normalizado);
    if (!supabase || !normalizado || !captcha.token) return;
    setEnviando(true);
    try {
      await pedirCodigo(supabase, normalizado, captcha.token);
      notify(m.login.solicitado, { type: "info" });
      setTelefone(normalizado);
    } catch (erro) {
      // No 429 a pessoa pode já ter um código válido: deixa digitar. Nos outros
      // erros nada foi enviado, e a mensagem não diz se a conta existe.
      const limitado = (erro as { status?: number })?.status === 429;
      if (limitado) setTelefone(normalizado);
      notify(limitado ? m.login.rateLimite : m.login.falhaEnvio, {
        type: "warning",
      });
    } finally {
      // O token já foi gasto, com sucesso ou não: o próximo pedido precisa de outro.
      captcha.renovar();
      setEnviando(false);
    }
  };

  const confirmarCodigo = async () => {
    setEnviando(true);
    try {
      await login({ telefone, token: token.trim() });
    } catch {
      notify(m.login.invalido, { type: "error" });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main
      style={{ display: "flex", justifyContent: "center", marginTop: "10vh" }}
    >
      <Card sx={{ maxWidth: 420, width: "100%" }}>
        <CardContent>
          <Stack spacing={2}>
            <Typography variant="h5">{m.login.titulo}</Typography>
            <Typography variant="body2">{m.login.instrucoes}</Typography>
            <TextField
              label={m.login.telefone}
              type="tel"
              autoComplete="tel"
              placeholder={m.login.telefoneExemplo}
              value={digitado}
              onChange={(evento) => {
                setDigitado(evento.target.value);
                setInvalido(false);
              }}
              error={invalido}
              helperText={invalido ? m.login.telefoneInvalido : undefined}
              disabled={telefone !== null}
              autoFocus
            />
            <div ref={captcha.caixa} />
            {captcha.falhou && (
              <Alert severity="warning">{m.login.captchaFalhou}</Alert>
            )}
            {telefone === null ? (
              <Button
                variant="contained"
                disabled={!digitado || enviando || !captcha.token}
                onClick={solicitarCodigo}
              >
                {m.login.enviar}
              </Button>
            ) : (
              <>
                <TextField
                  label={m.login.codigo}
                  value={token}
                  autoComplete="one-time-code"
                  slotProps={{ htmlInput: { inputMode: "numeric" } }}
                  onChange={(evento) => setToken(evento.target.value)}
                  autoFocus
                />
                <Button
                  variant="contained"
                  disabled={!token || enviando}
                  onClick={confirmarCodigo}
                >
                  {m.login.confirmar}
                </Button>
                <Button
                  variant="text"
                  disabled={enviando || !captcha.token}
                  onClick={solicitarCodigo}
                >
                  {m.login.reenviar}
                </Button>
                <Button
                  variant="text"
                  disabled={enviando}
                  onClick={() => {
                    setTelefone(null);
                    setToken("");
                  }}
                >
                  {m.login.outroTelefone}
                </Button>
              </>
            )}
          </Stack>
        </CardContent>
      </Card>
    </main>
  );
}
