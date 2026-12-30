import { passwordStrength } from "@/lib/password-strength";

/** Couleurs du drapeau de la Guinée : rouge, jaune, vert. */
const FLAG = ["#CE1126", "#FCD116", "#009460"];

/** Jauge de force du mot de passe en trois bandes (rouge, jaune, vert) : un mot de passe excellent affiche le drapeau complet. */
export function PasswordStrength({ value }: { value: string }) {
  const s = passwordStrength(value);
  if (!value) return null;
  const filled = s.score <= 1 ? 1 : s.score === 2 ? 2 : 3;
  const color = FLAG[filled - 1];
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {FLAG.map((c, i) => (
          <span key={c} className="h-2 flex-1 rounded-full transition-all duration-500" style={{ background: filled > i ? c : "rgba(100,116,139,0.25)", boxShadow: filled > i ? `0 0 10px -2px ${c}` : "none" }} />
        ))}
      </div>
      <p className="mt-1 text-xs font-medium" style={{ color: filled === 2 ? "#A16207" : color }}>Mot de passe : {s.label.toLowerCase()}</p>
      {s.missing.length > 0 && <p className="text-xs text-muted-foreground">Pour le renforcer : {s.missing.join(", ")}.</p>}
    </div>
  );
}
