import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { getCurrentAcademicYear } from "@/lib/academic-year";
import { adjustmentsByStudent, academicYearStart, feeStatus } from "@/lib/fees";
import { maxScoreForLevel } from "@/lib/grading";
import { computeRanking } from "@/lib/rankings";
import { periodRank } from "@/lib/periods";
import { useEvalWeights } from "@/hooks/usePeriods";
import { RISK_RULES, dropoutRisk, failureRisk, paymentRisk, yearElapsed, type RiskResult } from "@/lib/risk";

const db = supabase as any;
export const todayConakry = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Conakry" });

export interface StudentRisk {
  student: any;
  className: string;
  echec: RiskResult;
  abandon: RiskResult;
  paiement: RiskResult;
}

/** Calcule les trois indicateurs pour tous les élèves de l'école, à partir des données de l'année en cours. */
export function useStudentRisks() {
  const ay = getCurrentAcademicYear();
  const weights = useEvalWeights();
  const today = todayConakry();
  const since = new Date(Date.parse(today) - RISK_RULES.dropout.windowDays * 86_400_000).toISOString().slice(0, 10);

  const students = useQuery({
    queryKey: ["risk-students", ay],
    queryFn: async () => fetchAll<any>((from, to) =>
      db.from("students").select("id, full_name, matricule, class_id, classes(name, level, annual_fee), payments(amount, validation_status, payment_type, paid_at)")
        .order("full_name").order("id").range(from, to)),
  });
  const grades = useQuery({
    queryKey: ["risk-grades", ay],
    queryFn: async () => fetchAll<any>((from, to) =>
      db.from("grades").select("student_id, subject_id, score, period, evaluation_type").eq("academic_year", ay).order("id").range(from, to)),
  });
  const subjects = useQuery({ queryKey: ["risk-subjects"], queryFn: async () => (await db.from("subjects").select("*")).data ?? [] });
  const attendance = useQuery({
    queryKey: ["risk-attendance", since],
    queryFn: async () => fetchAll<any>((from, to) =>
      db.from("student_attendance").select("student_id, status, justified").gte("date", since).order("id").range(from, to)),
  });
  const adjustments = useQuery({
    queryKey: ["risk-adjustments", ay],
    queryFn: async () => {
      const { data, error } = await db.from("fee_adjustments").select("student_id, amount").eq("academic_year", ay).is("voided_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });

  const loading = [students, grades, subjects, attendance].some((q) => q.isLoading);
  const error = [students, grades, subjects, attendance].some((q) => q.isError);

  const risks = useMemo<StudentRisk[]>(() => {
    if (!students.data || !grades.data || !subjects.data || !attendance.data) return [];
    const adj = adjustmentsByStudent(adjustments.data ?? []);
    const gradesBy = new Map<string, any[]>();
    grades.data.forEach((g: any) => { const a = gradesBy.get(g.student_id) ?? []; a.push(g); gradesBy.set(g.student_id, a); });
    const attBy = new Map<string, any[]>();
    attendance.data.forEach((a: any) => { const x = attBy.get(a.student_id) ?? []; x.push(a); attBy.set(a.student_id, x); });
    const byClass = new Map<string, any[]>();
    students.data.forEach((s: any) => { const k = s.class_id ?? "none"; const a = byClass.get(k) ?? []; a.push(s); byClass.set(k, a); });

    // Moyennes (globale + dernière / avant-dernière période) par élève, calculées classe par classe.
    const avg = new Map<string, { all: number | null; last: number | null; prev: number | null; failing: number; nSubj: number; max: number }>();
    byClass.forEach((list, classId) => {
      if (classId === "none") return;
      const max = maxScoreForLevel(list[0]?.classes?.level);
      const ids = new Set(list.map((s) => s.id));
      const classGrades = grades.data.filter((g: any) => ids.has(g.student_id));
      const all = computeRanking(list, classGrades, subjects.data, max, weights);
      const periods = Array.from(new Set(classGrades.map((g: any) => String(g.period)))).sort((a, b) => periodRank(a) - periodRank(b));
      const perPeriod = periods.map((p) => ({ p, rank: computeRanking(list, classGrades.filter((g: any) => g.period === p), subjects.data, max, weights) }));
      all.forEach((r) => {
        const series = perPeriod.map((pp) => pp.rank.find((x) => x.student.id === r.student.id)?.avg).filter((v): v is number => v != null);
        const withAvg = r.perSubject.filter((s) => s.avg != null);
        avg.set(r.student.id, {
          all: r.avg, last: series.length ? series[series.length - 1] : null, prev: series.length > 1 ? series[series.length - 2] : null,
          failing: withAvg.filter((s) => (s.avg as number) < max / 2).length, nSubj: withAvg.length, max,
        });
      });
    });

    const elapsed = yearElapsed(today);
    return students.data.map((s: any) => {
      const a = avg.get(s.id);
      const nG = (gradesBy.get(s.id) ?? []).length;
      const avgPct = a?.all != null ? (a.all / a.max) * 100 : null;
      const trend = a && a.last != null && a.prev != null ? ((a.last - a.prev) / a.max) * 100 : null;
      const att = attBy.get(s.id) ?? [];
      const fee = feeStatus(s.classes?.annual_fee, s.payments, academicYearStart(), adj.get(s.id) ?? 0);
      return {
        student: s, className: s.classes?.name ?? "—",
        echec: failureRisk({ avgPct, nGrades: nG, trendPct: trend, failingSubjects: a?.failing ?? 0, nSubjects: a?.nSubj ?? 0 }),
        abandon: dropoutRisk({
          records: att.length, unexcused: att.filter((x) => x.status === "absent" && !x.justified).length,
          late: att.filter((x) => x.status === "retard").length, feePct: fee.due > 0 ? fee.pct : null, afterFirstTerm: elapsed > 0.3,
        }),
        paiement: paymentRisk({ due: fee.due, pct: fee.pct, yearElapsed: elapsed }),
      };
    });
  }, [students.data, grades.data, subjects.data, attendance.data, adjustments.data, weights, today]);

  return { risks, loading, error, ay, today, counts: { students: students.data?.length ?? 0, grades: grades.data?.length ?? 0, attendance: attendance.data?.length ?? 0 } };
}
