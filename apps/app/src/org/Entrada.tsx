// A entrada do app da organização para quem está sem sessão: apresenta a conta única, leva ao login
// e mostra os próximos eventos. É o Início e também Minha Rede sem sessão: no aparelho o Início
// fica fora da barra, e Minha Rede é o caminho até o "Entrar" (ADR-0016).
import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { useFocusEffect, useIsFocused } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import { Platform, View } from "react-native";
import { Cartao, Texto } from "../agenda/componentes";
import { Paragrafo } from "../agenda/ui";
import { Ancora } from "./Ancora";
import { type Leitura, lerAgenda } from "./agenda";
import { Ligacao } from "./Ligacao";
import { urlLogin, useSessao } from "./sessao";
import { Tempo } from "./Tempo";

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });

/**
 * Na web as abas ficam montadas juntas: só a que está em foco põe o "Entrar" na página, para nunca
 * haver dois. No aparelho vale sempre, senão o cartão sumiria durante a transição de tela.
 */
export function useNaTela(): boolean {
  const emFoco = useIsFocused();
  return emFoco || Platform.OS !== "web";
}

/** Barra de abas na web mantém as telas montadas: lê a agenda só com a tela em foco. */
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
          {t("entrada.agenda")}
        </Texto>
        {leitura?.estado === "erro" ? (
          <View {...indisponivel}>
            <Paragrafo>{t("entrada.agendaIndisponivel")}</Paragrafo>
          </View>
        ) : null}
        {leitura?.estado === "pronto" && eventos.length === 0 ? (
          <View {...vazia}>
            <Paragrafo>{t("entrada.agendaVazia")}</Paragrafo>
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
              {t("entrada.agendaFonte")}
            </Texto>
            <Ligacao href={farol} rotulo={t("entrada.agendaFonteLink")} />
          </View>
        ) : null}
      </Cartao>
    </View>
  );
}

/** O cartão da conta, com "Entrar" para quem está fora, e o da agenda. `children` entra no da conta. */
export function Entrada({ children }: { children?: ReactNode }) {
  const sessao = useSessao();
  const naTela = useNaTela();
  const leitura = useAgendaDaOrg();
  return (
    <>
      <Cartao>
        <Texto papel="secao" accessibilityRole="header">
          {t("entrada.titulo")}
        </Texto>
        <Paragrafo>{t("entrada.texto")}</Paragrafo>
        {naTela && sessao.estado === "fora" ? (
          <Ancora
            href={urlLogin()}
            rotulo={t("sessao.entrar")}
            marcador={{ entrar: "" }}
          />
        ) : null}
        {children}
      </Cartao>
      <CartaoDaAgenda leitura={leitura} />
    </>
  );
}
