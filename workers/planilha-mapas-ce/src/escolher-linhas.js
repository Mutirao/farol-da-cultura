/**
 * Escolha e reserva das linhas da aba `Eventos` que o fluxo do n8n envia a cada
 * leitura da planilha (gatilho de 5 em 5 minutos).
 *
 * Colado inteiro num nó Code do n8n por `scripts/montar-fluxo.ts`: sem
 * `import`, sem relógio (a hora entra por parâmetro, em milissegundos), sem
 * rede, sem `crypto` (o worker do n8n não o libera no nó Code). O mapeamento
 * também entra por parâmetro: `mapear = (entrada) => mapearLinha(entrada,
 * CONFIG)`. Os nomes de topo não podem repetir os das outras fontes coladas no
 * mesmo nó.
 *
 * Regras:
 * - cabeçalhos aparados; coluna exigida ausente ou `modo` diferente de
 *   `publicar`/`rascunho` → nada é enviado e o motivo sai em `erro`;
 * - envia a linha com `Publicar` = `sim` (sem maiúsculas e pontas) cuja
 *   impressão digital difere da guardada em `Controle do envio` e cujo
 *   `Retorno do envio` não indica estado desconhecido (só volta depois que
 *   alguém apagar o retorno);
 * - a impressão é do que IRIA ao Mapa (saída do mapeamento), não das células;
 * - `ID no Mapa` em mais de uma linha da aba → recusadas, menos a linha já
 *   enviada que não mudou e a que sobra depois de recusadas as cópias;
 * - `Controle do envio` com `enviando …` é reserva de um envio em curso: a
 *   linha é pulada; com mais de 15 minutos, sai em `vencidas` (no máximo 5
 *   por leitura);
 * - no máximo `limite` (20) por leitura. O começo da fila roda a cada 5
 *   minutos: linha que falha sempre não prende as outras.
 */

/**
 * @typedef {import("./mapear-linha.js").Resultado} ResultadoMapeado
 * @typedef {{ nome: string, data: string, hora: string, espaco: string }} Identidade
 * @typedef {{ nome: string, idMapa: string }} EspacoEntrada
 * @typedef {{
 *   versao: 1,
 *   modo: "publicar" | "rascunho",
 *   numeroLinha: number,
 *   linha: Record<string, string>,
 *   espacos: EspacoEntrada[],
 * }} EntradaMapa
 * @typedef {(entrada: EntradaMapa) => ResultadoMapeado} Mapear
 * @typedef {{
 *   numeroLinha: number,
 *   identidade: Identidade,
 *   impressao: string,
 *   entrada: EntradaMapa,
 *   mapa: ResultadoMapeado,
 * }} LinhaEscolhida
 * @typedef {LinhaEscolhida & { reserva: string }} LinhaReservada
 * @typedef {{
 *   numeroLinha: number,
 *   identidade: Identidade,
 *   reserva: string,
 *   vencida: true,
 *   falha: string,
 * }} ReservaVencida
 * @typedef {{
 *   modo: unknown,
 *   eventos: unknown[][],
 *   espacos?: unknown[][],
 *   primeiraLinha?: number,
 *   mapear: Mapear,
 * }} AbasLidas
 * @typedef {AbasLidas & { agoraMs: number, limite?: number }} Leitura
 * @typedef {{
 *   erro: string,
 *   faltando: string[],
 *   enviar: LinhaEscolhida[],
 *   adiadas: number[],
 *   bloqueadas: number[],
 *   reservadas: number[],
 *   vencidas: ReservaVencida[],
 * }} Escolha
 * @typedef {{
 *   valueInputOption: "RAW",
 *   data: { range: string, values: (string | number | boolean)[][] }[],
 * }} GravacaoDoControle
 */

const COLUNAS_DA_ESCOLHA = {
  validacao: "Validação",
  nome: "Nome (até 110 caracteres)",
  data: "Data inicial",
  hora: "Hora inicial",
  espaco: "Espaço",
  publicar: "Publicar",
  idNoMapa: "ID no Mapa",
  retorno: "Retorno do envio",
  controle: "Controle do envio",
};
const MARCA_DE_RESERVA = "enviando";
const VALIDADE_DA_RESERVA_MS = 15 * 60 * 1000;
const INTERVALO_DAS_LEITURAS_MS = 5 * 60 * 1000;
const LIMITE_DE_VENCIDAS = 5;

