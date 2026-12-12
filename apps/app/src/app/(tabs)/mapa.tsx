import { t } from "@farol/i18n";
import { radius, spacing } from "@farol/tokens/native";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useAgenda } from "../../agenda/AgendaProvider";
import { AlternarOrdem, BarraFiltros } from "../../agenda/barraFiltros";
import { BotaoPilula } from "../../agenda/componentes";
import { useCores } from "../../agenda/cores";
import { formatarDistancia } from "../../agenda/distancia";
import { espacosComEventos } from "../../agenda/espacos";
import { Icone } from "../../agenda/icones";
import { abrirMapa } from "../../agenda/links";
import { EstadoAgenda, Paragrafo, Tela } from "../../agenda/ui";

/**
 * Espaços com coordenadas que recebem os eventos filtrados. Até haver mapa embutido
 * (H5/ADR-0003), cada espaço abre no app de mapas do aparelho.
 */
export default function Mapa() {
  const { eventos, carregando, erro, filtros, origem, perto, conferirOrigem } =
    useAgenda();
  const router = useRouter();
  const cores = useCores();
  // A busca e os filtros são os da Agenda (contexto compartilhado, R1).
  useFocusEffect(useCallback(conferirOrigem, [conferirOrigem]));
  const espacos = useMemo(
    () => espacosComEventos(eventos, filtros, origem, perto),
    [eventos, filtros, origem, perto],
  );
  return (
    <Tela titulo={t("mapa.titulo")}>
      <View style={{ paddingHorizontal: spacing["4"], gap: spacing["3"] }}>
        <BarraFiltros
          rotuloVer={
            espacos.length === 1
              ? t("mapa.verEspacoUm")
              : t("mapa.verEspacos", { count: espacos.length })
          }
        />
        <AlternarOrdem
          contagem={
            espacos.length === 1
              ? t("mapa.resultadoUm")
              : t("mapa.resultados", { count: espacos.length })
          }
        />
      </View>
      <EstadoAgenda />
      <ScrollView
        testID="mapa-lista"
        contentContainerStyle={{
          padding: spacing["4"],
          gap: spacing["4"],
          paddingBottom: spacing["10"],
        }}
      >
        <Paragrafo>{t("mapa.aviso")}</Paragrafo>
        {!carregando && !erro && !espacos.length ? (
          <Paragrafo>{t("mapa.vazio")}</Paragrafo>
        ) : null}
        {espacos.map(({ espaco, eventos: doEspaco, km }) => {
          const endereco =
            espaco.endereco || espaco.municipio || t("detalhe.semEndereco");
          return (
            <View
              key={espaco.id}
              style={{
                gap: spacing["2"],
                padding: spacing["4"],
                borderRadius: radius["2xl"],
                borderWidth: 1,
                borderColor: cores.border,
                backgroundColor: cores.card,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("detalhe.abrirEspaco", {
                  nome: espaco.nome,
                })}
                onPress={() =>
                  router.push({
                    pathname: "/espaco/[id]",
                    params: { id: espaco.id },
                  })
                }
                style={{ gap: spacing["1"] }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing["2"],
                  }}
                >
                  <Icone nome="local" cor={cores.brandLink} tamanho={22} />
                  <Text
                    accessibilityRole="header"
                    style={{
                      flex: 1,
                      color: cores.brandInk,
                      fontSize: 19,
                      fontWeight: "800",
                    }}
                  >
                    {espaco.nome}
                  </Text>
                  <Icone nome="seta" cor={cores.mutedForeground} tamanho={16} />
                </View>
                <Text style={{ color: cores.mutedForeground, fontSize: 15 }}>
                  {[endereco, km !== null ? formatarDistancia(km) : null]
                    .filter(Boolean)
                    .join(" \u00b7 ")}
                </Text>
                <Text
                  style={{
                    color: cores.brandLink,
                    fontSize: 15,
                    fontWeight: "600",
                  }}
                >
                  {doEspaco.length === 1
                    ? t("mapa.programacaoUm")
                    : t("mapa.programacao", { count: doEspaco.length })}
                </Text>
              </Pressable>
              <BotaoPilula
                rotulo={t("detalhe.mapa")}
                variante="secundario"
                aoPressionar={() => void abrirMapa(espaco)}
              />
            </View>
          );
        })}
      </ScrollView>
    </Tela>
  );
}
