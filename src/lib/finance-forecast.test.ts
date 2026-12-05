import { describe, expect, test } from "bun:test";
import { addMonths, collectionScenarios, lastCompleteMonths, monthlyTotals, monthsLeftInYear, monthsToCollect } from "./finance-forecast";

describe("prévisions financières", () => {
  test("mois", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -2)).toBe("2025-11");
    expect(monthsLeftInYear("2026-12-05")).toBe(6); // jan→juin
    expect(monthsLeftInYear("2027-06-10")).toBe(0);
    expect(monthsLeftInYear("2026-09-02")).toBe(9);
  });
  test("totaux par mois", () => {
    const m = monthlyTotals([{ date: "2026-10-03", amount: 100 }, { date: "2026-10-20", amount: "50" }, { date: null, amount: 5 }]);
    expect(m.get("2026-10")).toBe(150);
  });
  test("historique insuffisant : aucune prévision", () => {
    expect(lastCompleteMonths(new Map(), "2026-12-05", null).ok).toBe(false);
    expect(lastCompleteMonths(new Map(), "2026-12-05", "2026-11-06").ok).toBe(false);
  });
  test("3 mois complets de suivi : prévision permise, mois sans paiement = vrai zéro", () => {
    const t = new Map([["2026-09", 100], ["2026-11", 300]]);
    const h = lastCompleteMonths(t, "2026-12-05", "2026-09-10");
    expect(h.ok).toBe(true);
    expect(h.months).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(h.values).toEqual([100, 0, 300]);
  });
  test("scénarios plafonnés au restant dû", () => {
    const s = collectionScenarios(1000, 500, [100, 200, 300], 6);
    expect(s.prudent).toBe(1500); // 100*6=600 > 500 → plafonné
    expect(s.moyen).toBe(1500);
    expect(s.avgMonthly).toBe(200);
    const t = collectionScenarios(1000, 5000, [100, 200, 300], 6);
    expect(t.prudent).toBe(1600); expect(t.moyen).toBe(2200); expect(t.optimiste).toBe(2800);
  });
  test("mois pour tout encaisser", () => {
    expect(monthsToCollect(1000, 300)).toBe(4);
    expect(monthsToCollect(0, 0)).toBe(0);
    expect(monthsToCollect(100, 0)).toBeNull();
  });
});
