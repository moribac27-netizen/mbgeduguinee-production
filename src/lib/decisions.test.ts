import { describe, it, expect } from "vitest";
import { proposeDecision, decisionForPeriod, mentionFor, normalizeDecisionRules } from "./decisions";

describe("décision d'admission tranchée par le logiciel", () => {
  it("maternelle (/10)", () => {
    expect(proposeDecision(5, "PS Maternelle", 10)).toBe("Admis(e) en classe supérieure");
    expect(proposeDecision(4.9, "PS Maternelle", 10)).toBe("Maintien en section");
  });
  it("primaire /10 = seuil doublé", () => {
    expect(proposeDecision(5, "CE1 Primaire", 10)).toBe("Admis(e) en classe supérieure");
    expect(proposeDecision(4.5, "CE1 Primaire", 10)).toMatch(/redouble/);
  });
  it("classe d'examen", () => {
    expect(proposeDecision(10, "3ème A Collège", 20)).toBe("Admis(e) — autorisé(e) à composer");
    expect(proposeDecision(9.99, "Terminale Lycée", 20)).toMatch(/redouble/);
    expect(proposeDecision(5, "CM2 Primaire", 10)).toBe("Admis(e) — autorisé(e) à composer");
  });
  it("sans moyenne : aucune décision", () => {
    expect(proposeDecision(null, "7ème Collège")).toBe("—");
  });
  it("mentions et seuil réglable", () => {
    expect(mentionFor(15, "7ème Collège")).toBe("Félicitations");
    expect(mentionFor(13, "7ème Collège")).toBe("Encouragements");
    expect(mentionFor(7, "7ème Collège")).toBe("Avertissement travail");
    expect(mentionFor(10, "7ème Collège")).toBeNull();
    expect(mentionFor(15, "PS Maternelle", 10)).toBeNull();
    expect(proposeDecision(9, "7ème Collège", 20, normalizeDecisionRules({ pass: 9 }))).toBe("Admis(e) en classe supérieure");
  });
});

describe("décision selon la période", () => {
  it("tranchée seulement sur l'année complète", () => {
    expect(decisionForPeriod("T1", 5, "7ème Collège")).toMatch(/fin d'année/);
    expect(decisionForPeriod("ANNUAL", 5, "7ème Collège")).toMatch(/redouble/);
    expect(decisionForPeriod("ANNUAL", 12, "7ème Collège")).toBe("Admis(e) en classe supérieure");
    expect(decisionForPeriod("T1", null, "7ème Collège")).toBe("—");
  });
});
