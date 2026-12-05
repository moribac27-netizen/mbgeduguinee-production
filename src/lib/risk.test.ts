import { describe, expect, test } from "bun:test";
import { dropoutRisk, failureRisk, paymentRisk, weekStart, worstLevel, yearElapsed } from "./risk";

describe("indicateurs de risque", () => {
  test("échec : données insuffisantes plutôt qu'inventées", () => {
    expect(failureRisk({ avgPct: 40, nGrades: 2, trendPct: null, failingSubjects: 3, nSubjects: 4 }).level).toBe("insuffisant");
    expect(failureRisk({ avgPct: null, nGrades: 10, trendPct: null, failingSubjects: 0, nSubjects: 0 }).level).toBe("insuffisant");
  });
  test("échec : niveaux selon la moyenne", () => {
    const base = { nGrades: 6, trendPct: null, failingSubjects: 0, nSubjects: 5 };
    expect(failureRisk({ ...base, avgPct: 40 }).level).toBe("eleve");
    expect(failureRisk({ ...base, avgPct: 50 }).level).toBe("moyen");
    expect(failureRisk({ ...base, avgPct: 70 }).level).toBe("faible");
  });
  test("échec : une forte baisse relève le niveau d'un cran, plafonné à élevé", () => {
    const base = { nGrades: 6, failingSubjects: 0, nSubjects: 5 };
    expect(failureRisk({ ...base, avgPct: 70, trendPct: -12 }).level).toBe("moyen");
    expect(failureRisk({ ...base, avgPct: 40, trendPct: -20 }).level).toBe("eleve");
  });
  test("abandon : absences non justifiées", () => {
    const base = { late: 0, feePct: null, afterFirstTerm: true };
    expect(dropoutRisk({ ...base, records: 5, unexcused: 5 }).level).toBe("insuffisant");
    expect(dropoutRisk({ ...base, records: 20, unexcused: 6 }).level).toBe("eleve");
    expect(dropoutRisk({ ...base, records: 20, unexcused: 3 }).level).toBe("moyen");
    expect(dropoutRisk({ ...base, records: 20, unexcused: 0 }).level).toBe("faible");
  });
  test("abandon : frais très peu payés aggravent un risque déjà présent, jamais un risque nul", () => {
    expect(dropoutRisk({ records: 20, unexcused: 3, late: 0, feePct: 10, afterFirstTerm: true }).level).toBe("eleve");
    expect(dropoutRisk({ records: 20, unexcused: 0, late: 0, feePct: 0, afterFirstTerm: true }).level).toBe("faible");
  });
  test("paiement", () => {
    expect(paymentRisk({ due: 0, pct: 0, yearElapsed: 0.5 }).level).toBe("insuffisant");
    expect(paymentRisk({ due: 100, pct: 10, yearElapsed: 0.5 }).level).toBe("eleve");
    expect(paymentRisk({ due: 100, pct: 10, yearElapsed: 0.05 }).level).toBe("moyen");
    expect(paymentRisk({ due: 100, pct: 40, yearElapsed: 0.5 }).level).toBe("moyen");
    expect(paymentRisk({ due: 100, pct: 80, yearElapsed: 0.5 }).level).toBe("faible");
  });
  test("outils", () => {
    expect(weekStart("2026-12-05")).toBe("2026-11-30");
    expect(weekStart("2026-11-30")).toBe("2026-11-30");
    expect(yearElapsed("2026-09-01")).toBe(0);
    expect(yearElapsed("2027-06-30")).toBe(1);
    expect(worstLevel(["faible", "eleve", "insuffisant"])).toBe("eleve");
    expect(worstLevel(["insuffisant"])).toBe("insuffisant");
  });
});
