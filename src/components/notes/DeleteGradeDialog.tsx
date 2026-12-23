import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { logActivity } from "@/lib/audit";
import { getCurrentAcademicYear } from "@/lib/academic-year";

const db: any = supabase;

interface Props {
  open: boolean;
  onClose: () => void;
  onDeleted: () => void;
  studentName: string;
  subjectName: string;
  classId: string;
  period: string;
  grades: any[]; // notes de l'élève dans cette matière et cette période
}

/**
 * Suppression définitive d'une note (direction / administrateur uniquement, avec réseau).
 * Refusée si la saisie est validée (classe + matière + période + type) ; chaque suppression
 * est tracée dans le journal d'activité avec l'ancienne valeur.
 */
export function DeleteGradeDialog({ open, onClose, onDeleted, studentName, subjectName, classId, period, grades }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const subjectId = grades[0]?.subject_id;
  const { data: validations = [] } = useQuery({
    queryKey: ["del-validations", classId, subjectId, period],
    enabled: open && !!subjectId,
    queryFn: async () => {
      const { data } = await db.from("grade_validations").select("evaluation_type")
        .eq("class_id", classId).eq("subject_id", subjectId).eq("period", period).eq("academic_year", getCurrentAcademicYear());
      return (data ?? []) as any[];
    },
  });
  const validated = new Set(validations.map((v: any) => v.evaluation_type));

  async function remove(g: any) {
    if (!navigator.onLine) return toast.error("La suppression d'une note nécessite une connexion internet.");
    const type = g.evaluation_type ?? "composition";
    if (validated.has(type)) return toast.error("Saisie validée : rouvrez-la d'abord dans la saisie intelligente.");
    if (!confirm(`Supprimer définitivement la note ${Number(g.score)}/${Number(g.max_score ?? 20)} de ${studentName} en ${subjectName} (${type}) ?`)) return;
    setBusy(g.id);
    const { data, error } = await supabase.from("grades").delete().eq("id", g.id).select("id");
    setBusy(null);
    if (error) return toast.error(error.message);
    if ((data ?? []).length === 0) return toast.error("Suppression refusée avec vos droits.");
    void logActivity({
      action: "delete",
      entity_type: "grade",
      entity_id: g.id,
      entity_label: `${studentName} — ${subjectName}`,
      metadata: { score: g.score, max_score: g.max_score, evaluation_type: type, period: g.period, academic_year: g.academic_year, student_id: g.student_id, subject_id: g.subject_id },
    });
    toast.success("Note supprimée");
    onDeleted();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Supprimer une note</DialogTitle>
          <DialogDescription>{studentName} — {subjectName} — {period}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {grades.length === 0 && <p className="text-sm text-muted-foreground">Aucune note.</p>}
          {grades.map((g) => (
            <div key={g.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
              <div>
                <div className="font-medium">{Number(g.score)} / {Number(g.max_score ?? 20)}</div>
                <div className="text-xs text-muted-foreground">
                  {g.evaluation_type ?? "composition"}{validated.has(g.evaluation_type ?? "composition") ? " · 🔒 validée" : ""}
                </div>
              </div>
              <Button variant="outline" size="sm" className="gap-1 text-destructive" disabled={busy === g.id} onClick={() => void remove(g)}>
                <Trash2 className="size-4" /> Supprimer
              </Button>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Suppression définitive, tracée dans le journal d'activité. Pour une absence, préférez « absent » dans la saisie.</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
