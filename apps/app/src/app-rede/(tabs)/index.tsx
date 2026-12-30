import { spacing } from "@farol/tokens/native";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { Botao, Cartao, Texto } from "../../agenda/componentes";
import { abrirPagina } from "../../agenda/links";
import { Paragrafo, Tela } from "../../agenda/ui";
import { Ancora } from "../../org/Ancora";
import { type Leitura, lerAgenda } from "../../org/agenda";
import { CONTRATO } from "../../org/marca";
import { urlLogin, useSessao } from "../../org/sessao";
import { Tempo } from "../../org/Tempo";

const T = {
  titulo: "Uma conta para a rede toda",
  texto:
    "Entre com a sua conta da rede (a mesma do Decide) para se mapear no Mapas, participar das discussões e conversar.",
  entrar: "Entrar",
  minhaRede: "Abrir Minha Rede",
  participar: "Ver os espaços para participar",
  agenda: "Próximos eventos",
  agendaIndisponivel: "Agenda indisponível no momento.",
  agendaVazia: "Nenhum evento próximo.",
  agendaFonte: "Agenda cultural do",
  farol: "Farol.",
};

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });

/** Link de texto para um evento do Farol (ou para a agenda dele); na web é um `<a>` em nova aba. */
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
      peso="600"
      tom="acao"
      accessibilityRole="link"
      onPress={Platform.OS === "web" ? undefined : () => void abrirPagina(href)}
      style={{ textDecorationLine: "underline" }}
    >
      {rotulo}
    </Texto>
  );
}

/** Barra de abas na web mantém as telas montadas: lê a agenda só com o Início em foco. */
function useAgendaDaOrg(): Leitura | null {
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  useFocusEffect(
    useCallback(() => {
      let ativo = true;
      void lerAgenda().then((lida) => ativo && setLeitura(lida));
      return () => {
        ativo = false;
      };
    }, []),
  );
  return leitura;
}

function CartaoDaAgenda({ leitura }: { leitura: Leitura | null }) {
  // `dataSet` vira `data-*` na web; os tipos do React Native não o conhecem.
  const secao: object = { dataSet: { agenda: "" } };
  const indisponivel: object = { dataSet: { "agenda-indisponivel": "" } };
  const vazia: object = { dataSet: { "agenda-vazia": "" } };
  const eventos = leitura?.estado === "pronto" ? leitura.eventos : [];
  const farol = leitura?.farol ?? null;
  return (
    <View {...secao}>
      <Cartao>
        <Texto papel="secao" accessibilityRole="header">
          {T.agenda}
        </Texto>
        {leitura?.estado === "erro" ? (
          <View {...indisponivel}>
            <Paragrafo>{T.agendaIndisponivel}</Paragrafo>
          </View>
        ) : null}
        {leitura?.estado === "pronto" && eventos.length === 0 ? (
          <View {...vazia}>
            <Paragrafo>{T.agendaVazia}</Paragrafo>
          </View>
        ) : null}
        {eventos.length > 0 ? (
          <View style={{ gap: spacing["3"] }}>
            {eventos.map((e) => {
              const item: object = { dataSet: { evento: e.id } };
              return (
                <View key={e.id} {...item} style={{ gap: spacing["1"] }}>
                  <Ligacao href={e.url} rotulo={e.nome} />
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      alignItems: "center",
                    }}
                  >
                    <Tempo iso={e.inicio}>{dataHora(e.inicio)}</Tempo>
                    {e.lugar ? (
                      <Texto papel="apoio" tom="apoio">
                        {` · ${e.lugar}`}
                      </Texto>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}
        {farol ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: spacing["1"],
            }}
          >
            <Texto papel="legenda" tom="apoio">
              {T.agendaFonte}
            </Texto>
            <Ligacao href={farol} rotulo={T.farol} />
          </View>
        ) : null}
      </Cartao>
    </View>
  );
}

/** Tela de entrada do app da Rede: apresenta a conta única, leva ao login e mostra a agenda. */
export default function Inicio() {
  const sessao = useSessao();
  const leitura = useAgendaDaOrg();
  const router = useRouter();
  const titulo = CONTRATO.abas.find((a) => a.rota === "index")?.rotulo ?? "";
  // `dataSet` vira `data-nav` na web; os tipos do expo-router não o conhecem.
  const navParticipar: object = { dataSet: { nav: "participar" } };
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
          <Link href="/participar" {...navParticipar}>
            <Texto papel="corpo" style={{ textDecorationLine: "underline" }}>
              {T.participar}
            </Texto>
          </Link>
        </Cartao>
        <CartaoDaAgenda leitura={leitura} />
      </ScrollView>
    </Tela>
  );
}
