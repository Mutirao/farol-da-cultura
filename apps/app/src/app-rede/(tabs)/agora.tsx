import { spacing } from "@farol/tokens/native";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";
import { Cartao, Texto } from "../../agenda/componentes";
import { Paragrafo, Tela } from "../../agenda/ui";
import {
  acontecendo,
  type Fonte,
  type Item,
  type Leitura,
  lerAgora,
  porDia,
  rotuloDaHora,
  rotuloDoDia,
} from "../../org/agora";
import { Ligacao } from "../../org/Ligacao";
import { CONTRATO } from "../../org/marca";
import { Tempo } from "../../org/Tempo";

const T = {
  sobre:
    "O que está acontecendo e o que vem nos próximos 60 dias, só em ordem de data.",
  carregando: "Lendo a linha do tempo…",
  erro: "Não foi possível ler a linha do tempo agora. Tente de novo em instantes.",
  vazia: "Nada marcado por enquanto.",
  agora: "Acontecendo agora",
};
const TIPOS: Record<Item["tipo"], string> = {
  evento: "Evento",
  reuniao: "Reunião",
  processo: "Processo participativo aberto",
  boletim: "Boletim",
  "ao-vivo": "No ar",
};
const INDISPONIVEL: Record<Fonte, string> = {
  agenda: "Agenda indisponível no momento.",
  decidim: "Decide indisponível no momento.",
  listmonk: "Boletins indisponíveis no momento.",
  mucua: "Canais ao vivo indisponíveis no momento.",
};

function CartaoDoItem({
  item,
  fuso,
  agora,
}: {
  item: Item;
  fuso: string;
  agora: number;
}) {
  // `dataSet` vira `data-*` na web; os tipos do React Native não o conhecem.
  const marcador: object = { dataSet: { "agora-item": item.id } };
  const hora = rotuloDaHora(item, fuso);
  const tipo = [
    TIPOS[item.tipo],
    acontecendo(item, agora) && item.tipo !== "ao-vivo" ? T.agora : "",
  ];
  return (
    <View {...marcador}>
      <Cartao style={{ gap: spacing["1"] }}>
        <Texto papel="legenda" tom="apoio">
          {tipo.filter(Boolean).join(" · ")}
        </Texto>
        {item.url ? (
          <Ligacao href={item.url} rotulo={item.titulo} />
        ) : (
          <Texto papel="corpo" peso="600">
            {item.titulo}
          </Texto>
        )}
        {hora ? <Tempo iso={item.inicio}>{hora}</Tempo> : null}
        {item.lugar ? (
          <Texto papel="apoio" tom="apoio">
            {item.lugar}
          </Texto>
        ) : null}
      </Cartao>
    </View>
  );
}

function LinhaDoTempo({
  leitura,
}: {
  leitura: Extract<Leitura, { estado: "pronto" }>;
}) {
  const { fuso, itens, indisponiveis } = leitura;
  const agora = Date.now();
  const vazia: object = { dataSet: { "agora-vazia": "" } };
  return (
    <>
      {indisponiveis.map((fonte) => {
        const aviso: object = { dataSet: { "agora-indisponivel": fonte } };
        return (
          <View key={fonte} {...aviso}>
            <Paragrafo>{INDISPONIVEL[fonte]}</Paragrafo>
          </View>
        );
      })}
      {itens.length === 0 ? (
        <View {...vazia}>
          <Paragrafo>{T.vazia}</Paragrafo>
        </View>
      ) : null}
      {porDia(itens, fuso).map(({ dia, itens: doDia }) => {
        const marcador: object = { dataSet: { "agora-dia": dia } };
        return (
          <View key={dia} {...marcador} style={{ gap: spacing["3"] }}>
            <Texto papel="secao" accessibilityRole="header">
              {rotuloDoDia(dia, agora, fuso)}
            </Texto>
            {doDia.map((item) => (
              <CartaoDoItem
                key={item.id}
                item={item}
                fuso={fuso}
                agora={agora}
              />
            ))}
          </View>
        );
      })}
    </>
  );
}

/** A linha do tempo da organização: o que as fontes dela publicam, só em ordem de data. */
export default function Agora() {
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  // Só lê com a aba em foco: na web todas as abas ficam montadas.
  useFocusEffect(
    useCallback(() => {
      let ativo = true;
      void lerAgora().then((lida) => ativo && setLeitura(lida));
      return () => {
        ativo = false;
      };
    }, []),
  );
  const titulo = CONTRATO.abas.find((a) => a.rota === "agora")?.rotulo ?? "";
  const secao: object = { dataSet: { agora: "" } };
  const erro: object = { dataSet: { "agora-erro": "" } };
  return (
    <Tela titulo={titulo}>
      <ScrollView
        contentContainerStyle={{ gap: spacing["4"], padding: spacing["4"] }}
      >
        <Paragrafo>{T.sobre}</Paragrafo>
        <View {...secao} style={{ gap: spacing["4"] }}>
          {leitura === null ? <Paragrafo>{T.carregando}</Paragrafo> : null}
          {leitura?.estado === "erro" ? (
            <View {...erro}>
              <Paragrafo>{T.erro}</Paragrafo>
            </View>
          ) : null}
          {leitura?.estado === "pronto" ? (
            <LinhaDoTempo leitura={leitura} />
          ) : null}
        </View>
      </ScrollView>
    </Tela>
  );
}
