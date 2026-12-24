import { describe, it, expect } from "vitest";
import { proposeDecision, mentionFor, normalizeDecisionRules } from "./decisions";

describe("décision de passage par niveau", () => {
  it("maternelle : jamais de redoublement automatique", () => {
    expect(proposeDecision(6, "PS Maternelle", 10)).toBe("Passe en classe supérieure");
    expect(proposeDecision(3, "PS Maternelle", 10)).toMatch(/Suivi renforcé/);
  });
  it("primaire /10 = seuils doublés", () => {
    expect(proposeDecision(5, "CE1 Primaire", 10)).toBe("Admis(e) en classe supérieure");
    expect(proposeDecision(4.25, "CE1 Primaire", 10)).toBe("Passage conditionnel");
    expect(proposeDecision(3, "CE1 Primaire", 10)).toMatch(/Redoublement/);
  });
  it("classe d'examen", () => {
    expect(proposeDecision(11, "3ème A Collège", 20)).toBe("Autorisé(e) à composer");
    expect(proposeDecision(5, "Terminale Lycée", 20)).toBe("Décision du conseil de classe");
    expect(proposeDecision(5, "CM2 Primaire", 10)).toBe("Autorisé(e) à composer");
  });
  it("mentions et seuils réglables", () => {
    expect(mentionFor(15, "7ème Collège")).toBe("Félicitations");
    expect(mentionFor(13, "7ème Collège")).toBe("Encouragements");
    expect(mentionFor(7, "7ème Collège")).toBe("Avertissement travail");
    expect(mentionFor(10, "7ème Collège")).toBeNull();
    expect(mentionFor(15, "PS Maternelle", 10)).toBeNull();
    expect(proposeDecision(9, "7ème Collège", 20, normalizeDecisionRules({ pass: 9 }))).toBe("Admis(e) en classe supérieure");
    expect(normalizeDecisionRules({ pass: 5, conditional: 9 }).conditional).toBe(5);
  });
});
