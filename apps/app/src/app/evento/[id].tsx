import { t } from "@farol/i18n";
import { radius, spacing } from "@farol/tokens/native";
import { NativeUIProvider, Toggle } from "@farol/ui-native";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Share, Text, View } from "react-native";
import { useAgenda } from "../../agenda/AgendaProvider";
import { mensagemConvite } from "../../agenda/convite";
import {
  chaveEvento,
  eventoJaIniciou,
  formatarData,
  formatarDataLonga,
  type ModoRota,
  urlConviteEvento,
  urlEventoInstitucional,
} from "../../agenda/dados";
import { distanciaEvento, formatarDistancia } from "../../agenda/distancia";
import {
  enviarAvaliacaoEvento,
  registrarEventoUso,
  TEMAS_AVALIACAO,
  type TemaAvaliacao,
} from "../../agenda/interacoes";
import {
  abrirComoChegar,
  abrirPagina,
  abrirRotaModo,
} from "../../agenda/links";
import { localizacaoConhecida } from "../../agenda/localizacao";
import { Acao, EstadoAgenda, Paragrafo, useCores } from "../../agenda/ui";

function AvaliacaoEvento({ eventoId }: { eventoId: number }) {
  const cores = useCores();
  const [nota, setNota] = useState<number | null>(null);
  const [tema, setTema] = useState<TemaAvaliacao | null>(null);
  const [consentimento, setConsentimento] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const [erro, setErro] = useState(false);

  async function enviar() {
    if (!nota || !consentimento || enviando) return;
    setEnviando(true);
    setErro(false);
    const ok = await enviarAvaliacaoEvento({
      eventoId,
      nota,
      tema,
      consentimento,
    });
    setEnviando(false);
    if (ok) setEnviada(true);
    else setErro(true);
  }

  return (
    <View
      style={{
        padding: spacing["4"],
        gap: spacing["3"],
        backgroundColor: cores.muted,
        borderRadius: radius.md,
      }}
    >
      <Text
        accessibilityRole="header"
        style={{ fontSize: 20, color: cores.foreground, fontWeight: "600" }}
      >
        {t("detalhe.avaliacaoTitulo")}
      </Text>
      {enviada ? (
        <Paragrafo>{t("detalhe.avaliacaoEnviada")}</Paragrafo>
      ) : (
        <>
          <Paragrafo>{t("detalhe.avaliacaoIntro")}</Paragrafo>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: spacing["2"],
            }}
          >
            {[1, 2, 3, 4, 5].map((valor) => {
              const ativo = nota === valor;
              return (
                <Pressable
                  key={valor}
                  accessibilityRole="button"
                  accessibilityState={{ selected: ativo }}
                  accessibilityLabel={t("detalhe.avaliacaoNota", {
                    nota: valor,
                  })}
                  onPress={() => setNota(valor)}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: ativo ? cores.primary : cores.border,
                    backgroundColor: ativo ? cores.primary : cores.card,
                    paddingHorizontal: spacing["3"],
                  }}
                >
                  <Text
                    style={{
                      color: ativo ? cores.primaryForeground : cores.foreground,
                      fontWeight: "700",
                      fontSize: 16,
                    }}
                  >
                    {valor}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={{ color: cores.foreground, fontSize: 15 }}>
            {t("detalhe.avaliacaoTema")}
          </Text>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: spacing["2"],
            }}
          >
            {TEMAS_AVALIACAO.map((item) => {
              const ativo = tema === item;
              const label = t(`detalhe.avaliacaoTema_${item}`);
              return (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  accessibilityState={{ selected: ativo }}
                  accessibilityLabel={label}
                  onPress={() => setTema(ativo ? null : item)}
                  style={{
                    minHeight: 40,
                    justifyContent: "center",
                    borderRadius: radius["4xl"],
                    borderWidth: 1,
                    borderColor: ativo ? cores.primary : cores.border,
                    backgroundColor: ativo ? cores.primary : cores.card,
                    paddingHorizontal: spacing["3"],
                    paddingVertical: spacing["1"],
                  }}
                >
                  <Text
                    style={{
                      color: ativo ? cores.primaryForeground : cores.foreground,
                      fontSize: 14,
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <NativeUIProvider matchContents={{ vertical: true }}>
            <Toggle
              accessibilityLabel={t("detalhe.avaliacaoConsentimento")}
              value={consentimento}
              onValueChange={setConsentimento}
            />
          </NativeUIProvider>
          {erro ? (
            <Text
              accessibilityRole="alert"
              style={{ color: cores.destructive }}
            >
              {t("detalhe.avaliacaoErro")}
            </Text>
          ) : null}
          <Acao
            label={t("detalhe.avaliacaoEnviar")}
            disabled={!nota || !consentimento || enviando}
            onPress={() => void enviar()}
          />
        </>
      )}
    </View>
  );
}

export default function DetalheEvento() {
  const { id, src, polo } = useLocalSearchParams<{
    id: string;
    src?: string;
    polo?: string;
  }>();
  const {
    eventos,
    sitesPorFonte,
    favoritos,
    favoritar,
    favoritosProntos,
    salvando,
    carregando,
  } = useAgenda();
  const cores = useCores();
  const router = useRouter();
  const evento = eventos.find((e) => e.id === Number(id));
  const usoRegistrado = useRef(false);

  useEffect(() => {
    if (!evento || usoRegistrado.current) return;
    if (src === "qr" || src === "convite") {
      usoRegistrado.current = true;
      const poloAlvo =
        typeof polo === "string" && polo.trim()
          ? polo.trim()
          : (evento.datas[0]?.espaco?.nome ?? null);
      void registrarEventoUso({
        tipo: src,
        eventoId: evento.id,
        polo: poloAlvo,
      });
    }
  }, [evento, src, polo]);

  const cabecalho = (
    <Stack.Screen options={{ headerShown: true, title: t("detalhe.titulo") }} />
  );
  if (!evento)
    return (
      <View style={{ flex: 1 }}>
        {cabecalho}
        <EstadoAgenda />
        {!carregando ? (
          <>
            <Paragrafo>{t("detalhe.naoEncontrado")}</Paragrafo>
            <Acao
              label={t("detalhe.voltar")}
              onPress={() => router.replace("/agenda")}
            />
          </>
        ) : null}
      </View>
    );
  const salvo = favoritos.includes(chaveEvento(evento));
  const datas = [...evento.datas].sort(
    (a, b) => Date.parse(a.inicio) - Date.parse(b.inicio),
  );
  const urlFonte = urlEventoInstitucional(evento, sitesPorFonte);
  const urlConvite = urlConviteEvento(
    evento,
    sitesPorFonte,
    process.env.EXPO_PUBLIC_WEB_URL,
  );
  const primeiraData = datas[0];
  const espacoPrincipal = primeiraData?.espaco ?? null;
  const origemConhecida = localizacaoConhecida();
  const distancia =
    espacoPrincipal && origemConhecida
      ? distanciaEvento(evento, origemConhecida)
      : null;
  const convite = mensagemConvite(t("detalhe.compartilharChamada"), [
    primeiraData
      ? t("detalhe.compartilharQuando", {
          quando: formatarData(primeiraData.inicio),
          nome: evento.nome,
        })
      : evento.nome,
    primeiraData?.espaco
      ? t("detalhe.compartilharLocal", { local: primeiraData.espaco.nome })
      : null,
    primeiraData
      ? t("detalhe.compartilharIngresso", {
          ingresso:
            primeiraData.gratuito === true
              ? t("agenda.gratuito")
              : (primeiraData.preco ?? t("detalhe.semPreco")),
        })
      : null,
    urlConvite,
    t("detalhe.compartilharAssinatura"),
  ]);
  const modosRota: { modo: ModoRota; label: string }[] = [
    { modo: "walking", label: t("detalhe.rotaPe") },
    { modo: "transit", label: t("detalhe.rotaOnibus") },
    { modo: "driving", label: t("detalhe.rotaCarro") },
  ];
  function acionarRota(modo: ModoRota) {
    if (!espacoPrincipal || !evento) return;
    void registrarEventoUso({
      tipo: "rota",
      eventoId: evento.id,
      polo: espacoPrincipal.nome,
    });
    void abrirRotaModo(espacoPrincipal, modo);
  }
  async function compartilhar() {
    try {
      await Share.share({ message: convite });
    } catch {
      Alert.alert(t("detalhe.compartilhar"), t("detalhe.falhaLink"));
    }
  }
  return (
    <>
      {cabecalho}
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          padding: spacing["4"],
          paddingBottom: spacing["10"],
          gap: spacing["4"],
        }}
        testID="evento-screen"
      >
        {evento.imagem_url ? (
          <Image
            source={{ uri: evento.imagem_url }}
            contentFit="contain"
            accessibilityLabel={evento.nome}
            style={{
              height: 250,
              borderRadius: radius.md,
              backgroundColor: cores.muted,
            }}
          />
        ) : null}
        <Text
          accessibilityRole="header"
          style={{ color: cores.foreground, fontSize: 26, fontWeight: "700" }}
        >
          {evento.nome}
        </Text>
        <Text style={{ color: cores.primary, fontSize: 16 }}>
          {evento.categorias.map((c) => c.categorias.nome).join(" · ")}
        </Text>
        {primeiraData ? (
          <View
            accessible
            accessibilityLabel={[
              formatarDataLonga(primeiraData.inicio),
              primeiraData.gratuito === true
                ? t("agenda.gratuito")
                : (primeiraData.preco ?? t("detalhe.semPreco")),
              primeiraData.espaco?.nome ?? t("detalhe.semEspaco"),
              evento.classificacao_etaria
                ? t("detalhe.classificacao", {
                    valor: evento.classificacao_etaria,
                  })
                : "",
            ]
              .filter(Boolean)
              .join(", ")}
            style={{
              padding: spacing["3"],
              gap: spacing["2"],
              backgroundColor: cores.muted,
              borderRadius: radius.md,
            }}
          >
            <Text
              accessibilityRole="header"
              style={{
                color: cores.highlight,
                fontSize: 19,
                fontWeight: "700",
              }}
            >
              {formatarDataLonga(primeiraData.inicio)}
            </Text>
            {primeiraData.fim ? (
              <Paragrafo>
                {t("detalhe.fim", { data: formatarData(primeiraData.fim) })}
              </Paragrafo>
            ) : null}
            <Paragrafo>
              {primeiraData.gratuito === true
                ? t("agenda.gratuito")
                : (primeiraData.preco ?? t("detalhe.semPreco"))}
            </Paragrafo>
            <Paragrafo>
              {[primeiraData.espaco?.nome, primeiraData.espaco?.municipio]
                .filter(Boolean)
                .join(" · ") || t("detalhe.semEspaco")}
            </Paragrafo>
            {distancia !== null ? (
              <Paragrafo>{formatarDistancia(distancia)}</Paragrafo>
            ) : null}
            {evento.classificacao_etaria ? (
              <Paragrafo>
                {t("detalhe.classificacao", {
                  valor: evento.classificacao_etaria,
                })}
              </Paragrafo>
            ) : null}
            {espacoPrincipal ? (
              <View style={{ gap: spacing["2"] }}>
                <Text
                  accessibilityRole="header"
                  style={{
                    color: cores.foreground,
                    fontSize: 16,
                    fontWeight: "600",
                  }}
                >
                  {t("detalhe.rotasTitulo")}
                </Text>
                <Acao
                  label={t("detalhe.comoChegar", {
                    nome: espacoPrincipal.nome,
                  })}
                  onPress={() => {
                    void registrarEventoUso({
                      tipo: "rota",
                      eventoId: evento.id,
                      polo: espacoPrincipal.nome,
                    });
                    void abrirComoChegar(espacoPrincipal);
                  }}
                />
                {modosRota.map(({ modo, label }) => (
                  <Acao
                    key={modo}
                    label={label}
                    onPress={() => acionarRota(modo)}
                  />
                ))}
                <Text style={{ color: cores.mutedForeground, fontSize: 13 }}>
                  {t("detalhe.avisoUltimoOnibus")}
                </Text>
              </View>
            ) : null}
          </View>
        ) : (
          <Paragrafo>
            {evento.classificacao_etaria
              ? t("detalhe.classificacao", {
                  valor: evento.classificacao_etaria,
                })
              : t("detalhe.semClassificacao")}
          </Paragrafo>
        )}
        <Acao
          label={salvo ? t("detalhe.desfavoritar") : t("detalhe.favoritar")}
          disabled={!favoritosProntos || salvando}
          onPress={() => void favoritar(chaveEvento(evento))}
        />
        <Text
          accessibilityRole="header"
          style={{ fontSize: 20, color: cores.foreground, fontWeight: "600" }}
        >
          {t("detalhe.descricao")}
        </Text>
        <Paragrafo>
          {evento.descricao_longa ||
            evento.descricao_curta ||
            t("detalhe.semDescricao")}
        </Paragrafo>
        <Text
          accessibilityRole="header"
          style={{ fontSize: 20, color: cores.foreground, fontWeight: "600" }}
        >
          {t("detalhe.programacao")}
        </Text>
        {!datas.length ? <Paragrafo>{t("detalhe.semDatas")}</Paragrafo> : null}
        {datas.map((data) => (
          <View
            key={data.id}
            style={{
              padding: spacing["3"],
              gap: spacing["2"],
              backgroundColor: cores.muted,
              borderRadius: radius.md,
            }}
          >
            <Text
              style={{
                color: cores.highlight,
                fontSize: 18,
                fontWeight: "600",
              }}
            >
              {formatarData(data.inicio)}
            </Text>
            {data.fim ? (
              <Paragrafo>
                {t("detalhe.fim", { data: formatarData(data.fim) })}
              </Paragrafo>
            ) : null}
            <Paragrafo>
              {data.gratuito === true
                ? t("agenda.gratuito")
                : (data.preco ?? t("detalhe.semPreco"))}
            </Paragrafo>
            <Paragrafo>{data.espaco?.nome ?? t("detalhe.semEspaco")}</Paragrafo>
            {data.espaco ? (
              <>
                <Paragrafo>
                  {data.espaco.endereco ||
                    data.espaco.municipio ||
                    t("detalhe.semEndereco")}
                </Paragrafo>
                <Acao
                  label={t("detalhe.abrirEspaco", { nome: data.espaco.nome })}
                  onPress={() => {
                    if (!data.espaco) return;
                    router.push({
                      pathname: "/espaco/[id]",
                      params: { id: data.espaco.id },
                    });
                  }}
                />
              </>
            ) : null}
          </View>
        ))}
        {eventoJaIniciou(evento) ? (
          <AvaliacaoEvento eventoId={evento.id} />
        ) : null}
        <Acao
          label={t("detalhe.compartilhar")}
          onPress={() => void compartilhar()}
        />
        {urlFonte ? (
          <Acao
            label={t("detalhe.fonte")}
            onPress={() => void abrirPagina(urlFonte)}
          />
        ) : null}
      </ScrollView>
    </>
  );
}
