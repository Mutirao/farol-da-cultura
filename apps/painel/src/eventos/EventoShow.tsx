import {
  Alert,
  Button,
  Chip,
  MenuItem,
  Stack,
  TextField as TextFieldMUI,
} from "@mui/material";
import { useEffect, useState } from "react";
import {
  BooleanField,
  DateField,
  Link,
  ReferenceField,
  Show,
  SimpleShowLayout,
  TextField,
  useNotify,
  useRecordContext,
  useRefresh,
} from "react-admin";
import { formatoData, m } from "../mensagens";
import { supabase } from "../supabaseClient";
import {
  curarEvento,
  type EventoColetado,
  registrarIncorporacao,
} from "./acoes";
import { EstadoVinculoTexto } from "./EstadoVinculoTexto";
import { useVinculo } from "./useVinculos";

function mensagemErroCuradoria(erro: unknown): string {
  const codigo = (erro as { code?: string } | undefined)?.code;
  if (codigo === "23505") {
    return m.evento.divergencia;
  }
  if (codigo === "42501") {
    return m.evento.semCurador;
  }
  return m.evento.falhaCuradoria;
}

function mensagemErroIncorporacao(erro: unknown): string {
  const codigo = (erro as { code?: string } | undefined)?.code;
  if (codigo === "23505") {
    return m.evento.vinculoConfirmado;
  }
  if (codigo === "42501") {
    return m.evento.semCurador;
  }
  return m.evento.falhaIncorporacao;
}

// Fecha o ciclo S0.4/U3.3: o curador informa onde o evento aprovado foi
// incorporado; a conferência pela API fica com o worker (confirmar.ts).
function RegistrarIncorporacao() {
  const record = useRecordContext<EventoColetado>();
  const refresh = useRefresh();
  const notify = useNotify();
  const [instancias, setInstancias] = useState<
    { slug: string; nome: string; base: string }[]
  >([]);
  const [slug, setSlug] = useState("");
  const [mapasId, setMapasId] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let ativo = true;
    supabase
      .from("instancias_oficiais")
      .select("slug,nome,base")
      .eq("ativa", true)
      .order("nome")
      .then(({ data }) => {
        if (ativo && data) setInstancias(data);
      });
    return () => {
      ativo = false;
    };
  }, []);

  if (record?.curation_status !== "approved") return null;
  const escolhida = instancias.find((i) => i.slug === slug);

  const registrar = async () => {
    if (!supabase || !escolhida) return;
    setEnviando(true);
    try {
      await registrarIncorporacao(supabase, {
        eventId: record.id,
        instancia: escolhida.slug,
        base: escolhida.base,
        mapasId,
      });
      notify(m.evento.incorporacaoRegistrada, { type: "info" });
      setMapasId("");
      refresh();
    } catch (erro) {
      notify(mensagemErroIncorporacao(erro), { type: "error" });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Stack spacing={1}>
      <TextFieldMUI
        select
        label={m.evento.incorporacaoInstancia}
        value={slug}
        onChange={(e) => setSlug(e.target.value)}
        sx={{ maxWidth: 360 }}
      >
        {instancias.map((i) => (
          <MenuItem key={i.slug} value={i.slug}>
            {i.nome}
          </MenuItem>
        ))}
      </TextFieldMUI>
      <TextFieldMUI
        label={m.evento.incorporacaoMapasId}
        value={mapasId}
        onChange={(e) => setMapasId(e.target.value.replace(/\D/g, ""))}
        sx={{ maxWidth: 360 }}
      />
      <Button
        variant="contained"
        disabled={enviando || !escolhida || !/^[1-9]\d{0,15}$/.test(mapasId)}
        onClick={() => void registrar()}
      >
        {m.evento.incorporacaoRegistrar}
      </Button>
    </Stack>
  );
}

function AcoesDeCuradoria() {
  const record = useRecordContext<EventoColetado>();
  const refresh = useRefresh();
  const notify = useNotify();
  const [enviando, setEnviando] = useState(false);
  if (!record || !supabase) return null;

  const curar = async (status: "approved" | "rejected") => {
    if (!supabase) return;
    setEnviando(true);
    try {
      await curarEvento(
        supabase,
        { id: record.id, version: record.version },
        status,
      );
      notify(status === "approved" ? m.evento.aprovado : m.evento.rejeitado, {
        type: "info",
      });
    } catch (erro) {
      notify(mensagemErroCuradoria(erro), { type: "error" });
    } finally {
      setEnviando(false);
      refresh();
    }
  };

  return (
    <Stack direction="row" spacing={1}>
      <Button
        variant="contained"
        disabled={enviando}
        onClick={() => curar("approved")}
      >
        {m.evento.aprovar}
      </Button>
      <Button
        variant="outlined"
        color="error"
        disabled={enviando}
        onClick={() => curar("rejected")}
      >
        {m.evento.rejeitar}
      </Button>
    </Stack>
  );
}

function VinculoInstitucional() {
  const record = useRecordContext<EventoColetado>();
  const { tipo, vinculo } = useVinculo(supabase, record?.id);
  if (tipo === "carregando") return null;
  if (tipo === "erro") {
    return <Chip label={m.evento.vinculoIndisponivel} size="small" />;
  }
  return vinculo ? <EstadoVinculoTexto vinculo={vinculo} /> : null;
}

export function EventoShow() {
  return (
    <Show title={m.evento.titulo}>
      <SimpleShowLayout>
        <TextField source="id" label={m.campos.id} />
        <TextField source="title" label={m.campos.title} />
        <TextField source="city" label={m.campos.city} />
        <DateField
          source="starts_at"
          label={m.campos.starts_at}
          showTime
          locales="pt-BR"
          options={formatoData}
        />
        <TextField source="description" label={m.campos.description} />
        <DateField
          source="ends_at"
          label={m.campos.ends_at}
          showTime
          locales="pt-BR"
          options={formatoData}
        />
        <TextField source="venue_name" label={m.campos.venue_name} />
        <BooleanField source="is_free" label={m.campos.is_free} />
        <ReferenceField
          source="source_id"
          reference="sources"
          label={m.campos.source_id}
          link="show"
        >
          <TextField source="name" />
        </ReferenceField>
        <TextField
          source="space_match_status"
          label={m.campos.space_match_status}
        />
        <TextField source="export_status" label={m.campos.export_status} />
        <TextField
          source="mapas_import_status"
          label={m.campos.mapas_import_status}
        />
        <TextField
          source="collection_status"
          label={m.campos.collection_status}
        />
        <TextField source="curation_status" label={m.campos.curation_status} />
        <TextField source="version" label={m.campos.version} />
        <AcoesDeCuradoria />
        <RegistrarIncorporacao />
        <VinculoInstitucional />
        <Alert severity="info">
          <Stack spacing={1} alignItems="flex-start">
            {m.evento.sobreInstancias}
            <Link to="/instancias-oficiais">{m.instancias.titulo}</Link>
          </Stack>
        </Alert>
      </SimpleShowLayout>
    </Show>
  );
}
