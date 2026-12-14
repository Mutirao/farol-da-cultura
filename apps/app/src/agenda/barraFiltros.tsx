import { t } from "@farol/i18n";
import { control, radius, spacing } from "@farol/tokens/native";
import { useMemo, useState } from "react";
import { Keyboard, Pressable, ScrollView, View } from "react-native";
import { useAgenda } from "./AgendaProvider";
import { ALVO_MINIMO, CampoBusca, Chip, Texto } from "./componentes";
import { useCores } from "./cores";
import {
  chipsDeFiltros,
  opcoesDeFiltros,
  type RotulosFiltros,
  semFiltro,
} from "./dados";
import { FolhaFiltros } from "./folhaFiltros";
import { Icone } from "./icones";

const formatarDiaBr = (isoDia: string) => isoDia.split("-").reverse().join("/");

const rotulosFiltros = (): RotulosFiltros => ({
  periodo: {
    hoje: t("agenda.hoje"),
    hoje_amanha: t("agenda.hojeAmanha"),
    amanha: t("agenda.amanha"),
    semana: t("agenda.semana"),
    mes: t("agenda.mes"),
    fimdesemana: t("agenda.fimDeSemana"),
    embreve: t("home.emBreve"),
  },
  ingresso: { gratuito: t("agenda.gratuito"), pago: t("agenda.pago") },
  destaque: t("agenda.emDestaque"),
  distancia: (km) =>
    km === 2
      ? t("agenda.ate2km")
      : km === 5
        ? t("agenda.ate5km")
        : t("agenda.ate10km"),
  data: formatarDiaBr,
});

/**
 * Busca, botão de filtros, chips do que está ativo e a folha de filtros. O estado
 * é o da Agenda (contexto): o que valer aqui vale no Mapa também (R1).
 */
export function BarraFiltros({
  rotuloVer,
  abertaInicialmente = false,
  aoSubmeterBusca,
}: {
  /** Texto do botão que fecha a folha, já com a contagem da tela. */
  rotuloVer: string;
  /** Atalhos do Início chegam com `filtros=1`: a folha abre sozinha na montagem. */
  abertaInicialmente?: boolean;
  aoSubmeterBusca?: () => void;
}) {
  const {
    eventos,
    filtros,
    setFiltros,
    origem,
    obterLocalizacao,
    limparFiltros,
  } = useAgenda();
  const cores = useCores();
  const [aberta, setAberta] = useState(abertaInicialmente);
  const chips = chipsDeFiltros(filtros, rotulosFiltros());
  const opcoes = useMemo(() => opcoesDeFiltros(eventos), [eventos]);
  return (
    <>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing["3"],
          paddingHorizontal: spacing["4"],
        }}
      >
        <CampoBusca
          sobreAzul
          valor={filtros.busca}
          aoMudar={(busca) => setFiltros((atual) => ({ ...atual, busca }))}
          aoEnviar={aoSubmeterBusca}
          placeholder={t("agenda.busca")}
          rotulo={t("agenda.busca")}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            chips.length
              ? t("agenda.filtrosAcaoContagem", { count: chips.length })
              : t("agenda.filtros")
          }
          onPress={() => {
            Keyboard.dismiss();
            setAberta(true);
          }}
          style={{
            width: control.md,
            height: control.md,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: radius["2xl"],
            backgroundColor: cores.card,
          }}
        >
          <Icone nome="filtros" cor={cores.cardForeground} tamanho={24} />
          {chips.length ? (
            <View
              style={{
                position: "absolute",
                top: -6,
                right: -6,
                minWidth: 22,
                height: 22,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: radius.full,
                paddingHorizontal: spacing["1"],
                backgroundColor: cores.sun,
              }}
            >
              <Texto
                papel="legenda"
                peso="800"
                style={{ color: cores.sunForeground }}
              >
                {chips.length}
              </Texto>
            </View>
          ) : null}
        </Pressable>
      </View>
      {chips.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            gap: spacing["2"],
            paddingHorizontal: spacing["4"],
          }}
        >
          {chips.map((chip) => (
            <Chip
              key={chip.chave}
              variante="sobreAzul"
              rotulo={chip.rotulo}
              rotuloAcessibilidade={t("agenda.removerFiltro", {
                nome: chip.rotulo,
              })}
              aoRemover={() =>
                setFiltros((atual) => semFiltro(atual, chip.chave))
              }
            />
          ))}
        </ScrollView>
      ) : null}
      <FolhaFiltros
        visivel={aberta}
        aoFechar={() => setAberta(false)}
        filtros={filtros}
        aoMudar={setFiltros}
        aoLimpar={limparFiltros}
        temOrigem={origem !== null}
        aoPedirLocalizacao={obterLocalizacao}
        rotuloVer={rotuloVer}
        {...opcoes}
      />
    </>
  );
}

/** Linha "N resultados" + "Ordenar: mais perto/data"; o texto e o rótulo anunciam a ação. */
export function AlternarOrdem({ contagem }: { contagem: string }) {
  const { perto, alternarPerto } = useAgenda();
  const cores = useCores();
  const acao = perto ? t("agenda.ordemData") : t("agenda.ordenarPerto");
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: spacing["3"],
      }}
    >
      <Texto
        papel="apoio"
        tom="apoio"
        accessibilityLiveRegion="polite"
        style={{ flexShrink: 1 }}
      >
        {contagem}
      </Texto>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={acao}
        onPress={() => void alternarPerto()}
        hitSlop={8}
        style={{
          minHeight: ALVO_MINIMO,
          flexDirection: "row",
          alignItems: "center",
          gap: spacing["1"],
        }}
      >
        <Texto papel="apoio" tom="acao" peso="600">
          {acao}
        </Texto>
        <Icone nome="seta" cor={cores.brandLink} tamanho={16} />
      </Pressable>
    </View>
  );
}
