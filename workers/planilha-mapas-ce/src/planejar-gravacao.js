/**
 * Plano de gravação do retorno de um envio na aba `Eventos` e na aba de
 * registro, depois que o fluxo do n8n **relê** a aba `Eventos`, e o plano de
 * restauração quando a gravação cai em outra linha.
 *
 * Colado inteiro num nó Code do n8n por `scripts/montar-fluxo.ts`: sem
 * `import`, sem relógio (a data e hora entram já formatadas em `quando`), sem
 * rede. Os nomes de topo não podem repetir os das outras fontes coladas no
 * mesmo nó.
 *
 * Regras:
 * - localiza a linha pelo valor da **reserva** em `Controle do envio`, nunca
 *   pela identidade: tem de estar em exatamente uma linha; senão nada é gravado
 *   na aba `Eventos` (só o registro, com o ID);
 * - dois pedidos: `atualizacao` (ID, retorno, controle) e `marcacao` (só a
 *   coluna A), para que a proteção de A não derrube o ID;
 * - ID que a linha ainda não tem e já está em outra (gêmea que adotou o evento
 *   igual): não é gravado, e o resultado `certo` vira `recusado`;
 * - o `desfecho` da resposta decide, nunca o texto:
 *   - `certo`: controle = impressão do que foi enviado, no estado em que a
 *     linha fica depois da gravação (ID novo, A = TRUE), para a leitura
 *     seguinte não reenviar;
 *   - `tentar`: controle vazio, a leitura seguinte tenta de novo;
 *   - `desconhecido` (ou sem resposta do contrato): retorno `falha … estado
 *     desconhecido …` e controle vazio; só volta quando alguém apagar o retorno;
 * - `criado`/`atualizado` no modo `publicar` marca A = TRUE; `Validação` é
 *   fórmula sobre `Status` e nunca é escrita; o modo `rascunho` nunca marca;
 * - sempre devolve a linha da aba de registro (`registro`).
 */

/**
 * @typedef {{ nome: string, data: string, hora: string, espaco: string }} Identidade
 * @typedef {import("./escolher-linhas.js").EntradaMapa} EntradaEnviada
 * @typedef {{
 *   numeroLinha: number,
 *   identidade: Identidade,
 *   reserva: string,
 *   impressao?: string,
 *   entrada?: EntradaEnviada,
 *   vencida?: boolean,
 * }} ItemEnviado
 * @typedef {{
 *   item: ItemEnviado,
 *   resposta?: unknown,
 *   falha?: string,
 *   modo: unknown,
 *   quando: string,
 *   eventos: unknown[][],
 *   impressaoDe: (entrada: EntradaEnviada) => string,
 *   abaEventos?: string,
 *   primeiraLinha?: number,
 *   gravado?: { retorno: string, controle: string } | null,
 * }} Gravacao
 * @typedef {{ range: string, values: (string | number | boolean)[][] }} Celula
 * @typedef {{ valueInputOption: "RAW", data: Celula[] }} PedidoDeGravacao
 * @typedef {{
 *   gravar: boolean,
 *   numeroLinha: number | null,
 *   motivo: string,
 *   situacao: "criado" | "atualizado" | "recusado" | "erro" | "falha",
 *   desfecho: "certo" | "desconhecido" | "tentar",
 *   idNoMapa: string | null,
 *   retorno: string,
 *   controle: string,
 *   marcarPublicado: boolean,
 *   atualizacao: PedidoDeGravacao | null,
 *   marcacao: PedidoDeGravacao | null,
 *   registro: string[],
 * }} PlanoGravacao
 * @typedef {{
 *   conferida: boolean,
 *   motivo: string,
 *   restaurar: PedidoDeGravacao | null,
 *   registro: string[] | null,
 *   regravar: boolean,
 * }} PlanoRestauracao
 */

/** Cabeçalho da aba de registro, na ordem de `PlanoGravacao.registro`. */
export const CABECALHO_REGISTRO = [
  "Data e hora",
  "Linha",
  "Nome (até 110 caracteres)",
  "Data inicial",
  "Hora inicial",
  "Espaço",
  "Ação",
  "ID no Mapa",
  "Retorno do envio",
  "Observação",
];

