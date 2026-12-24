/**
 * Sondagem do contrato de escrita do Mapa Cultural do Ceará (tarefa T1 do plano
 * `docs/plans/2026-12-23-plano-planilha-n8n-mapa-ce.md`).
 *
 * ⚠️ SÓ RODA DEPOIS DE AUTORIZAÇÃO HUMANA (T0c: autorização para criar e apagar
 * 1 rascunho de teste; T0e: `.env` em modo 600). Sem a flag `--autorizado` sai
 * com código 2 antes de ler o `.env` ou fazer qualquer chamada. Não execute sem
 * a autorização do Lucas.
 *
 * Uso:
 *   node scripts/sondar-contrato.ts --so-leitura --autorizado   # só probes de leitura
 *   node scripts/sondar-contrato.ts --rascunho --autorizado     # ciclo rascunho → ocorrência → apagar
 *
 * Lê `MAPAS_PUBLIC_KEY` e `MAPAS_PRIVATE_KEY` de
 * `~/.config/mapas-ce-gov-br/.env` em memória, no tempo de execução, e NUNCA
 * imprime os valores (nem token, nem chave). Só imprime códigos HTTP, nomes
 * de campo e contagens.
 */

import { readFile } from "node:fs/promises";
import { argv, env, exit } from "node:process";
import { assinarToken } from "../src/jwt.js";

if (!argv.includes("--autorizado")) {
  console.error(
    "sondar-contrato.ts chama o Mapa CE com a chave (e escreve com --rascunho) e só roda com autorização humana (T0 do plano): use --autorizado. Nada foi lido nem enviado.",
  );
  exit(2);
}

const BASE = "https://mapacultural.secult.ce.gov.br";
const ARQUIVO_ENV = `${env.HOME ?? ""}/.config/mapas-ce-gov-br/.env`;
// Navegador (o Mapa CE derruba conexão sem User-Agent) + identificação do
// Farol, no padrão da coleta (`raspagem-farol/0.1`).
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 farol-planilha/0.1";

/** Lê o .env e devolve só as chaves pedidas, sem vazar valor em log. */
async function lerChaves(): Promise<{ pk: string; privada: string }> {
  const texto = await readFile(ARQUIVO_ENV, "utf8");
  const pares = new Map<string, string>();
  for (const linha of texto.split("\n")) {
    const m = /^[A-Z_]+=(.*)$/.exec(linha.trim());
    if (m) pares.set(linha.trim().split("=")[0] ?? "", m[1] ?? "");
  }
  const pk = pares.get("MAPAS_PUBLIC_KEY") ?? "";
  const privada = pares.get("MAPAS_PRIVATE_KEY") ?? "";
  if (!pk || !privada) {
    console.error(
      `faltando MAPAS_PUBLIC_KEY ou MAPAS_PRIVATE_KEY em ${ARQUIVO_ENV} (só nomes impressos, sem valores)`,
    );
    exit(2);
  }
  return { pk, privada };
}

interface Resposta {
  status: number;
  corpo: string;
}

async function chamar(
  metodo: string,
  caminho: string,
  opcoes: { token?: string; corpo?: string; formulario?: boolean } = {},
): Promise<Resposta> {
  const cabecalhos: Record<string, string> = { "User-Agent": UA };
  if (opcoes.token) cabecalhos.Authorization = opcoes.token;
  if (opcoes.corpo) {
    cabecalhos["Content-Type"] = opcoes.formulario
      ? "application/x-www-form-urlencoded"
      : "application/json";
  }
  const r = await fetch(`${BASE}${caminho}`, {
    method: metodo,
    headers: cabecalhos,
    body: opcoes.corpo ?? null,
  });
  return { status: r.status, corpo: await r.text() };
}

function descrever(rotulo: string, r: Resposta): void {
  // imprime só código e primeiros 200 caracteres, sem token/chave
  const trecho = r.corpo.slice(0, 200).replaceAll(/\s+/g, " ");
  console.log(`${rotulo}: HTTP ${r.status} ${trecho}`);
}

