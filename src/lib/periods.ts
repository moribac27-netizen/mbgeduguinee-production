/**
 * Périodes d'évaluation d'une école — SOURCE UNIQUE.
 *
 * Trois systèmes, choisis dans Paramètres :
 *  - trimester : T1, T2, T3
 *  - semester  : S1, S2
 *  - bimester  : P1…Pn (périodes courtes, ex. une évaluation tous les 2 mois ; n réglable de 2 à 8)
 *
 * Les anciennes notes restent lisibles : T1–T3 sont toujours reconnues,
 * et les semestres historiques (S1 = T1+T2, S2 = T3) continuent de
 * fonctionner pour les écoles en trimestres.
 */

export type PeriodSystem = "trimester" | "semester" | "bimester";
export interface PeriodConfig { system: PeriodSystem; count: number }
export const DEFAULT_PERIOD_CONFIG: PeriodConfig = { system: "trimester", count: 3 };
export const MIN_PERIODS = 2;
export const MAX_PERIODS = 8;

export function normalizeConfig(school?: { period_system?: string | null; period_count?: number | null } | null): PeriodConfig {
  const s = school?.period_system;
  if (s === "semester") return { system: "semester", count: 2 };
  if (s === "bimester") {
    const n = Math.round(Number(school?.period_count ?? 5));
    return { system: "bimester", count: Math.min(MAX_PERIODS, Math.max(MIN_PERIODS, Number.isFinite(n) ? n : 5)) };
  }
  return DEFAULT_PERIOD_CONFIG;
}

const ORD = ["1er", "2ème", "3ème"];

/** Périodes sur lesquelles on SAISIT des notes. */
export function entryPeriods(cfg: PeriodConfig = DEFAULT_PERIOD_CONFIG): { v: string; l: string }[] {
  if (cfg.system === "semester") return [{ v: "S1", l: "Semestre 1" }, { v: "S2", l: "Semestre 2" }];
  if (cfg.system === "bimester") return Array.from({ length: cfg.count }, (_, i) => ({ v: `P${i + 1}`, l: `Période ${i + 1}` }));
  return [{ v: "T1", l: "Trimestre 1" }, { v: "T2", l: "Trimestre 2" }, { v: "T3", l: "Trimestre 3" }];
}

/** Périodes proposées pour un bulletin / classement (saisies + regroupements). */
export function bulletinPeriods(cfg: PeriodConfig = DEFAULT_PERIOD_CONFIG): { v: string; l: string }[] {
  if (cfg.system === "semester") return [{ v: "S1", l: "1er Semestre" }, { v: "S2", l: "2ème Semestre" }, { v: "ANNUAL", l: "Année complète" }];
  if (cfg.system === "bimester") return [...entryPeriods(cfg).map((p) => ({ v: p.v, l: `${p.l} (${p.v})` })), { v: "ANNUAL", l: "Année complète" }];
  return [
    { v: "T1", l: `${ORD[0]} Trimestre` }, { v: "T2", l: `${ORD[1]} Trimestre` }, { v: "T3", l: `${ORD[2]} Trimestre` },
    { v: "S1", l: "1er Semestre" }, { v: "S2", l: "2ème Semestre" }, { v: "ANNUAL", l: "Année complète" },
  ];
}

export function periodLabel(period: string): string {
  if (/^P\d+$/.test(period)) return `Période ${period.slice(1)}`;
  const all = [...bulletinPeriods(DEFAULT_PERIOD_CONFIG), { v: "S1", l: "1er Semestre" }, { v: "S2", l: "2ème Semestre" }];
  return all.find((p) => p.v === period)?.l ?? period;
}

/** Codes de notes à rassembler pour une période demandée. */
export function periodsFor(period: string, cfg: PeriodConfig = DEFAULT_PERIOD_CONFIG): string[] {
  if (period === "ANNUAL") return entryPeriods(cfg).map((p) => p.v);
  if (cfg.system === "trimester") {
    if (period === "S1") return ["T1", "T2"];
    if (period === "S2") return ["T3"];
  }
  return [period];
}

/** Ordre d'affichage chronologique des codes de période. */
export function periodRank(period: string): number {
  const m = /^([TSP])(\d+)$/.exec(period);
  if (m) return ({ T: 0, S: 10, P: 20 } as Record<string, number>)[m[1]] + Number(m[2]);
  return period === "ANNUAL" ? 99 : 98;
}

/** Une période de saisie est-elle valide pour cette école ? */
export function isEntryPeriod(period: string, cfg: PeriodConfig): boolean {
  return entryPeriods(cfg).some((p) => p.v === period);
}

/* ------------------------------------------------------------------ */
/* Dates des périodes                                                  */
/* ------------------------------------------------------------------ */

export type PeriodWindow = { start: string; end: string }; // AAAA-MM-JJ
export type PeriodDates = Record<string, Partial<PeriodWindow>>;

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Début de l'année scolaire ("2026-2027" → 2026). */
export function academicStartYear(academicYear: string): number {
  const y = Number(String(academicYear).slice(0, 4));
  return Number.isFinite(y) ? y : new Date().getUTCFullYear();
}

/** Découpage par défaut : du 1er septembre au 30 juin, en parts égales. */
export function defaultWindows(cfg: PeriodConfig, academicYear: string): Record<string, PeriodWindow> {
  const y = academicStartYear(academicYear);
  const t0 = Date.UTC(y, 8, 1), t1 = Date.UTC(y + 1, 5, 30);
  const total = Math.round((t1 - t0) / DAY) + 1;
  const codes = entryPeriods(cfg).map((p) => p.v);
  const n = codes.length;
  const out: Record<string, PeriodWindow> = {};
  codes.forEach((c, i) => {
    const s = Math.round((i * total) / n), e = Math.round(((i + 1) * total) / n) - 1;
    out[c] = { start: iso(t0 + s * DAY), end: iso(t0 + e * DAY) };
  });
  return out;
}

/** Dates effectives : valeurs de l'école si valides, sinon découpage par défaut. */
export function windowsFor(cfg: PeriodConfig, academicYear: string, overrides?: PeriodDates | null): Record<string, PeriodWindow> {
  const base = defaultWindows(cfg, academicYear);
  const re = /^\d{4}-\d{2}-\d{2}$/;
  for (const c of Object.keys(base)) {
    const o = overrides?.[c];
    const s = o?.start && re.test(o.start) ? o.start : base[c].start;
    const e = o?.end && re.test(o.end) ? o.end : base[c].end;
    if (s <= e) base[c] = { start: s, end: e };
  }
  return base;
}

export interface PeriodState {
  code: string;
  start: string;
  end: string;
  status: "avenir" | "en_cours" | "terminee";
  /** Jours restants (en cours) ; négatif ou nul inutile. */
  daysLeft: number;
}

export function periodStates(windows: Record<string, PeriodWindow>, today: string): PeriodState[] {
  return Object.entries(windows)
    .sort((a, b) => periodRank(a[0]) - periodRank(b[0]))
    .map(([code, w]) => ({
      code, ...w,
      status: today < w.start ? "avenir" : today > w.end ? "terminee" : "en_cours",
      daysLeft: Math.round((Date.parse(w.end) - Date.parse(today)) / DAY),
    }));
}
