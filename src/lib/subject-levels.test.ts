import { describe, it, expect } from "vitest";
import { subjectsForLevel, reportSubjects, subjectAppliesToLevel, normalizeLevels, levelsLabel } from "./subject-levels";

const subs = [
  { id: "a", levels: [] as string[] },
  { id: "b", levels: ["Collège", "Lycée"] },
  { id: "c", levels: ["Primaire"] },
];

describe("matières par niveau", () => {
  it("niveaux vides = tous les niveaux", () => {
    expect(subjectAppliesToLevel(subs[0], "Lycée")).toBe(true);
    expect(subjectAppliesToLevel({ levels: null }, "Lycée")).toBe(true);
  });
  it("saisie : masque les matières d'un autre niveau", () => {
    expect(subjectsForLevel(subs, "Primaire").map((s) => s.id)).toEqual(["a", "c"]);
    expect(subjectsForLevel(subs, "Collège").map((s) => s.id)).toEqual(["a", "b"]);
  });
  it("bulletin : masque hors niveau, garde les notées, n'affiche pas les non précisées sans note", () => {
    expect(reportSubjects(subs, ["Collège"], []).map((s) => s.id)).toEqual(["b"]);
    expect(reportSubjects(subs, ["Collège"], [{ subject_id: "a" }]).map((s) => s.id)).toEqual(["a", "b"]);
    expect(reportSubjects(subs, ["Collège"], [{ subject_id: "c" }]).map((s) => s.id)).toEqual(["b", "c"]);
  });
  it("résultats multi-niveaux : union", () => {
    expect(reportSubjects(subs, ["Collège", "Lycée"], []).map((s) => s.id)).toEqual(["b"]);
  });
  it("normalisation et libellé", () => {
    expect(normalizeLevels(["Lycée", "x", "Collège", "Lycée"])).toEqual(["Collège", "Lycée"]);
    expect(levelsLabel(subs[0])).toBe("Tous les niveaux");
    expect(levelsLabel(subs[1])).toBe("Collège, Lycée");
  });
});

import { levelCoefficient, atLevelCoefficient } from "./subject-levels";
describe("coefficient par niveau", () => {
  const m = { id: "m", coefficient: 2, level_coefficients: { "Collège": 3 } };
  it("niveau défini, sinon coefficient général", () => {
    expect(levelCoefficient(m, "Collège")).toBe(3);
    expect(levelCoefficient(m, "Primaire")).toBe(2);
    expect(levelCoefficient({ coefficient: 2 }, "Collège")).toBe(2);
    expect(atLevelCoefficient(m, "Primaire")).toBe(m);
    expect(atLevelCoefficient(m, "Collège").coefficient).toBe(3);
  });
});

import { overallFromGrades } from "./rankings";
describe("moyenne élève (parent/élève/fiches) = règle du bulletin", () => {
  it("coefficients de matières et types d'évaluation", () => {
    const g = [
      { subject_id: "m", period: "T1", evaluation_type: "composition", score: 14, subjects: { name: "Maths", coefficient: 3 } },
      { subject_id: "m", period: "T1", evaluation_type: "devoir", score: 8, subjects: { name: "Maths", coefficient: 3 } },
      { subject_id: "e", period: "T1", evaluation_type: "composition", score: 10, subjects: { name: "EPS", coefficient: 1 } },
    ];
    const r = overallFromGrades(g, { composition: 2, devoir: 1 });
    // Maths = (14*2+8)/3 = 12 ; EPS = 10 ; (12*3 + 10*1)/4 = 11.5
    expect(r.overall).toBeCloseTo(11.5, 5);
  });
});
