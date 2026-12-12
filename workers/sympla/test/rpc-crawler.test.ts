import { describe, expect, it, vi } from "vitest";
import type { EventoColetado } from "../src/lote.ts";
import {
  concederExecucaoColeta,
  finalizarExecucaoColeta,
  registrarColetaComLease,
} from "../src/rpc-crawler.ts";

const CHAVE = "sb_secret_teste_nao_real";
const RUN_KEY = "63000000-0000-4000-8000-000000000002";
const CONCESSAO = {
  job_run_id: 42,
  lock_key: "63000000-0000-4000-8000-000000000001",
  expira_em: "2026-11-20T11:00:00+00:00",
};
const EVENTO: EventoColetado = {
  external_id: "1",
  source_url: null,
  title: "Show",
  description: null,
  normalized_title: "show",
  starts_at: null,
  ends_at: null,
  venue_name: null,
  venue_address: null,
  venue_raw: null,
  city: null,
  modality: "unknown",
  collection_status: "incomplete",
  collection_reason: "missing_start",
  price_raw: null,
  avatar_url: null,
  raw_json: {},
};

function responder(status: number, corpo: unknown) {
  return vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify(corpo), { status }),
  );
}

describe("concederExecucaoColeta", () => {
  it("chama a RPC com a chave só nos cabeçalhos e recusa redirecionamento", async () => {
    const fetch = responder(200, CONCESSAO);
    const resultado = await concederExecucaoColeta(
      { url: new URL("http://127.0.0.1:54321"), chave: CHAVE, fetch },
      "sympla",
      900,
    );
    expect(resultado).toEqual(CONCESSAO);
    const [alvo, init] = fetch.mock.calls[0] ?? [];
    expect(String(alvo)).toBe(
      "http://127.0.0.1:54321/rest/v1/rpc/conceder_execucao_coleta",
    );
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.headers).toMatchObject({
      apikey: CHAVE,
      authorization: `Bearer ${CHAVE}`,
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      p_source_slug: "sympla",
      p_lease_segundos: 900,
    });
    expect(String(init?.body)).not.toContain(CHAVE);
  });

  it("usa 1080s de lease por padrão", async () => {
    const fetch = responder(200, CONCESSAO);
    await concederExecucaoColeta(
      { url: new URL("https://abc.supabase.co"), chave: CHAVE, fetch },
      "sympla",
    );
    const [, init] = fetch.mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body)).p_lease_segundos).toBe(1080);
  });

  it("concessão já ativa vira erro com status e código, sem a chave", async () => {
    const fetch = responder(409, {
      code: "55P03",
      message: "conceder_execucao_coleta: já existe concessão ativa",
    });
    const erro = await concederExecucaoColeta(
      { url: new URL("https://abc.supabase.co"), chave: CHAVE, fetch },
      "sympla",
    ).catch((e: unknown) => e as Error);
    expect(erro).toBeInstanceOf(Error);
    expect((erro as Error).message).toBe(
      "conceder_execucao_coleta respondeu 409 (55P03): conceder_execucao_coleta: já existe concessão ativa",
    );
    expect((erro as Error).message).not.toContain(CHAVE);
  });

  it("resposta fora do contrato é rejeitada", async () => {
    await expect(
      concederExecucaoColeta(
        {
          url: new URL("https://abc.supabase.co"),
          chave: CHAVE,
          fetch: responder(200, { ok: true }),
        },
        "sympla",
      ),
    ).rejects.toThrow();
  });
});

describe("finalizarExecucaoColeta", () => {
  const FINALIZACAO = {
    job_run_id: CONCESSAO.job_run_id,
    status: "succeeded" as const,
    counters: { candidatos: 3 },
  };

  it("envia job_run_id, lock_key, status, counters e erro", async () => {
    const fetch = responder(200, FINALIZACAO);
    const resultado = await finalizarExecucaoColeta(
      { url: new URL("http://127.0.0.1:54321"), chave: CHAVE, fetch },
      CONCESSAO,
      "succeeded",
      { candidatos: 3 },
      null,
    );
    expect(resultado).toEqual(FINALIZACAO);
    const [alvo, init] = fetch.mock.calls[0] ?? [];
    expect(String(alvo)).toBe(
      "http://127.0.0.1:54321/rest/v1/rpc/finalizar_execucao_coleta",
    );
    expect(init?.redirect).toBe("error");
    expect(JSON.parse(String(init?.body))).toEqual({
      p_job_run_id: CONCESSAO.job_run_id,
      p_lock_key: CONCESSAO.lock_key,
      p_status: "succeeded",
      p_counters: { candidatos: 3 },
      p_error: null,
    });
  });

  it("lock_key incorreto vira erro sem a chave no corpo nem na mensagem", async () => {
    const fetch = responder(403, {
      code: "42501",
      message:
        "finalizar_execucao_coleta: lock_key não corresponde à concessão",
    });
    const erro = await finalizarExecucaoColeta(
      { url: new URL("https://abc.supabase.co"), chave: CHAVE, fetch },
      CONCESSAO,
      "succeeded",
    ).catch((e: unknown) => e as Error);
    expect((erro as Error).message).toContain("lock_key não corresponde");
    expect((erro as Error).message).not.toContain(CHAVE);
  });
});

describe("registrarColetaComLease", () => {
  const RESULTADO = {
    run_key: RUN_KEY,
    source_slug: "sympla",
    job_run_id: 99,
    recebidos: 1,
    inseridos: 1,
    atualizados: 0,
    inalterados: 0,
    eventos: [{ external_id: "1", event_id: 10, acao: "inserido", version: 1 }],
  };

  it("envia job_run_id, lock_key, run_key e eventos para registrar_coleta_com_lease", async () => {
    const fetch = responder(200, RESULTADO);
    const resultado = await registrarColetaComLease(
      { url: new URL("http://127.0.0.1:54321"), chave: CHAVE, fetch },
      CONCESSAO,
      RUN_KEY,
      [EVENTO],
    );
    expect(resultado).toEqual(RESULTADO);
    const [alvo, init] = fetch.mock.calls[0] ?? [];
    expect(String(alvo)).toBe(
      "http://127.0.0.1:54321/rest/v1/rpc/registrar_coleta_com_lease",
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      p_job_run_id: CONCESSAO.job_run_id,
      p_lock_key: CONCESSAO.lock_key,
      p_run_key: RUN_KEY,
      p_eventos: [EVENTO],
    });
  });

  it("rejeita lote vazio sem sair do processo", async () => {
    const fetch = responder(200, RESULTADO);
    await expect(
      registrarColetaComLease(
        { url: new URL("http://127.0.0.1:54321"), chave: CHAVE, fetch },
        CONCESSAO,
        RUN_KEY,
        [],
      ),
    ).rejects.toThrow(/1 a 500/);
    expect(fetch).not.toHaveBeenCalled();
  });
});
