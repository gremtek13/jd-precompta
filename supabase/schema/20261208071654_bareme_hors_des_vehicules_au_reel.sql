-- LE BARÈME KILOMÉTRIQUE HORS D'UNE ANNÉE AUX FRAIS RÉELS, EN BASE (conception 65, § 8, point 1 ; VEHPLAF-Q7 (A), tranchée le
-- 07/12/2026 : « une seconde migration qui pose le refus inverse, avant la levée du drapeau ») — PRÉPARÉE le 07/12/2026, PAS
-- APPLIQUÉE. Par l'outil : elle ne contient aucune suppression. Rien de ce qui existe ne change : une fonction et un déclencheur
-- sur `vehicules` (le cadre 7 de la 2035) s'ajoutent ; aucune ligne, aucune colonne ni aucun objet existant ne se retire ni ne
-- change, et `garder_vehicule_valide` (la garde du cadre 7 figé par la validation) reste ce qu'elle est. Elle suppose la préparée
-- 28 (`vehicules_au_reel`) en base. Son retour : supabase/preparees/retour/20261207170100_retour_bareme_hors_des_vehicules_au_reel.sql.
-- Son essai : supabase/essais/vehiculesAuReel.sql (qui joue les deux états : sans elle, le cadre 7 se pose encore sur une année au
-- réel, la limite connue ; avec elle, refusé), accesAvantLesGardes.sql, puis rls.sql. Le drapeau `VEHICULES_AU_REEL_PREVUS`
-- (src/lib/vehiculesAuReelEnBase.ts) ne se lève qu'elle appliquée.
--
-- LA RÈGLE (notice 2035-NOT-SD 2026, renvoi 12 ; BOI-BNC-BASE-40-60-40-20, II-B-1-b, FRA-026 ; conception 65, § 8, point 1) : l'option pour le barème
-- kilométrique vaut, pour une année, pour TOUS les véhicules utilisés à titre professionnel ; une année qui déduit un véhicule aux
-- frais réels n'en tient aucun au barème. La préparée 28 refuse une ligne au réel sur une année que le cadre 7 tient au barème (une
-- ligne de `vehicules` qui porte des kilomètres professionnels, la règle de `amortissementsSousLeBareme`) ; celle-ci refuse
-- l'inverse : des kilomètres professionnels au cadre 7 sur une année qui porte une ligne au réel du même dossier. Une ligne du cadre
-- 7 sans kilomètres (`km_professionnel` nul ou à zéro) ne tient pas l'année au barème : elle se pose toujours, comme le retrait.
--
-- CE QU'ELLE POSE :
--   1. `garder_bareme_hors_des_vehicules_au_reel` (security definer, aucun rôle de session ne l'exécute) : avant toute insertion ou
--      mise à jour d'une ligne de `vehicules` qui porte des kilomètres professionnels, le verrou EXCLUSIF de l'année du dossier — le
--      même que prend la garde de la préparée 28, `garder_vehicules_au_reel` : deux écritures concurrentes, l'une au réel, l'autre au
--      barème, ne passent pas toutes deux —, puis le refus (23514) si une ligne au réel du dossier porte cette année. Pour tout
--      auteur : l'option est une règle de la déclaration, pas un droit.
--   2. Son déclencheur `vehicules_hors_des_frais_reels`, BEFORE INSERT OR UPDATE, qui tire après la porte d'accès
--      (`_acces_avant_les_gardes`, déjà posée sur `vehicules`), la version tenue et la garde du cadre 7 figé
--      (`vehicules_figes_par_la_validation` : une année figée se dit figée d'abord), et avant la garde du dossier d'un objet cité
--      (`vehicules_vers_un_autre_dossier`), qui reste la dernière : les déclencheurs BEFORE tirent dans l'ordre de leurs noms.
--
-- La garde de tête refuse de s'appliquer si une année porte déjà les deux (des kilomètres au cadre 7 et une ligne au réel) : la 28
-- seule ne l'empêchait que dans un sens ; les relever (un SELECT), puis retirer l'un des deux à l'écran, avant de l'appliquer.

do $garde$
declare
  v_f text;
  v_conflits integer;
begin
  if to_regprocedure('public.garder_bareme_hors_des_vehicules_au_reel()') is not null then
    raise exception 'La migration bareme_hors_des_vehicules_au_reel est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.vehicules_au_reel') is null or to_regprocedure('public.garder_vehicules_au_reel()') is null then
    raise exception 'bareme_hors_des_vehicules_au_reel : la préparée 28 (vehicules_au_reel) n''est pas en base ; l''appliquer d''abord.';
  end if;
  if to_regclass('public.vehicules') is null
     or not exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.vehicules') and t.tgname = '_acces_avant_les_gardes'
                      and t.tgfoid = to_regprocedure('public.acces_avant_les_gardes()') and not t.tgisinternal)
     or not exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.vehicules') and t.tgname = 'vehicules_figes_par_la_validation'
                      and t.tgfoid = to_regprocedure('public.garder_vehicule_valide()') and not t.tgisinternal) then
    raise exception 'bareme_hors_des_vehicules_au_reel : le cadre 7 (vehicules), sa porte d''accès ou sa garde de la validation manquent : relire la base.';
  end if;
  -- Les fonctions qu'elle suppose, à l'empreinte de leur corps (les retours chariot écartés) : la garde de la préparée 28 telle
  -- qu'amendée le 07/12/2026 (le même verrou de l'année), relevée sur une copie de réplique égale à la production (300) qui la
  -- porte ; la garde du cadre 7 figé et la porte, relevées en production le 07/12/2026.
  for v_f in select x.f from (values
      ('garder_vehicules_au_reel()', '55f9c6cd793271088ff21de47ecaaff4'),
      ('garder_vehicule_valide()', '54b03a3fca18e940dbfb6beeb5fdfa17'),
      ('acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8')) as x(f, empreinte)
    where (select md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) from pg_proc p where p.oid = to_regprocedure('public.' || x.f))
          is distinct from x.empreinte
  loop
    raise exception 'La fonction % n''est plus celle que cette migration suppose : relire la migration contre la base avant de l''appliquer.', v_f;
  end loop;
  select count(*) into v_conflits
    from (select distinct v.dossier_id, v.annee from public.vehicules v
           where v.km_professionnel > 0
             and exists (select 1 from public.vehicules_au_reel r where r.dossier_id = v.dossier_id and r.annee = v.annee)) c;
  if v_conflits > 0 then
    raise exception 'bareme_hors_des_vehicules_au_reel : % année(s) d''un dossier portent à la fois des kilomètres au cadre 7 et un véhicule aux frais réels ; les relever et retirer l''un des deux avant de l''appliquer.', v_conflits;
  end if;
