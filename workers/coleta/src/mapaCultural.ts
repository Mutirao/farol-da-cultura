import { Buffer } from "node:buffer";
import process from "node:process";
import { z } from "zod";
import { fusoDaUF } from "./fusos.ts";
import { destaqueDe, procedenciaDe } from "./procedencia.ts";

/** Fonte padrão (Ceará): o slug da instância no catálogo é o que vai em `eventos.fonte`. */
export const FONTE = "mapa-cultural-ce";

const BASE = "https://mapacultural.secult.ce.gov.br";
// Hosts aceitos em MAPA_CULTURAL_BASE: só a instância de teste local (scripts/instancia-teste).
const HOSTS_LOCAIS = new Set(["127.0.0.1", "localhost"]);
const FUSO = "America/Fortaleza";
// Alcança o maior filtro de período do app ("próximo mês"), contado a partir do dia 1.
const DIAS_DA_JANELA = 62;
const LIMITE_DE_BYTES = 20 * 1024 * 1024;
const TENTATIVAS = 3;
const AGENTE =
  "farol-da-cultura-coleta (+https://github.com/Mutirao/farol-da-cultura)";

// Só o que o importador usa de cada linha de /api/event/findOccurrences.
const numeroOuTexto = z.union([z.number(), z.string()]);
const Linha = z.object({
  event_id: z.number().int(),
  occurrence_id: z.number().int(),
  starts_on: z.string(),
  starts_at: z.string(),
  name: z.string(),
  shortDescription: z.string().nullish(),
  longDescription: z.string().nullish(),
  classificacaoEtaria: z.string().nullish(),
  terms: z.object({ linguagem: z.array(z.string()).nullish() }).nullish(),
  // Selos aplicados ao evento; só o nome interessa. Forma inesperada vira null: sem destaque, sem rejeitar.
  seals: z
    .array(z.object({ name: z.string().nullish() }).nullish())
    .nullish()
    .catch(null),
  // Dono do evento: só o id entra, para a regra de procedência. Forma inesperada vira null.
  owner: z.number().int().nullish().catch(null),
  // Subsite do evento. Forma inesperada vira null: o escopo é conferido só onde a instância declara um.
  subsite: z
    .object({ id: z.number().int(), name: z.string().nullish() })
    .nullish()
    .catch(null),
  "@files:avatar.avatarBig": z.object({ url: z.string() }).nullish(),
  rule: z.object({
    duration: z.number().nullish(),
    price: z.string().nullish(),
  }),
  space: z
    .object({
      id: z.number().int(),
      name: z.string(),
      shortDescription: z.string().nullish(),
      endereco: z.string().nullish(),
      En_Municipio: z.string().nullish(),
      En_Estado: z.string().nullish(),
      // Texto com ";" no Ceará, lista na Rede das Artes (Mapas v7).
      acessibilidade_fisica: z
        .union([z.string(), z.array(z.string())])
        .nullish(),
      location: z
        .object({ latitude: numeroOuTexto, longitude: numeroOuTexto })
        .nullish(),
    })
    .nullish(),
});

type Espaco = {
  id_externo: string;
  nome: string;
  descricao: string | null;
  endereco: string | null;
  municipio: string | null;
  latitude: number | null;
  longitude: number | null;
  acessibilidade_fisica: string[];
};

type Data = {
  id_externo: string;
  espaco_id_externo: string | null;
  inicio: string;
  fim: string | null;
  preco: string | null;
  gratuito: boolean | null;
};

type Evento = {
  id_externo: string;
  nome: string;
  descricao_curta: string | null;
  descricao_longa: string | null;
  classificacao_etaria: string | null;
  imagem_url: string | null;
  /** Quem registrou o evento no Mapa (ADR-0010 D3); null para agente individual ou instância sem regra. */
  procedencia: string | null;
  procedencia_nome: string | null;
  /** Selo de destaque do parceiro aplicado na própria instância (plano 12/12 §2). */
  destaque: boolean;
  categorias: string[];
  datas: Data[];
};

/** O que public.importar_agenda recebe em p_lote. */
export type Lote = {
  janela: { de: string; ate: string };
  espacos: Espaco[];
  eventos: Evento[];
};

