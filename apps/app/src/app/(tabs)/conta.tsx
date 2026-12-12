import { t } from "@farol/i18n";
import { Button, ListSection, NativeUIProvider } from "@farol/ui-native";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { ColunaCentral, TituloPagina } from "../../agenda/componentes";
import { RESERVA_ABAS_WEB } from "../../agenda/layout";
import { abrirPagina } from "../../agenda/links";
import { URL_PRIVACIDADE, URL_TERMOS } from "../../agenda/paginas";

export default function Screen() {
  const router = useRouter();
  return (
    <View style={{ flex: 1, paddingTop: RESERVA_ABAS_WEB }}>
      <TituloPagina titulo={t("tabs.conta")} />
      <ColunaCentral style={{ flex: 1 }}>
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
              onPress={() => void abrirPagina(URL_TERMOS)}
            />
            <Button
              accessibilityLabel={t("conta.privacidadeAcao")}
              label={t("conta.privacidade")}
              onPress={() => void abrirPagina(URL_PRIVACIDADE)}
            />
            <Button
              accessibilityLabel={t("conta.sobreAcao")}
              label={t("conta.sobre")}
              onPress={() => router.push("/sobre")}
            />
          </ListSection>
        </NativeUIProvider>
      </ColunaCentral>
    </View>
  );
}
