-- RETOUR DE `version_tenue_par_la_base` (VERS-Q1 ; supabase/schema/20261130082310_version_tenue_par_la_base.sql, en production
-- depuis le 30/11/2026, 271, par l'outil). À jouer
-- seulement si la migration doit être défaite, APRÈS avoir baissé `VERSION_TENUE_PAR_LA_BASE_PREVUE` : un écran qui retient
-- `updated_at` sur `dossiers` ou `emprunts` lèverait sans la colonne. CE QU'IL DÉTRUIT : les deux colonnes `dossiers.updated_at`
-- et `emprunts.updated_at` (des instants, aucune donnée du cabinet) ; les trois autres tables gardent leur colonne, qui n'est plus
-- tenue. Il retire des colonnes : À COLLER, avec l'accord du cabinet. Ni barre oblique inverse, ni retour chariot.
do $garde$
begin
  if to_regprocedure('public.tenir_la_version()') is null then
    raise exception 'La migration version_tenue_par_la_base n''est pas en base : rien à défaire.';
  end if;
end
$garde$;

drop trigger _version_tenue_par_la_base on public.pieces;
drop trigger _version_tenue_par_la_base on public.informations_dossier;
drop trigger _version_tenue_par_la_base on public.emprunts;
drop trigger _version_tenue_par_la_base on public.vehicules;
drop trigger _version_tenue_par_la_base on public.dossiers;
drop function public.tenir_la_version();
alter table public.dossiers drop column updated_at;
alter table public.emprunts drop column updated_at;

do $fin$
begin
  if to_regprocedure('public.tenir_la_version()') is not null
     or exists (select 1 from pg_trigger t where t.tgname = '_version_tenue_par_la_base')
     or exists (select 1 from pg_attribute a where not a.attisdropped and a.attname = 'updated_at'
                 and a.attrelid in ('public.dossiers'::regclass, 'public.emprunts'::regclass)) then
    raise exception 'Le retour de version_tenue_par_la_base n''a pas tout défait.';
  end if;
end
$fin$;
