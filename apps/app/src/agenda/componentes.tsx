import { t } from "@farol/i18n";
import { palette, radius, spacing } from "@farol/tokens/native";
import Head from "expo-router/head";
import { type ReactNode, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  type StyleProp,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCores } from "./cores";
import { Icone, type NomeIcone } from "./icones";
import { COLUNA_MAX } from "./layout";
import { abrirPagina } from "./links";
import {
  URL_GOOGLE_PLAY,
  URL_PRIVACIDADE,
  URL_TERMOS,
  urlAppStore,
} from "./paginas";

const ALVO_MINIMO = 44;

/** Coluna centralizada de largura máxima: em tela larga o conteúdo não estica de ponta a ponta. */
export function ColunaCentral({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        { width: "100%", maxWidth: COLUNA_MAX, alignSelf: "center" },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Título da aba/página do navegador (some fora da web); o do app já dá o nome ao final. */
export function TituloPagina({ titulo }: { titulo: string }) {
  return (
    <Head>
      {/* biome-ignore lint/correctness/noReactNativeRawText: <title> de expo-router/head é DOM (só web), não componente nativo. */}
      <title>{`${titulo} \u00b7 ${t("sobre.nome")}`}</title>
    </Head>
  );
}

/** Rodapé só da web: termos, privacidade e a origem da programação (no app ficam no Perfil). */
export function RodapeLegal() {
  const cores = useCores();
  if (Platform.OS !== "web") return null;
  const links = [
    { rotulo: t("conta.termos"), url: URL_TERMOS },
    { rotulo: t("conta.privacidade"), url: URL_PRIVACIDADE },
  ];
  const lojas = [
    { rotulo: t("conta.lojaGooglePlay"), url: URL_GOOGLE_PLAY },
    { rotulo: t("conta.lojaApple"), url: urlAppStore() },
  ].filter((l): l is { rotulo: string; url: string } => l.url !== null);
  return (
    <View style={{ gap: spacing["2"], padding: spacing["4"] }}>
      <Text style={{ color: cores.mutedForeground, fontSize: 13 }}>
        {t("agenda.dados")}
      </Text>
      {lojas.length ? (
        <>
          <Text style={{ color: cores.mutedForeground, fontSize: 13 }}>
            {t("conta.baixarApp")}
          </Text>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: spacing["4"],
            }}
          >
            {lojas.map(({ rotulo, url }) => (
              <Pressable
                key={url}
                accessibilityRole="link"
                accessibilityLabel={rotulo}
                onPress={() => void abrirPagina(url)}
                hitSlop={8}
                style={{ minHeight: ALVO_MINIMO, justifyContent: "center" }}
              >
                <Text
                  style={{
                    color: cores.brandLink,
                    fontSize: 14,
                    fontWeight: "600",
                    textDecorationLine: "underline",
                  }}
                >
                  {rotulo}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      <View
        style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing["4"] }}
      >
        {links.map(({ rotulo, url }) => (
          <Pressable
            key={url}
            accessibilityRole="link"
            accessibilityLabel={rotulo}
            onPress={() => void abrirPagina(url)}
            hitSlop={8}
            style={{ minHeight: ALVO_MINIMO, justifyContent: "center" }}
          >
            <Text
              style={{
                color: cores.brandLink,
                fontSize: 14,
                fontWeight: "600",
                textDecorationLine: "underline",
              }}
            >
              {rotulo}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Botão só de ícone com alvo de toque de 44 pt e rótulo para o leitor de tela. */
export function BotaoIcone({
  icone,
  rotulo,
  aoPressionar,
  cor,
  tamanho = 22,
  selecionado,
  fundo,
}: {
  icone: NomeIcone;
  rotulo: string;
  aoPressionar: () => void;
  cor: string;
  tamanho?: number;
  selecionado?: boolean;
  fundo?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={
        selecionado === undefined ? undefined : { selected: selecionado }
      }
      onPress={aoPressionar}
      hitSlop={8}
      style={{
        width: ALVO_MINIMO,
        height: ALVO_MINIMO,
        borderRadius: ALVO_MINIMO / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: fundo,
      }}
    >
      <Icone nome={icone} cor={cor} tamanho={tamanho} />
    </Pressable>
  );
}

export type VarianteChip = "sobreAzul" | "destaque" | "conteudo";

/**
 * Chip de atalho ou de filtro. "sobreAzul" e "destaque" vivem no cabeçalho azul;
 * "conteudo" vive no fundo da tela (selecionado = preenchido; com `aoRemover` vira
 * filtro ativo, que some ao toque).
 */
export function Chip({
  rotulo,
  aoPressionar,
  variante = "conteudo",
  selecionado = false,
  aoRemover,
  rotuloAcessibilidade,
}: {
  rotulo: string;
  aoPressionar?: () => void;
  variante?: VarianteChip;
  selecionado?: boolean;
  aoRemover?: () => void;
  rotuloAcessibilidade?: string;
}) {
  const cores = useCores();
  const preenchido = variante === "conteudo" && (selecionado || !!aoRemover);
  const fundo =
    variante === "destaque"
      ? cores.sun
      : preenchido
        ? cores.hero
        : "transparent";
  const texto =
    variante === "destaque"
      ? cores.sunForeground
      : variante === "sobreAzul" || preenchido
        ? cores.heroForeground
        : cores.foreground;
  const borda =
    variante === "sobreAzul"
      ? cores.heroForeground
      : variante === "destaque" || preenchido
        ? fundo
        : cores.input;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotuloAcessibilidade ?? rotulo}
      accessibilityState={{ selected: selecionado || !!aoRemover }}
      onPress={aoRemover ?? aoPressionar}
      hitSlop={{ top: 4, bottom: 4 }}
      style={{
        minHeight: 40,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing["2"],
        paddingHorizontal: spacing["4"],
        borderRadius: radius["4xl"],
        borderWidth: 1.5,
        borderColor: borda,
        backgroundColor: fundo,
      }}
    >
      <Text
        style={{
          color: texto,
          fontSize: 15,
          fontWeight: variante === "destaque" || preenchido ? "700" : "500",
        }}
      >
        {rotulo}
      </Text>
      {aoRemover ? <Icone nome="fechar" cor={texto} tamanho={14} /> : null}
    </Pressable>
  );
}

/** Botão em pílula: "primario" (azul, ação principal) ou "secundario" (contorno). */
export function BotaoPilula({
  rotulo,
  aoPressionar,
  variante = "primario",
  desabilitado = false,
}: {
  rotulo: string;
  aoPressionar: () => void;
  variante?: "primario" | "secundario";
  desabilitado?: boolean;
}) {
  const cores = useCores();
  const primario = variante === "primario";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ disabled: desabilitado }}
      disabled={desabilitado}
      onPress={aoPressionar}
      style={{
        minHeight: 52,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: spacing["5"],
        borderRadius: radius["4xl"],
        borderWidth: 1.5,
        borderColor: primario ? cores.hero : cores.input,
        backgroundColor: primario ? cores.hero : "transparent",
        opacity: desabilitado ? 0.5 : 1,
      }}
    >
      <Text
        style={{
          color: primario ? cores.heroForeground : cores.foreground,
          fontSize: 16,
          fontWeight: "700",
        }}
      >
        {rotulo}
      </Text>
    </Pressable>
  );
}

/** Título de seção com "Ver tudo ›" opcional. */
export function TituloSecao({
  titulo,
  aoVerTudo,
}: {
  titulo: string;
  aoVerTudo?: () => void;
}) {
  const cores = useCores();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: spacing["3"],
      }}
    >
      <Text
        accessibilityRole="header"
        style={{
          flexShrink: 1,
          color: cores.brandInk,
          fontSize: 22,
          fontWeight: "800",
        }}
      >
        {titulo}
      </Text>
      {aoVerTudo ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t("home.verTudoAcao", { secao: titulo })}
          onPress={aoVerTudo}
          hitSlop={8}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing["1"],
            minHeight: ALVO_MINIMO,
          }}
        >
          <Text
            style={{ color: cores.brandLink, fontSize: 16, fontWeight: "600" }}
          >
            {t("home.verTudo")}
          </Text>
          <Icone nome="seta" cor={cores.brandLink} tamanho={16} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Campo de busca em pílula (lupa, texto, limpar); `aoEnviar` leva à Agenda a partir do Início. */
