import {
  Alert,
  Button,
  Card,
  CardContent,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { useLogin, useNotify } from "react-admin";
import { entrarPelaContaDaRede, voltouComErro } from "./auth/contaRede";
import { m } from "./mensagens";
import { contaRedeConfigurada, supabase } from "./supabaseClient";

// Login de curador sem senha: signInWithOtp com shouldCreateUser:false pede
// o código; só depois de um clique explícito de confirmação o painel chama
// verifyOtp (via authProvider.login, pelo useLogin do react-admin). Inbucket
// local está parado — ver README (seção "Como logar localmente").
export function LoginPage() {
  const login = useLogin();
  const notify = useNotify();
  const [email, setEmail] = useState("");
  const [codigoSolicitado, setCodigoSolicitado] = useState(false);
  const [token, setToken] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erroContaRede, setErroContaRede] = useState(
    () => contaRedeConfigurada && voltouComErro(location.search),
  );

  // Tira o ?error= da URL: senão o aviso voltaria a cada recarga ou logout.
  useEffect(() => {
    if (erroContaRede && location.search) {
      history.replaceState(
        history.state,
        "",
        location.pathname + location.hash,
      );
    }
  }, [erroContaRede]);

  if (!supabase) return null;

  const abrirContaRede = async () => {
    if (!supabase) return;
    setEnviando(true);
    try {
      await entrarPelaContaDaRede(supabase, `${location.origin}/`);
    } catch {
      setErroContaRede(true);
      setEnviando(false);
    }
  };

  const solicitarCodigo = async () => {
    if (!supabase) return;
    setEnviando(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
      notify(m.login.solicitado, {
        type: "info",
      });
    } catch (erro) {
      // Não revela se o e-mail existe (enumeração), mas o 429 do SMTP
      // compartilhado é o caso comum e merece mensagem própria.
      const limitado =
        (erro as { status?: number })?.status === 429 ||
        /rate.?limit|too many/i.test(
          (erro as { message?: string })?.message ?? "",
        );
      notify(limitado ? m.login.rateLimite : m.login.falhaEnvio, {
        type: "warning",
      });
    } finally {
      setCodigoSolicitado(true);
      setEnviando(false);
    }
  };

  const confirmarCodigo = async () => {
    setEnviando(true);
    try {
      await login({ email, token });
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
            {erroContaRede && (
              <Alert severity="error">{m.login.contaRedeFalhou}</Alert>
            )}
            <Typography variant="body2">{m.login.instrucoes}</Typography>
            <TextField
              label={m.login.email}
              type="email"
              value={email}
              onChange={(evento) => setEmail(evento.target.value)}
              disabled={codigoSolicitado}
              autoFocus
            />
            {!codigoSolicitado ? (
              <Button
                variant="contained"
                disabled={!email || enviando}
                onClick={solicitarCodigo}
              >
                {m.login.enviar}
              </Button>
            ) : (
              <>
                <TextField
                  label={m.login.codigo}
                  value={token}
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
                  disabled={enviando}
                  onClick={() => {
                    setCodigoSolicitado(false);
                    setToken("");
                  }}
                >
                  {m.login.outroEmail}
                </Button>
              </>
            )}
            {contaRedeConfigurada && (
              <Button
                variant="outlined"
                disabled={enviando}
                onClick={abrirContaRede}
              >
                {m.login.contaRede}
              </Button>
            )}
          </Stack>
        </CardContent>
      </Card>
    </main>
  );
}
