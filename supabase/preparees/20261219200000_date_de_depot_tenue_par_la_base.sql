-- LA DATE DE DÉPÔT D'UNE PIÈCE, D'UN DOCUMENT ET D'UN COMMENTAIRE, TENUE PAR LA BASE (P4-DATE, posée au cabinet le 19/12/2026,
-- PAS ENCORE TRANCHÉE : ce fichier prépare sa réponse recommandée, (A) « la base tient la date de dépôt »).
-- Migration PRÉPARÉE n° 64, pas appliquée. VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique.
-- Son essai : supabase/essais/dateDeDepotTenueParLaBase.sql (une réplique seulement) ; son retour :
-- supabase/preparees/retour/20261219200100_retour_date_de_depot_tenue_par_la_base.sql. Aucun écran ne change : l'application
-- n'envoie jamais `created_at` à ces trois tables, ni aucune Edge Function, ni aucune fonction de la base.
--
-- LE DÉFAUT (établi le 19/12/2026). `created_at` des trois tables où l'on dépose — `pieces`, `documents_divers`,
-- `piece_commentaires` — n'a qu'une valeur par défaut, `now()` : une date fournie à l'insertion se garde telle quelle, passée ou à
-- venir. Le client la fournit sur ses dépôts (les policies d'insertion ne la jugent pas) ; le cabinet partout, et il la change
-- encore par une mise à jour tant que la pièce n'est pas figée (`pieces_update`, `documents_divers_admins_all`). Aucun déclencheur
-- ne la pose : `tenir_la_version` (271) ne tient qu'`updated_at`. Or la piste d'audit la redit comme un fait (« Pièce déposée le
-- … », `designationDUnePiece`) ; le contrôle des pièces à date impossible la prend pour borne (`piecesADateImpossible`) ; une
-- pièce sans date se rattache au jour de son dépôt (le FEC, la CA3, les écritures), ce que la validation retient ;
-- `repondre_a_la_demande` compare le dépôt à l'ouverture d'une demande du cabinet.
--
-- LA RÈGLE. Une fonction, `tenir_la_date_de_creation()`, au modèle de `tenir_la_version` (271) et de la tenue de `cree_le` par la
-- garde des déductions du médecin (MEDS2-Q4 (B), 300) :
--   - à l'INSERTION, sous la RLS, hors du super-administrateur : `created_at` prend l'instant de la transaction, `now()`, la
--     valeur par défaut de la colonne — une insertion qui ne la dit pas ne change donc pas ;
--   - l'insertion du super-administrateur la garde : c'est la restauration (`RestaurationCard`, montée dans l'écran du seul
--     super-administrateur, et `outils/repetition/enBase.mts`), qui réinsère chaque ligne telle qu'elle a été écrite puis la
--     confronte colonne par colonne (`valeursChangees`). La condition est celle des exceptions de restauration de la base
--     (`tg_op = 'INSERT' and public.is_super_admin()` : `tracer_les_acces`, `garder_acces_hors_de_l_equipe`,
--     `garder_droit_ventes`, `garder_deductions_du_medecin`…) ;
--   - hors de la RLS (`pg_catalog.row_security_active(tg_relid)` faux : le propriétaire, une fonction security definer, le rôle
--     des Edge Functions), elle la garde aussi : le test même de la porte `acces_avant_les_gardes` (GARDES-Q1) et de
--     `garder_cabinet_d_un_dossier`. Aucun de ces chemins ne la fournit aujourd'hui ;
--   - à la MISE À JOUR, pour tout auteur, le propriétaire et le super-administrateur compris : la date d'hier (`old.created_at`).
--     Une date de dépôt ne se réécrit pas ; une mise à jour qui la dit est sans effet sur elle, et le reste s'écrit.
-- La fonction est SECURITY INVOKER, son chemin vide : `row_security_active` se lit pour l'appelant (en definer, il se lirait pour
-- le propriétaire de la fonction, toujours hors de la RLS, et la tenue se tairait). Aucun rôle de l'API ne l'exécute.
-- `is_super_admin()`, qu'elle appelle sous l'appelant, doit rester security definer et exécutable par `authenticated` : sinon
-- `super_admins` (sans policy) ne rendrait rien à la session, et la restauration perdrait ses dates. La garde de tête l'exige.
--
-- LE COLLAGE DU DOSSIER DE DÉMONSTRATION (outils/demonstration/demonstration.sql) ne passe pas hors de la RLS : il joue chaque geste
-- sous `authenticated`, avec le jeton du chef qu'il nomme, et pose les dates de dépôt de ses pièces. En production, ce chef est le
-- super-administrateur (19/12/2026 : un chef de cabinet, un super-administrateur, le même compte) : un nouveau collage garderait
-- ses dates. Collé pour le chef d'un cabinet qui n'est pas super-administrateur, ses pièces prendraient l'instant du collage.
--
-- SON RANG. Les déclencheurs BEFORE tirent dans l'ordre de leur nom, octet par octet : `_date_de_depot_tenue_par_la_base` tire
-- après la porte (`_acces_avant_les_gardes`, qui dit d'abord ce que la RLS refuserait), avant `_version_tenue_par_la_base` (sur
-- `pieces` : elle ne pose qu'`updated_at`) et avant toute garde, chacune lisant la date tenue. Sur une pièce figée,
-- `garder_piece_validee` compare toute la ligne : une mise à jour qui ne changeait que `created_at` s'y refusait (23514) ; elle
-- passe désormais, sans effet (la date est remise avant la garde) ; une mise à jour qui change autre chose se refuse comme hier.
-- `pieces_vers_un_autre_dossier` et `documents_divers_vers_un_autre_dossier` restent les dernières des BEFORE (SECU4-Q2).
--
-- SUR `piece_commentaires`, à l'insertion seulement : aucune policy n'y ouvre la mise à jour (une parole datée ne se réécrit pas)
-- et aucun déclencheur n'y tire. Sous la RLS, une mise à jour n'y touche aucune ligne : un déclencheur de mise à jour y serait sans
-- objet. Hors de la RLS, le propriétaire la change encore, comme toute colonne de toute table.
--
-- CE QUI RESTE, dit : le super-administrateur fournit encore la date de ce qu'il insère (en production, il est aussi le chef du
-- cabinet) ; la lui retirer exigerait que la restauration se distingue d'une écriture ordinaire, par un chemin à elle, que rien
-- n'offre aujourd'hui. Les lignes d'hier gardent leur date : rien ne se réécrit (le 19/12/2026, en production : 159 pièces, 68
-- documents, aucun commentaire ; aucune date de dépôt à venir).
--
-- CE QUI CHANGE, ET RIEN D'AUTRE : une fonction et trois déclencheurs. Ni table, ni colonne, ni policy, ni droit ouvert, ni donnée.
-- Aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction remplacée : par l'outil.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_colonnes integer;
begin
  if to_regclass('public.pieces') is null or to_regclass('public.documents_divers') is null
     or to_regclass('public.piece_commentaires') is null then
    raise exception 'La migration date_de_depot_tenue_par_la_base porte sur pieces, documents_divers et piece_commentaires : l''une d''elles manque.';
  end if;
  if to_regprocedure('public.tenir_la_date_de_creation()') is not null
     or exists (select 1 from pg_trigger t where t.tgname = '_date_de_depot_tenue_par_la_base' and not t.tgisinternal) then
    raise exception 'La migration date_de_depot_tenue_par_la_base est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- La colonne tenue, sur chacune : un instant, jamais nul, `now()` par défaut (la valeur que la tenue pose).
  select count(*) into v_colonnes
    from pg_attribute a
    join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where a.attrelid in ('public.pieces'::regclass, 'public.documents_divers'::regclass, 'public.piece_commentaires'::regclass)
     and a.attname = 'created_at' and not a.attisdropped and a.attnotnull
     and a.atttypid = 'timestamp with time zone'::regtype
     and pg_get_expr(d.adbin, d.adrelid) = 'now()';
  if v_colonnes <> 3 then
    raise exception 'date_de_depot_tenue_par_la_base : created_at n''est plus, sur les trois tables, un instant non nul à now() par défaut (% sur 3) : relire la migration.', v_colonnes;
  end if;
  -- La porte devant les gardes, sur les deux tables qui en ont (GARDES-Q1) : la tenue tire juste après elle.
  if (select count(*) from pg_trigger t
       where t.tgrelid in ('public.pieces'::regclass, 'public.documents_divers'::regclass)
         and t.tgname = '_acces_avant_les_gardes' and t.tgfoid = 'public.acces_avant_les_gardes()'::regprocedure) <> 2 then
    raise exception 'La migration date_de_depot_tenue_par_la_base suit la porte devant les gardes (GARDES-Q1) sur pieces et documents_divers : appliquer celle-ci d''abord.';
  end if;
  -- La porte de la restauration : `is_super_admin()`, lu sous l'appelant, doit voir `super_admins`.
  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.is_super_admin()') and p.prosecdef)
     or not has_function_privilege('authenticated', 'public.is_super_admin()', 'execute') then
    raise exception 'date_de_depot_tenue_par_la_base : is_super_admin() n''est plus une fonction security definer que la session exécute : la restauration perdrait ses dates. Relire la migration.';
  end if;
  -- Aucune garde BEFORE des trois tables ne tire avant la tenue, sauf la porte : chacune doit lire la date tenue.
  if exists (select 1 from pg_trigger t
              where t.tgrelid in ('public.pieces'::regclass, 'public.documents_divers'::regclass, 'public.piece_commentaires'::regclass)
                and not t.tgisinternal and (t.tgtype & 2) <> 0
                and t.tgname <> '_acces_avant_les_gardes'
                and t.tgname collate "C" < '_date_de_depot_tenue_par_la_base') then
    raise exception 'date_de_depot_tenue_par_la_base : un déclencheur BEFORE de pieces, documents_divers ou piece_commentaires tirerait avant la tenue : relire son rang.';
  end if;
