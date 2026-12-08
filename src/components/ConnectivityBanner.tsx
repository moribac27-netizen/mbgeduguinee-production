import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CloudOff, RefreshCw } from "lucide-react";
import { startConnectivityMonitor, useOnline } from "@/lib/connectivity";
import { bannerState } from "@/lib/connectivity-state";
import { usePendingCount } from "@/lib/sync-status";
import { PendingEntriesDialog } from "@/components/PendingEntriesDialog";

/** Bandeau d'état : « Hors connexion », « En attente de synchronisation (N) », « Synchronisé ». Invisible en fonctionnement normal. */
export function ConnectivityBanner() {
  const online = useOnline();
  const pending = usePendingCount();
  const [justSynced, setJustSynced] = useState(false);
  const [open, setOpen] = useState(false);
  const wasBusy = useRef(false);

  useEffect(() => { startConnectivityMonitor(); }, []);

  useEffect(() => {
    const busy = !online || pending > 0;
    if (wasBusy.current && !busy) {
      setJustSynced(true);
      const t = setTimeout(() => setJustSynced(false), 4000);
      wasBusy.current = false;
      return () => clearTimeout(t);
    }
    wasBusy.current = busy;
  }, [online, pending]);

  const state = bannerState({ online, pending, justSynced });
  if (state.kind === "hidden") return null;

  const tone =
    state.kind === "offline" ? "border-amber-300 bg-amber-50 text-amber-900"
    : state.kind === "pending" ? "border-blue-300 bg-blue-50 text-blue-900"
    : "border-emerald-300 bg-emerald-50 text-emerald-900";
  const Icon = state.kind === "offline" ? CloudOff : state.kind === "pending" ? RefreshCw : CheckCircle2;

  return (
    <div role="status" aria-live="polite" className={`flex items-center gap-2 border-b px-4 py-2 text-sm font-medium lg:px-8 ${tone}`}>
      <Icon className={`size-4 shrink-0 ${state.kind === "pending" ? "animate-spin" : ""}`} />
      <span>{state.label}</span>
      {pending > 0 && (
        <button type="button" onClick={() => setOpen(true)} className="ml-auto rounded-md border border-current px-2 py-0.5 text-xs underline-offset-2 hover:underline">Voir mes saisies</button>
      )}
      <PendingEntriesDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}
