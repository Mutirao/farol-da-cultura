import { t } from "@farol/i18n";
import { radius, spacing } from "@farol/tokens/native";
import { useMemo, useState } from "react";
import { Keyboard, Pressable, ScrollView, Text, View } from "react-native";
import { useAgenda } from "./AgendaProvider";
import { CampoBusca, Chip } from "./componentes";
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
        }}
      >
        <CampoBusca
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
            width: 52,
            height: 52,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: radius["2xl"],
            backgroundColor: cores.hero,
          }}
        >
          <Icone nome="filtros" cor={cores.heroForeground} tamanho={24} />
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
                borderRadius: 11,
                paddingHorizontal: spacing["1"],
                backgroundColor: cores.sun,
              }}
            >
              <Text
                style={{
                  color: cores.sunForeground,
                  fontSize: 12,
                  fontWeight: "800",
                }}
              >
                {chips.length}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </View>
      {chips.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: spacing["2"] }}
        >
          {chips.map((chip) => (
            <Chip
              key={chip.chave}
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
      <Text
        accessibilityLiveRegion="polite"
        style={{ flexShrink: 1, color: cores.mutedForeground }}
      >
        {contagem}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={acao}
        onPress={() => void alternarPerto()}
        hitSlop={8}
        style={{
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: spacing["1"],
        }}
      >
        <Text
          style={{ color: cores.brandLink, fontSize: 15, fontWeight: "600" }}
        >
          {acao}
        </Text>
        <Icone nome="seta" cor={cores.brandLink} tamanho={16} />
      </Pressable>
    </View>
  );
}
