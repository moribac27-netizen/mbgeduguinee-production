import { describe, expect, it } from "vitest";
import { classifyError, mergeIntoQueue, overlayAttendance, overlayGrades, serverIsNewer, type GradeInsertItem, type GradeUpdateItem, type AttendanceItem } from "./outbox-logic";

const gi = (id: string, score: number, subject = "m1"): GradeInsertItem => ({ id, kind: "grade_insert", createdAt: 1, status: "pending", label: "Notes", payload: { student_id: "s1", subject_id: subject, score, period: "T1", max_score: 20, evaluation_type: "composition", academic_year: "2026-2027", class_id: "c1" } });
const gu = (id: string, score: number, previous: number, ver: string | null): GradeUpdateItem => ({ id, kind: "grade_update", createdAt: 1, status: "pending", label: "Notes", payload: { grade_id: "g1", score, previous, expected_updated_at: ver, student_id: "s1", subject_id: "m1", class_id: "c1", period: "T1", evaluation_type: "composition", academic_year: "2026-2027" } });
const att = (id: string, status: string): AttendanceItem => ({ id, kind: "student_attendance", createdAt: 1, status: "pending", label: "Présence", payload: { student_id: "s1", class_id: "c1", date: "2026-12-08", status, justified: false, client_updated_at: "2026-12-08T10:00:00Z" } });
const scope = { classId: "c1", period: "T1", evaluationType: "composition", academicYear: "2026-2027" };

describe("outbox-logic", () => {
  it("remplace une saisie de même cellule (la dernière gagne)", () => {
    const q = mergeIntoQueue(mergeIntoQueue([], gi("a", 10)), gi("b", 12));
    expect(q.length).toBe(1);
    expect(q[0].id).toBe("b");
  });
  it("garde l'ancienne valeur et la version de base d'une note modifiée deux fois", () => {
    const q = mergeIntoQueue(mergeIntoQueue([], gu("a", 11, 9, "v1")), gu("b", 14, 11, "v1bis"));
    expect(q.length).toBe(1);
    const p = (q[0] as GradeUpdateItem).payload;
    expect([p.score, p.previous, p.expected_updated_at]).toEqual([14, 9, "v1"]);
  });
  it("ne mélange pas des cellules différentes", () => {
    expect(mergeIntoQueue(mergeIntoQueue([], gi("a", 10, "m1")), gi("b", 12, "m2")).length).toBe(2);
  });
  it("classe les erreurs", () => {
    expect(classifyError({ code: "23505", message: "duplicate key" })).toBe("duplicate");
    expect(classifyError({ code: "P0001", hint: "grades_validated", message: "x" })).toBe("validated");
    expect(classifyError({ code: "42501", message: "row-level security" })).toBe("rls");
    expect(classifyError({ message: "TypeError: Failed to fetch" })).toBe("network");
    expect(classifyError({ code: "22003", message: "out of range" })).toBe("other");
  });
  it("affiche les notes en attente avec celles du serveur", () => {
    const rows = [{ id: "g1", student_id: "s1", subject_id: "m1", score: 9 }];
    const out = overlayGrades(rows, [gu("a", 14, 9, null), gi("n1", 7, "m2")], scope);
    expect(out.find((r) => r.id === "g1")?.score).toBe(14);
    expect(out.find((r) => r.id === "n1")?.score).toBe(7);
    expect(overlayGrades(rows, [], scope)).toBe(rows);
  });
  it("n'affiche pas les saisies d'une autre classe ou en conflit", () => {
    const other = { ...gi("x", 5), payload: { ...gi("x", 5).payload, class_id: "c2" } };
    const conflict = { ...gi("y", 6, "m3"), status: "conflict" as const };
    expect(overlayGrades([], [other, conflict], scope)).toEqual([]);
  });
  it("présences : superpose la saisie locale", () => {
    const out = overlayAttendance([{ id: "r1", student_id: "s1", status: "present" }], [att("a", "absent")], { classId: "c1", date: "2026-12-08" });
    expect(out[0].status).toBe("absent");
    expect(overlayAttendance([], [att("a", "retard")], { classId: "c1", date: "2026-12-08" }).length).toBe(1);
    expect(overlayAttendance([], [att("a", "retard")], { classId: "c1", date: "2026-12-09" }).length).toBe(0);
  });
  it("présences : dernier écrit gagne", () => {
    expect(serverIsNewer("2026-12-08T11:00:00Z", "2026-12-08T10:00:00Z")).toBe(true);
    expect(serverIsNewer("2026-12-08T09:00:00Z", "2026-12-08T10:00:00Z")).toBe(false);
    expect(serverIsNewer(null, "2026-12-08T10:00:00Z")).toBe(false);
  });
});
