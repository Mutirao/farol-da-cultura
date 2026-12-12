import { z } from "zod";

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
export type ModoRota = "walking" | "transit" | "driving";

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

export const InstanciaPublicaSchema = z.object({
  slug: z.string(),
  nome: z.string(),
  base: z.string(),
  site_url: https,
});

export const INSTANCIAS_PADRAO: Record<string, string> = {
  "mapa-cultural-ce": "https://mapacultural.secult.ce.gov.br",
};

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

const SELECAO =
  "id,fonte,id_externo,nome,descricao_curta,descricao_longa,classificacao_etaria,imagem_url,categorias:eventos_categorias(categorias(nome)),datas:eventos_datas(id,inicio,fim,preco,gratuito,espaco:espacos(id,nome,descricao,endereco,municipio,latitude,longitude,acessibilidade_fisica))";

// Só chave pública no bundle; as permissões de leitura são as políticas RLS do servidor.
export async function buscarAgenda(
  url: string | undefined,
  chavePublica: string | undefined,
  signal: AbortSignal,
  buscar: (url: string, opcoes: RequestInit) => Promise<Response> = fetch,
): Promise<Evento[]> {
  if (!url || !chavePublica) throw new Error("configuracao");
  const eventos: Evento[] = [];
  for (let pagina = 0; pagina < 50; pagina++) {
    const endpoint = new URL("/rest/v1/eventos", url);
    endpoint.search = new URLSearchParams({
      select: SELECAO,
      order: "id",
      limit: "200",
      offset: String(pagina * 200),
    }).toString();
    const resposta = await buscar(endpoint.toString(), {
      headers: { apikey: chavePublica, Accept: "application/json" },
      signal,
    });
    if (!resposta.ok) throw new Error(`agenda HTTP ${resposta.status}`);
    const lote = z.array(EventoSchema).parse(await resposta.json());
    eventos.push(...lote);
    if (lote.length < 200) return eventos;
  }
  throw new Error("agenda excedeu limite de páginas");
}

export type Filtros = {
  busca: string;
  periodo: string;
  data: string;
  categoria: string;
  ingresso: string;
  municipio: string;
  acessibilidade: string;
};
export const filtrosIniciais: Filtros = {
  busca: "",
  periodo: "proximos",
  data: "",
  categoria: "",
  ingresso: "",
  municipio: "",
  acessibilidade: "",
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
  if (periodo === "amanha") return [hoje + dia, hoje + 2 * dia];
  if (periodo === "semana") return [hoje, hoje + 7 * dia];
  if (periodo === "mes") return [hoje, hoje + 30 * dia];
  if (periodo === "fimdesemana") {
    // Próximo sábado 00h (hoje, se já for sábado) até segunda 00h, hora local.
    const dow = new Date(hoje).getUTCDay();
    const inicio = hoje + ((6 - dow + 7) % 7) * dia;
    return [inicio, inicio + 2 * dia];
  }
  return [hoje, Number.POSITIVE_INFINITY];
}

const periodosValidos = [
  "proximos",
  "embreve",
  "hoje",
  "amanha",
  "semana",
  "mes",
  "fimdesemana",
];
const ingressosValidos = ["", "gratuito", "pago"];

/** Monta filtros a partir de parâmetros de rota, ignorando valores inválidos. */
export function filtrosDeParametros(parametros: {
  periodo?: string;
  ingresso?: string;
}): Filtros {
  return {
    ...filtrosIniciais,
    periodo: periodosValidos.includes(parametros.periodo ?? "")
      ? (parametros.periodo as string)
      : filtrosIniciais.periodo,
    ingresso: ingressosValidos.includes(parametros.ingresso ?? "")
      ? (parametros.ingresso ?? "")
      : filtrosIniciais.ingresso,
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
  const salvo = new Set(favoritos);
  return eventos
    .filter((evento) => salvo.has(chaveEvento(evento)))
    .flatMap((evento) => {
      const primeira = datasFiltradas(evento, filtrosIniciais, agora)[0];
      return primeira ? [{ evento, inicio: Date.parse(primeira.inicio) }] : [];
    })
    .sort((a, b) => a.inicio - b.inicio)
    .slice(0, limite)
    .map(({ evento }) => evento);
}

export function datasFiltradas(
  evento: Evento,
  filtros: Filtros,
  agora: Date,
): DataEvento[] {
  const [de, ate] = limitesPeriodo(filtros.periodo, agora, filtros.data);
  return evento.datas
    .filter((data) => {
      const inicio = Date.parse(data.inicio);
      const fim = data.fim ? Date.parse(data.fim) : inicio;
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

export function filtrar(
  eventos: Evento[],
  filtros: Filtros,
  agora = new Date(),
): Evento[] {
  const busca = filtros.busca.trim();
  return eventos
    .flatMap((evento) => {
      if (
        filtros.categoria &&
        !evento.categorias.some((c) => c.categorias.nome === filtros.categoria)
      )
        return [];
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

export const FavoritosSchema = z.array(z.string().min(1)).max(10_000);
export function alternarFavorito(chaves: string[], chave: string): string[] {
  return chaves.includes(chave)
    ? chaves.filter((c) => c !== chave)
    : [...chaves, chave];
}
