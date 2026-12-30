import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { useAgenda } from "../../agenda/AgendaProvider";
import { AlternarOrdem, BarraFiltros } from "../../agenda/barraFiltros";
import { Botao, Cartao, Texto } from "../../agenda/componentes";
import { formatarDistancia } from "../../agenda/distancia";
import { type EspacoComEventos, espacosComEventos } from "../../agenda/espacos";
import { abrirMapa } from "../../agenda/links";
import { EstadoAgenda, Paragrafo, Tela } from "../../agenda/ui";
import { Ligacao } from "../../org/Ligacao";
import { CONTRATO } from "../../org/marca";
import {
  type Leitura,
  lerTerritorio,
  type Organizacao,
} from "../../org/territorio";

const T = {
  organizacoes: "Organizações e núcleos",
  carregando: "Lendo o Mapas…",
  erro: "Organizações indisponíveis no momento.",
  vazia: "Nenhuma organização ou núcleo no mapa por enquanto.",
  espacos: "Espaços com programação",
  noMapa: "Ver no mapa",
};

// `dataSet` vira `data-*` na web; os tipos do React Native não o conhecem.
const marcador = (dados: Record<string, string | number>): object => ({
  dataSet: dados,
});

function CartaoDaOrganizacao({ org }: { org: Organizacao }) {
  const { latitude, longitude } = org;
  return (
    <View {...marcador({ agente: org.id })}>
      <Cartao style={{ gap: spacing["1"] }}>
        {org.url ? (
          <Ligacao href={org.url} rotulo={org.nome} />
        ) : (
          <Texto papel="corpo" peso="600">
            {org.nome}
          </Texto>
        )}
        {org.cidade ? (
          <Texto papel="apoio" tom="apoio">
            {org.cidade}
          </Texto>
        ) : null}
        {org.descricao ? <Texto papel="apoio">{org.descricao}</Texto> : null}
        {latitude !== undefined && longitude !== undefined ? (
          <Botao
            rotulo={T.noMapa}
            variante="secundario"
            aoPressionar={() =>
              void Linking.openURL(
                `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`,
              )
            }
          />
        ) : null}
      </Cartao>
    </View>
  );
}

function CartaoDoEspaco({ item }: { item: EspacoComEventos }) {
  const router = useRouter();
  const { espaco, eventos, km } = item;
  const endereco =
    espaco.endereco || espaco.municipio || t("detalhe.semEndereco");
  return (
    <View {...marcador({ lugar: espaco.id })}>
      <Cartao style={{ gap: spacing["2"] }}>
        <Texto papel="bloco" tom="tinta" accessibilityRole="header">
          {espaco.nome}
        </Texto>
        <Texto papel="apoio" tom="apoio">
          {[endereco, km !== null ? formatarDistancia(km) : null]
            .filter(Boolean)
            .join(" \u00b7 ")}
        </Texto>
        <Botao
          rotulo={
            eventos.length === 1
              ? t("mapa.programacaoUm")
              : t("mapa.programacao", { count: eventos.length })
          }
          aoPressionar={() =>
            router.push({
              pathname: "/espaco/[id]",
              params: { id: espaco.id },
            })
          }
        />
        <Botao
          rotulo={t("detalhe.mapa")}
          variante="secundario"
          aoPressionar={() => void abrirMapa(espaco)}
        />
      </Cartao>
    </View>
  );
}

/**
 * O Mapa da organização: os espaços do recorte da agenda (a mesma leitura, busca e filtros do Mapa
 * do Farol) e as organizações e núcleos dela no Mapas.
 */
export default function Territorio() {
  const { eventos, carregando, erro, filtros, origem, perto, conferirOrigem } =
    useAgenda();
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  // Só lê com a aba em foco: na web todas as abas ficam montadas.
  useFocusEffect(
    useCallback(() => {
      let ativo = true;
      conferirOrigem();
      void lerTerritorio().then((lida) => ativo && setLeitura(lida));
      return () => {
        ativo = false;
      };
    }, [conferirOrigem]),
  );
  const espacos = useMemo(
    () => espacosComEventos(eventos, filtros, origem, perto),
    [eventos, filtros, origem, perto],
  );
  const titulo =
    CONTRATO.abas.find((a) => a.rota === "territorio")?.rotulo ?? "";
  return (
    <Tela
      titulo={titulo}
      topo={
        <BarraFiltros
          rotuloVer={
            espacos.length === 1
              ? t("mapa.verEspacoUm")
              : t("mapa.verEspacos", { count: espacos.length })
          }
        />
      }
    >
      <ScrollView
        {...marcador({ territorio: "" })}
        contentContainerStyle={{
          gap: spacing["4"],
          padding: spacing["4"],
          paddingBottom: spacing["10"],
        }}
      >
        <Texto papel="secao" accessibilityRole="header">
          {T.organizacoes}
        </Texto>
        {leitura === null ? <Paragrafo>{T.carregando}</Paragrafo> : null}
        {leitura?.estado === "erro" ? (
          <View {...marcador({ "agentes-erro": "" })}>
            <Paragrafo>{T.erro}</Paragrafo>
          </View>
        ) : null}
        {leitura?.estado === "pronto" && !leitura.organizacoes.length ? (
          <View {...marcador({ "agentes-vazio": "" })}>
            <Paragrafo>{T.vazia}</Paragrafo>
          </View>
        ) : null}
        {leitura?.estado === "pronto"
          ? leitura.organizacoes.map((org) => (
              <CartaoDaOrganizacao key={org.id} org={org} />
            ))
          : null}
        <Texto papel="secao" accessibilityRole="header">
          {T.espacos}
        </Texto>
        <AlternarOrdem
          contagem={
            espacos.length === 1
              ? t("mapa.resultadoUm")
              : t("mapa.resultados", { count: espacos.length })
          }
        />
        <EstadoAgenda />
        {!carregando && !erro && !espacos.length ? (
          <Paragrafo>{t("mapa.vazio")}</Paragrafo>
        ) : null}
        {espacos.map((item) => (
          <CartaoDoEspaco key={item.espaco.id} item={item} />
        ))}
      </ScrollView>
    </Tela>
  );
}
