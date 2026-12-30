"use dom";

// Conversa na sala XMPP de um espaço do Decidim com o Converse.js, servido pelo próprio app (a
// cópia do pacote é feita por app.config.ts). O arquivo principal importa os outros pedaços do
// mesmo endereço: nenhum código vem de outro servidor.
// Componente DOM do Expo (`use dom`, D4): na web renderiza direto na página; no aparelho roda no
// WebView do Expo DOM, com o mesmo código. O login no ejabberd usa o JWT de /app/api/xmpp-token
// (credentials_url): o navegador nunca vê o id_token nem a chave do ejabberd.
//
// Os props vêm de fora (tela Conversar): sala já em JID, apelido e os endereços do Converse, do
// token e do WebSocket.
import { useEffect, useRef } from "react";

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
  /** Pasta do Converse no servidor do app, sem barra no fim. */
  converseUrl: string;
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

/** Carrega o Converse e abre a conversa embutida na sala. */
export default function Conversa({
  sala,
  nick,
  converseUrl,
  credentialsUrl,
  websocketUrl,
}: Props) {
  const alvo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const div = alvo.current;
    if (!div) return;

    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `${converseUrl}/converse.min.css`;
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
        assets_path: converseUrl,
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
        // Imagem, áudio, vídeo e tocador citados numa mensagem ficam como link: carregados
        // sozinhos, entregariam o IP de quem abre a sala ao servidor que a mensagem escolher.
        render_media: false,
        embed_3rd_party_media_players: false,
        loglevel: "warn",
      });
    };

    if (window.converse) {
      iniciar();
    } else {
      const principal = `${converseUrl}/converse.min.js`;
      const existente = document.querySelector<HTMLScriptElement>(
        `script[src="${principal}"]`,
      );
      const script = existente ?? document.createElement("script");
      if (!existente) {
        script.type = "module";
        script.src = principal;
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
  }, [sala, nick, converseUrl, credentialsUrl, websocketUrl]);

  return <div id="conversa" ref={alvo} style={ESTILO} />;
}
