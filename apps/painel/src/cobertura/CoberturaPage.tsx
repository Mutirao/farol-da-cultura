import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { Authenticated, Title } from "react-admin";
import { formatoData, m } from "../mensagens";
import { supabase } from "../supabaseClient";
import {
  type LinhaCoberturaRpc,
  lerResumosCobertura,
  type ResumoFonte,
  type StatusExecucao,
} from "./resumo";

const t = m.cobertura;
type Buscar = () => Promise<LinhaCoberturaRpc[]>;

async function buscarNoServidor(): Promise<LinhaCoberturaRpc[]> {
  if (!supabase) throw new Error("painel_indisponivel");
  const { data, error } = await supabase.rpc("resumo_cobertura_fontes");
  if (error) throw error;
  return (data ?? []) as LinhaCoberturaRpc[];
}

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: formatoData.timeZone,
});

function resumirErro(detalhe: unknown): string {
  if (detalhe == null) return "";
  if (typeof detalhe === "string") return detalhe;
  try {
    return JSON.stringify(detalhe);
  } catch {
    return String(detalhe);
  }
}

const CORES_STATUS: Record<
  StatusExecucao,
  "default" | "error" | "warning" | "info" | "success"
> = {
  running: "info",
  succeeded: "success",
  partial: "warning",
  failed: "error",
  skipped: "default",
};

function ResumoFonteCard({ resumo }: { resumo: ResumoFonte }) {
  return (
    <Card variant="outlined">
      <CardContent>
        <Stack spacing={1}>
          <Typography component="h2" variant="h6">
            {resumo.nome}
          </Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap">
            {(Object.keys(resumo.porStatus) as StatusExecucao[])
              .filter((status) => resumo.porStatus[status] > 0)
              .map((status) => (
                <Chip
                  key={status}
                  size="small"
                  color={CORES_STATUS[status]}
                  label={`${t.status[status]}: ${resumo.porStatus[status]}`}
                />
              ))}
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {Number.isNaN(Date.parse(resumo.ultimaExecucao))
              ? t.semExecucoes
              : t.ultimaExecucao(
                  dataHora.format(new Date(resumo.ultimaExecucao)),
                )}
          </Typography>
          {resumo.ultimoErro && (
            <Alert severity="warning" sx={{ overflowWrap: "anywhere" }}>
              {t.ultimoErro(dataHora.format(new Date(resumo.ultimoErro.em)))}
              {": "}
              {resumirErro(resumo.ultimoErro.detalhe)}
            </Alert>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

type Estado =
  | { tipo: "carregando" }
  | { tipo: "erro" }
  | { tipo: "pronto"; resumos: ResumoFonte[] };

export function CoberturaConteudo({ buscar }: { buscar: Buscar }) {
  const [tentativa, setTentativa] = useState(0);
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });

  useEffect(() => {
    let ativo = true;
    setEstado({ tipo: "carregando" });
    buscar()
      .then((linhas) => {
        if (ativo) {
          setEstado({ tipo: "pronto", resumos: lerResumosCobertura(linhas) });
        }
      })
      .catch(() => {
        if (ativo) setEstado({ tipo: "erro" });
      });
    return () => {
      ativo = false;
    };
  }, [buscar, tentativa]);

  return (
    <Stack spacing={2} sx={{ maxWidth: 960, width: "100%", my: 2 }}>
      <Box>
        <Typography component="h1" variant="h5">
          {t.titulo}
        </Typography>
        <Typography color="text.secondary">{t.instrucao}</Typography>
      </Box>
      {estado.tipo === "carregando" && (
        <Typography role="status">{t.carregando}</Typography>
      )}
      {estado.tipo === "erro" && (
        <Stack spacing={1} alignItems="flex-start">
          <Alert severity="error">{t.erro}</Alert>
          <Button onClick={() => setTentativa((n) => n + 1)}>{t.tentar}</Button>
        </Stack>
      )}
      {estado.tipo === "pronto" &&
        (estado.resumos.length === 0 ? (
          <Alert severity="info">{t.semExecucoes}</Alert>
        ) : (
          estado.resumos.map((resumo) => (
            <ResumoFonteCard
              key={resumo.slug ?? "\u0000sem-fonte"}
              resumo={resumo}
            />
          ))
        ))}
    </Stack>
  );
}

export function CoberturaPage() {
  return (
    <Authenticated>
      <Title title={t.titulo} />
      <CoberturaConteudo buscar={buscarNoServidor} />
    </Authenticated>
  );
}
