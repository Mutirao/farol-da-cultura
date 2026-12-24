/**
 * Passos do fluxo do n8n (planilha → Mapa Cultural do Ceará), um por nó Code.
 *
 * Este arquivo é colado inteiro (sem os `export`) em cada nó Code do fluxo por
 * `scripts/montar-fluxo.ts`; cada nó só acrescenta uma linha de cola que chama a
 * função do seu passo. Por isso: sem `import`, sem relógio, sem rede — toda
 * chamada ao Mapa ou à planilha é feita por um nó HTTP Request com a credencial
 * do n8n, e o passo seguinte só interpreta a resposta.
 *
 * O fluxo lê a planilha a cada 5 minutos (`CONTRATO.md`, seção 1), reserva cada
 * linha escolhida, manda-a pelo ramo do Mapa (resultado na forma da seção 2) e
 * grava o retorno na linha e na aba de registro. Rotas do Mapa: `SONDAGEM-CE.md`
 * (medidas ao vivo em 23/12/2026).
 *
 * Cada passo do ramo do Mapa devolve `{ rota, ctx, req?, resposta? }`:
 * - `rota` escolhe a saída do Switch seguinte (`responder` termina o ramo no
 *   nó `Resultado do envio` com `resposta`);
 * - `ctx` é o estado que segue pelo ramo;
 * - `req` é o que o próximo HTTP Request envia (URL pronta, corpo JSON ou
 *   formulário já codificado).
 */

/**
 * @typedef {import("../src/mapear-linha.js").Resultado} Resultado
 * @typedef {import("../src/mapear-linha.js").ErroCampo} ErroCampo
 * @typedef {import("../src/mapear-linha.js").OcorrenciaMapa} OcorrenciaMapa
 * @typedef {"certo" | "desconhecido" | "tentar"} Desfecho
 * @typedef {{
 *   situacao: "criado" | "atualizado" | "recusado" | "erro",
 *   desfecho: Desfecho,
 *   id: number | null,
 *   erros: ErroCampo[],
 *   avisos: string[],
 * }} Resposta
 * @typedef {{ id: number, status: number | null }} Candidato
 * @typedef {{
 *   modo: string,
 *   donoId: number,
 *   mapa: Resultado,
 *   idEvento: number | null,
 *   statusEvento: number | null,
 *   completar: boolean,
 *   escreveu: boolean,
 *   avisos: string[],
 *   candidatos: Candidato[],
 *   idOcorrencia: number | null,
 * }} Contexto
 *
 * `statusEvento` é a situação do evento no Mapa até onde o fluxo sabe (lida,
 * ou a que ele mesmo gravou); `completar` marca a rota que cria a ocorrência
 * que falta num rascunho do dono (ramo atualizar), que responde `atualizado`;
 * `escreveu` diz se este envio já gravou algo no Mapa.
 *
 * `desfecho` (CONTRATO §2) é definido em cada passo:
 * - `certo`: sabe-se o que ficou no Mapa (sucesso, recusa, conferência que
 *   barrou o envio);
 * - `desconhecido`: escrita sem confirmação;
 * - `tentar`: uma leitura falhou antes de qualquer escrita.
 * @typedef {{ url: string, corpo?: unknown, formulario?: string }} Requisicao
 * @typedef {{ rota: string, ctx: Contexto | null, req?: Requisicao, resposta?: Resposta }} Passo
 * @typedef {{ status: number | null, ehJson: boolean, json: unknown, ok: boolean }} Http
 */

const BASE_MAPA = "https://mapacultural.secult.ce.gov.br";

/** Dono dos eventos do Farol no Mapa: o fluxo só altera eventos dele. */
export const DONO_ID = 171686;

/**
 * Configuração fixa de `mapearLinha` (CONTRATO §4), a mesma em todos os nós que
 * mapeiam.
 * @param {string[]} linguagens taxonomia da instância (colada pelo montar-fluxo)
 */
export function configDoMapa(linguagens) {
  return {
    donoId: DONO_ID,
    projetoId: 7203,
    seloId: 34,
    duracaoPadraoMin: 90,
    linguagens,
    classificacoes: [
      "Livre",
      "10 anos",
      "12 anos",
      "14 anos",
      "16 anos",
      "18 anos",
    ],
  };
}

const AVISO_SELO =
  "Selo 34 não aplicado: o Mapa CE não tem rota de selo (SONDAGEM-CE.md); aplique à mão se precisar.";
const COMO_PUBLICAR =
  "Para publicar, apague o Controle do envio desta linha: a leitura seguinte reenvia com o ID.";

// ---------------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------------

/**
 * @param {Resposta["situacao"]} situacao
 * @param {Desfecho} desfecho
 * @param {number | null} id
 * @param {ErroCampo[]} erros
 * @param {string[]} avisos
 * @returns {Resposta}
 */
function resposta(situacao, desfecho, id, erros, avisos) {
  return { situacao, desfecho, id, erros, avisos };
}

/**
 * Termina o ramo do Mapa com o resultado (forma da seção 2 do CONTRATO).
 * @param {Contexto | null} ctx
 * @param {Resposta} r
 * @returns {Passo}
 */
function responder(ctx, r) {
  return { rota: "responder", ctx, resposta: r };
}

/**
 * Erro do Mapa: `id` é o evento que chegou a existir (ou `null`).
 * @param {Contexto} ctx
 * @param {Desfecho} desfecho
 * @param {string} mensagem
 * @returns {Passo}
 */
function erroMapa(ctx, desfecho, mensagem) {
  const erros = [{ campo: "Mapa", mensagem }];
  return responder(
    ctx,
    resposta("erro", desfecho, ctx.idEvento, erros, ctx.avisos),
  );
}

/**
 * Monta URL do Mapa com query (`@select`, filtros `EQ(...)`).
 * @param {string} caminho
 * @param {[string, string][]} [parametros]
 * @returns {string}
 */
function url(caminho, parametros = []) {
  const query = parametros
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
  return query === ""
    ? `${BASE_MAPA}${caminho}`
    : `${BASE_MAPA}${caminho}?${query}`;
}

/**
 * Interpreta a saída de um nó HTTP Request com resposta completa em formato
 * texto (falha vem como `{ error }`, porque o nó segue com
 * `continueRegularOutput`). `ok` = 2xx com JSON que não é erro do Mapas.
 * Qualquer outra coisa é falha (SONDAGEM-CE.md: o POST 404 pode ter criado
 * mesmo assim).
 * @param {unknown} saida
 * @returns {Http}
 */
export function lerHttp(saida) {
  const s = /** @type {{ statusCode?: unknown, data?: unknown }} */ (
    saida && typeof saida === "object" ? saida : {}
  );
  const status = typeof s.statusCode === "number" ? s.statusCode : null;
  const texto = typeof s.data === "string" ? s.data : "";
  /** @type {unknown} */
  let json = null;
  let ehJson = false;
  if (texto.trim() !== "") {
    try {
      json = JSON.parse(texto);
      ehJson = true;
    } catch {
      ehJson = false;
    }
  }
  const erroDoMapas =
    json !== null &&
    typeof json === "object" &&
    /** @type {{ error?: unknown }} */ (json).error === true;
  const ok =
    status !== null && status >= 200 && status < 300 && ehJson && !erroDoMapas;
  return { status, ehJson, json, ok };
}

/**
 * Texto curto da falha, sem cabeçalhos (nada de credencial).
 * @param {Http} r
 * @returns {string}
 */
function descreverFalha(r) {
  if (r.status === null)
    return "sem resposta do Mapa (falha de rede ou tempo esgotado)";
  if (!r.ehJson) return `HTTP ${r.status} sem JSON`;
  const j = /** @type {{ data?: unknown }} */ (r.json);
  const detalhe = JSON.stringify(
    j && typeof j === "object" && "data" in j ? j.data : r.json,
  );
  return `HTTP ${r.status}: ${String(detalhe).slice(0, 300)}`;
}

/**
 * `id` que o Mapa devolveu numa escrita; `null` quando ela não foi confirmada.
 * @param {Http} r
 * @returns {number | null}
 */
function idGravado(r) {
  return r.ok
    ? inteiro(/** @type {{ id?: unknown } | null} */ (r.json)?.id)
    : null;
}

/**
 * Desfecho de uma escrita que não devolveu `id`. Só uma recusa explícita (4xx
 * com JSON, ou 2xx com `{ error: true }`) prova que nada foi gravado; sem
 * resposta, tempo esgotado, 5xx, resposta sem JSON ou 2xx sem `id` é estado
 * desconhecido.
 * @param {Http} r
 * @returns {Desfecho}
 */
function desfechoDaEscrita(r) {
  const s = r.status ?? 0;
  const recusou =
    r.ehJson && !r.ok && ((s >= 200 && s < 300) || (s >= 400 && s < 500));
  return recusou ? "certo" : "desconhecido";
}

