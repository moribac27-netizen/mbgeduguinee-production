/**
 * Prévisions financières — statistiques simples et transparentes (moyenne des 3 derniers mois complets).
 * Aucune prévision n'est affichée si l'historique est insuffisant : on montre alors seulement ce qui est connu
 * (frais dus, encaissés, restant à encaisser). Ce sont des estimations, pas des engagements.
 */

export const FORECAST_MONTHS = 3;
const ym = (d: string) => d.slice(0, 7);

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** Totaux par mois (AAAA-MM). */
export function monthlyTotals(rows: { date: string | null | undefined; amount: number | string | null }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) {
    if (!r.date) continue;
    const k = ym(String(r.date));
    m.set(k, (m.get(k) ?? 0) + Number(r.amount ?? 0));
  }
  return m;
}

/** Mois restants dans l'année scolaire après le mois en cours (jusqu'à juin inclus). */
export function monthsLeftInYear(today: string): number {
  const [y, m] = ym(today).split("-").map(Number);
  const endY = m >= 9 ? y + 1 : y;
  return Math.max(0, (endY * 12 + 5) - (y * 12 + (m - 1)));
}

export interface HistoryCheck { ok: boolean; months: string[]; values: number[]; reason?: string }

/** Les 3 derniers mois COMPLETS, utilisables seulement si le suivi a commencé avant le premier d'entre eux. */
export function lastCompleteMonths(totals: Map<string, number>, today: string, firstActivity: string | null, n = FORECAST_MONTHS): HistoryCheck {
  const cur = ym(today);
  const months = Array.from({ length: n }, (_, i) => addMonths(cur, -(n - i)));
  if (!firstActivity) return { ok: false, months, values: [], reason: "Aucun mouvement enregistré pour l'instant." };
  if (ym(firstActivity) > months[0]) return { ok: false, months, values: [], reason: `Historique trop court : il faut ${n} mois complets de suivi (le suivi a commencé en ${ym(firstActivity)}).` };
  return { ok: true, months, values: months.map((m) => totals.get(m) ?? 0) };
}

export interface CollectionScenarios { prudent: number; moyen: number; optimiste: number; avgMonthly: number }

/** Total encaissé attendu en fin d'année, selon la plus faible / la moyenne / la plus forte des 3 derniers mois, plafonné au restant dû. */
export function collectionScenarios(paid: number, remaining: number, values: number[], monthsLeft: number): CollectionScenarios {
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const cap = (perMonth: number) => paid + Math.min(Math.max(remaining, 0), Math.max(perMonth, 0) * monthsLeft);
  return { prudent: cap(Math.min(...values)), moyen: cap(avg), optimiste: cap(Math.max(...values)), avgMonthly: avg };
}

/** Nombre de mois nécessaires pour encaisser le restant au rythme moyen (null si rythme nul). */
export function monthsToCollect(remaining: number, avgMonthly: number): number | null {
  if (remaining <= 0) return 0;
  if (avgMonthly <= 0) return null;
  return Math.ceil(remaining / avgMonthly);
}
