/**
 * Passage de rentrée : logique pure (aucun accès réseau), testable.
 *
 * À partir de la décision annuelle de chaque élève (moyenne de l'année et seuil de l'école) et, pour les classes
 * d'examen national (CM2, 10ème, Terminale), du résultat de l'examen, on propose : passer en classe supérieure,
 * redoubler, quitter l'école, ou attendre. Rien n'est appliqué ici : le directeur vérifie puis valide.
 */
import { DEFAULT_DECISION_RULES, type DecisionRules } from "@/lib/decisions";

export type RolloverAction = "promote" | "repeat" | "exit" | "pending";

export interface RolloverClass { id: string; name: string; level?: string | null }

/** Position dans l'échelle des classes (Petite Section = 0 … Terminale = 15). null = classe non reconnue. */
export const RUNG = { PS: 0, MS: 1, GS: 2, CP1: 3, CP2: 4, CE1: 5, CE2: 6, CM1: 7, CM2: 8, E7: 9, E8: 10, E9: 11, E10: 12, E11: 13, E12: 14, TLE: 15 } as const;
/** Classes d'examen national : CM2 (entrée en 7ème), 10ème (BEPC), Terminale (baccalauréat). */
export const EXAM_RUNGS: number[] = [RUNG.CM2, RUNG.E10, RUNG.TLE];

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** « 7ème A » → { rung: 9, suffix: "a" } ; « 11e Année Série Litteraire » → { rung: 13, suffix: "serie litteraire" }. */
export function parseClassName(name: string): { rung: number | null; suffix: string } {
  const n = norm(name);
  const table: Array<[RegExp, number]> = [
    [/^petite\s*section|^p\s*section|^ps\b/, RUNG.PS],
    [/^moyenne\s*section|^m\s*section|^ms\b/, RUNG.MS],
    [/^grande\s*section|^g\s*section|^gs\b/, RUNG.GS],
    [/^cp\s*1\b/, RUNG.CP1], [/^cp\s*2\b/, RUNG.CP2],
    [/^ce\s*1\b/, RUNG.CE1], [/^ce\s*2\b/, RUNG.CE2],
    [/^cm\s*1\b/, RUNG.CM1], [/^cm\s*2\b/, RUNG.CM2],
    [/^terminale\b|^tle\b/, RUNG.TLE],
  ];
  for (const [re, rung] of table) {
    const m = n.match(re);
    if (m) return { rung, suffix: cleanSuffix(n.slice(m[0].length)) };
  }
  const m = n.match(/^(7|8|9|10|11|12)\s*(?:e|em|eme)\b/);
  if (m) return { rung: RUNG.E7 + (Number(m[1]) - 7), suffix: cleanSuffix(n.slice(m[0].length)) };
  return { rung: null, suffix: "" };
}
function cleanSuffix(s: string): string {
  return s.replace(/\bannee\b/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

export const isExamRung = (rung: number | null) => rung != null && EXAM_RUNGS.includes(rung);

export interface NextClass { toClassId: string | null; leaves: boolean }

/**
 * Classe suivante : même section (A, B, série…) au rang supérieur ; à défaut, l'unique classe de ce rang.
 * Aucune classe plus haute dans l'école et classe d'examen → l'élève quitte l'école (leaves). Sinon null = à choisir.
 */
export function nextClassFor(cls: RolloverClass, classes: RolloverClass[]): NextClass {
  const cur = parseClassName(cls.name);
  if (cur.rung == null) return { toClassId: null, leaves: false };
  const parsed = classes.map((c) => ({ c, p: parseClassName(c.name) }));
  const atNext = parsed.filter((x) => x.p.rung === cur.rung! + 1);
  if (atNext.length) {
    const same = atNext.filter((x) => x.p.suffix === cur.suffix);
    if (same.length === 1) return { toClassId: same[0].c.id, leaves: false };
    if (atNext.length === 1) return { toClassId: atNext[0].c.id, leaves: false };
    return { toClassId: null, leaves: false };
  }
  const anyHigher = parsed.some((x) => x.p.rung != null && x.p.rung > cur.rung!);
  if (!anyHigher && (isExamRung(cur.rung) || cur.rung === RUNG.TLE)) return { toClassId: null, leaves: true };
  return { toClassId: null, leaves: false };
}

export type ExamResult = "Admis" | "Ajourné";

export interface StudentPlan { action: RolloverAction; toClassId: string | null; reason: string }

export function planStudent(opts: {
  cls: RolloverClass;
  classes: RolloverClass[];
  /** Moyenne de l'année sur le barème de la classe (/10 ou /20), null si aucune note. */
  avg: number | null;
  max: 10 | 20;
  examResult?: ExamResult | null;
  rules?: DecisionRules;
}): StudentPlan {
  const { cls, classes, avg, max, examResult = null, rules = DEFAULT_DECISION_RULES } = opts;
  const { rung } = parseClassName(cls.name);
  const next = nextClassFor(cls, classes);
  const promoted = (): StudentPlan =>
    next.leaves ? { action: "exit", toClassId: null, reason: "Dernière classe de l'école : quitte l'école" }
    : next.toClassId ? { action: "promote", toClassId: next.toClassId, reason: "Passe en classe supérieure" }
    : { action: "pending", toClassId: null, reason: "Classe supérieure introuvable : à choisir" };

  if (isExamRung(rung)) {
    if (examResult === "Admis") return promoted();
    if (examResult === "Ajourné") return { action: "repeat", toClassId: null, reason: "Ajourné(e) à l'examen : redouble la classe" };
    return { action: "pending", toClassId: null, reason: "Résultat de l'examen national attendu" };
  }
  const isMaternelle = /maternelle/i.test(cls.level ?? "") || (rung != null && rung <= RUNG.GS);
  if (avg == null) {
    return isMaternelle ? promoted() : { action: "pending", toClassId: null, reason: "Aucune note enregistrée pour l'année" };
  }
  const on20 = max === 10 ? avg * 2 : avg;
  if (on20 >= rules.pass) return promoted();
  return { action: "repeat", toClassId: null, reason: isMaternelle ? "Maintien en section" : "Moyenne sous le seuil d'admission : redouble" };
}

/** Année scolaire suivante : « 2026-2027 » → « 2027-2028 ». */
export function nextAcademicYear(year: string): string {
  const a = Number(year.slice(0, 4));
  return `${a + 1}-${a + 2}`;
}

/** Année à clôturer par défaut : avant la rentrée (juin–août) c'est l'année en cours, après c'est la précédente. */
export function yearToClose(current: string, month: number): string {
  if (month >= 9) return `${Number(current.slice(0, 4)) - 1}-${Number(current.slice(0, 4))}`;
  return current;
}
