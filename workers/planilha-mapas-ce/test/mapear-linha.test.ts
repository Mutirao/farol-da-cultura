import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapearLinha } from "../src/mapear-linha.js";

// ---------------------------------------------------------------------------
// Fixtures e utilitários
// ---------------------------------------------------------------------------

const lerFixture = (caminho: string): string =>
  readFileSync(new URL(`./fixtures/${caminho}`, import.meta.url), "utf8");

/** CSV mínimo (aspas duplas, vírgula, CRLF ou LF). */
function lerCsv(conteudo: string): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = "";
  let aspas = false;
  for (let i = 0; i < conteudo.length; i++) {
    const c = conteudo.charAt(i);
    if (aspas) {
      if (c === '"' && conteudo.charAt(i + 1) === '"') {
        campo += '"';
        i++;
      } else if (c === '"') {
        aspas = false;
      } else {
        campo += c;
      }
    } else if (c === '"') {
      aspas = true;
    } else if (c === ",") {
      linha.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && conteudo.charAt(i + 1) === "\n") i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else {
      campo += c;
    }
  }
  if (campo !== "" || linha.length > 0) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas;
}

type Registro = Record<string, string>;

function lerTabela(caminho: string): Registro[] {
  const [cabecalho = [], ...corpo] = lerCsv(lerFixture(caminho));
  return corpo.map((r) =>
    Object.fromEntries(cabecalho.map((h, i) => [h, r[i] ?? ""])),
  );
}

const CONFIG = {
  donoId: 171686,
  projetoId: 7203,
  seloId: 34,
  linguagens: JSON.parse(lerFixture("ce/linguagens.json")) as string[],
  classificacoes: [
    "Livre",
    "10 anos",
    "12 anos",
    "14 anos",
    "16 anos",
    "18 anos",
  ],
  duracaoPadraoMin: 90,
};

type Linha = Record<string, string>;

/** Linha válida, sem ID, não publicada pelo importador, `Publicar = sim`. */
function linhaBase(sobrepor: Linha = {}): Linha {
  return {
    publicado: "FALSE",
    Validação: "Validado",
    Status: "Ok",
    "Nome (até 110 caracteres)": "Pré-carnaval das luzes",
    "Nome do Artista": "Icaro Eloi + Cleytinho",
    "Descrição curta (até 900 caracteres)":
      "A contagem regressiva para o Carnaval.",
    Frequencia: "uma vez",
    "Data inicial": "30/01/26",
    "Data final": "",
    Seg: "",
    Ter: "",
    Qua: "",
    Qui: "",
    Sex: "",
    Sáb: "",
    Dom: "",
    "Hora inicial": "19:00",
    "Hora Final": "",
    Espaço: "The Lights",
    Área: "Música",
    "Classificação indicativa": "18 anos",
    Público: "Adulto",
    Acesso: "Pago",
    Publicar: "sim",
    "ID no Mapa": "",
    "Retorno do envio": "",
    ...sobrepor,
  };
}

const ESPACO_PADRAO = [{ nome: "The Lights", idMapa: "8220" }];

function mapear(
  sobrepor: Linha = {},
  opcoes: {
    espacos?: { nome: string; idMapa: string }[];
    modo?: string;
    config?: typeof CONFIG;
  } = {},
) {
  return mapearLinha(
    {
      versao: 1,
      modo: opcoes.modo ?? "publicar",
      numeroLinha: 10,
      linha: linhaBase(sobrepor),
      espacos: opcoes.espacos ?? ESPACO_PADRAO,
    },
    opcoes.config ?? CONFIG,
  );
}

function camposComErro(r: ReturnType<typeof mapear>): string[] {
  return r.erros.map((e) => e.campo);
}

/** Afirma que a linha foi recusada, sem dados de envio, com erro nos campos dados. */
function esperarRecusa(r: ReturnType<typeof mapear>, ...campos: string[]) {
  expect(r.acao).toBe("recusar");
  expect(r.evento).toBeNull();
  expect(r.ocorrencia).toBeNull();
  expect(r.busca).toBeNull();
  for (const campo of campos) expect(camposComErro(r)).toContain(campo);
  for (const e of r.erros) {
    expect(e.campo).not.toBe("");
    expect(e.mensagem).not.toBe("");
  }
}

// ---------------------------------------------------------------------------
// Uma regra por caso
// ---------------------------------------------------------------------------

describe("mapearLinha — ação", () => {
  it("Publicar diferente de sim → ignorar, sem dados de envio", () => {
    for (const valor of ["", "não", "nao", "rascunho", "simm"]) {
      const r = mapear({ Publicar: valor });
      expect(r.acao).toBe("ignorar");
      expect(r.evento).toBeNull();
      expect(r.ocorrencia).toBeNull();
      expect(r.busca).toBeNull();
      expect(r.erros).toEqual([]);
    }
  });

  it("Publicar = sim sem diferenciar maiúsculas e espaços → segue", () => {
    for (const valor of ["sim", "SIM", " Sim ", "sim\n"]) {
      expect(mapear({ Publicar: valor }).acao).toBe("criar");
    }
  });

  it("sem ID no Mapa → criar, com busca por nome + data + hora + espaço", () => {
    const r = mapear();
    expect(r.acao).toBe("criar");
    expect(r.idEvento).toBeNull();
    expect(r.erros).toEqual([]);
    expect(r.busca).toEqual({
      nome: "Pré-carnaval das luzes",
      data: "2026-01-30",
      hora: "19:00",
      espacoId: 8220,
    });
    expect(r.evento?.ownerId).toBe(171686);
    expect(r.evento?.projectId).toBe(7203);
    expect(r.evento?.status).toBe(0);
  });

  it("com ID no Mapa inteiro → atualizar, sem busca e sem reatribuir dono/projeto", () => {
    const r = mapear({ "ID no Mapa": " 22791 " });
    expect(r.acao).toBe("atualizar");
    expect(r.idEvento).toBe(22791);
    expect(r.busca).toBeNull();
    expect(r.ocorrencia).not.toBeNull();
    expect(r.evento).not.toBeNull();
    expect(r.evento).not.toHaveProperty("ownerId");
    expect(r.evento).not.toHaveProperty("projectId");
    expect(r.evento?.status).toBe(1);
  });

  it("M2: sessões do mesmo nome, data e espaço em horas diferentes têm busca diferente (hora = startsAt)", () => {
    const tarde = mapear({ "Hora inicial": "15:00" });
    const noite = mapear({ "Hora inicial": "19:00" });
    expect(tarde.busca?.hora).toBe("15:00");
    expect(noite.busca?.hora).toBe("19:00");
    expect(tarde.busca?.hora).toBe(tarde.ocorrencia?.startsAt);
    expect(mapear({ "Hora inicial": "9:05" }).busca?.hora).toBe("09:05");
  });

  it("M7: atualizar em modo rascunho → evento sem status (não despublica)", () => {
    const r = mapear({ "ID no Mapa": "22791" }, { modo: "rascunho" });
    expect(r.acao).toBe("atualizar");
    expect(r.evento).not.toBeNull();
    expect(r.evento).not.toHaveProperty("status");
  });

  it("M7: criar continua com status 0 nos dois modos; atualizar em publicar com 1", () => {
    for (const modo of ["publicar", "rascunho"]) {
      expect(mapear({}, { modo }).evento?.status).toBe(0);
    }
    expect(
      mapear({ "ID no Mapa": "22791" }, { modo: "publicar" }).evento?.status,
    ).toBe(1);
  });

  it("modo desconhecido → recusa no campo modo", () => {
    esperarRecusa(mapear({}, { modo: "tudo" }), "modo");
  });

  it("ID no Mapa que não é inteiro → erro no campo", () => {
    for (const id of ["abc", "12.5", "-3", "0", "22791a", "1e3", "#22791"]) {
      const r = mapear({ "ID no Mapa": id });
      esperarRecusa(r, "ID no Mapa");
      expect(r.idEvento).toBeNull();
    }
  });
});

