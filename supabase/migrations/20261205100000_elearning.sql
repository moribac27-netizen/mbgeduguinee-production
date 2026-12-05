-- ESPACE PÉDAGOGIQUE NUMÉRIQUE (E-learning) — module ajouté, aucune table existante modifiée.
--  * elearning_resources   : supports de cours (fichier, lien ou texte) par classe / matière
--  * elearning_assignments : devoirs à rendre en ligne
--  * elearning_submissions : rendus des élèves + correction (note, commentaire)
-- Fichiers : bucket privé « elearning-files » (10 Mo max), accès par lien temporaire.
-- Retour arrière : DROP TABLE elearning_submissions, elearning_assignments, elearning_resources ; supprimer le bucket.
-- Idempotent. Aucune donnée existante touchée.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('elearning-files', 'elearning-files', false, 10485760, array[
  'application/pdf','image/jpeg','image/png','image/webp','text/plain',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = 10485760;

create table if not exists public.elearning_resources (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null default public.current_school_id() references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  title text not null check (length(btrim(title)) between 1 and 200),
  description text check (description is null or length(description) <= 5000),
  kind text not null check (kind in ('file','link','text')),
  url text check (url is null or url ~* '^https?://'),
  storage_path text unique,
  file_name text,
  mime_type text,
  size_bytes integer check (size_bytes is null or size_bytes between 0 and 10485760),
  published boolean not null default true,
  academic_year text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind = 'link' and url is not null) or (kind = 'file' and storage_path is not null) or kind = 'text')
);
create index if not exists elearning_resources_class_idx on public.elearning_resources (school_id, class_id, created_at desc);

create table if not exists public.elearning_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null default public.current_school_id() references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  title text not null check (length(btrim(title)) between 1 and 200),
  instructions text check (instructions is null or length(instructions) <= 10000),
  due_at timestamptz,
  max_score numeric(6,2) not null default 20 check (max_score > 0 and max_score <= 1000),
  published boolean not null default true,
  academic_year text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists elearning_assignments_class_idx on public.elearning_assignments (school_id, class_id, created_at desc);

create table if not exists public.elearning_submissions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  assignment_id uuid not null references public.elearning_assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  answer_text text check (answer_text is null or length(answer_text) <= 20000),
  storage_path text unique,
  file_name text,
  mime_type text,
  size_bytes integer check (size_bytes is null or size_bytes between 0 and 10485760),
  submitted_at timestamptz not null default now(),
  score numeric(6,2) check (score is null or score >= 0),
  feedback text check (feedback is null or length(feedback) <= 5000),
  graded_by uuid,
  graded_at timestamptz,
  unique (assignment_id, student_id)
);
create index if not exists elearning_submissions_student_idx on public.elearning_submissions (student_id);

