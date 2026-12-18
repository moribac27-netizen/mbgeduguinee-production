-- Identité visuelle : couleur d'accentuation par établissement (les couleurs principale et secondaire existent déjà).
-- Aucune politique de sécurité modifiée : seuls l'admin/directeur de l'école (et le Super Admin) peuvent modifier sa fiche.
alter table public.schools add column if not exists theme_accent text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'schools_theme_colors_hex_chk') then
    alter table public.schools add constraint schools_theme_colors_hex_chk check (
      (theme_primary   is null or theme_primary   ~ '^#[0-9a-fA-F]{6}$') and
      (theme_secondary is null or theme_secondary ~ '^#[0-9a-fA-F]{6}$') and
      (theme_accent    is null or theme_accent    ~ '^#[0-9a-fA-F]{6}$')
    ) not valid;  -- n'est pas vérifiée sur l'existant ; s'applique aux nouvelles écritures
  end if;
end $$;