describe("mapearLinha — trava de duplicata (coluna A ou Validação = PUBLICADO)", () => {
  it("coluna A marcada e sem ID → recusa pedindo o ID", () => {
    const r = mapear({ publicado: "TRUE" });
    esperarRecusa(r, "ID no Mapa");
    expect(r.erros[0]?.mensagem).toMatch(/ID/);
    expect(r.erros[0]?.mensagem).toMatch(/duplicad/);
  });

  it("a trava vale mesmo com a linha perfeita, em qualquer modo, e com ID só de espaços", () => {
    for (const modo of ["publicar", "rascunho"]) {
      esperarRecusa(mapear({ publicado: "true" }, { modo }), "ID no Mapa");
    }
    esperarRecusa(
      mapear({ publicado: "TRUE", "ID no Mapa": "   " }),
      "ID no Mapa",
    );
  });

  it("coluna A marcada com ID → atualizar", () => {
    const r = mapear({ publicado: "TRUE", "ID no Mapa": "22791" });
    expect(r.acao).toBe("atualizar");
    expect(r.idEvento).toBe(22791);
  });

  it("Validação = PUBLICADO e sem ID, com a coluna A desmarcada → recusa pedindo o ID, nos dois modos", () => {
    for (const modo of ["publicar", "rascunho"]) {
      for (const Validação of ["PUBLICADO", " publicado "]) {
        const r = mapear({ publicado: "FALSE", Validação }, { modo });
        esperarRecusa(r, "ID no Mapa");
        expect(r.erros).toHaveLength(1);
        expect(r.erros[0]?.mensagem).toMatch(
          /^Linha já publicada pelo importador \(Validação = PUBLICADO\) e sem ID no Mapa: .*duplicado/,
        );
        // Cópia de linha do 1º lote para um evento novo leva o texto PUBLICADO: a
        // mensagem diz como sair disso, sem mandar inventar um ID.
        expect(r.erros[0]?.mensagem).toMatch(
          /evento novo copiado de outra linha, troque a fórmula de Validação pela padrão/,
        );
      }
    }
    esperarRecusa(
      mapear({ Validação: "PUBLICADO", "ID no Mapa": "   " }),
      "ID no Mapa",
    );
  });

  it("coluna A marcada e Validação = PUBLICADO, sem ID → um erro só", () => {
    const r = mapear({ publicado: "TRUE", Validação: "PUBLICADO" });
    esperarRecusa(r, "ID no Mapa");
    expect(r.erros).toHaveLength(1);
  });

  it("Validação = PUBLICADO com ID → atualizar, com a coluna A marcada ou não", () => {
    for (const publicado of ["TRUE", "FALSE"]) {
      const r = mapear({
        publicado,
        Validação: "PUBLICADO",
        "ID no Mapa": "22791",
      });
      expect(r.acao).toBe("atualizar");
      expect(r.idEvento).toBe(22791);
      expect(r.erros).toEqual([]);
    }
  });

  it("outro valor em Validação não aciona a trava", () => {
    for (const Validação of ["Validado", "Sem status", ""]) {
      expect(mapear({ Validação }).acao).toBe("criar");
    }
  });

  it("coluna A ausente, vazia ou com valor estranho → recusa (sem presumir 'não publicado')", () => {
    for (const valor of ["", "sim", "1", "x"]) {
      esperarRecusa(mapear({ publicado: valor }), "publicado");
    }
    const entrada = {
      versao: 1,
      modo: "publicar",
      numeroLinha: 3,
      linha: Object.fromEntries(
        Object.entries(linhaBase()).filter(([k]) => k !== "publicado"),
      ),
      espacos: ESPACO_PADRAO,
    };
    esperarRecusa(mapearLinha(entrada, CONFIG), "publicado");
  });

  it("a trava não é contornada por Publicar: sem sim a linha é só ignorada", () => {
    const r = mapear({ publicado: "TRUE", Publicar: "" });
    expect(r.acao).toBe("ignorar");
  });
});

