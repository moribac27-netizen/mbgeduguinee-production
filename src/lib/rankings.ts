/**
 * Logique de calcul des moyennes et du classement — SOURCE UNIQUE.
 *
 * Extrait de BulletinDocument.tsx (qui l'utilise désormais via ce fichier)
 * pour être réutilisé par les listes générales de résultats et les
 * classements par niveau, sans dupliquer le calcul.
 *
 * Ne pas réimplémenter ce calcul ailleurs : tout nouvel écran qui a besoin
 * d'une moyenne ou d'un rang doit importer `computeRanking` d'ici.
 */

import { atLevelCoefficient } from "./subject-levels";
import { bulletinPeriods, periodLabel as _periodLabel, periodsFor as _periodsFor, type PeriodConfig } from "./periods";

/* ------------------------------------------------------------------ */
/* Pondération des évaluations                                         */
/* ------------------------------------------------------------------ */

export type EvalWeights = Record<string, number>;
/** Usage courant : composition et examen comptent double. Réglable par école. */
export const DEFAULT_EVAL_WEIGHTS: EvalWeights = { composition: 2, examen: 2, devoir: 1, controle: 1 };

export function normalizeWeights(raw: unknown): EvalWeights {
  const out: EvalWeights = { ...DEFAULT_EVAL_WEIGHTS };
  if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0 && n <= 10) out[k] = n;
    }
  }
  return out;
}

/**
 * Moyenne d'une matière pour un élève : dans chaque période, moyenne des notes
 * pondérée par le type d'évaluation ; sur plusieurs périodes, moyenne des
 * périodes (chaque période compte autant). Sans `weights`, toutes les notes
 * d'une période comptent pareil.
 */
export function subjectAverage(rows: any[], weights?: EvalWeights): number | null {
  if (!rows.length) return null;
  const byPeriod = new Map<string, any[]>();
  for (const g of rows) {
    const k = String(g.period ?? "");
    const a = byPeriod.get(k) ?? [];
    a.push(g);
    byPeriod.set(k, a);
  }
  const avgs: number[] = [];
  byPeriod.forEach((gs) => {
    let tw = 0, tc = 0;
    for (const g of gs) {
      const w = weights ? (weights[String(g.evaluation_type ?? "")] ?? 1) : 1;
      tw += Number(g.score) * w;
      tc += w;
    }
    if (tc > 0) avgs.push(tw / tc);
    else avgs.push(gs.reduce((a, g) => a + Number(g.score), 0) / gs.length);
  });
  return avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null;
}

/** Périodes par défaut (trimestres). Pour une école précise, utiliser usePeriods().bulletin. */
export const BULLETIN_PERIODS = bulletinPeriods();

export function periodLabel(period: string) {
  return _periodLabel(period);
}

export function appreciation(note: number | null, max: 10 | 20 = 20): string {
  if (note == null) return "—";
  const n = max === 10 ? note * 2 : note;
  if (n >= 18) return "Excellent";
  if (n >= 16) return "Très Bien";
  if (n >= 14) return "Bien";
  if (n >= 12) return "Assez Bien";
  if (n >= 10) return "Passable";
  if (n >= 8) return "Insuffisant";
  if (n >= 5) return "Médiocre";
  return "Très faible";
}

export function decision(avg: number | null, level: string, max: 10 | 20 = 20): string {
  if (avg == null) return "—";
  const n = max === 10 ? avg * 2 : avg;
  const isExam = /terminale|3ème|3eme|cm2/i.test(level);
  if (n >= 10) return "Admis(e) en classe supérieure";
  if (n >= 8.5) return isExam ? "Autorisé(e) à composer" : "Passage conditionnel";
  if (n >= 6) return "Redoublement";
  return "Redoublement ou réorientation (décision du conseil)";
}

/** Codes de notes à rassembler pour une période ; `cfg` = réglage de l'école. */
export function periodsFor(period: string, cfg?: PeriodConfig): string[] {
  return _periodsFor(period, cfg);
}

