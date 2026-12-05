import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ExternalLink, FileText, Link2 } from "lucide-react";
import { toast } from "sonner";
import { ELEARNING_BUCKET, fileProblem, storagePath } from "@/lib/elearning";

export const db = supabase as any;

/** Ouvre un fichier privé par lien temporaire (5 minutes). */
export async function openStoredFile(path: string) {
  const { data, error } = await supabase.storage.from(ELEARNING_BUCKET).createSignedUrl(path, 300);
  if (error || !data?.signedUrl) return void toast.error("Ouverture impossible.");
  window.open(data.signedUrl, "_blank", "noopener");
}

/** Envoie un fichier dans le dossier école/classe ; renvoie les infos à enregistrer, ou lève une erreur lisible. */
export async function uploadFile(file: File, classId: string) {
  const problem = fileProblem(file);
  if (problem) throw new Error(problem);
  const { data: sid } = await supabase.rpc("current_school_id");
  if (!sid) throw new Error("École non identifiée");
  const path = storagePath(String(sid), classId, crypto.randomUUID(), file.name);
  const up = await supabase.storage.from(ELEARNING_BUCKET).upload(path, file, { contentType: file.type });
  if (up.error) throw up.error;
  return { storage_path: path, file_name: file.name.slice(0, 120), mime_type: file.type, size_bytes: file.size };
}

export async function removeStoredFile(path: string | null | undefined) {
  if (path) await supabase.storage.from(ELEARNING_BUCKET).remove([path]).catch(() => {});
}

export function ResourceOpenButton({ r }: { r: any }) {
  if (r.kind === "file" && r.storage_path)
    return <Button size="sm" variant="outline" className="gap-1" onClick={() => openStoredFile(r.storage_path)}><FileText className="size-4" />{r.file_name ?? "Ouvrir"}</Button>;
  if (r.kind === "link" && r.url)
    return <Button size="sm" variant="outline" className="gap-1" asChild><a href={r.url} target="_blank" rel="noopener noreferrer"><Link2 className="size-4" />Ouvrir le lien<ExternalLink className="size-3" /></a></Button>;
  return null;
}
