import { withPrintMode } from "@/lib/print-mode";
import { COMPANY, companyAddress } from "@/lib/company";
/** Mois de l'année académique « AAAA-AAAA+1 » : septembre → août, au format 1er du mois. */
export function monthsOfAcademicYear(year: string): Array<{ value: string; label: string }> {
  const y = Number(String(year).split("-")[0]);
  if (!Number.isFinite(y)) return [];
  const out: Array<{ value: string; label: string }> = [];
  for (let i = 0; i < 12; i++) {
    const m = ((8 + i) % 12) + 1; // 9,10,11,12,1,...,8
    const yy = m >= 9 ? y : y + 1;
    const value = `${yy}-${String(m).padStart(2, "0")}-01`;
    const label = new Date(Date.UTC(yy, m - 1, 1)).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
    out.push({ value, label });
  }
  return out;
}

const MESSAGES: Record<string, string> = {
  FORBIDDEN: "Vous n'avez pas le droit d'effectuer cette action.",
  NO_FLAT_OFFER: "Votre établissement n'est pas sous une offre établissement.",
  REFERENCE_REQUIRED: "La référence du paiement est obligatoire (au moins 4 caractères).",
  MONTH_REQUIRED: "Choisissez le mois payé.",
  MONTH_OUTSIDE_YEAR: "Ce mois n'appartient pas à l'année académique de votre offre.",
  MONTHLY_ALREADY_DECLARED: "Des paiements mensuels existent déjà pour cette année : le paiement annuel n'est plus possible.",
  TRANCHE2_AMOUNT_LOCKED: "Le montant de la tranche 2 ne peut plus être modifié : elle est déjà validée.",
  TWO_TRANCHES_NOT_ENABLED: "Le paiement annuel en 2 tranches n'est pas activé pour votre établissement.",
  ANNUAL_2X_ALREADY_DECLARED: "Vous avez choisi le paiement annuel en 2 tranches : déclarez la tranche suivante.",
  ALL_TRANCHES_DECLARED: "Les deux tranches sont déjà déclarées.",
  FIRST_TRANCHE_PENDING: "La tranche 1 doit d'abord être validée avant de déclarer la tranche 2.",
  ANNUAL_ALREADY_DECLARED: "Le paiement annuel est déjà déclaré pour cette année.",
  DUPLICATE_PAYMENT: "Ce paiement existe déjà (même période ou même référence).",
  MONTHS_INVALID: "Choisissez un nombre de mois valide.",
  MONTHS_BELOW_MINIMUM: "Le nombre de mois est inférieur au minimum demandé par le calendrier de paiement.",
  MONTHS_TOO_MANY: "Ce nombre de mois dépasse les mois restant à payer pour l'année.",
  ALL_MONTHS_PAID: "L'engagement annuel est déjà entièrement payé ou déclaré.",
  AMOUNT_INVALID: "Le montant doit être un nombre entier de GNF supérieur à zéro.",
  FIRST_PAYMENT_BELOW_MONTHLY: "Le premier paiement doit être au moins égal à une mensualité.",
  AMOUNT_BELOW_MINIMUM: "Ce montant est inférieur au paiement minimum autorisé.",
  AMOUNT_EXCEEDS_BALANCE: "Ce montant dépasse le solde de votre engagement annuel : un paiement ne peut jamais dépasser le solde restant.",
  PERIOD_INVALID: "Type de paiement invalide.",
  PAYMENT_NOT_FOUND: "Paiement introuvable.",
  ALREADY_REVIEWED: "Ce paiement a déjà été traité.",
  OFFER_ALREADY_SET: "Une formule est déjà en place pour l'année scolaire en cours.",
  OFFER_INVALID: "Cette formule n'est pas disponible.",
  PREVIOUS_YEAR_UNPAID: "Le solde de l'année précédente doit être entièrement réglé avant la réinscription.",
  ALREADY_RENEWED: "Votre établissement est déjà réinscrit pour cette année.",
  NOT_DUE: "La réinscription n'est pas encore ouverte.",
  NO_PREVIOUS_SUBSCRIPTION: "Aucune souscription précédente : contactez l'administrateur de la plateforme.",
  OFFER_EXPIRED: "Cette formule n'est plus disponible : choisissez-en une autre ou contactez l'administrateur.",
  NOT_AN_UPGRADE: "Seul le passage à une formule supérieure est possible en cours d'année.",
  PAY_OVERDUE_FIRST: "Réglez d'abord les montants en retard avant de changer de formule.",
  NO_REMAINING_INSTALLMENTS: "Il ne reste plus d'échéance à venir : le changement prendra effet à la prochaine année scolaire.",
  YEAR_ENDED: "L'année scolaire est terminée : le changement se fera à la réinscription.",
  ANNUAL_CHANGE_UNSUPPORTED: "Le changement de formule en cours d'année n'est pas disponible pour un paiement annuel. Contactez l'administration.",
  NOT_INSTALLMENTS: "Le changement de formule n'est pas disponible pour votre mode de paiement. Contactez l'administration.",
};

