import { t } from "@farol/i18n";
import { Button, ListSection, NativeUIProvider } from "@farol/ui-native";
import { useRouter } from "expo-router";
import { useCores } from "../../agenda/cores";
import { abrirPagina } from "../../agenda/links";
import {
  URL_PRIVACIDADE,
  URL_TERMOS,
  urlAppStore,
  urlGooglePlay,
} from "../../agenda/paginas";
import { Tela } from "../../agenda/ui";

export default function Screen() {
  const router = useRouter();
  const cores = useCores();
  return (
    <Tela titulo={t("tabs.conta")}>
      <NativeUIProvider seedColor={cores.brandLink}>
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
          {urlGooglePlay() ? (
            <Button
              accessibilityLabel={`${t("conta.baixarApp")}: ${t("conta.lojaGooglePlay")}`}
              label={t("conta.lojaGooglePlay")}
              onPress={() => void abrirPagina(urlGooglePlay() as string)}
            />
          ) : null}
          {urlAppStore() ? (
            <Button
              accessibilityLabel={`${t("conta.baixarApp")}: ${t("conta.lojaApple")}`}
              label={t("conta.lojaApple")}
              onPress={() => void abrirPagina(urlAppStore() as string)}
            />
          ) : null}
        </ListSection>
      </NativeUIProvider>
    </Tela>
  );
}
