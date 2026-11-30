-- RETOUR DE `version_tenue_des_reperes_et_du_previsionnel` (RETVERS-Q1 ; supabase/preparees/20261130150000_…, préparée le
-- 30/11/2026, pas appliquée). À jouer seulement si la migration doit être défaite, APRÈS avoir baissé
-- `VERSION_DES_REPERES_PREVUE` (src/lib/versionDesReperes.ts) : un écran qui retient `updated_at` sur un repère lèverait sans
-- la colonne. CE QU'IL DÉTRUIT : les deux colonnes `references_annuelles.updated_at` et `references_postes_annuels.updated_at`
-- (des instants, aucune donnée du cabinet) ; `previsionnels_bancaires.updated_at`, d'avant la migration, reste, que plus rien ne
-- tient (le navigateur d'hier la réécrit) et sans le commentaire que la migration lui a posé. La fonction `tenir_la_version()`
-- et ses cinq déclencheurs de VERS-Q1 restent. Une sauvegarde faite entre la migration et ce retour porte la colonne des deux
-- repères : elle ne se restaurerait plus telle quelle (colonne inconnue) — en faire une neuve après le retour. Il retire des
-- colonnes : À COLLER, avec l'accord du cabinet. Ni barre oblique inverse, ni retour chariot.
do $garde$
begin
  if not exists (select 1 from pg_trigger t
                  where t.tgname = '_version_tenue_par_la_base'
                    and t.tgrelid in ('public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass,
                                      'public.previsionnels_bancaires'::regclass)) then
    raise exception 'La migration version_tenue_des_reperes_et_du_previsionnel n''est pas en base : rien à défaire.';
  end if;
end
$garde$;

drop trigger _version_tenue_par_la_base on public.references_annuelles;
drop trigger _version_tenue_par_la_base on public.references_postes_annuels;
drop trigger _version_tenue_par_la_base on public.previsionnels_bancaires;
alter table public.references_annuelles drop column updated_at;
alter table public.references_postes_annuels drop column updated_at;
comment on column public.previsionnels_bancaires.updated_at is null;

do $fin$
begin
  if exists (select 1 from pg_trigger t
              where t.tgname = '_version_tenue_par_la_base'
                and t.tgrelid in ('public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass,
                                  'public.previsionnels_bancaires'::regclass))
     or exists (select 1 from pg_attribute a where not a.attisdropped and a.attname = 'updated_at'
                 and a.attrelid in ('public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass))
     or col_description('public.previsionnels_bancaires'::regclass,
                        (select a.attnum from pg_attribute a
                          where a.attrelid = 'public.previsionnels_bancaires'::regclass and a.attname = 'updated_at')) is not null then
    raise exception 'Le retour de version_tenue_des_reperes_et_du_previsionnel n''a pas tout défait.';
  end if;
  if (select count(*) from pg_trigger t
       where not t.tgisinternal and t.tgfoid = 'public.tenir_la_version()'::regprocedure) <> 5 then
    raise exception 'Le retour a touché aux déclencheurs de VERS-Q1 : relire la base.';
  end if;
end
$fin$;
