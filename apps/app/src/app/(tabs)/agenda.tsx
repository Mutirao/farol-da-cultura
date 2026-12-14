import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Keyboard, View } from "react-native";
import { useAgenda } from "../../agenda/AgendaProvider";
import { AlternarOrdem, BarraFiltros } from "../../agenda/barraFiltros";
import { Texto } from "../../agenda/componentes";
import {
  type Filtros,
  filtrar,
  filtrosDeParametros,
  formatarData,
  semAcento,
} from "../../agenda/dados";
import { ordenarPorPerto } from "../../agenda/distancia";
import { registrarBuscaVazia } from "../../agenda/interacoes";
import { localizacaoConhecida } from "../../agenda/localizacao";
import { EstadoAgenda, ListaEventos, Tela } from "../../agenda/ui";

type Parametros = {
  periodo?: string;
  ingresso?: string;
  ordem?: string;
  busca?: string;
  distancia?: string;
  filtros?: string;
  n?: string;
};

/** Filtros vindos da rota; distância sem localização conhecida é descartada (nunca finge filtrar). */
function filtrosDaRota(params: Parametros): Filtros {
  const filtros = filtrosDeParametros(params);
  return filtros.distanciaKm !== null && !localizacaoConhecida()
    ? { ...filtros, distanciaKm: null }
    : filtros;
}

/**
 * A aba continua montada entre as visitas; o carimbo `n` do Início muda a cada
 * atalho tocado e, como `key`, recomeça a tela com os filtros do atalho (links
 * profundos sem carimbo usam os parâmetros direto na primeira montagem).
 */
export default function Agenda() {
  const params = useLocalSearchParams<Parametros>();
  return <AgendaConteudo key={params.n ?? "base"} params={params} />;
}

function AgendaConteudo({ params }: { params: Parametros }) {
  const {
    eventos,
    carregando,
    erro,
    filtros,
    setFiltros,
    origem,
    setOrigem,
    perto,
    setPerto,
    conferirOrigem,
    atualizadaEm,
  } = useAgenda();
  // Filtros e ordenação vivem no contexto (o Mapa usa os mesmos): a rota os redefine
  // a cada atalho do Início, e o foco confere se a localização ainda vale.
  useEffect(() => {
    setFiltros(filtrosDaRota(params));
    setOrigem(localizacaoConhecida());
    setPerto(params.ordem === "perto" && localizacaoConhecida() !== null);
  }, [params, setFiltros, setOrigem, setPerto]);
  useFocusEffect(useCallback(conferirOrigem, [conferirOrigem]));

  const filtrados = useMemo(
    () => filtrar(eventos, filtros, new Date(), origem),
    [eventos, filtros, origem],
  );
  const visiveis = useMemo(
    () => (perto && origem ? ordenarPorPerto(filtrados, origem) : filtrados),
    [filtrados, perto, origem],
  );
  const termosEnviados = useRef(new Set<string>());
  // Escuta anônima de buscas sem resultado (E2.5): só registra após pausa de
  // digitação quando a agenda já carregou e nenhum evento correspondeu.
  useEffect(() => {
    const termo = filtros.busca.trim();
    const chave = semAcento(termo);
    if (
      carregando ||
      erro ||
      eventos.length === 0 ||
      visiveis.length > 0 ||
      chave.length < 3 ||
      termosEnviados.current.has(chave)
    ) {
      return;
    }
    const timer = setTimeout(() => {
      termosEnviados.current.add(chave);
      void registrarBuscaVazia(termo);
    }, 1200);
    return () => clearTimeout(timer);
  }, [filtros.busca, carregando, erro, eventos.length, visiveis.length]);

  return (
    <Tela
      titulo={t("agenda.titulo")}
      topo={
        <BarraFiltros
          abertaInicialmente={params.filtros === "1"}
          aoSubmeterBusca={Keyboard.dismiss}
          rotuloVer={
            visiveis.length === 1
              ? t("agenda.verEventoUm")
              : t("agenda.verEventos", { count: visiveis.length })
          }
        />
      }
    >
      <View
        style={{
          paddingHorizontal: spacing["4"],
          paddingTop: spacing["3"],
          gap: spacing["3"],
        }}
      >
        <AlternarOrdem
          contagem={
            visiveis.length === 1
              ? t("agenda.resultadoUm")
              : t("agenda.resultados", { count: visiveis.length })
          }
        />
        <Texto papel="legenda" tom="apoio">
          {atualizadaEm
            ? t("agenda.avisoFonteAtualizada", {
                quando: formatarData(atualizadaEm.toISOString()),
              })
            : t("agenda.avisoFonteOficial")}
        </Texto>
      </View>
      <EstadoAgenda />
      {!carregando && !erro ? (
        <ListaEventos
          eventos={visiveis}
          filtros={filtros}
          vazio={t("agenda.vazio")}
          origem={perto ? origem : null}
        />
      ) : null}
    </Tela>
  );
}
