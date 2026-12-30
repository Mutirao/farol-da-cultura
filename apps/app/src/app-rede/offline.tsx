import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Cartao, Texto, TituloPagina } from "../agenda/componentes";
import { useCores } from "../agenda/cores";
import { Paragrafo } from "../agenda/ui";
import { Ancora } from "../org/Ancora";
import { CONTRATO } from "../org/marca";
import { TituloOffline } from "../org/TituloOffline";

// Página offline do PWA: estática, sem dados da pessoa. O service worker (/sw.js) a guarda em
// /app/offline e a mostra quando uma navegação falha sem rede. Nada do que a pessoa viu depois
// do login fica guardado. Sem `Tela`: o topo dela tem outro `<h1>`, e o juiz lê o único `h1`.

export default function Offline() {
  const cores = useCores();
  // `dataSet` vira `data-offline` na web; os tipos do React Native não o conhecem.
  const offline: object = { dataSet: { offline: "" } };
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: cores.background }}
    >
      <TituloPagina titulo={t("offline.titulo")} />
      <ScrollView
        contentContainerStyle={{ padding: spacing["4"], gap: spacing["4"] }}
      >
        <View {...offline}>
          <Cartao>
            <TituloOffline texto={t("offline.cabecalho")} />
            <Paragrafo>{t("offline.texto")}</Paragrafo>
            <Ancora
              href={`${CONTRATO.dominio.base}/`}
              rotulo={t("offline.tentar")}
            />
            <Texto papel="apoio" tom="apoio">
              {t("offline.nota")}
            </Texto>
          </Cartao>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
