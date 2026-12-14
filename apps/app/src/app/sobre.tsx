import { t } from "@farol/i18n";
import { colors, spacing } from "@farol/tokens/native";
import Constants from "expo-constants";
import { Stack } from "expo-router";
import { ScrollView, useColorScheme } from "react-native";
import { Texto, TituloPagina } from "../agenda/componentes";
import { COLUNA_MAX } from "../agenda/layout";

export default function Sobre() {
  // Fundo e cabeçalho vêm do mesmo modo dos tokens, que têm o contraste testado.
  const cores = colors[useColorScheme() === "dark" ? "dark" : "light"];
  const versao = Constants.expoConfig?.version;
  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: t("sobre.titulo"),
          headerStyle: { backgroundColor: cores.background },
          headerTintColor: cores.foreground,
        }}
      />
      <TituloPagina titulo={t("sobre.titulo")} />
      <ScrollView
        style={{ backgroundColor: cores.background }}
        contentContainerStyle={{
          padding: spacing["4"],
          gap: spacing["3"],
          width: "100%",
          maxWidth: COLUNA_MAX,
          alignSelf: "center",
        }}
        testID="sobre-screen"
      >
        <Texto papel="secao" accessibilityRole="header">
          {t("sobre.nome")}
        </Texto>
        {versao ? (
          <Texto papel="apoio" tom="apoio">
            {t("sobre.versao", { versao })}
          </Texto>
        ) : null}
        <Texto>{t("sobre.descricao")}</Texto>
        <Texto>{t("sobre.fonte")}</Texto>
        <Texto>{t("sobre.licenca")}</Texto>
      </ScrollView>
    </>
  );
}
