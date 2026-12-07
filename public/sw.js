/* Service worker MBGEduGuinée — Phase 1 du mode hors connexion.
 *
 * Rôle : permettre l'installation de l'application et son DÉMARRAGE sans réseau
 * (enveloppe de l'application : pages visitées, scripts et styles, icônes).
 *
 * Ce que ce fichier ne fait JAMAIS :
 *  - mettre en cache des appels Supabase ou d'autres domaines (les données applicatives
 *    seront gérées plus tard par la base locale de l'application, jamais par ce fichier) ;
 *  - mettre en cache /api/* ni les fonctions serveur (/_serverFn/*) ni les requêtes non-GET.
 *
 * Mise à jour : incrémenter VERSION à chaque changement de stratégie. Les anciens caches sont supprimés.
 */
const VERSION = "v2";
const SHELL_CACHE = `mbg-shell-${VERSION}`; // icônes, manifeste, page hors ligne
const ASSET_CACHE = `mbg-assets-${VERSION}`; // /assets/* (fichiers à empreinte : immuables)
const PAGE_CACHE = `mbg-pages-${VERSION}`; // pages déjà visitées en ligne (HTML)
const MAX_PAGES = 40;
const SHELL = ["/offline.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/favicon.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL_CACHE, ASSET_CACHE, PAGE_CACHE]);
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("mbg-") && !keep.has(k)).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

// Déconnexion : l'application demande l'effacement de tous les caches de pages.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_PAGES") {
    event.waitUntil(caches.delete(PAGE_CACHE));
  }
});

async function trimPages() {
  const cache = await caches.open(PAGE_CACHE);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_PAGES; i++) await cache.delete(keys[i]);
}

function isCacheableResponse(res) {
  return res && res.ok && res.type === "basic" && !res.redirected;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase et tout domaine externe : jamais touchés
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_serverFn")) return;

  // 1) Fichiers à empreinte (JS/CSS générés par le build) : le cache d'abord, ils ne changent jamais.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (isCacheableResponse(res)) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  // 2) Pages : le réseau d'abord ; si indisponible, la page déjà visitée, sinon la page hors ligne.
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (isCacheableResponse(res)) {
            const copy = res.clone();
            caches.open(PAGE_CACHE).then((c) => c.put(req, copy)).then(trimPages).catch(() => {});
          }
          return res;
        } catch {
          const cached = (await caches.match(req, { ignoreSearch: true })) || (await caches.match("/offline.html"));
          return cached || new Response("Hors connexion", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        }
      })(),
    );
    return;
  }

  // 3) Icônes, manifeste, images, polices : cache puis réseau.
  if (/^\/(icons|images)\//.test(url.pathname) || url.pathname === "/manifest.webmanifest" || url.pathname === "/favicon.png") {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        const refresh = fetch(req).then((res) => { if (isCacheableResponse(res)) cache.put(req, res.clone()); return res; }).catch(() => hit);
        return hit || refresh;
      }),
    );
  }
});
