/** E-learning : règles pures (taille, type, retard, statut) — testées dans elearning.test.ts. */

export const ELEARNING_BUCKET = "elearning-files";
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 Mo, aligné sur le bucket
export const ALLOWED_MIME = [
  "application/pdf", "image/jpeg", "image/png", "image/webp", "text/plain",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];
export const ACCEPT_ATTR = ".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx,.ppt,.pptx,.xls,.xlsx";

/** Message d'erreur si le fichier est refusé, sinon null. */
export function fileProblem(f: { size: number; type: string; name?: string }): string | null {
  if (f.size <= 0) return "Fichier vide.";
  if (f.size > MAX_FILE_BYTES) return "Fichier trop volumineux (10 Mo maximum).";
  if (!ALLOWED_MIME.includes(f.type)) return "Type de fichier non accepté (PDF, image, Word, PowerPoint, Excel ou texte).";
  return null;
}

export function safeName(name: string): string {
  const cleaned = name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return (cleaned || "fichier").slice(-80);
}

/** Chemin de stockage : école / classe / identifiant-nom. */
export function storagePath(schoolId: string, classId: string, uuid: string, fileName: string): string {
  return `${schoolId}/${classId}/${uuid}-${safeName(fileName)}`;
}

export function isLate(submittedAt: string | null | undefined, dueAt: string | null | undefined): boolean {
  if (!submittedAt || !dueAt) return false;
  return Date.parse(submittedAt) > Date.parse(dueAt);
}

export type SubmissionStatus = "non_rendu" | "rendu" | "rendu_en_retard" | "corrige";

export function submissionStatus(sub: { submitted_at?: string | null; score?: number | null } | null | undefined, dueAt?: string | null): SubmissionStatus {
  if (!sub) return "non_rendu";
  if (sub.score !== null && sub.score !== undefined) return "corrige";
  return isLate(sub.submitted_at, dueAt) ? "rendu_en_retard" : "rendu";
}

export const STATUS_LABEL: Record<SubmissionStatus, string> = {
  non_rendu: "Non rendu", rendu: "Rendu", rendu_en_retard: "Rendu en retard", corrige: "Corrigé",
};

/** Note valide pour un barème donné (vide = pas de note). */
export function parseScore(input: string, max: number): { ok: true; value: number | null } | { ok: false; error: string } {
  const t = input.trim().replace(",", ".");
  if (t === "") return { ok: true, value: null };
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return { ok: false, error: "Note invalide." };
  if (n > max) return { ok: false, error: `La note dépasse le barème (${max}).` };
  return { ok: true, value: Math.round(n * 100) / 100 };
}

export function dueLabel(dueAt: string | null | undefined): string {
  if (!dueAt) return "Sans date limite";
  return "À rendre avant le " + new Date(dueAt).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Conakry" });
}
