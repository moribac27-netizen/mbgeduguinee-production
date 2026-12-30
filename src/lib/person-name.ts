/** Un vrai nom : au moins 2 mots, sans chiffres, @ ni _ . */
export function validateFullName(raw: string): string | null {
  const n = raw.trim().replace(/\s+/g, " ");
  if (n.split(" ").length < 2) return "Indiquez votre prénom et votre nom (au moins deux mots).";
  if (/[\d@_]/.test(n)) return "Le nom ne doit pas contenir de chiffres, de @ ou de _.";
  if (n.length < 5) return "Le nom complet est trop court.";
  return null;
}
/** Vrai si le nom enregistré ressemble à un identifiant (à compléter). */
export function looksLikeIdentifier(name: string, email: string): boolean {
  const n = name.trim();
  return !n || n.toLowerCase() === (email.split("@")[0] ?? "").toLowerCase() || /[\d@_]/.test(n.split(/\s+/)[0] ?? "") || !n.includes(" ");
}
