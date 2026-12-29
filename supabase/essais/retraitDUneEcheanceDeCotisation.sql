-- LE RETRAIT D'UNE ÉCHÉANCE DE COTISATION, SUR CE QUE L'ÉCRAN A LU — L'ÉCHÉANCE ET LE MOUVEMENT QUI LA PAIE (COURSES3-Q2 (A) et
-- COURSES3-Q3 (A) ; la préparée n° 215 `retrait_d_une_echeance_de_cotisation`,
-- supabase/schema/20261228215000_retrait_d_une_echeance_de_cotisation.sql, en production depuis le 29/12/2026, 352 ; son retour : supabase/preparees/retour/).
-- À rejouer après toute migration qui touche `cotisations_declarees`, `lignes_bancaires`, leurs gardes, le gel de la validation, le
-- relevé d'une échéance ou la fonction. SANS LA MIGRATION (la fonction absente, sous sa forme qui prend le mouvement lu), il se dit EN
-- ATTENTE. La course à deux sessions se joue à part (retraitDUneEcheanceADeuxSessions.sql).
--
-- Ce qui se prouve ici, et ne se relit pas — chaque refus attendu est écrit aux mots que l'écran redit (`refusDuRetraitDit`,
-- src/lib/retraitDUneEcheanceEnBase.ts) : src/lib/retraitDUneEcheanceEnBase.test.ts confronte les deux à ce fichier.
--   1. LE RETRAIT, telle que l'échéance a été lue et payée par le mouvement lu (ou par aucun) : elle seule part ; rapprochée, son
--      mouvement est remis à traiter et son écriture retirée, comme hier ; payée depuis le compte personnel, elle part de même ;
--   2. LES VERSIONS LUES : une échéance changée depuis la lecture (un montant, un paiement personnel), partie, ou d'un autre dossier
--      que celui nommé, ne se retire pas (40001), rien n'est écrit ; une version lue sans toutes ses colonnes se refuse (22023) ;
--   3. LES REFUS D'HIER, sous leurs mots (23514) : l'échéance figée par un exercice validé (le gel, à sa date) ; l'écriture validée
--      du mouvement qui la paie ;
--   3 bis. LE MOUVEMENT LU (23514), rien n'est écrit : rapprochée depuis la lecture, ou d'un autre mouvement que le lu, elle se refuse
--      sous le sens et la date du mouvement qui la paie (un prélèvement, un remboursement) ; plus rapprochée du mouvement lu, sous les
--      siens ; un mouvement lu inconnu, ou d'un autre dossier, sans être nommé. Le paiement personnel retiré depuis la lecture se juge
--      par la version lue (40001) ;
--   4. LES ACCÈS : le client (même sous « Dossier ») et un inconnu se refusent avant toute lecture (42501) ;
--   5. LE CATALOGUE : la fonction en invoker, son chemin, ses droits (ni `public` ni `anon`), son commentaire, et sa première forme
--      (sans le mouvement lu) absente ; la fonction qu'elle double, `supprimer_echeance_cotisation`, en place et inchangée.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `c215e000-0000-4000-8000`), leurs comptes principaux, l'accès du client
-- d'essai sous la case « Dossier » sur le premier. Chaque étape se joue dans sa sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) :
-- ce que le propriétaire pose (les échéances, un mouvement et son écriture, un exercice validé, un paiement personnel par la voie de
-- l'application), puis le geste du profil et la lecture du dossier ; le jeu s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien
-- n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL à la transaction (`essai.retrait_d_une_echeance`) : le fichier se
-- joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune instruction de retrait, et ne rend rien qui dépende d'une
-- ligne hors de ses dossiers. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`).
--
-- LES MUTATIONS (rejouées à la main sur une copie de réplique, la migration appliquée, chacune dans sa transaction annulée, le
-- 28/12/2026 puis le 29/12/2026 sur sa forme qui prend le mouvement lu : chacune met au moins une étape en faute) : la comparaison
-- des versions lues retirée (3, 4, 19) ; le dossier nommé retiré du verrou de l'échéance (6) ; le contrôle des colonnes de la version
-- lue retiré (7) ; le refus de l'écriture validée retiré (9) ; le contrôle de l'accès retiré (11, 12 : la RLS ne rend pas la ligne,
-- et le refus se dit « retirée ») ; le jugement du mouvement qui la paie retiré (13 à 18) ; le dossier nommé retiré du verrou du
-- mouvement lu (17 : le mouvement de l'autre dossier se nommait) ; le sens du mouvement toujours dit « prélèvement » (18). Les verrous
-- eux-mêmes, et leur ordre, ne se voient qu'à deux sessions.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  inconnu constant text := 'c215e000-0000-4000-8000-0000000000ff';
  da constant text := 'c215e000-0000-4000-8000-0000000000d1';
  db constant text := 'c215e000-0000-4000-8000-0000000000d2';
  acces constant text := 'c215e000-0000-4000-8000-0000000000a1';
  compte constant text := 'c215e000-0000-4000-8000-0000000000b1';
  compte_b constant text := 'c215e000-0000-4000-8000-0000000000b2';
  mouvement constant text := 'c215e000-0000-4000-8000-0000000000c1';
  mouvement_2 constant text := 'c215e000-0000-4000-8000-0000000000c2';
  mouvement_b constant text := 'c215e000-0000-4000-8000-0000000000c9';
  -- Un identifiant qu'aucun mouvement ne porte.
  mouvement_inconnu constant text := 'c215e000-0000-4000-8000-0000000000cf';
  -- Deux échéances du premier dossier, une qu'aucune ligne ne porte, une du second dossier.
  e1 constant text := 'c215e000-0000-4000-8000-0000000000e1';
  e2 constant text := 'c215e000-0000-4000-8000-0000000000e2';
  e3 constant text := 'c215e000-0000-4000-8000-0000000000e3';
  eb constant text := 'c215e000-0000-4000-8000-0000000000e9';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean :=
    to_regprocedure('public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid)') is not null;
  e record; v_code text; v_obs text; v_etat text;
  verdicts jsonb := '[]'::jsonb;
  echeance constant text := $q$insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse,
    montant_csg_crds, previsionnel, organisme, annee_payee, nature, part_regularisation, montant_autres_impots) values $q$;
  -- La version lue d'une échéance, telle que l'écran l'envoie : ses onze colonnes (la ligne, sans son identifiant, son dossier ni
  -- sa date de création), lue au moment du geste.
  lue constant text := $q$(select to_jsonb(c) - 'id' - 'dossier_id' - 'created_at' from cotisations_declarees c where c.id = '{X}')$q$;
  -- Le mouvement lu, tel que l'écran l'envoie : celui qui paie l'échéance, lu au moment du geste (nul quand aucun).
  mouvement_lu constant text := $q$(select l.id from lignes_bancaires l where l.cotisation_id = '{X}')$q$;
  -- Le geste : retirer {I} du dossier {DA}, sur sa version lue {L} et son mouvement lu {M}.
  retirer constant text := $q$select retirer_echeance_de_cotisation('{DA}', '{I}', {L}, {M})::text$q$;
  -- Ce que l'étape lit après le geste : les échéances du premier dossier (les deux derniers caractères de leur identifiant, leur
  -- date, leur appelé, « perso » si elles sont payées depuis le compte personnel), ses mouvements (leur date, leur statut, l'échéance
  -- qu'ils paient), le nombre de ses écritures, et le nombre des échéances du second dossier.
  etat constant text := $q$select (select coalesce(string_agg(right(c.id::text, 2) || '=' || to_char(c.echeance, 'DD/MM') || ' ' || c.montant_appele::text
        || case when c.paiement_personnel_le is not null then ' perso' else '' end, ', ' order by c.id), 'aucune')
      from cotisations_declarees c where c.dossier_id = '{DA}')
    || ' ; mouvements ' || (select coalesce(string_agg(to_char(l.date, 'DD/MM') || ' ' || l.statut || ' ' || coalesce(right(l.cotisation_id::text, 2), '-'),
        ', ' order by l.id), 'aucun') from lignes_bancaires l where l.dossier_id = '{DA}')
    || ' ; écritures ' || (select count(*) from ecritures_brouillon b where b.dossier_id = '{DA}')
    || ' ; autre dossier ' || (select count(*) from cotisations_declarees c where c.dossier_id = '{DB}')$q$;
  -- Deux échéances : 100 € le 05/03/2026, 50 € le 06/03/2026.
  deux constant text := $q$ ('{E1}', '{DA}', '2026-03-05', 100, null, null, false, null, null, null, null, null),
    ('{E2}', '{DA}', '2026-03-06', 50, null, null, false, null, null, null, null, null);$q$;
  -- Sa version lue avant un changement.
  lue_e1 constant text := '{"echeance":"2026-03-05","montant_appele":100,"montant_verse":null,"montant_csg_crds":null,"previsionnel":false,"paiement_personnel_le":null,"organisme":null,"annee_payee":null,"nature":null,"part_regularisation":null,"montant_autres_impots":null}';
  -- Le prélèvement du 08/03/2026 qui paie la première, et son écriture au brouillon.
  preleve constant text := $q$ insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, cotisation_id)
      values ('{L1}', '{DA}', '{CPT}', '2026-03-08', 'ESSAI COURSES3Q2', -100, 'rapprochee', '{E1}');
    insert into ecritures_brouillon (dossier_id, ligne_bancaire_id, date, compte, libelle, montant, sens, statut)
      values ('{DA}', '{L1}', '2026-03-08', '646000', 'Cotisation', 100, 'debit', 'proposee'),
             ('{DA}', '{L1}', '2026-03-08', '512000', 'Cotisation', 100, 'credit', 'proposee');$q$;
  -- Le même prélèvement, à traiter : rien ne le rapproche.
  preleve_libre constant text := $q$ insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut)
      values ('{L1}', '{DA}', '{CPT}', '2026-03-08', 'ESSAI COURSES3Q2', -100, 'non_rapprochee');$q$;
  -- Un second prélèvement, du 09/03/2026, qui paie la première, et son écriture.
  preleve_2 constant text := $q$ insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, cotisation_id)
      values ('{L2}', '{DA}', '{CPT}', '2026-03-09', 'ESSAI COURSES3Q2', -100, 'rapprochee', '{E1}');
    insert into ecritures_brouillon (dossier_id, ligne_bancaire_id, date, compte, libelle, montant, sens, statut)
      values ('{DA}', '{L2}', '2026-03-09', '646000', 'Cotisation', 100, 'debit', 'proposee'),
             ('{DA}', '{L2}', '2026-03-09', '512000', 'Cotisation', 100, 'credit', 'proposee');$q$;
  -- Son écriture validée, comme `valider_exercice` la valide (le réglage de son dossier, les champs que son FEC lit).
  ecriture_validee constant text := $q$ select set_config('jd.validation_exercice', '{DA}', true);
    update ecritures_brouillon set statut = 'validee', valide_le = now(), journal_code = 'BQ', numero_ecriture = 1,
        piece_ref = 'essai', piece_date = date, compte_lib = 'essai'
     where ligne_bancaire_id = '{L1}';
    select set_config('jd.validation_exercice', '', true);$q$;
  -- Le paiement de la première depuis le compte personnel, le 10/03/2026, par la voie de l'application.
  perso constant text := $q$ select set_config('jd.paiement_personnel', '{E1}', true);
    update cotisations_declarees set paiement_personnel_le = '2026-03-10' where id = '{E1}';
    select set_config('jd.paiement_personnel', '', true);$q$;
  -- Ce paiement retiré, par la même voie.
  perso_retire constant text := $q$ select set_config('jd.paiement_personnel', '{E1}', true);
    update cotisations_declarees set paiement_personnel_le = null where id = '{E1}';
    select set_config('jd.paiement_personnel', '', true);$q$;
  -- L'exercice 2025 validé (le gel : la frontière au 31/12/2025).
  valide_2025 constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte, declaration) values ('{DA}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0,
    repeat('0', 64), '{}'::jsonb);$q$;
  -- Ce qui reste quand rien n'est retiré du jeu des deux échéances.
  intact constant text := 'e1=05/03 100, e2=06/03 50 ; mouvements aucun ; écritures 0 ; autre dossier 0';
begin
  if not appliquee then
    perform set_config('essai.retrait_d_une_echeance', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration retrait_d_une_echeance_de_cotisation (préparée n° 215)', 'ok', true,
      'observe', 'absente : l''essai se joue dès que la migration y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values
      (da::uuid, 'ESSAI COURSES3Q2 DA', cabinet, 'tresorerie', 'franchise'),
      (db::uuid, 'ESSAI COURSES3Q2 DB', cabinet, 'tresorerie', 'franchise');
    insert into comptes_bancaires (id, dossier_id, libelle, principal) values
      (compte::uuid, da::uuid, 'Compte principal', true), (compte_b::uuid, db::uuid, 'Compte principal', true);
    insert into memberships (id, user_id, dossier_id, role, email) values
      (acces::uuid, client::uuid, da::uuid, 'client', 'essai-courses3q2@example.test');

    -- {rang, étape, profil, ce que le propriétaire pose, l'échéance visée, sa version lue (vide : lue au geste), son mouvement lu
    -- (vide : lu au geste ; « null » : aucun ; sinon le mouvement nommé), code attendu, message ou rendu attendu, état attendu du
    -- dossier après le geste}.
    for e in select * from (values
      (1, '1. l''échéance telle qu''elle a été lue : elle seule part (1)', 'chef',
        echeance || deux, e1, '', '', 'OK', '1', 'e2=06/03 50 ; mouvements aucun ; écritures 0 ; autre dossier 0'),
      (2, '2. rapprochée d''un prélèvement, telle que lue et payée par le mouvement lu : retirée, le mouvement remis à traiter et son écriture retirée, comme hier', 'chef',
        echeance || deux || preleve, e1, '', '', 'OK', '1', 'e2=06/03 50 ; mouvements 08/03 non_rapprochee - ; écritures 0 ; autre dossier 0'),
      (3, '3. portée à 150 € depuis la lecture : rien n''est retiré (40001)', 'chef',
        echeance || deux || $v$ update cotisations_declarees set montant_appele = 150 where id = '{E1}';$v$, e1, lue_e1, '',
        '40001', 'L''échéance du 05/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.',
        'e1=05/03 150, e2=06/03 50 ; mouvements aucun ; écritures 0 ; autre dossier 0'),
      (4, '4. payée depuis le compte personnel depuis la lecture : rien n''est retiré (40001)', 'chef',
        echeance || deux || perso, e1, lue_e1, '',
        '40001', 'L''échéance du 05/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.',
        'e1=05/03 100 perso, e2=06/03 50 ; mouvements aucun ; écritures 0 ; autre dossier 0'),
      (5, '5. partie depuis la lecture : rien n''est retiré (40001)', 'chef',
        echeance || deux, e3, replace(lue_e1, '2026-03-05', '2026-03-07'), 'null',
        '40001', 'L''échéance du 07/03/2026 a été retirée depuis la lecture de la liste : relisez la liste.', intact),
      (6, '6. une échéance d''un autre dossier du cabinet, sous le dossier nommé : introuvable, rien n''est retiré (40001)', 'chef',
        echeance || deux || echeance || $v$ ('{EB}', '{DB}', '2026-03-09', 80, null, null, false, null, null, null, null, null);$v$, eb, '', '',
        '40001', 'L''échéance du 09/03/2026 a été retirée depuis la lecture de la liste : relisez la liste.',
        'e1=05/03 100, e2=06/03 50 ; mouvements aucun ; écritures 0 ; autre dossier 1'),
      (7, '7. une version lue sans toutes ses colonnes (22023) : une colonne absente n''est jamais lue comme nulle', 'chef',
        echeance || deux, e1, replace(lue, '{X}', '{E1}') || $v$ - 'nature'$v$, '',
        '22023', 'Le retrait ne porte pas l''échéance telle que l''écran l''a lue : rechargez la page.', intact),
      (8, '8. figée par l''exercice 2025 validé : le gel refuse, à sa date et sous ses mots (23514)', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2025-12-05', 100, null, null, false, null, null, null, null, null),
          ('{E2}', '{DA}', '2026-03-06', 50, null, null, false, null, null, null, null, null);$v$ || valide_2025, e1, '', '',
        '23514', 'L''exercice 2025 est validé : cette échéance ne se supprime plus.',
        'e1=05/12 100, e2=06/03 50 ; mouvements aucun ; écritures 0 ; autre dossier 0'),
      (9, '9. l''écriture du mouvement qui la paie est validée : refusé, sous les mots d''hier (23514)', 'chef',
        echeance || deux || preleve || ecriture_validee, e1, '', '',
        '23514', 'L''écriture du mouvement qui paie cette échéance est validée : l''échéance ne se supprime plus.',
        'e1=05/03 100, e2=06/03 50 ; mouvements 08/03 rapprochee e1 ; écritures 2 ; autre dossier 0'),
      (10, '10. payée depuis le compte personnel, telle que lue : retirée (1)', 'chef',
        echeance || deux || perso, e1, '', '', 'OK', '1', 'e2=06/03 50 ; mouvements aucun ; écritures 0 ; autre dossier 0'),
      (11, '11. le client, sous la case « Dossier » qui lui fait lire l''échéance, se refuse avant toute lecture (42501)', 'client',
        echeance || deux || $v$ select set_config('request.jwt.claims', '{CLAIMS}', true); set local role authenticated;
          select changer_droits_acces('{ACC}', null, null, null, null, null, null, null, true); reset role;
          select set_config('request.jwt.claims', '', true);$v$,
        e1, '', '', '42501', 'Accès refusé à ce dossier.', intact),
      (12, '12. un inconnu se refuse (42501)', 'inconnu',
        echeance || deux, e1, '', '', '42501', 'Accès refusé à ce dossier.', intact),
      (13, '13. rapprochée depuis la lecture, qui n''a lu aucun mouvement : rien n''est retiré, le prélèvement nommé par sa date (23514)', 'chef',
        echeance || deux || preleve, e1, '', 'null',
        '23514', 'L''échéance du 05/03/2026 est rapprochée du prélèvement du 08/03/2026, que la liste n''a pas lu : relisez-la, puis recommencez.',
        'e1=05/03 100, e2=06/03 50 ; mouvements 08/03 rapprochee e1 ; écritures 2 ; autre dossier 0'),
      (14, '14. plus rapprochée du mouvement lu, remis à traiter depuis la lecture : rien n''est retiré (23514)', 'chef',
        echeance || deux || preleve_libre, e1, '', '{L1}',
        '23514', 'L''échéance du 05/03/2026 n''est plus rapprochée du prélèvement du 08/03/2026 que la liste a lu : relisez-la, puis recommencez.',
        'e1=05/03 100, e2=06/03 50 ; mouvements 08/03 non_rapprochee - ; écritures 0 ; autre dossier 0'),
      (15, '15. rapprochée d''un autre mouvement que le lu : rien n''est retiré, le mouvement qui la paie nommé (23514)', 'chef',
        echeance || deux || preleve_libre || preleve_2, e1, '', '{L1}',
        '23514', 'L''échéance du 05/03/2026 est rapprochée du prélèvement du 09/03/2026, que la liste n''a pas lu : relisez-la, puis recommencez.',
        'e1=05/03 100, e2=06/03 50 ; mouvements 08/03 non_rapprochee -, 09/03 rapprochee e1 ; écritures 2 ; autre dossier 0'),
      (16, '16. un mouvement lu qu''aucune ligne ne porte : rien n''est retiré, sans nommer de mouvement (23514)', 'chef',
        echeance || deux, e1, '', '{LI}',
        '23514', 'L''échéance du 05/03/2026 n''est plus rapprochée du mouvement que la liste a lu : relisez-la, puis recommencez.', intact),
      (17, '17. un mouvement lu d''un autre dossier du cabinet : ni verrouillé ni nommé, rien n''est retiré (23514)', 'chef',
        echeance || deux || $v$ insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut)
          values ('{LB}', '{DB}', '{CPTB}', '2026-03-11', 'ESSAI COURSES3Q2', -100, 'non_rapprochee');$v$, e1, '', '{LB}',
        '23514', 'L''échéance du 05/03/2026 n''est plus rapprochée du mouvement que la liste a lu : relisez-la, puis recommencez.', intact),
      (18, '18. une échéance négative rapprochée d''un remboursement depuis la lecture : le remboursement nommé (23514)', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2026-03-05', -40, null, null, false, null, null, null, null, null),
          ('{E2}', '{DA}', '2026-03-06', 50, null, null, false, null, null, null, null, null);
          insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, cotisation_id)
          values ('{L1}', '{DA}', '{CPT}', '2026-03-12', 'ESSAI COURSES3Q2', 40, 'rapprochee', '{E1}');$v$, e1, '', 'null',
        '23514', 'L''échéance du 05/03/2026 est rapprochée du remboursement du 12/03/2026, que la liste n''a pas lu : relisez-la, puis recommencez.',
        'e1=05/03 -40, e2=06/03 50 ; mouvements 12/03 rapprochee e1 ; écritures 0 ; autre dossier 0'),
      (19, '19. son paiement depuis le compte personnel retiré depuis la lecture : rien n''est retiré (40001)', 'chef',
        echeance || deux || perso || perso_retire, e1, replace(lue_e1, '"paiement_personnel_le":null', '"paiement_personnel_le":"2026-03-10"'), '',
        '40001', 'L''échéance du 05/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.', intact)
    ) as t(rang, etape, profil, pose, cible, version, mvt, attendu, rend, etat_attendu)
    loop
      v_code := 'OK'; v_obs := null; v_etat := null;
      begin
        -- {CLAIMS} : la session du chef, sous laquelle la pose du client coche « Dossier ».
        execute replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(e.pose,
          '{DA}', da), '{DB}', db), '{E1}', e1), '{E2}', e2), '{EB}', eb), '{L1}', mouvement), '{L2}', mouvement_2), '{LB}', mouvement_b),
          '{CPTB}', compte_b), '{CPT}', compte), '{CHEF}', chef), '{ACC}', acces),
          '{CLAIMS}', json_build_object('sub', chef, 'role', 'authenticated')::text);
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', json_build_object('sub',
          case e.profil when 'client' then client when 'inconnu' then inconnu else chef end, 'role', 'authenticated')::text, true);
        begin
          execute replace(replace(replace(replace(retirer, '{L}',
              case when e.version = '' then replace(lue, '{X}', e.cible)
                   when e.version like '(select%' then replace(e.version, '{E1}', e1)
                   else quote_literal(e.version) || '::jsonb' end),
            '{M}', case e.mvt when '' then replace(mouvement_lu, '{X}', e.cible) when 'null' then 'null::uuid'
                     else quote_literal(replace(replace(replace(replace(e.mvt, '{L1}', mouvement), '{L2}', mouvement_2), '{LB}', mouvement_b),
                       '{LI}', mouvement_inconnu)) || '::uuid' end),
            '{DA}', da), '{I}', e.cible)
            into v_obs;
        exception when others then
          v_code := sqlstate; v_obs := sqlerrm;
        end;
        reset role;
        perform set_config('request.jwt.claims', '', true);
        execute replace(replace(etat, '{DA}', da), '{DB}', db) into v_etat;
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        reset role;
        perform set_config('request.jwt.claims', '', true);
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_code := 'PREPARATION ' || sqlstate; v_obs := sqlerrm;
        end if;
      end;
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape,
        'ok', v_code = e.attendu and coalesce(v_obs, '') = e.rend and v_etat is not distinct from e.etat_attendu,
        'observe', v_code || ' ' || coalesce(v_obs, '') || ' ; état ' || coalesce(v_etat, '(non lu)'));
    end loop;

    -- ══ 20. Le catalogue ══
    verdicts := verdicts || jsonb_build_object('rang', 20,
      'etape', '20. la fonction en invoker, sous son chemin, appelable par authenticated seul, et son commentaire ; sa première forme absente ; supprimer_echeance_cotisation en place, inchangée',
      'ok', (select not p.prosecdef and p.proconfig = array['search_path=public']
                    and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
                    and not exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
                    and obj_description(p.oid, 'pg_proc') like 'COURSES3-Q2 (A) et COURSES3-Q3 (A)%'
               from pg_proc p where p.oid = 'public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid)'::regprocedure)
        and to_regprocedure('public.retirer_echeance_de_cotisation(uuid, uuid, jsonb)') is null
        and (select md5(replace(p.prosrc, chr(13), '')) = '36b6ae1d6d97a3d454f5532f626f99aa'
                    and has_function_privilege('authenticated', p.oid, 'execute')
               from pg_proc p where p.oid = to_regprocedure('public.supprimer_echeance_cotisation(uuid)')),
      'observe', 'relu');
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs comptes, ni l''accès, ni les échéances',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, db::uuid))
      and not exists (select 1 from memberships where id = acces::uuid)
      and not exists (select 1 from comptes_bancaires where dossier_id in (da::uuid, db::uuid))
      and not exists (select 1 from cotisations_declarees where dossier_id in (da::uuid, db::uuid)),
    'observe', 'relu');
  perform set_config('essai.retrait_d_une_echeance', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.retrait_d_une_echeance')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
