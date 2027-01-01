import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  aposMapear,
  colunasDaPlanilha,
  configDoMapa,
  enderecosDaGravacao,
  enderecosDaRestauracao,
  fimDaLeitura,
  lerReleitura,
  lerValores,
  prepararLeitura,
  registroDaLinha,
  resultadoDoRamo,
  resumoDaLinha,
} from "../n8n/passos.js";
import {
  conferenciasDaOcorrencia,
  linhaAcrescentada,
  linhaDeTeste,
  montarFluxoAuxiliar,
} from "../scripts/e2e.ts";
import {
  CRED_MAPA,
  chaveDaApi,
  credencialDaContaDeServico,
  credencialGoogleExistente,
  type Fluxo as FluxoImplantar,
  idsPorNome,
  lerOpcoes,
  MARCADORES,
  mascararEmail,
  prepararFluxo,
  salvarCredenciais,
} from "../scripts/implantar.ts";
import {
  CAMINHO_FLUXO,
  montarFluxo,
  RAIZ,
  semExport,
} from "../scripts/montar-fluxo.ts";
import {
  achadosNoTexto,
  alteradosForaDoPacote,
  valoresDaContaDeServico,
} from "../scripts/verificar-segredos.ts";
import { mapearLinha } from "../src/mapear-linha.js";
import { CABECALHO_REGISTRO } from "../src/planejar-gravacao.js";

// ---------------------------------------------------------------------------
// Fluxo gerado
// ---------------------------------------------------------------------------

interface No {
  id: string;
  name: string;
  type: string;
  typeVersion: number;
  parameters: Record<string, unknown>;
  credentials?: Record<string, Record<string, unknown>>;
  webhookId?: string;
  onError?: string;
  retryOnFail?: boolean;
  maxTries?: number;
  waitBetweenTries?: number;
}
type Ligacoes = Record<
  string,
  { main: { node: string; type: string; index: number }[][] }
>;
interface Fluxo {
  name: string;
  active: boolean;
  nodes: No[];
  connections: Ligacoes;
  settings: Record<string, unknown>;
}

const ler = (caminho: string): string =>
  readFileSync(join(RAIZ, caminho), "utf8");
const TEXTO_FLUXO = ler(CAMINHO_FLUXO);
const FLUXO = JSON.parse(TEXTO_FLUXO) as Fluxo;
const NOS = new Map(FLUXO.nodes.map((n) => [n.name, n]));

const no = (nome: string): No => {
  const n = NOS.get(nome);
  if (!n) throw new Error(`nó ausente: ${nome}`);
  return n;
};
const saidas = (nome: string): string[][] =>
  (FLUXO.connections[nome]?.main ?? []).map((s) => s.map((l) => l.node));

/** Nós alcançáveis a partir de `inicio`, sem passar por `sem`. */
function alcancaveis(inicio: string, sem: string[] = []): Set<string> {
  const vistos = new Set<string>();
  const fila = [inicio];
  while (fila.length > 0) {
    const atual = fila.shift() as string;
    if (vistos.has(atual) || sem.includes(atual)) continue;
    vistos.add(atual);
    for (const s of saidas(atual)) fila.push(...s);
  }
  return vistos;
}

const ROTAS =
  /^=\{\{ Math\.max\(0, (\[.*\])\.indexOf\((?:\$json\.rota|\$\('Planejar gravação'\)\.first\(\)\.json\.rotaMarcacao)\)\) \}\}$/;
function rotasDoSwitch(n: {
  name: string;
  parameters: Record<string, unknown>;
}): string[] {
  const m = ROTAS.exec(String(n.parameters.output));
  if (!m?.[1]) throw new Error(`Switch ${n.name} sem lista de rotas`);
  return JSON.parse(m[1]) as string[];
}

const GATILHO = "A cada 5 minutos";
const RESULTADO = "Resultado do envio";
const SHEETS_LEITURA = [
  "Ler planilha",
  "Ler antes de reservar",
  "Reler reserva",
  "Reler planilha",
  "Reler depois de gravar",
];
const SHEETS_ESCRITA = [
  "Registrar falha da leitura",
  "Gravar reserva",
  "Liberar reserva",
  "Gravar na linha",
  "Marcar publicado",
  "Restaurar linha",
  "Registrar envio",
];
const SHEETS = [...SHEETS_LEITURA, ...SHEETS_ESCRITA];
/** Nós do ramo do Mapa (entre `Iniciar envio` e `Resultado do envio`). */
const RAMO_MAPA = [...alcancaveis("Iniciar envio", [RESULTADO])];
const CRIACAO = ["Criar rascunho", "Criar ocorrência", "Publicar evento"];
// Navegador + identificação do Farol (padrão da coleta: `raspagem-farol/0.1`).
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 farol-planilha/0.1";
const LINGUAGENS = JSON.parse(
  ler("test/fixtures/ce/linguagens.json"),
) as string[];
const CONFIG = configDoMapa(LINGUAGENS);
const PLANILHA = "1AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-xyz";
const GOOGLE = { id: "g1", name: "Google — teste", type: "googleApi" };

/** O fluxo como o `implantar.ts` o envia (configuração e ids preenchidos). */
function implantado(
  modo: "rascunho" | "publicar",
  abaRegistro = "Envios do Mapa",
): Fluxo {
  return prepararFluxo(
    FLUXO as unknown as FluxoImplantar,
    {
      planilha: PLANILHA,
      modo,
      abaEventos: "Eventos",
      abaEspacos: "Espaço",
      abaRegistro,
    },
    GOOGLE,
    new Map([[CRED_MAPA, "m1"]]),
  ) as unknown as Fluxo;
}

