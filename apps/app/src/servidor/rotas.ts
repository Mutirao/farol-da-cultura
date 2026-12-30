// As rotas de servidor do app de uma organização. Os arquivos `+api.ts` de src/app-<org> só ligam
// o método HTTP a uma função daqui.
import { proximosEventos } from "./agenda";
import { linhaDoTempo } from "./agora";
import { configDaOrg } from "./config";
import { espacosAbertos } from "./decidim";
import {
  aleatorio,
  trocarCode,
  urlDeAutorizacao,
  verificarIdToken,
} from "./oidc";
import {
  abrirSessao,
  apagarCookie,
  destinoSeguro,
  encerrarSessao,
  guardarLogin,
  lerLogin,
  sessaoDoPedido,
} from "./sessao";
import { organizacoesDoRecorte } from "./territorio";
import { tokenXmpp, xmppConfigurado } from "./xmpp";

/** Por quanto tempo a lista pública do Decidim vale sem perguntar de novo. */
const CACHE_DOS_ESPACOS_MS = 60_000;

/** Por quanto tempo a agenda pública do Farol vale sem perguntar de novo (300 s, como no Astro). */
const CACHE_DA_AGENDA_MS = 300_000;

/** Por quanto tempo os agentes públicos do Mapas valem sem perguntar de novo. */
const CACHE_DO_TERRITORIO_MS = 300_000;

/** Nenhuma resposta daqui pode ficar em cache: são da pessoa, ou mudam com a sessão dela. */
function responder(
  status: number,
  corpo: string | null,
  cabecalhos: Record<string, string>,
  cookies: string[] = [],
): Response {
  const headers = new Headers({ "Cache-Control": "no-store", ...cabecalhos });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(corpo, { status, headers });
}

const redirecionar = (destino: string, status: number, cookies: string[]) =>
  responder(status, null, { Location: destino }, cookies);

const json = (status: number, corpo: unknown) =>
  responder(status, JSON.stringify(corpo), {
    "Content-Type": "application/json",
  });

