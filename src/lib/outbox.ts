import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { logActivity } from "@/lib/audit";
import { outboxAll, outboxReplace } from "@/lib/outbox-db";
import { sendOne } from "@/lib/outbox-engine";
import { classifyError, mergeIntoQueue, messageFor, type OutboxItem } from "@/lib/outbox-logic";
import { setPendingCount } from "@/lib/sync-status";

/**
 * File d'envoi hors ligne (Phase 3). Une saisie faite sans réseau est gardée ici, sur l'appareil,
 * puis envoyée ligne par ligne au retour du réseau. Rien n'est supprimé sans résultat explicite du serveur.
 */
type Listener = () => void;
const listeners = new Set<Listener>();
const cache = new Map<string, OutboxItem[]>();
const running = new Set<string>();
let writeChain: Promise<unknown> = Promise.resolve();

const emit = () => listeners.forEach((l) => l());
const unresolved = (items: OutboxItem[]) => items.length; // en attente + conflits + refusées : tout ce qui n'est pas encore réglé

/** Sérialise les écritures pour éviter qu'une saisie en écrase une autre. */
function mutate(userId: string, fn: (q: OutboxItem[]) => OutboxItem[]): Promise<OutboxItem[]> {
  const p = writeChain.then(async () => {
    const next = fn(await outboxAll(userId));
    await outboxReplace(userId, next);
    cache.set(userId, next);
    setPendingCount(unresolved(next));
    emit();
    return next;
  });
  writeChain = p.catch(() => undefined);
  return p;
}

export const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`);

export async function enqueue(userId: string, items: OutboxItem[]): Promise<void> {
  await mutate(userId, (q) => items.reduce((acc, it) => mergeIntoQueue(acc, it), q));
}
export async function loadOutbox(userId: string): Promise<OutboxItem[]> {
  const items = await outboxAll(userId);
  cache.set(userId, items);
  setPendingCount(unresolved(items));
  emit();
  return items;
}
export const discardItem = (userId: string, id: string) => mutate(userId, (q) => q.filter((i) => i.id !== id));

export function useOutbox(userId: string | undefined): OutboxItem[] {
  const [items, setItems] = useState<OutboxItem[]>(() => (userId ? cache.get(userId) ?? [] : []));
  useEffect(() => {
    if (!userId) { setItems([]); return; }
    const sync = () => setItems(cache.get(userId) ?? []);
    listeners.add(sync);
    void loadOutbox(userId).catch(() => undefined);
    return () => { listeners.delete(sync); };
  }, [userId]);
  return items;
}

export interface SyncReport { sent: number; conflicts: number; rejected: number; interrupted: boolean }

/** Envoie les saisies « en attente », une par une, dans l'ordre. Une panne réseau interrompt sans rien perdre. */
export async function processOutbox(userId: string): Promise<SyncReport> {
  const report: SyncReport = { sent: 0, conflicts: 0, rejected: 0, interrupted: false };
  if (running.has(userId)) return report;
  running.add(userId);
  try {
    const todo = (await loadOutbox(userId)).filter((i) => i.status === "pending");
    for (const it of todo) {
      const out = await sendOne(it, supabase, logActivity);
      if (out.done) { await discardItem(userId, it.id); report.sent++; continue; }
      if (out.stop) { report.interrupted = true; break; }
      if (out.patch) {
        await mutate(userId, (q) => q.map((i) => (i.id === it.id ? ({ ...i, ...out.patch } as OutboxItem) : i)));
        if (out.patch.status === "conflict") report.conflicts++; else report.rejected++;
      }
    }
  } finally { running.delete(userId); }
  return report;
}

/** Résolution d'un conflit de note : garder MA valeur (écrase la valeur du serveur) ou celle du SERVEUR (abandonne ma saisie). */
export async function resolveConflict(userId: string, id: string, keep: "mine" | "server"): Promise<{ ok: boolean; message?: string }> {
  const it = (await outboxAll(userId)).find((i) => i.id === id);
  if (!it) return { ok: true };
  if (keep === "server" || it.kind === "student_attendance") { await discardItem(userId, id); return { ok: true }; }
  const target = it.kind === "grade_update" ? it.payload.grade_id : it.serverValue?.id;
  const score = it.payload.score;
  if (!target) {
    // Plus de note en base : on remet la saisie en attente comme nouvelle note.
    await mutate(userId, (q) => q.map((i) => (i.id === id ? ({ ...i, status: "pending", serverValue: null, message: undefined } as OutboxItem) : i)));
    return { ok: true };
  }
  const { data, error } = await supabase.from("grades").update({ score }).eq("id", target).select("id");
  if (error) { const c = classifyError(error); return { ok: false, message: c === "network" ? "Pas de connexion : réessayez quand le réseau est revenu." : messageFor(c, error.message) }; }
  if (!data?.length) return { ok: false, message: messageFor("rls") };
  void logActivity({ action: "update", entity_type: "grade", entity_id: target, entity_label: `Note modifiée (conflit résolu) — ${it.label}`, metadata: { nouvelleValeur: score } });
  await discardItem(userId, id);
  return { ok: true };
}
