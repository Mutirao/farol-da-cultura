import { t } from "@farol/i18n";
import { control, radius, spacing, typography } from "@farol/tokens/native";
import { NativeUIProvider, Toggle } from "@farol/ui-native";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useAgenda } from "../../agenda/AgendaProvider";
import {
  conviteDoEvento,
  linkDoEvento,
  rotuloPreco,
  rotulosDia,
} from "../../agenda/compartilhar";
import {
  Botao,
  BotaoIcone,
  Cartao,
  FolhaInferior,
  Selo,
  Texto,
  TituloPagina,
} from "../../agenda/componentes";
import { useCores } from "../../agenda/cores";
import {
  type DataEvento,
  duracaoMinutos,
  type Espaco,
  eventoJaIniciou,
  eventoSalvo,
  formatarData,
  type ModoRota,
  membroIniciado,
  rotuloDiaCompleto,
  rotuloDuracao,
  rotuloHora,
  rotuloProcedencia,
  rotuloQuando,
  urlEventoInstitucional,
} from "../../agenda/dados";
import { distanciaEvento, formatarDistancia } from "../../agenda/distancia";
import { Icone, type NomeIcone } from "../../agenda/icones";
import {
  enviarAvaliacaoEvento,
  registrarEventoUso,
  TEMAS_AVALIACAO,
  type TemaAvaliacao,
} from "../../agenda/interacoes";
import { COLUNA_MAX } from "../../agenda/layout";
import {
  abrirComoChegar,
  abrirPagina,
  abrirRotaModo,
  abrirWhatsApp,
  compartilharMensagem,
  copiarTexto,
  textoEndereco,
} from "../../agenda/links";
import { localizacaoConhecida } from "../../agenda/localizacao";
import {
  Acao,
  EstadoAgenda,
  Paragrafo,
  useBarraDeStatusClara,
} from "../../agenda/ui";

/** Aviso curto de "copiado": some sozinho e nunca dispara depois de sair da tela. */
function useAvisoTemporario() {
  const [aviso, setAviso] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return [
    aviso,
    (texto: string) => {
      setAviso(texto);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setAviso(null), 2500);
    },
  ] as const;
}

function Bloco({
  icone,
  titulo,
  children,
}: {
  icone?: NomeIcone;
  titulo: string;
  children: ReactNode;
}) {
  const cores = useCores();
  return (
    <Cartao>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing["2"],
        }}
      >
        {icone ? <Icone nome={icone} cor={cores.brandLink} /> : null}
        <Texto papel="bloco" tom="tinta" accessibilityRole="header">
          {titulo}
        </Texto>
      </View>
      {children}
    </Cartao>
  );
}

function BotaoAcao({
  icone,
  rotulo,
  aoPressionar,
  ativo = false,
}: {
  icone: NomeIcone;
  rotulo: string;
  aoPressionar: () => void;
  ativo?: boolean;
}) {
  const cores = useCores();
  const frente = ativo ? cores.heroForeground : cores.brandLink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ selected: ativo }}
      onPress={aoPressionar}
      style={{
        flex: 1,
        minHeight: 76,
        alignItems: "center",
        justifyContent: "center",
        gap: spacing["1"],
        paddingHorizontal: spacing["1"],
        borderRadius: radius["2xl"],
        borderWidth: 1.5,
        borderColor: cores.hero,
        backgroundColor: ativo ? cores.hero : "transparent",
      }}
    >
      <Icone nome={icone} cor={frente} tamanho={26} />
      <Texto
        papel="legenda"
        peso="800"
        numberOfLines={2}
        style={{ color: frente, textAlign: "center" }}
      >
        {rotulo}
      </Texto>
    </Pressable>
  );
}

function OpcaoRota({
  icone,
  rotulo,
  aoPressionar,
}: {
  icone: NomeIcone;
  rotulo: string;
  aoPressionar: () => void;
}) {
  const cores = useCores();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      onPress={aoPressionar}
      style={{
        flexGrow: 1,
        flexBasis: "45%",
        minHeight: control.lg,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing["3"],
        paddingHorizontal: spacing["3"],
        borderRadius: radius.xl,
        borderWidth: 1.5,
        borderColor: cores.hero,
      }}
    >
      <Icone nome={icone} cor={cores.brandLink} tamanho={24} />
      <Texto papel="apoio" tom="tinta" peso="600" style={{ flex: 1 }}>
        {rotulo}
      </Texto>
      <Icone nome="abrirExterno" cor={cores.mutedForeground} tamanho={16} />
    </Pressable>
  );
}

