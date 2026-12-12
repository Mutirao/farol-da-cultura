import { palette } from "@farol/tokens/native";
import { Image } from "expo-image";
import { View } from "react-native";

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
  const razao = variante === "escuro" ? RAZAO_ESCURO : RAZAO_CLARO;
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

const { farol } = palette;
// Círculos do rodapé do splash, medidos no mockup (591 px de largura) e
// expressos em larguras de tela, a partir da borda inferior:
// [centro x, distância do topo ao rodapé, diâmetro, cor].
const CIRCULOS = [
  [0.228, 0.545, 1.188, farol.orange],
  [0.888, 0.646, 0.954, farol.yellow],
  [1.0, 0.415, 0.728, farol.green500],
] as const;

/** Três círculos sobrepostos ancorados no rodapé do splash (laranja, amarelo, verde). */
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
