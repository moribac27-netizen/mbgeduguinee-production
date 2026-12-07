import { useSyncExternalStore } from "react";

/**
 * Détection de connexion « réelle » : on ne se fie pas à navigator.onLine (il reste vrai quand le
 * Wi‑Fi est connecté mais que l'accès à Supabase est coupé ou bloqué par DNS). On teste donc
 * l'atteignabilité du serveur de données.
 */
const PROBE_TIMEOUT_MS = 6000;
const PROBE_EVERY_ONLINE_MS = 60_000;
const PROBE_EVERY_OFFLINE_MS = 15_000;

let online = typeof navigator === "undefined" ? true : navigator.onLine !== false;
let started = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const changeCallbacks = new Set<(online: boolean) => void>();

function set(next: boolean) {
  if (next === online) return;
  online = next;
  listeners.forEach((l) => l());
  changeCallbacks.forEach((cb) => cb(next));
}

function probeUrl(): string | null {
  const base = (import.meta as any).env?.VITE_SUPABASE_URL as string | undefined;
  return base ? `${base.replace(/\/$/, "")}/auth/v1/health` : null;
}

/** Une réponse HTTP quelconque (même 401) prouve que le serveur est joignable ; seule une erreur réseau compte comme hors ligne. */
export async function probeConnectivity(): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  const url = probeUrl();
  if (!url) return true;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    await fetch(url, { method: "GET", mode: "no-cors", cache: "no-store", signal: ctrl.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

async function tick() {
  set(await probeConnectivity());
  timer = setTimeout(tick, online ? PROBE_EVERY_ONLINE_MS : PROBE_EVERY_OFFLINE_MS);
}

/** Démarre la surveillance (une seule fois). À appeler côté navigateur uniquement. */
export function startConnectivityMonitor() {
  if (started || typeof window === "undefined") return;
  started = true;
  const recheck = () => { if (timer) clearTimeout(timer); void tick(); };
  window.addEventListener("online", recheck);
  window.addEventListener("offline", () => set(false));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") recheck(); });
  void tick();
}

/** Signale qu'un appel réseau applicatif a échoué (ou réussi) : accélère la détection. */
export function reportNetworkResult(ok: boolean) {
  set(ok);
}

/** Appelé à chaque changement d'état ; retourne la fonction de désabonnement. */
export function onConnectivityChange(cb: (online: boolean) => void) {
  changeCallbacks.add(cb);
  return () => { changeCallbacks.delete(cb); };
}

export const isOnline = () => online;

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
};

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => online, () => true);
}