-- Qui peut gérer (créer, corriger) : direction, ou enseignant affecté à la classe.
create or replace function public.elearning_can_manage(_class_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select public.is_super_admin(auth.uid()) or public.is_direction(auth.uid())
      or (public.has_role(auth.uid(), 'enseignant'::public.app_role) and public.teacher_teaches_class(auth.uid(), _class_id))
$function$;

-- Élève de la classe ou parent d'un élève de la classe.
create or replace function public.elearning_is_family(_class_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from public.students s where s.class_id = _class_id
           and (s.student_user_id = auth.uid() or public.is_parent_of_student(auth.uid(), s.id)))
$function$;

-- Lecture du personnel : tout le personnel de l'école, sauf enseignant « limité à ses classes » hors de ses classes.
create or replace function public.elearning_staff_can_read(_class_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select public.elearning_can_manage(_class_id)
      or (public.is_staff(auth.uid()) and not public.is_class_scoped_teacher(auth.uid()))
$function$;

revoke execute on function public.elearning_can_manage(uuid), public.elearning_is_family(uuid), public.elearning_staff_can_read(uuid) from public, anon;
grant execute on function public.elearning_can_manage(uuid), public.elearning_is_family(uuid), public.elearning_staff_can_read(uuid) to authenticated;

alter table public.elearning_resources enable row level security;
alter table public.elearning_assignments enable row level security;
alter table public.elearning_submissions enable row level security;
revoke all on public.elearning_resources, public.elearning_assignments, public.elearning_submissions from anon;
grant select, insert, update, delete on public.elearning_resources, public.elearning_assignments, public.elearning_submissions to authenticated;

-- Supports et devoirs : lecture (publiés pour les familles), écriture réservée à la direction / enseignant de la classe.
do $$
declare t text;
begin
  foreach t in array array['elearning_resources','elearning_assignments'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format($p$create policy %I on public.%I for select to authenticated using (
        public.elearning_staff_can_read(class_id) or (published and public.elearning_is_family(class_id)))$p$, t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format($p$create policy %I on public.%I for all to authenticated
        using (public.elearning_can_manage(class_id))
        with check (public.elearning_can_manage(class_id)
          and exists (select 1 from public.classes c where c.id = class_id and c.school_id = %I.school_id))$p$, t || '_write', t, t);
  end loop;
end $$;

-- Rendus : l'élève voit et dépose les siens, ses parents les lisent, l'enseignant / la direction corrige.
drop policy if exists elearning_submissions_read on public.elearning_submissions;
create policy elearning_submissions_read on public.elearning_submissions for select to authenticated using (
  public.elearning_can_manage(class_id)
  or exists (select 1 from public.students s where s.id = student_id
             and (s.student_user_id = auth.uid() or public.is_parent_of_student(auth.uid(), s.id))));

drop policy if exists elearning_submissions_insert on public.elearning_submissions;
create policy elearning_submissions_insert on public.elearning_submissions for insert to authenticated with check (
  exists (select 1 from public.students s where s.id = student_id and s.student_user_id = auth.uid()));

drop policy if exists elearning_submissions_update on public.elearning_submissions;
create policy elearning_submissions_update on public.elearning_submissions for update to authenticated
  using (public.elearning_can_manage(class_id)
         or (score is null and exists (select 1 from public.students s where s.id = student_id and s.student_user_id = auth.uid())))
  with check (public.elearning_can_manage(class_id)
         or exists (select 1 from public.students s where s.id = student_id and s.student_user_id = auth.uid()));

drop policy if exists elearning_submissions_delete on public.elearning_submissions;
create policy elearning_submissions_delete on public.elearning_submissions for delete to authenticated using (
  public.elearning_can_manage(class_id)
  or (score is null and exists (select 1 from public.students s where s.id = student_id and s.student_user_id = auth.uid())));

-- Garde-fous des rendus : rattachement automatique à l'école / la classe du devoir, devoir publié, élève de la classe,
-- l'élève ne peut ni se noter ni modifier un rendu déjà corrigé.
create or replace function public.elearning_submission_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare a record; stu_class uuid;
begin
  if tg_op = 'INSERT' then
    select school_id, class_id, published, due_at into a from public.elearning_assignments where id = new.assignment_id;
    if a is null then raise exception 'Devoir introuvable'; end if;
    select class_id into stu_class from public.students where id = new.student_id;
    if stu_class is distinct from a.class_id then raise exception 'Cet élève n''appartient pas à la classe du devoir'; end if;
    if not a.published and not public.elearning_can_manage(a.class_id) then raise exception 'Devoir non publié'; end if;
    new.school_id := a.school_id; new.class_id := a.class_id; new.submitted_at := now();
    if not public.elearning_can_manage(a.class_id) then
      new.score := null; new.feedback := null; new.graded_by := null; new.graded_at := null;
    end if;
  else
    new.school_id := old.school_id; new.class_id := old.class_id; new.assignment_id := old.assignment_id; new.student_id := old.student_id;
    if public.elearning_can_manage(old.class_id) then
      if new.score is distinct from old.score or new.feedback is distinct from old.feedback then
        new.graded_by := auth.uid(); new.graded_at := now();
      end if;
      if new.score is not null and new.score > (select max_score from public.elearning_assignments where id = old.assignment_id) then
        raise exception 'La note dépasse le barème du devoir';
      end if;
    else
      new.score := old.score; new.feedback := old.feedback; new.graded_by := old.graded_by; new.graded_at := old.graded_at;
      if old.score is not null then raise exception 'Rendu déjà corrigé : modification impossible'; end if;
      new.submitted_at := now();
    end if;
  end if;
  return new;
end $function$;
drop trigger if exists elearning_submission_guard on public.elearning_submissions;
create trigger elearning_submission_guard before insert or update on public.elearning_submissions
  for each row execute function public.elearning_submission_guard();

-- Garde-fous communs de l'application (mêmes règles que les autres tables).
do $$
declare t text;
begin
  foreach t in array array['elearning_resources','elearning_assignments','elearning_submissions'] loop
    execute format('drop policy if exists block_when_suspended on public.%I', t);
    execute format('create policy block_when_suspended on public.%I as restrictive for all using (not public.school_suspended(school_id)) with check (not public.school_suspended(school_id))', t);
    execute format('drop policy if exists founder_deny on public.%I', t);
    execute format('create policy founder_deny on public.%I as restrictive for all using ((select not public.is_pure_founder())) with check ((select not public.is_pure_founder()))', t);
    execute format('drop policy if exists offer_login_gate on public.%I', t);
    execute format('create policy offer_login_gate on public.%I as restrictive for all using ((select public.school_login_allowed())) with check ((select public.school_login_allowed()))', t);
    execute format('drop policy if exists prod_tenant_boundary on public.%I', t);
    execute format('create policy prod_tenant_boundary on public.%I as restrictive for all using (public.is_super_admin(auth.uid()) or public.same_school(school_id)) with check (public.is_super_admin(auth.uid()) or public.same_school(school_id))', t);
    execute format('drop policy if exists suspension_gate on public.%I', t);
    execute format('create policy suspension_gate on public.%I as restrictive for all using (not (select public.my_school_suspended()))', t);
    execute format('drop policy if exists block_insert_when_expired on public.%I', t);
    execute format('create policy block_insert_when_expired on public.%I as restrictive for insert with check (not public.school_write_blocked(school_id))', t);
    execute format('drop policy if exists block_update_when_expired on public.%I', t);
    execute format('create policy block_update_when_expired on public.%I as restrictive for update using (not public.school_write_blocked(school_id))', t);
  end loop;
end $$;

-- Fichiers : dossier = école / classe. La lecture suit exactement les droits sur la ligne (support ou rendu) qui référence le fichier.
drop policy if exists elearning_obj_read on storage.objects;
create policy elearning_obj_read on storage.objects for select to authenticated using (
  bucket_id = 'elearning-files' and (
    public.is_super_admin(auth.uid()) or owner = auth.uid()
    or exists (select 1 from public.elearning_resources r where r.storage_path = name)
    or exists (select 1 from public.elearning_submissions s where s.storage_path = name)));
drop policy if exists elearning_obj_insert on storage.objects;
create policy elearning_obj_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'elearning-files' and split_part(name, '/', 1) = public.current_school_id()::text
  and (public.is_staff(auth.uid()) or exists (select 1 from public.students s where s.student_user_id = auth.uid())));
drop policy if exists elearning_obj_delete on storage.objects;
create policy elearning_obj_delete on storage.objects for delete to authenticated using (
  bucket_id = 'elearning-files' and (public.is_super_admin(auth.uid()) or owner = auth.uid()
    or (split_part(name, '/', 1) = public.current_school_id()::text and public.is_direction(auth.uid()))));
