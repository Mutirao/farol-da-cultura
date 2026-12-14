import { t } from "@farol/i18n";
import { spacing } from "@farol/tokens/native";
import { type ReactNode, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { rotulosDia } from "./compartilhar";
import { BotaoPilula, Chip, FolhaInferior } from "./componentes";
import { useCores } from "./cores";
import {
  alternarCategoria,
  aplicarData,
  aplicarPeriodo,
  aplicarProcedencia,
  categoriasDoFiltro,
  DISTANCIAS_KM,
  type Filtros,
  rotuloDia,
} from "./dados";

const PERIODOS = [
  ["proximos", "agenda.proximos"],
  ["hoje", "agenda.hoje"],
  ["amanha", "agenda.amanha"],
  ["fimdesemana", "agenda.fimDeSemana"],
  ["semana", "agenda.semana"],
  ["mes", "agenda.mes"],
  ["embreve", "home.emBreve"],
] as const;
const MAX_DIAS = 14;
// Acima disso, "Publicado por" e "Município" escondem o grupo (mesmo risco: procedência
// de espaço/agente/subsite e município podem multiplicar em dezenas de opções).
const MAX_CHIPS_FACETA = 8;

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  const cores = useCores();
  return (
    <View style={{ gap: spacing["3"] }}>
      <Text
        accessibilityRole="header"
        style={{ color: cores.brandInk, fontSize: 18, fontWeight: "800" }}
      >
        {titulo}
      </Text>
      <View
        style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing["2"] }}
      >
        {children}
      </View>
    </View>
  );
}

/**
 * Filtros da Agenda em folha: só controles React Native dentro do Modal (nada de
 * `@expo/ui` aqui). Cada toque já filtra a lista por trás; o botão mostra a contagem.
 */
