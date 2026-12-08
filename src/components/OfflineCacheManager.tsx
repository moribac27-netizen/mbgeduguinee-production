import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useSuperAdmin } from "@/hooks/useSuperAdmin";
import { isOnline, onConnectivityChange } from "@/lib/connectivity";
import { isCacheableKey } from "@/lib/offline-cache";
import { wipeOfflineDbs } from "@/lib/offline-db";
import { hydrateQueryClient, startPersisting } from "@/lib/offline-persist";

/**
 * Gère le cache de lecture hors ligne de l'utilisateur connecté :
 *  - enregistre sur l'appareil les lectures autorisées qui réussissent ;
 *  - les restaure quand le réseau est coupé ;
 *  - les rafraîchit au retour du réseau ;
 *  - n'agit pas pour un Super Admin (administration en ligne uniquement) ;
 *  - supprime les bases locales d'un autre compte.
 */
export function OfflineCacheManager() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { isSuperAdmin, loading: saLoading } = useSuperAdmin();
  const userId = user?.id;

  useEffect(() => {
    if (!userId || saLoading) return;
    if (isSuperAdmin) { void wipeOfflineDbs(); return; }
    void wipeOfflineDbs(userId); // isolation : aucune base d'un autre compte ne subsiste
    const stop = startPersisting(qc, userId);
    if (!isOnline()) void hydrateQueryClient(qc, userId);
    const off = onConnectivityChange((on) => {
      if (on) {
        // Retour du réseau : relecture des données autorisées affichées (les saisies hors ligne seront envoyées en Phase 3).
        void qc.invalidateQueries({ predicate: (q) => isCacheableKey(q.queryKey) });
      } else {
        void hydrateQueryClient(qc, userId);
      }
    });
    return () => { off(); stop(); };
  }, [qc, userId, isSuperAdmin, saLoading]);

  return null;
}
