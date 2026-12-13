import type { InstanciaCatalogo } from "./catalogo.ts";
import type { InstanciaOficial, PreviaOficial } from "./contratoInstancias.ts";
import { janela, type Lote, normalizar } from "./mapaCultural.ts";

const paraContrato = (i: InstanciaCatalogo): InstanciaOficial => ({
  id: i.slug,
  nome: i.nome,
  site: i.site_url,
  fuso: i.fuso,
  ativa: i.ativa,
  integral: i.cobertura_integral,
});

// Ordena a estrutura que chega do Mapas, não o instante em que a busca foi feita.
async function revisaoDe(lote: Lote): Promise<string> {
  const ordenado = {
    janela: lote.janela,
    espacos: lote.espacos.toSorted((a, b) =>
      a.id_externo.localeCompare(b.id_externo),
    ),
    eventos: lote.eventos
      .map((e) => ({
        ...e,
        categorias: e.categorias.toSorted(),
        datas: e.datas.toSorted((a, b) =>
          a.id_externo.localeCompare(b.id_externo),
        ),
      }))
      .sort((a, b) => a.id_externo.localeCompare(b.id_externo)),
  };
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(ordenado)),
  );
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

type Resposta = { status: number; corpo: Record<string, unknown> };
const erro = (status: number, codigo: string): Resposta => ({
  status,
  corpo: { erro: codigo },
});

export function criarOperacaoInstancias({
  autorizar,
  catalogo,
  buscar,
  lerVersao,
  importar,
  sincronizacao,
  agora = () => Temporal.Now.instant(),
}: {
  autorizar: (sessao: string) => Promise<boolean>;
  /** Catálogo `instancias_oficiais`: o host de cada fonte vem daqui, nunca do pedido. */
  catalogo: () => Promise<InstanciaCatalogo[]>;
  buscar: (
    instancia: InstanciaCatalogo,
    de: string,
    ate: string,
  ) => Promise<unknown[]>;
  lerVersao: (fonte: string) => Promise<number>;
  importar: (
    fonte: string,
    lote: Lote & { versao_esperada: number },
  ) => Promise<unknown>;
  sincronizacao: boolean;
  agora?: () => Temporal.Instant;
}) {
  return async (sessao: string, entrada: unknown): Promise<Resposta> => {
    if (!sessao) return erro(401, "sessao_necessaria");
    const permitido = await autorizar(sessao);
    if (!permitido) return erro(403, "curador_necessario");
    if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) {
      return erro(400, "pedido_invalido");
    }
    const pedido = entrada as Record<string, unknown>;
    if (pedido.acao === "listar" && Object.keys(pedido).length === 1) {
      return {
        status: 200,
        corpo: {
          instancias: (await catalogo()).map(paraContrato),
          sincronizacao,
        },
      };
    }
    const sync = pedido.acao === "sincronizar";
    if (
      (pedido.acao !== "buscar" && !sync) ||
      typeof pedido.instancia !== "string" ||
      Object.keys(pedido).some(
        (key) =>
          !["acao", "instancia", ...(sync ? ["revisao"] : [])].includes(key),
      ) ||
      (sync &&
        (typeof pedido.revisao !== "string" ||
          !/^[a-f0-9]{64}$/.test(pedido.revisao)))
    )
      return erro(400, "pedido_invalido");
    const instancia = (await catalogo()).find(
      (i) => i.slug === pedido.instancia,
    );
    if (!instancia) return erro(400, "pedido_invalido");
    if (sync && !sincronizacao) return erro(403, "sincronizacao_desativada");
    // A prévia de uma fonte ainda desligada é leitura; gravar exige ativa e integral (o banco confere de novo).
    const liberada = instancia.ativa && instancia.cobertura_integral;
    if (sync && !liberada) return erro(403, "instancia_inativa");

    // Ler antes da consulta remota. O banco confere a versão na transação da escrita.
    const versao = sync ? await lerVersao(instancia.slug) : undefined;
    const { primeiroDia, ultimoDia, de, ate } = janela(agora(), instancia.fuso);
    let linhas: unknown[];
    try {
      linhas = await buscar(instancia, primeiroDia, ultimoDia);
    } catch {
      return erro(502, "instancia_indisponivel");
    }
    const { lote, rejeitadas } = normalizar(
      linhas,
      { de, ate },
      {
        somenteJanela: true,
        fuso: instancia.fuso,
        subsiteId: instancia.subsite_id,
        instancia: instancia.slug,
      },
    );
    const totalRejeitadas = Object.values(rejeitadas).reduce(
      (a, b) => a + b,
      0,
    );
    const espacos = new Map(lote.espacos.map((e) => [e.id_externo, e]));
    const datas = lote.eventos.flatMap((e) => e.datas);

    const revisao = await revisaoDe(lote);
    const sincronizavel =
      sincronizacao && liberada && datas.length > 0 && totalRejeitadas === 0;
    if (versao !== undefined) {
      if (pedido.revisao !== revisao) return erro(409, "previa_desatualizada");
      if (!sincronizavel) return erro(422, "lote_inseguro");
      if (!(await autorizar(sessao))) return erro(403, "curador_necessario");
      try {
        const resultado = await importar(instancia.slug, {
          ...lote,
          versao_esperada: versao,
        });
        if (resultado === null) return erro(409, "agenda_alterada");
        return { status: 200, corpo: { resultado } };
      } catch {
        return erro(502, "importacao_recusada");
      }
    }
    const eventos = lote.eventos
      .map((e) => {
        const primeira = e.datas.reduce((a, b) =>
          Date.parse(a.inicio) <= Date.parse(b.inicio) ? a : b,
        );
        return {
          id: e.id_externo,
          nome: e.nome,
          inicio: primeira.inicio,
          municipio:
            espacos.get(primeira.espaco_id_externo ?? "")?.municipio ?? null,
          ocorrencias: e.datas.length,
          procedencia: e.procedencia_nome,
        };
      })
      .sort(
        (a, b) =>
          Date.parse(a.inicio) - Date.parse(b.inicio) ||
          a.id.localeCompare(b.id),
      );
    // Quantos eventos cada rótulo pegou, para conferir as regras antes de sincronizar.
    const porProcedencia = new Map<string | null, number>();
    for (const e of lote.eventos)
      porProcedencia.set(
        e.procedencia_nome,
        (porProcedencia.get(e.procedencia_nome) ?? 0) + 1,
      );
    const previa: PreviaOficial = {
      de: primeiroDia,
      ate: ultimoDia,
      totalEventos: eventos.length,
      ocorrencias: datas.length,
      rejeitadas: totalRejeitadas,
      destacados: lote.eventos.filter((e) => e.destaque).length,
      procedencias: [...porProcedencia]
        .map(([nome, total]) => ({ nome, eventos: total }))
        .sort(
          (a, b) =>
            b.eventos - a.eventos ||
            // Empate: rótulo antes de "sem rótulo".
            (a.nome === null
              ? 1
              : b.nome === null
                ? -1
                : a.nome.localeCompare(b.nome)),
        ),
      eventos: eventos.slice(0, 50),
      revisao,
      sincronizavel,
    };
    return { status: 200, corpo: previa };
  };
}
