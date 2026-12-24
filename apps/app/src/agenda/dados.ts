import { z } from "zod";
import {
  aplicarRecorte,
  buscarOrganizacao,
  filtrosDoRecorte,
  orgDoAmbiente,
  recorteVazio,
} from "../org/recorte";
import { type Coordenada, distanciaEvento } from "./distancia";

const id = z.number().int().positive().safe();
const instante = z.string().refine((v) => Number.isFinite(Date.parse(v)));
const https = z
  .string()
  .url()
  .refine((v) => v.startsWith("https://"));
const EspacoSchema = z.object({
  id,
  nome: z.string(),
  descricao: z.string().nullable(),
  endereco: z.string().nullable(),
  municipio: z.string().nullable(),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  acessibilidade_fisica: z.array(z.string()),
});
export const EventoSchema = z.object({
  id,
  fonte: z.string(),
  id_externo: z.string(),
  // ADR-0010 D3: quem registrou o evento no Mapa. Coluna ausente no banco faz o PostgREST
  // recusar o select inteiro (fallback em buscarAgenda); o catch é para valor fora do formato.
  procedencia: z.string().nullable().catch(null),
  procedencia_nome: z.string().nullable().catch(null),
  // Selo de destaque do parceiro aplicado na instância (plano 12/12 §2).
  destaque: z.boolean().catch(false),
  nome: z.string(),
  descricao_curta: z.string().nullable(),
  descricao_longa: z.string().nullable(),
  classificacao_etaria: z.string().nullable(),
  imagem_url: https.nullable().catch(null),
  categorias: z.array(z.object({ categorias: z.object({ nome: z.string() }) })),
  datas: z.array(
    z.object({
      id,
      inicio: instante,
      fim: instante.nullable(),
      preco: z.string().nullable(),
      gratuito: z.boolean().nullable(),
      espaco: EspacoSchema.nullable(),
    }),
  ),
});
export type Evento = z.infer<typeof EventoSchema>;
export type DataEvento = Evento["datas"][number];
export type Espaco = z.infer<typeof EspacoSchema>;

const urlBaseGoogleMaps = "https://www.google.com/maps/search/?api=1&query=";
const urlBaseDirecoesMaps =
  "https://www.google.com/maps/dir/?api=1&destination=";
export type ModoRota = "walking" | "transit" | "bicycling" | "driving";

function destinoEspaco(espaco: Espaco): string | null {
  if (espaco.latitude !== null && espaco.longitude !== null)
    return `${espaco.latitude},${espaco.longitude}`;
  const endereco = [espaco.endereco, espaco.municipio]
    .filter(Boolean)
    .join(", ");
  return endereco ? encodeURIComponent(endereco) : null;
}

export function urlMapa(espaco: Espaco) {
  return espaco.latitude !== null && espaco.longitude !== null
    ? `${urlBaseGoogleMaps}${espaco.latitude},${espaco.longitude}`
    : null;
}
export function urlComoChegar(espaco: Espaco) {
  const destino = destinoEspaco(espaco);
  return destino ? `${urlBaseGoogleMaps}${destino}` : null;
}
export function urlRotaModo(espaco: Espaco, modo: ModoRota) {
  const destino = destinoEspaco(espaco);
  return destino ? `${urlBaseDirecoesMaps}${destino}&travelmode=${modo}` : null;
}
export const chaveEvento = (evento: Evento) =>
  `${evento.fonte}:${evento.id_externo}`;

// ---- Séries: a fonte cria um registro por data; o app mostra um cartão com "+N datas" (E1.3) ----

/** Evento que reúne os registros de uma mesma série; `membros` guarda os originais. */
export type EventoSerie = Evento & { membros: Evento[] };

const porInicio = (a: DataEvento, b: DataEvento) =>
  Date.parse(a.inicio) - Date.parse(b.inicio);

/**
 * Registros com a mesma chave são a mesma série: mesma fonte, mesmo nome (sem acento,
 * caixa ou espaços repetidos) e mesmo espaço na primeira data. Sem espaço na primeira
 * data (ou sem nome) o registro nunca se une a outro: nome genérico não prova série.
 */
export function chaveSerie(evento: Evento): string | null {
  const espaco = [...evento.datas].sort(porInicio)[0]?.espaco?.id;
  const nome = semAcento(evento.nome).replace(/\s+/g, " ").trim();
  return espaco === undefined || !nome
    ? null
    : `${evento.fonte}|${nome}|${espaco}`;
}

function proximoInicio(evento: Evento, agoraMs: number) {
  let melhor = Number.POSITIVE_INFINITY;
  for (const data of evento.datas) {
    const fim = Date.parse(data.fim ?? data.inicio);
    if (fim >= agoraMs) melhor = Math.min(melhor, Date.parse(data.inicio));
  }
  return melhor;
}

const ultimoInicioAte = (evento: Evento, limiteMs: number) =>
  Math.max(
    Number.NEGATIVE_INFINITY,
    ...evento.datas
      .map((d) => Date.parse(d.inicio))
      .filter((t) => t <= limiteMs),
  );

