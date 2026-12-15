-- Stockage « school-assets » : privé et cloisonné par établissement.
-- Avant : bucket public (lecture sans compte) + 3 règles « n'importe quel utilisateur connecté peut écrire,
-- modifier et supprimer n'importe quel fichier » (tampons, signatures, logos, photos d'élèves).
-- Après :
--   • bucket privé (le code utilise déjà des liens signés) ;
--   • lecture : super admin, utilisateurs de l'école propriétaire du dossier, fondateur rattaché à l'école ;
--   • écriture / modification / suppression des dossiers <école>/students/ et <école>/events/ : personnel de l'école ;
--   • logos, tampons, signatures : admin et directeur de l'école (règles school_assets_admin_* inchangées).
-- Les fichiers existants ne bougent pas. Idempotent. Retour arrière : voir le bas du fichier.

update storage.buckets set public = false where id = 'school-assets';

drop policy if exists school_assets_public_read on storage.objects;
drop policy if exists school_assets_staff_write on storage.objects;
drop policy if exists school_assets_staff_update on storage.objects;
drop policy if exists school_assets_staff_delete on storage.objects;

drop policy if exists school_assets_read_own on storage.objects;
create policy school_assets_read_own on storage.objects for select to authenticated
  using (
    bucket_id = 'school-assets'
    and (
      public.is_super_admin(auth.uid())
      or split_part(name, '/', 1) = public.current_school_id()::text
      or (case when split_part(name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
               then public.is_founder_of(split_part(name, '/', 1)::uuid, auth.uid()) else false end)
    )
  );

drop policy if exists school_assets_staff_insert_scoped on storage.objects;
create policy school_assets_staff_insert_scoped on storage.objects for insert to authenticated
  with check (
    bucket_id = 'school-assets'
    and split_part(name, '/', 1) = public.current_school_id()::text
    and split_part(name, '/', 2) in ('students', 'events')
    and public.is_staff(auth.uid())
  );

drop policy if exists school_assets_staff_update_scoped on storage.objects;
create policy school_assets_staff_update_scoped on storage.objects for update to authenticated
  using (
    bucket_id = 'school-assets'
    and split_part(name, '/', 1) = public.current_school_id()::text
    and split_part(name, '/', 2) in ('students', 'events')
    and public.is_staff(auth.uid())
  )
  with check (
    bucket_id = 'school-assets'
    and split_part(name, '/', 1) = public.current_school_id()::text
    and split_part(name, '/', 2) in ('students', 'events')
    and public.is_staff(auth.uid())
  );

drop policy if exists school_assets_staff_delete_scoped on storage.objects;
create policy school_assets_staff_delete_scoped on storage.objects for delete to authenticated
  using (
    bucket_id = 'school-assets'
    and split_part(name, '/', 1) = public.current_school_id()::text
    and split_part(name, '/', 2) in ('students', 'events')
    and public.is_staff(auth.uid())
  );

-- RETOUR ARRIÈRE (en cas de problème d'affichage) :
--   update storage.buckets set public = true where id = 'school-assets';
--   create policy school_assets_public_read on storage.objects for select to public using (bucket_id = 'school-assets');
