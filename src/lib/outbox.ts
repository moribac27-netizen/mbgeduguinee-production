import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { logActivity } from "@/lib/audit";
import { outboxAll, outboxReplace } from "@/lib/outbox-db";
import { classifyError, mergeIntoQueue, messageFor, serverIsNewer, type OutboxItem } from "@/lib/outbox-logic";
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

type Outcome = { done: true } | { done: false; patch?: Partial<OutboxItem>; stop?: boolean };

async function sendOne(it: OutboxItem): Promise<Outcome> {
  try {
    if (it.kind === "student_attendance") {
      const p = it.payload;
      const { data: ex, error: e1 } = await supabase.from("student_attendance").select("id, client_updated_at").eq("student_id", p.student_id).eq("date", p.date).maybeSingle();
      if (e1) throw e1;
      if (ex) {
        if (serverIsNewer((ex as any).client_updated_at, p.client_updated_at)) return { done: true }; // dernier écrit gagne : la saisie plus récente d'un autre appareil est conservée
        const { data, error } = await supabase.from("student_attendance").update(p as any).eq("id", (ex as any).id).select("id");
        if (error) throw error;
        if (!data?.length) return { done: false, patch: { status: "rejected", message: messageFor("rls") } };
        return { done: true };
      }
      const { error } = await supabase.from("student_attendance").insert({ id: it.id, ...p } as any);
      if (error) {
        if (classifyError(error) === "duplicate") {
          const { data: ex2 } = await supabase.from("student_attendance").select("id").eq("student_id", p.student_id).eq("date", p.date).maybeSingle();
          if (ex2?.id === it.id) return { done: true }; // déjà envoyée lors d'un essai précédent
          if (ex2) {
            const { error: e3 } = await supabase.from("student_attendance").update(p as any).eq("id", ex2.id);
            if (e3) throw e3;
            return { done: true };
          }
        }
        throw error;
      }
      return { done: true };
    }

    if (it.kind === "grade_insert") {
      const p = it.payload;
      const { class_id: _c, ...row } = p;
      const { error } = await supabase.from("grades").insert({ id: it.id, ...row, academic_year: p.academic_year || undefined } as any);
      if (!error) {
        void logActivity({ action: "create", entity_type: "grade", entity_id: it.id, entity_label: `Note créée hors ligne — ${it.label}`, metadata: { studentId: p.student_id, subjectId: p.subject_id, nouvelleValeur: p.score, classId: p.class_id } });
        return { done: true };
      }
      if (classifyError(error) === "duplicate") {
        const { data: same } = await supabase.from("grades").select("id").eq("id", it.id).maybeSingle();
        if (same) return { done: true }; // la note a déjà été enregistrée lors d'un essai précédent
        let q = supabase.from("grades").select("id, score").eq("student_id", p.student_id).eq("subject_id", p.subject_id).eq("period", p.period).eq("evaluation_type", p.evaluation_type);
        if (p.academic_year) q = q.eq("academic_year", p.academic_year);
        const { data: ex } = await q.limit(1).maybeSingle();
        return { done: false, patch: { status: "conflict", serverValue: ex ? { id: ex.id, score: Number(ex.score) } : null, message: "Cette note a été saisie par quelqu'un d'autre pendant que vous étiez hors ligne." } };
      }
      throw error;
    }

    // grade_update
    const p = it.payload;
    const { data: cur, error: e1 } = await supabase.from("grades").select("id, score, updated_at").eq("id", p.grade_id).maybeSingle();
    if (e1) throw e1;
    if (!cur) return { done: false, patch: { status: "rejected", message: "Cette note n'existe plus." } };
    if (Number((cur as any).score) === p.score) return { done: true };
    if (p.expected_updated_at && (cur as any).updated_at !== p.expected_updated_at) {
      return { done: false, patch: { status: "conflict", serverValue: { id: p.grade_id, score: Number((cur as any).score) }, message: "Cette note a été modifiée par quelqu'un d'autre pendant que vous étiez hors ligne." } };
    }
    let q = supabase.from("grades").update({ score: p.score }).eq("id", p.grade_id);
    if (p.expected_updated_at) q = q.eq("updated_at", p.expected_updated_at);
    const { data, error } = await q.select("id");
    if (error) throw error;
    if (!data?.length) return { done: false, patch: { status: "conflict", serverValue: { id: p.grade_id, score: Number((cur as any).score) }, message: "Cette note vient d'être modifiée par quelqu'un d'autre." } };
    void logActivity({ action: "update", entity_type: "grade", entity_id: p.grade_id, entity_label: `Note modifiée hors ligne — ${it.label}`, metadata: { studentId: p.student_id, subjectId: p.subject_id, ancienneValeur: p.previous, nouvelleValeur: p.score, classId: p.class_id } });
    return { done: true };
  } catch (e: any) {
    const c = classifyError(e);
    if (c === "network") return { done: false, stop: true };
    return { done: false, patch: { status: "rejected", message: messageFor(c, e?.message) } };
  }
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
      const out = await sendOne(it);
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
