// A linha do tempo da aba Agora: eventos do Farol, processos e reuniões do Decidim, boletins do
// Listmonk e canais no ar na mucua, só em ordem de data. Só no servidor, só leituras públicas: sem
// cookie, sem token e sem a sessão de quem pede.
//
// Cada fonte é lida em paralelo com prazo próprio de 3 s e cache próprio de 300 s. A que falha ou
// demora fica marcada como indisponível, sem ser guardada, e as outras seguem.
import { z } from "zod";
import type { Agora, Fonte, Item } from "../org/agora";
import { diaNoFuso, fimDoDia, instante } from "../org/fuso";
import { lerRecorte } from "./agenda";
import { buscar } from "./buscar";
import type { ConfigDaOrg } from "./config";
import { acontecimentos } from "./decidim";

const PRAZO_MS = 3000;
const CACHE_MS = 300_000;
const DIA_MS = 86_400_000;
/** Até onde a lista vai: boletins de 30 dias para trás, o resto até 60 dias para a frente. */
const BOLETINS_MS = 30 * DIA_MS;
const ADIANTE_MS = 60 * DIA_MS;

/** Início e fim em ISO; null sem início legível. Fim que não vem depois do início é descartado. */
function periodo(
  inicio: string | null | undefined,
  fim: string | null | undefined,
  fuso: string,
): Pick<Item, "inicio" | "fim" | "diaInteiro"> | null {
  const comeco = instante(inicio, fuso);
  if (!comeco) return null;
  const termino = instante(fim, fuso);
  // Um fim que é só o dia inclui o dia todo.
  const ate =
    termino && (termino.diaInteiro ? fimDoDia(termino.ms, fuso) : termino.ms);
  return {
    inicio: new Date(comeco.ms).toISOString(),
    ...(ate && ate > comeco.ms ? { fim: new Date(ate).toISOString() } : {}),
    ...(comeco.diaInteiro ? { diaInteiro: true } : {}),
  };
}

/** O que ainda cabe na linha do tempo neste momento. */
function visivel(item: Item, agora: number, fuso: string): boolean {
  if (item.tipo === "ao-vivo") return true;
  const inicio = Date.parse(item.inicio);
  if (item.tipo === "boletim")
    return inicio <= agora && inicio >= agora - BOLETINS_MS;
  if (inicio > agora + ADIANTE_MS) return false;
  if (item.fim) return Date.parse(item.fim) > agora;
  // Sem fim: o processo segue aberto; o evento e a reunião valem até o fim do dia deles.
  return (
    item.tipo === "processo" ||
    diaNoFuso(inicio, fuso) >= diaNoFuso(agora, fuso)
  );
}

/** Só a data decide; o empate se resolve pelo id, para a ordem não mudar entre pedidos. */
const porData = (a: Item, b: Item): number =>
  Date.parse(a.inicio) - Date.parse(b.inicio) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Endereço vindo de uma fonte: só http(s) vira link. */
function link(valor: string | undefined, base: string): string | undefined {
  if (!valor || !URL.canParse(valor, base)) return undefined;
  const url = new URL(valor, base);
  return /^https?:$/.test(url.protocol) ? url.href : undefined;
}

async function lerJson(url: string, signal: AbortSignal): Promise<unknown> {
  const r = await buscar(url, {
    headers: { accept: "application/json" },
    signal,
  });
  if (!r.ok) throw new Error(`respondeu ${r.status}`);
  return r.json();
}

/**
 * Cada evento do recorte aparece uma vez, na ocorrência que está acontecendo ou, sem ela, na
 * próxima.
 */
async function doFarol(
  opcoes: ReturnType<ConfigDaOrg["agendaFarol"]>,
  fuso: string,
  signal: AbortSignal,
): Promise<Item[]> {
  const { eventos, lugares } = await lerRecorte(opcoes, signal);
  const agora = Date.now();
  return eventos.flatMap((e) => {
    const ocorrencias = (e.subEvent ?? [])
      .flatMap((s): Item[] => {
        const quando = periodo(s.startDate, s.endDate, fuso);
        if (!quando) return [];
        return [
          {
            id: e["@id"],
            tipo: "evento",
            titulo: e.name ?? "",
            ...quando,
            lugar: lugares.get(s.location?.["@id"] ?? "") || undefined,
            url: link(e["@id"], opcoes.farolUrl),
          },
        ];
      })
      .filter((o) => visivel(o, agora, fuso))
      .sort(porData);
    const escolhida =
      ocorrencias.find((o) => Date.parse(o.fim ?? o.inicio) > agora) ??
      ocorrencias[0];
    return escolhida ? [escolhida] : [];
  });
}

