-- UN PAIEMENT DE L'ASSURANCE MALADIE DÉJÀ EN BASE AUX MÊMES CHIFFRES NE RETIENT PLUS UN IMPORT DANS UN EXERCICE VALIDÉ
-- (NOEAM-Q1 (A), sur la recommandation, en autonomie : le cabinet l'a demandé le 30/11/2026) — PRÉPARÉE le 30/11/2026, PAS
-- APPLIQUÉE ; l'accord du cabinet sur la fiche « NOEAM-migration » reste exigé. À COLLER : le corps de
-- `remplacer_journees_assurance_maladie` porte un `delete` (le retrait des paiements remplacés, inchangé), que l'outil
-- d'application retient ; le cabinet colle ce texte dans l'éditeur SQL, dans une transaction, avec sa ligne d'historique, sous
-- la version de son nom de fichier (CLAUDE.md). Après `periode_des_imports_assurance_maladie` (NOE4R-Q1, 262) et
-- `remplacement_des_journees_assurance_maladie` (NOE4R-Q2, 266), en production, dont elle remplace les deux fonctions, et elles
-- seules. Le récit : HISTORIQUE.md, « 30/11/2026 — NOEAM-Q1 : L'IDENTIQUE D'UNE ANNÉE VALIDÉE PASSÉ (PRÉPARÉE, PAS APPLIQUÉE) » ;
-- les essais : supabase/essais/periodeDesImportsAssuranceMaladie.sql (11 à 21) et remplacementDesJourneesAssuranceMaladie.sql
-- (35 à 42) ; le retour : supabase/preparees/retour/20261130160100_retour_paiements_identiques_dans_un_exercice_valide.sql ;
-- le test qui confronte ce texte au corps en production : src/lib/paiementsIdentiquesDansUnExerciceValide.test.ts.
--
-- LE DÉFAUT, CONSTATÉ SUR UNE RÉPLIQUE À 272. Les deux fonctions jugent l'exercice validé sur TOUS les paiements du fichier,
-- avant de savoir lesquels elles écriront : le 30/12/2025 importé, 2025 validé, un nouvel export qui porte ce même 30/12/2025
-- aux mêmes chiffres et le 05/01/2026 neuf se refuse en bloc (« Un paiement de l'import tombe dans un exercice que le cabinet
-- a validé : il ne s'importe plus. ») ; le 05/01/2026 seul s'importe. Après la validation d'une année, tout export du
-- praticien qui déborde sur elle se refuserait, alors que la base passerait le paiement identique (elle ne l'insère ni ne le
-- remplace) et que l'écran le dit « passé » avant le clic (`confirmationDeLImport`, sur `paiementsInseres`).
--
-- LA RÈGLE (A). L'exercice validé ne se juge que sur les paiements que la base ne passe pas : ceux qu'aucun paiement en base
-- ne porte sous leur clé (la journée, le régime, la caisse, la part, l'organisme complémentaire) AUX MÊMES CHIFFRES (le net,
-- les régularisations, le nombre de factures) — ceux que l'import insérerait, ceux que le remplacement remplacerait ou ferait
-- entrer, et, à l'import seul, ceux qui diffèrent (que le conflit refuserait de toute façon). Un paiement identique déjà en
-- base est passé, quelle que soit son année : il n'écrit, ne modifie ni ne retire rien dans l'exercice validé. Un paiement
-- d'une année validée qui diffère de la base, ou qui n'y est pas, refuse le fichier comme hier, sous les mêmes mots, au même
-- rang (22023). Les sources : l'intangibilité des enregistrements validés et la clôture (PCG, art. 1031-3 et 1031-4 en 2026,
-- les 921-3 et 921-4 que cite encore le BOFiP ; BOI-BIC-DECLA-30-10-20-40, § 110 à 140), que NOE3 étend aux paiements de
-- l'assurance maladie par l'année de leur journée comptable ; ils ne comptent dans aucun moteur.
--
-- CE QU'ELLE CHANGE, ET SEULEMENT CELA : dans `importer_paiements_assurance_maladie`, le filtre du refus de l'exercice validé
-- (un `not exists` sur un paiement identique) et le commentaire qui le précède ; dans `remplacer_journees_assurance_maladie`,
-- le même filtre à son étape 3, mot pour mot, et son commentaire ; les commentaires des deux fonctions. Même signature, mêmes
-- droits, même sécurité, même chemin (`create or replace` les garde ; la garde de fin les relit) ; les autres refus dans le
-- même ordre, sous les mêmes mots ; la période sur les seuls paiements insérés (NOE4R-Q1), les rejets du fichier, la trace des
-- remplacements (NOE4R-Q2), le retrait d'un import (son refus dans un exercice validé) inchangés ; ni table, ni colonne, ni
-- policy, ni donnée. Une conséquence, dite : un fichier dont CHAQUE paiement est déjà en base aux mêmes chiffres, une année
-- validée comprise, se refuse désormais par « rien de neuf » à l'import, par « rien à remplacer » au remplacement — ce que
-- l'écran disait déjà avant le clic (`refusAvantLEnvoi`, `refusDuRemplacementAvantLEnvoi`) —, et non plus par l'exercice validé.
--
-- L'ÉCRAN NE CHANGE PAS, AUCUN DRAPEAU : le module ne redit pas ce refus avant le clic (le client ne lit pas les exercices
-- validés, `ANNEES_ILLISIBLES` ; la base seule en juge, sous ses mots), et ce qu'il dit — les paiements « passés » de la
-- confirmation — devient vrai dans une année validée aussi. Les essais suivent la règle que la base porte, au marqueur
-- `NOEAM-Q1` du corps de chaque fonction : sans la migration, le refus en bloc ; avec elle, l'identique passé.
--
-- ÉCARTÉES : (B), garder le refus en bloc et le dire avant le clic (le client ne lit pas les exercices validés : l'écran
-- devinerait, ou se tairait pour lui) ; (C), ne rien changer (le praticien n'exporterait qu'à partir du 1er janvier, et tout
-- export qui recouvre deux années resterait refusé) ; juger l'exercice validé APRÈS le conflit (un paiement d'une année validée
-- aux chiffres différents se dirait « retirer d'abord l'import qui le porte », un retrait que l'exercice validé refuse : le mot
-- d'hier, au même rang, reste le juste).
--
-- L'ORDRE. Aucune autre préparée ne remplace ces deux fonctions ni n'en vérifie le corps (conception 60) : elle s'applique seule
-- sur la production du jour, dans n'importe quel ordre avec les autres préparées du tableau. Les retours de NOE4R-Q2 et de NOE4R-Q1 en
-- exigent les corps d'aujourd'hui : le sien se joue avant eux.
--
-- VERSION : celle de son nom de fichier (à coller, la ligne d'historique la porte) ; le fichier entre dans `supabase/schema/`
-- le jour de son collage, texte inchangé. Ni barre oblique inverse, ni retour chariot.

-- ══ 0. La garde de tête ══════════
-- Elle refuse une seconde application, et un corps qui ne serait plus celui de la production d'aujourd'hui — à l'empreinte de
-- son corps, les retours chariot d'un collage écartés (REPET-Q2 : un autre remplaçant collé avant elle la ferait refuser, au
-- lieu d'écraser son travail).
do $garde$
declare
  v_attendue record;
  v_nombre integer;
  v_empreinte text;
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.importer_paiements_assurance_maladie(uuid,jsonb)')) = 'd47f7690f455a0a504f1a1c1d8fc84d0'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.remplacer_journees_assurance_maladie(uuid,jsonb,uuid[])')) = 'b6a2f01c24c18c8a6ac70ffd262a8b2b' then
    raise exception 'La migration paiements_identiques_dans_un_exercice_valide est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  for v_attendue in select * from (values
      ('importer_paiements_assurance_maladie', 'public.importer_paiements_assurance_maladie(uuid,jsonb)', 'a7ebd230d249095bf4d247e0a6468f2f'),
      ('remplacer_journees_assurance_maladie', 'public.remplacer_journees_assurance_maladie(uuid,jsonb,uuid[])', 'cb3ec9804830793cd321070f213e3617')
    ) as t(nom, signature, empreinte) loop
    select count(*) into v_nombre from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v_attendue.nom;
    select md5(replace(p.prosrc, chr(13), '')) into v_empreinte from pg_proc p where p.oid = to_regprocedure(v_attendue.signature);
    if v_nombre <> 1 or v_empreinte is distinct from v_attendue.empreinte then
      raise exception 'La fonction % n''est plus celle que cette migration remplace (empreinte attendue %…) : la refaire sur le corps en production.',
        v_attendue.signature, left(v_attendue.empreinte, 8);
    end if;
  end loop;
