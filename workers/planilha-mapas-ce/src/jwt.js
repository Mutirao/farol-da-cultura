/**
 * Assinatura do JWT de aplicativo do Mapas Culturais (Refs: CONTRATO.md §5;
 * rede Mapas `modules/Apps/JWTAuthProvider.php`: payload `{pk, tm}` em HMAC).
 * JS puro com JSDoc para entrar sem transpilar no nó Code do n8n.
 * @module jwt.js
 */

import { createHmac } from "node:crypto";

/**
 * Codifica em base64url sem padding (RFC 7515 §2).
 * @param {string | Buffer} dados
 * @returns {string}
 */
function base64url(dados) {
  return Buffer.from(dados).toString("base64url");
}

/**
 * Converte o buffer de MAC em base64url sem padding.
 * @param {Buffer} mac
 * @returns {string}
 */
function macBase64url(mac) {
  return Buffer.from(mac).toString("base64url");
}

/**
 * @typedef {object} EntradaToken
 * @property {string} chavePublica   Valor que vai no `pk` do payload.
 * @property {string} chavePrivada   Segredo HMAC (nunca imprima).
 * @property {number | string} tm    Timestamp em segundos; vai como string.
 * @property {"HS256" | "HS512"} [alg="HS256"]
 */

/**
 * Assina e devolve o JWT compacto `header.payload.assinatura`.
 *
 * - header: `{"typ":"JWT","alg":alg}`
 * - payload: `{"tm": String(tm),"pk": chavePublica}`
 * - assinatura: HMAC(alg) sobre a concatenação ASCII de `header.payload`,
 *   em base64url sem padding.
 *
 * @param {EntradaToken} entrada
 * @returns {string} JWT compacto
 * @throws {Error} se `alg` não for HS256 nem HS512
 */
export function assinarToken({
  chavePublica,
  chavePrivada,
  tm,
  alg = "HS256",
}) {
  const algs = /** @type {const} */ ({ HS256: "sha256", HS512: "sha512" });
  const hash = algs[alg];
  if (!hash) {
    throw new Error(`algoritmo não suportado: ${alg} (use HS256 ou HS512)`);
  }
  const header = base64url(JSON.stringify({ typ: "JWT", alg }));
  const payload = base64url(
    JSON.stringify({ tm: String(tm), pk: String(chavePublica) }),
  );
  const entradaAssinatura = `${header}.${payload}`;
  const mac = createHmac(hash, String(chavePrivada))
    .update(entradaAssinatura)
    .digest();
  return `${entradaAssinatura}.${macBase64url(mac)}`;
}