describe("mapearLinha — só linha validada (Status = Ok)", () => {
  const VAZIO =
    "Linha ainda não validada (Status vazio): o envio só sai com Status = Ok.";

  for (const modo of ["publicar", "rascunho"]) {
    for (const id of ["", "22791"]) {
      const caso = `modo ${modo}, ${id === "" ? "sem ID" : "com ID"}`;

      it(`Status vazio → recusa só no campo Status (${caso})`, () => {
        for (const Status of ["", "   "]) {
          const r = mapear({ Status, "ID no Mapa": id }, { modo });
          esperarRecusa(r);
          expect(r.erros).toEqual([{ campo: "Status", mensagem: VAZIO }]);
          expect(r.idEvento).toBe(id === "" ? null : 22791);
        }
      });

      it(`Cancelado, Atualizado ou outro valor → recusa com o valor na mensagem (${caso})`, () => {
        for (const Status of ["Cancelado", "Atualizado", "Okay"]) {
          const r = mapear(
            { Status: ` ${Status} `, "ID no Mapa": id },
            { modo },
          );
          esperarRecusa(r);
          expect(r.erros).toEqual([
            {
              campo: "Status",
              mensagem: `Linha com Status "${Status}": o envio só sai com Status = Ok.`,
            },
          ]);
        }
      });

      it(`Ok sem diferenciar maiúsculas e pontas → segue (${caso})`, () => {
        for (const Status of ["Ok", " ok ", "OK"]) {
          const r = mapear({ Status, "ID no Mapa": id }, { modo });
          expect(r.erros).toEqual([]);
          expect(r.acao).toBe(id === "" ? "criar" : "atualizar");
        }
      });
    }
  }

  it("a regra lê Status, não Validação: Validado com Status vazio é recusada; Validação vazia com Status Ok segue", () => {
    esperarRecusa(mapear({ Status: "", Validação: "Validado" }), "Status");
    expect(mapear({ Status: "Ok", Validação: "" }).acao).toBe("criar");
  });

  it("coluna Status ausente → recusa por coluna ausente, nos dois modos", () => {
    for (const modo of ["publicar", "rascunho"]) {
      const { Status: _, ...linha } = linhaBase();
      const r = mapearLinha(
        { versao: 1, modo, numeroLinha: 4, linha, espacos: ESPACO_PADRAO },
        CONFIG,
      );
      esperarRecusa(r, "Status");
      expect(r.erros).toHaveLength(1);
      expect(r.erros[0]?.mensagem).toMatch(/^coluna ausente na planilha/);
    }
  });

  it("sem sim, a linha não validada é só ignorada", () => {
    expect(mapear({ Status: "", Publicar: "" }).acao).toBe("ignorar");
  });
});

/** Entrada com a linha base sem as chaves dadas (coluna renomeada ou apagada). */
function semColunas(chaves: string[], sobrepor: Linha = {}) {
  const linha = Object.fromEntries(
    Object.entries(linhaBase(sobrepor)).filter(([k]) => !chaves.includes(k)),
  );
  return mapearLinha(
    {
      versao: 1,
      modo: "publicar",
      numeroLinha: 4,
      linha,
      espacos: ESPACO_PADRAO,
    },
    CONFIG,
  );
}

