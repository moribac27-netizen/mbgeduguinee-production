/** Modèle du message de relance de scolarité. {ecole}, {eleve} et {reste} sont remplacés à l'envoi. */
export const REMINDER_TEMPLATE = `{ecole}
Bonjour,
Sauf erreur de notre part, un solde de {reste} GNF reste à régler au titre de la scolarité de votre enfant, {eleve}.
Nous vous invitons à bien vouloir régulariser ce montant dans les meilleurs délais, en vous rapprochant de l'administration de l'établissement.
Si vous avez déjà effectué le paiement, nous vous prions de ne pas tenir compte de ce message.
Nous vous remercions pour votre confiance et votre collaboration.
L'administration de {ecole}`;

export const formatGnf = (n: number) =>
  new Intl.NumberFormat("fr-FR").format(Math.round(Number(n) || 0)).replace(/[  ]/g, " ");

/** Remplit le modèle pour un élève ; sans nom d'école, « l'établissement » est utilisé. */
export function fillReminder(template: string, v: { ecole?: string | null; eleve: string; reste: number }) {
  return template
    .replace(/\{ecole\}/g, v.ecole?.trim() || "l'établissement")
    .replace(/\{eleve\}/g, v.eleve)
    .replace(/\{reste\}/g, formatGnf(v.reste));
}