/** Janela em dias inteiros no fuso da instância: a fonte recebe os dias, o banco recebe [de, ate). */
export function janela(
  agora: Temporal.Instant = Temporal.Now.instant(),
  fuso: string = FUSO,
) {
  const hoje = agora.toZonedDateTimeISO(fuso).toPlainDate();
  const ultimoDia = hoje.add({ days: DIAS_DA_JANELA });
  return {
    primeiroDia: hoje.toString(),
    ultimoDia: ultimoDia.toString(),
    de: hoje.toZonedDateTime(fuso).toInstant().toString(),
    ate: ultimoDia
      .add({ days: 1 })
      .toZonedDateTime(fuso)
      .toInstant()
      .toString(),
  };
}

async function lerComLimite(resposta: Response): Promise<string> {
  const partes: Uint8Array[] = [];
  let total = 0;
  for await (const parte of resposta.body ?? []) {
    total += parte.byteLength;
    if (total > LIMITE_DE_BYTES) {
      throw new Error("resposta da fonte acima do limite de tamanho");
    }
    partes.push(parte);
  }
  return Buffer.concat(partes).toString("utf8");
}

/**
 * Origem da API da instância. Sem valor (ou vazio) é `padrao`: a `api_url` da instância no
 * catálogo (HTTPS, sem credencial) ou, sem ela, o Ceará. Qualquer outro valor só vale para a
 * instância de teste local: http(s) em 127.0.0.1 ou localhost, sem credencial nem caminho. O
 * resto lança antes de qualquer requisição; a fonte gravada não muda.
 */
export function resolverBase(
  valor: string | undefined = process.env.MAPA_CULTURAL_BASE,
  padrao: string = BASE,
): URL {
  if (!valor) {
    const api = new URL(padrao);
    if (api.protocol !== "https:" || api.username || api.password) {
      throw new Error("api_url da instância recusada: só https sem credencial");
    }
    return new URL(api.origin);
  }
  const url = URL.canParse(valor) ? new URL(valor) : null;
  const local =
    url !== null &&
    (url.protocol === "http:" || url.protocol === "https:") &&
    HOSTS_LOCAIS.has(url.hostname) &&
    url.username === "" &&
    url.password === "" &&
    url.pathname === "/" &&
    url.search === "" &&
    url.hash === "";
  if (!local) {
    throw new Error(
      "MAPA_CULTURAL_BASE recusada: só http(s)://127.0.0.1[:porta] ou http(s)://localhost[:porta]",
    );
  }
  return new URL(url.origin);
}

/**
 * Busca todas as ocorrências entre os dois dias, inclusive. Qualquer falha lança: lote
 * incompleto não pode chegar ao banco, porque lá a ausência de uma data significa remoção.
 * `base` (padrão: MAPA_CULTURAL_BASE, só local) e `apiUrl` (a do catálogo; padrão: Ceará)
 * passam por `resolverBase` antes de abrir rede.
 */
