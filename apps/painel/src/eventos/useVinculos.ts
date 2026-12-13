import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import type { EstadoVinculo } from "./acoes";

// GET /rest/v1/vinculos_institucionais?event_id=in.(...)&select=event_id,
// estado,mapas_id,verificado_em (contrato do S0.2). Evento sem linha de
// retorno = sem vínculo.
export type EstadoLeitura = "carregando" | "pronto" | "erro";

export function useVinculos(
  supabase: SupabaseClient | null,
  ids: readonly number[],
): { tipo: EstadoLeitura; vinculos: Record<number, EstadoVinculo> } {
  const chave = [...ids].sort((a, b) => a - b).join(",");
  const [estado, setEstado] = useState<{
    tipo: EstadoLeitura;
    vinculos: Record<number, EstadoVinculo>;
  }>({ tipo: "carregando", vinculos: {} });

  useEffect(() => {
    if (!supabase || ids.length === 0) {
      setEstado({ tipo: "pronto", vinculos: {} });
      return;
    }
    let cancelado = false;
    supabase
      .from("vinculos_institucionais")
      .select("event_id,estado,mapas_id,verificado_em")
      .in("event_id", [...ids])
      .then(({ data, error }) => {
        if (cancelado) return;
        // Erro não é "sem vínculo": a coluna precisa dizer que a leitura falhou.
        if (error || !data) {
          setEstado({ tipo: "erro", vinculos: {} });
          return;
        }
        const mapa: Record<number, EstadoVinculo> = {};
        for (const linha of data as EstadoVinculo[]) {
          mapa[linha.event_id] = linha;
        }
        setEstado({ tipo: "pronto", vinculos: mapa });
      });
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chave já resume ids
  }, [supabase, chave]);

  return estado;
}

export function useVinculo(
  supabase: SupabaseClient | null,
  eventId: number | undefined,
): { tipo: EstadoLeitura; vinculo?: EstadoVinculo } {
  const [estado, setEstado] = useState<{
    tipo: EstadoLeitura;
    vinculo?: EstadoVinculo;
  }>({ tipo: "carregando" });

  useEffect(() => {
    if (!supabase || eventId === undefined) return;
    let cancelado = false;
    supabase
      .from("vinculos_institucionais")
      .select("event_id,estado,mapas_id,verificado_em")
      .eq("event_id", eventId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelado) return;
        if (error) {
          setEstado({ tipo: "erro" });
          return;
        }
        const vinculo = (data ?? undefined) as EstadoVinculo | undefined;
        if (vinculo) setEstado({ tipo: "pronto", vinculo });
        else setEstado({ tipo: "pronto" });
      });
    return () => {
      cancelado = true;
    };
  }, [supabase, eventId]);

  if (estado.tipo !== "pronto" || estado.vinculo?.event_id !== eventId) {
    return { tipo: estado.tipo };
  }
  return estado;
}
