import { useMemo } from "react";
import { useSchool } from "@/hooks/useSchool";
import { normalizeDecisionRules, type DecisionRules } from "@/lib/decisions";

/** Seuils de décision / mentions de l'école courante (réglés dans Paramètres). */
export function useDecisionRules(): DecisionRules {
  const { school } = useSchool();
  const raw = (school as any)?.decision_rules;
  return useMemo(() => normalizeDecisionRules(raw), [JSON.stringify(raw ?? null)]);
}
