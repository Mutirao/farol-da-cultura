"use dom";

// Conversa na sala XMPP de um espaço do Decidim com o Converse.js 14.0.1 do jsDelivr.
// Componente DOM do Expo (`use dom`, D4): na web renderiza direto na página; no aparelho roda no
// WebView do Expo DOM, com o mesmo código. O login no ejabberd usa o JWT de /app/api/xmpp-token
// (credentials_url): o navegador nunca vê o id_token nem a chave do ejabberd.
//
// Os props vêm de fora (tela Conversar): sala já em JID, apelido, endereço do token e WebSocket.
import { useEffect, useRef } from "react";

const CONVERSE = "https://cdn.jsdelivr.net/npm/converse.js@14.0.1/dist/";
// SRI de converse.min.js e converse.min.css 14.0.1 (sha384, conferido no arquivo do jsDelivr).
const SRI_JS =
  "sha384-qjSotZ+sxfcgmmNTG9D3FdMaXLi2dzKl90Y3Jv3/UbPoJJ8e5WVe3z0fXggTJOV3";
const SRI_CSS =
  "sha384-t/dOPrs/dFKPFiJNzq9NLkvv0/37jNN4twfGCPF01dsomHj+tpXkEsqwRd9aXnW/";

type Converse = {
  initialize: (config: Record<string, unknown>) => unknown;
};

declare global {
  interface Window {
    converse?: Converse;
  }
}

type Props = {
  /** JID da sala: `<sala>@salas.<domínio>`. */
  sala: string;
  nick: string;
  credentialsUrl: string;
  websocketUrl: string;
};

const ESTILO = {
  height: "70vh",
  minHeight: "24rem",
  borderRadius: 12,
  overflow: "hidden",
  boxShadow: "0 1px 3px rgba(0, 0, 0, 0.13)",
} as const;

/** Carrega o Converse com SRI e abre a conversa embutida na sala. */
export default function Conversa({
  sala,
  nick,
  credentialsUrl,
  websocketUrl,
}: Props) {
  const alvo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const div = alvo.current;
    if (!div) return;

    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `${CONVERSE}converse.min.css`;
    css.integrity = SRI_CSS;
    css.crossOrigin = "anonymous";
    document.head.appendChild(css);

    if (!div.querySelector("converse-root")) {
      const raiz = document.createElement("converse-root");
      raiz.style.display = "block";
      raiz.style.height = "100%";
      div.appendChild(raiz);
    }

    let cancelado = false;
    const iniciar = () => {
      if (cancelado || !window.converse) return;
      window.converse.initialize({
        assets_path: CONVERSE,
        view_mode: "embedded",
        singleton: true,
        authentication: "login",
        auto_login: true,
        auto_reconnect: true,
        credentials_url: credentialsUrl,
        websocket_url: websocketUrl,
        discover_connection_methods: false,
        allow_registration: false,
        allow_logout: false,
        auto_join_rooms: [{ jid: sala, nick }],
        nickname: nick,
        auto_register_muc_nickname: false,
        persistent_store: "sessionStorage",
        clear_cache_on_logout: true,
        i18n: "pt_BR",
        loglevel: "warn",
      });
    };

    if (window.converse) {
      iniciar();
    } else {
      const existente = document.querySelector<HTMLScriptElement>(
        `script[src="${CONVERSE}converse.min.js"]`,
      );
      const script = existente ?? document.createElement("script");
      if (!existente) {
        script.type = "module";
        script.src = `${CONVERSE}converse.min.js`;
        script.integrity = SRI_JS;
        script.crossOrigin = "anonymous";
        document.head.appendChild(script);
      }
      script.addEventListener("load", iniciar);
      return () => {
        cancelado = true;
        script.removeEventListener("load", iniciar);
        css.remove();
      };
    }
    return () => {
      cancelado = true;
      css.remove();
    };
  }, [sala, nick, credentialsUrl, websocketUrl]);

  return <div id="conversa" ref={alvo} style={ESTILO} />;
}
