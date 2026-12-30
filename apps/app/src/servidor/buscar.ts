// fetch com novas tentativas para as chamadas que o servidor do app faz a serviços atrás do
// Cloudflare (Dex, Decidim): a saída do servidor até lá perde parte das conexões.
// GET/HEAD: 5 s por tentativa e até 3 tentativas. Outros métodos: só repete quando a conexão nem
// abriu, para nunca reenviar um POST que o serviço já recebeu (a troca do code é de uso único).

const ERROS_DE_CONEXAO = new Set([
  "UND_ERR_CONNECT_TIMEOUT",
  "ETIMEDOUT",
  "ECONNREFUSED",
  "ECONNRESET",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
]);

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function buscar(
  url: string | URL,
  init: RequestInit = {},
  tentativas = 3,
): Promise<Response> {
  const metodo = (init.method ?? "GET").toUpperCase();
  const idempotente = metodo === "GET" || metodo === "HEAD";
  for (let i = 1; ; i++) {
    try {
      return await fetch(
        url,
        idempotente && !init.signal
          ? { ...init, signal: AbortSignal.timeout(5000) }
          : init,
      );
    } catch (e) {
      const erro = e as { name?: string; cause?: { code?: string } };
      const conexao = ERROS_DE_CONEXAO.has(erro.cause?.code ?? "");
      const repetir =
        i < tentativas &&
        (conexao || (idempotente && erro.name === "TimeoutError"));
      if (!repetir) throw e;
      await esperar(150 * i);
    }
  }
}
