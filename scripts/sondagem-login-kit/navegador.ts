// Sondagem T4a — "navegador" mínimo: segue os redirects do login e preenche o formulário do
// Dex. Resolve o host do Dex de teste para 127.0.0.1 e confia só no certificado dele.
import { createHash, randomBytes } from "node:crypto";
import http from "node:http";
import https from "node:https";

export interface Resposta {
  status: number;
  local: string | undefined;
  corpo: string;
}

export interface Pedido {
  metodo?: "GET" | "POST";
  cabecalhos?: Record<string, string>;
  corpo?: string;
}

export interface Navegador {
  pedir(url: string, pedido?: Pedido): Promise<Resposta>;
  /** Abre `url`, entra no Dex e devolve a primeira URL que começa com `destino`. */
  entrar(
    url: string,
    conta: { email: string; senha: string },
    destino: string,
  ): Promise<URL>;
}

export function criarPkce(): { verificador: string; desafio: string } {
  const verificador = randomBytes(32).toString("base64url");
  return {
    verificador,
    desafio: createHash("sha256").update(verificador).digest("base64url"),
  };
}

export function criarNavegador(
  hostDex: string,
  certificado: string,
): Navegador {
  const pedir = (url: string, pedido: Pedido = {}): Promise<Resposta> =>
    new Promise((resolver, rejeitar) => {
      const alvo = new URL(url);
      const cabecalhos: Record<string, string> = {
        ...pedido.cabecalhos,
        host: alvo.host,
      };
      if (pedido.corpo !== undefined) {
        cabecalhos["content-length"] = String(Buffer.byteLength(pedido.corpo));
      }
      const opcoes: https.RequestOptions = {
        method: pedido.metodo ?? "GET",
        headers: cabecalhos,
        ...(alvo.hostname === hostDex
          ? { hostname: "127.0.0.1", servername: hostDex, ca: certificado }
          : {}),
      };
      const modulo = alvo.protocol === "https:" ? https : http;
      const requisicao = modulo.request(alvo, opcoes, (r) => {
        const partes: Buffer[] = [];
        r.on("data", (parte: Buffer) => partes.push(parte));
        r.on("error", rejeitar);
        r.on("end", () =>
          resolver({
            status: r.statusCode ?? 0,
            local: r.headers.location,
            corpo: Buffer.concat(partes).toString("utf8"),
          }),
        );
      });
      requisicao.on("error", rejeitar);
      requisicao.end(pedido.corpo);
    });

  return {
    pedir,
    async entrar(url, conta, destino) {
      let atual = url;
      let pedido: Pedido = {};
      for (let salto = 0; salto < 12; salto++) {
        const r = await pedir(atual, pedido);
        pedido = {};
        if (r.local) {
          atual = new URL(r.local, atual).href;
          if (atual.startsWith(destino)) return new URL(atual);
          continue;
        }
        const acao = /<form[^>]*action="([^"]+)"/.exec(r.corpo)?.[1];
        if (r.status !== 200 || !acao || !r.corpo.includes('name="password"')) {
          const { origin, pathname } = new URL(atual);
          throw new Error(
            `parou em ${origin}${pathname} (HTTP ${r.status}): ` +
              r.corpo
                .replace(/<[^>]+>|\s+/g, " ")
                .trim()
                .slice(0, 300),
          );
        }
        atual = new URL(acao.replaceAll("&amp;", "&"), atual).href;
        pedido = {
          metodo: "POST",
          cabecalhos: { "content-type": "application/x-www-form-urlencoded" },
          corpo: new URLSearchParams({
            login: conta.email,
            password: conta.senha,
          }).toString(),
        };
      }
      throw new Error("redirects demais");
    },
  };
}