describe("estrutura do fluxo", () => {
  it("é para n8n 2.11 e fica inativo", () => {
    expect(FLUXO.active).toBe(false);
    const versoes = new Set(
      FLUXO.nodes.map((n) => `${n.type}@${n.typeVersion}`),
    );
    expect([...versoes].sort()).toEqual([
      "n8n-nodes-base.code@2",
      "n8n-nodes-base.httpRequest@4.4",
      "n8n-nodes-base.scheduleTrigger@1.2",
      "n8n-nodes-base.set@3.4",
      "n8n-nodes-base.splitInBatches@3",
      "n8n-nodes-base.switch@3.4",
    ]);
  });

  it("gatilho: leitura a cada 5 minutos, sem nó de webhook, e uma leitura termina antes da seguinte", () => {
    const tipos = FLUXO.nodes.map((n) => n.type);
    expect(tipos.filter((t) => /webhook/i.test(t))).toEqual([]);
    expect(FLUXO.nodes.filter((n) => n.webhookId !== undefined)).toEqual([]);
    expect(tipos.filter((t) => /trigger/i.test(t))).toEqual([
      "n8n-nodes-base.scheduleTrigger",
    ]);
    expect(no(GATILHO).parameters).toEqual({
      rule: { interval: [{ field: "minutes", minutesInterval: 5 }] },
    });
    // B3: atraso aceito (30 s) + corte + o último nó HTTP com todas as
    // tentativas (o n8n só confere o corte entre nós) cabem em 5 minutos.
    const limite = FLUXO.settings.executionTimeout as number;
    expect(limite).toBe(200);
    const piorNo = Math.max(
      ...FLUXO.nodes
        .filter((n) => n.type === "n8n-nodes-base.httpRequest")
        .map((n) => {
          const { timeout } = n.parameters.options as { timeout: number };
          const vezes = n.retryOnFail ? (n.maxTries ?? 3) : 1;
          return timeout * vezes + (n.waitBetweenTries ?? 0) * (vezes - 1);
        }),
    );
    expect(30 + limite + piorNo / 1000).toBeLessThan(5 * 60);
    expect(FLUXO.settings.timezone).toBe("America/Fortaleza");
  });

  it("D2: nenhuma execução guarda dados da planilha no n8n", () => {
    expect(FLUXO.settings).toMatchObject({
      saveDataErrorExecution: "none",
      saveDataSuccessExecution: "none",
      saveManualExecutions: false,
    });
  });

  it("B1: nenhum nó do Mapa é alcançado sem gravar, reler e confirmar a reserva da linha", () => {
    for (const passo of [
      "Ler antes de reservar",
      "Planejar reserva",
      "Gravar reserva",
      "Reler reserva",
      "Confirmar reserva",
    ]) {
      const sem = alcancaveis(GATILHO, [passo]);
      for (const nome of RAMO_MAPA) {
        expect(sem.has(nome), `${nome} sem ${passo}`).toBe(false);
      }
    }
    // Todo nó que fala com o Mapa está no ramo.
    const doMapa = FLUXO.nodes.filter((n) => n.credentials?.httpHeaderAuth);
    expect(doMapa.length).toBe(12);
    for (const n of doMapa) expect(RAMO_MAPA).toContain(n.name);
    expect(rotasDoSwitch(no("Rota da confirmação"))).toEqual([
      "pular",
      "liberar",
      "enviar",
    ]);
    expect(saidas("Rota da confirmação")).toEqual([
      ["Linha por linha"],
      ["Liberar reserva"],
      ["Iniciar envio"],
    ]);
    // De um envio não se chega a outro sem passar de novo pelo laço.
    expect(
      alcancaveis(RESULTADO, ["Linha por linha"]).has("Iniciar envio"),
    ).toBe(false);
  });

  it("nomes e ids de nó são únicos", () => {
    expect(NOS.size).toBe(FLUXO.nodes.length);
    expect(new Set(FLUXO.nodes.map((n) => n.id)).size).toBe(FLUXO.nodes.length);
  });

  it("toda conexão aponta para nó existente e todo nó é alcançável a partir do gatilho", () => {
    for (const [de, { main }] of Object.entries(FLUXO.connections)) {
      expect(NOS.has(de), de).toBe(true);
      for (const l of main.flat()) {
        expect(NOS.has(l.node), `${de} → ${l.node}`).toBe(true);
        expect(l.type).toBe("main");
        expect(l.index).toBe(0);
      }
    }
    expect([...alcancaveis(GATILHO)].sort()).toEqual([...NOS.keys()].sort());
  });

  it("todo caminho do ramo do Mapa termina em Resultado do envio; nó que falha segue com { error }", () => {
    expect(RAMO_MAPA).toContain("Publicar evento");
    expect(RAMO_MAPA).not.toContain(RESULTADO);
    for (const nome of RAMO_MAPA) {
      const n = no(nome);
      const s = saidas(nome);
      expect(s.length, nome).toBeGreaterThan(0);
      for (const ramo of s) expect(ramo.length, nome).toBe(1);
      if (n.type === "n8n-nodes-base.switch") {
        const rotas = rotasDoSwitch(n);
        expect(n.parameters.mode).toBe("expression");
        expect(n.parameters.numberOutputs).toBe(rotas.length);
        expect(s.length).toBe(rotas.length);
        // Rota desconhecida (item de erro) cai na saída 0: Resultado do envio.
        expect(rotas[0]).toBe("responder");
        expect(s[0]).toEqual([RESULTADO]);
      } else {
        expect(s.length, nome).toBe(1);
      }
      if (n.type === "n8n-nodes-base.code" || n.type.endsWith("httpRequest")) {
        expect(n.onError, nome).toBe("continueRegularOutput");
      }
    }
    // Só o ramo do Mapa, a reserva vencida (que não passa por ele) e a segunda
    // gravação depois de um desvio chegam ao Resultado do envio.
    const antes = FLUXO.nodes
      .filter((n) => saidas(n.name).flat().includes(RESULTADO))
      .map((n) => n.name)
      .filter((n) => !RAMO_MAPA.includes(n));
    expect(antes).toEqual(["Rota da vez", "Rota da regravação"]);
    expect(rotasDoSwitch(no("Rota da vez"))[1]).toBe("vencida");
    expect(saidas("Rota da vez")[1]).toEqual([RESULTADO]);
  });

  it("laço: uma linha por vez; cada volta relê, grava em dois pedidos, confere e registra antes da próxima", () => {
    expect(no("Linha por linha").parameters).toEqual({
      batchSize: 1,
      options: {},
    });
    expect(saidas("Linha por linha")).toEqual([
      ["Fim da leitura"],
      ["Linha da vez"],
    ]);
    // R1: problema vai para a aba de registro; sem problema, acaba aqui.
    expect(saidas("Fim da leitura")).toEqual([["Rota do fim"]]);
    expect(rotasDoSwitch(no("Rota do fim"))).toEqual(["encerrar", "registrar"]);
    expect(saidas("Rota do fim")).toEqual([[], ["Registrar falha da leitura"]]);
    expect(saidas(RESULTADO)).toEqual([["Reler planilha"]]);
    expect(saidas("Reler planilha")).toEqual([["Planejar gravação"]]);
    expect(rotasDoSwitch(no("Rota da gravação"))).toEqual([
      "registrar",
      "gravar",
    ]);
    expect(saidas("Rota da gravação")).toEqual([
      ["Preparar registro"],
      ["Gravar na linha"],
    ]);
    // B6: ID/retorno/controle num pedido, coluna A noutro; M1: a
    // aba é relida depois dos dois.
    expect(saidas("Gravar na linha")).toEqual([["Rota da marcação"]]);
    expect(rotasDoSwitch(no("Rota da marcação"))).toEqual([
      "conferir",
      "marcar",
    ]);
    expect(saidas("Rota da marcação")).toEqual([
      ["Reler depois de gravar"],
      ["Marcar publicado"],
    ]);
    expect(saidas("Marcar publicado")).toEqual([["Reler depois de gravar"]]);
    expect(saidas("Reler depois de gravar")).toEqual([
      ["Planejar restauração"],
    ]);
    expect(saidas("Rota da restauração")).toEqual([
      ["Preparar registro"],
      ["Restaurar linha"],
      ["Preparar regravação"],
    ]);
    // R2: depois do desvio, a linha certa é relida, gravada e conferida de novo.
    expect(saidas("Restaurar linha")).toEqual([["Preparar regravação"]]);
    expect(rotasDoSwitch(no("Rota da regravação"))).toEqual([
      "registrar",
      "regravar",
    ]);
    expect(saidas("Rota da regravação")).toEqual([
      ["Preparar registro"],
      [RESULTADO],
    ]);
    expect(saidas("Rota do registro")).toEqual([
      ["Linha por linha"],
      ["Registrar envio"],
    ]);
    expect(saidas("Resumo da linha")).toEqual([["Linha por linha"]]);
    // Depois do Mapa, só se volta ao laço pelo Preparar registro; sem reler,
    // não se grava na linha.
    expect(
      alcancaveis(RESULTADO, ["Preparar registro"]).has("Linha por linha"),
    ).toBe(false);
    for (const passo of ["Reler planilha", "Planejar gravação"]) {
      expect(alcancaveis("Linha da vez", [passo]).has("Gravar na linha")).toBe(
        false,
      );
    }
  });

  it("configuração não secreta com marcadores (sem id de planilha no repositório)", () => {
    const c = no("Configuração");
    expect(c.type).toBe("n8n-nodes-base.set");
    const valores = Object.fromEntries(
      (
        c.parameters.assignments as {
          assignments: { name: string; value: string }[];
        }
      ).assignments.map((a) => [a.name, a.value]),
    );
    expect(valores).toEqual({
      planilhaId: MARCADORES.planilha,
      abaEventos: "Eventos",
      abaEspacos: "Espaço",
      abaRegistro: "Envios do Mapa",
      modo: MARCADORES.modo,
    });
    expect(() => prepararLeitura(valores)).toThrow(/implantar\.ts --planilha/);
  });

  it("nenhum nó tem dado de credencial; Mapa por credencial nomeada; Sheets pela credencial Google marcada", () => {
    for (const n of FLUXO.nodes) {
      for (const cred of Object.values(n.credentials ?? {})) {
        expect(Object.keys(cred), n.name).toEqual(["name"]);
      }
      if (n.type !== "n8n-nodes-base.httpRequest") continue;
      expect(n.onError, n.name).toBe("continueRegularOutput");
      const { response } = n.parameters.options as {
        response: { response: Json };
      };
      if (SHEETS.includes(n.name)) {
        // B6: com neverError o n8n não tenta de novo.
        expect(response.response, n.name).toEqual({
          fullResponse: true,
          responseFormat: "text",
        });
        // R6: a reserva não se repete sem reler a aba.
        if (n.name === "Gravar reserva") {
          expect(n.retryOnFail, n.name).toBeUndefined();
        } else {
          expect(n, n.name).toMatchObject({ retryOnFail: true, maxTries: 3 });
        }
        expect(n.parameters.authentication, n.name).toBe(
          "predefinedCredentialType",
        );
        expect(n.parameters.nodeCredentialType, n.name).toBe(
          MARCADORES.googleTipo,
        );
        expect(n.credentials, n.name).toEqual({
          [MARCADORES.googleTipo]: { name: MARCADORES.googleNome },
        });
        expect(n.parameters.headerParameters, n.name).toBeUndefined();
        expect(String(n.parameters.url)).toMatch(/^=\{\{ /);
        continue;
      }
      // No Mapa nada se repete sozinho: escrita sem resposta é estado
      // desconhecido, nunca nova tentativa.
      expect(response.response, n.name).toEqual({
        fullResponse: true,
        neverError: true,
        responseFormat: "text",
      });
      expect(n.retryOnFail, n.name).toBeUndefined();
      expect(n.credentials).toEqual({
        httpHeaderAuth: { name: "Mapa CE — token do aplicativo" },
      });
      expect(n.parameters.authentication).toBe("genericCredentialType");
      expect(n.parameters.genericAuthType).toBe("httpHeaderAuth");
      expect(n.parameters.url).toBe("={{ $json.req.url }}");
      const cabecalhos = (
        n.parameters.headerParameters as {
          parameters: { name: string; value: string }[];
        }
      ).parameters.map((h) => h.name.toLowerCase());
      expect(cabecalhos).toContain("user-agent");
      expect(cabecalhos).not.toContain("authorization");
    }
    expect(achadosNoTexto(CAMINHO_FLUXO, TEXTO_FLUXO, [])).toEqual([]);
    expect(TEXTO_FLUXO).not.toMatch(/eyJ[A-Za-z0-9_-]+\./);
    expect(TEXTO_FLUXO).not.toMatch(/client_email|privateKey|PRIVATE KEY/);
    expect(TEXTO_FLUXO).not.toMatch(/segredo/i);
  });

  it("Sheets: lê com valores exibidos, grava com batchUpdate só a linha e registra com append", () => {
    const leitura = prepararLeitura({
      planilhaId: PLANILHA,
      abaEventos: "Eventos",
      abaEspacos: "Espaço",
      modo: "rascunho",
    });
    const u = new URL(leitura.req.url);
    expect(u.origin + u.pathname).toBe(
      `https://sheets.googleapis.com/v4/spreadsheets/${PLANILHA}/values:batchGet`,
    );
    expect(u.searchParams.getAll("ranges")).toEqual([
      "'Eventos'",
      "'Espaço'",
      "'Envios do Mapa'!1:1",
    ]);
    expect(u.searchParams.get("valueRenderOption")).toBe("FORMATTED_VALUE");
    expect(leitura.config.abaRegistro).toBe("Envios do Mapa");
    for (const nome of SHEETS_LEITURA) {
      expect(no(nome).parameters.method, nome).toBe("GET");
    }
    for (const nome of SHEETS_ESCRITA) {
      expect(no(nome).parameters, nome).toMatchObject({
        method: "POST",
        contentType: "json",
      });
    }
  });

  it("formulário só em POST da ocorrência, com X-Requested-With", () => {
    for (const nome of ["Criar ocorrência", "Atualizar ocorrência"]) {
      const p = no(nome).parameters;
      expect(p).toMatchObject({
        method: "POST",
        sendBody: true,
        contentType: "form-urlencoded",
        specifyBody: "string",
        body: "={{ $json.req.formulario }}",
      });
      expect(
        (
          p.headerParameters as {
            parameters: { name: string; value: string }[];
          }
        ).parameters,
      ).toContainEqual({ name: "X-Requested-With", value: "XMLHttpRequest" });
    }
  });

  it("criação: rascunho → ocorrência → publicar", () => {
    expect(alcancaveis("Criar rascunho").has("Criar ocorrência")).toBe(true);
    expect(alcancaveis("Criar ocorrência").has("Publicar evento")).toBe(true);
    // Sem passar pela ocorrência, o rascunho criado não chega a ser publicado
    // (na mesma linha: a volta do laço passa por Resultado do envio).
    expect(
      alcancaveis("Criar rascunho", ["Criar ocorrência", RESULTADO]).has(
        "Publicar evento",
      ),
    ).toBe(false);
    // Ocorrência só depois de existir o evento: criado agora ou rascunho do
    // dono completado (ramo atualizar).
    expect(
      alcancaveis(GATILHO, ["Criar rascunho", "Completar rascunho"]).has(
        "Criar ocorrência",
      ),
    ).toBe(false);
    // Publicar só depois de conferir o dono.
    expect(
      alcancaveis(GATILHO, ["Ler dono antes de publicar"]).has(
        "Publicar evento",
      ),
    ).toBe(false);
  });

  it("o ramo de atualização nunca cria evento nem procura evento igual", () => {
    const atualizar = alcancaveis("Preparar leitura do evento", [RESULTADO]);
    for (const n of [
      "Preparar busca",
      "Buscar eventos iguais",
      "Preparar rascunho",
      "Criar rascunho",
    ]) {
      expect(atualizar.has(n), n).toBe(false);
    }
    // PATCH do evento só depois de conferir dono e ocorrências.
    for (const patch of ["Atualizar evento", "Completar rascunho"]) {
      expect(
        alcancaveis(GATILHO, ["Ler evento existente"]).has(patch),
        patch,
      ).toBe(false);
      expect(
        alcancaveis(GATILHO, ["Ler ocorrências do evento"]).has(patch),
        patch,
      ).toBe(false);
    }
  });

  it("M1: a rota completar sai da conferência de ocorrências e só cria a ocorrência", () => {
    expect(rotasDoSwitch(no("Rota após ocorrências"))).toEqual([
      "responder",
      "evento",
      "completar",
    ]);
    expect(saidas("Rota após ocorrências")[2]).toEqual([
      "Preparar completar rascunho",
    ]);
    expect(no("Completar rascunho").parameters).toMatchObject({
      method: "PATCH",
      contentType: "json",
    });
    expect(saidas("Rota após completar")).toEqual([
      [RESULTADO],
      ["Preparar ocorrência"],
    ]);
    // No ramo atualizar, criar ocorrência e publicar só passando pela rota
    // completar (PATCH que mantém o rascunho).
    const semCompletar = alcancaveis("Preparar leitura do evento", [
      "Completar rascunho",
      RESULTADO,
    ]);
    for (const n of ["Criar ocorrência", "Publicar evento"]) {
      expect(semCompletar.has(n), n).toBe(false);
    }
    // A rota completar não alcança criação de evento nem a busca.
    const completar = alcancaveis("Preparar completar rascunho", [RESULTADO]);
    for (const n of ["Criar rascunho", "Buscar eventos iguais"]) {
      expect(completar.has(n), n).toBe(false);
    }
    expect(completar.has("Criar ocorrência")).toBe(true);
    expect(completar.has("Reler ocorrências")).toBe(true);
  });

  it("User-Agent identificado (navegador + farol-planilha/0.1) nos nós do Mapa e nos scripts", () => {
    for (const n of FLUXO.nodes) {
      if (n.type !== "n8n-nodes-base.httpRequest" || SHEETS.includes(n.name)) {
        continue;
      }
      const ua = (
        n.parameters.headerParameters as {
          parameters: { name: string; value: string }[];
        }
      ).parameters.find((h) => h.name === "User-Agent")?.value;
      expect(ua, n.name).toBe(UA);
    }
    for (const script of ["scripts/e2e.ts", "scripts/sondar-contrato.ts"]) {
      expect(ler(script), script).toContain(`"${UA}"`);
    }
  });

  it("os nós Code usam as fontes do pacote, sem cópia à mão", () => {
    const fonte = (c: string) => semExport(ler(c), c).trim();
    const passosFonte = fonte("n8n/passos.js");
    const codigos = FLUXO.nodes.filter((n) => n.type === "n8n-nodes-base.code");
    for (const n of codigos) {
      const js = String(n.parameters.jsCode);
      expect(js, n.name).toContain(passosFonte);
      expect(js).not.toMatch(/^\s*(?:export|import)\b/m);
    }
    // Os nós que calculam a impressão mapeiam com a mesma fonte e a mesma
    // configuração.
    for (const nome of [
      "Escolher linhas",
      "Planejar reserva",
      "Confirmar reserva",
      "Planejar gravação",
    ]) {
      const js = String(no(nome).parameters.jsCode);
      expect(js, nome).toContain(fonte("src/mapear-linha.js"));
      expect(js, nome).toContain(fonte("src/escolher-linhas.js"));
      expect(js, nome).toContain("const CONFIG = configDoMapa(LINGUAGENS);");
      expect(js, nome).toContain(
        `const LINGUAGENS = ${JSON.stringify(LINGUAGENS)};`,
      );
    }
    for (const nome of ["Planejar gravação", "Planejar restauração"]) {
      expect(String(no(nome).parameters.jsCode), nome).toContain(
        fonte("src/planejar-gravacao.js"),
      );
    }
  });

  it("montar-fluxo --check passa", () => {
    expect(montarFluxo()).toBe(TEXTO_FLUXO);
    const r = spawnSync(
      process.execPath,
      [join(RAIZ, "scripts/montar-fluxo.ts"), "--check"],
      { encoding: "utf8" },
    );
    expect(r.status, r.stderr).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Execução simulada: nós Code rodam por node:vm; HTTP vai para um Mapa falso
// e uma planilha falsa; o laço segue a semântica do Loop Over Items (v3)
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;
interface Chamada {
  no: string;
  metodo: string;
  url: string;
  corpo?: unknown;
  formulario?: string;
}
type RespostaFalsa =
  | { statusCode: number; data: string }
  | { error: { message: string; description?: string } };
type Mapa = (c: Chamada) => RespostaFalsa;

const json = (statusCode: number, corpo: unknown): RespostaFalsa => ({
  statusCode,
  data: JSON.stringify(corpo),
});
const html = (statusCode: number): RespostaFalsa => ({
  statusCode,
  data: "<html>erro</html>",
});

const AGORA = "23/12/2026 10:00:00";
const AGORA_MS = Date.parse("2026-12-23T10:00:00-03:00");
const MINUTO = 60_000;
let execucoes = 0;

/** O que o n8n dá aos nós Code além dos itens: hora e id da execução. */
interface Ambiente {
  relogio: { ms: number };
  execucao: string;
}
const ambiente = (ms = AGORA_MS): Ambiente => ({
  relogio: { ms },
  execucao: String(++execucoes),
});

/**
 * Falha de um nó HTTP sem `neverError`, na forma medida com o n8n-core 2.11.1
 * real (`NodeApiError` serializado): `message` genérica, a do Google em
 * `description`, sem o status.
 */
function comoNoN8n(r: RespostaFalsa, neverError: boolean): RespostaFalsa {
  if (neverError || !("statusCode" in r) || r.statusCode < 400) return r;
  let description: string | undefined;
  try {
    description = JSON.parse(r.data).error?.message;
  } catch {
    description = undefined;
  }
  return {
    error: {
      message: "texto genérico do n8n",
      ...(description === undefined ? {} : { description }),
    },
  };
}

/** Avalia `={{ … }}` de um parâmetro com `$json` e `$(nó)`. */
function avaliar(
  expressao: unknown,
  $json: Json,
  $: (n: string) => { first: () => { json: Json } },
): unknown {
  const m = /^=\{\{ ([\s\S]*) \}\}$/.exec(String(expressao));
  if (!m) return expressao;
  return new Function("$json", "$", `return (${m[1]});`)($json, $);
}

interface Execucao {
  fluxo?: Fluxo;
  inicio: string;
  itens: Json[];
  saidasPorNo?: Map<string, Json[]>;
  mapa?: Mapa;
  planilha?: (c: Chamada) => RespostaFalsa;
  /** Para no nó indicado (devolve os itens que chegaram a ele). */
  parar?: string;
  /** Faz o nó Code indicado lançar erro (simula falha de nó). */
  quebrar?: ((no: string) => boolean) | undefined;
  /** Hora em que a execução começa. */
  agoraMs?: number | undefined;
  /** Quanto a execução começou depois do gatilho (fila atrasada). */
  atrasoMs?: number | undefined;
  /** Quanto o relógio anda a cada chamada HTTP. */
  porChamadaMs?: number | undefined;
}

/**
 * Percorre o fluxo a partir de `inicio`. Devolve as chamadas, os itens que
 * chegaram a `parar` e o erro que parou a execução (nó sem `onError`).
 */
async function percorrer(e: Execucao) {
  const fluxo = e.fluxo ?? FLUXO;
  const nos = new Map(fluxo.nodes.map((n) => [n.name, n]));
  const saidasDe = (nome: string) =>
    (fluxo.connections[nome]?.main ?? []).map((s) => s.map((l) => l.node));
  const saidasPorNo = e.saidasPorNo ?? new Map<string, Json[]>();
  const chamadas: Chamada[] = [];
  const amb = ambiente(e.agoraMs);
  const lacos = new Map<string, { restantes: Json[]; feitos: Json[] }>();
  const $ = (outro: string) => {
    const itens = saidasPorNo.get(outro);
    if (!itens) throw new Error(`nó ${outro} não executou`);
    return {
      first: () => ({ json: itens[0] as Json }),
      all: () => itens.map((j) => ({ json: j })),
    };
  };
  let atual: string | undefined = e.inicio;
  let itens = e.itens;
  for (let passos = 0; passos < 5000 && atual; passos++) {
    if (atual === e.parar) {
      return {
        chamadas,
        chegaram: itens,
        erro: null as string | null,
        saidasPorNo,
      };
    }
    const n = nos.get(atual);
    if (!n) throw new Error(`nó ausente: ${atual}`);
    let indice = 0;
    try {
      if (n.type === "n8n-nodes-base.scheduleTrigger") {
        const disparo = amb.relogio.ms - (e.atrasoMs ?? 0);
        itens = [{ timestamp: new Date(disparo).toISOString() }];
      } else if (n.type === "n8n-nodes-base.set") {
        itens = [
          Object.fromEntries(
            (
              n.parameters.assignments as {
                assignments: { name: string; value: unknown }[];
              }
            ).assignments.map((a) => [a.name, a.value]),
          ),
        ];
      } else if (n.type === "n8n-nodes-base.code") {
        try {
          if (e.quebrar?.(n.name))
            throw new Error(`falha simulada em ${n.name}`);
          itens = await rodarCode(n.name, itens, saidasPorNo, fluxo, amb);
        } catch (erro) {
          if (n.onError !== "continueRegularOutput") throw erro;
          itens = [{ error: (erro as Error).message }];
        }
      } else if (n.type === "n8n-nodes-base.switch") {
        // Rota fora da lista só é aceitável num item de erro de nó.
        const indices = itens.map((item) => {
          if (
            !("error" in item) &&
            String(n.parameters.output).includes("$json.rota")
          ) {
            expect(
              rotasDoSwitch(n),
              `${n.name}: rota ${String(item.rota)}`,
            ).toContain(item.rota);
          }
          return Number(avaliar(n.parameters.output, item, $));
        });
        // Este fluxo nunca divide os itens entre saídas.
        expect(new Set(indices).size, n.name).toBe(1);
        indice = indices[0] as number;
      } else if (n.type === "n8n-nodes-base.splitInBatches") {
        let laco = lacos.get(n.name);
        if (!laco) {
          laco = { restantes: [...itens], feitos: [] };
          lacos.set(n.name, laco);
        } else {
          laco.feitos.push(...itens);
        }
        if (laco.restantes.length > 0) {
          itens = laco.restantes.splice(0, n.parameters.batchSize as number);
          indice = 1;
        } else {
          itens = laco.feitos;
          lacos.delete(n.name);
          indice = 0;
        }
      } else if (n.type === "n8n-nodes-base.httpRequest") {
        const p = n.parameters;
        const { neverError } = (
          p.options as { response: { response: { neverError?: boolean } } }
        ).response.response;
        const entrada = itens;
        const pedir = () =>
          entrada.map((item) => {
            const c: Chamada = {
              no: n.name,
              metodo: String(p.method),
              url: String(avaliar(p.url, item, $)),
            };
            if (p.contentType === "json") {
              c.corpo = JSON.parse(String(avaliar(p.jsonBody, item, $)));
            }
            if (p.contentType === "form-urlencoded") {
              c.formulario = String(avaliar(p.body, item, $));
            }
            chamadas.push(c);
            const destino = c.url.startsWith("https://sheets.googleapis.com/")
              ? e.planilha
              : e.mapa;
            if (!destino)
              throw new Error(`chamada inesperada: ${c.no} ${c.url}`);
            amb.relogio.ms += e.porChamadaMs ?? 0;
            return comoNoN8n(destino(c), neverError === true) as Json;
          });
        itens = pedir();
        // Como o workflow-execute do n8n: tenta de novo se o 1º item é erro.
        const vezes = n.retryOnFail ? (n.maxTries ?? 3) : 1;
        for (let t = 1; t < vezes && itens[0]?.error !== undefined; t++) {
          itens = pedir();
        }
      } else {
        throw new Error(`tipo inesperado no caminho: ${n.type}`);
      }
    } catch (erro) {
      return {
        chamadas,
        chegaram: [] as Json[],
        erro: `${n.name}: ${(erro as Error).message}`,
        saidasPorNo,
      };
    }
    saidasPorNo.set(n.name, itens);
    if (itens.length === 0) break;
    atual = saidasDe(n.name)[indice]?.[0];
  }
  return {
    chamadas,
    chegaram: [] as Json[],
    erro: null as string | null,
    saidasPorNo,
  };
}

async function rodarCode(
  nome: string,
  entrada: Json[],
  saidasPorNo: Map<string, Json[]>,
  fluxo: Fluxo = FLUXO,
  amb: Ambiente = ambiente(),
): Promise<Json[]> {
  const $now = {
    toMillis: () => amb.relogio.ms,
    setZone: (zona: string) => ({
      toFormat: (formato: string) => {
        expect([zona, formato]).toEqual([
          "America/Fortaleza",
          "dd/MM/yyyy HH:mm:ss",
        ]);
        // Fortaleza é UTC−3, sem horário de verão.
        const local = new Date(amb.relogio.ms - 180 * MINUTO).toISOString();
        const [dia = "", hora = ""] = local.split("T");
        return `${dia.split("-").reverse().join("/")} ${hora.slice(0, 8)}`;
      },
    }),
  };
  const $execution = { id: amb.execucao };
  const $input = {
    first: () => ({ json: entrada[0] }),
    all: () => entrada.map((j) => ({ json: j })),
  };
  const $ = (outro: string) => {
    const itens = saidasPorNo.get(outro);
    if (!itens) throw new Error(`${nome}: nó ${outro} não executou`);
    return {
      first: () => ({ json: itens[0] }),
      all: () => itens.map((j) => ({ json: j })),
    };
  };
  const n = fluxo.nodes.find((x) => x.name === nome);
  if (!n) throw new Error(`nó ausente: ${nome}`);
  const itens = (await runInNewContext(
    `(async () => {\n${String(n.parameters.jsCode)}\n})()`,
    { $input, $, $now, $execution },
  )) as { json: Json }[];
  // Normaliza objetos de outro realm.
  return JSON.parse(JSON.stringify(itens.map((i) => i.json))) as Json[];
}

/**
 * Executa o ramo do Mapa para uma entrada (CONTRATO §1), de `Iniciar envio`
 * até `Resultado do envio`; devolve a resposta e as chamadas.
 */
async function executar(corpo: Json, mapa: Mapa = () => json(500, {})) {
  const mapeada = mapearLinha(
    corpo as unknown as Parameters<typeof mapearLinha>[0],
    CONFIG,
  );
  const r = await percorrer({
    inicio: "Iniciar envio",
    itens: [{ item: { numeroLinha: 7, entrada: corpo, mapa: mapeada } }],
    mapa,
    parar: RESULTADO,
  });
  expect(r.erro).toBeNull();
  expect(r.chegaram).toHaveLength(1);
  return { resposta: r.chegaram[0]?.resposta as Json, chamadas: r.chamadas };
}

function linhaValida(sobrepor: Record<string, string> = {}) {
  return {
    publicado: "FALSE",
    Validação: "Validado",
    Status: "Ok",
    "Nome (até 110 caracteres)": "Pré-carnaval das luzes",
    "Nome do Artista": "Icaro Eloi",
    "Descrição curta (até 900 caracteres)": "A contagem regressiva.",
    Frequencia: "uma vez",
    "Data inicial": "30/01/27",
    "Data final": "",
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

function corpo(sobrepor: Record<string, string> = {}, modo = "publicar"): Json {
  return {
    versao: 1,
    modo,
    numeroLinha: 7,
    linha: linhaValida(sobrepor),
    espacos: [{ nome: "The Lights", idMapa: "8220" }],
  };
}

const DONO = 171686;
const ID = 50001;

/** Mapa falso coerente: cria, lê, publica; `sobrepor` troca respostas. */
function mapaFalso(
  sobrepor: Partial<Record<string, (c: Chamada) => RespostaFalsa>> = {},
): Mapa {
  const regra = { startsOn: "2027-01-30", startsAt: "19:00", spaceId: "8220" };
  const padrao: Record<string, (c: Chamada) => RespostaFalsa> = {
    "Buscar eventos iguais": () => json(200, []),
    "Ocorrências dos candidatos": () => json(200, []),
    "Criar rascunho": () => json(200, { id: ID }),
    "Criar ocorrência": () => json(200, { id: 900 }),
    "Reler ocorrências": () => json(200, [{ id: 900, rule: regra }]),
    "Ler dono antes de publicar": () =>
      json(200, [{ id: ID, owner: DONO, status: 0 }]),
    "Publicar evento": () => json(200, { id: ID, status: 1 }),
    "Ler evento existente": () =>
      json(200, [{ id: ID, owner: { id: DONO }, status: 1 }]),
    "Ler ocorrências do evento": () =>
      json(200, [{ id: 900, rule: JSON.stringify(regra) }]),
    "Atualizar evento": () => json(200, { id: ID }),
    "Atualizar ocorrência": () => json(200, { id: 900 }),
    "Completar rascunho": () => json(200, { id: ID }),
  };
  return (c) => {
    const f = sobrepor[c.no] ?? padrao[c.no];
    if (!f) throw new Error(`chamada inesperada: ${c.no}`);
    return f(c);
  };
}

const nos = (r: { chamadas: Chamada[] }) => r.chamadas.map((c) => c.no);

describe("execução simulada — criar", () => {
  it("rascunho → ocorrência → confere dono → publica", async () => {
    const r = await executar(corpo(), mapaFalso());
    expect(r.resposta).toMatchObject({ situacao: "criado", id: ID, erros: [] });
    expect(nos(r)).toEqual([
      "Buscar eventos iguais",
      "Criar rascunho",
      "Criar ocorrência",
      "Ler dono antes de publicar",
      "Publicar evento",
    ]);
    const [busca, rascunho, ocorrencia, , publicar] = r.chamadas;
    const q = new URL(String(busca?.url)).searchParams;
    expect(q.get("name")).toBe("EQ(Pré-carnaval das luzes)");
    expect(q.get("owner")).toBe("EQ(171686)");
    expect(rascunho).toMatchObject({
      metodo: "POST",
      url: "https://mapacultural.secult.ce.gov.br/event/index",
    });
    expect(rascunho?.corpo).toMatchObject({
      status: 0,
      ownerId: 171686,
      projectId: 7203,
    });
    expect(ocorrencia?.url).toBe(
      "https://mapacultural.secult.ce.gov.br/eventOccurrence/index",
    );
    const form = new URLSearchParams(String(ocorrencia?.formulario));
    expect(form.get("eventId")).toBe(String(ID));
    expect(form.get("spaceId")).toBe("8220");
    expect(form.get("startsOn")).toBe("2027-01-30");
    expect(form.get("endsAt")).toBe("20:30");
    expect(publicar).toMatchObject({
      metodo: "PATCH",
      url: `https://mapacultural.secult.ce.gov.br/event/single/${ID}`,
      corpo: { status: 1 },
    });
  });

  it("modo rascunho não publica", async () => {
    const r = await executar(corpo({}, "rascunho"), mapaFalso());
    expect(r.resposta).toMatchObject({ situacao: "criado", id: ID });
    expect(nos(r)).not.toContain("Publicar evento");
  });

  it("semanal manda day[i]=on no formulário", async () => {
    const r = await executar(
      corpo({
        Frequencia: "semanal",
        "Data final": "27/02/27",
        // Na semanal o mapeamento lê as sete colunas de dia (M6).
        Seg: "",
        Ter: "",
        Qua: "x",
        Qui: "",
        Sex: "x",
        Sáb: "",
        Dom: "",
      }),
      mapaFalso(),
    );
    const form = new URLSearchParams(
      String(r.chamadas.find((c) => c.no === "Criar ocorrência")?.formulario),
    );
    expect(form.get("frequency")).toBe("weekly");
    expect(form.get("day[3]")).toBe("on");
    expect(form.get("day[5]")).toBe("on");
  });

  it("ocorrência recusada: devolve erro com o ID e não publica", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({
        "Criar ocorrência": () =>
          json(400, { error: true, data: { price: "obrigatório" } }),
      }),
    );
    expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
    expect(nos(r)).not.toContain("Publicar evento");
    expect(nos(r)).not.toContain("Reler ocorrências");
    // M1: a mensagem aponta o caminho que funciona (editar a linha de novo).
    const [erro] = r.resposta.erros as { mensagem: string }[];
    expect(erro?.mensagem).toMatch(
      /a leitura seguinte reenvia com este ID e cria a ocorrência que falta/,
    );
    expect(erro?.mensagem).not.toMatch(/reenvie com este ID/);
  });

  it("L8: 2xx com JSON sem id na ocorrência relê em vez de recusar", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({ "Criar ocorrência": () => json(200, {}) }),
    );
    expect(nos(r)).toEqual([
      "Buscar eventos iguais",
      "Criar rascunho",
      "Criar ocorrência",
      "Reler ocorrências",
      "Ler dono antes de publicar",
      "Publicar evento",
    ]);
    expect(r.resposta).toMatchObject({ situacao: "criado", id: ID });
  });

  it("L8: 2xx com JSON sem id no rascunho é estado desconhecido, não recusa", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({ "Criar rascunho": () => json(200, {}) }),
    );
    expect(r.resposta).toMatchObject({ situacao: "erro", id: null });
    const [erro] = r.resposta.erros as { mensagem: string }[];
    expect(erro?.mensagem).toMatch(/pode ter sido criado mesmo assim/);
    expect(erro?.mensagem).not.toMatch(/Nada foi criado/);
    expect(nos(r)).toEqual(["Buscar eventos iguais", "Criar rascunho"]);
  });

  it("resposta sem JSON na ocorrência: relê; com 1 ocorrência segue e publica", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({ "Criar ocorrência": () => html(404) }),
    );
    expect(nos(r)).toEqual([
      "Buscar eventos iguais",
      "Criar rascunho",
      "Criar ocorrência",
      "Reler ocorrências",
      "Ler dono antes de publicar",
      "Publicar evento",
    ]);
    expect(r.resposta).toMatchObject({ situacao: "criado", id: ID });
  });

  it("resposta sem JSON e releitura sem ocorrência: erro com ID, sem reenviar", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({
        "Criar ocorrência": () => ({ error: { message: "timeout" } }),
        "Reler ocorrências": () => json(200, []),
      }),
    );
    expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
    expect(nos(r).filter((n) => n === "Criar ocorrência")).toHaveLength(1);
    expect(nos(r)).not.toContain("Publicar evento");
  });

  it("evento igual já existe (mesmo nome, data, hora e espaço): adota o ID", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({
        "Buscar eventos iguais": () =>
          json(200, [
            { id: 70, name: "Pré-carnaval das luzes", status: 0, owner: DONO },
            { id: 71, name: "Pré-carnaval das luzes", status: 1, owner: DONO },
          ]),
        "Ocorrências dos candidatos": (c) =>
          c.url.includes("EQ(70)")
            ? json(200, [
                {
                  id: 1,
                  rule: {
                    startsOn: "2027-01-30",
                    startsAt: "19:00",
                    spaceId: 8220,
                  },
                },
              ])
            : json(200, [
                {
                  id: 2,
                  rule: {
                    startsOn: "2026-05-01",
                    startsAt: "19:00",
                    spaceId: 8220,
                  },
                },
              ]),
        "Ler dono antes de publicar": () =>
          json(200, [{ id: 70, owner: DONO, status: 0 }]),
      }),
    );
    expect(r.resposta).toMatchObject({ situacao: "criado", id: 70 });
    expect(nos(r)).not.toContain("Criar rascunho");
    expect(nos(r)).toContain("Publicar evento");
  });

  it("M2: mesmo nome, data e espaço em outra hora não é adotado: cria outro", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({
        "Buscar eventos iguais": () =>
          json(200, [
            { id: 70, name: "Pré-carnaval das luzes", status: 1, owner: DONO },
          ]),
        "Ocorrências dos candidatos": () =>
          json(200, [
            {
              id: 1,
              rule: {
                startsOn: "2027-01-30",
                startsAt: "15:00",
                spaceId: 8220,
              },
            },
          ]),
      }),
    );
    expect(r.resposta).toMatchObject({ situacao: "criado", id: ID });
    expect(nos(r)).toContain("Criar rascunho");
    const ocorrencia = r.chamadas.find((c) => c.no === "Criar ocorrência");
    expect(new URLSearchParams(ocorrencia?.formulario).get("startsAt")).toBe(
      "19:00",
    );
  });

  it("M4: rascunho do mesmo nome sem ocorrência: erro com os IDs, sem criar outro", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({
        "Buscar eventos iguais": () =>
          json(200, [
            { id: 70, name: "Pré-carnaval das luzes", status: 0, owner: DONO },
            { id: 72, name: "Pré-carnaval das luzes", status: 0, owner: DONO },
            { id: 71, name: "Pré-carnaval das luzes", status: 1, owner: DONO },
          ]),
        // 70 e 72 sem ocorrência (rascunhos órfãos); 71 é outra sessão.
        "Ocorrências dos candidatos": (c) =>
          c.url.includes("EQ(71)")
            ? json(200, [
                {
                  id: 2,
                  rule: {
                    startsOn: "2026-05-01",
                    startsAt: "19:00",
                    spaceId: 8220,
                  },
                },
              ])
            : json(200, []),
      }),
    );
    expect(r.resposta).toMatchObject({ situacao: "erro", id: null });
    const [erro] = r.resposta.erros as { campo: string; mensagem: string }[];
    expect(erro?.campo).toBe("ID no Mapa");
    expect(erro?.mensagem).toMatch(/rascunhos 70, 72 com este nome/);
    for (const n of CRIACAO) expect(nos(r)).not.toContain(n);
  });

  it("M4: publicado sem ocorrência não é rascunho órfão (segue criando)", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({
        "Buscar eventos iguais": () =>
          json(200, [
            { id: 71, name: "Pré-carnaval das luzes", status: 1, owner: DONO },
          ]),
        "Ocorrências dos candidatos": () => json(200, []),
      }),
    );
    expect(r.resposta).toMatchObject({ situacao: "criado", id: ID });
    expect(nos(r)).toContain("Criar rascunho");
  });

  it("L4: evento adotado já publicado, em modo rascunho, não é dito rascunho", async () => {
    const r = await executar(
      corpo({}, "rascunho"),
      mapaFalso({
        "Buscar eventos iguais": () =>
          json(200, [
            { id: 71, name: "Pré-carnaval das luzes", status: 1, owner: DONO },
          ]),
        "Ocorrências dos candidatos": () =>
          json(200, [
            {
              id: 2,
              rule: {
                startsOn: "2027-01-30",
                startsAt: "19:00",
                spaceId: 8220,
              },
            },
          ]),
      }),
    );
    expect(r.resposta).toMatchObject({ situacao: "criado", id: 71 });
    const avisos = (r.resposta.avisos as string[]).join("\n");
    expect(avisos).not.toMatch(/ficou em rascunho/);
    expect(avisos).toMatch(/já estava publicado e continua publicado/);
    expect(nos(r)).not.toContain("Publicar evento");
  });

  it("dois eventos iguais: erro sem criar", async () => {
    const igual = json(200, [
      {
        id: 1,
        rule: { startsOn: "2027-01-30", startsAt: "19:00", spaceId: "8220" },
      },
    ]);
    const r = await executar(
      corpo(),
      mapaFalso({
        "Buscar eventos iguais": () =>
          json(200, [
            { id: 70, name: "Pré-carnaval das luzes", status: 1, owner: DONO },
            { id: 71, name: "Pré-carnaval das luzes", status: 1, owner: DONO },
          ]),
        "Ocorrências dos candidatos": () => igual,
      }),
    );
    expect(r.resposta).toMatchObject({ situacao: "erro", id: null });
    expect(nos(r)).not.toContain("Criar rascunho");
  });

  it("busca falhou: erro sem criar", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({ "Buscar eventos iguais": () => html(502) }),
    );
    expect(r.resposta).toMatchObject({ situacao: "erro", id: null });
    expect(nos(r)).toEqual(["Buscar eventos iguais"]);
  });

  it("dono diferente antes de publicar: erro com ID, sem PATCH", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({
        "Ler dono antes de publicar": () =>
          json(200, [{ id: ID, owner: 4, status: 0 }]),
      }),
    );
    expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
    expect(nos(r)).not.toContain("Publicar evento");
  });

  it("publicação falhou: erro com ID", async () => {
    const r = await executar(
      corpo(),
      mapaFalso({ "Publicar evento": () => json(403, { error: true }) }),
    );
    expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
  });
});