export async function buscarLinhas(
  primeiroDia: string,
  ultimoDia: string,
  {
    buscar = fetch,
    esperar = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)),
    base = process.env.MAPA_CULTURAL_BASE,
    apiUrl,
  }: {
    buscar?: typeof fetch;
    esperar?: (ms: number) => Promise<void>;
    base?: string | undefined;
    apiUrl?: string;
  } = {},
): Promise<unknown[]> {
  // shortcut: uma requisição só, sem paginar. Em 12/11/2026 a API devolveu 264 linhas para
  // 90 dias sem impor limite. Paginar se a janela passar de alguns milhares de linhas.
  const url = new URL("/api/event/findOccurrences", resolverBase(base, apiUrl));
  url.search = new URLSearchParams({
    "@from": primeiroDia,
    "@to": ultimoDia,
    // `subsite.name` já traz { id, name }. Não pedir `subsite.id` junto: o Mapas passa a devolver
    // só o número, e as regras de procedência e o escopo por subsite deixam de casar.
    "@select":
      "id,name,shortDescription,longDescription,classificacaoEtaria,terms,owner,subsite.name,seals",
    "@files": "(avatar.avatarBig):url",
    "space:@select":
      "id,name,shortDescription,location,endereco,En_Municipio,En_Estado,acessibilidade_fisica",
  }).toString();

  for (let tentativa = 1; ; tentativa++) {
    // redirect "error": a coleta só fala com o host resolvido acima.
    const resposta = await buscar(url, {
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
      headers: { accept: "application/json", "user-agent": AGENTE },
    });

    if (resposta.ok) {
      const texto = await lerComLimite(resposta);
      let corpo: unknown;
      try {
        corpo = JSON.parse(texto);
      } catch {
        throw new Error("resposta da fonte não é JSON");
      }
      if (!Array.isArray(corpo)) {
        throw new Error("resposta da fonte não é uma lista");
      }
      return corpo;
    }

    const transitorio = resposta.status === 429 || resposta.status >= 500;
    if (!transitorio || tentativa === TENTATIVAS) {
      throw new Error(`fonte respondeu ${resposta.status}`);
    }
    const pedido = Number(resposta.headers.get("retry-after"));
    await esperar(
      Math.min(
        60_000,
        pedido > 0 ? pedido * 1000 : 2000 * 2 ** (tentativa - 1),
      ),
    );
  }
}

const texto = (valor: string | null | undefined) => valor?.trim() || null;

/**
 * Limpa o endereço que vem pronto da fonte. O Mapa Cultural serializa campos
 * ausentes como o literal "undefined" (ex.: "Rua X, , Centro, Fortaleza,
 * undefined, CE"): remove esses tokens e as vírgulas vazias que sobram.
 * Endereço sem nenhum conteúdo útil vira null.
 */
const limparEndereco = (valor: string | null | undefined) => {
  const tokens = (valor ?? "")
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token !== "" && !/^undefined$/i.test(token));
  return tokens.length > 0 ? tokens.join(", ") : null;
};

const lista = (itens: string[] | null | undefined) => [
  ...new Set((itens ?? []).map((item) => item.trim()).filter(Boolean)),
];

/**
 * Lê o preço em texto livre da fonte. Na dúvida devolve null: marcar como gratuito um evento
 * pago é pior do que deixá-lo fora do filtro "gratuito".
 */
export function gratuito(preco: string | null): boolean | null {
  if (preco === null) return null;
  if (/^0+([.,]0+)?$/.test(preco)) return true;
  const dizGratuito = /gratuit/i.test(preco);
  const dizPago = /\bpag[oa]/i.test(preco) || /[1-9]/.test(preco);
  if (dizGratuito && !dizPago) return true;
  if (dizPago && !dizGratuito) return false;
  return null;
}

function coordenadas(
  local:
    | { latitude: number | string; longitude: number | string }
    | null
    | undefined,
) {
  const latitude = Number(local?.latitude);
  const longitude = Number(local?.longitude);
  // A fonte grava 0,0 quando o espaço não tem localização.
  const valida =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    !(latitude === 0 && longitude === 0) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180;
  return valida ? { latitude, longitude } : { latitude: null, longitude: null };
}

const urlHttps = (valor: string | null | undefined) =>
  valor && URL.canParse(valor) && new URL(valor).protocol === "https:"
    ? valor
    : null;

/**
 * Transforma as linhas da fonte no lote do banco. Linha ruim é contada em `rejeitadas` e
 * fica de fora; as boas seguem. `fuso` é o padrão da instância: a UF do espaço prevalece.
 * `subsiteId` (instância escopada a um subsite) recusa linha de outro subsite. `instancia` é o
 * slug do catálogo: as regras de procedência são dela.
 */
