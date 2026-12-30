/** Force d'un mot de passe : conseil à l'écran, pas une règle de sécurité (la règle est la longueur minimale du formulaire). */
export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  missing: string[];
}

const COMMON = ["password", "motdepasse", "123456", "azerty", "qwerty", "guinee", "conakry", "admin", "ecole", "000000", "111111"];
export const LABELS = ["Très faible", "Faible", "Moyen", "Bon", "Excellent"] as const;

export function passwordStrength(pw: string): PasswordStrength {
  if (!pw) return { score: 0, label: "", missing: [] };
  const missing: string[] = [];
  const hasLower = /[a-zà-ÿ]/.test(pw), hasUpper = /[A-ZÀ-Þ]/.test(pw), hasDigit = /\d/.test(pw), hasSymbol = /[^A-Za-zÀ-ÿ0-9]/.test(pw);
  if (pw.length < 12) missing.push("12 caractères minimum");
  if (!hasUpper) missing.push("une majuscule");
  if (!hasLower) missing.push("une minuscule");
  if (!hasDigit) missing.push("un chiffre");
  if (!hasSymbol) missing.push("un symbole (! ? # …)");
  let points = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  if (pw.length >= 12) points += 1;
  if (pw.length >= 16) points += 1;
  const lower = pw.toLowerCase();
  const weak = COMMON.some((c) => lower.includes(c)) || /(.)\1{3,}/.test(pw) || new Set(pw).size <= 4;
  let score = points >= 6 ? 4 : points === 5 ? 3 : points >= 3 ? 2 : points >= 1 ? 1 : 0;
  if (pw.length < 12) score = Math.min(score, 1);
  if (weak) score = Math.min(score, 1);
  return { score: score as PasswordStrength["score"], label: LABELS[score], missing };
}