export function CampoBusca({
  valor,
  aoMudar,
  aoEnviar,
  placeholder,
  rotulo,
  sobreAzul = false,
}: {
  valor: string;
  aoMudar: (texto: string) => void;
  aoEnviar?: () => void;
  placeholder: string;
  rotulo: string;
  sobreAzul?: boolean;
}) {
  const cores = useCores();
  const [foco, setFoco] = useState(false);
  return (
    <View
      style={{
        flex: 1,
        minHeight: 52,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing["2"],
        paddingLeft: spacing["4"],
        paddingRight: spacing["2"],
        borderRadius: radius["4xl"],
        borderWidth: foco ? 2 : 1,
        borderColor: sobreAzul
          ? foco
            ? cores.sun
            : "transparent"
          : foco
            ? cores.brandLink
            : cores.input,
        backgroundColor: sobreAzul ? palette.neutral["0"] : cores.card,
      }}
    >
      <Icone
        nome="busca"
        cor={sobreAzul ? palette.farol.plum : cores.foreground}
      />
      <TextInput
        accessibilityLabel={rotulo}
        value={valor}
        onChangeText={aoMudar}
        onSubmitEditing={aoEnviar}
        onFocus={() => setFoco(true)}
        onBlur={() => setFoco(false)}
        placeholder={placeholder}
        placeholderTextColor={
          sobreAzul ? palette.neutral["600"] : cores.mutedForeground
        }
        returnKeyType="search"
        autoCorrect={false}
        style={{
          flex: 1,
          minHeight: 48,
          fontSize: 16,
          color: sobreAzul ? palette.farol.plum : cores.foreground,
        }}
      />
      {valor ? (
        <BotaoIcone
          icone="fechar"
          rotulo={t("agenda.limparCampoBusca")}
          aoPressionar={() => aoMudar("")}
          cor={sobreAzul ? palette.farol.plum : cores.mutedForeground}
          tamanho={16}
        />
      ) : null}
    </View>
  );
}

