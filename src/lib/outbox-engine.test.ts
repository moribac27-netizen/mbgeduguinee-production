import { describe, expect, it } from "vitest";
import { sendOne } from "./outbox-engine";
import type { AttendanceItem, GradeInsertItem, GradeUpdateItem } from "./outbox-logic";

/** Faux client Supabase en mémoire : juste assez de l'API chaînée utilisée par le moteur. */
function fakeDb(seed: Record<string, any[]> = {}, opts: { failInsert?: any; failUpdate?: any; failSelect?: any; denyUpdate?: boolean } = {}) {
  const tables: Record<string, any[]> = { grades: [], student_attendance: [], ...seed };
  let n = 0;
  const from = (t: string) => {
    const filters: Array<[string, any]> = [];
    let mode: "select" | "update" = "select"; let patch: any = null; let single = false;
    const match = () => tables[t].filter((r) => filters.every(([k, v]) => r[k] === v));
    const run = () => {
      if (mode === "select") { if (opts.failSelect) return { data: null, error: opts.failSelect }; const m = match(); return { data: single ? (m[0] ?? null) : m, error: null }; }
      if (opts.failUpdate) return { data: null, error: opts.failUpdate };
      if (opts.denyUpdate) return { data: [], error: null };
      const m = match(); m.forEach((r) => { Object.assign(r, patch); r.updated_at = `v${++n}`; }); return { data: m.map((r) => ({ id: r.id })), error: null };
    };
    const b: any = {
      select: () => b, eq: (k: string, v: any) => (filters.push([k, v]), b), limit: () => b,
      maybeSingle: () => (single = true, Promise.resolve(run())),
      update: (p: any) => (mode = "update", patch = p, b),
      insert: (row: any) => {
        if (opts.failInsert) return Promise.resolve({ error: opts.failInsert });
        const dup = tables[t].find((r) => r.id === row.id || (t === "grades" && r.student_id === row.student_id && r.subject_id === row.subject_id && r.period === row.period && r.evaluation_type === row.evaluation_type));
        if (dup) return Promise.resolve({ error: { code: "23505", message: "duplicate key value" } });
        tables[t].push({ ...row, updated_at: `v${++n}` }); return Promise.resolve({ error: null });
      },
      then: (res: any, rej: any) => Promise.resolve(run()).then(res, rej),
    };
    return b;
  };
  return { tables, client: { from } };
}

const gi = (id = "n1", score = 12): GradeInsertItem => ({ id, kind: "grade_insert", createdAt: 1, status: "pending", label: "Notes 6e", payload: { student_id: "s1", subject_id: "m1", score, period: "T1", max_score: 20, evaluation_type: "composition", academic_year: "2026-2027", class_id: "c1" } });
const gu = (score: number, ver: string | null): GradeUpdateItem => ({ id: "u1", kind: "grade_update", createdAt: 1, status: "pending", label: "Notes 6e", payload: { grade_id: "g1", score, previous: 9, expected_updated_at: ver, student_id: "s1", subject_id: "m1", class_id: "c1", period: "T1", evaluation_type: "composition", academic_year: "2026-2027" } });
const att = (status = "absent", at = "2026-12-08T10:00:00Z"): AttendanceItem => ({ id: "a1", kind: "student_attendance", createdAt: 1, status: "pending", label: "Présence", payload: { student_id: "s1", class_id: "c1", date: "2026-12-08", status, justified: false, client_updated_at: at } });
const row = { id: "g1", student_id: "s1", subject_id: "m1", period: "T1", evaluation_type: "composition", academic_year: "2026-2027", score: 9, updated_at: "v0" };

describe("outbox-engine", () => {
  it("note créée avec l'identifiant de l'appareil", async () => {
    const d = fakeDb(); const r = await sendOne(gi(), d.client);
    expect(r).toEqual({ done: true }); expect(d.tables.grades[0].id).toBe("n1");
  });
  it("renvoi d'une note déjà envoyée : pas de doublon", async () => {
    const d = fakeDb(); await sendOne(gi(), d.client); const r = await sendOne(gi(), d.client);
    expect(r).toEqual({ done: true }); expect(d.tables.grades.length).toBe(1);
  });
  it("note déjà saisie par un autre : conflit avec la valeur du serveur", async () => {
    const d = fakeDb({ grades: [{ ...row, id: "other", score: 15 }] }); const r: any = await sendOne(gi("n1", 12), d.client);
    expect(r.done).toBe(false); expect(r.patch.status).toBe("conflict"); expect(r.patch.serverValue).toEqual({ id: "other", score: 15 });
  });
  it("note validée : refusée, saisie conservée", async () => {
    const d = fakeDb({}, { failInsert: { code: "P0001", hint: "grades_validated", message: "validées" } }); const r: any = await sendOne(gi(), d.client);
    expect(r.patch.status).toBe("rejected");
  });
  it("coupure réseau : on s'arrête sans rien perdre", async () => {
    const d = fakeDb({}, { failInsert: { message: "TypeError: Failed to fetch" } }); const r: any = await sendOne(gi(), d.client);
    expect(r).toEqual({ done: false, stop: true });
  });
  it("modification de note sans changement serveur : appliquée", async () => {
    const d = fakeDb({ grades: [{ ...row }] }); const r = await sendOne(gu(14, "v0"), d.client);
    expect(r).toEqual({ done: true }); expect(d.tables.grades[0].score).toBe(14);
  });
  it("modification de note changée entre-temps par un autre : conflit, rien d'écrasé", async () => {
    const d = fakeDb({ grades: [{ ...row, score: 11, updated_at: "v7" }] }); const r: any = await sendOne(gu(14, "v0"), d.client);
    expect(r.patch.status).toBe("conflict"); expect(d.tables.grades[0].score).toBe(11);
  });
  it("note supprimée entre-temps : refusée avec message", async () => {
    const r: any = await sendOne(gu(14, "v0"), fakeDb().client);
    expect(r.patch.status).toBe("rejected");
  });
  it("modification refusée par les droits (0 ligne) : conflit/refus, pas « envoyée »", async () => {
    const d = fakeDb({ grades: [{ ...row }] }, { denyUpdate: true }); const r: any = await sendOne(gu(14, "v0"), d.client);
    expect(r.done).toBe(false);
  });
  it("présence : création puis mise à jour", async () => {
    const d = fakeDb(); await sendOne(att("absent"), d.client);
    expect(d.tables.student_attendance.length).toBe(1);
    await sendOne({ ...att("present", "2026-12-08T11:00:00Z"), id: "a2" }, d.client);
    expect(d.tables.student_attendance.length).toBe(1); expect(d.tables.student_attendance[0].status).toBe("present");
  });
  it("présence : la saisie plus récente d'un autre appareil est conservée", async () => {
    const d = fakeDb({ student_attendance: [{ id: "x", student_id: "s1", date: "2026-12-08", status: "present", client_updated_at: "2026-12-08T12:00:00Z" }] });
    const r = await sendOne(att("absent", "2026-12-08T10:00:00Z"), d.client);
    expect(r).toEqual({ done: true }); expect(d.tables.student_attendance[0].status).toBe("present");
  });
});
