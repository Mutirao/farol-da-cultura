import { t } from "@farol/i18n";
import {
  control,
  radius,
  spacing,
  type TypeRole,
  typography,
} from "@farol/tokens/native";
import Head from "expo-router/head";
import { type ReactNode, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  type StyleProp,
  Text,
  TextInput,
  type TextProps,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCores } from "./cores";
import { Icone, type NomeIcone } from "./icones";
import { COLUNA_MAX, RESERVA_ABAS_WEB } from "./layout";
import { abrirPagina } from "./links";
import { FaixaGeometrica, LogoFarol } from "./marca";
import {
  URL_GOOGLE_PLAY,
  URL_PRIVACIDADE,
  URL_TERMOS,
  urlAppStore,
} from "./paginas";

export const ALVO_MINIMO = 44;

// Tom de texto → token de cor. Só os papéis da marca (ver plano de identidade).
const TONS = {
  padrao: "foreground",
  tinta: "brandInk",
  acao: "brandLink",
  apoio: "mutedForeground",
  sobre: "heroForeground",
  splash: "splashForeground",
  sol: "sunForeground",
  gratuito: "freeForeground",
  erro: "destructive",
} as const;
export type TomTexto = keyof typeof TONS;

/** Texto com papel tipográfico e tom de cor; nenhuma tela declara tamanho ou peso. */
export function Texto({
  papel = "corpo",
  tom = "padrao",
  peso,
  style,
  children,
  ...rest
}: TextProps & {
  papel?: TypeRole;
  tom?: TomTexto;
  peso?: "400" | "600" | "800";
}) {
  const cores = useCores();
  const tipo = typography[papel];
  return (
    <Text
      {...rest}
      style={[
        {
          color: cores[TONS[tom]],
          fontSize: tipo.size,
          lineHeight: tipo.lineHeight,
          fontWeight: peso ?? tipo.weight,
          letterSpacing: tipo.tracking,
          ...("uppercase" in tipo && tipo.uppercase
            ? { textTransform: "uppercase" as const }
            : {}),
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/**
 * Topo de página: barra azul com a marca (raiz) ou o título, ação à direita,
 * o que a página tem de ferramenta (busca, filtros, localização) e a faixa.
 * O mesmo esqueleto nas quatro abas.
 */
export function Topo({
  titulo,
  descricao,
  marca = false,
  acao,
  children,
}: {
  titulo: string;
  descricao?: string;
  /** Raiz mostra a logo; as demais abas mostram o título da página. */
  marca?: boolean;
  acao?: ReactNode;
  /** Ferramentas da página, abaixo do título. */
  children?: ReactNode;
}) {
  const cores = useCores();
  const { width } = useWindowDimensions();
  return (
    <View style={{ backgroundColor: cores.hero }}>
      <ColunaCentral
        style={{
          paddingTop: RESERVA_ABAS_WEB + spacing["2"],
          paddingBottom: spacing["4"],
          gap: spacing["4"],
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing["3"],
            minHeight: ALVO_MINIMO,
            paddingHorizontal: spacing["4"],
          }}
        >
          <View style={{ flex: 1, gap: spacing["1"] }}>
            {marca ? (
              <LogoFarol
                variante="claro"
                largura={112}
                rotulo={t("sobre.nome")}
              />
            ) : (
              <Texto papel="display" tom="sobre" accessibilityRole="header">
                {titulo}
              </Texto>
            )}
            {descricao ? (
              <Texto papel="apoio" tom="sobre">
                {descricao}
              </Texto>
            ) : null}
          </View>
          {acao}
        </View>
        {children ? (
          <View style={{ gap: spacing["4"] }}>{children}</View>
        ) : null}
      </ColunaCentral>
      <FaixaGeometrica largura={width} />
    </View>
  );
}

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
  if (Platform.OS !== "web") return null;
  const links = [
    { rotulo: t("conta.termos"), url: URL_TERMOS },
    { rotulo: t("conta.privacidade"), url: URL_PRIVACIDADE },
  ];
  const lojas = [
    { rotulo: t("conta.lojaGooglePlay"), url: URL_GOOGLE_PLAY },
    { rotulo: t("conta.lojaApple"), url: urlAppStore() },
  ].filter((l): l is { rotulo: string; url: string } => l.url !== null);
  const item = (rotulo: string) => (
    <Texto
      papel="legenda"
      tom="acao"
      peso="600"
      style={{ textDecorationLine: "underline" }}
    >
      {rotulo}
    </Texto>
  );
  return (
    <View style={{ gap: spacing["2"], padding: spacing["4"] }}>
      <Texto papel="legenda" tom="apoio">
        {t("agenda.dados")}
      </Texto>
      {lojas.length ? (
        <>
          <Texto papel="legenda" tom="apoio">
            {t("conta.baixarApp")}
          </Texto>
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
                {item(rotulo)}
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
            {item(rotulo)}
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
        borderRadius: radius.full,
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
  // No cabeçalho azul, o chip ativo também é preenchido: branco sobre o azul.
  const sobreAzulAtivo =
    variante === "sobreAzul" && (selecionado || !!aoRemover);
  const fundo =
    variante === "destaque"
      ? cores.sun
      : sobreAzulAtivo
        ? cores.card
        : preenchido
          ? cores.hero
          : "transparent";
  const texto =
    variante === "destaque"
      ? cores.sunForeground
      : sobreAzulAtivo
        ? cores.cardForeground
        : variante === "sobreAzul" || preenchido
          ? cores.heroForeground
          : cores.foreground;
  const borda =
    variante === "sobreAzul"
      ? sobreAzulAtivo
        ? cores.card
        : cores.heroForeground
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
        minHeight: control.sm,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing["2"],
        paddingHorizontal: spacing["4"],
        borderRadius: radius.full,
        borderWidth: 1.5,
        borderColor: borda,
        backgroundColor: fundo,
      }}
    >
      <Texto papel="apoio" peso="600" style={{ color: texto }}>
        {rotulo}
      </Texto>
      {aoRemover ? <Icone nome="fechar" cor={texto} tamanho={14} /> : null}
    </Pressable>
  );
}

/**
 * Botão em pílula. `primario` é a ação principal (azul), `secundario` o contorno,
 * `tinta` o CTA sobre o creme do splash.
 */
export function Botao({
  rotulo,
  aoPressionar,
  variante = "primario",
  tamanho = "md",
  desabilitado = false,
}: {
  rotulo: string;
  aoPressionar: () => void;
  variante?: "primario" | "secundario" | "tinta";
  tamanho?: "md" | "lg";
  desabilitado?: boolean;
}) {
  const cores = useCores();
  const preenchido = variante !== "secundario";
  const fundo =
    variante === "primario"
      ? cores.hero
      : variante === "tinta"
        ? cores.splashButton
        : "transparent";
  const frente =
    variante === "primario"
      ? cores.heroForeground
      : variante === "tinta"
        ? cores.splashButtonForeground
        : cores.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ disabled: desabilitado }}
      disabled={desabilitado}
      onPress={aoPressionar}
      style={{
        minHeight: control[tamanho],
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: spacing["4"],
        borderRadius: radius["4xl"],
        borderWidth: 1.5,
        borderColor: preenchido ? fundo : cores.input,
        backgroundColor: fundo,
        opacity: desabilitado ? 0.5 : 1,
      }}
    >
      <Texto papel="corpo" peso="600" style={{ color: frente }}>
        {rotulo}
      </Texto>
    </Pressable>
  );
}

/** Superfície de cartão: fundo `card`, contorno `border`, raio de cartão e padding de 16. */
export function Cartao({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const cores = useCores();
  return (
    <View
      style={[
        {
          gap: spacing["3"],
          padding: spacing["4"],
          borderRadius: radius["2xl"],
          borderWidth: 1,
          borderColor: cores.border,
          backgroundColor: cores.card,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Selo em pílula com ícone e texto curto (duração, classificação, acessibilidade). */
export function Selo({ icone, texto }: { icone: NomeIcone; texto: string }) {
  const cores = useCores();
  return (
    <View
      accessible
      accessibilityLabel={texto}
      style={{
        minHeight: control.sm,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing["1"],
        paddingHorizontal: spacing["3"],
        borderRadius: radius.full,
        backgroundColor: cores.muted,
      }}
    >
      <Icone nome={icone} cor={cores.mutedForeground} tamanho={16} />
      <Texto papel="apoio">{texto}</Texto>
    </View>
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
      <Texto
        papel="secao"
        tom="tinta"
        accessibilityRole="header"
        style={{ flexShrink: 1 }}
      >
        {titulo}
      </Texto>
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
          <Texto papel="corpo" tom="acao" peso="600">
            {t("home.verTudo")}
          </Texto>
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
  const corTexto = sobreAzul ? cores.cardForeground : cores.foreground;
  return (
    <View
      style={{
        flex: 1,
        minHeight: control.md,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing["2"],
        paddingLeft: spacing["4"],
        paddingRight: spacing["2"],
        borderRadius: radius.full,
        borderWidth: foco ? 2 : 1,
        borderColor: sobreAzul
          ? foco
            ? cores.sun
            : "transparent"
          : foco
            ? cores.brandLink
            : cores.input,
        backgroundColor: sobreAzul ? cores.card : cores.background,
      }}
    >
      <Icone nome="busca" cor={corTexto} />
      <TextInput
        accessibilityLabel={rotulo}
        value={valor}
        onChangeText={aoMudar}
        onSubmitEditing={aoEnviar}
        onFocus={() => setFoco(true)}
        onBlur={() => setFoco(false)}
        placeholder={placeholder}
        placeholderTextColor={cores.mutedForeground}
        returnKeyType="search"
        autoCorrect={false}
        style={{
          flex: 1,
          minHeight: ALVO_MINIMO,
          fontSize: typography.corpo.size,
          color: corTexto,
        }}
      />
      {valor ? (
        <BotaoIcone
          icone="fechar"
          rotulo={t("agenda.limparCampoBusca")}
          aoPressionar={() => aoMudar("")}
          cor={cores.mutedForeground}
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
              borderRadius: radius.full,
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
            <Texto
              papel="secao"
              tom="tinta"
              accessibilityRole="header"
              style={{ flexShrink: 1 }}
            >
              {titulo}
            </Texto>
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
