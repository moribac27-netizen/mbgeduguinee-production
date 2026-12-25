import { createFileRoute } from "@tanstack/react-router";
import { useSelectedPeriod, useEvalWeights } from "@/hooks/usePeriods";
import { computeRanking } from "@/lib/rankings";
import { fetchAll } from "@/lib/fetch-all";
import { PeriodReminder } from "@/components/PeriodReminder";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Plus, Award, Lock, Trash2 } from "lucide-react";
import { levelCoefficient } from "@/lib/subject-levels";
import { DeleteGradeDialog } from "@/components/notes/DeleteGradeDialog";
import { useRoles } from "@/hooks/useAuth";
import { useSuperAdmin } from "@/hooks/useSuperAdmin";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SmartEntry } from "@/components/notes/SmartEntry";
import { toast } from "sonner";
import { maxScoreForLevel } from "@/lib/grading";
import { useScopedClassOptions, useScopedSubjects } from "@/hooks/useOptions";
import { useMaternelleGrading } from "@/hooks/useGradingMode";
import { classAllowsNumericGrades } from "@/lib/grading-mode";
import { usePerStudentPlan, usePaidStudentIds } from "@/hooks/usePerStudentPlan";
import { getCurrentAcademicYear } from "@/lib/academic-year";

export const Route = createFileRoute("/_authenticated/notes")({
  head: () => ({ meta: [{ title: "Notes — MBGEduGuinée" }] }),
  component: NotesPage,
});

/**
 * Page Notes : la vue actuelle (tableau, classement, « Saisir une note ») est
 * conservée telle quelle dans l'onglet « Tableau & classement ». La saisie
 * intelligente s'ajoute à côté ; aucune des deux ne remplace l'autre, et
 * toutes deux lisent/écrivent la même table `grades` (donc les mêmes bulletins).
 */
function NotesPage() {
  const [view, setView] = useState<"smart" | "classic">("smart");
  return (
    <div className="space-y-4">
      <PeriodReminder />
      <Tabs value={view} onValueChange={(v) => setView(v as "smart" | "classic")}>
        <TabsList>
          <TabsTrigger value="smart">Saisie intelligente</TabsTrigger>
          <TabsTrigger value="classic">Tableau &amp; classement</TabsTrigger>
        </TabsList>
      </Tabs>
      {view === "smart" ? (
        <>
          <div>
            <h1 className="font-display text-3xl font-bold">Saisie des notes</h1>
            <p className="text-muted-foreground mt-1">Préparer → Saisir → Contrôler → Corriger. Les bulletins utilisent exactement les mêmes notes.</p>
          </div>
          <SmartEntry />
        </>
      ) : (
        <ClassicNotesView />
      )}
    </div>
  );
}

