import { describe, expect, it } from "vitest";
import { freeAccessMessage, freeAccessState, formatFreeUntil } from "./free-access";

describe("free-access", () => {
  it("message sans date de fin", () => {
    expect(freeAccessMessage(null)).toContain("Aucun forfait ni cotisation à payer.");
    expect(freeAccessMessage(null)).not.toContain("jusqu'au");
  });
  it("message avec date de fin", () => {
    expect(freeAccessMessage("2027-06-30")).toContain("jusqu'au");
    expect(freeAccessMessage("2027-06-30")).toContain("2027");
  });
  it("date invalide ou absente", () => {
    expect(formatFreeUntil(null)).toBe(null);
    expect(formatFreeUntil("pas-une-date")).toBe(null);
  });
  it("état : en cours, expiré, retiré", () => {
    expect(freeAccessState({ active: true, effective: true })).toBe("active");
    expect(freeAccessState({ active: true, effective: false })).toBe("expired");
    expect(freeAccessState({ active: false, effective: false })).toBe("revoked");
  });
});