const COLUNAS_GRAVADAS = {
  idNoMapa: "ID no Mapa",
  retorno: "Retorno do envio",
  controle: "Controle do envio",
};

/**
 * @param {unknown} v
 * @returns {string}
 */
function valorComoTexto(v) {
  return v === null || v === undefined ? "" : String(v);
}

/**
 * Aba relida, com as colunas que o fluxo grava.
 * @param {unknown[][]} eventos
 * @param {string | undefined} nomeDaAba
 * @param {number | undefined} primeira
 */
function abrirParaGravar(eventos, nomeDaAba, primeira) {
  const linhas = Array.isArray(eventos) ? eventos : [];
  const cabecalho = (Array.isArray(linhas[0]) ? linhas[0] : []).map((c) =>
    valorComoTexto(c).trim(),
  );
  const primeiraLinha = typeof primeira === "number" ? primeira : 1;
  const ind = /** @type {Record<keyof typeof COLUNAS_GRAVADAS, number>} */ ({});
  /** @type {string[]} */
  const faltando = [];
  for (const chave of /** @type {(keyof typeof COLUNAS_GRAVADAS)[]} */ (
    Object.keys(COLUNAS_GRAVADAS)
  )) {
    ind[chave] = cabecalho.indexOf(COLUNAS_GRAVADAS[chave]);
    if (ind[chave] < 0) faltando.push(COLUNAS_GRAVADAS[chave]);
  }
  /** @param {number} i @param {number} coluna */
  const valor = (i, coluna) => valorComoTexto(linhas[i]?.[coluna]).trim();
  return {
    cabecalho,
    ind,
    faltando,
    valor,
    /** @param {number} i */
    numero: (i) => primeiraLinha + i,
    /** @param {(i: number) => boolean} teste */
    indices: (teste) => {
      /** @type {number[]} */
      const achados = [];
      for (let i = 1; i < linhas.length; i++) if (teste(i)) achados.push(i);
      return achados;
    },
    /**
     * Conteúdo da linha fora das colunas gravadas pelo fluxo e das fórmulas.
     * `Validação` é fórmula sobre `Status`: aparece até em linha vazia ("Sem
     * status") e muda quando alguém edita `Status`.
     * @param {number} i
     */
    conteudo: (i) =>
      JSON.stringify(
        cabecalho.map((nome, j) =>
          j === 0 ||
          Object.values(COLUNAS_GRAVADAS).includes(nome) ||
          nome === "Validação" ||
          nome === "Status" ||
          nome === "Qtd. Caracteres"
            ? ""
            : valor(i, j),
        ),
      ),
    /**
     * @param {number} i
     * @param {number} coluna
     * @param {string | number | boolean} novo
     * @returns {Celula}
     */
    celula: (i, coluna, novo) => {
      let letra = "";
      for (let n = coluna + 1; n > 0; n = Math.floor((n - 1) / 26)) {
        letra = String.fromCharCode(65 + ((n - 1) % 26)) + letra;
      }
      const aba = (nomeDaAba || "Eventos").replaceAll("'", "''");
      return {
        range: `'${aba}'!${letra}${primeiraLinha + i}`,
        values: [[novo]],
      };
    },
  };
}

