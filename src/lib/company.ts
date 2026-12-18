/**
 * Coordonnées officielles de la PLATEFORME MBGEduGuinée (éditeur du logiciel).
 * Source unique : toute modification ici est répercutée partout où ces informations s'affichent.
 *
 * Exception : le reçu de cotisation annuelle est émis par MBG (cotisation-print.ts).
 * ⚠ Ne jamais utiliser ces coordonnées dans les bulletins, reçus, factures, attestations ou
 * en-têtes des ÉTABLISSEMENTS : ceux-ci utilisent leurs propres coordonnées (table schools).
 */
/** Adresse publique du site (liens de partage). Modifiable via VITE_APP_URL. */
export const SITE_URL: string = ((import.meta as any).env?.VITE_APP_URL as string | undefined)?.replace(/\/$/, "") || "https://mbgeduguinee-production.vercel.app";

export const COMPANY = {
  name: "MBGEduGuinée",
  legalName: "Makonon Business Group",
  email: "mbgeduguinee@gmail.com",
  /** Format international sans « + » (liens tel: et wa.me). */
  phoneIntl: "224628499812",
  phoneDisplay: "+224 628 49 98 12",
  addressLines: ["Conakry, Matoto", "Guinée"],
} as const;

export const companyAddress = () => COMPANY.addressLines.join(", ");
export const companyMailto = (subject?: string) =>
  `mailto:${COMPANY.email}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`;
export const companyTel = () => `tel:+${COMPANY.phoneIntl}`;
export const companyWhatsapp = (text?: string) =>
  `https://wa.me/${COMPANY.phoneIntl}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
export const companyMapUrl = () =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${companyAddress()}`)}`;