export function FolhaFiltros({
  visivel,
  aoFechar,
  filtros,
  aoMudar,
  aoLimpar,
  categorias,
  fontes,
  procedencias,
  dias,
  municipios,
  recursos,
  temOrigem,
  aoPedirLocalizacao,
  rotuloVer,
}: {
  visivel: boolean;
  aoFechar: () => void;
  filtros: Filtros;
  aoMudar: (filtros: Filtros) => void;
  aoLimpar: () => void;
  categorias: string[];
  /** Instâncias (nível 1, ADR-0010) que existem na agenda, com o slug para filtrar. */
  fontes: { slug: string; rotulo: string }[];
  /** Rótulos de "Publicado por" que existem na agenda, com o slug para filtrar. */
  procedencias: { slug: string; rotulo: string }[];
  /** Dias (YYYY-MM-DD) com eventos, do mais próximo ao mais distante. */
  dias: string[];
  municipios: string[];
  recursos: string[];
  temOrigem: boolean;
  /** Pede a permissão (gesto do usuário); true quando a localização foi obtida. */
  aoPedirLocalizacao: () => Promise<boolean>;
  rotuloVer: string;
}) {
  const cores = useCores();
  const [semLocalizacao, setSemLocalizacao] = useState(false);
  const selecionadas = categoriasDoFiltro(filtros);
  const rotulos = rotulosDia();
  // "Hoje" e "Amanhã" já são atalhos de período: os dias avulsos começam depois deles.
  const diasEscolhiveis = dias
    .map((dia) => ({
      dia,
      rotulo: rotuloDia(`${dia}T12:00:00-03:00`, new Date(), rotulos),
    }))
    .filter(
      ({ rotulo }) => rotulo !== rotulos.hoje && rotulo !== rotulos.amanha,
    )
    .slice(0, MAX_DIAS);

  async function escolherDistancia(km: number | null) {
    if (km !== null && !temOrigem) {
      const ok = await aoPedirLocalizacao();
      setSemLocalizacao(!ok);
      if (!ok) return;
    } else {
      setSemLocalizacao(false);
    }
    aoMudar({ ...filtros, distanciaKm: km });
  }

  return (
    <FolhaInferior
      visivel={visivel}
      titulo={t("agenda.filtrosTitulo")}
      aoFechar={aoFechar}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ flexShrink: 1 }}
        contentContainerStyle={{
          padding: spacing["4"],
          gap: spacing["6"],
        }}
      >
        <Grupo titulo={t("agenda.quando")}>
          {PERIODOS.map(([valor, chave]) => (
            <Chip
              key={valor}
              rotulo={t(chave)}
              selecionado={filtros.data === "" && filtros.periodo === valor}
              aoPressionar={() => aoMudar(aplicarPeriodo(filtros, valor))}
            />
          ))}
          {diasEscolhiveis.map(({ dia, rotulo }) => (
            <Chip
              key={dia}
              rotulo={rotulo}
              selecionado={filtros.data === dia}
              aoPressionar={() =>
                aoMudar(
                  filtros.data === dia
                    ? aplicarPeriodo(filtros, filtros.periodo)
                    : aplicarData(filtros, dia),
                )
              }
            />
          ))}
        </Grupo>

        {fontes.length > 1 ? (
          <Grupo titulo={t("agenda.fonte")}>
            <Chip
              rotulo={t("agenda.todaFonte")}
              selecionado={filtros.fonte === ""}
              aoPressionar={() => aoMudar({ ...filtros, fonte: "" })}
            />
            {fontes.map(({ slug, rotulo }) => (
              <Chip
                key={slug}
                rotulo={rotulo}
                selecionado={filtros.fonte === slug}
                aoPressionar={() => aoMudar({ ...filtros, fonte: slug })}
              />
            ))}
          </Grupo>
        ) : null}

        {procedencias.length > 1 && procedencias.length <= MAX_CHIPS_FACETA ? (
          <Grupo titulo={t("agenda.procedencia")}>
            <Chip
              rotulo={t("agenda.todaProcedencia")}
              selecionado={filtros.procedencia === ""}
              aoPressionar={() =>
                aoMudar({ ...filtros, procedencia: "", procedenciaRotulo: "" })
              }
            />
            {procedencias.map(({ slug, rotulo }) => (
              <Chip
                key={slug}
                rotulo={rotulo}
                selecionado={filtros.procedencia === slug}
                aoPressionar={() =>
                  aoMudar(aplicarProcedencia(filtros, slug, rotulo))
                }
              />
            ))}
          </Grupo>
        ) : null}

        <Grupo titulo={t("agenda.destaque")}>
          <Chip
            rotulo={t("agenda.todosDestaque")}
            selecionado={!filtros.destaque}
            aoPressionar={() => aoMudar({ ...filtros, destaque: false })}
          />
          <Chip
            rotulo={t("agenda.emDestaque")}
            selecionado={filtros.destaque}
            aoPressionar={() => aoMudar({ ...filtros, destaque: true })}
          />
        </Grupo>

        {categorias.length ? (
          <Grupo titulo={t("agenda.categoria")}>
            {categorias.map((nome) => (
              <Chip
                key={nome}
                rotulo={nome}
                selecionado={selecionadas.includes(nome)}
                aoPressionar={() => aoMudar(alternarCategoria(filtros, nome))}
              />
            ))}
          </Grupo>
        ) : null}

        <Grupo titulo={t("agenda.preco")}>
          <Chip
            rotulo={t("agenda.qualquerPreco")}
            selecionado={filtros.ingresso === ""}
            aoPressionar={() => aoMudar({ ...filtros, ingresso: "" })}
          />
          <Chip
            rotulo={t("agenda.gratuito")}
            selecionado={filtros.ingresso === "gratuito"}
            aoPressionar={() => aoMudar({ ...filtros, ingresso: "gratuito" })}
          />
          <Chip
            rotulo={t("agenda.pago")}
            selecionado={filtros.ingresso === "pago"}
            aoPressionar={() => aoMudar({ ...filtros, ingresso: "pago" })}
          />
        </Grupo>

        <Grupo titulo={t("agenda.distancia")}>
          <Chip
            rotulo={t("agenda.qualquerDistancia")}
            selecionado={filtros.distanciaKm === null}
            aoPressionar={() => void escolherDistancia(null)}
          />
          {DISTANCIAS_KM.map((km) => (
            <Chip
              key={km}
              rotulo={t(`agenda.ate${km}km`)}
              selecionado={filtros.distanciaKm === km}
              aoPressionar={() => void escolherDistancia(km)}
            />
          ))}
          {semLocalizacao ? (
            <Text
              accessibilityRole="alert"
              style={{ width: "100%", color: cores.destructive, fontSize: 14 }}
            >
              {t("agenda.distanciaSemLocalizacao")}
            </Text>
          ) : null}
        </Grupo>

        {municipios.length > 1 && municipios.length <= MAX_CHIPS_FACETA ? (
          <Grupo titulo={t("agenda.municipio")}>
            <Chip
              rotulo={t("agenda.todosMunicipios")}
              selecionado={filtros.municipio === ""}
              aoPressionar={() => aoMudar({ ...filtros, municipio: "" })}
            />
            {municipios.map((nome) => (
              <Chip
                key={nome}
                rotulo={nome}
                selecionado={filtros.municipio === nome}
                aoPressionar={() => aoMudar({ ...filtros, municipio: nome })}
              />
            ))}
          </Grupo>
        ) : null}

        {recursos.length ? (
          <Grupo titulo={t("agenda.acessibilidade")}>
            <Chip
              rotulo={t("agenda.todaAcessibilidade")}
              selecionado={filtros.acessibilidade === ""}
              aoPressionar={() => aoMudar({ ...filtros, acessibilidade: "" })}
            />
            {recursos.map((nome) => (
              <Chip
                key={nome}
                rotulo={nome}
                selecionado={filtros.acessibilidade === nome}
                aoPressionar={() =>
                  aoMudar({ ...filtros, acessibilidade: nome })
                }
              />
            ))}
          </Grupo>
        ) : null}
      </ScrollView>
      <View
        style={{
          flexDirection: "row",
          gap: spacing["3"],
          paddingHorizontal: spacing["4"],
          paddingTop: spacing["2"],
        }}
      >
        <View style={{ flex: 1 }}>
          <BotaoPilula
            rotulo={t("agenda.limpar")}
            variante="secundario"
            aoPressionar={aoLimpar}
          />
        </View>
        <View style={{ flex: 1.4 }}>
          <BotaoPilula rotulo={rotuloVer} aoPressionar={aoFechar} />
        </View>
      </View>
    </FolhaInferior>
  );
}