/**
 * O que gravar depois de um envio.
 *
 * Entrada (`Gravacao`):
 * - `item`: o que `confirmarReserva` devolveu, ou uma de `vencidas` da escolha
 *   (com `falha: item.falha` e sem `resposta`). Na vencida, todas as linhas com
 *   a reserva são marcadas: nenhuma pode ser reenviada às cegas;
 * - `resposta`: o resultado do ramo do Mapa (`{ situacao, desfecho, id, erros,
 *   avisos }`, CONTRATO §2); outra forma, ou `desfecho` ausente, é estado
 *   desconhecido;
 * - `falha`: mensagem quando o ramo do Mapa não chegou a uma resposta;
 * - `modo`: modo do fluxo (`publicar` marca; qualquer outro valor não);
 * - `quando`: data e hora já formatadas;
 * - `eventos`: aba `Eventos` relida agora (cabeçalho na primeira linha);
 *   bastam as colunas que o fluxo grava;
 * - `gravado`: só na segunda gravação, depois de um desvio: o retorno e o
 *   controle da primeira. Sem a reserva na aba, a linha é a que ficou com eles;
 * - `impressaoDe`: `(entrada) => impressaoDigital(mapearLinha(entrada,
 *   CONFIG))`, com a mesma configuração da escolha;
 * - `abaEventos`: nome da aba (padrão `Eventos`), para os intervalos A1;
 * - `primeiraLinha`: número (base 1) da linha de `eventos[0]` (padrão 1).
 *
 * Saída (`PlanoGravacao`): `atualizacao` e `marcacao` são corpos de
 * `values:batchUpdate`, a enviar nesta ordem em pedidos separados (`null`
 * quando não há o que gravar); `registro` é a linha para `values:append` na aba
 * de registro (`CABECALHO_REGISTRO`).
 *
 * @param {Gravacao} g
 * @returns {PlanoGravacao}
 */
