-- ESSAI DU FILET DES SORTIES À LA VALIDATION (conception 63, § 8 ; SORTIE8 ; la migration préparée n° 33
-- `sorties_a_la_validation`, supabase/preparees/20261205020000_sorties_a_la_validation.sql, après les n° 26 et 30). Le récit :
-- HISTORIQUE.md, « 05/12/2026 — LA SORTIE D'UNE IMMOBILISATION DEVANT LA VALIDATION, EN BASE (SORTIE8, SORTIE9) ».
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un dossier, des biens, des sorties, des écritures et des exercices validés fictifs, simule la
-- fin de la transaction en rendant les contraintes immédiates, passe outre des gardes (`session_replication_role`) pour poser des
-- états qu'elles refusent, et falsifie la fonction et le déclencheur du filet. Joué ENTIER, en une transaction qui s'annule
-- (`begin` … `rollback`), par psql sous le super-utilisateur, sans option de transaction unique :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/sortiesALaValidation.sql
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. À rejouer après toute migration qui touche
-- `valider_exercice`, `ecrire_sortie_d_immobilisation`, les fonctions du registre, `sorties_d_immobilisations` ou les déclencheurs
-- de `exercices_valides`.
-- Le jeu, dans un dossier JETABLE en trésorerie du cabinet du dossier `test` (préfixe `5e080000-0000-4000-8000`), posé dans la
-- sous-transaction de chaque contrôle : un bien de 3 000 € sur cinq ans acquis le 01/01/2023 (« ESSAI SORTIE8 ECHOGRAPHE »),
-- cédé le 01/07/2025 pour 1 500 € ; son écriture juste, datée du jour de la sortie : 681100 D 300 / 281820 C 300 (la dotation du
-- semestre), 281820 D 1 500 (pratiqués jusqu'à la veille), 657000 D 1 500 (valeur nette), 218200 C 3 000 — le prix n'entre pas en
-- trésorerie (SORTIE3-Q3). `valider_exercice` (2025) s'appelle sous le chef du cabinet, ses lignes numérotées par écriture, puis la
-- fin de la transaction se simule (`set constraints all immediate`) : le filet, différé, juge alors.
-- Ce qu'il juge :
--   SV-A. le catalogue : un déclencheur de contrainte AFTER INSERT par ligne, différé, sa condition sur le rôle courant, le dernier
--         des filets différés de `exercices_valides` ; la fonction en definer, son chemin posé, exécutable par aucun rôle de l'API ;
--   SV-B. de bout en bout : l'écriture juste — 2025 se valide ; sans écriture, fausse (un centime de plus sur la dotation, le bien
--         d'une autre durée), décalée d'un jour, la dotation 2025 encore écrite, sans nature ou à la nature introuvable, la sortie
--         reportée en 2026 son écriture datée de 2025, la sortie avant l'acquisition du bien changé, pas après son cumul repris,
--         une part déduite plus grande que le cumul repris, un cumul repris sans balance reprise ou qui n'est pas celui de
--         l'ouverture — l'appel rend, la fin de la transaction refuse, aux mots du filet ;
--   SV-C. hors de ce cas, 2025 se valide comme hier : une sortie d'avant l'ouverture sans écriture (avec la sienne : « à
--         retirer », refusée), une sortie de 2026 sans écriture, une sortie de 2024 validé sans écriture, un cumul repris
--         cohérent avec l'ouverture ;
--   SV-D. qui est jugé : la ligne qu'insère le propriétaire (comme `valider_exercice`, en definer) ; jamais celle que la
--         restauration réinsère sous le rôle de l'API.
-- Le report à la fin de la transaction (le modèle de 261 et de 264) ne change rien aujourd'hui : la validation marque ses lignes
-- avant d'insérer sa ligne, et plus aucune écriture de l'exercice ne s'insère après elle (« L'exercice 2025 est validé : aucune
-- écriture ne s'y passe plus. ») — aucune mutation ne le prouve, aucune ne le prétend.
-- Puis des MUTATIONS de la fonction et du déclencheur, chacune dans une sous-transaction annulée, qui doivent faire virer un
-- contrôle au rouge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien.
-- ÉTENDU LE 14/12/2026 (SORTIE-MSG (A) et SORTIE-REPORTEE-Q1 (A), la n° 50 `remede_de_la_sortie_reportee`, appliquée par
-- l'outil le même jour, en production depuis (319) : supabase/schema/20261214145638_remede_de_la_sortie_reportee.sql ; son
-- retour : supabase/preparees/retour/) : SV-B9 attend le remède de la fonction qu'il trouve en
-- base — sans la 50, celui d'hier (« retirer la sortie depuis l'onglet Immobilisations, puis la ressaisir ») ; avec elle, le
-- remède adouci (« ramener la sortie à une date passée pour la réécrire, ou la retirer… »), et son libellé dit lequel. Sous la
-- 50 seulement, la mutation M11 rend à la fonction le texte d'hier : SV-B9 doit la voir.

