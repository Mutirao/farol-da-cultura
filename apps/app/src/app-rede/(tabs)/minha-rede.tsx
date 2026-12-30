import { spacing } from "@farol/tokens/native";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView } from "react-native";
import { Botao, Cartao, Texto } from "../../agenda/componentes";
import { Paragrafo, Tela } from "../../agenda/ui";
import { Ancora } from "../../org/Ancora";
import { CONTRATO } from "../../org/marca";
import { mapasViaSso, sair, urlLogin, useSessao } from "../../org/sessao";

const T = {
  fora: "Entre com a sua conta da rede para ver o seu perfil e abrir o Mapas já com ela.",
  entrar: "Entrar",
  entrouComo: "Você entrou como",
  mapas: "Seu agente no Mapas",
  primeiroAcesso:
    "No primeiro acesso ao Mapas pela conta da rede, o Mapas cria o seu agente (perfil) com o seu nome. Depois disso você sempre entra no mesmo agente.",
  contaAntiga:
    "Se você já tinha conta com senha no Mapas, entre nela uma vez com a senha e clique em “Vincular conta do Decide” no painel. Depois disso os botões abaixo entram direto.",
  semSenha:
    "Os botões abrem o Mapas já com a sua conta da rede, sem senha nova.",
  conta: "Avisos, termos e privacidade",
  sair: "Sair",
  naoSaiu:
    "Não foi possível sair agora: você continua com a conta aberta neste aparelho. Confira a conexão e tente de novo.",
};

// O agente do Mapas não é achado por aqui: a API pública do Mapas não liga a conta da rede (sub do
// OIDC) ao agente. Por isso os botões passam pelo SSO do Mapas e levam ao painel da pessoa.
const ACOES = [
  {
    texto: "Completar perfil",
    destino: "/painel/",
    dica: "No painel, abra “Meu perfil” e edite.",
  },
  {
    texto: "Criar organização",
    destino: "/painel/agentes/",
    dica: "Organizações são agentes coletivos.",
  },
  { texto: "Criar evento", destino: "/painel/eventos/", dica: "" },
] as const;

export default function MinhaRede() {
  const sessao = useSessao();
  const router = useRouter();
  // Sair que o servidor não confirmou: a tela diz, em vez de recarregar como se tivesse saído.
  const [naoSaiu, setNaoSaiu] = useState(false);
  const aoSair = () => {
    setNaoSaiu(false);
    sair().catch(() => setNaoSaiu(true));
  };
  const titulo =
    CONTRATO.abas.find((a) => a.rota === "minha-rede")?.rotulo ?? "";
  // `dataSet` vira `data-nome` na web; os tipos do React Native não o conhecem.
  const nome: object = { dataSet: { nome: "" } };
  return (
    <Tela titulo={titulo}>
      <ScrollView
        contentContainerStyle={{ gap: spacing["4"], padding: spacing["4"] }}
      >
        {sessao.estado === "fora" ? (
          <Cartao>
            <Paragrafo>{T.fora}</Paragrafo>
            <Ancora href={urlLogin("/minha-rede")} rotulo={T.entrar} />
          </Cartao>
        ) : null}
        {sessao.estado === "dentro" ? (
          <>
            <Cartao>
              <Texto papel="apoio" tom="apoio">
                {T.entrouComo}
              </Texto>
              <Texto {...nome} papel="secao" accessibilityRole="header">
                {sessao.nome}
              </Texto>
              {sessao.usuario ? (
                <Texto papel="apoio" tom="apoio">
                  {`@${sessao.usuario}`}
                </Texto>
              ) : null}
            </Cartao>
            <Cartao>
              <Texto papel="secao" accessibilityRole="header">
                {T.mapas}
              </Texto>
              <Paragrafo>{T.primeiroAcesso}</Paragrafo>
              <Texto papel="apoio" tom="apoio">
                {T.contaAntiga}
              </Texto>
              {ACOES.map(({ texto, destino }) => (
                <Ancora
                  key={destino}
                  href={mapasViaSso(sessao.mapas, destino)}
                  rotulo={texto}
                  novaAba
                  marcador={{ mapas: destino }}
                />
              ))}
              <Texto papel="apoio" tom="apoio">
                {T.semSenha}
              </Texto>
              {ACOES.filter(({ dica }) => dica).map(({ texto, dica }) => (
                <Texto key={texto} papel="apoio" tom="apoio">
                  {`${texto}: ${dica}`}
                </Texto>
              ))}
            </Cartao>
          </>
        ) : null}
        <Botao
          variante="secundario"
          rotulo={T.conta}
          aoPressionar={() => router.push("/conta")}
        />
        {sessao.estado === "dentro" ? (
          <>
            <Botao
              variante="secundario"
              rotulo={T.sair}
              aoPressionar={aoSair}
            />
            {naoSaiu ? (
              <Texto tom="erro" accessibilityRole="alert">
                {T.naoSaiu}
              </Texto>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </Tela>
  );
}