/**
 * @param {unknown} v
 * @returns {string}
 */
function celulaComoTexto(v) {
  return v === null || v === undefined ? "" : String(v);
}

/**
 * Impressão digital do que iria ao Mapa: `v2:<hash>` (cyrb53, 14 dígitos
 * hexadecimais) do JSON canônico (chaves ordenadas) da saída de `mapearLinha`.
 * Inclui a ação, o ID do evento, o ID do espaço, a situação pedida pelo modo e
 * os erros de uma recusa; não inclui coluna que o mapeamento não lê.
 *
 * @param {unknown} mapa saída de `mapearLinha`
 * @returns {string}
 */
export function impressaoDigital(mapa) {
  const canonico = JSON.stringify(mapa, (_chave, valor) =>
    valor && typeof valor === "object" && !Array.isArray(valor)
      ? Object.fromEntries(
          Object.entries(valor).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : valor,
  );
  // cyrb53 (bryc, domínio público): 53 bits sem `crypto`.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < canonico.length; i++) {
    const ch = canonico.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hash = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return `v2:${hash.toString(16).padStart(14, "0")}`;
}

/**
 * Confere modo e colunas e devolve um avaliador de linhas (índice em
 * `eventos`), usado igual na escolha, na reserva e na confirmação.
 * @param {AbasLidas} abas
 */
function abrirEventos(abas) {
  /** @param {unknown} v */
  const normalizar = (v) => celulaComoTexto(v).trim().toLowerCase();
  /**
   * @param {unknown[]} cab
   * @param {string} nome
   */
  const indice = (cab, nome) =>
    cab.findIndex((celula) => celulaComoTexto(celula).trim() === nome);

  const eventos = Array.isArray(abas.eventos) ? abas.eventos : [];
  const cabecalho = Array.isArray(eventos[0]) ? eventos[0] : [];
  const primeiraLinha =
    typeof abas.primeiraLinha === "number" ? abas.primeiraLinha : 1;
  const modo = normalizar(abas.modo);
  let erro = "";
  /** @type {string[]} */
  const faltando = [];
  const ind =
    /** @type {Record<keyof typeof COLUNAS_DA_ESCOLHA, number>} */ ({});
  if (modo !== "publicar" && modo !== "rascunho") {
    erro = `modo "${celulaComoTexto(abas.modo)}" inválido na configuração do fluxo (use publicar ou rascunho); nada foi enviado`;
  } else {
    for (const chave of /** @type {(keyof typeof COLUNAS_DA_ESCOLHA)[]} */ (
      Object.keys(COLUNAS_DA_ESCOLHA)
    )) {
      ind[chave] = indice(cabecalho, COLUNAS_DA_ESCOLHA[chave]);
      if (ind[chave] < 0) faltando.push(COLUNAS_DA_ESCOLHA[chave]);
    }
    if (faltando.length > 0) {
      erro = `colunas ausentes na aba Eventos: ${faltando.join(", ")}; nada foi enviado`;
    }
  }

  /**
   * @param {number} i
   * @param {keyof typeof COLUNAS_DA_ESCOLHA} chave
   */
  const valor = (i, chave) => celulaComoTexto(eventos[i]?.[ind[chave]]).trim();

  /** ID no Mapa → números das linhas da aba que o têm. */
  /** @type {Map<string, number[]>} */
  const linhasPorId = new Map();
  if (erro === "") {
    for (let i = 1; i < eventos.length; i++) {
      const id = valor(i, "idNoMapa");
      if (!/^[1-9]\d*$/.test(id)) continue; // vazio ou inválido: mapearLinha
      linhasPorId.set(id, [...(linhasPorId.get(id) ?? []), primeiraLinha + i]);
    }
  }

  const espacos = Array.isArray(abas.espacos) ? abas.espacos : [];
  const cabEspaco = Array.isArray(espacos[0]) ? espacos[0] : [];
  const colEspNome = indice(cabEspaco, "Nome");
  const colEspId = indice(cabEspaco, "ID no Mapa Cultural");
  /**
   * Linhas da aba `Espaço` com o mesmo `Nome` (sem maiúsculas e pontas).
   * @param {unknown} nomeEspaco
   * @returns {EspacoEntrada[]}
   */
  const espacosDoNome = (nomeEspaco) => {
    const alvo = normalizar(nomeEspaco);
    if (alvo === "" || colEspNome < 0) return [];
    return espacos
      .slice(1)
      .filter((l) => Array.isArray(l) && normalizar(l[colEspNome]) === alvo)
      .map((l) => ({
        nome: celulaComoTexto(l[colEspNome]).trim(),
        idMapa: colEspId < 0 ? "" : celulaComoTexto(l[colEspId]).trim(),
      }));
  };
  /**
   * Coluna A (M5): vazio → `FALSE`; `TRUE`/`FALSE` em maiúsculas; outro valor
   * vai cru, para o `mapearLinha` recusar.
   * @param {unknown} bruto
   */
  const valorPublicado = (bruto) => {
    const t = celulaComoTexto(bruto).trim();
    if (t === "") return "FALSE";
    const m = t.toUpperCase();
    return m === "TRUE" || m === "FALSE" ? m : celulaComoTexto(bruto);
  };

  /** @param {number} i @returns {Identidade} */
  const identidade = (i) => ({
    nome: valor(i, "nome"),
    data: valor(i, "data"),
    hora: valor(i, "hora"),
    espaco: valor(i, "espaco"),
  });

  /**
   * O que a linha enviaria agora.
   * @param {number} i
   * @returns {LinhaEscolhida}
   */
  const avaliar = (i) => {
    const valores = Array.isArray(eventos[i]) ? eventos[i] : [];
    const numeroLinha = primeiraLinha + i;
    /** @type {Record<string, string>} */
    const linha = {};
    cabecalho.forEach((celula, j) => {
      const nome = celulaComoTexto(celula).trim();
      if (j === 0 && nome === "") linha.publicado = valorPublicado(valores[j]);
      else if (nome !== "") linha[nome] = celulaComoTexto(valores[j]);
    });
    /** @type {EntradaMapa} */
    const entrada = {
      versao: 1,
      modo: /** @type {"publicar" | "rascunho"} */ (modo),
      numeroLinha,
      linha,
      espacos: espacosDoNome(linha[COLUNAS_DA_ESCOLHA.espaco]),
    };
    let mapa = abas.mapear(entrada);
    let impressao = impressaoDigital(mapa);
    const id = valor(i, "idNoMapa");
    const repetidas = linhasPorId.get(id) ?? [];
    if (repetidas.length > 1 && valor(i, "controle") !== impressao) {
      const campo = COLUNAS_DA_ESCOLHA.idNoMapa;
      /**
       * @param {string} mensagem
       * @param {ResultadoMapeado["erros"]} outros
       * @returns {ResultadoMapeado}
       */
      const recusa = (mensagem, outros) => ({
        acao: "recusar",
        idEvento: Number(id),
        erros: [{ campo, mensagem }, ...outros],
        evento: null,
        ocorrencia: null,
        busca: null,
      });
      // A impressão não leva os números das linhas: inserir uma linha acima
      // não pode repetir a recusa.
      const resumo = `ID ${id} em ${repetidas.length} linhas`;
      // Cópia já recusada não disputa o ID: se só esta linha sobra, ele é dela.
      const recusada = impressaoDigital(recusa(resumo, []));
      const disputam = repetidas.filter(
        (n) => valor(n - primeiraLinha, "controle") !== recusada,
      );
      if (disputam.length !== 1 || disputam[0] !== numeroLinha) {
        // A impressão gravada é sempre a da recusa por ID, sem os outros erros
        // da linha: assim a cópia recusada deixa de disputar o ID mesmo que
        // tenha outro erro (Status vazio, por exemplo), e a original segue.
        impressao = recusada;
        mapa = recusa(
          `o ID ${id} está nas linhas ${repetidas.slice(0, -1).join(", ")} e ${repetidas.at(-1)}; se copiou a linha, apague ID no Mapa, Retorno e Controle da cópia, desmarque a coluna A (e, se a Validação dela mostrar PUBLICADO, troque a fórmula pela padrão, a que mostra Validado) e corrija os dados dela ou deixe Publicar = não na cópia`,
          mapa.erros,
        );
      }
    }
    return { numeroLinha, identidade: identidade(i), impressao, entrada, mapa };
  };

  return {
    erro,
    faltando,
    total: eventos.length,
    primeiraLinha,
    colunaDoControle: ind.controle,
    identidade,
    avaliar,
    /** @param {number} i */
    controle: (i) => valor(i, "controle"),
    /** @param {number} i */
    pedeEnvio: (i) => valor(i, "publicar").toLowerCase() === "sim",
    /**
     * Retorno que `planejarGravacao` grava em estado desconhecido.
     * @param {number} i
     */
    desconhecido: (i) => {
      const t = valor(i, "retorno").toLowerCase();
      return t.startsWith("falha") && t.includes("estado desconhecido");
    },
  };
}

/**
 * `values:batchUpdate` que grava o mesmo valor em `Controle do envio` nas
 * linhas dadas.
 * @param {string | undefined} aba
 * @param {number} coluna índice base 0
 * @param {number[]} linhas
 * @param {string} valor
 * @returns {GravacaoDoControle}
 */
function gravarControle(aba, coluna, linhas, valor) {
  let letra = "";
  for (let n = coluna + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letra = String.fromCharCode(65 + ((n - 1) % 26)) + letra;
  }
  const nome = (aba || "Eventos").replaceAll("'", "''");
  return {
    valueInputOption: "RAW",
    data: linhas.map((linha) => ({
      range: `'${nome}'!${letra}${linha}`,
      values: [[valor]],
    })),
  };
}

/**
 * A fila com o começo adiantado conforme a hora: um teto inteiro por leitura
 * quando ela passa do teto, senão uma posição.
 * @template T
 * @param {T[]} fila
 * @param {number} teto
 * @param {number} agoraMs
 * @returns {T[]}
 */
function rodarFila(fila, teto, agoraMs) {
  if (fila.length === 0) return [];
  const passo = fila.length > teto ? teto : 1;
  const leitura = Math.floor(agoraMs / INTERVALO_DAS_LEITURAS_MS);
  const inicio = (leitura * passo) % fila.length;
  return [...fila.slice(inicio), ...fila.slice(0, inicio)];
}

/**
 * Quais linhas enviar nesta leitura.
 *
 * Entrada (`Leitura`):
 * - `modo`: `publicar` ou `rascunho` (configuração do fluxo);
 * - `eventos`: valores exibidos da aba `Eventos` (`FORMATTED_VALUE`), com o
 *   cabeçalho como primeira linha;
 * - `espacos`: idem da aba `Espaço` (sem ela o mapeamento recusa a linha);
 * - `primeiraLinha`: número (base 1) da linha de `eventos[0]` (padrão 1);
 * - `mapear`: `(entrada) => mapearLinha(entrada, CONFIG)`;
 * - `agoraMs`: hora da leitura (validade das reservas e rodízio);
 * - `limite`: teto por leitura (padrão 20).
 *
 * Saída (`Escolha`):
 * - `enviar`: `{ numeroLinha, identidade, impressao, entrada, mapa }`; `mapa` é
 *   a saída de `mapearLinha` (ou a recusa por ID repetido) e é ela que segue
 *   para o ramo do Mapa;
 * - `adiadas`: candidatas que passaram do teto;
 * - `bloqueadas`: seriam enviadas, mas o retorno é de estado desconhecido;
 * - `reservadas`: envio em curso (reserva válida);
 * - `vencidas`: uma por reserva com mais de 15 minutos (no máximo 5 por
 *   leitura, com o mesmo rodízio), pronta para
 *   `planejarGravacao({ item: vencida, falha: vencida.falha, … })`, sem passar
 *   pelo Mapa;
 * - `erro`/`faltando`: por que nada foi escolhido.
 *
 * @param {Leitura} leitura
 * @returns {Escolha}
 */
export function escolherLinhas(leitura) {
  const limite = typeof leitura.limite === "number" ? leitura.limite : 20;
  const aba = abrirEventos(leitura);
  /** @type {Escolha} */
  const resultado = {
    erro: aba.erro,
    faltando: aba.faltando,
    enviar: [],
    adiadas: [],
    bloqueadas: [],
    reservadas: [],
    vencidas: [],
  };
  if (aba.erro !== "") return resultado;
  if (!Number.isFinite(leitura.agoraMs)) {
    resultado.erro = "hora da leitura ausente; nada foi enviado";
    return resultado;
  }

  /** @type {LinhaEscolhida[]} */
  const candidatas = [];
  for (let i = 1; i < aba.total; i++) {
    const controle = aba.controle(i);
    if (controle.startsWith(MARCA_DE_RESERVA)) {
      const hora = controle.split(" ").at(-1) ?? "";
      const idade = Math.abs(leitura.agoraMs - Date.parse(hora));
      if (idade <= VALIDADE_DA_RESERVA_MS) {
        resultado.reservadas.push(aba.primeiraLinha + i);
      } else if (!resultado.vencidas.some((v) => v.reserva === controle)) {
        resultado.vencidas.push({
          numeroLinha: aba.primeiraLinha + i,
          identidade: aba.identidade(i),
          reserva: controle,
          vencida: true,
          falha: `a reserva "${controle}" passou de 15 minutos sem resultado; o ID do evento pode estar na aba Envios do Mapa`,
        });
      }
      continue;
    }
    if (!aba.pedeEnvio(i)) continue;
    const item = aba.avaliar(i);
    if (controle === item.impressao) continue;
    if (aba.desconhecido(i)) resultado.bloqueadas.push(item.numeroLinha);
    else candidatas.push(item);
  }

  resultado.vencidas = rodarFila(
    resultado.vencidas,
    LIMITE_DE_VENCIDAS,
    leitura.agoraMs,
  ).slice(0, LIMITE_DE_VENCIDAS);
  const ordem = rodarFila(candidatas, limite, leitura.agoraMs);
  resultado.enviar = ordem.slice(0, limite);
  resultado.adiadas = ordem
    .slice(limite)
    .map((item) => item.numeroLinha)
    .sort((a, b) => a - b);
  return resultado;
}

/**
 * Reserva de uma linha escolhida, antes de qualquer chamada ao Mapa.
 *
 * `eventos` deve ser a leitura mais nova da aba: a linha só é reservada se, na
 * mesma posição, ainda pede envio, com a mesma impressão e sem reserva de
 * outra execução. Senão fica para a leitura seguinte. Da aba bastam o
 * cabeçalho, a linha do item e as colunas `ID no Mapa` e `Controle do envio`.
 *
 * Valor gravado em `Controle do envio`:
 * `enviando <impressão> <id da execução>-<n> <hora UTC ISO 8601>`.
 *
 * @param {AbasLidas & {
 *   item: LinhaEscolhida,
 *   execucao: string,
 *   n: number,
 *   agoraMs: number,
 *   abaEventos?: string,
 * }} p `n` é a posição do item na leitura (único dentro da execução)
 * @returns {{
 *   reservar: boolean,
 *   motivo: string,
 *   reserva: string,
 *   atualizacao: GravacaoDoControle | null,
 * }}
 */
export function planejarReserva(p) {
  /** @param {string} motivo */
  const naoReservar = (motivo) => ({
    reservar: false,
    motivo: `linha ${p.item.numeroLinha} não reservada: ${motivo}; nada foi enviado`,
    reserva: "",
    atualizacao: null,
  });
  const aba = abrirEventos(p);
  if (aba.erro !== "") return naoReservar(aba.erro);
  const i = p.item.numeroLinha - aba.primeiraLinha;
  if (aba.controle(i).startsWith(MARCA_DE_RESERVA)) {
    return naoReservar("já está reservada por outro envio");
  }
  if (
    !aba.pedeEnvio(i) ||
    aba.desconhecido(i) ||
    aba.controle(i) === p.item.impressao ||
    aba.avaliar(i).impressao !== p.item.impressao
  ) {
    return naoReservar("a linha mudou depois da leitura");
  }
  const reserva = `${MARCA_DE_RESERVA} ${p.item.impressao} ${p.execucao}-${p.n} ${new Date(p.agoraMs).toISOString()}`;
  return {
    reservar: true,
    motivo: "",
    reserva,
    atualizacao: gravarControle(
      p.abaEventos,
      aba.colunaDoControle,
      [p.item.numeroLinha],
      reserva,
    ),
  };
}

/**
 * Confere a reserva na aba relida depois de gravá-la. Só confirma com o valor
 * em exatamente uma linha, na mesma posição, que ainda pede envio e tem a
 * mesma impressão. Da aba bastam as mesmas partes de `planejarReserva`.
 *
 * `item` (quando confirma) é o que segue para o Mapa e para
 * `planejarGravacao`: traz a `reserva`. `liberar`
 * (quando não confirma) esvazia o controle das linhas que ficaram com a
 * reserva, para voltarem na leitura seguinte.
 *
 * @param {AbasLidas & {
 *   item: LinhaEscolhida,
 *   reserva: string,
 *   abaEventos?: string,
 * }} p
 * @returns {{
 *   confirmada: boolean,
 *   motivo: string,
 *   item: LinhaReservada | null,
 *   liberar: GravacaoDoControle | null,
 * }}
 */
export function confirmarReserva(p) {
  const aba = abrirEventos(p);
  /** @type {number[]} */
  const linhas = [];
  if (aba.erro === "") {
    for (let i = 1; i < aba.total; i++) {
      if (aba.controle(i) === p.reserva) linhas.push(i);
    }
  }
  const [i] = linhas;
  let motivo = aba.erro;
  if (motivo === "" && i === undefined) {
    motivo = "a reserva não está na aba (gravação recusada ou sobrescrita)";
  } else if (linhas.length > 1) {
    motivo = `a reserva está em ${linhas.length} linhas`;
  } else if (i !== undefined && aba.primeiraLinha + i !== p.item.numeroLinha) {
    motivo = "as linhas da aba mudaram de lugar";
  } else if (i !== undefined && !aba.pedeEnvio(i)) {
    motivo = "Publicar deixou de ser sim";
  } else if (i !== undefined) {
    if (aba.avaliar(i).impressao === p.item.impressao) {
      return {
        confirmada: true,
        motivo: "",
        item: { ...p.item, reserva: p.reserva },
        liberar: null,
      };
    }
    motivo = "a linha mudou depois da leitura";
  }
  return {
    confirmada: false,
    motivo: `reserva da linha ${p.item.numeroLinha} não confirmada: ${motivo}; nada foi enviado`,
    item: null,
    liberar:
      linhas.length === 0
        ? null
        : gravarControle(
            p.abaEventos,
            aba.colunaDoControle,
            linhas.map((l) => aba.primeiraLinha + l),
            "",
          ),
  };
}

/**
 * A leitura pode seguir? Não, se começou mais de 30 s depois do gatilho: na
 * fila atrasada as leituras começam juntas e se sobrepõem.
 *
 * @param {{ gatilho: unknown, agoraMs: number, limiteMs?: number }} p `gatilho`
 *   é o `timestamp` (ISO 8601) da saída do nó de agenda
 * @returns {{ seguir: boolean, atrasoMs: number | null, motivo: string }}
 */
export function conferirAtrasoDoGatilho({
  gatilho,
  agoraMs,
  limiteMs = 30_000,
}) {
  const atrasoMs = agoraMs - Date.parse(celulaComoTexto(gatilho));
  if (!Number.isFinite(atrasoMs)) {
    return {
      seguir: false,
      atrasoMs: null,
      motivo: "hora do gatilho ausente ou inválida; nada foi lido",
    };
  }
  const seguir = atrasoMs <= limiteMs;
  return {
    seguir,
    atrasoMs,
    motivo: seguir
      ? ""
      : `a leitura começou ${Math.round(atrasoMs / 1000)} s depois do gatilho (limite ${limiteMs / 1000} s); nada foi lido`,
  };
}

/**
 * Ainda dá para começar outra linha nesta execução? Não, a partir de 120 s: as
 * que faltam não foram reservadas e ficam para a leitura seguinte.
 *
 * @param {{ inicioMs: number, agoraMs: number, limiteMs?: number }} p
 * @returns {boolean}
 */
export function podeComecarLinha({ inicioMs, agoraMs, limiteMs = 120_000 }) {
  return agoraMs - inicioMs < limiteMs;
}
