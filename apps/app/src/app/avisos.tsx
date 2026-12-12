import { t } from "@farol/i18n";
import { radius, spacing } from "@farol/tokens/native";
import { Stack, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { TituloPagina } from "../agenda/componentes";
import { formatarData } from "../agenda/dados";
import { type AvisoPublico, buscarAvisosPublicos } from "../agenda/interacoes";
import { COLUNA_MAX } from "../agenda/layout";
import { Acao, Paragrafo, useCores } from "../agenda/ui";

export default function Avisos() {
  const cores = useCores();
  const router = useRouter();
  const [avisos, setAvisos] = useState<AvisoPublico[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);

  const carregar = useCallback(async (signal?: AbortSignal) => {
    setCarregando(true);
    setErro(false);
    try {
      const lista = await buscarAvisosPublicos(undefined, undefined, signal);
      setAvisos(lista);
    } catch {
      if (!signal?.aborted) setErro(true);
    } finally {
      if (!signal?.aborted) setCarregando(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void carregar(controller.signal);
    return () => controller.abort();
  }, [carregar]);

  return (
    <>
      <Stack.Screen
        options={{ headerShown: true, title: t("avisos.titulo") }}
      />
      <TituloPagina titulo={t("avisos.titulo")} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          padding: spacing["4"],
          paddingBottom: spacing["10"],
          gap: spacing["4"],
          width: "100%",
          maxWidth: COLUNA_MAX,
          alignSelf: "center",
        }}
        testID="avisos-screen"
      >
        <Paragrafo>{t("avisos.subtitulo")}</Paragrafo>
        <Text style={{ color: cores.mutedForeground, fontSize: 14 }}>
          {t("avisos.limitacaoOficial")}
        </Text>
        {carregando ? <Paragrafo>{t("avisos.carregando")}</Paragrafo> : null}
        {erro ? (
          <View style={{ gap: spacing["2"] }}>
            <Text
              accessibilityRole="alert"
              style={{ color: cores.destructive }}
            >
              {t("avisos.erro")}
            </Text>
            <Acao
              label={t("avisos.atualizar")}
              onPress={() => void carregar()}
            />
          </View>
        ) : null}
        {!carregando && !erro && avisos.length === 0 ? (
          <Paragrafo>{t("avisos.vazio")}</Paragrafo>
        ) : null}
        {avisos.map((aviso) => (
          <View
            key={aviso.id}
            style={{
              backgroundColor: cores.card,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: cores.border,
              padding: spacing["4"],
              gap: spacing["2"],
            }}
          >
            <Text
              style={{
                color: cores.highlight,
                fontWeight: "700",
                fontSize: 13,
              }}
            >
              {t(`avisos.tipo_${aviso.tipo}`)}
            </Text>
            <Text
              accessibilityRole="header"
              style={{
                color: cores.cardForeground,
                fontSize: 18,
                fontWeight: "700",
              }}
            >
              {aviso.titulo}
            </Text>
            <Paragrafo>{aviso.mensagem}</Paragrafo>
            {aviso.polo ? (
              <Text style={{ color: cores.mutedForeground, fontSize: 14 }}>
                {t("avisos.polo", { polo: aviso.polo })}
              </Text>
            ) : null}
            <Text style={{ color: cores.mutedForeground, fontSize: 13 }}>
              {t("avisos.publicadoEm", {
                data: formatarData(aviso.publicado_em),
              })}
            </Text>
            {aviso.evento_id ? (
              <Acao
                label={t("detalhe.titulo")}
                onPress={() =>
                  router.push({
                    pathname: "/evento/[id]",
                    params: { id: aviso.evento_id as number },
                  })
                }
              />
            ) : null}
          </View>
        ))}
      </ScrollView>
    </>
  );
}
