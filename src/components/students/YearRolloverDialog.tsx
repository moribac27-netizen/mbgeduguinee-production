import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { logActivity } from "@/lib/audit";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSchool } from "@/hooks/useSchool";
import { usePeriods, useEvalWeights } from "@/hooks/usePeriods";
import { useDecisionRules } from "@/hooks/useDecisions";
import { getAcademicYearOptions, getCurrentAcademicYear } from "@/lib/academic-year";
import { overallFromGrades } from "@/lib/rankings";
import { maxScoreForLevel } from "@/lib/grading";
import { isExamRung, nextAcademicYear, parseClassName, planStudent, yearToClose, type ExamResult, type RolloverAction } from "@/lib/year-rollover";

const ACTION_LABEL: Record<RolloverAction, string> = { promote: "Passe", repeat: "Redouble", exit: "Quitte l'école", pending: "En attente" };
const ACTION_STYLE: Record<RolloverAction, string> = {
  promote: "bg-emerald-100 text-emerald-900", repeat: "bg-amber-100 text-amber-900", exit: "bg-slate-200 text-slate-900", pending: "bg-red-100 text-red-900",
};

type Student = { id: string; full_name: string; class_id: string | null; status?: string | null };
type Cls = { id: string; name: string; level?: string | null };

/**
 * Passage de rentrée : le logiciel prépare tout (décision annuelle, résultat d'examen national, classe suivante,
 * reconduction des enseignants) ; la direction vérifie et valide d'un clic. Rien ne bouge sans validation.
 */
