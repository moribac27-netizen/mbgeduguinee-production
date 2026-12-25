import { useMemo } from "react";
import { fetchAll } from "@/lib/fetch-all";
import { usePeriods, useEvalWeights } from "@/hooks/usePeriods";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { maxScoreForLevel } from "@/lib/grading";
import { StudentPhoto } from "@/components/StudentPhoto";
import { BulletinAnalytics } from "@/components/BulletinAnalytics";
import { SchoolLetterhead, SchoolPrintFooter } from "@/components/print/SchoolLetterhead";
import { SchoolSignatureBlock } from "@/components/print/SchoolSignatureBlock";
import { useSchool } from "@/hooks/useSchool";
import { newDocumentReference } from "@/lib/reports";
import {
  BULLETIN_PERIODS,
  periodLabel,
  appreciation,
  decision,
  periodsFor,
  computeRanking,
} from "@/lib/rankings";
import { getCurrentAcademicYear } from "@/lib/academic-year";
import { reportSubjects } from "@/lib/subject-levels";
import { decisionForPeriod, mentionFor } from "@/lib/decisions";
import { useDecisionRules } from "@/hooks/useDecisions";

// Ré-exportés pour ne rien casser des imports existants
// (ex. "@/components/BulletinDocument").{BULLETIN_PERIODS, periodLabel, ...}
export { BULLETIN_PERIODS, periodLabel, appreciation, decision, periodsFor };

export const SCHOOL_YEAR = "—";

interface Props {
  studentId: string;
  classId: string;
  period: string;
  /** Enveloppe A4 exacte (aperçu) ou flux normal (page bulletins) */
  paged?: boolean;
}

/**
 * Rendu unique du bulletin : identique à l'écran, à l'aperçu et au PDF A4.
 */
