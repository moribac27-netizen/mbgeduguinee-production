import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";

/** Champ mot de passe avec œil (afficher/masquer) et avertissement « Verr. Maj. » activé. */
export const PasswordInput = React.forwardRef<HTMLInputElement, Omit<React.ComponentProps<"input">, "type">>(
  ({ className, onKeyUp, onBlur, ...props }, ref) => {
    const [show, setShow] = React.useState(false);
    const [caps, setCaps] = React.useState(false);
    return (
      <div>
        <div className="relative">
          <Input
            ref={ref}
            {...props}
            type={show ? "text" : "password"}
            className={`pr-10 ${className ?? ""}`}
            onKeyUp={(e) => { setCaps(e.getModifierState?.("CapsLock") ?? false); onKeyUp?.(e); }}
            onBlur={(e) => { setCaps(false); onBlur?.(e); }}
          />
          <button
            type="button"
            tabIndex={-1}
            aria-label={show ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            aria-pressed={show}
            onClick={() => setShow((v) => !v)}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        {caps && <p className="mt-1 text-xs text-amber-600" role="status">Verrouillage majuscules activé.</p>}
      </div>
    );
  },
);
PasswordInput.displayName = "PasswordInput";
