import { useQuery } from "@tanstack/react-query";
import { CalendarClock, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { usePeriods } from "@/hooks/usePeriods";
import { periodStates, periodLabel } from "@/lib/periods";
import { getCurrentAcademicYear } from "@/lib/academic-year";

const fmt = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });

/**
 * Rappel du rythme d'évaluation : période en cours, jours restants, et alerte
 * si une période commencée n'a encore aucune note.
 */
export function PeriodReminder() {
  const { windows } = usePeriods();
  const ay = getCurrentAcademicYear();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Conakry" });
  const started = periodStates(windows, today).filter((p) => p.status !== "avenir");
  const { data: counts } = useQuery({
    queryKey: ["period-grade-counts", ay, started.map((p) => p.code).join(",")],
    enabled: started.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const out: Record<string, number> = {};
      await Promise.all(started.map(async (p) => {
        const { count } = await supabase.from("grades").select("id", { count: "exact", head: true }).eq("academic_year", ay).eq("period", p.code);
        out[p.code] = count ?? 0;
      }));
      return out;
    },
  });
  const current = started.find((p) => p.status === "en_cours");
  const missing = started.filter((p) => counts && counts[p.code] === 0 && (p.status === "terminee" || p.daysLeft <= 20));
  if (!current && !missing.length) return null;
  return (
    <div className="space-y-2">
      {current && (
        <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
          <CalendarClock className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
          <div>
            <b>{periodLabel(current.code)}</b> en cours : du {fmt(current.start)} au {fmt(current.end)}
            {current.daysLeft >= 0 && <> — il reste <b>{current.daysLeft} jour{current.daysLeft > 1 ? "s" : ""}</b> pour saisir les évaluations.</>}
            {counts && <> {counts[current.code] ?? 0} note(s) déjà saisie(s).</>}
          </div>
        </div>
      )}
      {missing.map((p) => (
        <div key={p.code} className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <div><b>{periodLabel(p.code)}</b> {p.status === "terminee" ? "est terminée" : "se termine bientôt"} et <b>aucune note</b> n'a été saisie. Pensez à organiser l'évaluation.</div>
        </div>
      ))}
    </div>
  );
}
