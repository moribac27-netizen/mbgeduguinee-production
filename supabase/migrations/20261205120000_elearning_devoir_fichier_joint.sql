-- E-learning : fichier joint (facultatif) à un devoir. Colonnes ajoutées, rien de supprimé.
-- Retour arrière : alter table elearning_assignments drop column storage_path, file_name, mime_type, size_bytes.
alter table public.elearning_assignments
  add column if not exists storage_path text unique,
  add column if not exists file_name text,
  add column if not exists mime_type text,
  add column if not exists size_bytes integer check (size_bytes is null or size_bytes between 0 and 10485760);

drop policy if exists elearning_obj_read on storage.objects;
create policy elearning_obj_read on storage.objects for select to authenticated using (
  bucket_id = 'elearning-files' and (
    public.is_super_admin(auth.uid()) or owner = auth.uid()
    or exists (select 1 from public.elearning_resources r where r.storage_path = name)
    or exists (select 1 from public.elearning_assignments a where a.storage_path = name)
    or exists (select 1 from public.elearning_submissions s where s.storage_path = name)));
