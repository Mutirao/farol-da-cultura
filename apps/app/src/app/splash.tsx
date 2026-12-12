import { t } from "@farol/i18n";
import { radius, spacing } from "@farol/tokens/native";
import { useRouter } from "expo-router";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { marcarBoasVindasVistas } from "../agenda/boasVindas";
import { useCores } from "../agenda/cores";
import { CirculosSplash, LogoFarol } from "../agenda/marca";

/**
 * Boas-vindas da primeira abertura. "Entrar" só segue para o app: não há conta
 * nem login (D3); o marcador de "já vista" não guarda nenhum dado pessoal.
 */
export default function Splash() {
  const cores = useCores();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Proporções do mockup (591 x 1280): logo em 56% da largura, bloco a 24% do topo.
  const larguraLogo = Math.min(width * 0.56, height * 0.3);
  const alturaLogo = (larguraLogo / 720) * 960;
  const topoCirculos = height - width * 0.646;
  const topo = Math.max(
    insets.top + spacing["4"],
    Math.min(height * 0.244, topoCirculos - alturaLogo - 96),
  );

  async function entrar() {
    try {
      await marcarBoasVindasVistas();
    } catch {
      // Sem gravar, a tela volta na próxima abertura: incômodo, nunca bloqueio.
    }
    router.replace("/");
  }

  return (
    <View
      style={{
        flex: 1,
        overflow: "hidden",
        backgroundColor: cores.splashBackground,
      }}
    >
      <View style={{ alignItems: "center", paddingTop: topo }}>
        <LogoFarol
          variante="escuro"
          largura={larguraLogo}
          rotulo={t("sobre.nome")}
        />
        <Text
          style={{
            marginTop: spacing["4"],
            paddingHorizontal: spacing["6"],
            textAlign: "center",
            color: cores.splashForeground,
            fontSize: 17,
            fontWeight: "500",
          }}
        >
          {t("splash.tagline")}
        </Text>
      </View>
      <CirculosSplash largura={width} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("splash.entrar")}
        onPress={() => void entrar()}
        style={{
          position: "absolute",
          left: spacing["6"],
          right: spacing["6"],
          bottom: Math.max(insets.bottom, spacing["4"]) + spacing["4"],
          height: 56,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: radius["4xl"],
          backgroundColor: cores.splashButton,
        }}
      >
        <Text
          style={{
            color: cores.splashButtonForeground,
            fontSize: 17,
            fontWeight: "700",
          }}
        >
          {t("splash.entrar")}
        </Text>
      </Pressable>
    </View>
  );
}
