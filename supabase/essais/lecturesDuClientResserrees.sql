-- LES LECTURES DU CLIENT RESSERRÉES (étape B6c ; la migration `lectures_du_client_resserrees`, préparée le 04/12/2026,
-- appliquée par l'outil le 06/12/2026 (297), rangée dans supabase/schema/ sous la version de sa ligne d'historique, texte
-- inchangé ; la conception : docs/conceptions/61-…, § 3.2 à 3.4
-- et § 7). Le récit : HISTORIQUE.md, « 04/12/2026 — B6C : LE RESSERREMENT DES LECTURES DU CLIENT, PRÉPARÉ », et sa relecture,
-- « 04/12/2026 — B6C RELUE ». À rejouer après toute migration qui touche les policies de `pieces`, `piece_textes_ocr`,
-- `piece_commentaires`, `documents_divers`, `cotisations_declarees`, `references_annuelles`, `references_postes_annuels`,
-- `informations_dossier`, `tiers_categories`, `sous_dossiers`, `categories`, `demandes_cabinet`, `demandes_reponses`,
-- `relances_demandes`, la lecture du seau des pièces, `client_du_dossier`, `lit_le_dossier`, `fichier_de_ses_depots`,
-- `fichier_neuf_de_l_appelant`, `fichier_designe`, ou les quatre fonctions que B6c fait lire par « Dossier »
-- (`couverture_du_releve`, `pieces_jointes_ecartees_du_client`, `honoraires_deposes_au_dossier`, `repondre_a_la_demande`).
--
-- Ce qui se prouve ici, et ne se relit pas, sur un dossier jetable DT où le cabinet et le client ont déposé :
--   - LE DOSSIER ENTIER, au cabinet (le chef, un membre de l'équipe affecté à DT) et à l'accès « Dossier » (le dirigeant) : les
--     quatre pièces, leurs textes lus, leur fil, les deux documents, tous les fichiers du seau, et une ligne de chaque table que
--     « Dossier » ouvre (cotisations, repères, postes, informations, catégories, fournisseurs, sous-dossiers, demandes, réponses,
--     relances) ;
--   - SES DÉPÔTS, à l'accès sans « Dossier » (le salarié), avec ou sans ses autres cases : ses deux pièces, le texte lu et tout
--     le fil de la sienne, son document, les fichiers que ses lignes désignent (le fichier et la version lisible de sa pièce, le
--     fichier de son document) et son orphelin du quart d'heure — rien d'autre, aucune ligne des dix autres tables ;
--   - RIEN, au client d'un autre dossier (même auteur des pièces), au membre de l'équipe affecté ailleurs, à un compte rattaché
--     à rien, à l'anonyme ;
--   - la case par le geste : cochée par le cabinet (`changer_droits_acces`), le dossier entier à l'instant ; décochée, ses
--     dépôts ;
--   - LES ÉCRITURES du salarié : une pièce sans auteur ou au nom d'un autre, un document au nom d'un autre, un texte lu ou une
--     précision sur la pièce du cabinet, refusés (42501) ; les siens acceptés et relus (`returning`, comme l'API du stockage),
--     leur fichier déposé d'abord, à son nom ; les informations du dossier, aucune ligne touchée (le dirigeant, une) ;
--   - LE FICHIER NEUF DE L'APPELANT (relecture adverse du 04/12/2026) : une pièce ou un document qui désigne le fichier du
--     cabinet, du service (sans propriétaire), ou le sien déjà désigné par une pièce, sa version lisible ou un document,
--     refusés (42501), au salarié comme au dirigeant ; `fichier_neuf_de_l_appelant` vraie pour ses seuls orphelins ;
--   - LES QUATRE FONCTIONS : au salarié « Accès refusé » (42501), au dirigeant leur réponse ; `fichier_de_ses_depots` vraie pour
--     ses fichiers, fausse ailleurs, fausse sans accès au dossier même à l'auteur, refusée à l'anonyme ;
--   - le catalogue : les vingt et une policies à authenticated, les deux fonctions neuves (security definer, stable, leur
--     chemin, aux seuls connectés), les quatre fonctions à « Dossier » ;
--   - LA RÈGLE DÉPLIÉE : les policies recopient la règle de `lit_le_dossier` au lieu de l'appeler (B6C-Q4, la mesure dans le
--     récit) ; profil par profil, `lit_le_dossier(DT)` est vrai si et seulement si l'accès lit les quatre pièces — une règle
--     changée d'un seul côté se voit ici.
-- Et quarante-quatre MUTATIONS, qui doivent mordre : chacune affaiblit un contrôle le temps d'une sous-transaction et rejoue
-- l'étape qui le garde — chacune des vingt et une policies, `client_du_dossier`, les conditions de `fichier_de_ses_depots` et
-- de la fenêtre du quart d'heure, chacune des quatre fonctions, `lit_le_dossier` changé sans les policies (M36, M37), et
-- chaque condition du fichier neuf, dans les deux dépôts et dans `fichier_neuf_de_l_appelant` (M38 à M44).
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `b6c00000-0000-4000-8000`) : DT, que tout lit ou ne lit pas, et
-- DU, l'« ailleurs ». Les profils : le chef (super-administrateur, chef du cabinet), le compte client d'essai — client de DT
-- avec ou sans « Dossier », client de DU seul, ou membre de l'équipe affecté à DT ou à DU, le temps de l'étape —, un compte
-- rattaché à rien, l'anonyme. Chaque étape se joue dans sa sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) ; le jeu
-- s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL
-- (`essai.lectures_du_client_resserrees`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne contient
-- aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors de ses dossiers. Hors de l'outil
-- d'exécution, en UNE transaction (`psql -1`). Sans la migration (`fichier_de_ses_depots` absente), une ligne dit qu'il attend
-- (EN ATTENTE) et rien ne s'écrit.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  inconnu constant text := 'b6c00000-0000-4000-8000-0000000000ff';
  dt constant text := 'b6c00000-0000-4000-8000-0000000000d1';
  du constant text := 'b6c00000-0000-4000-8000-0000000000d2';
  acces_t constant text := 'b6c00000-0000-4000-8000-0000000000a1';
  acces_u constant text := 'b6c00000-0000-4000-8000-0000000000a2';
  demande constant text := 'b6c00000-0000-4000-8000-0000000000f1';
  categorie constant text := 'b6c00000-0000-4000-8000-0000000000b1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  -- Ce que la session lit de DT : les pièces, les textes lus, le fil, les documents et les fichiers du seau par leur nom, puis
  -- le nombre de lignes de chacune des dix tables que « Dossier » ouvre.
  lu constant text := $q$select 'pièces ' || coalesce((select string_agg(nom_fichier, ',' order by nom_fichier collate "C") from public.pieces where dossier_id = '{DT}'), '-')
    || ' ; textes ' || coalesce((select string_agg(texte, ',' order by texte collate "C") from public.piece_textes_ocr where dossier_id = '{DT}'), '-')
    || ' ; fil ' || coalesce((select string_agg(texte, ',' order by texte collate "C") from public.piece_commentaires where dossier_id = '{DT}'), '-')
    || ' ; documents ' || coalesce((select string_agg(nom_fichier, ',' order by nom_fichier collate "C") from public.documents_divers where dossier_id = '{DT}'), '-')
    || ' ; fichiers ' || coalesce((select string_agg(substr(name, 38), ',' order by name collate "C") from storage.objects where bucket_id = 'pieces' and name like '{DT}/%'), '-')
    || ' ; cotisations ' || (select count(*) from public.cotisations_declarees where dossier_id = '{DT}')
    || ' ; repères ' || (select count(*) from public.references_annuelles where dossier_id = '{DT}')
    || ' ; postes ' || (select count(*) from public.references_postes_annuels where dossier_id = '{DT}')
    || ' ; informations ' || (select count(*) from public.informations_dossier where dossier_id = '{DT}')
    || ' ; catégories ' || (select count(*) from public.categories where dossier_id = '{DT}')
    || ' ; fournisseurs ' || (select count(*) from public.tiers_categories where dossier_id = '{DT}')
    || ' ; sous-dossiers ' || (select count(*) from public.sous_dossiers where dossier_id = '{DT}')
    || ' ; demandes ' || (select count(*) from public.demandes_cabinet where dossier_id = '{DT}')
    || ' ; réponses ' || (select count(*) from public.demandes_reponses where dossier_id = '{DT}')
    || ' ; relances ' || (select count(*) from public.relances_demandes where dossier_id = '{DT}')$q$;
  tout constant text := 'pièces c1.pdf,c2.pdf,c3.pdf,c4.pdf ; textes T1,T2,T3 ; fil F1,F2,F3 ; documents d1.pdf,d2.pdf ; '
    || 'fichiers c1.pdf,c2-l.pdf,c2.pdf,c3.pdf,documents/d1.pdf,documents/d2.pdf,o1.pdf,o2.pdf,o3.pdf ; cotisations 1 ; repères 1 ; '
    || 'postes 1 ; informations 1 ; catégories 1 ; fournisseurs 1 ; sous-dossiers 1 ; demandes 1 ; réponses 1 ; relances 1';
  ses_depots constant text := 'pièces c2.pdf,c4.pdf ; textes T2 ; fil F2,F3 ; documents d2.pdf ; '
    || 'fichiers c2-l.pdf,c2.pdf,documents/d2.pdf,o1.pdf ; cotisations 0 ; repères 0 ; '
    || 'postes 0 ; informations 0 ; catégories 0 ; fournisseurs 0 ; sous-dossiers 0 ; demandes 0 ; réponses 0 ; relances 0';
  rien constant text := 'pièces - ; textes - ; fil - ; documents - ; fichiers - ; cotisations 0 ; repères 0 ; '
    || 'postes 0 ; informations 0 ; catégories 0 ; fournisseurs 0 ; sous-dossiers 0 ; demandes 0 ; réponses 0 ; relances 0';
  refus_rls constant text := 'new row violates row-level security policy for table ';
  -- Les vingt et une policies que B6c récrit en place.
  policies_de_b6c constant text[] := array['pieces_select', 'pieces_insert', 'piece_textes_ocr_select', 'piece_textes_ocr_insert',
    'piece_commentaires_select', 'piece_commentaires_insert', 'membres peuvent lire leurs documents', 'membres peuvent deposer des documents',
    'membres peuvent lire leurs cotisations', 'membres peuvent lire leurs references annuelles', 'membres peuvent lire leurs references postes',
    'membres peuvent lire leurs informations', 'membres peuvent deposer leurs informations', 'membres peuvent modifier leurs informations',
    'demandes_cabinet_lecture_membre', 'demandes_reponses_lecture_membre', 'relances_demandes_lecture_membre',
    'tiers_categories_select', 'sous_dossiers_select', 'categories_select', 'pieces_storage_select'];
  valeurs jsonb;
  e record; k record;
  v_code text; v_msg text; v_req text; v_pose text; v_obs text; v_ok boolean; v_ddl text; v_avant text;
  verdicts jsonb := '[]'::jsonb;
  mutations jsonb := '[]'::jsonb;
begin
  if to_regprocedure('public.fichier_de_ses_depots(text)') is null then
    perform set_config('essai.lectures_du_client_resserrees', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration lectures_du_client_resserrees (B6c)', 'ok', true,
      'observe', 'absente : l''essai se joue dès que la migration y est'))::text, true);
    return;
  end if;
  verdicts := verdicts || jsonb_build_object('rang', 0,
    'etape', '0. les profils : le chef super-administrateur et chef du cabinet, le compte d''essai ni membre ni super-administrateur',
    'ok', exists (select 1 from cabinet_admins where user_id::text = chef and cabinet_id = cabinet and role = 'comptable_en_chef')
      and exists (select 1 from super_admins where user_id::text = chef)
      and not exists (select 1 from cabinet_admins where user_id::text = client)
      and not exists (select 1 from super_admins where user_id::text = client),
    'observe', 'lus');

  valeurs := jsonb_build_object('{DT}', dt, '{DU}', du, '{ACCES_T}', acces_t, '{DEM}', demande, '{CHEF}', chef, '{CLIENT}', client,
    '{CAT}', categorie);

  begin
    -- ── Le jeu, posé par le propriétaire sous la session du chef (les gardes des demandes et des catégories le lisent) ──
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva) values
      (dt::uuid, 'ESSAI B6C DT', cabinet, 'tresorerie', '455000', 'exonere'),
      (du::uuid, 'ESSAI B6C DU', cabinet, 'tresorerie', '455000', 'exonere');
    -- Quatre pièces : c1 du cabinet, c2 du client (son fichier et sa version lisible), c3 sans auteur (une Edge Function, ou
    -- l'historique), c4 du client, sans fichier ni texte.
    insert into pieces (id, dossier_id, uploaded_by, storage_path, lisible_path, nom_fichier) values
      ('b6c00000-0000-4000-8000-0000000000c1', dt::uuid, chef::uuid, dt || '/c1.pdf', null, 'c1.pdf'),
      ('b6c00000-0000-4000-8000-0000000000c2', dt::uuid, client::uuid, dt || '/c2.pdf', dt || '/c2-l.pdf', 'c2.pdf'),
      ('b6c00000-0000-4000-8000-0000000000c3', dt::uuid, null, dt || '/c3.pdf', null, 'c3.pdf'),
      ('b6c00000-0000-4000-8000-0000000000c4', dt::uuid, client::uuid, dt || '/c4.pdf', null, 'c4.pdf');
    insert into piece_textes_ocr (piece_id, dossier_id, texte) values
      ('b6c00000-0000-4000-8000-0000000000c1', dt::uuid, 'T1'), ('b6c00000-0000-4000-8000-0000000000c2', dt::uuid, 'T2'),
      ('b6c00000-0000-4000-8000-0000000000c3', dt::uuid, 'T3');
    insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte) values
      (dt::uuid, 'b6c00000-0000-4000-8000-0000000000c1', chef::uuid, 'cabinet', 'F1'),
      (dt::uuid, 'b6c00000-0000-4000-8000-0000000000c2', client::uuid, 'client', 'F2'),
      (dt::uuid, 'b6c00000-0000-4000-8000-0000000000c2', chef::uuid, 'cabinet', 'F3');
    insert into documents_divers (id, dossier_id, deposant, storage_path, nom_fichier, categorie) values
      ('b6c00000-0000-4000-8000-0000000000e1', dt::uuid, chef::uuid, dt || '/documents/d1.pdf', 'd1.pdf', 'attestation'),
      ('b6c00000-0000-4000-8000-0000000000e2', dt::uuid, client::uuid, dt || '/documents/d2.pdf', 'd2.pdf', 'attestation');
    -- Les fichiers, leurs propriétaires tels que l'API les pose : déposés il y a une heure, sauf o1 (l'orphelin du client, à
    -- l'instant), o2 (le sien, il y a seize minutes), o3 (celui du chef, à l'instant) et c3 (déposé à l'instant par le client,
    -- que la pièce sans auteur désigne : ni sa ligne ni le quart d'heure ne le lui rendent).
    insert into storage.objects (bucket_id, name, owner, owner_id, created_at)
    select 'pieces', dt || '/' || f.nom, f.qui::uuid, f.qui, now() - f.age
      from (values ('c1.pdf', chef, interval '1 hour'), ('c2.pdf', client, interval '1 hour'), ('c2-l.pdf', null, interval '1 hour'),
                   ('c3.pdf', client, interval '0'), ('documents/d1.pdf', chef, interval '1 hour'),
                   ('documents/d2.pdf', client, interval '1 hour'), ('o1.pdf', client, interval '0'),
                   ('o2.pdf', client, interval '16 minutes'), ('o3.pdf', chef, interval '0')) f(nom, qui, age);
    -- Une ligne de chaque table que « Dossier » ouvre.
    insert into cotisations_declarees (dossier_id, echeance, montant_appele) values (dt::uuid, date '2026-02-05', 1234.56);
    insert into references_annuelles (dossier_id, annee, source, resultat_net, chiffre_affaires)
      values (dt::uuid, 2025, 'saisie_manuelle', 61000, 98000);
    insert into references_postes_annuels (dossier_id, annee, poste, montant) values (dt::uuid, 2025, 'Loyer', 6000);
    insert into informations_dossier (dossier_id) values (dt::uuid);
    insert into categories (id, dossier_id, code, libelle, compte_comptable) values (categorie::uuid, dt::uuid, 'ESSAI_B6C', 'Essai B6c', '606300');
    insert into tiers_categories (dossier_id, tiers_normalise, categorie_id) values (dt::uuid, 'fournisseur essai', categorie::uuid);
    insert into sous_dossiers (dossier_id, nom) values (dt::uuid, 'Essai B6c');
    insert into demandes_cabinet (id, dossier_id, objet, attendu, auteur) values (demande::uuid, dt::uuid, 'Le relevé', 'fichier', chef::uuid);
    insert into demandes_reponses (dossier_id, demande_id, auteur, texte) values (dt::uuid, demande::uuid, client::uuid, 'Le voici.');
    insert into relances_demandes (dossier_id, demande_id, canal, relancee_par) values (dt::uuid, demande::uuid, 'ecran', chef::uuid);
    perform set_config('request.jwt.claims', '', true);

    -- Une étape : {rang, étape, ce que le CHEF pose d'abord, le profil, sa requête, le code attendu (`OK` : acceptée) et ce
    -- qu'elle rend, ou les mots du refus}. Les profils du compte client d'essai : `dirigeant` (client de DT, « Dossier »),
    -- `salarie` (client de DT, sans elle), `salarie_cases` (sans elle, avec « Notes de frais » et « Documents »), `ailleurs`
    -- (client de DU seul, « Dossier »), `membre` et `membre_ailleurs` (de l'équipe, affecté à DT ou à DU) ; puis `chef`,
    -- `inconnu`, `anon` et `postgres` (le catalogue). Une mutation rejoue une étape après son instruction.
    for e in
      with etapes (rang, etape, pose, profil, requete, code, attendu) as (values
        (1, '1. le chef du cabinet lit tout le dossier', null, 'chef', '{LU}', 'OK', tout),
        (2, '2. un membre de l''équipe affecté au dossier lit tout le dossier', null, 'membre', '{LU}', 'OK', tout),
        (3, '3. un membre de l''équipe affecté ailleurs n''en lit rien', null, 'membre_ailleurs', '{LU}', 'OK', rien),
        (4, '4. l''accès « Dossier » (le dirigeant) lit tout le dossier', null, 'dirigeant', '{LU}', 'OK', tout),
        (5, '5. l''accès sans « Dossier » (le salarié) ne lit que ses dépôts : ses pièces, leur texte, leur fil, son document, leurs fichiers et son orphelin du quart d''heure', null, 'salarie', '{LU}', 'OK', ses_depots),
        (6, '6. … même avec « Notes de frais » et « Documents » : ses autres cases n''ouvrent pas le dossier', null, 'salarie_cases', '{LU}', 'OK', ses_depots),
        (7, '7. le client d''un autre dossier n''en lit rien, pas même les pièces dont il est l''auteur', null, 'ailleurs', '{LU}', 'OK', rien),
        (8, '8. un compte rattaché à rien n''en lit rien', null, 'inconnu', '{LU}', 'OK', rien),
        (9, '9. l''anonyme n''en lit rien', null, 'anon', '{LU}', 'OK', rien),
        (10, '10. la case cochée par le cabinet (changer_droits_acces) : tout le dossier, à l''instant', 'select 1 from changer_droits_acces(''{ACCES_T}'', null, null, null, null, null, null, null, true)', 'salarie', '{LU}', 'OK', tout),
        (11, '11. … décochée : ses dépôts seulement', 'select 1 from changer_droits_acces(''{ACCES_T}'', null, null, null, null, null, null, null, false)', 'dirigeant', '{LU}', 'OK', ses_depots),
        -- Le fichier d'un dépôt est dans le seau AVANT sa ligne, à son nom (l'ordre de src/lib/depot.ts ; l'API pose le
        -- propriétaire) : posé d'abord, il laisse chaque refus de 12, 13 et 15 à sa seule condition (l'auteur, le déposant).
        (12, '12. le salarié ne dépose pas une pièce sans auteur (42501)', $p$insert into storage.objects (bucket_id, name, owner, owner_id) values ('pieces', '{DT}/n1.pdf', '{CLIENT}', '{CLIENT}')$p$, 'salarie',
          $q$insert into pieces (dossier_id, storage_path, nom_fichier) values ('{DT}', '{DT}/n1.pdf', 'n1.pdf') returning 'écrite'$q$, '42501', refus_rls || '"pieces"'),
        (13, '13. … ni au nom d''un autre (42501)', $p$insert into storage.objects (bucket_id, name, owner, owner_id) values ('pieces', '{DT}/n1.pdf', '{CLIENT}', '{CLIENT}')$p$, 'salarie',
          $q$insert into pieces (dossier_id, uploaded_by, storage_path, nom_fichier) values ('{DT}', '{CHEF}', '{DT}/n1.pdf', 'n1.pdf') returning 'écrite'$q$, '42501', refus_rls || '"pieces"'),
        -- Un refus relit une constante (`returning 'écrite'` : aucune colonne, aucune lecture exigée — seul le dépôt juge, et une
        -- mutation qui le rouvre se voit) ; un dépôt accepté relit une colonne, comme l'API (`.select()`) : la lecture le juge aussi.
        (14, '14. … la sienne, oui, et il la relit (une colonne rendue, comme l''API)', $p$insert into storage.objects (bucket_id, name, owner, owner_id) values ('pieces', '{DT}/n1.pdf', '{CLIENT}', '{CLIENT}')$p$, 'salarie',
          $q$insert into pieces (dossier_id, uploaded_by, storage_path, nom_fichier) values ('{DT}', '{CLIENT}', '{DT}/n1.pdf', 'n1.pdf') returning nom_fichier$q$, 'OK', 'n1.pdf'),
        (15, '15. il ne dépose pas un document au nom d''un autre (42501)', $p$insert into storage.objects (bucket_id, name, owner, owner_id) values ('pieces', '{DT}/documents/n2.pdf', '{CLIENT}', '{CLIENT}')$p$, 'salarie',
          $q$insert into documents_divers (dossier_id, deposant, storage_path, nom_fichier, categorie) values ('{DT}', '{CHEF}', '{DT}/documents/n2.pdf', 'n2.pdf', 'attestation') returning 'écrit'$q$, '42501', refus_rls || '"documents_divers"'),
        (16, '16. … le sien, oui (le déposant par défaut), et il le relit', $p$insert into storage.objects (bucket_id, name, owner, owner_id) values ('pieces', '{DT}/documents/n2.pdf', '{CLIENT}', '{CLIENT}')$p$, 'salarie',
          $q$insert into documents_divers (dossier_id, storage_path, nom_fichier, categorie) values ('{DT}', '{DT}/documents/n2.pdf', 'n2.pdf', 'attestation') returning nom_fichier$q$, 'OK', 'n2.pdf'),
        (17, '17. il n''écrit pas le texte lu de la pièce du cabinet (42501)', null, 'salarie',
          $q$insert into piece_textes_ocr (piece_id, dossier_id, texte) values ('b6c00000-0000-4000-8000-0000000000c1', '{DT}', 'T9') returning 'écrit'$q$, '42501', refus_rls || '"piece_textes_ocr"'),
        (18, '18. … celui de la sienne, oui, et il le relit', null, 'salarie',
          $q$insert into piece_textes_ocr (piece_id, dossier_id, texte) values ('b6c00000-0000-4000-8000-0000000000c4', '{DT}', 'T4') returning texte$q$, 'OK', 'T4'),
        (19, '19. il n''écrit pas de précision sur la pièce du cabinet (42501)', null, 'salarie',
          $q$insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte) values ('{DT}', 'b6c00000-0000-4000-8000-0000000000c1', '{CLIENT}', 'client', 'F9') returning 'écrite'$q$, '42501', refus_rls || '"piece_commentaires"'),
        (20, '20. … sur la sienne, oui, et il la relit', null, 'salarie',
          $q$insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte) values ('{DT}', 'b6c00000-0000-4000-8000-0000000000c4', '{CLIENT}', 'client', 'F4') returning texte$q$, 'OK', 'F4'),
        (21, '21. il ne modifie pas les informations du dossier : aucune ligne touchée', null, 'salarie',
          $q$with u as (update informations_dossier set jours_travailles_an = 200 where dossier_id = '{DT}' returning 1) select count(*)::text from u$q$, 'OK', '0'),
        (22, '22. le dirigeant les modifie : une ligne', null, 'dirigeant',
          $q$with u as (update informations_dossier set jours_travailles_an = 200 where dossier_id = '{DT}' returning 1) select count(*)::text from u$q$, 'OK', '1'),
        -- Sans `returning` : la lecture des informations, qu'il exigerait, refuserait d'elle-même ; ici seul le dépôt juge
        -- (avant l'unicité de la ligne du dossier, qu'une mutation qui le rouvre heurte : 23505).
        (23, '23. … ni ne les crée (42501, jugé avant l''unicité)', null, 'salarie',
          $q$insert into informations_dossier (dossier_id) values ('{DT}')$q$, '42501', refus_rls || '"informations_dossier"'),
        (24, '24. la couverture du relevé refusée au salarié (42501)', null, 'salarie',
          $q$select coalesce(array_length(couverture_du_releve('{DT}'), 1), 0)::text$q$, '42501', 'Accès refusé à ce dossier.'),
        (25, '25. … rendue au dirigeant', null, 'dirigeant',
          $q$select coalesce(array_length(couverture_du_releve('{DT}'), 1), 0)::text$q$, 'OK', '0'),
        (26, '26. les pièces jointes écartées refusées au salarié (42501)', null, 'salarie',
          $q$select pieces_jointes_ecartees_du_client('{DT}')::text$q$, '42501', 'Accès refusé à ce dossier.'),
        (27, '27. … rendues au dirigeant', null, 'dirigeant',
          $q$select pieces_jointes_ecartees_du_client('{DT}')::text$q$, 'OK', '[]'),
        (28, '28. les honoraires déposés refusés au salarié (42501)', null, 'salarie',
          $q$select count(*)::text from honoraires_deposes_au_dossier('{DT}')$q$, '42501', 'Accès refusé à ce dossier.'),
        (29, '29. … rendus au dirigeant', null, 'dirigeant',
          $q$select count(*)::text from honoraires_deposes_au_dossier('{DT}')$q$, 'OK', '0'),
        (30, '30. la réponse à une demande refusée au salarié (42501, B6C-Q1)', null, 'salarie',
          $q$select (repondre_a_la_demande('{DEM}', 'Voici.', null, null)).texte$q$, '42501', 'Accès refusé à cette demande.'),
        (31, '31. … acceptée du dirigeant', null, 'dirigeant',
          $q$select (repondre_a_la_demande('{DEM}', 'Voici.', null, null)).texte$q$, 'OK', 'Voici.'),
        (32, '32. fichier_de_ses_depots, au salarié : vraie pour le fichier et la version lisible de sa pièce et le fichier de son document ; fausse pour les autres, son orphelin compris', null, 'salarie',
          $q$select string_agg(f || '=' || fichier_de_ses_depots('{DT}/' || f)::text, ',' order by f collate "C") from unnest(array['c1.pdf', 'c2-l.pdf', 'c2.pdf', 'c3.pdf', 'documents/d1.pdf', 'documents/d2.pdf', 'o1.pdf']) f$q$,
          'OK', 'c1.pdf=false,c2-l.pdf=true,c2.pdf=true,c3.pdf=false,documents/d1.pdf=false,documents/d2.pdf=true,o1.pdf=false'),
        (33, '33. … fausse sans accès au dossier, à l''auteur même de la pièce', null, 'ailleurs',
          $q$select fichier_de_ses_depots('{DT}/c2.pdf')::text$q$, 'OK', 'false'),
        (34, '34. … refusée à l''anonyme (42501)', null, 'anon',
          $q$select fichier_de_ses_depots('{DT}/c2.pdf')::text$q$, '42501', 'permission denied for function fichier_de_ses_depots'),
        (35, '35. le catalogue : les vingt et une policies à authenticated seul, aucune à public', null, 'postgres',
          $q$select count(*) filter (where p.polroles = array['authenticated'::regrole]::oid[])::text || '/' || count(*)::text from pg_policy p
             where p.polname = any ('{POLICIES}'::text[]) and p.polrelid in ('public.pieces'::regclass, 'public.piece_textes_ocr'::regclass,
               'public.piece_commentaires'::regclass, 'public.documents_divers'::regclass, 'public.cotisations_declarees'::regclass,
               'public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass, 'public.informations_dossier'::regclass,
               'public.demandes_cabinet'::regclass, 'public.demandes_reponses'::regclass, 'public.relances_demandes'::regclass,
               'public.tiers_categories'::regclass, 'public.sous_dossiers'::regclass, 'public.categories'::regclass, 'storage.objects'::regclass)$q$,
          'OK', '21/21'),
        (36, '36. fichier_de_ses_depots : security definer, stable, son chemin ; aux connectés seuls', null, 'postgres',
          $q$select p.prosecdef::text || '/' || p.provolatile::text || '/' || coalesce(array_to_string(p.proconfig, ','), '') || '/'
               || has_function_privilege('authenticated', p.oid, 'execute')::text || '/' || has_function_privilege('anon', p.oid, 'execute')::text || '/'
               || coalesce((select bool_or(a.grantee = 0) from aclexplode(p.proacl) a), false)::text
             from pg_proc p where p.oid = 'public.fichier_de_ses_depots(text)'::regprocedure$q$,
          'OK', 'true/s/search_path=public/true/false/false'),
        (37, '37. les quatre fonctions lisent « Dossier », plus « membre »', null, 'postgres',
          $q$select count(*) filter (where p.prosrc like '%''dossier'')%' and p.prosrc not like '%''membre'')%')::text from pg_proc p
             where p.oid in ('public.couverture_du_releve(uuid)'::regprocedure, 'public.pieces_jointes_ecartees_du_client(uuid)'::regprocedure,
               'public.honoraires_deposes_au_dossier(uuid)'::regprocedure, 'public.repondre_a_la_demande(uuid,text,uuid,uuid)'::regprocedure)$q$,
          'OK', '4'),
        -- La règle dépliée liée à `lit_le_dossier` (B6C-Q4) : la valeur du prédicat et ce que les policies laissent lire, au même
        -- profil.
        (38, '38. la règle dépliée est celle de lit_le_dossier : au chef, vrai, et il lit les quatre pièces', null, 'chef',
          $q$select lit_le_dossier('{DT}')::text || ' ' || (select count(*) from public.pieces where dossier_id = '{DT}')::text$q$, 'OK', 'true 4'),
        (39, '39. … au membre de l''équipe affecté au dossier, vrai, quatre', null, 'membre',
          $q$select lit_le_dossier('{DT}')::text || ' ' || (select count(*) from public.pieces where dossier_id = '{DT}')::text$q$, 'OK', 'true 4'),
        (40, '40. … au membre affecté ailleurs, faux, aucune', null, 'membre_ailleurs',
          $q$select lit_le_dossier('{DT}')::text || ' ' || (select count(*) from public.pieces where dossier_id = '{DT}')::text$q$, 'OK', 'false 0'),
        (41, '41. … à l''accès « Dossier », vrai, quatre', null, 'dirigeant',
          $q$select lit_le_dossier('{DT}')::text || ' ' || (select count(*) from public.pieces where dossier_id = '{DT}')::text$q$, 'OK', 'true 4'),
        (42, '42. … à l''accès sans « Dossier », faux, ses deux pièces', null, 'salarie',
          $q$select lit_le_dossier('{DT}')::text || ' ' || (select count(*) from public.pieces where dossier_id = '{DT}')::text$q$, 'OK', 'false 2'),
        (43, '43. … au client d''un autre dossier, faux, aucune', null, 'ailleurs',
          $q$select lit_le_dossier('{DT}')::text || ' ' || (select count(*) from public.pieces where dossier_id = '{DT}')::text$q$, 'OK', 'false 0'),
        (44, '44. … à un compte rattaché à rien, faux, aucune', null, 'inconnu',
          $q$select lit_le_dossier('{DT}')::text || ' ' || (select count(*) from public.pieces where dossier_id = '{DT}')::text$q$, 'OK', 'false 0'),
        -- LE FICHIER NEUF DE L'APPELANT (relecture adverse du 04/12/2026, conception 61, § 7.5) : une ligne du client ne désigne
        -- qu'un fichier qu'il a déposé et qu'aucune ligne ne désigne encore. Sans lui, une ligne à son nom sur le fichier
        -- d'autrui le lui rendait par fichier_de_ses_depots. Chaque refus tient à UNE condition (le propriétaire, ou l'une des
        -- trois colonnes qui désignent), que sa mutation retire.
        (45, '45. le salarié ne dépose pas, à son nom, une pièce qui désigne le fichier du cabinet que rien ne désigne (o3.pdf) (42501)', null, 'salarie',
          $q$insert into pieces (dossier_id, uploaded_by, storage_path, nom_fichier) values ('{DT}', '{CLIENT}', '{DT}/o3.pdf', 'leurre.pdf') returning 'écrite'$q$, '42501', refus_rls || '"pieces"'),
        (46, '46. … ni un document qui désigne celui du cabinet (documents/d1.pdf) (42501)', null, 'salarie',
          $q$insert into documents_divers (dossier_id, storage_path, nom_fichier, categorie) values ('{DT}', '{DT}/documents/d1.pdf', 'leurre.pdf', 'autre') returning 'écrit'$q$, '42501', refus_rls || '"documents_divers"'),
        (47, '47. … ni un document qui désigne un fichier du service, sans propriétaire, que rien ne désigne (s1.pdf) (42501)',
          $p$insert into storage.objects (bucket_id, name) values ('pieces', '{DT}/s1.pdf')$p$, 'salarie',
          $q$insert into documents_divers (dossier_id, storage_path, nom_fichier, categorie) values ('{DT}', '{DT}/s1.pdf', 'leurre.pdf', 'autre') returning 'écrit'$q$, '42501', refus_rls || '"documents_divers"'),
        (48, '48. … ni une seconde pièce sur son fichier que sa pièce désigne (c2.pdf) (42501)', null, 'salarie',
          $q$insert into pieces (dossier_id, uploaded_by, storage_path, nom_fichier) values ('{DT}', '{CLIENT}', '{DT}/c2.pdf', 'double.pdf') returning 'écrite'$q$, '42501', refus_rls || '"pieces"'),
        (49, '49. … ni un document sur son fichier que la version lisible d''une pièce désigne (l1.pdf) (42501)',
          $p$insert into storage.objects (bucket_id, name, owner, owner_id) values ('pieces', '{DT}/l1.pdf', '{CLIENT}', '{CLIENT}');
             update pieces set lisible_path = '{DT}/l1.pdf' where id = 'b6c00000-0000-4000-8000-0000000000c4'$p$, 'salarie',
          $q$insert into documents_divers (dossier_id, storage_path, nom_fichier, categorie) values ('{DT}', '{DT}/l1.pdf', 'double.pdf', 'autre') returning 'écrit'$q$, '42501', refus_rls || '"documents_divers"'),
        (50, '50. … ni une pièce sur son fichier que son document désigne (documents/d2.pdf) (42501)', null, 'salarie',
          $q$insert into pieces (dossier_id, uploaded_by, storage_path, nom_fichier) values ('{DT}', '{CLIENT}', '{DT}/documents/d2.pdf', 'double.pdf') returning 'écrite'$q$, '42501', refus_rls || '"pieces"'),
        (51, '51. le dirigeant (« Dossier ») non plus : une pièce, à son nom, sur le fichier du cabinet (o3.pdf) (42501)', null, 'dirigeant',
          $q$insert into pieces (dossier_id, uploaded_by, storage_path, nom_fichier) values ('{DT}', '{CLIENT}', '{DT}/o3.pdf', 'leurre.pdf') returning 'écrite'$q$, '42501', refus_rls || '"pieces"'),
        (52, '52. fichier_neuf_de_l_appelant : security definer, stable, son chemin ; aux connectés seuls', null, 'postgres',
          $q$select p.prosecdef::text || '/' || p.provolatile::text || '/' || coalesce(array_to_string(p.proconfig, ','), '') || '/'
               || has_function_privilege('authenticated', p.oid, 'execute')::text || '/' || has_function_privilege('anon', p.oid, 'execute')::text || '/'
               || coalesce((select bool_or(a.grantee = 0) from aclexplode(p.proacl) a), false)::text
             from pg_proc p where p.oid = 'public.fichier_neuf_de_l_appelant(text)'::regprocedure$q$,
          'OK', 'true/s/search_path=public/true/false/false'),
        (53, '53. … au salarié : vraie pour ses seuls fichiers que rien ne désigne (ses orphelins) ; fausse pour ceux du cabinet, du service, les siens déjà désignés, un chemin absent', null, 'salarie',
          $q$select string_agg(f || '=' || fichier_neuf_de_l_appelant('{DT}/' || f)::text, ',' order by f collate "C") from unnest(array['c1.pdf', 'c2-l.pdf', 'c2.pdf', 'c3.pdf', 'documents/d2.pdf', 'n9.pdf', 'o1.pdf', 'o2.pdf', 'o3.pdf']) f$q$,
          'OK', 'c1.pdf=false,c2-l.pdf=false,c2.pdf=false,c3.pdf=false,documents/d2.pdf=false,n9.pdf=false,o1.pdf=true,o2.pdf=true,o3.pdf=false'),
        (54, '54. … refusée à l''anonyme (42501)', null, 'anon',
          $q$select fichier_neuf_de_l_appelant('{DT}/o1.pdf')::text$q$, '42501', 'permission denied for function fichier_neuf_de_l_appelant')
      ),
      mutations (m, libelle, ddl, rang) as (values
        ('M1', 'M1 — la lecture des pièces rendue à tout accès', $m$alter policy pieces_select on public.pieces using (public.lit_le_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M2', 'M2 — la lecture des pièces par l''auteur, sans l''accès au dossier', $m$alter policy pieces_select on public.pieces using (public.lit_le_dossier(dossier_id) or uploaded_by = (select auth.uid()))$m$, 7),
        ('M3', 'M3 — la lecture des textes lus rendue à tout accès', $m$alter policy piece_textes_ocr_select on public.piece_textes_ocr using (public.lit_le_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M4', 'M4 — la lecture du fil rendue à tout accès', $m$alter policy piece_commentaires_select on public.piece_commentaires using (public.lit_le_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M5', 'M5 — la lecture des documents sans le déposant', $m$alter policy "membres peuvent lire leurs documents" on public.documents_divers using (public.client_du_dossier(dossier_id, 'dossier') or public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M6', 'M6 — le dépôt d''un document sans le déposant', $m$alter policy "membres peuvent deposer des documents" on public.documents_divers with check (public.client_du_dossier(dossier_id, 'membre') and public.fichier_neuf_de_l_appelant(storage_path))$m$, 15),
        ('M7', 'M7 — le dépôt d''une pièce sans l''auteur', $m$alter policy pieces_insert on public.pieces with check (public.admin_du_dossier(dossier_id) or (public.client_du_dossier(dossier_id, 'membre') and source = 'upload' and statut = 'a_valider' and categorie_id is null and superpdp_invoice_id is null and lisible_path is null and public.fichier_neuf_de_l_appelant(storage_path)))$m$, 12),
        ('M8', 'M8 — la case retirée de client_du_dossier : « Dossier » toujours vraie', $m$FONCTION§client_du_dossier(uuid,text)§when 'dossier' then m.droit_dossier§when 'dossier' then true$m$, 5),
        ('M9', 'M9 — la lecture du seau rendue à tout accès', $m$alter policy pieces_storage_select on storage.objects using (bucket_id = 'pieces' and (public.lit_le_dossier(((storage.foldername(name))[1])::uuid) or public.client_du_dossier(((storage.foldername(name))[1])::uuid, 'membre')))$m$, 5),
        ('M10', 'M10 — fichier_de_ses_depots sans l''auteur de la pièce', $m$FONCTION§fichier_de_ses_depots(text)§p.uploaded_by = auth.uid()§true$m$, 5),
        ('M11', 'M11 — fichier_de_ses_depots sans l''accès au dossier', $m$FONCTION§fichier_de_ses_depots(text)§when not public.client_du_dossier(split_part(p_chemin, '/', 1)::uuid, 'membre') then false§when false then false$m$, 33),
        ('M12', 'M12 — le quart d''heure du dépôt sans sa borne', $m$alter policy pieces_storage_select on storage.objects using (bucket_id = 'pieces' and (public.lit_le_dossier(((storage.foldername(name))[1])::uuid) or public.fichier_de_ses_depots(name) or (owner_id = (select auth.uid()::text) and public.client_du_dossier(((storage.foldername(name))[1])::uuid, 'membre') and not public.fichier_designe(name))))$m$, 5),
        ('M13', 'M13 — le quart d''heure du dépôt sans la désignation', $m$alter policy pieces_storage_select on storage.objects using (bucket_id = 'pieces' and (public.lit_le_dossier(((storage.foldername(name))[1])::uuid) or public.fichier_de_ses_depots(name) or (owner_id = (select auth.uid()::text) and created_at > now() - interval '15 minutes' and public.client_du_dossier(((storage.foldername(name))[1])::uuid, 'membre'))))$m$, 5),
        ('M14', 'M14 — le quart d''heure du dépôt sans le propriétaire', $m$alter policy pieces_storage_select on storage.objects using (bucket_id = 'pieces' and (public.lit_le_dossier(((storage.foldername(name))[1])::uuid) or public.fichier_de_ses_depots(name) or (created_at > now() - interval '15 minutes' and public.client_du_dossier(((storage.foldername(name))[1])::uuid, 'membre') and not public.fichier_designe(name))))$m$, 5),
        ('M15', 'M15 — les cotisations rendues à tout accès', $m$alter policy "membres peuvent lire leurs cotisations" on public.cotisations_declarees using (public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M16', 'M16 — les repères annuels rendus à tout accès', $m$alter policy "membres peuvent lire leurs references annuelles" on public.references_annuelles using (public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M17', 'M17 — la lecture et la modification des informations rendues à tout accès', $m$alter policy "membres peuvent lire leurs informations" on public.informations_dossier using (public.client_du_dossier(dossier_id, 'membre')); alter policy "membres peuvent modifier leurs informations" on public.informations_dossier using (public.client_du_dossier(dossier_id, 'membre')) with check (public.client_du_dossier(dossier_id, 'membre'))$m$, 21),
        ('M18', 'M18 — les demandes rendues à tout accès', $m$alter policy demandes_cabinet_lecture_membre on public.demandes_cabinet using (public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M19', 'M19 — les fournisseurs du dossier rendus à tout accès', $m$alter policy tiers_categories_select on public.tiers_categories using (public.lit_le_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M20', 'M20 — les catégories du dossier rendues à tout accès', $m$alter policy categories_select on public.categories using (dossier_id is null or public.lit_le_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M21', 'M21 — la couverture du relevé rendue à « membre »', $m$FONCTION§couverture_du_releve(uuid)§public.client_du_dossier(p_dossier_id, 'dossier')§public.client_du_dossier(p_dossier_id, 'membre')$m$, 24),
        ('M22', 'M22 — les pièces jointes écartées rendues à « membre »', $m$FONCTION§pieces_jointes_ecartees_du_client(uuid)§public.client_du_dossier(p_dossier_id, 'dossier')§public.client_du_dossier(p_dossier_id, 'membre')$m$, 26),
        ('M23', 'M23 — les honoraires déposés rendus à « membre »', $m$FONCTION§honoraires_deposes_au_dossier(uuid)§public.client_du_dossier(p_dossier_id, 'dossier')§public.client_du_dossier(p_dossier_id, 'membre')$m$, 28),
        ('M24', 'M24 — la réponse à une demande rendue à « membre »', $m$FONCTION§repondre_a_la_demande(uuid,text,uuid,uuid)§public.client_du_dossier(v_demande.dossier_id, 'dossier')§public.client_du_dossier(v_demande.dossier_id, 'membre')$m$, 30),
        ('M25', 'M25 — la création des informations rendue à tout accès', $m$alter policy "membres peuvent deposer leurs informations" on public.informations_dossier with check (public.client_du_dossier(dossier_id, 'membre'))$m$, 23),
        ('M26', 'M26 — le texte lu écrit sur toute pièce du dossier', $m$alter policy piece_textes_ocr_insert on public.piece_textes_ocr with check (public.lit_le_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'membre'))$m$, 17),
        ('M27', 'M27 — la précision écrite sur toute pièce du dossier', $m$alter policy piece_commentaires_insert on public.piece_commentaires with check (auteur_id = auth.uid() and ((origine = 'cabinet') = public.admin_du_dossier(dossier_id)) and (public.lit_le_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'membre')))$m$, 19),
        ('M28', 'M28 — les postes annuels rendus à tout accès', $m$alter policy "membres peuvent lire leurs references postes" on public.references_postes_annuels using (public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M29', 'M29 — les réponses aux demandes rendues à tout accès', $m$alter policy demandes_reponses_lecture_membre on public.demandes_reponses using (public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M30', 'M30 — les relances rendues à tout accès', $m$alter policy relances_demandes_lecture_membre on public.relances_demandes using (public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M31', 'M31 — les sous-dossiers rendus à tout accès', $m$alter policy sous_dossiers_select on public.sous_dossiers using (public.lit_le_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        ('M32', 'M32 — fichier_de_ses_depots sans le déposant du document', $m$FONCTION§fichier_de_ses_depots(text)§d.deposant = auth.uid()§true$m$, 5),
        ('M33', 'M33 — la lecture des informations seule rendue à tout accès', $m$alter policy "membres peuvent lire leurs informations" on public.informations_dossier using (public.client_du_dossier(dossier_id, 'membre'))$m$, 5),
        -- L'accès au dossier de la fenêtre est DOUBLÉ : `fichier_designe` est nul hors du dossier, et `not nul` ferme la branche.
        -- Retirer la seule condition de la policy ne mord pas (essayé le 04/12/2026) ; la mutation retire les deux.
        ('M34', 'M34 — le quart d''heure du dépôt sans aucun accès au dossier (ni la condition, ni le nul de fichier_designe)', $m$alter policy pieces_storage_select on storage.objects using (bucket_id = 'pieces' and (public.lit_le_dossier(((storage.foldername(name))[1])::uuid) or public.fichier_de_ses_depots(name) or (owner_id = (select auth.uid()::text) and created_at > now() - interval '15 minutes' and coalesce(not public.fichier_designe(name), true))))$m$, 7),
        -- Le dépôt relu juge bien la lecture : sans la branche de l'auteur, la pièce qu'il vient d'écrire ne se relit plus.
        ('M35', 'M35 — la lecture des pièces sans la branche de l''auteur : le dépôt accepté ne se relit plus', $m$alter policy pieces_select on public.pieces using (public.lit_le_dossier(dossier_id))$m$, 14),
        ('M36', 'M36 — lit_le_dossier ouvert à tout accès sans les policies : la règle dépliée ne le suit pas', $m$FONCTION§lit_le_dossier(uuid)§public.client_du_dossier(p_dossier_id, 'dossier')§public.client_du_dossier(p_dossier_id, 'membre')$m$, 42),
        ('M37', 'M37 — lit_le_dossier fermé au cabinet sans les policies : de même', $m$FONCTION§lit_le_dossier(uuid)§public.admin_du_dossier(p_dossier_id) or§false or$m$, 38),
        ('M38', 'M38 — fichier_neuf_de_l_appelant sans le propriétaire : le fichier du cabinet se désigne', $m$FONCTION§fichier_neuf_de_l_appelant(text)§and o.owner_id = (select auth.uid())::text§$m$, 45),
        ('M39', 'M39 — le dépôt d''un document sans le fichier neuf (la B6c d''avant la relecture)', $m$alter policy "membres peuvent deposer des documents" on public.documents_divers with check (deposant = (select auth.uid()) and public.client_du_dossier(dossier_id, 'membre'))$m$, 46),
        ('M40', 'M40 — fichier_neuf_de_l_appelant sans le fichier d''une pièce', $m$FONCTION§fichier_neuf_de_l_appelant(text)§and not exists (select 1 from public.pieces p where p.storage_path = p_chemin)§$m$, 48),
        ('M41', 'M41 — fichier_neuf_de_l_appelant sans la version lisible d''une pièce', $m$FONCTION§fichier_neuf_de_l_appelant(text)§and not exists (select 1 from public.pieces p where p.lisible_path = p_chemin)§$m$, 49),
        ('M42', 'M42 — fichier_neuf_de_l_appelant sans le fichier d''un document', $m$FONCTION§fichier_neuf_de_l_appelant(text)§and not exists (select 1 from public.documents_divers d where d.storage_path = p_chemin)§$m$, 50),
        ('M43', 'M43 — le fichier neuf exigé du seul accès sans « Dossier »', $m$alter policy pieces_insert on public.pieces with check (public.admin_du_dossier(dossier_id) or (public.client_du_dossier(dossier_id, 'membre') and source = 'upload' and statut = 'a_valider' and categorie_id is null and superpdp_invoice_id is null and lisible_path is null and uploaded_by = (select auth.uid()) and (public.client_du_dossier(dossier_id, 'dossier') or public.fichier_neuf_de_l_appelant(storage_path))))$m$, 51),
        ('M44', 'M44 — le dépôt d''une pièce sans le fichier neuf (la B6c d''avant la relecture)', $m$alter policy pieces_insert on public.pieces with check (public.admin_du_dossier(dossier_id) or (public.client_du_dossier(dossier_id, 'membre') and source = 'upload' and statut = 'a_valider' and categorie_id is null and superpdp_invoice_id is null and lisible_path is null and uploaded_by = (select auth.uid())))$m$, 45)
      )
      select null::text as m, null::text as libelle, null::text as ddl, t.* from etapes t
      union all
      select mu.m, mu.libelle, mu.ddl, t.* from mutations mu join etapes t on t.rang = mu.rang
      order by 1 nulls first, rang
    loop
      v_code := 'OK'; v_msg := null; v_obs := null;
      begin
        -- Une mutation : l'instruction, ou le remplacement d'un fragment dans le corps d'une fonction
        -- (`FONCTION§signature§fragment§remplacement`) ; un fragment introuvable ne s'applique pas, et la mutation le dit.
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
        -- Le profil du compte client d'essai, posé par le propriétaire (le chemin de create-client-access, ou de l'équipe).
        perform set_config('request.jwt.claims', '', true);
        if e.profil in ('dirigeant', 'salarie', 'salarie_cases') then
          insert into memberships (id, user_id, dossier_id, role, email)
            values (acces_t::uuid, client::uuid, dt::uuid, 'client', 'essai-b6c-t@example.test');
          update memberships set droit_dossier = (e.profil = 'dirigeant'),
                                 droit_frais = (e.profil = 'salarie_cases'), droit_documents = (e.profil = 'salarie_cases')
           where id = acces_t::uuid;
        elsif e.profil = 'ailleurs' then
          insert into memberships (id, user_id, dossier_id, role, email)
            values (acces_u::uuid, client::uuid, du::uuid, 'client', 'essai-b6c-u@example.test');
          update memberships set droit_dossier = true where id = acces_u::uuid;
        elsif e.profil in ('membre', 'membre_ailleurs') then
          insert into cabinet_admins (user_id, cabinet_id, role) values (client::uuid, cabinet, 'comptable');
          insert into dossier_assignations (dossier_id, user_id)
            values (case e.profil when 'membre' then dt::uuid else du::uuid end, client::uuid);
        end if;
        v_pose := e.pose;
        v_req := replace(replace(e.requete, '{LU}', lu), '{POLICIES}', policies_de_b6c::text);
        for k in select g.key, g.value from jsonb_each_text(valeurs) g loop
          v_pose := replace(v_pose, k.key, k.value); v_req := replace(v_req, k.key, k.value);
        end loop;
        if v_pose is not null then
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
          execute v_pose;
          reset role;
          perform set_config('request.jwt.claims', '', true);
        end if;
        begin
          if e.profil = 'anon' then
            execute 'set local role anon';
            perform set_config('request.jwt.claims', '{"role":"anon"}', true);
          elsif e.profil <> 'postgres' then
            execute 'set local role authenticated';
            perform set_config('request.jwt.claims',
              json_build_object('sub', case e.profil when 'chef' then chef when 'inconnu' then inconnu else client end, 'role', 'authenticated')::text, true);
          end if;
          execute v_req into v_obs;
          reset role;
          v_msg := coalesce(v_obs, '');
        exception when others then
          reset role;
          v_code := sqlstate;
          v_msg := sqlerrm;
        end;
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
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    reset role;
    perform set_config('request.jwt.claims', '', true);
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs accès, leurs lignes et leurs fichiers, ni le compte d''essai dans l''équipe',
    'ok', not exists (select 1 from dossiers where id in (dt::uuid, du::uuid))
      and not exists (select 1 from memberships where id in (acces_t::uuid, acces_u::uuid))
      and not exists (select 1 from pieces where dossier_id in (dt::uuid, du::uuid))
      and not exists (select 1 from storage.objects where bucket_id = 'pieces' and split_part(name, '/', 1) in (dt, du))
      and not exists (select 1 from cabinet_admins where user_id::text = client)
      and not exists (select 1 from trace_des_droits where dossier_id in (dt::uuid, du::uuid)),
    'observe', 'relu');
  perform set_config('essai.lectures_du_client_resserrees', (verdicts || mutations)::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.lectures_du_client_resserrees')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
