import { spacing } from "@farol/tokens/native";
import { useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { Botao, Cartao, Texto } from "../../agenda/componentes";
import { Paragrafo, Tela } from "../../agenda/ui";
import { Ancora } from "../../org/Ancora";
import { CONTRATO } from "../../org/marca";
import { urlLogin, useSessao } from "../../org/sessao";

const T = {
  titulo: "Uma conta para a rede toda",
  texto:
    "Entre com a sua conta da rede (a mesma do Decide) para se mapear no Mapas, participar das discussões e conversar.",
  entrar: "Entrar",
  minhaRede: "Abrir Minha Rede",
};

/** Tela de entrada do app da Rede: apresenta a conta única e leva ao login. */
export default function Inicio() {
  const sessao = useSessao();
  const router = useRouter();
  const titulo = CONTRATO.abas.find((a) => a.rota === "index")?.rotulo ?? "";
  return (
    <Tela titulo={titulo}>
      <ScrollView
        contentContainerStyle={{ gap: spacing["4"], padding: spacing["4"] }}
      >
        <Cartao>
          <Texto papel="secao" accessibilityRole="header">
            {T.titulo}
          </Texto>
          <Paragrafo>{T.texto}</Paragrafo>
          {sessao.estado === "fora" ? (
            <Ancora
              href={urlLogin()}
              rotulo={T.entrar}
              marcador={{ entrar: "" }}
            />
          ) : null}
          {sessao.estado === "dentro" ? (
            <Botao
              rotulo={T.minhaRede}
              aoPressionar={() => router.push("/minha-rede")}
            />
          ) : null}
        </Cartao>
      </ScrollView>
    </Tela>
  );
}
