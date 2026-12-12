import * as Location from "expo-location";
import type { Coordenada } from "./distancia";

// Uma posição vale por 15 min: depois disso o app volta a pedir em vez de
// ordenar/filtrar por onde a pessoa estava (T6/Mapa-4 do relatório).
export const VALIDADE_LOCALIZACAO_MS = 15 * 60_000;

let ultima: { coordenada: Coordenada; obtidaEm: number } | null = null;

/**
 * Coordenada obtida por um gesto nesta sessão, enquanto ainda válida; null
 * quando ainda não houve ou quando já venceu.
 */
export function localizacaoConhecida(agora = Date.now()): Coordenada | null {
  if (!ultima || agora - ultima.obtidaEm > VALIDADE_LOCALIZACAO_MS) return null;
  return ultima.coordenada;
}

/**
 * Pede permissão e lê a posição atual. Só deve ser chamada a partir de um gesto
 * (botão) — nunca em efeito de montagem. Cada gesto lê de novo: a pessoa pode
 * ter se movido desde o anterior. Retorna null (e deixa o app íntegro) quando
 * negada, indisponível ou em erro.
 */
export async function pedirLocalizacao(): Promise<Coordenada | null> {
  try {
    const permissao = await Location.requestForegroundPermissionsAsync();
    if (!permissao.granted) return null;
    const atual = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    ultima = {
      coordenada: {
        latitude: atual.coords.latitude,
        longitude: atual.coords.longitude,
      },
      obtidaEm: Date.now(),
    };
    return ultima.coordenada;
  } catch {
    return null;
  }
}
