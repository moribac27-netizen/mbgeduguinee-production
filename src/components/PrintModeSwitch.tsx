import { useSyncExternalStore } from "react";
import { Palette, Printer } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPrintMode, setPrintMode, subscribePrintMode, type PrintMode } from "@/lib/print-mode";

export function usePrintMode(): PrintMode {
  return useSyncExternalStore(subscribePrintMode, getPrintMode, () => "color" as PrintMode);
}

/** Choix « Couleur / Noir & blanc » pour toutes les impressions (bulletins, résultats, reçus, états). */
export function PrintModeSwitch({ className, compact }: { className?: string; compact?: boolean }) {
  const mode = usePrintMode();
  const opt = (m: "color" | "bw", label: string) => (
    <button type="button" onClick={() => setPrintMode(m)} aria-pressed={mode === m}
      className={cn("px-2.5 py-1 text-xs transition-colors", mode === m ? "bg-primary text-primary-foreground font-medium" : "bg-background text-muted-foreground hover:bg-muted")}>
      {label}
    </button>
  );
  return (
    <div className={cn("no-print inline-flex items-center gap-1.5", className)} title="Mode d'impression : s'applique à tous les documents imprimés">
      {!compact && <Printer className="size-3.5 text-muted-foreground" aria-hidden />}
      {compact && <Palette className="size-3.5 text-muted-foreground" aria-hidden />}
      <div className="inline-flex overflow-hidden rounded-md border">{opt("color", "Couleur")}{opt("bw", "Noir & blanc")}</div>
    </div>
  );
}
