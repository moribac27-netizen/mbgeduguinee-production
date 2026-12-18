import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, RotateCcw, Save, Undo2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_THEME, darkenForText, documentPalette, normalizeHex, readableOn, themeCssVars, resolveSchoolTheme } from "@/lib/school-theme";

type Draft = { theme_primary: string; theme_secondary: string; theme_accent: string };

function ColorField({ label, hint, value, fallback, onChange }: { label: string; hint: string; value: string; fallback: string; onChange: (v: string) => void }) {
  const valid = value.trim() === "" || normalizeHex(value) !== null;
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input type="color" className="w-16 p-1 h-10" aria-label={`${label} : sélecteur`} value={normalizeHex(value) ?? fallback} onChange={(e) => onChange(e.target.value)} />
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={fallback.toUpperCase()} aria-label={`${label} : code HEX`} aria-invalid={!valid} className={valid ? "" : "border-destructive"} />
      </div>
      {valid ? <p className="text-xs text-muted-foreground">{hint}</p> : <p className="text-xs text-destructive">Code invalide. Exemple : #1E40AF</p>}
    </div>
  );
}

/** Rubrique « Identité visuelle » : couleurs de l'établissement pour l'interface, les bulletins et les résultats. */
export function IdentiteVisuelle({ school, onSaved }: { school: any; onSaved: (v: Partial<Draft>) => void }) {
  const initial: Draft = { theme_primary: school?.theme_primary ?? "", theme_secondary: school?.theme_secondary ?? "", theme_accent: school?.theme_accent ?? "" };
  const [draft, setDraft] = useState<Draft>(initial);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setDraft({ theme_primary: school?.theme_primary ?? "", theme_secondary: school?.theme_secondary ?? "", theme_accent: school?.theme_accent ?? "" }); }, [school?.theme_primary, school?.theme_secondary, school?.theme_accent]);

  const keys = Object.keys(draft) as (keyof Draft)[];
  const invalid = keys.some((k) => draft[k].trim() !== "" && normalizeHex(draft[k]) === null);
  const dirty = keys.some((k) => (normalizeHex(draft[k]) ?? "") !== (normalizeHex(initial[k]) ?? ""));
  const theme = resolveSchoolTheme(draft);
  const vars = themeCssVars(theme);
  const pal = documentPalette(draft);
  const primary = vars["--primary"] ?? DEFAULT_THEME.primary;
  const sidebar = vars["--sidebar"] ?? "#06306b";
  const adjusted = !!normalizeHex(draft.theme_primary) && darkenForText(theme.primary) !== theme.primary;

  async function save() {
    if (invalid || saving) return;
    setSaving(true);
    const patch = Object.fromEntries(keys.map((k) => [k, normalizeHex(draft[k])]));
    const { error } = await (supabase as any).from("schools").update(patch).eq("id", school.id);
    setSaving(false);
    if (error) { toast.error(/theme_accent/.test(error.message) ? "La couleur d'accentuation nécessite une mise à jour de la base (migration « identité visuelle »)." : error.message); return; }
    toast.success("Identité visuelle enregistrée");
    onSaved(patch as Partial<Draft>);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Identité visuelle</CardTitle>
        <CardDescription>Ces couleurs s'appliquent à l'interface de votre établissement, aux bulletins, aux résultats et aux documents imprimés. Elles ne concernent aucun autre établissement.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 md:grid-cols-3">
          <ColorField label="Couleur principale" hint="Boutons, liens, en-têtes de tableaux." value={draft.theme_primary} fallback={DEFAULT_THEME.primary} onChange={(v) => setDraft({ ...draft, theme_primary: v })} />
          <ColorField label="Couleur secondaire" hint="Menu latéral, filets et séparateurs." value={draft.theme_secondary} fallback={DEFAULT_THEME.secondary} onChange={(v) => setDraft({ ...draft, theme_secondary: v })} />
          <ColorField label="Couleur d'accentuation" hint="Mises en valeur et éléments actifs." value={draft.theme_accent} fallback={DEFAULT_THEME.accent} onChange={(v) => setDraft({ ...draft, theme_accent: v })} />
        </div>
        {adjusted && <p className="text-xs text-muted-foreground">Votre couleur principale est un peu assombrie à l'affichage et à l'impression pour que le texte blanc reste lisible.</p>}

        <div className="grid gap-4 lg:grid-cols-2" aria-label="Aperçu">
          <div className="rounded-xl border overflow-hidden bg-white">
            <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 border-b">Aperçu de l'interface</div>
            <div className="flex h-44">
              <div className="w-28 p-2 space-y-1.5 text-[11px]" style={{ background: sidebar, color: "#f1f5f9" }}>
                <div className="font-bold">Mon école</div>
                <div className="rounded px-2 py-1" style={{ background: vars["--sidebar-primary"] ?? DEFAULT_THEME.accent, color: vars["--sidebar-primary-foreground"] ?? "#0f172a" }}>Tableau de bord</div>
                <div className="px-2 py-1 opacity-80">Élèves</div>
                <div className="px-2 py-1 opacity-80">Notes</div>
              </div>
              <div className="flex-1 p-3 space-y-2.5 text-[12px] text-slate-800">
                <div className="font-semibold">Bienvenue</div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md px-3 py-1.5 font-medium" style={{ background: primary, color: vars["--primary-foreground"] ?? "#fff" }}>Enregistrer</span>
                  <span className="rounded-md px-3 py-1.5 font-medium" style={{ background: theme.accent, color: readableOn(theme.accent) }}>Actif</span>
                  <span className="underline" style={{ color: primary }}>Voir le détail</span>
                </div>
                <table className="w-full border-collapse text-[11px]">
                  <thead><tr style={{ background: primary, color: vars["--primary-foreground"] ?? "#fff" }}><th className="p-1 text-left">Élève</th><th className="p-1">Moy.</th></tr></thead>
                  <tbody><tr><td className="border p-1">Mamadou D.</td><td className="border p-1 text-center">14,50</td></tr></tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="rounded-xl border overflow-hidden bg-white">
            <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 border-b">Aperçu du bulletin</div>
            <div className="p-3 text-[11px] text-slate-800 h-44">
              <div className="flex items-end justify-between pb-1.5 mb-2" style={{ borderBottom: `2px solid ${pal.accent}` }}>
                <div className="font-extrabold uppercase" style={{ color: "#111827" }}>{school?.name ?? "Votre établissement"}</div>
                <div className="font-extrabold uppercase" style={{ color: pal.accent }}>Bulletin de notes</div>
              </div>
              <div className="h-[3px] w-16 -mt-2.5 mb-2" style={{ background: pal.rule }} />
              <table className="w-full border-collapse mb-2" style={{ border: `1px solid ${pal.line}` }}>
                <thead><tr style={{ background: pal.accent, color: pal.accentText }}><th className="p-1 text-left">Matière</th><th className="p-1">Moy.</th><th className="p-1">Coef.</th></tr></thead>
                <tbody><tr><td className="p-1" style={{ border: `1px solid ${pal.line}` }}>Mathématiques</td><td className="p-1 text-center" style={{ border: `1px solid ${pal.line}` }}>15,00</td><td className="p-1 text-center" style={{ border: `1px solid ${pal.line}` }}>4</td></tr></tbody>
              </table>
              <div className="rounded-md px-2 py-1.5" style={{ background: pal.soft, border: `1px solid ${pal.line}` }}>Moyenne générale : <b style={{ color: pal.accent }}>14,50 / 20</b> · Rang : <b>3e</b></div>
            </div>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Les fonds des bulletins restent blancs : les couleurs servent uniquement aux titres, filets et en-têtes de tableaux.</p>

        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void save()} disabled={!dirty || invalid || saving} className="gap-2">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Enregistrer</Button>
          <Button variant="outline" onClick={() => setDraft(initial)} disabled={!dirty || saving} className="gap-2"><Undo2 className="h-4 w-4" />Annuler</Button>
          <Button variant="outline" onClick={() => setDraft({ theme_primary: "", theme_secondary: "", theme_accent: "" })} disabled={saving} className="gap-2"><RotateCcw className="h-4 w-4" />Restaurer les couleurs par défaut</Button>
        </div>
        <p className="text-xs text-muted-foreground">« Restaurer » remet les couleurs de l'application dans l'aperçu ; cliquez ensuite sur Enregistrer pour confirmer.</p>
      </CardContent>
    </Card>
  );
}
