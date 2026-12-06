/**
 * Coordonnées officielles de la PLATEFORME MBGEduGuinée (éditeur du logiciel).
 * Source unique : toute modification ici est répercutée partout où ces informations s'affichent.
 *
 * ⚠ Ne jamais utiliser ces coordonnées dans les bulletins, reçus, factures, attestations ou
 * en-têtes des ÉTABLISSEMENTS : ceux-ci utilisent leurs propres coordonnées (table schools).
 */
export const COMPANY = {
  name: "MBGEduGuinée",
  legalName: "Makonon Business Group",
  email: "mbgeduguinee@gmail.com",
  /** Format international sans « + » (liens tel: et wa.me). */
  phoneIntl: "224628499812",
  phoneDisplay: "+224 628 49 98 12",
  addressLines: ["Conakry, Matoto, Samtome 2", "Guinée"],
} as const;

export const companyAddress = () => COMPANY.addressLines.join(", ");
export const companyMailto = (subject?: string) =>
  `mailto:${COMPANY.email}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`;
export const companyTel = () => `tel:+${COMPANY.phoneIntl}`;
export const companyWhatsapp = (text?: string) =>
  `https://wa.me/${COMPANY.phoneIntl}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
export const companyMapUrl = () =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${companyAddress()}`)}`;
