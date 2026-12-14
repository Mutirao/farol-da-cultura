import { t } from "@farol/i18n";
import { control, radius, spacing } from "@farol/tokens/native";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { setStatusBarStyle } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAgenda } from "../../agenda/AgendaProvider";
import { boasVindasVistas } from "../../agenda/boasVindas";
import {
  ALVO_MINIMO,
  Botao,
  BotaoIcone,
  CampoBusca,
  Chip,
  ColunaCentral,
  RodapeLegal,
  Texto,
  TituloPagina,
  TituloSecao,
} from "../../agenda/componentes";
import { useCores } from "../../agenda/cores";
import {
  aplicarPeriodo,
  filtrar,
  filtrosIniciais,
  proximosFavoritos,
} from "../../agenda/dados";
import { espacoMaisProximo, ordenarPorPerto } from "../../agenda/distancia";
import { Icone } from "../../agenda/icones";
import { RESERVA_ABAS_WEB } from "../../agenda/layout";
import { FaixaGeometrica, LogoFarol } from "../../agenda/marca";
import {
  CartaoCarrossel,
  CartaoEvento,
  EstadoAgenda,
  Paragrafo,
} from "../../agenda/ui";

const FILTROS_HOJE_AMANHA = aplicarPeriodo(filtrosIniciais, "hoje_amanha");
const FILTROS_FIM_DE_SEMANA = aplicarPeriodo(filtrosIniciais, "fimdesemana");

/** null enquanto lê o marcador; erro de leitura conta como "já vista" para nunca travar o app. */
function useBoasVindasVistas() {
  const [vistas, setVistas] = useState<boolean | null>(null);
  useEffect(() => {
    let ativo = true;
    boasVindasVistas()
      .then((valor) => ativo && setVistas(valor))
      .catch(() => ativo && setVistas(true));
    return () => {
      ativo = false;
    };
  }, []);
  return vistas;
}

type ParametrosAgenda = Record<string, string>;

