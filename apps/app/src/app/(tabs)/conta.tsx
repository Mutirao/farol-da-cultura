import { t } from "@farol/i18n";
import { Button, ListSection, NativeUIProvider } from "@farol/ui-native";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { ColunaCentral, TituloPagina } from "../../agenda/componentes";
import { RESERVA_ABAS_WEB } from "../../agenda/layout";
import { abrirPagina } from "../../agenda/links";
import {
  URL_GOOGLE_PLAY,
  URL_PRIVACIDADE,
  URL_TERMOS,
  urlAppStore,
} from "../../agenda/paginas";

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
            <Button
              accessibilityLabel={`${t("conta.baixarApp")}: ${t("conta.lojaGooglePlay")}`}
              label={t("conta.lojaGooglePlay")}
              onPress={() => void abrirPagina(URL_GOOGLE_PLAY)}
            />
            {urlAppStore() ? (
              <Button
                accessibilityLabel={`${t("conta.baixarApp")}: ${t("conta.lojaApple")}`}
                label={t("conta.lojaApple")}
                onPress={() => void abrirPagina(urlAppStore() as string)}
              />
            ) : null}
          </ListSection>
        </NativeUIProvider>
      </ColunaCentral>
    </View>
  );
}
