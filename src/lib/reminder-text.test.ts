import { describe, expect, it } from "vitest";
import { fillReminder, REMINDER_TEMPLATE } from "./reminder-text";

describe("reminder-text", () => {
  it("remplit école, élève et montant", () => {
    const t = fillReminder(REMINDER_TEMPLATE, { ecole: "École Les Palmiers", eleve: "Mariama Diallo", reste: 450000 });
    expect(t.startsWith("École Les Palmiers\nBonjour,")).toBe(true);
    expect(t).toContain("un solde de 450 000 GNF");
    expect(t).toContain("scolarité de Mariama Diallo.");
    expect(t.length).toBeLessThan(300);
    expect(t).not.toMatch(/\{/);
  });
  it("sans nom d'école", () => {
    expect(fillReminder("{ecole}", { eleve: "A", reste: 1 })).toBe("l'établissement");
  });
});
