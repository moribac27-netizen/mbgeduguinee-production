import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, CloudDownload, Loader2, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useAuth, useRoles } from "@/hooks/useAuth";
import { useSuperAdmin } from "@/hooks/useSuperAdmin";
import { canAccess } from "@/lib/access";
import { isOnline, useOnline } from "@/lib/connectivity";
import { collectReadiness, readinessVerdict, type Readiness } from "@/lib/offline-readiness";
import { WARMUP_ROUTES } from "@/lib/offline-warmup";
import { usePendingCount } from "@/lib/sync-status";
import { sendCacheUrls } from "@/lib/sw-register";

const LABELS: Record<string, string> = {
  "/presences": "Présences", "/notes": "Notes", "/eleves": "Élèves", "/classes": "Classes",
  "/enseignants": "Enseignants", "/emploi-du-temps": "Emploi du temps", "/parent": "Espace parent", "/eleve": "Espace élève",
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Bouton + fenêtre « Mode hors ligne » : état réel de l'appareil et préparation guidée (ouvre les écrans principaux en ligne pour les conserver). */
export function OfflineReadinessButton() {
  const [open, setOpen] = useState(false);
  const online = useOnline();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Mode hors ligne"
        aria-label="Mode hors ligne"
        className="relative inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        {online ? <CloudDownload className="size-5" /> : <WifiOff className="size-5 text-amber-600" />}
      </button>
      {open && <OfflineReadinessDialog open={open} onOpenChange={setOpen} />}
    </>
  );
}

function OfflineReadinessDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { user } = useAuth();
  const { roles } = useRoles();
  const { isSuperAdmin } = useSuperAdmin();
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const online = useOnline();
  const pending = usePendingCount();
  const [state, setState] = useState<Readiness | null>(null);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState(0);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState("");
  const cancel = useRef(false);
  const origin = useRef(pathname);

  const refresh = useCallback(async () => { if (user?.id) setState(await collectReadiness(user.id)); }, [user?.id]);
  useEffect(() => { void refresh(); }, [refresh, online, pending]);

  const routes = WARMUP_ROUTES.filter((r) => canAccess(r, roles, isSuperAdmin));

  async function prepare() {
    if (!isOnline() || running) return;
    cancel.current = false;
    origin.current = pathname;
    setRunning(true);
    setTotal(routes.length);
    try {
      for (let i = 0; i < routes.length && !cancel.current; i++) {
        const to = routes[i];
        setStep(i);
        setCurrent(LABELS[to] ?? to);
        await router.navigate({ to: to as any });
        // On laisse l'écran charger ses données (elles sont conservées dès qu'elles arrivent).
        await sleep(700);
        const t0 = Date.now();
        while (qc.isFetching() > 0 && Date.now() - t0 < 12_000 && !cancel.current) await sleep(300);
        await sleep(500);
      }
      sendCacheUrls(true);
      await sleep(2500); // le service worker termine la copie des fichiers
    } finally {
      setStep(routes.length);
      setRunning(false);
      setCurrent("");
      try { await router.navigate({ to: origin.current as any }); } catch { /* ignore */ }
      await refresh();
    }
  }

  const verdict = state ? readinessVerdict(state) : null;
  const Icon = verdict?.level === "ready" ? CheckCircle2 : AlertTriangle;
  const tone = verdict?.level === "ready" ? "text-emerald-600" : verdict?.level === "partial" ? "text-amber-600" : "text-red-600";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) cancel.current = true; onOpenChange(o); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Mode hors ligne</DialogTitle>
          <DialogDescription>Travaillez sans Internet : présences et notes sont gardées sur l'appareil puis envoyées dès le retour de la connexion.</DialogDescription>
        </DialogHeader>

        {verdict && (
          <div className="flex items-start gap-3 rounded-lg border p-3">
            <Icon className={`mt-0.5 size-5 shrink-0 ${tone}`} />
            <div className="min-w-0 text-sm">
              <div className="font-medium">{verdict.title}</div>
              {verdict.level === "ready" && verdict.daysLeft != null && (
                <div className="text-muted-foreground">Utilisable sans connexion encore {verdict.daysLeft} jour{verdict.daysLeft > 1 ? "s" : ""} (renouvelé à chaque connexion).</div>
              )}
              {verdict.missing.map((m) => <div key={m} className="mt-1 text-muted-foreground">• {m}</div>)}
            </div>
          </div>
        )}

        {state && (
          <ul className="grid grid-cols-2 gap-2 text-xs">
            <li className="rounded-md bg-muted/50 p-2"><b>{state.pages}</b> page(s) conservée(s)</li>
            <li className="rounded-md bg-muted/50 p-2"><b>{state.dataEntries}</b> lecture(s) de données</li>
            <li className="rounded-md bg-muted/50 p-2"><b>{pending}</b> saisie(s) en attente d'envoi</li>
            <li className="rounded-md bg-muted/50 p-2">Connexion : <b>{online ? "en ligne" : "hors ligne"}</b></li>
          </ul>
        )}

        {running && (
          <div className="space-y-2" role="status" aria-live="polite">
            <div className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Préparation : {current}…</div>
            <Progress value={total ? (step / total) * 100 : 0} />
            <p className="text-xs text-muted-foreground">Ne fermez pas l'application. Les écrans s'ouvrent l'un après l'autre.</p>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button onClick={prepare} disabled={!online || running}>
            {running ? "Préparation…" : "Préparer maintenant"}
          </Button>
          {running && <Button variant="outline" onClick={() => { cancel.current = true; }}>Arrêter</Button>}
          {!online && <span className="self-center text-xs text-muted-foreground">La préparation demande une connexion.</span>}
        </div>

        <p className="text-xs text-muted-foreground">
          Pour les <b>Notes</b>, ouvrez aussi une fois votre classe, la matière et la période avec Internet : ces choix sont gardés pour le travail hors ligne.
          Les paiements, la comptabilité, les abonnements et l'administration restent disponibles uniquement en ligne.
        </p>
      </DialogContent>
    </Dialog>
  );
}
