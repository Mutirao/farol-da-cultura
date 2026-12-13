import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { Authenticated, Confirm, Title } from "react-admin";
import { baixarBlob } from "../eventos/ExportarAprovadosButton";
import { formatoData, m } from "../mensagens";
import { supabase } from "../supabaseClient";

const t = m.carnaval;

export type TipoAviso = "geral" | "alteracao" | "cancelamento" | "transporte";

export interface ResumoCarnaval {
  periodo_dias: number;
  uso_por_tipo: { qr: number; convite: number; rota: number };
  uso_por_polo: {
    polo: string;
    total: number;
    qr: number;
    convite: number;
    rota: number;
  }[];
  uso_por_hora: { hora: number; total: number }[];
  buscas_sem_resultado: { termo: string; total: number }[];
  avaliacoes: {
    total: number;
    media: number | null;
    por_tema: { tema: string; total: number }[];
  };
  avisos_ativos: number;
}

export interface AvisoOperacional {
  id: number;
  tipo: TipoAviso;
  polo: string | null;
  titulo: string;
  mensagem: string;
  publicado_em: string;
}

export interface OperacoesCarnaval {
  carregar: (
    dias: number,
  ) => Promise<{ resumo: ResumoCarnaval; avisos: AvisoOperacional[] }>;
  publicarAviso: (aviso: {
    tipo: TipoAviso;
    polo: string;
    titulo: string;
    mensagem: string;
  }) => Promise<void>;
  encerrarAviso: (id: number) => Promise<void>;
}

function escaparCelula(valor: string | number | null | undefined): string {
  const texto = valor == null ? "" : String(valor);
  const seguro = /^[\s\p{C}]*[=+\-@]/u.test(texto) ? `'${texto}` : texto;
  return /[;"\r\n]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro;
}

/** Boletim CSV agregado (T3) pronto para envio diário sem dados pessoais. */
export function gerarCsvBoletimCarnaval(resumo: ResumoCarnaval): string {
  const linhas: string[][] = [
    ["secao", "chave", "total", "detalhe"],
    ["uso", "qr", String(resumo.uso_por_tipo.qr), ""],
    ["uso", "convite", String(resumo.uso_por_tipo.convite), ""],
    ["uso", "rota", String(resumo.uso_por_tipo.rota), ""],
    [
      "avaliacoes",
      "total",
      String(resumo.avaliacoes.total),
      resumo.avaliacoes.media != null ? `media=${resumo.avaliacoes.media}` : "",
    ],
    ...resumo.uso_por_polo.map((p) => [
      "polo",
      p.polo,
      String(p.total),
      `qr=${p.qr},convite=${p.convite},rota=${p.rota}`,
    ]),
    ...resumo.buscas_sem_resultado.map((b) => [
      "busca_sem_resultado",
      b.termo,
      String(b.total),
      "",
    ]),
    ...resumo.avaliacoes.por_tema.map((tm) => [
      "avaliacao_tema",
      tm.tema,
      String(tm.total),
      "",
    ]),
  ];
  return `\uFEFF${linhas.map((l) => l.map(escaparCelula).join(";")).join("\r\n")}\r\n`;
}

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: formatoData.timeZone,
});

const operacoesServidor: OperacoesCarnaval = {
  async carregar(dias) {
    if (!supabase) throw new Error("painel_indisponivel");
    const [resumoRes, avisosRes] = await Promise.all([
      supabase.rpc("resumo_painel_carnaval", { p_dias: dias }),
      supabase
        .from("avisos_publicos")
        .select("id,tipo,polo,titulo,mensagem,publicado_em")
        .eq("ativo", true)
        .order("publicado_em", { ascending: false })
        .limit(30),
    ]);
    if (resumoRes.error) throw resumoRes.error;
    if (avisosRes.error) throw avisosRes.error;
    return {
      resumo: resumoRes.data as ResumoCarnaval,
      avisos: (avisosRes.data ?? []) as AvisoOperacional[],
    };
  },
  async publicarAviso(aviso) {
    if (!supabase) throw new Error("painel_indisponivel");
    const { error } = await supabase.rpc("publicar_aviso_publico", {
      p_titulo: aviso.titulo,
      p_mensagem: aviso.mensagem,
      p_tipo: aviso.tipo,
      p_polo: aviso.polo.trim() || null,
    });
    if (error) throw error;
  },
  async encerrarAviso(id) {
    if (!supabase) throw new Error("painel_indisponivel");
    const { error } = await supabase.rpc("encerrar_aviso_publico", {
      p_aviso_id: id,
    });
    if (error) throw error;
  },
};

type Estado =
  | { tipo: "carregando" }
  | { tipo: "erro" }
  | { tipo: "pronto"; resumo: ResumoCarnaval; avisos: AvisoOperacional[] };

