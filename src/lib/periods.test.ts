import { describe, it, expect } from "vitest";
import { entryPeriods, bulletinPeriods, periodsFor, normalizeConfig, periodRank, periodLabel } from "./periods";

describe("périodes d'évaluation", () => {
  it("trimestres par défaut, semestres historiques conservés", () => {
    const c = normalizeConfig({ period_system: "trimester" });
    expect(entryPeriods(c).map((p) => p.v)).toEqual(["T1", "T2", "T3"]);
    expect(periodsFor("S1", c)).toEqual(["T1", "T2"]);
    expect(periodsFor("ANNUAL", c)).toEqual(["T1", "T2", "T3"]);
  });
  it("périodes de 2 mois réglables", () => {
    const c = normalizeConfig({ period_system: "bimester", period_count: 5 });
    expect(entryPeriods(c).map((p) => p.v)).toEqual(["P1", "P2", "P3", "P4", "P5"]);
    expect(periodsFor("ANNUAL", c)).toEqual(["P1", "P2", "P3", "P4", "P5"]);
    expect(periodsFor("P2", c)).toEqual(["P2"]);
    expect(bulletinPeriods(c).at(-1)?.v).toBe("ANNUAL");
  });
  it("nombre borné entre 2 et 8", () => {
    expect(normalizeConfig({ period_system: "bimester", period_count: 99 }).count).toBe(8);
    expect(normalizeConfig({ period_system: "bimester", period_count: 0 }).count).toBe(2);
  });
  it("semestres et ordre", () => {
    const c = normalizeConfig({ period_system: "semester" });
    expect(periodsFor("ANNUAL", c)).toEqual(["S1", "S2"]);
    expect(periodRank("P2")).toBeGreaterThan(periodRank("T3"));
    expect(periodLabel("P3")).toBe("Période 3");
  });
});
