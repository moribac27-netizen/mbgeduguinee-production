/**
 * Indicateurs d'alerte élève — MODE OBSERVATION.
 *
 * Ce ne sont PAS des probabilités : ce sont des règles simples, affichées avec leurs motifs, appliquées aux données
 * de l'année en cours (notes, absences, paiements). Faute de données suffisantes, le niveau est « insuffisant »
 * plutôt qu'inventé. Un modèle statistique ne sera proposé que lorsque l'historique le permettra (voir risk-ml.ts).
 * Une alerte aide à décider ; elle ne déclenche jamais seule une sanction ou une décision défavorable.
 */

export type RiskType = "echec" | "abandon" | "paiement";
export type RiskLevel = "faible" | "moyen" | "eleve" | "insuffisant";

export interface RiskFactor { label: string; detail: string }
export interface RiskResult { type: RiskType; level: RiskLevel; factors: RiskFactor[]; recommendations: string[] }

export const RISK_LABEL: Record<RiskType, string> = { echec: "Échec scolaire", abandon: "Abandon", paiement: "Retard de paiement" };
export const LEVEL_LABEL: Record<RiskLevel, string> = { faible: "Faible", moyen: "Moyen", eleve: "Élevé", insuffisant: "Données insuffisantes" };

/** Seuils (tous affichés dans l'écran « Comment c'est calculé »). */
export const RISK_RULES = {
  failure: { minGrades: 3, highBelowPct: 45, mediumBelowPct: 55, dropPct: 10, failingShare: 0.5 },
  dropout: { windowDays: 60, minRecords: 10, highAbsencePct: 25, mediumAbsencePct: 10, lowPaymentPct: 25 },
  payment: { highBelowPct: 25, mediumBelowPct: 50, earlyYearFraction: 0.15 },
} as const;

const ORDER: RiskLevel[] = ["faible", "moyen", "eleve"];
const bump = (l: RiskLevel): RiskLevel => (l === "insuffisant" ? l : ORDER[Math.min(ORDER.indexOf(l) + 1, 2)]);
const pct = (n: number) => `${Math.round(n)} %`;

export interface FailureInput {
  /** Moyenne générale en % du barème (0-100), ou null. */
  avgPct: number | null;
  nGrades: number;
  /** Variation de la moyenne entre la dernière période et la précédente, en points de % (négatif = baisse), ou null. */
  trendPct: number | null;
  failingSubjects: number;
  nSubjects: number;
}

export function failureRisk(i: FailureInput): RiskResult {
  const R = RISK_RULES.failure;
  if (i.avgPct === null || i.nGrades < R.minGrades)
    return { type: "echec", level: "insuffisant", factors: [{ label: "Notes insuffisantes", detail: `${i.nGrades} note(s) saisie(s) : ${R.minGrades} minimum pour évaluer.` }], recommendations: ["Saisir les notes de la période en cours."] };
  const factors: RiskFactor[] = [{ label: "Moyenne générale", detail: `${pct(i.avgPct)} du barème (moyenne de passage : 50 %).` }];
  let level: RiskLevel = i.avgPct < R.highBelowPct ? "eleve" : i.avgPct < R.mediumBelowPct ? "moyen" : "faible";
  if (i.trendPct !== null && i.trendPct <= -R.dropPct) { factors.push({ label: "Baisse récente", detail: `${pct(-i.trendPct)} de baisse par rapport à la période précédente.` }); level = bump(level); }
  if (i.nSubjects > 0 && i.failingSubjects / i.nSubjects >= R.failingShare && i.failingSubjects > 0) { factors.push({ label: "Matières en difficulté", detail: `${i.failingSubjects} matière(s) sur ${i.nSubjects} sous la moyenne.` }); level = bump(level); }
  const rec: string[] = [];
  if (level !== "faible") rec.push("Rencontrer l'élève et ses parents pour faire le point.", "Proposer du soutien dans les matières les plus faibles.");
  if (level === "eleve") rec.push("Suivi hebdomadaire par le titulaire de classe.");
  return { type: "echec", level, factors, recommendations: rec };
}