async function main(): Promise<void> {
  const modoRascunho = argv.includes("--rascunho");
  const soLeitura = argv.includes("--so-leitura");
  if (!modoRascunho && !soLeitura) {
    console.error("use --so-leitura ou --rascunho");
    exit(2);
  }
  const { pk, privada } = await lerChaves();
  const agora = Math.floor(Date.now() / 1000);

  // 1. Formato do header Authorization aceito
  const token = assinarToken({
    chavePublica: pk,
    chavePrivada: privada,
    tm: agora,
  });
  const comBearer = await chamar("GET", "/api/event/find?@limit=1", {
    token: `Bearer ${token}`,
  });
  const direto = await chamar("GET", "/api/event/find?@limit=1", { token });
  descrever("Authorization Bearer", comBearer);
  descrever("Authorization direto", direto);

  // 2. tm antigo é aceito? (o mapas.tec.br não confere; o Ceará é o que se mede)
  const tokenAntigo = assinarToken({
    chavePublica: pk,
    chavePrivada: privada,
    tm: agora - 60 * 60 * 24 * 365,
  });
  descrever(
    "token com tm de 1 ano atrás",
    await chamar("GET", "/api/event/find?@limit=1", { token: tokenAntigo }),
  );

  // 3. O que a chave controla: agente 171686, projeto 7203, selo 34
  descrever(
    "agente 171686 visível?",
    await chamar("GET", "/api/agent/single/171686", { token }),
  );
  descrever(
    "projeto 7203 visível?",
    await chamar("GET", "/api/project/single/7203", { token }),
  );
  descrever(
    "evento alheio editável? (espera 403/erro)",
    await chamar("PATCH", "/api/event/single/1", {
      token,
      corpo: JSON.stringify({ name: "sondagem-farol-nao-editar" }),
    }),
  );

  // 4. Campos obrigatórios e taxonomia de linguagem (leitura pública)
  descrever("describe do evento", await chamar("GET", "/api/event/describe"));
  descrever("linguagem", await chamar("GET", "/api/term/list/linguagem"));

  if (!modoRascunho) {
    console.log("modo --so-leitura: nada escrito; fim.");
    return;
  }

  // 5. Ciclo rascunho → ocorrência → apagar (só com --rascunho e autorização)
  const nome = `SONDAGEM FAROL ${new Date().toISOString()}`;
  const criacao = await chamar("POST", "/api/event/index", {
    token,
    corpo: JSON.stringify({
      name: nome,
      shortDescription: "rascunho de sondagem, apagar em seguida",
      terms: { linguagem: "Música" },
      project: 7203,
      owner: 171686,
    }),
  });
  descrever("criar rascunho", criacao);
  const corpo = JSON.parse(criacao.corpo || "{}") as { id?: number };
  const idEvento = corpo.id;
  if (!idEvento) {
    console.error("sem id de evento; abortando antes da ocorrência");
    exit(1);
  }
  console.log(`evento criado (id ${idEvento} — número, não chave)`);

  const ocorrencia = await chamar("POST", "/api/eventOccurrence/index", {
    token,
    formulario: true,
    corpo: new URLSearchParams({
      eventId: String(idEvento),
      spaceId: "448",
      startsAt: "10:00",
      endsAt: "11:30",
      startsOn: "2026-12-30",
      until: "2026-12-30",
      frequency: "once",
      duration: "90",
      price: "Gratuito",
    }).toString(),
  });
  descrever("criar ocorrência", ocorrencia);

  // o rascunho não pode aparecer na API pública
  const visivel = await chamar(
    "GET",
    `/api/event/find?@select=id,name&id=EQ(${idEvento})`,
  );
  descrever("rascunho em find público (espera [])", visivel);

  // apagar no fim
  const exclusao = await chamar("DELETE", `/api/event/delete/${idEvento}`, {
    token,
  });
  descrever("apagar rascunho", exclusao);
  const recheck = await chamar(
    "GET",
    `/api/event/find?@select=id,name&id=EQ(${idEvento})`,
  );
  descrever("confirma apagado (espera [])", recheck);
}

void main().catch((e: unknown) => {
  console.error("falha na sondagem:", e instanceof Error ? e.message : e);
  exit(1);
});