/** Representante primeiro: quem tem a data em curso ou mais próxima; depois os encerrados, o mais recente antes. */
function ordenarMembros(membros: Evento[], agoraMs: number) {
  return [...membros].sort((a, b) => {
    const pa = proximoInicio(a, agoraMs);
    const pb = proximoInicio(b, agoraMs);
    if (pa !== pb) return pa < pb ? -1 : 1;
    const ua = ultimoInicioAte(a, Number.POSITIVE_INFINITY);
    const ub = ultimoInicioAte(b, Number.POSITIVE_INFINITY);
    return ua !== ub ? ub - ua : a.id - b.id;
  });
}

const primeiroPreenchido = <T>(valores: (T | null)[]): T | null =>
  valores.find((v): v is T => v !== null && v !== "") ?? null;

function mesclarSerie(membros: Evento[]): EventoSerie {
  const [representante] = membros;
  if (!representante) throw new Error("série vazia");
  const vistas = new Set<string>();
  const datas = membros
    .flatMap((m) => m.datas)
    // A mesma sessão cadastrada duas vezes conta uma só.
    .filter((d) => {
      const chave = `${d.inicio}|${d.espaco?.id ?? ""}`;
      if (vistas.has(chave)) return false;
      vistas.add(chave);
      return true;
    })
    .sort(porInicio);
  const categorias = [
    ...new Map(
      membros.flatMap((m) => m.categorias).map((c) => [c.categorias.nome, c]),
    ).values(),
  ];
  return {
    ...representante,
    datas,
    categorias,
    imagem_url: primeiroPreenchido(membros.map((m) => m.imagem_url)),
    descricao_curta: primeiroPreenchido(membros.map((m) => m.descricao_curta)),
    descricao_longa: primeiroPreenchido(membros.map((m) => m.descricao_longa)),
    classificacao_etaria: primeiroPreenchido(
      membros.map((m) => m.classificacao_etaria),
    ),
    membros,
  };
}

/**
 * Um evento por série, com as datas de todos os registros (ordenadas, sem repetir a mesma
 * sessão) e `membros` com os registros originais. Quem não tem par volta igual, com
 * `membros: [ele]`; a ordem de chegada se mantém.
 */
export function agruparSeries(
  eventos: Evento[],
  agora = new Date(),
): EventoSerie[] {
  const agoraMs = agora.getTime();
  const grupos = new Map<string, Evento[]>();
  const ordem: Evento[][] = [];
  for (const evento of eventos) {
    const chave = chaveSerie(evento);
    const grupo = chave === null ? undefined : grupos.get(chave);
    if (grupo) {
      grupo.push(evento);
      continue;
    }
    const novo = [evento];
    ordem.push(novo);
    if (chave !== null) grupos.set(chave, novo);
  }
  return ordem.map((membros) => {
    const [unico] = membros;
    return membros.length === 1 && unico
      ? { ...unico, membros }
      : mesclarSerie(ordenarMembros(membros, agoraMs));
  });
}

/** Registros originais de um evento (ele mesmo, se não for série). */
export const membrosDe = (evento: Evento): Evento[] =>
  "membros" in evento && Array.isArray(evento.membros)
    ? (evento.membros as Evento[])
    : [evento];

/** Chaves de favorito de todos os registros da série. */
export const chavesDoEvento = (evento: Evento) =>
  membrosDe(evento).map(chaveEvento);

/** Salvo quando qualquer registro da série está nos favoritos (guardados antes do agrupamento). */
export const eventoSalvo = (evento: Evento, favoritos: string[]) =>
  chavesDoEvento(evento).some((chave) => favoritos.includes(chave));

/** Salva o representante; se algum registro da série já estava salvo, remove todos. */
export function alternarFavoritoEvento(
  favoritos: string[],
  evento: Evento,
): string[] {
  const chaves = chavesDoEvento(evento);
  return chaves.some((chave) => favoritos.includes(chave))
    ? favoritos.filter((chave) => !chaves.includes(chave))
    : [...favoritos, chaveEvento(evento)];
}

/**
 * Registro da série que já começou (o que começou há menos tempo): é a ele que a avaliação
 * pós-evento se refere, pois o banco confere a data do registro recebido.
 */
export function membroIniciado(
  evento: Evento,
  agora = new Date(),
): Evento | undefined {
  const limite = agora.getTime();
  return membrosDe(evento)
    .filter((m) => eventoJaIniciou(m, agora))
    .sort((a, b) => ultimoInicioAte(b, limite) - ultimoInicioAte(a, limite))[0];
}

export const InstanciaPublicaSchema = z.object({
  slug: z.string(),
  nome: z.string(),
  base: z.string(),
  site_url: https,
});

export const INSTANCIAS_PADRAO: Record<string, string> = {
  "mapa-cultural-ce": "https://mapacultural.secult.ce.gov.br",
  "rede-das-artes": "https://rededasartes.cultura.gov.br",
  "mapas-tec-br": "https://mapas.tec.br",
};

