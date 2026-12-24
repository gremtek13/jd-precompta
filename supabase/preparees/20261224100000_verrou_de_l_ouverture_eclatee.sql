-- LE VERROU DE L'OUVERTURE ÉCLATÉE : DEUX CLICS CONCURRENTS SE SUIVENT (la préparée n° 70). PRÉPARÉE le 24/12/2026, PAS
-- APPLIQUÉE, sur une copie de réplique égale à la production (334, la dernière migration en base : 20261220143000). Elle ferme une
-- course de `ecrire_ouverture_eclatee`, en production depuis le 27/11/2026 (258, MCB5g :
-- supabase/schema/20261127055700_ouverture_eclatee_par_compte.sql), la même que la relecture adverse de la n° 69 a fermée dans
-- `ecrire_solde_d_ouverture` le même jour. Son retour : supabase/preparees/retour/20261224100100_retour_verrou_de_l_ouverture_eclatee.sql ;
-- son essai : supabase/essais/verrouDeLOuvertureEclatee.sql (deux sessions, sur une réplique seulement). Aucun drapeau, aucun
-- écran : l'application ne change pas. Le récit : HISTORIQUE.md, « 24/12/2026 — LE VERROU DE L'OUVERTURE ÉCLATÉE ».
--
-- LA COURSE, ÉTABLIE le 24/12/2026 à DEUX SESSIONS psql sur cette copie, le chef du cabinet sous la RLS dans les deux, sur un
-- dossier fictif à deux comptes (un second compte au 512200 propre depuis le 01/01/2026, 250,00 € à son relevé du 31/12/2025 ;
-- l'exercice 2025 validé, ses soldes reportés portant 1 250,00 € au 512000). La fonction ne prend que le verrou PARTAGÉ de la
-- validation, que deux clics prennent ensemble ; puis elle retire les lignes de l'éclatement du 1er janvier et insère les
-- siennes. En lecture validée (READ COMMITTED), le retrait de la seconde session ne voit pas les lignes que la première vient
-- d'insérer sans les avoir validées :
--   - premier clic des deux sessions, aucune ligne avant : la seconde n'attend rien, chacune écrit ses deux lignes — QUATRE
--     lignes (le 512200 au débit et le 512000 au crédit, deux fois 250,00 €) ;
--   - réécriture des deux sessions sur quatre lignes : la seconde attend la première sur les lignes d'avant (qu'elle retirait
--     aussi), les trouve retirées, ne voit pas les deux neuves, et insère les siennes — QUATRE lignes encore.
-- Le doublon se voit et se répare : la carte de l'onglet Écritures dit l'éclatement « à réécrire » (`etatDeLEclatement`, en
-- multiensemble), la validation le refuse (le filet de 259, « la réécrire »), et un clic seul (« Réécrire ») retire les quatre et
-- rend les deux. Mais d'ici là, le 512 du second compte porte deux fois son solde, celui du principal le perd deux fois, et la
-- Balance, le Bilan et le FEC d'un exercice ouvert les lisent ainsi.
--
-- CE QU'ELLE CHANGE, ET RIEN D'AUTRE : `ecrire_ouverture_eclatee` remplacée, à l'identique sauf une instruction — après le verrou
-- partagé de la validation, un verrou consultatif EXCLUSIF propre à l'éclatement du dossier
-- (`hashtextextended('jd.ouverture_eclatee:' || dossier, 0)`), tenu jusqu'à la fin de la transaction : un second clic attend que
-- le premier finisse, puis son retrait voit et retire les lignes que le premier a écrites (rejoué : la seconde session bloquée par
-- la première, deux lignes à l'écriture comme à la réécriture ; le verrou retiré, quatre). Ses droits (`authenticated` l'exécute,
-- pas `anon`), son propriétaire et son commentaire restent.
-- Écartés : la ligne du dossier `for update` (elle heurterait le `for key share` de chaque insertion d'une ligne du dossier —
-- pièces, relevé, brouillon — le temps du clic) ; `for no key update` (elle heurterait les `for share` que prennent
-- `ecrire_vente_facturee` et les gardes des droits) ; les comptes du dossier (un ensemble qui change d'un clic à l'autre, et que
-- l'import d'un relevé heurte). Le verrou consultatif propre à une source sans ligne à elle est déjà la forme
-- d'`enregistrer_operation_caisse` (`jd.caisse:`) et d'`enregistrer_ecriture_libre` (`ecritures_libres:`). Aucun interblocage
-- nouveau : seul un autre clic du même dossier prend ce verrou, et il prend d'abord le même verrou partagé ; une validation
-- (exclusive) attend les clics en cours, comme hier.
--
-- CE QU'ELLE NE CHANGE PAS : ni table, ni colonne, ni donnée, ni policy, ni droit ; aucun refus nouveau (ceux du clic sont ceux
-- d'hier, aux mêmes mots, dans le même ordre) ; la garde de l'éclatement et le filet de la validation. Les fonctions sœurs qui
-- retirent puis réinsèrent des lignes du brouillon, relues le même jour, verrouillent déjà la ligne de leur source avant leur
-- retrait (le mouvement, l'immobilisation, le véhicule, la déclaration, la sortie, la facture ou le mouvement d'une vente
-- facturée) ou un verrou exclusif du dossier (l'écriture libre, la caisse) : la course ne vivait qu'ici.
--
-- COMMENT ELLE S'APPLIQUE : À COLLER, dans une transaction, avec sa ligne d'historique — le corps remplacé retire des lignes
-- (`delete`), et le mot retient l'outil. VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique.
-- Son retour se colle aussi. Indépendante des préparées de la chaîne. Ensuite : son essai et `ouvertureEclatee.sql`,
-- `ouvertureSuivanteALaValidation.sql` et `validationExercice.sql` rejoués, puis les trois contrôles de l'export ; `rls.sql`
-- n'est pas touché (aucune policy). Aucune barre oblique inverse.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_corps text;
begin
  select md5(replace(p.prosrc, chr(13), '')) into v_corps from pg_proc p
   where p.oid = to_regprocedure('public.ecrire_ouverture_eclatee(uuid, integer, jsonb)');
  if v_corps = 'f839c9f55d87459b4ff6ee07ed4546e1' then
    raise exception 'La migration verrou_de_l_ouverture_eclatee est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- La fonction qu'elle remplace, au corps que la production porte (REPET-Q2), les retours chariot d'un collage écartés : celui
  -- d'`ouverture_eclatee_par_compte` (258). Un autre remplaçant collé avant elle se reprend.
  if v_corps is distinct from '9d9a87ab4176dc1cfeaee66d2fe33164'
     or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.ecrire_ouverture_eclatee(uuid, integer, jsonb)')
                     and p.prosecdef and p.proconfig @> array['search_path=public']) then
    raise exception 'verrou_de_l_ouverture_eclatee : ecrire_ouverture_eclatee n''est plus celle que cette migration remplace : relire la migration avant de la coller.';
  end if;
  -- Ce que le corps appelle, et la garde de l'éclatement qu'il sert, inchangés.
  if to_regprocedure('public.ouverture_eclatee_attendue(uuid, integer)') is null
     or to_regprocedure('public.cle_validation(uuid)') is null
     or to_regprocedure('public.frontiere_validation(uuid)') is null
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.ecritures_brouillon'::regclass
                     and t.tgname = 'ecritures_brouillon_ouverture_eclatee' and t.tgenabled = 'O'
                     and t.tgfoid = to_regprocedure('public.garder_ecriture_ouverture_eclatee()')) then
    raise exception 'verrou_de_l_ouverture_eclatee : une fonction que le clic appelle, ou la garde de l''éclatement, manque : relire la base.';
  end if;
