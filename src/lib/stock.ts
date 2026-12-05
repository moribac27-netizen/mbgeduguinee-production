/** Stocks : statut d'un article et prévision de rupture (calcul transparent, sans modèle). */

export type StockStatus = "rupture" | "bas" | "ok";

export function stockStatus(quantity: number, min: number): StockStatus {
  if (quantity <= 0) return "rupture";
  if (quantity <= min) return "bas";
  return "ok";
}
export const STATUS_LABEL: Record<StockStatus, string> = { rupture: "En rupture", bas: "Stock bas", ok: "Suffisant" };

export interface Move { kind: string; qty_delta: number | string; occurred_on: string }

export interface Forecast {
  /** Consommation moyenne par jour (sorties seulement), ou null si l'historique est insuffisant. */
  perDay: number | null;
  daysLeft: number | null;
  reason?: string;
}

const DAY = 86_400_000;
export const MIN_HISTORY_DAYS = 30;
export const MIN_OUTPUTS = 3;

/**
 * Consommation = somme des sorties sur la fenêtre / nombre de jours de la fenêtre.
 * La fenêtre commence au plus tôt à la première écriture de l'article : on ne divise pas par des jours sans suivi.
 * Moins de 30 jours de suivi ou de 3 sorties → pas de prévision (rien d'inventé).
 */
export function forecastStock(quantity: number, moves: Move[], today: string, windowDays = 90): Forecast {
  const outs = moves.filter((m) => m.kind === "sortie");
  if (moves.length === 0) return { perDay: null, daysLeft: null, reason: "Aucun mouvement" };
  const first = Math.min(...moves.map((m) => Date.parse(m.occurred_on)));
  const now = Date.parse(today);
  const span = Math.min(windowDays, Math.floor((now - first) / DAY) + 1);
  if (span < MIN_HISTORY_DAYS) return { perDay: null, daysLeft: null, reason: `Suivi de ${Math.max(span, 0)} jour(s) seulement (30 jours minimum)` };
  const since = now - windowDays * DAY;
  const used = outs.filter((m) => Date.parse(m.occurred_on) >= since);
  if (used.length < MIN_OUTPUTS) return { perDay: null, daysLeft: null, reason: "Trop peu de sorties pour estimer la consommation" };
  const total = used.reduce((a, m) => a + Math.abs(Number(m.qty_delta)), 0);
  const perDay = total / span;
  if (perDay <= 0) return { perDay: 0, daysLeft: null };
  return { perDay, daysLeft: Math.max(0, Math.floor(quantity / perDay)) };
}
