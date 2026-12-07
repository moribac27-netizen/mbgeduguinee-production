import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { RoleGuard, AccessGate } from "@/components/RoleGuard";
import { AnnualContributionGuard } from "@/components/AnnualContributionGuard";
import { OfferGuard } from "@/components/OfferGuard";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: () => (
    <AppShell>
      <RoleGuard />
      <AnnualContributionGuard />
      <OfferGuard />
      <AccessGate>
        <Outlet />
      </AccessGate>
    </AppShell>
  ),
});
