import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Info, TrendingUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { getCurrentAcademicYear } from "@/lib/academic-year";
import { academicYearStart, adjustmentsByStudent, feeStatus, isTuitionPayment } from "@/lib/fees";
import { collectionScenarios, lastCompleteMonths, monthlyTotals, monthsLeftInYear, monthsToCollect } from "@/lib/finance-forecast";
import { LEVEL_LABEL, paymentRisk, yearElapsed, type RiskLevel } from "@/lib/risk";

const db = supabase as any;

export const Route = createFileRoute("/_authenticated/previsions")({
  head: () => ({ meta: [{ title: "Prévisions financières — MBGEduGuinée" }] }),
  component: PrevisionsPage,
});

const fmt = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Math.round(n));
const monthLabel = (m: string) => new Date(m + "-01T00:00:00Z").toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Conakry" });

function PrevisionsPage() {
  const ay = getCurrentAcademicYear();
  const since = academicYearStart();
  const students = useQuery({
    queryKey: ["fc-students", ay],
    queryFn: async () => fetchAll<any>((from, to) =>
      db.from("students").select("id, status, classes(annual_fee), payments(amount, validation_status, payment_type, paid_at)").order("id").range(from, to)),
  });
  const adjustments = useQuery({
    queryKey: ["fc-adjustments", ay],
    queryFn: async () => {
      const { data, error } = await db.from("fee_adjustments").select("student_id, amount").eq("academic_year", ay).is("voided_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });
  const expenses = useQuery({
    queryKey: ["fc-expenses", ay],
    queryFn: async () => fetchAll<any>((from, to) =>
      db.from("expenses").select("amount, occurred_at").is("voided_at", null).gte("occurred_at", since).order("id").range(from, to)),
  });
  const firstPay = useQuery({
    queryKey: ["fc-first-payment"],
    queryFn: async () => {
      const { data } = await db.from("payments").select("paid_at").eq("validation_status", "validé").order("paid_at", { ascending: true }).limit(1);
      return (data?.[0]?.paid_at as string | undefined)?.slice(0, 10) ?? null;
    },
  });
  const firstExp = useQuery({
    queryKey: ["fc-first-expense"],
    queryFn: async () => {
      const { data } = await db.from("expenses").select("occurred_at").is("voided_at", null).order("occurred_at", { ascending: true }).limit(1);
      return (data?.[0]?.occurred_at as string | undefined) ?? null;
    },
  });

  const t = today();
  const calc = useMemo(() => {
    if (!students.data) return null;
    const adj = adjustmentsByStudent(adjustments.data ?? []);
    let due = 0, paid = 0;
    const levels: Record<RiskLevel, { n: number; remaining: number }> = { eleve: { n: 0, remaining: 0 }, moyen: { n: 0, remaining: 0 }, faible: { n: 0, remaining: 0 }, insuffisant: { n: 0, remaining: 0 } };
    const payRows: { date: string | null; amount: number }[] = [];
    // Mêmes règles que le tableau de bord et la vue Fondateur : élèves actifs seulement, trop-perçu plafonné élève par élève.
    for (const s of students.data) {
      if (s.status !== "actif") continue;
      const f = feeStatus(s.classes?.annual_fee, s.payments, since, adj.get(s.id) ?? 0);
      due += f.due; paid += Math.min(f.paid, f.due);
      const lvl = paymentRisk({ due: f.due, pct: f.pct, yearElapsed: yearElapsed(t) }).level;
      levels[lvl].n++; levels[lvl].remaining += f.remaining;
      for (const p of s.payments ?? []) if (p.validation_status === "validé" && isTuitionPayment(p.payment_type)) payRows.push({ date: p.paid_at ? String(p.paid_at).slice(0, 10) : null, amount: Number(p.amount ?? 0) });
    }
    return { due, paid, remaining: Math.max(due - paid, 0), levels, payTotals: monthlyTotals(payRows) };
  }, [students.data, adjustments.data, since, t]);

  const expTotals = useMemo(() => monthlyTotals((expenses.data ?? []).map((e: any) => ({ date: e.occurred_at, amount: e.amount }))), [expenses.data]);

  if (students.isError) return <p className="text-destructive">Impossible de charger les données financières.</p>;
  if (!calc) return <p className="text-muted-foreground">Chargement…</p>;

  const histPay = lastCompleteMonths(calc.payTotals, t, firstPay.data ?? null);
  const scen = histPay.ok ? collectionScenarios(calc.paid, calc.remaining, histPay.values, monthsLeftInYear(t)) : null;
  const histExp = lastCompleteMonths(expTotals, t, firstExp.data ?? null);
  const avgExp = histExp.ok ? histExp.values.reduce((a, b) => a + b, 0) / histExp.values.length : null;
  const pct = calc.due > 0 ? (calc.paid / calc.due) * 100 : 0;
  const payMonths = Array.from(calc.payTotals.entries()).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 10);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold flex items-center gap-2"><TrendingUp className="size-7" />Prévisions financières</h1>
        <p className="text-muted-foreground mt-1">Où en est le recouvrement des frais, et que peut-on raisonnablement attendre d'ici la fin de l'année ?</p>
      </div>

      <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
        <Info className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
        <div>Les prévisions reposent sur la moyenne des <b>3 derniers mois complets</b> et n'apparaissent que si le suivi existe depuis assez longtemps. Ce sont des estimations prudentes, pas des engagements. Les chiffres du haut, eux, sont exacts : ils viennent des paiements validés.</div>
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Stat label="Frais dus (net des réductions)" value={`${fmt(calc.due)} GNF`} />
        <Stat label="Déjà encaissé" value={`${fmt(calc.paid)} GNF`} hint={`${Math.round(pct)} % des frais dus`} />
        <Stat label="Reste à encaisser" value={`${fmt(calc.remaining)} GNF`} />
        <Stat label="Dépenses moyennes / mois" value={avgExp !== null ? `${fmt(avgExp)} GNF` : "—"} hint={avgExp === null ? "Historique insuffisant" : "3 derniers mois complets"} />
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold">Encaissements attendus d'ici juin</h2>
        {scen ? (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left"><tr><th className="p-2">Scénario</th><th className="p-2">Rythme mensuel retenu</th><th className="p-2 text-right">Total encaissé en fin d'année</th><th className="p-2 text-right">Taux de recouvrement</th></tr></thead>
              <tbody>
                {([["Prudent", Math.min(...histPay.values), scen.prudent], ["Moyen", scen.avgMonthly, scen.moyen], ["Optimiste", Math.max(...histPay.values), scen.optimiste]] as const).map(([l, rate, tot]) => (
                  <tr key={l} className="border-t"><td className="p-2">{l}</td><td className="p-2">{fmt(rate)} GNF / mois</td><td className="p-2 text-right">{fmt(tot)} GNF</td><td className="p-2 text-right">{calc.due > 0 ? Math.round((tot / calc.due) * 100) : 0} %</td></tr>
                ))}
              </tbody>
            </table>
            <p className="p-2 text-xs text-muted-foreground">
              {(() => { const m = monthsToCollect(calc.remaining, scen.avgMonthly); return m === null ? "Aucun encaissement récent : impossible d'estimer le délai." : `Au rythme moyen, le restant serait encaissé en environ ${m} mois (il en reste ${monthsLeftInYear(t)} dans l'année scolaire).`; })()}
            </p>
          </div>
        ) : (
          <Card><CardContent className="py-5 text-sm text-muted-foreground"><b>Pas encore de prévision.</b> {histPay.reason} Les prévisions apparaîtront automatiquement dès que trois mois complets de paiements auront été enregistrés.</CardContent></Card>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Montants à risque (retard de paiement)</h2>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr><th className="p-2">Niveau d'alerte</th><th className="p-2 text-right">Élèves</th><th className="p-2 text-right">Restant dû</th></tr></thead>
            <tbody>
              {(["eleve", "moyen", "faible"] as RiskLevel[]).map((l) => (
                <tr key={l} className="border-t"><td className="p-2"><Badge variant={l === "eleve" ? "destructive" : l === "moyen" ? "default" : "secondary"}>{LEVEL_LABEL[l]}</Badge></td><td className="p-2 text-right">{calc.levels[l].n}</td><td className="p-2 text-right">{fmt(calc.levels[l].remaining)} GNF</td></tr>
              ))}
              {calc.levels.insuffisant.n > 0 && <tr className="border-t"><td className="p-2 text-muted-foreground">Sans frais renseignés ou exonérés</td><td className="p-2 text-right">{calc.levels.insuffisant.n}</td><td className="p-2 text-right">—</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Le détail élève par élève, avec les actions de relance, est dans « Risques élèves ».</p>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Encaissements par mois (frais de scolarité validés)</h2>
        {payMonths.length === 0 ? <p className="text-sm text-muted-foreground">Aucun paiement validé cette année.</p> : (
          <div className="overflow-x-auto rounded-lg border max-w-md">
            <table className="w-full text-sm"><tbody>{payMonths.map(([m, v]) => <tr key={m} className="border-t first:border-t-0"><td className="p-2 capitalize">{monthLabel(m)}</td><td className="p-2 text-right">{fmt(v)} GNF</td></tr>)}</tbody></table>
          </div>
        )}
      </section>
      {!histExp.ok && <p className="text-xs text-muted-foreground">Dépenses : {histExp.reason}</p>}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <Card><CardContent className="py-3"><div className="text-xs text-muted-foreground">{label}</div><div className="text-xl font-bold">{value}</div>{hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}</CardContent></Card>;
}