export function planejarGravacao(g) {
  const AVISO_DESCONHECIDO =
    "estado desconhecido: confira no Mapa antes de reenviar; a linha só volta a ser enviada depois que alguém apagar este retorno";
  const quando = valorComoTexto(g.quando);
  const item = g.item;

  // 1. Decisão a partir do resultado do ramo do Mapa.
  /** @type {PlanoGravacao["situacao"]} */
  let situacao = "falha";
  /** @type {PlanoGravacao["desfecho"]} */
  let desfecho = "desconhecido";
  /** @type {string | null} */
  let idNoMapa = null;
  let retorno = "";
  const r = /** @type {Record<string, unknown> | null} */ (
    g.resposta !== null && typeof g.resposta === "object" ? g.resposta : null
  );
  const falha = valorComoTexto(g.falha).trim();
  const situacoes = ["criado", "atualizado", "recusado", "erro"];
  const desfechos = ["certo", "desconhecido", "tentar"];
  if (falha !== "") {
    retorno = `falha em ${quando}: sem resultado do fluxo (${falha}); ${AVISO_DESCONHECIDO}`;
  } else if (
    r === null ||
    !situacoes.includes(valorComoTexto(r.situacao)) ||
    !desfechos.includes(valorComoTexto(r.desfecho)) ||
    (r.desfecho === "tentar" && r.situacao !== "erro")
  ) {
    retorno = `falha em ${quando}: resultado do fluxo não é o JSON do contrato; ${AVISO_DESCONHECIDO}`;
  } else {
    desfecho = /** @type {PlanoGravacao["desfecho"]} */ (r.desfecho);
    const id = Number.isInteger(r.id) ? /** @type {number} */ (r.id) : null;
    const partes = [];
    if (id !== null) partes.push(`id ${id}`);
    for (const e of Array.isArray(r.erros) ? r.erros : []) {
      const erro = /** @type {{ campo?: unknown, mensagem?: unknown }} */ (
        e && typeof e === "object" ? e : {}
      );
      partes.push(
        (erro.campo ? `${valorComoTexto(erro.campo)}: ` : "") +
          valorComoTexto(erro.mensagem),
      );
    }
    for (const aviso of Array.isArray(r.avisos) ? r.avisos : []) {
      partes.push(`aviso: ${valorComoTexto(aviso)}`);
    }
    if (r.situacao !== "recusado" && id !== null) idNoMapa = String(id);
    if (desfecho === "desconhecido") {
      retorno = `falha em ${quando}: ${["o Mapa não confirmou o envio", ...partes].join("; ")}; ${AVISO_DESCONHECIDO}`;
    } else {
      situacao = /** @type {PlanoGravacao["situacao"]} */ (r.situacao);
      if (desfecho === "tentar")
        partes.push("nova tentativa na próxima leitura");
      retorno = [`${situacao} em ${quando}`, ...partes].join("; ");
    }
  }

  // 2. Onde gravar: a linha que tem a reserva, na aba relida.
  const aba = abrirParaGravar(g.eventos, g.abaEventos, g.primeiraLinha);
  const { ind } = aba;
  let motivo = "";
  /** @type {number[]} */
  let alvos = [];
  if (valorComoTexto(item.reserva) === "") {
    motivo = "linha enviada sem reserva; nada gravado na aba";
  } else if (aba.faltando.length > 0) {
    motivo = `colunas ausentes na aba Eventos: ${aba.faltando.join(", ")}`;
  } else {
    alvos = aba.indices((i) => aba.valor(i, ind.controle) === item.reserva);
    const { gravado } = g;
    if (alvos.length === 0 && gravado) {
      alvos = aba.indices(
        (i) =>
          aba.valor(i, ind.retorno) === gravado.retorno.trim() &&
          aba.valor(i, ind.controle) === gravado.controle,
      );
    }
    if (alvos.length === 0) {
      motivo = "a reserva não foi achada na aba; nada gravado nela";
    } else if (alvos.length > 1 && !item.vencida) {
      motivo = `a reserva está em ${alvos.length} linhas; nada gravado nelas`;
      alvos = [];
    }
  }
  const [alvo] = alvos;
  const numeroLinha = alvo === undefined ? null : aba.numero(alvo);
  if (alvos.length > 1) {
    motivo = `reserva vencida em ${alvos.length} linhas: ${alvos.map(aba.numero).join(", ")}`;
  } else if (numeroLinha !== null && numeroLinha !== item.numeroLinha) {
    motivo = `linha movida de ${item.numeroLinha} para ${numeroLinha}`;
  }

  // 3. ID adotado que já é de outra linha: gravá-lo deixaria as duas com ID
  // repetido.
  const [outra] =
    idNoMapa === null ||
    alvo === undefined ||
    aba.valor(alvo, ind.idNoMapa) === idNoMapa
      ? []
      : aba.indices(
          (i) => !alvos.includes(i) && aba.valor(i, ind.idNoMapa) === idNoMapa,
        );
  if (outra !== undefined) {
    if (desfecho === "certo") {
      situacao = "recusado";
      retorno = `recusado em ${quando}; id ${idNoMapa}; ${COLUNAS_GRAVADAS.idNoMapa}: repetida da linha ${aba.numero(outra)}, que já tem este evento; corrija os dados desta linha ou deixe Publicar = não na cópia`;
    }
    idNoMapa = null;
  }
  const marcarPublicado =
    (situacao === "criado" || situacao === "atualizado") &&
    valorComoTexto(g.modo).trim().toLowerCase() === "publicar";

  // 4. Controle: a impressão do que foi enviado, no estado pós-gravação. Uma
  // edição feita durante o envio fica de fora e a leitura seguinte reenvia.
  let controle = "";
  if (desfecho === "certo") {
    controle = valorComoTexto(item.impressao);
    if (item.entrada && (idNoMapa !== null || marcarPublicado)) {
      const linha = { ...item.entrada.linha };
      if (idNoMapa !== null) linha[COLUNAS_GRAVADAS.idNoMapa] = idNoMapa;
      if (marcarPublicado) linha.publicado = "TRUE";
      controle = g.impressaoDe({ ...item.entrada, linha });
    }
  }

  // 5. Células (RAW: nada é interpretado como fórmula).
  /** @type {Celula[]} */
  const dados = [];
  /** @type {Celula[]} */
  const marcas = [];
  for (const i of alvos) {
    if (idNoMapa !== null) {
      dados.push(aba.celula(i, ind.idNoMapa, Number(idNoMapa)));
    }
    dados.push(aba.celula(i, ind.retorno, retorno));
    dados.push(aba.celula(i, ind.controle, controle));
    if (marcarPublicado) {
      // Só a coluna A: `Validação` é fórmula sobre `Status` e não é escrita
      // (decisão do Lucas, 23/12/2026).
      if (aba.cabecalho[0] === "") marcas.push(aba.celula(i, 0, true));
      else
        motivo =
          "a coluna A tem cabeçalho; o checkbox de publicado não foi marcado";
    }
  }
  /** @param {Celula[]} data @returns {PedidoDeGravacao | null} */
  const pedido = (data) =>
    data.length === 0 ? null : { valueInputOption: "RAW", data };

  const ident = item.identidade;
  return {
    gravar: alvos.length > 0,
    numeroLinha,
    motivo,
    situacao,
    desfecho,
    idNoMapa,
    retorno,
    controle,
    marcarPublicado,
    atualizacao: pedido(dados),
    marcacao: pedido(marcas),
    registro: [
      quando,
      numeroLinha === null ? "" : String(numeroLinha),
      ident.nome,
      ident.data,
      ident.hora,
      ident.espaco,
      situacao,
      idNoMapa ?? "",
      retorno,
      motivo,
    ],
  };
}

