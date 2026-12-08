import type { OutboxItem } from "./outbox-logic";

/**
 * Stockage de la file d'envoi : une base IndexedDB PAR utilisateur (« mbg-outbox-<id> »), distincte du cache de lecture.
 * Elle n'est PAS effacée avec le cache : une saisie non envoyée ne doit jamais être perdue silencieusement.
 * Sans IndexedDB (navigation privée stricte), repli en mémoire (valable tant que l'onglet reste ouvert).
 */
export const OUTBOX_PREFIX = "mbg-outbox-";
const STORE = "items";
const memory = new Map<string, Map<string, OutboxItem>>();

const hasIdb = () => typeof indexedDB !== "undefined";
const mem = (u: string) => { let m = memory.get(u); if (!m) memory.set(u, (m = new Map())); return m; };

function open(userId: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OUTBOX_PREFIX + userId, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: "id" }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const wait = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

export async function outboxAll(userId: string): Promise<OutboxItem[]> {
  if (!hasIdb()) return [...mem(userId).values()].sort((a, b) => a.createdAt - b.createdAt);
  const db = await open(userId);
  try {
    const out = await new Promise<OutboxItem[]>((res, rej) => {
      const r = db.transaction(STORE).objectStore(STORE).getAll();
      r.onsuccess = () => res(r.result as OutboxItem[]);
      r.onerror = () => rej(r.error);
    });
    return out.sort((a, b) => a.createdAt - b.createdAt);
  } finally { db.close(); }
}

/** Remplace tout le contenu (écriture atomique) : sert à la fusion de saisies de même cellule. */
export async function outboxReplace(userId: string, items: OutboxItem[]): Promise<void> {
  if (!hasIdb()) { const m = mem(userId); m.clear(); items.forEach((i) => m.set(i.id, i)); return; }
  const db = await open(userId);
  try {
    const tx = db.transaction(STORE, "readwrite");
    const st = tx.objectStore(STORE);
    st.clear();
    items.forEach((i) => st.put(i));
    await wait(tx);
  } finally { db.close(); }
}
