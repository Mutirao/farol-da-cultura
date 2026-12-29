import { spacing, typography } from "@farol/tokens/native";
import { Image } from "expo-image";
import { Text, View } from "react-native";
import { MARCA, ORG } from "../org/marca";
import { useCores } from "./cores";

// Artes extraídas dos JPEGs de referência do Lab.Público (farol-splash-novo e
// farol-inicio-novo). Trocar pelos arquivos oficiais quando o design entregar;
// as proporções abaixo vêm destes arquivos.
const LOGO_ESCURO = require("../../assets/images/logo-farol-escuro.png");
const LOGO_CLARO = require("../../assets/images/logo-farol-claro.png");
const FAIXA = require("../../assets/images/faixa-geometrica.png");
const RAZAO_ESCURO = 720 / 960;
const RAZAO_CLARO = 748 / 304;
const AZULEJOS_POR_FAIXA = 12;

/**
 * Logo do Farol. "escuro" = vertical, marca colorida e nome em ameixa (fundo
 * claro); "claro" = horizontal, tudo em branco (fundo azul).
 */
export function LogoFarol({
  variante,
  largura,
  rotulo,
}: {
  variante: "escuro" | "claro";
  largura: number;
  rotulo: string;
}) {
  const cores = useCores();
  const razao = variante === "escuro" ? RAZAO_ESCURO : RAZAO_CLARO;
  if (ORG !== null) {
    // Organização sem arte própria: o nome faz as vezes da logo.
    const tipo = typography[variante === "escuro" ? "display" : "bloco"];
    return (
      <Text
        accessibilityRole="header"
        style={{
          color:
            variante === "escuro"
              ? cores.splashForeground
              : cores.heroForeground,
          fontSize: tipo.size,
          lineHeight: tipo.lineHeight,
          fontWeight: tipo.weight,
          letterSpacing: tipo.tracking,
          textAlign: variante === "escuro" ? "center" : "left",
        }}
      >
        {MARCA.nome}
      </Text>
    );
  }
  return (
    <Image
      source={variante === "escuro" ? LOGO_ESCURO : LOGO_CLARO}
      contentFit="contain"
      accessibilityLabel={rotulo}
      style={{ width: largura, height: largura / razao }}
    />
  );
}

/**
 * Faixa geométrica decorativa que separa o cabeçalho azul do conteúdo: 12
 * azulejos ocupam a largura; em telas largas o azulejo para em 40 e a faixa repete.
 */
export function FaixaGeometrica({ largura }: { largura: number }) {
  const lado = Math.min(largura / AZULEJOS_POR_FAIXA, 40);
  const copias = Math.ceil(largura / (lado * AZULEJOS_POR_FAIXA));
  if (MARCA.faixa)
    return (
      <View style={{ height: spacing["2"], backgroundColor: MARCA.faixa }} />
    );
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row", height: lado, overflow: "hidden" }}
    >
      {Array.from({ length: copias }, (_, i) => (
        <Image
          // biome-ignore lint/suspicious/noArrayIndexKey: cópias idênticas e estáticas; a posição é a única identidade.
          key={i}
          source={FAIXA}
          contentFit="fill"
          style={{ width: lado * AZULEJOS_POR_FAIXA, height: lado }}
        />
      ))}
    </View>
  );
}

// Círculos do rodapé do splash, medidos no mockup (591 px de largura) e
// expressos em larguras de tela, a partir da borda inferior:
// [centro x, distância do topo ao rodapé, diâmetro, cor].
const CIRCULOS = [
  [0.228, 0.545, 1.188, MARCA.circulos[0]],
  [0.888, 0.646, 0.954, MARCA.circulos[1]],
  [1.0, 0.415, 0.728, MARCA.circulos[2]],
] as const;

/** Três círculos sobrepostos ancorados no rodapé do splash (no Farol: laranja, amarelo, verde). */
export function CirculosSplash({ largura }: { largura: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        overflow: "hidden",
      }}
    >
      {CIRCULOS.map(([cx, altura, diametro, cor]) => (
        <View
          key={cor}
          style={{
            position: "absolute",
            left: (cx - diametro / 2) * largura,
            bottom: (altura - diametro) * largura,
            width: diametro * largura,
            height: diametro * largura,
            borderRadius: diametro * largura,
            backgroundColor: cor,
          }}
        />
      ))}
    </View>
  );
}