/** Nome de exibição da instância (ADR-0010): o rótulo de "Publicado por" quando não há procedência. */
export const INSTANCIAS_NOMES: Record<string, string> = {
  "mapa-cultural-ce": "Mapa Cultural do Ceará",
  "rede-das-artes": "Rede das Artes (Funarte)",
  "mapas-tec-br": "Mapas Culturais (mapas.tec.br)",
};

/**
 * "Publicado por": o rótulo gravado pelo worker, ou o nome da instância; null quando não há
 * de quem falar (fonte desconhecida não fabrica rótulo).
 */
export function rotuloProcedencia(
  evento: Pick<Evento, "fonte" | "procedencia_nome">,
  nomesPorInstancia: Record<string, string> = INSTANCIAS_NOMES,
): string | null {
  return evento.procedencia_nome ?? nomesPorInstancia[evento.fonte] ?? null;
}

/**
 * Monta o link institucional de procedência (U3.4) somente para fonte
 * conhecida com URL HTTPS e ID numérico; fonte desconhecida devolve null.
 */
export function urlEventoInstitucional(
  evento: Pick<Evento, "fonte" | "id_externo">,
  sitesPorFonte: Record<string, string> = INSTANCIAS_PADRAO,
): string | null {
  if (!/^\d+$/.test(evento.id_externo)) return null;
  const site = sitesPorFonte[evento.fonte];
  if (!site) return null;
  try {
    const parsed = new URL(site);
    if (parsed.protocol !== "https:") return null;
    return `${parsed.origin}/evento/${evento.id_externo}/`;
  } catch {
    return null;
  }
}

/**
 * Link de compartilhamento/convite (E1.7): usa a URL web pública do Farol
 * (`/evento/:id?src=convite`) quando configurada em HTTPS, para abrir mesmo sem
 * o app instalado; caso contrário cai para o link institucional da fonte.
 */
export function urlConviteEvento(
  evento: Pick<Evento, "id" | "fonte" | "id_externo">,
  sitesPorFonte: Record<string, string> = INSTANCIAS_PADRAO,
  origemWeb?: string,
): string | null {
  if (origemWeb) {
    try {
      const parsed = new URL(origemWeb);
      if (parsed.protocol === "https:") {
        return `${parsed.origin}/evento/${evento.id}?src=convite`;
      }
    } catch {
      // Origem inválida: cai no link institucional.
    }
  }
  return urlEventoInstitucional(evento, sitesPorFonte);
}

/** True apenas quando ao menos uma data do evento já iniciou (E2.3 / achado #7). */
export function eventoJaIniciou(
  evento: Pick<Evento, "datas">,
  agora = new Date(),
): boolean {
  const limite = agora.getTime();
  return evento.datas.some((d) => Date.parse(d.inicio) <= limite);
}

export async function buscarInstanciasPublicas(
  url: string | undefined,
  chavePublica: string | undefined,
  signal: AbortSignal,
  buscar: (url: string, opcoes: RequestInit) => Promise<Response> = fetch,
): Promise<Record<string, string>> {
  if (!url || !chavePublica) return { ...INSTANCIAS_PADRAO };
  const endpoint = new URL("/rest/v1/instancias_oficiais", url);
  endpoint.search = new URLSearchParams({
    select: "slug,nome,base,site_url",
  }).toString();
  const resposta = await buscar(endpoint.toString(), {
    headers: { apikey: chavePublica, Accept: "application/json" },
    signal,
  });
  if (!resposta.ok) return { ...INSTANCIAS_PADRAO };
  const lista = z
    .array(InstanciaPublicaSchema)
    .safeParse(await resposta.json());
  if (!lista.success || lista.data.length === 0)
    return { ...INSTANCIAS_PADRAO };
  return Object.fromEntries(lista.data.map((i) => [i.slug, i.site_url]));
}

/**
 * Instante da última sincronização da agenda (RPC pública `agenda_atualizada_em`). Qualquer
 * falha vira null: banco sem a migração (404), sem sincronização ainda ou rede fora não
 * podem derrubar a agenda; a tela só deixa de mostrar a data.
 */