export function CarnavalConteudo({
  operacoes,
}: {
  operacoes: OperacoesCarnaval;
}) {
  const [dias, setDias] = useState(7);
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const [tipoAviso, setTipoAviso] = useState<TipoAviso>("geral");
  const [poloAviso, setPoloAviso] = useState("");
  const [tituloAviso, setTituloAviso] = useState("");
  const [mensagemAviso, setMensagemAviso] = useState("");
  const [feedbackAviso, setFeedbackAviso] = useState<{
    tipo: "success" | "error";
    texto: string;
  } | null>(null);
  const [enviandoAviso, setEnviandoAviso] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [avisoParaEncerrar, setAvisoParaEncerrar] = useState<number | null>(
    null,
  );

  // Mesmo padrão da CoberturaPage: resposta de período antigo não sobrescreve a nova.
  useEffect(() => {
    let ativo = true;
    setEstado({ tipo: "carregando" });
    operacoes
      .carregar(dias)
      .then((dados) => {
        if (ativo) setEstado({ tipo: "pronto", ...dados });
      })
      .catch(() => {
        if (ativo) setEstado({ tipo: "erro" });
      });
    return () => {
      ativo = false;
    };
  }, [operacoes, dias, tentativa]);

  async function enviarAviso() {
    setEnviandoAviso(true);
    setFeedbackAviso(null);
    try {
      await operacoes.publicarAviso({
        tipo: tipoAviso,
        polo: poloAviso,
        titulo: tituloAviso,
        mensagem: mensagemAviso,
      });
      setTituloAviso("");
      setMensagemAviso("");
      setPoloAviso("");
      setFeedbackAviso({ tipo: "success", texto: t.avisoPublicado });
      setTentativa((n) => n + 1);
    } catch {
      setFeedbackAviso({ tipo: "error", texto: t.avisoErro });
    } finally {
      setEnviandoAviso(false);
    }
  }

  async function encerrar(id: number) {
    setFeedbackAviso(null);
    try {
      await operacoes.encerrarAviso(id);
      setFeedbackAviso({ tipo: "success", texto: t.avisoEncerrado });
      setTentativa((n) => n + 1);
    } catch {
      setFeedbackAviso({ tipo: "error", texto: t.erro });
    } finally {
      setAvisoParaEncerrar(null);
    }
  }

  return (
    <Stack spacing={2} sx={{ maxWidth: 1040, width: "100%", my: 2 }}>
      <Box>
        <Typography component="h1" variant="h5">
          {t.titulo}
        </Typography>
        <Typography color="text.secondary">{t.instrucao}</Typography>
      </Box>

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {[
          { valor: 1, label: t.periodo1 },
          { valor: 7, label: t.periodo7 },
          { valor: 30, label: t.periodo30 },
        ].map((p) => (
          <Button
            key={p.valor}
            variant={dias === p.valor ? "contained" : "outlined"}
            onClick={() => setDias(p.valor)}
          >
            {p.label}
          </Button>
        ))}
        <Button variant="outlined" onClick={() => setTentativa((n) => n + 1)}>
          {t.atualizar}
        </Button>
        {estado.tipo === "pronto" ? (
          <Button
            variant="outlined"
            onClick={() =>
              baixarBlob(
                `boletim-carnaval-${dias}d.csv`,
                gerarCsvBoletimCarnaval(estado.resumo),
                "text/csv;charset=utf-8",
              )
            }
          >
            {t.baixarBoletim}
          </Button>
        ) : null}
      </Stack>

      {estado.tipo === "carregando" && (
        <Typography role="status">{t.carregando}</Typography>
      )}
      {estado.tipo === "erro" && (
        <Stack spacing={1} alignItems="flex-start">
          <Alert severity="error">{t.erro}</Alert>
          <Button onClick={() => setTentativa((n) => n + 1)}>{t.tentar}</Button>
        </Stack>
      )}

      {estado.tipo === "pronto" && (
        <>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Chip color="primary" label={t.qr(estado.resumo.uso_por_tipo.qr)} />
            <Chip
              color="secondary"
              label={t.convite(estado.resumo.uso_por_tipo.convite)}
            />
            <Chip label={t.rota(estado.resumo.uso_por_tipo.rota)} />
            <Chip
              color="success"
              label={t.avaliacoes(
                estado.resumo.avaliacoes.total,
                estado.resumo.avaliacoes.media,
              )}
            />
            <Chip
              color="info"
              label={t.avisosAtivos(estado.resumo.avisos_ativos)}
            />
          </Stack>

          <Card variant="outlined">
            <CardContent>
              <Typography component="h2" variant="h6" gutterBottom>
                {t.porPoloTitulo}
              </Typography>
              {estado.resumo.uso_por_polo.length === 0 ? (
                <Typography color="text.secondary">{t.semUsoPolo}</Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>{t.colunas.polo}</TableCell>
                      <TableCell align="right">{t.colunas.qr}</TableCell>
                      <TableCell align="right">{t.colunas.convite}</TableCell>
                      <TableCell align="right">{t.colunas.rota}</TableCell>
                      <TableCell align="right">{t.colunas.total}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {estado.resumo.uso_por_polo.map((row) => (
                      <TableRow key={row.polo}>
                        <TableCell>{row.polo}</TableCell>
                        <TableCell align="right">{row.qr}</TableCell>
                        <TableCell align="right">{row.convite}</TableCell>
                        <TableCell align="right">{row.rota}</TableCell>
                        <TableCell align="right">{row.total}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card variant="outlined">
            <CardContent>
              <Typography component="h2" variant="h6" gutterBottom>
                {t.buscasTitulo}
              </Typography>
              {estado.resumo.buscas_sem_resultado.length === 0 ? (
                <Typography color="text.secondary">{t.semBuscas}</Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>{t.colunas.termo}</TableCell>
                      <TableCell align="right">{t.colunas.total}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {estado.resumo.buscas_sem_resultado.map((row) => (
                      <TableRow key={row.termo}>
                        <TableCell>{row.termo}</TableCell>
                        <TableCell align="right">{row.total}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card variant="outlined">
            <CardContent>
              <Typography component="h2" variant="h6" gutterBottom>
                {t.avaliacoesTemaTitulo}
              </Typography>
              {estado.resumo.avaliacoes.por_tema.length === 0 ? (
                <Typography color="text.secondary">
                  {t.semAvaliacoes}
                </Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>{t.colunas.tema}</TableCell>
                      <TableCell align="right">{t.colunas.total}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {estado.resumo.avaliacoes.por_tema.map((row) => (
                      <TableRow key={row.tema}>
                        <TableCell>{row.tema}</TableCell>
                        <TableCell align="right">{row.total}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card variant="outlined">
            <CardContent>
              <Stack spacing={2}>
                <Typography component="h2" variant="h6">
                  {t.avisosTitulo}
                </Typography>
                {feedbackAviso && (
                  <Alert severity={feedbackAviso.tipo}>
                    {feedbackAviso.texto}
                  </Alert>
                )}
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <TextField
                    select
                    label={t.avisoTipo}
                    value={tipoAviso}
                    onChange={(e) => setTipoAviso(e.target.value as TipoAviso)}
                    sx={{ minWidth: 180 }}
                  >
                    {(Object.keys(t.tiposAviso) as TipoAviso[]).map((k) => (
                      <MenuItem key={k} value={k}>
                        {t.tiposAviso[k]}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    label={t.avisoPolo}
                    value={poloAviso}
                    onChange={(e) => setPoloAviso(e.target.value)}
                    fullWidth
                  />
                </Stack>
                <TextField
                  label={t.avisoTitulo}
                  value={tituloAviso}
                  onChange={(e) => setTituloAviso(e.target.value)}
                  fullWidth
                />
                <TextField
                  label={t.avisoMensagem}
                  value={mensagemAviso}
                  onChange={(e) => setMensagemAviso(e.target.value)}
                  multiline
                  minRows={2}
                  fullWidth
                />
                <Box>
                  <Button
                    variant="contained"
                    disabled={
                      enviandoAviso ||
                      tituloAviso.trim().length < 3 ||
                      mensagemAviso.trim().length < 3
                    }
                    onClick={() => void enviarAviso()}
                  >
                    {t.avisoPublicar}
                  </Button>
                </Box>
                {estado.avisos.length === 0 ? (
                  <Typography color="text.secondary">
                    {t.semAvisosAtivos}
                  </Typography>
                ) : (
                  estado.avisos.map((aviso) => (
                    <Card key={aviso.id} variant="outlined">
                      <CardContent>
                        <Stack
                          direction={{ xs: "column", sm: "row" }}
                          justifyContent="space-between"
                          alignItems={{ sm: "center" }}
                          spacing={1}
                        >
                          <Box>
                            <Typography variant="subtitle1">
                              {`${t.tiposAviso[aviso.tipo]} — ${aviso.titulo}`}
                            </Typography>
                            <Typography variant="body2">
                              {aviso.mensagem}
                            </Typography>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                            >
                              {[
                                aviso.polo,
                                dataHora.format(new Date(aviso.publicado_em)),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </Typography>
                          </Box>
                          <Button
                            size="small"
                            color="warning"
                            variant="outlined"
                            onClick={() => setAvisoParaEncerrar(aviso.id)}
                          >
                            {t.avisoEncerrar}
                          </Button>
                        </Stack>
                      </CardContent>
                    </Card>
                  ))
                )}
              </Stack>
            </CardContent>
          </Card>
          <Confirm
            isOpen={avisoParaEncerrar !== null}
            title={t.avisoEncerrar}
            content={t.avisoEncerrarTexto}
            confirm={t.avisoEncerrarConfirmar}
            cancel={t.avisoEncerrarCancelar}
            onConfirm={() => {
              if (avisoParaEncerrar !== null) void encerrar(avisoParaEncerrar);
            }}
            onClose={() => setAvisoParaEncerrar(null)}
          />
        </>
      )}
    </Stack>
  );
}

export function CarnavalPage() {
  return (
    <Authenticated>
      <Title title={t.titulo} />
      <CarnavalConteudo operacoes={operacoesServidor} />
    </Authenticated>
  );
}
