import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Pencil, Trash2, BookOpen } from "lucide-react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { SUBJECT_LEVELS, normalizeLevels, subjectLevels, levelCoefficient } from "@/lib/subject-levels";
import { PRIMARY_SUBJECTS, SECONDARY_SUBJECTS, missingSubjects, type SubjectTemplate } from "@/lib/subject-catalog";

export const Route = createFileRoute("/_authenticated/matieres")({
  head: () => ({ meta: [{ title: "Matières — MBGEduGuinée" }] }),
  component: MatieresPage,
});

function MatieresPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);

  const { data: subjects = [], isLoading } = useQuery({
    queryKey: ["subjects"],
    queryFn: async () => (await supabase.from("subjects").select("*").order("name")).data ?? [],
  });

  const unset = (subjects as any[]).filter((s) => subjectLevels(s).length === 0);

  async function addDefaults(template: SubjectTemplate[], levels: string[]) {
    const todo = missingSubjects(template, subjects as any[]);
    if (todo.length === 0) return toast.info("Ces matières existent déjà.");
    const { data: sid } = await supabase.rpc("current_school_id");
    if (!sid) return toast.error("École non identifiée");
    const { error } = await supabase.from("subjects").insert(todo.map((t) => ({ name: t.name, coefficient: t.coefficient, levels, school_id: sid as any })));
    if (error) return toast.error(error.message);
    toast.success(`${todo.length} matière(s) ajoutée(s). Vous pouvez modifier les coefficients.`);
    qc.invalidateQueries({ queryKey: ["subjects"] });
  }

  async function handleDelete(id: string) {
    const { count } = await supabase.from("grades").select("id", { count: "exact", head: true }).eq("subject_id", id);
    if ((count ?? 0) > 0) {
      return toast.error(`Suppression impossible : ${count} note(s) sont enregistrées dans cette matière. Retirez-lui plutôt les niveaux concernés.`);
    }
    if (!confirm("Supprimer cette matière ?")) return;
    const { error } = await supabase.from("subjects").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Matière supprimée");
    qc.invalidateQueries({ queryKey: ["subjects"] });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Matières</h1>
          <p className="text-muted-foreground mt-1">{subjects.length} matière(s) enregistrée(s)</p>
        </div>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
          <DialogTrigger asChild>
            <Button className="gap-2"><Plus className="size-4" /> Nouvelle matière</Button>
          </DialogTrigger>
          <SubjectDialog editing={editing} onClose={() => { setOpen(false); setEditing(null); qc.invalidateQueries({ queryKey: ["subjects"] }); }} />
        </Dialog>
      </div>

      {unset.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <b>{unset.length} matière(s) sans niveau précisé</b> ({unset.slice(0, 4).map((s: any) => s.name).join(", ")}{unset.length > 4 ? "…" : ""}) :
          elles restent proposées à tous les niveaux. Cliquez sur le crayon pour indiquer où chaque matière est enseignée
          (Maternelle, Primaire, Collège, Lycée) : elle n'apparaîtra plus en saisie ni sur les bulletins des autres niveaux.
        </div>
      )}

      <Card>
        <CardContent className="p-4">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nom</TableHead>
                  <TableHead>Niveaux</TableHead>
                  <TableHead className="w-32 text-center">Coefficient</TableHead>
                  <TableHead className="w-40 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && <TableRow><TableCell colSpan={4} className="text-center py-8 text-muted-foreground">Chargement…</TableCell></TableRow>}
                {!isLoading && subjects.length === 0 && (
                  <TableRow><TableCell colSpan={4} className="text-center py-10 text-muted-foreground">
                    <BookOpen className="size-8 mx-auto mb-2 opacity-40" />
                    Aucune matière : sans matière, aucune note ne peut être saisie.
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      <Button size="sm" onClick={() => void addDefaults(PRIMARY_SUBJECTS, ["Maternelle", "Primaire"])}>Ajouter les matières du primaire</Button>
                      <Button size="sm" variant="outline" onClick={() => void addDefaults(SECONDARY_SUBJECTS, ["Collège", "Lycée"])}>Ajouter les matières du collège / lycée</Button>
                    </div>
                  </TableCell></TableRow>
                )}
                {subjects.map((s: any) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell>
                      {subjectLevels(s).length === 0
                        ? <span className="text-xs text-muted-foreground">Non précisé (tous)</span>
                        : <div className="flex flex-wrap gap-1">{subjectLevels(s).map((l) => <Badge key={l} variant="secondary">{l}{levelCoefficient(s, l) !== Number(s.coefficient) ? ` · coef ${levelCoefficient(s, l)}` : ""}</Badge>)}</div>}
                    </TableCell>
                    <TableCell className="text-center">{s.coefficient}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" onClick={() => { setEditing(s); setOpen(true); }}><Pencil className="size-4" /></Button>
                      <Button variant="ghost" size="icon" onClick={() => handleDelete(s.id)}><Trash2 className="size-4 text-destructive" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function SubjectDialog({ editing, onClose }: { editing: any; onClose: () => void }) {
  const [form, setForm] = useState<any>(editing ? { ...editing, levels: subjectLevels(editing), level_coefficients: { ...(editing.level_coefficients ?? {}) } } : { name: "", coefficient: 1, levels: [], level_coefficients: {} });
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name?.trim()) return toast.error("Le nom est requis");
    const coef = Number(form.coefficient);
    if (!Number.isFinite(coef) || coef <= 0) return toast.error("Coefficient invalide");
    setLoading(true);
    const norm = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    const { data: same } = await supabase.from("subjects").select("id, name");
    if ((same ?? []).some((x: any) => x.id !== editing?.id && norm(x.name) === norm(form.name))) {
      setLoading(false);
      return toast.error("Une matière porte déjà ce nom. Modifiez-la plutôt (cochez plusieurs niveaux si elle en couvre plusieurs).");
    }
    const payload: any = { name: form.name.trim(), coefficient: coef, levels: normalizeLevels(form.levels ?? []) };
    const lc: Record<string, number> = {};
    for (const l of payload.levels as string[]) {
      const raw = form.level_coefficients?.[l];
      if (raw === undefined || raw === "" || raw === null) continue;
      const v = Number(raw);
      if (!Number.isFinite(v) || v <= 0) { setLoading(false); return toast.error(`Coefficient invalide pour ${l}`); }
      if (v !== coef) lc[l] = v;
    }
    // N'écrit la colonne que si nécessaire (compatible avant l'exécution de la migration SQL).
    if (Object.keys(lc).length > 0 || Object.keys(editing?.level_coefficients ?? {}).length > 0) payload.level_coefficients = lc;
    let error;
    if (editing) {
      ({ error } = await supabase.from("subjects").update(payload).eq("id", editing.id));
    } else {
      const { data: sid } = await supabase.rpc("current_school_id");
      if (!sid) { setLoading(false); return toast.error("École non identifiée"); }
      ({ error } = await supabase.from("subjects").insert({ ...payload, school_id: sid as any }));
    }
    setLoading(false);
    if (error) return toast.error(error.message);
    toast.success(editing ? "Matière modifiée" : "Matière ajoutée");
    onClose();
  }

  return (
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>{editing ? "Modifier la matière" : "Nouvelle matière"}</DialogTitle></DialogHeader>
      <form onSubmit={submit} className="space-y-3">
        <div><Label>Nom</Label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Mathématiques" /></div>
        <div><Label>Coefficient</Label><Input type="number" step="0.5" min="0.5" required value={form.coefficient} onChange={(e) => setForm({ ...form, coefficient: e.target.value })} /></div>
        <div>
          <Label>Niveaux où cette matière est enseignée</Label>
          <div className="mt-2 space-y-2">
            {SUBJECT_LEVELS.map((l) => {
              const on = (form.levels ?? []).includes(l);
              return (
                <div key={l} className="flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox
                      style={{ borderRadius: 4 }}
                      className="size-5 rounded"
                      checked={on}
                      onCheckedChange={(v) => setForm({ ...form, levels: v ? [...(form.levels ?? []), l] : (form.levels ?? []).filter((x: string) => x !== l) })}
                    />
                    {l}
                  </label>
                  {on && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      coef
                      <Input
                        type="number" step="0.5" min="0.5" className="h-8 w-20"
                        placeholder={String(form.coefficient || 1)}
                        value={form.level_coefficients?.[l] ?? ""}
                        onChange={(e) => setForm({ ...form, level_coefficients: { ...(form.level_coefficients ?? {}), [l]: e.target.value } })}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Plusieurs niveaux possibles (ex. Collège et Lycée). Sans niveau coché, la matière reste proposée à tous. Le coefficient d'un niveau
            est facultatif : vide = coefficient général ci-dessus.
          </p>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={loading}>{editing ? "Enregistrer" : "Ajouter"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