function ClassicNotesView() {
  const qc = useQueryClient();
  const [classId, setClassId] = useState<string>("");
  const { period, setPeriod, list: entryList } = useSelectedPeriod("entry");
  const [open, setOpen] = useState(false);
  const [toDelete, setToDelete] = useState<{ studentName: string; subject: any; grades: any[] } | null>(null);
  const { roles } = useRoles();
  const { isSuperAdmin } = useSuperAdmin();
  const canDelete = isSuperAdmin || roles.some((r) => ["admin", "directeur", "directeur_etudes", "proviseur"].includes(r));

  const { classes: allClasses } = useScopedClassOptions();
  const gradingMode = useMaternelleGrading();
  const classes = useMemo(() => allClasses.filter((c: any) => classAllowsNumericGrades(c.level, gradingMode)), [allClasses, gradingMode]);
  const { info: planInfo } = usePerStudentPlan();
  const { isUnlocked } = usePaidStudentIds(planInfo.schoolId, planInfo.academicYear, planInfo.isPerStudent);

  const subjects = useScopedSubjects(classId);

  const { data: students = [] } = useQuery({
    queryKey: ["students-class", classId],
    enabled: !!classId,
    queryFn: async () => (await supabase.from("students").select("id, full_name, matricule").eq("class_id", classId).order("full_name")).data ?? [],
  });
  const studentIds = students.map((s: any) => s.id);
  const { data: grades = [] } = useQuery({
    queryKey: ["grades", classId, period, studentIds.length],
    enabled: studentIds.length > 0,
    queryFn: () => fetchAll((from, to) => supabase.from("grades").select("*").in("student_id", studentIds).eq("period", period).eq("academic_year", getCurrentAcademicYear()).order("id").range(from, to)),
  });

  const cls = classes.find((c: any) => c.id === classId);
  const maxScore = maxScoreForLevel(cls?.level);

  function isLocked(studentId: string) {
    return planInfo.isPerStudent && !isUnlocked(studentId);
  }

  const weights = useEvalWeights();
  const rows = useMemo(() => {
    const unlocked = students.filter((s: any) => !(planInfo.isPerStudent && !isUnlocked(s.id)));
    // Même calcul que les bulletins (moyenne pondérée par type d'évaluation puis par coefficient).
    const ranked = new Map(computeRanking(unlocked, grades, subjects, maxScore, weights, () => cls?.level).map((r) => [r.student.id, { avg: r.avg, rank: r.rank }] as const));
    return students.map((s: any) => {
      const locked = planInfo.isPerStudent && !isUnlocked(s.id);
      const sg = locked ? [] : grades.filter((g: any) => g.student_id === s.id);
      const info = locked ? undefined : ranked.get(s.id);
      const avg = info?.avg ?? null;
      return { student: s, grades: sg, avg, rank: info?.rank ?? null, locked };
    }).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
  }, [students, grades, subjects, maxScore, weights, planInfo.isPerStudent, isUnlocked, cls?.level]);

  const selectableStudents = students.filter((s: any) => !isLocked(s.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Notes & bulletins</h1>
          <p className="text-muted-foreground mt-1">Saisie des notes, calcul des moyennes et classement.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button className="gap-2" disabled={!classId}><Plus className="size-4" />Saisir une note</Button></DialogTrigger>
          <GradeDialog students={selectableStudents} subjects={subjects} period={period} maxScore={maxScore} onClose={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["grades"] }); qc.invalidateQueries({ queryKey: ["bd-grades"] }); }} />
        </Dialog>
      </div>

      <Card>
        <CardContent className="p-4 flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-48">
            <Label>Classe</Label>
            <Select value={classId} onValueChange={setClassId}>
              <SelectTrigger><SelectValue placeholder="Choisir une classe" /></SelectTrigger>
              <SelectContent>{classes.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name} — {c.level}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="w-40">
            <Label>Période</Label>
            <Select value={period} onValueChange={setPeriod}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{entryList.map((p) => <SelectItem key={p.v} value={p.v}>{p.l}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {classId && (
        <Card>
          <CardContent className="p-4 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rang</TableHead>
                  <TableHead>Élève</TableHead>
                  {subjects.map((s: any) => <TableHead key={s.id} className="text-center">{s.name}<div className="text-xs text-muted-foreground font-normal">coef {levelCoefficient(s, cls?.level)}</div></TableHead>)}
                  <TableHead className="text-center">Moyenne</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 && <TableRow><TableCell colSpan={subjects.length + 3} className="text-center py-8 text-muted-foreground">Aucun élève dans cette classe</TableCell></TableRow>}
                {rows.map((r) => (
                  <TableRow key={r.student.id} className={r.locked ? "opacity-60" : undefined}>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        {r.rank === 1 && <Award className="size-4 text-accent" />}
                        <span className="font-bold">{r.rank ?? "—"}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium flex items-center gap-2">
                        {r.student.full_name}
                        {r.locked && <Badge variant="destructive" className="text-[10px] px-1.5 py-0 gap-1"><Lock className="size-3" />Non payé</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground font-mono">{r.student.matricule}</div>
                    </TableCell>
                    {subjects.map((s: any) => {
                      if (r.locked) return <TableCell key={s.id} className="text-center text-sm text-muted-foreground">-</TableCell>;
                      const cell = r.grades.filter((x: any) => x.subject_id === s.id);
                      const g = cell[0];
                      return (
                        <TableCell key={s.id} className="text-center text-sm">
                          {g ? Number(g.score).toFixed(1) : <span className="text-muted-foreground">—</span>}
                          {g && canDelete && (
                            <button type="button" title="Supprimer une note" className="ml-1 align-middle text-muted-foreground hover:text-destructive"
                              onClick={() => setToDelete({ studentName: r.student.full_name, subject: s, grades: cell })}>
                              <Trash2 className="size-3" />
                            </button>
                          )}
                        </TableCell>
                      );
                    })}
                    <TableCell className="text-center font-bold">
                      {r.locked ? <span className="text-muted-foreground text-sm">Cotisation requise</span> : `${r.avg != null ? r.avg.toFixed(2) : "—"} / ${maxScore}`}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      {toDelete && (
        <DeleteGradeDialog
          open
          onClose={() => setToDelete(null)}
          onDeleted={() => { setToDelete(null); qc.invalidateQueries({ queryKey: ["grades"] }); qc.invalidateQueries({ queryKey: ["bd-grades"] }); }}
          studentName={toDelete.studentName}
          subjectName={toDelete.subject.name}
          classId={classId}
          period={period}
          grades={toDelete.grades}
        />
      )}
    </div>
  );
}

function GradeDialog({ students, subjects, period, maxScore, onClose }: any) {
  const [form, setForm] = useState({ student_id: "", subject_id: "", score: String(Math.min(10, maxScore)) });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.student_id || !form.subject_id) return;
    if (form.score.trim() === "") return toast.error("Saisissez une note (une note vide n'est pas enregistrée).");
    const score = Number(form.score);
    if (!Number.isFinite(score) || score < 0 || score > maxScore) {
      return toast.error(`La note doit être comprise entre 0 et ${maxScore}.`);
    }
    const { error } = await supabase.from("grades").insert({ student_id: form.student_id, subject_id: form.subject_id, score, period, max_score: maxScore, academic_year: getCurrentAcademicYear() });
    if (error) return toast.error(error.message);
    toast.success("Note enregistrée");
    onClose();
  }
  return (
    <DialogContent>
      <DialogHeader><DialogTitle>Nouvelle note ({period}) — sur {maxScore}</DialogTitle></DialogHeader>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <Label>Élève</Label>
          <Select value={form.student_id} onValueChange={(v) => setForm({ ...form, student_id: v })}>
            <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
            <SelectContent>
              {students.length === 0 ? (
                <div className="px-2 py-3 text-sm text-muted-foreground">Aucun élève éligible (cotisation non réglée)</div>
              ) : (
                students.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.full_name}</SelectItem>)
              )}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Matière</Label>
          <Select value={form.subject_id} onValueChange={(v) => setForm({ ...form, subject_id: v })}>
            <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
            <SelectContent>{subjects.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div>
          <Label>Note / {maxScore}</Label>
          <Input
            type="number"
            step="0.25"
            min="0"
            max={maxScore}
            value={form.score}
            placeholder={`Entrer une note sur ${maxScore}`}
            onChange={(e) => setForm({ ...form, score: e.target.value })}
          />
        </div>
        <DialogFooter><Button type="submit">Enregistrer</Button></DialogFooter>
      </form>
    </DialogContent>
  );
}
