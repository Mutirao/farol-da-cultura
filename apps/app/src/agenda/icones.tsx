import { SymbolView } from "expo-symbols";
import type { ColorValue } from "react-native";

// SF Symbols no iOS; Material Symbols no Android e na web (expo-symbols).
// O coração não tem variante "cheia" no Material: o estado vem da cor.
const ICONES = {
  busca: { ios: "magnifyingglass", md: "search" },
  filtros: { ios: "slider.horizontal.3", md: "tune" },
  sino: { ios: "bell", md: "notifications" },
  coracao: { ios: "heart", md: "favorite" },
  coracaoCheio: { ios: "heart.fill", md: "favorite" },
  compartilhar: { ios: "square.and.arrow.up", md: "share" },
  local: { ios: "mappin.and.ellipse", md: "location_on" },
  relogio: { ios: "clock", md: "schedule" },
  fechar: { ios: "xmark", md: "close" },
  voltar: { ios: "chevron.left", md: "arrow_back" },
  seta: { ios: "chevron.right", md: "chevron_right" },
  baixo: { ios: "chevron.down", md: "expand_more" },
  carro: { ios: "car", md: "directions_car" },
  onibus: { ios: "bus", md: "directions_bus" },
  bicicleta: { ios: "bicycle", md: "directions_bike" },
  aPe: { ios: "figure.walk", md: "directions_walk" },
  copiar: { ios: "doc.on.doc", md: "content_copy" },
  abrirExterno: { ios: "arrow.up.right.square", md: "open_in_new" },
  link: { ios: "link", md: "link" },
  mais: { ios: "ellipsis", md: "more_horiz" },
  conversa: { ios: "message", md: "chat" },
  ok: { ios: "checkmark", md: "check" },
  acessivel: { ios: "figure.roll", md: "accessible" },
  info: { ios: "info.circle", md: "info" },
  mapa: { ios: "map", md: "map" },
  ingresso: { ios: "ticket", md: "confirmation_number" },
  agenda: { ios: "calendar", md: "event" },
} as const;

export type NomeIcone = keyof typeof ICONES;

/** Ícone decorativo: o rótulo de acessibilidade fica no controle que o contém. */
export function Icone({
  nome,
  cor,
  tamanho = 22,
}: {
  nome: NomeIcone;
  cor: ColorValue;
  tamanho?: number;
}) {
  const icone = ICONES[nome];
  return (
    <SymbolView
      name={{ ios: icone.ios, android: icone.md, web: icone.md }}
      size={tamanho}
      tintColor={cor}
      accessible={false}
      importantForAccessibility="no"
    />
  );
}
