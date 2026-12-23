-- Matières par niveau : une matière peut être rattachée à un ou plusieurs niveaux
-- (Maternelle, Primaire, Collège, Lycée). Liste vide = non précisé = tous les niveaux
-- (comportement actuel inchangé : aucune donnée existante n'est modifiée).
alter table public.subjects add column if not exists levels text[] not null default '{}';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'subjects_levels_valid_chk') then
    alter table public.subjects add constraint subjects_levels_valid_chk
      check (levels <@ array['Maternelle','Primaire','Collège','Lycée']::text[]);
  end if;
end $$;

-- Garde : on ne peut pas enregistrer une note (ou un statut) dans une matière réservée à
-- d'autres niveaux que celui de la classe de l'élève.
create or replace function public._grade_subject_level_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_levels text[]; v_level text;
begin
  select s.levels into v_levels from public.subjects s where s.id = new.subject_id;
  if v_levels is null or cardinality(v_levels) = 0 then return new; end if;
  select c.level into v_level
    from public.students st join public.classes c on c.id = st.class_id
   where st.id = new.student_id;
  if v_level is not null and not (v_level = any (v_levels)) then
    raise exception 'SUBJECT_NOT_IN_LEVEL: cette matière n''est pas enseignée au niveau %', v_level
      using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public._grade_subject_level_guard() from public, anon, authenticated;

drop trigger if exists trg_grades_subject_level on public.grades;
create trigger trg_grades_subject_level before insert or update of subject_id, student_id
  on public.grades for each row execute function public._grade_subject_level_guard();

drop trigger if exists trg_grade_marks_subject_level on public.grade_marks;
create trigger trg_grade_marks_subject_level before insert or update of subject_id, student_id
  on public.grade_marks for each row execute function public._grade_subject_level_guard();