export function flatPaymentErrorMessage(raw: string | undefined | null): string {
  const text = String(raw ?? "");
  for (const k of Object.keys(MESSAGES)) if (text.includes(k)) return MESSAGES[k];
  return "Opération impossible pour le moment. Réessayez ou contactez l'administration.";
}

const esc = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

/** Coordonnées de la PLATEFORME (émettrice de ce document, pas de l'école). */
const platformLine = () => `${COMPANY.legalName} · ${companyAddress()} · ${COMPANY.phoneDisplay} · ${COMPANY.email}`;

/** Ouvre un reçu imprimable pour un paiement de forfait VALIDÉ (aucun reçu pour un paiement en attente ou rejeté). */
export function printFlatReceipt(p: { reference: string; period_type: string; period_month: string | null; amount: number | string; payer_reference: string; status: string; reviewed_at?: string | null; academic_year: string; months_covered?: number | null; annual_tranche?: number | null }, schoolName: string, offerName: string): void {
  if (p.status !== "VALIDATED" || typeof window === "undefined") return;
  const period = p.period_type === "annual_2x" ? `Année scolaire ${p.academic_year} (tranche ${p.annual_tranche ?? ""}/2)` : p.period_type === "annual" ? `Année scolaire ${p.academic_year} (paiement annuel)` : (Number(p.months_covered) > 1 ? `${Number(p.months_covered)} mois à partir de ` : "") + new Date(String(p.period_month) + "T00:00:00").toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const amount = `${Math.round(Number(p.amount)).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} GNF`;
  const w = window.open("", "_blank", "width=720,height=800");
  if (!w) return;
  w.document.write(withPrintMode(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Reçu ${esc(p.reference)}</title>
  <style>body{font-family:Arial,sans-serif;margin:40px;color:#0B1F3A}h1{font-size:20px}table{border-collapse:collapse;width:100%;margin-top:20px}td{border:1px solid #cbd5e1;padding:10px}td:first-child{width:38%;background:#f1f5f9;font-weight:bold}.s{margin-top:28px;font-size:12px;color:#475569}</style></head>
  <body><h1>MBGEduGuinée — Reçu de paiement du forfait établissement</h1><p class="s">${esc(platformLine())}</p>
  <table><tr><td>Reçu n°</td><td>${esc(p.reference)}</td></tr><tr><td>Établissement</td><td>${esc(schoolName)}</td></tr><tr><td>Plan</td><td>${esc(offerName)}</td></tr>
  <tr><td>Période payée</td><td>${esc(period)}</td></tr><tr><td>Montant</td><td>${esc(amount)}</td></tr><tr><td>Référence du paiement</td><td>${esc(p.payer_reference)}</td></tr>
  <tr><td>Validé le</td><td>${p.reviewed_at ? esc(new Date(p.reviewed_at).toLocaleString("fr-FR")) : "—"}</td></tr></table>
  <p class="s">Paiement validé par l'administration de la plateforme MBGEduGuinée.</p><script>window.onload=function(){window.print()}</script></body></html>`));
  w.document.close();
}

/** Numéro de facture stable et unique, dérivé de la référence du paiement (pas de numérotation modifiable). */
export function flatInvoiceNumber(reference: string): string {
  return `FAC-${String(reference ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase()}`;
}

/** Ouvre une facture imprimable (PDF via « Imprimer ») pour un paiement VALIDÉ. `balance` = reste à payer sur l'année, s'il est connu. */
export function printFlatInvoice(p: { reference: string; period_type: string; period_month: string | null; amount: number | string; payer_reference: string; status: string; reviewed_at?: string | null; academic_year: string; months_covered?: number | null; annual_tranche?: number | null }, schoolName: string, offerName: string, balance?: number | null): void {
  if (p.status !== "VALIDATED" || typeof window === "undefined") return;
  const gnf = (n: number) => `${Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} GNF`;
  const period = p.period_type === "annual_2x" ? `Année scolaire ${p.academic_year} (tranche ${p.annual_tranche ?? ""}/2)` : p.period_type === "annual" ? `Année scolaire ${p.academic_year} (paiement annuel)` : (Number(p.months_covered) > 1 ? `${Number(p.months_covered)} mois à partir de ` : "Mois de ") + new Date(String(p.period_month) + "T00:00:00").toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const issued = new Date(p.reviewed_at ?? Date.now()).toLocaleDateString("fr-FR");
  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) return;
  w.document.write(withPrintMode(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Facture ${esc(flatInvoiceNumber(p.reference))}</title>
  <style>body{font-family:Arial,sans-serif;margin:40px;color:#0B1F3A}h1{font-size:22px;margin:0}.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0B1F3A;padding-bottom:12px}.badge{border:2px solid #15803d;color:#15803d;padding:4px 12px;font-weight:bold;transform:rotate(-4deg)}table{border-collapse:collapse;width:100%;margin-top:22px}th,td{border:1px solid #cbd5e1;padding:10px;text-align:left}th{background:#f1f5f9}.r{text-align:right}.tot td{font-weight:bold;background:#f8fafc}.s{margin-top:28px;font-size:12px;color:#475569}</style></head>
  <body><div class="top"><div><h1>FACTURE</h1><div>MBGEduGuinée — plateforme de gestion scolaire</div><div style="font-size:11px;color:#475569">${esc(platformLine())}</div></div><div class="badge">PAYÉE</div></div>
  <p><b>Facture n° :</b> ${esc(flatInvoiceNumber(p.reference))}<br><b>Date :</b> ${esc(issued)}<br><b>Établissement :</b> ${esc(schoolName)}<br><b>Année scolaire :</b> ${esc(p.academic_year)}</p>
  <table><thead><tr><th>Désignation</th><th>Période</th><th class="r">Montant</th></tr></thead>
  <tbody><tr><td>Forfait établissement — ${esc(offerName)}</td><td>${esc(period)}</td><td class="r">${esc(gnf(Number(p.amount)))}</td></tr></tbody>
  <tfoot><tr class="tot"><td colspan="2">Total payé</td><td class="r">${esc(gnf(Number(p.amount)))}</td></tr>${balance !== undefined && balance !== null ? `<tr><td colspan="2">Reste à payer sur l'année scolaire</td><td class="r">${esc(gnf(Number(balance)))}</td></tr>` : ""}</tfoot></table>
  <p class="s">Référence du paiement : ${esc(p.payer_reference)} · Reçu n° ${esc(p.reference)}.<br>Paiement validé par l'administration de la plateforme MBGEduGuinée. Montants en francs guinéens (GNF).</p>
  <script>window.onload=function(){window.print()}</script></body></html>`));
  w.document.close();
}

export const PAYMENT_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  pending_payment: { label: "Paiement en attente", cls: "bg-amber-100 text-amber-900" },
  under_review: { label: "Paiement en cours de vérification", cls: "bg-blue-100 text-blue-900" },
  unpaid: { label: "Essai terminé — paiement requis", cls: "bg-red-100 text-red-900" },
  active: { label: "Abonnement actif", cls: "bg-emerald-100 text-emerald-900" },
  overdue: { label: "Paiement en retard", cls: "bg-red-100 text-red-900" },
  expired: { label: "Offre expirée", cls: "bg-slate-200 text-slate-800" },
};
