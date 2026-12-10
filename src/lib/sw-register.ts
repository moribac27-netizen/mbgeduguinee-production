import { WARMUP_ROUTES } from "@/lib/offline-warmup";

const PAGES_KEY = "mbg:sw-pages-at";
const PAGES_EVERY_MS = 12 * 60 * 60 * 1000;

/** Fichiers du build (/assets/…) réellement utilisés par la page ouverte : ils doivent être disponibles sans réseau. */
export function collectAssetUrls(): string[] {
  const out = new Set<string>();
  const add = (u?: string | null) => { if (!u) return; try { const x = new URL(u, location.href); if (x.origin === location.origin && !x.pathname.startsWith("/api/") && !x.pathname.startsWith("/_serverFn") && /\.(js|mjs|css|woff2?|ttf|png|jpe?g|svg|webp|ico)$/i.test(x.pathname)) out.add(x.href); } catch { /* ignore */ } };
  document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"],link[rel="modulepreload"],link[rel="preload"]').forEach((l) => add(l.href));
  document.querySelectorAll<HTMLScriptElement>("script[src]").forEach((s) => add(s.src));
  try { performance.getEntriesByType("resource").forEach((e) => add(e.name)); } catch { /* ignore */ }
  return [...out];
}

/** Demande au service worker de conserver les fichiers utilisés par la page et (toutes les 12 h, ou si `force`) les pages principales. */
export function sendCacheUrls(force: boolean, active?: ServiceWorker | null) {
  const target = navigator.serviceWorker?.controller ?? active;
  if (!target) return;
  let last = 0;
  try { last = Number(localStorage.getItem(PAGES_KEY)) || 0; } catch { /* ignore */ }
  const refreshPages = force || Date.now() - last > PAGES_EVERY_MS || Date.now() < last;
  const pages = refreshPages ? ["/", "/auth", "/dashboard", ...WARMUP_ROUTES] : [];
  target.postMessage({ type: "CACHE_URLS", assets: collectAssetUrls(), pages: [location.pathname, ...pages] });
  if (refreshPages) { try { localStorage.setItem(PAGES_KEY, String(Date.now())); } catch { /* ignore */ } }
}

/** Enregistre le service worker puis lui demande de conserver les fichiers de la page et les pages principales. */
export async function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  const host = location.hostname;
  const isPreview = ["lovableproject.com", "lovableproject-dev.com", "lovable.app", "gpt-eng.com", "gptengineer.run"].some((z) => host === z || host.endsWith("." + z));
  if (host === "localhost" || isPreview) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
    const reg = await navigator.serviceWorker.ready;
    const send = () => sendCacheUrls(false, reg.active);
    if (document.readyState === "complete") setTimeout(send, 1500);
    else window.addEventListener("load", () => setTimeout(send, 1500), { once: true });
  } catch { /* service worker indisponible : l'application reste utilisable en ligne */ }
}
