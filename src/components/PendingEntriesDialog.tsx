import { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Ban, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { discardItem, processOutbox, resolveConflict, useOutbox } from "@/lib/outbox";
import type { OutboxItem } from "@/lib/outbox-logic";
import { useQueryClient } from "@tanstack/react-query";

function describe(it: OutboxItem): string {
  if (it.kind === "student_attendance") return `${it.label} — ${it.payload.status}`;
  return `${it.label} — ${it.payload.score}`;
}

/** « Mes saisies en attente » : tout ce qui n'est pas encore enregistré sur le serveur, avec les conflits à régler. */
export function PendingEntriesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { user } = useAuth();
  const items = useOutbox(user?.id);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const uid = user?.id;
  const refresh = () => { for (const k of ["entry-grades", "grades", "s-att", "s-att-month"]) void qc.invalidateQueries({ queryKey: [k] }); };

  async function retry() {
    if (!uid) return;
    setBusy(true);
    const r = await processOutbox(uid);
    setBusy(false);
    refresh();
    toast[r.interrupted ? "warning" : "success"](r.interrupted ? "Connexion perdue : les saisies restantes sont conservées." : `${r.sent} saisie(s) envoyée(s).`);
  }
  async function resolve(id: string, keep: "mine" | "server") {
    if (!uid) return;
    setBusy(true);
    const r = await resolveConflict(uid, id, keep);
    setBusy(false);
    refresh();
    if (!r.ok) toast.error(r.message ?? "Impossible de régler ce conflit.");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Mes saisies en attente</DialogTitle>
          <DialogDescription>Saisies faites sur cet appareil et pas encore enregistrées sur le serveur. Elles ne sont jamais supprimées sans votre accord.</DialogDescription>
        </DialogHeader>
        {items.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Tout est enregistré. Aucune saisie en attente.</p>}
        <ul className="space-y-3">
          {items.map((it) => (
            <li key={it.id} className="rounded-lg border p-3 text-sm">
              <div className="flex items-start gap-2">
                {it.status === "pending" && <Clock className="mt-0.5 size-4 shrink-0 text-blue-600" />}
                {it.status === "conflict" && <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                {it.status === "rejected" && <Ban className="mt-0.5 size-4 shrink-0 text-red-600" />}
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{describe(it)}</div>
                  <div className="text-xs text-muted-foreground">
                    {it.status === "pending" ? "En attente d'envoi (dès que le réseau est disponible)." : it.message}
                  </div>
                  {it.status === "conflict" && it.serverValue && (
                    <div className="mt-1 text-xs">Votre valeur : <b>{"payload" in it && "score" in it.payload ? it.payload.score : "—"}</b> · valeur actuelle : <b>{it.serverValue.score}</b></div>
                  )}
                </div>
              </div>
              {it.status === "conflict" && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" disabled={busy} onClick={() => resolve(it.id, "mine")}>Garder ma valeur</Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => resolve(it.id, "server")}>Garder la valeur actuelle</Button>
                </div>
              )}
              {it.status === "rejected" && (
                <div className="mt-2">
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (uid && window.confirm("Abandonner cette saisie ? Elle sera définitivement supprimée de cet appareil.")) void discardItem(uid, it.id); }}>Abandonner cette saisie</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {items.some((i) => i.status === "pending") && (
          <Button className="mt-2" disabled={busy} onClick={retry}>Envoyer maintenant</Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
