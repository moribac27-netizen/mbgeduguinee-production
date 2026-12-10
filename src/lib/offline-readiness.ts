import { getAllEntries } from "./offline-db";
import { isEntryFresh } from "./offline-cache";
import { OFFLINE_MAX_AGE_MS, readLastOnlineValidation } from "./offline-session";

/** État de préparation de l'appareil au travail sans connexion. */
export interface Readiness {
  swActive: boolean;
  pages: number;
  assets: number;
  dataEntries: number;
  lastOnlineAt: number | null;
}

export type ReadinessLevel = "ready" | "partial" | "not-ready";

export interface Verdict {
  level: ReadinessLevel;
  title: string;
  missing: string[];
  daysLeft: number | null;
}

export const MIN_PAGES = 4;
export const MIN_DATA = 5;

/** Logique pure : prêt = application installée + pages principales conservées + données déjà vues + validation en ligne récente. */
export function readinessVerdict(r: Readiness, now = Date.now()): Verdict {
  const missing: string[] = [];
  if (!r.swActive) missing.push("L'application n'est pas encore prête hors ligne sur cet appareil : rechargez la page une fois avec Internet.");
  if (r.swActive && r.pages < MIN_PAGES) missing.push("Les pages principales ne sont pas encore conservées : utilisez « Préparer maintenant ».");
  if (r.dataEntries < MIN_DATA) missing.push("Aucune donnée n'est encore conservée : ouvrez Élèves, Classes, Présences et Notes en ligne, ou utilisez « Préparer maintenant ».");
  let daysLeft: number | null = null;
  if (r.lastOnlineAt == null) {
    missing.push("Connectez-vous une fois avec Internet pour activer le mode hors ligne.");
  } else {
    const left = r.lastOnlineAt + OFFLINE_MAX_AGE_MS - now;
    daysLeft = Math.max(0, Math.floor(left / 86_400_000));
    if (left <= 0) missing.push("Le délai de 7 jours hors ligne est dépassé : reconnectez-vous avec Internet.");
  }
  const level: ReadinessLevel = missing.length === 0 ? "ready" : r.swActive && r.dataEntries >= MIN_DATA ? "partial" : "not-ready";
  const title = level === "ready" ? "Cet appareil est prêt à travailler sans connexion" : level === "partial" ? "Mode hors ligne partiellement prêt" : "Mode hors ligne pas encore prêt";
  return { level, title, missing, daysLeft };
}

/** Mesure l'état réel de l'appareil (service worker, caches, base locale). Jamais bloquant : une mesure impossible vaut 0. */
export async function collectReadiness(userId: string): Promise<Readiness> {
  let swActive = false, pages = 0, assets = 0, dataEntries = 0;
  try { swActive = !!(typeof navigator !== "undefined" && "serviceWorker" in navigator && navigator.serviceWorker.controller); } catch { /* ignore */ }
  try {
    if (typeof caches !== "undefined") {
      for (const name of await caches.keys()) {
        if (!name.startsWith("mbg-")) continue;
        const n = (await (await caches.open(name)).keys()).length;
        if (name.startsWith("mbg-pages-")) pages += n;
        else if (name.startsWith("mbg-assets-")) assets += n;
      }
    }
  } catch { /* ignore */ }
  try { dataEntries = (await getAllEntries(userId)).filter((e) => isEntryFresh(e.updatedAt)).length; } catch { /* ignore */ }
  let lastOnlineAt: number | null = null;
  try { lastOnlineAt = readLastOnlineValidation(localStorage); } catch { /* ignore */ }
  return { swActive, pages, assets, dataEntries, lastOnlineAt };
}
