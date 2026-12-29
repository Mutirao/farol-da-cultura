import { t } from "@farol/i18n";
import { radius, spacing } from "@farol/tokens/native";
import { Stack, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useAgenda } from "../agenda/AgendaProvider";
import { Texto, TituloPagina } from "../agenda/componentes";
import { formatarData } from "../agenda/dados";
import { type AvisoPublico, buscarAvisosPublicos } from "../agenda/interacoes";
import { COLUNA_MAX } from "../agenda/layout";
import { Acao, Paragrafo, useBarraDeStatusClara, useCores } from "../agenda/ui";
import { avisoNoRecorte } from "../org/recorte";

export default function Avisos() {
  useBarraDeStatusClara();
  const cores = useCores();
  const router = useRouter();
  const { eventoPorId } = useAgenda();
  const [todos, setAvisos] = useState<AvisoPublico[]>([]);
  const avisos = todos.filter((aviso) =>
    avisoNoRecorte(aviso, (id) => eventoPorId(id) !== undefined),
  );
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
        <Texto papel="legenda" tom="apoio">
          {t("avisos.limitacaoOficial")}
        </Texto>
        {carregando ? <Paragrafo>{t("avisos.carregando")}</Paragrafo> : null}
        {erro ? (
          <View style={{ gap: spacing["2"] }}>
            <Texto tom="erro" accessibilityRole="alert">
              {t("avisos.erro")}
            </Texto>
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
            <Texto
              papel="sobrancelha"
              tom="padrao"
              style={{ color: cores.highlight }}
            >
              {t(`avisos.tipo_${aviso.tipo}`)}
            </Texto>
            <Texto papel="bloco" accessibilityRole="header">
              {aviso.titulo}
            </Texto>
            <Paragrafo>{aviso.mensagem}</Paragrafo>
            {aviso.polo ? (
              <Texto papel="apoio" tom="apoio">
                {t("avisos.polo", { polo: aviso.polo })}
              </Texto>
            ) : null}
            <Texto papel="legenda" tom="apoio">
              {t("avisos.publicadoEm", {
                data: formatarData(aviso.publicado_em),
              })}
            </Texto>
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
