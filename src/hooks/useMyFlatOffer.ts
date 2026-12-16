import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isConnectivityAuthError } from "@/lib/offline-session";

export interface MyFlatOffer {
  offer_code: string;
  offer_name: string;
  academic_year: string;
  monthly_price: number;
  free_months: number;
  annual_price: number;
  min_students: number;
  /** null = illimité */
  max_students: number | null;
  expired?: boolean;
  /** Accès gratuit accordé par la plateforme (aucun paiement réclamé). */
  free_access?: boolean;
  free_until?: string | null;
  students_count: number;
  over_tranche: boolean;
  valid_until: string;
  days_left: number;
  in_good_standing: boolean;
  paid_months: string[];
  annual_paid: boolean;
  pending_count: number;
  payment_status?: "pending_payment" | "under_review" | "active" | "overdue" | "unpaid" | "expired";
  phase?: "active" | "trial" | "unpaid" | "overdue" | "none";
  trial_end_date?: string;
  trial_days_left?: number;
  trial_max_students?: number;
  subscribed_at?: string;
  remaining_capacity?: number | null;
  next_due_month?: string | null;
  next_due_date?: string | null;
  grace_end_date?: string | null;
  grace_days_left?: number | null;
  payment_methods?: PaymentMethod[];
  /** Plan mensuel progressif : tout est calculé par la base, le front affiche seulement. */
  progressive?: boolean;
  schedule?: Array<{ k: number; due_date: string; grace_end_date: string; required_months: number; required_amount: number | string; met: boolean }>;
  paid_months_count?: number;
  remaining_months?: number;
  min_months?: number;
  min_amount?: number | string;
  full_by?: string | null;
  /** Paiement annuel en 2 tranches (calculé par la base). */
  two_tranches?: {
    enabled: boolean; allowed: boolean; active: boolean; free_months: number; months_counted: number;
    total: number; balance: number; validated_amount: number; pending_amount: number;
    t1: { amount: number; status: string | null; due_date: string };
    t2: { amount: number; status: string | null; due_date: string; grace_end_date: string };
    next_tranche: 1 | 2 | null; next_amount: number;
  };
}

export interface PaymentMethod {
  code: string;
  label: string;
  enabled?: boolean;
  number?: string;
  local?: string;
  holder?: string;
  ussd?: string;
  instructions?: string[];
}

export const MY_FLAT_OFFER_KEY = ["my-flat-offer"];

/** État du forfait de l'établissement connecté ; null si l'établissement est sous une offre par élève (ou si la fonction n'existe pas encore). */
export function useMyFlatOffer() {
  const { data, isLoading, refetch } = useQuery({
    queryKey: MY_FLAT_OFFER_KEY,
    staleTime: 30_000,
    refetchInterval: 120_000,
    retry: false,
    queryFn: async (): Promise<MyFlatOffer | null> => {
      const { data, error } = await (supabase as any).rpc("my_flat_offer_status");
      // Coupure réseau : on garde le dernier forfait connu (erreur), on ne le remplace jamais par « aucun forfait ».
      if (error && isConnectivityAuthError(error)) throw error;
      if (error) return null;
      return (data ?? null) as MyFlatOffer | null;
    },
  });
  return { flat: data ?? null, loading: isLoading, refetch };
}
