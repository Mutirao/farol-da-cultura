export type InstanciaOficial = {
  id: string;
  nome: string;
  site: string;
  fuso: string;
  /** No catálogo e ligada: só com `ativa` e `integral` a prévia pode virar sincronização. */
  ativa: boolean;
  integral: boolean;
};
export type CatalogoOficial = {
  instancias: InstanciaOficial[];
  sincronizacao: boolean;
};
export type PedidoInstancias =
  | { acao: "listar" }
  | { acao: "buscar"; instancia: string }
  | { acao: "sincronizar"; instancia: string; revisao: string };

export type PreviaOficial = {
  de: string;
  ate: string;
  totalEventos: number;
  ocorrencias: number;
  rejeitadas: number;
  /** Eventos com o selo de destaque do parceiro (plano 12/12 §2). */
  destacados: number;
  eventos: {
    id: string;
    nome: string;
    inicio: string;
    municipio: string | null;
    ocorrencias: number;
    /** Rótulo "Publicado por"; null para agente individual. */
    procedencia: string | null;
  }[];
  /** Eventos por rótulo (null = sem rótulo), do maior para o menor. */
  procedencias: { nome: string | null; eventos: number }[];
  revisao: string;
  sincronizavel: boolean;
};

export type ResultadoSync = {
  eventos: { criados: number; alterados: number };
  datas: { criadas: number; alteradas: number; removidas: number };
};
