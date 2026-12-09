import { describe, expect, it } from "vitest";
import { offlineHomePath, resolveEntry } from "./offline-entry";

function store(data: Record<string, string>) {
  return {
    get length() { return Object.keys(data).length; },
    key: (i: number) => Object.keys(data)[i] ?? null,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => { data[k] = v; },
    removeItem: (k: string) => { delete data[k]; },
  };
}
const session = JSON.stringify({ refresh_token: "r", user: { id: "u1" } });
const NOW = 1_800_000_000_000;
const netErr = { error: { name: "AuthRetryableFetchError", message: "Failed to fetch" }, data: { user: null } };

describe("resolveEntry", () => {
  it("en ligne : utilisateur vérifié et validation enregistrée", async () => {
    const s = store({});
    const r = await resolveEntry(async () => ({ data: { user: { id: "u1" } }, error: null }), s, NOW);
    expect(r.kind).toBe("online");
    expect(s.getItem("mbg:last-online-auth")).toBe(String(NOW));
  });
  it("sans réseau : utilisateur mémorisé si validé il y a moins de 7 jours", async () => {
    const s = store({ "sb-x-auth-token": session, "mbg:last-online-auth": String(NOW - 86400_000) });
    expect((await resolveEntry(async () => netErr, s, NOW)).kind).toBe("offline");
  });
  it("sans réseau depuis plus de 7 jours : connexion exigée", async () => {
    const s = store({ "sb-x-auth-token": session, "mbg:last-online-auth": String(NOW - 8 * 86400_000) });
    expect((await resolveEntry(async () => netErr, s, NOW)).kind).toBe("none");
  });
  it("session réellement invalide (401) : connexion exigée même si mémorisée", async () => {
    const s = store({ "sb-x-auth-token": session, "mbg:last-online-auth": String(NOW) });
    expect((await resolveEntry(async () => ({ data: { user: null }, error: { name: "AuthApiError", status: 401, message: "invalid JWT" } }), s, NOW)).kind).toBe("none");
  });
  it("réseau trop lent : ouverture avec l'utilisateur mémorisé", async () => {
    const s = store({ "sb-x-auth-token": session, "mbg:last-online-auth": String(NOW) });
    const r = await resolveEntry(() => new Promise(() => {}), s, NOW, 30);
    expect(r.kind).toBe("offline");
  });
  it("exception réseau : traitée comme hors ligne", async () => {
    const s = store({ "sb-x-auth-token": session, "mbg:last-online-auth": String(NOW) });
    expect((await resolveEntry(async () => { throw new TypeError("Failed to fetch"); }, s, NOW)).kind).toBe("offline");
  });
});

describe("offlineHomePath", () => {
  const cached = (kind: string, value: unknown) => JSON.stringify({ at: Date.now(), value });
  it("accueil d'après les derniers rôles connus", () => {
    expect(offlineHomePath("u1", store({ "mbg:roles:u1": cached("roles", ["directeur"]) }))).toBe("/dashboard");
    expect(offlineHomePath("u1", store({ "mbg:roles:u1": cached("roles", ["parent"]) }))).toBe("/parent");
  });
  it("aucun accueil hors ligne pour un Super Admin ou sans rôles connus", () => {
    expect(offlineHomePath("u1", store({ "mbg:sa:u1": cached("sa", true), "mbg:roles:u1": cached("roles", ["admin"]) }))).toBe(null);
    expect(offlineHomePath("u1", store({}))).toBe(null);
  });
});
