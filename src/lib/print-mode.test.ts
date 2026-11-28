import { describe, expect, test } from "bun:test";
import { withPrintMode } from "./print-mode";

describe("mode d'impression", () => {
  const html = "<!doctype html><html><head><title>Reçu</title></head><body>x</body></html>";
  test("couleur : le document est inchangé", () => {
    expect(withPrintMode(html, "color")).toBe(html);
  });
  test("noir et blanc : le style est inséré dans <head>, une seule fois", () => {
    const out = withPrintMode(html, "bw");
    expect(out).toContain('id="mbg-bw"');
    expect(out.indexOf("mbg-bw") < out.indexOf("</head>")).toBe(true);
    expect(out.split("mbg-bw").length).toBe(2);
  });
  test("noir et blanc sans <head> : le style est placé en tête", () => {
    expect(withPrintMode("<p>a</p>", "bw").startsWith("<style")).toBe(true);
  });
});