/**
 * Confere, na aba relida **depois** dos dois pedidos, se eles caíram na linha
 * da reserva. A API de valores do Sheets grava por posição: uma linha inserida
 * ou apagada entre a releitura e a gravação desvia os valores.
 *
 * - `restaurar`: corpo de `values:batchUpdate` que devolve às células atingidas
 *   os valores que tinham em `antes` (vazio quando a linha não existia lá);
 * - `registro`: linha extra para a aba de registro quando há o que restaurar;
 * - `conferida: false` sem `restaurar`: a gravação não ficou na linha (recusada
 *   pela planilha, ou a linha foi apagada);
 * - `regravar`: houve desvio e a linha certa pode ter ficado sem ID ou sem
 *   marca. O fluxo relê a aba e chama `planejarGravacao` mais uma vez, com
 *   `gravado`.
 *
 * @param {{
 *   item: ItemEnviado,
 *   plano: PlanoGravacao,
 *   antes: unknown[][],
 *   depois: unknown[][],
 *   abaEventos?: string,
 *   primeiraLinha?: number,
 * }} p `antes` é a releitura usada em `planejarGravacao`
 * @returns {PlanoRestauracao}
 */
export function planejarRestauracao(p) {
  const { item, plano } = p;
  if (plano.atualizacao === null) {
    return {
      conferida: true,
      motivo: "",
      restaurar: null,
      registro: null,
      regravar: false,
    };
  }
  const antes = abrirParaGravar(p.antes, p.abaEventos, p.primeiraLinha);
  const depois = abrirParaGravar(p.depois, p.abaEventos, p.primeiraLinha);
  if (JSON.stringify(antes.cabecalho) !== JSON.stringify(depois.cabecalho)) {
    return {
      conferida: false,
      motivo:
        "gravação não conferida: as colunas da aba Eventos mudaram no meio",
      restaurar: null,
      registro: null,
      regravar: false,
    };
  }
  const { ind } = depois;
  /**
   * Linha de `antes` que a gravação devia atingir: a da reserva ou, na segunda
   * gravação, a que o plano achou sem ela.
   * @param {number} i
   */
  const eraAlvo = (i) =>
    antes.valor(i, ind.controle) === item.reserva ||
    antes.numero(i) === plano.numeroLinha;

  /** @param {typeof antes} aba */
  const porConteudo = (aba) => {
    /** @type {Map<string, number[]>} */
    const mapa = new Map();
    for (const i of aba.indices(() => true)) {
      const iguais = mapa.get(aba.conteudo(i));
      if (iguais) iguais.push(i);
      else mapa.set(aba.conteudo(i), [i]);
    }
    return mapa;
  };
  const linhasAntes = porConteudo(antes);
  const linhasDepois = porConteudo(depois);
  /**
   * A mesma linha em `antes`: mesmo conteúdo e, entre linhas iguais, a mesma
   * ordem. `null` se ela não existia ou se não dá para dizer qual era.
   * @param {number} i
   */
  const correspondente = (i) => {
    const conteudo = depois.conteudo(i);
    const la = linhasAntes.get(conteudo) ?? [];
    const ca = linhasDepois.get(conteudo) ?? [];
    return la.length === ca.length ? (la[ca.indexOf(i)] ?? null) : null;
  };

  /** @param {typeof antes} aba @param {number} i */
  const temOGravado = (aba, i) =>
    aba.valor(i, ind.retorno) === plano.retorno.trim() &&
    aba.valor(i, ind.controle) === plano.controle;
  // Linha que já tinha os mesmos valores antes não foi atingida agora.
  const gravadas = depois.indices((i) => {
    if (!temOGravado(depois, i)) return false;
    const la = correspondente(i);
    return la === null || eraAlvo(la) || !temOGravado(antes, la);
  });
  const aindaReservadas = depois.indices(
    (i) => depois.valor(i, ind.controle) === item.reserva,
  );
  const vazia = JSON.stringify(depois.cabecalho.map(() => ""));
  const erradas = gravadas.filter((i) => {
    if (aindaReservadas.length > 0) return true;
    const la = correspondente(i);
    // O Sheets não devolve as linhas vazias do fim: sem par em `antes`, linha
    // vazia nunca foi a enviada.
    return la === null ? depois.conteudo(i) === vazia : !eraAlvo(la);
  });
  const propria =
    gravadas.find((i) => !erradas.includes(i)) ?? aindaReservadas[0] ?? null;

  /** @type {Celula[]} */
  const data = [];
  /** @type {Set<number>} */
  const atingidas = new Set();
  let semAnterior = false;
  /**
   * @param {number} i linha em `depois`
   * @param {number | null} la a mesma linha em `antes`
   * @param {number} coluna
   */
  const devolver = (i, la, coluna) => {
    const achada = la !== null && !eraAlvo(la);
    if (!achada && depois.conteudo(i) !== vazia) semAnterior = true;
    const valor = achada ? antes.valor(la, coluna) : "";
    /** @type {string | number | boolean} */
    let tipado = valor;
    if (coluna === 0 && /^(true|false)$/i.test(valor)) {
      tipado = valor.toUpperCase() === "TRUE";
    } else if (coluna === ind.idNoMapa && /^[1-9]\d{0,14}$/.test(valor)) {
      tipado = Number(valor);
    }
    data.push(depois.celula(i, coluna, tipado));
    atingidas.add(depois.numero(i));
  };

  for (const i of erradas) {
    const la = correspondente(i);
    if (plano.idNoMapa !== null) devolver(i, la, ind.idNoMapa);
    devolver(i, la, ind.retorno);
    devolver(i, la, ind.controle);
  }
  // A marcação não tem valor único: só se procura desvio se a linha andou.
  /** @param {number} i */
  const estaMarcada = (i) =>
    depois.cabecalho[0] === "" && depois.valor(i, 0).toUpperCase() === "TRUE";
  let semMarca = false;
  if (
    plano.marcacao !== null &&
    (propria === null || depois.numero(propria) !== plano.numeroLinha)
  ) {
    semMarca = propria !== null && !estaMarcada(propria);
    const marcadas = depois.indices((i) => i !== propria && estaMarcada(i));
    for (const i of marcadas) {
      const la = correspondente(i);
      if (la === null && !erradas.includes(i) && depois.conteudo(i) !== vazia) {
        continue; // linha editada por alguém: não dá para dizer que foi o fluxo
      }
      if (la !== null && antes.valor(la, 0).toUpperCase() === "TRUE") {
        continue; // já estava assim
      }
      devolver(i, la, 0);
    }
  }

  if (data.length === 0) {
    const conferida =
      propria !== null && aindaReservadas.length === 0 && !semMarca;
    return {
      conferida,
      motivo: conferida ? "" : "a gravação não ficou na linha da reserva",
      restaurar: null,
      registro: null,
      regravar: semMarca,
    };
  }
  const linhas = [...atingidas].sort((a, b) => a - b).join(", ");
  const motivo = `a gravação caiu na linha ${linhas} (a aba mudou no meio); ${
    semAnterior
      ? "não deu para saber os valores anteriores e as células foram esvaziadas: confira no histórico de versões da planilha"
      : "os valores anteriores foram devolvidos"
  }`;
  const registro = [...plano.registro];
  registro[CABECALHO_REGISTRO.indexOf("Linha")] = linhas;
  registro[CABECALHO_REGISTRO.indexOf("Ação")] = "restauração";
  registro[CABECALHO_REGISTRO.indexOf("Observação")] = motivo;
  return {
    conferida: false,
    motivo,
    restaurar: { valueInputOption: "RAW", data },
    registro,
    regravar: true,
  };
}
