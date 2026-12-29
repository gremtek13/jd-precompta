-- ESSAI DES REFUS SANS NUMÉRO DE FACTURE REPRISE (PATIENTSQL-Q3 (A) ; la n° 205 `refus_sans_numero_de_reprise`, EN
-- PRODUCTION depuis le 29/12/2026, 346, par l'outil : supabase/schema/20261229133925_refus_sans_numero_de_reprise.sql ; son retour : supabase/preparees/retour/).
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un dossier fictif basculé, ses pièces, ses mouvements, quatre factures reprises dont le
-- numéro porte un nom et une facture source, y fait jouer le chef du cabinet sous la RLS, chaque geste dans sa sous-transaction —
-- une suppression de pièce comprise —, et falsifie les trois fonctions pour ses mutations ; sa garde ESSAI_HORS_REPLIQUE le
-- refuse là où le rôle `proprietaire` manque. Joué ENTIER, en une transaction qui s'annule (`begin` … `rollback`), par psql sous
-- le super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/refusSansNumeroDeReprise.sql
-- Sans la migration (aucun des trois corps ne porte son nom), une ligne dit que l'essai attend, et une autre que le défaut se
-- reproduit : le refus d'hier nomme la facture reprise par son numéro, que l'ancien logiciel a écrit. À rejouer après toute
-- migration qui touche `citer_piece_de_facture_reprise`, `garder_reglement_d_une_piece_reprise`,
-- `garder_piece_d_une_facture_reprise`, ou les colonnes `date_emission` et `montant_ttc` de `factures_emises`. La n° 205 suppose
-- la n° 141 (`refus_sans_nom_de_fichier`) : sous les deux, la pièce se nomme aussi par sa date et son montant.
--
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `20500000-0000-4000-8000`), en trésorerie, redevable,
-- basculé ; sa date de reprise des factures, le premier jour du mois de Paris ; quatre factures reprises de l'ancien logiciel,
-- chaque numéro portant le jeton `JETON205` et, pour deux, un nom (R1 « JETON205 DUPONT Jean 1 », 120 €, émise le 01/02/2026 ;
-- R2 « JETON205 MARTIN Paule 2 », 60 €, le 03/02/2026 ; R3 « JETON205 3 », 120 €, le 05/02/2026, à un taux ; R4 « JETON205 4 »,
-- 230 €, le 07/02/2026, à deux) ; une facture de l'application, validée et source de sa vente (F2026-2051, par la porte de la
-- restauration) ; des pièces de vente — PA (120 €, le 20/02/2026), PB (60 €, le 05/03/2026), PG (exemplaire de F2026-2051), PQ et
-- PR (payées avant la reprise, chacune par un mouvement rapproché) ; deux mouvements à traiter (la veille de la reprise, le jour
-- de la reprise). Chaque refus attendu est écrit EN TOUTES LETTRES, la date de la reprise exceptée (elle suit le mois où l'essai
-- se joue), jamais recomposé comme la fonction le compose : l'essai ne recopie pas la règle qu'il juge.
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