end
$garde$;

-- ══ 1. La garde ══
create function public.garder_bareme_hors_des_vehicules_au_reel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.km_professionnel is null or new.km_professionnel <= 0 then
    return new;
  end if;
  -- Le verrou de l'année du dossier, EXCLUSIF, celui de `garder_vehicules_au_reel` (la préparée 28) : la même clé à deux entiers.
  perform pg_advisory_xact_lock(hashtext('vehicules_au_reel_et_bareme'), hashtext(new.dossier_id::text || '/' || new.annee::text));
  if exists (select 1 from public.vehicules_au_reel r where r.dossier_id = new.dossier_id and r.annee = new.annee) then
    raise exception 'Le dossier tient cette année un véhicule aux frais réels, ce qui exclut le barème kilométrique pour tous ses véhicules (cadre 7 de la 2035) : retirez-le des frais réels avant d''y saisir des kilomètres.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.garder_bareme_hors_des_vehicules_au_reel() from public, anon, authenticated;
comment on function public.garder_bareme_hors_des_vehicules_au_reel() is
  'Conception 65, VEHPLAF-Q7 (A) : des kilomètres professionnels au cadre 7 (vehicules) se refusent sur une année qui porte un véhicule aux frais réels du même dossier (vehicules_au_reel), sous le verrou de l''année que la garde de vehicules_au_reel prend aussi ; une ligne sans kilomètres se pose toujours.';

-- ══ 2. Son déclencheur, après la porte, la version tenue et la garde de la validation ; avant la garde du dossier cité ══
create trigger vehicules_hors_des_frais_reels before insert or update on public.vehicules
  for each row execute function public.garder_bareme_hors_des_vehicules_au_reel();
