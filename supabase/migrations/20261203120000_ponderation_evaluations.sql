-- Pondération des types d'évaluation dans les moyennes (réglable par école)
ALTER TABLE public.schools ADD COLUMN IF NOT EXISTS evaluation_weights jsonb NOT NULL DEFAULT '{"composition":2,"examen":2,"devoir":1,"controle":1}'::jsonb;
