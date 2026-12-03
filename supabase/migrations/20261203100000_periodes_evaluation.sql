-- Périodes d'évaluation réglables par école : trimestres, semestres ou
-- périodes courtes (ex. tous les 2 mois). period_count = nombre de périodes
-- (utilisé seulement pour le système « bimester » / périodes courtes).
ALTER TABLE public.schools ADD COLUMN IF NOT EXISTS period_count integer NOT NULL DEFAULT 5;
ALTER TABLE public.schools DROP CONSTRAINT IF EXISTS schools_period_system_check;
ALTER TABLE public.schools ADD CONSTRAINT schools_period_system_check CHECK (period_system IN ('trimester','semester','bimester'));
ALTER TABLE public.schools DROP CONSTRAINT IF EXISTS schools_period_count_check;
ALTER TABLE public.schools ADD CONSTRAINT schools_period_count_check CHECK (period_count BETWEEN 2 AND 8);
