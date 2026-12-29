-- LA RÉUNION DE DEUX ÉCHÉANCES DE COTISATION, D'UN SEUL TENANT (COURSES3-Q1 (A) ; la préparée n° 192
-- `reunion_des_echeances_de_cotisation`, supabase/schema/20261228192000_reunion_des_echeances_de_cotisation.sql, en production depuis le 29/12/2026, 350 ;
-- son retour : supabase/preparees/retour/). À rejouer après toute migration qui touche `cotisations_declarees`, ses gardes, le gel de
-- la validation ou la fonction. SANS LA MIGRATION (la fonction absente), il se dit EN ATTENTE. La course à deux sessions se joue à
-- part (reunionDesEcheancesADeuxSessions.sql).
--
-- Ce qui se prouve ici, et ne se relit pas — chaque refus attendu est écrit aux mots de l'écran (`refusDeLaReunion`,
-- src/lib/gestesDesEcheances.ts), et chaque réunie attendue est celle que l'écran calcule (`valeursReunies`) :
-- src/lib/reunionDesEcheancesEnBase.test.ts confronte les deux à ce fichier.
--   1. LA RÉUNION : la gardée portée à la somme, à sa date, définitive ; l'autre retirée ; la description que les deux disent à
--      l'identique gardée, le reste nul ; la part qui régularise l'année d'avant sommée quand la réunie garde sa nature et son année ;
--      les autres impôts sommés ;
--   2. LES VERSIONS LUES : une échéance partie ou changée depuis la lecture arrête tout (40001), rien n'est écrit ;
--   3. LES REFUS DE L'ÉCRAN, dans son ordre et sous ses mots (23514) : à elle-même, figée, payée depuis le compte personnel,
--      rapprochée, prévisionnelle, de zéro euro (la gardée avant l'autre), un appel et un remboursement, hors du centime, deux
--      organismes, une CSG-CRDS saisie d'un côté, la part réunie plus forte que l'appelé réuni ;
--   4. LA SOMME NOMMÉE : une autre somme que la sienne, ou une version lue sans toutes ses colonnes, se refuse (22023) ;
--   5. LES ACCÈS : le client (même sous « Dossier ») et un inconnu se refusent avant toute lecture (42501) ;
--   6. LE CATALOGUE : la fonction en definer, son chemin, ses droits (ni `public` ni `anon`), son commentaire.
--
-- Un dossier jetable du cabinet du dossier `test` (préfixe `c192e000-0000-4000-8000`), son compte principal, l'accès du client
-- d'essai sous la case « Dossier ». Chaque étape se joue dans sa sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) : ce que le
-- propriétaire pose (les échéances, un mouvement, un exercice validé, un paiement personnel par la voie de l'application), puis le
-- geste du profil et la lecture des échéances du dossier ; le jeu s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est
-- resté » le relit. Les verdicts voyagent dans un réglage LOCAL à la transaction (`essai.reunion_des_echeances`) : le fichier se joue
-- d'un seul appel, ne crée ni table ni fonction, ne contient aucune instruction de suppression, et ne rend rien qui dépende d'une
-- ligne hors de son dossier. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`).
--
-- LES MUTATIONS (rejouées à la main sur une copie de réplique, la migration appliquée, chacune dans sa transaction annulée, le
-- 28/12/2026 : chacune met au moins une étape en faute) : la comparaison des versions lues retirée ; le contrôle du paiement
-- personnel retiré ; le refus « rapprochée » retiré ; la gardée et l'autre jugées dans l'ordre inverse ; la somme nommée non
-- confrontée ; le versé sommé sur les seuls versés ; la part sommée sans condition ; le contrôle de l'accès retiré.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  inconnu constant text := 'c192e000-0000-4000-8000-0000000000ff';
  da constant text := 'c192e000-0000-4000-8000-0000000000d1';
  acces constant text := 'c192e000-0000-4000-8000-0000000000a1';
  compte constant text := 'c192e000-0000-4000-8000-0000000000b1';
  -- Trois échéances, dans l'ordre de leurs identifiants.
  e1 constant text := 'c192e000-0000-4000-8000-0000000000e1';
  e2 constant text := 'c192e000-0000-4000-8000-0000000000e2';
  e3 constant text := 'c192e000-0000-4000-8000-0000000000e3';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean :=
    to_regprocedure('public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)') is not null;
  e record; v_code text; v_obs text; v_etat text;
  verdicts jsonb := '[]'::jsonb;
  -- Une échéance : {I} son identifiant, {J} sa date, {A} l'appelé, puis les colonnes facultatives, nommées par la pose.
  echeance constant text := $q$insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse,
    montant_csg_crds, previsionnel, organisme, annee_payee, nature, part_regularisation, montant_autres_impots) values $q$;
  -- La version lue d'une échéance, telle que l'écran l'envoie : ses onze colonnes (la ligne, sans son identifiant, son dossier ni
  -- sa date de création).
  lue constant text := $q$(select to_jsonb(c) - 'id' - 'dossier_id' - 'created_at' from cotisations_declarees c where c.id = '{X}')$q$;
  -- Le geste : réunir {G} (gardée) et {R} (retirée), sur leurs versions lues {LG} et {LR}, la somme nommée {S}.
  reunir constant text := $q$select reunir_echeances_de_cotisation('{DA}', '{G}', '{R}', {LG}, {LR}, '{S}'::jsonb)::text$q$;
  -- Ce que l'étape lit après le geste : chaque échéance du dossier, dans l'ordre des identifiants (les deux derniers caractères), sa
  -- date, ses montants, sa description, son marqueur ; « - » pour une colonne nulle.
  etat constant text := $q$select coalesce(string_agg(right(c.id::text, 2) || '=' || to_char(c.echeance, 'DD/MM') || ' ' || c.montant_appele::text
      || '/' || coalesce(c.montant_verse::text, '-') || '/' || coalesce(c.montant_csg_crds::text, '-') || '/' || coalesce(c.montant_autres_impots::text, '-')
      || ' ' || coalesce(c.organisme, '-') || '/' || coalesce(c.annee_payee::text, '-') || '/' || coalesce(c.nature, '-')
      || '/' || coalesce(c.part_regularisation::text, '-') || case when c.previsionnel then ' prev' else '' end, ', ' order by c.id), 'aucune')
    from cotisations_declarees c where c.dossier_id = '{DA}'$q$;
  -- Deux échéances simples de 50 € (le 05/03 et le 06/03/2026), et leur réunie.
  deux_simples constant text := $q$ ('{E1}', '{DA}', '2026-03-05', 50, null, null, false, null, null, null, null, null),
    ('{E2}', '{DA}', '2026-03-06', 50, null, null, false, null, null, null, null, null);$q$;
  reunie_simple constant text := '{"echeance":"2026-03-05","montant_appele":100,"montant_verse":null,"montant_csg_crds":null,"previsionnel":false,"organisme":null,"annee_payee":null,"nature":null,"part_regularisation":null,"montant_autres_impots":null}';
  -- L'exercice 2025 validé (le gel : la frontière au 31/12/2025).
  valide_2025 constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte, declaration) values ('{DA}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0,
    repeat('0', 64), '{}'::jsonb);$q$;
begin
  if not appliquee then
    perform set_config('essai.reunion_des_echeances', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration reunion_des_echeances_de_cotisation (préparée n° 192)', 'ok', true,
      'observe', 'absente : l''essai se joue dès que la migration y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values (da::uuid, 'ESSAI COURSES3 DA', cabinet, 'tresorerie', 'franchise');
    insert into comptes_bancaires (id, dossier_id, libelle, principal) values (compte::uuid, da::uuid, 'Compte principal', true);
    insert into memberships (id, user_id, dossier_id, role, email) values
      (acces::uuid, client::uuid, da::uuid, 'client', 'essai-courses3@example.test');

    -- {rang, étape, profil, ce que le propriétaire pose, gardée, retirée, version lue de la gardée, de l'autre, somme nommée, code
    -- attendu, message ou rendu attendu, état attendu des échéances du dossier après le geste}.
    for e in select * from (values
      (1, '1. deux échéances de 50 € : la gardée portée à 100 €, à sa date, l''autre retirée', 'chef',
        echeance || deux_simples, e1, e2, '', '', reunie_simple, 'OK', e1, 'e1=05/03 100/-/-/- -/-/-/-'),
      (2, '2. les montants et la description : versé, CSG-CRDS, autres impôts sommés ; l''organisme, l''année, la nature et la part gardés', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2026-03-05', 50, 60, 5, false, 'carmf', 2026, 'provisionnelle', 10, 2),
          ('{E2}', '{DA}', '2026-03-06', 40, null, 3, false, 'carmf', 2026, 'provisionnelle', 5, null);$v$, e1, e2, '', '',
        '{"echeance":"2026-03-05","montant_appele":90,"montant_verse":100,"montant_csg_crds":8,"previsionnel":false,"organisme":"carmf","annee_payee":2026,"nature":"provisionnelle","part_regularisation":15,"montant_autres_impots":2}',
        'OK', e1, 'e1=05/03 90/100/8/2 carmf/2026/provisionnelle/15'),
      (3, '3. deux descriptions différentes : seul reste l''organisme qu''elles disent toutes deux, et la part se perd', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2026-03-05', 50, null, null, false, 'urssaf', 2026, 'provisionnelle', 10, null),
          ('{E2}', '{DA}', '2026-03-06', 70, null, null, false, 'urssaf', 2025, 'regularisation', null, null);$v$, e1, e2, '', '',
        '{"echeance":"2026-03-05","montant_appele":120,"montant_verse":null,"montant_csg_crds":null,"previsionnel":false,"organisme":"urssaf","annee_payee":null,"nature":null,"part_regularisation":null,"montant_autres_impots":null}',
        'OK', e1, 'e1=05/03 120/-/-/- urssaf/-/-/-'),
      (4, '4. la gardée d''identifiant plus grand que l''autre : la même réunion, la gardée à sa date', 'chef',
        echeance || deux_simples, e2, e1, '', '',
        '{"echeance":"2026-03-06","montant_appele":100,"montant_verse":null,"montant_csg_crds":null,"previsionnel":false,"organisme":null,"annee_payee":null,"nature":null,"part_regularisation":null,"montant_autres_impots":null}',
        'OK', e2, 'e2=06/03 100/-/-/- -/-/-/-'),
      (5, '5. une échéance ne se réunit pas à elle-même (23514)', 'chef',
        echeance || deux_simples, e1, e1, '', '', reunie_simple, '23514', 'Une échéance ne se réunit pas à elle-même.',
        'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 50/-/-/- -/-/-/-'),
      (6, '6. l''autre partie depuis la lecture : rien n''est écrit (40001)', 'chef',
        echeance || deux_simples, e1, e3, '',
        $v${"echeance":"2026-03-07","montant_appele":50,"montant_verse":null,"montant_csg_crds":null,"previsionnel":false,"paiement_personnel_le":null,"organisme":null,"annee_payee":null,"nature":null,"part_regularisation":null,"montant_autres_impots":null}$v$,
        reunie_simple, '40001', 'L''échéance du 07/03/2026 a été retirée depuis la lecture de la liste : relisez la liste.',
        'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 50/-/-/- -/-/-/-'),
      (7, '7. l''autre changée depuis la lecture (portée à 60 €) : rien n''est écrit (40001)', 'chef',
        echeance || deux_simples || $v$ update cotisations_declarees set montant_appele = 60 where id = '{E2}';$v$, e1, e2, '',
        $v${"echeance":"2026-03-06","montant_appele":50,"montant_verse":null,"montant_csg_crds":null,"previsionnel":false,"paiement_personnel_le":null,"organisme":null,"annee_payee":null,"nature":null,"part_regularisation":null,"montant_autres_impots":null}$v$,
        reunie_simple, '40001', 'L''échéance du 06/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.',
        'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 60/-/-/- -/-/-/-'),
      (8, '8. la gardée figée par l''exercice 2025 validé (23514, les mots d''exercice_fige)', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2025-12-05', 50, null, null, false, null, null, null, null, null),
          ('{E2}', '{DA}', '2026-03-06', 50, null, null, false, null, null, null, null, null);$v$ || valide_2025, e1, e2, '', '',
        '{"echeance":"2025-12-05","montant_appele":100,"montant_verse":null,"montant_csg_crds":null,"previsionnel":false,"organisme":null,"annee_payee":null,"nature":null,"part_regularisation":null,"montant_autres_impots":null}',
        '23514', 'L''échéance du 05/12/2025 : L''exercice 2025 est validé : cette échéance ne change plus.',
        'e1=05/12 50/-/-/- -/-/-/-, e2=06/03 50/-/-/- -/-/-/-'),
      (9, '9. l''autre payée depuis le compte personnel (23514, les mots de garder_paiement_personnel)', 'chef',
        echeance || deux_simples || $v$ select set_config('jd.paiement_personnel', '{E2}', true);
          update cotisations_declarees set paiement_personnel_le = '2026-03-10' where id = '{E2}';
          select set_config('jd.paiement_personnel', '', true);$v$, e1, e2, '', '', reunie_simple,
        '23514', 'L''échéance du 06/03/2026 : Cette échéance est payée depuis le compte personnel, le 10/03/2026 : ni ses montants ni son dossier ne changent tant que ce paiement n''est pas retiré.',
        'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 50/-/-/- -/-/-/-'),
      (10, '10. l''autre rapprochée d''un prélèvement (23514)', 'chef',
        echeance || deux_simples || $v$ insert into lignes_bancaires (dossier_id, compte_bancaire_id, date, libelle, montant, statut, cotisation_id)
          values ('{DA}', '{CPT}', '2026-03-08', 'ESSAI COURSES3', -50, 'rapprochee', '{E2}');$v$, e1, e2, '', '', reunie_simple,
        '23514', 'L''échéance du 06/03/2026 : Elle est rapprochée du prélèvement du 08/03/2026 : une échéance rapprochée ne se réunit pas — portez-la à la somme avec « Modifier », puis retirez l''autre.',
        'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 50/-/-/- -/-/-/-'),
      (11, '11. la gardée prévisionnelle et l''autre figée : la gardée se juge d''abord (23514)', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2026-03-05', 50, null, null, true, null, null, null, null, null),
          ('{E2}', '{DA}', '2025-12-06', 50, null, null, false, null, null, null, null, null);$v$ || valide_2025, e1, e2, '', '', reunie_simple,
        '23514', 'L''échéance du 05/03/2026 : Une échéance prévisionnelle ne se réunit pas : l''appel définitif la remplace d''abord.',
        'e1=05/03 50/-/-/- -/-/-/- prev, e2=06/12 50/-/-/- -/-/-/-'),
      (12, '12. l''autre de zéro euro (23514)', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2026-03-05', 50, null, null, false, null, null, null, null, null),
          ('{E2}', '{DA}', '2026-03-06', 30, 0, null, false, null, null, null, null, null);$v$, e1, e2, '', '', reunie_simple,
        '23514', 'L''échéance du 06/03/2026 : Une échéance de zéro euro n''a rien à réunir.',
        'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 30/0/-/- -/-/-/-'),
      (13, '13. un appel et un remboursement (23514)', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2026-03-05', 50, null, null, false, null, null, null, null, null),
          ('{E2}', '{DA}', '2026-03-06', -30, null, null, false, null, null, null, null, null);$v$, e1, e2, '', '', reunie_simple,
        '23514', 'Un appel et un remboursement ne se réunissent pas.',
        'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 -30/-/-/- -/-/-/-'),
      (14, '14. des montants hors du centime (23514)', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2026-03-05', 50, null, null, false, null, null, null, null, null),
          ('{E2}', '{DA}', '2026-03-06', 50.005, null, null, false, null, null, null, null, null);$v$, e1, e2, '', '', reunie_simple,
        '23514', 'Les montants de l''échéance du 06/03/2026 ne sont pas au centime : corrigez-les avec « Modifier ».',
        'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 50.005/-/-/- -/-/-/-'),
      (15, '15. deux organismes dits et différents (23514)', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2026-03-05', 50, null, null, false, 'carmf', null, null, null, null),
          ('{E2}', '{DA}', '2026-03-06', 50, null, null, false, 'urssaf', null, null, null, null);$v$, e1, e2, '', '', reunie_simple,
        '23514', 'Ces deux échéances ne viennent pas du même organisme (CARMF, Urssaf) : un prélèvement n''en paie qu''un.',
        'e1=05/03 50/-/-/- carmf/-/-/-, e2=06/03 50/-/-/- urssaf/-/-/-'),
      (16, '16. une CSG-CRDS saisie d''un côté seulement (23514)', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2026-03-05', 50, null, 5, false, null, null, null, null, null),
          ('{E2}', '{DA}', '2026-03-06', 50, null, null, false, null, null, null, null, null);$v$, e1, e2, '', '', reunie_simple,
        '23514', 'La CSG-CRDS de l''échéance du 06/03/2026 n''est pas saisie : saisissez-la avec « Modifier » (0 si l''organisme n''en prélève pas), puis réunissez.',
        'e1=05/03 50/-/5/- -/-/-/-, e2=06/03 50/-/-/- -/-/-/-'),
      (17, '17. la part réunie plus forte que l''appelé réuni (23514, les montants comme la base les écrit)', 'chef',
        echeance || $v$ ('{E1}', '{DA}', '2026-03-05', 50, null, null, false, null, 2026, 'provisionnelle', 45, null),
          ('{E2}', '{DA}', '2026-03-06', -20, 30, null, false, null, 2026, 'provisionnelle', 15, null);$v$, e1, e2, '', '', reunie_simple,
        '23514', 'La part de régularisation réunie (60,00 €) dépasserait le montant appelé réuni (30,00 €) : corrigez les parts avec « Modifier », puis réunissez.',
        'e1=05/03 50/-/-/- -/2026/provisionnelle/45, e2=06/03 -20/30/-/- -/2026/provisionnelle/15'),
      (18, '18. une autre somme que celle des deux échéances (22023)', 'chef',
        echeance || deux_simples, e1, e2, '', '', replace(reunie_simple, '"montant_appele":100', '"montant_appele":99'),
        '22023', 'La somme que l''écran a nommée n''est pas celle des deux échéances : rien n''a été réuni. Rechargez la page, puis recommencez.',
        'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 50/-/-/- -/-/-/-'),
      (19, '19. une version lue sans toutes ses colonnes (22023) : une colonne absente n''est jamais lue comme nulle', 'chef',
        echeance || deux_simples, e1, e2, replace(lue, '{X}', '{E1}') || $v$ - 'nature'$v$, '', reunie_simple,
        '22023', 'La réunion ne porte pas les deux échéances telles que l''écran les a lues, ni la somme qu''il a nommée : rechargez la page.',
        'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 50/-/-/- -/-/-/-'),
      (20, '20. le client, sous la case « Dossier » qui lui fait lire les échéances, se refuse avant toute lecture (42501)', 'client',
        echeance || deux_simples || $v$ select set_config('request.jwt.claims', '{CLAIMS}', true); set local role authenticated;
          select changer_droits_acces('{ACC}', null, null, null, null, null, null, null, true); reset role;
          select set_config('request.jwt.claims', '', true);$v$,
        e1, e2, '', '', reunie_simple, '42501', 'Accès refusé à ce dossier.', 'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 50/-/-/- -/-/-/-'),
      (21, '21. un inconnu se refuse (42501)', 'inconnu',
        echeance || deux_simples, e1, e2, '', '', reunie_simple, '42501', 'Accès refusé à ce dossier.',
        'e1=05/03 50/-/-/- -/-/-/-, e2=06/03 50/-/-/- -/-/-/-')
    ) as t(rang, etape, profil, pose, gardee, retiree, lue_g, lue_r, somme, attendu, rend, etat_attendu)
    loop
      v_code := 'OK'; v_obs := null; v_etat := null;
      begin
        execute replace(replace(replace(replace(replace(replace(replace(e.pose, '{DA}', da), '{E1}', e1), '{E2}', e2), '{CPT}', compte),
          '{CHEF}', chef), '{ACC}', acces), '{CLAIMS}', json_build_object('sub', chef, 'role', 'authenticated')::text);
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', json_build_object('sub',
          case e.profil when 'client' then client when 'inconnu' then inconnu else chef end, 'role', 'authenticated')::text, true);
        begin
          execute replace(replace(replace(replace(replace(replace(reunir, '{LG}',
              case when e.lue_g = '' then replace(lue, '{X}', e.gardee) else replace(e.lue_g, '{E1}', e1) end), '{LR}',
              case when e.lue_r = '' then replace(lue, '{X}', e.retiree) else quote_literal(e.lue_r) || '::jsonb' end),
            '{DA}', da), '{G}', e.gardee), '{R}', e.retiree), '{S}', e.somme)
            into v_obs;
        exception when others then
          v_code := sqlstate; v_obs := sqlerrm;
        end;
        reset role;
        perform set_config('request.jwt.claims', '', true);
        execute replace(etat, '{DA}', da) into v_etat;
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

    -- ══ 22. Le catalogue ══
    verdicts := verdicts || jsonb_build_object('rang', 22,
      'etape', '22. la fonction en definer, sous son chemin, appelable par authenticated seul, et son commentaire',
      'ok', (select p.prosecdef and p.proconfig = array['search_path=public']
                    and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
                    and not exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
                    and obj_description(p.oid, 'pg_proc') like 'COURSES3-Q1 (A)%'
               from pg_proc p where p.oid = 'public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)'::regprocedure),
      'observe', 'relu');
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni le dossier jetable, ni son compte, ni l''accès, ni les échéances',
    'ok', not exists (select 1 from dossiers where id = da::uuid)
      and not exists (select 1 from memberships where id = acces::uuid)
      and not exists (select 1 from comptes_bancaires where dossier_id = da::uuid)
      and not exists (select 1 from cotisations_declarees where dossier_id = da::uuid),
    'observe', 'relu');
  perform set_config('essai.reunion_des_echeances', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.reunion_des_echeances')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