export interface DropoutInput {
  records: number;      // pointages sur la fenêtre
  unexcused: number;    // absences non justifiées
  late: number;
  feePct: number | null; // % des frais payés, ou null si non applicable
  afterFirstTerm: boolean;
}

export function dropoutRisk(i: DropoutInput): RiskResult {
  const R = RISK_RULES.dropout;
  if (i.records < R.minRecords)
    return { type: "abandon", level: "insuffisant", factors: [{ label: "Présences insuffisantes", detail: `${i.records} pointage(s) sur ${R.windowDays} jours : ${R.minRecords} minimum pour évaluer.` }], recommendations: ["Faire l'appel régulièrement dans la classe."] };
  const rate = (i.unexcused / i.records) * 100;
  const factors: RiskFactor[] = [{ label: "Absences non justifiées", detail: `${i.unexcused} sur ${i.records} pointages (${pct(rate)}) sur ${R.windowDays} jours.` }];
  let level: RiskLevel = rate >= R.highAbsencePct ? "eleve" : rate >= R.mediumAbsencePct ? "moyen" : "faible";
  if (i.late >= 5) factors.push({ label: "Retards fréquents", detail: `${i.late} retard(s) sur la période.` });
  if (i.afterFirstTerm && i.feePct !== null && i.feePct < R.lowPaymentPct && level !== "faible") { factors.push({ label: "Frais très peu réglés", detail: `${pct(i.feePct)} des frais payés : facteur de fragilité associé aux absences.` }); level = bump(level); }
  const rec: string[] = [];
  if (level !== "faible") rec.push("Contacter la famille pour comprendre les absences.");
  if (level === "eleve") rec.push("Visite ou entretien avec la direction.", "Étudier un échéancier de paiement adapté si la situation financière est en cause.");
  return { type: "abandon", level, factors, recommendations: rec };
}

export interface PaymentInput { due: number; pct: number; yearElapsed: number /* 0..1 depuis le 1er septembre */ }

export function paymentRisk(i: PaymentInput): RiskResult {
  const R = RISK_RULES.payment;
  if (i.due <= 0) return { type: "paiement", level: "insuffisant", factors: [{ label: "Aucun montant dû", detail: "Frais non renseignés pour la classe, ou élève exonéré." }], recommendations: [] };
  const factors: RiskFactor[] = [{ label: "Frais réglés", detail: `${pct(i.pct)} du montant dû pour l'année.` }];
  let level: RiskLevel = i.pct < R.highBelowPct ? "eleve" : i.pct < R.mediumBelowPct ? "moyen" : "faible";
  if (i.yearElapsed < R.earlyYearFraction && level === "eleve") { level = "moyen"; factors.push({ label: "Début d'année", detail: "Niveau limité à « moyen » : les premières semaines de l'année." }); }
  const rec: string[] = [];
  if (level !== "faible") rec.push("Envoyer un rappel de paiement aux parents.");
  if (level === "eleve") rec.push("Proposer un échéancier ou étudier une réduction.");
  return { type: "paiement", level, factors, recommendations: rec };
}

/** Part de l'année scolaire écoulée (1er septembre → 30 juin), entre 0 et 1. */
export function yearElapsed(today: string): number {
  const d = new Date(today + "T00:00:00Z");
  const y = d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  const t0 = Date.UTC(y, 8, 1), t1 = Date.UTC(y + 1, 5, 30);
  return Math.min(1, Math.max(0, (d.getTime() - t0) / (t1 - t0)));
}

/** Lundi de la semaine d'une date (clé des photos hebdomadaires). */
export function weekStart(today: string): string {
  const d = new Date(today + "T00:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - dow * 86_400_000).toISOString().slice(0, 10);
}

/** Niveau le plus élevé parmi des résultats (insuffisant seulement si tout est insuffisant). */
export function worstLevel(levels: RiskLevel[]): RiskLevel {
  const known = levels.filter((l) => l !== "insuffisant");
  if (!known.length) return "insuffisant";
  return known.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a));
}