/**
 * @param {unknown} valor
 * @returns {number | null}
 */
function inteiro(valor) {
  const n = typeof valor === "string" ? Number(valor) : valor;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Dono de um evento lido em `find` (`owner` pode vir como id ou objeto).
 * @param {unknown} evento
 * @returns {number | null}
 */
function donoDe(evento) {
  if (!evento || typeof evento !== "object") return null;
  const owner = /** @type {{ owner?: unknown }} */ (evento).owner;
  if (owner && typeof owner === "object") {
    return inteiro(/** @type {{ id?: unknown }} */ (owner).id);
  }
  return inteiro(owner);
}

/**
 * `rule` de uma ocorrência lida em `eventOccurrence/find` (objeto ou JSON).
 * @param {unknown} ocorrencia
 * @returns {Record<string, unknown>}
 */
function regraDe(ocorrencia) {
  if (!ocorrencia || typeof ocorrencia !== "object") return {};
  let regra = /** @type {{ rule?: unknown }} */ (ocorrencia).rule;
  if (typeof regra === "string") {
    try {
      regra = JSON.parse(regra);
    } catch {
      return {};
    }
  }
  return regra && typeof regra === "object"
    ? /** @type {Record<string, unknown>} */ (regra)
    : {};
}

/**
 * Ocorrência lida é a mesma sessão da linha (data inicial, hora inicial e
 * espaço)? Sessões do mesmo nome, data e espaço em horas diferentes são
 * eventos diferentes. `rule.startsAt` vem como foi enviado (`HH:MM`); os
 * segundos, se vierem, são ignorados.
 * @param {unknown} ocorrencia
 * @param {{ data: string, hora: string, espacoId: number }} sessao
 * @returns {boolean}
 */
function mesmaSessao(ocorrencia, sessao) {
  const regra = regraDe(ocorrencia);
  return (
    String(regra.startsOn ?? "") === sessao.data &&
    String(regra.startsAt ?? "").slice(0, 5) === sessao.hora &&
    String(regra.spaceId ?? "") === String(sessao.espacoId)
  );
}

/**
 * Corpo `application/x-www-form-urlencoded` da ocorrência, campos na raiz
 * (`day[0]=on` para semanal).
 * @param {OcorrenciaMapa} ocorrencia
 * @param {number | null} eventId
 * @returns {string}
 */
export function formularioOcorrencia(ocorrencia, eventId) {
  /** @type {[string, string][]} */
  const pares = [];
  if (eventId !== null) pares.push(["eventId", String(eventId)]);
  for (const [chave, valor] of Object.entries(ocorrencia)) {
    if (chave === "day" && valor && typeof valor === "object") {
      for (const [indice, marca] of Object.entries(valor)) {
        pares.push([`day[${indice}]`, String(marca)]);
      }
    } else {
      pares.push([chave, String(valor)]);
    }
  }
  return pares
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
}

/**
 * @param {Contexto} ctx
 * @returns {NonNullable<Resultado["busca"]>}
 */
function buscaDe(ctx) {
  const b = ctx.mapa.busca;
  if (b === null) throw new Error("ramo de criação sem dados de busca");
  return b;
}

/**
 * @param {Contexto} ctx
 * @returns {OcorrenciaMapa}
 */
function ocorrenciaDe(ctx) {
  const o = ctx.mapa.ocorrencia;
  if (o === null) throw new Error("ramo sem dados de ocorrência");
  return o;
}

/**
 * Sessão (data, hora, espaço) que a linha descreve, tirada da ocorrência
 * mapeada: vale nos dois ramos (no atualizar, `busca` é `null`).
 * @param {Contexto} ctx
 * @returns {{ data: string, hora: string, espacoId: number }}
 */
function sessaoDaLinha(ctx) {
  const o = ocorrenciaDe(ctx);
  return { data: o.startsOn, hora: o.startsAt, espacoId: o.spaceId };
}

/**
 * Aviso do modo rascunho conforme a situação real do evento: o fluxo nunca
 * despublica, então um evento que já estava publicado continua publicado.
 * @param {Contexto} ctx
 * @returns {string}
 */
function avisoModoRascunho(ctx) {
  return ctx.statusEvento === 1
    ? "Modo rascunho: o evento já estava publicado e continua publicado (este envio não mudou a situação dele)."
    : "Modo rascunho: o evento ficou em rascunho (não publicado).";
}

/**
 * Resposta de sucesso de quem terminou com evento e ocorrência: `criado`, ou
 * `atualizado` na rota completar.
 * @param {Contexto} ctx
 * @returns {Passo}
 */
function concluir(ctx) {
  const avisos = [...ctx.avisos];
  if (ctx.completar) {
    avisos.push(
      `O evento ${ctx.idEvento} estava em rascunho sem ocorrência: a linha foi aplicada a ele e a ocorrência que faltava foi criada.`,
    );
  }
  avisos.push(AVISO_SELO);
  if (ctx.modo !== "publicar") avisos.push(avisoModoRascunho(ctx));
  const situacao = ctx.completar ? "atualizado" : "criado";
  return responder(ctx, resposta(situacao, "certo", ctx.idEvento, [], avisos));
}

/**
 * Depois de ter evento com ocorrência: publica (modo publicar) ou termina.
 * @param {Contexto} ctx
 * @returns {Passo}
 */
function publicarOuTerminar(ctx) {
  return ctx.modo === "publicar" ? { rota: "publicar", ctx } : concluir(ctx);
}

// ---------------------------------------------------------------------------
// Entrada: linha com a reserva confirmada
// ---------------------------------------------------------------------------

/**
 * Rotas: `responder` (ignorar/recusar), `criar`, `atualizar`.
 * @param {unknown} corpo entrada de `mapearLinha` (CONTRATO §1), montada por
 *   `escolherLinhas`
 * @param {Resultado} mapa o `mapa` do item escolhido: a saída de `mapearLinha`
 *   ou a recusa por ID repetido, que só `escolherLinhas` conhece (por isso não
 *   se mapeia de novo aqui)
 * @param {number} donoId
 * @returns {Passo}
 */
export function aposMapear(corpo, mapa, donoId) {
  const c = /** @type {{ versao?: unknown, modo?: unknown }} */ (
    corpo && typeof corpo === "object" ? corpo : {}
  );
  if (c.versao !== 1) {
    return responder(
      null,
      resposta(
        "recusado",
        "certo",
        null,
        [
          {
            campo: "versao",
            mensagem: `Versão da entrada "${String(c.versao)}" desconhecida: o fluxo aceita a versão 1.`,
          },
        ],
        [],
      ),
    );
  }
  if (mapa.acao === "ignorar") {
    return responder(
      null,
      resposta(
        "recusado",
        "certo",
        null,
        [
          {
            campo: "Publicar",
            mensagem: 'A coluna Publicar não está com "sim": nada foi enviado.',
          },
        ],
        [],
      ),
    );
  }
  if (mapa.acao === "recusar") {
    return responder(
      null,
      resposta("recusado", "certo", mapa.idEvento, mapa.erros, []),
    );
  }
  /** @type {Contexto} */
  const ctx = {
    modo: typeof c.modo === "string" ? c.modo : "",
    donoId,
    mapa,
    idEvento: mapa.acao === "atualizar" ? mapa.idEvento : null,
    statusEvento: null,
    completar: false,
    escreveu: false,
    avisos: [],
    candidatos: [],
    idOcorrencia: null,
  };
  return { rota: mapa.acao, ctx };
}

// ---------------------------------------------------------------------------
// Ramo criar
// ---------------------------------------------------------------------------

/**
 * Busca evento do mesmo dono com o mesmo nome (rascunho ou publicado).
 * HIPÓTESE (medir na implantação): `status=GTE(0)` com `@permissions=view`
 * devolve rascunho e publicado juntos (o código do Mapas aceita; a sondagem só
 * mediu `status=EQ(0)`).
 * @param {Contexto} ctx
 * @returns {Passo}
 */
export function prepararBusca(ctx) {
  const busca = buscaDe(ctx);
  return {
    rota: "buscar",
    ctx,
    req: {
      url: url("/api/event/find", [
        ["@select", "id,name,status,owner"],
        ["@permissions", "view"],
        ["owner", `EQ(${ctx.donoId})`],
        ["status", "GTE(0)"],
        ["name", `EQ(${busca.nome})`],
      ]),
    },
  };
}

/**
 * Rotas: `responder`, `candidatos` (ler ocorrências), `rascunho` (criar).
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {Passo}
 */
export function aposBusca(ctx, saida) {
  const r = lerHttp(saida);
  if (!r.ok || !Array.isArray(r.json)) {
    return erroMapa(
      ctx,
      "tentar",
      `Não foi possível procurar evento igual antes de criar (${descreverFalha(r)}); nada foi criado.`,
    );
  }
  const busca = buscaDe(ctx);
  /** @type {Candidato[]} */
  const candidatos = [];
  for (const ev of r.json) {
    const e =
      /** @type {{ id?: unknown, name?: unknown, status?: unknown }} */ (
        ev && typeof ev === "object" ? ev : {}
      );
    const id = inteiro(e.id);
    if (id === null) continue;
    if (typeof e.name === "string" && e.name.trim() !== busca.nome) continue;
    if (donoDe(e) !== null && donoDe(e) !== ctx.donoId) continue;
    candidatos.push({
      id,
      status: typeof e.status === "number" ? e.status : null,
    });
  }
  const novo = { ...ctx, candidatos };
  return candidatos.length === 0
    ? { rota: "rascunho", ctx: novo }
    : { rota: "candidatos", ctx: novo };
}

/**
 * Um item por candidato: o HTTP Request lê as ocorrências de cada um.
 * @param {Contexto} ctx
 * @returns {Passo[]}
 */
export function prepararOcorrenciasDosCandidatos(ctx) {
  return ctx.candidatos.map((c) => ({
    rota: "ler",
    ctx,
    req: { url: urlOcorrencias(c.id) },
  }));
}

/**
 * Rota medida para listar ocorrências de um evento (inclui rascunhos).
 * @param {number} eventId
 * @returns {string}
 */
function urlOcorrencias(eventId) {
  return url("/api/eventOccurrence/find", [
    ["@select", "id,rule,status"],
    ["eventId", `EQ(${eventId})`],
  ]);
}

/**
 * Escolhe o candidato com ocorrência na mesma sessão (data, hora e espaço).
 * Sem nenhum igual, um rascunho do dono com este nome e sem nenhuma ocorrência
 * (envio anterior que parou entre o evento e a ocorrência) barra a criação: a
 * pessoa informa o ID dele e o ramo atualizar o completa, em vez de nascer
 * outro rascunho.
 * Rotas: `responder`, `rascunho` (nenhum igual: criar), `publicar` (adotado
 * em rascunho no modo publicar).
 * @param {Contexto} ctx
 * @param {unknown[]} saidas uma por candidato, na ordem de `ctx.candidatos`
 * @returns {Passo}
 */
export function aposOcorrenciasDosCandidatos(ctx, saidas) {
  const busca = buscaDe(ctx);
  if (saidas.length !== ctx.candidatos.length) {
    return erroMapa(
      ctx,
      "tentar",
      "Leitura incompleta das ocorrências dos eventos com o mesmo nome; nada foi criado.",
    );
  }
  /** @type {Candidato[]} */
  const iguais = [];
  /** @type {Candidato[]} */
  const orfaos = [];
  for (const [i, saida] of saidas.entries()) {
    const r = lerHttp(saida);
    const candidato = ctx.candidatos[i];
    if (!r.ok || !Array.isArray(r.json) || candidato === undefined) {
      return erroMapa(
        ctx,
        "tentar",
        `Não foi possível conferir as ocorrências do evento ${candidato?.id ?? "?"} com o mesmo nome (${descreverFalha(r)}); nada foi criado.`,
      );
    }
    if (r.json.some((o) => mesmaSessao(o, busca))) {
      iguais.push(candidato);
    } else if (r.json.length === 0 && candidato.status === 0) {
      orfaos.push(candidato);
    }
  }
  const [unico] = iguais;
  if (iguais.length === 0 || unico === undefined) {
    if (orfaos.length > 0) {
      const ids = orfaos.map((c) => c.id).join(", ");
      return responder(
        ctx,
        resposta(
          "erro",
          "certo",
          null,
          [
            {
              campo: "ID no Mapa",
              mensagem: `Há ${orfaos.length === 1 ? `rascunho ${ids}` : `rascunhos ${ids}`} com este nome e sem ocorrência no Mapa; informe o ID na coluna ID no Mapa para completá-lo. Nada foi criado.`,
            },
          ],
          [],
        ),
      );
    }
    return { rota: "rascunho", ctx };
  }
  if (iguais.length > 1) {
    return responder(
      ctx,
      resposta(
        "erro",
        "certo",
        null,
        [
          {
            campo: "ID no Mapa",
            mensagem: `Há ${iguais.length} eventos iguais no Mapa (mesmo nome, data, hora e espaço: ${iguais.map((c) => c.id).join(", ")}); informe o ID certo na coluna ID no Mapa. Nada foi criado.`,
          },
        ],
        [],
      ),
    );
  }
  const adotado = {
    ...ctx,
    idEvento: unico.id,
    statusEvento: unico.status,
    avisos: [
      ...ctx.avisos,
      "Já existia evento igual no Mapa (mesmo nome, data, hora e espaço): o ID foi adotado, nada foi duplicado.",
    ],
  };
  if (ctx.modo === "publicar" && unico.status !== 1) {
    return { rota: "publicar", ctx: adotado };
  }
  return concluir(adotado);
}

/**
 * Passo 1 de 3: evento em rascunho (`mapearLinha` já põe `status: 0`).
 * @param {Contexto} ctx
 * @returns {Passo}
 */
export function prepararRascunho(ctx) {
  return {
    rota: "criar",
    ctx,
    req: { url: url("/event/index"), corpo: ctx.mapa.evento },
  };
}

/**
 * Rotas: `responder`, `ocorrencia`.
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {Passo}
 */
export function aposRascunho(ctx, saida) {
  const r = lerHttp(saida);
  const id = idGravado(r);
  if (id === null) {
    const desfecho = desfechoDaEscrita(r);
    const quando =
      desfecho === "desconhecido"
        ? " O evento pode ter sido criado mesmo assim: confira no Mapa um rascunho com este nome antes de reenviar."
        : " Nada foi criado.";
    return erroMapa(
      ctx,
      desfecho,
      `O Mapa não confirmou a criação do evento (${descreverFalha(r)}).${quando}`,
    );
  }
  return {
    rota: "ocorrencia",
    ctx: { ...ctx, idEvento: id, statusEvento: 0, escreveu: true },
  };
}

/**
 * Passo 2 de 3: ocorrência pela rota web, formulário na raiz.
 * @param {Contexto} ctx
 * @returns {Passo}
 */
export function prepararOcorrencia(ctx) {
  return {
    rota: "criar",
    ctx,
    req: {
      url: url("/eventOccurrence/index"),
      formulario: formularioOcorrencia(ocorrenciaDe(ctx), ctx.idEvento),
    },
  };
}

/**
 * Rotas: `responder`, `publicar`, `reler` (escrita sem confirmação: relê antes
 * de qualquer coisa — nunca reenvia às cegas). Serve à criação e à rota
 * completar.
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {Passo}
 */
export function aposOcorrencia(ctx, saida) {
  const r = lerHttp(saida);
  if (idGravado(r) !== null) return publicarOuTerminar(ctx);
  if (desfechoDaEscrita(r) === "desconhecido") return { rota: "reler", ctx };
  return erroMapa(
    ctx,
    "certo",
    `O Mapa recusou a ocorrência (${descreverFalha(r)}). O evento ${ctx.idEvento} ficou em rascunho sem ocorrência. Corrija a linha ou a aba Espaço: a leitura seguinte reenvia com este ID e cria a ocorrência que falta.`,
  );
}

/**
 * @param {Contexto} ctx
 * @returns {Passo}
 */
export function prepararReleitura(ctx) {
  return {
    rota: "ler",
    ctx,
    req: { url: urlOcorrencias(/** @type {number} */ (ctx.idEvento)) },
  };
}

/**
 * Confere a releitura com a sessão da própria linha (data, hora e espaço da
 * ocorrência mapeada), não com `busca`: serve também à rota completar.
 * Rotas: `responder`, `publicar`.
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {Passo}
 */
export function aposReleitura(ctx, saida) {
  const r = lerHttp(saida);
  if (!r.ok || !Array.isArray(r.json)) {
    return erroMapa(
      ctx,
      "desconhecido",
      `A resposta à criação da ocorrência foi inconclusiva e a releitura falhou (${descreverFalha(r)}). O evento ficou em rascunho; confira as ocorrências no Mapa antes de reenviar.`,
    );
  }
  const [unica] = r.json;
  if (r.json.length === 1 && mesmaSessao(unica, sessaoDaLinha(ctx))) {
    return publicarOuTerminar({
      ...ctx,
      avisos: [
        ...ctx.avisos,
        "A resposta do Mapa à ocorrência foi inconclusiva; a releitura confirmou a ocorrência.",
      ],
    });
  }
  return erroMapa(
    ctx,
    "desconhecido",
    `A resposta à criação da ocorrência foi inconclusiva e a releitura achou ${r.json.length} ocorrência(s) que não conferem. O evento ficou em rascunho e nada foi reenviado: ajuste as ocorrências no Mapa.`,
  );
}

/**
 * Antes de qualquer PATCH: lê o evento para conferir o dono (a chave do Mapa
 * é de administrador da instância; quem barra evento alheio é o fluxo).
 * @param {Contexto} ctx
 * @returns {Passo}
 */
export function prepararLeituraDoDono(ctx) {
  return {
    rota: "ler",
    ctx,
    req: { url: urlEvento(/** @type {number} */ (ctx.idEvento)) },
  };
}

/**
 * @param {number} id
 * @returns {string}
 */
function urlEvento(id) {
  return url("/api/event/find", [
    ["@select", "id,owner,status"],
    ["@permissions", "view"],
    ["id", `EQ(${id})`],
    ["status", "GTE(0)"],
  ]);
}

/**
 * Confere que a leitura trouxe exatamente o evento e que o dono é o do fluxo.
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {{ falha: string | null, leu: boolean, status: number | null }}
 *   `falha` é a mensagem de erro (ou `null` se confere); `leu`, se o Mapa
 *   respondeu à leitura; `status`, a situação lida
 */
function conferirDono(ctx, saida) {
  const r = lerHttp(saida);
  /**
   * @param {boolean} leu
   * @param {string} falha
   */
  const falhou = (leu, falha) => ({ falha, leu, status: null });
  if (r.status === 401 || r.status === 403) {
    return falhou(
      false,
      `O Mapa negou acesso ao evento ${ctx.idEvento} (HTTP ${r.status}); nada foi alterado.`,
    );
  }
  if (!r.ok || !Array.isArray(r.json)) {
    return falhou(
      false,
      `Não foi possível ler o evento ${ctx.idEvento} (${descreverFalha(r)}); nada foi alterado.`,
    );
  }
  const [evento] = r.json;
  if (
    r.json.length !== 1 ||
    inteiro(/** @type {{ id?: unknown }} */ (evento)?.id) !== ctx.idEvento
  ) {
    return falhou(
      true,
      `O evento ${ctx.idEvento} não foi encontrado no Mapa (ou está na lixeira); confira o ID no Mapa. Nada foi alterado.`,
    );
  }
  const dono = donoDe(evento);
  if (dono !== ctx.donoId) {
    return falhou(
      true,
      `O evento ${ctx.idEvento} pertence a outro agente (${dono ?? "desconhecido"}), não ao Farol (${ctx.donoId}); confira o ID no Mapa. Nada foi alterado.`,
    );
  }
  const status = /** @type {{ status?: unknown }} */ (evento).status;
  return {
    falha: null,
    leu: true,
    status: typeof status === "number" ? status : null,
  };
}

/**
 * Rotas: `responder`, `publicar`. Leitura que falha depois de este envio criar
 * ou completar o rascunho é `certo`: tudo o que foi escrito está confirmado.
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {Passo}
 */
export function aposLeituraDoDono(ctx, saida) {
  const { falha, leu } = conferirDono(ctx, saida);
  if (falha === null) return { rota: "publicar", ctx };
  if (!leu && !ctx.escreveu) return erroMapa(ctx, "tentar", falha);
  return erroMapa(
    ctx,
    "certo",
    `${falha} O evento ficou em rascunho. ${COMO_PUBLICAR}`,
  );
}

/**
 * Passo 3 de 3: publica.
 * @param {Contexto} ctx
 * @returns {Passo}
 */
export function prepararPublicacao(ctx) {
  return {
    rota: "publicar",
    ctx,
    req: {
      url: url(`/event/single/${ctx.idEvento}`),
      corpo: { status: 1 },
    },
  };
}

/**
 * Rota: `responder`.
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {Passo}
 */
export function aposPublicacao(ctx, saida) {
  const r = lerHttp(saida);
  if (idGravado(r) === null) {
    const desfecho = desfechoDaEscrita(r);
    return erroMapa(
      ctx,
      desfecho,
      desfecho === "certo"
        ? `Evento e ocorrência gravados, mas o Mapa recusou a publicação (${descreverFalha(r)}); o evento está em rascunho. ${COMO_PUBLICAR}`
        : `Evento e ocorrência gravados, mas a publicação não foi confirmada (${descreverFalha(r)}).`,
    );
  }
  return concluir({ ...ctx, statusEvento: 1 });
}

// ---------------------------------------------------------------------------
// Ramo atualizar: nunca cria evento nem procura evento igual. A rota completar
// (rascunho do dono sem ocorrência) só cria a ocorrência que falta, pelos
// mesmos nós da criação.
// ---------------------------------------------------------------------------

/**
 * @param {Contexto} ctx
 * @returns {Passo}
 */
export function prepararLeituraDoEvento(ctx) {
  return prepararLeituraDoDono(ctx);
}

/**
 * Rotas: `responder`, `ocorrencias`. 401/403/inexistente/dono alheio → erro.
 * Guarda a situação lida (`statusEvento`) para a conferência de ocorrências.
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {Passo}
 */
export function aposLeituraDoEvento(ctx, saida) {
  const { falha, leu, status } = conferirDono(ctx, saida);
  if (falha !== null) return erroMapa(ctx, leu ? "certo" : "tentar", falha);
  return { rota: "ocorrencias", ctx: { ...ctx, statusEvento: status } };
}

/**
 * @param {Contexto} ctx
 * @returns {Passo}
 */
export function prepararOcorrenciasDoEvento(ctx) {
  return prepararReleitura(ctx);
}

/**
 * Exatamente uma ocorrência: segue para o PATCH (`evento`). Zero ocorrências
 * num rascunho do dono (o dono já foi conferido): rota `completar`, que aplica
 * a linha e cria a ocorrência que falta. Zero com o evento publicado, ou
 * várias: ajuste manual, nada é alterado (a leitura vem antes do PATCH para
 * não deixar meia atualização).
 * Rotas: `responder`, `evento`, `completar`.
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {Passo}
 */
export function aposOcorrenciasDoEvento(ctx, saida) {
  const r = lerHttp(saida);
  if (!r.ok || !Array.isArray(r.json)) {
    return erroMapa(
      ctx,
      "tentar",
      `Não foi possível ler as ocorrências do evento ${ctx.idEvento} (${descreverFalha(r)}); nada foi alterado.`,
    );
  }
  if (r.json.length === 0 && ctx.statusEvento === 0) {
    return { rota: "completar", ctx: { ...ctx, completar: true } };
  }
  const [unica] = r.json;
  const idOcorrencia = inteiro(/** @type {{ id?: unknown }} */ (unica)?.id);
  if (r.json.length !== 1 || idOcorrencia === null) {
    const situacao =
      r.json.length === 0
        ? " e não está em rascunho; a planilha só completa rascunho sem ocorrência"
        : "; a planilha só atualiza evento com exatamente uma";
    return erroMapa(
      ctx,
      "certo",
      `O evento ${ctx.idEvento} tem ${r.json.length} ocorrências no Mapa${situacao}. Ajuste à mão no Mapa. Nada foi alterado.`,
    );
  }
  return { rota: "evento", ctx: { ...ctx, idOcorrencia } };
}

/**
 * Rota completar, passo 1: aplica a linha ao rascunho mantendo `status: 0`
 * explícito (no modo rascunho `mapearLinha` manda o evento sem `status`; no
 * publicar, com 1 — publicar só depois de ter a ocorrência).
 * @param {Contexto} ctx
 * @returns {Passo}
 */
export function prepararCompletar(ctx) {
  return {
    rota: "completar",
    ctx,
    req: {
      url: url(`/event/single/${ctx.idEvento}`),
      corpo: { ...ctx.mapa.evento, status: 0 },
    },
  };
}

/**
 * Rota completar, passo 2: segue para criar a ocorrência pelos nós da criação
 * (`Preparar ocorrência` → … → releitura/publicação).
 * Rotas: `responder`, `ocorrencia`.
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {Passo}
 */
export function aposCompletar(ctx, saida) {
  const r = lerHttp(saida);
  if (idGravado(r) === null) {
    return erroMapa(
      ctx,
      desfechoDaEscrita(r),
      `O Mapa não confirmou a linha no rascunho ${ctx.idEvento} (${descreverFalha(r)}); a ocorrência que falta não foi criada.`,
    );
  }
  return {
    rota: "ocorrencia",
    ctx: { ...ctx, statusEvento: 0, escreveu: true },
  };
}

/**
 * @param {Contexto} ctx
 * @returns {Passo}
 */
export function prepararAtualizacaoDoEvento(ctx) {
  return {
    rota: "atualizar",
    ctx,
    req: {
      url: url(`/event/single/${ctx.idEvento}`),
      corpo: ctx.mapa.evento,
    },
  };
}

/**
 * Rotas: `responder`, `ocorrencia`.
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {Passo}
 */
export function aposAtualizacaoDoEvento(ctx, saida) {
  const r = lerHttp(saida);
  if (idGravado(r) === null) {
    return erroMapa(
      ctx,
      desfechoDaEscrita(r),
      `O Mapa não confirmou a atualização do evento (${descreverFalha(r)}); a ocorrência não foi tocada.`,
    );
  }
  return { rota: "ocorrencia", ctx };
}

/**
 * HIPÓTESE (medir na implantação): editar ocorrência é
 * `POST /eventOccurrence/edit/{id}` com o mesmo formulário da criação
 * (`EventOccurrence::POST_edit` no código do Mapas; não sondado no Ceará).
 * @param {Contexto} ctx
 * @returns {Passo}
 */
export function prepararAtualizacaoDaOcorrencia(ctx) {
  return {
    rota: "atualizar",
    ctx,
    req: {
      url: url(`/eventOccurrence/edit/${ctx.idOcorrencia}`),
      formulario: formularioOcorrencia(ocorrenciaDe(ctx), ctx.idEvento),
    },
  };
}

/**
 * Rota: `responder`.
 * @param {Contexto} ctx
 * @param {unknown} saida
 * @returns {Passo}
 */
export function aposAtualizacaoDaOcorrencia(ctx, saida) {
  const r = lerHttp(saida);
  if (idGravado(r) === null) {
    return erroMapa(
      ctx,
      desfechoDaEscrita(r),
      `Evento atualizado, mas o Mapa não confirmou a ocorrência (${descreverFalha(r)}).`,
    );
  }
  const avisos =
    ctx.modo === "publicar"
      ? ctx.avisos
      : [...ctx.avisos, avisoModoRascunho(ctx)];
  return responder(
    ctx,
    resposta("atualizado", "certo", ctx.idEvento, [], avisos),
  );
}

// ---------------------------------------------------------------------------
// Planilha (API do Google Sheets): leitura a cada 5 minutos, reserva da linha,
// gravação do retorno e aba de registro. A escolha, a reserva e os planos de
// gravação são `src/escolher-linhas.js` e `src/planejar-gravacao.js`; aqui só
// ficam os endereços, as rotas e a leitura das respostas dos nós HTTP do Sheets.
//
// Uma linha por volta do laço. Toda volta termina com `{ resumo }`, que a saída
// `done` do laço entrega a `fimDaLeitura`.
// ---------------------------------------------------------------------------

/**
 * @typedef {{
 *   planilhaId: string,
 *   abaEventos: string,
 *   abaEspacos: string,
 *   abaRegistro: string,
 *   modo: string,
 * }} ConfigPlanilha
 * @typedef {{ valores: unknown[][], primeiraLinha: number }} Aba
 * @typedef {{ nome: string, indice: number }} Coluna
 * @typedef {{ eventos: Coluna[], espacos: Coluna[] }} Colunas
 * @typedef {{ registro: string[] | null, gravado: { retorno: string, controle: string } }} PrimeiraGravacao
 * @typedef {import("../src/escolher-linhas.js").Escolha} Escolha
 * @typedef {import("../src/escolher-linhas.js").LinhaEscolhida} LinhaEscolhida
 * @typedef {import("../src/escolher-linhas.js").LinhaReservada} LinhaReservada
 * @typedef {import("../src/escolher-linhas.js").ReservaVencida} ReservaVencida
 * @typedef {import("../src/escolher-linhas.js").GravacaoDoControle} GravacaoDoControle
 * @typedef {import("../src/planejar-gravacao.js").PlanoGravacao} PlanoGravacao
 * @typedef {import("../src/planejar-gravacao.js").PlanoRestauracao} PlanoRestauracao
 * @typedef {{ url: string }} LeituraPlanilha
 * @typedef {{ url: string, corpo: unknown }} RequisicaoPlanilha
 * @typedef {{
 *   linha: string,
 *   situacao: string,
 *   idNoMapa: string | null,
 *   notas: string[],
 *   problemas: string[],
 * }} ResumoDaLinha
 * @typedef {{ rota: "linhas", vencida: false, item: LinhaEscolhida, n: number }
 *   | { rota: "linhas", vencida: true, item: ReservaVencida }} LinhaDaLeitura
 *
 * `notas` é o que a leitura seguinte resolve sozinha (linha adiada, mudada no
 * meio, nova tentativa) ou já está no registro da linha; `problemas`, o que
 * precisa de atenção e o fim da leitura leva à aba de registro.
 */

const BASE_SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

/**
 * Nome de aba como intervalo A1 (`'Aba'`, apóstrofo dobrado).
 * @param {string} aba
 * @returns {string}
 */
function intervaloDaAba(aba) {
  return `'${aba.replaceAll("'", "''")}'`;
}

/**
 * Letra da coluna (índice base 0) na notação A1.
 * @param {number} indice
 * @returns {string}
 */
function letraDaColuna(indice) {
  let letra = "";
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letra = String.fromCharCode(65 + ((n - 1) % 26)) + letra;
  }
  return letra;
}