-- Une mutation : une des trois fonctions falsifiée (un remplacement dans son texte, l'ancre exigée), puis le geste rejoué, dans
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
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant text := '20500000-0000-4000-8000-0000000000d1';
  -- La date de reprise : le premier jour du mois de Paris, comme refusSansNomDeFichier.sql (la bascule du dossier, posée à son
  -- insertion, maintenant, la précède).
  reprise constant date := date_trunc('month', now() at time zone 'Europe/Paris')::date;
  le_jour constant text := to_char(date_trunc('month', now() at time zone 'Europe/Paris')::date, 'DD/MM/YYYY');
  lot constant text := '[
    {"numero": "JETON205 DUPONT Jean 1", "type": "facture", "date_emission": "2026-02-01", "tiers_nom": "Client 205 A", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 100, "montant_tva": 20, "montant_ttc": 120,
     "lignes": [{"designation": "Prestation", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20}], "transmise_par": "pdf"},
    {"numero": "JETON205 MARTIN Paule 2", "type": "facture", "date_emission": "2026-02-03", "tiers_nom": "Client 205 B", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 50, "montant_tva": 10, "montant_ttc": 60,
     "lignes": [{"designation": "Séance", "quantite": 1, "prix_unitaire_ht": 50, "taux_tva": 20}], "transmise_par": "pdf"},
    {"numero": "JETON205 3", "type": "facture", "date_emission": "2026-02-05", "tiers_nom": "Client 205 C", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 100, "montant_tva": 20, "montant_ttc": 120,
     "encaisse_avant_reprise": 0, "encaisse_par_taux": [{"taux": 20, "encaisse": 0}],
     "lignes": [{"designation": "Prestation", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20}], "transmise_par": "pdf"},
    {"numero": "JETON205 4", "type": "facture", "date_emission": "2026-02-07", "tiers_nom": "Client 205 D", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 200, "montant_tva": 30, "montant_ttc": 230,
     "encaisse_avant_reprise": 0, "encaisse_par_taux": [{"taux": 20, "encaisse": 0}, {"taux": 10, "encaisse": 0}],
     "lignes": [{"designation": "Prestation A", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20},
                {"designation": "Prestation B", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 10}], "transmise_par": "pdf"}]';
  -- Les gestes, aux identifiants de l'essai.
  r1 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '20500000-0000-4000-8000-0000000000d1' and f.numero = 'JETON205 DUPONT Jean 1')$q$;
  r2 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '20500000-0000-4000-8000-0000000000d1' and f.numero = 'JETON205 MARTIN Paule 2')$q$;
  r3 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '20500000-0000-4000-8000-0000000000d1' and f.numero = 'JETON205 3')$q$;
  r4 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '20500000-0000-4000-8000-0000000000d1' and f.numero = 'JETON205 4')$q$;
  citer_pa constant text := format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r1, '20500000-0000-4000-8000-0000000000b1');
  citer_pb_sur_r1 constant text := format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r1, '20500000-0000-4000-8000-0000000000b2');
  citer_pa_sur_r2 constant text := format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r2, '20500000-0000-4000-8000-0000000000b1');
  regler_pa_le_jour constant text := 'update lignes_bancaires set piece_id = ''20500000-0000-4000-8000-0000000000b1'', statut = ''rapprochee'' where id = ''20500000-0000-4000-8000-0000000000e2''';
  regler_pb_le_jour constant text := 'update lignes_bancaires set piece_id = ''20500000-0000-4000-8000-0000000000b2'', statut = ''rapprochee'' where id = ''20500000-0000-4000-8000-0000000000e2''';
  citer_pb_sur_r2 constant text := format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r2, '20500000-0000-4000-8000-0000000000b2');
  supprimer_pa constant text := 'delete from pieces where id = ''20500000-0000-4000-8000-0000000000b1''';
  marquees integer := (select count(*) from pg_proc p where p.oid in (
      to_regprocedure('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)'), to_regprocedure('public.garder_reglement_d_une_piece_reprise()'),
      to_regprocedure('public.garder_piece_d_une_facture_reprise()'))
    and position('refus_sans_numero_de_reprise' in p.prosrc) > 0);
  b1 text; b2 text; b3 text; b4 text; c1 text; d1 text; d2 text; issue text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai supprime une pièce et ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;

  -- ══ Le jeu ══
  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, ventes_par_les_factures, statut_tva, siret,
                        adresse, forme_juridique, denomination_imprimee)
    values (d::uuid, 'ESSAI REFUS SANS NUMERO DE REPRISE', cabinet, 'tresorerie', '455000', true, 'redevable', '12345678200010',
            'ESSAI 205 ADRESSE', '5710', 'ESSAI 205 SOCIÉTÉ');
  insert into pieces (id, dossier_id, storage_path, nom_fichier, storage_hash, type_piece, statut, date_piece, montant_ht, montant_tva,
                      montant_ttc, source) values
    ('20500000-0000-4000-8000-0000000000b1', d::uuid, d || '/essai-205-a.pdf', 'essai-205-a.pdf', repeat('1', 64), 'vente', 'a_valider', '2026-02-20', 100, 20, 120, 'upload'),
    ('20500000-0000-4000-8000-0000000000b2', d::uuid, d || '/essai-205-b.pdf', 'essai-205-b.pdf', repeat('2', 64), 'vente', 'a_valider', '2026-03-05', 50, 10, 60, 'upload'),
    ('20500000-0000-4000-8000-0000000000bb', d::uuid, d || '/essai-205-q.pdf', 'essai-205-q.pdf', repeat('b', 64), 'vente', 'a_valider', '2026-02-12', 100, 20, 120, 'upload'),
    ('20500000-0000-4000-8000-0000000000bc', d::uuid, d || '/essai-205-r.pdf', 'essai-205-r.pdf', repeat('c', 64), 'vente', 'a_valider', '2026-02-13', 200, 30, 230, 'upload');
  insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, piece_id, reglement_groupe) values
    ('20500000-0000-4000-8000-0000000000e1', d::uuid, reprise - 1, 'ESSAI 205 VEILLE', 120, 'non_rapprochee', null, false),
    ('20500000-0000-4000-8000-0000000000e2', d::uuid, reprise, 'ESSAI 205 REPRISE', 120, 'non_rapprochee', null, false),
    ('20500000-0000-4000-8000-0000000000e3', d::uuid, '2026-02-15', 'ESSAI 205 PAIEMENT Q', 120, 'rapprochee', '20500000-0000-4000-8000-0000000000bb', false),
    ('20500000-0000-4000-8000-0000000000e4', d::uuid, '2026-02-16', 'ESSAI 205 PAIEMENT R', 30, 'rapprochee', '20500000-0000-4000-8000-0000000000bc', false);
  -- Sous la session du chef (le super-administrateur) : la reprise et son lot ; par la porte de la restauration, la facture source et
  -- son exemplaire.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
  perform fixer_reprise_des_factures(d::uuid, reprise);
  perform importer_factures(d::uuid, '{"format": "csv"}'::jsonb, lot::jsonb);
  insert into factures_emises (id, dossier_id, numero, statut, type, facture_origine_id, date_emission, tiers_nom, montant_ht, montant_tva,
                               montant_ttc, emetteur_siret, validated_at, source_de_la_vente)
    values ('20500000-0000-4000-8000-0000000000f1', d::uuid, 'F2026-2051', 'validee', 'facture', null, '2026-03-14', 'CLIENT ESSAI 205',
            50, 10, 60, '12345678200010', '2026-03-14 10:00:00+00', true);
  insert into pieces (id, dossier_id, storage_path, nom_fichier, storage_hash, type_piece, statut, date_piece, montant_ht, montant_tva,
                      montant_ttc, facture_id)
    values ('20500000-0000-4000-8000-0000000000b9', d::uuid, d || '/essai-205-g.pdf', 'essai-205-g.pdf', repeat('9', 64),
            'vente', 'a_valider', '2026-03-14', 50, 10, 60, '20500000-0000-4000-8000-0000000000f1');
  reset role;
  perform set_config('request.jwt.claims', '', true);

  if marquees = 0 then
    perform pg_temp.verdict('0. EN ATTENTE de la préparée n° 205 refus_sans_numero_de_reprise (PATIENTSQL-Q3)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    issue := pg_temp.joue(citer_pa, citer_pb_sur_r1);
    perform pg_temp.verdict('0b. sans elle, le défaut se reproduit : le refus d''hier nomme la facture reprise par son numéro', issue,
      issue like '23514 La facture reprise JETON205 DUPONT Jean 1 cite déjà la pièce %');
    return;
  end if;
  if marquees <> 3 then
    perform pg_temp.verdict('0. la préparée n° 205 en partie seulement : ' || marquees || ' des trois fonctions portent son nom', 'en partie', false);
    return;
  end if;

  -- ══ RN-A. Le catalogue ══
  perform pg_temp.verdict('RN-A1. les trois fonctions contournent la RLS, leur chemin fixé, aux empreintes de la n° 205, aux droits d''hier (citer à authenticated, les gardes à personne ; anon à aucune)',
    (select string_agg(p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
                       || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text,
                       ' ' order by p.proname collate "C")
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('citer_piece_de_facture_reprise',
         'garder_reglement_d_une_piece_reprise', 'garder_piece_d_une_facture_reprise')),
    (select string_agg(p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
                       || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text,
                       ' ' order by p.proname collate "C")
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('citer_piece_de_facture_reprise',
         'garder_reglement_d_une_piece_reprise', 'garder_piece_d_une_facture_reprise'))
    = 'citer_piece_de_facture_reprise:true:search_path=public:ff5a50d77c85d740f8dc683b6c7e26dc:true:false'
      || ' garder_piece_d_une_facture_reprise:true:search_path=public:c94a41b062a08e3775157d59b0235058:false:false'
      || ' garder_reglement_d_une_piece_reprise:true:search_path=public:3497c53b5f8ac79e325d6510d2a39fc2:false:false');
  perform pg_temp.verdict('RN-A2. les numéros que l''ancien logiciel a donnés, gardés tels quels par l''import (le défaut qu''elle corrige)',
    (select string_agg(f.numero, ' | ' order by f.date_emission) from factures_emises f where f.dossier_id = d::uuid and f.statut = 'importee'),
    (select string_agg(f.numero, ' | ' order by f.date_emission) from factures_emises f where f.dossier_id = d::uuid and f.statut = 'importee')
      = 'JETON205 DUPONT Jean 1 | JETON205 MARTIN Paule 2 | JETON205 3 | JETON205 4');

  -- ══ RN-B. La citation de l'original d'une facture reprise ══
  b1 := pg_temp.joue(citer_pa, citer_pb_sur_r1);
  perform pg_temp.verdict('RN-B1. la facture cite déjà une pièce : R1 par sa date d''émission et son montant TTC', b1,
    b1 = '23514 La facture reprise du 01/02/2026 (120,00 €) cite déjà la pièce du 20/02/2026 (120,00 €) : retirer ce lien d''abord.');
  b2 := pg_temp.joue(citer_pa, citer_pa_sur_r2);
  perform pg_temp.verdict('RN-B2. une pièce déjà l''original d''une AUTRE facture reprise : celle-là (R1), pas celle qui cite (R2)', b2,
    b2 = '23514 La pièce du 20/02/2026 (120,00 €) est déjà l''original de la facture reprise du 01/02/2026 (120,00 €) : une pièce n''est l''original que d''une facture reprise.');
  b3 := pg_temp.joue(regler_pb_le_jour, citer_pb_sur_r2);
  perform pg_temp.verdict('RN-B3. une pièce réglée le jour de la reprise : le registre de R2, par sa date et son montant', b3,
    b3 = '23514 La pièce du 05/03/2026 (60,00 €) est réglée le ' || le_jour || ', à la date de reprise des factures (le ' || le_jour
      || ') ou après : ce règlement passe par le registre de la facture reprise du 03/02/2026 (60,00 €). Défaire d''abord ce rapprochement.');
  b4 := pg_temp.joue(format('select enregistrer_encaissement(%L, %s, %L, 10, ''virement'', null, ''[{"taux": 20, "montant": 10}]''::jsonb)', d, r3, reprise),
    format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r3, '20500000-0000-4000-8000-0000000000bb'));
  perform pg_temp.verdict('RN-B4. un taux : la pièce a reçu 120 avant la reprise, le registre de R3 10 — ensemble, plus que la facture', b4,
    b4 = '23514 La pièce du 12/02/2026 (120,00 €) a reçu 120,00 € avant la reprise, et le registre de la facture reprise du 05/02/2026 (120,00 €) en a déjà reçu 10,00 € : ensemble, ils dépassent ce qu''elle porte (120,00 €, nette de ses avoirs), et la même vente compterait deux fois. Retirer d''abord ces encaissements, ou citer une autre pièce.');
  issue := pg_temp.joue(format('select enregistrer_encaissement(%L, %s, %L, 10, ''virement'', null, ''[{"taux": 20, "montant": 10}]''::jsonb)', d, r4, reprise),
    format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r4, '20500000-0000-4000-8000-0000000000bc'));
  perform pg_temp.verdict('RN-B5. deux taux : la pièce a reçu 30, l''import de R4 0, son registre 10 — refusée plutôt que deviner', issue,
    issue = '23514 La pièce du 13/02/2026 (230,00 €) a reçu, avant la reprise, plus que l''import de la facture reprise du 07/02/2026 (230,00 €) n''en déclare encaissé, et la facture porte plusieurs taux de TVA : son registre, qui a déjà reçu des encaissements, ne saurait plus sur lesquels ce paiement a porté. Retirer d''abord ces encaissements, ou reprendre l''import en y déclarant, taux par taux, ce que la pièce a reçu.');
  issue := pg_temp.joue(null, format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r1, '20500000-0000-4000-8000-0000000000b9'));
  perform pg_temp.verdict('RN-B6. l''exemplaire d''une facture DE L''APPLICATION : son numéro reste (la série du dossier)', issue,
    issue = '23514 La pièce du 14/03/2026 (60,00 €) est l''exemplaire de la facture F2026-2051 de l''application : elle n''est pas l''original d''une facture reprise.');
  issue := pg_temp.joue(null, citer_pa);
  perform pg_temp.verdict('RN-B7. le contrôle positif : PA se cite', issue, issue = 'OK');

  -- ══ RN-C. Les règlements de l'original ══
  c1 := pg_temp.joue(citer_pa, regler_pa_le_jour);
  perform pg_temp.verdict('RN-C1. l''original rapproché d''un mouvement du jour de la reprise : R1 par sa date et son montant', c1,
    c1 = '23514 La pièce du 20/02/2026 (120,00 €) est l''original de la facture reprise du 01/02/2026 (120,00 €) : ses règlements datés de la reprise des factures (le '
      || le_jour || ') ou d''après passent par le registre de la facture, et le règlement du ' || le_jour || ' ne la cite pas.');
  issue := pg_temp.joue(citer_pa, 'update lignes_bancaires set piece_id = ''20500000-0000-4000-8000-0000000000b1'', statut = ''rapprochee'' where id = ''20500000-0000-4000-8000-0000000000e1''');
  perform pg_temp.verdict('RN-C2. le contrôle positif : rapproché d''un mouvement de la veille', issue, issue = 'OK');

  -- ══ RN-D. L'original lui-même ══
  d1 := pg_temp.joue(citer_pa, supprimer_pa);
  perform pg_temp.verdict('RN-D1. l''original ne se supprime pas tant que le lien vit : R1 par sa date et son montant', d1,
    d1 = '23514 La pièce du 20/02/2026 (120,00 €) est l''original de la facture reprise du 01/02/2026 (120,00 €) : retirer ce lien avant de la supprimer.');
  d2 := pg_temp.joue(citer_pa, 'update pieces set type_piece = ''achat'' where id = ''20500000-0000-4000-8000-0000000000b1''');
  perform pg_temp.verdict('RN-D2. l''original ne change pas de nature', d2,
    d2 = '23514 La pièce du 20/02/2026 (120,00 €) est l''original de la facture reprise du 01/02/2026 (120,00 €) : elle reste une pièce de vente de son dossier, exemplaire d''aucune facture de l''application. Retirer ce lien d''abord.');
  issue := pg_temp.joue(citer_pa, 'update pieces set date_piece = ''2026-02-21'' where id = ''20500000-0000-4000-8000-0000000000b1''');
  perform pg_temp.verdict('RN-D3. le contrôle positif : l''original change de date', issue, issue = 'OK');

  -- ══ RN-E. Aucun refus rendu ne porte le numéro d'une facture reprise ══
  perform pg_temp.verdict('RN-E1. ni « JETON205 », ni « DUPONT », ni « MARTIN » dans les huit refus rendus (les huit qui nomment une facture reprise et celui de l''exemplaire)',
    (select count(*) || ' refus rendus, ' || count(*) filter (where r.rendu ~ '(JETON205|DUPONT|MARTIN|Jean|Paule)') || ' qui en portent' from rn_rendu r),
    (select count(*) = 9 and count(*) filter (where r.rendu like '23514 %') = 9
            and count(*) filter (where r.rendu ~ '(JETON205|DUPONT|MARTIN|Jean|Paule)') = 0 from rn_rendu r));

  -- ══ Les mutations ══
  issue := pg_temp.mute('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)', $a$'du ' || to_char(f.date_emission, 'DD/MM/YYYY')$a$,
    'f.numero', citer_pa, citer_pb_sur_r1);
  insert into rn_mutation (mutation, observe, mord) values ('M1 — la citation : le numéro de nouveau à la place de la date (RN-B1)',
    issue, issue is distinct from b1 and issue = '23514 La facture reprise JETON205 DUPONT Jean 1 (120,00 €) cite déjà la pièce du 20/02/2026 (120,00 €) : retirer ce lien d''abord.');
  issue := pg_temp.mute('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)',
    $a$|| replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end into v_autre$a$,
    $a$|| replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end || ' ' || f.numero into v_autre$a$, citer_pa, citer_pa_sur_r2);
  insert into rn_mutation (mutation, observe, mord) values ('M2 — la citation : l''autre facture reprise de nouveau suivie de son numéro (RN-B2)',
    issue, issue is distinct from b2 and issue like '23514 La pièce du 20/02/2026 (120,00 €) est déjà l''original de la facture reprise du 01/02/2026 (120,00 €) JETON205 DUPONT Jean 1 : %');
  issue := pg_temp.mute('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)', $a$replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',')$a$,
    $a$to_char(abs(f.montant_ttc), 'FM999999999990.00')$a$, citer_pa, citer_pb_sur_r1);
  insert into rn_mutation (mutation, observe, mord) values ('M3 — la citation : le point décimal au lieu de la virgule (RN-B1)',
    issue, issue is distinct from b1 and issue like '23514 La facture reprise du 01/02/2026 (120.00 €) cite déjà %');
  issue := pg_temp.mute('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)', 'abs(f.montant_ttc)', 'abs(f.montant_ht)', citer_pa, citer_pb_sur_r1);
  insert into rn_mutation (mutation, observe, mord) values ('M4 — la citation : le montant hors taxe au lieu du TTC (RN-B1)',
    issue, issue is distinct from b1 and issue like '23514 La facture reprise du 01/02/2026 (100,00 €) cite déjà %');
  issue := pg_temp.mute('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)', $a$to_char(f.date_emission, 'DD/MM/YYYY')$a$,
    $a$to_char(f.date_echeance, 'DD/MM/YYYY')$a$, regler_pb_le_jour, citer_pb_sur_r2);
  insert into rn_mutation (mutation, observe, mord) values ('M5 — la citation : l''échéance au lieu de la date d''émission (RN-B3 ; la facture n''en a pas, le nom devient nul)',
    issue, issue is distinct from b3 and issue like '23514 La pièce du 05/03/2026 (60,00 €) est réglée le %registre de la facture reprise <NULL>. Défaire d''abord ce rapprochement.');
  issue := pg_temp.mute('public.garder_reglement_d_une_piece_reprise()', $a$'du ' || to_char(f.date_emission, 'DD/MM/YYYY')$a$, 'f.numero', citer_pa, regler_pa_le_jour);
  insert into rn_mutation (mutation, observe, mord) values ('M6 — les règlements : le numéro de nouveau (RN-C1)',
    issue, issue is distinct from c1 and issue like '23514 La pièce du 20/02/2026 (120,00 €) est l''original de la facture reprise JETON205 DUPONT Jean 1 (120,00 €) : %');
  issue := pg_temp.mute('public.garder_piece_d_une_facture_reprise()', $a$'du ' || to_char(f.date_emission, 'DD/MM/YYYY')$a$, 'f.numero', citer_pa, supprimer_pa);
  insert into rn_mutation (mutation, observe, mord) values ('M7 — l''original : le numéro de nouveau (RN-D1)',
    issue, issue is distinct from d1 and issue like '23514 La pièce du 20/02/2026 (120,00 €) est l''original de la facture reprise JETON205 DUPONT Jean 1 (120,00 €) : %');
  issue := pg_temp.mute('public.garder_piece_d_une_facture_reprise()', $a$case when f.montant_ttc < 0 then '−' else '' end$a$, $a$'−'$a$, citer_pa,
    'update pieces set type_piece = ''achat'' where id = ''20500000-0000-4000-8000-0000000000b1''');
  insert into rn_mutation (mutation, observe, mord) values ('M8 — l''original : un moins devant un montant positif (RN-D2)',
    issue, issue is distinct from d2 and issue like '23514 La pièce du 20/02/2026 (120,00 €) est l''original de la facture reprise du 01/02/2026 (−120,00 €) : %');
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
