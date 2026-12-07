import { useEffect, useRef, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useRoles } from "@/hooks/useAuth";
import { useSuperAdmin } from "@/hooks/useSuperAdmin";
import { canAccess, homeForRoles } from "@/lib/access";

export function RoleGuard() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { roles, loading: rolesLoading, error: rolesError } = useRoles();
  const { isSuperAdmin, loading: saLoading, error: saError } = useSuperAdmin();
  const navigate = useNavigate();
  const lastDeniedRef = useRef<string | null>(null);

  useEffect(() => {
    if (rolesLoading || saLoading) return;
    // Erreur technique (réseau, RLS temporaire...) : ne pas conclure à
    // "aucun rôle" ni déconnecter l'utilisateur sur un simple échec de requête.
    if (rolesError || saError) return;
    // Compte sans rôle attribué : aucun espace ne lui correspond.
    if (!isSuperAdmin && roles.length === 0) {
      if (lastDeniedRef.current === "__no-role__") return;
      lastDeniedRef.current = "__no-role__";
      toast.error("Compte non rattaché", {
        description: "Aucun rôle ne vous a encore été attribué. Contactez l'administrateur de votre établissement.",
      });
      void supabase.auth.signOut().then(() => navigate({ to: "/auth", replace: true }));
      return;
    }
    if (canAccess(pathname, roles, isSuperAdmin)) {
      lastDeniedRef.current = null;
      return;
    }
    if (lastDeniedRef.current === pathname) return;
    lastDeniedRef.current = pathname;
    const home = homeForRoles(roles, isSuperAdmin);
    toast.error("Accès refusé", {
      description: "Vous n'êtes pas autorisé à consulter cette page.",
    });
    navigate({ to: home, replace: true });
  }, [pathname, roles, isSuperAdmin, rolesLoading, saLoading, rolesError, saError, navigate]);

  return null;
}
/**
 * Affiche la page seulement une fois l'accès confirmé : pas de page interdite montée (ni de requêtes lancées)
 * pendant le chargement des rôles, et un écran d'erreur avec « Réessayer » si les rôles n'ont pas pu être lus.
 */
export function AccessGate({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { roles, loading: rolesLoading, error: rolesError } = useRoles();
  const { isSuperAdmin, loading: saLoading, error: saError } = useSuperAdmin();

  if (rolesLoading || saLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground" role="status" aria-live="polite">
        Chargement de votre espace…
      </div>
    );
  }
  if (rolesError || saError) {
    return (
      <div className="mx-auto max-w-md rounded-xl border bg-card p-6 text-center" role="alert">
        <div className="font-display text-lg font-bold">Impossible de vérifier vos accès</div>
        <p className="mt-2 text-sm text-muted-foreground">Un problème de connexion empêche de charger vos droits. Vos données ne sont pas affectées.</p>
        <button className="mt-4 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" onClick={() => window.location.reload()}>Réessayer</button>
      </div>
    );
  }
  // Accès refusé : RoleGuard redirige vers l'accueil du rôle ; on n'affiche rien en attendant.
  if (!isSuperAdmin && roles.length === 0) return null;
  if (!canAccess(pathname, roles, isSuperAdmin)) return null;
  return <>{children}</>;
}