describe("execução simulada — atualizar", () => {
  const comId = (modo = "publicar") =>
    corpo({ "ID no Mapa": String(ID) }, modo);

  it("confere dono, lê a ocorrência única, PATCH do evento e edita a ocorrência", async () => {
    const r = await executar(comId(), mapaFalso());
    expect(r.resposta).toMatchObject({
      situacao: "atualizado",
      id: ID,
      erros: [],
    });
    expect(nos(r)).toEqual([
      "Ler evento existente",
      "Ler ocorrências do evento",
      "Atualizar evento",
      "Atualizar ocorrência",
    ]);
    const [, , evento, ocorrencia] = r.chamadas;
    expect(evento).toMatchObject({
      metodo: "PATCH",
      url: `https://mapacultural.secult.ce.gov.br/event/single/${ID}`,
    });
    expect(evento?.corpo).toMatchObject({ status: 1 });
    expect(evento?.corpo).not.toHaveProperty("ownerId");
    expect(ocorrencia?.url).toBe(
      "https://mapacultural.secult.ce.gov.br/eventOccurrence/edit/900",
    );
  });

  for (const status of [401, 403]) {
    it(`ID alheio (${status}): erro e nunca cria`, async () => {
      const r = await executar(
        comId(),
        mapaFalso({ "Ler evento existente": () => json(status, {}) }),
      );
      expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
      expect(nos(r)).toEqual(["Ler evento existente"]);
    });
  }

  it("evento de outro dono ou inexistente: erro sem tocar no Mapa", async () => {
    for (const lido of [[{ id: ID, owner: 4, status: 1 }], []]) {
      const r = await executar(
        comId(),
        mapaFalso({ "Ler evento existente": () => json(200, lido) }),
      );
      expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
      expect(nos(r)).toEqual(["Ler evento existente"]);
    }
  });

  it("0 ocorrências com evento publicado, ou 2+: erro pedindo ajuste manual, nada alterado", async () => {
    const casos: [number, unknown[]][] = [
      [1, []],
      [0, [{ id: 1 }, { id: 2 }]],
      [1, [{ id: 1 }, { id: 2 }]],
    ];
    for (const [status, lidas] of casos) {
      const r = await executar(
        comId(),
        mapaFalso({
          "Ler evento existente": () =>
            json(200, [{ id: ID, owner: DONO, status }]),
          "Ler ocorrências do evento": () => json(200, lidas),
        }),
      );
      expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
      expect(nos(r)).toEqual([
        "Ler evento existente",
        "Ler ocorrências do evento",
      ]);
      const erros = r.resposta.erros as { mensagem: string }[];
      expect(erros[0]?.mensagem).toMatch(/Ajuste à mão/);
    }
  });

  describe("M1: rota completar (rascunho do dono com 0 ocorrências)", () => {
    const rascunhoSemOcorrencia = (
      sobrepor: Partial<Record<string, (c: Chamada) => RespostaFalsa>> = {},
    ) =>
      mapaFalso({
        "Ler evento existente": () =>
          json(200, [{ id: ID, owner: DONO, status: 0 }]),
        "Ler ocorrências do evento": () => json(200, []),
        ...sobrepor,
      });

    it("aplica a linha mantendo o rascunho, cria a ocorrência e publica", async () => {
      const r = await executar(comId(), rascunhoSemOcorrencia());
      expect(nos(r)).toEqual([
        "Ler evento existente",
        "Ler ocorrências do evento",
        "Completar rascunho",
        "Criar ocorrência",
        "Ler dono antes de publicar",
        "Publicar evento",
      ]);
      const [, , completar, ocorrencia, , publicar] = r.chamadas;
      expect(completar).toMatchObject({
        metodo: "PATCH",
        url: `https://mapacultural.secult.ce.gov.br/event/single/${ID}`,
      });
      expect(completar?.corpo).toMatchObject({
        name: "Pré-carnaval das luzes",
        status: 0,
      });
      expect(completar?.corpo).not.toHaveProperty("ownerId");
      const form = new URLSearchParams(String(ocorrencia?.formulario));
      expect(form.get("eventId")).toBe(String(ID));
      expect(form.get("spaceId")).toBe("8220");
      expect(publicar?.corpo).toEqual({ status: 1 });
      expect(r.resposta).toMatchObject({
        situacao: "atualizado",
        id: ID,
        erros: [],
      });
      expect((r.resposta.avisos as string[]).join("\n")).toMatch(
        /ocorrência que faltava foi criada/,
      );
    });

    it("modo rascunho: status 0 explícito no PATCH e não publica", async () => {
      const r = await executar(comId("rascunho"), rascunhoSemOcorrencia());
      expect(nos(r)).toEqual([
        "Ler evento existente",
        "Ler ocorrências do evento",
        "Completar rascunho",
        "Criar ocorrência",
      ]);
      expect(r.chamadas[2]?.corpo).toMatchObject({ status: 0 });
      expect(r.resposta).toMatchObject({ situacao: "atualizado", id: ID });
      expect((r.resposta.avisos as string[]).join("\n")).toMatch(
        /ficou em rascunho/,
      );
    });

    it("resposta sem JSON na ocorrência: relê sem depender de busca e segue", async () => {
      const r = await executar(
        comId(),
        rascunhoSemOcorrencia({ "Criar ocorrência": () => html(404) }),
      );
      expect(nos(r)).toEqual([
        "Ler evento existente",
        "Ler ocorrências do evento",
        "Completar rascunho",
        "Criar ocorrência",
        "Reler ocorrências",
        "Ler dono antes de publicar",
        "Publicar evento",
      ]);
      expect(r.resposta).toMatchObject({ situacao: "atualizado", id: ID });
    });

    it("releitura com ocorrência em outra hora não confere: erro, nada reenviado", async () => {
      const r = await executar(
        comId(),
        rascunhoSemOcorrencia({
          "Criar ocorrência": () => html(404),
          "Reler ocorrências": () =>
            json(200, [
              {
                id: 900,
                rule: {
                  startsOn: "2027-01-30",
                  startsAt: "15:00",
                  spaceId: "8220",
                },
              },
            ]),
        }),
      );
      expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
      expect(nos(r).filter((n) => n === "Criar ocorrência")).toHaveLength(1);
      expect(nos(r)).not.toContain("Publicar evento");
    });

    it("ocorrência recusada de novo: erro com o ID, sem publicar", async () => {
      const r = await executar(
        comId(),
        rascunhoSemOcorrencia({
          "Criar ocorrência": () =>
            json(400, { error: true, data: { space: "obrigatório" } }),
        }),
      );
      expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
      expect(nos(r)).not.toContain("Publicar evento");
      expect((r.resposta.erros as { mensagem: string }[])[0]?.mensagem).toMatch(
        /a leitura seguinte reenvia com este ID/,
      );
    });

    it("PATCH do rascunho falhou: erro e a ocorrência não é criada", async () => {
      const r = await executar(
        comId(),
        rascunhoSemOcorrencia({ "Completar rascunho": () => html(502) }),
      );
      expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
      expect(nos(r)).not.toContain("Criar ocorrência");
    });

    it("evento de outro dono em rascunho sem ocorrência: erro antes de completar", async () => {
      const r = await executar(
        comId(),
        rascunhoSemOcorrencia({
          "Ler evento existente": () =>
            json(200, [{ id: ID, owner: 4, status: 0 }]),
        }),
      );
      expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
      expect(nos(r)).toEqual(["Ler evento existente"]);
    });
  });

  it("M7: modo rascunho manda o PATCH sem status e avisa conforme a situação real", async () => {
    for (const [status, aviso] of [
      [1, /já estava publicado e continua publicado/],
      [0, /ficou em rascunho/],
    ] as const) {
      const r = await executar(
        comId("rascunho"),
        mapaFalso({
          "Ler evento existente": () =>
            json(200, [{ id: ID, owner: DONO, status }]),
        }),
      );
      expect(r.chamadas[2]?.no).toBe("Atualizar evento");
      expect(r.chamadas[2]?.corpo).not.toHaveProperty("status");
      expect(r.resposta).toMatchObject({ situacao: "atualizado" });
      expect((r.resposta.avisos as string[]).join("\n")).toMatch(aviso);
    }
  });

  it("falha ao editar a ocorrência: erro com ID", async () => {
    const r = await executar(
      comId(),
      mapaFalso({ "Atualizar ocorrência": () => html(404) }),
    );
    expect(r.resposta).toMatchObject({ situacao: "erro", id: ID });
  });
});

