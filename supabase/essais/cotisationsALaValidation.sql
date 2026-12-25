-- ESSAI DU FILET DES COTISATIONS À LA VALIDATION (VALID-COTIS-Q1 ; la n° 59 `cotisations_a_la_validation`, appliquée par l'outil le
-- 19/12/2026, en production depuis (329) : supabase/schema/20261219160713_cotisations_a_la_validation.sql ; son retour :
-- supabase/preparees/retour/). Le défaut, montré par la répétition en base du 19/12/2026
-- (outils/repetition/enBase.mts, la variante c1) : une échéance rapprochée dont l'écriture ne porte plus ses parts se validait.
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un dossier, des échéances, des mouvements, des écritures et des exercices validés fictifs,
-- simule la fin de la transaction en rendant les contraintes immédiates, passe outre des gardes (`session_replication_role`) pour
-- poser des états qu'elles refusent, et falsifie la fonction et le déclencheur du filet. Joué ENTIER, en une transaction qui
-- s'annule (`begin` … `rollback`), par psql sous le super-utilisateur, sans option de transaction unique :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/cotisationsALaValidation.sql
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. À rejouer après toute migration qui touche
-- `valider_exercice`, `rapprocher_cotisation`, `compte_de_banque_du_mouvement`, `compte_du_role`, `cotisations_declarees`,
-- `lignes_bancaires` ou les déclencheurs de `exercices_valides`.
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `59c00000-0000-4000-8000`), en trésorerie sauf dit, sans
-- plan (les comptes des rôles à leur défaut : 512000, 646000, 108000, 637800), posé dans la sous-transaction de chaque contrôle :
-- une échéance du 05/03/2025 appelée 500 €, dont 60 € de CSG-CRDS et 20 € de part « autres impôts », et le prélèvement du
-- 05/03/2025 de 500 € qui la paie, rapproché ; son écriture juste : 512000 C 500, 646000 D 420, 108000 D 60, 637800 D 20.
-- `valider_exercice` (2025) s'appelle sous le chef du cabinet, ses lignes numérotées par écriture, puis la fin de la transaction
-- se simule (`set constraints all immediate`) : le filet, différé, juge alors.
-- Ce qu'il juge :
--   CV-A. le catalogue : un déclencheur de contrainte AFTER INSERT par ligne, différé, sa condition sur le rôle courant, entre les
--         filets de la banque et celui des sorties ; la fonction en definer, son chemin posé, exécutable par aucun rôle de l'API ;
--   CV-B. de bout en bout : l'écriture juste — 2025 se valide ; sans écriture, l'échéance modifiée après coup (la variante c1),
--         fausse d'un centime, datée de la veille, une ligne de trop, en engagement l'écriture de la trésorerie, la jambe de banque
--         au 512 du rôle quand le mouvement est d'un compte au 512 propre, l'échéance réunie dont l'écriture n'a pas suivi — l'appel
--         rend, la fin de la transaction refuse, aux mots du filet ; et chaque raison d'un rapprochement qui ne peut pas s'écrire ;
--         et l'écriture laissée en 2025 par un mouvement porté en 2026, ou en 2024 sans exercice validé avant (sa date changée
--         après son écriture : la relecture adverse du 19/12/2026, F4) ;
--   CV-C. hors de ce cas, 2025 se valide comme hier : une échéance payée depuis le compte personnel, un mouvement de 2026, un
--         mouvement de 2024 (exercice validé), un remboursement, un prélèvement mixte (une part de régularisation signée), une
--         échéance faite toute de CSG-CRDS et de part, l'engagement, un compte au 512 propre, une échéance d'un autre montant que
--         son mouvement, une échéance réunie réécrite, l'écriture laissée en 2025 par un mouvement de 2024 figé par une
--         validation (rien ne le réécrit plus) ;
--   CV-D. qui est jugé : la ligne qu'insère le propriétaire (comme `valider_exercice`, en definer) ; jamais celle que la
--         restauration réinsère sous le rôle de l'API.
-- Puis des MUTATIONS de la fonction et du déclencheur, chacune dans une sous-transaction annulée, qui doivent faire virer un
-- contrôle au rouge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien.

begin;