begin;

create temp table sv_verdict (rang serial, controle text, observe text, ok boolean);
create temp table sv_mutation (rang serial, mutation text, observe text, mord boolean);

-- Joue un contrôle dans une sous-transaction annulée : le jeu sous le super-utilisateur, puis l'appel — sous le chef du cabinet
-- (`chef`, le rôle de l'API) ou hors de la RLS (`proprietaire`) —, puis la fin de la transaction simulée, puis la vérification.
-- Rend « OK <vérification> », ou « <étape> : <sqlstate> <message> ».
create function pg_temp.joue(p_jeu text, p_appel text, p_role text, p_verif text) returns text language plpgsql as $$
declare
  v_etape text := 'le jeu';
  v_issue text;
  v_obs text;
begin
  begin
    execute 'set constraints all deferred';
    execute p_jeu;
    v_etape := 'l''appel';
    perform set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated')::text, true);
    if p_role = 'chef' then
      set local role authenticated;
    end if;
    execute p_appel;
    v_etape := 'la fin de la transaction';
    execute 'set constraints all immediate';
    reset role;
    if p_verif is not null then
      execute p_verif into v_obs;
    end if;
    v_issue := 'OK' || coalesce(' ' || v_obs, '');
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := v_etape || ' : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_issue;
end $$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into sv_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

-- Une mutation : la falsification, puis le contrôle rejoué, dans une sous-transaction annulée ; rend l'issue du contrôle.
create function pg_temp.mute(p_falsification text, p_jeu text, p_appel text, p_role text) returns text language plpgsql as $$
declare
  v_issue text;
begin
  begin
    execute p_falsification;
    v_issue := pg_temp.joue(p_jeu, p_appel, p_role, null);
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
  d constant text := '5e080000-0000-4000-8000-0000000000d1';
  n constant text := '5e080000-0000-4000-8000-0000000000c1';
  b constant text := '5e080000-0000-4000-8000-0000000000b1';
  s constant text := '5e080000-0000-4000-8000-0000000000e1';
  fin constant text := 'la fin de la transaction : 23514 ';
  valide_ok constant text := 'OK 1';
  dossier text; nature text; bien text; bien5 text; sortie text; sortie25 text; lignes text; juste text; an text; valide text;
  restauree_2024 text; dotation_2025 text; valider_2025 text; verif_2025 text; replique text; base text; issue text;
  pas_ecrite constant text := 'La sortie du registre de « ESSAI SORTIE8 ECHOGRAPHE », le 01/07/2025, n''est pas écrite : l''écrire depuis l''onglet Immobilisations avant la validation de l''exercice 2025.';
  ne_suit_plus constant text := 'L''écriture de la sortie du registre de « ESSAI SORTIE8 ECHOGRAPHE », le 01/07/2025, ne suit plus le bien ou la sortie : la réécrire depuis l''onglet Immobilisations avant la validation de l''exercice 2025.';
  plus_rien constant text := 'L''écriture de la sortie du registre de « ESSAI SORTIE8 ECHOGRAPHE », le 01/07/2025, n''a plus rien à écrire : la retirer depuis l''onglet Immobilisations avant la validation de l''exercice 2025.';
  dotation_ecrite constant text := 'La dotation 2025 de « ESSAI SORTIE8 ECHOGRAPHE » est encore écrite, alors que le bien sort du registre le 01/07/2025 : la retirer avant la validation de l''exercice 2025, l''écriture de la sortie porte la dotation jusqu''à la veille.';
  -- La préparée 50 (SORTIE-MSG) en base : son remède, lu au corps de la fonction (un mot sans apostrophe, que le texte source double).
  avec50 constant boolean := exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.garder_sorties_a_la_validation()')
                                        and p.prosrc like '%ramener la sortie à une date passée pour la réécrire%');
  reportee constant text := case when avec50
    then 'L''écriture de la sortie du registre de « ESSAI SORTIE8 ECHOGRAPHE », reportée au 01/03/2026, est encore datée du 01/07/2025 : ramener la sortie à une date passée pour la réécrire, ou la retirer depuis l''onglet Immobilisations puis la ressaisir, avant la validation de l''exercice 2025.'
    else 'L''écriture de la sortie du registre de « ESSAI SORTIE8 ECHOGRAPHE », reportée au 01/03/2026, est encore datée du 01/07/2025 : retirer la sortie depuis l''onglet Immobilisations, puis la ressaisir, avant la validation de l''exercice 2025.'
  end;
  avant_acquisition constant text := 'La sortie du registre de « ESSAI SORTIE8 ECHOGRAPHE », le 01/07/2025, précède l''acquisition du bien, le 01/08/2025 : corriger la sortie, ou la retirer d''abord pour corriger le bien, puis la ressaisir, avant la validation de l''exercice 2025.';
  pas_apres_cumul constant text := 'La sortie du registre de « ESSAI SORTIE8 ECHOGRAPHE », le 01/07/2025, n''est pas après le cumul repris du bien, arrêté au 31/12/2025 : corriger la sortie, ou la retirer d''abord pour corriger le bien, puis la ressaisir, avant la validation de l''exercice 2025.';
  deduits constant text := 'La part déduite du cumul repris que porte la sortie du registre de « ESSAI SORTIE8 ECHOGRAPHE », le 01/07/2025, ne va plus de zéro au cumul repris du bien : corriger la sortie, ou la retirer d''abord pour corriger le bien, puis la ressaisir, avant la validation de l''exercice 2025.';
  cumul_sans_ouverture constant text := 'Le cumul repris de « ESSAI SORTIE8 ECHOGRAPHE », sorti du registre le 01/07/2025, est arrêté au 31/12/2024 et suppose un dossier ouvert par une balance reprise : ce dossier n''en a pas — retirer d''abord la sortie pour corriger le bien, puis la ressaisir, avant la validation de l''exercice 2025.';
  cumul_hors_ouverture constant text := 'Le cumul repris de « ESSAI SORTIE8 ECHOGRAPHE », sorti du registre le 01/07/2025, est arrêté au 31/12/2023 : l''ouverture du dossier, le 01/01/2025, en demande un au 31/12/2024 — retirer d''abord la sortie pour corriger le bien, puis la ressaisir, avant la validation de l''exercice 2025.';
  sans_nature constant text := '« ESSAI SORTIE8 ECHOGRAPHE », sorti du registre le 01/07/2025, n''a pas de nature, qui donne les comptes de l''écriture de sa sortie : retirer d''abord la sortie pour choisir la nature du bien, puis la ressaisir, avant la validation de l''exercice 2025.';
  introuvable constant text := 'La nature de « ESSAI SORTIE8 ECHOGRAPHE », sorti du registre le 01/07/2025, est introuvable : relire le bien avant la validation de l''exercice 2025.';
