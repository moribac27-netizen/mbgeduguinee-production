import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { isOnline, onConnectivityChange } from "@/lib/connectivity";
import { loadOutbox, processOutbox } from "@/lib/outbox";

/** Envoie automatiquement les saisies hors ligne : au démarrage, au retour du réseau, puis toutes les 60 s tant qu'il en reste. */
export function OutboxManager() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const uid = user?.id;

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    const run = async () => {
      if (!isOnline()) return;
      const r = await processOutbox(uid);
      if (!alive) return;
      if (r.sent || r.conflicts || r.rejected) {
        for (const k of ["entry-grades", "grades", "s-att", "s-att-month"]) void qc.invalidateQueries({ queryKey: [k] });
      }
      if (r.sent) toast.success(`✅ ${r.sent} saisie${r.sent > 1 ? "s" : ""} hors ligne envoyée${r.sent > 1 ? "s" : ""}.`);
      if (r.conflicts) toast.warning(`⚠️ ${r.conflicts} saisie${r.conflicts > 1 ? "s" : ""} en conflit : ouvrez « Mes saisies en attente » pour choisir.`);
      if (r.rejected) toast.error(`${r.rejected} saisie${r.rejected > 1 ? "s" : ""} refusée${r.rejected > 1 ? "s" : ""} : elles sont conservées dans « Mes saisies en attente ».`);
    };
    void loadOutbox(uid).then(run).catch(() => undefined);
    const off = onConnectivityChange((on) => { if (on) void run(); });
    const t = setInterval(() => { void run(); }, 60_000);
    return () => { alive = false; off(); clearInterval(t); };
  }, [uid, qc]);

  return null;
}
