import type { RotaDeAba } from "@farol/tokens/org";
import type { NativeTabsTriggerIconProps } from "expo-router/native-tabs";

/** Ícone de cada aba do contrato; a ordem e o rótulo vêm de packages/tokens/org/<id>.json. */
export const ICONES: Record<RotaDeAba, NativeTabsTriggerIconProps> = {
  index: { sf: { default: "house", selected: "house.fill" }, md: "home" },
  agora: { sf: { default: "clock", selected: "clock.fill" }, md: "schedule" },
  territorio: {
    sf: {
      default: "mappin.and.ellipse",
      selected: "mappin.and.ellipse",
    },
    md: "explore",
  },
  agenda: { sf: "calendar", md: "calendar_month" },
  mapa: { sf: { default: "map", selected: "map.fill" }, md: "map" },
  favoritos: {
    sf: { default: "heart", selected: "heart.fill" },
    md: "favorite",
  },
  conta: { sf: { default: "person", selected: "person.fill" }, md: "person" },
  participar: {
    sf: { default: "hand.raised", selected: "hand.raised.fill" },
    md: "how_to_vote",
  },
  conversar: {
    sf: {
      default: "bubble.left.and.bubble.right",
      selected: "bubble.left.and.bubble.right.fill",
    },
    md: "forum",
  },
  "minha-rede": {
    sf: { default: "person", selected: "person.fill" },
    md: "person",
  },
};