end
$garde$;

-- ══ 1. La tenue ══
create function public.tenir_la_date_de_creation() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- Une date de dépôt ne se réécrit pas, pour personne.
    new.created_at := old.created_at;
  elsif pg_catalog.row_security_active(tg_relid) and not public.is_super_admin() then
    -- Une insertion sous la RLS, hors de la restauration : l'instant de la transaction, celui du défaut de la colonne.
    new.created_at := pg_catalog.now();
  end if;
  return new;
end
$$;
revoke all on function public.tenir_la_date_de_creation() from public, anon, authenticated, service_role;
comment on function public.tenir_la_date_de_creation() is
  'Tenue de created_at (P4-DATE) sur pieces, documents_divers et piece_commentaires : à l''insertion sous la RLS, hors du super-administrateur (la restauration), l''instant de la transaction ; à la mise à jour, la date d''hier, pour tout auteur. Security invoker : row_security_active se lit pour l''appelant.';

create trigger _date_de_depot_tenue_par_la_base before insert or update on public.pieces
  for each row execute function public.tenir_la_date_de_creation();
create trigger _date_de_depot_tenue_par_la_base before insert or update on public.documents_divers
  for each row execute function public.tenir_la_date_de_creation();
create trigger _date_de_depot_tenue_par_la_base before insert on public.piece_commentaires
  for each row execute function public.tenir_la_date_de_creation();

