import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { Stack, useRouter } from "expo-router";
import { View } from "react-native";
import { BotaoPilula, TituloPagina } from "../agenda/componentes";
import { useCores } from "../agenda/cores";
import { Paragrafo } from "../agenda/ui";

/** Endereço que não existe (link antigo ou digitado errado): explica e leva ao início. */
export default function NaoEncontrada() {
  const cores = useCores();
  const router = useRouter();
  return (
    <>
      <Stack.Screen
        options={{ headerShown: true, title: t("naoEncontrada.titulo") }}
      />
      <TituloPagina titulo={t("naoEncontrada.titulo")} />
      <View
        style={{
          flex: 1,
          gap: spacing["4"],
          padding: spacing["6"],
          backgroundColor: cores.background,
        }}
      >
        <Paragrafo>{t("naoEncontrada.texto")}</Paragrafo>
        <BotaoPilula
          rotulo={t("naoEncontrada.inicio")}
          aoPressionar={() => router.replace("/")}
        />
      </View>
    </>
  );
}
