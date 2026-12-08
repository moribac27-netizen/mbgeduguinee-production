import { classifyError, messageFor, serverIsNewer, type OutboxItem } from "./outbox-logic";

/** Envoi d'UNE saisie vers Supabase (client et journal d'audit injectés : testable sans réseau). */
export type Outcome = { done: true } | { done: false; patch?: Partial<OutboxItem>; stop?: boolean };

export async function sendOne(it: OutboxItem, supabase: any, logActivity: (a: any) => unknown = () => undefined): Promise<Outcome> {
  try {
    if (it.kind === "student_attendance") {
      const p = it.payload;
      const { data: ex, error: e1 } = await supabase.from("student_attendance").select("id, client_updated_at").eq("student_id", p.student_id).eq("date", p.date).maybeSingle();
      if (e1) throw e1;
      if (ex) {
        if (serverIsNewer((ex as any).client_updated_at, p.client_updated_at)) return { done: true }; // dernier écrit gagne : la saisie plus récente d'un autre appareil est conservée
        const { data, error } = await supabase.from("student_attendance").update(p as any).eq("id", (ex as any).id).select("id");
        if (error) throw error;
        if (!data?.length) return { done: false, patch: { status: "rejected", message: messageFor("rls") } };
        return { done: true };
      }
      const { error } = await supabase.from("student_attendance").insert({ id: it.id, ...p } as any);
      if (error) {
        if (classifyError(error) === "duplicate") {
          const { data: ex2 } = await supabase.from("student_attendance").select("id").eq("student_id", p.student_id).eq("date", p.date).maybeSingle();
          if (ex2?.id === it.id) return { done: true }; // déjà envoyée lors d'un essai précédent
          if (ex2) {
            const { error: e3 } = await supabase.from("student_attendance").update(p as any).eq("id", ex2.id);
            if (e3) throw e3;
            return { done: true };
          }
        }
        throw error;
      }
      return { done: true };
    }

    if (it.kind === "grade_insert") {
      const p = it.payload;
      const { class_id: _c, ...row } = p;
      const { error } = await supabase.from("grades").insert({ id: it.id, ...row, academic_year: p.academic_year || undefined } as any);
      if (!error) {
        void logActivity({ action: "create", entity_type: "grade", entity_id: it.id, entity_label: `Note créée hors ligne — ${it.label}`, metadata: { studentId: p.student_id, subjectId: p.subject_id, nouvelleValeur: p.score, classId: p.class_id } });
        return { done: true };
      }
      if (classifyError(error) === "duplicate") {
        const { data: same } = await supabase.from("grades").select("id").eq("id", it.id).maybeSingle();
        if (same) return { done: true }; // la note a déjà été enregistrée lors d'un essai précédent
        let q = supabase.from("grades").select("id, score").eq("student_id", p.student_id).eq("subject_id", p.subject_id).eq("period", p.period).eq("evaluation_type", p.evaluation_type);
        if (p.academic_year) q = q.eq("academic_year", p.academic_year);
        const { data: ex } = await q.limit(1).maybeSingle();
        return { done: false, patch: { status: "conflict", serverValue: ex ? { id: ex.id, score: Number(ex.score) } : null, message: "Cette note a été saisie par quelqu'un d'autre pendant que vous étiez hors ligne." } };
      }
      throw error;
    }

    // grade_update
    const p = it.payload;
    const { data: cur, error: e1 } = await supabase.from("grades").select("id, score, updated_at").eq("id", p.grade_id).maybeSingle();
    if (e1) throw e1;
    if (!cur) return { done: false, patch: { status: "rejected", message: "Cette note n'existe plus." } };
    if (Number((cur as any).score) === p.score) return { done: true };
    if (p.expected_updated_at && (cur as any).updated_at !== p.expected_updated_at) {
      return { done: false, patch: { status: "conflict", serverValue: { id: p.grade_id, score: Number((cur as any).score) }, message: "Cette note a été modifiée par quelqu'un d'autre pendant que vous étiez hors ligne." } };
    }
    let q = supabase.from("grades").update({ score: p.score }).eq("id", p.grade_id);
    if (p.expected_updated_at) q = q.eq("updated_at", p.expected_updated_at);
    const { data, error } = await q.select("id");
    if (error) throw error;
    if (!data?.length) return { done: false, patch: { status: "conflict", serverValue: { id: p.grade_id, score: Number((cur as any).score) }, message: "Cette note vient d'être modifiée par quelqu'un d'autre." } };
    void logActivity({ action: "update", entity_type: "grade", entity_id: p.grade_id, entity_label: `Note modifiée hors ligne — ${it.label}`, metadata: { studentId: p.student_id, subjectId: p.subject_id, ancienneValeur: p.previous, nouvelleValeur: p.score, classId: p.class_id } });
    return { done: true };
  } catch (e: any) {
    const c = classifyError(e);
    if (c === "network") return { done: false, stop: true };
    return { done: false, patch: { status: "rejected", message: messageFor(c, e?.message) } };
  }
}

