import { t } from "@farol/i18n";
import { radius, spacing } from "@farol/tokens/native";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, Text, View } from "react-native";
import { useAgenda } from "../../agenda/AgendaProvider";
import { CampoBusca, Chip } from "../../agenda/componentes";
import { useCores } from "../../agenda/cores";
import {
  chipsDeFiltros,
  diaLocalDe,
  type Filtros,
  filtrar,
  filtrosDeParametros,
  filtrosIniciais,
  type RotulosFiltros,
  semAcento,
  semFiltro,
} from "../../agenda/dados";
import { type Coordenada, ordenarPorPerto } from "../../agenda/distancia";
import { FolhaFiltros } from "../../agenda/folhaFiltros";
import { Icone } from "../../agenda/icones";
import { registrarBuscaVazia } from "../../agenda/interacoes";
import {
  localizacaoConhecida,
  pedirLocalizacao,
} from "../../agenda/localizacao";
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

const formatarDiaBr = (isoDia: string) => isoDia.split("-").reverse().join("/");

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
  const { eventos, carregando, erro } = useAgenda();
  const cores = useCores();
  const [filtros, setFiltros] = useState<Filtros>(() => filtrosDaRota(params));
  const [aberto, setAberto] = useState(params.filtros === "1");
  const [origem, setOrigem] = useState<Coordenada | null>(
    localizacaoConhecida(),
  );
  const [perto, setPerto] = useState(
    params.ordem === "perto" && localizacaoConhecida() !== null,
  );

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

  async function obterLocalizacao() {
    const coordenada = await pedirLocalizacao();
    if (coordenada) setOrigem(coordenada); // negada ou indisponível: degrada sem erro
    return coordenada !== null;
  }
  async function alternarPerto() {
    if (perto) {
      setPerto(false);
      return;
    }
    if (await obterLocalizacao()) setPerto(true);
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
  const hoje = diaLocalDe(new Date().toISOString());
  const dias = [
    ...new Set(
      eventos.flatMap((e) => e.datas.map((d) => diaLocalDe(d.inicio))),
    ),
  ]
    .filter((dia) => dia >= hoje)
    .sort();

  const rotulosFiltros: RotulosFiltros = {
    periodo: {
      hoje: t("agenda.hoje"),
      hoje_amanha: t("agenda.hojeAmanha"),
      amanha: t("agenda.amanha"),
      semana: t("agenda.semana"),
      mes: t("agenda.mes"),
      fimdesemana: t("agenda.fimDeSemana"),
      embreve: t("home.emBreve"),
    },
    ingresso: { gratuito: t("agenda.gratuito"), pago: t("agenda.pago") },
    distancia: (km) =>
      km === 2
        ? t("agenda.ate2km")
        : km === 5
          ? t("agenda.ate5km")
          : t("agenda.ate10km"),
    data: formatarDiaBr,
  };
  const chips = chipsDeFiltros(filtros, rotulosFiltros);
  const limpar = () => {
    setFiltros(filtrosIniciais);
    setPerto(false);
  };

  return (
    <Tela titulo={t("agenda.titulo")}>
      <View style={{ paddingHorizontal: spacing["4"], gap: spacing["3"] }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing["3"],
          }}
        >
          <CampoBusca
            valor={filtros.busca}
            aoMudar={(busca) => setFiltros((atual) => ({ ...atual, busca }))}
            aoEnviar={Keyboard.dismiss}
            placeholder={t("agenda.busca")}
            rotulo={t("agenda.busca")}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              chips.length
                ? t("agenda.filtrosAcaoContagem", { count: chips.length })
                : t("agenda.filtros")
            }
            onPress={() => {
              Keyboard.dismiss();
              setAberto(true);
            }}
            style={{
              width: 52,
              height: 52,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: radius["2xl"],
              backgroundColor: cores.hero,
            }}
          >
            <Icone nome="filtros" cor={cores.heroForeground} tamanho={24} />
            {chips.length ? (
              <View
                style={{
                  position: "absolute",
                  top: -6,
                  right: -6,
                  minWidth: 22,
                  height: 22,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 11,
                  paddingHorizontal: spacing["1"],
                  backgroundColor: cores.sun,
                }}
              >
                <Text
                  style={{
                    color: cores.sunForeground,
                    fontSize: 12,
                    fontWeight: "800",
                  }}
                >
                  {chips.length}
                </Text>
              </View>
            ) : null}
          </Pressable>
        </View>
        {chips.length ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: spacing["2"] }}
          >
            {chips.map((chip) => (
              <Chip
                key={chip.chave}
                rotulo={chip.rotulo}
                rotuloAcessibilidade={t("agenda.removerFiltro", {
                  nome: chip.rotulo,
                })}
                aoRemover={() =>
                  setFiltros((atual) => semFiltro(atual, chip.chave))
                }
              />
            ))}
          </ScrollView>
        ) : null}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: spacing["3"],
          }}
        >
          <Text
            accessibilityLiveRegion="polite"
            style={{ flexShrink: 1, color: cores.mutedForeground }}
          >
            {visiveis.length === 1
              ? t("agenda.resultadoUm")
              : t("agenda.resultados", { count: visiveis.length })}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              perto ? t("agenda.ordemData") : t("agenda.ordenarPerto")
            }
            onPress={() => void alternarPerto()}
            hitSlop={8}
            style={{
              minHeight: 44,
              flexDirection: "row",
              alignItems: "center",
              gap: spacing["1"],
            }}
          >
            <Text
              style={{
                color: cores.brandLink,
                fontSize: 15,
                fontWeight: "600",
              }}
            >
              {perto ? t("agenda.ordenarPerto") : t("agenda.ordemData")}
            </Text>
            <Icone nome="seta" cor={cores.brandLink} tamanho={16} />
          </Pressable>
        </View>
        <Text style={{ color: cores.mutedForeground, fontSize: 12 }}>
          {t("agenda.avisoFonteOficial")}
        </Text>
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
      <FolhaFiltros
        visivel={aberto}
        aoFechar={() => setAberto(false)}
        filtros={filtros}
        aoMudar={setFiltros}
        aoLimpar={limpar}
        categorias={categorias}
        dias={dias}
        municipios={municipios}
        recursos={recursos}
        temOrigem={origem !== null}
        aoPedirLocalizacao={obterLocalizacao}
        total={visiveis.length}
      />
    </Tela>
  );
}
