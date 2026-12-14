import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useAgenda } from "../../agenda/AgendaProvider";
import { Texto, TituloPagina } from "../../agenda/componentes";
import { COLUNA_MAX } from "../../agenda/layout";
import { abrirMapa, urlMapa } from "../../agenda/links";
import {
  Acao,
  EstadoAgenda,
  Paragrafo,
  useBarraDeStatusClara,
} from "../../agenda/ui";

export default function DetalheEspaco() {
  useBarraDeStatusClara();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { eventos, carregando } = useAgenda();
  const router = useRouter();
  const espaco = eventos
    .flatMap((e) => e.datas)
    .find((d) => d.espaco?.id === Number(id))?.espaco;
  return (
    <>
      <Stack.Screen
        options={{ headerShown: true, title: t("detalhe.espacoTitulo") }}
      />
      <TituloPagina titulo={espaco?.nome ?? t("detalhe.espacoTitulo")} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          padding: spacing["4"],
          gap: spacing["4"],
          paddingBottom: spacing["10"],
          width: "100%",
          maxWidth: COLUNA_MAX,
          alignSelf: "center",
        }}
        testID="espaco-screen"
      >
        <EstadoAgenda />
        {espaco ? (
          <>
            <Texto papel="display" accessibilityRole="header">
              {espaco.nome}
            </Texto>
            <Paragrafo>
              {espaco.endereco || espaco.municipio || t("detalhe.semEndereco")}
            </Paragrafo>
            {espaco.descricao ? (
              <Paragrafo>{espaco.descricao}</Paragrafo>
            ) : null}
            {urlMapa(espaco) ? (
              <Acao
                label={t("detalhe.mapa")}
                onPress={() => void abrirMapa(espaco)}
              />
            ) : (
              <Paragrafo>{t("detalhe.semCoordenadas")}</Paragrafo>
            )}
            <Texto papel="secao" accessibilityRole="header">
              {t("agenda.acessibilidade")}
            </Texto>
            <Paragrafo>
              {espaco.acessibilidade_fisica.join(" · ") ||
                t("detalhe.semRecursos")}
            </Paragrafo>
            <Texto papel="secao" accessibilityRole="header">
              {t("agenda.proximos")}
            </Texto>
            {eventos
              .filter((e) => e.datas.some((d) => d.espaco?.id === espaco.id))
              .map((e) => (
                <Acao
                  key={e.id}
                  label={e.nome}
                  onPress={() =>
                    router.push({
                      pathname: "/evento/[id]",
                      params: { id: e.id },
                    })
                  }
                />
              ))}
          </>
        ) : !carregando ? (
          <Paragrafo>{t("detalhe.semEspaco")}</Paragrafo>
        ) : null}
      </ScrollView>
    </>
  );
}
