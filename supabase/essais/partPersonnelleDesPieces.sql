-- LA PART PERSONNELLE D'UNE PIÈCE DE DÉPENSE, EN BASE (conception 64 ; la migration préparée `part_personnelle_des_pieces`,
-- supabase/schema/…_part_personnelle_des_pieces.sql, préparée sous supabase/preparees/ le 04/12/2026). Le récit : HISTORIQUE.md, « 04/12/2026 — PARTND : LA PART
-- NON DÉDUCTIBLE D'UNE PIÈCE ». À rejouer après toute migration qui touche les colonnes de la part, sa contrainte, sa garde, ses
-- trois fonctions, `garder_piece_validee`, `admin_du_dossier` ou la RLS de `pieces`. SANS LA MIGRATION (la colonne
-- `part_personnelle_raison` absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : les neuf colonnes, la contrainte, la garde security invoker sur l'insertion et la mise à jour, les trois
--      fonctions security invoker, au cabinet (authenticated) et jamais à anon, la garde à aucun rôle de session ;
--   2. LE CALCUL, confronté au module (src/lib/partNonDeductible.test.ts, les mêmes cas) : les deux exemples du BOFiP
--      (BOI-BNC-BASE-40-60-60, § 170 : 25 € en 2026, 15,90 € déductibles ; en 2025, 15,65 €), un repas sous la valeur du domicile,
--      une note de vingt repas, 173/441 d'un loyer (BOI-BNC-BASE-40-10, § 240), 70 % d'un avoir, le demi-centime laissé à la part
--      personnelle — chacun posé par la fonction et relu, la contrainte jugeant la même ligne ;
--   3. LES REFUS, à leurs mots : un appelant qui ne suit pas le dossier, une part qui n'est pas celle de la base, l'année d'un repas
--      qui n'est pas celle de la pièce, une vente, une fraction hors de ]0, 1[, un nombre de repas nul, un avoir de repas, une pièce
--      au registre des immobilisations, une part écrite hors des fonctions (mise à jour — sa raison, son auteur ou l'instant de
--      sa pose —, insertion), le montant, le type ou la date d'un repas changés sous la part, un retrait sans part ;
--   4. LE FIGEMENT : une écriture validée cite la pièce — la part ne se pose ni ne se retire plus, et la garde du figement refuse
--      même le propriétaire hors de la RLS ;
--   5. LA RESTAURATION : le super-administrateur réinsère une pièce avec sa part, et la contrainte refuse une part incohérente ;
--      un chef du cabinet qui ne l'est pas (le compte du client d'essai, rattaché au cabinet le temps de l'étape : le chef d'essai
--      est aussi le super-administrateur) ne fait pas naître une pièce avec sa part, et la dépose sans elle.
--
-- Un dossier jetable du cabinet du dossier `test` (préfixe `c0e64000-0000-4000-8000`), huit pièces. Chaque étape se joue dans sa
-- sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les verdicts voyagent dans un
-- réglage LOCAL à la transaction (`essai.part_personnelle_des_pieces`) : le fichier se joue d'un seul appel, ne crée ni table ni
-- fonction, ne contient aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors de son dossier. Hors de
-- l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  da constant text := 'c0e64000-0000-4000-8000-0000000000d1';
  pfx constant text := 'c0e64000-0000-4000-8000-00000000010';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := exists (select 1 from pg_attribute a where a.attrelid = 'public.pieces'::regclass
                                          and a.attname = 'part_personnelle_raison' and not a.attisdropped);
  -- La part d'un repas posée par le propriétaire avant le geste, sous le réglage des fonctions : 25 € en 2026, 9,10 € personnels.
  pose_repas_p1 constant text := $q$select set_config('jd.part_personnelle', '{P1}', true);
    update pieces set part_personnelle_raison = 'repas', part_personnelle_centimes = 910, repas_nombre = 1,
      repas_valeur_domicile_centimes = 550, repas_limite_centimes = 2140, part_personnelle_posee_par = '{CHEF}',
      part_personnelle_posee_le = now() where id = '{P1}';
    select set_config('jd.part_personnelle', '', true);$q$;
  pose_mixte_p3 constant text := $q$select set_config('jd.part_personnelle', '{P3}', true);
    update pieces set part_personnelle_raison = 'usage_mixte', part_personnelle_centimes = 60771, usage_pro_numerateur = 173,
      usage_pro_denominateur = 441, part_personnelle_posee_par = '{CHEF}', part_personnelle_posee_le = now() where id = '{P3}';
    select set_config('jd.part_personnelle', '', true);$q$;
  -- Une écriture de la pièce P1, validée comme `valider_exercice` la valide (le réglage de son dossier, les champs du FEC).
  valide_p1 constant text := $q$insert into ecritures_brouillon (dossier_id, piece_id, date, libelle, statut, compte, sens, montant)
      values ('{DA}', '{P1}', '2026-01-15', 'essai', 'proposee', '625700', 'debit', 15.90);
    select set_config('jd.validation_exercice', '{DA}', true);
    update ecritures_brouillon set statut = 'validee', valide_le = now(), journal_code = 'AC', numero_ecriture = 1,
      piece_ref = 'essai', piece_date = date, compte_lib = 'essai' where piece_id = '{P1}';
    select set_config('jd.validation_exercice', '', true);$q$;
  rattacher_le_second constant text := $q$insert into cabinet_admins (user_id, cabinet_id, role)
      values ('{CLIENT}', '{CABINET}', 'comptable_en_chef');$q$;
  relu_part constant text := $q$(select coalesce(part_personnelle_raison, '-') || ' ' || coalesce(part_personnelle_centimes::text, '-')
      || ' ' || coalesce(repas_nombre::text, '-') || ' ' || coalesce(repas_valeur_domicile_centimes::text, '-') || ' '
      || coalesce(repas_limite_centimes::text, '-') || ' ' || coalesce(usage_pro_numerateur::text, '-') || '/'
      || coalesce(usage_pro_denominateur::text, '-') || ' ' || coalesce((part_personnelle_posee_par::text = '{CHEF}')::text, '-')
      || ' ' || (part_personnelle_posee_le is not null)::text from pieces where id = '{PIECE}')$q$;
  inserer_avec_part constant text := $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, date_piece,
      montant_ttc, part_personnelle_raison, part_personnelle_centimes, repas_nombre, repas_valeur_domicile_centimes,
      repas_limite_centimes, part_personnelle_posee_par, part_personnelle_posee_le)
      values ('{P9}', '{DA}', '{DA}/partnd-9.pdf', 'p9.pdf', 'achat', 'a_valider', '2026-05-05', 25, 'repas', {PART}, 1, 550, 2140,
              '{CHEF}', now());$q$;
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.part_personnelle_des_pieces', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration part_personnelle_des_pieces (conception 64)', 'ok', true,
      'observe', 'absente : une pièce entre entière ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI PART PERSONNELLE DA', cabinet, 'tresorerie', '455000');
    insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, date_piece, montant_ttc) values
      ((pfx || '1')::uuid, da::uuid, da || '/partnd-1.pdf', 'p1.pdf', 'achat', 'validee', '2026-01-15', 25.00),
      ((pfx || '2')::uuid, da::uuid, da || '/partnd-2.pdf', 'p2.pdf', 'achat', 'validee', '2025-01-15', 25.00),
      ((pfx || '3')::uuid, da::uuid, da || '/partnd-3.pdf', 'p3.pdf', 'achat', 'a_valider', '2026-03-01', 1000.00),
      ((pfx || '4')::uuid, da::uuid, da || '/partnd-4.pdf', 'p4.pdf', 'achat', 'validee', '2026-04-01', -45.99),
      ((pfx || '5')::uuid, da::uuid, da || '/partnd-5.pdf', 'p5.pdf', 'achat', 'validee', '2026-04-02', 1.00),
      ((pfx || '6')::uuid, da::uuid, da || '/partnd-6.pdf', 'p6.pdf', 'note_frais', 'validee', '2026-02-02', 5.00),
      ((pfx || '7')::uuid, da::uuid, da || '/partnd-7.pdf', 'p7.pdf', 'achat', 'validee', '2026-02-28', 300.00),
      ((pfx || '8')::uuid, da::uuid, da || '/partnd-8.pdf', 'p8.pdf', 'vente', 'validee', '2026-02-01', 50.00);

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef`, `client` ou `super` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}.
    for e in select * from (values
      (1, '1. le catalogue : neuf colonnes, la contrainte, la garde security invoker (insertion, mise à jour), trois fonctions au cabinet et jamais à anon, la garde à aucun rôle de session',
        null, 'proprio', null,
        $q$(select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text, ', ' order by a.attnum)
             from pg_attribute a where a.attrelid = 'public.pieces'::regclass and not a.attisdropped
              and (a.attname like 'part_personnelle%' or a.attname like 'repas_%' or a.attname like 'usage_pro_%'))
           || ' | ' || (select count(*)::text from pg_constraint c where c.conrelid = 'public.pieces'::regclass and c.conname = 'pieces_part_personnelle' and c.contype = 'c')
           || ' | ' || (select t.tgname || ' ' || t.tgtype::text || ' ' || p.proname || ' ' || p.prosecdef::text
                          from pg_trigger t join pg_proc p on p.oid = t.tgfoid where t.tgrelid = 'public.pieces'::regclass and t.tgname = 'pieces_part_personnelle')
           || ' | ' || (select string_agg(p.proname || ' ' || p.prosecdef::text || ' ' || has_function_privilege('authenticated', p.oid, 'execute')::text
                                          || ' ' || has_function_privilege('anon', p.oid, 'execute')::text, ', ' order by p.proname collate "C")
                          from pg_proc p where p.pronamespace = 'public'::regnamespace
                           and p.proname in ('garder_part_personnelle', 'poser_part_des_repas', 'poser_part_d_usage_mixte', 'retirer_part_personnelle'))$q$,
        'OK', 'part_personnelle_raison text false false, part_personnelle_centimes bigint false false, repas_nombre integer false false, '
          || 'repas_valeur_domicile_centimes integer false false, repas_limite_centimes integer false false, usage_pro_numerateur integer false false, '
          || 'usage_pro_denominateur integer false false, part_personnelle_posee_par uuid false false, part_personnelle_posee_le timestamp with time zone false false'
          || ' | 1 | pieces_part_personnelle 23 garder_part_personnelle false'
          || ' | garder_part_personnelle false false false, poser_part_d_usage_mixte false true false, poser_part_des_repas false true false, retirer_part_personnelle false true false'),
      (2, '2. un repas de 25 € en 2026 (l''exemple du BOFiP) : 15,90 € déductibles, 9,10 € personnels, la trace et l''auteur gardés',
        null, 'chef', $q$select poser_part_des_repas('{P1}', 1, 2026, 550, 2140, 910);$q$,
        replace(relu_part, '{PIECE}', '{P1}'), 'OK', 'repas 910 1 550 2140 -/- true true'),
      (3, '3. le même repas en 2025 : 15,65 € déductibles, 9,35 € personnels',
        null, 'chef', $q$select poser_part_des_repas('{P2}', 1, 2025, 545, 2110, 935);$q$,
        replace(relu_part, '{PIECE}', '{P2}'), 'OK', 'repas 935 1 545 2110 -/- true true'),
      (4, '4. 173/441 d''un loyer de 1 000 € (BOI-BNC-BASE-40-10, § 240) : 392,29 € déductibles, l''arrondi au plus proche',
        null, 'chef', $q$select poser_part_d_usage_mixte('{P3}', 173, 441, 60771);$q$,
        replace(relu_part, '{PIECE}', '{P3}'), 'OK', 'usage_mixte 60771 - - - 173/441 true true'),
      (5, '5. 70 % d''un avoir de 45,99 € : la part suit le signe de la pièce',
        null, 'chef', $q$select poser_part_d_usage_mixte('{P4}', 70, 100, -1380);$q$,
        replace(relu_part, '{PIECE}', '{P4}'), 'OK', 'usage_mixte -1380 - - - 70/100 true true'),
      (6, '6. 1/8 d''un euro : le demi-centime va à la part personnelle (12 déductibles, 88 personnels)',
        null, 'chef', $q$select poser_part_d_usage_mixte('{P5}', 1, 8, 88);$q$,
        replace(relu_part, '{PIECE}', '{P5}'), 'OK', 'usage_mixte 88 - - - 1/8 true true'),
      (7, '7. un repas de 5 € sous la valeur du domicile : rien ne se déduit, la note entière est personnelle',
        null, 'chef', $q$select poser_part_des_repas('{P6}', 1, 2026, 550, 2140, 500);$q$,
        replace(relu_part, '{PIECE}', '{P6}'), 'OK', 'repas 500 1 550 2140 -/- true true'),
      (8, '8. une note de vingt repas pour 300 € : 190 € déductibles (300 − 20 × 5,50), 110 € personnels',
        null, 'chef', $q$select poser_part_des_repas('{P7}', 20, 2026, 550, 2140, 11000);$q$,
        replace(relu_part, '{PIECE}', '{P7}'), 'OK', 'repas 11000 20 550 2140 -/- true true'),
      (9, '9. le client ne pose pas la part (il ne suit pas ce dossier)',
        null, 'client', $q$select poser_part_des_repas('{P1}', 1, 2026, 550, 2140, 910);$q$,
        null, '42501', 'Cette pièce n''est pas d''un dossier que vous suivez.'),
      (10, '10. une part qui n''est pas celle que la base calcule se refuse',
        null, 'chef', $q$select poser_part_des_repas('{P1}', 1, 2026, 550, 2140, 911);$q$,
        null, '23514', 'La part composée par l''application (911 centimes) n''est pas celle que la base calcule (910 centimes) : relisez la pièce.'),
      (11, '11. les montants d''une autre année que celle du repas se refusent',
        null, 'chef', $q$select poser_part_des_repas('{P1}', 1, 2025, 545, 2110, 935);$q$,
        null, '23514', 'Les montants des repas sont ceux de l''année du repas, la date de la pièce (15/01/2026) : relisez la date ou l''année.'),
      (12, '12. une vente ne porte pas de part',
        null, 'chef', $q$select poser_part_d_usage_mixte('{P8}', 1, 2, 2500);$q$,
        null, '23514', 'Une part personnelle ne se pose que sur une dépense : un achat ou une note de frais.'),
      (13, '13. une fraction qui n''est pas strictement entre 0 et 1 se refuse',
        null, 'chef', $q$select poser_part_d_usage_mixte('{P3}', 100, 100, 0);$q$,
        null, '23514', 'La part professionnelle est une fraction strictement entre 0 et 1, d''un dénominateur d''au plus 10000.'),
      (14, '14. un nombre de repas nul se refuse',
        null, 'chef', $q$select poser_part_des_repas('{P1}', 0, 2026, 550, 2140, 2500);$q$,
        null, '23514', 'Le nombre de repas de la note va de 1 à 1000.'),
      (15, '15. un avoir ne porte pas de part de repas',
        null, 'chef', $q$select poser_part_des_repas('{P4}', 1, 2026, 550, 2140, -4599);$q$,
        null, '23514', 'Une note de repas a un montant TTC positif : un avoir ne porte pas de part de repas.'),
      (16, '16. une pièce au registre des immobilisations ne porte pas de part',
        $q$insert into immobilisations (dossier_id, libelle, valeur, date_acquisition, duree_annees, piece_id)
             values ('{DA}', 'ESSAI PART PERSONNELLE BIEN', 1000, '2026-03-01', 5, '{P3}');$q$,
        'chef', $q$select poser_part_d_usage_mixte('{P3}', 173, 441, 60771);$q$,
        null, '23514', 'Cette pièce est au registre des immobilisations : elle ne compte pas en charge, aucune part personnelle ne s''y pose.'),
      (17, '17. le cabinet n''écrit pas la part hors des fonctions (mise à jour directe)',
        null, 'chef', $q$update pieces set part_personnelle_raison = 'repas' where id = '{P1}';$q$,
        null, '42501', 'La part personnelle d''une pièce ne se pose, ne change et ne se retire que par l''application.'),
      -- Le chef d'essai est aussi le super-administrateur (la restauration passe) : le chef qui ne l'est pas est le compte du
      -- client d'essai, rattaché au cabinet le temps de l'étape (le motif d'auteurDeChaqueSeuil.sql).
      (18, '18. une pièce ne naît pas avec sa part (insertion directe d''un chef du cabinet qui n''est pas super-administrateur)',
        rattacher_le_second, 'client', replace(inserer_avec_part, '{PART}', '910'),
        null, '42501', 'La part personnelle d''une pièce ne se pose que par l''application, après son dépôt.'),
      (19, '19. le montant d''une pièce qui porte une part ne change pas sous elle',
        pose_repas_p1, 'chef', $q$update pieces set montant_ttc = 30 where id = '{P1}';$q$,
        null, '23514', 'Cette pièce porte une part personnelle : retirez-la avant de changer son montant, son type ou la date d''un repas, puis posez-la de nouveau.'),
      (20, '20. la date d''un repas ne change pas sous sa part',
        pose_repas_p1, 'chef', $q$update pieces set date_piece = '2026-01-16' where id = '{P1}';$q$,
        null, '23514', 'Cette pièce porte une part personnelle : retirez-la avant de changer son montant, son type ou la date d''un repas, puis posez-la de nouveau.'),
      (21, '21. la date d''une dépense mixte change, sa part reste',
        pose_mixte_p3, 'chef', $q$update pieces set date_piece = '2026-03-02' where id = '{P3}';$q$,
        $q$(select date_piece::text || ' ' || part_personnelle_centimes::text from pieces where id = '{P3}')$q$, 'OK', '2026-03-02 60771'),
      (22, '22. le cabinet retire la part : la pièce redevient entière',
        pose_repas_p1, 'chef', $q$select retirer_part_personnelle('{P1}');$q$,
        replace(relu_part, '{PIECE}', '{P1}'), 'OK', '- - - - - -/- - false'),
      (23, '23. un retrait sans part se refuse',
        null, 'chef', $q$select retirer_part_personnelle('{P3}');$q$,
        null, '23514', 'Cette pièce ne porte aucune part personnelle à retirer.'),
      (24, '24. une écriture validée cite la pièce : la part ne se pose plus',
        valide_p1, 'chef', $q$select poser_part_des_repas('{P1}', 1, 2026, 550, 2140, 910);$q$,
        null, '23514', 'Cette pièce porte une écriture validée de l''exercice 2026 : sa part personnelle ne change plus.'),
      (25, '25. une écriture validée cite la pièce : la part ne se retire plus',
        pose_repas_p1 || valide_p1, 'chef', $q$select retirer_part_personnelle('{P1}');$q$,
        null, '23514', 'Cette pièce porte une écriture validée de l''exercice 2026 : sa part personnelle ne change plus.'),
      (26, '26. et la garde du figement refuse même le propriétaire hors de la RLS, sous le réglage des fonctions',
        pose_repas_p1 || valide_p1, 'proprio', $q$select set_config('jd.part_personnelle', '{P1}', true);
          update pieces set part_personnelle_raison = null, part_personnelle_centimes = null, repas_nombre = null,
            repas_valeur_domicile_centimes = null, repas_limite_centimes = null, part_personnelle_posee_par = null,
            part_personnelle_posee_le = null where id = '{P1}';$q$,
        null, '23514', 'Cette pièce porte une écriture validée de l''exercice 2026 : ses montants, sa date et sa catégorie ne changent plus.'),
      (27, '27. la restauration : le super-administrateur (le chef d''essai) réinsère une pièce avec sa part',
        null, 'super', replace(inserer_avec_part, '{PART}', '910'),
        replace(relu_part, '{PIECE}', '{P9}') || $q$ || ' ' || exists (select 1 from super_admins where user_id = '{CHEF}')::text$q$,
        'OK', 'repas 910 1 550 2140 -/- true true true'),
      (28, '28. la restauration : une part incohérente avec le TTC se refuse (la contrainte)',
        null, 'super', replace(inserer_avec_part, '{PART}', '909'),
        null, '23514', 'new row for relation "pieces" violates check constraint "pieces_part_personnelle"%'),
      (29, '29. le même chef, qui n''est pas super-administrateur, dépose la même pièce sans part : le refus du 18 tient à la part',
        rattacher_le_second, 'client', $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, date_piece, montant_ttc)
          values ('{P9}', '{DA}', '{DA}/partnd-9.pdf', 'p9.pdf', 'achat', 'a_valider', '2026-05-05', 25);$q$,
        $q$(select count(*)::text from pieces where id = '{P9}' and part_personnelle_raison is null)
           || ' ' || exists (select 1 from super_admins where user_id = '{CLIENT}')::text$q$, 'OK', '1 false'),
      -- Le filet du 01/01/2027 (lot base-B01). Le type sous la part : la contrainte admet un achat comme une note de frais pour
      -- les deux raisons, seule la garde retient le passage de l'un à l'autre (le 19 ne joue que le montant, le 20 la date) ; le
      -- 31, son témoin sans part. L'auteur et l'instant de la pose : la contrainte n'en exige que la présence, seule la garde
      -- les tient hors des fonctions (le 17 n'écrit que la raison, sur une pièce sans part, que la contrainte refuserait aussi).
      (30, '30. le type d''une pièce qui porte une part ne change pas sous elle (d''un achat à une note de frais)',
        pose_repas_p1, 'chef', $q$update pieces set type_piece = 'note_frais' where id = '{P1}';$q$,
        null, '23514', 'Cette pièce porte une part personnelle : retirez-la avant de changer son montant, son type ou la date d''un repas, puis posez-la de nouveau.'),
      (31, '31. la même pièce sans part change de type : le refus du 30 tient à la part',
        null, 'chef', $q$update pieces set type_piece = 'note_frais' where id = '{P1}';$q$,
        $q$(select type_piece from pieces where id = '{P1}')$q$, 'OK', 'note_frais'),
      (32, '32. l''auteur d''une part posée ne se réécrit pas hors des fonctions',
        pose_repas_p1, 'chef', $q$update pieces set part_personnelle_posee_par = '{CLIENT}' where id = '{P1}';$q$,
        null, '42501', 'La part personnelle d''une pièce ne se pose, ne change et ne se retire que par l''application.'),
      (33, '33. ni l''instant où elle a été posée',
        pose_repas_p1, 'chef', $q$update pieces set part_personnelle_posee_le = part_personnelle_posee_le - interval '1 day' where id = '{P1}';$q$,
        null, '42501', 'La part personnelle d''une pièce ne se pose, ne change et ne se retire que par l''application.')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(replace(v_textes[i], '{DA}', da), '{CHEF}', chef), '{CLIENT}', client),
                                 '{CABINET}', cabinet::text), '{P', pfx);
          v_textes[i] := regexp_replace(v_textes[i], '(' || pfx || '[0-9])\}', '\1', 'g');
        end loop;
        if v_textes[1] is not null then
          execute v_textes[1];
        end if;
        begin
          if v_textes[2] is not null then
            if e.qui in ('chef', 'client', 'super') then
              execute 'set local role authenticated';
              -- `super` est le chef d'essai, qui est aussi le super-administrateur (l'étape 27 le relit) : aucune ligne
              -- d'une autre table n'est prise « la première ».
              perform set_config('request.jwt.claims', json_build_object('sub',
                case e.qui when 'client' then client else chef end, 'role', 'authenticated')::text, true);
            end if;
            execute v_textes[2];
            reset role;
            perform set_config('request.jwt.claims', '', true);
          end if;
          set constraints all immediate;
          set constraints all deferred;
          if v_textes[3] is not null then
            execute 'select (' || v_textes[3] || ')::text' into v_obs;
          end if;
          v_msg := coalesce(v_obs, '');
        exception when others then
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
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape,
        'ok', v_code = e.code and (case when e.code = 'OK' then v_msg = coalesce(v_textes[4], '') else v_msg like v_textes[4] end),
        'observe', v_code || ' ' || coalesce(v_msg, ''));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni le dossier jetable, ni ses pièces, son bien ou ses écritures, ni le rattachement du second compte',
    'ok', not exists (select 1 from dossiers where id = da::uuid)
      and not exists (select 1 from cabinet_admins where user_id = client::uuid)
      and not exists (select 1 from pieces where dossier_id = da::uuid or id::text like pfx || '%')
      and not exists (select 1 from immobilisations where dossier_id = da::uuid)
      and not exists (select 1 from ecritures_brouillon where dossier_id = da::uuid),
    'observe', 'relu');
  perform set_config('essai.part_personnelle_des_pieces', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.part_personnelle_des_pieces')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