create temp table cv_verdict (rang serial, controle text, observe text, ok boolean);
create temp table cv_mutation (rang serial, mutation text, observe text, mord boolean);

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
  insert into cv_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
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

-- Remplace dans un texte chaque marque par sa valeur, par paires.
create function pg_temp.avec(p_texte text, variadic p_paires text[]) returns text language plpgsql as $$
declare
  v text := p_texte;
begin
  for i in 1 .. coalesce(array_length(p_paires, 1), 0) / 2 loop
    v := replace(v, p_paires[2 * i - 1], p_paires[2 * i]);
  end loop;
  return v;
end $$;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant text := '59c00000-0000-4000-8000-0000000000d1';
  c constant text := '59c00000-0000-4000-8000-0000000000c1';
  l constant text := '59c00000-0000-4000-8000-0000000000a1';
  b constant text := '59c00000-0000-4000-8000-0000000000b2';
  fin constant text := 'la fin de la transaction : 23514 ';
  valide_ok constant text := 'OK 1';
  dossier text; echeance text; mouvement text; ecriture text; second_compte text; replique text; valide text; restauree_2024 text;
  valider_2025 text; verif_2025 text; t text; e text; juste text; j1 text; issue text; inventaire text;
  -- Les mots de la base.
  manque constant text := 'L''écriture de l''échéance de cotisation du 05/03/2025, payée par le mouvement du 05/03/2025 (500,00 €), manque : l''écrire depuis l''onglet Cotisations avant la validation de l''exercice 2025.';
  pas_a_jour constant text := 'L''écriture de l''échéance de cotisation du 05/03/2025, payée par le mouvement du 05/03/2025 (500,00 €), n''est plus à jour : l''écrire depuis l''onglet Cotisations avant la validation de l''exercice 2025.';
  pas_a_jour_800 constant text := 'L''écriture de l''échéance de cotisation du 05/03/2025, payée par le mouvement du 05/03/2025 (800,00 €), n''est plus à jour : l''écrire depuis l''onglet Cotisations avant la validation de l''exercice 2025.';
  refuse constant text := 'Le rapprochement de l''échéance de cotisation du 05/03/2025 et du mouvement du 05/03/2025 (500,00 €) ne peut pas s''écrire — {RAISON} : l''annuler dans l''onglet Banque, ou corriger l''échéance, avant la validation de l''exercice 2025.';
