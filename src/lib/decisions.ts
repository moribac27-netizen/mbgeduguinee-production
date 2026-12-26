/**
 * Décision d'admission et mention calculées automatiquement par le logiciel, élève par élève, à partir de
 * la moyenne. Seuils exprimés sur 20 (un barème /10 est doublé avant comparaison), réglables par école
 * (schools.decision_rules). Il n'y a pas de décision manuelle : une seule règle, la même pour tous.
 */
export interface DecisionRules {
  pass: number;          // moyenne (sur 20) à partir de laquelle l'élève est admis
  felicitations: number;
  encouragements: number;
  warning: number;       // en dessous : avertissement travail
}

export const DEFAULT_DECISION_RULES: DecisionRules = { pass: 10, felicitations: 14, encouragements: 12, warning: 8 };

export function normalizeDecisionRules(raw: unknown): DecisionRules {
  const out: DecisionRules = { ...DEFAULT_DECISION_RULES };
  if (raw && typeof raw === "object") {
    for (const k of Object.keys(out) as (keyof DecisionRules)[]) {
      const n = Number((raw as Record<string, unknown>)[k]);
      if (Number.isFinite(n) && n >= 0 && n <= 20) out[k] = n;
    }
  }
  // Cohérence : warning <= encouragements <= felicitations
  if (out.encouragements > out.felicitations) out.encouragements = out.felicitations;
  if (out.warning > out.encouragements) out.warning = out.encouragements;
  return out;
}

export const isExamClass = (name: string) => /terminale|3[èe]me|cm2|(^|\s)10\s*(e|è|em|ème|eme)\b/i.test(name);
const isMaternelle = (s: string) => /maternelle/i.test(s);

/** `label` = nom de la classe + niveau (ex. « 3ème A Collège »). Décision tranchée : admis ou non. */
export function proposeDecision(avg: number | null, label: string, max: 10 | 20 = 20, rules: DecisionRules = DEFAULT_DECISION_RULES): string {
  if (avg == null) return "—";
  const n = max === 10 ? avg * 2 : avg;
  const ok = n >= rules.pass;
  if (isMaternelle(label)) return ok ? "Admis(e) en classe supérieure" : "Maintien en section";
  if (isExamClass(label)) return ok ? "Admis(e) — autorisé(e) à composer" : "Non admis(e) — redouble la classe";
  return ok ? "Admis(e) en classe supérieure" : "Non admis(e) — redouble la classe";
}

export function mentionFor(avg: number | null, label: string, max: 10 | 20 = 20, rules: DecisionRules = DEFAULT_DECISION_RULES): string | null {
  if (avg == null || isMaternelle(label)) return null;
  const n = max === 10 ? avg * 2 : avg;
  if (n >= rules.felicitations) return "Félicitations";
  if (n >= rules.encouragements) return "Encouragements";
  if (n < rules.warning) return "Avertissement travail";
  return null;
}

/**
 * Décision affichée selon la période : l'admission se tranche sur la moyenne de l'année complète
 * (« ANNUAL »). Sur un bulletin de trimestre ou de semestre, on indique seulement qu'elle viendra en fin d'année.
 */
export function decisionForPeriod(period: string, avg: number | null, label: string, max: 10 | 20 = 20, rules: DecisionRules = DEFAULT_DECISION_RULES): string {
  if (avg == null) return "—";
  return period === "ANNUAL" ? proposeDecision(avg, label, max, rules) : "Décision d'admission : en fin d'année";
}