export async function buscarAtualizadaEm(
  url: string | undefined,
  chavePublica: string | undefined,
  signal: AbortSignal,
  buscar: (url: string, opcoes: RequestInit) => Promise<Response> = fetch,
): Promise<Date | null> {
  if (!url || !chavePublica) return null;
  try {
    const resposta = await buscar(
      new URL("/rest/v1/rpc/agenda_atualizada_em", url).toString(),
      {
        method: "POST",
        headers: {
          apikey: chavePublica,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: "{}",
        signal,
      },
    );
    if (!resposta.ok) return null;
    const bruto: unknown = await resposta.json();
    if (typeof bruto !== "string") return null;
    const instante = Date.parse(bruto);
    return Number.isFinite(instante) ? new Date(instante) : null;
  } catch {
    return null;
  }
}

const SELECAO =
  "id,fonte,id_externo,nome,descricao_curta,descricao_longa,classificacao_etaria,imagem_url,procedencia,procedencia_nome,destaque,categorias:eventos_categorias(categorias(nome)),datas:eventos_datas(id,inicio,fim,preco,gratuito,espaco:espacos(id,nome,descricao,endereco,municipio,latitude,longitude,acessibilidade_fisica))";
// App publicado antes das migrações do ADR-0010: repete sem as colunas novas (uma vez por carregamento).
const SELECAO_SEM_PROCEDENCIA = SELECAO.replace(
  ",procedencia,procedencia_nome",
  "",
).replace(",destaque", "");

// Só chave pública no bundle; as permissões de leitura são as políticas RLS do servidor.
export async function buscarAgenda(
  url: string | undefined,
  chavePublica: string | undefined,
  signal: AbortSignal,
  buscar: (url: string, opcoes: RequestInit) => Promise<Response> = fetch,
  slugOrg = orgDoAmbiente(),
): Promise<Evento[]> {
  if (!url || !chavePublica) throw new Error("configuracao");
  // Com organização, o recorte vem antes de qualquer consulta de evento: sem ele não há agenda.
  const org =
    slugOrg === null
      ? null
      : await buscarOrganizacao(
          slugOrg,
          url,
          {
            headers: { apikey: chavePublica, Accept: "application/json" },
            signal,
          },
          buscar,
        );
  if (org && recorteVazio(org)) return [];
  let selecao = SELECAO;
  const eventos: Evento[] = [];
  for (let pagina = 0; pagina < 50; pagina++) {
    const endpoint = new URL("/rest/v1/eventos", url);
    endpoint.search = new URLSearchParams({
      select: selecao,
      order: "id",
      limit: "200",
      offset: String(pagina * 200),
      ...(org ? filtrosDoRecorte(org) : {}),
    }).toString();
    const resposta = await buscar(endpoint.toString(), {
      headers: { apikey: chavePublica, Accept: "application/json" },
      signal,
    });
    if (!resposta.ok) {
      // PostgREST recusa o select inteiro quando a coluna não existe: banco ainda sem a migração.
      const semColuna =
        resposta.status === 400 &&
        selecao === SELECAO &&
        ((await resposta.text()) || "").includes("procedencia");
      if (!semColuna) throw new Error(`agenda HTTP ${resposta.status}`);
      selecao = SELECAO_SEM_PROCEDENCIA;
      pagina--;
      continue;
    }
    const lote = z.array(EventoSchema).parse(await resposta.json());
    eventos.push(...lote);
    if (lote.length < 200) return org ? aplicarRecorte(eventos, org) : eventos;
  }
  throw new Error("agenda excedeu limite de páginas");
}

export type Filtros = {
  busca: string;
  /** Slug da instância escolhida ("" = todas); nível 1 do ADR-0010, sempre poucas opções (uma por migração). */
  fonte: string;
  /** Slug da procedência escolhida ("" = todas); nível 2, pode ter muitas opções (espaço/agente/subsite). */
  procedencia: string;
  /** Rótulo da escolhida, para o chip e o grupo mostrarem texto. */
  procedenciaRotulo: string;
  /** Só o que o parceiro destacou com o selo (plano 12/12 §2). */
  destaque: boolean;
  periodo: string;
  data: string;
  categoria: string;
  categorias: string[];
  ingresso: string;
  municipio: string;
  acessibilidade: string;
  distanciaKm: number | null;
  /** Esconde o que já terminou hoje ("Hoje", "Hoje e amanhã"): corta o início da janela em `agora`. */
  futuro: boolean;
};
export const filtrosIniciais: Filtros = {
  busca: "",
  fonte: "",
  procedencia: "",
  procedenciaRotulo: "",
  destaque: false,
  periodo: "proximos",
  data: "",
  categoria: "",
  categorias: [],
  ingresso: "",
  municipio: "",
  acessibilidade: "",
  distanciaKm: null,
  futuro: false,
};

export function semAcento(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

const diaLocal = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Fortaleza",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
/** Dia local YYYY-MM-DD em America/Fortaleza (para filtro por data específica). */
export const diaLocalDe = (iso: string) => diaLocal.format(new Date(iso));

export function limitesPeriodo(
  periodo: string,
  agora: Date,
  dataEspecifica = "",
): [number, number] {
  const dia = 86_400_000;
  const matchData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataEspecifica);
  if (matchData) {
    const [, ano, mes, d] = matchData;
    const inicio = Date.UTC(Number(ano), Number(mes) - 1, Number(d), 3);
    return [inicio, inicio + dia];
  }
  if (periodo === "embreve") {
    const agoraMs = agora.getTime();
    return [agoraMs, agoraMs + 3 * 3_600_000];
  }
  const partes = diaLocal.formatToParts(agora);
  const n = (tipo: string) =>
    Number(partes.find((p) => p.type === tipo)?.value);
  // Fortaleza não adota horário de verão: início do dia local = 03h UTC.
  const hoje = Date.UTC(n("year"), n("month") - 1, n("day"), 3);
  if (periodo === "hoje") return [hoje, hoje + dia];
  if (periodo === "hoje_amanha") return [hoje, hoje + 2 * dia];
  if (periodo === "amanha") return [hoje + dia, hoje + 2 * dia];
  if (periodo === "semana") return [hoje, hoje + 7 * dia];
  if (periodo === "mes") return [hoje, hoje + 30 * dia];
  if (periodo === "fimdesemana") {
    // Próximo sábado 00h (hoje, se já for sábado) até segunda 00h, hora local.
    const dow = new Date(hoje).getUTCDay();
    const inicio = hoje + ((6 - dow + 7) % 7) * dia;
    return [inicio, inicio + 2 * dia];
  }
  // "Próximos eventos": o que já terminou hoje não é próximo; o em andamento continua valendo.
  return [agora.getTime(), Number.POSITIVE_INFINITY];
}

const periodosValidos = [
  "proximos",
  "embreve",
  "hoje",
  "hoje_amanha",
  "amanha",
  "semana",
  "mes",
  "fimdesemana",
];
const ingressosValidos = ["", "gratuito", "pago"];
export const DISTANCIAS_KM = [2, 5, 10] as const;
const distanciasValidas: readonly number[] = DISTANCIAS_KM;

/** "Hoje" e "Hoje e amanhã" só mostram o que ainda não terminou. */
function periodoSoFuturo(periodo: string) {
  return periodo === "hoje" || periodo === "hoje_amanha";
}

/** Escolhe um período pronto e descarta a data específica. */
export function aplicarPeriodo(filtros: Filtros, periodo: string): Filtros {
  return { ...filtros, periodo, data: "", futuro: periodoSoFuturo(periodo) };
}

/** Escolhe um dia específico (YYYY-MM-DD), que prevalece sobre o período pronto. */
export function aplicarData(filtros: Filtros, dia: string): Filtros {
  return { ...filtros, data: dia, futuro: false };
}

/** Escolhe uma procedência (toque de novo desliga); o chip do Mapa também usa. */
export function aplicarProcedencia(
  filtros: Filtros,
  slug: string,
  rotulo: string,
): Filtros {
  const mesmo = filtros.procedencia === slug;
  return {
    ...filtros,
    procedencia: mesmo ? "" : slug,
    procedenciaRotulo: mesmo ? "" : rotulo,
  };
}

/** Monta filtros a partir de parâmetros de rota, ignorando valores inválidos. */
export function filtrosDeParametros(parametros: {
  busca?: string;
  periodo?: string;
  ingresso?: string;
  distancia?: string;
}): Filtros {
  const dist = Number(parametros.distancia);
  const periodo = periodosValidos.includes(parametros.periodo ?? "")
    ? (parametros.periodo as string)
    : filtrosIniciais.periodo;
  return {
    ...filtrosIniciais,
    busca: typeof parametros.busca === "string" ? parametros.busca : "",
    periodo,
    futuro: periodoSoFuturo(periodo),
    ingresso: ingressosValidos.includes(parametros.ingresso ?? "")
      ? (parametros.ingresso ?? "")
      : filtrosIniciais.ingresso,
    distanciaKm: distanciasValidas.includes(dist) ? dist : null,
  };
}

/**
 * Favoritos com datas futuras, do mais próximo para o mais distante,
 * no máximo `limite`. Favoritos sem data futura ficam de fora.
 */
export function proximosFavoritos(
  eventos: Evento[],
  favoritos: string[],
  limite: number,
  agora = new Date(),
): Evento[] {
  return eventos
    .filter((evento) => eventoSalvo(evento, favoritos))
    .flatMap((evento) => {
      const primeira = datasFiltradas(evento, filtrosIniciais, agora)[0];
      return primeira ? [{ evento, inicio: Date.parse(primeira.inicio) }] : [];
    })
    .sort((a, b) => a.inicio - b.inicio)
    .slice(0, limite)
    .map(({ evento }) => evento);
}

/** Duração presumida de uma data sem hora de fim, só para saber se ainda está em curso. */
export const DURACAO_SEM_FIM_MS = 2 * 3_600_000;

export function datasFiltradas(
  evento: Evento,
  filtros: Filtros,
  agora: Date,
): DataEvento[] {
  const [de0, ate] = limitesPeriodo(filtros.periodo, agora, filtros.data);
  const de = filtros.futuro ? Math.max(de0, agora.getTime()) : de0;
  // Sem hora de fim, presume-se 2 h de duração só nas visões "a partir de agora"
  // (próximos, hoje/amanhã): o que começou há pouco ainda está acontecendo.
  const semFim =
    !filtros.data && (filtros.futuro || filtros.periodo === "proximos")
      ? DURACAO_SEM_FIM_MS
      : 0;
  return evento.datas
    .filter((data) => {
      const inicio = Date.parse(data.inicio);
      const fim = data.fim ? Date.parse(data.fim) : inicio + semFim;
      return (
        inicio < ate &&
        fim >= de &&
        (!filtros.ingresso ||
          data.gratuito === (filtros.ingresso === "gratuito")) &&
        (!filtros.municipio ||
          semAcento(data.espaco?.municipio ?? "") ===
            semAcento(filtros.municipio)) &&
        (!filtros.acessibilidade ||
          data.espaco?.acessibilidade_fisica.includes(filtros.acessibilidade))
      );
    })
    .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
}

/** Distância de edição <= 1 (inserção, remoção ou substituição) em O(n). */
function distanciaAteUm(a: string, b: string): boolean {
  const diff = a.length - b.length;
  if (Math.abs(diff) > 1) return false;
  let i = 0;
  let j = 0;
  let erros = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    erros++;
    if (erros > 1) return false;
    if (diff === 0) {
      i++;
      j++;
    } else if (diff > 0) {
      i++;
    } else {
      j++;
    }
  }
  return true;
}

