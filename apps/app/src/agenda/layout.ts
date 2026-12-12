import { Platform } from "react-native";

/**
 * Na web as abas nativas viram uma pílula fixa no topo (24 px de margem + 40 px
 * de altura + folga); o conteúdo das abas desce esse tanto para não ficar embaixo dela.
 */
export const RESERVA_ABAS_WEB = Platform.OS === "web" ? 72 : 0;

/** Largura máxima do conteúdo: em telas largas (web, tablet) a coluna fica centralizada. */
export const COLUNA_MAX = 760;
