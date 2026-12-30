import {
  ScrollViewStyleReset,
  useServerDocumentContext,
} from "expo-router/html";
import type { PropsWithChildren } from "react";
import { CONTRATO, MARCA } from "../org/marca";

// HTML de toda página do app da Rede (build `static`). Faz o papel de public-rede/index.html, que
// só vale para a agenda (SPA). Roda só no export, em Node: sem estado e sem efeitos. O título vem
// de cada tela (`TituloPagina`); a área logada não entra em buscador (`noindex`).
const BASE = CONTRATO.dominio.base;
// PWA: manifest, ícones e service worker ficam na raiz do site (antes de /app), nos mesmos
// caminhos do PWA publicado, para quem já instalou não reinstalar.
const RAIZ = BASE.replace(/\/app$/, "");
const REGISTRO_DO_SW = `if ('serviceWorker' in navigator) {
  addEventListener('load', () => {
    navigator.serviceWorker.register(${JSON.stringify(`${RAIZ}/sw.js`)}).catch(() => {});
  });
}`;
const { light, dark } = MARCA.cores;

// As abas viram uma pílula fixa no topo (CSS da biblioteca): em tela estreita elas não cabem com o
// espaçamento padrão e a última sumiria. O CSS da biblioteca carrega depois deste e vence por
// ordem; por isso o `!important`.
const ESTILO = `
body{background-color:${light.background}}
[role=tab][id$="-trigger-index"]{display:none!important}
@media (prefers-color-scheme:dark){body{background-color:${dark.background}}}
@media (max-width:480px){
[class*=navigationMenuRoot]{max-width:98vw!important}
[class*=navigationMenuTrigger]{padding:0 6px!important}
[class*=tabText]{font-size:13px!important}
}`;

export default function Html({ children }: PropsWithChildren) {
  // Título, CSS e os scripts da página: o Expo entrega e este componente põe no lugar.
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } =
    useServerDocumentContext();
  return (
    <html lang="pt-BR" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <meta name="robots" content="noindex" />
        <meta name="theme-color" content={light.brand} />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Rede" />
        <link rel="icon" href={`${BASE}/favicon.ico`} sizes="any" />
        <link rel="manifest" href={`${RAIZ}/manifest.webmanifest`} />
        <link
          rel="apple-touch-icon"
          href={`${RAIZ}/pwa/apple-touch-icon.png`}
        />
        <script>{REGISTRO_DO_SW}</script>
        <ScrollViewStyleReset />
        <style>{ESTILO}</style>
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
