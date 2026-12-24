import { t } from "@farol/i18n";
import { radius, spacing } from "@farol/tokens/native";
import { Button, Collection, NativeUIProvider } from "@farol/ui-native";
import { Image } from "expo-image";
import { Link, useFocusEffect } from "expo-router";
import { setStatusBarStyle } from "expo-status-bar";
import { type ReactNode, useCallback } from "react";
import {
  ActivityIndicator,
  Pressable,
  useWindowDimensions,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useAgenda } from "./AgendaProvider";
import {
  conviteDoEvento,
  maisDatasDoEvento,
  rotuloPreco,
  rotulosDia,
} from "./compartilhar";
import {
  ALVO_MINIMO,
  BotaoIcone,
  ColunaCentral,
  Texto,
  TituloPagina,
  Topo,
} from "./componentes";
import { useCores } from "./cores";
import {
  type DataEvento,
  datasFiltradas,
  type Evento,
  eventoSalvo,
  type Filtros,
  rotuloProcedencia,
  rotuloQuando,
} from "./dados";
import {
  type Coordenada,
  distanciaEvento,
  formatarDistancia,
} from "./distancia";
import { COLUNA_MAX } from "./layout";
import { compartilharMensagem } from "./links";

export { useCores } from "./cores";

/** Mantém a barra de status clara enquanto o topo azul está em foco. */
export function useBarraDeStatusClara() {
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
      return () => setStatusBarStyle("auto");
    }, []),
  );
}

export function Tela({
  titulo,
  descricao,
  topo,
  children,
}: {
  titulo: string;
  descricao?: string;
  /** Ferramentas da página dentro do topo azul (busca, filtros). */
  topo?: ReactNode;
  children: ReactNode;
}) {
  const cores = useCores();
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: cores.hero }}
    >
      <TituloPagina titulo={titulo} />
      <Topo titulo={titulo} descricao={descricao}>
        {topo}
      </Topo>
      <View
        style={{
          flex: 1,
          backgroundColor: cores.background,
          paddingTop: spacing["3"],
        }}
      >
        <ColunaCentral style={{ flex: 1 }}>{children}</ColunaCentral>
      </View>
    </SafeAreaView>
  );
}

export function Paragrafo({ children }: { children: ReactNode }) {
  return <Texto>{children}</Texto>;
}

export function Acao({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const cores = useCores();
  return (
    <NativeUIProvider
      seedColor={cores.brandLink}
      matchContents={{ vertical: true }}
    >
      <Button
        accessibilityLabel={label}
        label={label}
        onPress={onPress}
        disabled={disabled}
      />
    </NativeUIProvider>
  );
}

export function EstadoAgenda() {
  const { carregando, erro, recarregar } = useAgenda();
  const cores = useCores();
  return (
    <View style={{ paddingHorizontal: spacing["4"], gap: spacing["2"] }}>
      {carregando ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing["2"],
          }}
        >
          <ActivityIndicator
            color={cores.brandLink}
            accessibilityLabel={t("agenda.carregando")}
          />
          <Paragrafo>{t("agenda.carregando")}</Paragrafo>
        </View>
      ) : null}
      {erro ? (
        <>
          <Texto tom="erro" accessibilityRole="alert">
            {erro}
          </Texto>
          <Acao
            label={t("agenda.atualizar")}
            onPress={() => void recarregar()}
          />
        </>
      ) : null}
    </View>
  );
}

const chave = (evento: Evento) => String(evento.id);
export function ListaEventos({
  eventos,
  filtros,
  vazio,
  origem = null,
}: {
  eventos: Evento[];
  filtros: Filtros;
  vazio: string;
  origem?: Coordenada | null;
}) {
  const { recarregar } = useAgenda();
  const cores = useCores();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const largura = Math.min(width - insets.left - insets.right, COLUNA_MAX);
  const renderItem = useCallback(
    (evento: Evento) => (
      <CartaoEvento
        evento={evento}
        filtros={filtros}
        origem={origem}
        largura={largura}
      />
    ),
    [filtros, origem, largura],
  );
  if (!eventos.length)
    return (
      <View style={{ padding: spacing["4"] }}>
        <Paragrafo>{vazio}</Paragrafo>
      </View>
    );
  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <NativeUIProvider seedColor={cores.brandLink}>
        <Collection
          data={eventos}
          keyExtractor={chave}
          renderItem={renderItem}
          onRefresh={recarregar}
          accessibilityLabel={t("tabs.agenda")}
        />
      </NativeUIProvider>
    </View>
  );
}