export default function Inicio() {
  const {
    eventos,
    favoritos,
    favoritosProntos,
    origem,
    obterLocalizacao,
    conferirOrigem,
  } = useAgenda();
  const cores = useCores();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const boasVindas = useBoasVindasVistas();
  const [busca, setBusca] = useState("");

  // Cabeçalho azul: ícones claros na barra de status enquanto o Início está em foco.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
      conferirOrigem();
      return () => setStatusBarStyle("auto");
    }, [conferirOrigem]),
  );

  const hojeAmanha = useMemo(() => {
    const lista = filtrar(eventos, FILTROS_HOJE_AMANHA, new Date(), origem);
    return (origem ? ordenarPorPerto(lista, origem) : lista).slice(0, 4);
  }, [eventos, origem]);
  const fimDeSemana = useMemo(
    () =>
      filtrar(eventos, FILTROS_FIM_DE_SEMANA, new Date(), origem).slice(0, 8),
    [eventos, origem],
  );
  const naAgenda = useMemo(
    () => proximosFavoritos(eventos, favoritos, 3),
    [eventos, favoritos],
  );
  const lugar = useMemo(
    () => (origem ? espacoMaisProximo(eventos, origem) : null),
    [eventos, origem],
  );

  if (boasVindas === null)
    return <View style={{ flex: 1, backgroundColor: cores.hero }} />;
  if (!boasVindas) return <Redirect href="/splash" />;

  // O carimbo muda a cada toque: o Agenda reaplica os atalhos mesmo com os mesmos valores.
  const abrirAgenda = (parametros: ParametrosAgenda = {}) =>
    router.navigate({
      pathname: "/agenda",
      params: { ...parametros, n: String(Date.now()) },
    });
  async function ativarLocalizacao() {
    // O toque é o gesto: a permissão e a leitura só acontecem aqui.
    return obterLocalizacao();
  }
  async function atalhoPerto() {
    const tem = await ativarLocalizacao();
    abrirAgenda(tem ? { distancia: "2", ordem: "perto" } : {});
  }
  const larguraCarrossel = Math.min(width * 0.64, 300);
  const atalhos: {
    chave: string;
    rotulo: string;
    aoPressionar: () => void;
    destaque?: boolean;
  }[] = [
    {
      chave: "hoje",
      rotulo: t("home.hoje"),
      aoPressionar: () => abrirAgenda({ periodo: "hoje" }),
      destaque: true,
    },
    {
      chave: "fimdesemana",
      rotulo: t("home.fimDeSemana"),
      aoPressionar: () => abrirAgenda({ periodo: "fimdesemana" }),
    },
    {
      chave: "gratuito",
      rotulo: t("home.gratis"),
      aoPressionar: () => abrirAgenda({ ingresso: "gratuito" }),
    },
    {
      chave: "perto",
      rotulo: t("home.ate2km"),
      aoPressionar: () => void atalhoPerto(),
    },
    {
      chave: "embreve",
      rotulo: t("home.emBreve"),
      aoPressionar: () => abrirAgenda({ periodo: "embreve" }),
    },
  ];

  return (
    <SafeAreaView
      edges={["top"]}
      style={{ flex: 1, backgroundColor: cores.hero }}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: cores.background }}
        contentContainerStyle={{ paddingBottom: spacing["8"] }}
        keyboardShouldPersistTaps="handled"
        testID="inicio-screen"
      >
        <TituloPagina titulo={t("tabs.inicio")} />
        <View
          style={{
            backgroundColor: cores.hero,
            paddingTop: spacing["2"] + RESERVA_ABAS_WEB,
            paddingBottom: spacing["4"],
          }}
        >
          <ColunaCentral style={{ gap: spacing["4"] }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: spacing["4"],
              }}
            >
              <LogoFarol
                variante="claro"
                largura={112}
                rotulo={t("sobre.nome")}
              />
              <BotaoIcone
                icone="sino"
                rotulo={t("home.avisosAcao")}
                aoPressionar={() => router.push("/avisos")}
                cor={cores.heroForeground}
                tamanho={26}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("home.localizacaoAcao")}
              onPress={() => void ativarLocalizacao()}
              style={{
                minHeight: ALVO_MINIMO,
                flexDirection: "row",
                alignItems: "center",
                gap: spacing["2"],
                paddingHorizontal: spacing["4"],
              }}
            >
              <Icone nome="local" cor={cores.sun} tamanho={24} />
              <Texto
                papel="bloco"
                tom="sobre"
                peso="400"
                numberOfLines={1}
                style={{ flexShrink: 1 }}
              >
                {origem ? (
                  lugar ? (
                    <>
                      {`${t("home.pertoDe")} `}
                      <Texto papel="bloco" tom="sobre" peso="800">
                        {lugar.nome}
                      </Texto>
                    </>
                  ) : (
                    t("home.pertoDeVoce")
                  )
                ) : (
                  t("home.ativarLocalizacao")
                )}
              </Texto>
              <Icone nome="baixo" cor={cores.heroForeground} tamanho={18} />
            </Pressable>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing["3"],
                paddingHorizontal: spacing["4"],
              }}
            >
              <CampoBusca
                sobreAzul
                valor={busca}
                aoMudar={setBusca}
                aoEnviar={() =>
                  abrirAgenda(busca.trim() ? { busca: busca.trim() } : {})
                }
                placeholder={t("home.buscarPlaceholder")}
                rotulo={t("agenda.busca")}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("home.filtrosAcao")}
                onPress={() => abrirAgenda({ filtros: "1" })}
                style={{
                  width: control.md,
                  height: control.md,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: radius["2xl"],
                  backgroundColor: cores.card,
                }}
              >
                <Icone nome="filtros" cor={cores.cardForeground} tamanho={24} />
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                gap: spacing["2"],
                paddingHorizontal: spacing["4"],
              }}
            >
              {atalhos.map((atalho) => (
                <Chip
                  key={atalho.chave}
                  rotulo={atalho.rotulo}
                  aoPressionar={atalho.aoPressionar}
                  variante={atalho.destaque ? "destaque" : "sobreAzul"}
                />
              ))}
            </ScrollView>
          </ColunaCentral>
        </View>
        <FaixaGeometrica largura={width} />
        <ColunaCentral>
          <EstadoAgenda />

          <View style={{ gap: spacing["2"], paddingTop: spacing["5"] }}>
            <View style={{ paddingHorizontal: spacing["4"] }}>
              <TituloSecao
                titulo={
                  origem ? t("home.hojeAmanhaPerto") : t("home.hojeAmanha")
                }
                aoVerTudo={() =>
                  abrirAgenda({
                    periodo: "hoje_amanha",
                    ...(origem ? { ordem: "perto" } : {}),
                  })
                }
              />
            </View>
            {hojeAmanha.map((evento) => (
              <CartaoEvento
                key={evento.id}
                evento={evento}
                filtros={FILTROS_HOJE_AMANHA}
                origem={origem}
              />
            ))}
            {!hojeAmanha.length ? (
              <View style={{ paddingHorizontal: spacing["4"] }}>
                <Paragrafo>{t("home.semEventosHoje")}</Paragrafo>
              </View>
            ) : null}
          </View>

          <View style={{ gap: spacing["3"], paddingTop: spacing["5"] }}>
            <View style={{ paddingHorizontal: spacing["4"] }}>
              <TituloSecao
                titulo={t("home.nesteFimDeSemana")}
                aoVerTudo={() => abrirAgenda({ periodo: "fimdesemana" })}
              />
            </View>
            {fimDeSemana.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{
                  gap: spacing["3"],
                  paddingHorizontal: spacing["4"],
                }}
              >
                {fimDeSemana.map((evento) => (
                  <CartaoCarrossel
                    key={evento.id}
                    evento={evento}
                    filtros={FILTROS_FIM_DE_SEMANA}
                    origem={origem}
                    largura={larguraCarrossel}
                  />
                ))}
              </ScrollView>
            ) : (
              <View style={{ paddingHorizontal: spacing["4"] }}>
                <Paragrafo>{t("home.semEventosFimDeSemana")}</Paragrafo>
              </View>
            )}
          </View>

          <View style={{ gap: spacing["2"], paddingTop: spacing["5"] }}>
            <View style={{ paddingHorizontal: spacing["4"] }}>
              <TituloSecao titulo={t("home.naSuaAgenda")} />
            </View>
            {favoritosProntos && !naAgenda.length ? (
              <View style={{ paddingHorizontal: spacing["4"] }}>
                <Paragrafo>{t("home.semFavoritos")}</Paragrafo>
              </View>
            ) : null}
            {naAgenda.map((evento) => (
              <CartaoEvento
                key={evento.id}
                evento={evento}
                filtros={filtrosIniciais}
                origem={origem}
              />
            ))}
            <View style={{ paddingHorizontal: spacing["4"] }}>
              <Botao
                rotulo={t("home.verAgenda")}
                variante="secundario"
                aoPressionar={() => abrirAgenda()}
              />
            </View>
          </View>
          <RodapeLegal />
        </ColunaCentral>
      </ScrollView>
    </SafeAreaView>
  );
}