/** O processo fica no dia em que abre, até encerrar. Sem data de início não entra. */
async function doDecidim(
  url: string,
  fuso: string,
  signal: AbortSignal,
): Promise<Item[]> {
  return (await acontecimentos(url, signal)).flatMap((a) => {
    const quando = periodo(a.inicio, a.fim, fuso);
    return quando
      ? [
          {
            id: `${a.tipo}/${a.id}`,
            tipo: a.tipo,
            titulo: a.titulo,
            ...quando,
            url: link(a.url, url),
          },
        ]
      : [];
  });
}

/** GET /api/public/archive do Listmonk 6.2 (cmd/archive.go). O corpo do boletim não é lido. */
const Arquivo = z.object({
  data: z.object({
    results: z.array(
      z.object({
        uuid: z.string(),
        subject: z.string(),
        created_at: z.string().nullish(),
        send_at: z.string().nullish(),
        url: z.string().optional(),
      }),
    ),
  }),
});

/** O arquivo geral da instância: os boletins de todas as listas dela. */
async function doListmonk(
  url: string,
  fuso: string,
  signal: AbortSignal,
): Promise<Item[]> {
  const { data } = Arquivo.parse(
    await lerJson(`${url}/api/public/archive?page=1&per_page=50`, signal),
  );
  return data.results.flatMap((c) => {
    // `send_at` só existe em envio agendado; sem ele, a data que o arquivo dá é a da criação.
    const quando = periodo(c.send_at ?? c.created_at, null, fuso);
    return quando
      ? [
          {
            id: `boletim/${c.uuid}`,
            tipo: "boletim",
            titulo: c.subject,
            ...quando,
            url: link(c.url, `${url}/`),
          },
        ]
      : [];
  });
}

const ENTIDADES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** O texto de um elemento simples do RSS, com as entidades que o encoding/xml do Go escreve. */
const textoDoXml = (xml: string, elemento: string): string | undefined =>
  new RegExp(`<${elemento}>([^<]*)</${elemento}>`)
    .exec(xml)?.[1]
    ?.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (tudo, dec, hex, nome) =>
      dec || hex
        ? String.fromCodePoint(dec ? Number(dec) : Number.parseInt(hex, 16))
        : (ENTIDADES[nome] ?? tudo),
    )
    .trim();

/**
 * Só os boletins de uma lista pública: GET /archive/list/<uuid>.xml, o RSS que o Listmonk 7 dá por
 * lista (cmd/archive.go, ListArchivePage); a API JSON do arquivo não filtra por lista. No Listmonk
 * 6.2 esse endereço não existe: a fonte fica indisponível, nunca cai no arquivo geral.
 */
async function daListaDoListmonk(
  url: string,
  lista: string,
  signal: AbortSignal,
): Promise<Item[]> {
  const r = await buscar(
    `${url}/archive/list/${encodeURIComponent(lista)}.xml?page=1&per_page=50`,
    { headers: { accept: "application/rss+xml" }, signal },
  );
  if (!r.ok) throw new Error(`respondeu ${r.status}`);
  const xml = await r.text();
  if (!/<rss[\s>]/.test(xml)) throw new Error("resposta que não é RSS");
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap((achado) => {
    const campo = (nome: string) => textoDoXml(achado[1] ?? "", nome);
    const endereco = link(campo("link"), `${url}/`);
    // A data vem com o deslocamento (RFC 1123): o instante já está dito.
    const data = Date.parse(campo("pubDate") ?? "");
    // O RSS não traz o uuid do boletim: o id é o fim do endereço dele no arquivo.
    const id = endereco && new URL(endereco).pathname.split("/").pop();
    if (!endereco || !id || Number.isNaN(data)) return [];
    return [
      {
        id: `boletim/${id}`,
        tipo: "boletim",
        titulo: campo("title") ?? "",
        inicio: new Date(data).toISOString(),
        url: endereco,
      },
    ];
  });
}

/** Na Baobáxia um título é texto ou um texto por língua (`{ pt: … }`). */
const Titulo = z.union([
  z.string(),
  z
    .record(z.string(), z.string())
    .transform((t) => t.pt ?? Object.values(t)[0] ?? ""),
]);
/** GET /api/v3/canais/no-ar da Baobáxia 3.6.9 (api/v3/canais.py). */
const NoAr = z.object({
  itens: z.array(
    z.object({
      uuid: z.string(),
      titulo: Titulo,
      stream: z.boolean().optional(),
      ao_vivo: z
        .object({ desde: z.string().nullish(), titulo: Titulo.nullish() })
        .nullish(),
      tocando: Titulo.nullish(),
    }),
  ),
});

