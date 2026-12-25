/** Mode d'évaluation de la Maternelle, choisi par l'école (schools.maternelle_grading). */
export type MaternelleGrading = "notes" | "appreciations" | "both";

export const GRADING_MODE_LABELS: Record<MaternelleGrading, string> = {
  notes: "Par notes sur 10 (par matière)",
  appreciations: "Par appréciations (acquis / en cours / à travailler)",
  both: "Les deux (bulletin mixte)",
};

export function normalizeGradingMode(v: unknown): MaternelleGrading {
  return v === "notes" || v === "appreciations" ? v : "both";
}

/** Une classe peut-elle recevoir des notes chiffrées ? (Maternelle en mode « appréciations » : non.) */
export function classAllowsNumericGrades(level: string | null | undefined, mode: MaternelleGrading): boolean {
  return !(mode === "appreciations" && /maternelle/i.test(level ?? ""));
}
