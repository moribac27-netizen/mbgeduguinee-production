import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { RoleGuard, AccessGate } from "@/components/RoleGuard";
import { AnnualContributionGuard } from "@/components/AnnualContributionGuard";
import { OfferGuard } from "@/components/OfferGuard";
import { OfflineCacheManager } from "@/components/OfflineCacheManager";
import { OutboxManager } from "@/components/OutboxManager";
import { OfflineSessionWatcher } from "@/components/OfflineSessionWatcher";
import { hydrateQueryClient } from "@/lib/offline-persist";
import { canOpenOffline, isConnectivityAuthError, markOnlineValidated, readLastOnlineValidation, readStoredUser } from "@/lib/offline-session";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const { data, error } = await supabase.auth.getUser();
    if (data.user) {
      markOnlineValidated(localStorage);
      return { user: data.user };
    }
    // Sans réseau (ou serveur injoignable) : on ouvre l'interface avec l'utilisateur mémorisé, 7 jours au plus
    // après la dernière validation en ligne. Une session réellement invalide (erreur 401…) renvoie toujours à la connexion.
    if (isConnectivityAuthError(error)) {
      const stored = readStoredUser(localStorage);
      if (stored && canOpenOffline(readLastOnlineValidation(localStorage))) {
        // Données déjà vues sur cet appareil : disponibles dès l'affichage de la première page.
        await hydrateQueryClient((context as any).queryClient, stored.id);
        return { user: stored as any };
      }
    }
    throw redirect({ to: "/auth" });
  },
  component: () => (
    <AppShell>
      <RoleGuard />
      <OfflineCacheManager />
      <OutboxManager />
      <OfflineSessionWatcher />
      <AnnualContributionGuard />
      <OfferGuard />
      <AccessGate>
        <Outlet />
      </AccessGate>
    </AppShell>
  ),
});
