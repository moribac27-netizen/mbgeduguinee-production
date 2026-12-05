import { describe, expect, test } from "bun:test";
import { forecastStock, stockStatus } from "./stock";

const mv = (kind: string, q: number, d: string) => ({ kind, qty_delta: q, occurred_on: d });

describe("stocks", () => {
  test("statut", () => {
    expect(stockStatus(0, 5)).toBe("rupture");
    expect(stockStatus(5, 5)).toBe("bas");
    expect(stockStatus(6, 5)).toBe("ok");
  });
  test("pas de prévision sans assez d'historique", () => {
    expect(forecastStock(10, [mv("entree", 20, "2026-12-01"), mv("sortie", -5, "2026-12-02")], "2026-12-05").perDay).toBeNull();
    expect(forecastStock(10, [], "2026-12-05").perDay).toBeNull();
  });
  test("pas de prévision avec trop peu de sorties", () => {
    const m = [mv("entree", 100, "2026-09-01"), mv("sortie", -5, "2026-10-01")];
    expect(forecastStock(95, m, "2026-12-05").perDay).toBeNull();
  });
  test("consommation moyenne et jours restants", () => {
    // 90 jours de suivi, 45 unités sorties en 3 sorties → 0,5/jour ; 10 en stock → 20 jours
    const m = [mv("entree", 100, "2026-09-06"), mv("sortie", -15, "2026-10-01"), mv("sortie", -15, "2026-11-01"), mv("sortie", -15, "2026-12-01")];
    const f = forecastStock(10, m, "2026-12-04");
    expect(f.perDay).toBeCloseTo(0.5, 2);
    expect(f.daysLeft).toBe(20);
  });
});
