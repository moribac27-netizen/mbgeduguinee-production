import { homeForRoles } from "@/lib/access";
import { canOpenOffline, isConnectivityAuthError, markOnlineValidated, readLastOnlineValidation, readStoredUser } from "@/lib/offline-session";

/**
 * Point d'entrée unique pour « qui est connecté ? » au démarrage, en ligne comme hors ligne.
 *  - en ligne : l'utilisateur vérifié par le serveur ;
 *  - sans réseau (ou réseau trop lent) : l'utilisateur mémorisé, 7 jours au plus après la dernière validation en ligne ;
 *  - sinon : personne (écran de connexion).
 */
export type EntryUser = { id: string; [k: string]: unknown };
export type EntryResult =
  | { kind: "online"; user: EntryUser }
  | { kind: "offline"; user: EntryUser }
  | { kind: "none" };

export const ENTRY_TIMEOUT_MS = 4000;

type GetUser = () => Promise<{ data: { user: any }; error: any }>;
type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export async function resolveEntry(getUser: GetUser, storage: StorageLike | undefined, now = Date.now(), timeoutMs = ENTRY_TIMEOUT_MS): Promise<EntryResult> {
  let timedOut = false;
  let res: { data: { user: any }; error: any } | null = null;
  try {
    res = await Promise.race([
      getUser(),
      new Promise<null>((resolve) => setTimeout(() => { timedOut = true; resolve(null); }, timeoutMs)),
    ]);
  } catch (e) {
    res = { data: { user: null }, error: e };
  }
  if (res?.data?.user) {
    markOnlineValidated(storage, now);
    return { kind: "online", user: res.data.user };
  }
  // Réseau absent, serveur injoignable ou connexion trop lente : on ouvre avec l'utilisateur mémorisé.
  if (timedOut || isConnectivityAuthError(res?.error)) {
    const stored = readStoredUser(storage);
    if (stored && canOpenOffline(readLastOnlineValidation(storage), now)) return { kind: "offline", user: stored };
  }
  return { kind: "none" };
}

/** Page d'accueil de l'utilisateur d'après ses derniers droits connus (null si inconnus ou Super Admin : administration en ligne uniquement). */
export function offlineHomePath(userId: string, storage: StorageLike | undefined): string | null {
  const read = <T,>(kind: "roles" | "sa"): T | null => {
    try {
      const raw = JSON.parse(storage?.getItem(`mbg:${kind}:${userId}`) ?? "null");
      if (!raw || typeof raw.at !== "number" || Date.now() - raw.at > 7 * 86400_000 || Date.now() < raw.at) return null;
      return raw.value as T;
    } catch { return null; }
  };
  if (read<boolean>("sa")) return null;
  const roles = read<string[]>("roles");
  if (!roles || roles.length === 0) return null;
  return homeForRoles(roles as any, false);
}
