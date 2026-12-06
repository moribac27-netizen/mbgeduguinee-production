import { describe, expect, it } from "vitest";
import { COMPANY, companyMailto, companyMapUrl, companyTel, companyWhatsapp } from "./company";

describe("coordonnées de la plateforme", () => {
  it("construit des liens fonctionnels", () => {
    expect(companyMailto()).toBe("mailto:mbgeduguinee@gmail.com");
    expect(companyTel()).toBe("tel:+224628499812");
    expect(companyWhatsapp()).toBe("https://wa.me/224628499812");
    expect(companyMapUrl()).toContain("Matoto");
    expect(COMPANY.email).toContain("@");
  });
});