export function normalizar(
  linhas: unknown[],
  janelaDoLote: Lote["janela"],
  {
    somenteJanela = false,
    fuso = FUSO,
    subsiteId = null,
    instancia = FONTE,
  }: {
    somenteJanela?: boolean;
    fuso?: string;
    subsiteId?: number | null;
    instancia?: string;
  } = {},
): { lote: Lote; rejeitadas: Record<string, number> } {
  const espacos = new Map<string, Espaco>();
  const eventos = new Map<string, Evento>();
  const rejeitadas: Record<string, number> = {};
  const rejeitar = (motivo: string) => {
    rejeitadas[motivo] = (rejeitadas[motivo] ?? 0) + 1;
  };
  const de = Date.parse(janelaDoLote.de);
  const ate = Date.parse(janelaDoLote.ate);

  for (const bruta of linhas) {
    const lida = Linha.safeParse(bruta);
    if (!lida.success) {
      rejeitar("formato inesperado");
      continue;
    }
    const linha = lida.data;

    if (subsiteId !== null && linha.subsite?.id !== subsiteId) {
      rejeitar("fora do escopo do subsite");
      continue;
    }

    const nome = texto(linha.name);
    if (!nome) {
      rejeitar("evento sem nome");
      continue;
    }

    let inicio: Temporal.Instant;
    try {
      inicio = Temporal.PlainDateTime.from(
        `${linha.starts_on}T${linha.starts_at}`,
      )
        .toZonedDateTime(fusoDaUF(linha.space?.En_Estado) ?? fuso)
        .toInstant();
    } catch {
      rejeitar("data inválida");
      continue;
    }
    if (
      somenteJanela &&
      !(inicio.epochMilliseconds >= de && inicio.epochMilliseconds < ate)
    ) {
      rejeitar("data fora da janela");
      continue;
    }

    const eventoId = String(linha.event_id);
    const dataId = `${linha.occurrence_id}.${linha.starts_on}`;
    let evento = eventos.get(eventoId);
    if (evento?.datas.some((data) => data.id_externo === dataId)) {
      rejeitar("data repetida");
      continue;
    }
    // O selo pode chegar em qualquer ocorrência da série.
    if (evento && !evento.destaque) {
      evento.destaque = destaqueDe(
        instancia,
        linha.seals?.map((selo) => selo?.name) ?? [],
      );
    }
    if (!evento) {
      const rotulo = procedenciaDe(instancia, linha);
      const destaque = destaqueDe(
        instancia,
        linha.seals?.map((selo) => selo?.name) ?? [],
      );
      evento = {
        id_externo: eventoId,
        nome,
        descricao_curta: texto(linha.shortDescription),
        descricao_longa: texto(linha.longDescription),
        classificacao_etaria: texto(linha.classificacaoEtaria),
        imagem_url: urlHttps(linha["@files:avatar.avatarBig"]?.url),
        procedencia: rotulo?.procedencia ?? null,
        procedencia_nome: rotulo?.procedencia_nome ?? null,
        destaque,
        categorias: lista(linha.terms?.linguagem),
        datas: [],
      };
      eventos.set(eventoId, evento);
    }

    // Espaço sem nome não entra; a data fica sem espaço em vez de sumir.
    const nomeDoEspaco = texto(linha.space?.name);
    let espacoId: string | null = null;
    if (linha.space && nomeDoEspaco) {
      espacoId = String(linha.space.id);
      espacos.set(espacoId, {
        id_externo: espacoId,
        nome: nomeDoEspaco,
        descricao: texto(linha.space.shortDescription),
        endereco: limparEndereco(linha.space.endereco),
        municipio: texto(linha.space.En_Municipio),
        ...coordenadas(linha.space.location),
        acessibilidade_fisica: lista(
          Array.isArray(linha.space.acessibilidade_fisica)
            ? linha.space.acessibilidade_fisica
            : linha.space.acessibilidade_fisica?.split(";"),
        ),
      });
    }

    const minutos = linha.rule.duration;
    const preco = texto(linha.rule.price);
    evento.datas.push({
      id_externo: dataId,
      espaco_id_externo: espacoId,
      inicio: inicio.toString(),
      // Duração 0 é "sem hora de fim" (a Rede das Artes manda 0 sempre): fim desconhecido, não igual ao início.
      fim:
        typeof minutos === "number" && Number.isInteger(minutos) && minutos > 0
          ? inicio.add({ minutes: minutos }).toString()
          : null,
      preco,
      gratuito: gratuito(preco),
    });
  }

  return {
    lote: {
      janela: janelaDoLote,
      espacos: [...espacos.values()],
      eventos: [...eventos.values()],
    },
    rejeitadas,
  };
}
