/**
 * Mapeamento puro de uma linha da aba `Eventos` para os dados de evento e de
 * ocorrência do Mapa Cultural do Ceará (contrato em `CONTRATO.md`, seção 3).
 *
 * Este arquivo é colado inteiro num nó Code do n8n: sem `import`, sem relógio
 * (`Date`), sem rede. Dado sujo ou ambíguo vira erro por campo; nunca um palpite.
 */

/**
 * @typedef {{ nome: string, idMapa: string }} EspacoEntrada
 * @typedef {{
 *   versao?: number,
 *   modo?: string,
 *   numeroLinha?: number,
 *   linha?: Record<string, unknown>,
 *   espacos?: EspacoEntrada[],
 * }} Entrada
 * @typedef {{
 *   donoId: number,
 *   projetoId: number,
 *   seloId: number,
 *   linguagens: string[],
 *   classificacoes: string[],
 *   duracaoPadraoMin: number,
 * }} Config
 * @typedef {{ campo: string, mensagem: string }} ErroCampo
 * @typedef {{
 *   name: string,
 *   subTitle: string,
 *   shortDescription: string,
 *   classificacaoEtaria: string,
 *   terms: { linguagem: string[], tag: string[] },
 *   status?: number,
 *   ownerId?: number,
 *   projectId?: number,
 * }} EventoMapa
 * @typedef {{
 *   spaceId: number,
 *   startsOn: string,
 *   startsAt: string,
 *   endsAt: string,
 *   duration: number,
 *   frequency: "once" | "weekly",
 *   until: string,
 *   price: string,
 *   description: string,
 *   day?: Record<string, "on">,
 * }} OcorrenciaMapa
 * @typedef {{
 *   acao: "criar" | "atualizar" | "recusar" | "ignorar",
 *   idEvento: number | null,
 *   erros: ErroCampo[],
 *   evento: EventoMapa | null,
 *   ocorrencia: OcorrenciaMapa | null,
 *   busca: { nome: string, data: string, hora: string, espacoId: number } | null,
 * }} Resultado
 */

const MAX_NOME = 110;
const MAX_DESCRICAO = 900;

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

// Índice do Mapas (formulário de ocorrência: day[0] = domingo … day[6] = sábado).
// HIPÓTESE (medir no T1): o Mapa CE grava `day` com 0 = domingo. O importador
// do Mapas (EventImporter) usa 0 = segunda, o que parece um deslocamento dele.
const DIAS_SEMANA = [
  { coluna: "Dom", indice: "0", nome: "domingo" },
  { coluna: "Seg", indice: "1", nome: "segunda-feira" },
  { coluna: "Ter", indice: "2", nome: "terça-feira" },
  { coluna: "Qua", indice: "3", nome: "quarta-feira" },
  { coluna: "Qui", indice: "4", nome: "quinta-feira" },
  { coluna: "Sex", indice: "5", nome: "sexta-feira" },
  { coluna: "Sáb", indice: "6", nome: "sábado" },
];

// Mesmos valores que o importador do Mapas aceita como "dia marcado".
const MARCAS_DE_DIA = ["x", "sim", "1"];

// Hora final menor que a inicial só é virada da meia-noite se terminar até
// 06:00; fora disso é mais provável erro de digitação (ex.: 20:00 → 08:00).
const LIMITE_VIRADA_MIN = 6 * 60;

/**
 * Cabeçalhos da aba Eventos que o mapeamento lê sempre (`publicado` é a coluna
 * A, sem cabeçalho). Chave ausente em `linha` = coluna renomeada ou apagada:
 * recusa, nunca valor padrão. Célula vazia (chave presente) é valor vazio. As
 * colunas de dia só são lidas, e exigidas, na frequência semanal.
 */
const COLUNAS_LIDAS = [
  "publicado",
  "Status",
  "Validação",
  "ID no Mapa",
  "Nome (até 110 caracteres)",
  "Nome do Artista",
  "Descrição curta (até 900 caracteres)",
  "Classificação indicativa",
  "Área",
  "Público",
  "Acesso",
  "Espaço",
  "Data inicial",
  "Data final",
  "Frequencia",
  "Hora inicial",
  "Hora Final",
];

