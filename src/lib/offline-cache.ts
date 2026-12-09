/**
 * Règles (pures, testables) du cache de lecture hors ligne.
 *
 * Principe : on ne conserve sur l'appareil QUE des requêtes de lecture explicitement autorisées (liste blanche),
 * jamais de données financières, de codes d'accès, de justificatifs ni d'administration de la plateforme.
 */
export const OFFLINE_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // aligné sur la durée de session hors ligne
export const MAX_ENTRY_BYTES = 1_500_000;
export const MAX_ENTRIES = 300;

/** Premier élément de la clé de requête (TanStack Query) autorisé à être conservé hors ligne. */
export const CACHEABLE_KEYS: ReadonlySet<string> = new Set([
  // identité et établissement
  "current-school-info", "current-school-full", "annual-contribution-access", "my-flat-offer", "validated-student-ids",
  // référentiels
  "students", "classes-full", "classes-lite", "subjects", "subjects-lite", "teachers", "teachers-lite",
  "opt", "opt-students", "opt-classes", "opt-classes-own", "rooms", "slots",
  // notes et statuts
  "grades", "entry-students", "entry-grades", "grade-marks", "grade-validations",
  "bd-class", "bd-students", "bd-subjects", "bd-grades",
  // présences
  "s-att", "s-att-month", "students-of-class", "t-att", "t-att-month", "students-class",
  // portails élève / parent (consultation)
  "me-student", "parent-children", "parent-grades", "parent-attendance", "parent-schedule", "parent-announcements",
  "eleve-attendance", "eleve-schedule", "eleve-announcements", "eleve-grades", "opt-subjects-own",
]);

/** Clés explicitement interdites (défense en profondeur si quelqu'un étend la liste blanche par erreur). */
const FORBIDDEN_FRAGMENTS = ["payment", "paiement", "finance", "compta", "salar", "access-code", "invoice", "facture", "receipt", "recu", "super-admin", "founder", "fondateur", "backup", "sauvegarde"];

export function isCacheableKey(key: readonly unknown[] | undefined): boolean {
  if (!key || key.length === 0) return false;
  const head = String(key[0] ?? "");
  if (!CACHEABLE_KEYS.has(head)) return false;
  const joined = key.map((k) => (typeof k === "string" ? k : "")).join("|").toLowerCase();
  return !FORBIDDEN_FRAGMENTS.some((f) => joined.includes(f));
}

export const hashKey = (key: readonly unknown[]): string => JSON.stringify(key);

export function estimateBytes(value: unknown): number {
  try { return JSON.stringify(value)?.length ?? 0; } catch { return Infinity; }
}

export function isEntryFresh(updatedAt: number, now = Date.now(), maxAge = OFFLINE_CACHE_MAX_AGE_MS): boolean {
  const age = now - updatedAt;
  return age >= 0 && age <= maxAge;
}

export interface CachedQuery { hash: string; key: unknown[]; data: unknown; updatedAt: number }

export function makeEntry(key: readonly unknown[], data: unknown, now = Date.now()): CachedQuery | null {
  if (!isCacheableKey(key) || data === undefined) return null;
  if (estimateBytes(data) > MAX_ENTRY_BYTES) return null;
  return { hash: hashKey(key), key: [...key], data, updatedAt: now };
}

/** Entrées à supprimer pour rester sous MAX_ENTRIES (les plus anciennes d'abord). */
export function entriesToEvict(all: Array<Pick<CachedQuery, "hash" | "updatedAt">>, max = MAX_ENTRIES): string[] {
  if (all.length <= max) return [];
  return [...all].sort((a, b) => a.updatedAt - b.updatedAt).slice(0, all.length - max).map((e) => e.hash);
}

/** Faut-il remplacer la valeur en mémoire par la copie conservée ? Oui si rien (ou un « vide » par défaut dû à la coupure) ; jamais si des données réelles sont déjà là. */
export function shouldRestore(current: unknown, persisted: unknown): boolean {
  if (persisted === undefined) return false;
  if (current === undefined) return true;
  if (current === null) return persisted !== null;
  return Array.isArray(current) && current.length === 0 && Array.isArray(persisted) && persisted.length > 0;
}
