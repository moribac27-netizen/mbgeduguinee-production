/** Modèle du message de relance de scolarité. {ecole}, {eleve} et {reste} sont remplacés à l'envoi. */
export const REMINDER_TEMPLATE = `{ecole}
Bonjour, sauf erreur de notre part, un solde de {reste} GNF reste à régler pour la scolarité de {eleve}. Merci de régulariser auprès de l'administration dans les meilleurs délais. Si c'est déjà fait, veuillez ignorer ce message. Cordialement.`;

export const formatGnf = (n: number) =>
  new Intl.NumberFormat("fr-FR").format(Math.round(Number(n) || 0)).replace(/[  ]/g, " ");

/** Remplit le modèle pour un élève ; sans nom d'école, « l'établissement » est utilisé. */
export function fillReminder(template: string, v: { ecole?: string | null; eleve: string; reste: number }) {
  return template
    .replace(/\{ecole\}/g, v.ecole?.trim() || "l'établissement")
    .replace(/\{eleve\}/g, v.eleve)
    .replace(/\{reste\}/g, formatGnf(v.reste));
}
