import { Gift } from "lucide-react";
import { useRoles } from "@/hooks/useAuth";
import { useMyFlatOffer } from "@/hooks/useMyFlatOffer";
import { usePerStudentPlan } from "@/hooks/usePerStudentPlan";
import { freeAccessMessage } from "@/lib/free-access";

/** Message affiché à la direction d'un établissement qui bénéficie d'un accès gratuit accordé par la plateforme. */
export function FreeAccessBanner() {
  const { info } = usePerStudentPlan();
  const { flat } = useMyFlatOffer();
  const { roles } = useRoles();
  if (!info.freeAccess) return null;
  if (!roles.some((r) => r === "admin" || r === "directeur" || r === "comptable")) return null;
  return (
    <div className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-950">
      <Gift className="mt-0.5 size-4 shrink-0" />
      <span>{freeAccessMessage(flat?.free_until ?? null)}</span>
    </div>
  );
}
