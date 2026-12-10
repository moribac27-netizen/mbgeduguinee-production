/** Textes de l'accès gratuit (logique pure, testable). */
export function formatFreeUntil(until: string | null | undefined): string | null {
  if (!until) return null;
  const d = new Date(until + "T00:00:00");
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

export function freeAccessMessage(until: string | null | undefined): string {
  const end = formatFreeUntil(until);
  return end
    ? `Accès gratuit accordé à votre établissement par MBGEduGuinée, jusqu'au ${end}. Aucun forfait ni cotisation à payer pendant cette période.`
    : "Accès gratuit accordé à votre établissement par MBGEduGuinée. Aucun forfait ni cotisation à payer.";
}

export interface FreeAccessRow {
  school_id: string;
  school_name: string;
  school_status: string;
  active: boolean;
  effective: boolean;
  reason: string;
  until: string | null;
  granted_at: string;
  students_count: number;
}

/** État lisible d'une ligne : en cours, expirée (date de fin passée) ou retirée. */
export function freeAccessState(r: Pick<FreeAccessRow, "active" | "effective">): "active" | "expired" | "revoked" {
  if (r.effective) return "active";
  return r.active ? "expired" : "revoked";
}

export const FREE_STATE_LABEL = { active: "Gratuit en cours", expired: "Expiré", revoked: "Retiré" } as const;