/** Canal que só toca a grade não diz desde quando: vale o momento da leitura. */
async function daMucua(
  url: string,
  fuso: string,
  signal: AbortSignal,
): Promise<Item[]> {
  const { itens } = NoAr.parse(
    await lerJson(`${url}/api/v3/canais/no-ar`, signal),
  );
  const agora = new Date().toISOString();
  return itens.map((c) => {
    const programa = c.ao_vivo?.titulo || c.tocando || undefined;
    return {
      id: `canal/${c.uuid}`,
      tipo: "ao-vivo",
      titulo: programa ?? c.titulo,
      inicio: periodo(c.ao_vivo?.desde, null, fuso)?.inicio ?? agora,
      lugar: programa ? c.titulo : undefined,
      url: c.stream
        ? `${url}/api/v3/canais/${encodeURIComponent(c.uuid)}/ouvir.m3u`
        : url,
    };
  });
}

/** Desiste em 3 s mesmo que a leitura ignore o sinal (ex.: corpo que nunca termina). */
async function noPrazo<T>(
  ler: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controle = new AbortController();
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<never>((_, recusar) => {
    relogio = setTimeout(() => {
      const erro = new Error(`sem resposta em ${PRAZO_MS} ms`);
      recusar(erro);
      controle.abort(erro);
    }, PRAZO_MS);
  });
  try {
    return await Promise.race([ler(controle.signal), prazo]);
  } finally {
    clearTimeout(relogio);
  }
}

/** Devolve o leitor da linha do tempo da organização, com o cache dele. */
export function linhaDoTempo(config: ConfigDaOrg): () => Promise<Agora> {
  const guardadas = new Map<
    Fonte,
    { ate: number; chave: string; itens: Promise<Item[]> }
  >();

  /** A chave leva a configuração lida no pedido. Falha sai do cache: o próximo pedido tenta. */
  const comCache = (
    fonte: Fonte,
    chave: string,
    ler: (signal: AbortSignal) => Promise<Item[]>,
  ): Promise<Item[]> => {
    const guardada = guardadas.get(fonte);
    if (guardada && guardada.ate > Date.now() && guardada.chave === chave)
      return guardada.itens;
    const itens = noPrazo(ler);
    const nova = { ate: Date.now() + CACHE_MS, chave, itens };
    guardadas.set(fonte, nova);
    itens.catch(() => {
      if (guardadas.get(fonte) === nova) guardadas.delete(fonte);
    });
    return itens;
  };

  return async () => {
    const { fuso } = config;
    const { agenda, decidim, listmonk, listaDoListmonk, mucua } =
      config.fontesDoAgora();
    const leituras: [Fonte, Promise<Item[]>][] = [];
    if (agenda) {
      const opcoes = config.agendaFarol();
      leituras.push([
        "agenda",
        comCache("agenda", JSON.stringify(opcoes), (s) =>
          doFarol(opcoes, fuso, s),
        ),
      ]);
    }
    if (decidim)
      leituras.push([
        "decidim",
        comCache("decidim", decidim, (s) => doDecidim(decidim, fuso, s)),
      ]);
    if (listmonk)
      leituras.push([
        "listmonk",
        comCache("listmonk", `${listmonk} ${listaDoListmonk ?? ""}`, (s) =>
          listaDoListmonk
            ? daListaDoListmonk(listmonk, listaDoListmonk, s)
            : doListmonk(listmonk, fuso, s),
        ),
      ]);
    if (mucua)
      leituras.push([
        "mucua",
        comCache("mucua", mucua, (s) => daMucua(mucua, fuso, s)),
      ]);

    const itens: Item[] = [];
    const indisponiveis: Fonte[] = [];
    const resultados = await Promise.allSettled(leituras.map(([, l]) => l));
    resultados.forEach((r, i) => {
      const fonte = leituras[i]?.[0];
      if (!fonte) return;
      if (r.status === "fulfilled") {
        itens.push(...r.value);
        return;
      }
      indisponiveis.push(fonte);
      // O erro do zod descreve o corpo da fonte: no registro vai só que o formato não serve.
      const motivo =
        r.reason instanceof z.ZodError
          ? "resposta fora do formato"
          : r.reason instanceof Error
            ? r.reason.message
            : "erro";
      console.error("[app/api/agora]", fonte, motivo);
    });
    const agora = Date.now();
    return {
      fuso,
      itens: itens.filter((i) => visivel(i, agora, fuso)).sort(porData),
      indisponiveis,
    };
  };
}