/** `org` é a organização da pasta de rotas que chama (`rede` em src/app-rede). */
export function rotasDaOrg(org: string) {
  const config = configDaOrg(org);

  const loginNaoConcluido = (
    motivo: string,
    status: number,
    cookies: string[],
  ) =>
    responder(
      status,
      `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Login não concluído</title>` +
        `<p>Login não concluído: ${motivo}.</p>` +
        `<p><a href="${config.caminho("/login")}">Tentar de novo</a></p></html>`,
      { "Content-Type": "text/html; charset=utf-8" },
      cookies,
    );

  const origemNaoPermitida = () => json(403, { erro: "origem não permitida" });

  let espacosGuardados:
    | { ate: number; lista: ReturnType<typeof espacosAbertos> }
    | undefined;
  /** Falha não fica guardada: o próximo pedido tenta de novo. */
  const lerEspacosDoDecidim = () => {
    if (espacosGuardados && espacosGuardados.ate > Date.now())
      return espacosGuardados.lista;
    const lista = espacosAbertos(config.urlDecidim());
    const novo = { ate: Date.now() + CACHE_DOS_ESPACOS_MS, lista };
    espacosGuardados = novo;
    lista.catch(() => {
      if (espacosGuardados === novo) espacosGuardados = undefined;
    });
    return lista;
  };

  let agendaGuardada:
    | { ate: number; chave: string; lista: ReturnType<typeof proximosEventos> }
    | undefined;
  /**
   * Cache de 300 s da agenda do Farol. A chave leva a configuração lida no pedido (URL, chave,
   * `p_org`, base e limite), para uma troca de variável não herdar a lista antiga; falha não fica
   * guardada: o próximo pedido tenta de novo.
   */
  const lerAgendaDoFarol = () => {
    const opcoes = config.agendaFarol();
    const chave = JSON.stringify(opcoes);
    if (
      agendaGuardada &&
      agendaGuardada.ate > Date.now() &&
      agendaGuardada.chave === chave
    )
      return agendaGuardada.lista;
    const lista = proximosEventos(opcoes);
    const novo = { ate: Date.now() + CACHE_DA_AGENDA_MS, chave, lista };
    agendaGuardada = novo;
    lista.catch(() => {
      if (agendaGuardada === novo) agendaGuardada = undefined;
    });
    return lista;
  };

  let territorioGuardado:
    | {
        ate: number;
        url: string;
        lista: ReturnType<typeof organizacoesDoRecorte>;
      }
    | undefined;
  /** Como os outros: só resposta boa fica; a chave é o endereço do Mapas lido no pedido. */
  const lerOrganizacoes = () => {
    const { recorteMapas } = config;
    if (!recorteMapas) return Promise.resolve([]);
    const url = config.urlMapas();
    if (
      territorioGuardado &&
      territorioGuardado.ate > Date.now() &&
      territorioGuardado.url === url
    )
      return territorioGuardado.lista;
    const lista = organizacoesDoRecorte(url, recorteMapas);
    const novo = { ate: Date.now() + CACHE_DO_TERRITORIO_MS, url, lista };
    territorioGuardado = novo;
    lista.catch(() => {
      if (territorioGuardado === novo) territorioGuardado = undefined;
    });
    return lista;
  };

  const lerLinhaDoTempo = linhaDoTempo(config);

  return {
    /** GET /login: começa o login com PKCE S256, state e nonce presos ao navegador por cookie. */
    async login(request: Request): Promise<Response> {
      const next = new URL(request.url).searchParams.get("next");
      const pendente = {
        state: aleatorio(),
        nonce: aleatorio(),
        verificador: aleatorio(),
        destino: destinoSeguro(config, next),
      };
      const dex = await urlDeAutorizacao(config.cliente(), {
        redirectUri: config.redirectUri(request),
        conector: config.conector(),
        ...pendente,
      });
      const cookie = await guardarLogin(config, request, pendente);
      return redirecionar(dex, 302, [cookie]);
    },

    /**
     * GET /callback: a volta do Dex. Confere o state com o do cookie (de uso único), troca o code
     * com o code_verifier, valida o id_token e abre a sessão.
     */
    async callback(request: Request): Promise<Response> {
      const pendente = await lerLogin(config, request);
      const usado = [apagarCookie(config, request, "login")];
      if (!pendente)
        return loginNaoConcluido(
          "pedido de login inválido ou expirado",
          400,
          usado,
        );

      const parametros = new URL(request.url).searchParams;
      const falha = parametros.get("error");
      if (falha)
        return loginNaoConcluido(
          `o provedor respondeu "${falha.slice(0, 80).replace(/[<>&"]/g, "")}"`,
          400,
          usado,
        );
      const code = parametros.get("code");
      if (!code) return loginNaoConcluido("resposta sem code", 400, usado);

      let sessao: string;
      try {
        const cliente = config.cliente();
        const idToken = await trocarCode(cliente, {
          code,
          redirectUri: config.redirectUri(request),
          verificador: pendente.verificador,
        });
        const identidade = await verificarIdToken(cliente, idToken, {
          nonce: pendente.nonce,
        });
        sessao = await abrirSessao(config, request, identidade);
      } catch (e) {
        // Só a mensagem: o erro pode carregar o corpo da resposta do provedor.
        console.error(
          "[app/callback]",
          e instanceof Error ? e.message : "erro",
        );
        return loginNaoConcluido(
          "não foi possível validar a resposta do provedor",
          502,
          usado,
        );
      }
      return redirecionar(pendente.destino, 302, [...usado, sessao]);
    },

    /**
     * POST /logout: sai do app. A sessão é encerrada no servidor (o id dela fica recusado até o
     * `exp`, ver revogadas.ts) e o cookie é apagado. POST, para um link de outro site não deslogar
     * ninguém. Sem conseguir registrar o encerramento, 500 e o cookie fica: a pessoa não saiu.
     */
    async logout(request: Request): Promise<Response> {
      if (config.origemRecusada(request)) return origemNaoPermitida();
      let apagado: string;
      try {
        apagado = await encerrarSessao(config, request);
      } catch (e) {
        console.error("[app/logout]", e instanceof Error ? e.message : "erro");
        return json(500, { erro: "não foi possível encerrar a sessão" });
      }
      return redirecionar(config.caminho("/"), 303, [apagado]);
    },

    /**
     * GET /api/sessao: quem está logado neste navegador, para as telas. Só o nome e o apelido;
     * nunca o sub nem um token. Sem sessão a resposta é 200 com `pessoa: null`: não estar logado
     * é um estado normal do app, não um erro.
     */
    async sessaoAtual(request: Request): Promise<Response> {
      if (config.origemRecusada(request)) return origemNaoPermitida();
      const sessao = await sessaoDoPedido(config, request);
      return json(200, {
        pessoa: sessao ? { nome: sessao.nome, usuario: sessao.usuario } : null,
        mapas: config.urlMapas(),
      });
    },

    /**
     * GET /api/espacos: os espaços abertos do Decidim. É a mesma lista para qualquer pessoa: a
     * rota não lê a sessão. Decidim fora do ar é 502, só com o endereço dele.
     */
    async espacos(request: Request): Promise<Response> {
      if (config.origemRecusada(request)) return origemNaoPermitida();
      try {
        return json(200, await lerEspacosDoDecidim());
      } catch (e) {
        console.error(
          "[app/api/espacos]",
          e instanceof Error ? e.message : "erro",
        );
        return json(502, { decidim: config.urlDecidim() });
      }
    },

    /**
     * GET /api/agenda: os próximos eventos do recorte da organização, lidos do contrato JSON-LD
     * v1.1 do Farol. É a mesma lista para qualquer pessoa: a rota não lê a sessão. Farol fora do
     * ar ou organização inexistente é 502, só com o endereço do Farol.
     */
    async agenda(request: Request): Promise<Response> {
      if (config.origemRecusada(request)) return origemNaoPermitida();
      const { farolUrl } = config.agendaFarol();
      try {
        return json(200, {
          eventos: await lerAgendaDoFarol(),
          farol: farolUrl,
        });
      } catch (e) {
        console.error(
          "[app/api/agenda]",
          e instanceof Error ? e.message : "erro",
        );
        return json(502, { farol: farolUrl });
      }
    },

    /**
     * GET /api/agora: a linha do tempo pública da organização. É a mesma para qualquer pessoa: a
     * rota não lê a sessão. Fonte fora do ar vai em `indisponiveis`, com 200 e o resto da lista.
     */
    async agora(request: Request): Promise<Response> {
      if (config.origemRecusada(request)) return origemNaoPermitida();
      return json(200, await lerLinhaDoTempo());
    },

    /**
     * GET /api/territorio: as organizações e núcleos do recorte, da API pública do Mapas. É a
     * mesma lista para qualquer pessoa: a rota não lê a sessão. Mapas fora do ar é 502.
     */
    async territorio(request: Request): Promise<Response> {
      if (config.origemRecusada(request)) return origemNaoPermitida();
      try {
        return json(200, { organizacoes: await lerOrganizacoes() });
      } catch (e) {
        // O erro do zod descreve o corpo da fonte: no registro vai só que o formato não serve.
        console.error(
          "[app/api/territorio]",
          e instanceof Error && e.name !== "ZodError"
            ? e.message
            : "resposta fora do formato",
        );
        return json(502, { erro: "Mapas indisponível" });
      }
    },

    /**
     * GET/POST /api/xmpp-token: credenciais do ejabberd para o Converse.js. Vale a sessão do cookie
     * ou, para clientes sem ela, um id_token do Dex no cabeçalho Authorization (esquema Bearer),
     * conferido de novo aqui (assinatura no JWKS, iss, aud/azp, exp, sub). Authorization presente
     * decide sozinho: vazio, malformado ou de outro esquema é 401, e o cookie nem é lido. O
     * navegador recebe só um JWT HS256 de 10 minutos com o JID derivado do emissor e do sub de quem
     * provou a identidade; a chave XMPP_JWT_KEY não sai do servidor.
     */
    async xmppToken(request: Request): Promise<Response> {
      if (config.origemRecusada(request)) return origemNaoPermitida();
      const auth = request.headers.get("authorization");
      let emissor: string;
      let sub: string;
      let nickname: string;
      if (auth !== null) {
        try {
          const idToken = /^Bearer +(\S+)$/i.exec(auth)?.[1];
          if (!idToken) throw new Error("Authorization malformado");
          const identidade = await verificarIdToken(config.cliente(), idToken);
          emissor = identidade.emissor;
          sub = identidade.sub;
          nickname = identidade.usuario ?? identidade.nome ?? "";
        } catch {
          return json(401, { erro: "id_token inválido" });
        }
      } else {
        const sessao = await sessaoDoPedido(config, request);
        if (!sessao) return json(401, { erro: "sem sessão" });
        emissor = sessao.emissor;
        sub = sessao.sub;
        nickname = sessao.usuario ?? sessao.nome;
      }
      if (!xmppConfigurado())
        return json(503, { erro: "XMPP não configurado no servidor" });
      try {
        const { jid, token, exp } = await tokenXmpp(emissor, sub);
        return json(200, { jid, password: token, exp, nickname });
      } catch (e) {
        console.error(
          "[app/api/xmpp-token]",
          e instanceof Error ? e.message : "erro",
        );
        return json(503, { erro: "XMPP não configurado no servidor" });
      }
    },
  };
}
