import { useEffect, useRef, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { onConnectivityChange } from "@/lib/connectivity";
import { canOpenOffline, isConnectivityAuthError, withTimeout, readLastOnlineValidation, readStoredUser } from "@/lib/offline-session";

/**
 * Session mémorisée utilisable sans réseau. Si Supabase ne renvoie pas de session alors qu'une session complète est encore
 * stockée dans le navigateur, c'est que le renouvellement du jeton a échoué faute de réseau (une session réellement
 * invalide est effacée du stockage). On garde alors l'utilisateur, 7 jours au plus après la dernière validation en ligne.
 */
function offlineUserFallback(): User | null {
  if (typeof localStorage === "undefined") return null;
  const stored = readStoredUser(localStorage);
  return stored && canOpenOffline(readLastOnlineValidation(localStorage)) ? (stored as unknown as User) : null;
}

export type AppRole =
  | "admin"
  | "directeur"
  | "directeur_etudes"
  | "proviseur"
  | "comptable"
  | "enseignant"
  | "surveillant"
  | "secretariat"
  | "bibliothecaire"
  | "infirmerie"
  | "educatrice_maternelle"
  | "responsable_transport"
  | "responsable_cantine"
  | "rh"
  | "parent"
  | "eleve"
  | "fondateur";

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Administrateur",
  directeur: "Directeur",
  directeur_etudes: "Directeur des études",
  proviseur: "Proviseur",
  comptable: "Comptable",
  enseignant: "Enseignant",
  surveillant: "Surveillant",
  secretariat: "Secrétariat",
  bibliothecaire: "Bibliothécaire",
  infirmerie: "Infirmerie",
  educatrice_maternelle: "Éducatrice Maternelle",
  responsable_transport: "Responsable Transport",
  responsable_cantine: "Responsable Cantine",
  rh: "Ressources Humaines",
  parent: "Parent",
  eleve: "Élève",
  fondateur: "Fondateur",
};

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      setUser(s?.user ?? (event === "SIGNED_OUT" ? null : offlineUserFallback()));
    });
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? offlineUserFallback());
      setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return { session, user, loading };
}

const AUTHZ_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export function writeCachedAuthz(kind: "roles" | "sa", userId: string, value: unknown) {
  try { localStorage.setItem(`mbg:${kind}:${userId}`, JSON.stringify({ at: Date.now(), value })); } catch { /* ignore */ }
}
export function readCachedAuthz<T>(kind: "roles" | "sa", userId: string): T | null {
  try {
    const raw = JSON.parse(localStorage.getItem(`mbg:${kind}:${userId}`) ?? "null");
    if (!raw || typeof raw.at !== "number" || Date.now() - raw.at > AUTHZ_MAX_AGE_MS || Date.now() < raw.at) return null;
    return raw.value as T;
  } catch { return null; }
}

export function useRoles() {
  const { user, loading: authLoading } = useAuth();
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [regained, setRegained] = useState(0);
  const loadedFor = useRef<string | null>(null);
  // Au retour du réseau, les droits sont relus : un droit retiré pendant la coupure s'applique aussitôt.
  useEffect(() => onConnectivityChange((on) => { if (on) setRegained((n) => n + 1); }), []);
  useEffect(() => {
    if (authLoading) { setLoading(true); return; }
    if (!user) {
      setRoles([]);
      setError(null);
      setLoading(false);
      return;
    }
    // Relecture silencieuse au retour du réseau : pas d'écran de chargement qui démonterait la page en cours de saisie.
    if (loadedFor.current !== user.id) setLoading(true);
    setError(null);
    withTimeout(supabase.from("user_roles").select("role").eq("user_id", user.id)).then(({ data, error: queryError }) => {
      if (queryError) {
        // Relecture silencieuse échouée : on garde les droits déjà connus (jamais de « compte sans rôle » sur un simple échec).
        if (loadedFor.current === user.id) { setLoading(false); return; }
        // Panne réseau : derniers droits connus (7 jours au plus). Toute autre erreur reste une erreur.
        const cached = isConnectivityAuthError(queryError) ? readCachedAuthz<AppRole[]>("roles", user.id) : null;
        if (cached) { setRoles(cached); setError(null); }
        else { setRoles([]); setError(new Error(queryError.message)); }
      } else {
        const list = (data ?? []).map((r: any) => r.role) as AppRole[];
        writeCachedAuthz("roles", user.id, list);
        setRoles(list);
      }
      loadedFor.current = user.id;
      setLoading(false);
    });
  }, [user?.id, authLoading, regained]);
  return { roles, loading, error };
}

const STAFF_ROLES: AppRole[] = [
  "admin", "directeur", "directeur_etudes", "proviseur", "comptable", "enseignant",
  "surveillant", "secretariat", "bibliothecaire", "infirmerie", "educatrice_maternelle",
  "responsable_transport", "responsable_cantine", "rh",
];

export function primaryRole(roles: AppRole[]): AppRole | null {
  if (roles.length === 0) return null;
  // Tous les rôles du personnel passent avant parent/élève (ex. secrétariat + parent → menu du secrétariat).
  for (const r of ["admin", "directeur", "proviseur", "directeur_etudes", "comptable", "enseignant", "surveillant", "secretariat", "rh", "bibliothecaire", "infirmerie", "educatrice_maternelle", "responsable_transport", "responsable_cantine", "parent", "eleve"] as AppRole[]) {
    if (roles.includes(r)) return r;
  }
  return roles[0];
}

export function homeForRole(role: AppRole | null): string {
  if (role === "parent") return "/parent";
  if (role === "eleve") return "/eleve";
  if (role === "directeur_etudes" || role === "proviseur") return "/direction-etudes";
  if (role === "rh") return "/salaires";
  if (role === "secretariat") return "/eleves";
  if (role === "bibliothecaire") return "/bibliotheque";
  if (role === "infirmerie") return "/infirmerie";
  if (role === "responsable_transport") return "/transport";
  if (role === "responsable_cantine") return "/cantine";
  return "/dashboard";
}

export function isStaff(roles: AppRole[]): boolean {
  return roles.some((r) => STAFF_ROLES.includes(r));
}
