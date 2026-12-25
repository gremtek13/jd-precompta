-- LE RETOUR DE LA PRÉPARÉE n° 101, `regles_du_cabinet_avec_lui` (supabase/preparees/20261226050000_regles_du_cabinet_avec_lui.sql).
-- COLLÉ (la clé se retire pour se reposer). Il rend `tiers_categories_cabinet_cabinet_id_fkey` sans action : une règle apprise pour
-- tout le cabinet retient de nouveau sa ligne (23503), et delete-cabinet le dit (`seulesSesReglesLeRetiennent`). Il ne rend aucune
-- règle déjà partie avec un cabinet supprimé entre-temps. Le même jour, dans src/lib/sauvegarde.ts, la relation repasse à 'bloque'.
do $garde$
begin
  if not exists (select 1 from pg_constraint c where c.conname = 'tiers_categories_cabinet_cabinet_id_fkey'
                   and c.conrelid = 'public.tiers_categories_cabinet'::regclass and c.confdeltype = 'c') then
    raise exception 'Le retour de regles_du_cabinet_avec_lui ne se joue pas : la clé n''est pas celle que la 101 a posée.';
  end if;
end
$garde$;

alter table public.tiers_categories_cabinet
  drop constraint tiers_categories_cabinet_cabinet_id_fkey,
  add constraint tiers_categories_cabinet_cabinet_id_fkey foreign key (cabinet_id) references public.cabinets (id);
