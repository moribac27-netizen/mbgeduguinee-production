import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { RoleGuard, AccessGate } from "@/components/RoleGuard";
import { AnnualContributionGuard } from "@/components/AnnualContributionGuard";
import { OfferGuard } from "@/components/OfferGuard";
import { SchoolThemeApplier } from "@/components/SchoolThemeApplier";
import { OfflineCacheManager } from "@/components/OfflineCacheManager";
import { OutboxManager } from "@/components/OutboxManager";
import { OfflineSessionWatcher } from "@/components/OfflineSessionWatcher";
import { hydrateQueryClient } from "@/lib/offline-persist";
import { resolveEntry } from "@/lib/offline-entry";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const entry = await resolveEntry(() => supabase.auth.getUser(), localStorage);
    if (entry.kind === "online") return { user: entry.user as any };
    if (entry.kind === "offline") {
      // Données déjà vues sur cet appareil : disponibles dès l'affichage de la première page.
      await hydrateQueryClient((context as any).queryClient, entry.user.id);
      return { user: entry.user as any };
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
      <SchoolThemeApplier />
      <AccessGate>
        <Outlet />
      </AccessGate>
    </AppShell>
  ),
});
