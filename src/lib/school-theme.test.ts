import { describe, expect, it } from "vitest";
import { LEGACY_DOCUMENT_PALETTE, contrastRatio, darkenForText, documentPalette, normalizeHex, readableOn, resolveSchoolTheme, themeCssVars, DEFAULT_THEME } from "./school-theme";

describe("school-theme", () => {
  it("normalise les codes HEX", () => {
    expect(normalizeHex("#1E40AF")).toBe("#1e40af");
    expect(normalizeHex("abc")).toBe("#aabbcc");
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex("rouge")).toBeNull();
    expect(normalizeHex(null)).toBeNull();
  });
  it("retombe sur les valeurs par défaut", () => {
    const t = resolveSchoolTheme({ theme_primary: "nimporte", theme_secondary: null });
    expect(t.primary).toBe(DEFAULT_THEME.primary);
    expect(t.custom).toBe(false);
    expect(themeCssVars(t)).toEqual({});
  });
  it("garantit le contraste du texte", () => {
    expect(readableOn("#ffeb3b")).toBe("#0a0a0a");
    expect(readableOn("#0b57d0")).toBe("#ffffff");
    const jaune = darkenForText("#ffeb3b");
    expect(contrastRatio(jaune, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    const vars = themeCssVars(resolveSchoolTheme({ theme_primary: "#ffeb3b" }));
    expect(contrastRatio(vars["--primary"], vars["--primary-foreground"])).toBeGreaterThanOrEqual(4.5);
  });
  it("garde des fonds de document clairs", () => {
    const p = documentPalette({ theme_primary: "#000000", theme_secondary: "#ff0000", theme_accent: "#00ff00" });
    expect(contrastRatio(p.soft, "#ffffff")).toBeLessThan(1.3);
    expect(contrastRatio(p.accent, p.accentText)).toBeGreaterThanOrEqual(4.5);
  });
  it("garde l'aspect historique sans couleurs choisies", () => {
    expect(documentPalette({})).toEqual(LEGACY_DOCUMENT_PALETTE);
    expect(documentPalette(null).accent).toBe("#1f6f5c");
  });
  it("ne touche pas aux fonds en mode sombre", () => {
    const vars = themeCssVars(resolveSchoolTheme({ theme_primary: "#1e40af" }), true);
    expect(vars["--secondary"]).toBeUndefined();
    expect(vars["--sidebar"]).toBeUndefined();
  });
});