end
$garde$;

-- ══ 1. Importer (NOE3, NOE4R-Q1), l'exercice validé jugé sur les seuls paiements que la base ne passe pas (NOEAM-Q1) ══════════
-- Le corps de production (262), à l'octet, hors du filtre de ce seul refus et du commentaire qui le précède.
create or replace function public.importer_paiements_assurance_maladie(p_dossier_id uuid, p_import jsonb)
  returns public.imports_assurance_maladie
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_refus text;
  v_conflit date;
  v_nouveaux integer;
  v_import public.imports_assurance_maladie;
begin
  if p_dossier_id is null
     or not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'banque')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('paiements_assurance_maladie:' || p_dossier_id::text, 0));
  v_refus := public.refus_de_l_import_assurance_maladie(p_import, v_jour);
  if v_refus is not null then
    raise exception '%', v_refus using errcode = '22023';
  end if;

  -- L'exercice validé (NOEAM-Q1) : jugé sur les seuls paiements que la base ne passe pas, ceux qu'aucun paiement en base ne
  -- porte sous leur clé AUX MÊMES CHIFFRES. Un paiement identique déjà en base est passé, quelle que soit son année : il
  -- n'écrit rien dans l'exercice validé. Un paiement d'une année validée qui diffère de la base, ou qui n'y est pas, refuse
  -- l'import comme hier, sous les mêmes mots, avant le conflit.
  if exists (select 1 from jsonb_array_elements(p_import -> 'paiements') e
              join public.exercices_valides x
                on x.dossier_id = p_dossier_id
               and x.annee = extract(year from (e ->> 'date_journee_comptable')::date)::integer
             where not exists (
                select 1 from public.paiements_assurance_maladie p
                 where p.dossier_id = p_dossier_id
                   and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
                   and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
                   and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
                   and p.part = e ->> 'part'
                   and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint
                   and p.montant_centimes = (e ->> 'montant_centimes')::numeric::bigint
                   and p.regularisations_centimes = (e ->> 'regularisations_centimes')::numeric::bigint
                   and p.nombre_de_factures = (e ->> 'nombre_de_factures')::numeric::integer)) then
    raise exception 'Un paiement de l''import tombe dans un exercice que le cabinet a validé : il ne s''importe plus.'
      using errcode = '22023';
  end if;

  select min((e ->> 'date_journee_comptable')::date) into v_conflit
    from jsonb_array_elements(p_import -> 'paiements') e
    join public.paiements_assurance_maladie p
      on p.dossier_id = p_dossier_id
     and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
     and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
     and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
     and p.part = e ->> 'part'
     and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint
   where p.montant_centimes <> (e ->> 'montant_centimes')::numeric::bigint
      or p.regularisations_centimes <> (e ->> 'regularisations_centimes')::numeric::bigint
      or p.nombre_de_factures <> (e ->> 'nombre_de_factures')::numeric::integer;
  if v_conflit is not null then
    raise exception 'Un paiement de l''import est déjà en base avec d''autres chiffres (la journée comptable du %) : retirer d''abord l''import qui le porte.',
      to_char(v_conflit, 'DD/MM/YYYY') using errcode = '22023';
  end if;

  select count(*) into v_nouveaux
    from jsonb_array_elements(p_import -> 'paiements') e
   where not exists (
      select 1 from public.paiements_assurance_maladie p
       where p.dossier_id = p_dossier_id
         and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
         and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
         and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
         and p.part = e ->> 'part'
         and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint);
  if v_nouveaux = 0 then
    raise exception 'Ces paiements sont déjà tous importés : rien de neuf.' using errcode = '22023';
  end if;

  -- La période (NOE4R-Q1) : la plus ancienne et la plus récente journée des seuls paiements que l'import insère — ceux qu'aucun
  -- paiement en base ne porte encore sous leur clé, lus AVANT leur insertion ; le refus qui précède en garantit au moins un.
  -- Les rejets sont ceux du fichier.
  v_import.id := gen_random_uuid();
  perform set_config('jd.paiements_assurance_maladie', v_import.id::text, true);
  insert into public.imports_assurance_maladie (id, dossier_id, periode_du, periode_au, nombre_de_rejets, montant_rejete_centimes, importe_par)
  select v_import.id, p_dossier_id, min((e ->> 'date_journee_comptable')::date), max((e ->> 'date_journee_comptable')::date),
         (p_import #>> '{rejets,nombre}')::numeric::integer, (p_import #>> '{rejets,montant_centimes}')::numeric::bigint, auth.uid()
    from jsonb_array_elements(p_import -> 'paiements') e
   where not exists (
      select 1 from public.paiements_assurance_maladie p
       where p.dossier_id = p_dossier_id
         and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
         and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
         and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
         and p.part = e ->> 'part'
         and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint)
  returning * into v_import;

  insert into public.paiements_assurance_maladie (dossier_id, import_id, date_journee_comptable, regime, caisse,
                                                  organisme_complementaire, part, montant_centimes, regularisations_centimes,
                                                  nombre_de_factures)
  select p_dossier_id, v_import.id, (e ->> 'date_journee_comptable')::date, (e ->> 'regime')::numeric::smallint, (e ->> 'caisse')::numeric::smallint,
         (e ->> 'organisme_complementaire')::numeric::bigint, e ->> 'part', (e ->> 'montant_centimes')::numeric::bigint,
         (e ->> 'regularisations_centimes')::numeric::bigint, (e ->> 'nombre_de_factures')::numeric::integer
    from jsonb_array_elements(p_import -> 'paiements') e
   where not exists (
      select 1 from public.paiements_assurance_maladie p
       where p.dossier_id = p_dossier_id
         and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
         and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
         and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
         and p.part = e ->> 'part'
         and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint);
  perform set_config('jd.paiements_assurance_maladie', '', true);
  return v_import;
end;
$$;

comment on function public.importer_paiements_assurance_maladie(uuid, jsonb) is
  'Importe les paiements de l''assurance maladie d''un dossier (NOE3), tout ou rien : des agrégats sans patient (version 1), le jour de Paris ; un paiement déjà en base aux mêmes chiffres est passé, quelle que soit son année, à d''autres chiffres l''import se refuse, et un import qui n''insère rien aussi ; un paiement d''un exercice validé que la base ne passe pas (absent, ou à d''autres chiffres) refuse l''import (NOEAM-Q1). La période de l''import est celle des seuls paiements qu''il insère, ses rejets ceux du fichier (NOE4R-Q1). Au cabinet du dossier ou à un accès « Banque » de ce dossier (42501) ; rend l''import écrit.';

-- ══ 2. Remplacer (NOE4R-Q2), l'étape 3 sous le même filtre (NOEAM-Q1) ══════════
-- Le corps de production (266), à l'octet, hors du filtre de l'étape 3 et de son commentaire. Le retrait des paiements
-- remplacés (son `delete`, que l'outil retient) est celui d'hier.
create or replace function public.remplacer_journees_assurance_maladie(p_dossier_id uuid, p_import jsonb, p_paiements_lus uuid[])
  returns public.imports_assurance_maladie
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  c_forme constant text := 'Le remplacement est mal formé : les paiements en base des journées à remplacer, chacun une fois, de 1 à 5 000.';
  c_rien constant text := 'Aucune journée de l''import ne porte d''autres chiffres que la base : rien à remplacer.';
  c_change constant text := 'Les journées à remplacer ont changé depuis leur lecture : rien n''est remplacé.';
  c_trace constant text := 'Un paiement remplacé ne se retrouve pas dans l''import qui le remplace : rien n''est remplacé.';
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_refus text;
  v_differents uuid[];
  v_journees date[];
  v_lus uuid[];
  v_associee date;
  v_anciens jsonb;
  v_imports uuid[];
  v_ancien uuid;
  v_traces integer;
  v_import public.imports_assurance_maladie;
begin
  if p_dossier_id is null
     or not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'banque')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('paiements_assurance_maladie:' || p_dossier_id::text, 0));

  -- 1. La forme de l'import, sous les mots de la base.
  v_refus := public.refus_de_l_import_assurance_maladie(p_import, v_jour);
  if v_refus is not null then
    raise exception '%', v_refus using errcode = '22023';
  end if;

  -- 2. La forme des paiements lus : une liste à une dimension, de 1 à 5 000 identifiants, sans vide, chacun une fois.
  if p_paiements_lus is null or array_ndims(p_paiements_lus) is distinct from 1 then
    raise exception '%', c_forme using errcode = '22023';
  end if;
  if cardinality(p_paiements_lus) not between 1 and 5000 or array_position(p_paiements_lus, null) is not null then
    raise exception '%', c_forme using errcode = '22023';
  end if;
  if (select count(distinct x) from unnest(p_paiements_lus) x) <> cardinality(p_paiements_lus) then
    raise exception '%', c_forme using errcode = '22023';
  end if;

  -- 3. Un exercice validé, sur les seuls paiements que le remplacement écrirait (NOEAM-Q1) — ceux qu'il remplacerait et ceux
  -- qui entreraient : un paiement identique déjà en base est passé, quelle que soit son année. Les mots de l'import.
  if exists (select 1 from jsonb_array_elements(p_import -> 'paiements') e
              join public.exercices_valides x
                on x.dossier_id = p_dossier_id
               and x.annee = extract(year from (e ->> 'date_journee_comptable')::date)::integer
             where not exists (
                select 1 from public.paiements_assurance_maladie p
                 where p.dossier_id = p_dossier_id
                   and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
                   and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
                   and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
                   and p.part = e ->> 'part'
                   and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint
                   and p.montant_centimes = (e ->> 'montant_centimes')::numeric::bigint
                   and p.regularisations_centimes = (e ->> 'regularisations_centimes')::numeric::bigint
                   and p.nombre_de_factures = (e ->> 'nombre_de_factures')::numeric::integer)) then
    raise exception 'Un paiement de l''import tombe dans un exercice que le cabinet a validé : il ne s''importe plus.'
      using errcode = '22023';
  end if;

  -- 4. Les paiements en base qu'un paiement du fichier porte sous la même clé avec d'autres chiffres, et leurs journées.
  select array_agg(p.id order by p.id), array_agg(distinct p.date_journee_comptable order by p.date_journee_comptable)
    into v_differents, v_journees
    from jsonb_array_elements(p_import -> 'paiements') e
    join public.paiements_assurance_maladie p
      on p.dossier_id = p_dossier_id
     and p.date_journee_comptable = (e ->> 'date_journee_comptable')::date
     and p.regime is not distinct from (e ->> 'regime')::numeric::smallint
     and p.caisse is not distinct from (e ->> 'caisse')::numeric::smallint
     and p.part = e ->> 'part'
     and p.organisme_complementaire is not distinct from (e ->> 'organisme_complementaire')::numeric::bigint
   where p.montant_centimes <> (e ->> 'montant_centimes')::numeric::bigint
      or p.regularisations_centimes <> (e ->> 'regularisations_centimes')::numeric::bigint
      or p.nombre_de_factures <> (e ->> 'nombre_de_factures')::numeric::integer;
  if v_differents is null then
    raise exception '%', c_rien using errcode = '22023';
  end if;

  -- 5. La version : TOUS les paiements en base de ces journées, tels que l'écran les a lus, ni plus ni moins.
  select array_agg(p.id order by p.id) into v_lus
    from public.paiements_assurance_maladie p
   where p.dossier_id = p_dossier_id and p.date_journee_comptable = any (v_journees);
  if v_lus is distinct from (select array_agg(x order by x) from unnest(p_paiements_lus) x) then
    raise exception '%', c_change using errcode = '22023';
  end if;

  -- 6. Une journée dont un paiement est associé à un crédit du relevé ne se remplace pas : la plus ancienne, nommée.
  select min(p.date_journee_comptable) into v_associee
    from public.paiements_assurance_maladie p
    join public.paiements_assurance_maladie_mouvements a on a.paiement_id = p.id
   where p.dossier_id = p_dossier_id and p.date_journee_comptable = any (v_journees);
  if v_associee is not null then
    raise exception 'La journée comptable du % porte un paiement associé à un crédit du relevé : elle ne se remplace pas tant que cette association n''est pas défaite.',
      to_char(v_associee, 'DD/MM/YYYY') using errcode = '22023';
  end if;

  -- 7. Les paiements qui diffèrent : relus pour la trace, puis retirés de l'import qui les avait apportés, import par import
  -- (la garde de NOE3 n'en laisse partir un que sous le réglage de son import).
  select jsonb_agg(jsonb_build_object('import_id', p.import_id, 'date_journee_comptable', p.date_journee_comptable,
           'regime', p.regime, 'caisse', p.caisse, 'organisme_complementaire', p.organisme_complementaire, 'part', p.part,
           'montant_centimes', p.montant_centimes, 'regularisations_centimes', p.regularisations_centimes,
           'nombre_de_factures', p.nombre_de_factures) order by p.id)
    into v_anciens
    from public.paiements_assurance_maladie p
   where p.id = any (v_differents);
  select array_agg(distinct p.import_id) into v_imports from public.paiements_assurance_maladie p where p.id = any (v_differents);
  foreach v_ancien in array v_imports loop
    perform set_config('jd.paiements_assurance_maladie', v_ancien::text, true);
    delete from public.paiements_assurance_maladie p where p.import_id = v_ancien and p.id = any (v_differents);
  end loop;
  perform set_config('jd.paiements_assurance_maladie', '', true);

  -- 8. L'import, par sa fonction : plus aucun paiement du fichier ne diffère de la base ; ceux qui remplacent, ceux qui entrent,
  -- sous la période de ses seuls paiements insérés (NOE4R-Q1) et les rejets du fichier ; ses refus, sous ses mots.
  select i.* into v_import from public.importer_paiements_assurance_maladie(p_dossier_id, p_import) i;

  -- 9. La trace : chaque paiement remplacé, ses chiffres d'avant, ceux du paiement de même clé que l'import vient d'écrire.
  perform set_config('jd.remplacements_assurance_maladie', p_dossier_id::text, true);
  insert into public.remplacements_assurance_maladie (dossier_id, import_id, ancien_import_id, date_journee_comptable, regime, caisse,
                                                      organisme_complementaire, part, ancien_montant_centimes,
                                                      ancien_regularisations_centimes, ancien_nombre_de_factures,
                                                      nouveau_montant_centimes, nouveau_regularisations_centimes,
                                                      nouveau_nombre_de_factures, remplace_par)
  select p_dossier_id, v_import.id, a.import_id, a.date_journee_comptable, a.regime, a.caisse, a.organisme_complementaire, a.part,
         a.montant_centimes, a.regularisations_centimes, a.nombre_de_factures,
         n.montant_centimes, n.regularisations_centimes, n.nombre_de_factures, auth.uid()
    from jsonb_to_recordset(v_anciens) as a(import_id uuid, date_journee_comptable date, regime smallint, caisse smallint,
                                            organisme_complementaire bigint, part text, montant_centimes bigint,
                                            regularisations_centimes bigint, nombre_de_factures integer)
    join public.paiements_assurance_maladie n
      on n.import_id = v_import.id
     and n.date_journee_comptable = a.date_journee_comptable
     and n.regime is not distinct from a.regime
     and n.caisse is not distinct from a.caisse
     and n.part = a.part
     and n.organisme_complementaire is not distinct from a.organisme_complementaire;
  get diagnostics v_traces = row_count;
  perform set_config('jd.remplacements_assurance_maladie', '', true);
  if v_traces <> cardinality(v_differents) then
    raise exception '%', c_trace;
  end if;
  return v_import;
end;
$$;

comment on function public.remplacer_journees_assurance_maladie(uuid, jsonb, uuid[]) is
  'Remplace, d''un nouvel export, les paiements de l''assurance maladie qui en diffèrent dans les journées comptables qu''il porte (NOE4R-Q2), tout ou rien : la journée telle que l''export la porte (ce qui diffère est remplacé, ce qui est neuf entre, ce qui est égal est passé, ce qu''il ne porte pas reste), sur la version que l''écran a lue (tous les paiements en base de ces journées), jamais une journée dont un paiement est associé à un crédit du relevé ; un paiement qu''il remplacerait ou ferait entrer dans un exercice validé le refuse, un paiement égal y est passé (NOEAM-Q1) ; l''import se fait par importer_paiements_assurance_maladie, la trace par remplacements_assurance_maladie. Au cabinet du dossier ou à un accès « Banque » de ce dossier (42501) ; rend l''import écrit.';

-- ══ 3. La garde de fin ══════════
-- Les deux corps posés, à leur empreinte ; chacun aux droits du propriétaire, son chemin fixé, exécuté par authenticated, ni
-- par l'anonyme ni par PUBLIC ; son commentaire dit la règle.
do $fin$
declare
  v_attendue record;
begin
  for v_attendue in select * from (values
      ('public.importer_paiements_assurance_maladie(uuid,jsonb)', 'd47f7690f455a0a504f1a1c1d8fc84d0'),
      ('public.remplacer_journees_assurance_maladie(uuid,jsonb,uuid[])', 'b6a2f01c24c18c8a6ac70ffd262a8b2b')
    ) as t(signature, empreinte) loop
    if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(v_attendue.signature))
         is distinct from v_attendue.empreinte then
      raise exception 'Le corps de % n''est pas celui que la migration pose.', v_attendue.signature;
    end if;
    if (select count(*) from pg_proc p
         where p.oid = to_regprocedure(v_attendue.signature)
           and p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
           and not has_function_privilege('anon', p.oid, 'execute')
           and has_function_privilege('authenticated', p.oid, 'execute')
           and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
           and obj_description(p.oid, 'pg_proc') like '%NOEAM-Q1%') <> 1 then
      raise exception 'La fonction % n''a plus la sécurité, le chemin, les droits ou le commentaire que la migration suppose.', v_attendue.signature;
    end if;
  end loop;
end
$fin$;
