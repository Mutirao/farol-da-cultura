import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { Cartao, Texto } from "../../agenda/componentes";
import { Paragrafo, Tela } from "../../agenda/ui";
import Conversa from "../../conversa/Conversa";
import { Ancora } from "../../org/Ancora";
import { CONTRATO } from "../../org/marca";
import { type Leitura, lerEspacos } from "../../org/participar";
import { salaValida, tituloDaSala } from "../../org/salas";
import { urlLogin, useSessao } from "../../org/sessao";
import { jidDaSala, XMPP_WS_URL } from "../../org/xmpp";

/** Endereço no servidor do app; no aparelho, o servidor público da organização. */
const noServidor = (caminho: `/${string}`): string =>
  Platform.OS === "web"
    ? `${CONTRATO.dominio.base}${caminho}`
    : `https://${CONTRATO.dominio.host}${CONTRATO.dominio.base}${caminho}`;

export default function Conversar() {
  const parametros = useLocalSearchParams<{ sala?: string | string[] }>();
  const bruto = Array.isArray(parametros.sala)
    ? parametros.sala[0]
    : parametros.sala;
  const sala = salaValida(bruto) ? bruto : null;
  const sessao = useSessao();
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  // Na web as abas ficam montadas juntas: só lê (e só mostra erro) com a aba em foco, para um
  // `data-erro` escondido aqui não contar nas outras telas.
  const [ativa, setAtiva] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setAtiva(true);
      return () => setAtiva(false);
    }, []),
  );

  // Como o Astro: sem sessão, manda para o login e volta para a mesma sala.
  useEffect(() => {
    if (!ativa || Platform.OS !== "web" || sessao.estado !== "fora") return;
    const destino = (
      sala ? `/conversar?sala=${encodeURIComponent(sala)}` : "/conversar"
    ) as `/${string}`;
    globalThis.location?.replace(urlLogin(destino));
  }, [ativa, sessao.estado, sala]);

  useEffect(() => {
    if (!ativa || sessao.estado !== "dentro" || !sala) return;
    let vivo = true;
    setLeitura(null);
    void lerEspacos().then((lida) => {
      if (vivo) setLeitura(lida);
    });
    return () => {
      vivo = false;
    };
  }, [ativa, sessao.estado, sala]);

  const titulo =
    sala && leitura?.estado === "pronto" ? tituloDaSala(leitura, sala) : null;

  let erro: string | null = null;
  let aguardando = false;
  if (ativa && sessao.estado !== "carregando") {
    if (!sala) erro = t("conversar.escolha");
    else if (sessao.estado === "fora")
      erro = Platform.OS === "web" ? null : t("conversar.fora");
    else if (leitura === null) aguardando = true;
    else if (leitura.estado === "erro") erro = t("conversar.decidimFora");
    else if (!titulo) erro = t("conversar.naoAberto");
  }

  const tituloPagina =
    CONTRATO.abas.find((a) => a.rota === "conversar")?.rotulo ?? "";
  // `dataSet` vira `data-sala`/`data-erro` na web; os tipos do React Native não o conhecem.
  const marcadorSala: object = { dataSet: { sala: sala ?? "" } };
  const marcadorErro: object = { dataSet: { erro: "" } };
  const nick = sessao.estado === "dentro" ? sessao.usuario || sessao.nome : "";

  return (
    <Tela titulo={tituloPagina}>
      <ScrollView
        contentContainerStyle={{ gap: spacing["4"], padding: spacing["4"] }}
      >
        {titulo && sala ? (
          <Cartao>
            <View {...marcadorSala}>
              <Texto papel="corpo">{t("conversar.salaDe", { titulo })}</Texto>
            </View>
          </Cartao>
        ) : null}
        {aguardando ? (
          <Cartao>
            <Paragrafo>{t("conversar.carregando")}</Paragrafo>
          </Cartao>
        ) : null}
        {erro ? (
          <Cartao>
            <View {...marcadorErro}>
              <Paragrafo>{erro}</Paragrafo>
              {sessao.estado === "fora" ? (
                <Ancora
                  href={urlLogin("/conversar")}
                  rotulo={t("sessao.entrar")}
                />
              ) : (
                <Ancora
                  href={`${CONTRATO.dominio.base}/participar`}
                  rotulo={t("conversar.verEspacos")}
                  variante="secundario"
                />
              )}
            </View>
          </Cartao>
        ) : null}
        {titulo && sala && sessao.estado === "dentro" ? (
          <Conversa
            sala={jidDaSala(sala)}
            nick={nick}
            converseUrl={noServidor("/converse")}
            credentialsUrl={noServidor("/api/xmpp-token")}
            websocketUrl={XMPP_WS_URL}
          />
        ) : null}
      </ScrollView>
    </Tela>
  );
}