/**
 * Áreas da planilha que não existem como linguagem no Mapa do Ceará e vão
 * como "Outros" (decisão do Lucas, 23/12/2026; a aba Espelho_Mapa já fazia
 * isso com Festival e Saúde). Chave em minúsculas. Só estas: qualquer outra
 * Área fora da taxonomia continua recusada.
 * @type {Record<string, string>}
 */
const AREA_PARA_LINGUAGEM = {
  festival: "Outros",
  saúde: "Outros",
  "economia criativa": "Outros",
};

/**
 * @param {unknown} valor
 * @returns {string}
 */
function texto(valor) {
  if (valor === null || valor === undefined) return "";
  return String(valor).trim();
}

/**
 * @param {string} valor
 * @returns {number}
 */
function tamanho(valor) {
  return Array.from(valor).length;
}

/**
 * @param {number} n
 * @returns {string}
 */
function dois(n) {
  return String(n).padStart(2, "0");
}

/**
 * @param {number} ano
 * @param {number} mes
 * @returns {number}
 */
function diasNoMes(ano, mes) {
  if (mes === 2) {
    const bissexto = (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
    return bissexto ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(mes) ? 30 : 31;
}

/**
 * `dd/mm/aa`, `dd/mm/aaaa` ou `d/m/aaaa` → partes. Ano de dois dígitos = 20aa.
 * Devolve `null` quando o texto não tem esse formato ou a data não existe.
 * @param {string} bruto
 * @returns {{ ano: number, mes: number, dia: number } | null}
 */
function lerData(bruto) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(bruto);
  if (!m) return null;
  const [, d = "", mm = "", a = ""] = m;
  const dia = Number(d);
  const mes = Number(mm);
  const ano = a.length === 2 ? 2000 + Number(a) : Number(a);
  if (ano < 2000 || ano > 2099) return null;
  if (mes < 1 || mes > 12) return null;
  if (dia < 1 || dia > diasNoMes(ano, mes)) return null;
  return { ano, mes, dia };
}

/**
 * @param {{ ano: number, mes: number, dia: number }} d
 * @returns {string}
 */
function isoData(d) {
  return `${String(d.ano).padStart(4, "0")}-${dois(d.mes)}-${dois(d.dia)}`;
}

/**
 * @param {{ ano: number, mes: number, dia: number }} d
 * @returns {string}
 */
function dataPorExtenso(d) {
  return `${dois(d.dia)} de ${MESES[d.mes - 1]} de ${d.ano}`;
}

/**
 * `HH:MM` (ou `H:MM`) → minutos desde 00:00. `null` se não for hora válida.
 * @param {string} bruto
 * @returns {number | null}
 */
function lerHora(bruto) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(bruto);
  if (!m) return null;
  const h = Number(m[1] ?? "");
  const min = Number(m[2] ?? "");
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/**
 * @param {number} minutos
 * @returns {string}
 */
function formatarHora(minutos) {
  const dia = 24 * 60;
  const m = ((minutos % dia) + dia) % dia;
  return `${dois(Math.floor(m / 60))}:${dois(m % 60)}`;
}

/**
 * @param {{ ano: number, mes: number, dia: number }} a
 * @param {{ ano: number, mes: number, dia: number }} b
 * @returns {number} negativo se a < b, 0 se iguais, positivo se a > b
 */
function compararDatas(a, b) {
  return a.ano - b.ano || a.mes - b.mes || a.dia - b.dia;
}

/**
 * @param {Entrada} entrada
 * @param {Config} config
 * @returns {Resultado}
 */
export function mapearLinha(entrada, config) {
  /** @type {ErroCampo[]} */
  const erros = [];
  /** @param {string} campo @param {string} mensagem */
  const erro = (campo, mensagem) => {
    erros.push({ campo, mensagem });
  };

  /** @param {number | null} idEvento @returns {Resultado} */
  const recusar = (idEvento) => ({
    acao: "recusar",
    idEvento,
    erros,
    evento: null,
    ocorrencia: null,
    busca: null,
  });

  const linha = entrada?.linha;
  if (!linha || typeof linha !== "object") {
    erro("linha", "A requisição não trouxe a linha da planilha.");
    return recusar(null);
  }
  /** @param {string} chave */
  const celula = (chave) => texto(linha[chave]);
  /** @param {string} chave */
  const temColuna = (chave) => Object.hasOwn(linha, chave);
  /** @param {string} chave */
  const colunaAusente = (chave) =>
    erro(
      chave,
      `coluna ausente na planilha: o cabeçalho "${chave}" não existe na aba Eventos (renomeado ou apagado?).`,
    );

  // 1. Só `Publicar = sim` segue; qualquer outra coisa não é um pedido.
  if (!temColuna("Publicar")) {
    colunaAusente("Publicar");
    return recusar(null);
  }
  if (celula("Publicar").toLowerCase() !== "sim") {
    return {
      acao: "ignorar",
      idEvento: null,
      erros: [],
      evento: null,
      ocorrencia: null,
      busca: null,
    };
  }

  // 1b. Toda coluna lida precisa existir em `linha`; sem ela, nada de padrão.
  const exigidas = [...COLUNAS_LIDAS];
  if (celula("Frequencia").toLowerCase() === "semanal") {
    exigidas.push(...DIAS_SEMANA.map((d) => d.coluna));
  }
  for (const chave of exigidas) {
    if (!temColuna(chave)) colunaAusente(chave);
  }
  if (erros.length > 0) return recusar(null);

  // 2. Modo do envio.
  const modo = texto(entrada.modo);
  if (modo !== "publicar" && modo !== "rascunho") {
    erro("modo", `Modo "${modo}" desconhecido: use "publicar" ou "rascunho".`);
  }

  // 2b. Só linha validada segue: `Status` = Ok (decisão do Lucas, 23/12/2026).
  // `Validação` é fórmula sobre `Status` e falta em parte das linhas; por isso
  // a regra lê `Status`, a fonte.
  const status = celula("Status");
  if (status.toLowerCase() !== "ok") {
    erro(
      "Status",
      status === ""
        ? "Linha ainda não validada (Status vazio): o envio só sai com Status = Ok."
        : `Linha com Status "${status}": o envio só sai com Status = Ok.`,
    );
  }

  // 3. ID no Mapa e trava de duplicata (coluna A marcada ou `Validação` =
  // PUBLICADO, sem ID: sem atalho). `Validação` é fórmula sobre `Status`; as
  // linhas 2–1132 da planilha real mostram PUBLICADO (1º lote do importador),
  // e 261 delas estão no Mapa com a coluna A desmarcada (medido em 23/12/2026).
  const bruteId = celula("ID no Mapa");
  /** @type {number | null} */
  let idEvento = null;
  if (bruteId !== "") {
    if (/^[1-9]\d{0,14}$/.test(bruteId)) {
      idEvento = Number(bruteId);
    } else {
      erro(
        "ID no Mapa",
        `"${bruteId}" não é um número inteiro: informe só o ID do evento no Mapa.`,
      );
    }
  }
  const publicado = celula("publicado").toUpperCase();
  const validacaoPublicado = celula("Validação").toUpperCase() === "PUBLICADO";
  if (publicado !== "TRUE" && publicado !== "FALSE") {
    erro(
      "publicado",
      `Coluna A com valor "${publicado}": esperado TRUE ou FALSE, sem isso não dá para saber se o evento já foi publicado pelo importador.`,
    );
  } else if (publicado === "TRUE" && bruteId === "") {
    erro(
      "ID no Mapa",
      "Linha já publicada pelo importador (coluna A marcada) e sem ID no Mapa: informe o ID do evento para atualizar. Sem ele o envio criaria um evento duplicado.",
    );
  } else if (validacaoPublicado && bruteId === "") {
    erro(
      "ID no Mapa",
      "Linha já publicada pelo importador (Validação = PUBLICADO) e sem ID no Mapa: se o evento já está no Mapa, informe o ID para atualizar (sem ele o envio criaria um evento duplicado); se é um evento novo copiado de outra linha, troque a fórmula de Validação pela padrão, a que mostra Validado, e envie de novo.",
    );
  }

  // 4. Texto do evento.
  const nome = celula("Nome (até 110 caracteres)");
  if (nome === "") {
    erro("Nome (até 110 caracteres)", "O nome está vazio.");
  } else if (tamanho(nome) > MAX_NOME) {
    erro(
      "Nome (até 110 caracteres)",
      `O nome tem ${tamanho(nome)} caracteres; o limite é ${MAX_NOME}.`,
    );
  }
  const descricao = celula("Descrição curta (até 900 caracteres)");
  if (descricao === "") {
    erro(
      "Descrição curta (até 900 caracteres)",
      "A descrição curta está vazia.",
    );
  } else if (tamanho(descricao) > MAX_DESCRICAO) {
    erro(
      "Descrição curta (até 900 caracteres)",
      `A descrição curta tem ${tamanho(descricao)} caracteres; o limite é ${MAX_DESCRICAO}.`,
    );
  }
  const subtitulo = celula("Nome do Artista");

  // 5. Classificação etária (`livre` → `Livre`; só as que o Mapa aceita).
  const classificacaoBruta = celula("Classificação indicativa");
  const classificacoes = config.classificacoes ?? [];
  const classificacao = classificacoes.find(
    (c) => c.toLowerCase() === classificacaoBruta.toLowerCase(),
  );
  if (classificacao === undefined || classificacaoBruta === "") {
    erro(
      "Classificação indicativa",
      classificacaoBruta === ""
        ? "A classificação indicativa está vazia."
        : `"${classificacaoBruta}" não existe no Mapa. Aceitas: ${classificacoes.join(", ")}.`,
    );
  }

  // 6. Linguagem = Área. A única equivalência é a tabela AREA_PARA_LINGUAGEM
  //    (decisão do Lucas); qualquer outra Área fora da taxonomia é recusada.
  const areaBruta = celula("Área");
  const areaEfetiva = AREA_PARA_LINGUAGEM[areaBruta.toLowerCase()] ?? areaBruta;
  const linguagens = config.linguagens ?? [];
  const linguagem = linguagens.find(
    (l) => l.toLowerCase() === areaEfetiva.toLowerCase(),
  );
  if (linguagem === undefined || areaBruta === "") {
    erro(
      "Área",
      areaBruta === ""
        ? "A área está vazia."
        : `A área "${areaBruta}" não é uma linguagem do Mapa; escolha uma das linguagens aceitas.`,
    );
  }

  // 7. Tags (Público) e preço (Acesso).
  const tags = celula("Público")
    .toLowerCase()
    .split(";")
    .map((t) => t.trim())
    .filter((t) => t !== "");
  const preco = celula("Acesso").toLowerCase();
  if (preco === "") {
    erro(
      "Acesso",
      "O acesso (preço) está vazio e o Mapa exige o preço da ocorrência.",
    );
  }

  // 8. Espaço: um único ID numérico entre as linhas da aba Espaço.
  const nomeEspaco = celula("Espaço");
  const espacos = Array.isArray(entrada.espacos) ? entrada.espacos : [];
  /** @type {number | null} */
  let espacoId = null;
  if (nomeEspaco === "") {
    erro("Espaço", "O espaço está vazio.");
  } else if (espacos.length === 0) {
    erro(
      "Espaço",
      `O espaço "${nomeEspaco}" não tem linha na aba Espaço; cadastre-o lá com o ID no Mapa.`,
    );
  } else {
    const brutos = espacos.map((e) => texto(e?.idMapa));
    const validos = brutos.filter((id) => /^[1-9]\d*$/.test(id));
    const ids = [...new Set(validos)];
    if (ids.length === 0) {
      erro(
        "Espaço",
        `O espaço "${nomeEspaco}" está na aba Espaço, mas sem ID no Mapa Cultural.`,
      );
    } else if (validos.length < brutos.length) {
      // Linha de mesmo nome sem ID válido pode ser outro espaço ainda não
      // cadastrado: usar o ID da outra linha seria um palpite.
      erro(
        "Espaço",
        `O nome "${nomeEspaco}" aparece na aba Espaço em ${brutos.length} linhas e alguma está sem ID no Mapa Cultural válido; preencha o ID ou apague a linha repetida.`,
      );
    } else if (ids.length > 1) {
      erro(
        "Espaço",
        `O nome "${nomeEspaco}" aparece na aba Espaço com IDs diferentes (${ids.join(", ")}); deixe um só.`,
      );
    } else {
      espacoId = Number(ids[0]);
    }
  }

  // 9. Datas.
  const dataInicialBruta = celula("Data inicial");
  const dataInicial = lerData(dataInicialBruta);
  if (dataInicial === null) {
    erro(
      "Data inicial",
      dataInicialBruta === ""
        ? "A data inicial está vazia."
        : `"${dataInicialBruta}" não é uma data válida; use dd/mm/aaaa.`,
    );
  }
  const dataFinalBruta = celula("Data final");
  /** @type {{ ano: number, mes: number, dia: number } | null} */
  let dataFinal = null;
  if (dataFinalBruta === "") {
    dataFinal = dataInicial;
  } else if (lerHora(dataFinalBruta) !== null) {
    erro(
      "Data final",
      `"${dataFinalBruta}" é uma hora, não uma data: coloque a hora na coluna Hora Final.`,
    );
  } else {
    dataFinal = lerData(dataFinalBruta);
    if (dataFinal === null) {
      erro(
        "Data final",
        `"${dataFinalBruta}" não é uma data válida; use dd/mm/aaaa.`,
      );
    }
  }
  if (
    dataInicial !== null &&
    dataFinal !== null &&
    compararDatas(dataFinal, dataInicial) < 0
  ) {
    erro("Data final", "A data final é anterior à data inicial.");
  }

  // 10. Frequência e dias.
  const frequenciaBruta = celula("Frequencia").toLowerCase();
  /** @type {"once" | "weekly" | null} */
  let frequencia = null;
  /** @type {Record<string, "on">} */
  const dias = {};
  /** @type {string[]} */
  const nomesDias = [];
  if (frequenciaBruta === "uma vez") {
    frequencia = "once";
    if (
      dataInicial !== null &&
      dataFinal !== null &&
      compararDatas(dataFinal, dataInicial) > 0
    ) {
      erro(
        "Data final",
        'Frequência "uma vez" com data final diferente da inicial: deixe a data final vazia ou use "semanal".',
      );
    }
  } else if (frequenciaBruta === "semanal") {
    frequencia = "weekly";
    let preenchidos = 0;
    for (const dia of DIAS_SEMANA) {
      const marca = celula(dia.coluna).toLowerCase();
      if (marca === "") continue;
      preenchidos += 1;
      if (MARCAS_DE_DIA.includes(marca)) {
        dias[dia.indice] = "on";
        nomesDias.push(dia.nome);
      } else {
        erro(
          dia.coluna,
          `"${celula(dia.coluna)}" na coluna ${dia.coluna}: marque o dia com "x" ou deixe vazio.`,
        );
      }
    }
    if (preenchidos === 0) {
      erro(
        "Frequencia",
        "Frequência semanal exige ao menos um dia da semana marcado com x.",
      );
    }
    if (dataFinalBruta === "") {
      erro("Data final", "Frequência semanal exige a data final.");
    }
  } else {
    erro(
      "Frequencia",
      frequenciaBruta === ""
        ? 'A frequência está vazia: use "uma vez" ou "semanal".'
        : `Frequência "${celula("Frequencia")}" não suportada: use "uma vez" ou "semanal".`,
    );
  }

  // 11. Horas.
  const horaInicialBruta = celula("Hora inicial");
  const inicio = lerHora(horaInicialBruta);
  if (inicio === null) {
    erro(
      "Hora inicial",
      horaInicialBruta === ""
        ? "A hora inicial está vazia."
        : `"${horaInicialBruta}" não é uma hora no formato HH:MM.`,
    );
  }
  const horaFinalBruta = celula("Hora Final");
  /** @type {number | null} */
  let duracao = null;
  /** @type {number | null} */
  let fim = null;
  if (horaFinalBruta !== "") {
    fim = lerHora(horaFinalBruta);
    if (fim === null) {
      erro(
        "Hora Final",
        `"${horaFinalBruta}" não é uma hora no formato HH:MM.`,
      );
    } else if (inicio !== null) {
      if (fim === inicio) {
        erro("Hora Final", "A hora final é igual à inicial.");
      } else if (fim < inicio && fim > LIMITE_VIRADA_MIN) {
        erro(
          "Hora Final",
          `A hora final (${formatarHora(fim)}) é anterior à inicial (${formatarHora(inicio)}); só se aceita passar da meia-noite até 06:00. Confira a hora.`,
        );
      } else {
        // HIPÓTESE (medir no T1): hora final menor que a inicial (até 06:00) =
        // termina após a meia-noite; o Mapa deriva `endsAt` de `duration`.
        duracao = (fim - inicio + 24 * 60) % (24 * 60);
      }
    }
  } else if (inicio !== null) {
    const padrao = config.duracaoPadraoMin;
    if (!Number.isInteger(padrao) || padrao <= 0 || padrao >= 24 * 60) {
      erro(
        "Hora Final",
        "Sem hora final e a duração padrão da configuração não é um número de minutos válido.",
      );
    } else {
      duracao = padrao;
      fim = inicio + padrao;
    }
  }

  if (erros.length > 0) return recusar(idEvento);

  // Sem erros: todos os valores abaixo existem.
  const ini = /** @type {number} */ (inicio);
  const dtIni = /** @type {{ ano: number, mes: number, dia: number }} */ (
    dataInicial
  );
  const dtFim = /** @type {{ ano: number, mes: number, dia: number }} */ (
    dataFinal
  );
  const horaInicial = formatarHora(ini);
  const horaFinal = formatarHora(/** @type {number} */ (fim));
  const quando = `às ${horaInicial}`;
  // HIPÓTESE (medir no T1): `description` legível. O formato de "uma vez" imita
  // os eventos do Farol já publicados; o de "semanal" é inventado só para não
  // ficar vazio (o Mapa exige o campo).
  const descricaoHorario =
    frequencia === "weekly"
      ? `Toda ${nomesDias.length > 1 ? `${nomesDias.slice(0, -1).join(", ")} e ${nomesDias[nomesDias.length - 1]}` : nomesDias[0]} ${quando}, de ${dataPorExtenso(dtIni)} a ${dataPorExtenso(dtFim)}`
      : `Dia ${dataPorExtenso(dtIni)} ${quando}`;

  /** @type {OcorrenciaMapa} */
  const ocorrencia = {
    spaceId: /** @type {number} */ (espacoId),
    startsOn: isoData(dtIni),
    startsAt: horaInicial,
    endsAt: horaFinal,
    duration: /** @type {number} */ (duracao),
    frequency: /** @type {"once" | "weekly"} */ (frequencia),
    until: isoData(dtFim),
    price: preco,
    description: descricaoHorario,
  };
  if (frequencia === "weekly") ocorrencia.day = dias;

  const criar = idEvento === null;
  /** @type {EventoMapa} */
  const evento = {
    name: nome,
    subTitle: subtitulo,
    shortDescription: descricao,
    classificacaoEtaria: /** @type {string} */ (classificacao),
    terms: { linguagem: [/** @type {string} */ (linguagem)], tag: tags },
  };
  // Criar: rascunho (passo 1 de 3; o fluxo publica depois da ocorrência).
  // Atualizar: modo publicar = 1; modo rascunho vai sem `status`, para não
  // despublicar um evento que já está público.
  if (criar) evento.status = 0;
  else if (modo === "publicar") evento.status = 1;
  // Dono e projeto só na criação: o PATCH não reatribui o evento.
  if (criar) {
    evento.ownerId = config.donoId;
    evento.projectId = config.projetoId;
  }

  return {
    acao: criar ? "criar" : "atualizar",
    idEvento,
    erros: [],
    evento,
    ocorrencia,
    busca: criar
      ? {
          nome,
          data: isoData(dtIni),
          hora: horaInicial,
          espacoId: /** @type {number} */ (espacoId),
        }
      : null,
  };
}
