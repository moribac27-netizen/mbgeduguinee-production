/**
 * Logique PURE de la file d'envoi hors ligne (aucun accès réseau ni stockage) : testable seule.
 */

export type OutboxStatus = "pending" | "conflict" | "rejected";

interface Base {
  id: string; // UUID créé sur l'appareil : devient l'identifiant de la ligne en base (sert à reconnaître un envoi déjà passé)
  createdAt: number;
  status: OutboxStatus;
  message?: string;
  /** Pour un conflit : valeur actuellement en base, affichée à l'utilisateur. */
  serverValue?: { id: string; score: number } | null;
  label: string; // texte lisible : « Notes 6e A · T1 », « Présence 12/12/2026 »
}

export interface AttendanceItem extends Base {
  kind: "student_attendance";
  payload: { student_id: string; class_id: string; date: string; status: string; justified: boolean; client_updated_at: string };
}
export interface GradeInsertItem extends Base {
  kind: "grade_insert";
  payload: {
    student_id: string; subject_id: string; score: number; period: string; max_score: number;
    evaluation_type: string; academic_year?: string; class_id: string;
  };
}
export interface GradeUpdateItem extends Base {
  kind: "grade_update";
  payload: { grade_id: string; score: number; previous: number; expected_updated_at: string | null; student_id: string; subject_id: string; class_id: string; period: string; evaluation_type: string; academic_year?: string };
}
export type OutboxItem = AttendanceItem | GradeInsertItem | GradeUpdateItem;

/** Deux saisies sur la même cellule se remplacent : seule la dernière compte (présences : dernier écrit gagne ; notes : valeur finale). */
export function coalesceKey(it: OutboxItem): string {
  switch (it.kind) {
    case "student_attendance": return `att|${it.payload.student_id}|${it.payload.date}`;
    case "grade_insert": return `gi|${it.payload.student_id}|${it.payload.subject_id}|${it.payload.period}|${it.payload.evaluation_type}|${it.payload.academic_year ?? ""}`;
    case "grade_update": return `gu|${it.payload.grade_id}`;
  }
}

/** Ajoute `next` en remplaçant une saisie en attente de même cellule. Pour une note modifiée deux fois hors ligne, l'ancienne valeur et la version de base d'origine sont conservées. */
export function mergeIntoQueue(queue: OutboxItem[], next: OutboxItem): OutboxItem[] {
  const key = coalesceKey(next);
  const old = queue.find((q) => q.status === "pending" && coalesceKey(q) === key);
  let merged = next;
  if (old && old.kind === "grade_update" && next.kind === "grade_update") {
    merged = { ...next, payload: { ...next.payload, previous: old.payload.previous, expected_updated_at: old.payload.expected_updated_at } };
  }
  return [...queue.filter((q) => q !== old), merged];
}

export type ErrorClass = "network" | "duplicate" | "validated" | "rls" | "other";

export function classifyError(err: any): ErrorClass {
  if (!err) return "other";
  const msg = String(err.message ?? err).toLowerCase();
  const code = String(err.code ?? "");
  if (code === "23505" || msg.includes("duplicate key") || msg.includes("duplicate_grade")) return "duplicate";
  if (String(err.hint ?? "").includes("grades_validated") || msg.includes("grades_validated") || msg.includes("validée")) return "validated";
  if (code === "42501" || msg.includes("row-level security") || msg.includes("permission denied")) return "rls";
  if (!code && (msg.includes("failed to fetch") || msg.includes("network") || msg.includes("load failed") || msg.includes("timeout") || msg.includes("fetch"))) return "network";
  return "other";
}

export function messageFor(c: ErrorClass, raw?: string): string {
  switch (c) {
    case "validated": return "Les notes de cette matière ont été validées entre-temps : votre saisie n'a pas été appliquée.";
    case "rls": return "Vos droits ne permettent pas d'enregistrer cette saisie. Elle est conservée ici.";
    case "duplicate": return "Une note existe déjà pour cet élève et cette matière.";
    default: return raw || "Envoi refusé par le serveur. Votre saisie est conservée ici.";
  }
}

/** Notes affichées = lignes du serveur + saisies en attente de cet appareil (pour que l'écran montre ce qui a été saisi). */
export function overlayGrades(rows: any[], items: OutboxItem[], scope: { classId: string; period: string; evaluationType: string; academicYear: string }): any[] {
  const pend = items.filter((i) => i.status === "pending");
  if (!pend.length) return rows;
  const updates = new Map<string, number>();
  const inserts: any[] = [];
  for (const it of pend) {
    if (it.kind === "grade_update") {
      if (it.payload.class_id === scope.classId && it.payload.period === scope.period) updates.set(it.payload.grade_id, it.payload.score);
    } else if (it.kind === "grade_insert") {
      const p = it.payload;
      if (p.class_id === scope.classId && p.period === scope.period && p.evaluation_type === scope.evaluationType && (p.academic_year ?? "") === (scope.academicYear ?? "")) {
        inserts.push({ id: it.id, student_id: p.student_id, subject_id: p.subject_id, score: p.score, period: p.period, max_score: p.max_score, evaluation_type: p.evaluation_type, academic_year: p.academic_year ?? null, _pending: true });
      }
    }
  }
  if (!updates.size && !inserts.length) return rows;
  const have = new Set(rows.map((r) => r.id));
  return [...rows.map((r) => (updates.has(r.id) ? { ...r, score: updates.get(r.id), _pending: true } : r)), ...inserts.filter((i) => !have.has(i.id))];
}

/** Présences affichées = serveur + saisies en attente (une ligne par élève). */
export function overlayAttendance(rows: any[], items: OutboxItem[], scope: { classId: string; date: string }): any[] {
  const pend = items.filter((i): i is AttendanceItem => i.status === "pending" && i.kind === "student_attendance" && i.payload.date === scope.date && i.payload.class_id === scope.classId);
  if (!pend.length) return rows;
  const byStudent = new Map(pend.map((i) => [i.payload.student_id, i]));
  const out = rows.map((r) => {
    const it = byStudent.get(r.student_id);
    return it ? { ...r, status: it.payload.status, justified: it.payload.justified, _pending: true } : r;
  });
  const have = new Set(rows.map((r) => r.student_id));
  for (const it of pend) if (!have.has(it.payload.student_id)) out.push({ id: it.id, student_id: it.payload.student_id, class_id: it.payload.class_id, date: it.payload.date, status: it.payload.status, justified: it.payload.justified, _pending: true });
  return out;
}

/** Présences : le dernier écrit gagne. Vrai si la ligne du serveur est plus récente que la saisie de l'appareil (alors la saisie est abandonnée). */
export function serverIsNewer(serverClientUpdatedAt: string | null | undefined, localClientUpdatedAt: string): boolean {
  if (!serverClientUpdatedAt) return false;
  const s = Date.parse(serverClientUpdatedAt), l = Date.parse(localClientUpdatedAt);
  return Number.isFinite(s) && Number.isFinite(l) && s > l;
}
