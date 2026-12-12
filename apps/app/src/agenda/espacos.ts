import {
  datasFiltradas,
  type Espaco,
  type Evento,
  type Filtros,
  filtrar,
} from "./dados";
import { type Coordenada, haversineKm } from "./distancia";

export type EspacoComEventos = {
  espaco: Espaco;
  eventos: Evento[];
  /** Distância até a origem em km; null quando não há origem nesta sessão. */
  km: number | null;
};

/**
 * Espaços com coordenadas que recebem ao menos uma data (dentro do filtro) dos
 * eventos que passam nos filtros (busca, categoria, período, preço, distância…),
 * com os eventos de cada um e a distância até a origem. Ordena por proximidade
 * quando pedido e houver origem; senão por nome.
 */
export function espacosComEventos(
  eventos: Evento[],
  filtros: Filtros,
  origem: Coordenada | null,
  porPerto: boolean,
  agora = new Date(),
): EspacoComEventos[] {
  const mapa = new Map<number, EspacoComEventos>();
  for (const evento of filtrar(eventos, filtros, agora, origem)) {
    for (const { espaco } of datasFiltradas(evento, filtros, agora)) {
      if (!espaco || espaco.latitude === null || espaco.longitude === null)
        continue;
      let item = mapa.get(espaco.id);
      if (!item) {
        item = {
          espaco,
          eventos: [],
          km: origem
            ? haversineKm(origem, {
                latitude: espaco.latitude,
                longitude: espaco.longitude,
              })
            : null,
        };
        mapa.set(espaco.id, item);
      }
      if (!item.eventos.includes(evento)) item.eventos.push(evento);
    }
  }
  const lista = [...mapa.values()];
  return porPerto && origem
    ? lista.sort((a, b) => (a.km ?? 0) - (b.km ?? 0))
    : lista.sort((a, b) => a.espaco.nome.localeCompare(b.espaco.nome, "pt-BR"));
}
