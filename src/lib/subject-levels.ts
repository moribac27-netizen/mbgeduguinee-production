/**
 * Matières par niveau. `subjects.levels` (text[]) liste les niveaux où la matière est
 * enseignée ; vide = non précisé (la matière reste proposée partout, comme avant).
 * Source unique des règles « quelle matière pour quelle classe » : saisie des notes,
 * bulletins, résultats. La même règle est imposée en base (trigger SUBJECT_NOT_IN_LEVEL).
 */
export const SUBJECT_LEVELS = ["Maternelle", "Primaire", "Collège", "Lycée"] as const;
export type SubjectLevel = (typeof SUBJECT_LEVELS)[number];

type S = { id: string; levels?: string[] | null };

export function subjectLevels(s: { levels?: string[] | null }): string[] {
  return Array.isArray(s.levels) ? s.levels : [];
}

/** Vrai si la matière est enseignée à ce niveau (niveaux non précisés = tous). */
export function subjectAppliesToLevel(s: { levels?: string[] | null }, level?: string | null): boolean {
  const l = subjectLevels(s);
  if (l.length === 0 || !level) return true;
  return l.includes(level);
}

/** Matières proposées à la saisie pour une classe d'un niveau donné. */
export function subjectsForLevel<T extends S>(subjects: T[], level?: string | null): T[] {
  return subjects.filter((s) => subjectAppliesToLevel(s, level));
}

/**
 * Matières à afficher sur bulletins / résultats pour un ou plusieurs niveaux :
 * - une matière réservée à d'autres niveaux est masquée ;
 * - une matière sans niveau précisé n'apparaît que si au moins une note existe ;
 * - une matière déjà notée est toujours conservée (aucune note existante ne disparaît).
 */
export function reportSubjects<T extends S>(
  subjects: T[],
  levels: (string | null | undefined)[],
  grades: { subject_id: string }[],
): T[] {
  const graded = new Set(grades.map((g) => g.subject_id));
  const lv = levels.filter(Boolean) as string[];
  return subjects.filter((s) => {
    if (graded.has(s.id)) return true;
    const own = subjectLevels(s);
    if (own.length === 0) return false;
    return lv.length === 0 || lv.some((l) => own.includes(l));
  });
}

/** Normalise une liste de niveaux saisie (ordre canonique, sans doublon ni valeur inconnue). */
export function normalizeLevels(levels: string[]): SubjectLevel[] {
  return SUBJECT_LEVELS.filter((l) => levels.includes(l));
}

export function levelsLabel(s: { levels?: string[] | null }): string {
  const l = subjectLevels(s);
  return l.length === 0 || l.length === SUBJECT_LEVELS.length ? "Tous les niveaux" : l.join(", ");
}

/**
 * Coefficient par niveau : `level_coefficients` = { "Collège": 3, "Primaire": 2 }.
 * Absent pour un niveau => coefficient général de la matière (aucun changement pour l'existant).
 */
export function levelCoefficient(s: { coefficient?: any; level_coefficients?: any }, level?: string | null): number {
  const base = Number(s.coefficient);
  const m = s.level_coefficients;
  if (level && m && typeof m === "object") {
    const v = Number((m as Record<string, unknown>)[level]);
    if (Number.isFinite(v) && v > 0) return v;
  }
  return base;
}

/** Copie de la matière dont `coefficient` est celui du niveau demandé. */
export function atLevelCoefficient<T extends { coefficient?: any; level_coefficients?: any }>(s: T, level?: string | null): T {
  const c = levelCoefficient(s, level);
  return c === Number(s.coefficient) ? s : { ...s, coefficient: c };
}
