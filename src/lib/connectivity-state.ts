/** Logique pure (testable) du bandeau d'état de connexion et de synchronisation. */
export type BannerKind = "offline" | "pending" | "synced" | "hidden";

export interface BannerState {
  kind: BannerKind;
  label: string;
}

export function bannerState(input: { online: boolean; pending: number; justSynced: boolean }): BannerState {
  const { online, pending, justSynced } = input;
  if (!online) {
    return {
      kind: "offline",
      label: pending > 0 ? `Hors connexion — ${pending} saisie${pending > 1 ? "s" : ""} en attente de synchronisation` : "Hors connexion",
    };
  }
  if (pending > 0) return { kind: "pending", label: `En attente de synchronisation (${pending})` };
  if (justSynced) return { kind: "synced", label: "Synchronisé" };
  return { kind: "hidden", label: "" };
}
