import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSchool } from "@/hooks/useSchool";
import { useRoles } from "@/hooks/useAuth";
import { useSuperAdmin } from "@/hooks/useSuperAdmin";
import { normalizeDecisionRules, type DecisionRules } from "@/lib/decisions";
import { getCurrentAcademicYear } from "@/lib/academic-year";

const db: any = supabase;

/** Seuils de décision / mentions de l'école courante (réglés dans Paramètres). */
export function useDecisionRules(): DecisionRules {
  const { school } = useSchool();
  const raw = (school as any)?.decision_rules;
  return useMemo(() => normalizeDecisionRules(raw), [JSON.stringify(raw ?? null)]);
}

/** Direction de l'école (ou super administrateur) : peut remplacer la décision proposée. */
export function useCanEditDecision(): boolean {
  const { roles } = useRoles();
  const { isSuperAdmin } = useSuperAdmin();
  return isSuperAdmin || roles.some((r) => ["admin", "directeur", "directeur_etudes", "proviseur"].includes(r));
}

export interface SavedDecision { student_id: string; decision: string; comment: string | null }

/** Décisions saisies par la direction pour ces élèves et cette période (année en cours). */
export function useSavedDecisions(studentIds: string[], period: string) {
  const year = getCurrentAcademicYear();
  const qc = useQueryClient();
  const { school } = useSchool();
  const key = ["bulletin-decisions", period, year, studentIds.join(",")];
  const q = useQuery({
    queryKey: key,
    enabled: studentIds.length > 0,
    queryFn: async () => {
      const { data, error } = await db.from("bulletin_decisions").select("student_id, decision, comment")
        .in("student_id", studentIds).eq("period", period).eq("academic_year", year);
      // Table absente (migration non exécutée) : on garde simplement la décision automatique.
      if (error) return [] as SavedDecision[];
      return (data ?? []) as SavedDecision[];
    },
    staleTime: 30_000,
  });
  const map = useMemo(() => new Map((q.data ?? []).map((d) => [d.student_id, d])), [q.data]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["bulletin-decisions"] });

  async function save(studentId: string, decision: string, comment: string | null) {
    const { error } = await db.from("bulletin_decisions").upsert(
      { school_id: school?.id, student_id: studentId, period, academic_year: year, decision: decision.trim(), comment: comment?.trim() || null, updated_at: new Date().toISOString() },
      { onConflict: "school_id,student_id,academic_year,period" },
    );
    if (!error) refresh();
    return error;
  }
  async function reset(studentId: string) {
    const { error } = await db.from("bulletin_decisions").delete().eq("student_id", studentId).eq("period", period).eq("academic_year", year);
    if (!error) refresh();
    return error;
  }
  return { map, save, reset };
}
