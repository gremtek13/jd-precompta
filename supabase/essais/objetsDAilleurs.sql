-- objetsDAilleurs.sql — LES FONCTIONS APPELÉES PAR L'IDENTIFIANT D'UN OBJET D'AILLEURS (relecture adverse, 01/12/2026),
-- SUR UNE RÉPLIQUE SEULEMENT.
--
-- Par psql -f, sur la base `mere` : le semis retire puis repose les contraintes CHECK des tables de public
-- (reposées NOT VALID, l'écriture des fonctions jugée comme en production) et désactive les déclencheurs le temps du semis ;
-- le tout dans UNE transaction annulée à la fin. Rien ne se joue en production (la garde de tête refuse la base `postgres`).
--
-- La question : une fonction exécutable par `authenticated` qui reçoit l'identifiant d'un OBJET (une pièce, une facture, un
-- mouvement…) refuse-t-elle l'objet d'un AUTRE dossier, même quand le dossier passé en premier paramètre est bien le sien, et
-- sans rien apprendre à l'appelant ? Les 119 fonctions dont le premier paramètre est un dossier ont été éprouvées sur un autre
-- dossier (30/11/2026) ; ici, le dossier est le SIEN, l'objet celui d'ailleurs.
--
-- La boucle part de `pg_proc` : toute fonction de public exécutable par `authenticated` qui porte un paramètre uuid ou uuid[]
-- autre que le dossier y entre d'elle-même. Chaque paramètre se résout vers sa table par `oda_cibles` (le nom du paramètre,
-- précisé par fonction au besoin) ; un paramètre qu'aucune cible ne résout et qu'aucune exception motivée ne couvre est EN FAUTE.
--
-- Pour chaque (fonction, paramètre, appelant), quatre appels, chacun dans une sous-transaction annulée :
--   propre     l'objet semé dans le dossier de l'appelant (`test`) — le TÉMOIN ;
--   voisin     l'objet semé dans un autre dossier du MÊME cabinet (non affecté au membre, sans accès du client) ;
--   etranger   l'objet semé dans un dossier d'un AUTRE cabinet ;
--   inexistant un identifiant qu'aucune ligne ne porte.
-- Le résultat (SQLSTATE, message, détail, indice, ou la valeur rendue) se compare, les identifiants passés remplacés par
-- `<objet>`. Verdicts :
--   FAUTE    l'objet d'ailleurs ne se comporte pas comme un objet inexistant (l'appelant apprend qu'il existe, ou la fonction
--            s'en sert), ou l'appel réussit en écrivant (l'empreinte de public change) ;
--   PROUVÉ   l'objet d'ailleurs se comporte comme l'inexistant, et le témoin autrement (la fonction distingue un objet du dossier) ;
--   AVEUGLE  les trois rendent la même chose : la fonction refuse avant de regarder l'objet (pour cet appelant, ou faute
--            d'arguments plausibles) ; compté, jamais une faute.
-- Trois appelants : le client d'essai, toutes ses cases cochées sur `test` (dossier basculé) ; le membre d'équipe d'essai,
-- affecté à `test` seul ; un chef du cabinet semé pour l'essai (pour lui, seul l'objet de l'autre cabinet est d'ailleurs ; le
-- chef réel de la réplique est super-administrateur, à qui tout est ouvert).
--
-- Sortie : une ligne par paramètre éprouvé, puis le bilan `OBJETS D'AILLEURS : n couples · f en faute · k faute(s) connue(s) ·
-- p prouvés · a aveugles · e exceptions · s sans cible · c connus sans cible · n fonctions` ; « 0 en faute » et « 0 sans cible » sont exigés
-- (`-v detail=1` montre ce que rendent les aveugles). Sur la réplique à 273 (01/12/2026) : 145 couples, 125 fonctions, 0 en faute,
-- 1 faute connue (ODA-Q1), 102 prouvés, 42 aveugles, 1 exception. Puis la section B (un client de deux sociétés) et son bilan
-- `DEUX SOCIÉTÉS : n sondes · 0 en faute` (928 sondes). Rejouer après toute migration qui crée une fonction exécutable par
-- `authenticated` ou touche une policy qu'un accès client ouvre.
--
-- 01/12/2026, ODA-Q1 (A) : la migration `transmission_d_ailleurs_introuvable` (277, en production depuis le 01/12/2026, par
-- l'outil) fait juger le droit par la recherche
-- de la transmission. La faute connue n'est comptée que tant que la base porte le corps d'avant : le marqueur `ODA-Q1` du corps
-- d'`abandonner_transmission` la retire de la liste, et le couple doit alors se PROUVER comme les autres (une faute de plus le
-- dirait EN FAUTE). Et `forfaits_relies(p_autre_lettre)` (274, `continuation_des_forfaits`) prend sa cible : sans elle, l'essai
-- était EN FAUTE à 275 (« sans cible ») avant comme après la migration. Sur une copie de la réplique à 275 : sans la migration,
-- 147 couples, 126 fonctions, 0 en faute, 1 faute connue, 102 prouvés, 44 aveugles, 0 sans cible ; avec elle, 0 faute connue,
-- 103 prouvés, le reste égal. Sur la réplique à 277 (la production du 01/12/2026, la migration appliquée par l'outil), la
-- faute connue tombée : 147 couples, 126 fonctions, 0 en faute, 0 faute connue, 103 prouvés, 44 aveugles, 1 exception, 0 sans
-- cible ; DEUX SOCIÉTÉS, 928 sondes, 0 en faute.
--
-- 01/01/2027, prep-12#1 : un paramètre sans cible ne se disait que par une ligne que le banc des préparées ne lisait pas, et la
-- production en portait déjà dix-huit (notes de frais, demandes, échéances de cotisation, relevé, sortie d'un bien… ; dix-sept
-- entrées, `enregistrer_note_de_frais` ayant deux signatures). Ils forment la liste fermée `oda_sans_cible_connus`, comptée au
-- bilan (« connus sans cible ») ; tout autre paramètre sans cible ni exception sort sous « *** EN FAUTE *** », que le banc lit.
-- Les paramètres des préparées y entrent sous condition : l'exception de la 12 (`p_identifiant_fichier`) et celles de la 20
-- (`p_compte`), la cible de la 15 (`p_affectation_id`). Sur une copie de la réplique à 352 : 0 sans cible, 18 connus sans cible ;
-- la 12 appliquée, une exception de plus ; la chaîne entière appliquée, 0 sans cible ; l'exception de la 12 retirée, l'essai
-- EN FAUTE.
--
-- 01/01/2027, B10 : les dix-huit reçoivent chacun leur cible, fonction par fonction (les notes de frais, les demandes du
-- cabinet, le compte du solde d'ouverture, le compte et le contrôle du retrait d'un import, la sortie d'un bien, le mouvement lu
-- du retrait d'une échéance, le paiement déclaré, la gardée et la retirée d'une réunion — une seconde échéance semée), avec le
-- complément du semis et les arguments qui mènent chaque témoin jusqu'à son objet, et le client ses huit cases : la liste des
-- connus sans cible est VIDE. Sur une copie de la réplique à 352 : avant, 164 couples, 0 en faute, 109 prouvés, 55 aveugles,
-- 1 exception, 0 sans cible, 18 connus sans cible, 142 fonctions ; après, 182 couples, 0 en faute, 0 faute connue, 130 prouvés
-- (les dix-huit, et trois aveugles d'hier : `declarer_paiement_piece` et `marquer_vues` par les cases du client,
-- `retirer_echeance_de_cotisation(p_cotisation_id)` par l'échéance lue), 52 aveugles, 1 exception, 0 sans cible, 0 connus sans
-- cible, 154 fonctions ; DEUX SOCIÉTÉS, 1090 sondes, 0 en faute. Le filtre du dossier retiré de la lecture du compte
-- (`ecrire_solde_d_ouverture`), de la note (`enregistrer_note_de_frais`, la signature à quinze paramètres) ou des deux
-- échéances (`reunir_echeances_de_cotisation`) : leur couple, et lui seul, EN FAUTE.

begin;
do $$ begin
  if current_database() = 'postgres' then
    raise exception 'objetsDAilleurs.sql se joue sur une réplique seulement (il retire des contraintes le temps du semis).';
  end if;
end $$;

create temp table oda_cfg (cle text primary key, val uuid not null) on commit drop;
insert into oda_cfg values
  ('propre',     '001c7ed7-c23b-4590-901e-693489f8af24'),  -- `test`
  ('voisin',     'd0551e20-0000-4000-8000-000000000003'),  -- le même cabinet, aucun accès de l'appelant
  ('etranger',   'd0551e20-0000-4000-8000-0000000000e2'),  -- semé ici, dans un autre cabinet
  ('cab_propre', 'cab10000-0000-4000-8000-000000000001'),
  ('cab_autre',  'cab20000-0000-4000-8000-0000000000e1'),
  ('inexistant', 'dead0000-0000-4000-8000-00000000dead'),
  ('client',     '83dfdfdd-8d8a-4cb6-a791-8443e60e1d3b'),
  ('membre',     '3e3b0000-0000-4000-8000-000000000001'),
  ('chef',       'c4ef0000-0000-4000-8000-0000000000c4');  -- semé chef du cabinet de `test` (le chef réel est super-administrateur)
create function pg_temp.oda(p text) returns uuid language sql stable as $$ select val from oda_cfg where cle = p $$;

-- ── La cible de chaque paramètre ──────────────────────────────────────────────────────────────────────────────────────────
create temp table oda_cibles (param text not null, fonction text, tbl text not null) on commit drop;
insert into oda_cibles (param, tbl) values
  ('p_acces_id','memberships'), ('p_membership_id','memberships'), ('p_article_id','articles'), ('p_cabinet_id','cabinets'),
  ('p_categorie_id','categories'), ('p_conclusion_id','revision_conclusions'), ('p_contact_id','contacts'),
  ('p_copie_id','copies_des_fichiers'), ('p_cotisation_id','cotisations_declarees'), ('p_declaration_id','declarations_tva'),
  ('p_devis_id','devis'), ('p_document_id','documents_divers'), ('p_ecart_id','pieces_ecartees_ereporting'),
  ('p_emprunt_id','emprunts'), ('p_encaissement_id','encaissements_factures'),
  ('p_encaissements_du_jour','encaissements_factures'), ('p_entree_id','dossier_permanent'), ('p_facture','factures_emises'),
  ('p_facture_id','factures_emises'), ('p_fiche_id','pieces_hors_de_france'), ('p_id','ecritures_libres'),
  ('p_ids','pieces_jointes_ecartees'), ('p_immobilisation_id','immobilisations'), ('p_lettre','lettres_de_mission'),
  ('p_lettre_id','lettres_de_mission'), ('p_ligne_bancaire_id','lignes_bancaires'), ('p_lignes','lignes_bancaires'),
  ('p_modele_id','modeles_lettre_de_mission'), ('p_operation_id','operations_caisse'),
  ('p_paiements','paiements_assurance_maladie'), ('p_paiements_lus','paiements_assurance_maladie'), ('p_piece_id','pieces'),
  ('p_pieces','pieces'), ('p_prevision_id','previsions_publiees'), ('p_proposition_id','justificatifs_proposes'),
  ('p_regime_id','regimes_ereporting'), ('p_situation_id','situations_publiees'), ('p_transmission_id','transmissions_factures'),
  ('p_vehicule_id','vehicules'), ('p_version_id','parametres_facturation'), ('p_reprise_de','revision_justifications'),
  ('p_autre_lettre','lettres_de_mission'), ('p_affectation_id','affectations_du_resultat');
insert into oda_cibles (param, fonction, tbl) values
  ('p_import_id','retirer_import','imports_factures'),
  ('p_import_id','retirer_import_assurance_maladie','imports_assurance_maladie'),
  ('p_import_id','retirer_import_factures_assurance_maladie','imports_factures_assurance_maladie'),
  ('p_source_id','ecrire_vente_facturee','factures_emises'), ('p_source_id','retirer_ecriture_vente_facturee','factures_emises'),
  ('p_remplace_id','conclure_cycle','revision_conclusions'), ('p_remplace_id','consigner_au_dossier_permanent','dossier_permanent'),
  ('p_remplace_id','declarer_adresse_reception','adresses_reception'),
  ('p_remplace_id','declarer_ereporting_hors_application','declarations_ereporting'),
  ('p_remplace_id','enregistrer_fiche_hors_de_france','pieces_hors_de_france'),
  ('p_remplace_id','enregistrer_modele_de_lettre','modeles_lettre_de_mission'),
  ('p_remplace_id','enregistrer_parametres_facturation','parametres_facturation'),
  ('p_remplace_id','expliquer_variation','revision_explications'),
  ('p_remplace_id','fixer_seuil_de_signification','revision_seuils'),
  ('p_remplace_id','justifier_solde','revision_justifications'),
  ('p_remplace_id','publier_prevision','previsions_publiees'), ('p_remplace_id','publier_situation','situations_publiees');
-- B10 (01/01/2027) : les dix-huit paramètres que la production portait sans cible (prep-12#1), chacun la sienne, FONCTION PAR
-- FONCTION — une note, une demande, un contrôle, un paiement, la gardée sont des noms génériques : une fonction neuve qui en
-- porterait un sort « sans cible » au lieu d'hériter d'une cible qui ne serait peut-être pas la sienne. La retirée d'une réunion
-- vise une SECONDE échéance semée dans chaque dossier, sous sa propre clé (`cotisations_declarees#retiree`, le complément du
-- semis) : la gardée et la retirée sont deux échéances, et le témoin ne se refuse pas comme une échéance réunie à elle-même.
insert into oda_cibles (param, fonction, tbl) values
  ('p_note_id','approuver_note_de_frais','notes_de_frais'), ('p_note_id','enregistrer_note_de_frais','notes_de_frais'),
  ('p_note_id','rembourser_note_de_frais','notes_de_frais'), ('p_note_id','refuser_note_de_frais','notes_de_frais'),
  ('p_note_id','retirer_note_de_frais','notes_de_frais'), ('p_note_id','soumettre_note_de_frais','notes_de_frais'),
  ('p_demande_id','clore_demande','demandes_cabinet'), ('p_demande_id','relancer_demande','demandes_cabinet'),
  ('p_demande_id','repondre_a_la_demande','demandes_cabinet'),
  ('p_compte_bancaire_id','ecrire_solde_d_ouverture','comptes_bancaires'),
  ('p_compte_bancaire_id','retirer_import_de_releve','comptes_bancaires'),
  ('p_controle_id','retirer_import_de_releve','controles_releves_bancaires'),
  ('p_sortie_id','ecrire_sortie_d_immobilisation','sorties_d_immobilisations'),
  ('p_mouvement_lu','retirer_echeance_de_cotisation','lignes_bancaires'),
  ('p_paiement_id','retirer_paiement_declare','paiements_declares'),
  ('p_gardee_id','reunir_echeances_de_cotisation','cotisations_declarees'),
  ('p_retiree_id','reunir_echeances_de_cotisation','cotisations_declarees#retiree');
create function pg_temp.oda_cible(p_fonction text, p_param text) returns text language sql stable as $$
  select coalesce((select tbl from oda_cibles where fonction = p_fonction and param = p_param),
                  (select tbl from oda_cibles where fonction is null and param = p_param)) $$;

-- Les paramètres uuid qui ne désignent pas l'objet d'un dossier : comptés, chacun sa raison.
create temp table oda_exceptions (fonction text not null, param text not null, raison text not null) on commit drop;
insert into oda_exceptions values
  ('empreinte_exercice_forme_2', 'p_valide_par',
   'un compte (l''auteur de la validation), pas un objet ; la fonction calcule une empreinte et ne lit rien par lui');
-- Celles des migrations préparées, posées sous condition que leur fonction soit en base : le bilan d'avant leur collage reste
-- celui de la production (prep-12#1, 01/01/2027).
insert into oda_exceptions
  select 'declarer_ereporting_hors_application', 'p_identifiant_fichier',
         'l''identifiant du fichier FRR tiré par l''application au téléchargement (e6b, la préparée 12), pas l''objet d''un dossier : la fonction juge l''accès d''abord, puis n''en juge que l''unicité DANS le dossier appelé (son rang 20, la clé unique (dossier_id, identifiant_fichier))'
   where to_regprocedure('public.declarer_ereporting_hors_application(uuid, text, date, date, uuid, uuid, text, jsonb, text, uuid)') is not null;
insert into oda_exceptions
  select f, 'p_compte',
         'un compte, pas l''objet d''un dossier (C7, la préparée 20) : l''autorité sur le compte (deux_facteurs_autorite) se juge avant tout, le même refus pour le compte d''un autre cabinet que pour un compte inexistant ; éprouvé par deuxFacteurs.sql (DF6)'
    from unnest(array['exiger_deux_facteurs', 'lever_deux_facteurs', 'retirer_second_facteur']) f
   where to_regprocedure('public.' || f || '(uuid)') is not null;

-- LES PARAMÈTRES SANS CIBLE CONNUS : l'objet d'un dossier que ce balayage ne vise pas encore, compté à part, jamais tu, à
-- pourvoir d'une cible ou d'une exception motivée, sur une réplique. Tout AUTRE paramètre sans cible ni exception est EN FAUTE,
-- et une entrée de cette liste qui n'est plus sans cible l'est aussi : la liste se tient au couple près. VIDE depuis B10
-- (01/01/2027) : les dix-huit que la production portait (prep-12#1, relevés à 352) ont chacun leur cible, plus haut.
create temp table oda_sans_cible_connus (fonction text not null, param text not null, primary key (fonction, param)) on commit drop;

-- Les fautes CONNUES, fichées au cabinet : comptées à part, jamais tues. Toute autre faute fait échouer l'essai. ODA-Q1 ne
-- l'est que tant que la base porte le corps d'avant `transmission_d_ailleurs_introuvable` : son marqueur dans le corps la retire.
create temp table oda_fautes_connues (fonction text not null, param text not null, fiche text not null) on commit drop;
insert into oda_fautes_connues
  select 'abandonner_transmission', 'p_transmission_id',
         'ODA-Q1 : la transmission lue (et verrouillée) avant le droit ; « introuvable » (P0002) contre « Accès refusé » (42501) dit qu''elle existe'
   where not coalesce((select p.prosrc like '%ODA-Q1%' from pg_proc p
                        where p.oid = to_regprocedure('public.abandonner_transmission(uuid)')), false);

-- Les arguments plausibles, là où le défaut du type ferait refuser la fonction avant qu'elle regarde l'objet (sinon AVEUGLE).
create temp table oda_arguments (fonction text not null, param text not null, expr text not null) on commit drop;
insert into oda_arguments values
  ('ecrire_vente_facturee', 'p_source', '''facture'''),
  ('conclure_cycle', 'p_annee', '2025'), ('expliquer_variation', 'p_annee', '2025'), ('revoir_cycle', 'p_annee', '2025'),
  ('fixer_seuil_de_signification', 'p_annee', '2025'), ('justifier_solde', 'p_annee', '2025'),
  ('consigner_au_dossier_permanent', 'p_nature', '''autre'''), ('consigner_au_dossier_permanent', 'p_titre', '''x'''),
  ('consigner_au_dossier_permanent', 'p_texte', '''x'''),
  ('declarer_adresse_reception', 'p_forme', '''SIREN'''), ('declarer_adresse_reception', 'p_identifiant', '''123456782'''),
  ('declarer_ereporting_hors_application', 'p_objet', '''ventes'''),
  ('enregistrer_operation_caisse', 'p_genre', '''recette'''), ('remplacer_operation_caisse', 'p_genre', '''recette'''),
  ('retirer_ecriture_vente_facturee', 'p_source', '''facture'''),
  -- B10 : le relevé tel que l'écran l'a lu — sous son contrôle (aucun lot), du nom, de la période et du nombre de mouvements du
  -- contrôle semé (le complément du semis) ; sinon le retrait refuse le témoin comme l'objet d'ailleurs (« n'est plus celui que
  -- vous avez lu »). L'échéance telle que l'écran l'a lue se tire de l'échéance semée, après le semis.
  ('retirer_import_de_releve', 'p_lot', 'null'), ('retirer_import_de_releve', 'p_source_fichier', '''releve-oda.csv'''),
  ('retirer_import_de_releve', 'p_mouvements_lus', '0');

-- ── Le semis ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
set local session_replication_role = replica;
create temp table oda_checks (tbl regclass, nom name, def text) on commit drop;
insert into oda_checks
  select c.conrelid::regclass, c.conname, pg_get_constraintdef(c.oid)
    from pg_constraint c join pg_class t on t.oid = c.conrelid join pg_namespace n on n.oid = t.relnamespace
   where n.nspname = 'public' and c.contype = 'c' and t.relkind = 'r';
do $$ declare r record; begin
  for r in select * from oda_checks loop execute format('alter table %s drop constraint %I', r.tbl, r.nom); end loop;
end $$;

create function pg_temp.oda_valeur(p_col name, p_type regtype) returns text language sql immutable as $f$
  select case
    when p_col = 'annee' then '2026'
    when p_type in ('integer'::regtype,'bigint'::regtype,'smallint'::regtype,'numeric'::regtype) then '1'
    when p_type = 'boolean'::regtype then 'false'
    when p_type = 'date'::regtype then '''2026-06-15''::date'
    when p_type in ('timestamp with time zone'::regtype,'timestamp without time zone'::regtype) then 'now()'
    when p_type = 'uuid'::regtype then 'gen_random_uuid()'
    when p_type in ('jsonb'::regtype,'json'::regtype) then '''{}''::' || p_type::text
    when p_type = 'bytea'::regtype then '''\x00''::bytea'
    when p_type::text like '%[]' then '''{}''::' || p_type::text
    when (select typtype from pg_type where oid = p_type) = 'e' then
      quote_literal((select enumlabel from pg_enum where enumtypid = p_type order by enumsortorder limit 1)) || '::' || p_type::text
    else '''x''::' || p_type::text end $f$;

create function pg_temp.oda_semer(p_table regclass, p_dossier uuid, p_cabinet uuid) returns uuid language plpgsql as $f$
declare v_cols text := ''; v_vals text := ''; v_id uuid := gen_random_uuid(); a record;
begin
  for a in select attname, atttypid::regtype t, attnotnull, atthasdef from pg_attribute
            where attrelid = p_table and attnum > 0 and not attisdropped and attgenerated = '' order by attnum loop
    if a.attname = 'id' then v_cols := v_cols || ',id'; v_vals := v_vals || ',' || quote_literal(v_id) || '::uuid';
    elsif a.attname = 'dossier_id' then v_cols := v_cols || ',dossier_id'; v_vals := v_vals || ',' || quote_literal(p_dossier) || '::uuid';
    elsif a.attname = 'cabinet_id' then v_cols := v_cols || ',cabinet_id'; v_vals := v_vals || ',' || quote_literal(p_cabinet) || '::uuid';
    elsif a.attnotnull and not a.atthasdef then
      v_cols := v_cols || ',' || quote_ident(a.attname); v_vals := v_vals || ',' || pg_temp.oda_valeur(a.attname, a.t);
    end if;
  end loop;
  execute format('insert into %s (%s) values (%s)', p_table, substr(v_cols, 2), substr(v_vals, 2));
  return v_id;
end $f$;

create temp table oda_semis (tbl text, ou text, id uuid, primary key (tbl, ou)) on commit drop;
do $$ declare r record; o record; v uuid; echecs text := ''; begin
  insert into cabinets (id, nom) values (pg_temp.oda('cab_autre'), 'Cabinet étranger de l''essai');
  insert into dossiers (id, nom, code_email, cabinet_id)
    values (pg_temp.oda('etranger'), 'Dossier étranger de l''essai', 'essai-etranger-oda', pg_temp.oda('cab_autre'));
  -- Le client d'essai : toutes ses cases sur `test`, dossier basculé (la garde de « Ventes » dort pendant le semis).
  update dossiers set ventes_par_les_factures = true, ventes_par_les_factures_depuis = now() where id = pg_temp.oda('propre');
  -- « Achats », « Notes de frais » et « Documents » aussi (B10) : les notes de frais se jugent sous elles, et sans elles le client
  -- n'était le témoin d'aucune de leurs fonctions.
  update memberships set droit_ventes = true, droit_banque = true, droit_caisse = true, droit_comptes = true,
                         droit_achats = true, droit_frais = true, droit_documents = true, droit_dossier = true
   where user_id = pg_temp.oda('client') and dossier_id = pg_temp.oda('propre');
  if not found then raise exception 'Le client d''essai n''a pas d''accès à `test` : l''essai ne prouverait rien.'; end if;
  insert into cabinet_admins (cabinet_id, user_id, role) values (pg_temp.oda('cab_propre'), pg_temp.oda('chef'), 'comptable_en_chef');
  if exists (select 1 from super_admins where user_id in (pg_temp.oda('chef'), pg_temp.oda('membre'), pg_temp.oda('client'))) then
    raise exception 'Un appelant de l''essai est super-administrateur : tout lui serait ouvert, l''essai ne prouverait rien.';
  end if;
  insert into oda_semis values ('cabinets','propre',pg_temp.oda('cab_propre')), ('cabinets','etranger',pg_temp.oda('cab_autre'));
  for o in select * from (values ('propre','cab_propre'), ('etranger','cab_autre')) x(ou, cab) loop
    insert into oda_semis values ('copies_des_fichiers', o.ou,
      pg_temp.oda_semer('copies_des_fichiers'::regclass, null, pg_temp.oda(o.cab)));
  end loop;
  -- `test` devient le dossier du cabinet, où se rédigent les lettres de mission (sinon leurs fonctions refusent avant l'objet).
  update cabinets set dossier_du_cabinet = pg_temp.oda('propre') where id = pg_temp.oda('cab_propre');
  -- Ni exercice validé ni exercice clos semés : ils figeraient `test` et ses fonctions refuseraient avant l'objet.
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r' and c.relname not in ('exercices_valides', 'exercices_clotures')
              and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'dossier_id' and not a.attisdropped)
            order by 1 loop
    for o in select * from (values ('propre','cab_propre'), ('voisin','cab_propre'), ('etranger','cab_autre')) x(ou, cab) loop
      begin
        v := pg_temp.oda_semer(r.relname::regclass, pg_temp.oda(o.ou), pg_temp.oda(o.cab));
        insert into oda_semis values (r.relname, o.ou, v);
      exception when others then echecs := echecs || r.relname || '/' || o.ou || ' (' || sqlstate || ') ';
      end;
    end loop;
  end loop;
  if echecs <> '' then raise notice 'SEMIS : échecs %', echecs; end if;
end $$;

-- Le complément du semis des paramètres pourvus le 01/01/2027 (B10) : le MÊME dans les trois dossiers, si bien que le témoin et
-- l'objet d'ailleurs ne diffèrent que par leur dossier. Une ligne qui manque arrête l'essai : sans elle, son couple passerait
-- pour aveugle sans rien dire.
do $$ declare o record; v uuid; begin
  for o in select * from (values ('propre','cab_propre'), ('voisin','cab_propre'), ('etranger','cab_autre')) x(ou, cab) loop
    -- La note de frais et le paiement déclaré sont ceux du client d'essai : leurs fonctions jugent aussi l'auteur (soumettre,
    -- retirer, modifier un brouillon ; la branche « Achats » du retrait d'une déclaration), et une fonction qui ne jugerait que
    -- lui sur l'objet d'ailleurs se verrait. Une nature et un moyen que leurs contraintes acceptent : le témoin d'un retrait
    -- va jusqu'à l'écriture (sinon il s'arrête sur la contrainte, « x » n'étant ni une nature ni un moyen).
    update notes_de_frais set auteur = pg_temp.oda('client'), nature = 'autre'
     where id = (select id from oda_semis where tbl = 'notes_de_frais' and ou = o.ou) returning id into v;
    if v is null then raise exception 'Le semis n''a pas de note de frais sous « % » : ses couples ne prouveraient rien.', o.ou; end if;
    v := null;
    update paiements_declares set declare_par = pg_temp.oda('client'), moyen = 'virement',
                                  piece_id = (select id from oda_semis where tbl = 'pieces' and ou = o.ou)
     where id = (select id from oda_semis where tbl = 'paiements_declares' and ou = o.ou)
       and exists (select 1 from oda_semis where tbl = 'pieces' and ou = o.ou) returning id into v;
    if v is null then raise exception 'Le semis n''a pas de paiement déclaré, ou pas de pièce, sous « % ».', o.ou; end if;
    v := null;
    -- La sortie porte le bien de son dossier : sinon sa fonction la refuse sur le bien (« Accès refusé à cette sortie »), le
    -- témoin comme l'objet d'ailleurs.
    update sorties_d_immobilisations set immobilisation_id = (select id from oda_semis where tbl = 'immobilisations' and ou = o.ou)
     where id = (select id from oda_semis where tbl = 'sorties_d_immobilisations' and ou = o.ou)
       and exists (select 1 from oda_semis where tbl = 'immobilisations' and ou = o.ou) returning id into v;
    if v is null then raise exception 'Le semis n''a pas de sortie, ou pas de bien, sous « % ».', o.ou; end if;
    v := null;
    -- Le contrôle du relevé porte le compte de son dossier, le nom et la période que l'appel lit (`oda_arguments`).
    update controles_releves_bancaires
       set compte_bancaire_id = (select id from oda_semis where tbl = 'comptes_bancaires' and ou = o.ou),
           source_fichier = 'releve-oda.csv', periode_debut = date '2026-06-15', periode_fin = date '2026-06-15'
     where id = (select id from oda_semis where tbl = 'controles_releves_bancaires' and ou = o.ou)
       and exists (select 1 from oda_semis where tbl = 'comptes_bancaires' and ou = o.ou) returning id into v;
    if v is null then raise exception 'Le semis n''a pas de contrôle de relevé, ou pas de compte, sous « % ».', o.ou; end if;
    -- La seconde échéance, la retirée d'une réunion.
    insert into oda_semis values ('cotisations_declarees#retiree', o.ou,
      pg_temp.oda_semer('cotisations_declarees'::regclass, pg_temp.oda(o.ou), pg_temp.oda(o.cab)));
  end loop;
  -- L'échéance telle que l'écran l'a lue (les colonnes que le retrait et la réunion comparent), tirée de l'échéance semée : les
  -- échéances semées portent les mêmes valeurs dans les trois dossiers, la seconde comprise. La somme nommée d'une réunion la
  -- reprend (ses clés y sont) : elle n'est pas la somme, et le témoin se refuse sur elle, après les deux versions lues.
  insert into oda_arguments
    select a.f, a.p, quote_literal(jsonb_build_object('echeance', c.echeance, 'montant_appele', c.montant_appele,
             'montant_verse', c.montant_verse, 'montant_csg_crds', c.montant_csg_crds, 'previsionnel', c.previsionnel,
             'paiement_personnel_le', c.paiement_personnel_le, 'organisme', c.organisme, 'annee_payee', c.annee_payee,
             'nature', c.nature, 'part_regularisation', c.part_regularisation,
             'montant_autres_impots', c.montant_autres_impots)::text) || '::jsonb'
      from public.cotisations_declarees c,
           (values ('retirer_echeance_de_cotisation', 'p_lue'), ('reunir_echeances_de_cotisation', 'p_gardee_lue'),
                   ('reunir_echeances_de_cotisation', 'p_retiree_lue'), ('reunir_echeances_de_cotisation', 'p_reunie')) a(f, p)
     where c.id = (select id from oda_semis where tbl = 'cotisations_declarees' and ou = 'propre');
  if not found then raise exception 'Le semis n''a pas d''échéance de cotisation sous « propre ».'; end if;
end $$;

do $$ declare r record; begin
  for r in select * from oda_checks loop
    execute format('alter table %s add constraint %I %s not valid', r.tbl, r.nom, r.def);
  end loop;
end $$;
set local session_replication_role = origin;

-- L'empreinte de public : toute écriture d'un appel la change (l'état est le même avant chaque appel, tous annulés).
create function pg_temp.oda_empreinte() returns text language plpgsql as $f$
declare r record; v text; acc text := '';
begin
  for r in select c.oid::regclass t from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r' order by c.oid loop
    execute format('select md5(coalesce(string_agg(x::text, %L order by x::text), %L)) from %s x', E'\n', '', r.t) into v;
    acc := acc || v;
  end loop;
  return md5(acc);
end $f$;
create temp table oda_ref (empreinte text) on commit drop;
insert into oda_ref select pg_temp.oda_empreinte();

-- ── Les appels ────────────────────────────────────────────────────────────────────────────────────────────────────────────
create temp table oda_couples (fonction text, oid oid, param text, cible text) on commit drop;
insert into oda_couples
  select p.proname, p.oid, a.nom, pg_temp.oda_cible(p.proname, a.nom)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    cross join lateral unnest(p.proargnames[1:p.pronargs], p.proargtypes::oid[]) a(nom, typ)
   where n.nspname = 'public' and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
     and has_function_privilege('authenticated', p.oid, 'execute')
     and a.typ in ('uuid'::regtype, 'uuid[]'::regtype) and a.nom not in ('p_dossier_id', 'p_dossier');

create temp table oda_resultats (fonction text, oid oid, param text, appelant text, ou text, resultat text) on commit drop;

create function pg_temp.oda_appel(p_oid oid, p_param text, p_ou text) returns text language plpgsql as $f$
declare v_nom text; v_args text := ''; a record; v_cible text; v_id uuid; v_expr text;
begin
  select proname into v_nom from pg_proc where oid = p_oid;
  for a in select nom, typ::regtype t, ord from unnest((select proargnames[1:pronargs] from pg_proc where oid = p_oid),
                                                       (select proargtypes::oid[] from pg_proc where oid = p_oid))
                                         with ordinality u(nom, typ, ord) order by ord loop
    v_expr := null;
    if a.nom in ('p_dossier_id', 'p_dossier') then v_expr := quote_literal(pg_temp.oda('propre')) || '::uuid';
    elsif (select expr from oda_arguments where fonction = v_nom and param = a.nom) is not null then
      v_expr := (select expr from oda_arguments where fonction = v_nom and param = a.nom);
    elsif a.t in ('uuid'::regtype, 'uuid[]'::regtype) then
      v_cible := pg_temp.oda_cible(v_nom, a.nom);
      if v_cible is not null then
        if a.nom = p_param and p_ou = 'inexistant' then v_id := pg_temp.oda('inexistant');
        elsif a.nom = p_param then v_id := (select id from oda_semis where tbl = v_cible and ou = p_ou);
        else v_id := (select id from oda_semis where tbl = v_cible and ou = 'propre');
        end if;
        v_expr := case when v_id is null then 'null' else quote_literal(v_id) || '::uuid' end;
        if a.t = 'uuid[]'::regtype then v_expr := 'array[' || v_expr || ']::uuid[]'; end if;
      end if;
    elsif a.nom ~ 'annee' and a.t = 'integer'::regtype then v_expr := '2026';
    elsif a.t in ('integer'::regtype, 'bigint'::regtype, 'numeric'::regtype) then v_expr := '1';
    elsif a.t = 'boolean'::regtype then v_expr := 'false';
    elsif a.t = 'date'::regtype then v_expr := '''2026-06-15''::date';
    elsif a.t = 'timestamp with time zone'::regtype then v_expr := 'now()';
    elsif a.t = 'jsonb'::regtype then
      v_expr := case when a.nom in ('p_ecritures','p_lignes','p_parts','p_operations','p_affectations','p_contacts',
                                    'p_factures','p_elements','p_preuves','p_travaux','p_repartition','p_comptes')
                     then '''[]''::jsonb' else '''{}''::jsonb' end;
    end if;
    v_args := v_args || ', ' || coalesce(v_expr, 'null') || '::' || a.t::text;
  end loop;
  return format('public.%I(%s)', v_nom, substr(v_args, 3));
end $f$;

do $$
declare c record; ap record; o text; v_appel text; v_res text; v_etat text; v_msg text; v_det text; v_ind text; v_ids text[];
begin
  for c in select * from oda_couples where cible is not null order by fonction, oid, param loop
    for ap in select * from (values ('client'), ('membre'), ('chef')) x(qui) loop
      for o in select unnest(array['propre', 'voisin', 'etranger', 'inexistant']) loop
        continue when ap.qui = 'chef' and o = 'voisin';
        continue when c.cible in ('cabinets', 'copies_des_fichiers') and o = 'voisin';
        v_appel := pg_temp.oda_appel(c.oid, c.param, o);
        begin
          perform set_config('request.jwt.claims',
            json_build_object('sub', pg_temp.oda(ap.qui), 'role', 'authenticated', 'aal', 'aal2')::text, true);
          set local role authenticated;
          execute 'select (' || v_appel || ')::text' into v_res;
          reset role;
          raise exception using errcode = 'OD000', message = 'OK:' || coalesce(v_res, '∅')
            || case when pg_temp.oda_empreinte() <> (select empreinte from oda_ref) then ' [ÉCRIT]' else '' end;
        exception when others then
          get stacked diagnostics v_etat = returned_sqlstate, v_msg = message_text, v_det = pg_exception_detail,
                                  v_ind = pg_exception_hint;
        end;
        v_res := v_etat || ':' || coalesce(v_msg, '') || '|' || coalesce(v_det, '') || '|' || coalesce(v_ind, '');
        select array_agg(id::text) into v_ids from oda_semis where tbl = c.cible;
        v_ids := v_ids || pg_temp.oda('inexistant')::text;
        for i in 1 .. coalesce(array_length(v_ids, 1), 0) loop v_res := replace(v_res, v_ids[i], '<objet>'); end loop;
        insert into oda_resultats values (c.fonction, c.oid, c.param, ap.qui, o, v_res);
      end loop;
    end loop;
  end loop;
end $$;

-- ── Le jugement ───────────────────────────────────────────────────────────────────────────────────────────────────────────
create temp table oda_verdicts on commit drop as
  select r.fonction, r.oid, r.param, r.appelant, r.ou,
         case when r.resultat like 'OD000:%[ÉCRIT]%' then 'FAUTE'
              when r.resultat <> i.resultat then 'FAUTE'
              when p.resultat <> i.resultat then 'PROUVÉ'
              else 'AVEUGLE' end verdict,
         r.resultat, i.resultat inexistant, p.resultat propre
    from oda_resultats r
    join oda_resultats i on i.oid = r.oid and i.param = r.param and i.appelant = r.appelant and i.ou = 'inexistant'
    join oda_resultats p on p.oid = r.oid and p.param = r.param and p.appelant = r.appelant and p.ou = 'propre'
   where r.ou in ('voisin', 'etranger');

\pset pager off
select v.fonction || '(' || v.param || ') ' || v.appelant || '/' || v.ou || ' EN FAUTE' || E'\n    rendu   : ' || v.resultat
       || E'\n    inexist.: ' || v.inexistant || E'\n    témoin  : ' || v.propre as "FAUTES"
  from oda_verdicts v where v.verdict = 'FAUTE'
   and not exists (select 1 from oda_fautes_connues f where f.fonction = v.fonction and f.param = v.param) order by 1;

\if :{?detail}
select fonction || '(' || param || ') ' || appelant || ' : ' || resultat as "DÉTAIL DES AVEUGLES"
  from oda_verdicts v
 where ou = 'etranger' and not exists (select 1 from oda_verdicts w where w.oid = v.oid and w.param = v.param and w.verdict <> 'AVEUGLE')
 order by 1;
\endif

select fonction || '(' || param || ') : ' ||
       case when bool_or(verdict = 'FAUTE') and exists (select 1 from oda_fautes_connues f where f.fonction = v.fonction
                                                         and f.param = v.param) then 'faute connue'
            when bool_or(verdict = 'FAUTE') then 'EN FAUTE'
            when bool_or(verdict = 'PROUVÉ') then 'prouvé (' || string_agg(distinct appelant, ',') filter (where verdict = 'PROUVÉ') || ')'
            else 'aveugle' end as "COUPLES"
  from oda_verdicts v group by fonction, oid, param order by 1;

-- Un paramètre sans cible ni exception, hors de la liste des connus, sous la marque que lit le banc des préparées
-- (outils/preparees/banc.py, `ligne_en_faute`) : une préparée qui en ajoute un s'y voit EN FAUTE (prep-12#1) ; de même une
-- entrée de la liste des connus qui n'est plus sans cible (sa cible posée, sa fonction partie) : la retirer de la liste.
select 'SANS CIBLE NI EXCEPTION : ' || c.fonction || '(' || c.param || ') *** EN FAUTE ***' as "EN FAUTE"
  from oda_couples c
 where c.cible is null and not exists (select 1 from oda_exceptions e where e.fonction = c.fonction and e.param = c.param)
   and not exists (select 1 from oda_sans_cible_connus k where k.fonction = c.fonction and k.param = c.param)
union all
select 'CONNU SANS CIBLE, QUI NE L''EST PLUS : ' || k.fonction || '(' || k.param || ') *** EN FAUTE ***'
  from oda_sans_cible_connus k
 where not exists (select 1 from oda_couples c where c.fonction = k.fonction and c.param = k.param and c.cible is null
                     and not exists (select 1 from oda_exceptions e where e.fonction = c.fonction and e.param = c.param))
 order by 1;
select 'connu sans cible, à pourvoir : ' || c.fonction || '(' || c.param || ')' as "CONNUS SANS CIBLE"
  from oda_couples c
 where c.cible is null and not exists (select 1 from oda_exceptions e where e.fonction = c.fonction and e.param = c.param)
   and exists (select 1 from oda_sans_cible_connus k where k.fonction = c.fonction and k.param = c.param)
 order by 1;

select format('OBJETS D''AILLEURS : %s couples · %s en faute · %s faute(s) connue(s) · %s prouvés · %s aveugles · %s exceptions · %s sans cible · %s connus sans cible · %s fonctions',
  count(*), count(*) filter (where k = 'FAUTE' and not connue), count(*) filter (where k = 'FAUTE' and connue), count(*) filter (where k = 'PROUVÉ'), count(*) filter (where k = 'AVEUGLE'),
  (select count(*) from oda_exceptions),
  (select count(*) from oda_couples c where c.cible is null
     and not exists (select 1 from oda_exceptions e where e.fonction = c.fonction and e.param = c.param)
     and not exists (select 1 from oda_sans_cible_connus k where k.fonction = c.fonction and k.param = c.param)),
  (select count(*) from oda_couples c where c.cible is null
     and not exists (select 1 from oda_exceptions e where e.fonction = c.fonction and e.param = c.param)
     and exists (select 1 from oda_sans_cible_connus k where k.fonction = c.fonction and k.param = c.param)),
  (select count(distinct oid) from oda_couples where cible is not null)) as "BILAN"
  from (select oid, param, case when bool_or(verdict = 'FAUTE') then 'FAUTE' when bool_or(verdict = 'PROUVÉ') then 'PROUVÉ'
                                else 'AVEUGLE' end k,
               exists (select 1 from oda_fautes_connues f where f.fonction = min(v.fonction) and f.param = v.param) connue
          from oda_verdicts v group by oid, param) s;

-- ══ B. UN CLIENT DE DEUX SOCIÉTÉS ═══════════════════════════════════════════════════════════════════════════════════════
-- Le client d'essai, accès à `test` avec « Banque » seul ET à `voisin` avec « Ventes » seul. Ce qu'il lit, insère, modifie,
-- supprime dans chaque table d'un dossier, ce que rendent les fonctions dont le premier paramètre est un dossier, et ce qu'il
-- lit du stockage, se compare à ce qu'il obtiendrait avec le SEUL accès de ce dossier : toute différence est un droit d'une
-- société appliqué à l'autre (une policy ou une fonction qui lirait « un » droit du compte, sans le dossier). EN FAUTE.
set local session_replication_role = replica;
update dossiers set ventes_par_les_factures = true, ventes_par_les_factures_depuis = now() where id = pg_temp.oda('voisin');
insert into storage.objects (bucket_id, name) select b, pg_temp.oda(o)::text || '/oda-' || b || '.pdf'
  from unnest(array['pieces', 'ventes']) b, unnest(array['propre', 'voisin']) o;
set local session_replication_role = origin;

create temp table oda_deux (sonde text, dossier text, config text, resultat text) on commit drop;
create function pg_temp.oda_configurer(p_config text) returns void language plpgsql as $f$
begin
  set local session_replication_role = replica;
  delete from memberships where user_id = pg_temp.oda('client') and dossier_id in (pg_temp.oda('propre'), pg_temp.oda('voisin'));
  if p_config in ('deux', 'propre_seul') then
    insert into memberships (user_id, dossier_id, role, droit_ventes, droit_banque, droit_caisse, droit_comptes)
      values (pg_temp.oda('client'), pg_temp.oda('propre'), 'client', false, true, false, false);
  end if;
  if p_config in ('deux', 'voisin_seul') then
    insert into memberships (user_id, dossier_id, role, droit_ventes, droit_banque, droit_caisse, droit_comptes)
      values (pg_temp.oda('client'), pg_temp.oda('voisin'), 'client', true, false, false, false);
  end if;
  set local session_replication_role = origin;
end $f$;

do $$
declare cfg text; d text; r record; f record; v_sql text; v_res text; v_n bigint; v_etat text; v_msg text; v_appel text;
begin
  for cfg in select unnest(array['deux', 'propre_seul', 'voisin_seul']) loop
    perform pg_temp.oda_configurer(cfg);
    for d in select unnest(case cfg when 'deux' then array['propre', 'voisin'] when 'propre_seul' then array['propre']
                                    else array['voisin'] end) loop
      -- Les tables d'un dossier : lire, insérer, modifier, supprimer.
      for r in select c.relname, c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace
                where n.nspname = 'public' and c.relkind = 'r'
                  and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'dossier_id' and not a.attisdropped)
                order by 1 loop
        foreach v_sql in array array[
          format('select count(*) from public.%I where dossier_id = %L', r.relname, pg_temp.oda(d)),
          format('with x as (update public.%I set dossier_id = dossier_id where dossier_id = %L returning 1) select count(*) from x', r.relname, pg_temp.oda(d)),
          format('with x as (delete from public.%I where dossier_id = %L returning 1) select count(*) from x', r.relname, pg_temp.oda(d))] loop
          begin
            perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.oda('client'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
            set local role authenticated;
            execute v_sql into v_n;
            raise exception using errcode = 'OD000', message = v_n::text;
          exception when others then get stacked diagnostics v_etat = returned_sqlstate, v_msg = message_text;
          end;
          insert into oda_deux values (r.relname || ' ' || split_part(v_sql, ' ', 1) || case when v_sql like 'with x as (update%' then ' (update)' when v_sql like 'with x as (delete%' then ' (delete)' else '' end,
                                       d, cfg, v_etat || ':' || v_msg);
        end loop;
      end loop;
      -- Le stockage : ce que le client lit de chaque seau sous ce dossier.
      begin
        perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.oda('client'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
        set local role authenticated;
        select string_agg(bucket_id, ',' order by bucket_id) into v_res from storage.objects where name like pg_temp.oda(d)::text || '/oda-%';
        raise exception using errcode = 'OD000', message = coalesce(v_res, '∅');
      exception when others then get stacked diagnostics v_etat = returned_sqlstate, v_msg = message_text;
      end;
      insert into oda_deux values ('storage.objects select', d, cfg, v_etat || ':' || v_msg);
      -- Les fonctions dont le premier paramètre est un dossier, appelées sur CE dossier (arguments du défaut de leur type).
      for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
                  and has_function_privilege('authenticated', p.oid, 'execute') and p.proargnames[1] in ('p_dossier_id', 'p_dossier')
                order by 2, 1 loop
        v_appel := pg_temp.oda_appel(f.oid, '-', 'propre');
        v_appel := replace(v_appel, quote_literal(pg_temp.oda('propre')), quote_literal(pg_temp.oda(d)));
        begin
          perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.oda('client'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
          set local role authenticated;
          execute 'select (' || v_appel || ')::text' into v_res;
          raise exception using errcode = 'OD000', message = 'OK:' || coalesce(v_res, '∅');
        exception when others then get stacked diagnostics v_etat = returned_sqlstate, v_msg = message_text;
        end;
        insert into oda_deux values (f.proname || '#' || f.oid, d, cfg, v_etat || ':' || regexp_replace(v_msg,
          '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '<uuid>', 'g'));
      end loop;
    end loop;
  end loop;
end $$;

select 'DEUX SOCIÉTÉS EN FAUTE : ' || a.sonde || ' sur ' || a.dossier || E'\n    les deux accès : ' || a.resultat
       || E'\n    le seul accès  : ' || b.resultat as "DEUX SOCIÉTÉS"
  from oda_deux a join oda_deux b on b.sonde = a.sonde and b.dossier = a.dossier and b.config <> 'deux'
 where a.config = 'deux' and a.resultat <> b.resultat order by 1;
select format('DEUX SOCIÉTÉS : %s sondes · %s en faute', count(*),
              count(*) filter (where a.resultat <> b.resultat)) as "BILAN B"
  from oda_deux a join oda_deux b on b.sonde = a.sonde and b.dossier = a.dossier and b.config <> 'deux'
 where a.config = 'deux';

rollback;
