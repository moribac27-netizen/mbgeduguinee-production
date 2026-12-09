import type { QueryClient } from "@tanstack/react-query";
import { entriesToEvict, isCacheableKey, isEntryFresh, makeEntry, shouldRestore, type CachedQuery } from "./offline-cache";
import { deleteEntries, getAllEntries, putEntries, wipeOfflineDbs } from "./offline-db";
import { isOnline } from "./connectivity";
import { LAST_ONLINE_AUTH_KEY } from "./offline-session";

/** Réaffiche les données mises en cache (sans écraser ce qui est déjà en mémoire). Retourne le nombre de requêtes restaurées. */
export async function hydrateQueryClient(qc: QueryClient, userId: string, now = Date.now()): Promise<number> {
  let restored = 0;
  try {
    const entries = await getAllEntries(userId);
    for (const e of entries) {
      if (!isCacheableKey(e.key) || !isEntryFresh(e.updatedAt, now)) continue;
      // Une lecture qui a « réussi » à vide à cause de la coupure ne doit pas masquer les données conservées.
      if (!shouldRestore(qc.getQueryData(e.key as unknown[]), e.data)) continue;
      qc.setQueryData(e.key as unknown[], e.data, { updatedAt: e.updatedAt });
      restored++;
    }
  } catch { /* IndexedDB indisponible : l'application reste utilisable en ligne */ }
  return restored;
}

/**
 * Enregistre sur l'appareil chaque lecture autorisée qui vient de réussir (par petits lots).
 * Retourne la fonction d'arrêt.
 */
export function startPersisting(qc: QueryClient, userId: string): () => void {
  const pending = new Map<string, CachedQuery>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = async () => {
    timer = undefined;
    const batch = [...pending.values()];
    pending.clear();
    try {
      await putEntries(userId, batch);
      const all = await getAllEntries(userId);
      await deleteEntries(userId, entriesToEvict(all));
    } catch { /* quota ou navigation privée : on continue sans cache */ }
  };

  // Lectures réussies AVANT le démarrage de l'enregistrement (ex. école chargée dès l'ouverture) : on les garde aussi.
  for (const q of qc.getQueryCache().getAll()) {
    if (q.state.status !== "success") continue;
    const entry = makeEntry(q.queryKey, q.state.data, q.state.dataUpdatedAt || Date.now());
    if (entry) pending.set(entry.hash, entry);
  }
  if (pending.size) timer = setTimeout(() => void flush(), 1500);

  const unsub = qc.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    // Hors connexion, un résultat n'est pas une donnée fiable (ex. liste vide par défaut) : on ne remplace jamais la copie conservée.
    if (!isOnline()) return;
    const entry = makeEntry(event.query.queryKey, event.query.state.data);
    if (!entry) return;
    pending.set(entry.hash, entry);
    if (!timer) timer = setTimeout(() => void flush(), 1500);
  });
  return () => { unsub(); if (timer) { clearTimeout(timer); void flush(); } };
}

/** Efface tout ce qui a été conservé sur l'appareil (déconnexion, changement de compte). */
export async function purgeOfflineData(): Promise<void> {
  await wipeOfflineDbs();
  try {
    const drop: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith("mbg:roles:") || k.startsWith("mbg:sa:") || k === LAST_ONLINE_AUTH_KEY || k === "mbg:offline-warmup")) drop.push(k);
    }
    drop.forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
  try { (await navigator.serviceWorker?.ready)?.active?.postMessage({ type: "CLEAR_PAGES" }); } catch { /* ignore */ }
}
