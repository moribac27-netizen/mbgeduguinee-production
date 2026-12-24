import { useState } from "react";
import { Pencil, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SavedDecision } from "@/hooks/useDecisions";

interface Props {
  auto: string;
  mention: string | null;
  saved?: SavedDecision;
  canEdit: boolean;
  onSave: (decision: string, comment: string | null) => Promise<any>;
  onReset: () => Promise<any>;
}

/** Décision du conseil de classe : proposition automatique, remplaçable par la direction (non imprimé : bouton). */
export function DecisionBlock({ auto, mention, saved, canEdit, onSave, onReset }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [comment, setComment] = useState("");
  const shown = saved?.decision ?? auto;

  return (
    <div className="rounded-xl border border-[color:var(--doc-line,#a7f3d0)] bg-[var(--doc-soft,#ecfdf5)] p-4 text-sm mb-6 print-avoid-break">
      <div>
        <span className="font-semibold">Décision du conseil de classe : </span>
        <span className="font-bold">{shown}</span>
        {mention && <span className="ml-3 rounded-full border border-[color:var(--doc-line,#a7f3d0)] bg-white px-2 py-0.5 text-xs font-semibold">{mention}</span>}
      </div>
      {saved?.comment && <div className="mt-1 text-xs text-slate-600">{saved.comment}</div>}
      {canEdit && !editing && (
        <div className="no-print mt-2 flex gap-2">
          <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => { setText(saved?.decision ?? auto); setComment(saved?.comment ?? ""); setEditing(true); }}>
            <Pencil className="size-3" /> Modifier la décision
          </Button>
          {saved && (
            <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={async () => {
              const e = await onReset();
              if (e) toast.error(e.message); else toast.success("Décision automatique rétablie");
            }}>
              <RotateCcw className="size-3" /> Rétablir l'automatique
            </Button>
          )}
        </div>
      )}
      {canEdit && editing && (
        <div className="no-print mt-3 space-y-2">
          <Input value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="Décision" />
          <Input value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} placeholder="Observation (facultatif)" />
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={async () => {
              if (!text.trim()) return toast.error("La décision ne peut pas être vide");
              const e = await onSave(text, comment || null);
              if (e) return toast.error(e.message);
              toast.success("Décision enregistrée");
              setEditing(false);
            }}>Enregistrer</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>Annuler</Button>
          </div>
        </div>
      )}
    </div>
  );
}
