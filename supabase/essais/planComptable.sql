-- LE PLAN COMPTABLE DES DOSSIERS, ÉPROUVÉ EN BASE (ligne 43, étape PC1) — à rejouer par `execute_sql` après toute
-- migration qui touche `roles_comptables`, `plan_comptable_dossier`, leur garde, leurs policies, `compte_du_role`,
-- `compte_du_dirigeant`, `plan_du_dossier`, `admin_du_dossier`, `dossiers`, ou l'une des cinq fonctions qui recopient
-- le compte du dirigeant.
--
-- Ce qui se prouve ici :
--   - le catalogue est celui des constantes d'aujourd'hui (son empreinte, que src/lib/planComptable.test.ts recalcule
--     depuis `ROLES_COMPTABLES`), et le plan de chaque dossier est VIDE : aucun dossier ne règle rien ;
--   - LA NEUTRALITÉ : pour chaque dossier, `compte_du_role` rend le défaut de chaque rôle, et `compte_du_dirigeant` rend
--     ce que rendait le `case` des cinq fonctions qui le recopiaient — LU DANS LEUR TEXTE en base et évalué tel quel,
--     sur chaque dossier et dans les six configurations du modèle comptable. Depuis l'étape PC2, ces cinq fonctions
--     lisent `compte_du_dirigeant` elles-mêmes (contrôle 8 ; `pc2_exigee` est vrai : le `case` recopié est une faute) ;
--     le contrôle 9 et sa mutation 44 sont sans objet, et supabase/essais/laBaseLitLePlan.sql prouve la lecture ;
--   - LA LECTURE, par les six profils de la conception (§5.3) — anonyme, compte rattaché à rien, client du dossier,
--     membre du cabinet non affecté, membre affecté, chef — : le catalogue pour tout compte connecté, le plan pour le
--     cabinet à qui le dossier est ouvert, RIEN pour le client, pas même `plan_du_dossier` de son propre dossier ;
--   - LE REFUS DE TOUTE ÉCRITURE DIRECTE par ces six profils (42501 : aucune policy d'écriture, pas même pour le chef
--     super-administrateur), et, pour ce qui passe la RLS, la garde : qui écrit (la restauration par le
--     super-administrateur seulement), où (un dossier sans écriture, à-nouveau ni solde reporté), quoi (six chiffres —
--     hypothèse Q5 —, la racine du rôle, le préfixe des seuls tiers) ; un rôle inconnu bute sur la clé étrangère
--     (point NON VÉRIFIÉ 7 de la conception) ;
--   - le plan fictif décalé (`PLAN_DECALE`, src/lib/planComptable.ts) s'écrit, et les trois fonctions le relisent ;
--   - et que RIEN ne reste en base.
-- Le reste de la §5.3 (les refus de `regler_plan_du_dossier`, le verrou, le dirigeant synchronisé, les contraintes
-- remplacées, la garde des lignes de pièce, le modèle du cabinet) appartient aux étapes PC2 et PC4.
--
-- LE MEMBRE D'ESSAI ET LE CHEF NON SUPER-ADMINISTRATEUR sont le compte client du jeu, rattaché au cabinet le temps d'un
-- bloc qui s'annule — la base n'a qu'un chef, qui est aussi super-administrateur, et aucun membre affecté. Une ligne du
-- plan n'existe que dans un bloc qui s'annule, posée par la seule porte ouverte : le propriétaire de la base, sous la
-- session du super-administrateur (la restauration). Chaque contrôle s'annule dans sa sous-transaction
-- (`ANNULATION_ESSAI`, P0001), son verdict posé dans une VARIABLE avant le `raise` — le mécanisme de rls.sql. Les
-- verdicts voyagent dans un réglage LOCAL à la transaction (`essai.plan_comptable`), que la requête finale lit : le
-- fichier se joue d'un seul appel et ne crée aucune table. Il ne porte AUCUNE instruction de suppression, ni de mise à
-- jour sans `where` — l'outil d'exécution retient l'une et l'autre pour une confirmation qui n'arrive pas : ce qu'une
-- suppression rencontre (la garde, la cascade d'un dossier) se joue sur une réplique.
--
-- LES MUTATIONS (contrôles 40 à 46) rejouent un contrôle avec un profil, une cible ou un texte délibérément faux :
-- chacune doit MORDRE, sans quoi le contrôle qu'elle vise ne regarde rien.
--
-- JOUÉ EN PRODUCTION LE 10/10/2026, juste après la migration `plan_comptable_des_dossiers` : 58 contrôles sur 58, dont
-- les sept mutations, et 0/26/1/0/3/0/0 lignes avant comme après (plan, rôles, chefs et membres, affectations,
-- écritures, à-nouveaux, soldes reportés), les modèles comptables des quatre dossiers inchangés. Le texte reçu par la
-- base est ce fichier sans ses lignes de commentaire ni son saut de ligne final (46 442 caractères, empreinte
-- e318223e…). Sur une réplique dont la signature (signature.sql) est celle de la production : les mêmes 58 ; quatre
-- contrôles qui suppriment (une ligne du plan, par le propriétaire puis par le chef ; le dossier, dont la cascade
-- emporte le plan ; un rôle cité, que la clé étrangère retient) et une course de deux sessions (la restauration attend
-- l'écriture en vol, puis la refuse) — essais locaux de la session, hors du dépôt ; les quarante-trois mutations de la
-- migration mordent toutes, et deux du contrôle 19 (ses deux `where` atteignent leurs lignes).
--
-- ADAPTÉ LE 10/10/2026 À L'ÉTAPE PC2 (les migrations `la_base_lit_le_plan_1` à `_6`) : les contrôles 8, 9 et 44 lisent
-- chacune des cinq sous sa forme du moment — le `case` recopié ou `compte_du_dirigeant` —, sans faute entre deux
-- collages. Sur une réplique égale à la production : 59 lignes, 0 en faute, avant les six migrations comme après.
--
-- REJOUÉ EN PRODUCTION LE 11/10/2026, après les six migrations (125) : 58 contrôles sur 58 (59 lignes avec la ligne 0),
-- le contrôle 8 voit les cinq fonctions lire `compte_du_dirigeant`, 9 et 44 SANS OBJET ; 0/26/1/0/3/0/0 lignes avant
-- comme après, les modèles comptables inchangés. Le texte reçu : ce fichier sans ses lignes de commentaire, saut de
-- ligne final compris (47 786 caractères, empreinte 90678d4b…).
--
-- ADAPTÉ LE 19/10/2026 À L'ÉTAPE VF2 (chantier EC-Q3 ; la migration `source_de_la_vente` ajoute six rôles au catalogue) :
-- le catalogue vivant porte 32 rôles (`roles_du_catalogue`), dont l'empreinte change ; aucun contrôle ne change de sens.
-- Les six rôles neufs ont chacun un libellé et aucun préfixe, sous leurs racines : les contrôles 2 et 6 les lisent comme
-- les autres ; le plan décalé du contrôle 32 leur donne un compte, pour s'écrire encore tout entier.
-- supabase/essais/ventesFacturees.sql les éprouve un par un.
--
-- ADAPTÉ LE 29/10/2026 À LA CAISSE (ligne 26.6, étape C1 ; migration `caisse`, PRÉPARÉE dans `supabase/preparees/`,
-- pas encore en base) : `enregistrer_operation_caisse` lit le compte de l'exploitant par `compte_du_dirigeant`, une
-- fois. Le contrôle 8 l'attend avec la migration, et sans elle attend les cinq d'hier ; rien d'autre ne change.
--
-- ADAPTÉ LE 10/11/2026 À L'ÉTAPE PC4 (migration `regler_le_plan_du_dossier`, PRÉPARÉE dans `supabase/preparees/`, pas
-- encore en base) : elle ouvre la restauration d'un plan au super-administrateur par une policy d'insertion. Avec elle,
-- le contrôle 4 attend trois policies (la restauration en plus), et le contrôle 18 voit l'insertion du chef
-- super-administrateur ACCEPTÉE — la RLS le laisse passer, et la garde accepte la restauration dans un dossier sans
-- écriture ; sans elle, rien ne change. Les refus 20 à 22 portent la phrase neuve de la garde, que leur préfixe reconnaît.
-- Ce que PC4 ajoute se prouve dans supabase/essais/reglerLePlanDuDossier.sql.
--
-- ADAPTÉ LE 12/11/2026 AU CHANGE (ligne 31, 31-changeFrais ; migration `ecarts_de_reglement`, PRÉPARÉE) : deux rôles de plus
-- au catalogue (`roles_du_catalogue`), quatre empreintes de plus, et leurs comptes décalés au contrôle 32 ; rien d'autre.
--
-- ADAPTÉ LE 12/11/2026 AUX STOCKS DE CLÔTURE (ligne 36, LIA2 ; migration `stocks_de_cloture`, PRÉPARÉE) : ses dix rôles
-- (rangs 500 à 590) jugés À PART, comme les six de l'inventaire (contrôle 1ter, leur empreinte, que src/lib/stocks.test.ts
-- recalcule), au compte du catalogue (`roles_du_catalogue`), et leurs comptes décalés au contrôle 32 ; rien d'autre.
--
-- ADAPTÉ LE 12/11/2026 AUX PROVISIONS (ligne 35, INV4 ; migration `provisions`, PRÉPARÉE) : ses six rôles (rangs 420 à 470)
-- jugés À PART (contrôle 1quater, leur empreinte, que src/lib/provisionsEnBase.test.ts recalcule), au compte du catalogue
-- (`roles_du_catalogue`), et leurs comptes décalés au contrôle 32 ; rien d'autre.
--
-- ADAPTÉ LE 12/11/2026 À L'AFFECTATION DU RÉSULTAT (lignes 33 et 45, AFF2 ; migration `affectation_du_resultat`,
-- PRÉPARÉE) : ses six rôles (rangs 600 à 650) jugés À PART (contrôle 1quinquies — 1quater à sa préparation, renuméroté en
-- la réunissant à INV4 —, leur empreinte, que src/lib/affectationDuResultatEnBase.test.ts recalcule), au compte du
-- catalogue (`roles_du_catalogue`), leurs comptes décalés au contrôle 32, et `enregistrer_affectation` parmi les fonctions
-- qui lisent le compte du dirigeant (contrôle 8) ; rien d'autre.
--
-- ADAPTÉ LE 19/11/2026 À LA PART « AUTRES IMPÔTS » D'UNE ÉCHÉANCE (lot L2, point 6, EXP58-Q6 ; migration
-- `autres_impots_des_cotisations`, PRÉPARÉE) : son rôle `autres_impots` (637800, racines 635 et 637, rang 660) jugé À PART
-- (contrôle 1sexies, son empreinte, que src/lib/autresImpotsDesCotisations.test.ts recalcule), au compte du catalogue
-- (`roles_du_catalogue`), son compte décalé (637810) au contrôle 32 ; rien d'autre.
--
-- ADAPTÉ LE 15/12/2026 AUX ÉCRITURES DE LA SORTIE D'UN BIEN (migration `ecritures_des_sorties`, 312, en production depuis le
-- 10/12/2026) : ses trois rôles (657000, 757000, 462000, rangs 700 à 720) jugés À PART (contrôle 1septies, leur empreinte, que
-- src/lib/planComptable.test.ts confronte au texte de la migration), au compte du catalogue (`roles_du_catalogue`), leurs
-- comptes décalés (657100, 757100, 462100) au contrôle 32 ; rien d'autre.
--
-- SUR UNE RÉPLIQUE, EN UNE TRANSACTION (`psql -1 -f`) : le bloc range ses verdicts par `set_config(…, true)`, local à la
-- transaction, comme l'appel unique d'`execute_sql` ; joué ligne à ligne par psql sans `-1`, la lecture finale trouve un
-- réglage vide et lève « invalid input syntax for type json » — un défaut de la façon de le jouer, pas de l'essai.
do $$
declare
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  -- L'empreinte du catalogue : une ligne par rôle, « rôle|racines|compte|libellé|préfixe|ordre », dans l'ordre du
  -- catalogue. src/lib/planComptable.test.ts la recalcule depuis `ROLES_COMPTABLES` et `ROLES_DE_LA_VENTE_FACTUREE` et la
  -- lit ici. Trente-deux rôles depuis la migration `source_de_la_vente` (étape VF2) : les vingt-six de l'application, et
  -- les six de la vente facturée, que l'application ne lit pas avant l'étape VF4 et que la lecture du plan ignore.
  empreinte_catalogue constant text := 'c0f5fc674491da296f70afea19e09b0a';
  -- La même, la migration `dirigeant_au_468` (PC4-Q2, préparée) appliquée : le dirigeant non associé sous 467 ou 468. Son
  -- historique en base décide laquelle des deux le catalogue doit porter.
  empreinte_catalogue_468 constant text := 'a568112079b85b82965e17c4de77614d';
  au_468 constant boolean := exists (select 1 from supabase_migrations.schema_migrations m where m.name = 'dirigeant_au_468');
  -- Les mêmes, la migration `notes_de_frais` (B7, préparée) appliquée : le rôle `personnel` (421000, racines 421 et 4286, rang
  -- 330) s'y ajoute — trente-trois rôles. src/lib/notesDeFrais.test.ts les recalcule. Son historique en base décide.
  empreinte_catalogue_personnel constant text := 'c558802030c861d8da69077534f42a37';
  empreinte_catalogue_468_personnel constant text := '9f72319a30681dc8dd7645227e67a930';
  au_personnel constant boolean := exists (select 1 from supabase_migrations.schema_migrations m where m.name = 'notes_de_frais');
  -- Les mêmes, la migration `ecarts_de_reglement` (ligne 31, 31-changeFrais, préparée) appliquée : les deux rôles du change
  -- (656000 et 756000, racines 656 et 666, 756 et 766, rangs 340 et 350) s'y ajoutent — deux rôles de plus, avec ou sans le
  -- personnel. src/lib/ecartsDeReglement.test.ts les recalcule. Son historique en base décide.
  empreinte_catalogue_change constant text := '1b0e26c314c22f5dd664906237dc7d0d';
  empreinte_catalogue_personnel_change constant text := '7af01696bc883e2dd3c553549840013e';
  empreinte_catalogue_468_change constant text := '5e8a3670e6aa300ebefb151d8e25ddb0';
  empreinte_catalogue_468_personnel_change constant text := '54f69309659746de27e3a9c82eb47173';
  au_change constant boolean := exists (select 1 from supabase_migrations.schema_migrations m where m.name = 'ecarts_de_reglement');
  -- La migration `operations_d_inventaire` (ligne 35, INV2, préparée) appliquée : les six rôles des régularisations (486000,
  -- 487000, 408100, 418100, 445860, 445870, rangs 360 à 410) s'y ajoutent, jugés À PART (contrôle 1bis, leur empreinte, que
  -- src/lib/inventaireEnBase.test.ts recalcule) : l'empreinte du contrôle 1 se prend sans eux, et les combinaisons d'hier ne
  -- doublent pas. Son historique en base décide.
  roles_de_l_inventaire constant text[] := array['charges_constatees_avance', 'produits_constates_avance', 'factures_non_parvenues',
    'factures_a_etablir', 'tva_factures_non_parvenues', 'tva_factures_a_etablir'];
  empreinte_roles_inventaire constant text := 'e349db8bcded829117de19cc9eb86d67';
  au_inventaire constant boolean := exists (select 1 from supabase_migrations.schema_migrations m where m.name = 'operations_d_inventaire');
  -- La migration `stocks_de_cloture` (ligne 36, LIA2, préparée) appliquée : les dix rôles des stocks (rangs 500 à 590) s'y
  -- ajoutent, jugés À PART (contrôle 1ter) comme ceux de l'inventaire. Son historique en base décide.
  roles_des_stocks constant text[] := array['stocks_matieres', 'stocks_autres_approvisionnements', 'en_cours_biens',
    'en_cours_services', 'stocks_produits', 'stocks_marchandises', 'variation_stocks_matieres',
    'variation_stocks_approvisionnements', 'variation_stocks_marchandises', 'production_stockee'];
  empreinte_roles_stocks constant text := 'd4122c5bbaad869765706cb6a71ec9b4';
  aux_stocks constant boolean := exists (select 1 from supabase_migrations.schema_migrations m where m.name = 'stocks_de_cloture');
  -- La migration `provisions` (ligne 35, INV4, préparée, après INV2) appliquée : les six rôles des provisions (151100,
  -- 491000, 681500, 681700, 781500, 781700, rangs 420 à 470) s'y ajoutent, jugés À PART (contrôle 1quater, leur empreinte,
  -- que src/lib/provisionsEnBase.test.ts recalcule). Son historique en base décide.
  roles_des_provisions constant text[] := array['provisions_risques', 'depreciation_clients', 'dotations_provisions_exploitation',
    'dotations_depreciations_actif_circulant', 'reprises_provisions_exploitation', 'reprises_depreciations_actif_circulant'];
  empreinte_roles_provisions constant text := '15135d96ebdca260c366e7a6b85810c0';
  aux_provisions constant boolean := exists (select 1 from supabase_migrations.schema_migrations m where m.name = 'provisions');
  -- La migration `affectation_du_resultat` (lignes 33 et 45, AFF2, préparée) appliquée : les six rôles de l'affectation
  -- (rangs 600 à 650) s'y ajoutent, jugés À PART (contrôle 1quinquies, leur empreinte, que
  -- src/lib/affectationDuResultatEnBase.test.ts recalcule). Son historique en base décide.
  roles_de_l_affectation constant text[] := array['reserve_legale', 'reserves_statutaires', 'autres_reserves',
    'report_a_nouveau_crediteur', 'report_a_nouveau_debiteur', 'dividendes_a_payer'];
  empreinte_roles_affectation constant text := '647bc1625c4fcd6a849e57094e577b3b';
  a_l_affectation constant boolean := exists (select 1 from supabase_migrations.schema_migrations m where m.name = 'affectation_du_resultat');
  -- La migration `autres_impots_des_cotisations` (lot L2, point 6, EXP58-Q6, préparée) appliquée : le rôle des autres impôts
  -- (637800, racines 635 et 637, rang 660) s'y ajoute, jugé À PART (contrôle 1sexies, son empreinte, que
  -- src/lib/autresImpotsDesCotisations.test.ts recalcule). Son historique en base décide.
  roles_des_autres_impots constant text[] := array['autres_impots'];
  empreinte_roles_autres_impots constant text := 'fe86bbbb41ff8802a9559caebbc538d3';
  aux_autres_impots constant boolean := exists (select 1 from supabase_migrations.schema_migrations m where m.name = 'autres_impots_des_cotisations');
  -- La migration `ecritures_des_sorties` (312) appliquée : les trois rôles de la sortie d'un bien (657000, 757000, 462000,
  -- rangs 700 à 720) s'y ajoutent, jugés À PART (contrôle 1septies). Son historique en base décide.
  roles_des_sorties constant text[] := array['valeur_des_immobilisations_cedees', 'produits_des_cessions', 'creances_sur_cessions'];
  empreinte_roles_sorties constant text := '2ff5e3c6b2c6e8163866f9a12d27d94a';
  aux_sorties constant boolean := exists (select 1 from supabase_migrations.schema_migrations m where m.name = 'ecritures_des_sorties');
  roles_du_catalogue constant int := 32 + case when au_personnel then 1 else 0 end + case when au_change then 2 else 0 end
    + case when au_inventaire then 6 else 0 end + case when aux_stocks then 10 else 0 end
    + case when aux_provisions then 6 else 0 end + case when a_l_affectation then 6 else 0 end
    + case when aux_autres_impots then 1 else 0 end + case when aux_sorties then 3 else 0 end;
  -- Le `case` que cinq fonctions recopiaient : le compte du dirigeant, 108000 en trésorerie. Depuis l'étape PC2
  -- (migrations `la_base_lit_le_plan_1` à `_6`), elles lisent `compte_du_dirigeant` à sa place ; la production et
  -- l'export les portent toutes : `pc2_exigee` est vrai, et le `case` recopié est une faute.
  pc2_exigee constant boolean := true;
  -- La caisse (ligne 26.6, étape C1 ; migration `caisse`, préparée) en ajoute une sixième, qui lit le compte de
  -- l'exploitant pour un apport ou un prélèvement : attendue avec elle seulement.
  -- L'affectation du résultat (lignes 33 et 45, AFF2 ; migration `affectation_du_resultat`, préparée le 12/11/2026) en
  -- ajoute une, qui refuse une entreprise individuelle (le dirigeant au compte de l'exploitant) : attendue avec elle seulement.
  cinq constant text := 'classer_virement_personnel,ecrire_forfait_kilometrique,ecrire_mouvement_compte_bilan,'
                        || case when to_regclass('public.affectations_du_resultat') is null then '' else 'enregistrer_affectation,' end
                        || case when to_regclass('public.operations_caisse') is null then '' else 'enregistrer_operation_caisse,' end
                        || 'enregistrer_paiement_personnel_cotisation,ventiler_mouvement_bancaire';
  forme_du_case constant text :=
    '(case when (?:\w+\.)?mode_comptable = ''engagement'' then (?:\w+\.)?compte_notes_de_frais else ''108000'' end)';
  avec_case int;
  -- L'étape PC4 (migration `regler_le_plan_du_dossier`, préparée le 10/11/2026) ouvre la restauration d'un plan au
  -- super-administrateur par une policy d'insertion : les contrôles 4 et 18 attendent l'une ou l'autre base.
  pc4 constant boolean := to_regprocedure('public.regler_plan_du_dossier(uuid, jsonb)') is not null;
  restauration int;

  dossier_client uuid; dossier_libre uuid; cabinet uuid;
  plans_avant int; roles_avant int; admins_avant int; assignations_avant int; ecritures_avant int; anouveaux_avant int;
  soldes_avant int; config_avant text;
  f record; d record; n int; m int; k int; ecarts int; total int; obs text; expr text; valeur text; attendu text;
  code_recu text; message text; texte text; verdicts jsonb := '[]'::jsonb;
begin
  select mb.dossier_id into dossier_client from memberships mb where mb.user_id = client order by mb.dossier_id limit 1;
  select cabinet_id into cabinet from dossiers where id = dossier_client;
  -- Le dossier libre est le dossier `test`, nommément : « le premier dossier du cabinet sans écritures » serait un dossier
  -- réel à son premier jour, où l'essai réglerait le plan et écrirait (audit du 29/10/2026).
  select d2.id into dossier_libre from dossiers d2
   where d2.id = '001c7ed7-c23b-4590-901e-693489f8af24' and d2.cabinet_id = cabinet
     and not exists (select 1 from ecritures_brouillon e where e.dossier_id = d2.id)
     and not exists (select 1 from a_nouveaux a where a.dossier_id = d2.id)
     and not exists (select 1 from soldes_reportes s where s.dossier_id = d2.id)
     and not exists (select 1 from memberships mb where mb.dossier_id = d2.id and mb.user_id = client)
   order by d2.id limit 1;
  if dossier_client is null or cabinet is null or dossier_libre is null
     or exists (select 1 from ecritures_brouillon e where e.dossier_id = dossier_client)
     or exists (select 1 from a_nouveaux a where a.dossier_id = dossier_client)
     or exists (select 1 from soldes_reportes s where s.dossier_id = dossier_client)
     or not exists (select 1 from super_admins where user_id = chef)
     or exists (select 1 from cabinet_admins where user_id = client) or exists (select 1 from super_admins where user_id = client) then
    raise exception 'ESSAI_IMPOSSIBLE : jeu de départ introuvable, ou compte client déjà rattaché au cabinet';
  end if;
  select count(*) into plans_avant from plan_comptable_dossier;
  select count(*) into roles_avant from roles_comptables;
  select count(*) into admins_avant from cabinet_admins;
  select count(*) into assignations_avant from dossier_assignations;
  select count(*) into ecritures_avant from ecritures_brouillon;
  select count(*) into anouveaux_avant from a_nouveaux;
  select count(*) into soldes_avant from soldes_reportes;
  select string_agg(id || ':' || mode_comptable || ':' || compte_notes_de_frais, ',' order by id) into config_avant from dossiers;

  -- ══ 1 à 5. Le catalogue, le plan vide, les policies, les droits ══
  select count(*), md5(string_agg(role || '|' || array_to_string(racines, ',') || '|' || compte_defaut || '|'
           || coalesce(libelle_defaut, '') || '|' || coalesce(prefixe_auxiliaire_defaut, '') || '|' || ordre, E'\n' order by ordre))
    into n, texte from roles_comptables where not (role = any (roles_de_l_inventaire)) and not (role = any (roles_des_stocks))
      and not (role = any (roles_des_provisions)) and not (role = any (roles_de_l_affectation))
      and not (role = any (roles_des_autres_impots)) and not (role = any (roles_des_sorties));
  verdicts := verdicts || jsonb_build_object('controle', '1. le catalogue porte les 32 rôles : les 26 des constantes d''aujourd''hui, les 6 de la vente facturée (son empreinte) — 33 avec le personnel (B7), deux de plus avec le change (31)',
    'observe', n || ' rôle(s), empreinte ' || coalesce(texte, '?'), 'ok', coalesce(n = roles_du_catalogue - case when au_inventaire then 6 else 0 end - case when aux_stocks then 10 else 0 end
      - case when aux_provisions then 6 else 0 end - case when a_l_affectation then 6 else 0 end
      - case when aux_autres_impots then 1 else 0 end - case when aux_sorties then 3 else 0 end
      and texte = case
      when au_change then case
        when au_468 and au_personnel then empreinte_catalogue_468_personnel_change when au_468 then empreinte_catalogue_468_change
        when au_personnel then empreinte_catalogue_personnel_change else empreinte_catalogue_change end
      when au_468 and au_personnel then empreinte_catalogue_468_personnel when au_468 then empreinte_catalogue_468
      when au_personnel then empreinte_catalogue_personnel else empreinte_catalogue end, false));
  select count(*), md5(string_agg(role || '|' || array_to_string(racines, ',') || '|' || compte_defaut || '|'
           || coalesce(libelle_defaut, '') || '|' || coalesce(prefixe_auxiliaire_defaut, '') || '|' || ordre, E'\n' order by ordre))
    into n, texte from roles_comptables where role = any (roles_de_l_inventaire);
  verdicts := verdicts || jsonb_build_object('controle', '1bis. les six rôles des régularisations d''inventaire (INV2) : à leur empreinte si la migration operations_d_inventaire est en base, absents sinon',
    'observe', n || ' rôle(s), empreinte ' || coalesce(texte, '—'),
    'ok', coalesce(case when au_inventaire then n = 6 and texte = empreinte_roles_inventaire else n = 0 end, false));
  select count(*), md5(string_agg(role || '|' || array_to_string(racines, ',') || '|' || compte_defaut || '|'
           || coalesce(libelle_defaut, '') || '|' || coalesce(prefixe_auxiliaire_defaut, '') || '|' || ordre, E'\n' order by ordre))
    into n, texte from roles_comptables where role = any (roles_des_stocks);
  verdicts := verdicts || jsonb_build_object('controle', '1ter. les dix rôles des stocks de clôture (LIA2) : à leur empreinte si la migration stocks_de_cloture est en base, absents sinon',
    'observe', n || ' rôle(s), empreinte ' || coalesce(texte, '—'),
    'ok', coalesce(case when aux_stocks then n = 10 and texte = empreinte_roles_stocks else n = 0 end, false));
  select count(*), md5(string_agg(role || '|' || array_to_string(racines, ',') || '|' || compte_defaut || '|'
           || coalesce(libelle_defaut, '') || '|' || coalesce(prefixe_auxiliaire_defaut, '') || '|' || ordre, E'\n' order by ordre))
    into n, texte from roles_comptables where role = any (roles_des_provisions);
  verdicts := verdicts || jsonb_build_object('controle', '1quater. les six rôles des provisions (INV4) : à leur empreinte si la migration provisions est en base, absents sinon',
    'observe', n || ' rôle(s), empreinte ' || coalesce(texte, '—'),
    'ok', coalesce(case when aux_provisions then n = 6 and texte = empreinte_roles_provisions else n = 0 end, false));
  select count(*), md5(string_agg(role || '|' || array_to_string(racines, ',') || '|' || compte_defaut || '|'
           || coalesce(libelle_defaut, '') || '|' || coalesce(prefixe_auxiliaire_defaut, '') || '|' || ordre, E'\n' order by ordre))
    into n, texte from roles_comptables where role = any (roles_de_l_affectation);
  verdicts := verdicts || jsonb_build_object('controle', '1quinquies. les six rôles de l''affectation du résultat (AFF2) : à leur empreinte si la migration affectation_du_resultat est en base, absents sinon',
    'observe', n || ' rôle(s), empreinte ' || coalesce(texte, '—'),
    'ok', coalesce(case when a_l_affectation then n = 6 and texte = empreinte_roles_affectation else n = 0 end, false));
  select count(*), md5(string_agg(role || '|' || array_to_string(racines, ',') || '|' || compte_defaut || '|'
           || coalesce(libelle_defaut, '') || '|' || coalesce(prefixe_auxiliaire_defaut, '') || '|' || ordre, E'\n' order by ordre))
    into n, texte from roles_comptables where role = any (roles_des_autres_impots);
  verdicts := verdicts || jsonb_build_object('controle', '1sexies. le rôle des autres impôts (EXP58-Q6) : à son empreinte si la migration autres_impots_des_cotisations est en base, absent sinon',
    'observe', n || ' rôle(s), empreinte ' || coalesce(texte, '—'),
    'ok', coalesce(case when aux_autres_impots then n = 1 and texte = empreinte_roles_autres_impots else n = 0 end, false));
  select count(*), md5(string_agg(role || '|' || array_to_string(racines, ',') || '|' || compte_defaut || '|'
           || coalesce(libelle_defaut, '') || '|' || coalesce(prefixe_auxiliaire_defaut, '') || '|' || ordre, E'\n' order by ordre))
    into n, texte from roles_comptables where role = any (roles_des_sorties);
  verdicts := verdicts || jsonb_build_object('controle', '1septies. les trois rôles de la sortie d''un bien (312) : à leur empreinte si la migration ecritures_des_sorties est en base, absents sinon',
    'observe', n || ' rôle(s), empreinte ' || coalesce(texte, '—'),
    'ok', coalesce(case when aux_sorties then n = 3 and texte = empreinte_roles_sorties else n = 0 end, false));

  select count(*) filter (where compte_defaut !~ '^[0-9]{6}$'
                            or not exists (select 1 from unnest(racines) x(r) where left(compte_defaut, length(x.r)) = x.r)),
         count(*) filter (where libelle_defaut is null),
         string_agg(role, ',' order by ordre) filter (where libelle_defaut is null),
         string_agg(role || '=' || prefixe_auxiliaire_defaut, ',' order by ordre) filter (where prefixe_auxiliaire_defaut is not null)
    into n, m, texte, obs from roles_comptables;
  verdicts := verdicts || jsonb_build_object('controle', '2. chaque défaut tient sous sa racine en six chiffres ; seuls le capital et le résultat n''ont pas de libellé ; seuls les tiers ont un préfixe',
    'observe', n || ' hors racine, ' || m || ' sans libellé (' || coalesce(texte, '') || '), préfixes ' || coalesce(obs, 'aucun'),
    'ok', coalesce(n = 0 and texte = 'capital_individuel,resultat_benefice,resultat_perte'
                   and obs = 'fournisseurs=F,fournisseurs_immobilisations=FI,clients=C', false));

  -- Les dossiers d'essai seuls (`test` et ceux du client d'essai) : le plan de toute la base dirait celui d'un dossier réel
  -- (audit du 29/10/2026).
  select count(*) into n from plan_comptable_dossier p
   where p.dossier_id = '001c7ed7-c23b-4590-901e-693489f8af24' or p.dossier_id in (select mb.dossier_id from memberships mb where mb.user_id = client);
  verdicts := verdicts || jsonb_build_object('controle', '3. aucun dossier d''essai ne règle rien : le plan est vide',
    'observe', n || ' ligne(s)', 'ok', n = 0);

  select count(*) filter (where po.polrelid = 'public.roles_comptables'::regclass and po.polcmd = 'r'
                            and po.polroles = array['authenticated'::regrole]::oid[] and pg_get_expr(po.polqual, po.polrelid) = 'true'),
         count(*) filter (where po.polrelid = 'public.plan_comptable_dossier'::regclass and po.polcmd = 'r'
                            and po.polroles = array['authenticated'::regrole]::oid[]
                            and pg_get_expr(po.polqual, po.polrelid) = 'admin_du_dossier(dossier_id)'),
         count(*) filter (where po.polrelid = 'public.plan_comptable_dossier'::regclass and po.polcmd = 'a'
                            and po.polroles = array['authenticated'::regrole]::oid[] and po.polqual is null
                            and pg_get_expr(po.polwithcheck, po.polrelid) = 'is_super_admin()'),
         count(*)
    into n, m, restauration, k from (select * from pg_policy where not (polname = 'deux_facteurs' and not polpermissive)) po where po.polrelid in ('public.roles_comptables'::regclass, 'public.plan_comptable_dossier'::regclass);
  select count(*) into total from pg_class c where c.oid in ('public.roles_comptables'::regclass, 'public.plan_comptable_dossier'::regclass)
   and c.relrowsecurity;
  verdicts := verdicts || jsonb_build_object('controle', '4. une policy de lecture par table, aux connectés : le catalogue pour tous, le plan sur admin_du_dossier ; '
      || case when pc4 then 'une d''écriture, l''insertion de la restauration au super-administrateur (PC4)' else 'aucune d''écriture' end || ' ; RLS active',
    'observe', k || ' policy(s), ' || n || ' + ' || m || ' + ' || restauration || ' conforme(s), RLS sur ' || total || ' table(s)',
    'ok', coalesce(n = 1 and m = 1 and restauration = pc4::int and k = 2 + pc4::int and total = 2, false));

  select string_agg(p.proname || ':' || case when p.prosecdef then 'definer' else 'invoker' end || ':' || p.provolatile::text
           || ':anon=' || has_function_privilege('anon', p.oid, 'execute')
           || ':connecte=' || has_function_privilege('authenticated', p.oid, 'execute'), ', ' order by p.proname)
    into obs from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('compte_du_role', 'compte_du_dirigeant', 'plan_du_dossier', 'garder_plan_comptable_dossier');
  verdicts := verdicts || jsonb_build_object('controle', '5. les trois fonctions aux droits de l''appelant, stables, exécutables par les connectés et non par l''anonyme ; la garde DEFINER, par personne',
    'observe', coalesce(obs, 'aucune'),
    'ok', coalesce(obs = 'compte_du_dirigeant:invoker:s:anon=false:connecte=true, compte_du_role:invoker:s:anon=false:connecte=true, '
                      || 'garder_plan_comptable_dossier:definer:v:anon=false:connecte=false, plan_du_dossier:invoker:s:anon=false:connecte=true', false));

  -- ══ 6 à 11. La neutralité ══
  select count(*), count(*) filter (where public.compte_du_role(d2.id, r.role) is distinct from r.compte_defaut)
    into total, ecarts from dossiers d2 cross join roles_comptables r
   where d2.id = '001c7ed7-c23b-4590-901e-693489f8af24' or d2.id in (select mb.dossier_id from memberships mb where mb.user_id = client);
  verdicts := verdicts || jsonb_build_object('controle', '6. pour chaque dossier d''essai et chaque rôle, compte_du_role rend le défaut d''aujourd''hui',
    'observe', ecarts || ' écart(s) sur ' || total, 'ok', coalesce(ecarts = 0 and total >= 2 * roles_du_catalogue, false));

  code_recu := null; message := null;
  begin
    perform public.compte_du_role(dossier_libre, 'role_qui_n_existe_pas');
  exception when others then code_recu := sqlstate; message := sqlerrm;
  end;
  verdicts := verdicts || jsonb_build_object('controle', '7. un rôle inconnu fait lever compte_du_role (22023), jamais un compte nul',
    'observe', coalesce(code_recu, 'ACCEPTÉ') || ' ' || coalesce(message, ''),
    'ok', coalesce(code_recu = '22023' and message = 'Rôle comptable inconnu : « role_qui_n_existe_pas ».', false));

  -- La forme de chacune : le `case` recopié (avant l'étape PC2) ou `compte_du_dirigeant` (après), jamais les deux.
  select string_agg(p.proname || ':' || case when p.prosrc ~ 'else ''108000'' end' then 'case' else 'compte_du_dirigeant' end,
                    ',' order by p.proname),
         string_agg(p.proname, ',' order by p.proname),
         count(*) filter (where p.prosrc ~ 'else ''108000'' end'
                            and ((regexp_match(p.prosrc, forme_du_case))[1] is null
                                 or (select count(*) from regexp_matches(p.prosrc, 'else ''108000'' end', 'g')) <> 1)),
         count(*) filter (where p.prosrc ~ 'public\.compte_du_dirigeant\('
                            and (select count(*) from regexp_matches(p.prosrc, 'public\.compte_du_dirigeant\(', 'g')) <> 1),
         count(*) filter (where p.prosrc ~ 'else ''108000'' end' and p.prosrc ~ 'public\.compte_du_dirigeant\('),
         count(*) filter (where p.prosrc ~ 'else ''108000'' end')
    into obs, texte, n, m, k, avec_case
    from pg_proc p where p.pronamespace = 'public'::regnamespace
     and (p.prosrc ~ 'else ''108000'' end' or p.prosrc ~ 'public\.compte_du_dirigeant\(');
  verdicts := verdicts || jsonb_build_object('controle', '8. les cinq fonctions qui lisent le compte du dirigeant (six avec la caisse, étape C1) le lisent une fois chacune, par le case recopié (avant l''étape PC2) ou par compte_du_dirigeant (après), jamais les deux',
    'observe', coalesce(obs, 'aucune') || ' ; ' || coalesce(n, 0) || ' case hors forme ou répété, ' || coalesce(m, 0)
      || ' compte_du_dirigeant répété, ' || coalesce(k, 0) || ' aux deux formes',
    'ok', coalesce(texte = cinq and n = 0 and m = 0 and k = 0 and (avec_case = 0 or not pc2_exigee), false));

  -- Le `case` de chaque fonction, lu dans son texte et évalué tel quel sur chaque dossier, puis sur le dossier libre dans
  -- les six configurations (trésorerie ou engagement, et chacun des trois comptes du dirigeant).
  ecarts := 0; total := 0; code_recu := null;
  begin
    for k in 0..6 loop
      if k > 0 then
        update dossiers set mode_comptable = case when k <= 3 then 'tresorerie' else 'engagement' end,
                            compte_notes_de_frais = (array['455000', '108000', '467000'])[1 + (k - 1) % 3]
         where id = dossier_libre;
      end if;
      for f in select p.proname, (regexp_match(p.prosrc, forme_du_case))[1] as cas from pg_proc p
                where p.pronamespace = 'public'::regnamespace and p.prosrc ~ 'else ''108000'' end' loop
        for d in select d2.id from dossiers d2 where k = 0 or d2.id = dossier_libre loop
          execute format('select %s from public.dossiers d where d.id = $1', f.cas) into attendu using d.id;
          total := total + 1;
          if public.compte_du_dirigeant(d.id) is distinct from attendu then ecarts := ecarts + 1; end if;
        end loop;
      end loop;
    end loop;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate; message := sqlerrm;
  end;
  verdicts := verdicts || jsonb_build_object('controle',
      case when avec_case = 0 then '9. SANS OBJET : aucune des cinq ne recopie plus le case, elles lisent compte_du_dirigeant (contrôle 8)'
           else '9. compte_du_dirigeant rend ce que rend le case de chacune des fonctions qui le recopient encore, sur chaque dossier et dans les six configurations' end,
    'observe', ecarts || ' écart(s) sur ' || total || ', ' || coalesce(code_recu, '?') || case when code_recu = 'P0001' then '' else ' ' || coalesce(message, '') end,
    'ok', coalesce(ecarts = 0 and total >= avec_case * 2 + avec_case * 6 and code_recu = 'P0001', false));

  verdicts := verdicts || jsonb_build_object('controle', '10. compte_du_dirigeant d''un dossier inconnu est nul, comme le select … into des cinq fonctions',
    'observe', coalesce(public.compte_du_dirigeant(gen_random_uuid()), 'nul'),
    'ok', public.compte_du_dirigeant(gen_random_uuid()) is null);

  n := null; obs := null; code_recu := null;
  begin
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    select count(*),
           string_agg(x.role || '=' || x.compte || '=' || coalesce(x.libelle, '') || '=' || coalesce(x.prefixe_auxiliaire, '') || '=' || x.origine,
                      E'\n' order by x.rang)
      into n, obs from public.plan_du_dossier(dossier_libre) with ordinality x(role, compte, libelle, prefixe_auxiliaire, origine, rang);
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate;
  end;
  reset role;
  select string_agg(r.role || '=' || r.compte_defaut || '=' || coalesce(r.libelle_defaut, '') || '=' || coalesce(r.prefixe_auxiliaire_defaut, '')
           || '=application', E'\n' order by r.ordre)
    into texte from roles_comptables r;
  verdicts := verdicts || jsonb_build_object('controle', '11. plan_du_dossier rend le catalogue, dans son ordre, aux défauts, d''origine « application »',
    'observe', coalesce(n::text, '?') || ' ligne(s), ' || case when obs = texte then 'égales au catalogue' else 'DIFFÉRENTES' end || ', ' || coalesce(code_recu, '?'),
    'ok', coalesce(n = roles_du_catalogue and obs = texte and code_recu = 'P0001', false));

  -- ══ 12 à 17. La lecture, profil par profil, une ligne réglée dans le dossier libre et une dans celui du client ══
  -- 12. L'anonyme.
  n := null; m := null; obs := null; code_recu := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100'), (dossier_client, 'banque', '512200');
    set local role anon;
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    select count(*) into n from roles_comptables;
    select count(*) into m from plan_comptable_dossier;
    begin
      perform public.plan_du_dossier(dossier_libre);
      obs := 'plan_du_dossier ACCEPTÉ';
    exception when others then obs := 'plan_du_dossier ' || sqlstate || ' ' || sqlerrm;
    end;
    begin
      perform public.compte_du_role(dossier_libre, 'banque');
      obs := obs || ', compte_du_role ACCEPTÉ';
    exception when others then obs := obs || ', compte_du_role ' || sqlstate || ' ' || sqlerrm;
    end;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '12. l''anonyme ne lit ni le catalogue ni le plan, et n''appelle aucune des fonctions',
    'observe', coalesce(n::text, '?') || ' rôle(s), ' || coalesce(m::text, '?') || ' ligne(s), ' || coalesce(obs, '?') || ', ' || coalesce(code_recu, '?'),
    'ok', coalesce(n = 0 and m = 0 and obs = 'plan_du_dossier 42501 permission denied for function plan_du_dossier, compte_du_role 42501 permission denied for function compte_du_role'
                   and code_recu = 'P0001', false));

  -- 13. Le compte rattaché à rien.
  n := null; m := null; obs := null; code_recu := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100'), (dossier_client, 'banque', '512200');
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
    select count(*) into n from roles_comptables;
    select count(*) into m from plan_comptable_dossier;
    begin
      perform public.plan_du_dossier(dossier_libre);
      obs := 'ACCEPTÉ';
    exception when others then obs := sqlstate || ' ' || sqlerrm;
    end;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '13. un compte rattaché à rien lit le catalogue, aucune ligne du plan, et plan_du_dossier le refuse',
    'observe', coalesce(n::text, '?') || ' rôle(s), ' || coalesce(m::text, '?') || ' ligne(s), ' || coalesce(obs, '?') || ', ' || coalesce(code_recu, '?'),
    'ok', coalesce(n = roles_du_catalogue and m = 0 and obs = '42501 Accès refusé à ce dossier.' and code_recu = 'P0001', false));

  -- 14. Le client, sur SON dossier, où un compte est réglé.
  n := null; m := null; obs := null; valeur := null; code_recu := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100'), (dossier_client, 'banque', '512200');
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
    select count(*) into n from roles_comptables;
    select count(*) into m from plan_comptable_dossier;
    valeur := public.compte_du_role(dossier_client, 'banque');
    begin
      perform public.plan_du_dossier(dossier_client);
      obs := 'ACCEPTÉ';
    exception when others then obs := sqlstate || ' ' || sqlerrm;
    end;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '14. le client lit le catalogue, aucune ligne du plan — pas même celle de son dossier —, plan_du_dossier le refuse, et compte_du_role ne lui rend que le défaut',
    'observe', coalesce(n::text, '?') || ' rôle(s), ' || coalesce(m::text, '?') || ' ligne(s), ' || coalesce(obs, '?') || ', banque '
      || coalesce(valeur, '?') || ', ' || coalesce(code_recu, '?'),
    'ok', coalesce(n = roles_du_catalogue and m = 0 and obs = '42501 Accès refusé à ce dossier.' and valeur = '512000' and code_recu = 'P0001', false));

  -- 15. Le membre du cabinet affecté à aucun dossier.
  n := null; obs := null; code_recu := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100'), (dossier_client, 'banque', '512200');
    insert into cabinet_admins (user_id, cabinet_id, role) values (client, cabinet, 'comptable');
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
    select count(*) into n from plan_comptable_dossier;
    begin
      perform public.plan_du_dossier(dossier_libre);
      obs := 'ACCEPTÉ';
    exception when others then obs := sqlstate || ' ' || sqlerrm;
    end;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '15. un membre du cabinet à qui le dossier n''est pas ouvert ne lit aucune ligne du plan, et plan_du_dossier le refuse',
    'observe', coalesce(n::text, '?') || ' ligne(s), ' || coalesce(obs, '?') || ', ' || coalesce(code_recu, '?'),
    'ok', coalesce(n = 0 and obs = '42501 Accès refusé à ce dossier.' and code_recu = 'P0001', false));

  -- 16. Le membre affecté au dossier libre.
  n := null; obs := null; valeur := null; code_recu := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100'), (dossier_client, 'banque', '512200');
    insert into cabinet_admins (user_id, cabinet_id, role) values (client, cabinet, 'comptable');
    insert into dossier_assignations (dossier_id, user_id) values (dossier_libre, client);
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
    select string_agg(dossier_id::text || '/' || role || '/' || compte, ',') into obs from plan_comptable_dossier;
    select count(*), max(x.compte) filter (where x.role = 'banque' and x.origine = 'dossier') into n, valeur
      from public.plan_du_dossier(dossier_libre) x;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '16. le membre affecté au dossier en lit la ligne réglée, et celle-là seule ; plan_du_dossier la lui rend',
    'observe', coalesce(obs, 'aucune ligne') || ', ' || coalesce(n::text, '?') || ' rôle(s), banque ' || coalesce(valeur, '?') || ', ' || coalesce(code_recu, '?'),
    'ok', coalesce(obs = dossier_libre::text || '/banque/512100' and n = roles_du_catalogue and valeur = '512100' and code_recu = 'P0001', false));

  -- 17. Le chef.
  m := null; n := null; valeur := null; code_recu := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100'), (dossier_client, 'banque', '512200');
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    -- Les lignes des deux dossiers de l'essai : le chef, super-administrateur, verrait celles de toute la base (audit du
    -- 29/10/2026).
    select count(*) into m from plan_comptable_dossier where dossier_id in (dossier_libre, dossier_client);
    select count(*), max(x.compte) filter (where x.role = 'banque') into n, valeur from public.plan_du_dossier(dossier_client) x;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '17. le chef lit les lignes réglées de ses dossiers, et plan_du_dossier les lui rend',
    'observe', coalesce(m::text, '?') || ' ligne(s), ' || coalesce(n::text, '?') || ' rôle(s), banque du dossier du client ' || coalesce(valeur, '?') || ', ' || coalesce(code_recu, '?'),
    'ok', coalesce(m = 2 and n = roles_du_catalogue and valeur = '512200' and code_recu = 'P0001', false));

  -- ══ 18 et 19. Aucune écriture directe par les six profils ══
  -- Le plan : sur un dossier sans écriture, une ligne que la garde accepterait (la restauration du super-administrateur
  -- passe par elle) — le refus du chef doit être celui de la RLS, faute de policy d'écriture.
  obs := '';
  for f in select * from (values ('anonyme', null::uuid, false, false, false), ('rattaché à rien', gen_random_uuid(), false, false, false),
                                 ('client', client, false, false, false), ('membre non affecté', client, true, false, false),
                                 ('membre affecté', client, true, true, false), ('chef', chef, false, false, true))
                    as p(profil, sub, membre, affecte, est_chef) loop
    begin
      if f.membre then insert into cabinet_admins (user_id, cabinet_id, role) values (client, cabinet, 'comptable'); end if;
      if f.affecte then insert into dossier_assignations (dossier_id, user_id) values (dossier_libre, client); end if;
      if f.sub is null then
        set local role anon;
        perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
      else
        set local role authenticated;
        perform set_config('request.jwt.claims', json_build_object('sub', f.sub, 'role', 'authenticated')::text, true);
      end if;
      code_recu := null; message := null;
      begin
        insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100');
        code_recu := 'ACCEPTÉ';
      exception when others then code_recu := sqlstate; message := sqlerrm;
      end;
      obs := obs || f.profil || ' : plan ' || code_recu || case when f.est_chef then ' (' || coalesce(message, '') || ')' else '' end;
      code_recu := null;
      begin
        insert into roles_comptables (role, racines, compte_defaut, libelle_defaut, ordre) values ('role_essai', '{512}', '512900', 'Essai', 999);
        code_recu := 'ACCEPTÉ';
      exception when others then code_recu := sqlstate;
      end;
      obs := obs || ', catalogue ' || code_recu || ' ; ';
      raise exception 'ANNULATION_ESSAI';
    exception when sqlstate 'P0001' then null;
    end;
    reset role;
  end loop;
  verdicts := verdicts || jsonb_build_object('controle', '18. aucun des six profils n''insère un rôle, ni une ligne du plan (42501) — '
      || case when pc4 then 'hors le chef super-administrateur, à qui la policy de PC4 ouvre la restauration' else 'pour le chef super-administrateur, le refus de la RLS' end,
    'observe', obs,
    'ok', obs = 'anonyme : plan 42501, catalogue 42501 ; rattaché à rien : plan 42501, catalogue 42501 ; client : plan 42501, catalogue 42501 ; '
             || 'membre non affecté : plan 42501, catalogue 42501 ; membre affecté : plan 42501, catalogue 42501 ; '
             || case when pc4 then 'chef : plan ACCEPTÉ (), catalogue 42501 ; '
                     else 'chef : plan 42501 (new row violates row-level security policy for table "plan_comptable_dossier"), catalogue 42501 ; ' end);

  obs := '';
  for f in select * from (values ('rattaché à rien', gen_random_uuid(), false, false), ('client', client, false, false),
                                 ('membre non affecté', client, true, false), ('membre affecté', client, true, true), ('chef', chef, false, false))
                    as p(profil, sub, membre, affecte) loop
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
      insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100'), (dossier_client, 'banque', '512200');
      if f.membre then insert into cabinet_admins (user_id, cabinet_id, role) values (client, cabinet, 'comptable'); end if;
      if f.affecte then insert into dossier_assignations (dossier_id, user_id) values (dossier_libre, client); end if;
      set local role authenticated;
      perform set_config('request.jwt.claims', json_build_object('sub', f.sub, 'role', 'authenticated')::text, true);
      -- Les deux mises à jour visent ce que l'essai a posé (le plan est vide hors de ce bloc, contrôle 3) et un rôle :
      -- l'outil d'exécution retient une mise à jour SANS `where` pour une confirmation qui n'arrive pas (10/10/2026).
      update plan_comptable_dossier set compte = '512300' where dossier_id in (dossier_libre, dossier_client);
      get diagnostics n = row_count;
      update roles_comptables set libelle_defaut = 'Réécrit' where role = 'banque';
      get diagnostics m = row_count;
      obs := obs || f.profil || ' ' || n || '/' || m || ' ; ';
      raise exception 'ANNULATION_ESSAI';
    exception when sqlstate 'P0001' then null;
              when others then obs := obs || f.profil || ' ' || sqlstate || ' ; ';
    end;
    reset role;
  end loop;
  verdicts := verdicts || jsonb_build_object('controle', '19. aucun profil connecté ne modifie les lignes du plan ni un rôle : aucune ligne touchée',
    'observe', obs,
    'ok', obs = 'rattaché à rien 0/0 ; client 0/0 ; membre non affecté 0/0 ; membre affecté 0/0 ; chef 0/0 ; ');

  -- ══ 20 à 31. La garde, pour ce qui passe la RLS (le propriétaire de la base) ══
  for f in select * from (values
      ('20. sans session', null::uuid, '42501', null::text),
      ('21. sous la session du client', client, '42501', null),
      ('22. sous la session d''un chef qui n''est pas super-administrateur', client, '42501', 'chef'),
      ('23. sous la session du super-administrateur, dans un dossier sans écriture : la restauration', chef, 'ACCEPTÉ', null),
      ('24. dans un dossier qui porte une écriture', chef, '23514', 'ecriture'),
      ('24b. dans un dossier qui porte un à-nouveau', chef, '23514', 'a_nouveau'),
      ('24c. dans un dossier qui porte un solde reporté', chef, '23514', 'solde_reporte')) as p(controle, sub, attendu, cas) loop
    code_recu := null; message := null;
    begin
      if f.cas = 'chef' then insert into cabinet_admins (user_id, cabinet_id, role) values (client, cabinet, 'comptable_en_chef'); end if;
      perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
      if f.cas = 'ecriture' then
        insert into ecritures_brouillon (dossier_id, compte, libelle, sens, montant, date) values (dossier_libre, '606100', 'essai plan', 'debit', 1, current_date);
      elsif f.cas = 'a_nouveau' then
        insert into a_nouveaux (dossier_id, date, compte, libelle, sens, montant, source_nom, source_empreinte)
        values (dossier_libre, make_date(extract(year from current_date)::int, 1, 1), '512000', 'Banque', 'debit', 1, 'essai plan', repeat('0', 64));
      elsif f.cas = 'solde_reporte' then
        insert into soldes_reportes (dossier_id, date, compte, libelle, sens, montant, source_nom, source_empreinte)
        values (dossier_libre, make_date(extract(year from current_date)::int, 1, 1), '512000', 'Banque', 'debit', 1, 'essai plan', repeat('0', 64));
      end if;
      perform set_config('request.jwt.claims', case when f.sub is null then '' else json_build_object('sub', f.sub, 'role', 'authenticated')::text end, true);
      begin
        insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100');
        code_recu := 'ACCEPTÉ';
      exception when others then code_recu := sqlstate; message := sqlerrm;
      end;
      raise exception 'ANNULATION_ESSAI';
    exception when sqlstate 'P0001' then null;
              when others then code_recu := 'PRÉPARATION ' || sqlstate; message := sqlerrm;
    end;
    verdicts := verdicts || jsonb_build_object('controle', f.controle || ' : ' || f.attendu,
      'observe', coalesce(code_recu, '?') || ' ' || coalesce(message, ''),
      'ok', coalesce(code_recu = f.attendu and (f.attendu <> '42501' or message like 'Le plan comptable d''un dossier ne s''écrit pas directement%')
                     and (f.attendu <> '23514' or message like 'Ce dossier porte déjà des écritures%'), false));
  end loop;

  -- Ce qu'une ligne EST : la forme (hypothèse Q5), la racine, le préfixe, le rôle connu, l'unicité, le libellé, l'origine.
  for f in select * from (values
      ('25. un compte de cinq chiffres', 'banque', '51210', null::text, null::text, '23514', 'Le compte du rôle « banque » s''écrit en six chiffres : « 51210 » n''en est pas un.'),
      ('25b. un compte de sept chiffres (hypothèse Q5)', 'banque', '5121000', null, null, '23514', 'Le compte du rôle « banque » s''écrit en six chiffres : « 5121000 » n''en est pas un.'),
      ('25c. un compte qui n''est pas fait de chiffres', 'banque', '512ABC', null, null, '23514', 'Le compte du rôle « banque » s''écrit en six chiffres : « 512ABC » n''en est pas un.'),
      ('26. la banque hors de sa racine', 'banque', '411000', null, null, '23514', 'Le compte du rôle « banque » commence par sa racine du plan comptable (512) : « 411000 » n''en est pas un.'),
      ('26b. le dirigeant non associé au 468 : refusé, puis admis la migration dirigeant_au_468 appliquée (43-Q7, PC4-Q2)',
        'autres_debiteurs_crediteurs', '468000', null, null, case when au_468 then 'ACCEPTÉ' else '23514' end,
        case when au_468 then null else 'Le compte du rôle « autres_debiteurs_crediteurs » commence par sa racine du plan comptable (467) : « 468000 » n''en est pas un.' end),
      ('27. un préfixe d''auxiliaires sur la banque', 'banque', '512100', 'BQ', null, '23514',
        'Seuls les comptes de tiers (fournisseurs, fournisseurs d''immobilisations, clients) portent un préfixe de comptes auxiliaires : pas le rôle « banque ».'),
      ('27b. un préfixe en minuscules', 'fournisseurs', '401100', 'fo', null, '23514',
        'Le préfixe des comptes auxiliaires du rôle « fournisseurs » s''écrit d''une à cinq lettres majuscules ou chiffres : « fo » n''en est pas un.'),
      ('27c. un préfixe de six caractères', 'fournisseurs', '401100', 'FOURNI', null, '23514',
        'Le préfixe des comptes auxiliaires du rôle « fournisseurs » s''écrit d''une à cinq lettres majuscules ou chiffres : « FOURNI » n''en est pas un.'),
      ('27d. le préfixe d''un tiers', 'fournisseurs', '401100', 'FO', null, 'ACCEPTÉ', null),
      ('28. un rôle inconnu de la base : la clé étrangère (point NON VÉRIFIÉ 7)', 'role_d_une_base_plus_recente', '512100', null, null, '23503',
        'insert or update on table "plan_comptable_dossier" violates foreign key constraint "plan_comptable_dossier_role_fkey"'),
      ('29. deux lignes pour le même rôle', 'banque', '512100', null, 'deux', '23505',
        'duplicate key value violates unique constraint "plan_comptable_dossier_pkey"'),
      ('30. un libellé blanc', 'banque', '512100', null, 'libelle', '23514',
        'new row for relation "plan_comptable_dossier" violates check constraint "plan_comptable_dossier_libelle"'),
      ('30b. une origine inconnue', 'banque', '512100', null, 'origine', '23514',
        'new row for relation "plan_comptable_dossier" violates check constraint "plan_comptable_dossier_origine"'),
      ('30c. un compte qui n''est pas fait de chiffres, sous un rôle que la garde ne connaît pas : la contrainte de la colonne',
        'role_d_une_base_plus_recente', '9ABC', null, null, '23514',
        'new row for relation "plan_comptable_dossier" violates check constraint "plan_comptable_dossier_compte"'))
    as p(controle, role, compte, prefixe, cas, attendu, raison) loop
    code_recu := null; message := null;
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
      if f.cas = 'deux' then
        insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, f.role, f.compte);
      end if;
      begin
        insert into plan_comptable_dossier (dossier_id, role, compte, prefixe_auxiliaire, libelle, origine)
        values (dossier_libre, f.role, f.compte, f.prefixe, case when f.cas = 'libelle' then E' \t' end,
                case when f.cas = 'origine' then 'saisie' else 'dossier' end);
        code_recu := 'ACCEPTÉ';
      exception when others then code_recu := sqlstate; message := sqlerrm;
      end;
      raise exception 'ANNULATION_ESSAI';
    exception when sqlstate 'P0001' then null;
              when others then code_recu := 'PRÉPARATION ' || sqlstate; message := sqlerrm;
    end;
    verdicts := verdicts || jsonb_build_object('controle', f.controle || ' : ' || f.attendu,
      'observe', coalesce(code_recu, '?') || ' ' || coalesce(message, ''),
      'ok', coalesce(code_recu = f.attendu and message is not distinct from f.raison, false));
  end loop;

  -- 31. Une ligne ne se modifie pas, même par le super-administrateur qui passe la RLS.
  code_recu := null; message := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100');
    begin
      update plan_comptable_dossier set compte = '512200' where dossier_id = dossier_libre and role = 'banque';
      code_recu := 'ACCEPTÉ';
    exception when others then code_recu := sqlstate; message := sqlerrm;
    end;
    raise exception 'ANNULATION_ESSAI';
  exception when sqlstate 'P0001' then null;
  end;
  verdicts := verdicts || jsonb_build_object('controle', '31. une ligne du plan ne se modifie pas directement, même sous la session du super-administrateur (42501)',
    'observe', coalesce(code_recu, '?') || ' ' || coalesce(message, ''),
    'ok', coalesce(code_recu = '42501' and message = 'Une ligne du plan comptable d''un dossier ne se modifie pas directement.', false));

  -- ══ 32. Le plan décalé (`PLAN_DECALE`, src/lib/planComptable.ts) s'écrit, et les trois fonctions le relisent ══
  -- Les six rôles de la vente facturée (étape VF2), dans `ROLES_COMPTABLES` depuis VF4a, y prennent un compte décalé
  -- écrit ici : le plan s'écrit tout entier, sur les 32 rôles du catalogue.
  n := null; m := null; k := null; obs := null; valeur := null; attendu := null; texte := null; code_recu := null; message := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into plan_comptable_dossier (dossier_id, role, compte, prefixe_auxiliaire)
    select dossier_libre, v.role, v.compte, v.prefixe from (values
      ('banque', '512100', null), ('tva_deductible', '445661', null), ('tva_immobilisations', '445621', null),
      ('tva_collectee', '445711', null), ('tva_a_decaisser', '445511', null), ('credit_tva_a_reporter', '445671', null),
      ('remboursement_tva_demande', '445831', null), ('arrondi_charge', '658100', null), ('arrondi_produit', '758100', null),
      ('fournisseurs', '401100', 'FO'), ('fournisseurs_immobilisations', '404100', 'IM'), ('clients', '411100', 'CL'),
      ('exploitant', '108100', null), ('associe', '455100', null), ('autres_debiteurs_crediteurs', '467100', null),
      ('emprunt', '164100', null), ('interets_emprunt', '661110', null), ('assurance_emprunt', '616810', null),
      ('cotisations_exploitant', '646100', null), ('dotations_amortissements', '681110', null),
      ('indemnites_kilometriques', '625111', null), ('virements_internes', '580100', null),
      ('depots_cautionnements_verses', '275100', null), ('capital_individuel', '101100', null),
      ('resultat_benefice', '120100', null), ('resultat_perte', '129100', null),
      ('prestations_de_services', '706100', null), ('ventes_de_biens', '707100', null),
      ('tva_collectee_en_attente', '445801', null), ('valeurs_a_l_encaissement', '511100', null),
      ('caisse', '531000', null), ('services_bancaires', '627100', null)) as v(role, compte, prefixe);
    get diagnostics n = row_count;
    -- Le personnel (B7, migration `notes_de_frais`, préparée) : en base, son compte décalé s'écrit aussi — le plan tout entier.
    if au_personnel then
      insert into plan_comptable_dossier (dossier_id, role, compte, prefixe_auxiliaire) values (dossier_libre, 'personnel', '421100', null);
      n := n + 1;
    end if;
    -- Le change (ligne 31, migration `ecarts_de_reglement`, préparée) : ses deux comptes décalés, sous le 656 et le 756.
    if au_change then
      insert into plan_comptable_dossier (dossier_id, role, compte, prefixe_auxiliaire)
      values (dossier_libre, 'pertes_de_change', '656100', null), (dossier_libre, 'gains_de_change', '756100', null);
      n := n + 2;
    end if;
    -- L'inventaire (ligne 35, migration `operations_d_inventaire`, préparée) : ses six comptes décalés.
    if au_inventaire then
      insert into plan_comptable_dossier (dossier_id, role, compte, prefixe_auxiliaire)
      values (dossier_libre, 'charges_constatees_avance', '486100', null), (dossier_libre, 'produits_constates_avance', '487100', null),
             (dossier_libre, 'factures_non_parvenues', '408110', null), (dossier_libre, 'factures_a_etablir', '418110', null),
             (dossier_libre, 'tva_factures_non_parvenues', '445861', null), (dossier_libre, 'tva_factures_a_etablir', '445871', null);
      n := n + 6;
    end if;
    -- Les stocks de clôture (ligne 36, migration `stocks_de_cloture`, préparée) : leurs dix comptes décalés.
    if aux_stocks then
      insert into plan_comptable_dossier (dossier_id, role, compte, prefixe_auxiliaire)
      values (dossier_libre, 'stocks_matieres', '311000', null), (dossier_libre, 'stocks_autres_approvisionnements', '321000', null),
             (dossier_libre, 'en_cours_biens', '331000', null), (dossier_libre, 'en_cours_services', '341000', null),
             (dossier_libre, 'stocks_produits', '355100', null), (dossier_libre, 'stocks_marchandises', '371000', null),
             (dossier_libre, 'variation_stocks_matieres', '603110', null), (dossier_libre, 'variation_stocks_approvisionnements', '603210', null),
             (dossier_libre, 'variation_stocks_marchandises', '603710', null), (dossier_libre, 'production_stockee', '713500', null);
      n := n + 10;
    end if;
    -- Les provisions (ligne 35, migration `provisions`, préparée) : leurs six comptes décalés.
    if aux_provisions then
      insert into plan_comptable_dossier (dossier_id, role, compte, prefixe_auxiliaire)
      values (dossier_libre, 'provisions_risques', '151800', null), (dossier_libre, 'depreciation_clients', '491100', null),
             (dossier_libre, 'dotations_provisions_exploitation', '681510', null),
             (dossier_libre, 'dotations_depreciations_actif_circulant', '681710', null),
             (dossier_libre, 'reprises_provisions_exploitation', '781510', null),
             (dossier_libre, 'reprises_depreciations_actif_circulant', '781710', null);
      n := n + 6;
    end if;
    -- L'affectation du résultat (lignes 33 et 45, migration `affectation_du_resultat`, préparée) : ses six comptes décalés.
    if a_l_affectation then
      insert into plan_comptable_dossier (dossier_id, role, compte, prefixe_auxiliaire)
      values (dossier_libre, 'reserve_legale', '106110', null), (dossier_libre, 'reserves_statutaires', '106310', null),
             (dossier_libre, 'autres_reserves', '106810', null), (dossier_libre, 'report_a_nouveau_crediteur', '110100', null),
             (dossier_libre, 'report_a_nouveau_debiteur', '119100', null), (dossier_libre, 'dividendes_a_payer', '457100', null);
      n := n + 6;
    end if;
    -- La part « autres impôts » (lot L2, point 6, migration `autres_impots_des_cotisations`, préparée) : son compte décalé.
    if aux_autres_impots then
      insert into plan_comptable_dossier (dossier_id, role, compte, prefixe_auxiliaire) values (dossier_libre, 'autres_impots', '637810', null);
      n := n + 1;
    end if;
    -- La sortie d'un bien (migration `ecritures_des_sorties`, 312) : ses trois comptes décalés.
    if aux_sorties then
      insert into plan_comptable_dossier (dossier_id, role, compte, prefixe_auxiliaire) values
        (dossier_libre, 'valeur_des_immobilisations_cedees', '657100', null), (dossier_libre, 'produits_des_cessions', '757100', null),
        (dossier_libre, 'creances_sur_cessions', '462100', null);
      n := n + 3;
    end if;
    select count(*) filter (where public.compte_du_role(dossier_libre, p.role) is distinct from p.compte),
           count(*) filter (where public.compte_du_role(dossier_client, p.role) is distinct from r.compte_defaut)
      into m, k from plan_comptable_dossier p join roles_comptables r on r.role = p.role where p.dossier_id = dossier_libre;
    valeur := public.compte_du_dirigeant(dossier_libre);
    update dossiers set mode_comptable = 'engagement', compte_notes_de_frais = '455000' where id = dossier_libre;
    attendu := public.compte_du_dirigeant(dossier_libre);
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    select string_agg(x.role || '=' || x.compte || '=' || coalesce(x.prefixe_auxiliaire, '') || '=' || x.origine, ',' order by x.rang)
      into texte from public.plan_du_dossier(dossier_libre) with ordinality x(role, compte, libelle, prefixe_auxiliaire, origine, rang);
    select string_agg(p.role || '=' || p.compte || '=' || coalesce(p.prefixe_auxiliaire, r.prefixe_auxiliaire_defaut, '') || '=dossier', ',' order by r.ordre)
      into obs from plan_comptable_dossier p join roles_comptables r on r.role = p.role where p.dossier_id = dossier_libre;
    raise exception 'ANNULATION_ESSAI';
  exception when sqlstate 'P0001' then null;
            when others then code_recu := sqlstate; message := sqlerrm;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '32. le plan décalé s''écrit tout entier ; compte_du_role le rend pour son dossier et les défauts ailleurs, compte_du_dirigeant le 108100 en trésorerie et le compte choisi en engagement, plan_du_dossier ses comptes et ses préfixes',
    'observe', coalesce(n::text, '?') || ' ligne(s), ' || coalesce(m::text, '?') || ' écart(s) ici, ' || coalesce(k::text, '?') || ' ailleurs, dirigeant '
      || coalesce(valeur, '?') || ' puis ' || coalesce(attendu, '?') || ', plan_du_dossier ' || case when texte = obs then 'égal' else 'DIFFÉRENT' end
      || coalesce(' ' || code_recu || ' ' || message, ''),
    'ok', coalesce(n = roles_du_catalogue and m = 0 and k = 0 and valeur = '108100' and attendu = '455000' and texte = obs
                   and texte like '%fournisseurs=401100=FO=dossier%' and code_recu is null, false));

  -- ══ 33. Le catalogue refuse un rôle mal formé (ce qu'une migration future y insérerait) ══
  for f in select * from (values
      ('33. un défaut hors de sa racine', 'role_essai', '{512}', '411000', 'Essai', null::text, 999, 'roles_comptables_defaut_sous_sa_racine'),
      ('33b. un défaut de cinq chiffres', 'role_essai', '{512}', '51200', 'Essai', null, 999, 'roles_comptables_compte_defaut'),
      ('33c. une racine d''un chiffre à côté d''une bonne', 'role_essai', '{5,512}', '512900', 'Essai', null, 999, 'roles_comptables_racines'),
      ('33d. un ordre déjà pris', 'role_essai', '{512}', '512900', 'Essai', null, 10, 'roles_comptables_ordre_unique'),
      ('33e. une clé qui n''est pas en minuscules', 'Role essai', '{512}', '512900', 'Essai', null, 999, 'roles_comptables_role'),
      ('33f. un préfixe en minuscules', 'role_essai', '{512}', '512900', 'Essai', 'f', 999, 'roles_comptables_prefixe_auxiliaire_defaut'),
      ('33g. un libellé blanc', 'role_essai', '{512}', '512900', E' \t', null, 999, 'roles_comptables_libelle_defaut'))
    as p(controle, role, racines, compte, libelle, prefixe, ordre, contrainte) loop
    code_recu := null; message := null;
    begin
      begin
        insert into roles_comptables (role, racines, compte_defaut, libelle_defaut, prefixe_auxiliaire_defaut, ordre)
        values (f.role, f.racines::text[], f.compte, f.libelle, f.prefixe, f.ordre);
        code_recu := 'ACCEPTÉ';
      exception when others then code_recu := sqlstate; message := sqlerrm;
      end;
      raise exception 'ANNULATION_ESSAI';
    exception when sqlstate 'P0001' then null;
    end;
    verdicts := verdicts || jsonb_build_object('controle', f.controle || ' : refusé par ' || f.contrainte,
      'observe', coalesce(code_recu, '?') || ' ' || coalesce(message, ''),
      'ok', coalesce(code_recu in ('23514', '23505') and message like '%"' || f.contrainte || '"%', false));
  end loop;
  code_recu := null; message := null;
  begin
    begin
      insert into roles_comptables (role, racines, compte_defaut, libelle_defaut, prefixe_auxiliaire_defaut, ordre)
      values ('role_essai', '{512,53}', '512900', 'Essai', 'ES', 999);
      code_recu := 'ACCEPTÉ';
    exception when others then code_recu := sqlstate; message := sqlerrm;
    end;
    raise exception 'ANNULATION_ESSAI';
  exception when sqlstate 'P0001' then null;
  end;
  verdicts := verdicts || jsonb_build_object('controle', '33h. un rôle bien formé entre au catalogue (le contrôle positif de 33)',
    'observe', coalesce(code_recu, '?') || ' ' || coalesce(message, ''), 'ok', coalesce(code_recu = 'ACCEPTÉ', false));

  -- ══ 40 à 46. Les mutations : chacune doit MORDRE ══
  -- 40. Le contrôle 12 sans le changement de rôle (le propriétaire passe la RLS) : il lit tout le catalogue.
  n := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    select count(*) into n from roles_comptables;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate;
  end;
  verdicts := verdicts || jsonb_build_object('controle', '40. MUTATION — le contrôle 12 sans le changement de rôle : il doit lire les 32 rôles',
    'observe', coalesce(n::text, '?') || ' rôle(s)', 'ok', coalesce(n = roles_du_catalogue, false));

  -- 41. Le contrôle 14 joué sous le chef : il voit la ligne du dossier du client.
  m := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_client, 'banque', '512200');
    set local role authenticated;
    select count(*) into m from plan_comptable_dossier where dossier_id = dossier_client;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '41. MUTATION — le contrôle 14 joué sous le chef : il doit voir la ligne',
    'observe', coalesce(m::text, '?') || ' ligne(s)', 'ok', coalesce(m = 1, false));

  -- 42. Le contrôle 18 du chef rejoué par le propriétaire, sous la même session : la RLS passée, la garde accepte — le
  -- refus de 18 était bien celui de la RLS.
  code_recu := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    begin
      insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100');
      code_recu := 'ACCEPTÉ';
    exception when others then code_recu := sqlstate;
    end;
    raise exception 'ANNULATION_ESSAI';
  exception when sqlstate 'P0001' then null;
  end;
  verdicts := verdicts || jsonb_build_object('controle', '42. MUTATION — le contrôle 18 du chef sans la RLS : la ligne doit passer',
    'observe', coalesce(code_recu, '?'), 'ok', coalesce(code_recu = 'ACCEPTÉ', false));

  -- 43. Le contrôle 24 sur un dossier sans écriture : la ligne passe.
  code_recu := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into ecritures_brouillon (dossier_id, compte, libelle, sens, montant, date) values (dossier_client, '606100', 'essai plan', 'debit', 1, current_date);
    begin
      insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100');
      code_recu := 'ACCEPTÉ';
    exception when others then code_recu := sqlstate;
    end;
    raise exception 'ANNULATION_ESSAI';
  exception when sqlstate 'P0001' then null;
  end;
  verdicts := verdicts || jsonb_build_object('controle', '43. MUTATION — le contrôle 24, l''écriture posée dans un AUTRE dossier : la ligne doit passer',
    'observe', coalesce(code_recu, '?'), 'ok', coalesce(code_recu = 'ACCEPTÉ', false));

  -- 44. Le contrôle 9 avec un case faux (le 108100 au lieu du 108000) : il doit trouver des écarts.
  ecarts := 0;
  for f in select (regexp_match(p.prosrc, forme_du_case))[1] as cas from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prosrc ~ 'else ''108000'' end' loop
    for d in select d2.id from dossiers d2 loop
      execute format('select %s from public.dossiers d where d.id = $1', replace(f.cas, '''108000''', '''108100''')) into attendu using d.id;
      if public.compte_du_dirigeant(d.id) is distinct from attendu then ecarts := ecarts + 1; end if;
    end loop;
  end loop;
  verdicts := verdicts || jsonb_build_object('controle',
      case when avec_case = 0 then '44. SANS OBJET : la mutation du contrôle 9, qui n''a plus de case à confronter'
           else '44. MUTATION — le contrôle 9 avec un case faux : il doit trouver des écarts' end,
    'observe', ecarts || ' écart(s)', 'ok', ecarts > 0 or avec_case = 0);

  -- 45. Le contrôle 15 avec l'affectation au dossier libre : le membre voit la ligne.
  n := null;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into plan_comptable_dossier (dossier_id, role, compte) values (dossier_libre, 'banque', '512100');
    insert into cabinet_admins (user_id, cabinet_id, role) values (client, cabinet, 'comptable');
    insert into dossier_assignations (dossier_id, user_id) values (dossier_libre, client);
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
    select count(*) into n from plan_comptable_dossier;
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '45. MUTATION — le contrôle 15 affecté au dossier : il doit voir la ligne',
    'observe', coalesce(n::text, '?') || ' ligne(s)', 'ok', coalesce(n = 1, false));

  -- 46. Le contrôle 13 joué sous le chef : plan_du_dossier lui rend les 32 rôles — le refus de 13 n'est pas celui de tous.
  n := null; obs := null;
  begin
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    select count(*) into n from public.plan_du_dossier(dossier_libre);
    raise exception 'ANNULATION_ESSAI';
  exception when others then code_recu := sqlstate; obs := sqlerrm;
  end;
  reset role;
  verdicts := verdicts || jsonb_build_object('controle', '46. MUTATION — le contrôle 13 joué sous le chef : plan_du_dossier doit rendre les 32 rôles',
    'observe', coalesce(n::text, '?') || ' rôle(s), ' || coalesce(obs, ''), 'ok', coalesce(n = roles_du_catalogue, false));

  -- ══ 99. Rien n'est resté ══
  select string_agg(id || ':' || mode_comptable || ':' || compte_notes_de_frais, ',' order by id) into texte from dossiers;
  -- L'écart seul, non plus les comptes de toute la base, qui diraient le volume d'un dossier réel (audit du 29/10/2026).
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté en base',
    'observe', 'plan ' || to_char((select count(*) from plan_comptable_dossier) - plans_avant, 'FMSG9999999990')
      || ', rôles ' || to_char((select count(*) from roles_comptables) - roles_avant, 'FMSG9999999990')
      || ', chefs et membres ' || to_char((select count(*) from cabinet_admins) - admins_avant, 'FMSG9999999990')
      || ', affectations ' || to_char((select count(*) from dossier_assignations) - assignations_avant, 'FMSG9999999990')
      || ', écritures ' || to_char((select count(*) from ecritures_brouillon) - ecritures_avant, 'FMSG9999999990')
      || ', à-nouveaux ' || to_char((select count(*) from a_nouveaux) - anouveaux_avant, 'FMSG9999999990')
      || ', soldes reportés ' || to_char((select count(*) from soldes_reportes) - soldes_avant, 'FMSG9999999990')
      || ', modèles comptables ' || case when texte = config_avant then 'inchangés' else 'CHANGÉS' end,
    'ok', coalesce(plans_avant = (select count(*) from plan_comptable_dossier)
      and roles_avant = (select count(*) from roles_comptables)
      and admins_avant = (select count(*) from cabinet_admins)
      and assignations_avant = (select count(*) from dossier_assignations)
      and ecritures_avant = (select count(*) from ecritures_brouillon)
      and anouveaux_avant = (select count(*) from a_nouveaux)
      and soldes_avant = (select count(*) from soldes_reportes)
      and texte = config_avant
      and not exists (select 1 from cabinet_admins where user_id = client), false));

  perform set_config('essai.plan_comptable', verdicts::text, true);
end $$;

-- Un verdict qui n'a pas pu se calculer est une faute, pas un silence. La ligne 0 dit le texte que la base a reçu — par
-- l'outil MCP, qui ajoute sa signature après lui —, pour le comparer au fichier sans ses lignes de commentaire
-- (`grep -v '^\s*--'`) par son empreinte.
select x.controle, x.ok, x.observe from (
  select v.controle, coalesce(v.ok, false) as ok, v.observe
  from jsonb_to_recordset(current_setting('essai.plan_comptable')::jsonb) as v(controle text, ok boolean, observe text)
  union all
  select '0. information : le texte reçu par la base', true, length(t.recu) || ' caractères, empreinte ' || md5(t.recu)
  from (select case when position(E'\n\n-- source: POST /mcp' in current_query()) > 0
                    then left(current_query(), position(E'\n\n-- source: POST /mcp' in current_query()) - 1)
                    else current_query() end as recu) t
) x
order by (regexp_match(x.controle, '^(\d+)'))[1]::int, x.controle;
