import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Plus, Trash2, Eye, EyeOff, ClipboardList, BookOpen, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useScopedSubjects } from "@/hooks/useOptions";
import { getCurrentAcademicYear } from "@/lib/academic-year";
import { ACCEPT_ATTR, STATUS_LABEL, dueLabel, parseScore, submissionStatus } from "@/lib/elearning";
import { db, openStoredFile, removeStoredFile, ResourceOpenButton, uploadFile } from "./shared";

const KIND_LABEL: Record<string, string> = { file: "Fichier", link: "Lien", text: "Texte" };

export function StaffElearning({ classId }: { classId: string }) {
  const ay = getCurrentAcademicYear();
  const subjects = useScopedSubjects(classId);
  const subjName = (id: string | null) => (subjects as any[]).find((s) => s.id === id)?.name ?? null;
  return (
    <Tabs defaultValue="supports">
      <TabsList>
        <TabsTrigger value="supports"><BookOpen className="size-4 mr-1" />Supports de cours</TabsTrigger>
        <TabsTrigger value="devoirs"><ClipboardList className="size-4 mr-1" />Devoirs</TabsTrigger>
      </TabsList>
      <TabsContent value="supports"><Resources classId={classId} ay={ay} subjects={subjects as any[]} subjName={subjName} /></TabsContent>
      <TabsContent value="devoirs"><Assignments classId={classId} ay={ay} subjects={subjects as any[]} subjName={subjName} /></TabsContent>
    </Tabs>
  );
}

