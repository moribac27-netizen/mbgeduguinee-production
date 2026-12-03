import { useEffect, useMemo, useState } from "react";
import { useSchool } from "@/hooks/useSchool";
import { normalizeConfig, entryPeriods, bulletinPeriods, periodsFor, windowsFor, type PeriodDates } from "@/lib/periods";
import { getCurrentAcademicYear } from "@/lib/academic-year";
import { normalizeWeights, type EvalWeights } from "@/lib/rankings";

/** Périodes d'évaluation de l'école courante (réglées dans Paramètres). */
export function usePeriods() {
  const { school } = useSchool();
  const cfg = useMemo(() => normalizeConfig(school as any), [school?.period_system, (school as any)?.period_count]);
  return useMemo(() => ({
    cfg,
    entry: entryPeriods(cfg),
    bulletin: bulletinPeriods(cfg),
    firstPeriod: entryPeriods(cfg)[0].v,
    expand: (p: string) => periodsFor(p, cfg),
    windows: windowsFor(cfg, getCurrentAcademicYear(), ((school as any)?.period_dates ?? {}) as PeriodDates),
  }), [cfg, (school as any)?.period_dates]);
}

/** Période choisie, toujours valide pour le système de l'école (se recale si besoin). */
export function useSelectedPeriod(kind: "entry" | "bulletin" = "entry") {
  const { entry, bulletin, firstPeriod } = usePeriods();
  const list = kind === "entry" ? entry : bulletin;
  const [period, setPeriod] = useState(firstPeriod);
  useEffect(() => {
    if (!list.some((p) => p.v === period)) setPeriod(firstPeriod);
  }, [list, period, firstPeriod]);
  return { period, setPeriod, list };
}

/** Pondération des types d'évaluation de l'école (composition, devoir…). */
export function useEvalWeights(): EvalWeights {
  const { school } = useSchool();
  const raw = (school as any)?.evaluation_weights;
  return useMemo(() => normalizeWeights(raw), [JSON.stringify(raw ?? null)]);
}