end
$garde$;

-- ══ 1. Le clic, sous le verrou de l'éclatement du dossier ══════════
-- Le corps de production (9d9a87ab…, supabase/schema/20261127055700_ouverture_eclatee_par_compte.sql), une instruction ajoutée
-- après le verrou partagé de la validation ; ses droits, son propriétaire et son commentaire restent.
create or replace function public.ecrire_ouverture_eclatee(p_dossier_id uuid, p_annee integer, p_ecritures jsonb) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_frontiere date;
  v_attendues jsonb;
  v_conforme boolean;
  v_nb integer;
begin
  if not public.admin_du_dossier(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  if p_annee is null or p_annee < 2001 or p_annee > 2100 then
    raise exception 'Exercice invalide.' using errcode = '22023';
  end if;
  -- Le verrou partagé du dossier, celui des déclencheurs : une validation en cours finit d'abord, et la frontière lue ici
  -- est celle qu'ils liront.
  perform pg_advisory_xact_lock_shared(public.cle_validation(p_dossier_id));
  -- Puis le verrou de l'éclatement du dossier, exclusif (la préparée n° 70) : deux clics de deux sessions se suivent. Sans lui,
  -- le retrait de la seconde ne voit pas les lignes que la première vient d'insérer sans les avoir validées, et l'éclatement
  -- s'écrit deux fois ; avec lui, la seconde attend que la première finisse, puis retire ce qu'elle a écrit.
  perform pg_advisory_xact_lock(hashtextextended('jd.ouverture_eclatee:' || p_dossier_id::text, 0));
  v_frontiere := public.frontiere_validation(p_dossier_id);
  if v_frontiere is not null and make_date(p_annee, 1, 1) <= v_frontiere then
    raise exception '% : son ouverture ne change plus.', public.exercice_fige(p_dossier_id, p_annee) using errcode = '23514';
  end if;
  if jsonb_typeof(p_ecritures) is distinct from 'array'
     or exists (select 1 from jsonb_array_elements(p_ecritures) e(valeur)
                 where jsonb_typeof(e.valeur) is distinct from 'object'
                    or jsonb_typeof(e.valeur -> 'compte_bancaire_id') is distinct from 'string'
                    or jsonb_typeof(e.valeur -> 'compte') is distinct from 'string'
                    or jsonb_typeof(e.valeur -> 'sens') is distinct from 'string'
                    or jsonb_typeof(e.valeur -> 'montant') is distinct from 'number'
                    or jsonb_typeof(e.valeur -> 'libelle') is distinct from 'string') then
    raise exception 'L''éclatement proposé est incomplet.' using errcode = '22023';
  end if;
  -- L'écriture attendue, recomposée ici une fois (ses refus partent d'ici), puis comparée en MULTIENSEMBLE à la proposée :
  -- autant de lignes, chacune présente à l'égalité exacte des centimes — un montant qui n'est pas au centime n'égale aucun
  -- nombre entier de centimes.
  select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) into v_attendues
    from public.ouverture_eclatee_attendue(p_dossier_id, p_annee) a;
  with attendues as (
    select a ->> 'compte_bancaire_id' as cb, a ->> 'compte' as compte, a ->> 'sens' as sens,
           (a ->> 'centimes')::numeric as centimes, a ->> 'libelle' as libelle
      from jsonb_array_elements(v_attendues) a
  ), recues as (
    select e.valeur ->> 'compte_bancaire_id' as cb, e.valeur ->> 'compte' as compte, e.valeur ->> 'sens' as sens,
           (e.valeur ->> 'montant')::numeric * 100 as centimes, e.valeur ->> 'libelle' as libelle
      from jsonb_array_elements(p_ecritures) e(valeur)
  )
  select (select count(*) from recues) = (select count(*) from attendues)
     and not exists (select cb, compte, sens, centimes, libelle from attendues
                     except all select cb, compte, sens, centimes, libelle from recues)
    into v_conforme;
  if not coalesce(v_conforme, false) then
    raise exception 'L''éclatement proposé n''est pas celui que les relevés du % commandent : le recomposer.',
      to_char(make_date(p_annee - 1, 12, 31), 'DD/MM/YYYY') using errcode = '22023';
  end if;

  -- Le déclencheur ne laisse écrire et retirer ces lignes qu'à cette fonction, pour ce dossier.
  perform set_config('jd.ouverture_eclatee', p_dossier_id::text, true);
  delete from public.ecritures_brouillon
   where dossier_id = p_dossier_id and date = make_date(p_annee, 1, 1) and ouverture_compte_bancaire_id is not null;
  insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, ouverture_compte_bancaire_id)
  select p_dossier_id, make_date(p_annee, 1, 1), a ->> 'compte', a ->> 'libelle', round((a ->> 'centimes')::numeric / 100, 2),
         a ->> 'sens', 'proposee', (a ->> 'compte_bancaire_id')::uuid
    from jsonb_array_elements(v_attendues) a;
  get diagnostics v_nb = row_count;
  perform set_config('jd.ouverture_eclatee', '', true);
  return v_nb;
end
$$;

-- ══ 2. La garde de fin ══════════
do $fin$
begin
  if not exists (select 1 from pg_proc p
                  where p.oid = 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)'::regprocedure
                    and p.prosecdef and p.proconfig @> array['search_path=public']
                    and md5(replace(p.prosrc, chr(13), '')) = 'f839c9f55d87459b4ff6ee07ed4546e1')
     or not has_function_privilege('authenticated', 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)', 'execute')
     or has_function_privilege('anon', 'public.ecrire_ouverture_eclatee(uuid, integer, jsonb)', 'execute') then
    raise exception 'Garde de fin : ecrire_ouverture_eclatee n''est pas celle que la migration pose.';
  end if;
end
$fin$;
