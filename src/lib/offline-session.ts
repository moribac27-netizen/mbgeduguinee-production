/**
 * Ouverture de l'application sans réseau : la session Supabase reste dans le navigateur, mais son contrôle
 * côté serveur (getUser) est impossible hors ligne. On autorise alors l'ouverture de l'interface avec
 * l'utilisateur mémorisé, pendant une durée limitée depuis la dernière validation en ligne.
 *
 * Ceci ne protège QUE l'affichage : les données et les écritures restent contrôlées par Supabase (RLS)
 * au moment de la synchronisation.
 */
export const OFFLINE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours (validé)
export const LAST_ONLINE_AUTH_KEY = "mbg:last-online-auth";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export function markOnlineValidated(storage: StorageLike | undefined, now = Date.now()) {
  try { storage?.setItem(LAST_ONLINE_AUTH_KEY, String(now)); } catch { /* stockage indisponible */ }
}

export function clearOnlineValidation(storage: StorageLike | undefined) {
  try { storage?.removeItem(LAST_ONLINE_AUTH_KEY); } catch { /* ignore */ }
}

export function readLastOnlineValidation(storage: StorageLike | undefined): number | null {
  try {
    const v = Number(storage?.getItem(LAST_ONLINE_AUTH_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function canOpenOffline(lastValidatedAt: number | null, now = Date.now(), maxAgeMs = OFFLINE_MAX_AGE_MS): boolean {
  if (lastValidatedAt == null) return false;
  const age = now - lastValidatedAt;
  return age >= 0 && age <= maxAgeMs;
}

/** Utilisateur de la session Supabase mémorisée dans le navigateur (sans appel réseau). */
export function readStoredUser(storage: StorageLike | undefined): { id: string; email?: string; [k: string]: unknown } | null {
  try {
    if (!storage) return null;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || !/^sb-.+-auth-token$/.test(key)) continue;
      const parsed = JSON.parse(storage.getItem(key) ?? "null");
      if (parsed && parsed.refresh_token && parsed.user && typeof parsed.user.id === "string") return parsed.user;
    }
  } catch { /* JSON invalide */ }
  return null;
}

/** Erreur d'authentification due au réseau (et non à une session invalide). */
export function isConnectivityAuthError(error: any): boolean {
  if (!error) return false;
  const name = String(error.name ?? "");
  const msg = String(error.message ?? "").toLowerCase();
  return name === "AuthRetryableFetchError" || error.status === 0 || msg.includes("failed to fetch") || msg.includes("network") || msg.includes("load failed");
}