export function BulletinDocument({ studentId, classId, period, paged = false }: Props) {
  const { school, logoUrl } = useSchool();
  const { cfg: periodCfg } = usePeriods();
  const weights = useEvalWeights();
  const documentRef = useMemo(() => newDocumentReference("BUL"), []);

  const { data: cls } = useQuery({
    queryKey: ["bd-class", classId],
    enabled: !!classId,
    queryFn: async () => (await supabase.from("classes").select("*").eq("id", classId).maybeSingle()).data,
  });

  const { data: subjects = [] } = useQuery({
    queryKey: ["bd-subjects"],
    queryFn: async () => (await supabase.from("subjects").select("*").order("name")).data ?? [],
    staleTime: 5 * 60_000,
  });

  const { data: students = [] } = useQuery({
    queryKey: ["bd-students", classId],
    enabled: !!classId,
    queryFn: () => fetchAll((from, to) => supabase.from("students").select("*").eq("class_id", classId).order("full_name").order("id").range(from, to)),
  });

  const periods = useMemo(() => periodsFor(period, periodCfg), [period, periodCfg]);
  const ids = students.map((s: any) => s.id);

  const { data: allGrades = [] } = useQuery({
    queryKey: ["bd-grades", classId, periods.join(","), ids.length, getCurrentAcademicYear()],
    enabled: ids.length > 0,
    queryFn: () => fetchAll((from, to) => supabase.from("grades").select("*").in("student_id", ids).in("period", periods).eq("academic_year", getCurrentAcademicYear()).order("id").range(from, to)),
  });

  const maxScore = maxScoreForLevel(cls?.level);

  // Seules les matières du niveau de la classe (ou déjà notées) figurent sur le bulletin.
  const bulletinSubjects = useMemo(
    () => reportSubjects(subjects as any[], [cls?.level], allGrades as any[]),
    [subjects, cls?.level, allGrades],
  );
  const withRank = useMemo(
    () => computeRanking(students, allGrades, bulletinSubjects, maxScore, weights, () => cls?.level),
    [students, allGrades, bulletinSubjects, maxScore, weights, cls?.level],
  );

  const decisionRules = useDecisionRules();

  const selected = withRank.find((r) => r.student.id === studentId);
  const rated = withRank.filter((r) => r.avg != null);
  const classAvg = rated.length ? rated.reduce((a, r) => a + (r.avg as number), 0) / rated.length : null;
  const topAvg = rated[0]?.avg ?? null;
  const lowAvg = rated.length ? (rated[rated.length - 1].avg as number) : null;

  if (!selected || !cls) {
    return <div className="p-8 text-center text-sm text-muted-foreground">Chargement du bulletin…</div>;
  }

  const inner = (
    <div className={`bulletin bg-white text-black ${paged ? "p-[12mm]" : "p-8 rounded-2xl border border-slate-200 shadow-sm max-w-5xl mx-auto"}`}>
      {/* En-tête officiel de l'école (dynamique, multi-tenant) */}
      <SchoolLetterhead
        school={school}
        logoUrl={logoUrl}
        title="Bulletin de notes"
        subtitle={periodLabel(period)}
      />

      <div className="mbg-document-heading print-avoid-break">
        <div>
          <div className="text-[10px] uppercase tracking-[0.16em] text-slate-500 font-semibold">Document scolaire officiel</div>
          <h2 className="font-bold text-2xl uppercase text-[color:var(--doc-accent,#0f172a)] mt-1">Bulletin de notes</h2>
          <div className="text-xs text-slate-500 mt-1">{periodLabel(period)} · Réf. {documentRef}</div>
        </div>
        <div className="rounded-full border border-[color:var(--doc-line,#a7f3d0)] bg-[var(--doc-soft,#ecfdf5)] px-3 py-1 text-[10px] font-semibold text-[color:var(--doc-accent,#065f46)]">Document généré</div>
      </div>

      {/* Student info */}
      <div className="flex gap-4 mb-4 rounded-xl border border-[color:var(--doc-line,#e2e8f0)] bg-[var(--doc-soft,#f8fafc)] p-4 print-avoid-break">
        <StudentPhoto
          path={selected.student.photo_url}
          name={selected.student.full_name}
          size="lg"
          className="rounded-xl ring-0 border border-slate-200 shadow-sm"
        />
        <div className="grid grid-cols-2 gap-2 text-sm flex-1">
          <div><span className="font-semibold">Nom & Prénom :</span> {selected.student.full_name}</div>
          <div><span className="font-semibold">Matricule :</span> {selected.student.matricule}</div>
          <div><span className="font-semibold">Classe :</span> {cls.name} ({cls.level})</div>
          <div><span className="font-semibold">Sexe :</span> {selected.student.gender ?? "—"}</div>
          <div><span className="font-semibold">Date de naissance :</span> {selected.student.birth_date ?? "—"}</div>
          <div><span className="font-semibold">Lieu :</span> {selected.student.birth_place ?? "—"}</div>
        </div>
      </div>

      {/* Grades table */}
      <table className="w-full text-xs border border-[color:var(--doc-line,#e2e8f0)] border-collapse mb-4 overflow-hidden rounded-xl">
        <thead className="bg-[var(--doc-accent,#1f6f5c)] text-white">
          <tr>
            <th className="border border-white/20 p-2 text-left">Matière</th>
            <th className="border border-white/20 p-2">Moy.</th>
            <th className="border border-white/20 p-2">Coef.</th>
            <th className="border border-white/20 p-2">Moy. × Coef.</th>
            <th className="border border-white/20 p-2 text-left">Appréciation</th>
          </tr>
        </thead>
        <tbody>
          {selected.perSubject.map((r: any) => (
            <tr key={r.subject.id}>
              <td className="border border-[color:var(--doc-line,#e2e8f0)] p-2">{r.subject.name}</td>
              <td className="border border-[color:var(--doc-line,#e2e8f0)] p-2 text-center">{r.avg != null ? r.avg.toFixed(2) : "—"}</td>
              <td className="border border-[color:var(--doc-line,#e2e8f0)] p-2 text-center">{r.subject.coefficient}</td>
              <td className="border border-[color:var(--doc-line,#e2e8f0)] p-2 text-center">{r.avg != null ? (r.avg * r.subject.coefficient).toFixed(2) : "—"}</td>
              <td className="border border-[color:var(--doc-line,#e2e8f0)] p-2">{r.appreciation}</td>
            </tr>
          ))}
          <tr className="font-bold bg-[var(--doc-soft,#f8fafc)]">
            <td className="border border-[color:var(--doc-line,#e2e8f0)] p-2">TOTAL</td>
            <td className="border border-[color:var(--doc-line,#e2e8f0)] p-2"></td>
            <td className="border border-[color:var(--doc-line,#e2e8f0)] p-2 text-center">{selected.totalC}</td>
            <td className="border border-[color:var(--doc-line,#e2e8f0)] p-2 text-center">{selected.totalW.toFixed(2)}</td>
            <td className="border border-[color:var(--doc-line,#e2e8f0)] p-2"></td>
          </tr>
        </tbody>
      </table>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-4 mb-4 text-sm">
        <div className="rounded-xl border border-[color:var(--doc-line,#e2e8f0)] p-4 space-y-2 bg-white print-avoid-break">
          <div className="flex justify-between"><span className="font-semibold">Moyenne générale :</span> <span className="font-bold text-base">{selected.avg != null ? selected.avg.toFixed(2) : "—"} / {maxScore}</span></div>
          <div className="flex justify-between"><span className="font-semibold">Rang :</span> <span>{selected.rank ?? "—"} / {withRank.length}</span></div>
          <div className="flex justify-between"><span className="font-semibold">Appréciation :</span> <span>{appreciation(selected.avg, maxScore)}</span></div>
        </div>
        <div className="rounded-xl border border-[color:var(--doc-line,#e2e8f0)] p-4 space-y-2 bg-white print-avoid-break">
          <div className="flex justify-between"><span className="font-semibold">Moyenne de classe :</span> <span>{classAvg != null ? classAvg.toFixed(2) : "—"}</span></div>
          <div className="flex justify-between"><span className="font-semibold">Plus forte moyenne :</span> <span>{topAvg?.toFixed(2) ?? "—"}</span></div>
          <div className="flex justify-between"><span className="font-semibold">Plus faible moyenne :</span> <span>{lowAvg?.toFixed(2) ?? "—"}</span></div>
        </div>
      </div>

      <div className="rounded-xl border border-[color:var(--doc-line,#a7f3d0)] bg-[var(--doc-soft,#ecfdf5)] p-4 text-sm mb-6 print-avoid-break">
        <span className="font-semibold">Décision : </span>
        <span className="font-bold">{decisionForPeriod(period, selected.avg, `${cls.name} ${cls.level}`, maxScore, decisionRules)}</span>
        {mentionFor(selected.avg, `${cls.name} ${cls.level}`, maxScore, decisionRules) && (
          <span className="ml-3 rounded-full border border-[color:var(--doc-line,#a7f3d0)] bg-white px-2 py-0.5 text-xs font-semibold">
            {mentionFor(selected.avg, `${cls.name} ${cls.level}`, maxScore, decisionRules)}
          </span>
        )}
      </div>

      <BulletinAnalytics studentId={selected.student.id} classId={classId} maxScore={maxScore} />

      {/* Signatures : cachet et signature réels de l'établissement */}
      <SchoolSignatureBlock />

      <SchoolPrintFooter school={school} documentRef={documentRef} />
    </div>
  );

  if (!paged) return inner;

  // Enveloppe A4 exacte (210mm de large) pour l'aperçu avant impression
  return <div className="a4-page bg-white shadow-lg">{inner}</div>;
}
