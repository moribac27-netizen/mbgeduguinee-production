import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { getCurrentAcademicYear } from "@/lib/academic-year";
import { ACCEPT_ATTR, STATUS_LABEL, dueLabel, submissionStatus } from "@/lib/elearning";
import { db, openStoredFile, removeStoredFile, ResourceOpenButton, uploadFile } from "./shared";

/**
 * Cours et devoirs vus par l'élève (qui peut rendre ses devoirs) ou par ses parents (lecture seule).
 * `locked` : cotisation de l'élève non réglée → même protection que les notes.
 */
export function FamilyElearning({ studentId, classId, canSubmit, locked = false }: { studentId: string; classId: string | null; canSubmit: boolean; locked?: boolean }) {
  const ay = getCurrentAcademicYear();
  const qc = useQueryClient();
  const enabled = !!classId && !locked;
  const res = useQuery({
    queryKey: ["el-family-resources", classId, ay], enabled,
    queryFn: async () => {
      const { data, error } = await db.from("elearning_resources").select("*, subjects(name)").eq("class_id", classId).eq("academic_year", ay).eq("published", true).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const asg = useQuery({
    queryKey: ["el-family-assignments", classId, ay], enabled,
    queryFn: async () => {
      const { data, error } = await db.from("elearning_assignments").select("*, subjects(name)").eq("class_id", classId).eq("academic_year", ay).eq("published", true).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const subs = useQuery({
    queryKey: ["el-family-submissions", studentId], enabled,
    queryFn: async () => {
      const { data, error } = await db.from("elearning_submissions").select("*").eq("student_id", studentId);
      if (error) throw error;
      return new Map<string, any>((data ?? []).map((s: any) => [s.assignment_id, s]));
    },
  });
  const [submitFor, setSubmitFor] = useState<any | null>(null);

  if (locked) return <Card><CardContent className="py-8 text-center text-muted-foreground"><Lock className="size-5 mx-auto mb-2" />Les cours en ligne sont disponibles après le règlement de la cotisation annuelle.</CardContent></Card>;
  if (!classId) return <Card><CardContent className="py-8 text-center text-muted-foreground">Cet élève n'est pas encore affecté à une classe.</CardContent></Card>;
  if (res.isError || asg.isError) return <Card><CardContent className="py-8 text-center text-destructive">Impossible de charger les cours. Réessayez plus tard.</CardContent></Card>;

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h3 className="font-semibold">Devoirs à rendre</h3>
        {asg.isLoading ? <p className="text-muted-foreground">Chargement…</p> : (asg.data ?? []).length === 0 ? <p className="text-muted-foreground text-sm">Aucun devoir pour le moment.</p> :
          (asg.data ?? []).map((a: any) => {
            const sub = subs.data?.get(a.id);
            const st = submissionStatus(sub, a.due_at);
            return (
              <Card key={a.id}><CardContent className="py-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{a.title}</div>
                    <div className="text-xs text-muted-foreground flex flex-wrap gap-2 mt-1">
                      {a.subjects?.name && <Badge variant="outline">{a.subjects.name}</Badge>}
                      <span>{dueLabel(a.due_at)}</span><span>· sur {Number(a.max_score)}</span>
                    </div>
                  </div>
                  <Badge variant={st === "non_rendu" ? "outline" : st === "rendu_en_retard" ? "destructive" : "secondary"}>{STATUS_LABEL[st]}</Badge>
                </div>
                {a.instructions && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{a.instructions}</p>}
                {a.storage_path && <Button size="sm" variant="outline" onClick={() => openStoredFile(a.storage_path)}>{a.file_name ?? "Fichier joint"}</Button>}
                {sub?.score !== null && sub?.score !== undefined && (
                  <div className="text-sm rounded bg-muted/40 p-2"><b>Note : {Number(sub.score)} / {Number(a.max_score)}</b>{sub.feedback && <> — {sub.feedback}</>}</div>
                )}
                {canSubmit && st !== "corrige" && <Button size="sm" onClick={() => setSubmitFor(a)}>{sub ? "Modifier mon rendu" : "Rendre mon devoir"}</Button>}
              </CardContent></Card>
            );
          })}
      </section>
      <section className="space-y-2">
        <h3 className="font-semibold">Supports de cours</h3>
        {res.isLoading ? <p className="text-muted-foreground">Chargement…</p> : (res.data ?? []).length === 0 ? <p className="text-muted-foreground text-sm">Aucun support pour le moment.</p> :
          (res.data ?? []).map((r: any) => (
            <Card key={r.id}><CardContent className="py-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium">{r.title}</div>
                  <div className="text-xs text-muted-foreground flex gap-2 mt-1">{r.subjects?.name && <Badge variant="outline">{r.subjects.name}</Badge>}<span>{new Date(r.created_at).toLocaleDateString("fr-FR")}</span></div>
                </div>
                <ResourceOpenButton r={r} />
              </div>
              {r.description && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{r.description}</p>}
            </CardContent></Card>
          ))}
      </section>
      {submitFor && <SubmitDialog assignment={submitFor} studentId={studentId} classId={classId} existing={subs.data?.get(submitFor.id)}
        onClose={() => setSubmitFor(null)} onDone={() => { setSubmitFor(null); qc.invalidateQueries({ queryKey: ["el-family-submissions", studentId] }); }} />}
    </div>
  );
}

function SubmitDialog({ assignment, studentId, classId, existing, onClose, onDone }: { assignment: any; studentId: string; classId: string; existing?: any; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState(existing?.answer_text ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() && !file && !existing?.storage_path) return toast.error("Écrivez votre réponse ou joignez un fichier.");
    setBusy(true);
    let up: any = null;
    try {
      if (file) up = await uploadFile(file, classId);
      const payload = { answer_text: text.trim() || null, ...(up ?? {}) };
      const { error } = existing
        ? await db.from("elearning_submissions").update(payload).eq("id", existing.id)
        : await db.from("elearning_submissions").insert({ assignment_id: assignment.id, student_id: studentId, ...payload });
      if (error) { await removeStoredFile(up?.storage_path); throw error; }
      if (up && existing?.storage_path) await removeStoredFile(existing.storage_path);
      toast.success("Devoir envoyé.");
      onDone();
    } catch (err: any) { toast.error(err?.message ?? "Échec de l'envoi"); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{assignment.title}</DialogTitle><DialogDescription>{dueLabel(assignment.due_at)}. Vous pouvez modifier votre rendu tant qu'il n'est pas corrigé.</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div><Label>Votre réponse</Label><Textarea rows={6} maxLength={20000} value={text} onChange={(e) => setText(e.target.value)} /></div>
          <div><Label>Fichier (facultatif, 10 Mo max)</Label><Input type="file" accept={ACCEPT_ATTR} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            {existing?.file_name && !file && <p className="text-xs text-muted-foreground mt-1">Fichier actuel : {existing.file_name}</p>}</div>
          <DialogFooter><Button type="submit" disabled={busy}>{busy && <Loader2 className="size-4 mr-1 animate-spin" />}Envoyer</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