function CanalConvite({
  icone,
  rotulo,
  aoPressionar,
  fundo,
  frente,
}: {
  icone: NomeIcone;
  rotulo: string;
  aoPressionar: () => void;
  fundo: string;
  frente: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      onPress={aoPressionar}
      style={{ flex: 1, alignItems: "center", gap: spacing["2"] }}
    >
      <View
        style={{
          width: control.lg,
          height: control.lg,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: radius.full,
          backgroundColor: fundo,
        }}
      >
        <Icone nome={icone} cor={frente} tamanho={26} />
      </View>
      <Texto papel="legenda" numberOfLines={2} style={{ textAlign: "center" }}>
        {rotulo}
      </Texto>
    </Pressable>
  );
}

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
      <Texto papel="secao" accessibilityRole="header">
        {t("detalhe.avaliacaoTitulo")}
      </Texto>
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
                    borderColor: ativo ? cores.hero : cores.border,
                    backgroundColor: ativo ? cores.hero : cores.card,
                    paddingHorizontal: spacing["3"],
                  }}
                >
                  <Texto
                    papel="apoio"
                    peso="800"
                    style={{
                      color: ativo ? cores.heroForeground : cores.foreground,
                    }}
                  >
                    {valor}
                  </Texto>
                </Pressable>
              );
            })}
          </View>
          <Texto papel="apoio">{t("detalhe.avaliacaoTema")}</Texto>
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
                    borderColor: ativo ? cores.hero : cores.border,
                    backgroundColor: ativo ? cores.hero : cores.card,
                    paddingHorizontal: spacing["3"],
                    paddingVertical: spacing["1"],
                  }}
                >
                  <Texto
                    papel="apoio"
                    style={{
                      color: ativo ? cores.heroForeground : cores.foreground,
                    }}
                  >
                    {label}
                  </Texto>
                </Pressable>
              );
            })}
          </View>
          <NativeUIProvider
            seedColor={cores.brandLink}
            matchContents={{ vertical: true }}
          >
            <Toggle
              accessibilityLabel={t("detalhe.avaliacaoConsentimento")}
              value={consentimento}
              onValueChange={setConsentimento}
            />
          </NativeUIProvider>
          {erro ? (
            <Texto tom="erro" accessibilityRole="alert">
              {t("detalhe.avaliacaoErro")}
            </Texto>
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
  useBarraDeStatusClara();
  const { id, src, polo } = useLocalSearchParams<{
    id: string;
    src?: string;
    polo?: string;
  }>();
  const {
    eventoPorId,
    sitesPorFonte,
    favoritos,
    favoritarEvento,
    favoritosProntos,
    salvando,
    carregando,
  } = useAgenda();
  const cores = useCores();
  const router = useRouter();
  const { width } = useWindowDimensions();
  // O id da URL pode ser o de qualquer registro da série; resolve para o evento reunido.
  const evento = eventoPorId(Number(id));
  const usoRegistrado = useRef(false);
  const [conviteAberto, setConviteAberto] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [aviso, mostrarAviso] = useAvisoTemporario();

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
        eventoId: Number(id),
        polo: poloAlvo,
      });
    }
  }, [evento, id, src, polo]);

  const salvo = evento ? eventoSalvo(evento, favoritos) : false;
  const alternarSalvo = () => {
    if (evento && favoritosProntos && !salvando) void favoritarEvento(evento);
  };
  const datas = evento
    ? [...evento.datas].sort(
        (a, b) => Date.parse(a.inicio) - Date.parse(b.inicio),
      )
    : [];
  // A data do cartão é a próxima que ainda não terminou; sem nenhuma, a mais recente da lista.
  const agoraMs = Date.now();
  const dataPrincipal: DataEvento | undefined =
    datas.find((d) => Date.parse(d.fim ?? d.inicio) >= agoraMs) ??
    datas[datas.length - 1];

  function abrirConvite() {
    if (!evento) return;
    setMensagem(conviteDoEvento(evento, dataPrincipal, sitesPorFonte));
    setConviteAberto(true);
  }
  const cabecalho = (
    <Stack.Screen
      options={{
        headerShown: true,
        title: t("detalhe.titulo"),
        headerRight: evento
          ? () => (
              <View style={{ flexDirection: "row" }}>
                <BotaoIcone
                  icone="compartilhar"
                  rotulo={t("detalhe.compartilhar")}
                  aoPressionar={abrirConvite}
                  cor={cores.heroForeground}
                />
                <BotaoIcone
                  icone={salvo ? "coracaoCheio" : "coracao"}
                  rotulo={
                    salvo ? t("detalhe.desfavoritar") : t("detalhe.favoritar")
                  }
                  aoPressionar={alternarSalvo}
                  cor={cores.heroForeground}
                  selecionado={salvo}
                />
              </View>
            )
          : undefined,
      }}
    />
  );
  if (!evento)
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        {cabecalho}
        <EstadoAgenda />
        {!carregando ? (
          <View style={{ padding: spacing["4"], gap: spacing["3"] }}>
            <Paragrafo>{t("detalhe.naoEncontrado")}</Paragrafo>
            <Acao
              label={t("detalhe.voltar")}
              onPress={() => router.replace("/agenda")}
            />
          </View>
        ) : null}
      </View>
    );

  // Lista de datas: as em curso ou futuras (uma série acumula sessões já passadas).
  const aindaValem = datas.filter(
    (d) => Date.parse(d.fim ?? d.inicio) >= agoraMs,
  );
  const datasDaLista = aindaValem.length ? aindaValem : datas;
  const urlFonte = urlEventoInstitucional(evento, sitesPorFonte);
  const espacoPrincipal: Espaco | null = dataPrincipal?.espaco ?? null;
  const origemConhecida = localizacaoConhecida();
  const distancia =
    espacoPrincipal && origemConhecida && dataPrincipal
      ? distanciaEvento({ ...evento, datas: [dataPrincipal] }, origemConhecida)
      : null;
  const categorias = evento.categorias.map((c) => c.categorias.nome);
  const publicadoPor = rotuloProcedencia(evento);
  const minutos = dataPrincipal
    ? duracaoMinutos(dataPrincipal.inicio, dataPrincipal.fim)
    : null;
  const horario = dataPrincipal
    ? [
        t("detalhe.inicioHora", { hora: rotuloHora(dataPrincipal.inicio) }),
        minutos !== null && dataPrincipal.fim
          ? `${t("detalhe.duracao", { valor: rotuloDuracao(minutos) })} (${t("detalhe.ateHora", { hora: rotuloHora(dataPrincipal.fim) })})`
          : dataPrincipal.fim
            ? t("detalhe.fim", { data: formatarData(dataPrincipal.fim) })
            : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const modosRota: { modo: ModoRota; icone: NomeIcone; label: string }[] = [
    { modo: "driving", icone: "carro", label: t("detalhe.rotaCarro") },
    { modo: "transit", icone: "onibus", label: t("detalhe.rotaOnibus") },
    {
      modo: "bicycling",
      icone: "bicicleta",
      label: t("detalhe.rotaBicicleta"),
    },
    { modo: "walking", icone: "aPe", label: t("detalhe.rotaPe") },
  ];
  function registrarRota() {
    if (!espacoPrincipal || !evento) return;
    void registrarEventoUso({
      tipo: "rota",
      eventoId: evento.id,
      polo: espacoPrincipal.nome,
    });
  }
  function acionarRota(modo: ModoRota) {
    if (!espacoPrincipal) return;
    registrarRota();
    void abrirRotaModo(espacoPrincipal, modo);
  }
  async function copiarEndereco() {
    if (espacoPrincipal && (await copiarTexto(textoEndereco(espacoPrincipal))))
      mostrarAviso("endereco");
  }
  async function copiarLink() {
    const texto = linkDoEvento(
      evento as NonNullable<typeof evento>,
      sitesPorFonte,
    );
    if (await copiarTexto(texto ?? mensagem)) mostrarAviso("convite");
  }
  const quandoCurto = dataPrincipal
    ? rotuloQuando(
        dataPrincipal.inicio,
        dataPrincipal.fim,
        new Date(),
        rotulosDia(),
      )
    : t("detalhe.semDatas");
  const gratuito = dataPrincipal?.gratuito === true;
  const larguraImagem = Math.min(width, COLUNA_MAX) - spacing["4"] * 2;

  return (
    <>
      {cabecalho}
      <TituloPagina titulo={evento.nome} />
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
        testID="evento-screen"
      >
        {evento.imagem_url ? (
          <Image
            source={{ uri: evento.imagem_url }}
            contentFit="contain"
            accessibilityLabel={evento.nome}
            style={{
              height: Math.min(larguraImagem * 0.62, 280),
              borderRadius: radius["2xl"],
              backgroundColor: cores.muted,
            }}
          />
        ) : null}
        <View style={{ gap: spacing["1"] }}>
          {categorias.length ? (
            <Texto papel="sobrancelha" tom="acao">
              {categorias.join(" · ")}
            </Texto>
          ) : null}
          {publicadoPor ? (
            <Texto papel="apoio" tom="apoio">
              {t("detalhe.publicadoPor", { quem: publicadoPor })}
            </Texto>
          ) : null}
          <Texto papel="display" tom="tinta" accessibilityRole="header">
            {evento.nome}
          </Texto>
        </View>
        {minutos !== null || evento.classificacao_etaria ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: spacing["2"],
            }}
          >
            {minutos !== null ? (
              <Selo
                icone="relogio"
                texto={t("detalhe.chipDuracao", {
                  valor: rotuloDuracao(minutos),
                })}
              />
            ) : null}
            {evento.classificacao_etaria ? (
              <Selo
                icone="info"
                texto={t("detalhe.classificacao", {
                  valor: evento.classificacao_etaria,
                })}
              />
            ) : null}
          </View>
        ) : null}

        {dataPrincipal ? (
          <Cartao>
            <View
              accessible
              accessibilityLabel={`${rotuloDiaCompleto(dataPrincipal.inicio)}. ${horario}`}
              style={{ flexDirection: "row", gap: spacing["3"] }}
            >
              <Icone nome="relogio" cor={cores.brandLink} tamanho={24} />
              <View style={{ flex: 1, gap: spacing["1"] }}>
                <Texto papel="bloco" tom="tinta" accessibilityRole="header">
                  {rotuloDiaCompleto(dataPrincipal.inicio)}
                </Texto>
                <Texto papel="apoio" tom="apoio">
                  {horario}
                </Texto>
              </View>
            </View>
            <View style={{ height: 1, backgroundColor: cores.border }} />
            <Pressable
              accessibilityRole={espacoPrincipal ? "button" : undefined}
              accessibilityLabel={
                espacoPrincipal
                  ? t("detalhe.abrirEspaco", { nome: espacoPrincipal.nome })
                  : t("detalhe.semEspaco")
              }
              disabled={!espacoPrincipal}
              onPress={() => {
                if (!espacoPrincipal) return;
                router.push({
                  pathname: "/espaco/[id]",
                  params: { id: espacoPrincipal.id },
                });
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing["3"],
              }}
            >
              <Icone nome="local" cor={cores.brandLink} tamanho={24} />
              <View style={{ flex: 1, gap: spacing["1"] }}>
                <Texto papel="bloco" tom="tinta">
                  {espacoPrincipal?.nome ?? t("detalhe.semEspaco")}
                </Texto>
                {espacoPrincipal ? (
                  <Texto papel="apoio" tom="apoio">
                    {[
                      espacoPrincipal.endereco,
                      espacoPrincipal.municipio,
                      distancia !== null
                        ? t("detalhe.distanciaDeVoce", {
                            distancia: formatarDistancia(distancia),
                          })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || t("detalhe.semEndereco")}
                  </Texto>
                ) : null}
              </View>
              {espacoPrincipal ? (
                <Icone nome="seta" cor={cores.mutedForeground} tamanho={18} />
              ) : null}
            </Pressable>
          </Cartao>
        ) : (
          <Paragrafo>{t("detalhe.semDatas")}</Paragrafo>
        )}

        <View style={{ flexDirection: "row", gap: spacing["3"] }}>
          <BotaoAcao
            icone={salvo ? "coracaoCheio" : "coracao"}
            rotulo={salvo ? t("detalhe.acaoSalvo") : t("detalhe.acaoFavoritar")}
            ativo={salvo}
            aoPressionar={alternarSalvo}
          />
          {espacoPrincipal ? (
            <BotaoAcao
              icone="local"
              rotulo={t("detalhe.acaoComoChegar")}
              aoPressionar={() => {
                registrarRota();
                void abrirComoChegar(espacoPrincipal);
              }}
            />
          ) : null}
          <BotaoAcao
            icone="compartilhar"
            rotulo={t("detalhe.acaoChamar")}
            aoPressionar={abrirConvite}
          />
        </View>

        <Bloco icone="ingresso" titulo={t("detalhe.ingressosTitulo")}>
          <Texto
            papel={gratuito || dataPrincipal?.preco ? "secao" : "corpo"}
            peso="800"
            tom={gratuito ? "gratuito" : "tinta"}
          >
            {rotuloPreco(dataPrincipal)}
          </Texto>
          {urlFonte ? (
            <>
              <Texto papel="apoio" peso="600" tom="tinta">
                {t("detalhe.ondeComprar")}
              </Texto>
              <Texto papel="apoio" tom="apoio">
                {t("detalhe.ondeComprarTexto")}
              </Texto>
              <Botao
                rotulo={t("detalhe.fonte")}
                variante="secundario"
                aoPressionar={() => void abrirPagina(urlFonte)}
              />
            </>
          ) : null}
        </Bloco>

        {espacoPrincipal ? (
          <Bloco icone="local" titulo={t("detalhe.rotasTitulo")}>
            <Texto papel="apoio">
              {[
                espacoPrincipal.nome,
                espacoPrincipal.endereco,
                espacoPrincipal.municipio,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Texto>
            <Texto papel="apoio" peso="600" tom="tinta">
              {t("detalhe.comoQuerChegar")}
            </Texto>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: spacing["2"],
              }}
            >
              {modosRota.map(({ modo, icone, label }) => (
                <OpcaoRota
                  key={modo}
                  icone={icone}
                  rotulo={label}
                  aoPressionar={() => acionarRota(modo)}
                />
              ))}
            </View>
            <Texto papel="legenda" tom="apoio">
              {t("detalhe.rotasAviso")}
            </Texto>
            {dataPrincipal ? (
              <View
                style={{
                  gap: spacing["1"],
                  padding: spacing["3"],
                  borderRadius: radius.xl,
                  backgroundColor: cores.muted,
                }}
              >
                <Texto papel="apoio" peso="600" tom="tinta">
                  {rotuloDiaCompleto(dataPrincipal.inicio)}
                </Texto>
                <Texto papel="apoio">
                  {[
                    t("detalhe.inicioHora", {
                      hora: rotuloHora(dataPrincipal.inicio),
                    }),
                    dataPrincipal.fim
                      ? t("detalhe.fimPrevisto", {
                          hora: rotuloHora(dataPrincipal.fim),
                        })
                      : null,
                    t("detalhe.planejarIdaVolta"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Texto>
              </View>
            ) : null}
            <Texto papel="legenda" tom="apoio">
              {t("detalhe.avisoUltimoOnibus")}
            </Texto>
            <Botao
              rotulo={
                aviso === "endereco"
                  ? t("detalhe.enderecoCopiadoRotulo")
                  : t("detalhe.copiarEndereco")
              }
              variante="secundario"
              aoPressionar={() => void copiarEndereco()}
            />
          </Bloco>
        ) : (
          <Paragrafo>{t("detalhe.semCoordenadas")}</Paragrafo>
        )}

        <Texto papel="secao" tom="tinta" accessibilityRole="header">
          {t("detalhe.descricao")}
        </Texto>
        <Paragrafo>
          {evento.descricao_longa ||
            evento.descricao_curta ||
            t("detalhe.semDescricao")}
        </Paragrafo>

        <Texto papel="secao" tom="tinta" accessibilityRole="header">
          {t("detalhe.acessibilidadeTitulo")}
        </Texto>
        {espacoPrincipal?.acessibilidade_fisica.length ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: spacing["2"],
            }}
          >
            {espacoPrincipal.acessibilidade_fisica.map((recurso) => (
              <Selo key={recurso} icone="acessivel" texto={recurso} />
            ))}
          </View>
        ) : (
          <Paragrafo>{t("detalhe.semRecursos")}</Paragrafo>
        )}

        {datas.length > 1 ? (
          <>
            <Texto papel="secao" tom="tinta" accessibilityRole="header">
              {t("detalhe.programacao")}
            </Texto>
            <View
              style={{
                borderRadius: radius.xl,
                borderWidth: 1,
                borderColor: cores.border,
                overflow: "hidden",
              }}
            >
              {datasDaLista.map((data, indice) => (
                <View
                  key={data.id}
                  accessible
                  style={{
                    gap: spacing["1"],
                    padding: spacing["3"],
                    borderTopWidth: indice === 0 ? 0 : 1,
                    borderColor: cores.border,
                  }}
                >
                  <Texto papel="apoio" tom="acao" peso="600">
                    {rotuloQuando(
                      data.inicio,
                      data.fim,
                      new Date(),
                      rotulosDia(),
                    )}
                  </Texto>
                  <Texto papel="legenda" tom="apoio">
                    {[
                      data.espaco && data.espaco.id !== espacoPrincipal?.id
                        ? data.espaco.nome
                        : null,
                      rotuloPreco(data),
                    ]
                      .filter(Boolean)
                      .join(" \u00b7 ")}
                  </Texto>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {eventoJaIniciou(evento) ? (
          <AvaliacaoEvento eventoId={membroIniciado(evento)?.id ?? evento.id} />
        ) : null}
      </ScrollView>

      <FolhaInferior
        visivel={conviteAberto}
        titulo={t("detalhe.chamarTitulo")}
        aoFechar={() => setConviteAberto(false)}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ padding: spacing["4"], gap: spacing["4"] }}
        >
          <View
            style={{
              flexDirection: "row",
              gap: spacing["3"],
              padding: spacing["3"],
              borderRadius: radius.xl,
              borderWidth: 1,
              borderColor: cores.border,
            }}
          >
            {evento.imagem_url ? (
              <Image
                source={{ uri: evento.imagem_url }}
                contentFit="cover"
                accessible={false}
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: radius.lg,
                  backgroundColor: cores.muted,
                }}
              />
            ) : null}
            <View style={{ flex: 1, gap: spacing["1"] }}>
              <Texto papel="bloco" tom="tinta" numberOfLines={2}>
                {evento.nome}
              </Texto>
              <Texto papel="apoio" tom="acao" peso="600">
                {quandoCurto}
              </Texto>
              <Texto papel="legenda" tom="apoio" numberOfLines={1}>
                {[espacoPrincipal?.nome, rotuloPreco(dataPrincipal)]
                  .filter(Boolean)
                  .join(" · ")}
              </Texto>
            </View>
          </View>
          <View style={{ gap: spacing["2"] }}>
            <Texto papel="legenda" tom="apoio">
              {t("detalhe.mensagemEditavel")}
            </Texto>
            <TextInput
              accessibilityLabel={t("detalhe.mensagemEditavel")}
              multiline
              value={mensagem}
              onChangeText={setMensagem}
              style={{
                minHeight: 152,
                padding: spacing["3"],
                borderRadius: radius.xl,
                backgroundColor: cores.muted,
                color: cores.foreground,
                fontSize: typography.corpo.size,
                textAlignVertical: "top",
              }}
            />
          </View>
          <Texto papel="apoio" peso="600" style={{ textAlign: "center" }}>
            {t("detalhe.ouEnviarPor")}
          </Texto>
          <View style={{ flexDirection: "row" }}>
            <CanalConvite
              icone="conversa"
              rotulo={t("detalhe.canalWhatsapp")}
              fundo={cores.muted}
              frente={cores.freeForeground}
              aoPressionar={() => void abrirWhatsApp(mensagem)}
            />
            <CanalConvite
              icone="link"
              rotulo={t("detalhe.canalCopiarLink")}
              fundo={cores.muted}
              frente={cores.brandLink}
              aoPressionar={() => void copiarLink()}
            />
            <CanalConvite
              icone="mais"
              rotulo={t("detalhe.canalMais")}
              fundo={cores.muted}
              frente={cores.foreground}
              aoPressionar={() => void compartilharMensagem(mensagem)}
            />
          </View>
          <Texto
            papel="legenda"
            tom="gratuito"
            accessibilityLiveRegion="polite"
            style={{ minHeight: 20, textAlign: "center" }}
          >
            {aviso === "convite" ? t("detalhe.linkCopiado") : ""}
          </Texto>
        </ScrollView>
      </FolhaInferior>
    </>
  );
}
