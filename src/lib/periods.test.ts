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

import { defaultWindows, windowsFor, periodStates } from "./periods";
describe("dates des périodes", () => {
  const c5 = normalizeConfig({ period_system: "bimester", period_count: 5 });
  it("5 périodes ≈ 2 mois, sans trou ni chevauchement", () => {
    const w = defaultWindows(c5, "2026-2027");
    expect(w.P1.start).toBe("2026-09-01");
    expect(w.P5.end).toBe("2027-06-30");
    const k = Object.values(w);
    for (let i = 1; i < k.length; i++) expect(Date.parse(k[i].start) - Date.parse(k[i - 1].end)).toBe(86400000);
  });
  it("dates de l'école prioritaires, invalides ignorées", () => {
    const w = windowsFor(c5, "2026-2027", { P1: { end: "2026-10-15" }, P2: { start: "n'importe quoi" } });
    expect(w.P1.end).toBe("2026-10-15");
    expect(w.P2.start).toBe(defaultWindows(c5, "2026-2027").P2.start);
  });
  it("statut selon la date", () => {
    const st = periodStates(defaultWindows(c5, "2026-2027"), "2026-12-03");
    expect(st.map((s) => s.status)).toEqual(["terminee", "en_cours", "avenir", "avenir", "avenir"]);
  });
});
