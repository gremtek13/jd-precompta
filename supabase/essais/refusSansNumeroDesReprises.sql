-- ESSAI DES REFUS DES FACTURES REPRISES SANS LEUR NUMÉRO (PATIENTSQL-Q5 (A) ; la n° 216
-- `refus_sans_numero_des_reprises`, en production depuis le 29/12/2026, 351, collée : supabase/schema/20261228216000_refus_sans_numero_des_reprises.sql ; son
-- retour : supabase/preparees/retour/).
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un dossier fictif basculé, ses pièces, ses mouvements, des factures reprises dont le
-- numéro porte un nom, l'accès « Ventes » du client d'essai, y fait jouer le chef du cabinet sous la RLS (et le client, pour la
-- facture qui continue une série), chaque geste dans sa sous-transaction — la suppression d'une facture reprise et le retrait d'un
-- import compris —, et falsifie les quatre fonctions pour ses mutations ; sa garde ESSAI_HORS_REPLIQUE le refuse là où le rôle `proprietaire` manque. Joué ENTIER, en une
-- transaction qui s'annule (`begin` … `rollback`), par psql sous le super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/refusSansNumeroDesReprises.sql
-- Sans la migration (aucun des quatre corps ne porte son nom), une ligne dit que l'essai attend, et une autre que le défaut se
-- reproduit : le refus d'hier nomme la facture reprise par son numéro, que l'ancien logiciel a écrit. À rejouer après toute
-- migration qui touche `garder_factures_reprises`, `garder_lignes_des_factures_reprises`, `retirer_import`,
-- `enregistrer_encaissement`, ou les colonnes `date_emission` et `montant_ttc` de `factures_emises`.
--
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `21600000-0000-4000-8000`), en trésorerie, redevable,
-- basculé, dont l'accès du client d'essai porte « Ventes » ; sa date de reprise des factures, le premier jour du mois de Paris ; un
-- import de quatre factures reprises de l'ancien
-- logiciel, chaque numéro portant le jeton `JETON216` et, pour deux, un nom (R1 « JETON216 DUPONT Jean 1 », des services, 120 €,
-- émise le 01/02/2026 ; R2 « JETON216 MARTIN Paule 2 », un bien, 600 €, le 03/02/2026 ; R3 « JETON216 3 », biens et services,
-- 360 €, le 05/02/2026 ; R4 « JETON216 4 », des services à deux taux, 230 €, le 07/02/2026) ; une pièce de vente PR (230 €), payée
-- avant la reprise par un mouvement rapproché de 30 €. Les gestes posent au besoin un second import (un avoir repris « JETON216
-- AVOIR 5 » qui crédite R1 de 60 €, le 20/02/2026), un troisième (« F2026-0042 », 60 €, le 10/02/2026, la forme d'une série de
-- l'application : il ferme au chef la porte de la restauration des factures du dossier) et la facture de l'application qui
-- continue sa série (F2026-0043, la suite reprise confirmée par le chef, validée par le client « Ventes » dans la sienne), un
-- encaissement, un avoir de l'application. Chaque refus attendu est écrit EN TOUTES LETTRES, la date de la reprise et l'année
-- du numéro de l'avoir de l'application exceptées (elles suivent le mois où l'essai se joue), jamais recomposé comme la fonction
-- le compose : l'essai ne recopie pas la règle qu'il juge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne prouve
-- plus rien.

begin;

create temp table rn_verdict (rang serial, controle text, observe text, ok boolean);
create temp table rn_mutation (rang serial, mutation text, observe text, mord boolean);
-- Chaque refus rendu, pour le contrôle qui les relit tous : aucun numéro de facture reprise.
create temp table rn_rendu (rendu text);

-- Un geste du chef du cabinet (le rôle de l'API, sous la RLS), dans une sous-transaction annulée : ce qu'il pose d'abord, puis la
-- requête jugée ; rend « OK » ou « <sqlstate> <message> », « la pose : … » si la pose elle-même échoue.
create function pg_temp.joue(p_pose text, p_requete text) returns text language plpgsql as $$
declare
  v_issue text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated')::text, true);
    set local role authenticated;
    if p_pose is not null then
      execute p_pose;
    end if;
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
    insert into rn_rendu values (v_issue);
  end if;
  return v_issue;
end $$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into rn_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

-- Une mutation : une des quatre fonctions falsifiée (un remplacement dans son texte, l'ancre exigée), puis le geste rejoué, dans
-- une sous-transaction annulée.
create function pg_temp.mute(p_fonction text, p_avant text, p_apres text, p_pose text, p_requete text) returns text language plpgsql as $$
declare
  v_def text := pg_get_functiondef(to_regprocedure(p_fonction));
  v_issue text;
begin
  begin
    if position(p_avant in v_def) = 0 then
      raise exception 'ANCRE_ABSENTE';
    end if;
    execute replace(v_def, p_avant, p_apres);
    v_issue := pg_temp.joue(p_pose, p_requete);
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := 'la falsification : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  return v_issue;
end $$;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant text := '21600000-0000-4000-8000-0000000000d1';
  -- La date de reprise : le premier jour du mois de Paris, comme refusSansNumeroDeReprise.sql (la bascule du dossier, posée à son
  -- insertion, maintenant, la précède) ; le jour de Paris, celui de l'avoir de l'application, et l'année de son numéro.
  reprise constant date := date_trunc('month', now() at time zone 'Europe/Paris')::date;
  le_jour constant text := to_char(date_trunc('month', now() at time zone 'Europe/Paris')::date, 'DD/MM/YYYY');
  jour constant date := (now() at time zone 'Europe/Paris')::date;
  l_avoir constant text := 'MA' || extract(year from (now() at time zone 'Europe/Paris'))::integer || '-0001';
  lot constant text := '[
    {"numero": "JETON216 DUPONT Jean 1", "type": "facture", "date_emission": "2026-02-01", "tiers_nom": "Client 216 A", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 100, "montant_tva": 20, "montant_ttc": 120,
     "lignes": [{"designation": "Prestation", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20}], "transmise_par": "pdf"},
    {"numero": "JETON216 MARTIN Paule 2", "type": "facture", "date_emission": "2026-02-03", "tiers_nom": "Client 216 B", "type_client": "non_assujetti",
     "nature_operation": "biens", "option_debits": false, "montant_ht": 500, "montant_tva": 100, "montant_ttc": 600,
     "lignes": [{"designation": "Fournitures", "quantite": 5, "prix_unitaire_ht": 100, "taux_tva": 20}], "transmise_par": "papier"},
    {"numero": "JETON216 3", "type": "facture", "date_emission": "2026-02-05", "tiers_nom": "Client 216 C", "type_client": "non_assujetti",
     "nature_operation": "mixte", "option_debits": false, "montant_ht": 300, "montant_tva": 60, "montant_ttc": 360,
     "lignes": [{"designation": "Objet", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20, "nature": "biens"},
                {"designation": "Pose", "quantite": 1, "prix_unitaire_ht": 200, "taux_tva": 20, "nature": "services"}], "transmise_par": "inconnu"},
    {"numero": "JETON216 4", "type": "facture", "date_emission": "2026-02-07", "tiers_nom": "Client 216 D", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 200, "montant_tva": 30, "montant_ttc": 230,
     "encaisse_avant_reprise": 0, "encaisse_par_taux": [{"taux": 20, "encaisse": 0}, {"taux": 10, "encaisse": 0}],
     "lignes": [{"designation": "Prestation A", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20},
                {"designation": "Prestation B", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 10}], "transmise_par": "pdf"}]';
  -- Un second import : l'avoir repris qui crédite R1.
  lot_avoir constant text := '[
    {"numero": "JETON216 AVOIR 5", "type": "avoir", "origine_numero": "JETON216 DUPONT Jean 1", "date_emission": "2026-02-20", "tiers_nom": "Client 216 A",
     "type_client": "non_assujetti", "nature_operation": "services", "option_debits": false,
     "montant_ht": -50, "montant_tva": -10, "montant_ttc": -60,
     "lignes": [{"designation": "Geste commercial", "quantite": -1, "prix_unitaire_ht": 50, "taux_tva": 20}], "transmise_par": "papier"}]';
  -- Un troisième : une facture de la forme d'une série de l'application, que celle-ci continuera.
  lot_serie constant text := '[
    {"numero": "F2026-0042", "type": "facture", "date_emission": "2026-02-10", "tiers_nom": "Client 216 E", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 50, "montant_tva": 10, "montant_ttc": 60,
     "lignes": [{"designation": "Séance", "quantite": 1, "prix_unitaire_ht": 50, "taux_tva": 20}], "transmise_par": "inconnu"}]';
  -- Les gestes, aux identifiants de l'essai.
  r1 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '21600000-0000-4000-8000-0000000000d1' and f.numero = 'JETON216 DUPONT Jean 1')$q$;
  r2 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '21600000-0000-4000-8000-0000000000d1' and f.numero = 'JETON216 MARTIN Paule 2')$q$;
  r3 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '21600000-0000-4000-8000-0000000000d1' and f.numero = 'JETON216 3')$q$;
  r4 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '21600000-0000-4000-8000-0000000000d1' and f.numero = 'JETON216 4')$q$;
  l_import constant text := $q$(select fi.import_id from factures_importees fi join factures_emises f on f.id = fi.facture_id where f.dossier_id = '21600000-0000-4000-8000-0000000000d1' and f.numero = 'JETON216 DUPONT Jean 1')$q$;
  l_import_serie constant text := $q$(select fi.import_id from factures_importees fi join factures_emises f on f.id = fi.facture_id where f.dossier_id = '21600000-0000-4000-8000-0000000000d1' and f.numero = 'F2026-0042')$q$;
  supprimer_r1 constant text := format('delete from factures_emises where id = %s', r1);
  modifier_r1 constant text := format('update factures_emises set tiers_nom = ''Autre'' where id = %s', r1);
  changer_ligne_r1 constant text := format('update facture_lignes set designation = ''Autre'' where facture_id = %s', r1);
  ajouter_ligne_r1 constant text := format('insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva) values (%s, 9, ''Ajout'', 1, 1, 20)', r1);
  retirer constant text := format('select retirer_import(%L, %s)', d, l_import);
  retirer_serie constant text := format('select retirer_import(%L, %s)', d, l_import_serie);
  encaisser_r1 constant text := format('select enregistrer_encaissement(%L, %s, %L, 10, ''virement'', null, ''[{"taux": 20, "montant": 10}]''::jsonb)', d, r1, reprise);
  encaisser_r1_la_veille constant text := format('select enregistrer_encaissement(%L, %s, %L, 10, ''virement'', null, ''[{"taux": 20, "montant": 10}]''::jsonb)', d, r1, reprise - 1);
  encaisser_r3 constant text := format('select enregistrer_encaissement(%L, %s, %L, 10, ''virement'', null, ''[{"taux": 20, "montant": 10}]''::jsonb)', d, r3, reprise);
  encaisser_r4 constant text := format('select enregistrer_encaissement(%L, %s, %L, 10, ''virement'', null, ''[{"taux": 20, "montant": 10}]''::jsonb)', d, r4, reprise);
  citer_pr_sur_r4 constant text := format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r4, '21600000-0000-4000-8000-0000000000b1');
  avoir_sur_r2 constant text := format('select * from enregistrer_facture(%L, null, jsonb_build_object(''type'', ''avoir'', ''facture_origine_id'', %s, ''date_emission'', %L, ''montant_ht'', -100, ''montant_tva'', -20, ''montant_ttc'', -120), ''[{"designation": "Retour", "quantite": -1, "prix_unitaire_ht": 100, "taux_tva": 20}]''::jsonb, true)',
    d, r2, jour);
  importer_l_avoir constant text := format('select importer_factures(%L, ''{"format": "csv"}''::jsonb, %L::jsonb)', d, lot_avoir);
  -- La facture reprise F2026-0042, de la forme d'une série de l'application : son import ouvre la numérotation du dossier, et
  -- ferme au chef (le super-administrateur) la porte de la restauration des factures (`restauration_des_factures`).
  importer_la_serie constant text := format('select importer_factures(%L, ''{"format": "csv"}''::jsonb, %L::jsonb)', d, lot_serie);
  -- La série continuée, comme facturesImportees.sql la continue : la suite reprise confirmée par le chef (le dernier numéro de
  -- l'ancien logiciel, ses trous levés), puis la facture F2026-0043 validée par le client « Ventes » dans sa série ; la session
  -- rendue au chef, pour le geste jugé.
  continuer_la_serie constant text := importer_la_serie || '; '
    || format('select confirmer_fin_de_serie(%L, ''facture'', ''client'', 2026, 42, ''Dernier numéro de l''''ancien logiciel''); ', d)
    || format('select lever_trous_de_numerotation(%L, ''facture'', ''client'', 2026, 1, 41, ''Numéros de l''''ancien logiciel, non repris''); ', d)
    || format('select set_config(''request.jwt.claims'', %L, true); ', json_build_object('sub', client, 'role', 'authenticated')::text)
    || format('select x.numero from enregistrer_facture(%L, null, ''{"tiers_nom": "Client 216 F", "type_client": "non_assujetti", "nature_operation": "services", "date_emission": "2026-03-14", "montant_ht": 50, "montant_tva": 10, "montant_ttc": 60, "emetteur_nom": "ESSAI 216 SOCIÉTÉ", "emetteur_siret": "12345678200010", "emetteur_adresse": "ESSAI 216 ADRESSE"}''::jsonb, ''[{"designation": "Séance", "quantite": 1, "prix_unitaire_ht": 50, "taux_tva": 20}]''::jsonb, true) x; ', d)
    || format('select set_config(''request.jwt.claims'', %L, true)', json_build_object('sub', chef, 'role', 'authenticated')::text);
  marquees integer := (select count(*) from pg_proc p where p.oid in (
      to_regprocedure('public.garder_factures_reprises()'), to_regprocedure('public.garder_lignes_des_factures_reprises()'),
      to_regprocedure('public.retirer_import(uuid, uuid)'), to_regprocedure('public.enregistrer_encaissement(uuid, uuid, date, numeric, text, uuid, jsonb)'))
    and position('refus_sans_numero_des_reprises' in p.prosrc) > 0);
  a1 text; a2 text; b1 text; b2 text; c1 text; c2 text; c3 text; c4 text; e1 text; e2 text; e3 text; issue text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai supprime une facture reprise et retire un import ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;

  -- ══ Le jeu ══
  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, ventes_par_les_factures, statut_tva, siret,
                        adresse, forme_juridique, denomination_imprimee)
    values (d::uuid, 'ESSAI REFUS SANS NUMERO DES REPRISES', cabinet, 'tresorerie', '455000', true, 'redevable', '12345678200010',
            'ESSAI 216 ADRESSE', '5710', 'ESSAI 216 SOCIÉTÉ');
  -- L'accès « Ventes » du client d'essai, inséré par le propriétaire comme `create-client-access` l'insère.
  insert into memberships (id, user_id, dossier_id, role, email, droit_ventes) values
    ('21600000-0000-4000-8000-0000000000a1', client::uuid, d::uuid, 'client', 'essai-216-v@example.test', true);
  insert into pieces (id, dossier_id, storage_path, nom_fichier, storage_hash, type_piece, statut, date_piece, montant_ht, montant_tva,
                      montant_ttc, source) values
    ('21600000-0000-4000-8000-0000000000b1', d::uuid, d || '/essai-216-r.pdf', 'essai-216-r.pdf', repeat('6', 64), 'vente', 'a_valider', '2026-02-13', 200, 30, 230, 'upload');
  insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, piece_id, reglement_groupe) values
    ('21600000-0000-4000-8000-0000000000e1', d::uuid, '2026-02-16', 'ESSAI 216 PAIEMENT R', 30, 'rapprochee', '21600000-0000-4000-8000-0000000000b1', false);
  -- Sous la session du chef (le super-administrateur) : la reprise et son lot.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
  perform fixer_reprise_des_factures(d::uuid, reprise);
  perform importer_factures(d::uuid, '{"format": "csv"}'::jsonb, lot::jsonb);
  reset role;
  perform set_config('request.jwt.claims', '', true);

  if marquees = 0 then
    perform pg_temp.verdict('0. EN ATTENTE de la préparée n° 216 refus_sans_numero_des_reprises (PATIENTSQL-Q5)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    issue := pg_temp.joue(null, changer_ligne_r1);
    perform pg_temp.verdict('0b. sans elle, le défaut se reproduit : le refus d''hier nomme la facture reprise par son numéro', issue,
      issue = '23514 La facture JETON216 DUPONT Jean 1 est reprise de l''ancien logiciel : ses lignes ne changent pas.');
    return;
  end if;
  if marquees <> 4 then
    perform pg_temp.verdict('0. la préparée n° 216 en partie seulement : ' || marquees || ' des quatre fonctions portent son nom', 'en partie', false);
    return;
  end if;

  -- ══ RN-A. Le catalogue ══
  perform pg_temp.verdict('RN-A1. les quatre fonctions contournent la RLS, leur chemin fixé, aux empreintes de la n° 216, aux droits d''hier (le retrait et l''encaissement à authenticated, les gardes à personne ; anon à aucune)',
    (select string_agg(p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
                       || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text,
                       ' ' order by p.proname collate "C")
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('garder_factures_reprises',
         'garder_lignes_des_factures_reprises', 'retirer_import', 'enregistrer_encaissement')),
    (select string_agg(p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
                       || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text,
                       ' ' order by p.proname collate "C")
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('garder_factures_reprises',
         'garder_lignes_des_factures_reprises', 'retirer_import', 'enregistrer_encaissement'))
    = 'enregistrer_encaissement:true:search_path=public:f3ae6cf184912f829ee87e532053efd8:true:false'
      || ' garder_factures_reprises:true:search_path=public:8c95d7b7b3109f49d11a9004dfeef33a:false:false'
      || ' garder_lignes_des_factures_reprises:true:search_path=public:7794ee18bb3216b680a7bf81dc564941:false:false'
      || ' retirer_import:true:search_path=public:cacd10ecb2b130bc51ccc2aad55ad03f:true:false');
  perform pg_temp.verdict('RN-A2. leurs déclencheurs restent posés : les factures et leurs lignes, avant chaque écriture',
    (select string_agg(t.tgname || ':' || t.tgrelid::regclass::text || ':' || t.tgtype, ' ' order by t.tgname collate "C") from pg_trigger t
      where t.tgfoid in (to_regprocedure('public.garder_factures_reprises()'), to_regprocedure('public.garder_lignes_des_factures_reprises()'))),
    (select string_agg(t.tgname || ':' || t.tgrelid::regclass::text || ':' || t.tgtype, ' ' order by t.tgname collate "C") from pg_trigger t
      where t.tgfoid in (to_regprocedure('public.garder_factures_reprises()'), to_regprocedure('public.garder_lignes_des_factures_reprises()')))
      = 'facture_lignes_figees_reprises:facture_lignes:31 factures_emises_figees_reprises:factures_emises:31');
  perform pg_temp.verdict('RN-A3. les numéros que l''ancien logiciel a donnés, gardés tels quels par l''import (le défaut qu''elle corrige)',
    (select string_agg(f.numero, ' | ' order by f.date_emission) from factures_emises f where f.dossier_id = d::uuid and f.statut = 'importee'),
    (select string_agg(f.numero, ' | ' order by f.date_emission) from factures_emises f where f.dossier_id = d::uuid and f.statut = 'importee')
      = 'JETON216 DUPONT Jean 1 | JETON216 MARTIN Paule 2 | JETON216 3 | JETON216 4');

  -- ══ RN-B. La garde des factures reprises ══
  b1 := pg_temp.joue(null, supprimer_r1);
  perform pg_temp.verdict('RN-B1. une facture reprise ne se supprime pas en direct : R1 par sa date d''émission et son montant TTC', b1,
    b1 = '23514 La facture du 01/02/2026 (120,00 €) est reprise de l''ancien logiciel : elle ne se supprime que par le retrait de son import, en entier (retirer_import).');
  b2 := pg_temp.joue(null, modifier_r1);
  perform pg_temp.verdict('RN-B2. ni ne se modifie', b2,
    b2 = '23514 La facture du 01/02/2026 (120,00 €) est reprise de l''ancien logiciel : elle ne se modifie pas. Une reprise fausse se retire en entier (retirer_import), tant que rien ne s''y rattache.');

  -- ══ RN-C. La garde de leurs lignes ══
  c1 := pg_temp.joue(null, changer_ligne_r1);
  perform pg_temp.verdict('RN-C1. une ligne d''une facture reprise ne change pas : R1 par sa date et son montant', c1,
    c1 = '23514 La facture du 01/02/2026 (120,00 €) est reprise de l''ancien logiciel : ses lignes ne changent pas.');
  -- Le chef est le super-administrateur : tant que le dossier n'a pas de numérotation, la porte de la restauration lui laisse
  -- ajouter une ligne ; l'import de F2026-0042 la lui ferme.
  c2 := pg_temp.joue(importer_la_serie, ajouter_ligne_r1);
  perform pg_temp.verdict('RN-C2. ni ne s''ajoute (le second refus de la garde, la porte de la restauration fermée)', c2,
    c2 = '23514 La facture du 01/02/2026 (120,00 €) est reprise de l''ancien logiciel : ses lignes ne changent pas.');

  -- ══ RN-D. Le retrait d'un import de factures ══
  e1 := pg_temp.joue(encaisser_r1, retirer);
  perform pg_temp.verdict('RN-D1. un encaissement le retient : R1 par sa date et son montant', e1,
    e1 = '23514 La facture reprise du 01/02/2026 (120,00 €) a un encaissement : son import ne se retire plus.');
  e2 := pg_temp.joue(avoir_sur_r2, retirer);
  perform pg_temp.verdict('RN-D2. un avoir de l''application : R2 par sa date et son montant, l''avoir par son numéro (la série de l''application)', e2,
    e2 = '23514 La facture reprise du 03/02/2026 (600,00 €) a un avoir de l''application (' || l_avoir || ') : son import ne se retire plus.');
  e3 := pg_temp.joue(importer_l_avoir, retirer);
  perform pg_temp.verdict('RN-D3. un avoir repris d''un autre import : R1 et l''avoir, chacun par sa date et son montant (négatif, l''avoir)', e3,
    e3 = '23514 La facture reprise du 01/02/2026 (120,00 €) est créditée par l''avoir repris du 20/02/2026 (−60,00 €), d''un autre import : celui-ci se retire d''abord.');
  issue := pg_temp.joue(continuer_la_serie, retirer_serie);
  perform pg_temp.verdict('RN-D4. la série que l''application a continuée : la reprise par sa date et son montant, la facture de l''application par son numéro', issue,
    issue = '23514 L''application a continué la série de la facture reprise du 10/02/2026 (60,00 €) (la facture F2026-0043) : son import ne se retire plus, il y creuserait un trou.');
  issue := pg_temp.joue(importer_la_serie, retirer_serie);
  perform pg_temp.verdict('RN-D5. le contrôle positif : un import que rien ne retient se retire', issue, issue = 'OK');

  -- ══ RN-E. L'encaissement d'une facture reprise ══
  a1 := pg_temp.joue(null, encaisser_r3);
  perform pg_temp.verdict('RN-E1. une facture reprise qui mêle biens et services : R3 par sa date et son montant', a1,
    a1 = '22023 La facture du 05/02/2026 (360,00 €) est reprise de l''ancien logiciel et mêle biens et services : ses encaissements ne se répartissent pas encore entre les deux, et elle n''en reçoit pas — un paiement d''après la reprise se classe dans le relevé, comme une recette.');
  a2 := pg_temp.joue(null, encaisser_r1_la_veille);
  perform pg_temp.verdict('RN-E2. un encaissement daté de la veille de la reprise : R1 par sa date et son montant', a2,
    a2 = '22023 La facture du 01/02/2026 (120,00 €) est reprise de l''ancien logiciel : un encaissement s''y date du jour de la reprise des factures, le '
      || le_jour || ', ou d''après — ce qui en était encaissé avant est déjà dans sa reprise.');
  c3 := pg_temp.joue(citer_pr_sur_r4, encaisser_r4);
  perform pg_temp.verdict('RN-E3. deux taux : la pièce citée a reçu 30 € avant la reprise, l''import n''en déclare rien — R4 par sa date et son montant', c3,
    c3 = '22023 La pièce citée par la facture reprise du 07/02/2026 (230,00 €) a reçu, avant la reprise, plus que l''import n''en déclare encaissé, et la facture porte plusieurs taux de TVA : l''application ne devine pas sur lesquels ce paiement a porté, et la facture ne reçoit pas d''encaissement : le cabinet reprend d''abord son import, en y déclarant, taux par taux, ce que sa pièce a reçu.');
  issue := pg_temp.joue(null, encaisser_r1);
  perform pg_temp.verdict('RN-E4. le contrôle positif : R1 s''encaisse, daté de la reprise', issue, issue = 'OK');

  -- ══ RN-F. Aucun refus rendu ne porte le numéro d'une facture reprise ══
  perform pg_temp.verdict('RN-F1. ni « JETON216 », ni « DUPONT », ni « MARTIN », ni « F2026-0042 » dans les onze refus rendus',
    (select count(*) || ' refus rendus, ' || count(*) filter (where r.rendu ~ '(JETON216|DUPONT|MARTIN|Jean|Paule|F2026-0042)') || ' qui en portent' from rn_rendu r),
    (select count(*) = 11 and count(*) filter (where r.rendu ~ '^(23514|22023) ') = 11
            and count(*) filter (where r.rendu ~ '(JETON216|DUPONT|MARTIN|Jean|Paule|F2026-0042)') = 0 from rn_rendu r));

  -- ══ Les mutations ══
  issue := pg_temp.mute('public.garder_factures_reprises()', $a$'du ' || to_char(old.date_emission, 'DD/MM/YYYY')$a$, 'old.numero', null, supprimer_r1);
  insert into rn_mutation (mutation, observe, mord) values ('M1 — la garde des factures : le numéro de nouveau à la place de la date (RN-B1)',
    issue, issue is distinct from b1 and issue = '23514 La facture JETON216 DUPONT Jean 1 (120,00 €) est reprise de l''ancien logiciel : elle ne se supprime que par le retrait de son import, en entier (retirer_import).');
  issue := pg_temp.mute('public.garder_factures_reprises()', 'abs(old.montant_ttc)', 'abs(old.montant_ht)', null, modifier_r1);
  insert into rn_mutation (mutation, observe, mord) values ('M2 — la garde des factures : le montant hors taxe au lieu du TTC (RN-B2)',
    issue, issue is distinct from b2 and issue like '23514 La facture du 01/02/2026 (100,00 €) est reprise de l''ancien logiciel : elle ne se modifie pas. %');
  issue := pg_temp.mute('public.garder_lignes_des_factures_reprises()', $a$'du ' || to_char(f.date_emission, 'DD/MM/YYYY')$a$, 'f.numero', null, changer_ligne_r1);
  insert into rn_mutation (mutation, observe, mord) values ('M3 — la garde des lignes : le numéro de nouveau (RN-C1)',
    issue, issue is distinct from c1 and issue = '23514 La facture JETON216 DUPONT Jean 1 (120,00 €) est reprise de l''ancien logiciel : ses lignes ne changent pas.');
  issue := pg_temp.mute('public.garder_lignes_des_factures_reprises()', $a$replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',')$a$,
    $a$to_char(abs(f.montant_ttc), 'FM999999999990.00')$a$, importer_la_serie, ajouter_ligne_r1);
  insert into rn_mutation (mutation, observe, mord) values ('M4 — la garde des lignes : le point décimal au lieu de la virgule (RN-C2)',
    issue, issue is distinct from c2 and issue = '23514 La facture du 01/02/2026 (120.00 €) est reprise de l''ancien logiciel : ses lignes ne changent pas.');
  issue := pg_temp.mute('public.retirer_import(uuid, uuid)', $a$'du ' || to_char(f.date_emission, 'DD/MM/YYYY')$a$, 'f.numero', encaisser_r1, retirer);
  insert into rn_mutation (mutation, observe, mord) values ('M5 — le retrait : le numéro de nouveau (RN-D1)',
    issue, issue is distinct from e1 and issue = '23514 La facture reprise JETON216 DUPONT Jean 1 (120,00 €) a un encaissement : son import ne se retire plus.');
  issue := pg_temp.mute('public.retirer_import(uuid, uuid)', 'abs(f.montant_ttc)', 'abs(f.montant_ht)', avoir_sur_r2, retirer);
  insert into rn_mutation (mutation, observe, mord) values ('M6 — le retrait : le montant hors taxe au lieu du TTC (RN-D2)',
    issue, issue is distinct from e2 and issue like '23514 La facture reprise du 03/02/2026 (500,00 €) a un avoir de l''application (%');
  issue := pg_temp.mute('public.retirer_import(uuid, uuid)', $a$case when a.montant_ttc < 0 then '−' else '' end$a$, $a$''$a$, importer_l_avoir, retirer);
  insert into rn_mutation (mutation, observe, mord) values ('M7 — le retrait : l''avoir repris sans son signe (RN-D3)',
    issue, issue is distinct from e3 and issue = '23514 La facture reprise du 01/02/2026 (120,00 €) est créditée par l''avoir repris du 20/02/2026 (60,00 €), d''un autre import : celui-ci se retire d''abord.');
  issue := pg_temp.mute('public.retirer_import(uuid, uuid)', $a$'du ' || to_char(f.date_emission, 'DD/MM/YYYY')$a$, 'f.numero', continuer_la_serie, retirer_serie);
  insert into rn_mutation (mutation, observe, mord) values ('M8 — le retrait : la série nommée de nouveau par le numéro de la reprise (RN-D4)',
    issue, issue = '23514 L''application a continué la série de la facture reprise F2026-0042 (60,00 €) (la facture F2026-0043) : son import ne se retire plus, il y creuserait un trou.');
  issue := pg_temp.mute('public.enregistrer_encaissement(uuid, uuid, date, numeric, text, uuid, jsonb)', $a$'du ' || to_char(v_facture.date_emission, 'DD/MM/YYYY')$a$,
    'v_facture.numero', null, encaisser_r3);
  insert into rn_mutation (mutation, observe, mord) values ('M9 — l''encaissement : le numéro de nouveau (RN-E1)',
    issue, issue is distinct from a1 and issue like '22023 La facture JETON216 3 (360,00 €) est reprise de l''ancien logiciel et mêle biens et services : %');
  issue := pg_temp.mute('public.enregistrer_encaissement(uuid, uuid, date, numeric, text, uuid, jsonb)', 'abs(v_facture.montant_ttc)', 'abs(v_facture.montant_ht)',
    null, encaisser_r1_la_veille);
  insert into rn_mutation (mutation, observe, mord) values ('M10 — l''encaissement : le montant hors taxe au lieu du TTC (RN-E2)',
    issue, issue is distinct from a2 and issue like '22023 La facture du 01/02/2026 (100,00 €) est reprise de l''ancien logiciel : un encaissement %');
  issue := pg_temp.mute('public.enregistrer_encaissement(uuid, uuid, date, numeric, text, uuid, jsonb)', $a$to_char(v_facture.date_emission, 'DD/MM/YYYY')$a$,
    $a$to_char(v_facture.date_echeance, 'DD/MM/YYYY')$a$, citer_pr_sur_r4, encaisser_r4);
  insert into rn_mutation (mutation, observe, mord) values ('M11 — l''encaissement : l''échéance au lieu de la date d''émission (RN-E3 ; la reprise n''en a pas, le nom devient nul)',
    issue, issue is distinct from c3 and issue like '22023 La pièce citée par la facture reprise <NULL> a reçu, avant la reprise, %');
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from rn_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from rn_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from rn_verdict) || ' en faute / ' || (select count(*) from rn_verdict) || ' ; '
  || (select count(*) filter (where mord) from rn_mutation) || ' mutations sur ' || (select count(*) from rn_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
