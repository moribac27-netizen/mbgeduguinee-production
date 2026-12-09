import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, readCachedAuthz, writeCachedAuthz } from "./useAuth";
import { onConnectivityChange } from "@/lib/connectivity";
import { isConnectivityAuthError, withTimeout } from "@/lib/offline-session";

export function useSuperAdmin() {
  const { user, loading: authLoading } = useAuth();
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [regained, setRegained] = useState(0);
  const loadedFor = useRef<string | null>(null);
  useEffect(() => onConnectivityChange((on) => { if (on) setRegained((n) => n + 1); }), []);
  useEffect(() => {
    if (authLoading) { setLoading(true); return; }
    if (!user) { setIsSuperAdmin(false); setLoading(false); setError(null); return; }
    if (loadedFor.current !== user.id) setLoading(true);
    withTimeout(supabase.from("super_admins").select("user_id").eq("user_id", user.id).maybeSingle()).then(({ data, error: err }) => {
      if (err) {
        if (loadedFor.current === user.id) { setLoading(false); return; }
        // Panne réseau : dernier statut connu (7 jours au plus) ; sinon l'erreur est conservée.
        const cached = isConnectivityAuthError(err) ? readCachedAuthz<boolean>("sa", user.id) : null;
        if (cached !== null) { setIsSuperAdmin(cached); setError(null); }
        else setError(err.message);
        loadedFor.current = user.id;
        setLoading(false);
        return;
      }
      setError(null);
      writeCachedAuthz("sa", user.id, !!data);
      setIsSuperAdmin(!!data);
      loadedFor.current = user.id;
      setLoading(false);
    });
  }, [user?.id, authLoading, regained]);
  return { isSuperAdmin, loading, error };
}