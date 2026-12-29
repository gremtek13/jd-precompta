-- ESSAI DES DEUX REFUS DE L'AVOIR D'UNE FACTURE REPRISE SANS SON NUMÉRO (PATIENTSQL-Q6 (A) ; la préparée n° 217
-- `refus_sans_numero_des_avoirs_de_reprise`, PAS APPLIQUÉE : supabase/preparees/20261229217000_refus_sans_numero_des_avoirs_de_reprise.sql ;
-- son retour : supabase/preparees/retour/).
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un dossier fictif basculé et deux factures reprises dont le numéro porte un nom, y fait jouer
-- le chef du cabinet sous la RLS, chaque avoir dans sa sous-transaction, et falsifie `enregistrer_facture` pour ses mutations ; sa
-- garde ESSAI_HORS_REPLIQUE le refuse là où le rôle `proprietaire` manque. Joué ENTIER, en une transaction qui s'annule (`begin` …
-- `rollback`), par psql sous le super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/refusSansNumeroDesAvoirsDeReprise.sql
-- Sans la migration (le corps d'`enregistrer_facture` ne porte pas son nom), une ligne dit que l'essai attend, et une autre que le
-- défaut se reproduit : le refus d'hier nomme la facture reprise par son numéro, que l'ancien logiciel a écrit. À rejouer après toute
-- migration qui touche `enregistrer_facture`, ou les colonnes `date_emission` et `montant_ttc` de `factures_emises`.
--
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `21700000-0000-4000-8000`), en trésorerie, redevable,
-- basculé ; sa date de reprise des factures, le premier jour du mois de Paris ; un import de deux factures reprises de l'ancien
-- logiciel, chaque numéro portant le jeton `JETON217` et un nom (R1 « JETON217 DUPONT Jean 1 », des services, 120 €, émise le
-- 01/02/2026 ; R2 « JETON217 MARTIN Paule 2 », biens et services, 360 €, le 05/02/2026). Les gestes : l'avoir de R2 (elle mêle les
-- deux natures), l'avoir de R1 daté de la veille de la reprise, puis daté du jour (le contrôle positif). Chaque refus attendu est
-- écrit EN TOUTES LETTRES, la date de la reprise exceptée (elle suit le mois où l'essai se joue), jamais recomposé comme la fonction
-- le compose : l'essai ne recopie pas la règle qu'il juge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne prouve
-- plus rien.
-- ÉTENDU LE 29/12/2026 (PATIENTSQL-Q7 (A), la préparée n° 218 `refus_sans_numero_au_plafond_d_un_avoir`, collée après elle) : la n° 218
-- reprend son corps et ne change que la valeur du refus du plafond, qu'aucun geste d'ici n'atteint ; en base — son nom dans le corps —,
-- l'empreinte du catalogue est la sienne. refusSansNumeroAuPlafondDUnAvoir.sql éprouve ce refus.

begin;

create temp table ra_verdict (rang serial, controle text, observe text, ok boolean);
create temp table ra_mutation (rang serial, mutation text, observe text, mord boolean);
-- Chaque refus rendu, pour le contrôle qui les relit tous : aucun numéro de facture reprise.
create temp table ra_rendu (rendu text);

-- Un geste du chef du cabinet (le rôle de l'API, sous la RLS), dans une sous-transaction annulée : la requête jugée ; rend « OK » ou
-- « <sqlstate> <message> », « la pose : … » si la session elle-même échoue.
create function pg_temp.joue(p_requete text) returns text language plpgsql as $$
declare
  v_issue text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      execute p_requete;
      v_issue := 'OK';
    exception when others then
      v_issue := sqlstate || ' ' || sqlerrm;
    end;
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := 'la pose : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  if v_issue <> 'OK' then
    insert into ra_rendu values (v_issue);
  end if;
  return v_issue;
end $$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into ra_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

-- Une mutation : `enregistrer_facture` falsifiée (un remplacement dans son texte, l'ancre exigée), puis le geste rejoué, dans une
-- sous-transaction annulée.
create function pg_temp.mute(p_avant text, p_apres text, p_requete text) returns text language plpgsql as $$
declare
  v_def text := pg_get_functiondef(to_regprocedure('public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)'));
  v_issue text;
begin
  begin
    if position(p_avant in v_def) = 0 then
      raise exception 'ANCRE_ABSENTE';
    end if;
    execute replace(v_def, p_avant, p_apres);
    v_issue := pg_temp.joue(p_requete);
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := 'la falsification : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  return v_issue;
end $$;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant text := '21700000-0000-4000-8000-0000000000d1';
  -- La date de reprise : le premier jour du mois de Paris (la bascule du dossier, posée à son insertion, maintenant, la précède) ;
  -- le jour de Paris, celui de l'avoir accepté.
  reprise constant date := date_trunc('month', now() at time zone 'Europe/Paris')::date;
  le_jour constant text := to_char(date_trunc('month', now() at time zone 'Europe/Paris')::date, 'DD/MM/YYYY');
  jour constant date := (now() at time zone 'Europe/Paris')::date;
  lot constant text := '[
    {"numero": "JETON217 DUPONT Jean 1", "type": "facture", "date_emission": "2026-02-01", "tiers_nom": "Client 217 A", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 100, "montant_tva": 20, "montant_ttc": 120,
     "lignes": [{"designation": "Prestation", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20}], "transmise_par": "pdf"},
    {"numero": "JETON217 MARTIN Paule 2", "type": "facture", "date_emission": "2026-02-05", "tiers_nom": "Client 217 B", "type_client": "non_assujetti",
     "nature_operation": "mixte", "option_debits": false, "montant_ht": 300, "montant_tva": 60, "montant_ttc": 360,
     "lignes": [{"designation": "Objet", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20, "nature": "biens"},
                {"designation": "Pose", "quantite": 1, "prix_unitaire_ht": 200, "taux_tva": 20, "nature": "services"}], "transmise_par": "inconnu"}]';
  -- Les gestes, aux identifiants de l'essai.
  r1 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '21700000-0000-4000-8000-0000000000d1' and f.numero = 'JETON217 DUPONT Jean 1')$q$;
  r2 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '21700000-0000-4000-8000-0000000000d1' and f.numero = 'JETON217 MARTIN Paule 2')$q$;
  avoir_de constant text := $q$select x.numero from enregistrer_facture(%L, null, jsonb_build_object('type', 'avoir', 'facture_origine_id', %s, 'date_emission', %L, 'montant_ht', -100, 'montant_tva', -20, 'montant_ttc', -120), '[{"designation": "Retour", "quantite": -1, "prix_unitaire_ht": 100, "taux_tva": 20}]'::jsonb, true) x$q$;
  avoir_sur_r2 constant text := format(avoir_de, d, r2, jour);
  avoir_sur_r1_la_veille constant text := format(avoir_de, d, r1, reprise - 1);
  avoir_sur_r1 constant text := format(avoir_de, d, r1, jour);
  marquees integer := (select count(*) from pg_proc p where p.oid = to_regprocedure('public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)')
    and position('refus_sans_numero_des_avoirs_de_reprise' in p.prosrc) > 0);
  -- La n° 218, qui reprend son corps, en base : elle se reconnaît à son nom.
  plafond_sans_numero constant boolean := exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)')
    and position('refus_sans_numero_au_plafond_d_un_avoir' in p.prosrc) > 0);
  b1 text; b2 text; issue text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai crée un dossier, importe des factures reprises et falsifie enregistrer_facture ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;

  -- ══ Le jeu ══
  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, ventes_par_les_factures, statut_tva, siret,
                        adresse, forme_juridique, denomination_imprimee)
    values (d::uuid, 'ESSAI REFUS SANS NUMERO DES AVOIRS DE REPRISE', cabinet, 'tresorerie', '455000', true, 'redevable', '12345678200010',
            'ESSAI 217 ADRESSE', '5710', 'ESSAI 217 SOCIÉTÉ');
  -- Sous la session du chef (le super-administrateur) : la reprise et son lot.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
  perform fixer_reprise_des_factures(d::uuid, reprise);
  perform importer_factures(d::uuid, '{"format": "csv"}'::jsonb, lot::jsonb);
  reset role;
  perform set_config('request.jwt.claims', '', true);

  if marquees = 0 then
    perform pg_temp.verdict('0. EN ATTENTE de la préparée n° 217 refus_sans_numero_des_avoirs_de_reprise (PATIENTSQL-Q6)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    issue := pg_temp.joue(avoir_sur_r2);
    perform pg_temp.verdict('0b. sans elle, le défaut se reproduit : le refus d''hier nomme la facture reprise par son numéro', issue,
      issue = '22023 La facture JETON217 MARTIN Paule 2 est reprise de l''ancien logiciel et mêle biens et services : son avoir ne se fait pas encore dans l''application, qui ne sait pas répartir entre les deux ce qu''il crédite.');
    return;
  end if;

  -- ══ RA-A. Le catalogue ══
  perform pg_temp.verdict('RA-A1. la fonction contourne la RLS, son chemin fixé, à l''empreinte de la n° 217 (de la n° 218 qui la reprend, en base), aux droits d''hier (authenticated l''exécute, anon non)',
    (select p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
            || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text
       from pg_proc p where p.oid = to_regprocedure('public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)')),
    (select p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
            || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text
       from pg_proc p where p.oid = to_regprocedure('public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)'))
    = case when plafond_sans_numero then 'enregistrer_facture:true:search_path=public:87c73055223cdfc1c9746e7262b2cd32:true:false'
           else 'enregistrer_facture:true:search_path=public:fb9190b91b6c8f798b161d30644aa464:true:false' end);
  perform pg_temp.verdict('RA-A2. les numéros que l''ancien logiciel a donnés, gardés tels quels par l''import (le défaut qu''elle corrige)',
    (select string_agg(f.numero, ' | ' order by f.date_emission) from factures_emises f where f.dossier_id = d::uuid and f.statut = 'importee'),
    (select string_agg(f.numero, ' | ' order by f.date_emission) from factures_emises f where f.dossier_id = d::uuid and f.statut = 'importee')
      = 'JETON217 DUPONT Jean 1 | JETON217 MARTIN Paule 2');

  -- ══ RA-B. L'avoir d'une facture reprise ══
  b1 := pg_temp.joue(avoir_sur_r2);
  perform pg_temp.verdict('RA-B1. l''avoir d''une facture reprise qui mêle biens et services : R2 par sa date d''émission et son montant TTC', b1,
    b1 = '22023 La facture du 05/02/2026 (360,00 €) est reprise de l''ancien logiciel et mêle biens et services : son avoir ne se fait pas encore dans l''application, qui ne sait pas répartir entre les deux ce qu''il crédite.');
  b2 := pg_temp.joue(avoir_sur_r1_la_veille);
  perform pg_temp.verdict('RA-B2. un avoir daté de la veille de la reprise : R1 par sa date et son montant, la reprise par sa date', b2,
    b2 = '22023 La facture du 01/02/2026 (120,00 €) est reprise de l''ancien logiciel : son avoir se date du jour de la reprise des factures, le '
      || le_jour || ', ou d''après — ce qui précède, l''ancien logiciel l''a émis.');
  issue := pg_temp.joue(avoir_sur_r1);
  perform pg_temp.verdict('RA-B3. le contrôle positif : l''avoir de R1 daté du jour s''émet, dans la série des avoirs du mandataire', issue, issue = 'OK');

  -- ══ RA-C. Aucun refus rendu ne porte le numéro d'une facture reprise ══
  perform pg_temp.verdict('RA-C1. ni « JETON217 », ni « DUPONT », ni « MARTIN » dans les deux refus rendus',
    (select count(*) || ' refus rendus, ' || count(*) filter (where r.rendu ~ '(JETON217|DUPONT|MARTIN|Jean|Paule)') || ' qui en portent' from ra_rendu r),
    (select count(*) = 2 and count(*) filter (where r.rendu ~ '^22023 ') = 2
            and count(*) filter (where r.rendu ~ '(JETON217|DUPONT|MARTIN|Jean|Paule)') = 0 from ra_rendu r));

  -- ══ Les mutations ══
  issue := pg_temp.mute($a$'du ' || to_char(v_origine.date_emission, 'DD/MM/YYYY')$a$, 'v_origine.numero', avoir_sur_r2);
  insert into ra_mutation (mutation, observe, mord) values ('M1 — le numéro de nouveau à la place de la date (RA-B1)',
    issue, issue is distinct from b1 and issue = '22023 La facture JETON217 MARTIN Paule 2 (360,00 €) est reprise de l''ancien logiciel et mêle biens et services : son avoir ne se fait pas encore dans l''application, qui ne sait pas répartir entre les deux ce qu''il crédite.');
  issue := pg_temp.mute('abs(v_origine.montant_ttc)', 'abs(v_origine.montant_ht)', avoir_sur_r1_la_veille);
  insert into ra_mutation (mutation, observe, mord) values ('M2 — le montant hors taxe au lieu du TTC (RA-B2)',
    issue, issue is distinct from b2 and issue like '22023 La facture du 01/02/2026 (100,00 €) est reprise de l''ancien logiciel : son avoir se date %');
  issue := pg_temp.mute($a$replace(to_char(abs(v_origine.montant_ttc), 'FM999999999990.00'), '.', ',')$a$,
    $a$to_char(abs(v_origine.montant_ttc), 'FM999999999990.00')$a$, avoir_sur_r2);
  insert into ra_mutation (mutation, observe, mord) values ('M3 — le point décimal au lieu de la virgule (RA-B1)',
    issue, issue is distinct from b1 and issue like '22023 La facture du 05/02/2026 (360.00 €) est reprise de l''ancien logiciel et mêle %');
  issue := pg_temp.mute($a$'du ' || to_char(v_origine.date_emission$a$, $a$'du ' || to_char(v_origine.date_echeance$a$, avoir_sur_r1_la_veille);
  insert into ra_mutation (mutation, observe, mord) values ('M4 — l''échéance au lieu de la date d''émission (RA-B2 ; la reprise n''en a pas, le nom devient nul)',
    issue, issue is distinct from b2 and issue like '22023 La facture <NULL> est reprise de l''ancien logiciel : son avoir se date %');
  issue := pg_temp.mute('coalesce(v_origine.montant_ttc, 0) = 0', 'coalesce(v_origine.montant_ttc, 0) <> 0', avoir_sur_r2);
  insert into ra_mutation (mutation, observe, mord) values ('M5 — le montant tu quand il n''est pas zéro (RA-B1)',
    issue, issue is distinct from b1 and issue like '22023 La facture du 05/02/2026 est reprise de l''ancien logiciel et mêle %');
  issue := pg_temp.mute($a$case when v_origine.montant_ttc < 0 then '−' else '' end$a$, $a$case when v_origine.montant_ttc > 0 then '−' else '' end$a$,
    avoir_sur_r1_la_veille);
  insert into ra_mutation (mutation, observe, mord) values ('M6 — le signe d''un montant positif (RA-B2 : le moins ne se dit que d''un montant négatif)',
    issue, issue is distinct from b2 and issue like '22023 La facture du 01/02/2026 (−120,00 €) est reprise %');
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from ra_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from ra_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from ra_verdict) || ' en faute / ' || (select count(*) from ra_verdict) || ' ; '
  || (select count(*) filter (where mord) from ra_mutation) || ' mutations sur ' || (select count(*) from ra_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
