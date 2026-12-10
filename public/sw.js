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
const VERSION = "v4";
const SHELL_CACHE = `mbg-shell-${VERSION}`; // icônes, manifeste, page hors ligne
const ASSET_CACHE = `mbg-assets-${VERSION}`; // /assets/* (fichiers à empreinte : immuables)
const PAGE_CACHE = `mbg-pages-${VERSION}`; // pages déjà visitées en ligne (HTML)
const MAX_PAGES = 40;
const MAX_ASSETS = 600;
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
  const data = event.data || {};
  if (data.type === "CLEAR_PAGES") {
    event.waitUntil(caches.delete(PAGE_CACHE));
  }
  // La page indique ce qu'elle utilise : fichiers du build (déjà chargés avant que le service worker ne prenne la main)
  // et pages à garder pour l'ouverture sans réseau.
  if (data.type === "CACHE_URLS") {
    event.waitUntil(cacheUrls(data.assets || [], data.pages || []));
  }
});

async function cacheUrls(assets, pages) {
  try {
    const ac = await caches.open(ASSET_CACHE);
    for (const raw of assets) {
      try {
        const u = new URL(raw, self.location.origin);
        if (u.origin !== self.location.origin || u.pathname.startsWith("/api/") || u.pathname.startsWith("/_serverFn")) continue;
        if (await ac.match(u.href)) continue;
        const res = await fetch(u.href);
        if (isCacheableResponse(res)) await ac.put(u.href, res);
      } catch (e) { /* hors ligne ou fichier introuvable : ignoré */ }
    }
    const pc = await caches.open(PAGE_CACHE);
    for (const raw of pages) {
      try {
        const u = new URL(raw, self.location.origin);
        if (u.origin !== self.location.origin) continue;
        const res = await fetch(u.href, { credentials: "same-origin", redirect: "manual" });
        if (isCacheableResponse(res)) await pc.put(u.href, res);
      } catch (e) { /* ignoré */ }
    }
    await trimPages();
  } catch (e) { /* ignoré */ }
}

async function trimAssets(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_ASSETS; i++) await cache.delete(keys[i]);
}

async function trimPages() {
  const cache = await caches.open(PAGE_CACHE);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_PAGES; i++) await cache.delete(keys[i]);
}

async function appShellFallback() {
  const pc = await caches.open(PAGE_CACHE);
  for (const p of ["/auth", "/", "/dashboard"]) {
    const hit = await pc.match(p, { ignoreSearch: true, ignoreVary: true });
    if (hit) return hit;
  }
  const keys = await pc.keys();
  return keys.length ? pc.match(keys[keys.length - 1], { ignoreVary: true }) : undefined;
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
        const hit = await cache.match(req, { ignoreVary: true });
        if (hit) return hit;
        const res = await fetch(req);
        if (isCacheableResponse(res)) { cache.put(req, res.clone()); trimAssets(cache); }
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
          // Page exacte si déjà conservée ; sinon une page de l'application (le routeur affiche alors la bonne page
          // à partir de l'adresse) ; en dernier recours la page « hors connexion ».
          const cached =
            (await caches.match(req, { ignoreSearch: true, ignoreVary: true })) ||
            (await appShellFallback()) ||
            (await caches.match("/offline.html"));
          return cached || new Response("Hors connexion", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        }
      })(),
    );
    return;
  }

  // 2 bis) Autres fichiers statiques de l'application (scripts, styles, polices, images) : le réseau d'abord,
  // puis la copie conservée si le réseau est coupé.
  if (["script", "style", "font", "image", "worker"].includes(req.destination) && !/^\/(icons|images)\//.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSET_CACHE);
        try {
          const res = await fetch(req);
          if (isCacheableResponse(res)) cache.put(req, res.clone());
          return res;
        } catch (e) {
          const hit = await cache.match(req, { ignoreVary: true });
          if (hit) return hit;
          throw e;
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
