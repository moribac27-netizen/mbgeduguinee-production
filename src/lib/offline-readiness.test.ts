import { describe, expect, it } from "vitest";
import { readinessVerdict } from "./offline-readiness";

const NOW = 1_800_000_000_000;
const base = { swActive: true, pages: 10, assets: 50, dataEntries: 20, lastOnlineAt: NOW - 86_400_000 };

describe("readinessVerdict", () => {
  it("prêt : application, pages, données et validation récente", () => {
    const v = readinessVerdict(base, NOW);
    expect(v.level).toBe("ready");
    expect(v.missing.length).toBe(0);
    expect(v.daysLeft).toBe(6);
  });
  it("pas prêt sans service worker", () => {
    expect(readinessVerdict({ ...base, swActive: false }, NOW).level).toBe("not-ready");
  });
  it("partiel si peu de pages mais des données", () => {
    const v = readinessVerdict({ ...base, pages: 1 }, NOW);
    expect(v.level).toBe("partial");
    expect(v.missing.length).toBe(1);
  });
  it("pas prêt sans aucune donnée conservée", () => {
    expect(readinessVerdict({ ...base, dataEntries: 0 }, NOW).level).toBe("not-ready");
  });
  it("délai de 7 jours dépassé : reconnexion demandée", () => {
    const v = readinessVerdict({ ...base, lastOnlineAt: NOW - 8 * 86_400_000 }, NOW);
    expect(v.level).toBe("partial");
    expect(v.daysLeft).toBe(0);
  });
  it("jamais validé en ligne", () => {
    const v = readinessVerdict({ ...base, lastOnlineAt: null }, NOW);
    expect(v.level).not.toBe("ready");
    expect(v.daysLeft).toBe(null);
  });
});
