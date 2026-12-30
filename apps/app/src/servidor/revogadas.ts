// Sessões encerradas por "Sair". O cookie da sessão se basta (JWE): apagá-lo no navegador não
// desfaz uma cópia dele. Quem encerra a sessão é este registro, que guarda o id dela (`sid`) até o
// `exp` do cookie; `sessao.ts` recusa todo sid que está aqui.
//
// O registro fica na memória do processo: em `globalThis`, não numa variável do módulo. Cada API
// route do export é um pacote à parte, com a sua cópia do código, e nada garante que os pacotes
// dividam a mesma instância de um módulo (no Expo 58 dividem, por um detalhe do runtime do Metro);
// o que /logout registra tem de valer em /api/sessao e em /api/xmpp-token de qualquer jeito. Com
// APP_SESSAO_REVOGADAS (caminho de um arquivo), cada encerramento é gravado nele antes de "Sair"
// responder, e o arquivo é lido na primeira consulta depois de subir: reiniciar não devolve sessão
// encerrada.
//
// Limites:
// - Vale para UMA instância do servidor. Réplicas não dividem a memória, e cada uma só lê o arquivo
//   ao subir: com mais de uma, o registro precisa antes de um armazenamento comum.
// - Sem APP_SESSAO_REVOGADAS o registro se perde ao reiniciar, e a cópia de um cookie encerrado
//   volta a valer até o `exp` dele. Trocar APP_SESSION_KEY encerra todas as sessões.
import { appendFile, readFile, rename, writeFile } from "node:fs/promises";

type Registro = {
  /** sid → exp do cookie, em segundos desde 1970. */
  sids: Map<string, number>;
  /** A leitura do arquivo, uma por processo. */
  carga?: Promise<void>;
};

const NO_PROCESSO = Symbol.for("farol.app.sessoes-revogadas");

const agora = () => Math.floor(Date.now() / 1000);

const arquivo = (): string | undefined =>
  process.env.APP_SESSAO_REVOGADAS?.trim() || undefined;

/**
 * Uma linha por sessão encerrada, `<exp> <sid>`. Arquivo que ainda não existe é registro vazio;
 * qualquer outro erro de leitura sobe. As linhas vencidas ou ilegíveis saem do arquivo aqui, por
 * troca de arquivo (rename), para ele não crescer sem fim.
 */
async function carregar(
  caminho: string,
  sids: Map<string, number>,
): Promise<void> {
  let texto: string;
  try {
    texto = await readFile(caminho, "utf8");
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") return;
    throw e;
  }
  const linhas = texto.split("\n").filter(Boolean);
  const vivas = linhas.filter((linha) => {
    const [, exp, sid] = /^(\d+) (\S+)$/.exec(linha) ?? [];
    if (!sid || Number(exp) <= agora()) return false;
    sids.set(sid, Number(exp));
    return true;
  });
  if (vivas.length === linhas.length) return;
  await writeFile(`${caminho}.novo`, vivas.map((l) => `${l}\n`).join(""));
  await rename(`${caminho}.novo`, caminho);
}

/** O registro do processo, com o arquivo já lido. Leitura que falha não fica guardada. */
async function registro(): Promise<Registro> {
  const processo = globalThis as { [NO_PROCESSO]?: Registro };
  processo[NO_PROCESSO] ??= { sids: new Map() };
  const doProcesso = processo[NO_PROCESSO];
  const caminho = arquivo();
  if (caminho) {
    doProcesso.carga ??= carregar(caminho, doProcesso.sids);
    try {
      await doProcesso.carga;
    } catch (e) {
      doProcesso.carga = undefined;
      throw e;
    }
  }
  return doProcesso;
}

/**
 * Encerra a sessão `sid` até o `exp` dela. Com o arquivo, só volta depois de gravar nele: se a
 * gravação falha, o erro sobe e a sessão não é dada como encerrada.
 */
export async function revogarSessao(sid: string, exp: number): Promise<void> {
  const { sids } = await registro();
  const caminho = arquivo();
  if (caminho) await appendFile(caminho, `${exp} ${sid}\n`);
  const hoje = agora();
  for (const [outro, ate] of sids) if (ate <= hoje) sids.delete(outro);
  sids.set(sid, exp);
}

/** Lança se o arquivo não pôde ser lido: sem saber quem saiu, ninguém é dado como logado. */
export async function sessaoRevogada(sid: string): Promise<boolean> {
  return (await registro()).sids.has(sid);
}
