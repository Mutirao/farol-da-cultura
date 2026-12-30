#!/usr/bin/env node
// Sonda do "Sair" contra o servidor exportado do app da Rede; o e2e-rede.sh a roda antes dos specs.
//
//   APP_SESSION_KEY=… APP_OIDC_ISSUER=… APP_SESSAO_REVOGADAS=… node scripts/sonda-sair.mjs <base>
//
// O vitest chama as funções das rotas; aqui é o servidor de verdade: os pacotes das API routes do
// export, o express e o arquivo em disco. Um cookie de sessão de verdade (cifrado com a chave desta
// execução, nunca impressa) é usado antes e depois de sair, como faria quem copiou o cookie.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { EncryptJWT } from "jose";

const base = process.argv[2];
const { APP_SESSION_KEY, APP_OIDC_ISSUER, APP_SESSAO_REVOGADAS } = process.env;
assert.ok(base && APP_SESSION_KEY && APP_OIDC_ISSUER && APP_SESSAO_REVOGADAS);

const sid = randomBytes(32).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 600;
const pessoa = { nome: "Sonda do Sair", usuario: null };
const valor = await new EncryptJWT({
  sid,
  emissor: APP_OIDC_ISSUER.replace(/\/$/, ""),
  sub: "sonda-do-sair",
  ...pessoa,
})
  .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
  .setIssuer("rede")
  .setAudience("sessao")
  .setExpirationTime(exp)
  .encrypt(Buffer.from(APP_SESSION_KEY, "base64"));
const headers = { cookie: `rede_sessao=${valor}` };

const quemEntrou = async () =>
  (await (await fetch(`${base}/api/sessao`, { headers })).json()).pessoa;
const tokenDoChat = async () =>
  (await fetch(`${base}/api/xmpp-token`, { headers })).status;

assert.deepEqual(await quemEntrou(), pessoa, "o cookie da sonda não abriu");
assert.equal(await tokenDoChat(), 200, "antes de sair, o chat tem token");

const saida = await fetch(`${base}/logout`, {
  method: "POST",
  redirect: "manual",
  headers: { ...headers, "sec-fetch-site": "same-origin" },
});
assert.equal(saida.status, 303, "sair não respondeu 303");

assert.equal(await quemEntrou(), null, "a cópia do cookie ainda abre a sessão");
assert.equal(await tokenDoChat(), 401, "a cópia do cookie ainda pede token");
assert.ok(
  readFileSync(APP_SESSAO_REVOGADAS, "utf8")
    .split("\n")
    .includes(`${exp} ${sid}`),
  "o encerramento não foi gravado em APP_SESSAO_REVOGADAS",
);
console.log(
  "sonda do Sair: a cópia do cookie parou de valer em /api/sessao e /api/xmpp-token; registro gravado",
);