/** Busca tolerante a acentos, ordem de palavras e 1 erro de digitação (>=4 chars). */
export function correspondeBusca(texto: string, busca: string): boolean {
  const termo = semAcento(busca.trim());
  if (!termo) return true;
  const alvo = semAcento(texto);
  if (alvo.includes(termo)) return true;
  const palavrasAlvo = alvo.split(/[^a-z0-9]+/).filter(Boolean);
  const tokens = termo.split(/[^a-z0-9]+/).filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.every((token) => {
    if (alvo.includes(token)) return true;
    if (token.length < 4) return false;
    return palavrasAlvo.some(
      (p) =>
        distanciaAteUm(p, token) ||
        (p.length > token.length &&
          distanciaAteUm(p.slice(0, token.length), token)),
    );
  });
}

/**
 * Opções que existem nos eventos carregados, para a folha de filtros: categorias,
 * dias (YYYY-MM-DD, do hoje em diante), municípios e recursos de acessibilidade.
 */
export function opcoesDeFiltros(eventos: Evento[], agora = new Date()) {
  const espacos = eventos.flatMap((e) =>
    e.datas.flatMap((d) => (d.espaco ? [d.espaco] : [])),
  );
  const hoje = diaLocalDe(agora.toISOString());
  const porNome = (a: string, b: string) => a.localeCompare(b, "pt-BR");
  return {
    categorias: [
      ...new Set(
        eventos.flatMap((e) => e.categorias.map((c) => c.categorias.nome)),
      ),
    ].sort(porNome),
    // Nível 1 (ADR-0010): uma por instância ativa no catálogo, nunca explode (migração humana).
    fontes: [
      ...new Map(
        eventos.map(
          (e) =>
            [
              e.fonte,
              { slug: e.fonte, rotulo: INSTANCIAS_NOMES[e.fonte] ?? e.fonte },
            ] as const,
        ),
      ).values(),
    ].sort((a, b) => porNome(a.rotulo, b.rotulo)),
    // Nível 2: uma opção por rótulo distinto, ordem de primeira aparição na agenda. Pode
    // crescer muito (espaço/agente/subsite): quem mostra decide o limite de exibição.
    procedencias: [
      ...new Map(
        eventos.flatMap((e) => {
          const rotulo = rotuloProcedencia(e);
          return rotulo
            ? [[rotulo, { slug: e.procedencia ?? e.fonte, rotulo }] as const]
            : [];
        }),
      ).values(),
    ],
    dias: [
      ...new Set(
        eventos.flatMap((e) => e.datas.map((d) => diaLocalDe(d.inicio))),
      ),
    ]
      .filter((dia) => dia >= hoje)
      .sort(),
    // Mesmo município em grafias diferentes vira uma só opção.
    municipios: [
      ...new Map(
        espacos.flatMap((e) =>
          e.municipio
            ? [[e.municipio.toLocaleLowerCase("pt-BR"), e.municipio] as const]
            : [],
        ),
      ).values(),
    ].sort(porNome),
    recursos: [
      ...new Set(espacos.flatMap((e) => e.acessibilidade_fisica)),
    ].sort(porNome),
  };
}

