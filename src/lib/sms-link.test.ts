import { describe, expect, it } from "vitest";
import { normalizeGnPhone, smsLink } from "./sms-link";

describe("sms-link", () => {
  it("complète l'indicatif 224", () => {
    expect(normalizeGnPhone("628 49 98 12")).toBe("224628499812");
    expect(normalizeGnPhone("00224628499812")).toBe("224628499812");
    expect(normalizeGnPhone("+224 628499812")).toBe("224628499812");
  });
  it("refuse un numéro invalide", () => {
    expect(normalizeGnPhone("123")).toBeNull();
    expect(normalizeGnPhone(null)).toBeNull();
    expect(smsLink("", "x")).toBeNull();
  });
  it("encode le message", () => {
    expect(smsLink("628499812", "Bonjour & merci")).toBe("sms:+224628499812?&body=Bonjour%20%26%20merci");
  });
});
