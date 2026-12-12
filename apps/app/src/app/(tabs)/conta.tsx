import { t } from "@farol/i18n";
import { Button, ListSection, NativeUIProvider } from "@farol/ui-native";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { RESERVA_ABAS_WEB } from "../../agenda/layout";
import { abrirPagina } from "../../agenda/links";

// As mesmas páginas que o app existente abre no perfil.
const TERMOS = "https://farol.mutirao.org.br/termo-de-uso";
const PRIVACIDADE = "https://farol.mutirao.org.br/politica-de-privacidade";

export default function Screen() {
  const router = useRouter();
  return (
    <View style={{ flex: 1, paddingTop: RESERVA_ABAS_WEB }}>
      <NativeUIProvider>
        <ListSection
          accessibilityLabel={t("conta.secao")}
          testID="conta-screen"
        >
          <Button
            accessibilityLabel={t("conta.avisosAcao")}
            label={t("conta.avisos")}
            onPress={() => router.push("/avisos")}
          />
          <Button
            accessibilityLabel={t("conta.termosAcao")}
            label={t("conta.termos")}
            onPress={() => void abrirPagina(TERMOS)}
          />
          <Button
            accessibilityLabel={t("conta.privacidadeAcao")}
            label={t("conta.privacidade")}
            onPress={() => void abrirPagina(PRIVACIDADE)}
          />
          <Button
            accessibilityLabel={t("conta.sobreAcao")}
            label={t("conta.sobre")}
            onPress={() => router.push("/sobre")}
          />
        </ListSection>
      </NativeUIProvider>
    </View>
  );
}