begin
  if to_regprocedure('public.garder_sorties_a_la_validation()') is null then
    perform pg_temp.verdict('0. EN ATTENTE de la migration sorties_a_la_validation (SORTIE8, n° 33)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    return;
  end if;

  -- ══ SV-A. Le catalogue ══
  perform pg_temp.verdict('SV-A1. un déclencheur de contrainte AFTER INSERT par ligne, différé, actif, sous condition',
    (select pg_get_triggerdef(t.oid) from pg_trigger t
      where t.tgrelid = 'public.exercices_valides'::regclass and t.tgname = 'exercices_valides_sorties_ecrites'),
    exists (select 1 from pg_trigger t where t.tgrelid = 'public.exercices_valides'::regclass
             and t.tgname = 'exercices_valides_sorties_ecrites' and t.tgtype = 5 and t.tgenabled = 'O'
             and t.tgconstraint <> 0 and t.tgdeferrable and t.tginitdeferred
             and pg_get_triggerdef(t.oid) like '% WHEN ((CURRENT_USER <> ''authenticated''::name)) %'
             and t.tgfoid = 'public.garder_sorties_a_la_validation()'::regprocedure));
  perform pg_temp.verdict('SV-A2. la fonction en definer, son chemin posé, exécutable par aucun rôle de l''API',
    (select case when prosecdef then 'definer' else 'invoker' end || ' ' || coalesce(array_to_string(proconfig, ','), '')
       from pg_proc where oid = 'public.garder_sorties_a_la_validation()'::regprocedure),
    exists (select 1 from pg_proc where oid = 'public.garder_sorties_a_la_validation()'::regprocedure
             and prosecdef and proconfig @> array['search_path=public'])
      and not has_function_privilege('anon', 'public.garder_sorties_a_la_validation()', 'execute')
      and not has_function_privilege('authenticated', 'public.garder_sorties_a_la_validation()', 'execute')
      and not has_function_privilege('service_role', 'public.garder_sorties_a_la_validation()', 'execute'));
  perform pg_temp.verdict('SV-A3. les déclencheurs différés de exercices_valides, dans l''ordre où ils tirent : la banque (261, 264), puis les sorties',
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.exercices_valides'::regclass and not t.tgisinternal and t.tgdeferrable),
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.exercices_valides'::regclass and not t.tgisinternal and t.tgdeferrable)
      = 'exercices_valides_ouverture_suivante,exercices_valides_releves_de_la_banque_partagee'
        -- La n° 59 en base (VALID-COTIS-Q1, `cotisations_a_la_validation`, en production depuis le 19/12/2026, 329 ; absente après
        -- son retour), le filet des cotisations entre eux.
        || case when to_regprocedure('public.garder_cotisations_a_la_validation()') is null then '' else ',exercices_valides_releves_des_cotisations' end
        -- La préparée n° 75 en base (VALID-RAPP-Q1, `rapprochements_des_pieces_a_la_validation`), le filet des pièces avant les sorties.
        || case when to_regprocedure('public.garder_rapprochements_des_pieces_a_la_validation()') is null then '' else ',exercices_valides_releves_des_pieces' end
        || ',exercices_valides_sorties_ecrites');

  -- ══ Le jeu ══
  dossier := format($q$insert into dossiers (id, nom, cabinet_id, mode_comptable) values (%L, 'ESSAI SORTIE8', %L, 'tresorerie');$q$, d, cabinet);
  nature := format($q$insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut, compte_immobilisation)
      values (%L, %L, 'ESSAI SORTIE8 NATURE', 5, '218200');$q$, n, d);
  bien := format($q$insert into immobilisations (id, dossier_id, libelle, valeur, date_acquisition, duree_annees, nature_id, cumul_repris, cumul_repris_au)
      values (%L, %L, 'ESSAI SORTIE8 ECHOGRAPHE', 3000, '2023-01-01', {DUREE}, {NATURE}, {CUMUL}, {AU});$q$, b, d);
  bien5 := replace(replace(replace(replace(bien, '{DUREE}', '5'), '{NATURE}', quote_literal(n)), '{CUMUL}', 'null'), '{AU}', 'null');
  sortie := format($q$insert into sorties_d_immobilisations (id, dossier_id, immobilisation_id, nature, date_sortie, prix,
      quote_part_numerateur, quote_part_denominateur, annees_sous_bareme, deduits_du_cumul_repris)
      values (%L, %L, %L, 'cession', '{DATE}', 1500, 1, 1, '{}', {DEDUITS});$q$, s, d, b);
  sortie25 := replace(replace(sortie, '{DATE}', '2025-07-01'), '{DEDUITS}', 'null');
  -- Les lignes d'une sortie ne se posent que sous la réservation de la fonction qui les écrit (n° 30, 06/12/2026) : le jeu la prend,
  -- comme elle, puis la rend.
  lignes := format($q$select set_config('jd.ecriture_sortie', %2$L, true);
      insert into ecritures_brouillon (dossier_id, sortie_id, date, compte, libelle, montant, sens, statut) values
      (%1$L, %2$L, '{DATE}', '681100', 'Dotation', {DOT}, 'debit', 'proposee'), (%1$L, %2$L, '{DATE}', '281820', 'Dotation', {DOT}, 'credit', 'proposee'),
      (%1$L, %2$L, '{DATE}', '281820', 'Sortie', {CUM}, 'debit', 'proposee'), (%1$L, %2$L, '{DATE}', '657000', 'Sortie', {VNC}, 'debit', 'proposee'),
      (%1$L, %2$L, '{DATE}', '218200', 'Sortie', 3000, 'credit', 'proposee');
      select set_config('jd.ecriture_sortie', '', true);$q$, d, s);
  juste := replace(replace(replace(replace(lignes, '{DATE}', '2025-07-01'), '{DOT}', '300'), '{CUM}', '1500'), '{VNC}', '1500');
  -- Une balance reprise (deux à-nouveaux équilibrés), datée de l'ouverture.
  an := format($q$insert into a_nouveaux (dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values
      (%1$L, '{DATE}', '512000', 'debit', 100, 'essai', repeat('a', 64)), (%1$L, '{DATE}', '101000', 'credit', 100, 'essai', repeat('a', 64));$q$, d);
  dotation_2025 := format($q$insert into ecritures_brouillon (dossier_id, immobilisation_id, date, compte, libelle, montant, sens, statut) values
      (%1$L, %2$L, '2025-12-31', '681100', 'Dotation', 600, 'debit', 'proposee'), (%1$L, %2$L, '2025-12-31', '281820', 'Dotation', 600, 'credit', 'proposee');$q$, d, b);
  valide := format($q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
      nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values (%L, {ANNEE}, now(), %L, 'tresorerie', 0, 0, 0, 0, repeat('c', 64), '{}'::jsonb);$q$, d, chef);
  -- 2024 réinséré comme le fait la restauration (sous le rôle de l'API) : aucun filet ne le juge.
  restauree_2024 := format($q$select set_config('request.jwt.claims', json_build_object('sub', %L, 'role', 'authenticated')::text, true);
      set local role authenticated; %s reset role;$q$, chef, replace(valide, '{ANNEE}', '2024'));
  -- Un état que les gardes refusent, posé en passant outre (le super-utilisateur).
  replique := $q$select set_config('session_replication_role', 'replica', true); {ORDRE} select set_config('session_replication_role', 'origin', true);$q$;
  -- Les lignes de 2025 numérotées par écriture (la date, puis la source), un libellé par compte ; les à-nouveaux de 2025.
  valider_2025 := format($q$select valider_exercice(%1$L, 2025,
      (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'journal', 'OD', 'numero', x.n, 'piece_ref', 'P' || x.n,
              'piece_date', x.date, 'compte_lib', 'Compte ' || x.compte)), '[]'::jsonb)
         from (select e.id, e.date, e.compte, dense_rank() over (order by e.date, coalesce(e.sortie_id, e.immobilisation_id)) as n
                 from ecritures_brouillon e where e.dossier_id = %1$L and e.date between '2025-01-01' and '2025-12-31') x),
      (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'compte_lib', 'Compte ' || a.compte, 'ecriture_lib', 'À-nouveaux')), '[]'::jsonb)
         from (select id, compte from a_nouveaux where dossier_id = %1$L and date between '2025-01-01' and '2025-12-31'
               union all select id, compte from soldes_reportes where dossier_id = %1$L and date = '2025-01-01') a),
      '{}'::jsonb)$q$, d);
  verif_2025 := format($q$select count(*)::text from exercices_valides where dossier_id = %L and annee = 2025$q$, d);
  base := dossier || nature || bien5;

  -- ══ SV-B. De bout en bout, par valider_exercice ══
  issue := pg_temp.joue(base || sortie25 || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B1. l''écriture juste, du jour de la sortie : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(base || sortie25, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B2. sans écriture : l''appel rend, la fin de la transaction refuse, « à écrire »', issue, issue = fin || pas_ecrite);
  issue := pg_temp.joue(base || sortie25 || replace(replace(replace(replace(lignes, '{DATE}', '2025-07-01'), '{DOT}', '300.01'), '{CUM}', '1500.01'), '{VNC}', '1499.99'),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B3. équilibrée mais fausse d''un centime sur la dotation : « à réécrire »', issue, issue = fin || ne_suit_plus);
  issue := pg_temp.joue(dossier || nature || replace(replace(replace(replace(bien, '{DUREE}', '4'), '{NATURE}', quote_literal(n)), '{CUMUL}', 'null'), '{AU}', 'null')
      || sortie25 || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B4. le bien sur quatre ans, l''écriture de cinq : « à réécrire »', issue, issue = fin || ne_suit_plus);
  issue := pg_temp.joue(base || sortie25 || replace(juste, '2025-07-01', '2025-06-30'), valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B5. les bons montants, datés de la veille : « à réécrire »', issue, issue = fin || ne_suit_plus);
  issue := pg_temp.joue(base || sortie25 || juste || dotation_2025, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B6. la dotation du 31/12/2025 encore écrite à côté de l''écriture juste : refusée, l''année nommée', issue, issue = fin || dotation_ecrite);
  -- Un bien sans nature ne se sort plus (la garde de la n° 26, 06/12/2026), et sa nature ne se retire plus sous une sortie (la n° 34) :
  -- l'état se pose en passant outre les gardes.
  issue := pg_temp.joue(base || sortie25
      || replace(replique, '{ORDRE}', format($q$update immobilisations set nature_id = null where id = %L;$q$, b)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B7. le bien sans nature (retirée en passant outre les gardes) : refusée, la nature dite', issue, issue = fin || sans_nature);
  issue := pg_temp.joue(base || sortie25 || juste
      || replace(replique, '{ORDRE}', format($q$update immobilisations set nature_id = '5e080000-0000-4000-8000-0000000000ff' where id = %L;$q$, b)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B8. la nature introuvable (posée en passant outre la clé étrangère) : refusée', issue, issue = fin || introuvable);
  issue := pg_temp.joue(base || replace(replace(sortie, '{DATE}', '2026-03-01'), '{DEDUITS}', 'null') || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B9. la sortie reportée au 01/03/2026, son écriture encore datée du 01/07/2025 : refusée, les deux jours dits, '
      || case when avec50 then 'le remède adouci (la préparée 50 en base)' else 'le remède d''hier (la préparée 50 EN ATTENTE)' end,
    issue, issue = fin || reportee);
  issue := pg_temp.joue(base || sortie25 || juste
      || replace(replique, '{ORDRE}', format($q$update immobilisations set date_acquisition = '2025-08-01' where id = %L;$q$, b)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B10. le bien acquis après sa sortie (changé en passant outre les gardes) : refusée', issue, issue = fin || avant_acquisition);
  issue := pg_temp.joue(base || sortie25 || juste
      || replace(replique, '{ORDRE}', format($q$update immobilisations set cumul_repris = 1800, cumul_repris_au = '2025-12-31' where id = %L;$q$, b)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B11. un cumul repris arrêté après la sortie : refusée', issue, issue = fin || pas_apres_cumul);
  issue := pg_temp.joue(dossier || nature || replace(replace(replace(replace(bien, '{DUREE}', '5'), '{NATURE}', quote_literal(n)), '{CUMUL}', '1200'), '{AU}', '''2024-12-31''')
      || replace(an, '{DATE}', '2025-01-01') || replace(replace(sortie, '{DATE}', '2025-07-01'), '{DEDUITS}', '500') || juste
      || replace(replique, '{ORDRE}', format($q$update sorties_d_immobilisations set deduits_du_cumul_repris = 1300 where id = %L;$q$, s)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B12. une part déduite (1 300 €) plus grande que le cumul repris (1 200 €) : refusée', issue, issue = fin || deduits);
  issue := pg_temp.joue(dossier || nature || replace(replace(replace(replace(bien, '{DUREE}', '5'), '{NATURE}', quote_literal(n)), '{CUMUL}', '1200'), '{AU}', '''2024-12-31''')
      || sortie25 || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B13. un cumul repris sans balance reprise : refusée', issue, issue = fin || cumul_sans_ouverture);
  issue := pg_temp.joue(dossier || nature || replace(replace(replace(replace(bien, '{DUREE}', '5'), '{NATURE}', quote_literal(n)), '{CUMUL}', '600'), '{AU}', '''2023-12-31''')
      || replace(an, '{DATE}', '2025-01-01') || sortie25 || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-B14. un cumul repris au 31/12/2023 pour une ouverture au 01/01/2025 : refusée, les deux jours dits', issue, issue = fin || cumul_hors_ouverture);

  -- ══ SV-C. Hors de ce cas, comme hier ══
  issue := pg_temp.joue(base || replace(an, '{DATE}', '2025-09-01') || sortie25, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-C1. une sortie d''avant l''ouverture (01/09/2025), sans écriture : rien d''attendu, 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(base || replace(an, '{DATE}', '2025-09-01') || sortie25 || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-C2. la même avec une écriture : « à retirer »', issue, issue = fin || plus_rien);
  issue := pg_temp.joue(base || replace(replace(sortie, '{DATE}', '2026-03-01'), '{DEDUITS}', 'null'), valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-C3. une sortie de 2026, sans écriture : hors de l''exercice, 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(base || replace(replace(sortie, '{DATE}', '2024-07-01'), '{DEDUITS}', 'null') || restauree_2024, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-C4. une sortie de 2024, exercice validé, sans écriture : elle ne se juge plus, 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(dossier || nature || replace(replace(replace(replace(bien, '{DUREE}', '5'), '{NATURE}', quote_literal(n)), '{CUMUL}', '1200'), '{AU}', '''2024-12-31''')
      || replace(an, '{DATE}', '2025-01-01') || sortie25 || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('SV-C5. un cumul repris (1 200 € au 31/12/2024) celui de l''ouverture : le plan continué, l''écriture juste, 2025 se valide', issue, issue = valide_ok);

  -- ══ SV-D. Qui est jugé ══
  issue := pg_temp.joue(base || sortie25, replace(valide, '{ANNEE}', '2025'), 'proprietaire', null);
  perform pg_temp.verdict('SV-D1. la ligne de 2025 insérée hors de la RLS, comme valider_exercice : jugée, refusée à la fin', issue, issue = fin || pas_ecrite);
  issue := pg_temp.joue(base || sortie25, replace(valide, '{ANNEE}', '2025'), 'chef', verif_2025);
  perform pg_temp.verdict('SV-D2. la restauration (sous le rôle de l''API) ne se rejuge pas : 2025 réinséré sans écriture', issue, issue = valide_ok);

  -- ══ Les mutations ══
  issue := pg_temp.mute('create or replace function public.garder_sorties_a_la_validation() returns trigger language plpgsql security definer set search_path = public as $f$ begin return null; end $f$',
    base || sortie25, valider_2025, 'chef');
  insert into sv_mutation (mutation, observe, mord) values ('M1 — le filet ne juge rien : la sortie sans écriture passe (SV-B2)', issue, issue like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_sorties_a_la_validation()'::regprocedure),
      'and not exists (select 1 from public.ecritures_brouillon e where e.sortie_id = v_sortie.id and e.date <> v_sortie.date_sortie)', ''),
    base || sortie25 || replace(juste, '2025-07-01', '2025-06-30'), valider_2025, 'chef');
  insert into sv_mutation (mutation, observe, mord) values ('M2 — sans la date : l''écriture datée de la veille passe (SV-B5)', issue, issue like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_sorties_a_la_validation()'::regprocedure),
      'x.annee < new.annee and x.annee = extract(year from s.date_sortie)::integer', 'false'),
    base || replace(replace(sortie, '{DATE}', '2024-07-01'), '{DEDUITS}', 'null') || restauree_2024, valider_2025, 'chef');
  insert into sv_mutation (mutation, observe, mord) values ('M3 — les années validées jugées encore : la sortie de 2024 retient 2025 (SV-C4)', issue, issue not like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_sorties_a_la_validation()'::regprocedure),
      'or exists (select 1 from public.ecritures_brouillon e where e.sortie_id = s.id and e.date between v_debut and v_fin)', 'or false'),
    base || replace(replace(sortie, '{DATE}', '2026-03-01'), '{DEDUITS}', 'null') || juste, valider_2025, 'chef');
  insert into sv_mutation (mutation, observe, mord) values ('M4 — sans les sorties reportées : l''écriture de 2025 d''une sortie de 2026 se fige (SV-B9)', issue, issue like 'OK%');
  issue := pg_temp.mute('drop trigger exercices_valides_sorties_ecrites on public.exercices_valides; '
      || 'create constraint trigger exercices_valides_sorties_ecrites after insert on public.exercices_valides deferrable initially deferred for each row execute function public.garder_sorties_a_la_validation()',
    base || sortie25, replace(valide, '{ANNEE}', '2025'), 'chef');
  insert into sv_mutation (mutation, observe, mord) values ('M5 — sans la condition sur le rôle : la restauration se rejuge et se refuse (SV-D2)', issue, issue not like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_sorties_a_la_validation()'::regprocedure),
      '(v_compte_cedees, ''debit'', v_valeur - v_pratiques)', '(v_compte_cedees, ''debit'', v_valeur - v_au_debut)'),
    base || sortie25 || juste, valider_2025, 'chef');
  insert into sv_mutation (mutation, observe, mord) values ('M6 — la composition faussée (la valeur nette au 1er janvier) : l''écriture juste se refuse (SV-B1)', issue, issue not like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_sorties_a_la_validation()'::regprocedure),
      'if v_reste is not null then', 'if false then'),
    base || sortie25 || juste || dotation_2025, valider_2025, 'chef');
  insert into sv_mutation (mutation, observe, mord) values ('M7 — sans le refus de la dotation encore écrite : l''année compterait deux dotations (SV-B6)', issue, issue like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_sorties_a_la_validation()'::regprocedure),
      'if v_sortie.date_sortie < v_immo.date_acquisition then', 'if false then'),
    base || sortie25 || juste || replace(replique, '{ORDRE}', format($q$update immobilisations set date_acquisition = '2025-08-01' where id = %L;$q$, b)),
    valider_2025, 'chef');
  insert into sv_mutation (mutation, observe, mord) values ('M8 — sans le refus d''avant l''acquisition : la base ne dit plus pourquoi (SV-B10)', issue, issue is distinct from fin || avant_acquisition);
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_sorties_a_la_validation()'::regprocedure),
      'elsif v_immo.cumul_repris_au is not null', 'elsif false'),
    dossier || nature || replace(replace(replace(replace(bien, '{DUREE}', '5'), '{NATURE}', quote_literal(n)), '{CUMUL}', '600'), '{AU}', '''2023-12-31''')
      || replace(an, '{DATE}', '2025-01-01') || sortie25 || juste, valider_2025, 'chef');
  insert into sv_mutation (mutation, observe, mord) values ('M9 — sans le refus du cumul repris hors de l''ouverture : la base ne dit plus pourquoi (SV-B14)', issue, issue is distinct from fin || cumul_hors_ouverture);
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_sorties_a_la_validation()'::regprocedure),
      'if v_ouverture is not null and v_sortie.date_sortie < v_ouverture then', 'if false then'),
    base || replace(an, '{DATE}', '2025-09-01') || sortie25, valider_2025, 'chef');
  insert into sv_mutation (mutation, observe, mord) values ('M10 — une sortie d''avant l''ouverture attendue quand même : 2025 se refuse (SV-C1)', issue, issue not like 'OK%');
  if avec50 then
    issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_sorties_a_la_validation()'::regprocedure),
        'ramener la sortie à une date passée pour la réécrire, ou la retirer depuis l''''onglet Immobilisations puis la ressaisir',
        'retirer la sortie depuis l''''onglet Immobilisations, puis la ressaisir'),
      base || replace(replace(sortie, '{DATE}', '2026-03-01'), '{DEDUITS}', 'null') || juste, valider_2025, 'chef');
    insert into sv_mutation (mutation, observe, mord) values ('M11 — la préparée 50 rendue au remède d''hier : SV-B9 le voit (SORTIE-MSG)', issue, issue is distinct from fin || reportee);
  end if;
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from sv_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from sv_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from sv_verdict) || ' en faute / ' || (select count(*) from sv_verdict) || ' ; '
  || (select count(*) filter (where mord) from sv_mutation) || ' mutations sur ' || (select count(*) from sv_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
