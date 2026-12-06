import { describe, it, expect } from "vitest";
import { subjectAverage, computeRanking, normalizeWeights, DEFAULT_EVAL_WEIGHTS } from "./rankings";

const g = (score: number, evaluation_type: string, period = "P1", subject_id = "m", student_id = "a") => ({ score, evaluation_type, period, subject_id, student_id });

describe("pondération des évaluations", () => {
  it("composition x2 : (10 + 2×16) / 3", () => {
    expect(subjectAverage([g(10, "devoir"), g(16, "composition")], DEFAULT_EVAL_WEIGHTS)).toBe(14);
  });
  it("sans pondération : moyenne simple", () => {
    expect(subjectAverage([g(10, "devoir"), g(16, "composition")])).toBe(13);
  });
  it("plusieurs périodes : moyenne des périodes", () => {
    expect(subjectAverage([g(10, "devoir", "P1"), g(16, "composition", "P1"), g(8, "composition", "P2")], DEFAULT_EVAL_WEIGHTS)).toBe(11);
  });
  it("type inconnu = poids 1, poids 0 ignoré, vide = null", () => {
    expect(subjectAverage([g(10, "oral"), g(20, "composition")], { composition: 0 })).toBe(10);
    expect(subjectAverage([])).toBe(null);
  });
  it("réglages invalides ignorés", () => {
    expect(normalizeWeights({ composition: "abc", devoir: 3 }).composition).toBe(2);
    expect(normalizeWeights({ devoir: 3 }).devoir).toBe(3);
  });
  it("classement utilise la pondération", () => {
    const students = [{ id: "a" }, { id: "b" }];
    const subs = [{ id: "m", coefficient: 1 }];
    const grades = [g(20, "devoir", "P1", "m", "a"), g(10, "composition", "P1", "m", "a"), g(10, "devoir", "P1", "m", "b"), g(14, "composition", "P1", "m", "b")];
    const r = computeRanking(students, grades, subs, 20, DEFAULT_EVAL_WEIGHTS);
    expect(r[0].student.id).toBe("a");
    expect(Math.round(r[0].avg! * 100) / 100).toBe(13.33);
  });
});

describe("classement — ex æquo et valeurs invalides", () => {
  it("donne le même rang aux moyennes identiques (1, 1, 3)", () => {
    const students = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const subjects = [{ id: "m", coefficient: 1 }];
    const grades = [
      { student_id: "a", subject_id: "m", score: 14.5, evaluation_type: "composition", period: "P1" },
      { student_id: "b", subject_id: "m", score: 14.5, evaluation_type: "composition", period: "P1" },
      { student_id: "c", subject_id: "m", score: 10, evaluation_type: "composition", period: "P1" },
    ];
    const r = computeRanking(students, grades, subjects, 20);
    expect(r.map((x) => x.rank)).toEqual([1, 1, 3]);
  });
  it("ignore un coefficient invalide (pas de NaN)", () => {
    const r = computeRanking([{ id: "a" }], [{ student_id: "a", subject_id: "m", score: 12, evaluation_type: "composition", period: "P1" }], [{ id: "m", coefficient: undefined }], 20);
    expect(r[0].avg).toBe(null);
    expect(r[0].rank).toBe(null);
  });
});
