import { Label } from "@/components/ui/label";

/** Choix, dès l'inscription, du mode d'évaluation de la Maternelle (modifiable ensuite dans Paramètres). */
export function GradingModeChoice({ value, onChange }: { value: string; onChange: (v: "notes" | "appreciations") => void }) {
  const options: { v: "notes" | "appreciations"; t: string; d: string }[] = [
    { v: "notes", t: "Par notes", d: "Notes par matière sur 10, comme le primaire." },
    { v: "appreciations", t: "Par appréciations", d: "Acquis / en cours / à travailler, sans note chiffrée." },
  ];
  return (
    <div className="space-y-1.5">
      <Label>Évaluation de la Maternelle *</Label>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o.v} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm ${value === o.v ? "border-primary bg-primary/5" : ""}`}>
            <input type="radio" name="maternelle_grading" required className="mt-1" checked={value === o.v} onChange={() => onChange(o.v)} />
            <span><b>{o.t}</b><br /><span className="text-xs text-muted-foreground">{o.d}</span></span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Vous pourrez changer ce choix plus tard dans Paramètres.</p>
    </div>
  );
}
