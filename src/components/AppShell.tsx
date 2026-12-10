import { Link, useRouterState, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard, Users, GraduationCap, BookOpen, ClipboardList,
  CreditCard, Megaphone, LogOut, Menu, X, School, FileText, CalendarDays, UserCheck,
  Calculator, Wallet, ScrollText, Library, Package, TrendingUp, Link2, Settings, MessageSquare, BarChart3, History, DatabaseBackup, ShieldCheck,
  Coins, Tags, Home, KeyRound, IdCard, BookMarked, HeartPulse, Bus, UtensilsCrossed, Baby, Briefcase, ShieldAlert, Users2, Trophy, FileSpreadsheet,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth, useRoles, primaryRole } from "@/hooks/useAuth";
import { isOnline } from "@/lib/connectivity";
import { loadOutbox, processOutbox } from "@/lib/outbox";
import { useMyFlatOffer } from "@/hooks/useMyFlatOffer";
import { FlatOfferBanner } from "@/components/FlatOfferBanner";
import { SuspensionGate } from "@/components/SuspensionGate";
import { useSuperAdmin } from "@/hooks/useSuperAdmin";
import { canAccess, homeForRoles } from "@/lib/access";
import { NotificationsBell } from "@/components/NotificationsBell";
import { logLogout } from "@/lib/audit";
import { InstallPWA } from "@/components/InstallPWA";
import { useSchool } from "@/hooks/useSchool";
import { usePerStudentPlan } from "@/hooks/usePerStudentPlan";
import { pathBlockedByOffer } from "@/lib/offers";
import { SchoolIdentityHeader } from "@/components/SchoolIdentityHeader";
import { ConakryClock } from "@/components/ConakryClock";
import { syncPrintClass } from "@/lib/print-mode";
import { SectionTabs } from "@/components/SectionTabs";
import { ConnectivityBanner } from "@/components/ConnectivityBanner";
import { OfflineReadinessButton } from "@/components/OfflineReadinessDialog";
import { FreeAccessBanner } from "@/components/FreeAccessBanner";
import { useOnline } from "@/lib/connectivity";
import { warmOfflineRoutes } from "@/lib/offline-warmup";
import { GROUPED_PATHS, NAV_GROUPS, groupEntry } from "@/lib/nav-groups";


const STAFF_NAV = [
  { to: "/dashboard", label: "Tableau de bord", icon: LayoutDashboard },
  { to: "/fondateur", label: "Vue Fondateur", icon: Briefcase },
  { to: "/direction-etudes", label: "Direction des études", icon: GraduationCap },
  { to: "/evenements", label: "Événements", icon: CalendarDays },
  { to: "/eleves", label: "Élèves", icon: Users },
  { to: "/maternelle", label: "Maternelle", icon: Baby },
  { to: "/classes", label: "Classes", icon: BookOpen },
  { to: "/enseignants", label: "Enseignants", icon: GraduationCap },
  { to: "/personnel", label: "Personnel", icon: IdCard },
  { to: "/matieres", label: "Matières", icon: BookMarked },
  { to: "/cartes", label: "Cartes scolaires", icon: IdCard },
  { to: "/affectations", label: "Affectations", icon: Link2 },
  { to: "/emploi-du-temps", label: "Emploi du temps", icon: CalendarDays },
  { to: "/calendrier", label: "Calendrier", icon: CalendarDays },
  { to: "/presences", label: "Présences", icon: UserCheck },
  { to: "/notes", label: "Notes", icon: ClipboardList },
  { to: "/examens", label: "Examens", icon: ScrollText },
  { to: "/bulletins", label: "Bulletins", icon: FileText },
  { to: "/resultats-generaux", label: "Listes générales", icon: Trophy },
  { to: "/analyse-scolaire", label: "Analyse scolaire", icon: BarChart3 },
  { to: "/sortie-eleve", label: "Fiches de sortie", icon: FileText },
  { to: "/paiements", label: "Paiements", icon: CreditCard },
  { to: "/cotisations", label: "Cotisations", icon: Coins },
  { to: "/mon-forfait", label: "Mon forfait", icon: Coins },
  { to: "/comptabilite", label: "Comptabilité", icon: Calculator },
  { to: "/previsions", label: "Prévisions", icon: TrendingUp },
  { to: "/salaires", label: "Salaires", icon: Wallet },
  { to: "/bibliotheque", label: "Bibliothèque", icon: Library },
  { to: "/stocks", label: "Stocks", icon: Package },
  { to: "/infirmerie", label: "Infirmerie", icon: HeartPulse },
  { to: "/transport", label: "Transport", icon: Bus },
  { to: "/cantine", label: "Cantine", icon: UtensilsCrossed },
  { to: "/discipline", label: "Discipline", icon: ShieldAlert },

  { to: "/annonces", label: "Annonces", icon: Megaphone },
  { to: "/messagerie", label: "Messagerie", icon: MessageSquare },
  { to: "/rapports", label: "Rapports", icon: BarChart3 },
  { to: "/journal", label: "Journal d'activité", icon: History },
  { to: "/import-export", label: "Import / Export", icon: FileSpreadsheet },
  { to: "/sauvegarde", label: "Sauvegarde", icon: DatabaseBackup },
  { to: "/super-admin", label: "Super Admin", icon: ShieldCheck },
  { to: "/offres", label: "Offres & paiements", icon: Tags },
  { to: "/personnalisation-recu", label: "Personnalisation reçu", icon: FileText },
  { to: "/parametres", label: "Paramètres", icon: Settings },
  { to: "/collaborateurs", label: "Collaborateurs", icon: Users2 },
] as const;