/** Folha que sobe do rodapé (filtros, convite); fecha no fundo, no "x" e no botão voltar do Android. */
export function FolhaInferior({
  visivel,
  titulo,
  aoFechar,
  children,
}: {
  visivel: boolean;
  titulo: string;
  aoFechar: () => void;
  children: ReactNode;
}) {
  const cores = useCores();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <Modal
      visible={visivel}
      transparent
      animationType="slide"
      onRequestClose={aoFechar}
    >
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("detalhe.fechar")}
          onPress={aoFechar}
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: "rgba(0,0,0,0.45)",
          }}
        />
        <View
          accessibilityViewIsModal
          style={{
            width: "100%",
            maxWidth: COLUNA_MAX,
            alignSelf: "center",
            maxHeight: height * 0.9,
            backgroundColor: cores.background,
            borderTopLeftRadius: radius["3xl"],
            borderTopRightRadius: radius["3xl"],
            paddingTop: spacing["2"],
            paddingBottom: Math.max(insets.bottom, spacing["4"]),
          }}
        >
          <View
            style={{
              alignSelf: "center",
              width: 40,
              height: 4,
              borderRadius: 2,
              backgroundColor: cores.border,
            }}
          />
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingLeft: spacing["4"],
              paddingRight: spacing["2"],
            }}
          >
            <Text
              accessibilityRole="header"
              style={{
                flexShrink: 1,
                color: cores.brandInk,
                fontSize: 22,
                fontWeight: "800",
              }}
            >
              {titulo}
            </Text>
            <BotaoIcone
              icone="fechar"
              rotulo={t("detalhe.fechar")}
              aoPressionar={aoFechar}
              cor={cores.foreground}
            />
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}
