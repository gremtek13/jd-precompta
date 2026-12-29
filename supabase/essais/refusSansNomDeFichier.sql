-- ESSAI DES REFUS SANS NOM DE FICHIER (PATIENTSQL-Q2 ; la n° 141 `refus_sans_nom_de_fichier`, EN PRODUCTION depuis le
-- 29/12/2026, 345, par l'outil : supabase/schema/20261229133746_refus_sans_nom_de_fichier.sql ; son retour : supabase/preparees/retour/). SUR UNE RÉPLIQUE
-- SEULEMENT : il crée un dossier fictif basculé, ses pièces, ses mouvements, quatre factures reprises et une facture source, y fait
-- jouer le chef du cabinet sous la RLS, chaque geste dans sa sous-transaction — une suppression de pièce comprise —, et falsifie
-- les six fonctions pour ses mutations ; sa garde ESSAI_HORS_REPLIQUE le refuse là où le rôle `proprietaire` manque. Joué ENTIER,
-- en une transaction qui s'annule (`begin` … `rollback`), par psql sous le super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/refusSansNomDeFichier.sql
-- Sans la migration (aucun des six corps ne porte son nom), une ligne dit que l'essai attend, et une autre que le défaut se
-- reproduit : le refus d'hier nomme la pièce par son fichier. À rejouer après toute migration qui touche
-- `garder_vente_d_un_dossier_bascule`, `garder_exemplaire_d_une_source`, `citer_piece_de_facture_reprise`,
-- `retirer_piece_de_facture_reprise`, `garder_reglement_d_une_piece_reprise`, `garder_piece_d_une_facture_reprise`, ou les
-- colonnes `date_piece` et `montant_ttc` de `pieces`.
--
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `14100000-0000-4000-8000`), en trésorerie, redevable,
-- basculé ; sa date de reprise des factures, le premier jour du mois de Paris ; quatre factures reprises de l'ancien logiciel
-- (R-141-1 à R-141-3 à un taux, R-141-4 à deux) ; une facture de l'application, validée et source de sa vente (F2026-1411, par la
-- porte de la restauration) ; des pièces de vente dont chaque fichier porte le jeton `jeton141` — PA (120 €, le 20/02/2026), PB
-- (60 €, le 05/03/2026), PC (ni date ni montant), PD (−100 €), PE (1 234 567,89 €), PZ (0 €), PS (que le pont rattache à F2026-1411
-- par Super PDP), PX (dont l'identité dit l'autre nature), PG (exemplaire de F2026-1411), PF (figée par une écriture validée de
-- 2026), PQ et PR (payées avant la reprise) ; trois mouvements à traiter (la veille de la reprise, le jour de la reprise, un débit
-- du 20/03/2026). Chaque refus attendu est écrit EN TOUTES LETTRES, la date de la reprise exceptée (elle suit le mois où l'essai
-- se joue), jamais recomposé comme la fonction le compose : l'essai ne recopie pas la règle qu'il juge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne prouve
-- plus rien.

begin;

create temp table rf_verdict (rang serial, controle text, observe text, ok boolean);
create temp table rf_mutation (rang serial, mutation text, observe text, mord boolean);
-- Chaque refus rendu, pour le contrôle qui les relit tous : aucun fichier.
create temp table rf_rendu (rendu text);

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
    insert into rf_rendu values (v_issue);
  end if;
  return v_issue;
end $$;

-- Sous la préparée n° 205 (`refus_sans_numero_de_reprise`, PATIENTSQL-Q3 (A), qui suppose celle-ci ; son nom dans le corps de
-- `citer_piece_de_facture_reprise`), les refus de ses trois fonctions nomment la facture reprise par sa date d'émission et son
-- montant TTC : les quatre factures reprises du jeu, émises le 01/02/2026, en toutes lettres ; sans elle, les mots d'hier.
-- refusSansNumeroDeReprise.sql éprouve la 205 elle-même.
create function pg_temp.sous_la_205(p_attendu text) returns text language sql stable as $$
  select case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)')
                                                   and position('refus_sans_numero_de_reprise' in p.prosrc) > 0)
    then replace(replace(replace(replace(p_attendu,
           'facture reprise R-141-1', 'facture reprise du 01/02/2026 (120,00 €)'), 'facture reprise R-141-2', 'facture reprise du 01/02/2026 (60,00 €)'),
           'facture reprise R-141-3', 'facture reprise du 01/02/2026 (120,00 €)'), 'facture reprise R-141-4', 'facture reprise du 01/02/2026 (230,00 €)')
    else p_attendu end
$$;

-- Sous la 205, trois des six fonctions portent les corps qu'elle pose, rien d'autre ne change : leurs empreintes, en toutes
-- lettres, à la place de celles de la 141.
create function pg_temp.empreintes_sous_la_205(p_attendu text) returns text language sql stable as $$
  select case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)')
                                                   and position('refus_sans_numero_de_reprise' in p.prosrc) > 0)
    then replace(replace(replace(p_attendu,
           ':7cc303cf321e972a978e1c12caa6db17:', ':ff5a50d77c85d740f8dc683b6c7e26dc:'),
           ':95c91bf6e7d79ba795b9d3cb6790ad8a:', ':c94a41b062a08e3775157d59b0235058:'),
           ':e7f1a5a6c3743839e0922ab9d46245ac:', ':3497c53b5f8ac79e325d6510d2a39fc2:')
    else p_attendu end