/**
 * `values:batchGet` dos intervalos pedidos, com os valores exibidos (como a
 * pessoa vê na planilha; `mapearLinha` foi testado com eles).
 * @param {ConfigPlanilha} config
 * @param {string[]} intervalos
 * @param {"ROWS" | "COLUMNS"} [dimensao]
 * @returns {LeituraPlanilha}
 */
function leituraDe(config, intervalos, dimensao = "ROWS") {
  const ranges = intervalos
    .map((i) => `ranges=${encodeURIComponent(i)}`)
    .join("&");
  return {
    url: `${BASE_SHEETS}/${config.planilhaId}/values:batchGet?${ranges}&valueRenderOption=FORMATTED_VALUE&majorDimension=${dimensao}`,
  };
}

// O n8n guarda na execução a resposta de cada nó HTTP. As releituras, quatro
// por linha enviada, trazem só as colunas usadas; a aba inteira é lida uma vez.
const COLUNAS_DE_EVENTOS = [
  "Validação",
  "Nome (até 110 caracteres)",
  "Data inicial",
  "Hora inicial",
  "Espaço",
  "Publicar",
  "ID no Mapa",
  "Retorno do envio",
  "Controle do envio",
];
const COLUNAS_DA_RESERVA = ["ID no Mapa", "Controle do envio"];
const COLUNAS_DE_ESPACOS = ["Nome", "ID no Mapa Cultural"];

