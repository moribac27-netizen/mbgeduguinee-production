-- Reconduction des affectations d'enseignants d'une année à l'autre.
-- L'ancienne contrainte (teacher_id, class_id, subject_id) ignorait l'année et empêchait de refaire la même
-- affectation l'année suivante. Elle est remplacée par tca_unique_assignment (même clé + année scolaire), déjà en place.
alter table public.teacher_class_assignments drop constraint if exists teacher_class_assignments_teacher_id_class_id_subject_id_key;
