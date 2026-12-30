// Service worker do app (PWA) e os caminhos do que ele pode guardar. O mesmo `sw.js` do PWA
// publicado (deploy-rede, 0eb773f): fica em `/sw.js` com escopo `/`, guarda só a página offline,
// o manifest e os ícones, e nunca intercepta nem guarda sessão, login ou API.
//
// Regra: só guarda no Cache Storage a página offline (/app/offline), o manifest, os ícones e os
// assets versionados de /_astro/. Nenhuma página HTML do app é guardada (Minha Rede, Participar
// e Conversar têm dados pessoais e saem com no-store). Navegação: sempre a rede; sem rede, a
// página offline. /app/api/*, /app/callback, /app/login, /app/logout e /entrar/* nem passam
// pelo SW (o navegador cuida deles sozinho).
//
// O Converse.js (/app/converse/*) também não é guardado, embora seja estático e sem dado pessoal:
// a conversa não funciona sem rede, então guardá-lo não serviria a ninguém. Fica só o cache HTTP.
//
// A versão muda a cada build/servidor; ao ativar, o SW apaga os caches das versões antigas.

/** Prefixo dos caches deste app; o PWA publicado usava o mesmo (`rede-app-`). */
export const PWA_CACHE_PREFIXO = "rede-app-";

/**
 * Únicos arquivos estáticos que entram no Cache Storage, além da página offline. Caminhos
 * relativos à raiz do site, iguais aos do PWA publicado (`/manifest.webmanifest`, `/pwa/*`).
 */
export const PWA_CACHE_ESTATICO = [
  "manifest.webmanifest",
  "pwa/icon-192.png",
  "pwa/icon-512.png",
  "pwa/maskable-192.png",
  "pwa/maskable-512.png",
] as const;

/**
 * Caminhos que nunca passam pelo service worker: sessão, login e API. São testados também pelo
 * `test/pwa.test.ts` executando o worker gerado.
 */
export const PWA_FORA =
  "app\\/api(\\/|$)|app\\/callback(\\/|$)|app\\/login(\\/|$)|app\\/logout(\\/|$)|entrar(\\/|$)";

/** Código do service worker com a versão do cache informada; servido em `/sw.js`. */
export function serviceWorker(
  versao: string = Date.now().toString(36),
): string {
  return `const CACHE = '${PWA_CACHE_PREFIXO}${versao}';
const base = new URL('./', self.location).pathname; // '/' ou '/<prefixo>/'
const OFFLINE = base + 'app/offline';
const PRECACHE = [
  OFFLINE,
  ${PWA_CACHE_ESTATICO.map((caminho) => `base + '${caminho}'`).join(",\n  ")},
];
const FORA = /^(${PWA_FORA})/;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('${PWA_CACHE_PREFIXO}') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(base)) return;
  const caminho = url.pathname.slice(base.length);
  if (FORA.test(caminho)) return;

  if (req.mode === 'navigate') {
    // Rede primeiro, sem guardar a resposta; sem rede, a página offline.
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE).then((r) => r || Response.error())));
    return;
  }

  const estatico = PRECACHE.includes(url.pathname) && !url.search;
  const versionado = caminho.startsWith('_astro/') && !url.search;
  if (!estatico && !versionado) return;
  event.respondWith(
    caches.match(req).then(
      (guardado) =>
        guardado ||
        fetch(req).then((res) => {
          if (versionado && res.ok && res.type === 'basic') {
            const copia = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copia));
          }
          return res;
        })
    )
  );
});
`;
}
