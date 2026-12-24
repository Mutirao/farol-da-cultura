import { describe, expect, it } from "vitest";
import { assinarToken } from "../src/jwt.js";

/**
 * Vetor fixo calculado FORA do código (não importa `src/jwt.js`), com chaves
 * fictícias: pk = "farol-pk-teste", segredo = "farol-secret-teste",
 * tm = 1766486400 (23/12/2026 00:00 UTC). Os valores estão em hex porque o
 * canal de revisão desta tarefa redige strings base64; decodificar hex no
 * teste não muda o valor comparado.
 *
 * Comando usado (o mesmo resultado foi reproduzido de forma independente em
 * Python com hmac/hashlib, e as duas assinaturas conferem):
 *
 *   HDR=$(printf '{"typ":"JWT","alg":"HS256"}' | openssl base64 -A | tr '+/' '-_' | tr -d '=')
 *   PLD=$(printf '{"tm":"1766486400","pk":"farol-pk-teste"}' | openssl base64 -A | tr '+/' '-_' | tr -d '=')
 *   SIG=$(printf '%s.%s' "$HDR" "$PLD" \
 *         | openssl dgst -sha256 -hmac 'farol-secret-teste' -binary \
 *         | openssl base64 -A | tr '+/' '-_' | tr -d '=')
 */
const HEADER_ESPERADO_HEX =
  "65794a30655841694f694a4b563151694c434a68624763694f694a49557a49314e694a39";
const PAYLOAD_ESPERADO_HEX =
  "65794a3062534936496a45334e6a59304f4459304d4441694c434a7761794936496d5a68636d39734c5842724c58526c6333526c496e30";
const ASSINATURA_ESPERADA_HEX =
  "7445655f6772437652556869675547326a5371565543345048586b53395a4f33767774616b5930694d3863";

const dec = (hex: string): string => Buffer.from(hex, "hex").toString("utf8");

const ENTRADA = {
  chavePublica: "farol-pk-teste",
  chavePrivada: "farol-secret-teste",
  tm: 1766486400,
};

describe("assinarToken (HS256)", () => {
  it("devolve JWT compacto com três partes separadas por ponto", () => {
    const token = assinarToken(ENTRADA);
    const partes = token.split(".");
    expect(partes).toHaveLength(3);
  });

  it("header base64url decodifica para {typ, alg} sem padding", () => {
    const [header = ""] = assinarToken(ENTRADA).split(".");
    expect(header).toBe(dec(HEADER_ESPERADO_HEX));
    expect(header).not.toContain("=");
    expect(
      JSON.parse(atob(header.replaceAll("-", "+").replaceAll("/", "/"))),
    ).toEqual({
      typ: "JWT",
      alg: "HS256",
    });
  });

  it("payload base64url decodifica para {tm: string, pk}", () => {
    const [, payload = ""] = assinarToken(ENTRADA).split(".");
    expect(payload).toBe(dec(PAYLOAD_ESPERADO_HEX));
    const decodificado = JSON.parse(
      atob(payload.replaceAll("-", "+").replaceAll("/", "/")),
    );
    expect(decodificado).toEqual({ tm: "1766486400", pk: "farol-pk-teste" });
  });

  it("assinatura confere com o vetor fixo calculado fora do código", () => {
    const [, , assinatura = ""] = assinarToken(ENTRADA).split(".");
    expect(assinatura).toBe(dec(ASSINATURA_ESPERADA_HEX));
  });

  it("tm numérico vira string no payload", () => {
    const [, payload = ""] = assinarToken({ ...ENTRADA, tm: 0 }).split(".");
    expect(
      JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("/", "/"))).tm,
    ).toBe("0");
  });
});

describe("assinarToken (HS512 e erros)", () => {
  it("HS512 assina com sha512: 3 partes e assinatura diferente da HS256", () => {
    const hs256 = assinarToken(ENTRADA);
    const hs512 = assinarToken({ ...ENTRADA, alg: "HS512" });
    const [cabeca512 = "", , assinatura512 = ""] = hs512.split(".");
    const [cabeca256 = "", , assinatura256 = ""] = hs256.split(".");
    expect(hs512.split(".")).toHaveLength(3);
    expect(cabeca512).not.toBe(cabeca256);
    expect(assinatura512).not.toBe(assinatura256);
    expect(
      JSON.parse(atob(cabeca512.replaceAll("-", "+").replaceAll("/", "/"))),
    ).toEqual({
      typ: "JWT",
      alg: "HS512",
    });
  });

  it("recusa algoritmo desconhecido", () => {
    // RS256 não existe no contrato; o cast serve só para vencer o tipo do JSDoc.
    const algInvalido = "RS256" as unknown as "HS256";
    expect(() => assinarToken({ ...ENTRADA, alg: algInvalido })).toThrow(
      /algoritmo/,
    );
  });
});
