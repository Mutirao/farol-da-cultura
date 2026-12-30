// Configuração das rotas de servidor do app de uma organização (login OIDC no Dex e links do
// Mapas). Só roda nas API routes (`+api.ts`), nunca no navegador. Nenhum segredo aqui: o cliente
// OIDC é público (PKCE, sem client_secret); a chave da sessão é lida em `sessao.ts`.
import { contratoDaOrg } from "@farol/tokens/org";
import type { Cliente } from "./oidc";

const limpo = (valor: string | undefined): string | undefined =>
  valor?.trim() || undefined;

const semBarraFinal = (url: string) => url.replace(/\/$/, "");

/**
 * A organização vem de quem chama (a pasta de rotas dela, fixada no build), nunca de
 * EXPO_PUBLIC_ORG: nas API routes o Expo não embute as variáveis EXPO_PUBLIC_*, e o ambiente do
 * servidor não pode trocar a organização do app. Organização sem contrato é erro.
 * As variáveis `APP_*` são lidas a cada pedido: o servidor as recebe ao subir, não no build.
 */
export function configDaOrg(org: string) {
  const contrato = contratoDaOrg(org);
  /** Caminho em que o app está montado (`/app`); vazio é a raiz do domínio. */
  const base = contrato.dominio.base;
  /** Caminho absoluto dentro do app: `caminho("/callback")` é `/app/callback`. */
  const caminho = (rota = "/"): string => `${base}${rota}`;
  /**
   * Origem pública do app. Em produção use `APP_PUBLIC_URL`: atrás do proxy o pedido chega como
   * http. Sem ela, vale a origem do próprio pedido.
   */
  const origemPublica = (request: Request): string =>
    semBarraFinal(
      limpo(process.env.APP_PUBLIC_URL) ?? new URL(request.url).origin,
    );
  return {
    /** Entra no nome dos cookies e no emissor da sessão. */
    id: contrato.id,
    base,
    caminho,

    /** Cliente público no Dex: o do contrato, ou o das variáveis `APP_OIDC_*`. Sem cliente é erro. */
    cliente(): Cliente {
      const issuer =
        limpo(process.env.APP_OIDC_ISSUER) ?? contrato.oidc?.issuer;
      const clientId =
        limpo(process.env.APP_OIDC_CLIENT_ID) ?? contrato.oidc?.clientId;
      if (!issuer || !clientId)
        throw new Error(`organização sem cliente OIDC: ${contrato.id}`);
      return { issuer: semBarraFinal(issuer), clientId };
    },

    /**
     * Conector do Dex. Sem a variável: `decidim`, direto ao conector. Variável vazia
     * (`OIDC_CONNECTOR_ID=`): nenhum `connector_id`, e o Dex mostra a tela de escolha.
     */
    conector: (): string =>
      process.env.OIDC_CONNECTOR_ID === undefined
        ? "decidim"
        : process.env.OIDC_CONNECTOR_ID.trim(),

    urlMapas: (): string =>
      semBarraFinal(limpo(process.env.APP_MAPAS_URL) ?? "https://mapas.tec.br"),

    /** O filtro dos agentes do Mapas na aba Território; null não lista nenhum. */
    recorteMapas: contrato.recorteMapas,

    /** O Decidim do contrato, ou o de `APP_DECIDIM_URL`. Organização sem Decidim é erro. */
    urlDecidim(): string {
      const url = limpo(process.env.APP_DECIDIM_URL) ?? contrato.fontes.decidim;
      if (!url) throw new Error(`organização sem Decidim: ${contrato.id}`);
      return semBarraFinal(url);
    },

    /** Fuso da instância, para dias e horas da aba Agora. */
    fuso: contrato.fuso,

    /**
     * Endereço de cada fonte da aba Agora: o do contrato, ou o da variável. null é fonte que a
     * organização não usa: não é consultada nem aparece como indisponível. `listaDoListmonk` é o
     * filtro do contrato: com ele, só os boletins daquela lista são lidos.
     */
    fontesDoAgora() {
      const { fontes } = contrato;
      const url = (variavel: string | undefined, doContrato: string | null) => {
        const valor = limpo(variavel) ?? doContrato;
        return valor ? semBarraFinal(valor) : null;
      };
      return {
        agenda: url(process.env.APP_FAROL_URL, fontes.agenda),
        decidim: url(process.env.APP_DECIDIM_URL, fontes.decidim),
        listmonk: url(process.env.APP_LISTMONK_URL, fontes.listmonk),
        listaDoListmonk: fontes.listmonkLista,
        mucua: url(process.env.APP_MUCUA_URL, fontes.mucua),
      };
    },

    /** Base dos links da agenda do Farol, com barra final (os @id do contrato são relativos). */
    urlFarol: (): string =>
      `${semBarraFinal(limpo(process.env.APP_FAROL_URL) ?? "https://farol.app.br")}/`,

    /**
     * A agenda do Farol (contrato JSON-LD v1.1): URL e chave publicável do Supabase do Farol
     * (nunca segredo), o recorte (`p_org`: a organização do contrato, salvo APP_FAROL_ORG) e o
     * limite de eventos. Lidas a cada pedido.
     */
    agendaFarol: () => ({
      supabaseUrl: limpo(process.env.APP_FAROL_SUPABASE_URL)?.replace(
        /\/$/,
        "",
      ),
      chavePublicavel: limpo(process.env.APP_FAROL_SUPABASE_CHAVE),
      org: limpo(process.env.APP_FAROL_ORG) ?? contrato.id,
      farolUrl: `${semBarraFinal(
        limpo(process.env.APP_FAROL_URL) ?? "https://farol.app.br",
      )}/`,
      limite: Math.max(
        1,
        Number(limpo(process.env.APP_AGENDA_LIMITE) ?? 5) || 5,
      ),
    }),

    /** Tem de ser igual, letra por letra, a um redirect cadastrado no Dex. */
    redirectUri: (request: Request): string =>
      `${origemPublica(request)}${caminho("/callback")}`,

    /** Cookies só levam `Secure` quando o app é servido por https. */
    cookiesSeguros: (request: Request): boolean =>
      origemPublica(request).startsWith("https://"),

    /**
     * Pedido de outro site não é atendido pelas rotas de API: o app de uma organização não lê a
     * sessão nem pede token à API de outra, nem de um subdomínio vizinho (`same-site`). O
     * navegador diz de onde o pedido saiu em `Sec-Fetch-Site`; sem esse cabeçalho (navegador
     * antigo), vale o `Origin`, que vai em todo pedido entre origens. Quem não é navegador não
     * manda nenhum dos dois, e também não tem o cookie da sessão.
     */
    origemRecusada(request: Request): boolean {
      const site = request.headers.get("sec-fetch-site");
      if (site === "same-origin" || site === "none") return false;
      if (site) return true;
      const origem = request.headers.get("origin");
      return origem !== null && origem !== origemPublica(request);
    },
  };
}
export type ConfigDaOrg = ReturnType<typeof configDaOrg>;