const PARENT_NAV = [
  { to: "/parent", label: "Mon espace", icon: Home },
  { to: "/calendrier", label: "Calendrier", icon: CalendarDays },
  { to: "/messagerie", label: "Messagerie", icon: MessageSquare },
] as const;

const FOUNDER_NAV = [
  { to: "/fondateur", label: "Vue Fondateur", icon: Briefcase },
  { to: "/mon-compte", label: "Mon compte", icon: Settings },
];

const STUDENT_NAV = [
  { to: "/eleve", label: "Mon espace", icon: Home },
  { to: "/calendrier", label: "Calendrier", icon: CalendarDays },
  { to: "/messagerie", label: "Messagerie", icon: MessageSquare },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { syncPrintClass(); }, []);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const { user } = useAuth();
  const { roles } = useRoles();
  const { isSuperAdmin } = useSuperAdmin();
  const router = useRouter();
  const online = useOnline();
  // Prépare l'ouverture hors ligne des écrans de saisie (une fois par jour, en ligne seulement).
  useEffect(() => {
    if (!online || roles.length === 0) return;
    const run = () => void warmOfflineRoutes((to) => router.preloadRoute({ to } as any), (to) => canAccess(to, roles, isSuperAdmin));
    const w = window as any;
    if (typeof w.requestIdleCallback === "function") { const id = w.requestIdleCallback(run, { timeout: 8000 }); return () => w.cancelIdleCallback?.(id); }
    const t = setTimeout(run, 4000);
    return () => clearTimeout(t);
  }, [online, roles, isSuperAdmin, router]);
  const { school } = useSchool();
  const { info: planInfo, loading: planLoading } = usePerStudentPlan();
  const { flat: myFlat } = useMyFlatOffer();
  const role = primaryRole(roles);
  const BASE_NAV = role === "parent" ? PARENT_NAV : role === "eleve" ? STUDENT_NAV : role === "fondateur" ? FOUNDER_NAV : STAFF_NAV;
  const pageAllowed = (to: string) => (to !== "/mon-forfait" || !!myFlat || (!planLoading && !planInfo.isPerStudent && !planInfo.freeAccess)) && (to !== "/cotisations" || isSuperAdmin || (!planInfo.freeAccess && (!myFlat || !!myFlat.expired))) && !pathBlockedByOffer(to, planInfo.offer, isSuperAdmin);
  const GROUP_ICONS: Record<string, any> = { users: Users, book: BookOpen, id: IdCard, clipboard: ClipboardList, trophy: Trophy, calendar: CalendarDays, message: MessageSquare, chart: BarChart3, settings: Settings };
  // Menu du personnel de l'école : une entrée par groupe (placée à la position de sa première page), les autres pages sont atteintes par les onglets.
  const NAV: Array<{ to: any; label: string; icon: any }> = [];
  const seenGroups = new Set<string>();
  for (const item of BASE_NAV) {
    if (BASE_NAV === STAFF_NAV && GROUPED_PATHS.has(item.to)) {
      const g = NAV_GROUPS.find((x) => x.pages.some((p) => p.to === item.to))!;
      if (seenGroups.has(g.id)) continue;
      seenGroups.add(g.id);
      const entry = groupEntry(g, roles, isSuperAdmin, pageAllowed);
      if (entry) NAV.push({ ...entry, icon: GROUP_ICONS[g.icon] ?? Settings });
      continue;
    }
    if (canAccess(item.to, roles, isSuperAdmin) && pageAllowed(item.to)) NAV.push(item as any);
  }
  const homePath = homeForRoles(roles, isSuperAdmin);

  async function handleSignOut() {
    // Saisies hors ligne non envoyées : on tente l'envoi, puis on prévient avant de quitter (rien n'est supprimé).
    if (user?.id) {
      try {
        let left = (await loadOutbox(user.id)).length;
        if (left > 0 && isOnline()) { await processOutbox(user.id); left = (await loadOutbox(user.id)).length; }
        if (left > 0 && !window.confirm(`Il reste ${left} saisie${left > 1 ? "s" : ""} non envoyée${left > 1 ? "s" : ""} sur cet appareil.\n\nElles sont conservées et seront envoyées à votre prochaine connexion avec ce même compte, sur cet appareil.\n\nSe déconnecter quand même ?`)) return;
      } catch { /* stockage local indisponible : on laisse la déconnexion se faire */ }
    }
    await logLogout();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }


  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar mobile overlay */}
      {open && (
        <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-72 bg-sidebar text-sidebar-foreground flex flex-col transform transition-transform lg:translate-x-0 lg:static lg:inset-auto",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="px-6 py-6 border-b border-sidebar-border flex items-center justify-between">
          <Link to={homePath} className="flex items-center gap-3" onClick={() => setOpen(false)}>
            <div className="size-10 rounded-xl bg-sidebar-primary text-sidebar-primary-foreground flex items-center justify-center">
              <School className="size-5" />
            </div>
            <div>
              <div className="font-display font-bold text-lg leading-none">MBGEduGuinée</div>
              <div className="text-xs text-sidebar-foreground/60 mt-1">Gestion scolaire</div>
            </div>
          </Link>
          <button className="lg:hidden" onClick={() => setOpen(false)}>
            <X className="size-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV.map((item) => {
            const Icon = item.icon;
            const grp = BASE_NAV === STAFF_NAV ? NAV_GROUPS.find((g) => g.label === item.label) : undefined;
            const active = grp ? grp.pages.some((p) => pathname === p.to || pathname.startsWith(p.to + "/")) : pathname === item.to || pathname.startsWith(item.to + "/");
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors",
                  active
                    ? "bg-sidebar-primary text-sidebar-primary-foreground font-medium"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                )}
              >
                <Icon className="size-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-sidebar-border p-4">
          <InstallPWA className="mb-2" />
          <div className="text-xs text-sidebar-foreground/60 mb-2 truncate">{user?.email}</div>
          <Link to="/mon-compte" onClick={() => setOpen(false)} className="mb-2 flex items-center gap-2 text-xs text-sidebar-foreground/80 underline-offset-2 hover:underline"><KeyRound className="size-3.5" />Changer mon mot de passe</Link>
          <Button variant="outline" size="sm" className="w-full justify-start gap-2 bg-transparent text-sidebar-foreground border-sidebar-border hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" onClick={handleSignOut}>
            <LogOut className="size-4" /> Se déconnecter
          </Button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b bg-card/60 backdrop-blur flex items-center px-4 lg:px-8 gap-3 sticky top-0 z-30">
          <button className="lg:hidden" onClick={() => setOpen(true)}>
            <Menu className="size-5" />
          </button>
          <div className="flex-1" />
          <div className="text-sm text-muted-foreground hidden sm:block">
            Année scolaire <span className="font-medium text-foreground">{school?.academic_year ?? "—"}</span>
          </div>
          <ConakryClock />
          {!isSuperAdmin && <OfflineReadinessButton />}
          <NotificationsBell />
        </header>
        <ConnectivityBanner />
        <main key={pathname} className="flex-1 p-4 lg:p-8 max-w-[1400px] w-full mx-auto page-fade-in">
          {(user as any)?.app_metadata?.must_change_password === true && pathname !== "/mon-compte" && (
            <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Vous utilisez un mot de passe temporaire. Pour la sécurité de votre compte, <Link to="/mon-compte" className="font-semibold underline">choisissez votre propre mot de passe</Link>.
            </div>
          )}
          <SchoolIdentityHeader />
          <FlatOfferBanner />
          <FreeAccessBanner />
          {BASE_NAV === STAFF_NAV && <SectionTabs />}
          <SuspensionGate>{children}</SuspensionGate>
        </main>
      </div>
    </div>
  );
}