begin
  if to_regprocedure('public.garder_cotisations_a_la_validation()') is null then
    perform pg_temp.verdict('0. EN ATTENTE de la migration cotisations_a_la_validation (VALID-COTIS-Q1, n° 59)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    return;
  end if;

  -- ══ CV-A. Le catalogue ══
  perform pg_temp.verdict('CV-A1. un déclencheur de contrainte AFTER INSERT par ligne, différé, actif, sous condition',
    (select pg_get_triggerdef(t.oid) from pg_trigger t
      where t.tgrelid = 'public.exercices_valides'::regclass and t.tgname = 'exercices_valides_releves_des_cotisations'),
    exists (select 1 from pg_trigger t where t.tgrelid = 'public.exercices_valides'::regclass
             and t.tgname = 'exercices_valides_releves_des_cotisations' and t.tgtype = 5 and t.tgenabled = 'O'
             and t.tgconstraint <> 0 and t.tgdeferrable and t.tginitdeferred
             and pg_get_triggerdef(t.oid) like '% WHEN ((CURRENT_USER <> ''authenticated''::name)) %'
             and t.tgfoid = 'public.garder_cotisations_a_la_validation()'::regprocedure));
  perform pg_temp.verdict('CV-A2. la fonction en definer, son chemin posé, exécutable par aucun rôle de l''API',
    (select case when prosecdef then 'definer' else 'invoker' end || ' ' || coalesce(array_to_string(proconfig, ','), '')
       from pg_proc where oid = 'public.garder_cotisations_a_la_validation()'::regprocedure),
    exists (select 1 from pg_proc where oid = 'public.garder_cotisations_a_la_validation()'::regprocedure
             and prosecdef and proconfig @> array['search_path=public'])
      and not has_function_privilege('anon', 'public.garder_cotisations_a_la_validation()', 'execute')
      and not has_function_privilege('authenticated', 'public.garder_cotisations_a_la_validation()', 'execute')
      and not has_function_privilege('service_role', 'public.garder_cotisations_a_la_validation()', 'execute'));
  perform pg_temp.verdict('CV-A3. les déclencheurs différés de exercices_valides, dans l''ordre où ils tirent : la banque (261, 264), les cotisations, puis les sorties',
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.exercices_valides'::regclass and not t.tgisinternal and t.tgdeferrable),
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.exercices_valides'::regclass and not t.tgisinternal and t.tgdeferrable)
      = 'exercices_valides_ouverture_suivante,exercices_valides_releves_de_la_banque_partagee,exercices_valides_releves_des_cotisations'
        -- La préparée n° 75 en base (VALID-RAPP-Q1, `rapprochements_des_pieces_a_la_validation`), le filet des pièces avant les sorties.
        || case when to_regprocedure('public.garder_rapprochements_des_pieces_a_la_validation()') is null then '' else ',exercices_valides_releves_des_pieces' end
        || ',exercices_valides_sorties_ecrites');

  -- ══ Le jeu ══
  dossier := format($q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values (%L, 'ESSAI VALIDCOTIS', %L, '{MODE}', '455000');$q$, d, cabinet);
  echeance := format($q$insert into cotisations_declarees (id, dossier_id, echeance, montant_appele, montant_verse, montant_csg_crds,
      montant_autres_impots, nature, annee_payee, part_regularisation)
      values (%L, %L, '{ECH}', {APPELE}, {VERSE}, {CSG}, {PART}, {NATURE}, {ANNEE_PAYEE}, {REGUL});$q$, c, d);
  mouvement := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, cotisation_id, prelevement_personnel)
      values (%L, %L, {COMPTE}, '{DATE}', 'ESSAI VALIDCOTIS', {MONTANT}, 'rapprochee', %L, {PERSO});$q$, l, d, c);
  ecriture := format($q$insert into ecritures_brouillon (dossier_id, ligne_bancaire_id, date, compte, libelle, montant, sens, statut)
      select %L, %L, x.jour::date, x.compte, 'Cotisation', x.montant::numeric, x.sens, 'proposee'
        from (values {LIGNES}) as x(jour, compte, montant, sens);$q$, d, l);
  second_compte := format($q$insert into comptes_bancaires (dossier_id, libelle, principal) values (%1$L, 'Compte principal', true);
      insert into comptes_bancaires (id, dossier_id, libelle, compte, compte_propre_depuis) values (%2$L, %1$L, 'ESSAI VALIDCOTIS SECOND', '512100', '2025-01-01');$q$, d, b);
  -- Un état que les gardes refusent, posé en passant outre (le super-utilisateur).
  replique := $q$select set_config('session_replication_role', 'replica', true); {ORDRE} select set_config('session_replication_role', 'origin', true);$q$;
  valide := format($q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
      nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values (%L, {ANNEE}, now(), %L, 'tresorerie', 0, 0, 0, 0, repeat('c', 64), '{}'::jsonb);$q$, d, chef);
  -- 2024 réinséré comme le fait la restauration (sous le rôle de l'API) : aucun filet ne le juge.
  restauree_2024 := format($q$select set_config('request.jwt.claims', json_build_object('sub', %L, 'role', 'authenticated')::text, true);
      set local role authenticated; %s reset role;$q$, chef, replace(valide, '{ANNEE}', '2024'));
  -- Les lignes de 2025 numérotées par écriture (la date, puis le mouvement ou l'échéance), un libellé par compte ; la 2035 en
  -- trésorerie, aucune en engagement.
  valider_2025 := format($q$select valider_exercice(%1$L, 2025,
      (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'journal', 'OD', 'numero', x.n, 'piece_ref', 'P' || x.n,
              'piece_date', x.date, 'compte_lib', 'Compte ' || x.compte)), '[]'::jsonb)
         from (select e.id, e.date, e.compte, dense_rank() over (order by e.date, coalesce(e.ligne_bancaire_id, e.cotisation_id)) as n
                 from ecritures_brouillon e where e.dossier_id = %1$L and e.date between '2025-01-01' and '2025-12-31') x),
      '[]'::jsonb,
      (select case when d.mode_comptable = 'tresorerie' then '{}'::jsonb end from dossiers d where d.id = %1$L))$q$, d);
  verif_2025 := format($q$select count(*)::text from exercices_valides where dossier_id = %L and annee = 2025$q$, d);
  -- La validation qui connaît l'inventaire (INV3, préparée n° 17) : un exercice d'engagement ne se valide que son inventaire
  -- déclaré (INV-Q9 (A)) ; déclaré ici par la porte que sa garde ouvre au dossier, comme validationExercice.sql le déclare. Sans
  -- la migration, rien : les jeux d'engagement le portent, pour que le filet des cotisations soit le seul jugé.
  inventaire := format($q$do $inv3$ begin
      if to_regclass('public.inventaires_declares') is not null then
        perform set_config('jd.inventaire_declare', %1$L, true);
        insert into inventaires_declares (dossier_id, exercice, declare_par) values (%1$L, 2025, %2$L);
        perform set_config('jd.inventaire_declare', '', true);
      end if;
    end $inv3$;$q$, d, chef);

  -- Le jeu d'ordinaire : le dossier en trésorerie, l'échéance de 500 € (60 de CSG-CRDS, 20 de part), le prélèvement qui la paie.
  t := pg_temp.avec(dossier, '{MODE}', 'tresorerie')
    || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
         '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
    || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '-500', '{PERSO}', 'false');
  j1 := $q$('2025-03-05', '512000', 500, 'credit'), ('2025-03-05', '646000', 420, 'debit'), ('2025-03-05', '108000', 60, 'debit'), ('2025-03-05', '637800', 20, 'debit')$q$;
  juste := pg_temp.avec(ecriture, '{LIGNES}', j1);

  -- ══ CV-B. De bout en bout, par valider_exercice ══
  issue := pg_temp.joue(t || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B1. l''écriture juste, du jour du mouvement : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B2. rapprochée sans écriture : l''appel rend, la fin de la transaction refuse, l''écriture « manque »', issue, issue = fin || manque);
  issue := pg_temp.joue(t || juste || format($q$update cotisations_declarees set montant_verse = 540, montant_csg_crds = 100 where id = %L;$q$, c),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B3. l''échéance modifiée après coup (+40 € de versé, tous de CSG-CRDS : la variante c1), son écriture laissée : « n''est plus à jour »', issue, issue = fin || pas_a_jour);
  issue := pg_temp.joue(t || pg_temp.avec(ecriture, '{LIGNES}', replace(replace(j1, '''646000'', 420', '''646000'', 419.99'), '''108000'', 60', '''108000'', 60.01')),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B4. équilibrée mais fausse d''un centime entre la cotisation et la CSG-CRDS : « n''est plus à jour »', issue, issue = fin || pas_a_jour);
  issue := pg_temp.joue(t || pg_temp.avec(ecriture, '{LIGNES}', replace(j1, '2025-03-05', '2025-03-04')), valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B5. les bons montants, datés de la veille : « n''est plus à jour »', issue, issue = fin || pas_a_jour);
  issue := pg_temp.joue(t || pg_temp.avec(ecriture, '{LIGNES}', j1 || $q$, ('2025-03-05', '637800', 20, 'debit'), ('2025-03-05', '512000', 20, 'credit')$q$),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B6. une ligne de part et une de banque de trop, équilibrées : « n''est plus à jour »', issue, issue = fin || pas_a_jour);
  issue := pg_temp.joue(pg_temp.avec(t, '''tresorerie''', '''engagement''') || inventaire || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B7. en engagement, l''écriture de la trésorerie (la CSG-CRDS séparée) : « n''est plus à jour »', issue, issue = fin || pas_a_jour);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie') || second_compte
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', quote_literal(b), '{DATE}', '2025-03-05', '{MONTANT}', '-500', '{PERSO}', 'false') || juste,
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B8. le mouvement d''un compte au 512 propre (512100), la jambe de banque au 512 du rôle : « n''est plus à jour »', issue, issue = fin || pas_a_jour);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '800', '{VERSE}', 'null', '{CSG}', '100', '{PART}', 'null',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '-800', '{PERSO}', 'false')
      || pg_temp.avec(ecriture, '{LIGNES}', $q$('2025-03-05', '512000', 800, 'credit'), ('2025-03-05', '646000', 740, 'debit'), ('2025-03-05', '108000', 60, 'debit')$q$),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B9. l''échéance réunie (800 €, 100 de CSG-CRDS), l''écriture de la seule gardée (60) : « n''est plus à jour »', issue, issue = fin || pas_a_jour_800);
  -- Les raisons d'un rapprochement qui ne peut pas s'écrire, dans l'ordre de l'écran ; l'écriture juste posée à côté ne change rien.
  issue := pg_temp.joue(replace(t, ', 60, 20, null', ', 600, 20, null') || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B10. la CSG-CRDS (600 €) au-delà du mouvement : « ne peut pas s''écrire », la raison dite', issue,
    issue = fin || replace(refuse, '{RAISON}', 'sa CSG-CRDS dépasse le mouvement'));
  issue := pg_temp.joue(replace(t, '''2025-03-05'', ''ESSAI VALIDCOTIS'', -500', '''2025-03-05'', ''ESSAI VALIDCOTIS'', 500') || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B11. un encaissement rapproché d''un appel : « ne peut pas s''écrire »', issue,
    issue = fin || replace(refuse, '{RAISON}', 'un encaissement ne paie pas un appel de cotisation'));
  issue := pg_temp.joue(replace(t, ', 60, 20, null', ', 60, 20.005, null') || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B12. une part au millième : « ne peut pas s''écrire »', issue,
    issue = fin || replace(refuse, '{RAISON}', 'sa part « autres impôts » n''est pas au centime'));
  issue := pg_temp.joue(replace(t, ', 60, 20, null', ', 60.005, 20, null') || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B13. une CSG-CRDS au millième : « ne peut pas s''écrire »', issue,
    issue = fin || replace(refuse, '{RAISON}', 'sa CSG-CRDS n''est pas au centime'));
  issue := pg_temp.joue(replace(t, ', 60, 20, null', ', 60, 450, null') || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B14. la CSG-CRDS et la part (510 €) au-delà du mouvement : « ne peut pas s''écrire »', issue,
    issue = fin || replace(refuse, '{RAISON}', 'sa CSG-CRDS et sa part « autres impôts » dépassent le mouvement'));
  issue := pg_temp.joue(replace(t, ', 60, 20, null', ', null, 600, null') || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B15. la part seule (600 €) au-delà du mouvement : « ne peut pas s''écrire »', issue,
    issue = fin || replace(refuse, '{RAISON}', 'sa part « autres impôts » dépasse le mouvement'));
  issue := pg_temp.joue(replace(t, '''2025-03-05'', 500, null', '''2025-03-05'', -500, null') || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B16. un prélèvement rapproché d''une échéance négative : « ne peut pas s''écrire »', issue,
    issue = fin || replace(refuse, '{RAISON}', 'un prélèvement ne paie pas une échéance négative, un remboursement'));
  issue := pg_temp.joue(replace(t, '''2025-03-05'', 500, null', '''2025-03-05'', 0, null'), valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B17. une échéance de zéro euro : « ne peut pas s''écrire »', issue,
    issue = fin || replace(refuse, '{RAISON}', 'une échéance de zéro euro ne se rapproche pas'));
  issue := pg_temp.joue(replace(t, '''2025-03-05'', ''ESSAI VALIDCOTIS'', -500', '''2025-03-05'', ''ESSAI VALIDCOTIS'', 0'),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B18. un mouvement de zéro euro : « ne peut pas s''écrire »', issue,
    issue = fin || replace(replace(refuse, '(500,00 €)', '(0,00 €)'), '{RAISON}', 'un mouvement de zéro euro n''a rien à écrire'));
  issue := pg_temp.joue(t || juste
      || replace(replique, '{ORDRE}', format($q$update cotisations_declarees set paiement_personnel_le = '2025-03-10' where id = %L;$q$, c)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B19. l''échéance aussi payée depuis le compte personnel (posé en passant outre les gardes) : « ne peut pas s''écrire »', issue,
    issue = fin || replace(refuse, '{RAISON}', 'l''échéance est aussi payée depuis le compte personnel'));
  -- La date du mouvement changée après son écriture, hors de l'exercice (aucun écran ne la change ; l'API le peut) : l'écriture
  -- laissée en 2025 se juge avec 2025 — sinon 2025 la figerait, et le mouvement, jugé avec son exercice, ne s'écrirait plus.
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2026-01-05', '{MONTANT}', '-500', '{PERSO}', 'false') || juste,
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B20. le mouvement porté au 05/01/2026 après son écriture du 05/03/2025 : « n''est plus à jour », le mouvement nommé à sa date', issue,
    issue = fin || replace(pas_a_jour, 'par le mouvement du 05/03/2025', 'par le mouvement du 05/01/2026'));
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2024-12-05', '{MONTANT}', '-500', '{PERSO}', 'false') || juste,
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-B21. le mouvement porté au 05/12/2024, aucun exercice validé avant 2025 : « n''est plus à jour »', issue,
    issue = fin || replace(pas_a_jour, 'par le mouvement du 05/03/2025', 'par le mouvement du 05/12/2024'));

  -- ══ CV-C. Hors de ce cas, comme hier ══
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || replace(replique, '{ORDRE}', pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
           || format($q$update cotisations_declarees set paiement_personnel_le = '2025-03-10' where id = %L;$q$, c)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C1. une échéance payée depuis le compte personnel, sans mouvement (ni écriture : le préalable de l''écran la retient) : ce filet ne la juge pas, 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-12-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2026-01-05', '{MONTANT}', '-500', '{PERSO}', 'false'),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C2. l''échéance de décembre 2025 prélevée le 05/01/2026, sans écriture : elle compte en 2026, 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2024-06-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2024-06-05', '{MONTANT}', '-500', '{PERSO}', 'false')
      || restauree_2024,
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C3. un prélèvement de 2024, exercice validé, sans écriture : il ne se juge plus, 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '-300', '{VERSE}', 'null', '{CSG}', '30', '{PART}', '10',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '300', '{PERSO}', 'false')
      || pg_temp.avec(ecriture, '{LIGNES}', $q$('2025-03-05', '512000', 300, 'debit'), ('2025-03-05', '646000', 260, 'credit'), ('2025-03-05', '108000', 30, 'credit'), ('2025-03-05', '637800', 10, 'credit')$q$),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C4. un remboursement (300 €, 30 de CSG-CRDS, 10 de part), crédité : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', '''provisionnelle''', '{ANNEE_PAYEE}', '2025', '{REGUL}', '-120')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '-500', '{PERSO}', 'false') || juste,
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C5. un prélèvement mixte (une part de régularisation de -120 € sur l''année d''avant) : elle n''entre pas dans l''écriture, 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '80', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '-80', '{PERSO}', 'false')
      || pg_temp.avec(ecriture, '{LIGNES}', $q$('2025-03-05', '512000', 80, 'credit'), ('2025-03-05', '108000', 60, 'debit'), ('2025-03-05', '637800', 20, 'debit')$q$),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C6. une échéance faite toute de CSG-CRDS et de part (80 €) : aucune ligne de cotisation, 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(t, '''tresorerie''', '''engagement''') || inventaire
      || pg_temp.avec(ecriture, '{LIGNES}', $q$('2025-03-05', '512000', 500, 'credit'), ('2025-03-05', '646000', 480, 'debit'), ('2025-03-05', '637800', 20, 'debit')$q$),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C7. en engagement, la CSG-CRDS dans la cotisation, la part à part : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie') || second_compte
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', quote_literal(b), '{DATE}', '2025-03-05', '{MONTANT}', '-500', '{PERSO}', 'false')
      || pg_temp.avec(ecriture, '{LIGNES}', replace(j1, '''512000''', '''512100''')),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C8. le mouvement d''un compte au 512 propre, la jambe de banque à son 512 (512100) : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(replace(t, '''2025-03-05'', 500, null', '''2025-03-05'', 500, 480') || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C9. l''échéance versée 480 € sur un prélèvement de 500 € : l''écriture porte le mouvement, 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '800', '{VERSE}', 'null', '{CSG}', '100', '{PART}', 'null',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '-800', '{PERSO}', 'false')
      || pg_temp.avec(ecriture, '{LIGNES}', $q$('2025-03-05', '512000', 800, 'credit'), ('2025-03-05', '646000', 700, 'debit'), ('2025-03-05', '108000', 100, 'debit')$q$),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C10. l''échéance réunie (800 €, 100 de CSG-CRDS), son écriture réécrite : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t || replace(juste, '''Cotisation''', '''Un autre libellé'''), valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C11. l''écriture juste sous un autre libellé : le libellé ne se compare pas, 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2024-06-05', '{MONTANT}', '-500', '{PERSO}', 'false') || juste
      || restauree_2024,
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('CV-C12. un mouvement de 2024 (exercice validé avant), son écriture laissée en 2025 : rien ne le réécrit plus, il ne se juge pas, 2025 se valide', issue, issue = valide_ok);

  -- ══ CV-D. Qui est jugé ══
  issue := pg_temp.joue(t, replace(valide, '{ANNEE}', '2025'), 'proprietaire', null);
  perform pg_temp.verdict('CV-D1. la ligne de 2025 insérée hors de la RLS, comme valider_exercice : jugée, refusée à la fin', issue, issue = fin || manque);
  issue := pg_temp.joue(t, replace(valide, '{ANNEE}', '2025'), 'chef', verif_2025);
  perform pg_temp.verdict('CV-D2. la restauration (sous le rôle de l''API) ne se rejuge pas : 2025 réinséré sans écriture', issue, issue = valide_ok);

  -- ══ Les mutations ══
  issue := pg_temp.mute('create or replace function public.garder_cotisations_a_la_validation() returns trigger language plpgsql security definer set search_path = public as $f$ begin return null; end $f$',
    t, valider_2025, 'chef');
  insert into cv_mutation (mutation, observe, mord) values ('M1 — le filet ne juge rien : la cotisation sans écriture passe (CV-B2)', issue, issue like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_cotisations_a_la_validation()'::regprocedure),
      'and not exists (select 1 from ecrites where ecrites.date <> v_paiement.date)', ''),
    t || pg_temp.avec(ecriture, '{LIGNES}', replace(j1, '2025-03-05', '2025-03-04')), valider_2025, 'chef');
  insert into cv_mutation (mutation, observe, mord) values ('M2 — sans la date : l''écriture datée de la veille passe (CV-B5)', issue, issue like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_cotisations_a_la_validation()'::regprocedure),
      'and (l.date between v_debut and v_fin', 'and (true'),
    pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-12-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2026-01-05', '{MONTANT}', '-500', '{PERSO}', 'false'),
    valider_2025, 'chef');
  insert into cv_mutation (mutation, observe, mord) values ('M3 — tous les exercices jugés : le prélèvement de 2026 retient 2025 (CV-C2)', issue, issue not like 'OK%');
  issue := pg_temp.mute('drop trigger exercices_valides_releves_des_cotisations on public.exercices_valides; '
      || 'create constraint trigger exercices_valides_releves_des_cotisations after insert on public.exercices_valides deferrable initially deferred for each row execute function public.garder_cotisations_a_la_validation()',
    t, replace(valide, '{ANNEE}', '2025'), 'chef');
  insert into cv_mutation (mutation, observe, mord) values ('M4 — sans la condition sur le rôle : la restauration se rejuge et se refuse (CV-D2)', issue, issue not like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_cotisations_a_la_validation()'::regprocedure),
      '(v_compte_cotisations, v_sens_compte, v_total - v_csg - v_impots)', '(v_compte_cotisations, v_sens_compte, v_total - v_impots)'),
    t || juste, valider_2025, 'chef');
  insert into cv_mutation (mutation, observe, mord) values ('M5 — la composition faussée (la CSG-CRDS gardée dans la cotisation) : l''écriture juste se refuse (CV-B1)', issue, issue not like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_cotisations_a_la_validation()'::regprocedure),
      'if v_raison is not null then', 'if false then'),
    replace(t, ', 60, 20, null', ', 600, 20, null') || juste, valider_2025, 'chef');
  insert into cv_mutation (mutation, observe, mord) values ('M6 — sans les raisons d''un rapprochement qui ne s''écrit pas : la base ne dit plus pourquoi (CV-B10)', issue,
    issue is distinct from fin || replace(refuse, '{RAISON}', 'sa CSG-CRDS dépasse le mouvement'));
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_cotisations_a_la_validation()'::regprocedure),
      'select compte, sens, montant from attendues except all select compte, sens, montant from ecrites',
      'select compte, sens from attendues except all select compte, sens from ecrites'),
    t || pg_temp.avec(ecriture, '{LIGNES}', replace(replace(j1, '''646000'', 420', '''646000'', 419.99'), '''108000'', 60', '''108000'', 60.01')),
    valider_2025, 'chef');
  insert into cv_mutation (mutation, observe, mord) values ('M7 — les montants hors de la comparaison : l''écriture fausse d''un centime passe (CV-B4)', issue, issue like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_cotisations_a_la_validation()'::regprocedure),
      'v_csg := case when v_mode = ''tresorerie'' and', 'v_csg := case when true and'),
    pg_temp.avec(t, '''tresorerie''', '''engagement''') || inventaire
      || pg_temp.avec(ecriture, '{LIGNES}', $q$('2025-03-05', '512000', 500, 'credit'), ('2025-03-05', '646000', 480, 'debit'), ('2025-03-05', '637800', 20, 'debit')$q$),
    valider_2025, 'chef');
  insert into cv_mutation (mutation, observe, mord) values ('M8 — la CSG-CRDS séparée en engagement : l''écriture juste de l''engagement se refuse (CV-C7)', issue, issue not like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_cotisations_a_la_validation()'::regprocedure),
      'v_banque := public.compte_de_banque_du_mouvement(v_paiement.id);', 'v_banque := public.compte_du_role(v_dossier, ''banque'');'),
    pg_temp.avec(dossier, '{MODE}', 'tresorerie') || second_compte
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', quote_literal(b), '{DATE}', '2025-03-05', '{MONTANT}', '-500', '{PERSO}', 'false')
      || pg_temp.avec(ecriture, '{LIGNES}', replace(j1, '''512000''', '''512100''')),
    valider_2025, 'chef');
  insert into cv_mutation (mutation, observe, mord) values ('M9 — la banque du rôle au lieu de celle du mouvement : le compte au 512 propre se refuse (CV-C8)', issue, issue not like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_cotisations_a_la_validation()'::regprocedure),
      'or (exists (select 1 from public.ecritures_brouillon e', 'or (false and exists (select 1 from public.ecritures_brouillon e'),
    pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2026-01-05', '{MONTANT}', '-500', '{PERSO}', 'false') || juste,
    valider_2025, 'chef');
  insert into cv_mutation (mutation, observe, mord) values ('M10 — seuls les mouvements datés de l''exercice : l''écriture laissée en 2025 par un mouvement porté en 2026 passe (CV-B20)', issue, issue like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_cotisations_a_la_validation()'::regprocedure),
      'and not (l.date < v_debut', 'and not (false and l.date < v_debut'),
    pg_temp.avec(dossier, '{MODE}', 'tresorerie')
      || pg_temp.avec(echeance, '{ECH}', '2025-03-05', '{APPELE}', '500', '{VERSE}', 'null', '{CSG}', '60', '{PART}', '20',
           '{NATURE}', 'null', '{ANNEE_PAYEE}', 'null', '{REGUL}', 'null')
      || pg_temp.avec(mouvement, '{COMPTE}', 'null', '{DATE}', '2024-06-05', '{MONTANT}', '-500', '{PERSO}', 'false') || juste
      || restauree_2024,
    valider_2025, 'chef');
  insert into cv_mutation (mutation, observe, mord) values ('M11 — le mouvement d''un exercice figé jugé aussi : 2025 se refuse sur ce que rien ne réécrit plus (CV-C12)', issue, issue not like 'OK%');
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from cv_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from cv_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from cv_verdict) || ' en faute / ' || (select count(*) from cv_verdict) || ' ; '
  || (select count(*) filter (where mord) from cv_mutation) || ' mutations sur ' || (select count(*) from cv_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
