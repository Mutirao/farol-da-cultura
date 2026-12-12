import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { NativeUIProvider, SearchField, Select } from "@farol/ui-native";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  Keyboard,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useAgenda } from "../../agenda/AgendaProvider";
import {
  diaLocalDe,
  type Filtros,
  filtrar,
  filtrosDeParametros,
  filtrosIniciais,
  semAcento,
} from "../../agenda/dados";
import { type Coordenada, ordenarPorPerto } from "../../agenda/distancia";
import { registrarBuscaVazia } from "../../agenda/interacoes";
import {
  localizacaoConhecida,
  pedirLocalizacao,
} from "../../agenda/localizacao";
import {
  Acao,
  EstadoAgenda,
  ListaEventos,
  Tela,
  useCores,
} from "../../agenda/ui";

export default function Agenda() {
  const { eventos, carregando, erro } = useAgenda();
  const cores = useCores();
  const { height } = useWindowDimensions();
  // Parâmetros vindos dos chips da home: aplicados só na montagem.
  const params = useLocalSearchParams<{
    periodo?: string;
    ingresso?: string;
    ordem?: string;
  }>();
  const [filtros, setFiltros] = useState<Filtros>(() =>
    filtrosDeParametros({ periodo: params.periodo, ingresso: params.ingresso }),
  );
  const [aberto, setAberto] = useState(false);
  const [origem, setOrigem] = useState<Coordenada | null>(
    localizacaoConhecida(),
  );
  const [perto, setPerto] = useState(params.ordem === "perto");
  const filtrados = useMemo(
    () => filtrar(eventos, filtros),
    [eventos, filtros],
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

  const temFiltroAtivo =
    filtros.busca.trim() !== "" ||
    filtros.periodo !== filtrosIniciais.periodo ||
    filtros.data !== "" ||
    filtros.categoria !== "" ||
    filtros.ingresso !== "" ||
    filtros.municipio !== "" ||
    filtros.acessibilidade !== "" ||
    perto;
  async function alternarPerto() {
    if (perto) {
      setPerto(false);
      return;
    }
    const coordenada = await pedirLocalizacao();
    if (!coordenada) return; // permissão negada ou indisponível: degrada sem erro
    setOrigem(coordenada);
    setPerto(true);
  }
  const categorias = [
    ...new Set(
      eventos.flatMap((e) => e.categorias.map((c) => c.categorias.nome)),
    ),
  ].sort();
  const espacos = eventos.flatMap((e) =>
    e.datas.flatMap((d) => (d.espaco ? [d.espaco] : [])),
  );
  const municipios = [
    ...new Map(
      espacos.flatMap((e) =>
        e.municipio
          ? [[e.municipio.toLocaleLowerCase("pt-BR"), e.municipio] as const]
          : [],
      ),
    ).values(),
  ].sort();
  const recursos = [
    ...new Set(espacos.flatMap((e) => e.acessibilidade_fisica)),
  ].sort();
  const datasDisponiveis = [
    ...new Set(
      eventos.flatMap((e) => e.datas.map((d) => diaLocalDe(d.inicio))),
    ),
  ].sort();
  const formatarDiaBr = (isoDia: string) =>
    isoDia.split("-").reverse().join("/");
  const mudar = (campo: keyof Filtros, value: string) =>
    setFiltros((atual) => ({ ...atual, [campo]: value }));
  const campos = [
    {
      campo: "periodo",
      label: t("agenda.periodo"),
      options: [
        { value: "proximos", label: t("agenda.proximos") },
        { value: "embreve", label: t("agenda.emBreve") },
        { value: "hoje", label: t("agenda.hoje") },
        { value: "amanha", label: t("agenda.amanha") },
        { value: "semana", label: t("agenda.semana") },
        { value: "fimdesemana", label: t("agenda.fimDeSemana") },
        { value: "mes", label: t("agenda.mes") },
      ],
    },
    {
      campo: "data",
      label: t("agenda.dataEspecifica"),
      options: [
        { value: "", label: t("agenda.qualquerData") },
        ...datasDisponiveis.map((d) => ({ value: d, label: formatarDiaBr(d) })),
      ],
    },
    {
      campo: "categoria",
      label: t("agenda.categoria"),
      options: [
        { value: "", label: t("agenda.todasCategorias") },
        ...categorias.map((c) => ({ value: c, label: c })),
      ],
    },
    {
      campo: "ingresso",
      label: t("agenda.ingresso"),
      options: [
        { value: "", label: t("agenda.todosIngressos") },
        { value: "gratuito", label: t("agenda.gratuito") },
        { value: "pago", label: t("agenda.pago") },
      ],
    },
    {
      campo: "municipio",
      label: t("agenda.municipio"),
      options: [
        { value: "", label: t("agenda.todosMunicipios") },
        ...municipios.map((m) => ({ value: m, label: m })),
      ],
    },
    {
      campo: "acessibilidade",
      label: t("agenda.acessibilidade"),
      options: [
        { value: "", label: t("agenda.todaAcessibilidade") },
        ...recursos.map((r) => ({ value: r, label: r })),
      ],
    },
  ] satisfies {
    campo: keyof Filtros;
    label: string;
    options: { value: string; label: string }[];
  }[];
  return (
    <Tela titulo={t("agenda.titulo")} descricao={t("agenda.subtitulo")}>
      <View style={{ paddingHorizontal: spacing["4"], gap: spacing["2"] }}>
        <NativeUIProvider matchContents={{ vertical: true }}>
          <SearchField
            accessibilityLabel={t("agenda.busca")}
            value={filtros.busca}
            onChangeText={(value) => mudar("busca", value)}
          />
        </NativeUIProvider>
        <Acao
          label={t("agenda.filtros")}
          onPress={() => {
            Keyboard.dismiss();
            setAberto((atual) => !atual);
          }}
        />
        <Acao
          label={perto ? t("agenda.ordemData") : t("agenda.ordenarPerto")}
          onPress={() => void alternarPerto()}
        />
        {temFiltroAtivo ? (
          <Acao
            label={t("agenda.limparBusca")}
            onPress={() => {
              setFiltros(filtrosIniciais);
              setPerto(false);
            }}
          />
        ) : null}
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: cores.mutedForeground }}
        >
          {t("agenda.resultados", { count: visiveis.length })}
        </Text>
        <Text style={{ color: cores.mutedForeground, fontSize: 12 }}>
          {t("agenda.avisoFonteOficial")}
        </Text>
      </View>
      {aberto ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{ maxHeight: height * 0.5, backgroundColor: cores.background }}
          contentContainerStyle={{ padding: spacing["4"], gap: spacing["3"] }}
        >
          {campos.map(({ campo, label, options }) => (
            <View key={campo} style={{ gap: spacing["1"] }}>
              <Text style={{ color: cores.foreground, fontSize: 16 }}>
                {label}
              </Text>
              <NativeUIProvider matchContents={{ vertical: true }}>
                <Select
                  accessibilityLabel={label}
                  value={filtros[campo]}
                  options={options}
                  onValueChange={(value) => mudar(campo, value)}
                />
              </NativeUIProvider>
            </View>
          ))}
          <Acao
            label={t("agenda.limpar")}
            onPress={() => setFiltros(filtrosIniciais)}
          />
          <Acao
            label={t("agenda.verResultados")}
            onPress={() => setAberto(false)}
          />
        </ScrollView>
      ) : null}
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