/**
 * Onde estão, na primeira leitura, as colunas que as releituras pedem. De
 * `Eventos`, também a coluna A, com o cabeçalho que tiver.
 * @param {Aba | undefined} eventos
 * @param {Aba | undefined} espacos
 * @returns {Colunas}
 */
export function colunasDaPlanilha(eventos, espacos) {
  /** @param {Aba | undefined} aba */
  const cabecalho = (aba) =>
    (aba?.valores[0] ?? []).map((c) => String(c ?? "").trim());
  /** @param {string[]} cab @param {string[]} nomes */
  const achar = (cab, nomes) =>
    nomes
      .map((nome) => ({ nome, indice: cab.indexOf(nome) }))
      .filter((c) => c.indice >= 0);
  const cab = cabecalho(eventos);
  return {
    eventos: [
      { nome: cab[0] ?? "", indice: 0 },
      ...achar(cab, COLUNAS_DE_EVENTOS),
    ],
    espacos: achar(cabecalho(espacos), COLUNAS_DE_ESPACOS),
  };
}

/**
 * @param {string} aba
 * @param {Coluna[]} colunas
 * @returns {string[]}
 */
function intervalosDasColunas(aba, colunas) {
  return colunas.map(({ indice }) => {
    const letra = letraDaColuna(indice);
    return `${intervaloDaAba(aba)}!${letra}:${letra}`;
  });
}

