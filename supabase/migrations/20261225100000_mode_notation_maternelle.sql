-- Mode d'évaluation de la Maternelle choisi par l'école : notes (sur 10), appréciations, ou les deux.
-- Les écoles existantes gardent le comportement actuel ('both'). Les nouvelles écoles choisissent à l'inscription.
alter table public.schools add column if not exists maternelle_grading text not null default 'both';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'schools_maternelle_grading_chk') then
    alter table public.schools add constraint schools_maternelle_grading_chk
      check (maternelle_grading in ('notes', 'appreciations', 'both'));
  end if;
end $$;
