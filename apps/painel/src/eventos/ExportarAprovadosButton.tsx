import DownloadIcon from "@mui/icons-material/Download";
import { Box, Button, Stack } from "@mui/material";
import { useRef, useState } from "react";
import { useDataProvider, useNotify, useRefresh } from "react-admin";
import { formatoData, m } from "../mensagens";
import { supabase } from "../supabaseClient";
import {
  baixarExportacaoCsv,
  type EventoColetado,
  gerarExportacaoMapas,
  gerarJsonAprovados,
} from "./acoes";

export function baixarBlob(
  nomeArquivo: string,
  conteudo: BlobPart,
  tipo: string,
) {
  const blob = new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// Exportação oficial de 29 colunas (U4.3) via RPC transacional e idempotente
// (`gerar_exportacao_mapas` + `baixar_exportacao_csv`). Em caso de falha de
// rede incerta, conserva o mesmo `runKey` para o retry não duplicar lotes.
export function ExportarAprovadosButton() {
  const dataProvider = useDataProvider();
  const notify = useNotify();
  const refresh = useRefresh();
  const [carregando, setCarregando] = useState(false);
  const runKeyRef = useRef<string | null>(null);

  const exportarCsvMapas = async () => {
    if (!supabase) {
      notify(m.exportar.falha, { type: "error" });
      return;
    }
    setCarregando(true);
    const runKey = runKeyRef.current ?? crypto.randomUUID();
    runKeyRef.current = runKey;
    try {
      const lote = await gerarExportacaoMapas(
        supabase,
        runKey,
        formatoData.timeZone,
      );
      runKeyRef.current = null;
      const download = await baixarExportacaoCsv(supabase, lote.export_id);
      baixarBlob(
        `mapas-eventos-${lote.export_id}.csv`,
        download.bytes,
        "text/csv;charset=utf-8",
      );
      notify(m.exportar.geradaMapas(lote.row_count, lote.export_id), {
        type: "info",
      });
      refresh();
    } catch (erro) {
      const codigo = (erro as { code?: string } | undefined)?.code;
      if (codigo === "P0002") {
        runKeyRef.current = null;
        notify(m.exportar.semElegiveis, { type: "warning" });
      } else {
        notify(m.exportar.falha, { type: "error" });
      }
    } finally {
      setCarregando(false);
    }
  };

  const exportarJson = async () => {
    setCarregando(true);
    try {
      // Pagina até o fim: uma página só truncaria silenciosamente o arquivo.
      const aprovados: EventoColetado[] = [];
      for (let page = 1; page <= 50; page++) {
        const { data } = await dataProvider.getList("events", {
          filter: { curation_status: "approved" },
          pagination: { page, perPage: 1000 },
          sort: { field: "id", order: "ASC" },
        });
        aprovados.push(...(data as unknown as EventoColetado[]));
        if ((data as unknown[]).length < 1000) break;
      }
      baixarBlob(
        "farol-aprovados.json",
        gerarJsonAprovados(aprovados),
        "application/json",
      );
      notify(m.exportar.gerada, { type: "info" });
    } catch {
      notify(m.exportar.falha, { type: "error" });
    } finally {
      setCarregando(false);
    }
  };

  return (
    <Stack
      direction="row"
      spacing={1}
      useFlexGap
      sx={{ minWidth: 0, flexWrap: "wrap", justifyContent: "flex-end" }}
    >
      <Button
        aria-label={m.exportar.csv}
        startIcon={<DownloadIcon />}
        disabled={carregando}
        onClick={() => void exportarCsvMapas()}
      >
        <Box component="span" sx={{ display: { xs: "inline", md: "none" } }}>
          {m.exportar.csvCurto}
        </Box>
        <Box component="span" sx={{ display: { xs: "none", md: "inline" } }}>
          {m.exportar.csv}
        </Box>
      </Button>
      <Button
        aria-label={m.exportar.json}
        disabled={carregando}
        onClick={() => void exportarJson()}
      >
        <Box component="span" sx={{ display: { xs: "inline", md: "none" } }}>
          {m.exportar.jsonCurto}
        </Box>
        <Box component="span" sx={{ display: { xs: "none", md: "inline" } }}>
          {m.exportar.json}
        </Box>
      </Button>
    </Stack>
  );
}
