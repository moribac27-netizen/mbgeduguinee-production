import { describe, expect, it } from "vitest";
import { MAX_ENTRY_BYTES, entriesToEvict, isCacheableKey, isEntryFresh, makeEntry, shouldRestore } from "./offline-cache";

describe("offline-cache", () => {
  it("accepte les lectures scolaires autorisées", () => {
    expect(isCacheableKey(["students", "school-1"])).toBe(true);
    expect(isCacheableKey(["classes-lite", "x"])).toBe(true);
  });
  it("refuse paiements, finances, codes d'accès, super admin", () => {
    for (const k of ["payments", "finance-summary", "compta-journal", "salaries", "access-codes", "super-admin-x", "invoices"]) {
      expect(isCacheableKey([k])).toBe(false);
    }
  });
  it("refuse les clés inconnues ou vides", () => {
    expect(isCacheableKey(["inconnu"])).toBe(false);
    expect(isCacheableKey([])).toBe(false);
    expect(isCacheableKey(undefined)).toBe(false);
  });
  it("péremption à 7 jours", () => {
    const now = 10_000_000_000;
    expect(isEntryFresh(now - 6 * 86400_000, now)).toBe(true);
    expect(isEntryFresh(now - 8 * 86400_000, now)).toBe(false);
  });
  it("refuse une entrée trop volumineuse ou vide", () => {
    expect(makeEntry(["students"], "x".repeat(MAX_ENTRY_BYTES + 10))).toBeNull();
    expect(makeEntry(["students"], undefined)).toBeNull();
    expect(makeEntry(["students"], [{ id: 1 }])?.hash).toBe(JSON.stringify(["students"]));
  });
  it("évince les plus anciennes au-delà du plafond", () => {
    const all = [1, 2, 3, 4].map((n) => ({ hash: `h${n}`, updatedAt: n }));
    expect(entriesToEvict(all, 2).sort()).toEqual(["h1", "h2"]);
    expect(entriesToEvict(all, 10)).toEqual([]);
  });
  it("restaure sans écraser des données réelles", () => {
    expect(shouldRestore(undefined, [1])).toBe(true);
    expect(shouldRestore([], [1])).toBe(true); // « vide » dû à la coupure
    expect(shouldRestore(null, { a: 1 })).toBe(true);
    expect(shouldRestore([2], [1])).toBe(false); // données déjà présentes : intactes
    expect(shouldRestore([], [])).toBe(false);
    expect(shouldRestore(undefined, undefined)).toBe(false);
  });
});
