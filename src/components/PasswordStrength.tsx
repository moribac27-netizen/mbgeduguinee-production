import { passwordStrength } from "@/lib/password-strength";

const COLORS = ["#EF4444", "#F97316", "#EAB308", "#22C55E", "#10B981"];

/** Jauge de force du mot de passe (4 segments) avec ce qu'il manque. */
export function PasswordStrength({ value }: { value: string }) {
  const s = passwordStrength(value);
  if (!value) return null;
  const color = COLORS[s.score];
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className="h-1.5 flex-1 rounded-full transition-colors duration-300" style={{ background: s.score >= i ? color : "rgba(100,116,139,0.25)" }} />
        ))}
      </div>
      <p className="mt-1 text-xs" style={{ color }}>Mot de passe : {s.label.toLowerCase()}</p>
      {s.missing.length > 0 && <p className="text-xs text-muted-foreground">Pour le renforcer : {s.missing.join(", ")}.</p>}
    </div>
  );
}
