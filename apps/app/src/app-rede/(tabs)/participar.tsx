import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { Cartao, Texto } from "../../agenda/componentes";
import { abrirPagina } from "../../agenda/links";
import { Paragrafo, Tela } from "../../agenda/ui";
import { Ancora } from "../../org/Ancora";
import { CONTRATO } from "../../org/marca";
import { type Espaco, type Leitura, lerEspacos } from "../../org/participar";
import { salaDe } from "../../org/salas";
import { urlLogin, useSessao } from "../../org/sessao";

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });

/** Link de texto para uma página do Decidim; na web é um `<a>` em nova aba. */
function Ligacao({ href, rotulo }: { href: string; rotulo: string }) {
  // `href` e `hrefAttrs` são do react-native-web; os tipos do React Native não os conhecem.
  const web: object = {
    href,
    hrefAttrs: { target: "_blank", rel: "noopener" },
  };
  return (
    <Texto
      {...web}
      papel="corpo"
      accessibilityRole="link"
      onPress={Platform.OS === "web" ? undefined : () => void abrirPagina(href)}
      style={{ textDecorationLine: "underline" }}
    >
      {rotulo}
    </Texto>
  );
}

function CartaoDoEspaco({ espaco }: { espaco: Espaco }) {
  const sala = salaDe(espaco.tipo, espaco.id);
  // `dataSet` vira `data-espaco` na web; os tipos do React Native não o conhecem.
  const marcador: object = {
    dataSet: { espaco: `${espaco.tipo}/${espaco.slug}` },
  };
  return (
    <View {...marcador}>
      <Cartao>
        <Ligacao href={espaco.url} rotulo={espaco.titulo} />
        <Ancora
          href={`${CONTRATO.dominio.base}/conversar?sala=${sala}`}
          rotulo={t("participar.conversar")}
          marcador={{ conversar: sala }}
          variante="secundario"
        />
        {espaco.criar.map((c) => (
          <Ancora
            key={c.url}
            href={c.url}
            rotulo={t(`participar.novo_${c.tipo}`)}
            marcador={{ novo: c.tipo }}
            novaAba
          />
        ))}
        {espaco.debates.length > 0 ? (
          <>
            <Texto papel="apoio" tom="apoio">
              {t("participar.debates")}
            </Texto>
            {espaco.debates.map((d) => (
              <Ligacao key={d.id} href={d.url} rotulo={d.titulo} />
            ))}
          </>
        ) : null}
        {espaco.reunioes.length > 0 ? (
          <>
            <Texto papel="apoio" tom="apoio">
              {t("participar.reunioes")}
            </Texto>
            {espaco.reunioes.map((m) => (
              <View key={m.id}>
                <Ligacao href={m.url} rotulo={m.titulo} />
                <Texto papel="apoio" tom="apoio">
                  {dataHora(m.quando)}
                </Texto>
              </View>
            ))}
          </>
        ) : null}
      </Cartao>
    </View>
  );
}

export default function Participar() {
  const sessao = useSessao();
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  // Só lê com a aba em foco: na web todas as abas ficam montadas, e um `data-erro` escondido aqui
  // contaria nas outras telas.
  useFocusEffect(
    useCallback(() => {
      let ativo = true;
      void lerEspacos().then((lida) => ativo && setLeitura(lida));
      return () => {
        ativo = false;
      };
    }, []),
  );
  const titulo =
    CONTRATO.abas.find((a) => a.rota === "participar")?.rotulo ?? "";
  // `dataSet` vira `data-erro` na web.
  const erro: object = { dataSet: { erro: "" } };
  const grupos =
    leitura?.estado === "pronto"
      ? [
          {
            titulo: t("participar.processos"),
            itens: leitura.processos,
            vazio: t("participar.semProcessos"),
          },
          {
            titulo: t("participar.assembleias"),
            itens: leitura.assembleias,
            vazio: t("participar.semAssembleias"),
          },
        ]
      : [];
  return (
    <Tela titulo={titulo}>
      <ScrollView
        contentContainerStyle={{ gap: spacing["4"], padding: spacing["4"] }}
      >
        <Cartao>
          <Paragrafo>{t("participar.sobre")}</Paragrafo>
          {leitura?.decidim ? (
            <Ligacao
              href={leitura.decidim}
              rotulo={t("participar.abrirDecide")}
            />
          ) : null}
          {sessao.estado === "fora" ? (
            <>
              <Texto papel="apoio" tom="apoio">
                {t("participar.fora")}
              </Texto>
              <Ancora
                href={urlLogin("/participar")}
                rotulo={t("sessao.entrar")}
                variante="secundario"
              />
            </>
          ) : null}
          {leitura === null ? (
            <Paragrafo>{t("participar.carregando")}</Paragrafo>
          ) : null}
          {leitura?.estado === "erro" ? (
            <View {...erro}>
              <Paragrafo>{t("participar.erro")}</Paragrafo>
            </View>
          ) : null}
        </Cartao>
        {grupos.map((grupo) => (
          <View key={grupo.titulo} style={{ gap: spacing["4"] }}>
            <Texto papel="secao" accessibilityRole="header">
              {grupo.titulo}
            </Texto>
            {grupo.itens.length === 0 ? (
              <Paragrafo>{grupo.vazio}</Paragrafo>
            ) : null}
            {grupo.itens.map((espaco) => (
              <CartaoDoEspaco key={espaco.slug} espaco={espaco} />
            ))}
          </View>
        ))}
      </ScrollView>
    </Tela>
  );
}