$$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into rf_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

-- Une mutation : une des six fonctions falsifiée (un remplacement dans son texte, l'ancre exigée), puis le geste rejoué, dans une
-- sous-transaction annulée.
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
  d constant text := '14100000-0000-4000-8000-0000000000d1';
  -- La date de reprise : le premier jour du mois de Paris, comme pieceDUneFactureReprise.sql (la bascule du dossier, posée à son
  -- insertion, maintenant, la précède).
  reprise constant date := date_trunc('month', now() at time zone 'Europe/Paris')::date;
  le_jour constant text := to_char(date_trunc('month', now() at time zone 'Europe/Paris')::date, 'DD/MM/YYYY');
  lot constant text := '[
    {"numero": "R-141-1", "type": "facture", "date_emission": "2026-02-01", "tiers_nom": "Client 141 A", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 100, "montant_tva": 20, "montant_ttc": 120,
     "lignes": [{"designation": "Prestation", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20}], "transmise_par": "pdf"},
    {"numero": "R-141-2", "type": "facture", "date_emission": "2026-02-01", "tiers_nom": "Client 141 B", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 50, "montant_tva": 10, "montant_ttc": 60,
     "lignes": [{"designation": "Séance", "quantite": 1, "prix_unitaire_ht": 50, "taux_tva": 20}], "transmise_par": "pdf"},
    {"numero": "R-141-3", "type": "facture", "date_emission": "2026-02-01", "tiers_nom": "Client 141 C", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 100, "montant_tva": 20, "montant_ttc": 120,
     "encaisse_avant_reprise": 0, "encaisse_par_taux": [{"taux": 20, "encaisse": 0}],
     "lignes": [{"designation": "Prestation", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20}], "transmise_par": "pdf"},
    {"numero": "R-141-4", "type": "facture", "date_emission": "2026-02-01", "tiers_nom": "Client 141 D", "type_client": "non_assujetti",
     "nature_operation": "services", "option_debits": false, "montant_ht": 200, "montant_tva": 30, "montant_ttc": 230,
     "encaisse_avant_reprise": 0, "encaisse_par_taux": [{"taux": 20, "encaisse": 0}, {"taux": 10, "encaisse": 0}],
     "lignes": [{"designation": "Prestation A", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 20},
                {"designation": "Prestation B", "quantite": 1, "prix_unitaire_ht": 100, "taux_tva": 10}], "transmise_par": "pdf"}]';
  -- Les gestes, aux identifiants de l'essai.
  r1 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '14100000-0000-4000-8000-0000000000d1' and f.numero = 'R-141-1')$q$;
  r2 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '14100000-0000-4000-8000-0000000000d1' and f.numero = 'R-141-2')$q$;
  r3 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '14100000-0000-4000-8000-0000000000d1' and f.numero = 'R-141-3')$q$;
  r4 constant text := $q$(select f.id from factures_emises f where f.dossier_id = '14100000-0000-4000-8000-0000000000d1' and f.numero = 'R-141-4')$q$;
  citer_pa constant text := format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r1, '14100000-0000-4000-8000-0000000000b1');
  citer_pf constant text := format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r1, '14100000-0000-4000-8000-0000000000ba');
  valider constant text := 'update pieces set statut = ''validee'' where id = ''14100000-0000-4000-8000-0000000000';
  marquees integer := (select count(*) from pg_proc p where p.oid in (
      to_regprocedure('public.garder_vente_d_un_dossier_bascule()'), to_regprocedure('public.garder_exemplaire_d_une_source()'),
      to_regprocedure('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)'), to_regprocedure('public.retirer_piece_de_facture_reprise(uuid, uuid)'),
      to_regprocedure('public.garder_reglement_d_une_piece_reprise()'), to_regprocedure('public.garder_piece_d_une_facture_reprise()'))
    and position('refus_sans_nom_de_fichier' in p.prosrc) > 0);
  b1 text; b4 text; b6 text; b7 text; c1 text; d1 text; d3 text; e1 text; f1 text; g1 text; g3 text; issue text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai supprime une pièce et ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;

  -- ══ Le jeu ══
  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, ventes_par_les_factures, statut_tva, siret,
                        adresse, forme_juridique, denomination_imprimee)
    values (d::uuid, 'ESSAI REFUS SANS NOM DE FICHIER', cabinet, 'tresorerie', '455000', true, 'redevable', '12345678200010',
            'ESSAI 141 ADRESSE', '5710', 'ESSAI 141 SOCIÉTÉ');
  insert into pieces (id, dossier_id, storage_path, nom_fichier, storage_hash, type_piece, statut, date_piece, montant_ht, montant_tva,
                      montant_ttc, source, superpdp_invoice_id, identite_numero, identite_siren_vendeur, identite_date, identite_nature) values
    ('14100000-0000-4000-8000-0000000000b1', d::uuid, d || '/essai-141-jeton141-a.pdf', 'essai-141-jeton141-a.pdf', repeat('1', 64), 'vente', 'a_valider', '2026-02-20', 100, 20, 120, 'upload', null, null, null, null, null),
    ('14100000-0000-4000-8000-0000000000b2', d::uuid, d || '/essai-141-jeton141-b.pdf', 'essai-141-jeton141-b.pdf', repeat('2', 64), 'vente', 'a_valider', '2026-03-05', 50, 10, 60, 'upload', null, null, null, null, null),
    ('14100000-0000-4000-8000-0000000000b3', d::uuid, d || '/essai-141-jeton141-c.pdf', 'essai-141-jeton141-c.pdf', repeat('3', 64), 'vente', 'a_valider', null, null, null, null, 'upload', null, null, null, null, null),
    ('14100000-0000-4000-8000-0000000000b4', d::uuid, d || '/essai-141-jeton141-d.pdf', 'essai-141-jeton141-d.pdf', repeat('4', 64), 'vente', 'a_valider', '2026-03-10', -100, 0, -100, 'upload', null, null, null, null, null),
    ('14100000-0000-4000-8000-0000000000b5', d::uuid, d || '/essai-141-jeton141-e.pdf', 'essai-141-jeton141-e.pdf', repeat('5', 64), 'vente', 'a_valider', '2026-01-31', 1234567.89, 0, 1234567.89, 'upload', null, null, null, null, null),
    ('14100000-0000-4000-8000-0000000000b6', d::uuid, d || '/essai-141-jeton141-z.pdf', 'essai-141-jeton141-z.pdf', repeat('6', 64), 'vente', 'a_valider', '2026-04-02', 0, 0, 0, 'upload', null, null, null, null, null),
    ('14100000-0000-4000-8000-0000000000b7', d::uuid, d || '/essai-141-jeton141-s.pdf', 'essai-141-jeton141-s.pdf', repeat('7', 64), 'vente', 'a_valider', '2026-03-14', 50, 10, 60, 'superpdp', 141001, null, null, null, null),
    ('14100000-0000-4000-8000-0000000000b8', d::uuid, d || '/essai-141-jeton141-x.pdf', 'essai-141-jeton141-x.pdf', repeat('8', 64), 'vente', 'a_valider', '2026-03-15', 50, 10, 60, 'superpdp', null, 'F2026-1411', '123456782', '2026-03-14', 'avoir'),
    ('14100000-0000-4000-8000-0000000000ba', d::uuid, d || '/essai-141-jeton141-f.pdf', 'essai-141-jeton141-f.pdf', repeat('a', 64), 'vente', 'a_valider', '2026-02-10', 50, 0, 50, 'upload', null, null, null, null, null),
    ('14100000-0000-4000-8000-0000000000bb', d::uuid, d || '/essai-141-jeton141-q.pdf', 'essai-141-jeton141-q.pdf', repeat('b', 64), 'vente', 'a_valider', '2026-02-12', 100, 20, 120, 'upload', null, null, null, null, null),
    ('14100000-0000-4000-8000-0000000000bc', d::uuid, d || '/essai-141-jeton141-r.pdf', 'essai-141-jeton141-r.pdf', repeat('c', 64), 'vente', 'a_valider', '2026-02-13', 200, 30, 230, 'upload', null, null, null, null, null);
  insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, piece_id, reglement_groupe) values
    ('14100000-0000-4000-8000-0000000000e1', d::uuid, reprise - 1, 'ESSAI 141 VEILLE', 120, 'non_rapprochee', null, false),
    ('14100000-0000-4000-8000-0000000000e2', d::uuid, reprise, 'ESSAI 141 REPRISE', 120, 'non_rapprochee', null, false),
    ('14100000-0000-4000-8000-0000000000e3', d::uuid, '2026-02-15', 'ESSAI 141 PAIEMENT Q', 120, 'rapprochee', '14100000-0000-4000-8000-0000000000bb', false),
    ('14100000-0000-4000-8000-0000000000e4', d::uuid, '2026-02-16', 'ESSAI 141 PAIEMENT R', 30, 'rapprochee', '14100000-0000-4000-8000-0000000000bc', false),
    ('14100000-0000-4000-8000-0000000000e5', d::uuid, '2026-03-20', 'ESSAI 141 DEBIT', 60, 'non_rapprochee', null, false);
  -- Sous la session du chef (le super-administrateur) : la reprise et son lot ; par la porte de la restauration, la facture source,
  -- son exemplaire et l'écriture validée qui fige PF.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
  perform fixer_reprise_des_factures(d::uuid, reprise);
  perform importer_factures(d::uuid, '{"format": "csv"}'::jsonb, lot::jsonb);
  insert into factures_emises (id, dossier_id, numero, statut, type, facture_origine_id, date_emission, tiers_nom, montant_ht, montant_tva,
                               montant_ttc, emetteur_siret, validated_at, source_de_la_vente, superpdp_invoice_id)
    values ('14100000-0000-4000-8000-0000000000f1', d::uuid, 'F2026-1411', 'validee', 'facture', null, '2026-03-14', 'CLIENT ESSAI 141',
            50, 10, 60, '12345678200010', '2026-03-14 10:00:00+00', true, 141001);
  insert into pieces (id, dossier_id, storage_path, nom_fichier, storage_hash, type_piece, statut, date_piece, montant_ht, montant_tva,
                      montant_ttc, facture_id)
    values ('14100000-0000-4000-8000-0000000000b9', d::uuid, d || '/essai-141-jeton141-g.pdf', 'essai-141-jeton141-g.pdf', repeat('9', 64),
            'vente', 'a_valider', '2026-03-14', 50, 10, 60, '14100000-0000-4000-8000-0000000000f1');
  insert into ecritures_brouillon (id, dossier_id, piece_id, date, compte, libelle, montant, sens, statut, valide_le, journal_code,
                                   numero_ecriture, piece_ref, piece_date, compte_lib)
    values ('14100000-0000-4000-8000-0000000000c1', d::uuid, '14100000-0000-4000-8000-0000000000ba', '2026-02-10', '706000', 'ESSAI 141 PF',
            50, 'credit', 'validee', now(), 'VE', 1, 'ESSAI 141 PF', '2026-02-10', 'Prestations');
  reset role;
  perform set_config('request.jwt.claims', '', true);

  if marquees = 0 then
    perform pg_temp.verdict('0. EN ATTENTE de la préparée n° 141 refus_sans_nom_de_fichier (PATIENTSQL-Q2)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    issue := pg_temp.joue(null, valider || 'b3''');
    perform pg_temp.verdict('0b. sans elle, le défaut se reproduit : le refus d''hier nomme la pièce par son fichier', issue,
      issue = '23514 Désignez la pièce « essai-141-jeton141-c.pdf » exemplaire de sa facture, ou déclarez-la vente hors des factures de l''application, avant de la valider : les factures de ce dossier sont la source de leurs ventes.');
    return;
  end if;
  if marquees <> 6 then
    perform pg_temp.verdict('0. la préparée n° 141 en partie seulement : ' || marquees || ' des six fonctions portent son nom', 'en partie', false);
    return;
  end if;

  -- ══ RF-A. Le catalogue ══
  perform pg_temp.verdict('RF-A1. les six fonctions contournent la RLS, leur chemin fixé, aux empreintes de la n° 141, aux droits d''hier (citer et retirer à authenticated, les gardes à personne ; anon à aucune)',
    (select string_agg(p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
                       || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text,
                       ' ' order by p.proname collate "C")
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('garder_vente_d_un_dossier_bascule', 'garder_exemplaire_d_une_source',
         'citer_piece_de_facture_reprise', 'retirer_piece_de_facture_reprise', 'garder_reglement_d_une_piece_reprise', 'garder_piece_d_une_facture_reprise')),
    (select string_agg(p.proname || ':' || p.prosecdef::text || ':' || array_to_string(p.proconfig, ',') || ':' || md5(replace(p.prosrc, chr(13), ''))
                       || ':' || has_function_privilege('authenticated', p.oid, 'execute')::text || ':' || has_function_privilege('anon', p.oid, 'execute')::text,
                       ' ' order by p.proname collate "C")
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('garder_vente_d_un_dossier_bascule', 'garder_exemplaire_d_une_source',
         'citer_piece_de_facture_reprise', 'retirer_piece_de_facture_reprise', 'garder_reglement_d_une_piece_reprise', 'garder_piece_d_une_facture_reprise'))
    = pg_temp.empreintes_sous_la_205('citer_piece_de_facture_reprise:true:search_path=public:7cc303cf321e972a978e1c12caa6db17:true:false'
      || ' garder_exemplaire_d_une_source:true:search_path=public:a3b3d9eff065c070704a7a9312809392:false:false'
      || ' garder_piece_d_une_facture_reprise:true:search_path=public:95c91bf6e7d79ba795b9d3cb6790ad8a:false:false'
      || ' garder_reglement_d_une_piece_reprise:true:search_path=public:e7f1a5a6c3743839e0922ab9d46245ac:false:false'
      || ' garder_vente_d_un_dossier_bascule:true:search_path=public:5e276c103fe3cdf9cae365c1477cf759:false:false'
      || ' retirer_piece_de_facture_reprise:true:search_path=public:c6d773f1915d172f00c473340d08e0cb:true:false'));

  -- ══ RF-B. G3 : la pièce de vente d'un dossier basculé, telle qu'elle serait ══
  b1 := pg_temp.joue(null, valider || 'b7''');
  perform pg_temp.verdict('RF-B1. le pont la rattache à F2026-1411 qu''elle ne désigne pas : sa date et son montant', b1,
    b1 = '23514 La pièce du 14/03/2026 (60,00 €) est la facture F2026-1411 émise dans l''application, revenue comme pièce : désignez-la exemplaire de cette facture avant de la valider.');
  issue := pg_temp.joue(null, valider || 'b8''');
  perform pg_temp.verdict('RF-B2. ses preuves se contredisent (son identité dit l''autre nature)', issue,
    issue = '23514 Les preuves de la pièce du 15/03/2026 (60,00 €) se contredisent — elle porte plusieurs factures émises, ou une autre nature que la facture que son numéro désigne : vérifiez-la sur la plateforme avant de la valider.');
  issue := pg_temp.joue(null, valider || 'b3''');
  perform pg_temp.verdict('RF-B3. ni désignée ni déclarée, ni date ni montant : « sans date », sans parenthèses', issue,
    issue = '23514 Désignez la pièce sans date exemplaire de sa facture, ou déclarez-la vente hors des factures de l''application, avant de la valider : les factures de ce dossier sont la source de leurs ventes.');
  b4 := pg_temp.joue(null, valider || 'b4''');
  perform pg_temp.verdict('RF-B4. un montant négatif, précédé du moins typographique', b4,
    b4 = '23514 Désignez la pièce du 10/03/2026 (−100,00 €) exemplaire de sa facture, ou déclarez-la vente hors des factures de l''application, avant de la valider : les factures de ce dossier sont la source de leurs ventes.');
  issue := pg_temp.joue(null, valider || 'b5''');
  perform pg_temp.verdict('RF-B5. un grand montant, sans séparateur ni point : « (1234567,89 €) »', issue,
    issue = '23514 Désignez la pièce du 31/01/2026 (1234567,89 €) exemplaire de sa facture, ou déclarez-la vente hors des factures de l''application, avant de la valider : les factures de ce dossier sont la source de leurs ventes.');
  b6 := pg_temp.joue(null, valider || 'b6''');
  perform pg_temp.verdict('RF-B6. un montant de zéro : pas lu, sa date seule', b6,
    b6 = '23514 Désignez la pièce du 02/04/2026 exemplaire de sa facture, ou déclarez-la vente hors des factures de l''application, avant de la valider : les factures de ce dossier sont la source de leurs ventes.');
  b7 := pg_temp.joue(null, 'update pieces set statut = ''validee'', date_piece = ''2026-02-01'', montant_ttc = 42 where id = ''14100000-0000-4000-8000-0000000000b4''');
  perform pg_temp.verdict('RF-B7. la pièce telle qu''elle serait : la date et le montant que la mise à jour lui donne', b7,
    b7 = '23514 Désignez la pièce du 01/02/2026 (42,00 €) exemplaire de sa facture, ou déclarez-la vente hors des factures de l''application, avant de la valider : les factures de ce dossier sont la source de leurs ventes.');
  issue := pg_temp.joue(format('select declarer_vente_hors_des_factures(%L, %L)', d, '14100000-0000-4000-8000-0000000000b2'), valider || 'b2''');
  perform pg_temp.verdict('RF-B8. le contrôle positif : déclarée vente hors des factures, elle se valide', issue, issue = 'OK');

  -- ══ RF-C. G4 : l'exemplaire d'une facture source ne justifie aucun mouvement ══
  c1 := pg_temp.joue(null, 'update lignes_bancaires set piece_id = ''14100000-0000-4000-8000-0000000000b9'', statut = ''rapprochee'' where id = ''14100000-0000-4000-8000-0000000000e5''');
  perform pg_temp.verdict('RF-C1. l''exemplaire de F2026-1411 rapproché d''un débit : sa date et son montant', c1,
    c1 = '23514 La pièce du 14/03/2026 (60,00 €) est l''exemplaire de la facture F2026-1411, source de sa vente : la vente se règle et s''écrit par sa facture et ses encaissements.');
  issue := pg_temp.joue(null, 'update lignes_bancaires set piece_id = ''14100000-0000-4000-8000-0000000000b2'', statut = ''rapprochee'' where id = ''14100000-0000-4000-8000-0000000000e5''');
  perform pg_temp.verdict('RF-C2. le contrôle positif : une pièce que rien ne désigne se rapproche', issue, issue = 'OK');

  -- ══ RF-D. La citation de l'original d'une facture reprise ══
  d1 := pg_temp.joue(citer_pa, format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r1, '14100000-0000-4000-8000-0000000000b2'));
  perform pg_temp.verdict('RF-D1. la facture cite déjà une pièce : la pièce CITÉE (PA), par sa date et son montant', d1,
    d1 = pg_temp.sous_la_205('23514 La facture reprise R-141-1 cite déjà la pièce du 20/02/2026 (120,00 €) : retirer ce lien d''abord.'));
  issue := pg_temp.joue(null, format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r1, '14100000-0000-4000-8000-0000000000b9'));
  perform pg_temp.verdict('RF-D2. l''exemplaire d''une facture de l''application', issue,
    issue = '23514 La pièce du 14/03/2026 (60,00 €) est l''exemplaire de la facture F2026-1411 de l''application : elle n''est pas l''original d''une facture reprise.');
  d3 := pg_temp.joue(citer_pa, format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r2, '14100000-0000-4000-8000-0000000000b1'));
  perform pg_temp.verdict('RF-D3. une pièce déjà l''original d''une autre facture reprise', d3,
    d3 = pg_temp.sous_la_205('23514 La pièce du 20/02/2026 (120,00 €) est déjà l''original de la facture reprise R-141-1 : une pièce n''est l''original que d''une facture reprise.'));
  issue := pg_temp.joue('update lignes_bancaires set piece_id = ''14100000-0000-4000-8000-0000000000b2'', statut = ''rapprochee'' where id = ''14100000-0000-4000-8000-0000000000e2''',
    format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r2, '14100000-0000-4000-8000-0000000000b2'));
  perform pg_temp.verdict('RF-D4. une pièce réglée le jour de la reprise', issue,
    issue = pg_temp.sous_la_205('23514 La pièce du 05/03/2026 (60,00 €) est réglée le ' || le_jour || ', à la date de reprise des factures (le ' || le_jour
      || ') ou après : ce règlement passe par le registre de la facture reprise R-141-2. Défaire d''abord ce rapprochement.'));
  issue := pg_temp.joue(format('select enregistrer_encaissement(%L, %s, %L, 10, ''virement'', null, ''[{"taux": 20, "montant": 10}]''::jsonb)', d, r3, reprise),
    format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r3, '14100000-0000-4000-8000-0000000000bb'));
  perform pg_temp.verdict('RF-D5. un taux : la pièce a reçu 120 avant la reprise, le registre 10 — ensemble, plus que la facture', issue,
    issue = pg_temp.sous_la_205('23514 La pièce du 12/02/2026 (120,00 €) a reçu 120,00 € avant la reprise, et le registre de la facture reprise R-141-3 en a déjà reçu 10,00 € : ensemble, ils dépassent ce qu''elle porte (120,00 €, nette de ses avoirs), et la même vente compterait deux fois. Retirer d''abord ces encaissements, ou citer une autre pièce.'));
  issue := pg_temp.joue(format('select enregistrer_encaissement(%L, %s, %L, 10, ''virement'', null, ''[{"taux": 20, "montant": 10}]''::jsonb)', d, r4, reprise),
    format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r4, '14100000-0000-4000-8000-0000000000bc'));
  perform pg_temp.verdict('RF-D6. deux taux : la pièce a reçu 30, l''import 0, le registre 10 — refusée plutôt que deviner', issue,
    issue = pg_temp.sous_la_205('23514 La pièce du 13/02/2026 (230,00 €) a reçu, avant la reprise, plus que l''import de la facture reprise R-141-4 n''en déclare encaissé, et la facture porte plusieurs taux de TVA : son registre, qui a déjà reçu des encaissements, ne saurait plus sur lesquels ce paiement a porté. Retirer d''abord ces encaissements, ou reprendre l''import en y déclarant, taux par taux, ce que la pièce a reçu.'));
  issue := pg_temp.joue(null, citer_pa);
  perform pg_temp.verdict('RF-D7. le contrôle positif : PA se cite', issue, issue = 'OK');

  -- ══ RF-E. Le retrait du lien ══
  e1 := pg_temp.joue(citer_pf, format('select retirer_piece_de_facture_reprise(%L, %s)', d, r1));
  perform pg_temp.verdict('RF-E1. la pièce figée par une écriture validée garde son lien', e1,
    e1 = '23514 La pièce du 10/02/2026 (50,00 €) justifie une écriture validée de l''exercice 2026 : le lien qui la cite ne se retire plus.');
  issue := pg_temp.joue(citer_pa, format('select retirer_piece_de_facture_reprise(%L, %s)', d, r1));
  perform pg_temp.verdict('RF-E2. le contrôle positif : le lien de PA se retire', issue, issue = 'OK');

  -- ══ RF-F. Les règlements de l'original ══
  f1 := pg_temp.joue(citer_pa, 'update lignes_bancaires set piece_id = ''14100000-0000-4000-8000-0000000000b1'', statut = ''rapprochee'' where id = ''14100000-0000-4000-8000-0000000000e2''');
  perform pg_temp.verdict('RF-F1. l''original rapproché d''un mouvement du jour de la reprise', f1,
    f1 = pg_temp.sous_la_205('23514 La pièce du 20/02/2026 (120,00 €) est l''original de la facture reprise R-141-1 : ses règlements datés de la reprise des factures (le '
      || le_jour || ') ou d''après passent par le registre de la facture, et le règlement du ' || le_jour || ' ne la cite pas.'));
  issue := pg_temp.joue(citer_pa, 'update lignes_bancaires set piece_id = ''14100000-0000-4000-8000-0000000000b1'', statut = ''rapprochee'' where id = ''14100000-0000-4000-8000-0000000000e1''');
  perform pg_temp.verdict('RF-F2. le contrôle positif : rapproché d''un mouvement de la veille', issue, issue = 'OK');

  -- ══ RF-G. L'original lui-même, tel qu'il était ══
  g1 := pg_temp.joue(citer_pa, 'delete from pieces where id = ''14100000-0000-4000-8000-0000000000b1''');
  perform pg_temp.verdict('RF-G1. l''original ne se supprime pas tant que le lien vit', g1,
    g1 = pg_temp.sous_la_205('23514 La pièce du 20/02/2026 (120,00 €) est l''original de la facture reprise R-141-1 : retirer ce lien avant de la supprimer.'));
  issue := pg_temp.joue(citer_pa, 'update pieces set type_piece = ''achat'' where id = ''14100000-0000-4000-8000-0000000000b1''');
  perform pg_temp.verdict('RF-G2. l''original ne change pas de nature', issue,
    issue = pg_temp.sous_la_205('23514 La pièce du 20/02/2026 (120,00 €) est l''original de la facture reprise R-141-1 : elle reste une pièce de vente de son dossier, exemplaire d''aucune facture de l''application. Retirer ce lien d''abord.'));
  g3 := pg_temp.joue(citer_pa, 'update pieces set type_piece = ''achat'', date_piece = ''2026-05-05'', montant_ttc = 99 where id = ''14100000-0000-4000-8000-0000000000b1''');
  perform pg_temp.verdict('RF-G3. … nommé tel qu''il était, pas par la date ni le montant que la mise à jour lui donnerait', g3,
    g3 = pg_temp.sous_la_205('23514 La pièce du 20/02/2026 (120,00 €) est l''original de la facture reprise R-141-1 : elle reste une pièce de vente de son dossier, exemplaire d''aucune facture de l''application. Retirer ce lien d''abord.'));

  -- ══ RF-H. Aucun refus rendu ne porte un fichier ══
  perform pg_temp.verdict('RF-H1. ni « jeton141 », ni « essai-141 », ni « .pdf », ni guillemets dans les dix-neuf refus rendus (les quatorze des six fonctions)',
    (select count(*) || ' refus rendus, ' || count(*) filter (where r.rendu ~ '(jeton141|essai-141|\.pdf|«|»)') || ' qui en portent' from rf_rendu r),
    (select count(*) = 19 and count(*) filter (where r.rendu like '23514 %') = 19
            and count(*) filter (where r.rendu ~ '(jeton141|essai-141|\.pdf|«|»)') = 0 from rf_rendu r));

  -- ══ Les mutations ══
  issue := pg_temp.mute('public.garder_vente_d_un_dossier_bascule()', $a$case when new.date_piece is null then 'sans date' else 'du ' || to_char(new.date_piece, 'DD/MM/YYYY') end$a$,
    'new.nom_fichier', null, valider || 'b7''');
  insert into rf_mutation (mutation, observe, mord) values ('M1 — G3 : le fichier de nouveau à la place de la date (RF-B1)',
    issue, issue is distinct from b1 and issue like '23514 La pièce essai-141-jeton141-s.pdf (60,00 €) est la facture F2026-1411 %');
  issue := pg_temp.mute('public.garder_vente_d_un_dossier_bascule()', $a$to_char(new.date_piece, 'DD/MM/YYYY')$a$, $a$to_char(old.date_piece, 'DD/MM/YYYY')$a$,
    null, 'update pieces set statut = ''validee'', date_piece = ''2026-02-01'', montant_ttc = 42 where id = ''14100000-0000-4000-8000-0000000000b4''');
  insert into rf_mutation (mutation, observe, mord) values ('M2 — G3 : la date d''avant la mise à jour (RF-B7)',
    issue, issue is distinct from b7 and issue like '23514 Désignez la pièce du 10/03/2026 (42,00 €) exemplaire %');
  issue := pg_temp.mute('public.garder_vente_d_un_dossier_bascule()', $a$case when new.montant_ttc < 0 then '−' else '' end$a$, $a$''$a$, null, valider || 'b4''');
  insert into rf_mutation (mutation, observe, mord) values ('M3 — G3 : le signe d''un montant négatif perdu (RF-B4)',
    issue, issue is distinct from b4 and issue like '23514 Désignez la pièce du 10/03/2026 (100,00 €) %');
  issue := pg_temp.mute('public.garder_vente_d_un_dossier_bascule()', $a$coalesce(new.montant_ttc, 0) = 0$a$, $a$new.montant_ttc is null$a$, null, valider || 'b6''');
  insert into rf_mutation (mutation, observe, mord) values ('M4 — G3 : un montant de zéro dit comme lu (RF-B6)',
    issue, issue is distinct from b6 and issue like '23514 Désignez la pièce du 02/04/2026 (0,00 €) %');
  issue := pg_temp.mute('public.garder_exemplaire_d_une_source()', $a$'du ' || to_char(p.date_piece, 'DD/MM/YYYY')$a$, 'p.nom_fichier', null,
    'update lignes_bancaires set piece_id = ''14100000-0000-4000-8000-0000000000b9'', statut = ''rapprochee'' where id = ''14100000-0000-4000-8000-0000000000e5''');
  insert into rf_mutation (mutation, observe, mord) values ('M5 — G4 : le fichier de nouveau (RF-C1)',
    issue, issue is distinct from c1 and issue like '23514 La pièce essai-141-jeton141-g.pdf (60,00 €) est l''exemplaire %');
  issue := pg_temp.mute('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)', $a$'du ' || to_char(p.date_piece, 'DD/MM/YYYY')$a$, 'p.nom_fichier', citer_pa,
    format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r1, '14100000-0000-4000-8000-0000000000b2'));
  insert into rf_mutation (mutation, observe, mord) values ('M6 — la citation : le fichier de la pièce citée de nouveau (RF-D1)',
    issue, issue is distinct from d1 and issue = pg_temp.sous_la_205('23514 La facture reprise R-141-1 cite déjà la pièce essai-141-jeton141-a.pdf (120,00 €) : retirer ce lien d''abord.'));
  issue := pg_temp.mute('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)', $a$replace(to_char(abs(v_piece.montant_ttc), 'FM999999999990.00'), '.', ',')$a$,
    $a$to_char(abs(v_piece.montant_ttc), 'FM999999999990.00')$a$, citer_pa, format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r2, '14100000-0000-4000-8000-0000000000b1'));
  insert into rf_mutation (mutation, observe, mord) values ('M7 — la citation : le point décimal au lieu de la virgule (RF-D3)',
    issue, issue is distinct from d3 and issue like '23514 La pièce du 20/02/2026 (120.00 €) est déjà l''original %');
  issue := pg_temp.mute('public.citer_piece_de_facture_reprise(uuid, uuid, uuid)', $a$'du ' || to_char(v_piece.date_piece, 'DD/MM/YYYY')$a$, 'v_piece.nom_fichier', citer_pa,
    format('select citer_piece_de_facture_reprise(%L, %s, %L)', d, r2, '14100000-0000-4000-8000-0000000000b1'));
  insert into rf_mutation (mutation, observe, mord) values ('M8 — la citation : le fichier de la pièce de nouveau (RF-D3)',
    issue, issue is distinct from d3 and issue like '23514 La pièce essai-141-jeton141-a.pdf (120,00 €) est déjà l''original %');
  issue := pg_temp.mute('public.retirer_piece_de_facture_reprise(uuid, uuid)', $a$'du ' || to_char(p.date_piece, 'DD/MM/YYYY')$a$, 'p.nom_fichier', citer_pf,
    format('select retirer_piece_de_facture_reprise(%L, %s)', d, r1));
  insert into rf_mutation (mutation, observe, mord) values ('M9 — le retrait : le fichier de nouveau (RF-E1)',
    issue, issue is distinct from e1 and issue like '23514 La pièce essai-141-jeton141-f.pdf (50,00 €) justifie %');
  issue := pg_temp.mute('public.garder_reglement_d_une_piece_reprise()', $a$'du ' || to_char(p.date_piece, 'DD/MM/YYYY')$a$, 'p.nom_fichier', citer_pa,
    'update lignes_bancaires set piece_id = ''14100000-0000-4000-8000-0000000000b1'', statut = ''rapprochee'' where id = ''14100000-0000-4000-8000-0000000000e2''');
  insert into rf_mutation (mutation, observe, mord) values ('M10 — les règlements : le fichier de nouveau (RF-F1)',
    issue, issue is distinct from f1 and issue like '23514 La pièce essai-141-jeton141-a.pdf (120,00 €) est l''original %');
  issue := pg_temp.mute('public.garder_piece_d_une_facture_reprise()', $a$'du ' || to_char(old.date_piece, 'DD/MM/YYYY')$a$, 'old.nom_fichier', citer_pa,
    'delete from pieces where id = ''14100000-0000-4000-8000-0000000000b1''');
  insert into rf_mutation (mutation, observe, mord) values ('M11 — l''original : le fichier de nouveau (RF-G1)',
    issue, issue is distinct from g1 and issue like '23514 La pièce essai-141-jeton141-a.pdf (120,00 €) est l''original %');
  issue := pg_temp.mute('public.garder_piece_d_une_facture_reprise()', $a$to_char(old.date_piece, 'DD/MM/YYYY')$a$, $a$to_char(new.date_piece, 'DD/MM/YYYY')$a$, citer_pa,
    'update pieces set type_piece = ''achat'', date_piece = ''2026-05-05'', montant_ttc = 99 where id = ''14100000-0000-4000-8000-0000000000b1''');
  insert into rf_mutation (mutation, observe, mord) values ('M12 — l''original : la date que la mise à jour lui donnerait (RF-G3)',
    issue, issue is distinct from g3 and issue like '23514 La pièce du 05/05/2026 (120,00 €) est l''original %');
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from rf_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from rf_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from rf_verdict) || ' en faute / ' || (select count(*) from rf_verdict) || ' ; '
  || (select count(*) filter (where mord) from rf_mutation) || ' mutations sur ' || (select count(*) from rf_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