/**
 * Para reservar e confirmar: de `Eventos`, o cabeçalho, a linha inteira e as
 * colunas de ID e controle; de `Espaço`, nome e ID.
 * @param {ConfigPlanilha} config
 * @param {Colunas} colunas
 * @param {number} numeroLinha
 * @returns {LeituraPlanilha}
 */
function leituraDaReserva(config, colunas, numeroLinha) {
  const eventos = intervaloDaAba(config.abaEventos);
  return leituraDe(
    config,
    [
      `${eventos}!1:1`,
      `${eventos}!${numeroLinha}:${numeroLinha}`,
      ...intervalosDasColunas(
        config.abaEventos,
        colunas.eventos.filter((c) => COLUNAS_DA_RESERVA.includes(c.nome)),
      ),
      ...intervalosDasColunas(config.abaEspacos, colunas.espacos),
    ],
    "COLUMNS",
  );
}

/**
 * Para gravar e conferir: as colunas gravadas e as que dizem qual é a linha.
 * @param {ConfigPlanilha} config
 * @param {Colunas} colunas
 * @returns {LeituraPlanilha}
 */
function leituraParaGravar(config, colunas) {
  return leituraDe(
    config,
    intervalosDasColunas(config.abaEventos, colunas.eventos),
    "COLUMNS",
  );
}

