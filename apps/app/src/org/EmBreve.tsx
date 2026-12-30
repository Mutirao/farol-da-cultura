import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import type { RotaDeAba } from "@farol/tokens/org";
import { View } from "react-native";
import { Paragrafo, Tela } from "../agenda/ui";
import { CONTRATO } from "./marca";

/** Tela provisória de uma aba do contrato que ainda não tem conteúdo (plano do app único). */
export function EmBreve({ rota }: { rota: RotaDeAba }) {
  const titulo = CONTRATO.abas.find((a) => a.rota === rota)?.rotulo ?? "";
  // `dataSet` vira `data-em-breve` na web; os tipos do React Native não o conhecem.
  const marcador: object = { dataSet: { emBreve: rota } };
  return (
    <Tela titulo={titulo}>
      <View {...marcador} style={{ padding: spacing["4"] }}>
        <Paragrafo>{t("tabs.emBreve")}</Paragrafo>
      </View>
    </Tela>
  );
}
