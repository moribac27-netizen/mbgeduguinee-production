import { useSchool } from "@/hooks/useSchool";
import { normalizeGradingMode, type MaternelleGrading } from "@/lib/grading-mode";

export function useMaternelleGrading(): MaternelleGrading {
  const { school } = useSchool();
  return normalizeGradingMode((school as any)?.maternelle_grading);
}
