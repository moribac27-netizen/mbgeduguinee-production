import type { CachedQuery } from "./offline-cache";

/**
 * Petite couche IndexedDB (sans dépendance) : une base PAR UTILISATEUR (« mbg-offline-<id> »).
 * Une base distincte par compte garantit qu'aucune donnée d'un autre utilisateur ou d'une autre école ne se mélange.
 */
export const DB_PREFIX = "mbg-offline-";
const KNOWN_KEY = "mbg:offline-dbs";
const STORE = "queries";

export const dbNameFor = (userId: string) => `${DB_PREFIX}${userId}`;

function remember(name: string) {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(KNOWN_KEY) ?? "[]");
    if (!list.includes(name)) localStorage.setItem(KNOWN_KEY, JSON.stringify([...list, name]));
  } catch { /* ignore */ }
}

function openDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: "hash" }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const offlineDbAvailable = () => typeof indexedDB !== "undefined";

export async function putEntries(userId: string, entries: CachedQuery[]): Promise<void> {
  if (!offlineDbAvailable() || entries.length === 0) return;
  const name = dbNameFor(userId);
  remember(name);
  const db = await openDb(name);
  try {
    const tx = db.transaction(STORE, "readwrite");
    entries.forEach((e) => tx.objectStore(STORE).put(e));
    await done(tx);
  } finally { db.close(); }
}

export async function getAllEntries(userId: string): Promise<CachedQuery[]> {
  if (!offlineDbAvailable()) return [];
  const db = await openDb(dbNameFor(userId));
  try {
    return await new Promise<CachedQuery[]>((resolve, reject) => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result as CachedQuery[]);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}

export async function deleteEntries(userId: string, hashes: string[]): Promise<void> {
  if (!offlineDbAvailable() || hashes.length === 0) return;
  const db = await openDb(dbNameFor(userId));
  try {
    const tx = db.transaction(STORE, "readwrite");
    hashes.forEach((h) => tx.objectStore(STORE).delete(h));
    await done(tx);
  } finally { db.close(); }
}

function deleteDb(name: string): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

async function allDbNames(): Promise<string[]> {
  const names = new Set<string>();
  try { (JSON.parse(localStorage.getItem(KNOWN_KEY) ?? "[]") as string[]).forEach((n) => names.add(n)); } catch { /* ignore */ }
  try {
    const list = await (indexedDB as any).databases?.();
    (list ?? []).forEach((d: any) => d?.name && names.add(d.name));
  } catch { /* navigateur sans databases() */ }
  return [...names].filter((n) => n.startsWith(DB_PREFIX));
}

/** Supprime toutes les bases locales, ou toutes sauf celle de `keepUserId`. */
export async function wipeOfflineDbs(keepUserId?: string): Promise<void> {
  if (!offlineDbAvailable()) return;
  const keep = keepUserId ? dbNameFor(keepUserId) : null;
  const names = await allDbNames();
  await Promise.all(names.filter((n) => n !== keep).map(deleteDb));
  try {
    localStorage.setItem(KNOWN_KEY, JSON.stringify(keep && names.includes(keep) ? [keep] : []));
  } catch { /* ignore */ }
}