export function YearRolloverDialog({ students, classes, onClose }: { students: Student[]; classes: Cls[]; onClose: () => void }) {
  const qc = useQueryClient();
  const { school } = useSchool();
  const periods = usePeriods();
  const weights = useEvalWeights();
  const rules = useDecisionRules();
  const current = getCurrentAcademicYear();
  const month = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Conakry", month: "numeric" }).format(new Date()));
  const [year, setYear] = useState(yearToClose(current, month));
  const newYear = nextAcademicYear(year);
  const [overrides, setOverrides] = useState<Record<string, { action: RolloverAction; toClassId: string | null }>>({});
  const [exam, setExam] = useState<Record<string, ExamResult | "">>({});
  const [carryTeachers, setCarryTeachers] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [report, setReport] = useState<string[] | null>(null);
  const lock = useRef(false);

  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const active = useMemo(() => students.filter((s) => (s.status ?? "actif") === "actif" && s.class_id && classById.has(s.class_id)), [students, classById]);
  const yearOptions = useMemo(() => Array.from(new Set([...getAcademicYearOptions(current), year])).sort(), [current, year]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["rollover-data", school?.id, year, active.length],
    enabled: !!school?.id,
    queryFn: async () => {
      const ids = active.map((s) => s.id);
      const gradePeriods = periods.expand("ANNUAL");
      const grades: any[] = [];
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200);
        grades.push(...(await fetchAll((from, to) =>
          supabase.from("grades").select("student_id,subject_id,score,period,evaluation_type,subjects(name,coefficient,level_coefficients)")
            .in("student_id", chunk).in("period", gradePeriods).eq("academic_year", year).order("id").range(from, to))));
      }
      const marks = await fetchAll((from, to) =>
        supabase.from("bulletin_decisions").select("student_id,period,decision").eq("academic_year", year).in("period", ["EXAMEN", "PASSAGE"]).order("id").range(from, to));
      const [{ data: tcaOld }, { data: tcaNew }] = await Promise.all([
        supabase.from("teacher_class_assignments").select("teacher_id,class_id,subject_id").eq("academic_year", year),
        supabase.from("teacher_class_assignments").select("teacher_id,class_id,subject_id").eq("academic_year", newYear),
      ]);
      return { grades, marks, tcaOld: tcaOld ?? [], tcaNew: tcaNew ?? [] };
    },
  });

  const gradesByStudent = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const g of data?.grades ?? []) { const a = m.get(g.student_id) ?? []; a.push(g); m.set(g.student_id, a); }
    return m;
  }, [data]);
  const savedExam = useMemo(() => new Map((data?.marks ?? []).filter((m: any) => m.period === "EXAMEN").map((m: any) => [m.student_id, m.decision as ExamResult])), [data]);
  const processed = useMemo(() => new Set((data?.marks ?? []).filter((m: any) => m.period === "PASSAGE").map((m: any) => m.student_id)), [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    return active.filter((s) => !processed.has(s.id)).map((s) => {
      const cls = classById.get(s.class_id!)!;
      const max = maxScoreForLevel(cls.level);
      const avg = overallFromGrades(gradesByStudent.get(s.id) ?? [], weights, cls.level).overall;
      const examResult = (exam[s.id] !== undefined ? exam[s.id] : savedExam.get(s.id)) || null;
      const auto = planStudent({ cls, classes, avg, max, examResult: examResult as ExamResult | null, rules });
      const ov = overrides[s.id];
      return { s, cls, avg, max, examResult, auto, final: ov ?? { action: auto.action, toClassId: auto.toClassId }, edited: !!ov };
    });
  }, [data, active, processed, classById, gradesByStudent, weights, exam, savedExam, classes, rules, overrides]);

  const groups = useMemo(() => {
    const m = new Map<string, typeof rows>();
    for (const r of rows) { const a = m.get(r.cls.id) ?? []; a.push(r); m.set(r.cls.id, a); }
    return [...m.entries()].map(([id, list]) => ({ cls: classById.get(id)!, list })).sort((a, b) => (parseClassName(a.cls.name).rung ?? 99) - (parseClassName(b.cls.name).rung ?? 99) || a.cls.name.localeCompare(b.cls.name));
  }, [rows, classById]);

  const count = (a: RolloverAction) => rows.filter((r) => r.final.action === a && (a !== "promote" || r.final.toClassId)).length;
  const toCarry = useMemo(() => {
    if (!data) return [];
    const key = (t: any) => `${t.teacher_id}|${t.class_id}|${t.subject_id ?? ""}`;
    const have = new Set(data.tcaNew.map(key));
    return data.tcaOld.filter((t: any) => !have.has(key(t)));
  }, [data]);
  const nameOf = (id: string | null) => (id ? classById.get(id)?.name ?? "—" : "—");

  async function saveExamResults(silent = false) {
    if (!school?.id) return false;
    const payload = Object.entries(exam).filter(([, v]) => v).map(([student_id, decision]) => ({ school_id: school.id, student_id, academic_year: year, period: "EXAMEN", decision: decision as string }));
    if (!payload.length) return true;
    const { error: e } = await supabase.from("bulletin_decisions").upsert(payload, { onConflict: "school_id,student_id,academic_year,period" });
    if (e) { toast.error(`Résultats d'examen non enregistrés : ${e.message}`); return false; }
    void logActivity({ action: "update", entity_type: "school_settings", entity_label: `Résultats d'examen national ${year} : ${payload.length} élève(s)`, metadata: { year, count: payload.length, via: "passage_rentree" } });
    if (!silent) toast.success("Résultats d'examen enregistrés");
    await qc.invalidateQueries({ queryKey: ["rollover-data"] });
    return true;
  }

  async function apply() {
    if (lock.current || !confirmed || !school?.id) return;
    lock.current = true;
    setSaving(true);
    const lines: string[] = [];
    try {
      if (!(await saveExamResults(true))) return;
      const moves = new Map<string, { from: string; to: string; ids: string[] }>();
      const exits: string[] = [];
      const done: Array<{ id: string; decision: string }> = [];
      for (const r of rows) {
        const { action, toClassId } = r.final;
        if (action === "promote" && toClassId) {
          const k = `${r.cls.id}>${toClassId}`;
          const m = moves.get(k) ?? { from: r.cls.id, to: toClassId, ids: [] };
          m.ids.push(r.s.id); moves.set(k, m);
        } else if (action === "exit") exits.push(r.s.id);
        else if (action === "repeat") done.push({ id: r.s.id, decision: "Redouble" });
      }
      for (const m of moves.values()) {
        const { data: up, error: e } = await supabase.from("students").update({ class_id: m.to }).in("id", m.ids).select("id");
        if (e || (up ?? []).length !== m.ids.length) { lines.push(`❌ ${nameOf(m.from)} → ${nameOf(m.to)} : ${e?.message ?? "déplacement incomplet"}`); continue; }
        lines.push(`✅ ${m.ids.length} élève(s) : ${nameOf(m.from)} → ${nameOf(m.to)}`);
        m.ids.forEach((id) => done.push({ id, decision: "Promu" }));
        void logActivity({ action: "update", entity_type: "student", entity_label: `Passage de rentrée : ${m.ids.length} élève(s) ${nameOf(m.from)} → ${nameOf(m.to)}`, metadata: { from: m.from, to: m.to, count: m.ids.length, year, via: "passage_rentree" } });
      }
      if (exits.length) {
        const { data: up, error: e } = await supabase.from("students").update({ status: "sortant" }).in("id", exits).select("id");
        if (e || (up ?? []).length !== exits.length) lines.push(`❌ Sortants : ${e?.message ?? "mise à jour incomplète"}`);
        else {
          lines.push(`✅ ${exits.length} élève(s) quittent l'école (historique conservé)`);
          exits.forEach((id) => done.push({ id, decision: "Sortant" }));
          void logActivity({ action: "update", entity_type: "student", entity_label: `Passage de rentrée : ${exits.length} sortant(s)`, metadata: { count: exits.length, year, via: "passage_rentree" } });
        }
      }
      const redoublants = done.filter((d) => d.decision === "Redouble").length;
      if (redoublants) lines.push(`ℹ️ ${redoublants} élève(s) redoublent (ils restent dans leur classe)`);
      if (done.length) {
        const { error: e } = await supabase.from("bulletin_decisions").upsert(
          done.map((d) => ({ school_id: school.id, student_id: d.id, academic_year: year, period: "PASSAGE", decision: d.decision })),
          { onConflict: "school_id,student_id,academic_year,period" });
        if (e) lines.push(`⚠️ Passage effectué mais non marqué comme traité : ${e.message}. Ne relancez pas ce passage.`);
      }
      if (carryTeachers && toCarry.length) {
        const { error: e } = await supabase.from("teacher_class_assignments").insert(
          toCarry.map((t: any) => ({ school_id: school.id, teacher_id: t.teacher_id, class_id: t.class_id, subject_id: t.subject_id, academic_year: newYear })));
        lines.push(e ? `❌ Affectations des enseignants : ${e.message}` : `✅ ${toCarry.length} affectation(s) d'enseignants reconduite(s) pour ${newYear}`);
      }
      await Promise.all(["students", "entry-students", "tca", "rollover-data"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      setReport(lines.length ? lines : ["Rien à appliquer."]);
    } catch (e: any) {
      toast.error(e?.message ?? "Connexion interrompue. Vérifiez la liste des élèves avant de réessayer.");
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  const examRows = rows.filter((r) => isExamRung(parseClassName(r.cls.name).rung));
  const nothing = rows.length === 0 && !(carryTeachers && toCarry.length);

  return (
    <Dialog open onOpenChange={(v) => !v && !saving && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Passage de rentrée — {year} → {newYear}</DialogTitle></DialogHeader>
        {report ? (
          <div className="space-y-3">
            <ul className="rounded-md border bg-muted/40 p-3 text-sm space-y-1">{report.map((l, i) => <li key={i}>{l}</li>)}</ul>
            <DialogFooter><Button onClick={onClose}>Fermer</Button></DialogFooter>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Le logiciel a préparé le passage à partir de la décision annuelle de chaque élève. Vérifiez, corrigez si besoin, puis validez.
              Les élèves déjà traités n'apparaissent plus : vous pouvez revenir plus tard (par exemple après les résultats d'examen).
            </p>
            <div className="flex items-center gap-2 text-sm">
              <span>Année à clôturer :</span>
              <Select value={year} onValueChange={(v) => { setYear(v); setOverrides({}); setExam({}); setConfirmed(false); }}>
                <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                <SelectContent>{yearOptions.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {isLoading && <p className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Calcul des décisions…</p>}
            {error && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">Chargement impossible : {(error as any).message}</p>}
            {data && (
              <>
                <div className="flex flex-wrap gap-2 text-sm">
                  {(["promote", "repeat", "exit", "pending"] as RolloverAction[]).map((a) => <span key={a} className={`rounded-full px-3 py-1 ${ACTION_STYLE[a]}`}>{ACTION_LABEL[a]} : <b>{count(a)}</b></span>)}
                </div>

                {examRows.length > 0 && (
                  <div className="rounded-md border p-3 space-y-2">
                    <div className="font-medium text-sm">Résultats de l'examen national (CM2, 10ème, Terminale)</div>
                    <p className="text-xs text-muted-foreground">Un élève ajourné redouble sa classe ; tant que le résultat n'est pas saisi, l'élève reste en attente et ne bouge pas.</p>
                    <div className="max-h-56 overflow-y-auto divide-y">
                      {examRows.map((r) => (
                        <div key={r.s.id} className="flex items-center gap-3 py-1.5 text-sm">
                          <div className="min-w-0 flex-1 truncate">{r.s.full_name} <span className="text-xs text-muted-foreground">{r.cls.name}</span></div>
                          <Select value={(exam[r.s.id] !== undefined ? exam[r.s.id] : r.examResult ?? "") || "none"} onValueChange={(v) => { setExam((e) => ({ ...e, [r.s.id]: v === "none" ? "" : (v as ExamResult) })); setConfirmed(false); }}>
                            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">Pas encore connu</SelectItem>
                              <SelectItem value="Admis">Admis</SelectItem>
                              <SelectItem value="Ajourné">Ajourné</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      ))}
                    </div>
                    <Button size="sm" variant="outline" onClick={() => saveExamResults()} disabled={!Object.values(exam).some(Boolean)}>Enregistrer les résultats d'examen</Button>
                  </div>
                )}

                <div className="rounded-md border divide-y">
                  {groups.length === 0 && <p className="p-3 text-sm text-muted-foreground">Aucun élève à traiter pour {year}.</p>}
                  {groups.map(({ cls, list }) => {
                    const dest = list.find((r) => r.auto.toClassId)?.auto.toClassId ?? null;
                    return (
                      <details key={cls.id} className="p-3">
                        <summary className="cursor-pointer text-sm flex flex-wrap items-center gap-2">
                          <span className="font-medium">{cls.name}</span><span aria-hidden>→</span><span>{dest ? nameOf(dest) : "—"}</span>
                          <span className="text-xs text-muted-foreground">{list.length} élève(s)</span>
                          {(["promote", "repeat", "exit", "pending"] as RolloverAction[]).map((a) => { const n = list.filter((r) => r.final.action === a).length; return n ? <span key={a} className={`rounded-full px-2 py-0.5 text-xs ${ACTION_STYLE[a]}`}>{ACTION_LABEL[a]} {n}</span> : null; })}
                        </summary>
                        <div className="mt-2 divide-y">
                          {list.map((r) => (
                            <div key={r.s.id} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                              <div className="min-w-0 flex-1">
                                <div className="truncate">{r.s.full_name}</div>
                                <div className="text-xs text-muted-foreground">{r.avg != null ? `Moyenne ${r.avg.toFixed(2)} / ${r.max} · ` : ""}{r.edited ? "Choix de la direction" : r.auto.reason}</div>
                              </div>
                              <Select value={r.final.action === "promote" ? `promote:${r.final.toClassId ?? ""}` : r.final.action}
                                onValueChange={(v) => { setOverrides((o) => ({ ...o, [r.s.id]: v.startsWith("promote:") ? { action: "promote", toClassId: v.slice(8) || null } : { action: v as RolloverAction, toClassId: null } })); setConfirmed(false); }}>
                                <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  {classes.filter((c) => c.id !== cls.id).map((c) => <SelectItem key={c.id} value={`promote:${c.id}`}>Passe en {c.name}</SelectItem>)}
                                  <SelectItem value="repeat">Redouble</SelectItem>
                                  <SelectItem value="exit">Quitte l'école</SelectItem>
                                  <SelectItem value="pending">Ne rien faire</SelectItem>
                                </SelectContent>
                              </Select>
                              <Badge variant="outline" className={ACTION_STYLE[r.final.action]}>{ACTION_LABEL[r.final.action]}</Badge>
                            </div>
                          ))}
                        </div>
                      </details>
                    );
                  })}
                </div>

                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={carryTeachers} onChange={(e) => setCarryTeachers(e.target.checked)} disabled={toCarry.length === 0} />
                  <span>Reconduire les affectations des enseignants pour {newYear} ({toCarry.length} à reconduire{toCarry.length === 0 ? " : déjà fait ou aucune" : ""}).</span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} disabled={nothing} />
                  <span>Je confirme. Les élèves qui passent changent de classe tout de suite ; les sortants gardent leur historique (notes, bulletins) et libèrent une place dans votre forfait. Les élèves « en attente » ne sont pas touchés.</span>
                </label>
              </>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={onClose} disabled={saving}>Fermer</Button>
              <Button onClick={apply} disabled={!data || !confirmed || saving || nothing} className="gap-2">{saving && <Loader2 className="size-4 animate-spin" />}{saving ? "Application…" : "Valider le passage de rentrée"}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
