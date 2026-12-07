import { useSyncExternalStore } from "react";

/**
 * Nombre de saisies locales en attente d'envoi. Alimenté par la file d'attente d'écritures (Phase 3) ;
 * vaut 0 tant qu'aucune écriture hors ligne n'existe.
 */
let pending = 0;
const listeners = new Set<() => void>();

export function setPendingCount(n: number) {
  const next = Math.max(0, Math.floor(n) || 0);
  if (next === pending) return;
  pending = next;
  listeners.forEach((l) => l());
}

export const getPendingCount = () => pending;

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
};

export function usePendingCount(): number {
  return useSyncExternalStore(subscribe, getPendingCount, () => 0);
}