/** Categorias ativas: lista múltipla ou, por compatibilidade, a categoria única. */
export function categoriasDoFiltro(filtros: Filtros): string[] {
  if (filtros.categorias.length > 0) return filtros.categorias;
  return filtros.categoria ? [filtros.categoria] : [];
}

export function filtrar(
  eventos: Evento[],
  filtros: Filtros,
  agora = new Date(),
  origem: Coordenada | null = null,
): Evento[] {
  const busca = filtros.busca.trim();
  const categoriasAtivas = categoriasDoFiltro(filtros);
  return eventos
    .flatMap((evento) => {
      if (filtros.fonte && evento.fonte !== filtros.fonte) return [];
      if (
        categoriasAtivas.length > 0 &&
        !evento.categorias.some((c) =>
          categoriasAtivas.includes(c.categorias.nome),
        )
      )
        return [];
      // Filtro de procedência: rótulo gravado, ou o nome da instância, compara pelo slug.
      if (
        filtros.procedencia &&
        (evento.procedencia ?? evento.fonte) !== filtros.procedencia
      )
        return [];
      if (filtros.destaque && !evento.destaque) return [];
      if (filtros.distanciaKm !== null && origem) {
        const km = distanciaEvento(evento, origem);
        if (km === null || km > filtros.distanciaKm) return [];
      }
      const datas = datasFiltradas(evento, filtros, agora);
      const texto = [
        evento.nome,
        evento.descricao_curta,
        ...datas.flatMap((d) => [d.espaco?.nome, d.espaco?.municipio]),
      ].join(" ");
      const primeira = datas[0];
      return primeira && (!busca || correspondeBusca(texto, busca))
        ? [{ evento, inicio: Date.parse(primeira.inicio) }]
        : [];
    })
    .sort((a, b) => a.inicio - b.inicio)
    .map(({ evento }) => evento);
}