/**
 * `values:batchUpdate`, só com as células do corpo.
 * @param {ConfigPlanilha} config
 * @param {unknown} corpo
 * @returns {RequisicaoPlanilha}
 */
function gravacaoDe(config, corpo) {
  return {
    url: `${BASE_SHEETS}/${config.planilhaId}/values:batchUpdate`,
    corpo,
  };
}

/**
 * `values:append` na aba de registro.
 * @param {ConfigPlanilha} config
 * @param {string[][]} linhas
 * @returns {RequisicaoPlanilha}
 */
function registroDe(config, linhas) {
  // Intervalo com as 10 colunas do cabeçalho, não só A1: com A1 vazia, o Google não acha a
  // tabela e insere a linha no topo da aba (visto ao vivo em 23/12/2026, na aba Eventos).
  const alvo = encodeURIComponent(
    `${intervaloDaAba(config.abaRegistro)}!A1:J1`,
  );
  return {
    url: `${BASE_SHEETS}/${config.planilhaId}/values/${alvo}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    corpo: { values: linhas },
  };
}

/**
 * Confere a configuração do nó `Configuração` (preenchida pelo
 * `implantar.ts`) e monta a leitura das abas `Eventos` e `Espaço` e do
 * cabeçalho da aba de registro: sem ela a leitura falha inteira, porque nenhum
 * envio pode ficar sem registro. Id de planilha ausente ou ainda com o marcador
 * do repositório para o fluxo antes de qualquer chamada. O `modo` é conferido
 * por `escolherLinhas`.
 * @param {unknown} bruta saída do nó `Configuração`
 * @returns {{ config: ConfigPlanilha, req: LeituraPlanilha }}
 */
export function prepararLeitura(bruta) {
  const b = /** @type {Record<string, unknown>} */ (
    bruta && typeof bruta === "object" ? bruta : {}
  );
  /**
   * @param {string} chave
   * @param {string} padrao
   */
  const texto = (chave, padrao) => {
    const v = typeof b[chave] === "string" ? b[chave].trim() : "";
    return v === "" ? padrao : v;
  };
  const planilhaId = texto("planilhaId", "");
  if (!/^[A-Za-z0-9_-]{20,}$/.test(planilhaId) || planilhaId.startsWith("__")) {
    throw new Error(
      "Configuração sem o id da planilha (o fluxo do repositório traz só o marcador): implante com scripts/implantar.ts --planilha <id>. Nada foi lido nem enviado.",
    );
  }
  /** @type {ConfigPlanilha} */
  const config = {
    planilhaId,
    abaEventos: texto("abaEventos", "Eventos"),
    abaEspacos: texto("abaEspacos", "Espaço"),
    abaRegistro: texto("abaRegistro", "Envios do Mapa"),
    modo: texto("modo", ""),
  };
  return {
    config,
    req: leituraDe(config, [
      intervaloDaAba(config.abaEventos),
      intervaloDaAba(config.abaEspacos),
      `${intervaloDaAba(config.abaRegistro)}!1:1`,
    ]),
  };
}

/**
 * Falha de um nó HTTP do Sheets em texto curto. Esses nós não usam
 * `neverError`: depois da última tentativa o item vem como `{ error }`, com a
 * mensagem do Google em `description` (o n8n põe um texto genérico em
 * `message`). Só esses dois campos são lidos: nada de cabeçalho nem de pedido.
 * @param {unknown} saida
 * @returns {string}
 */
function falhaDoSheets(saida) {
  const { error } = /** @type {{ error?: unknown }} */ (
    saida && typeof saida === "object" ? saida : {}
  );
  const e = /** @type {{ description?: unknown, message?: unknown }} */ (
    error && typeof error === "object" ? error : { message: error }
  );
  for (const t of [e.description, e.message]) {
    if (typeof t === "string" && t !== "") return t.slice(0, 200);
  }
  return "resposta do Google fora do esperado";
}

/**
 * Lê a resposta de um `values:batchGet`: uma `Aba` por intervalo pedido, na
 * ordem. `primeiraLinha` sai do intervalo devolvido (`'Eventos'!A1:AD120` →
 * 1); aba vazia vem sem `values`.
 * @param {unknown} saida saída do nó HTTP (resposta completa, texto)
 * @returns {{ erro: string, abas: Aba[] }}
 */
export function lerValores(saida) {
  const r = lerHttp(saida);
  const j = /** @type {{ valueRanges?: unknown }} */ (
    r.json && typeof r.json === "object" ? r.json : {}
  );
  if (!r.ok || !Array.isArray(j.valueRanges)) {
    return {
      erro: `a leitura da planilha falhou (${falhaDoSheets(saida)})`,
      abas: [],
    };
  }
  const abas = j.valueRanges.map((vr) => {
    const v = /** @type {{ range?: unknown, values?: unknown }} */ (
      vr && typeof vr === "object" ? vr : {}
    );
    const m = /!\$?[A-Z]+\$?(\d+)/.exec(String(v.range ?? ""));
    return {
      valores: Array.isArray(v.values)
        ? v.values.map((l) => (Array.isArray(l) ? l : []))
        : [],
      primeiraLinha: m ? Number(m[1]) : 1,
    };
  });
  return { erro: "", abas };
}

/**
 * Lê uma releitura parcial e remonta as abas, com cada célula no lugar dela e
 * vazio no que não foi pedido. Coluna que saiu do lugar desde a primeira
 * leitura é falha: o valor lido seria de outra coluna.
 * @param {unknown} saida saída do nó HTTP
 * @param {Colunas} colunas
 * @returns {{ erro: string, eventos: unknown[][], espacos: unknown[][] }}
 */
export function lerReleitura(saida, colunas) {
  /** @param {string} erro */
  const falhou = (erro) => ({ erro, eventos: [], espacos: [] });
  const leitura = lerValores(saida);
  if (leitura.erro !== "") return falhou(leitura.erro);
  const { valueRanges } =
    /** @type {{ valueRanges: { range?: unknown }[] }} */ (lerHttp(saida).json);
  /** @type {Map<string, unknown[][]>} */
  const abas = new Map();
  for (const [n, { valores, primeiraLinha }] of leitura.abas.entries()) {
    const intervalo = String(valueRanges[n]?.range ?? "");
    const nome = intervalo.slice(0, intervalo.lastIndexOf("!"));
    const letras = /!\$?([A-Z]+)/.exec(intervalo)?.[1] ?? "A";
    const primeiraColuna =
      [...letras].reduce((c, l) => c * 26 + l.charCodeAt(0) - 64, 0) - 1;
    const aba = abas.get(nome) ?? [];
    abas.set(nome, aba);
    for (const [c, coluna] of valores.entries()) {
      for (const [l, valor] of coluna.entries()) {
        const i = primeiraLinha - 1 + l;
        const linha = aba[i] ?? [];
        aba[i] = linha;
        linha[primeiraColuna + c] = valor;
      }
    }
  }
  // Os intervalos de Eventos vêm sempre antes dos de Espaço.
  const [eventos = [], espacos = []] = [...abas.values()].map((aba) =>
    Array.from(aba, (linha) => Array.from(linha ?? [], (v) => v ?? "")),
  );
  /** @param {unknown[][]} aba @param {Coluna[]} esperadas */
  const mudou = (aba, esperadas) =>
    esperadas.some((c) => String(aba[0]?.[c.indice] ?? "").trim() !== c.nome);
  if (
    mudou(eventos, colunas.eventos) ||
    (abas.size > 1 && mudou(espacos, colunas.espacos))
  ) {
    return falhou("as colunas da planilha mudaram de lugar durante a leitura");
  }
  return { erro: "", eventos, espacos };
}

/**
 * O que a leitura entrega ao laço: primeiro as linhas a enviar, depois as
 * reservas vencidas (`n` é único na execução e entra na reserva). Falha da
 * leitura inteira (credencial, aba ou coluna ausente, modo inválido) vira um
 * item só, com a linha para a aba de registro.
 * Rotas: `falha`, `linhas`.
 * @param {Pick<Escolha, "erro" | "enviar" | "vencidas">} escolha
 * @param {string} quando
 * @param {ConfigPlanilha} config
 * @returns {({ rota: "falha", motivo: string, reqRegistrar: RequisicaoPlanilha }
 *   | LinhaDaLeitura)[]}
 */
export function itensDaLeitura(escolha, quando, config) {
  if (escolha.erro !== "") {
    const motivo = `falha da leitura: ${escolha.erro}`;
    const linha = [quando, "", "", "", "", "", "falha", "", motivo, ""];
    return [
      { rota: "falha", motivo, reqRegistrar: registroDe(config, [linha]) },
    ];
  }
  /** @type {LinhaDaLeitura[]} */
  const itens = escolha.enviar.map((item, n) => ({
    rota: "linhas",
    vencida: false,
    item,
    n,
  }));
  for (const item of escolha.vencidas) {
    itens.push({ rota: "linhas", vencida: true, item });
  }
  return itens;
}

/**
 * Resumo de uma volta que terminou antes do Mapa.
 * @param {{ numeroLinha: number }} item
 * @param {string} situacao
 * @param {string[]} notas
 * @param {string[]} problemas
 * @returns {ResumoDaLinha}
 */
function resumoSemEnvio(item, situacao, notas, problemas) {
  return {
    linha: String(item.numeroLinha),
    situacao,
    idNoMapa: null,
    notas,
    problemas,
  };
}

/**
 * Início de cada volta do laço.
 * Rotas: `adiada` (acabou o tempo de começar linhas: a volta termina sem
 * chamada nenhuma e a linha fica para a leitura seguinte), `vencida` (vai
 * direto ao `Resultado do envio`, sem passar pelo Mapa), `enviar` (relê para
 * reservar).
 * @param {LinhaDaLeitura} vez
 * @param {boolean} temTempo `podeComecarLinha`
 * @param {ConfigPlanilha} config
 * @param {Colunas} colunas
 */
export function linhaDaVez(vez, temTempo, config, colunas) {
  if (!temTempo) {
    const nota = "sem tempo nesta execução; fica para a leitura seguinte";
    return {
      rota: "adiada",
      resumo: resumoSemEnvio(vez.item, "adiada", [nota], []),
    };
  }
  if (vez.vencida) {
    return { rota: "vencida", item: vez.item, falha: vez.item.falha };
  }
  return {
    rota: "enviar",
    item: vez.item,
    n: vez.n,
    req: leituraDaReserva(config, colunas, vez.item.numeroLinha),
  };
}

/**
 * Pedido da reserva (`planejarReserva`).
 * Rotas: `pular` (não reservou: a volta termina sem Mapa), `reservar`.
 * @param {{ reservar: boolean, motivo: string, reserva: string,
 *   atualizacao: GravacaoDoControle | null }} plano
 * @param {string} erroLeitura `erro` de `lerReleitura`
 * @param {LinhaEscolhida} item
 * @param {ConfigPlanilha} config
 * @param {Colunas} colunas
 */
export function pedidoDaReserva(plano, erroLeitura, item, config, colunas) {
  if (erroLeitura !== "") {
    const problema = `não reservada: ${erroLeitura}; nada foi enviado`;
    return {
      rota: "pular",
      resumo: resumoSemEnvio(item, "não enviada", [], [problema]),
    };
  }
  if (!plano.reservar) {
    return {
      rota: "pular",
      resumo: resumoSemEnvio(item, "não enviada", [plano.motivo], []),
    };
  }
  return {
    rota: "reservar",
    reserva: plano.reserva,
    reqGravar: gravacaoDe(config, plano.atualizacao),
    req: leituraDaReserva(config, colunas, item.numeroLinha),
  };
}

/**
 * Depois de `confirmarReserva`: `enviar` é a única entrada do ramo do Mapa.
 * Rotas: `pular` (sem confirmação), `liberar` (sem confirmação, com a reserva
 * ainda na aba), `enviar`.
 * @param {{ confirmada: boolean, motivo: string, item: LinhaReservada | null,
 *   liberar: GravacaoDoControle | null }} confirmacao
 * @param {unknown} gravacao saída do nó `Gravar reserva`
 * @param {string} erroLeitura `erro` de `lerReleitura`
 * @param {LinhaEscolhida} item
 * @param {ConfigPlanilha} config
 */
export function resultadoDaReserva(
  confirmacao,
  gravacao,
  erroLeitura,
  item,
  config,
) {
  if (confirmacao.confirmada && confirmacao.item !== null) {
    return { rota: "enviar", item: confirmacao.item };
  }
  /** @type {string[]} */
  const problemas = [];
  if (!lerHttp(gravacao).ok) {
    problemas.push(
      `a planilha não aceitou a reserva (${falhaDoSheets(gravacao)}); nada foi enviado`,
    );
  }
  if (erroLeitura !== "") {
    problemas.push(
      `reserva não confirmada: ${erroLeitura}; nada foi enviado, mas a linha pode ter ficado reservada e vencer em 15 minutos`,
    );
  }
  const notas = problemas.length === 0 ? [confirmacao.motivo] : [];
  const resumo = resumoSemEnvio(item, "não enviada", notas, problemas);
  return confirmacao.liberar === null
    ? { rota: "pular", resumo }
    : {
        rota: "liberar",
        resumo,
        reqGravar: gravacaoDe(config, confirmacao.liberar),
      };
}

/**
 * Resumo com mais um problema quando o nó HTTP do Sheets falhou.
 * @param {ResumoDaLinha} resumo
 * @param {unknown} saida
 * @param {(falha: string) => string} problema
 * @returns {{ resumo: ResumoDaLinha }}
 */
function conferirNoResumo(resumo, saida, problema) {
  if (lerHttp(saida).ok) return { resumo };
  const problemas = [...resumo.problemas, problema(falhaDoSheets(saida))];
  return { resumo: { ...resumo, problemas } };
}

/**
 * @param {ResumoDaLinha} resumo o de `resultadoDaReserva`
 * @param {unknown} liberacao saída do nó `Liberar reserva`
 * @returns {{ resumo: ResumoDaLinha }}
 */
export function resumoDaLiberacao(resumo, liberacao) {
  return conferirNoResumo(
    resumo,
    liberacao,
    (falha) =>
      `a reserva não foi liberada (${falha}) e vence em 15 minutos; nada foi enviado`,
  );
}

/**
 * Fim do ramo do Mapa para uma linha: a resposta (seção 2 do CONTRATO) ou o
 * motivo de não haver uma (reserva vencida, nó que falhou e seguiu com
 * `{ error }`, ou ramo que terminou sem `resposta`) — este vira estado
 * desconhecido no `planejarGravacao`. Monta a releitura da aba `Eventos`, que
 * vem antes de qualquer gravação. Na segunda gravação (`prepararRegravacao`),
 * o mesmo resultado volta aqui com `anterior`.
 * @param {unknown} saida o que chegou ao nó `Resultado do envio`
 * @param {ConfigPlanilha} config
 * @param {Colunas} colunas
 * @returns {{ resposta: Resposta | null, falha: string,
 *   anterior: PrimeiraGravacao | null, req: LeituraPlanilha }}
 */
export function resultadoDoRamo(saida, config, colunas) {
  const s =
    /** @type {{ rota?: unknown, resposta?: unknown, falha?: unknown, error?: unknown, anterior?: PrimeiraGravacao }} */ (
      saida && typeof saida === "object" ? saida : {}
    );
  const anterior = s.anterior ?? null;
  const req = leituraParaGravar(config, colunas);
  if (s.resposta && typeof s.resposta === "object") {
    const resposta = /** @type {Resposta} */ (s.resposta);
    return { resposta, falha: "", anterior, req };
  }
  const erro = /** @type {{ message?: unknown }} */ (
    s.error && typeof s.error === "object" ? s.error : { message: s.error }
  );
  const falha =
    [s.falha, erro.message].find((t) => typeof t === "string" && t !== "") ??
    `o ramo do Mapa terminou sem resultado (rota ${String(s.rota)})`;
  return { resposta: null, falha: String(falha).slice(0, 300), anterior, req };
}

/**
 * Pedidos ao Sheets do plano de `planejarGravacao`: `reqGravar` (ID, retorno e
 * controle) e `reqMarcar` (só a coluna A), separados para que a
 * proteção de uma não derrube a outra. Releitura que falhou: nada é gravado na
 * linha e o motivo vai para a coluna `Observação` do registro.
 * Rotas: `registrar` (nada a gravar na linha), `gravar`; depois de gravar,
 * `rotaMarcacao`: `conferir`, `marcar`.
 * @param {PlanoGravacao} plano
 * @param {string} erroReleitura `erro` de `lerReleitura`
 * @param {ConfigPlanilha} config
 * @param {Colunas} colunas
 */
export function enderecosDaGravacao(plano, erroReleitura, config, colunas) {
  const p = { ...plano, registro: [...plano.registro] };
  if (erroReleitura !== "") {
    p.gravar = false;
    p.numeroLinha = null;
    p.atualizacao = null;
    p.marcacao = null;
    p.motivo = `${erroReleitura}; nada gravado na linha`;
    p.registro[1] = "";
    p.registro[p.registro.length - 1] = p.motivo;
  }
  return {
    ...p,
    rota: p.atualizacao === null ? "registrar" : "gravar",
    rotaMarcacao: p.marcacao === null ? "conferir" : "marcar",
    reqGravar:
      p.atualizacao === null ? null : gravacaoDe(config, p.atualizacao),
    reqMarcar: p.marcacao === null ? null : gravacaoDe(config, p.marcacao),
    req: leituraParaGravar(config, colunas),
  };
}

/**
 * Pedido de `planejarRestauracao`, depois de reler a aba já gravada.
 * Rotas: `registrar`, `restaurar`, `regravar` (nada a devolver, mas a linha
 * certa ficou sem a marca).
 * @param {PlanoRestauracao} plano
 * @param {string} erroReleitura
 * @param {ConfigPlanilha} config
 */
export function enderecosDaRestauracao(plano, erroReleitura, config) {
  if (erroReleitura !== "") {
    return {
      rota: "registrar",
      conferida: false,
      motivo: `gravação não conferida: ${erroReleitura}`,
      registro: null,
      reqGravar: null,
    };
  }
  const semRestaurar = plano.regravar ? "regravar" : "registrar";
  return {
    rota: plano.restaurar === null ? semRestaurar : "restaurar",
    conferida: plano.conferida,
    motivo: plano.motivo,
    registro: plano.registro,
    reqGravar:
      plano.restaurar === null ? null : gravacaoDe(config, plano.restaurar),
  };
}

/**
 * Depois de um desvio, grava a linha certa mais uma vez: o resultado do envio
 * volta a `Resultado do envio`, que relê a aba, grava e confere de novo. Só uma
 * vez por linha, e não se os valores da outra linha não puderam ser devolvidos.
 * Rotas: `registrar`, `regravar`.
 * @param {ReturnType<typeof resultadoDoRamo>} resultado
 * @param {PlanoGravacao} plano
 * @param {ReturnType<typeof enderecosDaRestauracao>} conferencia
 * @param {unknown} restauracao saída de `Restaurar linha` (`null` se não rodou)
 */
export function prepararRegravacao(resultado, plano, conferencia, restauracao) {
  if (
    resultado.anterior !== null ||
    (restauracao !== null && !lerHttp(restauracao).ok)
  ) {
    return { rota: "registrar" };
  }
  const { retorno, controle } = plano;
  return {
    rota: "regravar",
    resposta: resultado.resposta,
    falha: resultado.falha,
    anterior: {
      registro: conferencia.registro,
      gravado: { retorno, controle },
    },
  };
}

/**
 * Linhas da aba de registro e resumo de uma linha enviada (ou vencida). Todo
 * envio é registrado, menos dois casos que se repetiriam a cada leitura:
 * `tentar` (nada foi escrito no Mapa) e reserva vencida que não pôde ser
 * marcada na linha.
 * Rotas: `resumir` (nada a registrar), `registrar`.
 * @param {{
 *   plano: ReturnType<typeof enderecosDaGravacao>,
 *   vencida: boolean,
 *   gravacao: unknown,
 *   marcacao: unknown,
 *   conferencia: ReturnType<typeof enderecosDaRestauracao> | null,
 *   restauracao: unknown,
 *   anterior: PrimeiraGravacao | null,
 * }} volta saída dos nós que rodaram nesta volta (`null` nos que não rodaram);
 *   `anterior` é a primeira gravação, quando houve uma segunda
 * @param {ConfigPlanilha} config
 */
export function registroDaLinha(volta, config) {
  const { plano, conferencia } = volta;
  const gravou = plano.rota === "gravar" && lerHttp(volta.gravacao).ok;
  /** @type {string[]} */
  const problemas = [];
  if (plano.rota === "registrar") {
    problemas.push(`nada gravado na linha: ${plano.motivo}`);
  } else if (!gravou) {
    problemas.push(
      `a gravação na linha falhou (${falhaDoSheets(volta.gravacao)})`,
    );
  }
  if (volta.marcacao !== null && !lerHttp(volta.marcacao).ok) {
    problemas.push(
      `a coluna A não foi marcada (${falhaDoSheets(volta.marcacao)})`,
    );
  }
  if (gravou && conferencia !== null && !conferencia.conferida) {
    problemas.push(conferencia.motivo);
  }
  if (volta.restauracao !== null && !lerHttp(volta.restauracao).ok) {
    problemas.push(
      `os valores anteriores não foram devolvidos (${falhaDoSheets(volta.restauracao)})`,
    );
  }

  /** @type {string[][]} */
  const linhas = [];
  if (plano.desfecho !== "tentar" && (gravou || !volta.vencida)) {
    const linha = [...plano.registro];
    // Quando nada foi gravado, o motivo do plano já está na Observação.
    if (plano.rota === "gravar") {
      linha[linha.length - 1] = [plano.motivo, ...problemas]
        .filter((t) => t !== "")
        .join("; ");
    }
    linhas.push(linha);
  }
  for (const r of [volta.anterior?.registro, conferencia?.registro]) {
    if (r) linhas.push(r);
  }
  /** @type {ResumoDaLinha} */
  const resumo = {
    linha:
      plano.numeroLinha === null
        ? `${plano.registro[2] ?? ""} (não localizada)`
        : String(plano.numeroLinha),
    situacao: plano.situacao,
    idNoMapa: plano.idNoMapa,
    notas: plano.desfecho === "tentar" ? [plano.retorno] : [],
    problemas,
  };
  return {
    rota: linhas.length === 0 ? "resumir" : "registrar",
    resumo,
    reqRegistrar: linhas.length === 0 ? null : registroDe(config, linhas),
  };
}

/**
 * Com o registro aceito, os problemas já estão na `Observação` dele e não vão
 * de novo ao fim da leitura.
 * @param {ResumoDaLinha} resumo o de `registroDaLinha`
 * @param {unknown} registro saída do nó `Registrar envio`
 * @param {ConfigPlanilha} config
 * @returns {{ resumo: ResumoDaLinha }}
 */
export function resumoDaLinha(resumo, registro, config) {
  if (lerHttp(registro).ok) {
    const notas = [...resumo.notas, ...resumo.problemas];
    return { resumo: { ...resumo, notas, problemas: [] } };
  }
  return conferirNoResumo(
    resumo,
    registro,
    (falha) => `o registro na aba "${config.abaRegistro}" falhou (${falha})`,
  );
}

/**
 * Erro da execução quando a falha não coube na aba de registro; `null` se foi
 * registrada. A execução com erro fica no banco do n8n com todos os dados
 * (CONTRATO §1), por isso só falha o que não tem outro lugar para aparecer.
 * @param {string} motivo o de `itensDaLeitura` ou o de `fimDaLeitura`
 * @param {unknown} registro saída do nó `Registrar falha da leitura`
 * @returns {string | null}
 */
export function falhaSemRegistro(motivo, registro) {
  return lerHttp(registro).ok
    ? null
    : `${motivo} | sem registro na planilha (${falhaDoSheets(registro)})`;
}

/**
 * Junta os resumos da leitura (saída `done` do laço). Os problemas que ainda
 * não estão na aba de registro vão para ela numa linha só.
 * Rotas: `encerrar`, `registrar`.
 * @param {unknown[]} voltas
 * @param {string} quando
 * @param {ConfigPlanilha} config
 */
export function fimDaLeitura(voltas, quando, config) {
  /** @type {string[]} */
  const notas = [];
  /** @type {string[]} */
  const problemas = [];
  for (const volta of voltas) {
    const r = /** @type {{ resumo?: ResumoDaLinha } | null} */ (volta)?.resumo;
    if (!r) {
      problemas.push(
        `volta sem resumo: ${JSON.stringify(volta).slice(0, 200)}`,
      );
      continue;
    }
    const linha = `linha ${r.linha}${r.idNoMapa === null ? "" : ` (id ${r.idNoMapa})`}`;
    notas.push(...r.notas.map((t) => `${linha}: ${t}`));
    problemas.push(...r.problemas.map((t) => `${linha}: ${t}`));
  }
  const fim = { linhas: voltas.length, notas, problemas };
  if (problemas.length === 0) {
    return { ...fim, rota: "encerrar", motivo: "", reqRegistrar: null };
  }
  const resumo = `${problemas.length} problema(s) em ${voltas.length} linha(s) lida(s)`;
  const detalhe = problemas.join(" | ");
  const registro = [quando, "", "", "", "", "", "falha", "", resumo, detalhe];
  return {
    ...fim,
    rota: "registrar",
    motivo: `${resumo}: ${detalhe}`,
    reqRegistrar: registroDe(config, [registro]),
  };
}
