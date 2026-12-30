import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { Link, useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { Botao, Texto } from "../../agenda/componentes";
import { Tela } from "../../agenda/ui";
import { Entrada } from "../../org/Entrada";
import { useSessao } from "../../org/sessao";

/** Tela de entrada do app da Rede: apresenta a conta única, leva ao login e mostra a agenda. */
export default function Inicio() {
  const sessao = useSessao();
  const router = useRouter();
  const titulo = t("tabs.inicio");
  // `dataSet` vira `data-nav` na web; os tipos do expo-router não o conhecem.
  const navParticipar: object = { dataSet: { nav: "participar" } };
  return (
    <Tela titulo={titulo}>
      <ScrollView
        contentContainerStyle={{ gap: spacing["4"], padding: spacing["4"] }}
      >
        <Entrada>
          {sessao.estado === "dentro" ? (
            <Botao
              rotulo={t("entrada.minhaRede")}
              aoPressionar={() => router.push("/minha-rede")}
            />
          ) : null}
          <Link href="/participar" {...navParticipar}>
            <Texto papel="corpo" style={{ textDecorationLine: "underline" }}>
              {t("entrada.participar")}
            </Texto>
          </Link>
        </Entrada>
      </ScrollView>
    </Tela>
  );
}
