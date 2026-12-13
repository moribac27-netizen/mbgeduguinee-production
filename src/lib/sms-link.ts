/** Normalise un numéro guinéen : 9 chiffres complétés par l'indicatif 224. Retourne null si invalide. */
export function normalizeGnPhone(phone: string | null | undefined): string | null {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 9) d = "224" + d;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

/** Lien « sms: » : ouvre l'application SMS du téléphone avec le message prêt (`?&body=` fonctionne sur Android et iOS). */
export function smsLink(phone: string | null | undefined, text: string): string | null {
  const d = normalizeGnPhone(phone);
  return d ? `sms:+${d}?&body=${encodeURIComponent(text)}` : null;
}