describe("execução simulada — sem chamar o Mapa", () => {
  it("linha inválida: recusado com erro por campo e nenhuma chamada", async () => {
    const r = await executar(corpo({ "Hora inicial": "A confirmar" }));
    expect(r.resposta).toMatchObject({ situacao: "recusado", id: null });
    expect((r.resposta.erros as { campo: string }[])[0]?.campo).toBe(
      "Hora inicial",
    );
    expect(r.chamadas).toEqual([]);
  });

  it("coluna A marcada sem ID: recusado", async () => {
    const r = await executar(corpo({ publicado: "TRUE" }));
    expect(r.resposta).toMatchObject({ situacao: "recusado" });
    expect(r.chamadas).toEqual([]);
  });

  it("Validação = PUBLICADO sem ID, coluna A desmarcada: recusado", async () => {
    const r = await executar(
      corpo({ publicado: "FALSE", Validação: "PUBLICADO" }),
    );
    expect(r.resposta).toMatchObject({
      situacao: "recusado",
      erros: [
        {
          campo: "ID no Mapa",
          mensagem: expect.stringContaining("(Validação = PUBLICADO)"),
        },
      ],
    });
    expect(r.chamadas).toEqual([]);
  });

  it("Publicar diferente de sim: recusado sem chamada", async () => {
    const r = await executar(corpo({ Publicar: "" }));
    expect(r.resposta).toMatchObject({ situacao: "recusado", id: null });
    expect(r.chamadas).toEqual([]);
  });

  it("versão desconhecida: recusado", async () => {
    const r = await executar({ ...corpo(), versao: 2 });
    expect(r.resposta).toMatchObject({ situacao: "recusado" });
    expect(r.chamadas).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// O nó Code devolve o mesmo que mapearLinha importado, linha a linha da amostra
// ---------------------------------------------------------------------------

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
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ",") {
      linha.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && conteudo.charAt(i + 1) === "\n") i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else campo += c;
  }
  if (campo !== "" || linha.length > 0) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas;
}

describe("nós Escolher linhas e Iniciar envio por node:vm", () => {
  type Item = {
    numeroLinha: number;
    entrada: Parameters<typeof mapearLinha>[0];
    mapa: ReturnType<typeof mapearLinha>;
  };

  it("cada linha da amostra segue para o ramo com o mesmo mapeamento do import", async () => {
    const acoes = new Set<string>();
    const vistas = new Set<number>();
    const total = CORPO_AMOSTRA.length;
    for (let de = 0; de < total; de += 20) {
      const abas = planilhaDaAmostra((i) => i >= de && i < de + 20);
      const leitura = prepararLeitura({
        planilhaId: PLANILHA,
        modo: "publicar",
      });
      const resposta = sheetsFalso(abas)({
        no: "Ler planilha",
        metodo: "GET",
        url: leitura.req.url,
      });
      const saidasPorNo = new Map([
        ["Preparar leitura", [leitura as unknown as Json]],
      ]);
      const escolhidas = await rodarCode(
        "Escolher linhas",
        [resposta as Json],
        saidasPorNo,
      );
      for (const escolhida of escolhidas) {
        const item = escolhida.item as Item;
        const esperado = mapearLinha(item.entrada, CONFIG);
        expect(item.mapa).toEqual(JSON.parse(JSON.stringify(esperado)));
        const [saida] = await rodarCode(
          "Iniciar envio",
          [{ item }],
          saidasPorNo,
        );
        expect(saida).toEqual(
          JSON.parse(
            JSON.stringify(aposMapear(item.entrada, esperado, 171686)),
          ),
        );
        acoes.add(esperado.acao);
        vistas.add(item.numeroLinha);
      }
    }
    expect(acoes).toEqual(new Set(["criar", "recusar"]));
    expect(vistas.size).toBe(total);
  });
});

describe("verificar-segredos (valores fictícios)", () => {
  // Montado em tempo de execução para que este arquivo não contenha um JWT.
  const b64 = (o: unknown) =>
    Buffer.from(JSON.stringify(o)).toString("base64url");
  const jwtFicticio = `${b64({ typ: "JWT", alg: "HS256" })}.${b64({ tm: "1", pk: "farol-pk-teste" })}.YXNzaW5hdHVyYQ`;
  const jwtReal = `${b64({ typ: "JWT", alg: "HS256" })}.${b64({ tm: "1", pk: "outra" })}.YXNzaW5hdHVyYQ`;

  it("acusa JWT fora da lista de vetores e aceita o fictício na lista", () => {
    expect(achadosNoTexto("n8n/x.json", jwtFicticio, [])).toHaveLength(1);
    expect(achadosNoTexto("test/jwt.test.ts", jwtFicticio, [])).toEqual([]);
    expect(achadosNoTexto("test/jwt.test.ts", jwtReal, [])).toHaveLength(1);
  });

  it("acusa valor literal de header e aceita referência", () => {
    // Nomes montados em tempo de execução para que este arquivo passe na
    // própria verificação.
    const auth = ["Author", "ization"].join("");
    const chaveN8n = ["X-N8N", "API-KEY"].join("-");
    const literal = `{ "name": "${auth}", "value": "abc123456" }`;
    expect(achadosNoTexto("a.json", literal, [])).toHaveLength(1);
    expect(
      achadosNoTexto("a.ts", `headers: { "${chaveN8n}": "abc" }`, []),
    ).toHaveLength(1);
    expect(
      achadosNoTexto("a.ts", `headers: { "${chaveN8n}": apiKey }`, []),
    ).toEqual([]);
    expect(achadosNoTexto("a.md", `\`${auth}: <token>\``, [])).toEqual([]);
  });

  it("acusa chave privada em PEM, campo de chave de conta de serviço e valores do JSON da conta", () => {
    const pem = ["-----BEGIN", "PRIVATE", "KEY-----"].join(" ");
    expect(achadosNoTexto("a.md", `x\n${pem}\n`, [])).toEqual([
      { arquivo: "a.md", linha: 2, tipo: "chave privada em PEM" },
    ]);
    const campo = `{ "${["private", "key"].join("_")}": "x" }`;
    expect(achadosNoTexto("a.json", campo, [])).toEqual([
      {
        arquivo: "a.json",
        linha: 1,
        tipo: "campo de chave privada de conta de serviço",
      },
    ]);
    // Conta fictícia: os valores lidos do JSON viram comparações em memória.
    const corpoChave = "QUJD".repeat(16);
    const conta = JSON.stringify({
      type: "service_account",
      private_key_id: "id-da-chave-ficticia-123",
      client_email: "farol-teste@projeto-ficticio.iam.gserviceaccount.com",
      private_key: `cabecalho\n${corpoChave}\nrodape\n`,
    });
    const valores = valoresDaContaDeServico(conta);
    expect(valores).toEqual([
      "id-da-chave-ficticia-123",
      "farol-teste@projeto-ficticio.iam.gserviceaccount.com",
      corpoChave,
    ]);
    expect(
      achadosNoTexto("a.ts", `const c = "${corpoChave}";`, valores),
    ).toHaveLength(1);
    expect(valoresDaContaDeServico("não é JSON")).toEqual([]);
  });

  it("acusa valor do .env", () => {
    expect(
      achadosNoTexto("a.md", "linha\nchave-ficticia-1234\n", [
        "chave-ficticia-1234",
      ]),
    ).toEqual([
      { arquivo: "a.md", linha: 2, tipo: "valor do .env (chave nº 1)" },
    ]);
  });

  it("L5: varre também os novos ou alterados fora do pacote (git status)", () => {
    const status = [
      "?? docs/adr/0014-escrita-no-mapa-ce-pela-planilha.md",
      " M docs/README.md",
      "?? docs/plans/2026-12-23-plano-planilha-n8n-mapa-ce.md",
      "?? workers/planilha-mapas-ce/src/mapear-linha.js",
      " M workers/planilha-mapas-ce/n8n/passos.js",
      "R  docs/novo.md",
      "docs/velho.md",
      "",
    ].join("\0");
    expect(alteradosForaDoPacote(status, "workers/planilha-mapas-ce/")).toEqual(
      [
        "docs/adr/0014-escrita-no-mapa-ce-pela-planilha.md",
        "docs/README.md",
        "docs/plans/2026-12-23-plano-planilha-n8n-mapa-ce.md",
        "docs/novo.md",
      ],
    );
  });
});

// ---------------------------------------------------------------------------
// Scripts que falam com o n8n ou o Mapa ao vivo (nunca executados aqui)
// ---------------------------------------------------------------------------

describe("scripts de tráfego vivo", () => {
  const VIVOS = [
    "scripts/implantar.ts",
    "scripts/e2e.ts",
    "scripts/sondar-contrato.ts",
  ];

  it("exigem --autorizado antes de ler .env ou chamar a rede", () => {
    for (const script of VIVOS) {
      const fonte = ler(script);
      const guarda = fonte.search(
        /if \((?:EH_PRINCIPAL && )?!argv\.includes\("--autorizado"\)\) \{\n[^}]*exit\(2\);/,
      );
      expect(guarda, script).toBeGreaterThan(0);
      const primeiroAcesso = fonte.search(/\breadFile(?:Sync)?\(|\bfetch\(/);
      expect(primeiroAcesso, script).toBeGreaterThan(guarda);
    }
  });

  it("implantar.ts sem --autorizado sai 2 sem ler .env nem usar a rede", () => {
    // Permissões do Node: lê só o pacote, sem rede; HOME vazio por garantia.
    const casa = mkdtempSync(join(tmpdir(), "farol-implantar-"));
    try {
      const r = spawnSync(
        process.execPath,
        [
          "--permission",
          `--allow-fs-read=${RAIZ}`,
          join(RAIZ, "scripts/implantar.ts"),
        ],
        { encoding: "utf8", env: { ...process.env, HOME: casa } },
      );
      expect(r.status, r.stderr).toBe(2);
      expect(r.stderr).toMatch(/--autorizado/);
      expect(r.stdout).toBe("");
    } finally {
      rmSync(casa, { recursive: true });
    }
  });

  it("L6: PATCH de credencial que falha para com erro, sem criar outra", async () => {
    const chamadas: string[] = [];
    const api = async (metodo: string, caminho: string) => {
      chamadas.push(`${metodo} ${caminho}`);
      return metodo === "PATCH"
        ? { status: 500, json: null }
        : { status: 200, json: { id: "nova" } };
    };
    const credenciais = [
      {
        nome: "Mapa CE — token do aplicativo",
        tipo: "httpHeaderAuth",
        dados: { name: "h", value: "v" },
      },
    ];
    await expect(
      salvarCredenciais(
        api,
        credenciais,
        new Map([["Mapa CE — token do aplicativo", "antiga"]]),
      ),
    ).rejects.toThrow(/não foi atualizada \(HTTP 500\)/);
    expect(chamadas).toEqual(["PATCH /credentials/antiga"]);
    // Sem credencial em uso, cria.
    chamadas.length = 0;
    const ids = await salvarCredenciais(api, credenciais, new Map());
    expect(chamadas).toEqual(["POST /credentials"]);
    expect(ids.get("Mapa CE — token do aplicativo")).toBe("nova");
  });

  it("L7: o e2e atualizar confere preço e descrição em rule, não nas colunas soltas", () => {
    const esperado = {
      startsAt: "20:15",
      endsAt: "21:45",
      price: "pago",
      hora: "20:15",
    };
    const regraNova = {
      startsAt: "20:15",
      endsAt: "21:45",
      price: "pago",
      description: "Dia 21 de fevereiro de 2027 às 20:15",
    };
    // As colunas soltas ficam com o valor da criação: não contam.
    const lida = {
      id: 1,
      price: "gratuito",
      description: "Dia 21 de fevereiro de 2027 às 19:00",
      rule: JSON.stringify(regraNova),
    };
    expect(
      conferenciasDaOcorrencia([lida], esperado).every(([, ok]) => ok),
    ).toBe(true);
    const velha = { ...lida, rule: { ...regraNova, price: "gratuito" } };
    expect(
      conferenciasDaOcorrencia([velha], esperado)
        .filter(([, ok]) => !ok)
        .map(([rotulo]) => rotulo),
    ).toEqual(["preço novo lido de volta (rule.price)"]);
  });
});

// ---------------------------------------------------------------------------
// implantar.ts: argumentos, credenciais e fluxo preparado (sem rede)
// ---------------------------------------------------------------------------

describe("implantar.ts (sem rede)", () => {
  it("exige --planilha e --modo rascunho|publicar; abas com padrão", () => {
    expect(lerOpcoes(["--modo", "rascunho"])).toMatch(/--planilha/);
    expect(lerOpcoes(["--planilha", PLANILHA])).toMatch(/--modo/);
    expect(lerOpcoes(["--planilha", PLANILHA, "--modo", "teste"])).toMatch(
      /--modo/,
    );
    expect(
      lerOpcoes([
        "--planilha",
        PLANILHA,
        "--modo",
        "publicar",
        "--credencial-google",
      ]),
    ).toMatch(/--credencial-google/);
    expect(
      lerOpcoes([
        "--autorizado",
        "--planilha",
        PLANILHA,
        "--modo",
        "publicar",
        "--credencial-google",
        "abc",
        "--aba-registro",
        "Log",
        "--ativar",
      ]),
    ).toEqual({
      planilha: PLANILHA,
      modo: "publicar",
      abaEventos: "Eventos",
      abaEspacos: "Espaço",
      abaRegistro: "Log",
      credencialGoogle: "abc",
      ativar: true,
    });
  });

  it("prepara o fluxo em memória: configuração, credencial do Google (conta de serviço ou OAuth) e ids do Mapa, sem sobrar marcador", () => {
    const antes = JSON.stringify(FLUXO);
    for (const google of [
      GOOGLE,
      { id: "o1", name: "Google Sheets OAuth", type: "googleSheetsOAuth2Api" },
      { id: "o2", name: "Google Drive OAuth", type: "googleDriveOAuth2Api" },
    ]) {
      const f = prepararFluxo(
        FLUXO as unknown as FluxoImplantar,
        {
          planilha: PLANILHA,
          modo: "publicar",
          abaEventos: "Eventos",
          abaEspacos: "Espaço",
          abaRegistro: "Envios do Mapa",
        },
        google,
        new Map([[CRED_MAPA, "m1"]]),
      );
      const texto = JSON.stringify(f);
      for (const m of Object.values(MARCADORES)) expect(texto).not.toContain(m);
      for (const n of f.nodes) {
        if (SHEETS.includes(n.name)) {
          expect(n.credentials).toEqual({
            [google.type]: { id: google.id, name: google.name },
          });
          expect(n.parameters.nodeCredentialType).toBe(google.type);
        } else if (n.type === "n8n-nodes-base.httpRequest") {
          expect(n.credentials).toEqual({
            httpHeaderAuth: { id: "m1", name: CRED_MAPA },
          });
        }
      }
      const config = f.nodes.find((n) => n.name === "Configuração");
      if (!config) throw new Error("sem nó Configuração");
      expect(
        (
          config.parameters.assignments as {
            assignments: { name: string; value: string }[];
          }
        ).assignments.map((a) => a.value),
      ).toEqual([PLANILHA, "Eventos", "Espaço", "Envios do Mapa", "publicar"]);
    }
    // O fluxo versionado não é alterado.
    expect(JSON.stringify(FLUXO)).toBe(antes);
    expect(() =>
      prepararFluxo(
        FLUXO as unknown as FluxoImplantar,
        {
          planilha: PLANILHA,
          modo: "rascunho",
          abaEventos: "Eventos",
          abaEspacos: "Espaço",
          abaRegistro: "Envios do Mapa",
        },
        GOOGLE,
        new Map(),
      ),
    ).toThrow(/credencial desconhecida "Mapa CE — token do aplicativo"/);
  });

  it("--credencial-google liga uma existente de tipo aceito; nomes repetidos ou de outro tipo param", () => {
    const lista = [
      { id: "1", name: "Planilhas", type: "googleSheetsOAuth2Api" },
      { id: "2", name: "Outra", type: "httpHeaderAuth" },
      { id: "3", name: CRED_MAPA, type: "httpHeaderAuth" },
      { id: "4", name: "Dup", type: "googleApi" },
      { id: "5", name: "Dup", type: "googleApi" },
    ];
    expect(credencialGoogleExistente(lista, "1")).toEqual(lista[0]);
    expect(() => credencialGoogleExistente(lista, "2")).toThrow(
      /tipo httpHeaderAuth/,
    );
    expect(() => credencialGoogleExistente(lista, "9")).toThrow(/id 9/);
    expect(
      idsPorNome(lista, [{ nome: CRED_MAPA, tipo: "httpHeaderAuth" }]),
    ).toEqual(new Map([[CRED_MAPA, "3"]]));
    expect(() =>
      idsPorNome(lista, [{ nome: "Dup", tipo: "googleApi" }]),
    ).toThrow(/há 2 credenciais/);
    expect(() =>
      idsPorNome(lista, [{ nome: "Planilhas", tipo: "googleApi" }]),
    ).toThrow(/tipo googleSheetsOAuth2Api/);
  });

  it("credencial googleApi da conta de serviço: modo HTTP com escopo do Sheets; e-mail só mascarado", () => {
    const c = credencialDaContaDeServico({
      type: "service_account",
      client_email: "farol-teste@projeto.iam.gserviceaccount.com",
      private_key: "chave-ficticia",
      project_id: "projeto",
    });
    expect(c).toEqual({
      nome: "Google — conta de serviço da planilha (Farol)",
      tipo: "googleApi",
      dados: {
        email: "farol-teste@projeto.iam.gserviceaccount.com",
        privateKey: "chave-ficticia",
        inpersonate: false,
        httpNode: true,
        scopes: "https://www.googleapis.com/auth/spreadsheets",
      },
    });
    expect(() => credencialDaContaDeServico({ type: "user" })).toThrow(
      /service_account/,
    );
    expect(mascararEmail("farol-teste@projeto.iam.gserviceaccount.com")).toBe(
      "fa…@projeto.iam.gserviceaccount.com",
    );
  });

  it("chave da API do n8n: a do .env do n8n ou a N8N_CAICARA_DEV_API_KEY do .env do Mapa", () => {
    const n8n = new Map([["N8N_API_KEY", "a"]]);
    const mapa = new Map([["N8N_CAICARA_DEV_API_KEY", "b"]]);
    expect(chaveDaApi(n8n, mapa)).toBe("a");
    expect(chaveDaApi(new Map(), mapa)).toBe("b");
    expect(chaveDaApi(new Map(), new Map())).toBe("");
    expect(ler("scripts/implantar.ts")).not.toMatch(/FAROL_PLANILHA/);
  });
});

// ---------------------------------------------------------------------------
// e2e.ts: fluxo auxiliar temporário (montado e exercitado sem rede)
// ---------------------------------------------------------------------------

describe("e2e.ts: fluxo auxiliar temporário (sem rede)", () => {
  const OAUTH = {
    id: "o1",
    name: "Google Sheets OAuth",
    type: "googleSheetsOAuth2Api",
  };
  const aux = {
    planilhaId: PLANILHA,
    abaEventos: "Eventos",
    abaRegistro: "Envios do Mapa",
    caminho: "4f1c2b8e-0000-4000-8000-000000000001",
    chave: "chave-gerada-na-hora",
    google: OAUTH,
  };

  it("gatilho em caminho aleatório, sem credencial própria; Sheets com a mesma credencial do principal", () => {
    const f = montarFluxoAuxiliar(aux);
    const [gatilho] = f.nodes;
    expect(gatilho).toMatchObject({
      type: "n8n-nodes-base.webhook",
      parameters: {
        httpMethod: "POST",
        path: aux.caminho,
        responseMode: "lastNode",
      },
    });
    expect(gatilho?.credentials).toBeUndefined();
    const http = f.nodes.filter((n) => n.type === "n8n-nodes-base.httpRequest");
    expect(http).toHaveLength(2);
    for (const n of http) {
      expect(n.credentials).toEqual({
        googleSheetsOAuth2Api: { id: "o1", name: "Google Sheets OAuth" },
      });
      expect((n.parameters as Json).nodeCredentialType).toBe(OAUTH.type);
    }
    expect(JSON.stringify(f)).not.toContain("mapacultural");
  });

  it("linha de teste na ordem do cabeçalho, com Publicar = sim; número da linha acrescentada", () => {
    const cab = [
      "",
      "Nome (até 110 caracteres)",
      "Publicar",
      "Espaço",
      "Outra",
    ];
    expect(
      linhaDeTeste(cab, {
        nome: "TESTE FAROL — apagar 1",
        data: "01/02/2027",
        hora: "19:00",
        espaco: "The Lights",
      }),
    ).toEqual(["", "TESTE FAROL — apagar 1", "sim", "The Lights", ""]);
    expect(
      linhaAcrescentada({ updates: { updatedRange: "'Eventos'!A120:AD120" } }),
    ).toBe(120);
    expect(linhaAcrescentada({})).toBeNull();
    expect(ler("scripts/e2e.ts")).not.toMatch(/FAROL_PLANILHA|SEGREDO/);
  });
});

// ---------------------------------------------------------------------------
// Passos da planilha (puros)
// ---------------------------------------------------------------------------

describe("passos da planilha", () => {
  const config = {
    planilhaId: PLANILHA,
    abaEventos: "Eventos do Zé's",
    abaEspacos: "Espaço",
    abaRegistro: "Envios do Mapa",
    modo: "rascunho",
  };

  const colunas = colunasDaPlanilha(
    {
      valores: [["", "Obs", "ID no Mapa", " Controle do envio "]],
      primeiraLinha: 1,
    },
    { valores: [["Nome", "ID no Mapa Cultural"]], primeiraLinha: 1 },
  );

  it("lerReleitura: remonta as abas pelos intervalos; coluna que saiu do lugar é falha", () => {
    const partes = (controle: string) =>
      json(200, {
        valueRanges: [
          {
            range: "Eventos!A1:D1",
            values: [[], ["Obs"], ["ID no Mapa"], [controle]],
          },
          {
            range: "Eventos!A3:D3",
            values: [["TRUE"], ["x"], ["7"], ["v2:3"]],
          },
          { range: "Eventos!C1:C9", values: [["ID no Mapa", "", "7", "8"]] },
          { range: "'Espaço'!A1:A9", values: [["Nome", "Casa"]] },
          { range: "'Espaço'!B1:B9", values: [["ID no Mapa Cultural", "9"]] },
        ],
      });
    expect(lerReleitura(partes("Controle do envio"), colunas)).toEqual({
      erro: "",
      eventos: [
        ["", "Obs", "ID no Mapa", "Controle do envio"],
        ["", "", ""],
        ["TRUE", "x", "7", "v2:3"],
        ["", "", "8"],
      ],
      espacos: [
        ["Nome", "ID no Mapa Cultural"],
        ["Casa", "9"],
      ],
    });
    expect(lerReleitura(partes("Outra"), colunas)).toEqual({
      erro: "as colunas da planilha mudaram de lugar durante a leitura",
      eventos: [],
      espacos: [],
    });
    expect(lerReleitura({ error: "x" }, colunas).erro).toMatch(/\(x\)/);
  });

  it("lerValores: abas na ordem, primeira linha do intervalo, aba vazia e falha", () => {
    const r = lerValores(
      json(200, {
        valueRanges: [
          { range: "'Eventos'!A3:Z9", values: [["a"], ["b"]] },
          { range: "'Espaço'!A1:Z1000" },
        ],
      }),
    );
    expect(r).toEqual({
      erro: "",
      abas: [
        { valores: [["a"], ["b"]], primeiraLinha: 3 },
        { valores: [], primeiraLinha: 1 },
      ],
    });
    // Falha na forma do n8n sem neverError: vale a mensagem do Google.
    expect(
      lerValores({
        error: {
          message: "texto genérico do n8n",
          description: "Requested entity was not found.",
        },
      }).erro,
    ).toBe("a leitura da planilha falhou (Requested entity was not found.)");
    expect(lerValores({ error: { message: "tempo esgotado" } }).erro).toMatch(
      /\(tempo esgotado\)/,
    );
    expect(lerValores({ error: "x" }).erro).toMatch(/\(x\)/);
    expect(lerValores(json(200, {})).erro).toMatch(/fora do esperado/);
  });

  it("resultadoDoRamo: resposta do ramo, ou falha (vencida, nó com erro, ramo sem resultado); relê só colunas da aba Eventos", () => {
    const resposta = {
      situacao: "criado",
      desfecho: "certo",
      id: 1,
      erros: [],
      avisos: [],
    };
    const ok = resultadoDoRamo(
      { rota: "responder", resposta },
      config,
      colunas,
    );
    expect(ok).toMatchObject({ resposta, falha: "", anterior: null });
    expect(new URL(ok.req.url).searchParams.getAll("ranges")).toEqual([
      "'Eventos do Zé''s'!A:A",
      "'Eventos do Zé''s'!C:C",
      "'Eventos do Zé''s'!D:D",
    ]);
    expect(
      resultadoDoRamo(
        { rota: "vencida", falha: "reserva vencida" },
        config,
        colunas,
      ),
    ).toMatchObject({ resposta: null, falha: "reserva vencida" });
    expect(
      resultadoDoRamo({ error: "timeout" }, config, colunas),
    ).toMatchObject({
      resposta: null,
      falha: "timeout",
    });
    expect(
      resultadoDoRamo({ error: { message: "boom" } }, config, colunas).falha,
    ).toBe("boom");
    expect(resultadoDoRamo({ rota: "x" }, config, colunas).falha).toMatch(
      /sem resultado \(rota x\)/,
    );
  });

  const plano = {
    gravar: true,
    numeroLinha: 5,
    motivo: "",
    situacao: "criado" as const,
    desfecho: "certo" as const,
    idNoMapa: "1",
    retorno: "criado em x; id 1",
    controle: "v2:1",
    marcarPublicado: true,
    atualizacao: {
      valueInputOption: "RAW" as const,
      data: [{ range: "'Eventos do Zé''s'!K5", values: [["x"]] }],
    },
    marcacao: {
      valueInputOption: "RAW" as const,
      data: [{ range: "'Eventos do Zé''s'!A5", values: [[true]] }],
    },
    registro: ["x", "5", "Nome", "d", "h", "e", "criado", "1", "r", ""],
  };
  const conferida = {
    conferida: true,
    motivo: "",
    restaurar: null,
    regravar: false,
  };

  it("enderecosDaGravacao: dois pedidos separados, só se localizou; releitura que falhou não grava", () => {
    const g = enderecosDaGravacao(plano, "", config, colunas);
    expect(g).toMatchObject({ rota: "gravar", rotaMarcacao: "marcar" });
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${PLANILHA}/values:batchUpdate`;
    expect(g.reqGravar).toEqual({ url, corpo: plano.atualizacao });
    expect(g.reqMarcar).toEqual({ url, corpo: plano.marcacao });
    expect(
      enderecosDaGravacao({ ...plano, marcacao: null }, "", config, colunas),
    ).toMatchObject({ rotaMarcacao: "conferir", reqMarcar: null });
    const f = enderecosDaGravacao(plano, "a leitura falhou", config, colunas);
    expect(f).toMatchObject({
      rota: "registrar",
      reqGravar: null,
      reqMarcar: null,
      gravar: false,
    });
    expect(f.registro[1]).toBe("");
    expect(f.registro.at(-1)).toBe("a leitura falhou; nada gravado na linha");
    expect(plano.registro.at(-1)).toBe("");
  });

  it("registroDaLinha: registra certo e desconhecido; tentar não; vencida só se foi marcada na linha", () => {
    const ok = json(200, {});
    const recusada = { error: { message: "x", description: "protegida" } };
    const volta = (
      p: Partial<Parameters<typeof enderecosDaGravacao>[0]>,
      o: { vencida?: boolean; gravacao?: unknown; marcacao?: unknown } = {},
    ) =>
      registroDaLinha(
        {
          plano: enderecosDaGravacao({ ...plano, ...p }, "", config, colunas),
          vencida: o.vencida ?? false,
          gravacao: o.gravacao ?? ok,
          marcacao: o.marcacao ?? ok,
          conferencia: enderecosDaRestauracao(
            { ...conferida, registro: null },
            "",
            config,
          ),
          restauracao: null,
          anterior: null,
        },
        config,
      );
    const certo = volta({});
    expect(certo.rota).toBe("registrar");
    expect(certo.resumo.problemas).toEqual([]);
    expect(certo.reqRegistrar?.corpo).toEqual({ values: [plano.registro] });
    const u = new URL(String(certo.reqRegistrar?.url));
    expect(decodeURIComponent(u.pathname)).toBe(
      `/v4/spreadsheets/${PLANILHA}/values/'Envios do Mapa'!A1:J1:append`,
    );
    expect(u.searchParams.get("valueInputOption")).toBe("RAW");
    expect(volta({ desfecho: "desconhecido" }).rota).toBe("registrar");
    const tentar = volta({ desfecho: "tentar" });
    expect(tentar).toMatchObject({ rota: "resumir", reqRegistrar: null });
    expect(tentar.resumo.notas).toEqual([plano.retorno]);
    expect(volta({}, { vencida: true }).rota).toBe("registrar");
    expect(volta({}, { vencida: true, gravacao: recusada }).rota).toBe(
      "resumir",
    );
    // O que a planilha recusou vai para a Observação do registro.
    const parcial = volta({}, { marcacao: recusada });
    expect(parcial.resumo.problemas).toEqual([
      "a coluna A não foi marcada (protegida)",
    ]);
    expect(parcial.reqRegistrar?.corpo).toEqual({
      values: [
        [
          ...plano.registro.slice(0, -1),
          "a coluna A não foi marcada (protegida)",
        ],
      ],
    });
  });

  it("resumoDaLinha e fimDaLeitura: o que o registro da linha já diz não se repete; o resto vai numa linha de falha", () => {
    const resumo = {
      linha: "5",
      situacao: "criado",
      idNoMapa: "1",
      notas: ["n"],
      problemas: ["p"],
    };
    const bom = resumoDaLinha(resumo, json(200, {}), config);
    expect(bom.resumo).toEqual({ ...resumo, notas: ["n", "p"], problemas: [] });
    const ruim = resumoDaLinha(
      resumo,
      { error: { message: "x", description: "Unable to parse range" } },
      config,
    );
    expect(ruim.resumo.problemas).toEqual([
      "p",
      'o registro na aba "Envios do Mapa" falhou (Unable to parse range)',
    ]);
    const fim = fimDaLeitura([bom, ruim, { error: "x" }], AGORA, config);
    expect(fim.notas).toHaveLength(3);
    expect(fim.problemas).toHaveLength(3);
    expect(fim.rota).toBe("registrar");
    const { values } = (fim.reqRegistrar?.corpo ?? {}) as {
      values: string[][];
    };
    expect(values).toHaveLength(1);
    expect(values[0]).toHaveLength(CABECALHO_REGISTRO.length);
    expect(values[0]?.[6]).toBe("falha");
    expect(values[0]?.at(-1)).toMatch(/^linha 5 \(id 1\): p \| linha 5/);
    expect(fimDaLeitura([bom], AGORA, config)).toMatchObject({
      rota: "encerrar",
      reqRegistrar: null,
    });
  });
});

// ---------------------------------------------------------------------------
// Leitura periódica simulada: do gatilho ao fim do laço, com a planilha falsa
// ---------------------------------------------------------------------------

type Abas = Map<string, string[][]>;
type SobreporSheets = Partial<
  Record<string, (c: Chamada, abas: Abas) => RespostaFalsa | undefined>
>;

const exibido = (v: unknown) =>
  v === true ? "TRUE" : v === false ? "FALSE" : String(v);
const semFimVazio = (l: string[]) => {
  const c = [...l];
  while (c.length > 0 && c.at(-1) === "") c.pop();
  return c;
};
const nomeDaAba = (intervalo: string) =>
  (/^'((?:[^']|'')*)'/.exec(intervalo)?.[1] ?? "").replaceAll("''", "'");

const indiceDaColuna = (letras: string) =>
  [...letras].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const letraDaColuna = (i: number): string =>
  (i > 25 ? letraDaColuna(Math.floor(i / 26) - 1) : "") +
  String.fromCharCode(65 + (i % 26));

/**
 * Um intervalo do batchGet: a aba, uma linha (`5:5`) ou uma coluna (`D:D`).
 * Como o Google: sem as pontas vazias, e nome simples de aba sem apóstrofos.
 */
function lerIntervalo(abas: Abas, r: string, parametros: URLSearchParams) {
  const nome = nomeDaAba(r);
  const t = abas.get(nome);
  if (!t) return null;
  let linhas = [0, t.length - 1] as [number, number];
  let colunas = [0, Math.max(...t.map((l) => l.length)) - 1] as [
    number,
    number,
  ];
  const parte = r.split("'!")[1];
  if (parte !== undefined) {
    const m = /^(\d+|[A-Z]+):\1$/.exec(parte)?.[1];
    if (m === undefined) throw new Error(`intervalo inesperado: ${r}`);
    if (/\d/.test(m)) linhas = [Number(m) - 1, Number(m) - 1];
    else colunas = [indiceDaColuna(m), indiceDaColuna(m)];
  }
  if (linhas[0] >= t.length) return null;
  let values = t
    .slice(linhas[0], linhas[1] + 1)
    .map((l) =>
      Array.from(
        { length: colunas[1] - colunas[0] + 1 },
        (_, j) => l[colunas[0] + j] ?? "",
      ),
    );
  if (parametros.get("majorDimension") === "COLUMNS") {
    values = (values[0] ?? []).map((_, j) => values.map((l) => l[j] ?? ""));
  }
  values = values.map(semFimVazio);
  while (values.at(-1)?.length === 0) values.pop();
  const aba = /^[A-Za-z]+$/.test(nome)
    ? nome
    : `'${nome.replaceAll("'", "''")}'`;
  return {
    range: `${aba}!${letraDaColuna(colunas[0])}${linhas[0] + 1}:${letraDaColuna(colunas[1])}${linhas[1] + 1}`,
    values,
  };
}

/** Planilha falsa: batchGet (valores exibidos), batchUpdate e append. */
function sheetsFalso(abas: Abas, sobrepor: SobreporSheets = {}) {
  return (c: Chamada): RespostaFalsa => {
    const s = sobrepor[c.no]?.(c, abas);
    if (s) return s;
    const u = new URL(c.url);
    const base = `/v4/spreadsheets/${PLANILHA}`;
    expect(u.pathname.startsWith(base), c.url).toBe(true);
    const resto = decodeURIComponent(u.pathname.slice(base.length));
    const semAba = (n: string) =>
      json(400, {
        error: { code: 400, message: `Unable to parse range: ${n}` },
      });
    if (c.metodo === "GET" && resto === "/values:batchGet") {
      expect(u.searchParams.get("valueRenderOption")).toBe("FORMATTED_VALUE");
      const valueRanges = [];
      for (const r of u.searchParams.getAll("ranges")) {
        const lido = lerIntervalo(abas, r, u.searchParams);
        if (!lido) return semAba(r);
        valueRanges.push(lido);
      }
      return json(200, { spreadsheetId: PLANILHA, valueRanges });
    }
    if (c.metodo === "POST" && resto === "/values:batchUpdate") {
      const corpo = c.corpo as {
        valueInputOption: string;
        data: { range: string; values: unknown[][] }[];
      };
      expect(corpo.valueInputOption).toBe("RAW");
      for (const d of corpo.data) {
        const m = /^'((?:[^']|'')*)'!([A-Z]+)(\d+)$/.exec(d.range);
        const t = abas.get((m?.[1] ?? "").replaceAll("''", "'"));
        if (!m || !t) return semAba(d.range);
        const col =
          [...(m[2] as string)].reduce(
            (n, ch) => n * 26 + ch.charCodeAt(0) - 64,
            0,
          ) - 1;
        const linha = t[Number(m[3]) - 1];
        if (!linha) throw new Error(`linha fora da aba: ${d.range}`);
        while (linha.length <= col) linha.push("");
        linha[col] = exibido(d.values[0]?.[0]);
      }
      return json(200, { totalUpdatedCells: corpo.data.length });
    }
    const anexo = /^\/values\/(.+):append$/.exec(resto);
    if (c.metodo === "POST" && anexo) {
      const t = abas.get(nomeDaAba(anexo[1] as string));
      if (!t) return semAba(anexo[1] as string);
      expect(u.searchParams.get("valueInputOption")).toBe("RAW");
      for (const l of (c.corpo as { values: unknown[][] }).values) {
        t.push(l.map(exibido));
      }
      return json(200, { updates: { updatedRows: 1 } });
    }
    throw new Error(`Sheets: chamada inesperada ${c.metodo} ${c.url}`);
  };
}

const NOVAS = [
  "Publicar",
  "ID no Mapa",
  "Retorno do envio",
  "Controle do envio",
];
const [CAB_AMOSTRA = [], ...LINHAS_AMOSTRA] = lerCsv(
  ler("test/fixtures/planilha/eventos-amostra.csv"),
);
const CORPO_AMOSTRA = LINHAS_AMOSTRA.filter((r) => r.length > 1);
const ESPACOS_AMOSTRA = lerCsv(
  ler("test/fixtures/planilha/espacos-amostra.csv"),
);

/**
 * Planilha com a amostra real (+4 colunas novas) e `sim` onde `marcar(i)`.
 * `status` troca o Status de todas as linhas, só nesta cópia em memória.
 */
function planilhaDaAmostra(
  marcar: (i: number) => boolean,
  comRegistro = true,
  status?: string,
): Abas {
  const abas: Abas = new Map([
    [
      "Eventos",
      [
        [...CAB_AMOSTRA, ...NOVAS],
        ...CORPO_AMOSTRA.map((r, i) => [
          ...CAB_AMOSTRA.map((c, j) =>
            c === "Status" && status !== undefined ? status : (r[j] ?? ""),
          ),
          marcar(i) ? "sim" : "não",
          "",
          "",
          "",
        ]),
      ],
    ],
    ["Espaço", ESPACOS_AMOSTRA.map((l) => [...l])],
  ]);
  if (comRegistro) abas.set("Envios do Mapa", [[...CABECALHO_REGISTRO]]);
  return abas;
}

/** Planilha com as linhas dadas (chaves = cabeçalho; `publicado` = coluna A). */
function planilhaCom(linhas: Record<string, string>[]): Abas {
  const chaves = Object.keys(linhas[0] ?? {}).filter((k) => k !== "publicado");
  const cab = ["", ...chaves, "Controle do envio"];
  return new Map([
    [
      "Eventos",
      [
        cab,
        ...linhas.map((l) => [
          l.publicado ?? "",
          ...chaves.map((k) => l[k] ?? ""),
          "",
        ]),
      ],
    ],
    [
      "Espaço",
      [
        ["Nome", "ID no Mapa Cultural"],
        ["The Lights", "8220"],
      ],
    ],
    ["Envios do Mapa", [[...CABECALHO_REGISTRO]]],
  ]);
}

const FLUXOS = {
  rascunho: implantado("rascunho"),
  publicar: implantado("publicar"),
};

async function lerPlanilha(
  abas: Abas,
  o: {
    modo?: "rascunho" | "publicar";
    fluxo?: Fluxo;
    mapa?: Mapa;
    sheets?: SobreporSheets;
    quebrar?: (no: string) => boolean;
    agoraMs?: number;
    atrasoMs?: number;
    porChamadaMs?: number;
  } = {},
) {
  return percorrer({
    fluxo: o.fluxo ?? FLUXOS[o.modo ?? "rascunho"],
    inicio: GATILHO,
    itens: [],
    mapa: o.mapa ?? mapaFalso(),
    planilha: sheetsFalso(abas, o.sheets),
    quebrar: o.quebrar,
    agoraMs: o.agoraMs,
    atrasoMs: o.atrasoMs,
    porChamadaMs: o.porChamadaMs,
  });
}

/** Mapa falso que cria um id novo a cada rascunho. */
function mapaContador(): Mapa {
  let id = 60000;
  return mapaFalso({ "Criar rascunho": () => json(200, { id: ++id }) });
}

const celula = (abas: Abas, linha: number, coluna: string): string => {
  const t = abas.get("Eventos") ?? [];
  const i = (t[0] ?? []).indexOf(coluna);
  return t[linha - 1]?.[i] ?? "";
};
const doNo = (r: { chamadas: Chamada[] }, nome: string) =>
  r.chamadas.filter((c) => c.no === nome);
const noMapa = (r: { chamadas: Chamada[] }) =>
  r.chamadas.filter((c) => c.url.startsWith("https://mapacultural"));

describe("leitura periódica simulada (gatilho → laço → planilha)", () => {
  it("1ª leitura com controle vazio envia as linhas com Publicar = sim, uma por volta, relendo antes de gravar; a 2ª não envia nenhuma", async () => {
    const marcadas = [0, 1, 2, 10, 20, 30, 40, 50, 60, 70, 80, 93];
    const abas = planilhaDaAmostra((i) => marcadas.includes(i));
    const r1 = await lerPlanilha(abas, {
      mapa: mapaContador(),
      porChamadaMs: 300,
    });
    expect(r1.erro).toBeNull();
    expect(doNo(r1, "Ler planilha")).toHaveLength(1);
    expect(doNo(r1, "Reler planilha")).toHaveLength(marcadas.length);
    expect(doNo(r1, "Registrar envio")).toHaveLength(marcadas.length);
    expect(abas.get("Envios do Mapa")).toHaveLength(1 + marcadas.length);
    // Cada gravação: depois de uma releitura, só células de uma linha, a que
    // confere pelo nome.
    const daPlanilha = r1.chamadas.filter((c) =>
      c.url.includes("sheets.googleapis"),
    );
    for (const [i, c] of daPlanilha.entries()) {
      if (c.no !== "Gravar na linha") continue;
      const daVolta = daPlanilha.slice(i - 4, i + 1).map((x) => x.no);
      expect(daVolta).toEqual([
        "Ler antes de reservar",
        "Gravar reserva",
        "Reler reserva",
        "Reler planilha",
        "Gravar na linha",
      ]);
      const linhas = new Set(
        (c.corpo as { data: { range: string }[] }).data.map((d) =>
          Number(/(\d+)$/.exec(d.range)?.[1]),
        ),
      );
      expect(linhas.size).toBe(1);
    }
    for (const i of marcadas) {
      const linha = i + 2;
      expect(celula(abas, linha, "Retorno do envio"), `linha ${linha}`).toMatch(
        /^(criado|recusado) em 23\/12\/2026 10:0\d:\d\d/,
      );
      expect(celula(abas, linha, "Controle do envio")).toMatch(/^v2:/);
    }
    const r2 = await lerPlanilha(abas, { mapa: mapaContador() });
    expect(r2.erro).toBeNull();
    expect(r2.chamadas.map((c) => c.no)).toEqual(["Ler planilha"]);
  });

  it("no máximo 20 por leitura: 25 marcadas → 20, depois 5, depois nenhuma", async () => {
    const abas = planilhaDaAmostra((i) => i < 25, true, "Ok");
    const mapa = mapaContador();
    const tamanhos = [];
    for (let leitura = 0; leitura < 3; leitura++) {
      const r = await lerPlanilha(abas, { mapa, porChamadaMs: 300 });
      expect(r.erro).toBeNull();
      tamanhos.push(doNo(r, "Reler planilha").length);
    }
    expect(tamanhos).toEqual([20, 5, 0]);
  });

  it("modo publicar: criado marca a coluna A e não toca em Validação; rascunho não marca", async () => {
    const pub = planilhaCom([linhaValida({ Validação: "Validado" })]);
    const r = await lerPlanilha(pub, { modo: "publicar" });
    expect(r.erro).toBeNull();
    expect(doNo(r, "Publicar evento")).toHaveLength(1);
    expect(celula(pub, 2, "")).toBe("TRUE");
    expect(celula(pub, 2, "Validação")).toBe("Validado");
    expect(celula(pub, 2, "ID no Mapa")).toBe(String(ID));
    expect(celula(pub, 2, "Retorno do envio")).toMatch(
      new RegExp(`^criado em ${AGORA.replaceAll("/", "\\/")}; id ${ID}`),
    );
    const ras = planilhaCom([linhaValida({ Validação: "Validado" })]);
    const r2 = await lerPlanilha(ras, { modo: "rascunho" });
    expect(r2.erro).toBeNull();
    expect(doNo(r2, "Publicar evento")).toEqual([]);
    expect(celula(ras, 2, "")).toBe("FALSE");
    expect(celula(ras, 2, "Validação")).toBe("Validado");
    expect(celula(ras, 2, "ID no Mapa")).toBe(String(ID));
  });

  it("linha com ID segue para atualização e, no modo publicar, é marcada; publicada sem ID é recusada sem chamar o Mapa", async () => {
    const abas = planilhaCom([
      linhaValida({ "ID no Mapa": String(ID) }),
      linhaValida({ publicado: "TRUE", "Nome (até 110 caracteres)": "Outra" }),
    ]);
    const r = await lerPlanilha(abas, { modo: "publicar" });
    expect(r.erro).toBeNull();
    expect(doNo(r, "Atualizar evento")).toHaveLength(1);
    expect(doNo(r, "Criar rascunho")).toEqual([]);
    expect(celula(abas, 2, "Retorno do envio")).toMatch(/^atualizado em /);
    expect(celula(abas, 2, "")).toBe("TRUE");
    expect(celula(abas, 3, "Retorno do envio")).toMatch(/^recusado em /);
    expect(celula(abas, 3, "ID no Mapa")).toBe("");
  });

  it("linha inválida: recusada com erro por campo, sem chamar o Mapa, e não volta na leitura seguinte", async () => {
    const abas = planilhaCom([linhaValida({ "Hora inicial": "A confirmar" })]);
    const r = await lerPlanilha(abas);
    expect(r.erro).toBeNull();
    expect(noMapa(r)).toEqual([]);
    expect(celula(abas, 2, "Retorno do envio")).toMatch(
      /^recusado em .*; Hora inicial: /,
    );
    expect(celula(abas, 2, "Controle do envio")).toMatch(/^v2:/);
    expect(abas.get("Envios do Mapa")).toHaveLength(2);
    const r2 = await lerPlanilha(abas);
    expect(r2.chamadas.map((c) => c.no)).toEqual(["Ler planilha"]);
  });

  it.each(["rascunho", "publicar"] as const)(
    "linha com ID e Status vazio (modo %s): recusada sem nenhuma chamada ao Mapa, não volta na leitura seguinte e volta uma vez quando vira Ok",
    async (modo) => {
      const abas = planilhaCom([
        linhaValida({ "ID no Mapa": String(ID), Status: "" }),
      ]);
      const r1 = await lerPlanilha(abas, { modo });
      expect(r1.erro).toBeNull();
      expect(noMapa(r1)).toEqual([]);
      expect(celula(abas, 2, "Retorno do envio")).toMatch(
        /^recusado em .*; Status: Linha ainda não validada \(Status vazio\): o envio só sai com Status = Ok\.$/,
      );
      expect(celula(abas, 2, "ID no Mapa")).toBe(String(ID));
      expect(celula(abas, 2, "")).toBe("FALSE");
      expect(abas.get("Envios do Mapa")).toHaveLength(2);
      const r2 = await lerPlanilha(abas, { modo });
      expect(r2.chamadas.map((c) => c.no)).toEqual(["Ler planilha"]);

      const t = abas.get("Eventos") ?? [];
      (t[1] as string[])[(t[0] ?? []).indexOf("Status")] = "Ok";
      const r3 = await lerPlanilha(abas, { modo });
      expect(doNo(r3, "Atualizar evento")).toHaveLength(1);
      expect(celula(abas, 2, "Retorno do envio")).toMatch(/^atualizado em /);
      const r4 = await lerPlanilha(abas, { modo });
      expect(r4.chamadas.map((c) => c.no)).toEqual(["Ler planilha"]);
    },
  );

  it.each(["rascunho", "publicar"] as const)(
    "linha criada que perde o Status (modo %s): volta uma vez e é recusada, sem chamar o Mapa; ID e coluna A ficam",
    async (modo) => {
      const abas = planilhaCom([linhaValida()]);
      await lerPlanilha(abas, { modo });
      expect(celula(abas, 2, "Retorno do envio")).toMatch(/^criado em /);
      const marca = modo === "publicar" ? "TRUE" : "FALSE";
      expect(celula(abas, 2, "")).toBe(marca);

      const t = abas.get("Eventos") ?? [];
      (t[1] as string[])[(t[0] ?? []).indexOf("Status")] = "";
      const r = await lerPlanilha(abas, { modo });
      expect(r.erro).toBeNull();
      expect(noMapa(r)).toEqual([]);
      expect(celula(abas, 2, "Retorno do envio")).toMatch(
        /^recusado em .*; Status: /,
      );
      expect(celula(abas, 2, "ID no Mapa")).toBe(String(ID));
      expect(celula(abas, 2, "")).toBe(marca);
      const r2 = await lerPlanilha(abas, { modo });
      expect(r2.chamadas.map((c) => c.no)).toEqual(["Ler planilha"]);
    },
  );

  it("estado desconhecido não reenvia; volta ao envio quando alguém apaga o retorno", async () => {
    const abas = planilhaCom([linhaValida()]);
    const mapa = mapaFalso({ "Criar rascunho": () => html(502) });
    const r1 = await lerPlanilha(abas, { mapa });
    expect(r1.erro).toBeNull();
    expect(celula(abas, 2, "Retorno do envio")).toMatch(
      /^falha em .*estado desconhecido/,
    );
    expect(celula(abas, 2, "Controle do envio")).toBe("");
    expect(celula(abas, 2, "ID no Mapa")).toBe("");
    const r2 = await lerPlanilha(abas, { mapa });
    expect(noMapa(r2)).toEqual([]);
    expect(doNo(r2, "Registrar envio")).toEqual([]);
    const t = abas.get("Eventos") ?? [];
    (t[1] as string[])[(t[0] ?? []).indexOf("Retorno do envio")] = "";
    const r3 = await lerPlanilha(abas);
    expect(doNo(r3, "Buscar eventos iguais")).toHaveLength(1);
    expect(celula(abas, 2, "Retorno do envio")).toMatch(/^criado em /);
  });

  it("nó do ramo do Mapa que falha vira estado desconhecido daquela linha, e a leitura segue para a próxima", async () => {
    const abas = planilhaCom([
      linhaValida(),
      linhaValida({ "Nome (até 110 caracteres)": "Outro show" }),
    ]);
    let quebrou = false;
    const r = await lerPlanilha(abas, {
      quebrar: (n) => {
        if (n !== "Ler busca" || quebrou) return false;
        quebrou = true;
        return true;
      },
    });
    expect(r.erro).toBeNull();
    expect(celula(abas, 2, "Retorno do envio")).toMatch(
      /^falha em .*sem resultado do fluxo \(falha simulada em Ler busca\).*estado desconhecido/,
    );
    expect(celula(abas, 3, "Retorno do envio")).toMatch(/^criado em /);
  });

  it("a linha mudou de lugar entre a leitura e a gravação: grava na nova posição, não na antiga", async () => {
    const abas = planilhaCom([linhaValida()]);
    let inseriu = false;
    const r = await lerPlanilha(abas, {
      sheets: {
        "Reler planilha": (_c, a) => {
          if (!inseriu) {
            const t = a.get("Eventos") ?? [];
            t.splice(
              1,
              0,
              (t[0] ?? []).map(() => ""),
            );
            inseriu = true;
          }
          return undefined;
        },
      },
    });
    expect(r.erro).toBeNull();
    const ranges = (
      doNo(r, "Gravar na linha")[0]?.corpo as
        | { data: { range: string }[] }
        | undefined
    )?.data.map((d) => d.range);
    expect(ranges?.length).toBeGreaterThan(0);
    expect(ranges?.every((x) => x.endsWith("3"))).toBe(true);
    expect(celula(abas, 2, "Retorno do envio")).toBe("");
    expect(celula(abas, 3, "Retorno do envio")).toMatch(/^criado em /);
  });

  it("a linha sumiu durante o envio: nada gravado em outra, e o ID fica no registro", async () => {
    const abas = planilhaCom([
      linhaValida(),
      linhaValida({ "Nome (até 110 caracteres)": "Outro", Publicar: "" }),
    ]);
    const outra = [...((abas.get("Eventos") ?? [])[2] ?? [])];
    const r = await lerPlanilha(abas, {
      sheets: {
        "Reler planilha": (_c, a) => {
          (a.get("Eventos") ?? []).splice(1, 1);
          return undefined;
        },
      },
    });
    expect(doNo(r, "Gravar na linha")).toEqual([]);
    expect((abas.get("Eventos") ?? [])[1]).toEqual(outra);
    const registro = (abas.get("Envios do Mapa") ?? []).at(-1) ?? [];
    expect(registro[CABECALHO_REGISTRO.indexOf("ID no Mapa")]).toBe(String(ID));
    expect(registro[CABECALHO_REGISTRO.indexOf("Observação")]).toMatch(
      /reserva não foi achada/,
    );
    expect(r.erro).toBeNull();
    expect(abas.get("Envios do Mapa")).toHaveLength(2);
  });

  it("releitura que falha: nada gravado na linha, registro com o motivo", async () => {
    const abas = planilhaCom([linhaValida()]);
    const r = await lerPlanilha(abas, {
      sheets: {
        "Reler planilha": () =>
          json(503, { error: { message: "indisponível" } }),
      },
    });
    expect(doNo(r, "Reler planilha")).toHaveLength(3);
    expect(doNo(r, "Gravar na linha")).toEqual([]);
    const registro = (abas.get("Envios do Mapa") ?? []).at(-1) ?? [];
    expect(registro.at(-1)).toMatch(/indisponível.*nada gravado na linha/);
    expect(r.erro).toBeNull();
  });

  it("D2: sem a aba de registro nada é enviado, porque o envio ficaria sem registro", async () => {
    const abas = planilhaCom([linhaValida()]);
    abas.delete("Envios do Mapa");
    const r = await lerPlanilha(abas);
    expect(noMapa(r)).toEqual([]);
    expect(celula(abas, 2, "Controle do envio")).toBe("");
    expect(r.erro).toMatch(
      /^Falha da leitura: falha da leitura: .*Envios do Mapa.*sem registro na planilha/,
    );
  });

  it("D2: coluna ausente, modo inválido ou leitura recusada: nada é enviado e o motivo vai para a aba de registro", async () => {
    const motivo = (abas: Abas) => {
      const linhas = (abas.get("Envios do Mapa") ?? []).slice(1);
      expect(linhas).toHaveLength(1);
      expect(linhas[0]).toHaveLength(CABECALHO_REGISTRO.length);
      expect(linhas[0]?.[0]).toBe(AGORA);
      return linhas[0]?.[CABECALHO_REGISTRO.indexOf("Retorno do envio")];
    };
    const semControle = planilhaCom([linhaValida()]);
    const t = semControle.get("Eventos") ?? [];
    (t[0] as string[])[(t[0] ?? []).indexOf("Controle do envio")] = "Outra";
    const r1 = await lerPlanilha(semControle);
    expect(r1.chamadas.map((c) => c.no)).toEqual([
      "Ler planilha",
      "Registrar falha da leitura",
    ]);
    expect(motivo(semControle)).toMatch(
      /^falha da leitura: colunas ausentes.*Controle do envio/,
    );
    expect(r1.erro).toBeNull();

    const modoErrado = planilhaCom([linhaValida()]);
    const r2 = await lerPlanilha(modoErrado, {
      fluxo: implantado("teste" as "rascunho"),
    });
    expect(noMapa(r2)).toEqual([]);
    expect(motivo(modoErrado)).toMatch(/modo "teste" inválido/);

    const recusada = planilhaCom([linhaValida()]);
    const r3 = await lerPlanilha(recusada, {
      sheets: {
        "Ler planilha": () =>
          json(403, {
            error: { message: "The caller does not have permission" },
          }),
      },
    });
    expect(doNo(r3, "Ler planilha")).toHaveLength(3);
    expect(noMapa(r3)).toEqual([]);
    expect(motivo(recusada)).toMatch(
      /The caller does not have permission\); nada foi enviado/,
    );
  });

  it("fluxo do repositório sem implantar: para antes de ler a planilha", async () => {
    const r = await lerPlanilha(planilhaCom([linhaValida()]), { fluxo: FLUXO });
    expect(r.chamadas).toEqual([]);
    expect(r.erro).toMatch(/^Preparar leitura: .*--planilha/);
  });
});

// ---------------------------------------------------------------------------
// Sondas da revisão (revisao-leitura) no fluxo inteiro, com o resultado
// corrigido. O Mapa falso guarda estado entre as leituras.
// ---------------------------------------------------------------------------

describe("sondas da revisão no fluxo inteiro", () => {
  const NOME = "Nome (até 110 caracteres)";
  const DESCRICAO = "Descrição curta (até 900 caracteres)";
  const CONTROLE = "Controle do envio";
  const RETORNO = "Retorno do envio";
  const PROTEGIDA = () =>
    json(403, {
      error: { message: "You are trying to edit a protected cell or object." },
    });
  type Falsas = Partial<
    Record<string, (c: Chamada) => RespostaFalsa | undefined>
  >;

  function mapaComEstado(sobrepor: Falsas = {}) {
    const eventos: {
      id: number;
      name: string;
      status: number;
      owner: number;
      ocorrencias: { id: number; rule: Json }[];
    }[] = [];
    let prox = 70000;
    const eq = (c: Chamada, k: string) =>
      /^EQ\((.*)\)$/s.exec(new URL(c.url).searchParams.get(k) ?? "")?.[1] ?? "";
    const idUrl = (c: Chamada) =>
      Number(/(\d+)$/.exec(new URL(c.url).pathname)?.[1]);
    const regra = (c: Chamada): Json =>
      Object.fromEntries(new URLSearchParams(c.formulario));
    const mapa: Mapa = (c) => {
      const s = sobrepor[c.no]?.(c);
      if (s) return s;
      switch (c.no) {
        case "Buscar eventos iguais":
          return json(
            200,
            eventos.filter((e) => e.name === eq(c, "name")),
          );
        case "Ocorrências dos candidatos":
        case "Reler ocorrências":
        case "Ler ocorrências do evento":
          return json(
            200,
            eventos.find((e) => e.id === Number(eq(c, "eventId")))
              ?.ocorrencias ?? [],
          );
        case "Criar rascunho": {
          const id = ++prox;
          const { name } = c.corpo as { name: string };
          eventos.push({
            id,
            name,
            status: 0,
            owner: DONO,
            ocorrencias: [],
          });
          return json(200, { id });
        }
        case "Criar ocorrência": {
          const id = ++prox;
          const rule = regra(c);
          eventos
            .find((e) => e.id === Number(rule.eventId))
            ?.ocorrencias.push({ id, rule });
          return json(200, { id });
        }
        case "Ler dono antes de publicar":
        case "Ler evento existente":
          return json(
            200,
            eventos.filter((e) => e.id === Number(eq(c, "id"))),
          );
        case "Publicar evento":
        case "Atualizar evento":
        case "Completar rascunho": {
          const e = eventos.find((x) => x.id === idUrl(c));
          Object.assign(e ?? {}, c.corpo);
          return json(200, { id: e?.id });
        }
        case "Atualizar ocorrência": {
          const o = eventos
            .flatMap((e) => e.ocorrencias)
            .find((x) => x.id === idUrl(c));
          if (o) o.rule = regra(c);
          return json(200, { id: o?.id });
        }
      }
      throw new Error(`chamada inesperada: ${c.no}`);
    };
    return { mapa, eventos };
  }

  const aba = (abas: Abas) => abas.get("Eventos") as string[][];
  const por = (abas: Abas, linha: number, coluna: string, valor: string) => {
    const t = aba(abas);
    (t[linha - 1] as string[])[(t[0] ?? []).indexOf(coluna)] = valor;
  };
  const inserirNoTopo = (abas: Abas) =>
    aba(abas).splice(
      1,
      0,
      (aba(abas)[0] ?? []).map(() => ""),
    );
  /** Roda `f` só na primeira vez que o nó é chamado, antes da resposta. */
  const umaVez = (f: (abas: Abas) => void) => {
    let feito = false;
    return (_c: Chamada, abas: Abas) => {
      if (!feito) f(abas);
      feito = true;
      return undefined;
    };
  };
  const registros = (abas: Abas) => (abas.get("Envios do Mapa") ?? []).slice(1);
  const escritas = (r: { chamadas: Chamada[] }) =>
    noMapa(r).filter((c) => c.metodo !== "GET");
  const copiar = (abas: Abas): Abas =>
    new Map([...abas].map(([k, v]) => [k, v.map((l) => [...l])]));

  it("B1: a cada chamada ao Mapa a linha da vez está reservada, com execução, posição e hora", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom(
      ["Um", "Dois"].map((n) => linhaValida({ [NOME]: n })),
    );
    const vistas = new Set<string>();
    const r = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: (c) => {
        const reservas = [2, 3]
          .map((l) => celula(abas, l, CONTROLE))
          .filter((v) => v.startsWith("enviando"));
        expect(reservas, c.no).toHaveLength(1);
        vistas.add(String(reservas[0]));
        return m.mapa(c);
      },
    });
    expect(r.erro).toBeNull();
    expect(vistas.size).toBe(2);
    for (const v of vistas) {
      expect(v).toMatch(
        /^enviando v2:[0-9a-f]{14} \d+-[01] 2026-12-23T13:00:00\.000Z$/,
      );
    }
    for (const l of [2, 3]) {
      expect(celula(abas, l, CONTROLE)).toMatch(/^v2:/);
    }
  });

  it("S1: hora corrigida durante o envio → um evento só, atualizado na leitura seguinte", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([linhaValida()]);
    await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      sheets: {
        "Reler planilha": umaVez((a) => por(a, 2, "Hora inicial", "20:00")),
      },
    });
    expect(celula(abas, 2, "ID no Mapa")).toBe("70001");
    await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(m.eventos).toHaveLength(1);
    expect(m.eventos[0]?.ocorrencias).toHaveLength(1);
    expect(m.eventos[0]?.ocorrencias[0]?.rule.startsAt).toBe("20:00");
    const r3 = await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(r3.chamadas.map((c) => c.no)).toEqual(["Ler planilha"]);
  });

  it("S2: a enviada é editada → a gêmea sem sim não é tocada em duas leituras", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([
      linhaValida(),
      linhaValida({ Publicar: "", [DESCRICAO]: "Outra descrição." }),
    ]);
    const gemea = [...(aba(abas)[2] as string[])];
    await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      sheets: {
        "Reler planilha": umaVez((a) => por(a, 2, "Hora inicial", "20:00")),
      },
    });
    await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(aba(abas)[2]).toEqual(gemea);
    expect(celula(abas, 2, "ID no Mapa")).toBe("70001");
    expect(m.eventos).toHaveLength(1);
  });

  it("S2b: linha inserida acima de gêmeas → grava na que foi enviada", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([
      linhaValida({ Publicar: "", [DESCRICAO]: "não enviada" }),
      linhaValida({ [DESCRICAO]: "enviada" }),
    ]);
    const gemea = [...(aba(abas)[1] as string[])];
    await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      sheets: { "Reler planilha": umaVez(inserirNoTopo) },
    });
    const r2 = await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(aba(abas)[2]).toEqual(gemea);
    expect(celula(abas, 4, "ID no Mapa")).toBe("70001");
    expect(celula(abas, 4, "")).toBe("TRUE");
    expect(celula(abas, 4, "Validação")).toBe("Validado");
    expect(noMapa(r2)).toEqual([]);
  });

  it("S3 (B2, R3): linha copiada com o ID → só a cópia é recusada, evento intacto; a original ainda aceita correção", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([linhaValida()]);
    await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    aba(abas).push([...(aba(abas)[1] as string[])]);
    por(abas, 3, "Data inicial", "06/02/27");
    const r = await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(noMapa(r)).toEqual([]);
    expect(m.eventos[0]?.ocorrencias[0]?.rule.startsOn).toBe("2027-01-30");
    expect(celula(abas, 2, RETORNO)).toMatch(/^criado em /);
    expect(celula(abas, 3, RETORNO)).toMatch(
      /^recusado em .*ID no Mapa: o ID 70001 está nas linhas 2 e 3.* ou deixe Publicar = não na cópia/,
    );
    const r3 = await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(r3.chamadas.map((c) => c.no)).toEqual(["Ler planilha"]);
    por(abas, 2, "Hora inicial", "20:00");
    await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(celula(abas, 2, RETORNO)).toMatch(/^atualizado em /);
    expect(m.eventos).toHaveLength(1);
    expect(m.eventos[0]?.ocorrencias[0]?.rule).toMatchObject({
      startsOn: "2027-01-30",
      startsAt: "20:00",
    });
  });

  it("S4 (B6): planilha que recusa gravação → seis leituras, nenhuma chamada ao Mapa e uma linha de falha por leitura", async () => {
    const abas = planilhaCom([linhaValida()]);
    for (let i = 0; i < 6; i++) {
      const r = await lerPlanilha(abas, {
        modo: "publicar",
        agoraMs: AGORA_MS + i * 5 * MINUTO,
        sheets: { "Gravar reserva": PROTEGIDA, "Gravar na linha": PROTEGIDA },
      });
      expect(noMapa(r)).toEqual([]);
      expect(doNo(r, "Gravar reserva")).toHaveLength(1);
      expect(r.erro).toBeNull();
      expect(registros(abas)).toHaveLength(i + 1);
      expect(registros(abas).at(-1)?.at(-1)).toMatch(
        /^linha 2: .*não aceitou a reserva \(.*protected cell/,
      );
    }
  });

  it("B6: proteção só na coluna A → ID, retorno e controle ficam gravados e a linha não volta", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([linhaValida()]);
    const r = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      sheets: { "Marcar publicado": PROTEGIDA },
    });
    expect(celula(abas, 2, "ID no Mapa")).toBe("70001");
    expect(celula(abas, 2, RETORNO)).toMatch(/^criado em /);
    expect(celula(abas, 2, "")).toBe("FALSE");
    expect(r.erro).toBeNull();
    expect(registros(abas)).toHaveLength(1);
    expect(registros(abas)[0]?.at(-1)).toMatch(
      /a coluna A não foi marcada \(.*protected cell/,
    );
  });

  it("B6: falha passageira do Google é tentada de novo e o envio segue", async () => {
    const vez = new Map<string, number>();
    const passageira = (c: Chamada) => {
      const n = (vez.get(c.no) ?? 0) + 1;
      vez.set(c.no, n);
      return n % 3 === 0
        ? undefined
        : json(429, { error: { message: "Quota exceeded" } });
    };
    const abas = planilhaCom([linhaValida()]);
    const r = await lerPlanilha(abas, {
      modo: "publicar",
      sheets: Object.fromEntries(
        SHEETS.filter((n) => n !== "Gravar reserva").map((n) => [
          n,
          passageira,
        ]),
      ),
    });
    expect(r.erro).toBeNull();
    expect(doNo(r, "Criar rascunho")).toHaveLength(1);
    expect(celula(abas, 2, "")).toBe("TRUE");
    expect(celula(abas, 2, "Validação")).toBe("Validado");
    expect(registros(abas)).toHaveLength(1);
  });

  it("S5 (B3): execução com leitura velha, depois que outra terminou → não envia", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([linhaValida()]);
    const velha = sheetsFalso(copiar(abas));
    await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    const r = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      sheets: { "Ler planilha": (c) => velha(c) },
    });
    expect(noMapa(r)).toEqual([]);
    expect(r.erro).toBeNull();
    expect(m.eventos).toHaveLength(1);
  });

  it("S5: outra execução reservou depois de mim → a reserva dela vale e eu não envio", async () => {
    const abas = planilhaCom([linhaValida()]);
    const dela = "enviando v2:00000000000000 999-0 2026-12-23T13:00:01.000Z";
    const r = await lerPlanilha(abas, {
      modo: "publicar",
      sheets: { "Reler reserva": umaVez((a) => por(a, 2, CONTROLE, dela)) },
    });
    expect(noMapa(r)).toEqual([]);
    expect(celula(abas, 2, CONTROLE)).toBe(dela);
  });

  it("B3: leitura que começa mais de 30 s depois do gatilho termina sem ler a planilha", async () => {
    const abas = planilhaCom([linhaValida()]);
    const tarde = await lerPlanilha(abas, { atrasoMs: 30_001 });
    expect(tarde.erro).toBeNull();
    expect(tarde.chamadas).toEqual([]);
    const noPrazo = await lerPlanilha(abas, { atrasoMs: 30_000 });
    expect(doNo(noPrazo, "Criar rascunho")).toHaveLength(1);
  });

  // S6b (B5): o que decide é o passo que falhou, não o texto da mensagem.
  const semResposta: RespostaFalsa = { error: { message: "timeout" } };
  const quinhentosComJson = json(500, { error: true, data: "erro interno" });
  const escritasSemConfirmacao = [
    ["Criar rascunho", ""],
    ["Publicar evento", ""],
    ["Atualizar evento", "ID"],
    ["Atualizar ocorrência", "ID"],
    ["Completar rascunho", "rascunho"],
  ].flatMap(([passo, caso]) => [
    [passo, caso, "sem resposta", semResposta] as const,
    [passo, caso, "502 em HTML", html(502)] as const,
    [passo, caso, "500 em JSON", quinhentosComJson] as const,
    [passo, caso, "200 sem id", json(200, { ok: 1 })] as const,
  ]);
  const leiturasFalhas = [
    ["Buscar eventos iguais", ""],
    ["Ler evento existente", "ID"],
    ["Ler ocorrências do evento", "ID"],
  ].flatMap(([passo, caso]) => [
    [passo, caso, "sem resposta", semResposta] as const,
    [passo, caso, "502 em HTML", html(502)] as const,
    [passo, caso, "401", json(401, {})] as const,
  ]);

  /** Planilha com uma linha pronta para o caso, já conhecida do Mapa. */
  async function prepararCaso(caso: string | undefined) {
    const m = mapaComEstado();
    const abas = planilhaCom([linhaValida()]);
    if (caso !== "") {
      await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
      por(abas, 2, DESCRICAO, "Texto novo.");
      const [e] = m.eventos;
      if (caso === "rascunho" && e) {
        e.status = 0;
        e.ocorrencias = [];
      }
    }
    return { m, abas, antes: registros(abas).length };
  }

  it.each(escritasSemConfirmacao)(
    "S6b: %s%s, %s → estado desconhecido, registrado e sem reenvio",
    async (passo, caso, _falha, resposta) => {
      const { m, abas, antes } = await prepararCaso(caso);
      const r = await lerPlanilha(abas, {
        modo: "publicar",
        mapa: (c) => (c.no === passo ? resposta : m.mapa(c)),
      });
      expect(doNo(r, String(passo))).toHaveLength(1);
      expect(celula(abas, 2, RETORNO)).toMatch(
        /^falha em .*estado desconhecido/,
      );
      expect(celula(abas, 2, CONTROLE)).toBe("");
      expect(registros(abas)).toHaveLength(antes + 1);
      por(abas, 2, NOME, "Nome ajustado");
      const r2 = await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
      expect(noMapa(r2)).toEqual([]);
    },
  );

  it.each(leiturasFalhas)(
    "S6b: %s%s, %s → nada escrito, sem registro, e a leitura seguinte tenta de novo",
    async (passo, caso, _falha, resposta) => {
      const { m, abas, antes } = await prepararCaso(caso);
      const r = await lerPlanilha(abas, {
        modo: "publicar",
        mapa: (c) => (c.no === passo ? resposta : m.mapa(c)),
      });
      expect(r.erro).toBeNull();
      expect(escritas(r)).toEqual([]);
      expect(celula(abas, 2, RETORNO)).toMatch(
        /^erro em .*nova tentativa na próxima leitura/,
      );
      expect(registros(abas)).toHaveLength(antes);
      const r2 = await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
      expect(escritas(r2).length).toBeGreaterThan(0);
      expect(celula(abas, 2, RETORNO)).toMatch(/^(criado|atualizado) em /);
      expect(m.eventos).toHaveLength(1);
    },
  );

  it("B5: recusa explícita do Mapa é certa: registrada e sem reenvio até a linha mudar", async () => {
    const m = mapaComEstado({
      "Criar rascunho": () =>
        json(400, { error: true, data: { name: "obrigatório" } }),
    });
    const abas = planilhaCom([linhaValida()]);
    await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(celula(abas, 2, RETORNO)).toMatch(/^erro em .*Nada foi criado/);
    expect(celula(abas, 2, CONTROLE)).toMatch(/^v2:/);
    expect(registros(abas)).toHaveLength(1);
    const r2 = await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(noMapa(r2)).toEqual([]);
  });

  it("B5: leitura do dono que falha depois de criar é registrada com o ID; apagar o controle publica o mesmo evento", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([linhaValida()]);
    await lerPlanilha(abas, {
      modo: "publicar",
      mapa: (c) =>
        c.no === "Ler dono antes de publicar" ? html(502) : m.mapa(c),
    });
    expect(celula(abas, 2, RETORNO)).toMatch(
      /^erro em .*apague o Controle do envio/,
    );
    expect(celula(abas, 2, "ID no Mapa")).toBe("70001");
    expect(registros(abas)).toHaveLength(1);
    por(abas, 2, CONTROLE, "");
    await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(m.eventos.map((e) => e.status)).toEqual([1]);
  });

  it("S7, S8, S9 (D1): coluna nova não reenvia; espaço cadastrado e rascunho → publicar reenviam", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([
      linhaValida(),
      linhaValida({ [NOME]: "Sem espaço", Espaço: "Casa Nova" }),
    ]);
    await lerPlanilha(abas, { modo: "rascunho", mapa: m.mapa });
    for (const [i, l] of aba(abas).entries()) {
      l.push(i === 0 ? "Responsável" : "");
    }
    const quieta = await lerPlanilha(abas, { modo: "rascunho", mapa: m.mapa });
    expect(noMapa(quieta)).toEqual([]);
    (abas.get("Espaço") ?? []).push(["Casa Nova", "9001"]);
    await lerPlanilha(abas, { modo: "rascunho", mapa: m.mapa });
    expect(m.eventos.map((e) => e.status)).toEqual([0, 0]);
    await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(m.eventos.map((e) => e.status)).toEqual([1, 1]);
  });

  it("S10 (M1): linha inserida entre a releitura e a gravação → a atingida volta ao que era, a certa é gravada e há registro da restauração", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([
      linhaValida({ [NOME]: "Outro evento", Publicar: "" }),
      linhaValida(),
    ]);
    const outra = [...(aba(abas)[1] as string[])];
    const r = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      sheets: { "Gravar na linha": umaVez(inserirNoTopo) },
    });
    expect(doNo(r, "Restaurar linha")).toHaveLength(1);
    expect(aba(abas)[2]).toEqual(outra);
    expect(registros(abas).map((l) => l[6])).toEqual(["criado", "restauração"]);
    expect(registros(abas)[0]?.[7]).toBe("70001");
    expect(registros(abas)[1]?.at(-1)).toMatch(/caiu na linha 3/);
    expect(r.erro).toBeNull();
    expect(doNo(r, "Gravar na linha")).toHaveLength(2);
    expect(celula(abas, 4, CONTROLE)).toMatch(/^v2:/);
    const r2 = await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    expect(noMapa(r2)).toEqual([]);
  });

  it("S11 (M2): Publicar trocado para não na espera, antes ou depois de reservar → não publica", async () => {
    for (const no of ["Reler planilha", "Reler reserva"]) {
      const m = mapaComEstado();
      const abas = planilhaCom([
        linhaValida({ [NOME]: "Primeiro" }),
        linhaValida({ [NOME]: "Cancelado" }),
      ]);
      const r = await lerPlanilha(abas, {
        modo: "publicar",
        mapa: m.mapa,
        sheets: {
          [no]: (_c, a) => {
            const reservada = celula(a, 3, CONTROLE).startsWith("enviando");
            if (no === "Reler planilha" || reservada) {
              por(a, 3, "Publicar", "não");
            }
            return undefined;
          },
        },
      });
      expect(r.erro, no).toBeNull();
      expect(m.eventos.map((e) => e.name)).toEqual(["Primeiro"]);
      expect(celula(abas, 3, CONTROLE), no).toBe("");
    }
  });

  it("S14: rascunho só toca em ID, Retorno e Controle; a coluna A, sozinha, vai no segundo pedido, só em publicar", async () => {
    for (const modo of ["rascunho", "publicar"] as const) {
      // Entre as 20 primeiras, a que vai ao Mapa tem Status vazio na amostra.
      const abas = planilhaDaAmostra((i) => i < 20, true, "Ok");
      const cab = aba(abas)[0] ?? [];
      const inicio = copiar(abas);
      const r = await lerPlanilha(abas, { modo, mapa: mapaComEstado().mapa });
      const colunas = (no: string) =>
        new Set(
          doNo(r, no).flatMap((c) =>
            (c.corpo as { data: { range: string }[] }).data.map((d) => {
              const letras = /!([A-Z]+)/.exec(d.range)?.[1] ?? "";
              const n = [...letras].reduce(
                (s, ch) => s * 26 + ch.charCodeAt(0) - 64,
                0,
              );
              return cab[n - 1]?.trim();
            }),
          ),
        );
      expect(colunas("Gravar reserva")).toEqual(new Set([CONTROLE]));
      expect(colunas("Gravar na linha")).toEqual(
        new Set(["ID no Mapa", RETORNO, CONTROLE]),
      );
      expect(colunas("Marcar publicado")).toEqual(
        new Set(modo === "publicar" ? [""] : []),
      );
      const daColuna = (a: Abas, j: number) => aba(a).map((l) => l[j]);
      const validacao = cab.indexOf("Validação");
      expect(daColuna(abas, validacao)).toEqual(daColuna(inicio, validacao));
      if (modo === "rascunho") {
        expect(daColuna(abas, 0)).toEqual(daColuna(inicio, 0));
      }
    }
  });

  it("S21: execução cortada no meio do envio → não reenvia; vencida, vira estado desconhecido registrado uma vez", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([linhaValida()]);
    await percorrer({
      fluxo: FLUXOS.publicar,
      inicio: GATILHO,
      itens: [],
      mapa: m.mapa,
      planilha: sheetsFalso(abas),
      parar: "Preparar ocorrência",
    });
    const cedo = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      agoraMs: AGORA_MS + 5 * MINUTO,
    });
    expect(cedo.chamadas.map((c) => c.no)).toEqual(["Ler planilha"]);
    // Vencida que a planilha não deixa marcar: só a linha de falha da leitura.
    const recusada = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      agoraMs: AGORA_MS + 16 * MINUTO,
      sheets: { "Gravar na linha": PROTEGIDA },
    });
    expect(recusada.erro).toBeNull();
    expect(registros(abas).map((l) => [l[1], l[6]])).toEqual([["", "falha"]]);
    expect(registros(abas)[0]?.at(-1)).toMatch(/a gravação na linha falhou/);
    const tarde = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      agoraMs: AGORA_MS + 20 * MINUTO,
    });
    expect(noMapa(tarde)).toEqual([]);
    expect(celula(abas, 2, RETORNO)).toMatch(
      /^falha em .*passou de 15 minutos.*na aba Envios do Mapa.*estado desconhecido/,
    );
    expect(registros(abas)).toHaveLength(2);
    const depois = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      agoraMs: AGORA_MS + 25 * MINUTO,
    });
    expect(depois.chamadas.map((c) => c.no)).toEqual(["Ler planilha"]);
    expect(m.eventos).toHaveLength(1);
  });

  it("M4: depois de 120 s nenhuma linha nova começa; as demais vão na leitura seguinte", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom(
      Array.from({ length: 6 }, (_, i) => linhaValida({ [NOME]: `S ${i}` })),
    );
    const r1 = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      porChamadaMs: 4_000,
    });
    expect(r1.erro).toBeNull();
    // 1 leitura + 13 chamadas por linha criada, a 4 s cada: a 1ª começa em
    // 4 s, a 2ª em 56 s, a 3ª em 108 s; a 4ª começaria em 160 s.
    expect(r1.chamadas).toHaveLength(1 + 3 * 13);
    expect(m.eventos).toHaveLength(3);
    for (const l of [5, 6, 7]) expect(celula(abas, l, CONTROLE)).toBe("");
    const r2 = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      agoraMs: AGORA_MS + 5 * MINUTO,
    });
    expect(doNo(r2, "Criar rascunho")).toHaveLength(3);
    expect(m.eventos).toHaveLength(6);
  });

  it("S24: vinte linhas que a planilha não deixa gravar não prendem as cinco de baixo", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom(
      Array.from({ length: 25 }, (_, i) =>
        linhaValida({ [NOME]: `Show ${i + 1}` }),
      ),
    );
    for (let i = 0; i < 3; i++) {
      await lerPlanilha(abas, {
        modo: "publicar",
        mapa: m.mapa,
        agoraMs: AGORA_MS + i * 5 * MINUTO,
        sheets: {
          "Gravar reserva": (c) => {
            const { data } = c.corpo as { data: { range: string }[] };
            const linha = Number(/(\d+)$/.exec(data[0]?.range ?? "")?.[1]);
            return linha <= 21 ? PROTEGIDA() : undefined;
          },
        },
      });
    }
    expect(m.eventos.map((e) => e.name).sort()).toEqual([
      "Show 21",
      "Show 22",
      "Show 23",
      "Show 24",
      "Show 25",
    ]);
  });

  // Achados R1–R6 da segunda revisão, com as entradas N* dela.
  const min5 = (n: number) => AGORA_MS + n * 5 * MINUTO;
  const linhaDoPedido = (c: Chamada) => {
    const { data } = c.corpo as { data: { range: string }[] };
    return Number(/(\d+)$/.exec(data[0]?.range ?? "")?.[1]);
  };
  const publicos = (m: ReturnType<typeof mapaComEstado>) =>
    m.eventos.filter((e) => e.status === 1);

  it("R1: a aba inteira é lida uma vez; as releituras pedem só linha e colunas", async () => {
    const abas = planilhaCom([linhaValida(), linhaValida({ [NOME]: "Dois" })]);
    const r = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: mapaComEstado().mapa,
    });
    const intervalos = (c: Chamada) =>
      new URL(c.url).searchParams.getAll("ranges");
    expect(doNo(r, "Ler planilha")).toHaveLength(1);
    for (const no of SHEETS_LEITURA.filter((n) => n !== "Ler planilha")) {
      expect(doNo(r, no), no).toHaveLength(2);
      for (const i of doNo(r, no).flatMap(intervalos)) {
        expect(i, no).toMatch(/^'[^']+'!(\d+:\d+|[A-Z]+:[A-Z]+)$/);
      }
    }
  });

  it("R1: problema que o registro da linha não aceitou vai ao fim da leitura; a execução só falha se nem isso for gravado", async () => {
    for (const aceita of [true, false]) {
      const abas = planilhaCom([linhaValida()]);
      const r = await lerPlanilha(abas, {
        modo: "publicar",
        mapa: mapaComEstado().mapa,
        sheets: {
          "Registrar envio": PROTEGIDA,
          ...(aceita ? {} : { "Registrar falha da leitura": PROTEGIDA }),
        },
      });
      if (aceita) {
        expect(r.erro).toBeNull();
        expect(registros(abas)).toHaveLength(1);
        expect(registros(abas)[0]?.at(-1)).toMatch(
          /^linha 2 \(id 70001\): o registro .*falhou/,
        );
      } else {
        expect(r.erro).toMatch(/^Falha da leitura: .*id 70001.*sem registro/);
      }
    }
  });

  it("R2 (N6): linha inserida antes de Gravar na linha → a certa fica com ID e marca, e corrigir a hora não cria outro evento", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([
      linhaValida({ [NOME]: "Outro", Publicar: "" }),
      linhaValida(),
    ]);
    await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      sheets: { "Gravar na linha": umaVez(inserirNoTopo) },
    });
    expect(celula(abas, 4, "ID no Mapa")).toBe("70001");
    expect(celula(abas, 4, "")).toBe("TRUE");
    expect(celula(abas, 4, "Validação")).toBe("Validado");
    por(abas, 4, "Hora inicial", "20:00");
    await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      agoraMs: min5(4),
    });
    expect(m.eventos).toHaveLength(1);
    expect(m.eventos[0]?.ocorrencias[0]?.rule.startsAt).toBe("20:00");
  });

  it.each([
    ["não publicada", { Publicar: "" }],
    [
      "já publicada",
      { Publicar: "", publicado: "TRUE", Validação: "PUBLICADO" },
    ],
  ])(
    "R2 (N7): linha inserida antes de Marcar publicado, vizinha %s → a certa é marcada e a vizinha volta",
    async (_n, vizinha) => {
      const m = mapaComEstado();
      const abas = planilhaCom([
        linhaValida({ [NOME]: "Outro", ...vizinha }),
        linhaValida(),
      ]);
      const outra = [...(aba(abas)[1] as string[])];
      const r = await lerPlanilha(abas, {
        modo: "publicar",
        mapa: m.mapa,
        sheets: { "Marcar publicado": umaVez(inserirNoTopo) },
      });
      expect(r.erro).toBeNull();
      expect(aba(abas)[2]).toEqual(outra);
      expect(celula(abas, 4, "")).toBe("TRUE");
      expect(celula(abas, 4, "Validação")).toBe("Validado");
      expect(celula(abas, 4, "ID no Mapa")).toBe("70001");
      expect(registros(abas)[0]?.slice(0, 2)).toEqual([AGORA, "4"]);
      const r2 = await lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
      expect(r2.chamadas.map((c) => c.no)).toEqual(["Ler planilha"]);
    },
  );

  it("nenhum pedido de gravação leva Validação, nem a restauração", async () => {
    for (const no of ["Gravar na linha", "Marcar publicado"]) {
      const abas = planilhaCom([
        linhaValida({ [NOME]: "Outro", Publicar: "" }),
        linhaValida(),
      ]);
      const cab = aba(abas)[0] ?? [];
      const r = await lerPlanilha(abas, {
        modo: "publicar",
        mapa: mapaComEstado().mapa,
        sheets: { [no]: umaVez(inserirNoTopo) },
      });
      const gravacoes = r.chamadas.filter((c) =>
        c.url.endsWith("/values:batchUpdate"),
      );
      const colunas = (cs: Chamada[]) =>
        cs.flatMap((c) =>
          (c.corpo as { data: { range: string }[] }).data.map(
            (d) =>
              cab[indiceDaColuna(/!([A-Z]+)\d+$/.exec(d.range)?.[1] ?? "")],
          ),
        );
      expect(doNo(r, "Restaurar linha"), no).toHaveLength(1);
      expect(colunas(doNo(r, "Restaurar linha")), no).toContain("");
      expect(new Set(colunas(doNo(r, "Marcar publicado"))), no).toEqual(
        new Set([""]),
      );
      expect(new Set(colunas(gravacoes)), no).toEqual(
        new Set(["", "ID no Mapa", RETORNO, CONTROLE]),
      );
    }
  });

  it("R2: desvio também na segunda gravação → a atingida volta e não há terceira", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([
      linhaValida({ [NOME]: "Outro", Publicar: "" }),
      linhaValida(),
    ]);
    const outra = [...(aba(abas)[1] as string[])];
    const r = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      sheets: {
        "Gravar na linha": (_c, a) => {
          inserirNoTopo(a);
          return undefined;
        },
      },
    });
    expect(doNo(r, "Gravar na linha")).toHaveLength(2);
    expect(aba(abas)[3]).toEqual(outra);
    expect(celula(abas, 5, CONTROLE)).toMatch(/^enviando /);
    expect(registros(abas).map((l) => l[6])).toEqual([
      "criado",
      "restauração",
      "restauração",
    ]);
  });

  it("R2: valores da outra linha não devolvidos → não grava de novo", async () => {
    const abas = planilhaCom([
      linhaValida({ [NOME]: "Outro", Publicar: "" }),
      linhaValida(),
    ]);
    const r = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: mapaComEstado().mapa,
      sheets: {
        "Gravar na linha": umaVez(inserirNoTopo),
        "Restaurar linha": PROTEGIDA,
      },
    });
    expect(doNo(r, "Gravar na linha")).toHaveLength(1);
    expect(registros(abas)[0]?.at(-1)).toMatch(/não foram devolvidos/);
  });

  it("R2 (N13): linha copiada durante o envio → vencida, o retorno diz onde procurar o ID", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([linhaValida()]);
    await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      sheets: {
        "Reler planilha": umaVez((a) => {
          aba(a).push([...(aba(a)[1] as string[])]);
        }),
      },
    });
    expect(registros(abas)[0]?.[7]).toBe("70001");
    await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      agoraMs: min5(4),
    });
    for (const l of [2, 3]) {
      expect(celula(abas, l, RETORNO)).toMatch(
        /o ID do evento pode estar na aba Envios do Mapa.*estado desconhecido/,
      );
    }
    expect(m.eventos).toHaveLength(1);
  });

  it("R3 (N1): gêmeas com sim → uma publicada, a outra recusada como repetida; correções da publicada seguem passando", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom([
      linhaValida(),
      linhaValida({ [DESCRICAO]: "Mesma sessão, outra descrição." }),
    ]);
    const ler = () => lerPlanilha(abas, { modo: "publicar", mapa: m.mapa });
    await ler();
    const dona = celula(abas, 2, "ID no Mapa") === "" ? 3 : 2;
    const gemea = 5 - dona;
    const conferir = (situacao: string) => {
      expect(celula(abas, dona, RETORNO)).toMatch(
        new RegExp(`^${situacao} em `),
      );
      expect(celula(abas, dona, "ID no Mapa")).toBe("70001");
      expect(celula(abas, gemea, RETORNO)).toMatch(
        new RegExp(`^recusado em .*repetida da linha ${dona}`),
      );
      expect(celula(abas, gemea, "ID no Mapa")).toBe("");
      expect(celula(abas, gemea, "")).toBe("FALSE");
    };
    conferir("criado");
    expect((await ler()).chamadas.map((c) => c.no)).toEqual(["Ler planilha"]);
    for (const c of ["ID no Mapa", RETORNO, CONTROLE, ""]) {
      por(abas, gemea, c, c === "" ? "FALSE" : "");
    }
    por(abas, dona, DESCRICAO, "Correção na linha original.");
    await ler();
    await ler();
    conferir("atualizado");
    expect(m.eventos).toHaveLength(1);
  });

  it.each([
    ["como está", undefined],
    ["com Status = Ok em todas", "Ok"],
  ])(
    "R3 (N1b): amostra inteira com sim, %s → nenhuma publicada vira recusada e nenhum ID se repete",
    async (_n, status) => {
      const m = mapaComEstado();
      const abas = planilhaDaAmostra(() => true, true, status);
      const total = CORPO_AMOSTRA.length;
      const linhas = Array.from({ length: total }, (_, i) => i + 2);
      const publicadas = new Set<number>();
      for (let i = 0; i < 8; i++) {
        await lerPlanilha(abas, {
          modo: "publicar",
          mapa: m.mapa,
          agoraMs: min5(i),
          porChamadaMs: 300,
        });
        for (const l of linhas) {
          const publicada = celula(abas, l, "ID no Mapa") !== "";
          if (publicada) publicadas.add(l);
          if (publicadas.has(l)) {
            expect(celula(abas, l, RETORNO), `linha ${l}`).toMatch(
              /^criado em /,
            );
          }
        }
      }
      const ids = linhas
        .map((l) => celula(abas, l, "ID no Mapa"))
        .filter((id) => id !== "");
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toHaveLength(m.eventos.length);
      expect(linhas.every((l) => celula(abas, l, RETORNO) !== "")).toBe(true);
      const repetidas = linhas.filter((l) =>
        celula(abas, l, RETORNO).includes("repetida da linha"),
      );
      // Na amostra como está, a segunda linha de cada par igual tem Status vazio.
      if (status === "Ok") expect(repetidas.length).toBeGreaterThan(0);
      const semStatus = linhas.filter((l) => celula(abas, l, "Status") === "");
      expect(semStatus).toHaveLength(status === "Ok" ? 0 : 25);
      for (const l of semStatus) {
        expect(celula(abas, l, "ID no Mapa")).toBe("");
        expect(celula(abas, l, RETORNO)).toMatch(/^recusado em .*; Status: /);
      }
    },
    // Oito leituras da amostra inteira: no runner do GitHub passa dos 5 s padrão.
    30_000,
  );

  it("R4 (N2): dez linhas protegidas em cima não seguram as cinco boas", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom(
      Array.from({ length: 15 }, (_, i) =>
        linhaValida({ [NOME]: `Show ${i + 1}` }),
      ),
    );
    for (let i = 0; i < 6; i++) {
      await lerPlanilha(abas, {
        modo: "publicar",
        mapa: m.mapa,
        agoraMs: min5(i),
        porChamadaMs: 2900,
        sheets: {
          "Gravar reserva": (c) =>
            linhaDoPedido(c) <= 11 ? PROTEGIDA() : undefined,
        },
      });
    }
    expect(
      publicos(m)
        .map((e) => e.name)
        .sort(),
    ).toEqual([11, 12, 13, 14, 15].map((n) => `Show ${n}`));
  });

  it("R4 (N3): vencidas que não dá para marcar ficam depois das linhas boas", async () => {
    const m = mapaComEstado();
    const abas = planilhaCom(
      Array.from({ length: 12 }, (_, i) =>
        linhaValida({ [NOME]: `Show ${i + 1}` }),
      ),
    );
    for (let l = 2; l <= 11; l++) {
      por(
        abas,
        l,
        CONTROLE,
        `enviando v2:00000000000000 9-${l} 2026-12-23T10:00:00.000Z`,
      );
    }
    const r = await lerPlanilha(abas, {
      modo: "publicar",
      mapa: m.mapa,
      porChamadaMs: 2900,
      sheets: {
        "Gravar na linha": (c) =>
          linhaDoPedido(c) <= 11 ? PROTEGIDA() : undefined,
      },
    });
    expect(publicos(m)).toHaveLength(2);
    // Só começam até 120 s, e nunca mais de 5 por leitura.
    const vencidas = doNo(r, "Reler planilha").length - 2;
    expect(vencidas).toBeGreaterThan(0);
    expect(vencidas).toBeLessThanOrEqual(5);
  });

  it("R6 (N12): reserva recusada não é tentada de novo por cima da de outra execução", async () => {
    const abas = planilhaCom([linhaValida()]);
    const dela = "enviando v2:00000000000000 999-0 2026-12-23T13:00:01.000Z";
    const r = await lerPlanilha(abas, {
      modo: "publicar",
      sheets: {
        "Gravar reserva": (_c, a) => {
          por(a, 2, CONTROLE, dela);
          return json(429, { error: { message: "Quota exceeded" } });
        },
      },
    });
    expect(doNo(r, "Gravar reserva")).toHaveLength(1);
    expect(noMapa(r)).toEqual([]);
    expect(celula(abas, 2, CONTROLE)).toBe(dela);
  });
});
