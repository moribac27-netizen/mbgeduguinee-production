import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Gift, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { logActivity } from "@/lib/audit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { FREE_STATE_LABEL, formatFreeUntil, freeAccessState, type FreeAccessRow } from "@/lib/free-access";

type SchoolLite = { id: string; name: string; status: string | null };
const KEY = ["free-access-overview"];

/** Super Admin : accorder ou retirer l'utilisation gratuite à certains établissements (aucun forfait ni cotisation à payer). */
export function FreeAccessAdmin() {
  const qc = useQueryClient();
  const schools = useQuery({
    queryKey: ["free-access-schools"],
    queryFn: async (): Promise<SchoolLite[]> => {
      const { data, error } = await supabase.from("schools").select("id, name, status").order("name");
      if (error) throw error;
      return (data ?? []) as SchoolLite[];
    },
  });
  const overview = useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<FreeAccessRow[]> => {
      const { data, error } = await (supabase as any).rpc("free_access_overview");
      if (error) throw error;
      return (data ?? []) as FreeAccessRow[];
    },
  });
  const byId = useMemo(() => new Map((overview.data ?? []).map((r) => [r.school_id, r])), [overview.data]);
  const [target, setTarget] = useState<SchoolLite | null>(null);
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");

  function openGrant(s: SchoolLite) {
    const cur = byId.get(s.id);
    setTarget(s);
    setReason(cur?.active ? cur.reason : "");
    setUntil(cur?.until ?? "");
  }

  async function save(enabled: boolean, school: SchoolLite, why: string, end: string) {
    setBusy(true);
    const { error } = await (supabase as any).rpc("set_school_free_access", {
      _school_id: school.id, _enabled: enabled, _reason: why || null, _until: end || null,
    });
    setBusy(false);
    if (error) { toast.error(error.message || "Opération impossible."); return false; }
    void logActivity({ action: enabled ? "create" : "update", entity_type: "free_access", entity_id: school.id, entity_label: `${enabled ? "Accès gratuit accordé" : "Accès gratuit retiré"} — ${school.name}`, metadata: { reason: why, until: end || null } });
    toast.success(enabled ? `Accès gratuit accordé à ${school.name}.` : `Accès gratuit retiré pour ${school.name}.`);
    await qc.invalidateQueries({ queryKey: KEY });
    return true;
  }

  const list = (schools.data ?? []).filter((s) => !filter || s.name.toLowerCase().includes(filter.toLowerCase()));
  const loading = schools.isLoading || overview.isLoading;
  const failed = schools.error || overview.error;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Gift className="size-5 text-primary" /> Accès gratuit</CardTitle>
        <CardDescription>
          Un établissement en accès gratuit n'a ni forfait ni cotisation à payer, n'est jamais suspendu pour impayé et n'a pas de plafond d'élèves.
          Votre suspension manuelle d'une école reste appliquée. Quand la gratuité se termine, les règles normales de l'école reprennent.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Input placeholder="Rechercher un établissement…" value={filter} onChange={(e) => setFilter(e.target.value)} className="max-w-sm" />
        {failed && <p className="text-sm text-red-600">Impossible de charger la liste. Vérifiez que la base est à jour, puis réessayez.</p>}
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Chargement…</div>
        ) : (
          <Table>
            <TableHeader><TableRow><TableHead>Établissement</TableHead><TableHead>État</TableHead><TableHead>Motif</TableHead><TableHead>Jusqu'au</TableHead><TableHead className="text-right">Action</TableHead></TableRow></TableHeader>
            <TableBody>
              {list.map((s) => {
                const r = byId.get(s.id);
                const st = r ? freeAccessState(r) : null;
                return (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell>{st ? <Badge variant={st === "active" ? "default" : "secondary"}>{FREE_STATE_LABEL[st]}</Badge> : <span className="text-xs text-muted-foreground">Payant</span>}</TableCell>
                    <TableCell className="max-w-[260px] truncate text-sm text-muted-foreground" title={r?.reason}>{r?.active ? r.reason : "—"}</TableCell>
                    <TableCell className="text-sm">{r?.active ? formatFreeUntil(r.until) ?? "Sans date de fin" : "—"}</TableCell>
                    <TableCell className="space-x-2 text-right">
                      <Button size="sm" variant={st === "active" ? "outline" : "default"} onClick={() => openGrant(s)}>{st === "active" ? "Modifier" : "Accorder"}</Button>
                      {r?.active && <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(`Retirer l'accès gratuit de « ${s.name} » ? Les règles normales de l'école s'appliqueront de nouveau.`)) void save(false, s, "", ""); }}>Retirer</Button>}
                    </TableCell>
                  </TableRow>
                );
              })}
              {!list.length && <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground">Aucun établissement.</TableCell></TableRow>}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <Dialog open={!!target} onOpenChange={(o) => { if (!o) setTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Accès gratuit — {target?.name}</DialogTitle>
            <DialogDescription>L'établissement utilisera toute la plateforme sans rien payer. Le motif est conservé dans l'historique.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="fa-reason">Motif (obligatoire)</Label><Textarea id="fa-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. : école partenaire, projet pilote, convention…" /></div>
            <div><Label htmlFor="fa-until">Date de fin (facultative)</Label><Input id="fa-until" type="date" value={until} onChange={(e) => setUntil(e.target.value)} /><p className="mt-1 text-xs text-muted-foreground">Laissez vide pour une gratuité sans date de fin ; vous pourrez la retirer à tout moment.</p></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)}>Annuler</Button>
            <Button disabled={busy || !reason.trim()} onClick={async () => { if (target && (await save(true, target, reason.trim(), until))) setTarget(null); }}>{busy ? "Enregistrement…" : "Accorder la gratuité"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