describe("mapearLinha — coluna ausente (M6)", () => {
  const LIDAS = [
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

  it("cada coluna lida, se ausente, recusa com campo = cabeçalho e 'coluna ausente na planilha'", () => {
    for (const chave of LIDAS) {
      const r = semColunas([chave]);
      esperarRecusa(r, chave);
      expect(r.erros).toHaveLength(1);
      expect(r.erros[0]?.mensagem).toMatch(/^coluna ausente na planilha/);
    }
  });

  it("cabeçalho renomeado (Hora Final → Hora final) recusa em vez de virar +90 min", () => {
    const r = semColunas(["Hora Final"], {
      "Hora inicial": "19:00",
    });
    esperarRecusa(r, "Hora Final");
    const renomeada = mapearLinha(
      {
        versao: 1,
        modo: "publicar",
        numeroLinha: 4,
        linha: {
          ...Object.fromEntries(
            Object.entries(linhaBase()).filter(([k]) => k !== "Hora Final"),
          ),
          "Hora final": "23:00",
        },
        espacos: ESPACO_PADRAO,
      },
      CONFIG,
    );
    esperarRecusa(renomeada, "Hora Final");
  });

  it("chave presente e vazia continua sendo valor vazio (Hora Final, Público, Nome do Artista)", () => {
    const r = mapear({ "Hora Final": "", Público: "", "Nome do Artista": "" });
    expect(r.acao).toBe("criar");
    expect(r.ocorrencia?.duration).toBe(90);
    expect(r.evento?.terms.tag).toEqual([]);
    expect(r.evento?.subTitle).toBe("");
  });

  it("lista todas as colunas ausentes de uma vez", () => {
    const r = semColunas(["Público", "Nome do Artista"]);
    esperarRecusa(r, "Público", "Nome do Artista");
    expect(r.erros).toHaveLength(2);
  });

  it("coluna Publicar ausente → recusa (não ignora em silêncio)", () => {
    const r = semColunas(["Publicar"]);
    esperarRecusa(r, "Publicar");
    expect(r.erros[0]?.mensagem).toMatch(/^coluna ausente na planilha/);
  });

  it("colunas de dia só são exigidas na frequência semanal", () => {
    const dias = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
    expect(semColunas(dias).acao).toBe("criar");
    const r = semColunas(["Sáb"], {
      Frequencia: "semanal",
      "Data final": "30/09/26",
      Qua: "x",
    });
    esperarRecusa(r, "Sáb");
    expect(r.erros[0]?.mensagem).toMatch(/^coluna ausente na planilha/);
  });
});

describe("mapearLinha — textos", () => {
  it("nome, subtítulo e descrição curta vêm de Nome, Nome do Artista e Descrição curta", () => {
    const r = mapear({
      "Nome (até 110 caracteres)": "  Show X ",
      "Nome do Artista": " Fulano ",
      "Descrição curta (até 900 caracteres)": " Texto. ",
    });
    expect(r.evento?.name).toBe("Show X");
    expect(r.evento?.subTitle).toBe("Fulano");
    expect(r.evento?.shortDescription).toBe("Texto.");
  });

  it("nome vazio e descrição vazia → erro nos dois campos", () => {
    esperarRecusa(
      mapear({
        "Nome (até 110 caracteres)": "  ",
        "Descrição curta (até 900 caracteres)": "",
      }),
      "Nome (até 110 caracteres)",
      "Descrição curta (até 900 caracteres)",
    );
  });

  it("nome com 110 caracteres passa; com 111 → erro", () => {
    expect(mapear({ "Nome (até 110 caracteres)": "a".repeat(110) }).acao).toBe(
      "criar",
    );
    esperarRecusa(
      mapear({ "Nome (até 110 caracteres)": "a".repeat(111) }),
      "Nome (até 110 caracteres)",
    );
  });

  it("descrição com 900 caracteres passa; com 901 → erro", () => {
    const campo = "Descrição curta (até 900 caracteres)";
    expect(mapear({ [campo]: "a".repeat(900) }).acao).toBe("criar");
    esperarRecusa(mapear({ [campo]: "a".repeat(901) }), campo);
  });

  it("subtítulo vazio vira texto vazio (limpa o valor antigo na atualização)", () => {
    expect(mapear({ "Nome do Artista": "" }).evento?.subTitle).toBe("");
  });
});

describe("mapearLinha — classificação, linguagem, tags e preço", () => {
  it("livre → Livre; as outras classificações do Mapa passam", () => {
    expect(
      mapear({ "Classificação indicativa": "livre" }).evento
        ?.classificacaoEtaria,
    ).toBe("Livre");
    expect(
      mapear({ "Classificação indicativa": " LIVRE " }).evento
        ?.classificacaoEtaria,
    ).toBe("Livre");
    for (const c of ["10 anos", "12 anos", "14 anos", "16 anos", "18 anos"]) {
      expect(
        mapear({ "Classificação indicativa": c }).evento?.classificacaoEtaria,
      ).toBe(c);
    }
  });

  it("classificação fora da lista (19 anos) ou vazia → erro", () => {
    esperarRecusa(
      mapear({ "Classificação indicativa": "19 anos" }),
      "Classificação indicativa",
    );
    esperarRecusa(
      mapear({ "Classificação indicativa": "" }),
      "Classificação indicativa",
    );
  });

  it("linguagem = Área quando existe na taxonomia", () => {
    expect(
      mapear({ Área: "Gastronomia e Cultura Alimentar" }).evento?.terms
        .linguagem,
    ).toEqual(["Gastronomia e Cultura Alimentar"]);
  });

  it("Festival, Saúde e Economia Criativa → Outros (decisão de 23/12/2026), sem diferenciar maiúsculas", () => {
    for (const area of [
      "Festival",
      "Saúde",
      "Economia Criativa",
      "FESTIVAL",
      " saúde ",
      "economia criativa",
    ]) {
      const r = mapear({ Área: area });
      expect(r.erros).toEqual([]);
      expect(r.evento?.terms.linguagem).toEqual(["Outros"]);
    }
  });

  it("Área fora da taxonomia e fora da tabela de equivalência (Cultura Popular e Tradicional, Carnaval) ou vazia → erro", () => {
    for (const area of ["Cultura Popular e Tradicional", "Carnaval", ""]) {
      esperarRecusa(mapear({ Área: area }), "Área");
    }
  });

  it("tags = Público em minúsculas, separado por ;", () => {
    expect(mapear({ Público: "Adolescente;Adulto" }).evento?.terms.tag).toEqual(
      ["adolescente", "adulto"],
    );
    expect(mapear({ Público: " Todas as idades " }).evento?.terms.tag).toEqual([
      "todas as idades",
    ]);
    expect(mapear({ Público: "" }).evento?.terms.tag).toEqual([]);
  });

  it("preço = Acesso em minúsculas na ocorrência; vazio → erro", () => {
    expect(mapear({ Acesso: "Gratuito" }).ocorrencia?.price).toBe("gratuito");
    expect(
      mapear({ Acesso: "Restrito ao público atendido pelo local" }).ocorrencia
        ?.price,
    ).toBe("restrito ao público atendido pelo local");
    esperarRecusa(mapear({ Acesso: "" }), "Acesso");
  });

  it("dono e projeto vêm da configuração, não da linha", () => {
    const r = mapear(
      { Projeto: "999", Organizador: "888" },
      { config: { ...CONFIG, donoId: 1, projetoId: 2 } },
    );
    expect(r.evento?.ownerId).toBe(1);
    expect(r.evento?.projectId).toBe(2);
  });
});

describe("mapearLinha — espaço", () => {
  it("um único ID numérico → spaceId; repetição do mesmo ID não é ambiguidade", () => {
    expect(
      mapear({}, { espacos: [{ nome: "The Lights", idMapa: " 8151 " }] })
        .ocorrencia?.spaceId,
    ).toBe(8151);
    const r = mapear(
      {},
      {
        espacos: [
          { nome: "The Lights", idMapa: "8151" },
          { nome: "the lights ", idMapa: "8151" },
        ],
      },
    );
    expect(r.ocorrencia?.spaceId).toBe(8151);
  });

  it("nenhuma linha na aba Espaço → erro dizendo isso", () => {
    const r = mapear({}, { espacos: [] });
    esperarRecusa(r, "Espaço");
    expect(r.erros[0]?.mensagem).toMatch(/não tem linha na aba Espaço/);
  });

  it("linha na aba Espaço sem ID → erro dizendo isso", () => {
    for (const idMapa of ["", "  ", "abc"]) {
      const r = mapear({}, { espacos: [{ nome: "The Lights", idMapa }] });
      esperarRecusa(r, "Espaço");
      expect(r.erros[0]?.mensagem).toMatch(/sem ID/);
    }
  });

  it("mais de um ID distinto → erro dizendo quais", () => {
    const r = mapear(
      {},
      {
        espacos: [
          { nome: "The Lights", idMapa: "4557" },
          { nome: "The Lights", idMapa: "8170" },
        ],
      },
    );
    esperarRecusa(r, "Espaço");
    expect(r.erros[0]?.mensagem).toMatch(/IDs diferentes/);
    expect(r.erros[0]?.mensagem).toMatch(/4557/);
    expect(r.erros[0]?.mensagem).toMatch(/8170/);
  });

  it("espaço vazio na linha → erro", () => {
    esperarRecusa(mapear({ Espaço: "" }), "Espaço");
  });

  it("L2: linha de mesmo nome sem ID válido é ambiguidade, mesmo com outra linha com ID", () => {
    for (const idMapa of ["", "abc", "0"]) {
      const r = mapear(
        { Espaço: "Grand Shopping" },
        {
          espacos: [
            { nome: "Grand Shopping", idMapa: "8161" },
            { nome: "GRAND SHOPPING", idMapa },
          ],
        },
      );
      esperarRecusa(r, "Espaço");
      expect(r.erros[0]?.mensagem).toMatch(/sem ID no Mapa Cultural válido/);
    }
  });
});

describe("mapearLinha — datas", () => {
  it("dd/mm/aa, dd/mm/aaaa e d/m/aaaa → AAAA-MM-DD (ano de dois dígitos = 20aa)", () => {
    expect(mapear({ "Data inicial": "30/01/26" }).ocorrencia?.startsOn).toBe(
      "2026-01-30",
    );
    expect(mapear({ "Data inicial": "07/12/2026" }).ocorrencia?.startsOn).toBe(
      "2026-12-07",
    );
    expect(mapear({ "Data inicial": "7/2/2027" }).ocorrencia?.startsOn).toBe(
      "2027-02-07",
    );
    expect(mapear({ "Data inicial": "29/02/28" }).ocorrencia?.startsOn).toBe(
      "2028-02-29",
    );
  });

  it("data impossível, fora do formato ou vazia → erro", () => {
    for (const d of [
      "31/02/2026",
      "29/02/2027",
      "00/10/2026",
      "10/13/2026",
      "2026-01-30",
      "30/01",
      "30/01/226",
      "A confirmar",
      "",
    ]) {
      esperarRecusa(mapear({ "Data inicial": d }), "Data inicial");
    }
  });

  it("data final vazia = data inicial", () => {
    const o = mapear({
      "Data inicial": "30/01/26",
      "Data final": "",
    }).ocorrencia;
    expect(o?.startsOn).toBe("2026-01-30");
    expect(o?.until).toBe("2026-01-30");
  });

  it("hora no lugar da data final → erro", () => {
    const r = mapear({ "Data final": "12:00" });
    esperarRecusa(r, "Data final");
    expect(r.erros[0]?.mensagem).toMatch(/hora/);
  });

  it("data final impossível ou anterior à inicial → erro", () => {
    esperarRecusa(mapear({ "Data final": "31/04/26" }), "Data final");
    esperarRecusa(mapear({ "Data final": "29/01/26" }), "Data final");
  });
});

describe("mapearLinha — horas", () => {
  it("hora inicial fora de HH:MM (A confirmar, 19h, 25:00) ou vazia → erro", () => {
    for (const h of [
      "A confirmar",
      "19h",
      "19h30",
      "25:00",
      "19:60",
      "19:00:00",
      "",
    ]) {
      esperarRecusa(mapear({ "Hora inicial": h }), "Hora inicial");
    }
  });

  it("hora final ausente = inicial + duração padrão (90 min)", () => {
    const o = mapear({ "Hora inicial": "18:30", "Hora Final": "" }).ocorrencia;
    expect(o?.startsAt).toBe("18:30");
    expect(o?.endsAt).toBe("20:00");
    expect(o?.duration).toBe(90);
  });

  it("hora final ausente atravessa a meia-noite como o Espelho (23:00 → 00:30)", () => {
    const o = mapear({ "Hora inicial": "23:00" }).ocorrencia;
    expect(o?.endsAt).toBe("00:30");
    expect(o?.duration).toBe(90);
  });

  it("duração padrão vem da configuração", () => {
    const o = mapear(
      { "Hora inicial": "10:00" },
      { config: { ...CONFIG, duracaoPadraoMin: 60 } },
    ).ocorrencia;
    expect(o?.endsAt).toBe("11:00");
    expect(o?.duration).toBe(60);
  });

  it("hora final informada define endsAt e duration", () => {
    const o = mapear({
      "Hora inicial": "9:00",
      "Hora Final": "11:30",
    }).ocorrencia;
    expect(o?.startsAt).toBe("09:00");
    expect(o?.endsAt).toBe("11:30");
    expect(o?.duration).toBe(150);
  });

  it("hora final antes da inicial, até 06:00 = termina depois da meia-noite", () => {
    const o = mapear({
      "Hora inicial": "22:00",
      "Hora Final": "02:00",
    }).ocorrencia;
    expect(o?.duration).toBe(240);
    expect(o?.endsAt).toBe("02:00");
    expect(
      mapear({ "Hora inicial": "22:00", "Hora Final": "06:00" }).ocorrencia
        ?.duration,
    ).toBe(480);
  });

  it("L1: hora final antes da inicial e depois de 06:00 (20:00 → 08:00) → erro em Hora Final", () => {
    for (const fim of ["08:00", "06:01", "19:59"]) {
      const r = mapear({ "Hora inicial": "20:00", "Hora Final": fim });
      esperarRecusa(r, "Hora Final");
      expect(r.erros).toHaveLength(1);
    }
  });

  it("hora final inválida ou igual à inicial → erro", () => {
    esperarRecusa(mapear({ "Hora Final": "depois" }), "Hora Final");
    esperarRecusa(mapear({ "Hora Final": "19:00" }), "Hora Final");
  });
});

describe("mapearLinha — frequência", () => {
  const semanal = {
    Frequencia: "semanal",
    "Data inicial": "01/05/26",
    "Data final": "30/09/26",
    Qua: "x",
  };

  it("uma vez → frequency once, until = data inicial, sem dias", () => {
    const o = mapear({ Frequencia: "Uma vez", Seg: "x" }).ocorrencia;
    expect(o?.frequency).toBe("once");
    expect(o?.until).toBe("2026-01-30");
    expect(o).not.toHaveProperty("day");
  });

  it("uma vez ignora lixo nas colunas de dia (a planilha real tem)", () => {
    const r = mapear({
      Seg: "Centro de Formação",
      Ter: "Música",
      Qua: "Livre",
    });
    expect(r.acao).toBe("criar");
  });

  it("uma vez com data final diferente da inicial → erro (não vira evento de um dia só)", () => {
    esperarRecusa(mapear({ "Data final": "31/01/26" }), "Data final");
  });

  it("semanal com dia marcado e data final → frequency weekly, until e day", () => {
    const o = mapear(semanal).ocorrencia;
    expect(o?.frequency).toBe("weekly");
    expect(o?.startsOn).toBe("2026-05-01");
    expect(o?.until).toBe("2026-09-30");
    expect(o?.day).toEqual({ "3": "on" });
    expect(o?.description).toMatch(/^Toda quarta-feira às 19:00/);
  });

  it("semanal aceita vários dias (x, sim, 1)", () => {
    const o = mapear({
      ...semanal,
      Seg: "X",
      Sex: "sim",
      Dom: "1",
      Qua: "",
    }).ocorrencia;
    expect(o?.day).toEqual({ "0": "on", "1": "on", "5": "on" });
  });

  it("semanal sem dia marcado → erro", () => {
    esperarRecusa(mapear({ ...semanal, Qua: "" }), "Frequencia");
  });

  it("semanal sem data final → erro", () => {
    esperarRecusa(mapear({ ...semanal, "Data final": "" }), "Data final");
  });

  it("semanal com marca estranha na coluna do dia → erro nessa coluna", () => {
    esperarRecusa(mapear({ ...semanal, Ter: "talvez" }), "Ter");
  });

  it("frequência vazia ou não suportada → erro", () => {
    for (const f of ["", "diária", "mensal", "todo dia"]) {
      esperarRecusa(mapear({ Frequencia: f }), "Frequencia");
    }
  });
});

describe("mapearLinha — recusa", () => {
  it("lista todos os erros da linha, não só o primeiro, e não manda dados", () => {
    const r = mapear({
      "Nome (até 110 caracteres)": "",
      "Data inicial": "31/02/26",
      "Hora inicial": "A confirmar",
      Área: "Cultura Popular e Tradicional",
      "Classificação indicativa": "19 anos",
      Acesso: "",
    });
    esperarRecusa(
      r,
      "Nome (até 110 caracteres)",
      "Data inicial",
      "Hora inicial",
      "Área",
      "Classificação indicativa",
      "Acesso",
    );
    expect(r.erros.length).toBe(6);
  });

  it("não lança com entrada incompleta", () => {
    expect(mapearLinha({} as never, CONFIG).acao).toBe("recusar");
    expect(
      mapearLinha({ linha: { Publicar: "sim" } } as never, CONFIG).acao,
    ).toBe("recusar");
  });

  it("recusa com ID válido devolve o ID", () => {
    const r = mapear({
      "ID no Mapa": "22791",
      Área: "Cultura Popular e Tradicional",
    });
    esperarRecusa(r, "Área");
    expect(r.idEvento).toBe(22791);
  });
});

// ---------------------------------------------------------------------------
// Paridade com a aba Espelho_Mapa
// ---------------------------------------------------------------------------

const EVENTOS = lerCsv(lerFixture("planilha/eventos-amostra.csv"));
const CABECALHO_EVENTOS = (EVENTOS[0] ?? []).map((h, i) =>
  i === 0 ? "publicado" : h,
);
const LINHAS_EVENTOS: Linha[] = EVENTOS.slice(1).map((r) =>
  Object.fromEntries(CABECALHO_EVENTOS.map((h, i) => [h, r[i] ?? ""])),
);
const validada = (l: Linha): boolean =>
  (l.Status ?? "").trim().toLowerCase() === "ok";
/**
 * Cópia em memória com `Status = Ok` em todas as linhas: mantém as 25 linhas da
 * amostra com Status vazio exercitando as outras regras. O CSV não muda.
 */
const LINHAS_COM_OK: Linha[] = LINHAS_EVENTOS.map((l) => ({
  ...l,
  Status: "Ok",
}));
const ESPACOS = lerTabela("planilha/espacos-amostra.csv");
const ESPELHO = lerTabela("planilha/espelho.csv");

/** Número da linha na aba Eventos original NÃO é conhecido na amostra: usamos a posição no CSV (linha 1 = cabeçalho). */
const posicaoCsv = (indice: number): number => indice + 2;

function espacosDaLinha(linha: Linha) {
  const nome = (linha.Espaço ?? "").trim().toLowerCase();
  return ESPACOS.filter(
    (e) => (e.Nome ?? "").trim().toLowerCase() === nome,
  ).map((e) => ({
    nome: e.Nome ?? "",
    idMapa: e["ID no Mapa Cultural"] ?? "",
  }));
}

function entradaDaAmostra(linha: Linha, extra: Linha = {}) {
  return {
    versao: 1,
    modo: "publicar",
    numeroLinha: 0,
    linha: {
      ...linha,
      Publicar: "sim",
      "ID no Mapa": "",
      "Retorno do envio": "",
      ...extra,
    },
    espacos: espacosDaLinha(linha),
  };
}

const isoDoEspelho = (d: string): string => {
  const [dia = "", mes = "", ano = ""] = d.split("/");
  return `${ano}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}`;
};

const chaveEvento = (nome: string, isoData: string): string =>
  `${nome.trim()}|${isoData}`;

/** Normaliza a data da aba Eventos (dd/mm/aa ou dd/mm/aaaa) só para casar com o Espelho. */
function isoDaPlanilha(d: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(d.trim());
  if (!m) return d;
  const ano = (m[3] ?? "").length === 2 ? `20${m[3]}` : (m[3] ?? "");
  return `${ano}-${(m[2] ?? "").padStart(2, "0")}-${(m[1] ?? "").padStart(2, "0")}`;
}

interface Divergencia {
  espelho: number;
  eventos: number;
  campo: string;
  espelhoValor: string;
  mapearValor: string;
}

/**
 * Para cada linha do Espelho com par na amostra de Eventos (mesmo nome + data
 * inicial), compara o que `mapearLinha` produz com o que o Espelho tem hoje,
 * usando a mesma `CONFIG` do fluxo. Só entram as linhas validadas de `linhas`
 * (uma por linha do CSV, na ordem). Par recusado entra como divergência `acao`.
 */
function compararComEspelho(linhas: Linha[]) {
  const divergencias: Divergencia[] = [];
  let pares = 0;
  let paresIguaisEmTudo = 0;
  for (const [i, e] of ESPELHO.entries()) {
    const chave = chaveEvento(e.NOME ?? "", isoDoEspelho(e.DATA_INICIAL ?? ""));
    const candidatas = linhas
      .map((l, j) => ({ l, j }))
      .filter(
        ({ l }) =>
          validada(l) &&
          chaveEvento(
            l["Nome (até 110 caracteres)"] ?? "",
            isoDaPlanilha(l["Data inicial"] ?? ""),
          ) === chave,
      );
    for (const { l, j } of candidatas) {
      pares++;
      // Mesma CONFIG do fluxo (taxonomia real do Ceará), sem lista ampliada.
      const r = mapearLinha(entradaDaAmostra(l), CONFIG);
      const div = (
        campo: string,
        espelhoValor: string,
        mapearValor: string,
      ) => {
        if (espelhoValor !== mapearValor) {
          divergencias.push({
            espelho: posicaoCsv(i),
            eventos: posicaoCsv(j),
            campo,
            espelhoValor,
            mapearValor,
          });
        }
      };
      if (r.acao !== "criar" || !r.evento || !r.ocorrencia) {
        divergencias.push({
          espelho: posicaoCsv(i),
          eventos: posicaoCsv(j),
          campo: "acao",
          espelhoValor: "linha aceita",
          mapearValor: `${r.acao}: ${JSON.stringify(r.erros)}`,
        });
        continue;
      }
      const antes = divergencias.length;
      const classificacaoEspelho = (e.FAIXA_ETARIA ?? "").trim();
      div("nome", (e.NOME ?? "").trim(), r.evento.name);
      div("subtítulo", (e.SUBTITULO ?? "").trim(), r.evento.subTitle);
      div(
        "descrição curta",
        (e.DESCRICAO_CURTA ?? "").trim(),
        r.evento.shortDescription,
      );
      div(
        "classificação",
        classificacaoEspelho === "livre" ? "Livre" : classificacaoEspelho,
        r.evento.classificacaoEtaria,
      );
      div(
        "linguagem",
        (e.LINGUAGEM ?? "").trim(),
        r.evento.terms.linguagem.join(";"),
      );
      div("tags", (e.TAGS ?? "").trim(), r.evento.terms.tag.join(";"));
      div("dono", (e.PROPRIETARIO ?? "").trim(), String(r.evento.ownerId));
      div("projeto", (e.PROJETO ?? "").trim(), String(r.evento.projectId));
      div("espaço", (e.ESPACO ?? "").trim(), String(r.ocorrencia.spaceId));
      div(
        "data inicial",
        isoDoEspelho(e.DATA_INICIAL ?? ""),
        r.ocorrencia.startsOn,
      );
      div("data final", isoDoEspelho(e.DATA_FINAL ?? ""), r.ocorrencia.until);
      div("hora inicial", (e.HORA_INICIAL ?? "").trim(), r.ocorrencia.startsAt);
      div("hora final", (e.HORA_FINAL ?? "").trim(), r.ocorrencia.endsAt);
      div(
        "frequência",
        (e.FREQUENCIA ?? "").trim() === "uma vez"
          ? "once"
          : (e.FREQUENCIA ?? ""),
        r.ocorrencia.frequency,
      );
      const diasEspelho = [
        "SEGUNDA",
        "TERCA",
        "QUARTA",
        "QUINTA",
        "SEXTA",
        "SABADO",
        "DOMINGO",
      ]
        .filter((c) => (e[c] ?? "").trim() !== "")
        .join(",");
      div("dias", diasEspelho, Object.keys(r.ocorrencia.day ?? {}).join(","));
      div("preço", (e.PRECO ?? "").trim(), r.ocorrencia.price);
      if (divergencias.length === antes) paresIguaisEmTudo++;
    }
  }
  return { divergencias, pares, paresIguaisEmTudo };
}

// Festival e Saúde: o Espelho já mandava "Outros", e o mapeamento agora também.
// Economia Criativa: o Espelho tem "#N/A" (fórmula quebrada na planilha); o
// mapeamento manda "Outros" por decisão do Lucas (23/12/2026).
const DIVERGENCIAS_DE_LINGUAGEM: string[] = [
  "espelho 16 / eventos 50: #N/A ≠ Economia Criativa",
  "espelho 21 / eventos 48: #N/A ≠ Economia Criativa",
  "espelho 34 / eventos 77: #N/A ≠ Economia Criativa",
  "espelho 34 / eventos 78: #N/A ≠ Economia Criativa",
];

describe.each([
  {
    caso: "linhas validadas (Status Ok), como estão na planilha",
    linhas: LINHAS_EVENTOS,
    paresEsperados: 41,
    // O par com a linha 78 da amostra sai: ela tem Status vazio.
    linguagens: DIVERGENCIAS_DE_LINGUAGEM.slice(0, 3),
  },
  {
    caso: "todas as linhas, com Status = Ok na cópia em memória",
    linhas: LINHAS_COM_OK,
    paresEsperados: 56,
    linguagens: DIVERGENCIAS_DE_LINGUAGEM,
  },
])(
  "mapearLinha — paridade com a aba Espelho_Mapa (amostra real): $caso",
  ({ linhas, paresEsperados, linguagens }) => {
    const { divergencias, pares, paresIguaisEmTudo } =
      compararComEspelho(linhas);

    it("há pares entre o Espelho e a amostra de Eventos (senão o teste não prova nada)", () => {
      expect(ESPELHO.length).toBe(41);
      expect(linhas.length).toBe(94);
      expect(pares).toBe(paresEsperados);
    });

    it("toda linha do Espelho com par é igual em nome, subtítulo, descrição, classificação, tags, espaço, datas, horas, frequência, dias e preço", () => {
      const fora = divergencias.filter((d) => d.campo !== "linguagem");
      expect(fora).toEqual([]);
    });

    it("a única divergência com o Espelho é Economia Criativa: o Espelho tem #N/A e o mapeamento manda Outros", () => {
      const linguagem = divergencias.filter((d) => d.campo === "linguagem");
      expect(linguagem.length).toBe(linguagens.length);
      for (const d of linguagem) {
        expect(d.espelhoValor).toBe("#N/A");
        expect(d.mapearValor).toBe("Outros");
      }
      expect(divergencias.map((d) => d.campo)).toEqual(
        linguagem.map((d) => d.campo),
      );
      expect(pares - paresIguaisEmTudo).toBe(linguagem.length);
    });

    it("registra as divergências restantes (linha do Espelho / linha da amostra de Eventos)", () => {
      const resumo = divergencias
        .filter((d) => d.campo === "linguagem")
        .map(
          (d) =>
            `espelho ${d.espelho} / eventos ${d.eventos}: ${d.espelhoValor} ≠ ${linhas[d.eventos - 2]?.Área}`,
        );
      expect(resumo).toEqual(linguagens);
    });
  },
);

describe("mapearLinha — Área e Status na amostra real", () => {
  it("toda linha da amostra com Área Festival, Saúde ou Economia Criativa sai com linguagem Outros e sem erro de Área", () => {
    const linhas = LINHAS_COM_OK.filter((l) =>
      ["festival", "saúde", "economia criativa"].includes(
        (l.Área ?? "").trim().toLowerCase(),
      ),
    );
    expect(linhas.length).toBeGreaterThan(0);
    let comEvento = 0;
    for (const linha of linhas) {
      const r = mapearLinha(entradaDaAmostra(linha), CONFIG);
      expect(r.erros.map((e) => e.campo)).not.toContain("Área");
      if (r.evento) {
        comEvento++;
        expect(r.evento.terms.linguagem).toEqual(["Outros"]);
      }
    }
    expect(comEvento).toBeGreaterThan(0);
  });

  it("as 25 linhas da amostra com Status vazio são recusadas com erro em Status, com e sem ID", () => {
    const vazias = LINHAS_EVENTOS.filter((l) => l.Status === "");
    expect(vazias).toHaveLength(25);
    expect(LINHAS_EVENTOS.filter(validada)).toHaveLength(94 - 25);
    for (const l of vazias) {
      for (const id of ["", "123"]) {
        const r = mapearLinha(
          entradaDaAmostra(l, { "ID no Mapa": id }),
          CONFIG,
        );
        expect(r.acao).toBe("recusar");
        expect(r.erros.map((e) => e.campo)).toContain("Status");
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Varredura de todas as linhas da amostra
// ---------------------------------------------------------------------------

type Contagem = Record<"criar" | "atualizar" | "recusar" | "ignorar", number>;

// Contagens medidas na amostra de 94 linhas (ver LEIAME.md da amostra).
// As 17 linhas com Área Festival/Saúde/Economia Criativa (todas com coluna A
// FALSE) passaram de recusar para criar/atualizar com a equivalência para
// "Outros" de 23/12/2026: 43+17 = 60 e 51-17 = 34; 58+17 = 75 e 36-17 = 19.
// Sem ID, 3 linhas PUBLICADO com a coluna A desmarcada passaram de criar para
// recusar com a trava por Validação: 60-3 = 57 e 34+3 = 37.
// Estas contagens valem com Status = Ok em todas (cópia em memória).
const CONTAGEM_SEM_ID: Contagem = {
  criar: 57,
  atualizar: 0,
  recusar: 37,
  ignorar: 0,
};
const CONTAGEM_COM_ID: Contagem = {
  criar: 0,
  atualizar: 75,
  recusar: 19,
  ignorar: 0,
};

// Amostra como está: das 25 linhas com Status vazio, sem ID 16 iam criar e 9 já
// eram recusadas (57-16 = 41, 37+16 = 53); com ID 17 iam atualizar e 8 já eram
// recusadas (75-17 = 58, 19+17 = 36).
const CONTAGEM_REAL_SEM_ID: Contagem = {
  criar: 41,
  atualizar: 0,
  recusar: 53,
  ignorar: 0,
};
const CONTAGEM_REAL_COM_ID: Contagem = {
  criar: 0,
  atualizar: 58,
  recusar: 36,
  ignorar: 0,
};

function varrer(extra: (linha: Linha, indice: number) => Linha): Contagem {
  const contagem: Contagem = { criar: 0, atualizar: 0, recusar: 0, ignorar: 0 };
  for (const [i, l] of LINHAS_EVENTOS.entries()) {
    const r = mapearLinha(entradaDaAmostra(l, extra(l, i)), CONFIG);
    contagem[r.acao]++;
    if (r.acao === "recusar") {
      expect(r.erros.length).toBeGreaterThan(0);
      for (const e of r.erros) {
        expect(typeof e.campo).toBe("string");
        expect(e.campo).not.toBe("");
        expect(typeof e.mensagem).toBe("string");
        expect(e.mensagem).not.toBe("");
      }
      expect(r.evento).toBeNull();
      expect(r.ocorrencia).toBeNull();
      expect(r.busca).toBeNull();
    } else if (r.acao === "ignorar") {
      expect(r.erros).toEqual([]);
      expect(r.evento).toBeNull();
    } else {
      expect(r.erros).toEqual([]);
      expect(r.evento).not.toBeNull();
      expect(r.ocorrencia).not.toBeNull();
      expect(r.ocorrencia?.price).not.toBe("");
      expect(CONFIG.linguagens).toContain(r.evento?.terms.linguagem[0]);
      expect(CONFIG.classificacoes).toContain(r.evento?.classificacaoEtaria);
      expect(r.ocorrencia?.startsOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.ocorrencia?.startsAt).toMatch(/^\d{2}:\d{2}$/);
      expect(r.ocorrencia?.endsAt).toMatch(/^\d{2}:\d{2}$/);
      expect(r.ocorrencia?.duration).toBeGreaterThan(0);
      if (r.acao === "criar")
        expect(r.busca?.espacoId).toBe(r.ocorrencia?.spaceId);
    }
  }
  return contagem;
}

describe("mapearLinha — varredura das 94 linhas da amostra", () => {
  const total = (c: Contagem) => c.criar + c.atualizar + c.recusar + c.ignorar;

  it("Publicar = sim e sem ID: nenhuma lança; toda recusa tem erro com campo e mensagem", () => {
    expect(varrer(() => ({}))).toEqual(CONTAGEM_REAL_SEM_ID);
    const c = varrer(() => ({ Status: "Ok" }));
    expect(total(c)).toBe(94);
    expect(c.ignorar).toBe(0);
    expect(c.atualizar).toBe(0);
    expect(c).toEqual(CONTAGEM_SEM_ID);
  });

  it("Publicar = sim e com ID em todas: as linhas com coluna A marcada passam a atualizar", () => {
    const comId = (i: number) => ({ "ID no Mapa": String(30000 + i) });
    expect(varrer((_, i) => comId(i))).toEqual(CONTAGEM_REAL_COM_ID);
    const c = varrer((_, i) => ({ ...comId(i), Status: "Ok" }));
    expect(total(c)).toBe(94);
    expect(c.criar).toBe(0);
    expect(c).toEqual(CONTAGEM_COM_ID);
  });

  it("Publicar vazio (estado atual da planilha): tudo ignorado", () => {
    const c = varrer(() => ({ Publicar: "" }));
    expect(c).toEqual({ criar: 0, atualizar: 0, recusar: 0, ignorar: 94 });
  });

  it("as linhas semanais da amostra (com dia marcado e data final) viram ocorrência weekly quando têm ID", () => {
    const semanais = LINHAS_EVENTOS.filter((l) => l.Frequencia === "semanal");
    expect(semanais.length).toBe(3);
    const dias = [{ "3": "on" }, { "4": "on" }, { "1": "on" }];
    for (const [i, l] of semanais.entries()) {
      const r = mapearLinha(
        entradaDaAmostra(l, { "ID no Mapa": "123" }),
        CONFIG,
      );
      expect(r.acao).toBe("atualizar");
      expect(r.ocorrencia?.frequency).toBe("weekly");
      expect(r.ocorrencia?.day).toEqual(dias[i]);
    }
  });

  it("toda linha da amostra com coluna A marcada e sem ID é recusada pela trava", () => {
    const marcadas = LINHAS_EVENTOS.filter((l) => l.publicado === "TRUE");
    expect(marcadas.length).toBe(28);
    for (const l of marcadas) {
      const r = mapearLinha(entradaDaAmostra(l), CONFIG);
      expect(r.acao).toBe("recusar");
      expect(r.erros.map((e) => e.campo)).toContain("ID no Mapa");
    }
  });

  it("as linhas PUBLICADO da amostra com a coluna A desmarcada e sem ID são recusadas só pela trava", () => {
    const desmarcadas = LINHAS_EVENTOS.filter(
      (l) => l.publicado === "FALSE" && l.Validação === "PUBLICADO",
    );
    expect(desmarcadas.length).toBe(3);
    for (const l of desmarcadas) {
      const r = mapearLinha(entradaDaAmostra(l), CONFIG);
      expect(r.acao).toBe("recusar");
      expect(r.erros.map((e) => e.campo)).toEqual(["ID no Mapa"]);
    }
  });
});
