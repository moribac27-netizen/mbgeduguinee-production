/**
 * Moteur d'apprentissage des risques (régression logistique) — PRÊT MAIS INACTIF tant que les données manquent.
 *
 * Principes (cahier des charges) :
 *  - on n'affiche jamais de pourcentage sans données suffisantes ET sans validation sur des élèves/années NON utilisés pour l'entraînement ;
 *  - un seul établissement à la fois (aucun mélange de données entre écoles) ;
 *  - qualité mesurée : précision, rappel, F1, score de Brier et calibration ; un modèle sous les seuils reste désactivé ;
 *  - les résultats aident à décider, jamais à sanctionner.
 *
 * Le découpage entraînement / test est TEMPOREL (années les plus anciennes pour apprendre, la plus récente pour tester),
 * ce qui évite toute fuite d'information du futur vers le passé.
 */

export const ML_REQUIREMENTS = {
  minLabeled: 300,       // exemples étiquetés (élève-année avec issue connue)
  minPositives: 30,      // cas positifs (ex. échec réel) pour apprendre quelque chose
  minNegatives: 30,
  minYears: 2,           // années scolaires distinctes (une pour apprendre, une pour tester)
  minF1: 0.6,
  maxBrier: 0.2,         // calibration : en dessous = probabilités fiables
  minTestSize: 50,
} as const;

export interface Example { features: number[]; label: 0 | 1; year: string }

export interface Readiness { ready: boolean; labeled: number; positives: number; negatives: number; years: number; missing: string[] }

export function readiness(examples: Example[]): Readiness {
  const positives = examples.filter((e) => e.label === 1).length;
  const negatives = examples.length - positives;
  const years = new Set(examples.map((e) => e.year)).size;
  const R = ML_REQUIREMENTS;
  const missing: string[] = [];
  if (examples.length < R.minLabeled) missing.push(`${R.minLabeled - examples.length} exemple(s) étiqueté(s) de plus (${examples.length}/${R.minLabeled})`);
  if (positives < R.minPositives) missing.push(`${R.minPositives - positives} cas positif(s) de plus (${positives}/${R.minPositives})`);
  if (negatives < R.minNegatives) missing.push(`${R.minNegatives - negatives} cas négatif(s) de plus (${negatives}/${R.minNegatives})`);
  if (years < R.minYears) missing.push(`${R.minYears - years} année(s) scolaire(s) de plus (${years}/${R.minYears})`);
  return { ready: missing.length === 0, labeled: examples.length, positives, negatives, years, missing };
}

/** Découpage temporel : la dernière année sert de test. */
export function temporalSplit(examples: Example[]): { train: Example[]; test: Example[] } {
  const years = Array.from(new Set(examples.map((e) => e.year))).sort();
  if (years.length < 2) return { train: examples, test: [] };
  const last = years[years.length - 1];
  return { train: examples.filter((e) => e.year !== last), test: examples.filter((e) => e.year === last) };
}

export interface Model { weights: number[]; bias: number; mean: number[]; std: number[] }

const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

/** Régression logistique par descente de gradient, variables standardisées, régularisation L2, classes rééquilibrées. */
export function train(examples: Example[], opts: { epochs?: number; lr?: number; l2?: number } = {}): Model {
  const { epochs = 600, lr = 0.1, l2 = 0.01 } = opts;
  const d = examples[0]?.features.length ?? 0;
  const n = examples.length;
  const mean = Array(d).fill(0), std = Array(d).fill(1);
  for (let j = 0; j < d; j++) {
    mean[j] = examples.reduce((a, e) => a + e.features[j], 0) / n;
    const v = examples.reduce((a, e) => a + (e.features[j] - mean[j]) ** 2, 0) / n;
    std[j] = Math.sqrt(v) || 1;
  }
  const X = examples.map((e) => e.features.map((x, j) => (x - mean[j]) / std[j]));
  const pos = examples.filter((e) => e.label === 1).length;
  const wPos = pos ? n / (2 * pos) : 1, wNeg = n - pos ? n / (2 * (n - pos)) : 1;
  const w = Array(d).fill(0); let b = 0;
  for (let t = 0; t < epochs; t++) {
    const gw = Array(d).fill(0); let gb = 0;
    for (let i = 0; i < n; i++) {
      let z = b; for (let j = 0; j < d; j++) z += w[j] * X[i][j];
      const sw = examples[i].label === 1 ? wPos : wNeg;
      const err = (sigmoid(z) - examples[i].label) * sw;
      for (let j = 0; j < d; j++) gw[j] += err * X[i][j];
      gb += err;
    }
    for (let j = 0; j < d; j++) w[j] -= lr * (gw[j] / n + l2 * w[j]);
    b -= lr * (gb / n);
  }
  return { weights: w, bias: b, mean, std };
}

export function predict(m: Model, features: number[]): number {
  let z = m.bias;
  for (let j = 0; j < m.weights.length; j++) z += m.weights[j] * ((features[j] - m.mean[j]) / m.std[j]);
  return sigmoid(z);
}

export interface Metrics { n: number; precision: number; recall: number; f1: number; brier: number; calibration: { bin: string; n: number; predicted: number; observed: number }[] }

export function evaluate(m: Model, test: Example[], threshold = 0.5): Metrics {
  let tp = 0, fp = 0, fn = 0, brier = 0;
  const bins = Array.from({ length: 5 }, () => ({ n: 0, p: 0, o: 0 }));
  for (const e of test) {
    const p = predict(m, e.features);
    const yhat = p >= threshold ? 1 : 0;
    if (yhat && e.label) tp++; else if (yhat && !e.label) fp++; else if (!yhat && e.label) fn++;
    brier += (p - e.label) ** 2;
    const k = Math.min(4, Math.floor(p * 5)); bins[k].n++; bins[k].p += p; bins[k].o += e.label;
  }
  const precision = tp + fp ? tp / (tp + fp) : 0, recall = tp + fn ? tp / (tp + fn) : 0;
  return {
    n: test.length, precision, recall, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
    brier: test.length ? brier / test.length : 1,
    calibration: bins.map((b, i) => ({ bin: `${i * 20}–${(i + 1) * 20} %`, n: b.n, predicted: b.n ? b.p / b.n : 0, observed: b.n ? b.o / b.n : 0 })),
  };
}

export type Verdict = { status: "inactif"; reasons: string[] } | { status: "refuse"; metrics: Metrics; reasons: string[] } | { status: "actif"; model: Model; metrics: Metrics };

/** Entraîne et valide ; n'active le modèle que s'il passe tous les seuils sur des données de test jamais vues. */
export function trainAndValidate(examples: Example[]): Verdict {
  const r = readiness(examples);
  if (!r.ready) return { status: "inactif", reasons: r.missing };
  const { train: tr, test } = temporalSplit(examples);
  const R = ML_REQUIREMENTS;
  if (test.length < R.minTestSize || !test.some((e) => e.label === 1)) return { status: "inactif", reasons: [`Jeu de test insuffisant (${test.length}/${R.minTestSize} exemples, dont des cas positifs).`] };
  const model = train(tr);
  const metrics = evaluate(model, test);
  const reasons: string[] = [];
  if (metrics.f1 < R.minF1) reasons.push(`F1 trop faible (${metrics.f1.toFixed(2)} < ${R.minF1}).`);
  if (metrics.brier > R.maxBrier) reasons.push(`Probabilités mal calibrées (Brier ${metrics.brier.toFixed(2)} > ${R.maxBrier}).`);
  return reasons.length ? { status: "refuse", metrics, reasons } : { status: "actif", model, metrics };
}