export interface SubjectAvg {
  subject: any;
  avg: number | null;
  appreciation: string;
}

export interface RankedStudent {
  student: any;
  perSubject: SubjectAvg[];
  avg: number | null;
  totalW: number;
  totalC: number;
  rank: number | null;
}

/**
 * Calcule, pour un ensemble d'élèves donné (une classe, un niveau entier,
 * ou plusieurs niveaux regroupés), la moyenne générale pondérée par
 * coefficient et le rang de chacun au sein de ce groupe.
 *
 * `maxScore` doit être déterminé par l'appelant via `maxScoreForLevel()`
 * (src/lib/grading.ts) — jamais recalculé ici, pour garder une seule
 * règle 10/20 dans toute l'application.
 */
export function computeRanking(
  students: any[],
  grades: any[],
  subjects: any[],
  maxScore: 10 | 20,
  weights?: EvalWeights,
  levelOf?: (student: any) => string | null | undefined,
): RankedStudent[] {
  const computed = students
    .map((s: any) => {
      const sg = grades.filter((g: any) => g.student_id === s.id);
      let totalW = 0;
      let totalC = 0;
      // Coefficient propre au niveau de la classe de l'élève s'il est défini (sinon coefficient général).
      const lvl = levelOf ? levelOf(s) : s.classes?.level;
      const perSubject: SubjectAvg[] = subjects.map((rawSub: any) => {
        const sub = atLevelCoefficient(rawSub, lvl);
        const gs = sg.filter((x: any) => x.subject_id === sub.id);
        const avg = subjectAverage(gs, weights);
        const coef = Number(sub.coefficient);
        if (avg != null && Number.isFinite(avg) && Number.isFinite(coef)) {
          totalW += avg * coef;
          totalC += coef;
        }
        return { subject: sub, avg, appreciation: appreciation(avg, maxScore) };
      });
      const avg = totalC > 0 ? totalW / totalC : null;
      return { student: s, perSubject, avg, totalW, totalC };
    })
    .sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));

  // Ex æquo : même rang pour des moyennes identiques à 2 décimales (classement « olympique » : 1, 1, 3).
  let lastKey: number | null = null;
  let lastRank = 0;
  return computed.map((r, i) => {
    if (r.avg == null) return { ...r, rank: null };
    const key = Math.round(r.avg * 100);
    if (key !== lastKey) { lastRank = i + 1; lastKey = key; }
    return { ...r, rank: lastRank };
  });
}

/**
 * Moyenne d'un élève à partir de ses seules notes (espaces parent / élève, fiches) : même règle que le
 * bulletin — moyenne par matière (pondération par type d'évaluation, puis par période), puis moyenne
 * pondérée par le coefficient de la matière (propre au niveau s'il est défini).
 * Les notes portent `subjects: { name, coefficient, level_coefficients? }`.
 */
export function overallFromGrades(
  grades: any[],
  weights?: EvalWeights,
  level?: string | null,
): { overall: number | null; perSubject: { name: string; avg: number }[] } {
  const by = new Map<string, { sub: any; rows: any[] }>();
  for (const g of grades) {
    const key = String(g.subject_id ?? g.subjects?.name ?? "—");
    const cur = by.get(key) ?? { sub: g.subjects ?? { name: "—", coefficient: 1 }, rows: [] };
    cur.rows.push(g);
    by.set(key, cur);
  }
  let tw = 0, tc = 0;
  const perSubject: { name: string; avg: number }[] = [];
  by.forEach(({ sub, rows }) => {
    const avg = subjectAverage(rows, weights);
    if (avg == null || !Number.isFinite(avg)) return;
    const coef = atLevelCoefficient({ coefficient: sub.coefficient ?? 1, level_coefficients: sub.level_coefficients }, level).coefficient;
    const c = Number(coef);
    perSubject.push({ name: String(sub.name ?? "—"), avg });
    if (Number.isFinite(c) && c > 0) { tw += avg * c; tc += c; }
  });
  return { overall: tc > 0 ? tw / tc : null, perSubject };
}