const dataLonga = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Fortaleza",
  weekday: "short",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
export const formatarDataLonga = (iso: string) =>
  dataLonga.format(new Date(iso));

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Fortaleza",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
export const formatarData = (iso: string) => dataHora.format(new Date(iso));

// ---- Rótulos de data/hora (Figma: "Hoje · 14h às 18h", "Sex. 14/nov · 19h") ----

const horaLocal = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Fortaleza",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const semanaCurta = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Fortaleza",
  weekday: "short",
});
const diaMesCurto = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Fortaleza",
  day: "2-digit",
  month: "short",
});
const maiuscula = (texto: string) =>
  texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);

const diaExtenso = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Fortaleza",
  weekday: "long",
  day: "numeric",
  month: "long",
});
/** "Sexta-feira, 7 de dezembro" (dia civil de Fortaleza). */
export const rotuloDiaCompleto = (iso: string) =>
  maiuscula(diaExtenso.format(new Date(iso)));

export type RotulosDia = { hoje: string; amanha: string; ate: string };
const ROTULOS_DIA: RotulosDia = { hoje: "Hoje", amanha: "Amanhã", ate: "Até" };

/** "Sex. 14/nov", sempre absoluto (convites são lidos depois, "amanhã" envelhece). */
export function rotuloDiaAbsoluto(iso: string): string {
  const data = new Date(iso);
  const partes = diaMesCurto.formatToParts(data);
  const numero = partes.find((p) => p.type === "day")?.value ?? "";
  const mes = (partes.find((p) => p.type === "month")?.value ?? "").replace(
    ".",
    "",
  );
  return `${maiuscula(semanaCurta.format(data))} ${numero}/${mes}`;
}

/** "Hoje", "Amanhã" ou "Sex. 14/nov", no dia civil de Fortaleza. */
export function rotuloDia(
  iso: string,
  agora = new Date(),
  rotulos: RotulosDia = ROTULOS_DIA,
): string {
  const dia = diaLocalDe(iso);
  if (dia === diaLocalDe(agora.toISOString())) return rotulos.hoje;
  // Fortaleza não adota horário de verão: +24 h é sempre o dia seguinte.
  const amanha = new Date(agora.getTime() + 86_400_000).toISOString();
  if (dia === diaLocalDe(amanha)) return rotulos.amanha;
  return rotuloDiaAbsoluto(iso);
}

/** "Sex. 14/nov · 19h30", absoluto. */
export const rotuloDataHora = (iso: string) =>
  `${rotuloDiaAbsoluto(iso)} · ${rotuloHora(iso)}`;

/** "14h" ou "19h30". */
export function rotuloHora(iso: string): string {
  const partes = horaLocal.formatToParts(new Date(iso));
  const hora = Number(partes.find((p) => p.type === "hour")?.value);
  const minuto = partes.find((p) => p.type === "minute")?.value ?? "00";
  return minuto === "00" ? `${hora}h` : `${hora}h${minuto}`;
}

/**
 * "Hoje · 14h às 18h" (fim no mesmo dia), "Sex. 14/nov · 19h" ou, para o que já
 * está em curso desde um dia anterior (exposição, temporada), até quando vai:
 * "Hoje · até 21h", "Até amanhã", "Até Dom. 22/dez".
 */
export function rotuloQuando(
  inicio: string,
  fim: string | null,
  agora = new Date(),
  rotulos: RotulosDia = ROTULOS_DIA,
): string {
  const hoje = diaLocalDe(agora.toISOString());
  if (fim !== null && diaLocalDe(inicio) < hoje && diaLocalDe(fim) >= hoje) {
    if (diaLocalDe(fim) === hoje)
      return `${rotulos.hoje} · ${rotulos.ate.toLocaleLowerCase("pt-BR")} ${rotuloHora(fim)}`;
    const dia = rotuloDia(fim, agora, rotulos);
    return `${rotulos.ate} ${dia === rotulos.amanha ? dia.toLocaleLowerCase("pt-BR") : dia}`;
  }
  const dia = rotuloDia(inicio, agora, rotulos);
  const abre = rotuloHora(inicio);
  const mesmoDia =
    fim !== null &&
    Date.parse(fim) > Date.parse(inicio) &&
    diaLocalDe(fim) === diaLocalDe(inicio);
  return `${dia} · ${mesmoDia && fim ? `${abre} às ${rotuloHora(fim)}` : abre}`;
}

