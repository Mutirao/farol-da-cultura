import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView } from "react-native";
import { Botao, Cartao, Texto } from "../../agenda/componentes";
import { Paragrafo, Tela } from "../../agenda/ui";
import { Ancora } from "../../org/Ancora";
import { CONTRATO } from "../../org/marca";
import { mapasViaSso, sair, urlLogin, useSessao } from "../../org/sessao";

// O agente do Mapas não é achado por aqui: a API pública do Mapas não liga a conta da rede (sub do
// OIDC) ao agente. Por isso os botões passam pelo SSO do Mapas e levam ao painel da pessoa.
const ACOES = [
  {
    texto: "minhaRede.perfil",
    destino: "/painel/",
    dica: "minhaRede.perfilDica",
  },
  {
    texto: "minhaRede.organizacao",
    destino: "/painel/agentes/",
    dica: "minhaRede.organizacaoDica",
  },
  { texto: "minhaRede.evento", destino: "/painel/eventos/", dica: null },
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
            <Paragrafo>{t("minhaRede.fora")}</Paragrafo>
            <Ancora
              href={urlLogin("/minha-rede")}
              rotulo={t("sessao.entrar")}
            />
          </Cartao>
        ) : null}
        {sessao.estado === "dentro" ? (
          <>
            <Cartao>
              <Texto papel="apoio" tom="apoio">
                {t("minhaRede.entrouComo")}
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
                {t("minhaRede.mapas")}
              </Texto>
              <Paragrafo>{t("minhaRede.primeiroAcesso")}</Paragrafo>
              <Texto papel="apoio" tom="apoio">
                {t("minhaRede.contaAntiga")}
              </Texto>
              {ACOES.map(({ texto, destino }) => (
                <Ancora
                  key={destino}
                  href={mapasViaSso(sessao.mapas, destino)}
                  rotulo={t(texto)}
                  novaAba
                  marcador={{ mapas: destino }}
                />
              ))}
              <Texto papel="apoio" tom="apoio">
                {t("minhaRede.semSenha")}
              </Texto>
              {ACOES.map(({ texto, dica }) =>
                dica ? (
                  <Texto key={texto} papel="apoio" tom="apoio">
                    {`${t(texto)}: ${t(dica)}`}
                  </Texto>
                ) : null,
              )}
            </Cartao>
          </>
        ) : null}
        <Botao
          variante="secundario"
          rotulo={t("minhaRede.conta")}
          aoPressionar={() => router.push("/conta")}
        />
        {sessao.estado === "dentro" ? (
          <>
            <Botao
              variante="secundario"
              rotulo={t("sessao.sair")}
              aoPressionar={aoSair}
            />
            {naoSaiu ? (
              <Texto tom="erro" accessibilityRole="alert">
                {t("sessao.naoSaiu")}
              </Texto>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </Tela>
  );
}
