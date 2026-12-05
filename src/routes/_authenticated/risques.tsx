import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ShieldAlert, Info } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useRoles } from "@/hooks/useAuth";
import { todayConakry, useStudentRisks, type StudentRisk } from "@/hooks/useStudentRisks";
import { LEVEL_LABEL, RISK_LABEL, RISK_RULES, weekStart, worstLevel, type RiskLevel, type RiskType } from "@/lib/risk";
import { ML_REQUIREMENTS, readiness } from "@/lib/risk-ml";

const db = supabase as any;

export const Route = createFileRoute("/_authenticated/risques")({
  head: () => ({ meta: [{ title: "Risques élèves — MBGEduGuinée" }] }),
  component: RisquesPage,
});

const levelVariant = (l: RiskLevel) => (l === "eleve" ? "destructive" : l === "moyen" ? "default" : l === "faible" ? "secondary" : "outline");
const LevelBadge = ({ l }: { l: RiskLevel }) => <Badge variant={levelVariant(l) as any}>{LEVEL_LABEL[l]}</Badge>;
const STATUS_LABEL: Record<string, string> = { a_faire: "À faire", en_cours: "En cours", fait: "Fait", abandonne: "Abandonné" };

function RisquesPage() {
  const { roles } = useRoles();
  const isDirection = roles.some((r) => ["admin", "directeur", "directeur_etudes", "proviseur"].includes(r));
  const allowed: RiskType[] = isDirection ? ["echec", "abandon", "paiement"] : ["paiement"];
  const [type, setType] = useState<RiskType>(allowed[0]);
  useEffect(() => { if (!allowed.includes(type)) setType(allowed[0]); }, [isDirection]); // eslint-disable-line react-hooks/exhaustive-deps
  const { risks, loading, error, ay, today } = useStudentRisks();
  const [classF, setClassF] = useState("all");
  const [levelF, setLevelF] = useState("all");
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<StudentRisk | null>(null);
  const qc = useQueryClient();
  const week = weekStart(today || todayConakry());

  // Photo hebdomadaire : une fois par semaine et par école, écrite par la première personne autorisée qui ouvre la page.
  const saved = useRef(false);
  const snapshots = useQuery({
    queryKey: ["risk-snapshots", ay],
    queryFn: async () => {
      const { data, error: e } = await db.from("risk_snapshots").select("week_start, risk_type, level").eq("academic_year", ay).order("week_start", { ascending: false }).limit(5000);
      if (e) throw e;
      return data ?? [];
    },
  });
  useEffect(() => {
    if (saved.current || loading || error || !snapshots.data || risks.length === 0) return;
    const have = new Set((snapshots.data as any[]).filter((s) => s.week_start === week).map((s) => s.risk_type));
    const todo = allowed.filter((t) => !have.has(t));
    if (!todo.length) { saved.current = true; return; }
    saved.current = true;
    const rows = risks.flatMap((r) => todo.map((t) => ({ student_id: r.student.id, academic_year: ay, week_start: week, risk_type: t, level: r[t].level, factors: r[t].factors })));
    (async () => {
      for (let i = 0; i < rows.length; i += 400) {
        const { error: e } = await db.from("risk_snapshots").upsert(rows.slice(i, i + 400), { onConflict: "student_id,week_start,risk_type", ignoreDuplicates: true });
        if (e) return void console.warn("Photo hebdomadaire non enregistrée", e.message);
      }
      qc.invalidateQueries({ queryKey: ["risk-snapshots", ay] });
    })();
  }, [loading, error, snapshots.data, risks, week]); // eslint-disable-line react-hooks/exhaustive-deps

  const classes = useMemo(() => Array.from(new Set(risks.map((r) => r.className))).sort(), [risks]);
  const inScope = risks.filter((r) => classF === "all" || r.className === classF);
  const count = (l: RiskLevel) => inScope.filter((r) => r[type].level === l).length;
  const rows = inScope
    .filter((r) => levelF === "all" || r[type].level === levelF)
    .filter((r) => !q.trim() || `${r.student.full_name} ${r.student.matricule}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (["eleve", "moyen", "faible", "insuffisant"].indexOf(a[type].level) - ["eleve", "moyen", "faible", "insuffisant"].indexOf(b[type].level)) || a.student.full_name.localeCompare(b.student.full_name));

  const weeks = useMemo(() => {
    const m = new Map<string, Record<string, number>>();
    ((snapshots.data ?? []) as any[]).filter((s) => s.risk_type === type).forEach((s) => {
      const o = m.get(s.week_start) ?? {}; o[s.level] = (o[s.level] ?? 0) + 1; m.set(s.week_start, o);
    });
    return Array.from(m.entries()).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 8);
  }, [snapshots.data, type]);
  const nWeeks = new Set(((snapshots.data ?? []) as any[]).map((s) => s.week_start)).size;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold flex items-center gap-2"><ShieldAlert className="size-7" />Risques élèves</h1>
        <p className="text-muted-foreground mt-1">Repérez tôt les élèves qui ont besoin d'un accompagnement : échec scolaire, abandon, retard de paiement.</p>
      </div>

      <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
        <Info className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
        <div>
          <b>Mode observation.</b> Ces niveaux sont des <b>alertes fondées sur des règles simples</b>, expliquées pour chaque élève — pas des probabilités. Un modèle statistique ne sera proposé qu'après plusieurs mois de données validées ({nWeeks} semaine(s) enregistrée(s) pour l'instant). Une alerte aide à décider : elle ne justifie jamais seule une sanction ou une exclusion.
        </div>
      </div>

      {error && <p className="text-destructive">Impossible de charger toutes les données. Les niveaux affichés peuvent être incomplets.</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={type} onValueChange={(v) => setType(v as RiskType)}>
          <TabsList>{allowed.map((t) => <TabsTrigger key={t} value={t}>{RISK_LABEL[t]}</TabsTrigger>)}</TabsList>
        </Tabs>
        <Select value={classF} onValueChange={setClassF}>
          <SelectTrigger className="w-44"><SelectValue placeholder="Classe" /></SelectTrigger>
          <SelectContent><SelectItem value="all">Toutes les classes</SelectItem>{classes.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={levelF} onValueChange={setLevelF}>
          <SelectTrigger className="w-48"><SelectValue placeholder="Niveau" /></SelectTrigger>
          <SelectContent><SelectItem value="all">Tous les niveaux</SelectItem>{(["eleve", "moyen", "faible", "insuffisant"] as RiskLevel[]).map((l) => <SelectItem key={l} value={l}>{LEVEL_LABEL[l]}</SelectItem>)}</SelectContent>
        </Select>
        <Input className="w-56" placeholder="Nom ou matricule…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        {(["eleve", "moyen", "faible", "insuffisant"] as RiskLevel[]).map((l) => (
          <Card key={l}><CardContent className="py-3"><div className="text-xs text-muted-foreground">{LEVEL_LABEL[l]}</div><div className={`text-2xl font-bold ${l === "eleve" && count(l) > 0 ? "text-destructive" : ""}`}>{count(l)}</div></CardContent></Card>
        ))}
      </div>

      {loading ? <p className="text-muted-foreground">Analyse en cours…</p> : rows.length === 0 ? (
        <Card><CardContent className="py-8 text-center text-muted-foreground">Aucun élève pour ces filtres.</CardContent></Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr><th className="p-2">Élève</th><th className="p-2">Classe</th><th className="p-2">Niveau</th><th className="p-2">Motifs</th></tr></thead>
            <tbody>
              {rows.slice(0, 300).map((r) => (
                <tr key={r.student.id} className="border-t hover:bg-muted/30 cursor-pointer" onClick={() => setDetail(r)}>
                  <td className="p-2 font-medium">{r.student.full_name}<div className="text-xs text-muted-foreground">{r.student.matricule}</div></td>
                  <td className="p-2">{r.className}</td>
                  <td className="p-2"><LevelBadge l={r[type].level} /></td>
                  <td className="p-2 text-xs text-muted-foreground">{r[type].factors.map((f) => f.label).join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 300 && <p className="p-2 text-xs text-muted-foreground">300 premiers résultats sur {rows.length} : affinez avec les filtres.</p>}
        </div>
      )}

      <section className="space-y-2">
        <h2 className="font-semibold">Évolution — {RISK_LABEL[type]}</h2>
        {weeks.length === 0 ? <p className="text-sm text-muted-foreground">L'historique se construit semaine après semaine : la première photo est enregistrée à l'ouverture de cette page.</p> : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left"><tr><th className="p-2">Semaine du</th><th className="p-2">Élevé</th><th className="p-2">Moyen</th><th className="p-2">Faible</th><th className="p-2">Insuffisant</th></tr></thead>
              <tbody>{weeks.map(([w, o]) => (
                <tr key={w} className="border-t"><td className="p-2">{new Date(w + "T00:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC" })}</td><td className="p-2">{o.eleve ?? 0}</td><td className="p-2">{o.moyen ?? 0}</td><td className="p-2">{o.faible ?? 0}</td><td className="p-2">{o.insuffisant ?? 0}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-lg border p-3 text-sm space-y-1">
        <h2 className="font-semibold">Modèle statistique : inactif</h2>
        <p className="text-muted-foreground">Un modèle d'apprentissage est prêt, mais il ne s'active que s'il est validé sur des données jamais vues : au moins {ML_REQUIREMENTS.minLabeled} élèves dont l'issue de l'année est connue, répartis sur {ML_REQUIREMENTS.minYears} années scolaires, et des résultats suffisamment précis et bien calibrés. Tant que ce n'est pas le cas, aucune probabilité n'est affichée.</p>
        <p className="text-muted-foreground">Avancement : {readiness([]).missing.length > 0 ? `${nWeeks} semaine(s) d'observation enregistrée(s) ; aucune année scolaire terminée avec issue connue pour l'instant.` : ""}</p>
      </section>

      <details className="rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer font-medium">Comment c'est calculé ?</summary>
        <ul className="mt-2 space-y-2 text-muted-foreground list-disc pl-5">
          <li><b>Échec scolaire</b> (au moins {RISK_RULES.failure.minGrades} notes) : moyenne générale pondérée sous {RISK_RULES.failure.highBelowPct} % du barème = élevé ; sous {RISK_RULES.failure.mediumBelowPct} % = moyen ; sinon faible. Une baisse de {RISK_RULES.failure.dropPct} points ou plus depuis la période précédente, ou la moitié des matières sous la moyenne, relève le niveau d'un cran.</li>
          <li><b>Abandon</b> (au moins {RISK_RULES.dropout.minRecords} pointages sur {RISK_RULES.dropout.windowDays} jours) : absences non justifiées ≥ {RISK_RULES.dropout.highAbsencePct} % = élevé ; ≥ {RISK_RULES.dropout.mediumAbsencePct} % = moyen. Des frais réglés à moins de {RISK_RULES.dropout.lowPaymentPct} % aggravent un risque déjà présent.</li>
          <li><b>Retard de paiement</b> : frais réglés sous {RISK_RULES.payment.highBelowPct} % = élevé ; sous {RISK_RULES.payment.mediumBelowPct} % = moyen. Pendant les premières semaines de l'année, le niveau est limité à « moyen ».</li>
          <li>Sans assez de données, le niveau est « données insuffisantes » : rien n'est deviné.</li>
        </ul>
      </details>

      {detail && <DetailDialog r={detail} allowed={allowed} week={week} onClose={() => setDetail(null)} />}
    </div>
  );
}

function DetailDialog({ r, allowed, week, onClose }: { r: StudentRisk; allowed: RiskType[]; week: string; onClose: () => void }) {
  const qc = useQueryClient();
  const key = ["risk-interventions", r.student.id];
  const { data: items = [] } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await db.from("risk_interventions").select("*").eq("student_id", r.student.id).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const [type, setType] = useState<RiskType>(allowed[0]);
  const [action, setAction] = useState("");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const overall = worstLevel(allowed.map((t) => r[t].level));

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!action.trim()) return;
    setBusy(true);
    const { error } = await db.from("risk_interventions").insert({ student_id: r.student.id, risk_type: type, action: action.trim(), due_on: due || null });
    setBusy(false);
    if (error) return toast.error(error.message);
    setAction(""); setDue("");
    qc.invalidateQueries({ queryKey: key });
  }
  async function setStatus(id: string, status: string) {
    const { error } = await db.from("risk_interventions").update({ status }).eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: key });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{r.student.full_name} <span className="text-sm text-muted-foreground font-normal">· {r.className}</span></DialogTitle>
          <DialogDescription>Dernière analyse : semaine du {new Date(week + "T00:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC" })} · niveau général : {LEVEL_LABEL[overall]}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {allowed.map((t) => (
            <div key={t} className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between"><span className="font-medium">{RISK_LABEL[t]}</span><LevelBadge l={r[t].level} /></div>
              <ul className="text-sm space-y-1">{r[t].factors.map((f) => <li key={f.label}><b>{f.label} :</b> <span className="text-muted-foreground">{f.detail}</span></li>)}</ul>
              {r[t].recommendations.length > 0 && <ul className="text-sm list-disc pl-5">{r[t].recommendations.map((x) => <li key={x}>{x}</li>)}</ul>}
            </div>
          ))}
          <div className="space-y-2">
            <h3 className="font-semibold text-sm">Suivi des actions</h3>
            {items.length === 0 && <p className="text-sm text-muted-foreground">Aucune action enregistrée.</p>}
            {items.map((i: any) => (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm">
                <div><Badge variant="outline">{RISK_LABEL[i.risk_type as RiskType]}</Badge> {i.action}{i.due_on && <span className="text-xs text-muted-foreground"> · avant le {new Date(i.due_on + "T00:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC" })}</span>}</div>
                <Select value={i.status} onValueChange={(v) => setStatus(i.id, v)}>
                  <SelectTrigger className="w-32 h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(STATUS_LABEL).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            ))}
            <form onSubmit={add} className="grid gap-2 sm:grid-cols-[9rem_1fr_9rem_auto] items-end">
              <div><Label className="text-xs">Risque</Label>
                <Select value={type} onValueChange={(v) => setType(v as RiskType)}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{allowed.map((t) => <SelectItem key={t} value={t}>{RISK_LABEL[t]}</SelectItem>)}</SelectContent></Select></div>
              <div><Label className="text-xs">Action prévue</Label><Input maxLength={500} placeholder="Ex. Entretien avec les parents" value={action} onChange={(e) => setAction(e.target.value)} /></div>
              <div><Label className="text-xs">Avant le</Label><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
              <Button type="submit" disabled={busy || !action.trim()}>Ajouter</Button>
            </form>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
