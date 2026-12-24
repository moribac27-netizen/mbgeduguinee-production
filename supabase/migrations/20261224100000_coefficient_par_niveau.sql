-- Coefficient par niveau : { "Collège": 3, "Primaire": 2 }. Vide = coefficient général de la matière.
alter table public.subjects add column if not exists level_coefficients jsonb not null default '{}'::jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'subjects_level_coefficients_chk') then
    alter table public.subjects add constraint subjects_level_coefficients_chk
      check (jsonb_typeof(level_coefficients) = 'object');
  end if;
end $$;
