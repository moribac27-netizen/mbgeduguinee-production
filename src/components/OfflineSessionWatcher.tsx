import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { isOnline } from "@/lib/connectivity";
import { canOpenOffline, markOnlineValidated, readLastOnlineValidation } from "@/lib/offline-session";

/**
 * Durée de session hors ligne : 7 jours après la dernière validation EN LIGNE.
 *  - En ligne : la validation est renouvelée chaque minute (une session longue ne vieillit pas à tort).
 *  - Hors ligne et délai dépassé : retour à l'écran de connexion. Les saisies non envoyées restent sur l'appareil.
 */
export function OfflineSessionWatcher() {
  const navigate = useNavigate();
  useEffect(() => {
    const tick = async () => {
      try {
        if (isOnline()) {
          const { data } = await supabase.auth.getSession();
          if (data.session) markOnlineValidated(localStorage);
          return;
        }
        if (!canOpenOffline(readLastOnlineValidation(localStorage))) {
          toast.error("Session hors ligne expirée", { description: "Reconnectez-vous avec Internet. Vos saisies non envoyées sont conservées sur cet appareil." });
          navigate({ to: "/auth", replace: true });
        }
      } catch { /* ignoré : nouvelle tentative à la minute suivante */ }
    };
    const t = setInterval(() => { void tick(); }, 60_000);
    return () => clearInterval(t);
  }, [navigate]);
  return null;
}
