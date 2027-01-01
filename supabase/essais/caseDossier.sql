-- LA CASE « DOSSIER » D'UN ACCÈS CLIENT (étape B6a ; la migration `case_dossier_de_l_acces`, préparée le 04/12/2026, collée
-- par le cabinet sous supabase/schema/20261205180000_case_dossier_de_l_acces.sql, 296 ; la conception : docs/conceptions/61-…,
-- § 3.1 et § 6).
-- Le récit : HISTORIQUE.md, « 04/12/2026 — B6A : LA CASE « DOSSIER », PRÉPARÉE ». À rejouer après toute migration qui
-- touche `memberships`, `changer_droits_acces`, `client_du_dossier`, `droits_sur_le_dossier`, la trace des droits,
-- `documents_divers` ou `piece_textes_ocr` — et d'abord après B6c (`lectures_du_client_resserrees`, préparée le
-- 04/12/2026), qui donne `lit_le_dossier` aux policies : ses rangs 86 et 87 (« B6a n'ouvre rien ») jugent les deux états —
-- sous B6c, les vingt policies et cinq fonctions qu'elle récrit, elles seules, et des écarts dans ses seules relations.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   - la forme à neuf de `changer_droits_acces` : « Dossier » cochée ou décochée par le cabinet, les autres cases gardées ;
--     ses refus dans l'ordre et sous leurs mots ; les formes à huit, cinq, quatre et trois laissent « Dossier » telle quelle ;
--   - la garde : « Banque », « Caisse » et « Achats » sans « Dossier » refusées (23514) pour tout auteur — le cabinet par la
--     fonction, le rôle des Edge Functions en direct, le super-administrateur par la fonction —, la seule insertion du
--     super-administrateur passant (la restauration) ; seul ce qui ARRIVE se juge ;
--   - `client_du_dossier(…, 'dossier')`, la clé `dossier` de `droits_sur_le_dossier`, `lit_le_dossier` : la case de l'accès
--     de l'appelant à CE dossier, le cabinet lisant tout ;
--   - `doublon_au_depot` : l'accès vérifié avant toute lecture (42501), un booléen et rien d'autre — le fichier par son
--     SHA-256 (pièce ou document du dossier), le texte lu par l'expression même de `piece_textes_ocr.texte_md5` —, du seul
--     dossier DEMANDÉ (ni la pièce, ni le document, ni le texte lu d'un autre dossier ne s'y disent), et ses refus (22023) ;
--   - `documents_divers.deposant` : le compte de la session, nul sous la clé du service ;
--   - la trace : la case cochée à la création ou changée, avec son auteur ;
--   - B6a N'OUVRE RIEN : aucune policy, aucune autre fonction ne lit ce qu'elle pose ; et, par le geste, le client du jeu
--     voit, table par table et dans le stockage, exactement la même chose sa case décochée et cochée.
-- Et dix-neuf MUTATIONS, qui doivent mordre : chacune affaiblit un contrôle le temps d'une sous-transaction et rejoue l'étape
-- qui le garde.
--
-- Trois dossiers jetables du cabinet du dossier `test` (préfixe `b6a00000-0000-4000-8000`), exonérés, en trésorerie : DT, où
-- l'accès A du client d'essai ne porte aucune case ; DU, où l'accès B porte « Dossier » et « Achats » (tous deux insérés par
-- le propriétaire, comme `create-client-access` insère) ; DV, sans accès du client. Chaque étape se joue dans sa
-- sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) : ce qui se pose d'abord (sous la session du chef, super-administrateur,
-- ou sous le rôle des Edge Functions), puis la requête du profil — `chef` (le super-administrateur), `chef_simple` (le membre
-- d'équipe d'essai, ESSAIS-Q1, promu chef par son seul rôle le temps de l'étape : le cabinet sans être super-administrateur ;
-- le compte client n'entre jamais dans une équipe, dont la n° 48, ACCEQ-Q1, lui retirerait les accès A et B, et l'essai
-- vaut avant comme après elle), `client`, `inconnu` (un compte connecté sans aucun accès) ou `service` (le rôle des Edge
-- Functions). Le jeu s'annule à la fin
-- (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL à la transaction
-- (`essai.case_dossier`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune instruction de
-- suppression, et ne rend rien qui dépende d'une ligne hors de ses dossiers (la comparaison par le geste ne rend que l'écart).
-- Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`). Sans la migration, une ligne dit qu'il attend (EN
-- ATTENTE) et rien ne s'écrit.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  dossier_du_client constant uuid := 'ac538d93-7da3-4403-bca6-2d7836810a6f';
  dt constant text := 'b6a00000-0000-4000-8000-0000000000d1';
  du constant text := 'b6a00000-0000-4000-8000-0000000000d2';
  dv constant text := 'b6a00000-0000-4000-8000-0000000000d3';
  acces_a constant text := 'b6a00000-0000-4000-8000-0000000000a1';
  acces_b constant text := 'b6a00000-0000-4000-8000-0000000000a2';
  acces_x constant text := 'b6a00000-0000-4000-8000-0000000000a3';
  inconnu constant text := 'b6a00000-0000-4000-8000-0000000000f1';
  pu constant text := 'b6a00000-0000-4000-8000-0000000000e1';
  pt constant text := 'b6a00000-0000-4000-8000-0000000000e2';
  doc constant text := 'b6a00000-0000-4000-8000-0000000000e3';
  -- Trois SHA-256 fictifs : le fichier d'une pièce de DU, celui d'un document de DU, celui d'une pièce de DT.
  h1 constant text := rpad('b6a', 63, '0') || '1';
  h2 constant text := rpad('b6a', 63, '0') || '2';
  h3 constant text := rpad('b6a', 63, '0') || '3';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  garde constant text := 'Les droits « Banque », « Caisse » et « Achats » supposent le droit « Dossier » sur le même accès : leurs écrans lisent les pièces de tout le dossier.';
  aucun_droit constant text := 'Aucun droit à changer : précise « Ventes », « Banque », « Caisse », « Comptes », « Achats », « Notes de frais », « Documents » ou « Dossier ».';
  -- P1T-Q2 (`arrivee_et_depart_des_acces`, en production) trace aussi l'arrivée de chaque accès sous le mot « acces ».
  avec_acces_trace constant boolean := to_regprocedure('public.tracer_les_acces()') is not null;
  arrivee constant text := case when to_regprocedure('public.tracer_les_acces()') is not null then 'acces cochée creation false, ' else '' end;
  e record; k record; v_code text; v_msg text; v_req text; v_pose text; v_obs text; v_ok boolean; v_ddl text; v_avant text;
  obs text; r record; n integer; vues_sans jsonb := '{}'::jsonb; vues_avec jsonb := '{}'::jsonb;
  -- Les gabarits d'une pose : un accès X réinséré par la restauration (le super-administrateur) avec « Banque », sans
  -- « Dossier » ; les pièces, textes lus et document du doublon.
  gabarits constant jsonb := jsonb_build_object(
    '{RESTAURE}', $q$insert into memberships (id, user_id, dossier_id, role, email, droit_banque) values ('{ACCX}', '{CLIENT}', '{DV}', 'client', 'essai-b6a-x@example.test', true)$q$,
    '{DOUBLONS}', $q$insert into pieces (id, dossier_id, uploaded_by, storage_path, nom_fichier, type_piece, storage_hash) values ('{PU}', '{DU}', '{CHEF}', '{DU}/essai-b6a-piece.pdf', 'piece.pdf', 'achat', '{H1}'), ('{PT}', '{DT}', '{CHEF}', '{DT}/essai-b6a-piece.pdf', 'piece.pdf', 'achat', '{H3}');
      insert into documents_divers (id, dossier_id, storage_path, nom_fichier, categorie, storage_hash) values ('{DOC}', '{DU}', '{DU}/documents/essai-b6a-document.pdf', 'document.pdf', 'attestation', '{H2}');
      insert into piece_textes_ocr (piece_id, dossier_id, texte) values ('{PU}', '{DU}', 'Facture  n° 12' || chr(10) || ' total 30 €');
      insert into piece_textes_ocr (document_id, dossier_id, texte) values ('{DOC}', '{DU}', 'Attestation annuelle 2026')$q$);
  valeurs constant jsonb := jsonb_build_object(
    '{DT}', dt, '{DU}', du, '{DV}', dv, '{ACCA}', acces_a, '{ACCB}', acces_b, '{ACCX}', acces_x, '{PU}', pu, '{PT}', pt,
    '{DOC}', doc, '{H1}', h1, '{H2}', h2, '{H3}', h3, '{CHEF}', chef, '{CLIENT}', client, '{INCONNU}', inconnu);
  -- La trace d'un accès, relue par le chef : « droit cochée|décochée geste auteur-est-le-chef », par droit puis par geste.
  trace_de constant text := $q$select coalesce(string_agg(t.droit || ' ' || case when t.coche then 'cochée' else 'décochée' end || ' ' || t.geste || ' ' || (t.auteur_id is not distinct from '{CHEF}'::uuid), ', ' order by t.droit, t.geste, t.coche desc), 'rien') from trace_des_droits t where t.acces_id = $q$;
  -- B6c (`lectures_du_client_resserrees`) : ce qu'elle ouvre à la case, au catalogue (86) et par le geste (87). Et, depuis
  -- 303 (`achats_regles_par_le_releve`, ACHREG-Q2 (B), le 08/12/2026), la fonction qui n'ouvre « J'ai payé » qu'à l'accès
  -- « Achats » ET « Dossier » : un lecteur de la case voulu, que la liste figée à B6c ne nommait pas (le contrôle 86 en
  -- faute depuis, relevé le 14/12/2026) ; nommé ici sous sa condition, il laisse en faute toute AUTRE fonction qui la lirait.
  b6c constant boolean := to_regprocedure('public.fichier_de_ses_depots(text)') is not null;
  achats_regles constant boolean := exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                                              and p.proname = 'achats_regles_par_le_releve');
  ouvert_par_b6c constant text := 'public.categories.categories_select, public.cotisations_declarees.membres peuvent lire leurs cotisations, '
    || 'public.demandes_cabinet.demandes_cabinet_lecture_membre, public.demandes_reponses.demandes_reponses_lecture_membre, '
    || 'public.documents_divers.membres peuvent deposer des documents, public.documents_divers.membres peuvent lire leurs documents, '
    || 'public.informations_dossier.membres peuvent deposer leurs informations, public.informations_dossier.membres peuvent lire leurs informations, '
    || 'public.informations_dossier.membres peuvent modifier leurs informations, public.piece_commentaires.piece_commentaires_insert, '
    || 'public.piece_commentaires.piece_commentaires_select, public.piece_textes_ocr.piece_textes_ocr_insert, '
    || 'public.piece_textes_ocr.piece_textes_ocr_select, public.pieces.pieces_select, '
    || 'public.references_annuelles.membres peuvent lire leurs references annuelles, public.references_postes_annuels.membres peuvent lire leurs references postes, '
    || 'public.relances_demandes.relances_demandes_lecture_membre, public.sous_dossiers.sous_dossiers_select, '
    || 'public.tiers_categories.tiers_categories_select, storage.objects.pieces_storage_select'
    || ' | ' || case when achats_regles then 'achats_regles_par_le_releve, ' else '' end
    || 'couverture_du_releve, fichier_de_ses_depots, honoraires_deposes_au_dossier, pieces_jointes_ecartees_du_client, repondre_a_la_demande';
  relations_de_b6c constant text[] := array['categories', 'cotisations_declarees', 'demandes_cabinet', 'demandes_reponses',
    'documents_divers', 'informations_dossier', 'piece_commentaires', 'piece_textes_ocr', 'pieces', 'references_annuelles',
    'references_postes_annuels', 'relances_demandes', 'sous_dossiers', 'tiers_categories', 'storage.objects'];
  verdicts jsonb := '[]'::jsonb;
  mutations jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.memberships'::regclass and a.attname = 'droit_dossier'
                  and not a.attisdropped) then
    perform set_config('essai.case_dossier', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration case_dossier_de_l_acces', 'ok', true,
      'observe', 'absente : l''essai se joue dès que la migration y est'))::text, true);
    return;
  end if;
  -- Ce que le profil `chef_simple` suppose : le membre d'équipe d'essai, comptable du cabinet, ni super-administrateur ni client.
  verdicts := verdicts || jsonb_build_object('rang', 0, 'etape', '0. le profil du cabinet : le membre d''équipe d''essai comptable du cabinet, ni super-administrateur ni client ; le compte d''essai hors de toute équipe',
    'ok', exists (select 1 from cabinet_admins where user_id::text = membre and cabinet_id = cabinet and role = 'comptable')
      and not exists (select 1 from super_admins where user_id::text = membre)
      and not exists (select 1 from memberships where user_id::text = membre)
      and not exists (select 1 from cabinet_admins where user_id::text = client),
    'observe', 'lus');
  begin
    -- ── Le jeu, posé par le propriétaire sans session (comme `create-client-access`, sous la clé du service) ──
    perform set_config('request.jwt.claims', '', true);
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva) values
      (dt::uuid, 'ESSAI B6A DT', cabinet, 'tresorerie', '108000', 'exonere'),
      (du::uuid, 'ESSAI B6A DU', cabinet, 'tresorerie', '108000', 'exonere'),
      (dv::uuid, 'ESSAI B6A DV', cabinet, 'tresorerie', '108000', 'exonere');
    insert into memberships (id, user_id, dossier_id, role, email) values (acces_a::uuid, client::uuid, dt::uuid, 'client', 'essai-b6a-a@example.test');
    insert into memberships (id, user_id, dossier_id, role, email, droit_achats, droit_dossier)
      values (acces_b::uuid, client::uuid, du::uuid, 'client', 'essai-b6a-b@example.test', true, true);

    -- Une étape : {rang, étape, ce qui se pose d'abord et qui le pose (`chef` ou `service`), le profil, sa requête, le code
    -- attendu (`OK` : acceptée) et ce qu'elle rend, ou les mots du refus}. Une mutation rejoue une étape après son
    -- instruction : du DDL, ou `FONCTION§signature§fragment§remplacement` (le fragment remplacé dans le corps ; un fragment
    -- introuvable ne s'applique pas, et la mutation le dit au lieu de mordre).
    for e in
      with etapes (rang, etape, pose, qui_pose, profil, requete, code, attendu) as (values
        -- La forme à neuf, par le cabinet (qui n'est pas super-administrateur).
        (1, '1. le cabinet coche « Banque » et « Dossier » sur A d''un même appel : rendu tel que l''écriture l''a laissé', null, null, 'chef_simple',
          $q$select concat_ws(' ', m.droit_banque, m.droit_dossier, m.droit_caisse, m.droit_achats, m.droit_comptes) from changer_droits_acces('{ACCA}', null, true, null, null, null, null, null, true) m$q$, 'OK', 't t f f f'),
        (2, '2. « Banque » sans « Dossier » : refusée (23514), aux mots de la garde', null, null, 'chef_simple',
          $q$select 1 from changer_droits_acces('{ACCA}', null, true, null, null, null, null, null, null)$q$, '23514', garde),
        (3, '3. « Caisse » sans « Dossier » : refusée (23514)', null, null, 'chef_simple',
          $q$select 1 from changer_droits_acces('{ACCA}', null, null, true, null, null, null, null, null)$q$, '23514', garde),
        (4, '4. « Achats » sans « Dossier » : refusée (23514)', null, null, 'chef_simple',
          $q$select 1 from changer_droits_acces('{ACCA}', null, null, null, null, true, null, null, null)$q$, '23514', garde),
        (5, '5. « Dossier » décochée sous « Achats » (B) : refusée (23514)', null, null, 'chef_simple',
          $q$select 1 from changer_droits_acces('{ACCB}', null, null, null, null, null, null, null, false)$q$, '23514', garde),
        (6, '6. « Achats » et « Dossier » décochées ensemble sur B : rien n''arrive, acceptée', null, null, 'chef_simple',
          $q$select concat_ws(' ', m.droit_banque, m.droit_caisse, m.droit_achats, m.droit_dossier) from changer_droits_acces('{ACCB}', null, null, null, null, false, null, null, false) m$q$, 'OK', 'f f f f'),
        (7, '7. « Comptes », « Notes de frais » et « Documents » se passent de « Dossier » (A)', null, null, 'chef_simple',
          $q$select concat_ws(' ', m.droit_comptes, m.droit_frais, m.droit_documents, m.droit_dossier) from changer_droits_acces('{ACCA}', null, null, null, true, null, true, true, null) m$q$, 'OK', 't t t f'),
        (8, '8. la forme à huit coche « Banque » sur B : « Dossier » gardée', null, null, 'chef_simple',
          $q$select concat_ws(' ', m.droit_banque, m.droit_achats, m.droit_dossier) from changer_droits_acces('{ACCB}', null, true, null, null, null, null, null) m$q$, 'OK', 't t t'),
        (9, '9. la forme à huit coche « Banque » sur A, sans « Dossier » : refusée (23514)', null, null, 'chef_simple',
          $q$select 1 from changer_droits_acces('{ACCA}', null, true, null, null, null, null, null)$q$, '23514', garde),
        (10, '10. la forme à cinq coche « Comptes » sur A : « Dossier » inchangée', null, null, 'chef_simple',
          $q$select concat_ws(' ', m.droit_comptes, m.droit_dossier) from changer_droits_acces('{ACCA}', null, null, null, true) m$q$, 'OK', 't f'),
        (11, '11. la forme à quatre coche « Caisse » sur B : « Dossier » inchangée', null, null, 'chef_simple',
          $q$select concat_ws(' ', m.droit_caisse, m.droit_dossier) from changer_droits_acces('{ACCB}', null, null, true) m$q$, 'OK', 't t'),
        (12, '12. la forme à trois coche « Banque » sur A, sans « Dossier » : refusée (23514)', null, null, 'chef_simple',
          $q$select 1 from changer_droits_acces('{ACCA}', null, true)$q$, '23514', garde),
        (13, '13. aucun droit donné (neuf nuls) : refusé (22023), les mots nomment les huit cases', null, null, 'chef_simple',
          $q$select 1 from changer_droits_acces('{ACCA}', null, null, null, null, null, null, null, null)$q$, '22023', aucun_droit),
        (14, '14. le client lui-même, sur son accès : refusé (42501)', null, null, 'client',
          $q$select 1 from changer_droits_acces('{ACCB}', null, null, null, null, null, null, null, true)$q$, '42501', 'Accès refusé à ce dossier.'),
        (15, '15. un accès qui n''existe pas : refusé (42501), les mêmes mots', null, null, 'chef_simple',
          $q$select 1 from changer_droits_acces('b6a00000-0000-4000-8000-0000000000ff', null, null, null, null, null, null, null, true)$q$, '42501', 'Accès refusé à ce dossier.'),
        (16, '16. un compte connecté sans accès : les mêmes mots', null, null, 'inconnu',
          $q$select 1 from changer_droits_acces('{ACCA}', null, null, null, null, null, null, null, true)$q$, '42501', 'Accès refusé à ce dossier.'),
        -- La garde, pour tout auteur.
        (20, '20. le rôle des Edge Functions insère un accès « Banque » sans « Dossier » : refusé (23514)', null, null, 'service',
          $q$insert into memberships (id, user_id, dossier_id, role, email, droit_banque) values ('{ACCX}', '{CLIENT}', '{DV}', 'client', 'essai-b6a-x@example.test', true) returning 1$q$, '23514', garde),
        (21, '21. … avec « Dossier » : accepté', null, null, 'service',
          $q$insert into memberships (id, user_id, dossier_id, role, email, droit_banque, droit_dossier) values ('{ACCX}', '{CLIENT}', '{DV}', 'client', 'essai-b6a-x@example.test', true, true) returning 1$q$, 'OK', '1'),
        (22, '22. le rôle des Edge Functions coche « Caisse » sur A en direct : refusé (23514)', null, null, 'service',
          $q$update memberships set droit_caisse = true where id = '{ACCA}' returning 1$q$, '23514', garde),
        (23, '23. le rôle des Edge Functions décoche « Dossier » sous « Achats » (B) en direct : refusé (23514)', null, null, 'service',
          $q$update memberships set droit_dossier = false where id = '{ACCB}' returning 1$q$, '23514', garde),
        (24, '24. le super-administrateur réinsère un accès « Banque » sans « Dossier » (la restauration) : accepté', null, null, 'chef',
          $q$insert into memberships (id, user_id, dossier_id, role, email, droit_banque) values ('{ACCX}', '{CLIENT}', '{DV}', 'client', 'essai-b6a-x@example.test', true) returning 1$q$, 'OK', '1'),
        (25, '25. … mais sa mise à jour se juge : il coche « Banque » sur A par la fonction, refusé (23514)', null, null, 'chef',
          $q$select 1 from changer_droits_acces('{ACCA}', null, true, null, null, null, null, null, null)$q$, '23514', garde),
        -- Seul ce qui ARRIVE se juge : X, restauré avec « Banque » sans « Dossier ».
        (26, '26. sur X restauré, le cabinet coche « Comptes » : rien n''arrive, accepté', '{RESTAURE}', 'chef', 'chef_simple',
          $q$select concat_ws(' ', m.droit_banque, m.droit_comptes, m.droit_dossier) from changer_droits_acces('{ACCX}', null, null, null, true, null, null, null, null) m$q$, 'OK', 't t f'),
        (27, '27. … décoche « Banque » : accepté', '{RESTAURE}', 'chef', 'chef_simple',
          $q$select concat_ws(' ', m.droit_banque, m.droit_dossier) from changer_droits_acces('{ACCX}', null, false, null, null, null, null, null, null) m$q$, 'OK', 'f f'),
        (28, '28. … coche « Caisse » : elle arrive, refusée (23514)', '{RESTAURE}', 'chef', 'chef_simple',
          $q$select 1 from changer_droits_acces('{ACCX}', null, null, true, null, null, null, null, null)$q$, '23514', garde),
        (29, '29. … le rôle des Edge Functions réécrit « Banque » à l''identique : rien n''arrive, accepté', '{RESTAURE}', 'chef', 'service',
          $q$update memberships set droit_banque = true where id = '{ACCX}' returning 1$q$, 'OK', '1'),
        (30, '30. le client n''écrit pas sa case en direct : aucune ligne touchée', null, null, 'client',
          $q$with x as (update memberships set droit_dossier = true where id = '{ACCA}' returning 1) select count(*)::text from x$q$, 'OK', '0'),
        -- La lecture de la case.
        (31, '31. client_du_dossier et lit_le_dossier : la case de l''accès de l''appelant à CE dossier ; « Dossier » écrit autrement, faux', null, null, 'client',
          $q$select concat_ws(' ', client_du_dossier('{DU}', 'dossier'), client_du_dossier('{DT}', 'dossier'), client_du_dossier('{DU}', 'Dossier'), lit_le_dossier('{DU}'), lit_le_dossier('{DT}'), lit_le_dossier('{DV}'), client_du_dossier('{DT}', 'membre'))$q$, 'OK', 't f f t f f t'),
        (32, '32. droits_sur_le_dossier : dix clés ; « dossier » vraie sur DU, fausse sur DT', null, null, 'client',
          $q$select (select string_agg(k, ' ' order by k) from jsonb_object_keys(droits_sur_le_dossier('{DU}')) k) || ' : ' || (droits_sur_le_dossier('{DU}') ->> 'dossier') || ' ' || (droits_sur_le_dossier('{DT}') ->> 'dossier')$q$, 'OK', 'achats banque cabinet caisse comptes documents dossier frais membre ventes : true false'),
        (33, '33. le cabinet lit tout le dossier sans être un accès client', null, null, 'chef_simple',
          $q$select concat_ws(' ', lit_le_dossier('{DT}'), droits_sur_le_dossier('{DT}') ->> 'dossier', client_du_dossier('{DT}', 'dossier'))$q$, 'OK', 't true f'),
        (34, '34. un compte connecté sans accès ne lit pas le dossier', null, null, 'inconnu',
          $q$select concat_ws(' ', lit_le_dossier('{DU}'), droits_sur_le_dossier('{DU}') ->> 'dossier')$q$, 'OK', 'f false'),
        (35, '35. le client lit sa case sur sa ligne', null, null, 'client',
          $q$select string_agg(m.droit_dossier::text, ' ' order by m.email) from memberships m where m.id in ('{ACCA}', '{ACCB}')$q$, 'OK', 'false true'),
        -- Le doublon au dépôt.
        (40, '40. le fichier d''une pièce du dossier : vrai', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DU}', '{H1}', null)::text$q$, 'OK', 'true'),
        (41, '41. le fichier d''un document du dossier : vrai', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DU}', '{H2}', null)::text$q$, 'OK', 'true'),
        (42, '42. le fichier d''une pièce d''un AUTRE dossier : faux', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DU}', '{H3}', null)::text$q$, 'OK', 'false'),
        (43, '43. le texte d''une pièce, ses blancs autrement disposés : vrai', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DU}', null, '  Facture n° 12   total 30 €  ')::text$q$, 'OK', 'true'),
        (44, '44. … ses blancs en tabulation et en saut de ligne : vrai', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DU}', null, 'Facture' || chr(9) || 'n° 12' || chr(10) || 'total 30 €')::text$q$, 'OK', 'true'),
        (45, '45. … un saut de ligne en tête, que trim ne retire pas plus que la colonne générée : faux', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DU}', null, chr(10) || 'Facture n° 12 total 30 €')::text$q$, 'OK', 'false'),
        (46, '46. un autre texte : faux', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DU}', null, 'Facture n° 13 total 30 €')::text$q$, 'OK', 'false'),
        (47, '47. le texte d''un document du dossier : vrai', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DU}', null, 'Attestation   annuelle 2026')::text$q$, 'OK', 'true'),
        (48, '48. un fichier inconnu et un texte connu : vrai (l''un ou l''autre)', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DU}', '{H3}', 'Facture n° 12 total 30 €')::text$q$, 'OK', 'true'),
        (49, '49. un accès sans « Dossier » le demande aussi (A sur DT)', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DT}', '{H3}', null)::text$q$, 'OK', 'true'),
        (50, '50. le cabinet le demande', '{DOUBLONS}', 'chef', 'chef_simple',
          $q$select doublon_au_depot('{DU}', '{H1}', null)::text$q$, 'OK', 'true'),
        (51, '51. un dossier sans accès du client : refusé avant toute lecture (42501)', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DV}', '{H1}', null)::text$q$, '42501', 'Accès refusé à ce dossier.'),
        (52, '52. un compte connecté sans accès : refusé (42501)', '{DOUBLONS}', 'chef', 'inconnu',
          $q$select doublon_au_depot('{DU}', '{H1}', null)::text$q$, '42501', 'Accès refusé à ce dossier.'),
        (53, '53. une empreinte en majuscules : refusée (22023)', null, null, 'client',
          $q$select doublon_au_depot('{DU}', upper('{H1}'), null)::text$q$, '22023', 'L''empreinte du fichier n''est pas un SHA-256 en hexadécimal minuscule.'),
        (54, '54. un texte sans caractère visible et aucune empreinte : rien à comparer (22023)', null, null, 'client',
          $q$select doublon_au_depot('{DU}', null, '   ' || chr(10))::text$q$, '22023', 'Rien à comparer : ni l''empreinte du fichier, ni un texte lu.'),
        (55, '55. ni l''un ni l''autre : rien à comparer (22023)', null, null, 'client',
          $q$select doublon_au_depot('{DU}', null, null)::text$q$, '22023', 'Rien à comparer : ni l''empreinte du fichier, ni un texte lu.'),
        -- Le dossier DEMANDÉ seulement : depuis DT (l'accès A, sans « Dossier »), ce que DU seul porte ne se dit pas.
        (56, '56. depuis DT, le fichier d''un document d''un AUTRE dossier (DU) : faux', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DT}', '{H2}', null)::text$q$, 'OK', 'false'),
        (57, '57. … le texte lu d''un document d''un autre dossier : faux', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DT}', null, 'Attestation annuelle 2026')::text$q$, 'OK', 'false'),
        (58, '58. … le texte lu d''une pièce d''un autre dossier : faux', '{DOUBLONS}', 'chef', 'client',
          $q$select doublon_au_depot('{DT}', null, 'Facture n° 12 total 30 €')::text$q$, 'OK', 'false'),
        -- Le déposant d'un document.
        -- Son fichier d'abord, à son nom, comme l'API du stockage le pose (src/lib/depot.ts : le fichier, puis la ligne ; B6c
        -- exige qu'une ligne du client désigne un fichier neuf qu'il a déposé, `fichier_neuf_de_l_appelant`).
        (60, '60. le client dépose un document : il en est le déposant',
          $q$insert into storage.objects (bucket_id, name, owner, owner_id) values ('pieces', '{DU}/documents/essai-b6a-client.pdf', '{CLIENT}', '{CLIENT}')$q$, 'chef', 'client',
          $q$insert into documents_divers (dossier_id, storage_path, nom_fichier, categorie) values ('{DU}', '{DU}/documents/essai-b6a-client.pdf', 'client.pdf', 'autre') returning (deposant = '{CLIENT}'::uuid)::text$q$, 'OK', 'true'),
        (61, '61. le cabinet dépose un document : il en est le déposant', null, null, 'chef',
          $q$insert into documents_divers (dossier_id, storage_path, nom_fichier, categorie) values ('{DU}', '{DU}/documents/essai-b6a-chef.pdf', 'chef.pdf', 'autre') returning (deposant = '{CHEF}'::uuid)::text$q$, 'OK', 'true'),
        (62, '62. une Edge Function dépose sous la clé du service : déposant nul', null, null, 'service',
          $q$insert into documents_divers (dossier_id, storage_path, nom_fichier, categorie) values ('{DU}', '{DU}/documents/essai-b6a-service.pdf', 'service.pdf', 'autre') returning (deposant is null)::text$q$, 'OK', 'true'),
        -- La trace.
        (70, '70. la trace : « Banque » et « Dossier » cochées sur A par le chef, après l''arrivée de A', $q$select changer_droits_acces('{ACCA}', null, true, null, null, null, null, null, true)$q$, 'chef', 'chef',
          $q${TRACE}'{ACCA}'$q$, 'OK', arrivee || 'banque cochée changement true, dossier cochée changement true'),
        (71, '71. la trace : B arrivé avec « Achats » et « Dossier », en « creation »', null, null, 'chef',
          $q${TRACE}'{ACCB}'$q$, 'OK', arrivee || 'achats cochée creation false, dossier cochée creation false'),
        (72, '72. la trace : « Dossier » seule cochée sur A, en direct, par le rôle des Edge Functions', $q$update memberships set droit_dossier = true where id = '{ACCA}'$q$, 'service', 'chef',
          $q${TRACE}'{ACCA}'$q$, 'OK', arrivee || 'dossier cochée changement false')
      ),
      mutations (m, libelle, ddl, rang) as (values
        ('M1', 'M1 — la garde ne refuse plus rien', $m$FONCTION§garder_droit_dossier()§if new.droit_dossier or not (new.droit_banque or new.droit_caisse or new.droit_achats) then§if true then$m$, 20),
        ('M2', 'M2 — la garde oublie « Caisse »', $m$FONCTION§garder_droit_dossier()§new.droit_banque or new.droit_caisse or new.droit_achats§new.droit_banque or new.droit_achats$m$, 3),
        ('M3', 'M3 — la mise à jour du super-administrateur passe aussi', $m$FONCTION§garder_droit_dossier()§if tg_op = 'INSERT' and public.is_super_admin() then§if public.is_super_admin() then$m$, 25),
        ('M4', 'M4 — la restauration refusée', $m$FONCTION§garder_droit_dossier()§if tg_op = 'INSERT' and public.is_super_admin() then§if false then$m$, 24),
        ('M5', 'M5 — la garde juge l''état, plus ce qui arrive', $m$FONCTION§garder_droit_dossier()§if tg_op = 'UPDATE' and not old.droit_dossier§if false and not old.droit_dossier$m$, 29),
        ('M6', 'M6 — le déclencheur de la garde ne regarde plus « Dossier »', $m$create or replace trigger memberships_droit_dossier after insert or update of droit_banque, droit_caisse, droit_achats on public.memberships for each row execute function public.garder_droit_dossier()$m$, 23),
        ('M7', 'M7 — client_du_dossier : « dossier » vrai pour tout accès', $m$FONCTION§client_du_dossier(uuid,text)§when 'dossier' then m.droit_dossier§when 'dossier' then true$m$, 31),
        ('M8', 'M8 — la forme à neuf n''écrit plus « Dossier »', $m$FONCTION§changer_droits_acces(uuid,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean)§droit_dossier = coalesce(p_dossier, m.droit_dossier)§droit_dossier = m.droit_dossier$m$, 1),
        ('M9', 'M9 — la forme à huit coche « Dossier » d''office', $m$FONCTION§changer_droits_acces(uuid,boolean,boolean,boolean,boolean,boolean,boolean,boolean)§null::boolean);§true);$m$, 9),
        ('M10', 'M10 — le doublon sans le contrôle de l''accès', $m$FONCTION§doublon_au_depot(uuid,text,text)§if p_dossier_id is null or not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'membre')) then§if false then$m$, 51),
        ('M11', 'M11 — le doublon compare le texte brut', $m$FONCTION§doublon_au_depot(uuid,text,text)§md5(regexp_replace(trim(p_texte_lu), '[[:space:]]+', ' ', 'g'))§md5(p_texte_lu)$m$, 43),
        ('M12', 'M12 — lit_le_dossier ouvert à tout accès', $m$FONCTION§lit_le_dossier(uuid)§public.client_du_dossier(p_dossier_id, 'dossier')§public.client_du_dossier(p_dossier_id, 'membre')$m$, 31),
        ('M13', 'M13 — la clé « dossier » vraie pour tout accès', $m$FONCTION§droits_sur_le_dossier(uuid)§'dossier', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'dossier')§'dossier', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'membre')$m$, 32),
        ('M14', 'M14 — le déposant sans valeur par défaut', $m$alter table public.documents_divers alter column deposant set default null$m$, 60),
        ('M15', 'M15 — le déclencheur de la trace ne regarde plus « Dossier »', $m$create or replace trigger memberships_trace_des_droits after insert or update of droit_ventes, droit_banque, droit_caisse, droit_comptes, droit_achats, droit_frais, droit_documents, dossier_id, user_id, id or delete on public.memberships for each row execute function public.tracer_les_droits()$m$, 72),
        ('M16', 'M16 — le doublon cherche dans tous les dossiers', $m$FONCTION§doublon_au_depot(uuid,text,text)§where p.dossier_id = p_dossier_id and p.storage_hash§where p.storage_hash$m$, 42),
        ('M17', 'M17 — le doublon cherche les documents de tous les dossiers', $m$FONCTION§doublon_au_depot(uuid,text,text)§where d.dossier_id = p_dossier_id and d.storage_hash§where d.storage_hash$m$, 56),
        ('M18', 'M18 — le doublon cherche les textes lus de tous les dossiers', $m$FONCTION§doublon_au_depot(uuid,text,text)§where t.dossier_id = p_dossier_id and t.texte_md5§where t.texte_md5$m$, 57),
        ('M19', 'M19 — … la même recopie, le texte lu d''une pièce', $m$FONCTION§doublon_au_depot(uuid,text,text)§where t.dossier_id = p_dossier_id and t.texte_md5§where t.texte_md5$m$, 58)
      )
      select null::text as m, null::text as libelle, null::text as ddl, t.* from etapes t
      union all
      select mu.m, mu.libelle, mu.ddl, t.* from mutations mu join etapes t on t.rang = mu.rang
      order by 1 nulls first, rang
    loop
      v_code := 'OK'; v_msg := null; v_obs := null;
      begin
        if e.ddl is not null then
          if left(e.ddl, 9) = 'FONCTION§' then
            v_avant := pg_get_functiondef(('public.' || split_part(e.ddl, '§', 2))::regprocedure);
            v_ddl := replace(v_avant, split_part(e.ddl, '§', 3), split_part(e.ddl, '§', 4));
            if v_ddl = v_avant then
              raise exception 'MUTATION_SANS_EFFET';
            end if;
            execute v_ddl;
          else
            execute e.ddl;
          end if;
        end if;
        -- Le cabinet sans être super-administrateur : le membre d'équipe d'essai promu par son seul rôle (la mise à jour ne
        -- touche pas `user_id`).
        if e.profil = 'chef_simple' then
          update cabinet_admins set role = 'comptable_en_chef' where user_id = membre::uuid and cabinet_id = cabinet;
        end if;
        -- Les gabarits d'abord, puis les valeurs : aucun gabarit n'en porte un autre.
        v_pose := e.pose; v_req := replace(e.requete, '{TRACE}', trace_de);
        for k in select g.key, g.value from jsonb_each_text(gabarits) g loop
          v_pose := replace(v_pose, k.key, k.value); v_req := replace(v_req, k.key, k.value);
        end loop;
        for k in select g.key, g.value from jsonb_each_text(valeurs) g loop
          v_pose := replace(v_pose, k.key, k.value); v_req := replace(v_req, k.key, k.value);
        end loop;
        if v_pose is not null then
          if e.qui_pose = 'service' then
            execute 'set local role service_role';
            perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
          else
            execute 'set local role authenticated';
            perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
          end if;
          execute v_pose;
          reset role;
          perform set_config('request.jwt.claims', '', true);
        end if;
        begin
          if e.profil = 'service' then
            execute 'set local role service_role';
            perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
          else
            execute 'set local role authenticated';
            perform set_config('request.jwt.claims',
              json_build_object('sub', case e.profil when 'chef' then chef when 'inconnu' then inconnu when 'chef_simple' then membre
                                       else client end, 'role', 'authenticated')::text, true);
          end if;
          execute v_req into v_obs;
          reset role;
          v_msg := coalesce(v_obs, '');
        exception when others then
          reset role;
          v_code := sqlstate;
          v_msg := sqlerrm;
        end;
        reset role;
        perform set_config('request.jwt.claims', '', true);
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_code := 'ESSAI';
          v_msg := sqlstate || ' ' || sqlerrm;
        end if;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      v_ok := v_code = e.code and v_msg = e.attendu;
      if e.m is null then
        verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape, 'ok', v_ok, 'observe', v_code || ' ' || coalesce(v_msg, '-'));
      else
        mutations := mutations || jsonb_build_object('rang', 100 + substr(e.m, 2)::int, 'etape', e.libelle || ' (l''étape ' || e.rang || ')',
          'ok', not v_ok and v_code <> 'ESSAI', 'observe', case when v_ok then '*** NE MORD PAS *** ' else 'le contrôle mord : ' end || v_code || ' ' || coalesce(v_msg, '-'));
      end if;
    end loop;

    -- ── Le catalogue ──
    -- 80. La case : booléenne, non nulle, fausse par défaut, son commentaire ; un accès d'avant la migration la porte
    --     (B6-Q8) : celui du client du jeu à son dossier.
    select a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' not null' else '' end
           || ' = ' || pg_get_expr(d.adbin, d.adrelid) || ' ' || (col_description(a.attrelid, a.attnum) like '%étape B6%')
           || ' ' || coalesce((select m.droit_dossier::text from memberships m where m.user_id = client::uuid and m.dossier_id = dossier_du_client), 'sans accès')
      into obs
      from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
     where a.attrelid = 'public.memberships'::regclass and a.attname = 'droit_dossier';
    verdicts := verdicts || jsonb_build_object('rang', 80, 'etape', '80. la case : booléenne, non nulle, fausse par défaut, commentée ; l''accès d''avant du client du jeu la porte', 'observe', obs,
      'ok', obs = 'droit_dossier boolean not null = false true true');

    -- 81. Les droits d'exécution : la forme à neuf, lit_le_dossier et doublon_au_depot à authenticated et au rôle des Edge
    --     Functions, ni à anon ni à PUBLIC, SECURITY DEFINER au chemin fixé ; cinq formes de changer_droits_acces.
    select string_agg(p.proname || ' ' || p.prosecdef || ' ' || p.provolatile::text || ' ' || format_type(p.prorettype, null) || ' '
             || coalesce(array_to_string(p.proconfig, ','), '-') || ' ' || has_function_privilege('anon', p.oid, 'execute')
             || ' ' || has_function_privilege('authenticated', p.oid, 'execute') || ' ' || has_function_privilege('service_role', p.oid, 'execute')
             || ' ' || exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0 and x.privilege_type = 'EXECUTE'),
             ', ' order by p.proname)
        || ' | ' || (select count(*) from pg_proc q where q.pronamespace = 'public'::regnamespace and q.proname = 'changer_droits_acces')
      into obs
      from pg_proc p
     where p.oid in (to_regprocedure('public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean)'),
                     to_regprocedure('public.lit_le_dossier(uuid)'), to_regprocedure('public.doublon_au_depot(uuid, text, text)'));
    verdicts := verdicts || jsonb_build_object('rang', 81, 'etape', '81. la forme à neuf, lit_le_dossier et doublon_au_depot : SECURITY DEFINER, chemin fixé, ni anon ni PUBLIC ; cinq formes', 'observe', obs,
      'ok', obs = 'changer_droits_acces true v memberships search_path=public false true true false, doublon_au_depot true s boolean search_path=public false true true false, lit_le_dossier true s boolean search_path=public false true true false | 5');

    -- 82. La garde : aucun rôle de l'API ne l'exécute directement ; son déclencheur, après l'écriture des quatre cases.
    select p.prosecdef || ' ' || has_function_privilege('anon', p.oid, 'execute') || ' ' || has_function_privilege('authenticated', p.oid, 'execute')
           || ' ' || exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
           || ' | ' || (select pg_get_triggerdef(tg.oid) || ' ' || tg.tgenabled::text from pg_trigger tg where tg.tgrelid = 'public.memberships'::regclass and tg.tgname = 'memberships_droit_dossier')
      into obs from pg_proc p where p.oid = to_regprocedure('public.garder_droit_dossier()');
    verdicts := verdicts || jsonb_build_object('rang', 82, 'etape', '82. la garde : ni anon, ni authenticated, ni PUBLIC ; son déclencheur après l''écriture de « Dossier », « Banque », « Caisse » et « Achats »', 'observe', obs,
      'ok', obs = 'true false false false | CREATE TRIGGER memberships_droit_dossier AFTER INSERT OR UPDATE OF droit_dossier, droit_banque, droit_caisse, droit_achats ON public.memberships FOR EACH ROW EXECUTE FUNCTION garder_droit_dossier() O');

    -- 83. La trace connaît la case : sa contrainte (« acces » en plus avec P1T-Q2) et son déclencheur.
    select (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.trace_des_droits'::regclass and c.conname = 'trace_des_droits_droit')
        || ' | ' || (select pg_get_triggerdef(tg.oid) from pg_trigger tg where tg.tgname = 'memberships_trace_des_droits' and not tg.tgisinternal)
      into obs;
    verdicts := verdicts || jsonb_build_object('rang', 83, 'etape', '83. la trace admet et nomme la case (la contrainte du droit, le déclencheur)', 'observe', obs,
      'ok', obs = 'CHECK ((droit = ANY (ARRAY[''ventes''::text, ''banque''::text, ''caisse''::text, ''comptes''::text, ''achats''::text, ''frais''::text, ''documents''::text, ''dossier''::text'
        || case when avec_acces_trace then ', ''acces''::text' else '' end || ']))) | '
        || 'CREATE TRIGGER memberships_trace_des_droits AFTER INSERT OR DELETE OR UPDATE OF droit_ventes, droit_banque, droit_caisse, droit_comptes, droit_achats, droit_frais, droit_documents, droit_dossier, dossier_id, user_id, id ON public.memberships FOR EACH ROW EXECUTE FUNCTION tracer_les_droits()');

    -- 84. Le déposant : nullable, auth.uid() par défaut, sans clé étrangère, commenté ; l'index (dossier_id, deposant).
    select a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' not null' else '' end
           || ' = ' || coalesce(pg_get_expr(d.adbin, d.adrelid), '-') || ' ' || (col_description(a.attrelid, a.attnum) like '%B6c%')
           || ' ' || (select count(*) from pg_constraint c where c.conrelid = a.attrelid and c.contype = 'f' and a.attnum = any (c.conkey))
           || ' | ' || coalesce((select pg_get_indexdef(i.indexrelid) from pg_index i join pg_class ci on ci.oid = i.indexrelid
                                  where i.indrelid = a.attrelid and ci.relname = 'documents_divers_dossier_deposant_idx'), 'sans index')
      into obs
      from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
     where a.attrelid = 'public.documents_divers'::regclass and a.attname = 'deposant';
    verdicts := verdicts || jsonb_build_object('rang', 84, 'etape', '84. le déposant : nullable, auth.uid() par défaut, sans clé étrangère, commenté ; son index', 'observe', obs,
      'ok', obs = 'deposant uuid = auth.uid() true 0 | CREATE INDEX documents_divers_dossier_deposant_idx ON public.documents_divers USING btree (dossier_id, deposant)');

    -- 85. Le doublon ne rend qu'un booléen, et le texte s'y empreint comme la colonne générée : l'empreinte de son
    --     expression, celle que la garde de tête de la migration a vérifiée.
    select format_type(p.prorettype, null) || ' ' || p.proretset || ' | '
           || (select md5(pg_get_expr(d.adbin, d.adrelid)) from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                where a.attrelid = 'public.piece_textes_ocr'::regclass and a.attname = 'texte_md5' and a.attgenerated = 's')
      into obs from pg_proc p where p.oid = to_regprocedure('public.doublon_au_depot(uuid, text, text)');
    verdicts := verdicts || jsonb_build_object('rang', 85, 'etape', '85. le doublon rend un booléen, une seule ligne ; l''empreinte du texte lu, celle de la colonne générée', 'observe', obs,
      'ok', obs = 'boolean false | 6acd2df98601e6a9482c6a2005f9b9b8');

    -- 86. B6a n'ouvre rien, au catalogue : aucune policy (de tous les schémas) ne lit le prédicat, la case, le déposant ou le
    --     mot « dossier » ; aucune fonction hors des sept de la migration ne les lit (la garde de son retour, au mot près). La
    --     restrictive `deux_facteurs` (C7) se met à part, comme dans tout essai qui lit les policies : elle ne cite aucun de ces
    --     mots, et le verdict est le même dans les deux états.
    select coalesce((select string_agg(p.schemaname || '.' || p.tablename || '.' || p.policyname, ', '
                                       order by p.schemaname || '.' || p.tablename || '.' || p.policyname collate "C") from pg_policies p
              where coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '') ~ '(lit_le_dossier|droit_dossier|deposant|''dossier'')'
                and not (p.policyname = 'deux_facteurs' and p.permissive = 'RESTRICTIVE')), 'aucune policy')
        || ' | ' || coalesce((select string_agg(p.proname, ', ' order by p.proname) from pg_proc p
              where p.pronamespace = 'public'::regnamespace
                and p.proname not in ('client_du_dossier', 'droits_sur_le_dossier', 'changer_droits_acces', 'tracer_les_droits',
                                      'garder_droit_dossier', 'lit_le_dossier', 'doublon_au_depot')
                and (strpos(p.prosrc, 'droit_dossier') > 0 or strpos(p.prosrc, 'lit_le_dossier') > 0
                     or strpos(p.prosrc, 'doublon_au_depot') > 0 or strpos(p.prosrc, 'deposant') > 0
                     or (p.prosrc ~ '''dossier''' and p.prosrc ~ '(client_du_dossier|droits_sur_le_dossier)'))), 'aucune autre fonction')
      into obs;
    verdicts := verdicts || jsonb_build_object('rang', 86, 'etape', '86. B6a n''ouvre rien, au catalogue : ni policy ni autre fonction ne lit ce qu''elle pose — sous B6c, ses vingt policies et cinq fonctions, et la fonction de 303 (achats_regles_par_le_releve), elles seules', 'observe', obs,
      'ok', obs = case when b6c then ouvert_par_b6c else 'aucune policy | aucune autre fonction' end);

    -- 87. … et par le geste : le client du jeu, sa case décochée puis cochée sur son dossier (ses autres cases inchangées),
    --     voit table par table et dans le stockage exactement la même chose (seul l'écart est rendu).
    for n in 1 .. 2 loop
      update memberships set droit_dossier = (n = 2) where user_id = client::uuid and dossier_id = dossier_du_client;
      for r in select c.relname as nom from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
                where ns.nspname = 'public' and c.relkind = 'r' order by c.relname loop
        set local role authenticated;
        perform set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
        begin
          execute format('select count(*)::text from public.%I', r.nom) into obs;
        exception when others then obs := sqlstate;
        end;
        reset role;
        if n = 1 then vues_sans := vues_sans || jsonb_build_object(r.nom, obs); else vues_avec := vues_avec || jsonb_build_object(r.nom, obs); end if;
      end loop;
      set local role authenticated;
      perform set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
      begin
        select count(*)::text into obs from storage.objects;
      exception when others then obs := sqlstate;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      if n = 1 then vues_sans := vues_sans || jsonb_build_object('storage.objects', obs); else vues_avec := vues_avec || jsonb_build_object('storage.objects', obs); end if;
    end loop;
    select coalesce(string_agg(x.cle, ', ' order by x.cle), 'aucun') into obs
      from jsonb_each_text(vues_avec) as x(cle, valeur) where x.valeur is distinct from vues_sans ->> x.cle;
    -- Sous B6c, la case change ce que lit le client, dans les seules relations qu'elle récrit (ce que ses données y portent :
    -- l'écart dépend du dossier, sa liste non) ; ce qu'il change, ligne par ligne, lecturesDuClientResserrees.sql le juge.
    verdicts := verdicts || jsonb_build_object('rang', 87, 'etape', '87. … et par le geste : la case décochée puis cochée, le client voit les mêmes lignes partout (tables de public et stockage) — sous B6c, un écart dans ses seules relations',
      'observe', 'écarts : ' || obs || ' (' || (select count(*) from jsonb_object_keys(vues_avec)) || ' relations comparées)',
      'ok', (select count(*) from jsonb_object_keys(vues_avec)) > 50
        and case when b6c then obs = 'aucun' or string_to_array(obs, ', ') <@ relations_de_b6c else obs = 'aucun' end);

    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    reset role;
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      verdicts := verdicts || jsonb_build_object('rang', 98, 'etape', '98. le jeu s''est déroulé jusqu''au bout', 'ok', false, 'observe', sqlstate || ' ' || sqlerrm);
    end if;
  end;
  perform set_config('request.jwt.claims', '', true);

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs accès, pièces, textes, documents et trace, ni le compte d''essai dans le cabinet ; la case du client du jeu telle qu''elle était',
    'ok', not exists (select 1 from dossiers where id in (dt::uuid, du::uuid, dv::uuid))
      and not exists (select 1 from memberships where id in (acces_a::uuid, acces_b::uuid, acces_x::uuid))
      and not exists (select 1 from pieces where dossier_id in (dt::uuid, du::uuid, dv::uuid))
      and not exists (select 1 from piece_textes_ocr where dossier_id in (dt::uuid, du::uuid, dv::uuid))
      and not exists (select 1 from documents_divers where dossier_id in (dt::uuid, du::uuid, dv::uuid))
      and not exists (select 1 from trace_des_droits where dossier_id in (dt::uuid, du::uuid, dv::uuid))
      and not exists (select 1 from cabinet_admins where user_id = client::uuid)
      and exists (select 1 from cabinet_admins where user_id::text = membre and cabinet_id = cabinet and role = 'comptable')
      and coalesce((select m.droit_dossier from memberships m where m.user_id = client::uuid and m.dossier_id = dossier_du_client), true),
    'observe', 'relu');
  perform set_config('essai.case_dossier', (verdicts || mutations)::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.case_dossier')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
