/**
 * Prépare l'ouverture hors ligne : après une connexion réussie, on précharge les écrans de saisie
 * pour que leurs fichiers soient conservés par le service worker (sans cela, un écran jamais ouvert
 * en ligne ne pourrait pas s'afficher sans réseau). Une fois par jour et par appareil.
 */
const KEY = "mbg:offline-warmup";
const DAY_MS = 24 * 60 * 60 * 1000;

export const WARMUP_ROUTES = ["/presences", "/notes", "/eleves", "/classes", "/enseignants", "/emploi-du-temps", "/parent", "/eleve"] as const;

export function shouldWarm(last: number | null, now = Date.now()): boolean {
  return last == null || now - last > DAY_MS || now < last;
}

export async function warmOfflineRoutes(preload: (to: string) => Promise<unknown>, allowed: (to: string) => boolean) {
  if (typeof window === "undefined") return;
  let last: number | null = null;
  try { last = Number(localStorage.getItem(KEY)) || null; } catch { /* ignore */ }
  if (!shouldWarm(last)) return;
  for (const to of WARMUP_ROUTES) {
    if (!allowed(to)) continue;
    try { await preload(to); } catch { /* un écran qui ne se précharge pas n'est pas bloquant */ }
  }
  try { localStorage.setItem(KEY, String(Date.now())); } catch { /* ignore */ }
}
