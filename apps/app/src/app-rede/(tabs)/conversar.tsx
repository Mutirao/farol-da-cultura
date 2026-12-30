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

const T = {
  carregando: "Abrindo a conversa…",
  escolha: "Escolha um espaço em Participar para conversar.",
  naoAberto: "Esta sala não é de um espaço público aberto.",
  decidimFora:
    "Não foi possível ler o Decide agora. Tente de novo em instantes.",
  verEspacos: "Ver espaços",
  salaDe: "Sala de",
  fora: "Entre com a sua conta da rede para conversar.",
  entrar: "Entrar",
};

/** Endereço do token no mesmo servidor do app; no aparelho, o servidor público da organização. */
const urlDoToken = (): string =>
  Platform.OS === "web"
    ? `${CONTRATO.dominio.base}/api/xmpp-token`
    : `https://${CONTRATO.dominio.host}${CONTRATO.dominio.base}/api/xmpp-token`;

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
    if (!sala) erro = T.escolha;
    else if (sessao.estado === "fora")
      erro = Platform.OS === "web" ? null : T.fora;
    else if (leitura === null) aguardando = true;
    else if (leitura.estado === "erro") erro = T.decidimFora;
    else if (!titulo) erro = T.naoAberto;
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
              <Texto papel="corpo">{`${T.salaDe} ${titulo}`}</Texto>
            </View>
          </Cartao>
        ) : null}
        {aguardando ? (
          <Cartao>
            <Paragrafo>{T.carregando}</Paragrafo>
          </Cartao>
        ) : null}
        {erro ? (
          <Cartao>
            <View {...marcadorErro}>
              <Paragrafo>{erro}</Paragrafo>
              {sessao.estado === "fora" ? (
                <Ancora href={urlLogin("/conversar")} rotulo={T.entrar} />
              ) : (
                <Ancora
                  href={`${CONTRATO.dominio.base}/participar`}
                  rotulo={T.verEspacos}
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
            credentialsUrl={urlDoToken()}
            websocketUrl={XMPP_WS_URL}
          />
        ) : null}
      </ScrollView>
    </Tela>
  );
}
