import { describe, expect, test } from "bun:test";
import { fileProblem, safeName, storagePath, isLate, submissionStatus, parseScore, MAX_FILE_BYTES } from "./elearning";

describe("e-learning", () => {
  test("fichiers : taille et type", () => {
    expect(fileProblem({ size: 1000, type: "application/pdf" })).toBeNull();
    expect(fileProblem({ size: MAX_FILE_BYTES + 1, type: "application/pdf" })).toContain("10 Mo");
    expect(fileProblem({ size: 0, type: "application/pdf" })).toContain("vide");
    expect(fileProblem({ size: 10, type: "application/x-msdownload" })).toContain("non accepté");
  });
  test("nom de fichier et chemin", () => {
    expect(safeName("Cours d'été n°1 (final).pdf")).toBe("Cours_d_ete_n_1_final_.pdf");
    expect(safeName("../../etc/passwd")).not.toContain("/");
    expect(storagePath("S", "C", "U", "a b.pdf")).toBe("S/C/U-a_b.pdf");
  });
  test("retard et statuts", () => {
    expect(isLate("2026-12-10T10:00:00Z", "2026-12-10T09:00:00Z")).toBe(true);
    expect(isLate("2026-12-10T08:00:00Z", "2026-12-10T09:00:00Z")).toBe(false);
    expect(isLate("2026-12-10T08:00:00Z", null)).toBe(false);
    expect(submissionStatus(null)).toBe("non_rendu");
    expect(submissionStatus({ submitted_at: "2026-12-10T08:00:00Z", score: null }, "2026-12-10T09:00:00Z")).toBe("rendu");
    expect(submissionStatus({ submitted_at: "2026-12-11T08:00:00Z", score: null }, "2026-12-10T09:00:00Z")).toBe("rendu_en_retard");
    expect(submissionStatus({ submitted_at: "2026-12-11T08:00:00Z", score: 0 }, "2026-12-10T09:00:00Z")).toBe("corrige");
  });
  test("note selon le barème", () => {
    expect(parseScore("15,5", 20)).toEqual({ ok: true, value: 15.5 });
    expect(parseScore("", 20)).toEqual({ ok: true, value: null });
    expect(parseScore("21", 20).ok).toBe(false);
    expect(parseScore("abc", 20).ok).toBe(false);
    expect(parseScore("-1", 20).ok).toBe(false);
  });
});