function useAcoesDoEvento(evento: Evento) {
  const {
    favoritos,
    favoritarEvento,
    favoritosProntos,
    salvando,
    sitesPorFonte,
  } = useAgenda();
  return {
    salvo: eventoSalvo(evento, favoritos),
    alternarSalvo: () => {
      if (favoritosProntos && !salvando) void favoritarEvento(evento);
    },
    compartilhar: (data: DataEvento | undefined) =>
      void compartilharMensagem(conviteDoEvento(evento, data, sitesPorFonte)),
  };
}

/**
 * Cartão em linha (Início e Agenda): imagem à esquerda; quando, onde, preço e as
 * ações Compartilhar/Salvar ficam fora do link do cartão (sem botão dentro de link).
 */
export function CartaoEvento({
  evento,
  filtros,
  origem = null,
  largura,
}: {
  evento: Evento;
  filtros: Filtros;
  origem?: Coordenada | null;
  largura?: number;
}) {
  const cores = useCores();
  const { salvo, alternarSalvo, compartilhar } = useAcoesDoEvento(evento);
  // As datas do evento dentro do filtro atual: a primeira vai no cartão, as demais viram "+N datas".
  const datas = datasFiltradas(evento, filtros, new Date());
  const data = datas[0];
  const maisDatas = maisDatasDoEvento(datas.length);
  const distancia = origem ? distanciaEvento(evento, origem) : null;
  const quando = data
    ? rotuloQuando(data.inicio, data.fim, new Date(), rotulosDia())
    : t("detalhe.semDatas");
  const local = [
    data?.espaco?.nome ?? t("detalhe.semEspaco"),
    distancia !== null ? formatarDistancia(distancia) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const gratuito = data?.gratuito === true;
  const publicadoPor = rotuloProcedencia(evento);
  return (
    <View
      style={{
        // A ponte de reciclagem precisa da largura explícita para quebrar títulos longos.
        width: largura,
        paddingHorizontal: spacing["4"],
        paddingVertical: spacing["3"],
      }}
    >
      <View
        style={{
          paddingBottom: spacing["3"],
          borderBottomWidth: 1,
          borderColor: cores.border,
        }}
      >
        <Link
          href={{ pathname: "/evento/[id]", params: { id: evento.id } }}
          asChild
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t("agenda.abrir", { nome: evento.nome })}. ${quando}${maisDatas ? `. ${maisDatas}` : ""}. ${local}. ${rotuloPreco(data)}`}
            style={{ flexDirection: "row", gap: spacing["3"] }}
          >
            {evento.imagem_url ? (
              <Image
                source={{ uri: evento.imagem_url }}
                recyclingKey={String(evento.id)}
                contentFit="cover"
                transition={0}
                accessible={false}
                style={{
                  width: 112,
                  height: 112,
                  borderRadius: radius["2xl"],
                  backgroundColor: cores.muted,
                }}
              />
            ) : null}
            <View style={{ flex: 1, gap: spacing["1"] }}>
              <Texto papel="bloco" tom="tinta" numberOfLines={3}>
                {evento.nome}
              </Texto>
              <Texto papel="apoio" tom="acao" peso="600">
                {quando}
              </Texto>
              {maisDatas ? (
                <Texto papel="apoio" tom="apoio">
                  {maisDatas}
                </Texto>
              ) : null}
              <Texto papel="apoio" tom="apoio">
                {local}
              </Texto>
              {publicadoPor ? (
                <Texto papel="legenda" tom="apoio" numberOfLines={1}>
                  {t("detalhe.publicadoPor", { quem: publicadoPor })}
                </Texto>
              ) : null}
              <Texto
                papel="apoio"
                peso={gratuito ? "800" : "600"}
                numberOfLines={2}
                style={{
                  // Reserva o espaço dos dois botões (2 x 44 pt) da linha de baixo.
                  marginRight: ALVO_MINIMO * 2,
                  marginTop: spacing["1"],
                }}
                tom={gratuito ? "gratuito" : "padrao"}
              >
                {rotuloPreco(data)}
              </Texto>
            </View>
          </Pressable>
        </Link>
        <View
          style={{
            position: "absolute",
            right: 0,
            bottom: spacing["2"],
            flexDirection: "row",
          }}
        >
          <BotaoIcone
            icone="compartilhar"
            rotulo={`${t("detalhe.compartilhar")}: ${evento.nome}`}
            aoPressionar={() => compartilhar(data)}
            cor={cores.foreground}
          />
          <BotaoIcone
            icone={salvo ? "coracaoCheio" : "coracao"}
            rotulo={`${salvo ? t("detalhe.desfavoritar") : t("detalhe.favoritar")}: ${evento.nome}`}
            aoPressionar={alternarSalvo}
            cor={salvo ? cores.destructive : cores.foreground}
            selecionado={salvo}
          />
        </View>
      </View>
    </View>
  );
}

/** Cartão vertical do carrossel "Neste fim de semana": imagem em cima, coração sobre ela. */
export function CartaoCarrossel({
  evento,
  filtros,
  origem = null,
  largura,
}: {
  evento: Evento;
  filtros: Filtros;
  origem?: Coordenada | null;
  largura: number;
}) {
  const cores = useCores();
  const { salvo, alternarSalvo } = useAcoesDoEvento(evento);
  // As datas do evento dentro do filtro atual: a primeira vai no cartão, as demais viram "+N datas".
  const datas = datasFiltradas(evento, filtros, new Date());
  const data = datas[0];
  const maisDatas = maisDatasDoEvento(datas.length);
  const distancia = origem ? distanciaEvento(evento, origem) : null;
  const quando = data
    ? rotuloQuando(data.inicio, data.fim, new Date(), rotulosDia())
    : t("detalhe.semDatas");
  const local = [
    data?.espaco?.nome ?? t("detalhe.semEspaco"),
    distancia !== null ? formatarDistancia(distancia) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const gratuito = data?.gratuito === true;
  return (
    <View style={{ width: largura }}>
      <Link
        href={{ pathname: "/evento/[id]", params: { id: evento.id } }}
        asChild
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t("agenda.abrir", { nome: evento.nome })}. ${quando}${maisDatas ? `. ${maisDatas}` : ""}. ${local}. ${rotuloPreco(data)}`}
          style={{ gap: spacing["2"] }}
        >
          <Image
            source={evento.imagem_url ? { uri: evento.imagem_url } : undefined}
            contentFit="cover"
            transition={0}
            accessible={false}
            style={{
              width: largura,
              height: largura * 0.6,
              borderRadius: radius["2xl"],
              backgroundColor: cores.muted,
            }}
          />
          <Texto papel="bloco" tom="tinta" numberOfLines={2}>
            {evento.nome}
          </Texto>
          <Texto papel="apoio" tom="acao" peso="600">
            {quando}
          </Texto>
          {maisDatas ? (
            <Texto papel="apoio" tom="apoio">
              {maisDatas}
            </Texto>
          ) : null}
          <Texto papel="apoio" tom="apoio" numberOfLines={1}>
            {local}
          </Texto>
          <Texto
            papel="apoio"
            peso={gratuito ? "800" : "600"}
            tom={gratuito ? "gratuito" : "padrao"}
          >
            {rotuloPreco(data)}
          </Texto>
        </Pressable>
      </Link>
      <View
        style={{ position: "absolute", top: spacing["2"], right: spacing["2"] }}
      >
        <BotaoIcone
          icone={salvo ? "coracaoCheio" : "coracao"}
          rotulo={`${salvo ? t("detalhe.desfavoritar") : t("detalhe.favoritar")}: ${evento.nome}`}
          aoPressionar={alternarSalvo}
          cor={salvo ? cores.destructive : cores.foreground}
          selecionado={salvo}
          fundo={cores.background}
        />
      </View>
    </View>
  );
}
