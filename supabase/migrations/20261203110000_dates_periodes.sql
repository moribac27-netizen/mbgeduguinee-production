-- Dates personnalisées des périodes d'évaluation, ex. {"P1":{"start":"2026-09-01","end":"2026-10-31"}}
ALTER TABLE public.schools ADD COLUMN IF NOT EXISTS period_dates jsonb NOT NULL DEFAULT '{}'::jsonb;