-- ══ 2. La garde de fin ══
do $fin$
begin
  if not exists (select 1 from pg_proc p where p.oid = 'public.tenir_la_date_de_creation()'::regprocedure
                  and not p.prosecdef and p.proconfig = array['search_path=""'])
     or has_function_privilege('anon', 'public.tenir_la_date_de_creation()', 'execute')
     or has_function_privilege('authenticated', 'public.tenir_la_date_de_creation()', 'execute')
     or has_function_privilege('service_role', 'public.tenir_la_date_de_creation()', 'execute') then
    raise exception 'Garde de fin : la fonction de la tenue de la date de dépôt n''est pas celle que la migration pose.';
  end if;
  -- Trois déclencheurs, par ligne, sans condition ni colonne : BEFORE INSERT OR UPDATE (23) sur les pièces et les documents,
  -- BEFORE INSERT (7) sur les commentaires.
  if (select string_agg(t.tgrelid::regclass::text || ':' || t.tgtype || ':' || t.tgenabled::text, ',' order by t.tgrelid::regclass::text collate "C")
        from pg_trigger t
       where t.tgfoid = 'public.tenir_la_date_de_creation()'::regprocedure and not t.tgisinternal
         and t.tgname = '_date_de_depot_tenue_par_la_base' and t.tgqual is null and t.tgattr = ''::int2vector)
     is distinct from 'documents_divers:23:O,piece_commentaires:7:O,pieces:23:O'
     or (select count(*) from pg_trigger t where t.tgfoid = 'public.tenir_la_date_de_creation()'::regprocedure) <> 3 then
    raise exception 'Garde de fin : les déclencheurs de la tenue de la date de dépôt ne sont pas ceux que la migration pose.';
  end if;
  -- Son rang, dans l'ordre des noms, octet par octet : juste après la porte (s'il y en a une) ; la dernière des BEFORE inchangée.
  if (select array_agg(t.tgname order by t.tgname collate "C") from pg_trigger t
       where t.tgrelid = 'public.pieces'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
       [1:2] is distinct from array['_acces_avant_les_gardes', '_date_de_depot_tenue_par_la_base']::name[]
     or (select array_agg(t.tgname order by t.tgname collate "C") from pg_trigger t
          where t.tgrelid = 'public.documents_divers'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
          [1:2] is distinct from array['_acces_avant_les_gardes', '_date_de_depot_tenue_par_la_base']::name[]
     or (select array_agg(t.tgname order by t.tgname collate "C") from pg_trigger t
          where t.tgrelid = 'public.piece_commentaires'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
          [1:1] is distinct from array['_date_de_depot_tenue_par_la_base']::name[]
     or (select max(t.tgname collate "C") from pg_trigger t
          where t.tgrelid = 'public.pieces'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0) <> 'pieces_vers_un_autre_dossier'
     or (select max(t.tgname collate "C") from pg_trigger t
          where t.tgrelid = 'public.documents_divers'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0) <> 'documents_divers_vers_un_autre_dossier' then
    raise exception 'Garde de fin : la tenue de la date de dépôt ne tire pas juste après la porte, ou le changement de dossier n''est plus la dernière garde.';
  end if;
end
$fin$;