/** Duração entre 1 minuto e 24 h; fora disso (ou sem fim) não é duração de sessão. */
export function duracaoMinutos(
  inicio: string,
  fim: string | null,
): number | null {
  if (!fim) return null;
  const minutos = Math.round((Date.parse(fim) - Date.parse(inicio)) / 60_000);
  return minutos >= 1 && minutos <= 24 * 60 ? minutos : null;
}

/** "45 min", "2h" ou "1h30". */
export function rotuloDuracao(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const resto = minutos % 60;
  return `${Math.floor(minutos / 60)}h${resto ? String(resto).padStart(2, "0") : ""}`;
}

// ---- "N datas" no cartão (E1.3: uma linha por evento, avisa das demais datas) ----

export type RotulosContagem = { um: string; varios: (n: number) => string };

/** "+1 data" ou "+3 datas" quando o evento tem mais datas no filtro além da primeira. */
export function rotuloMaisDatas(
  datas: number,
  rotulos: RotulosContagem,
): string | null {
  if (datas <= 1) return null;
  const extras = datas - 1;
  return extras === 1 ? rotulos.um : rotulos.varios(extras);
}

// ---- Chips de filtros ativos (Figma: "Fim de semana ×", "Até 5 km ×") ----

export type ChipFiltro = { chave: string; rotulo: string };
export type RotulosFiltros = {
  periodo: Record<string, string>;
  ingresso: Record<string, string>;
  distancia: (km: number) => string;
  data: (diaIso: string) => string;
  /** Rótulo do chip de destaque (plano 12/12 §2). */
  destaque?: string;
};

/** Um chip por filtro ativo; a busca textual fica no próprio campo, não vira chip. */
export function chipsDeFiltros(
  filtros: Filtros,
  rotulos: RotulosFiltros,
): ChipFiltro[] {
  const chips: ChipFiltro[] = [];
  if (filtros.data) {
    chips.push({ chave: "data", rotulo: rotulos.data(filtros.data) });
  } else if (filtros.periodo !== filtrosIniciais.periodo) {
    chips.push({
      chave: "periodo",
      rotulo: rotulos.periodo[filtros.periodo] ?? filtros.periodo,
    });
  }
  for (const nome of categoriasDoFiltro(filtros)) {
    chips.push({ chave: `categoria:${nome}`, rotulo: nome });
  }
  if (filtros.ingresso) {
    chips.push({
      chave: "ingresso",
      rotulo: rotulos.ingresso[filtros.ingresso] ?? filtros.ingresso,
    });
  }
  if (filtros.fonte) {
    chips.push({
      chave: "fonte",
      rotulo: INSTANCIAS_NOMES[filtros.fonte] ?? filtros.fonte,
    });
  }
  if (filtros.procedencia) {
    chips.push({
      chave: "procedencia",
      rotulo: filtros.procedenciaRotulo || filtros.procedencia,
    });
  }
  if (filtros.destaque) {
    chips.push({ chave: "destaque", rotulo: rotulos.destaque ?? "Destaques" });
  }
  if (filtros.municipio) {
    chips.push({ chave: "municipio", rotulo: filtros.municipio });
  }
  if (filtros.acessibilidade) {
    chips.push({ chave: "acessibilidade", rotulo: filtros.acessibilidade });
  }
  if (filtros.distanciaKm !== null) {
    chips.push({
      chave: "distancia",
      rotulo: rotulos.distancia(filtros.distanciaKm),
    });
  }
  return chips;
}

/** Remove o filtro de um chip, devolvendo novos filtros. */
export function semFiltro(filtros: Filtros, chave: string): Filtros {
  if (chave === "data") return { ...filtros, data: "" };
  if (chave === "periodo")
    return { ...filtros, periodo: filtrosIniciais.periodo, futuro: false };
  if (chave.startsWith("categoria:")) {
    const nome = chave.slice("categoria:".length);
    return {
      ...filtros,
      categoria: filtros.categoria === nome ? "" : filtros.categoria,
      categorias: filtros.categorias.filter((c) => c !== nome),
    };
  }
  if (chave === "ingresso") return { ...filtros, ingresso: "" };
  if (chave === "fonte") return { ...filtros, fonte: "" };
  if (chave === "procedencia")
    return { ...filtros, procedencia: "", procedenciaRotulo: "" };
  if (chave === "destaque") return { ...filtros, destaque: false };
  if (chave === "municipio") return { ...filtros, municipio: "" };
  if (chave === "acessibilidade") return { ...filtros, acessibilidade: "" };
  if (chave === "distancia") return { ...filtros, distanciaKm: null };
  return filtros;
}

/** Liga/desliga uma categoria na seleção múltipla (descarta a categoria única legada). */
export function alternarCategoria(filtros: Filtros, nome: string): Filtros {
  const atuais = categoriasDoFiltro(filtros);
  const categorias = atuais.includes(nome)
    ? atuais.filter((c) => c !== nome)
    : [...atuais, nome];
  return { ...filtros, categoria: "", categorias };
}

export const FavoritosSchema = z.array(z.string().min(1)).max(10_000);
export function alternarFavorito(chaves: string[], chave: string): string[] {
  return chaves.includes(chave)
    ? chaves.filter((c) => c !== chave)
    : [...chaves, chave];
}
