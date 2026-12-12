import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { executarColetaRede } from "../src/coletar-rede.ts";
import { executarCli } from "../src/execucao.ts";
import { robotsPermite } from "../src/robots.ts";

const URL_LISTA = "https://www.sympla.com.br/eventos/fortaleza-ce";
const URL_EVENTO = "https://www.sympla.com.br/evento/show-um/9000001";
const AGORA = new Date("2026-01-01T00:00:00Z");

const LISTA_HTML = `<a href="${URL_EVENTO}">Show Um</a>`;
const DETALHE_COMPLETO = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
  {
    props: {
      pageProps: {
        hydrationData: {
          eventHydration: {
            event: {
              id: 9000001,
              name: "Show Um",
              startDateMultiFormat: { ISO8601: "2026-01-10T20:00:00-03:00" },
              eventsAddress: {
                name: "Teatro",
                address: "Rua 1",
                city: "Fortaleza",
                state: "CE",
              },
            },
          },
        },
      },
    },
  },
)}</script>`;

const dirs: string[] = [];

async function criarManifesto(
  arquivos: Record<string, string>,
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "farol-sympla-cli-"));
  dirs.push(dir);
  const mapa: Record<string, string> = {};
  let i = 0;
  for (const [url, conteudo] of Object.entries(arquivos)) {
    const nome = `p${++i}.html`;
    await writeFile(join(dir, nome), conteudo, "utf8");
    mapa[url] = nome;
  }
  const caminho = join(dir, "manifesto.json");
  await writeFile(
    caminho,
    JSON.stringify({ entrada: URL_LISTA, arquivos: mapa }),
    "utf8",
  );
  return caminho;
}

afterEach(async () => {
  while (dirs.length > 0) {
    const dir = dirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe("execucao CLI", () => {
  it("recusa --url sem --autorizado", async () => {
    await expect(executarCli([`--url=${URL_LISTA}`])).rejects.toThrow(
      /--autorizado/,
    );
  });

  it("rejeita flags numéricas inválidas antes de qualquer requisição", async () => {
    await expect(
      executarCli([`--url=${URL_LISTA}`, "--autorizado", "--intervalo-ms=6s"]),
    ).rejects.toThrow(/intervalo-ms/);
    await expect(
      executarCli([`--url=${URL_LISTA}`, "--autorizado", "--intervalo-ms=0"]),
    ).rejects.toThrow(/intervalo-ms/);
    await expect(
      executarCli([
        `--url=${URL_LISTA}`,
        "--autorizado",
        "--limite-detalhes=-1",
      ]),
    ).rejects.toThrow(/limite-detalhes/);
  });

  it("checa robots.txt também nos detalhes e não faz GET quando /evento/ é proibido", async () => {
    const buscarRede = vi.fn(async (url: string) => ({
      tipo: "ok" as const,
      codigoHttp: 200,
      corpo: LISTA_HTML,
      urlFinal: url,
    }));
    const { relatorio, codigoSaida } = await executarCli(
      [`--url=${URL_LISTA}`, "--autorizado"],
      {
        agora: AGORA,
        dormir: async () => {},
        verificarRobots: async () => ({
          status: "permitido",
          permite: (u) =>
            robotsPermite("User-agent: *\nDisallow: /evento/\n", u.pathname),
        }),
        buscarRede,
      },
    );

    expect(buscarRede).toHaveBeenCalledTimes(1);
    expect(buscarRede).toHaveBeenCalledWith(URL_LISTA);
    expect(relatorio.eventos).toEqual([]);
    expect(relatorio.issues).toContainEqual({
      origem: URL_EVENTO,
      etapa: "leitura",
      motivo: "detalhe_bloqueado",
    });
    expect(codigoSaida).toBe(1);
  });

  it("modo fixture: completo sai 0 e página vazia sai 1", async () => {
    const okManifesto = await criarManifesto({
      [URL_LISTA]: LISTA_HTML,
      [URL_EVENTO]: DETALHE_COMPLETO,
    });
    const ok = await executarCli([okManifesto], { agora: AGORA });
    expect(ok.codigoSaida).toBe(0);
    expect(ok.relatorio.eventos).toHaveLength(1);

    const vazioManifesto = await criarManifesto({
      [URL_LISTA]: "<html><body></body></html>",
    });
    const vazio = await executarCli([vazioManifesto], { agora: AGORA });
    expect(vazio.codigoSaida).toBe(1);
  });
});

describe("coletar-rede CLI", () => {
  const URL_SB = new URL("http://127.0.0.1:54321");
  const CHAVE = "sb_secret_teste_nao_real";
  const RUN_KEY = "63000000-0000-4000-8000-000000000010";
  const CONCESSAO = {
    job_run_id: 7,
    lock_key: "63000000-0000-4000-8000-000000000011",
    expira_em: "2026-01-01T00:18:00Z",
  };

  function fetchRpc(
    handlers: Record<string, (body: Record<string, unknown>) => Response>,
  ) {
    return vi.fn<typeof fetch>(async (url, init) => {
      const nome = new URL(String(url)).pathname.split("/").pop() ?? "";
      const handler = handlers[nome];
      if (!handler) throw new Error(`RPC inesperada: ${nome}`);
      return handler(JSON.parse(String(init?.body ?? "{}")));
    });
  }

  it("encadeia concessão → registrar_coleta_com_lease → finalização no caminho feliz", async () => {
    const manifesto = await criarManifesto({
      [URL_LISTA]: LISTA_HTML,
      [URL_EVENTO]: DETALHE_COMPLETO,
    });
    const chamadas: string[] = [];
    const fetch = fetchRpc({
      conceder_execucao_coleta: () => {
        chamadas.push("conceder");
        return new Response(JSON.stringify(CONCESSAO), { status: 200 });
      },
      registrar_coleta_com_lease: (body) => {
        chamadas.push("gravar");
        expect(body.p_job_run_id).toBe(CONCESSAO.job_run_id);
        expect(body.p_lock_key).toBe(CONCESSAO.lock_key);
        return new Response(
          JSON.stringify({
            run_key: RUN_KEY,
            source_slug: "sympla",
            job_run_id: 8,
            recebidos: 1,
            inseridos: 1,
            atualizados: 0,
            inalterados: 0,
            eventos: [
              {
                external_id: "9000001",
                event_id: 1,
                acao: "inserido",
                version: 1,
              },
            ],
          }),
          { status: 200 },
        );
      },
      finalizar_execucao_coleta: (body) => {
        chamadas.push("finalizar");
        expect(body.p_status).toBe("succeeded");
        expect(body.p_error).toBeNull();
        return new Response(
          JSON.stringify({
            job_run_id: CONCESSAO.job_run_id,
            status: "succeeded",
            counters: body.p_counters,
          }),
          { status: 200 },
        );
      },
    });

    const { codigoSaida } = await executarColetaRede([manifesto], {
      conexao: { url: URL_SB, chave: CHAVE, fetch },
      runKey: RUN_KEY,
      agora: () => AGORA,
    });
    expect(chamadas).toEqual(["conceder", "gravar", "finalizar"]);
    expect(codigoSaida).toBe(0);
  });

  it("página vazia não grava eventos e finaliza como failed com detalhe de erro", async () => {
    const manifesto = await criarManifesto({
      [URL_LISTA]: "<html><body></body></html>",
    });
    const fetch = fetchRpc({
      conceder_execucao_coleta: () =>
        new Response(JSON.stringify(CONCESSAO), { status: 200 }),
      finalizar_execucao_coleta: (body) => {
        expect(body.p_status).toBe("failed");
        expect(body.p_error).not.toBeNull();
        return new Response(
          JSON.stringify({
            job_run_id: CONCESSAO.job_run_id,
            status: "failed",
            counters: body.p_counters,
          }),
          { status: 200 },
        );
      },
    });

    const { codigoSaida } = await executarColetaRede([manifesto], {
      conexao: { url: URL_SB, chave: CHAVE, fetch },
      runKey: RUN_KEY,
      agora: () => AGORA,
    });
    expect(codigoSaida).toBe(1);
  });

  it("recusa gravar se a lease já expirou e tenta liberar no catch", async () => {
    const manifesto = await criarManifesto({
      [URL_LISTA]: LISTA_HTML,
      [URL_EVENTO]: DETALHE_COMPLETO,
    });
    let gravou = false;
    let finalizouErro = false;
    const fetch = fetchRpc({
      conceder_execucao_coleta: () =>
        new Response(
          JSON.stringify({ ...CONCESSAO, expira_em: "2025-12-31T23:59:00Z" }),
          { status: 200 },
        ),
      registrar_coleta_com_lease: () => {
        gravou = true;
        return new Response("{}", { status: 200 });
      },
      finalizar_execucao_coleta: (body) => {
        finalizouErro = body.p_status === "failed";
        return new Response(
          JSON.stringify({ code: "55P03", message: "expirada" }),
          { status: 409 },
        );
      },
    });

    await expect(
      executarColetaRede([manifesto], {
        conexao: { url: URL_SB, chave: CHAVE, fetch },
        runKey: RUN_KEY,
        agora: () => AGORA,
      }),
    ).rejects.toThrow(/lease expirada/);
    expect(gravou).toBe(false);
    expect(finalizouErro).toBe(true);
  });
});