function SubjectSelect({ value, onChange, subjects }: { value: string; onChange: (v: string) => void; subjects: any[] }) {
  return (
    <Select value={value || "none"} onValueChange={(v) => onChange(v === "none" ? "" : v)}>
      <SelectTrigger><SelectValue placeholder="Matière" /></SelectTrigger>
      <SelectContent>
        <SelectItem value="none">Toutes matières</SelectItem>
        {subjects.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/* ----------------------------- Supports ----------------------------- */
function Resources({ classId, ay, subjects, subjName }: { classId: string; ay: string; subjects: any[]; subjName: (id: string | null) => string | null }) {
  const qc = useQueryClient();
  const key = ["el-resources", classId, ay];
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await db.from("elearning_resources").select("*").eq("class_id", classId).eq("academic_year", ay).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const empty = { title: "", description: "", kind: "file", url: "", subject_id: "", published: true };
  const [f, setF] = useState(empty);
  const [file, setFile] = useState<File | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (f.kind === "file" && !file) return toast.error("Choisissez un fichier.");
    if (f.kind === "link" && !/^https?:\/\//i.test(f.url.trim())) return toast.error("Le lien doit commencer par http:// ou https://");
    if (f.kind === "text" && !f.description.trim()) return toast.error("Écrivez le contenu du cours.");
    setBusy(true);
    let up: any = null;
    try {
      if (f.kind === "file" && file) up = await uploadFile(file, classId);
      const { error } = await db.from("elearning_resources").insert({
        class_id: classId, subject_id: f.subject_id || null, title: f.title.trim(), description: f.description.trim() || null,
        kind: f.kind, url: f.kind === "link" ? f.url.trim() : null, published: f.published, academic_year: ay, ...(up ?? {}),
      });
      if (error) { await removeStoredFile(up?.storage_path); throw error; }
      toast.success("Support ajouté.");
      setOpen(false); setF(empty); setFile(null);
      qc.invalidateQueries({ queryKey: key });
    } catch (err: any) { toast.error(err?.message ?? "Échec de l'enregistrement"); }
    finally { setBusy(false); }
  }
  async function togglePublish(r: any) {
    const { error } = await db.from("elearning_resources").update({ published: !r.published }).eq("id", r.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: key });
  }
  async function remove(r: any) {
    if (!confirm(`Supprimer « ${r.title} » ?`)) return;
    const { error } = await db.from("elearning_resources").delete().eq("id", r.id);
    if (error) return toast.error(error.message);
    await removeStoredFile(r.storage_path);
    qc.invalidateQueries({ queryKey: key });
  }

  return (
    <div className="space-y-3 mt-3">
      <div className="flex justify-end"><Button className="gap-2" onClick={() => setOpen(true)}><Plus className="size-4" />Ajouter un support</Button></div>
      {isLoading ? <p className="text-muted-foreground">Chargement…</p>
        : isError ? <p className="text-destructive">Impossible de charger les supports.</p>
        : rows.length === 0 ? <Card><CardContent className="py-8 text-center text-muted-foreground">Aucun support pour cette classe. Ajoutez un cours, un lien ou un document.</CardContent></Card>
        : rows.map((r: any) => (
          <Card key={r.id}><CardContent className="py-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-medium">{r.title}</div>
                <div className="text-xs text-muted-foreground flex flex-wrap gap-2 mt-1">
                  <Badge variant="secondary">{KIND_LABEL[r.kind]}</Badge>
                  {subjName(r.subject_id) && <Badge variant="outline">{subjName(r.subject_id)}</Badge>}
                  <span>{new Date(r.created_at).toLocaleDateString("fr-FR")}</span>
                  {!r.published && <Badge variant="destructive">Brouillon (caché aux élèves)</Badge>}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <ResourceOpenButton r={r} />
                <Button size="icon" variant="ghost" title={r.published ? "Masquer aux élèves" : "Publier"} onClick={() => togglePublish(r)}>{r.published ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</Button>
                <Button size="icon" variant="ghost" title="Supprimer" onClick={() => remove(r)}><Trash2 className="size-4 text-destructive" /></Button>
              </div>
            </div>
            {r.description && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{r.description}</p>}
          </CardContent></Card>
        ))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nouveau support de cours</DialogTitle><DialogDescription>Visible par les élèves de la classe et leurs parents une fois publié.</DialogDescription></DialogHeader>
          <form onSubmit={save} className="space-y-3">
            <div><Label>Titre</Label><Input required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Matière</Label><SubjectSelect value={f.subject_id} onChange={(v) => setF({ ...f, subject_id: v })} subjects={subjects} /></div>
              <div><Label>Type</Label>
                <Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="file">Fichier (10 Mo max)</SelectItem><SelectItem value="link">Lien (YouTube, Drive…)</SelectItem><SelectItem value="text">Texte</SelectItem></SelectContent>
                </Select>
              </div>
            </div>
            {f.kind === "file" && <div><Label>Fichier</Label><Input type="file" accept={ACCEPT_ATTR} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /><p className="text-xs text-muted-foreground mt-1">PDF, image, Word, PowerPoint, Excel ou texte — 10 Mo maximum.</p></div>}
            {f.kind === "link" && <div><Label>Adresse du lien</Label><Input type="url" placeholder="https://" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></div>}
            <div><Label>{f.kind === "text" ? "Contenu du cours" : "Description (facultatif)"}</Label><Textarea rows={f.kind === "text" ? 8 : 3} maxLength={5000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />Publier tout de suite</label>
            <DialogFooter><Button type="submit" disabled={busy}>{busy && <Loader2 className="size-4 mr-1 animate-spin" />}Enregistrer</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------ Devoirs ------------------------------ */
function Assignments({ classId, ay, subjects, subjName }: { classId: string; ay: string; subjects: any[]; subjName: (id: string | null) => string | null }) {
  const qc = useQueryClient();
  const key = ["el-assignments", classId, ay];
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await db.from("elearning_assignments").select("*").eq("class_id", classId).eq("academic_year", ay).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: counts = {} } = useQuery({
    queryKey: ["el-sub-counts", classId, ay],
    queryFn: async () => {
      const { data, error } = await db.from("elearning_submissions").select("assignment_id").eq("class_id", classId);
      if (error) throw error;
      const c: Record<string, number> = {};
      (data ?? []).forEach((s: any) => { c[s.assignment_id] = (c[s.assignment_id] ?? 0) + 1; });
      return c;
    },
  });
  const { data: nStudents = 0 } = useQuery({
    queryKey: ["el-class-size", classId],
    queryFn: async () => (await db.from("students").select("id", { count: "exact", head: true }).eq("class_id", classId)).count ?? 0,
  });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const empty = { title: "", instructions: "", due_at: "", max_score: "20", subject_id: "", published: true };
  const [f, setF] = useState(empty);
  const [grading, setGrading] = useState<any | null>(null);
  const [attach, setAttach] = useState<File | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const max = Number(f.max_score.replace(",", "."));
    if (!Number.isFinite(max) || max <= 0) return toast.error("Barème invalide.");
    setBusy(true);
    let up: any = null;
    try {
      if (attach) up = await uploadFile(attach, classId);
    } catch (err: any) { setBusy(false); return toast.error(err?.message ?? "Échec de l'envoi du fichier"); }
    const { error } = await db.from("elearning_assignments").insert({
      class_id: classId, subject_id: f.subject_id || null, title: f.title.trim(), instructions: f.instructions.trim() || null,
      due_at: f.due_at ? new Date(f.due_at).toISOString() : null, max_score: max, published: f.published, academic_year: ay, ...(up ?? {}),
    });
    setBusy(false);
    if (error) { await removeStoredFile(up?.storage_path); return toast.error(error.message); }
    toast.success("Devoir créé.");
    setOpen(false); setF(empty); setAttach(null);
    qc.invalidateQueries({ queryKey: key });
  }
  async function remove(a: any) {
    if (!confirm(`Supprimer le devoir « ${a.title} » et tous les rendus des élèves ?`)) return;
    const { data: subs } = await db.from("elearning_submissions").select("storage_path").eq("assignment_id", a.id);
    const { error } = await db.from("elearning_assignments").delete().eq("id", a.id);
    if (error) return toast.error(error.message);
    await Promise.all([a.storage_path, ...(subs ?? []).map((s: any) => s.storage_path)].map((p) => removeStoredFile(p)));
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["el-sub-counts", classId, ay] });
  }
  async function togglePublish(a: any) {
    const { error } = await db.from("elearning_assignments").update({ published: !a.published }).eq("id", a.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: key });
  }

  return (
    <div className="space-y-3 mt-3">
      <div className="flex justify-end"><Button className="gap-2" onClick={() => setOpen(true)}><Plus className="size-4" />Nouveau devoir</Button></div>
      {isLoading ? <p className="text-muted-foreground">Chargement…</p>
        : isError ? <p className="text-destructive">Impossible de charger les devoirs.</p>
        : rows.length === 0 ? <Card><CardContent className="py-8 text-center text-muted-foreground">Aucun devoir pour cette classe.</CardContent></Card>
        : rows.map((a: any) => (
          <Card key={a.id}><CardContent className="py-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-medium">{a.title}</div>
                <div className="text-xs text-muted-foreground flex flex-wrap gap-2 mt-1">
                  {subjName(a.subject_id) && <Badge variant="outline">{subjName(a.subject_id)}</Badge>}
                  <span>{dueLabel(a.due_at)}</span><span>· sur {Number(a.max_score)}</span>
                  <Badge variant="secondary">{counts[a.id] ?? 0} / {nStudents} rendus</Badge>
                  {!a.published && <Badge variant="destructive">Brouillon (caché aux élèves)</Badge>}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="outline" onClick={() => setGrading(a)}>Voir les rendus</Button>
                <Button size="icon" variant="ghost" title={a.published ? "Masquer aux élèves" : "Publier"} onClick={() => togglePublish(a)}>{a.published ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</Button>
                <Button size="icon" variant="ghost" title="Supprimer" onClick={() => remove(a)}><Trash2 className="size-4 text-destructive" /></Button>
              </div>
            </div>
            {a.instructions && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{a.instructions}</p>}
            {a.storage_path && <Button size="sm" variant="outline" onClick={() => openStoredFile(a.storage_path)}>{a.file_name ?? "Fichier joint"}</Button>}
          </CardContent></Card>
        ))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nouveau devoir</DialogTitle><DialogDescription>Les élèves le rendent en ligne ; vous le corrigez et le notez ici. Cette note n'entre pas dans le bulletin.</DialogDescription></DialogHeader>
          <form onSubmit={save} className="space-y-3">
            <div><Label>Titre</Label><Input required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
            <div><Label>Consignes</Label><Textarea rows={5} maxLength={10000} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Matière</Label><SubjectSelect value={f.subject_id} onChange={(v) => setF({ ...f, subject_id: v })} subjects={subjects} /></div>
              <div><Label>Barème (sur)</Label><Input inputMode="decimal" value={f.max_score} onChange={(e) => setF({ ...f, max_score: e.target.value })} /></div>
            </div>
            <div><Label>Fichier joint (facultatif, 10 Mo max)</Label><Input type="file" accept={ACCEPT_ATTR} onChange={(e) => setAttach(e.target.files?.[0] ?? null)} /></div>
            <div><Label>Date limite (facultatif)</Label><Input type="datetime-local" value={f.due_at} onChange={(e) => setF({ ...f, due_at: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />Publier tout de suite</label>
            <DialogFooter><Button type="submit" disabled={busy}>{busy && <Loader2 className="size-4 mr-1 animate-spin" />}Créer</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {grading && <GradingDialog assignment={grading} classId={classId} onClose={() => { setGrading(null); qc.invalidateQueries({ queryKey: ["el-sub-counts", classId, ay] }); }} />}
    </div>
  );
}

function GradingDialog({ assignment, classId, onClose }: { assignment: any; classId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const key = ["el-submissions", assignment.id];
  const { data, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [stu, sub] = await Promise.all([
        db.from("students").select("id, full_name, matricule").eq("class_id", classId).order("full_name"),
        db.from("elearning_submissions").select("*").eq("assignment_id", assignment.id),
      ]);
      if (stu.error) throw stu.error;
      if (sub.error) throw sub.error;
      return { students: stu.data ?? [], subs: new Map<string, any>((sub.data ?? []).map((s: any) => [s.student_id, s])) };
    },
  });
  const [edit, setEdit] = useState<Record<string, { score: string; feedback: string }>>({});
  const max = Number(assignment.max_score);

  async function saveGrade(sub: any) {
    const e = edit[sub.id] ?? { score: sub.score ?? "", feedback: sub.feedback ?? "" };
    const p = parseScore(String(e.score), max);
    if (!p.ok) return toast.error(p.error);
    const { error } = await db.from("elearning_submissions").update({ score: p.value, feedback: String(e.feedback).trim() || null }).eq("id", sub.id);
    if (error) return toast.error(error.message);
    toast.success("Correction enregistrée.");
    qc.invalidateQueries({ queryKey: key });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Rendus — {assignment.title}</DialogTitle><DialogDescription>{dueLabel(assignment.due_at)} · barème sur {max}</DialogDescription></DialogHeader>
        {isLoading ? <p>Chargement…</p> : isError || !data ? <p className="text-destructive">Impossible de charger les rendus.</p> : (
          <div className="space-y-3">
            {data.students.length === 0 && <p className="text-muted-foreground">Aucun élève dans cette classe.</p>}
            {data.students.map((s: any) => {
              const sub = data.subs.get(s.id);
              const st = submissionStatus(sub, assignment.due_at);
              const e = sub ? (edit[sub.id] ?? { score: sub.score ?? "", feedback: sub.feedback ?? "" }) : null;
              return (
                <div key={s.id} className="border rounded-lg p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><span className="font-medium">{s.full_name}</span> <span className="text-xs text-muted-foreground">{s.matricule}</span></div>
                    <Badge variant={st === "non_rendu" ? "outline" : st === "rendu_en_retard" ? "destructive" : "secondary"}>{STATUS_LABEL[st]}</Badge>
                  </div>
                  {sub && e && (
                    <>
                      {sub.answer_text && <p className="text-sm whitespace-pre-wrap bg-muted/40 rounded p-2">{sub.answer_text}</p>}
                      {sub.storage_path && <Button size="sm" variant="outline" onClick={() => openStoredFile(sub.storage_path)}>{sub.file_name ?? "Ouvrir le fichier"}</Button>}
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="w-28"><Label className="text-xs">Note /{max}</Label><Input inputMode="decimal" value={String(e.score)} onChange={(ev) => setEdit({ ...edit, [sub.id]: { ...e, score: ev.target.value } })} /></div>
                        <div className="flex-1 min-w-48"><Label className="text-xs">Commentaire</Label><Input maxLength={5000} value={e.feedback} onChange={(ev) => setEdit({ ...edit, [sub.id]: { ...e, feedback: ev.target.value } })} /></div>
                        <Button size="sm" onClick={() => saveGrade(sub)}>Enregistrer</Button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
