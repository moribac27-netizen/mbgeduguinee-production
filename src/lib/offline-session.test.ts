import { describe, expect, it } from "vitest";
import { bannerState } from "./connectivity-state";
import { OFFLINE_MAX_AGE_MS, canOpenOffline, isConnectivityAuthError, readLastOnlineValidation, readStoredUser, markOnlineValidated } from "./offline-session";

function fakeStorage(data: Record<string, string>) {
  return {
    get length() { return Object.keys(data).length; },
    key: (i: number) => Object.keys(data)[i] ?? null,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => { data[k] = v; },
    removeItem: (k: string) => { delete data[k]; },
  };
}

describe("bandeau de connexion", () => {
  it("hors ligne, avec ou sans saisies en attente", () => {
    expect(bannerState({ online: false, pending: 0, justSynced: false })).toEqual({ kind: "offline", label: "Hors connexion" });
    expect(bannerState({ online: false, pending: 2, justSynced: false }).label).toContain("2 saisies en attente");
    expect(bannerState({ online: false, pending: 1, justSynced: false }).label).toContain("1 saisie en attente");
  });
  it("en attente, synchronisé, masqué", () => {
    expect(bannerState({ online: true, pending: 3, justSynced: false }).kind).toBe("pending");
    expect(bannerState({ online: true, pending: 0, justSynced: true }).kind).toBe("synced");
    expect(bannerState({ online: true, pending: 0, justSynced: false }).kind).toBe("hidden");
  });
});

describe("session hors ligne", () => {
  it("autorise 7 jours après la dernière validation en ligne, pas au-delà", () => {
    const now = 1_000_000_000_000;
    expect(canOpenOffline(now - 3600_000, now)).toBe(true);
    expect(canOpenOffline(now - OFFLINE_MAX_AGE_MS, now)).toBe(true);
    expect(canOpenOffline(now - OFFLINE_MAX_AGE_MS - 1, now)).toBe(false);
    expect(canOpenOffline(null, now)).toBe(false);
    expect(canOpenOffline(now + 10_000, now)).toBe(false); // horloge reculée : refusé
  });
  it("lit l'utilisateur mémorisé seulement s'il y a une session complète", () => {
    const ok = fakeStorage({ "sb-abc-auth-token": JSON.stringify({ refresh_token: "r", user: { id: "u1", email: "a@b.c" } }) });
    expect(readStoredUser(ok)?.id).toBe("u1");
    expect(readStoredUser(fakeStorage({ "sb-abc-auth-token": JSON.stringify({ user: { id: "u1" } }) }))).toBe(null);
    expect(readStoredUser(fakeStorage({ "sb-abc-auth-token": "pas du json" }))).toBe(null);
    expect(readStoredUser(fakeStorage({ autre: "x" }))).toBe(null);
  });
  it("mémorise et relit la dernière validation", () => {
    const st = fakeStorage({});
    expect(readLastOnlineValidation(st)).toBe(null);
    markOnlineValidated(st, 42);
    expect(readLastOnlineValidation(st)).toBe(42);
  });
  it("distingue une panne réseau d'une session invalide", () => {
    expect(isConnectivityAuthError({ name: "AuthRetryableFetchError", message: "x" })).toBe(true);
    expect(isConnectivityAuthError({ message: "Failed to fetch" })).toBe(true);
    expect(isConnectivityAuthError({ name: "AuthApiError", status: 401, message: "invalid JWT" })).toBe(false);
    expect(isConnectivityAuthError(null)).toBe(false);
  });
});

import { shouldWarm } from "./offline-warmup";
describe("préchauffage hors ligne", () => {
  it("une fois par jour", () => {
    const n = 1_000_000_000_000;
    expect(shouldWarm(null, n)).toBe(true);
    expect(shouldWarm(n - 1000, n)).toBe(false);
    expect(shouldWarm(n - 90_000_000, n)).toBe(true);
  });
});

describe("isConnectivityAuthError (variantes navigateurs)", () => {
  it("reconnaît les coupures et délais dépassés", () => {
    for (const m of ["TypeError: Failed to fetch", "NetworkError when attempting to fetch resource.", "Load failed", "fetch failed", "The operation timed out", "signal is aborted without reason"]) {
      expect(isConnectivityAuthError({ message: m })).toBe(true);
    }
    expect(isConnectivityAuthError({ name: "AbortError", message: "x" })).toBe(true);
  });
  it("ne confond pas avec une vraie erreur d'accès", () => {
    expect(isConnectivityAuthError({ status: 401, message: "invalid JWT" })).toBe(false);
    expect(isConnectivityAuthError({ code: "42501", message: "permission denied for table" })).toBe(false);
    expect(isConnectivityAuthError(null)).toBe(false);
  });
});
