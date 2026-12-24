/**
 * Décision de passage et mention proposées sur le bulletin. Seuils exprimés sur 20 (un barème /10 est
 * doublé avant comparaison) et réglables par école (schools.decision_rules). La direction peut remplacer
 * la proposition automatique (table bulletin_decisions) : c'est le conseil de classe qui décide.
 */
export interface DecisionRules {
  pass: number;          // moyenne (sur 20) à partir de laquelle l'élève passe
  conditional: number;   // moyenne (sur 20) à partir de laquelle le passage est conditionnel
  felicitations: number;
  encouragements: number;
  warning: number;       // en dessous : avertissement travail
}

export const DEFAULT_DECISION_RULES: DecisionRules = { pass: 10, conditional: 8.5, felicitations: 14, encouragements: 12, warning: 8 };

export function normalizeDecisionRules(raw: unknown): DecisionRules {
  const out: DecisionRules = { ...DEFAULT_DECISION_RULES };
  if (raw && typeof raw === "object") {
    for (const k of Object.keys(out) as (keyof DecisionRules)[]) {
      const n = Number((raw as Record<string, unknown>)[k]);
      if (Number.isFinite(n) && n >= 0 && n <= 20) out[k] = n;
    }
  }
  // Cohérence : conditional <= pass, warning <= encouragements <= felicitations
  if (out.conditional > out.pass) out.conditional = out.pass;
  if (out.encouragements > out.felicitations) out.encouragements = out.felicitations;
  if (out.warning > out.encouragements) out.warning = out.encouragements;
  return out;
}

export const isExamClass = (name: string) => /terminale|3[èe]me|cm2/i.test(name);
const isMaternelle = (s: string) => /maternelle/i.test(s);

/** `label` = nom de la classe + niveau (ex. « 3ème A Collège »). */
export function proposeDecision(avg: number | null, label: string, max: 10 | 20 = 20, rules: DecisionRules = DEFAULT_DECISION_RULES): string {
  if (avg == null) return "—";
  const n = max === 10 ? avg * 2 : avg;
  if (isMaternelle(label)) return n >= rules.pass ? "Passe en classe supérieure" : "Suivi renforcé — avis de l'éducatrice";
  if (isExamClass(label)) {
    if (n >= rules.pass) return "Autorisé(e) à composer";
    if (n >= rules.conditional) return "Passage conditionnel";
    return "Décision du conseil de classe";
  }
  if (n >= rules.pass) return "Admis(e) en classe supérieure";
  if (n >= rules.conditional) return "Passage conditionnel";
  return "Redoublement — décision du conseil";
}

export function mentionFor(avg: number | null, label: string, max: 10 | 20 = 20, rules: DecisionRules = DEFAULT_DECISION_RULES): string | null {
  if (avg == null || isMaternelle(label)) return null;
  const n = max === 10 ? avg * 2 : avg;
  if (n >= rules.felicitations) return "Félicitations";
  if (n >= rules.encouragements) return "Encouragements";
  if (n < rules.warning) return "Avertissement travail";
  return null;
}
