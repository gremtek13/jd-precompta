-- ESSAI DU PAIEMENT DE LA DETTE REPRISE D'UN BIEN ACQUIS AVANT L'OUVERTURE (BIENREPRIS-Q1 (C) ; la n° 131
-- `paiement_de_la_dette_reprise`, EN PRODUCTION depuis le 29/12/2026, 344, collée : supabase/schema/20261226131000_paiement_de_la_dette_reprise.sql ; son retour :
-- supabase/preparees/retour/). Le défaut, établi le 25/12/2026 : la facture d'un bien repris, rapprochée d'un mouvement daté de
-- l'ouverture ou après, laisse ce mouvement sans écriture — ni la génération, ni le compte de bilan (les 40 lui sont refusés), ni
-- l'écriture libre (le 512 lui est refusé) ne l'écrivent.
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un dossier, des pièces, des biens, des à-nouveaux, des mouvements, des écritures et des
-- exercices validés fictifs, simule la fin de la transaction en rendant les contraintes immédiates, passe outre des gardes
-- (`session_replication_role`) pour poser un bien du registre et des lignes falsifiées, et falsifie la fonction et le filet. Joué
-- ENTIER, en une transaction qui s'annule (`begin` … `rollback`), par psql sous le super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/paiementDeLaDetteReprise.sql
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. À rejouer après toute migration qui touche
-- `ecrire_paiement_de_la_dette_reprise`, `garder_rapprochements_des_pieces_a_la_validation`, `valider_exercice`,
-- `compte_de_banque_du_mouvement`, `compte_du_role`, `a_nouveaux`, `immobilisations`, `lignes_bancaires` ou les déclencheurs de
-- `ecritures_brouillon` et de `exercices_valides`.
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `131c0000-0000-4000-8000`), en trésorerie sauf dit, sans
-- plan (512000 au rôle `banque`, 404000 au rôle `fournisseurs_immobilisations`) : la facture d'un mobilier de 1 200 € du
-- 15/12/2024, son bien acquis le même jour, une balance reprise au 01/01/2025 (512000 D 3 000, 404000 C 1 200, 108000 C 1 800), le
-- prélèvement du 20/01/2025 de 1 200 € rapproché de la facture ; son écriture juste : 404000 D 1 200, 512000 C 1 200.
-- Ce qu'il juge :
--   PD-A. le catalogue : la fonction sous la session de l'appelant, son chemin posé, au seul rôle connecté ; le filet en definer,
--         fermé à l'API ; les déclencheurs différés de `exercices_valides` inchangés ;
--   PD-B. le geste : l'écriture juste, rejouée sans doubler, en engagement, au 512 propre d'un second compte, puis validée ; le
--         remboursement d'un paiement ;
--   PD-C. ses refus, dans l'ordre de la fonction, aux mots que l'écran redit (src/lib/paiementDeLaDetteReprise.ts) ;
--   PD-D. le filet : sans l'écriture, ou fausse, 2025 se refuse à la fin de la transaction ; sans dette reprise au compte, hors de
--         l'exercice, avant l'ouverture, d'un bien qui n'est pas repris, ou réinséré par la restauration, rien ne change ; le jugement
--         de la n° 75 tient toujours ; la borne de la dette rejugée au 31 décembre (la relecture adverse du 25/12/2026) : la balance
--         reprise baissée ou vidée après un paiement, ou des remboursements sans paiement, retiennent 2025 ; la dette entière payée
--         en deux fois, non.
-- Puis des MUTATIONS, chacune dans une sous-transaction annulée, qui doivent faire virer un contrôle au rouge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien. Le verrou des paiements simultanés (`jd.dette_reprise`) ne se joue pas ici : il faut deux sessions, et
-- paiementDeLaDetteRepriseADeuxSessions.sql le joue.

begin;

create temp table pd_verdict (rang serial, controle text, observe text, ok boolean);
create temp table pd_mutation (rang serial, mutation text, observe text, mord boolean);

-- Joue un contrôle dans une sous-transaction annulée : le jeu sous le super-utilisateur, puis l'appel — sous le chef du cabinet
-- (`chef`, le rôle de l'API), sous un compte sans droit (`inconnu`) ou hors de la RLS (`proprietaire`) —, puis la fin de la
-- transaction simulée, puis la vérification. Rend « OK <vérification> », ou « <étape> : <sqlstate> <message> ».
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
    perform set_config('request.jwt.claims', json_build_object('sub',
      case when p_role = 'inconnu' then '131c0000-0000-4000-8000-00000000ffff' else 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162' end,
      'role', 'authenticated')::text, true);
    if p_role in ('chef', 'inconnu') then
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
  insert into pd_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

-- Une mutation : la falsification, puis le contrôle rejoué, dans une sous-transaction annulée ; rend l'issue du contrôle.
create function pg_temp.mute(p_falsification text, p_jeu text, p_appel text, p_role text, p_verif text) returns text language plpgsql as $$
declare
  v_issue text;
begin
  begin
    execute p_falsification;
    v_issue := pg_temp.joue(p_jeu, p_appel, p_role, p_verif);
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

-- L'appel du geste, l'écriture composée comme l'application la compose : la banque dans le sens du mouvement, la dette en face.
create function pg_temp.paie(p_ligne text, p_montant numeric, p_banque text, p_dette text) returns text language sql as $$
  select format('select public.ecrire_paiement_de_la_dette_reprise(%L, %L::jsonb);', p_ligne, jsonb_build_array(
    jsonb_build_object('compte', p_banque, 'sens', case when p_montant > 0 then 'debit' else 'credit' end, 'montant', abs(p_montant), 'libelle', 'ESSAI DETTE REPRISE'),
    jsonb_build_object('compte', p_dette, 'sens', case when p_montant > 0 then 'credit' else 'debit' end, 'montant', abs(p_montant), 'libelle', 'ESSAI DETTE REPRISE'))::text)
$$;

-- Le corps d'une fonction, une marque remplacée : la falsification d'une mutation.
create function pg_temp.corps(p_fonction text, p_avant text, p_apres text) returns text language plpgsql as $$
declare
  v_def text := pg_get_functiondef(to_regprocedure(p_fonction));
begin
  if strpos(v_def, p_avant) = 0 then
    raise exception 'Mutation sans ancre dans % : %', p_fonction, p_avant;
  end if;
  return replace(v_def, p_avant, p_apres);
end $$;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant text := '131c0000-0000-4000-8000-0000000000d1';
  p constant text := '131c0000-0000-4000-8000-0000000000e1';
  p2 constant text := '131c0000-0000-4000-8000-0000000000e2';
  l constant text := '131c0000-0000-4000-8000-0000000000a1';
  l2 constant text := '131c0000-0000-4000-8000-0000000000a2';
  b constant text := '131c0000-0000-4000-8000-0000000000b2';
  fonction constant text := 'public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb)';
  filet constant text := 'public.garder_rapprochements_des_pieces_a_la_validation()';
  fin constant text := 'la fin de la transaction : 23514 ';
  appel constant text := 'l''appel : ';
  valide_ok constant text := 'OK 1';
  juste_ok constant text := 'OK 404000 debit 1200.00, 512000 credit 1200.00';
  dossier text; nature text; piece text; bien text; ouvert text; ouvert_sans_dette text; mouvement text; lignes text;
  valide text; valider_2025 text; verif_2025 text; verif_l text; inventaire text; second_compte text;
  t text; te text; issue text; paie_l text;
  sans_ecriture constant text := 'L''exercice 2025 porte le mouvement du 20/01/2025 (1200,00 €), rapproché de la facture d''un bien acquis avant l''ouverture du dossier, sans l''écriture du paiement de sa dette reprise : l''écrire depuis la fiche du mouvement, ou annuler ce rapprochement, ou corriger la date d''acquisition du bien, avant la validation.';
  plus_juste constant text := 'L''exercice 2025 porte le mouvement du 20/01/2025 (1200,00 €), rapproché de la facture d''un bien acquis avant l''ouverture du dossier, dont l''écriture du paiement de la dette reprise ne fait plus son montant au compte du mouvement et à celui de la dette, à sa date : la réécrire depuis la fiche du mouvement avant la validation.';
  hors_dette constant text := 'L''exercice 2025 porte, au 31/12/2025, des paiements de la dette reprise au compte 404000 pour {PAYE} €, hors de la dette que la balance reprise y porte ({REPRISE} €) : corriger la balance reprise, ou annuler le rapprochement du paiement en trop, avant la validation.';
  -- Le paiement écrit DANS le jeu, sous le chef du cabinet (le jeu tourne sous le super-utilisateur).
  paie_au_jeu text;
begin
  if to_regprocedure(fonction) is null then
    perform pg_temp.verdict('0. EN ATTENTE de la migration paiement_de_la_dette_reprise (BIENREPRIS-Q1, n° 131)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    return;
  end if;

  -- ══ PD-A. Le catalogue ══
  perform pg_temp.verdict('PD-A1. la fonction sous la session de l''appelant, son chemin posé, exécutable par le seul rôle connecté (et le service)',
    (select case when prosecdef then 'definer' else 'invoker' end || ' ' || coalesce(array_to_string(proconfig, ','), '')
       from pg_proc where oid = to_regprocedure(fonction)),
    exists (select 1 from pg_proc where oid = to_regprocedure(fonction) and not prosecdef and proconfig @> array['search_path=public'])
      and has_function_privilege('authenticated', fonction, 'execute')
      and has_function_privilege('service_role', fonction, 'execute')
      and not has_function_privilege('anon', fonction, 'execute'));
  perform pg_temp.verdict('PD-A2. le filet en definer, son chemin posé, exécutable par aucun rôle de l''API',
    (select case when prosecdef then 'definer' else 'invoker' end || ' ' || coalesce(array_to_string(proconfig, ','), '')
       from pg_proc where oid = to_regprocedure(filet)),
    exists (select 1 from pg_proc where oid = to_regprocedure(filet) and prosecdef and proconfig @> array['search_path=public'])
      and not has_function_privilege('anon', filet, 'execute')
      and not has_function_privilege('authenticated', filet, 'execute')
      and not has_function_privilege('service_role', filet, 'execute'));
  perform pg_temp.verdict('PD-A3. les déclencheurs différés de exercices_valides inchangés : la 131 n''en pose aucun',
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.exercices_valides'::regclass and not t.tgisinternal and t.tgdeferrable),
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.exercices_valides'::regclass and not t.tgisinternal and t.tgdeferrable)
      = 'exercices_valides_ouverture_suivante,exercices_valides_releves_de_la_banque_partagee,exercices_valides_releves_des_cotisations,exercices_valides_releves_des_pieces,exercices_valides_sorties_ecrites');

  -- ══ Le jeu ══
  dossier := format($q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values (%L, 'ESSAI DETTE REPRISE', %L, '{MODE}', '455000');$q$, d, cabinet);
  nature := format($q$select set_config('session_replication_role', 'replica', true);
      insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut, ordre, compte_immobilisation)
        values ('131c0000-0000-4000-8000-0000000000c2', %L, 'ESSAI DETTE REPRISE', 3, 1, '218300');
      select set_config('session_replication_role', 'origin', true);$q$, d);
  piece := format($q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, date_piece, montant_ttc, montant_ht, montant_tva, tiers)
      values ('{PID}', %1$L, %1$L || '/essai-dette-{PID}.pdf', 'essai-dette.pdf', 'achat', 'validee', '{DATE_P}', {TTC}, {TTC}, 0, 'ESSAI DETTE REPRISE');$q$, d);
  bien := format($q$select set_config('session_replication_role', 'replica', true);
      insert into immobilisations (id, dossier_id, piece_id, nature_id, libelle, date_acquisition, valeur, duree_annees)
        values ('{BID}', %L, '{PID}', '131c0000-0000-4000-8000-0000000000c2', 'ESSAI DETTE REPRISE', '{ACQ}', {TTC}, 3);
      select set_config('session_replication_role', 'origin', true);$q$, d);
  ouvert := format($q$insert into a_nouveaux (dossier_id, date, compte, libelle, sens, montant, source_nom, source_empreinte)
      values (%1$L, '{OUVERTURE}', '512000', 'Banque', 'debit', 3000, 'essai-dette.csv', repeat('a', 64)),
             (%1$L, '{OUVERTURE}', '404000', 'Fournisseurs d''immobilisations', 'credit', {DETTE}, 'essai-dette.csv', repeat('a', 64)),
             (%1$L, '{OUVERTURE}', '108000', 'Exploitant', 'credit', 3000 - {DETTE}, 'essai-dette.csv', repeat('a', 64));$q$, d);
  ouvert_sans_dette := format($q$insert into a_nouveaux (dossier_id, date, compte, libelle, sens, montant, source_nom, source_empreinte)
      values (%1$L, '2025-01-01', '512000', 'Banque', 'debit', 3000, 'essai-dette.csv', repeat('a', 64)),
             (%1$L, '2025-01-01', '108000', 'Exploitant', 'credit', 3000, 'essai-dette.csv', repeat('a', 64));$q$, d);
  mouvement := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, piece_id)
      values ('{ID}', %L, {COMPTE}, '{DATE}', 'ESSAI DETTE REPRISE', {MONTANT}, '{STATUT_L}', {PIECE});$q$, d);
  -- Des lignes posées en passant outre les gardes (une écriture falsifiée, ou la génération d'une autre pièce).
  lignes := format($q$select set_config('session_replication_role', 'replica', true);
      insert into ecritures_brouillon (dossier_id, piece_id, ligne_bancaire_id, date, compte, libelle, montant, sens, statut)
        select %L, x.piece::uuid, nullif(x.ligne, '')::uuid, x.jour::date, x.compte, 'ESSAI DETTE REPRISE', x.montant::numeric, x.sens, x.statut
          from (values {LIGNES}) as x(piece, ligne, jour, compte, montant, sens, statut);
      select set_config('session_replication_role', 'origin', true);$q$, d);
  second_compte := format($q$insert into comptes_bancaires (dossier_id, libelle, principal) values (%1$L, 'Compte principal', true);
      insert into comptes_bancaires (id, dossier_id, libelle, compte, compte_propre_depuis) values (%2$L, %1$L, 'ESSAI DETTE SECOND', '512100', '2025-01-01');$q$, d, b);
  valide := format($q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
      nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values (%L, 2025, now(), %L, 'tresorerie', 0, 0, 0, 0, repeat('c', 64), '{}'::jsonb);$q$, d, chef);
  valider_2025 := format($q$select valider_exercice(%1$L, 2025,
      (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'journal', 'OD', 'numero', x.n, 'piece_ref', 'P' || x.n,
              'piece_date', x.date, 'compte_lib', 'Compte ' || x.compte)), '[]'::jsonb)
         from (select e.id, e.date, e.compte, dense_rank() over (order by e.date, e.piece_id) as n
                 from ecritures_brouillon e where e.dossier_id = %1$L and e.date between '2025-01-01' and '2025-12-31') x),
      (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'compte_lib', 'Compte ' || a.compte, 'ecriture_lib', 'Reprise')), '[]'::jsonb)
         from a_nouveaux a where a.dossier_id = %1$L and a.date between '2025-01-01' and '2025-12-31'),
      (select case when d.mode_comptable = 'tresorerie' then '{}'::jsonb end from dossiers d where d.id = %1$L))$q$, d);
  verif_2025 := format($q$select count(*)::text from exercices_valides where dossier_id = %L and annee = 2025$q$, d);
  verif_l := format($q$select string_agg(compte || ' ' || sens || ' ' || to_char(montant, 'FM9999990.00'), ', ' order by compte, sens)
      from ecritures_brouillon where dossier_id = %L and ligne_bancaire_id = '{ID}'$q$, d);
  inventaire := format($q$do $inv3$ begin
      if to_regclass('public.inventaires_declares') is not null then
        perform set_config('jd.inventaire_declare', %1$L, true);
        insert into inventaires_declares (dossier_id, exercice, declare_par) values (%1$L, 2025, %2$L);
        perform set_config('jd.inventaire_declare', '', true);
      end if;
    end $inv3$;$q$, d, chef);

  -- Le jeu de base : la facture du bien repris, son bien, la balance reprise au 01/01/2025 qui porte la dette, le prélèvement.
  t := pg_temp.avec(dossier, '{MODE}', 'tresorerie') || nature
    || pg_temp.avec(piece, '{PID}', p, '{DATE_P}', '2024-12-15', '{TTC}', '1200')
    || pg_temp.avec(bien, '{BID}', '131c0000-0000-4000-8000-0000000000c1', '{PID}', p, '{ACQ}', '2024-12-15', '{TTC}', '1200')
    || pg_temp.avec(ouvert, '{OUVERTURE}', '2025-01-01', '{DETTE}', '1200');
  te := replace(t, '''tresorerie''', '''engagement''') || inventaire;
  paie_l := pg_temp.paie(l, -1200, '512000', '404000');

  -- ══ PD-B. Le geste ══
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'chef', replace(verif_l, '{ID}', l));
  perform pg_temp.verdict('PD-B1. l''écriture juste : la dette reprise au débit, la banque au crédit, au mouvement et à sa facture', issue, issue = juste_ok);
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l || paie_l, 'chef', replace(verif_l, '{ID}', l));
  perform pg_temp.verdict('PD-B2. rejouée, l''écriture se remplace : deux lignes, jamais quatre', issue, issue = juste_ok);
  issue := pg_temp.joue(te || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'chef', replace(verif_l, '{ID}', l));
  perform pg_temp.verdict('PD-B3. en engagement, la même écriture', issue, issue = juste_ok);
  issue := pg_temp.joue(t || second_compte || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', quote_literal(b), '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    pg_temp.paie(l, -1200, '512100', '404000'), 'chef', replace(verif_l, '{ID}', l));
  perform pg_temp.verdict('PD-B4. un mouvement d''un second compte au 512 propre : la banque à son 512', issue, issue = 'OK 404000 debit 1200.00, 512100 credit 1200.00');
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l || valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-B5. le paiement écrit, 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-600', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(mouvement, '{ID}', l2, '{COMPTE}', 'null', '{DATE}', '2025-02-03', '{MONTANT}', '200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    pg_temp.paie(l, -600, '512000', '404000') || pg_temp.paie(l2, 200, '512000', '404000'), 'chef', replace(verif_l, '{ID}', l2));
  perform pg_temp.verdict('PD-B6. le remboursement d''un paiement : la banque au débit, la dette au crédit', issue, issue = 'OK 404000 credit 200.00, 512000 debit 200.00');

  -- ══ PD-C. Les refus, dans l'ordre de la fonction ══
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'inconnu', null);
  perform pg_temp.verdict('PD-C1. un compte sans droit sur le dossier', issue, issue = appel || '42501 Accès refusé à ce mouvement.');
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'non_rapprochee', '{PIECE}', 'null'),
    paie_l, 'chef', null);
  perform pg_temp.verdict('PD-C2. un mouvement qui n''est pas rapproché d''une pièce', issue, issue = appel || '22023 Ce mouvement n''est pas rapproché d''une pièce : il ne paie aucune dette reprise.');
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '0', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'chef', null);
  perform pg_temp.verdict('PD-C3. un mouvement de zéro euro', issue, issue = appel || '22023 Un mouvement de zéro euro n''a rien à écrire.');
  issue := pg_temp.joue(replace(t, pg_temp.avec(ouvert, '{OUVERTURE}', '2025-01-01', '{DETTE}', '1200'), '')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'chef', null);
  perform pg_temp.verdict('PD-C4. un dossier sans balance reprise', issue, issue = appel || '22023 Ce dossier n''a pas de balance reprise : aucune dette d''avant son ouverture ne se paie ici.');
  issue := pg_temp.joue(replace(t, '''2024-12-15'', 1200, 3', '''2025-01-10'', 1200, 3')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'chef', null);
  perform pg_temp.verdict('PD-C5. la facture d''un bien acquis depuis l''ouverture', issue, issue = appel || '22023 La pièce de ce mouvement n''est la facture d''aucun bien acquis avant l''ouverture du dossier : son paiement s''écrit avec elle, par la génération des écritures.');
  issue := pg_temp.joue(replace(t, '''2025-01-01''', '''2025-02-01''')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'chef', null);
  perform pg_temp.verdict('PD-C6. un mouvement d''avant l''ouverture (au 01/02/2025)', issue, issue = appel || '22023 Ce mouvement précède l''ouverture du dossier : la balance reprise porte déjà son paiement.');
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, %2$L, '2025-01-20', '404000', 1200, 'debit', 'proposee'), (%1$L, %2$L, '2025-01-20', '512000', 1200, 'credit', 'proposee')$q$, p, l))
      || format($q$select set_config('session_replication_role', 'replica', true);
           update ecritures_brouillon set statut = 'validee', valide_le = now(), journal_code = 'OD', numero_ecriture = 1, piece_ref = 'P1',
             piece_date = '2025-01-20', compte_lib = 'Compte ' || compte where dossier_id = %L and ligne_bancaire_id = %L;
           select set_config('session_replication_role', 'origin', true);$q$, d, l),
    paie_l, 'chef', null);
  perform pg_temp.verdict('PD-C7. une écriture validée', issue, issue = appel || '23514 L''écriture de ce mouvement est validée : elle ne se remplace plus.');
  issue := pg_temp.joue(replace(t, pg_temp.avec(ouvert, '{OUVERTURE}', '2025-01-01', '{DETTE}', '1200'), ouvert_sans_dette)
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'chef', null);
  perform pg_temp.verdict('PD-C8. une balance reprise sans dette au compte du rôle', issue, issue = appel || '22023 La balance reprise ne porte aucune dette au compte des fournisseurs d''immobilisations du plan (404000) : ce paiement ne s''écrit pas ici.');
  issue := pg_temp.joue(pg_temp.avec(replace(t, pg_temp.avec(ouvert, '{OUVERTURE}', '2025-01-01', '{DETTE}', '1200'), ouvert), '{OUVERTURE}', '2025-01-01', '{DETTE}', '1000')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'chef', null);
  perform pg_temp.verdict('PD-C9. un paiement plus fort que la dette reprise', issue, issue = appel || '22023 Ce paiement dépasserait la dette reprise au compte 404000 : 1000,00 € repris, dont 0,00 € déjà payés depuis l''ouverture.');
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-600', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(mouvement, '{ID}', l2, '{COMPTE}', 'null', '{DATE}', '2025-02-03', '{MONTANT}', '-700', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    pg_temp.paie(l, -600, '512000', '404000') || pg_temp.paie(l2, -700, '512000', '404000'), 'chef', null);
  perform pg_temp.verdict('PD-C10. un second paiement qui dépasserait ce qui reste de la dette', issue, issue = appel || '22023 Ce paiement dépasserait la dette reprise au compte 404000 : 1200,00 € repris, dont 600,00 € déjà payés depuis l''ouverture.');
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    pg_temp.paie(l, 200, '512000', '404000'), 'chef', null);
  perform pg_temp.verdict('PD-C11. un remboursement sans paiement à défaire', issue, issue = appel || '22023 Ce remboursement dépasserait ce qui a été payé de la dette reprise au compte 404000 depuis l''ouverture (0,00 €).');
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    format('select public.ecrire_paiement_de_la_dette_reprise(%L, %L::jsonb);', l, '{}'), 'chef', null);
  perform pg_temp.verdict('PD-C12. une écriture qui n''est pas une liste', issue, issue = appel || '22023 L''écriture proposée est incomplète.');
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    pg_temp.paie(l, -1199.99, '512000', '404000'), 'chef', null);
  perform pg_temp.verdict('PD-C13. une écriture d''un centime de moins', issue, issue = appel || '22023 L''écriture proposée ne correspond pas à ce mouvement et à sa dette reprise.');
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    pg_temp.paie(l, -1200, '512000', '401000'), 'chef', null);
  perform pg_temp.verdict('PD-C14. une écriture au compte des fournisseurs (401000)', issue, issue = appel || '22023 L''écriture proposée ne correspond pas à ce mouvement et à sa dette reprise.');

  -- ══ PD-D. Le filet, par valider_exercice ══
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D1. sans l''écriture du paiement : l''appel rend, la fin de la transaction refuse', issue, issue = fin || sans_ecriture);
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, %2$L, '2025-01-20', '404100', 1200, 'debit', 'proposee'), (%1$L, %2$L, '2025-01-20', '512000', 1200, 'credit', 'proposee')$q$, p, l)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D2. la dette à un autre compte (404100) : refusée', issue, issue = fin || plus_juste);
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, %2$L, '2025-01-20', '404000', 1200, 'debit', 'proposee'), (%1$L, %2$L, '2025-01-20', '512100', 1200, 'credit', 'proposee')$q$, p, l)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D3. la banque à un autre compte (512100) : refusée', issue, issue = fin || plus_juste);
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, %2$L, '2025-01-20', '404000', 1200, 'debit', 'proposee'), (%1$L, %2$L, '2025-01-20', '512000', 1200, 'credit', 'proposee'),
            (%1$L, %2$L, '2025-01-20', '606000', 10, 'debit', 'proposee'), (%1$L, %2$L, '2025-01-20', '758000', 10, 'credit', 'proposee')$q$, p, l)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D4. l''écriture juste et deux lignes de plus qui s''annulent : refusée', issue, issue = fin || plus_juste);
  issue := pg_temp.joue(replace(t, pg_temp.avec(ouvert, '{OUVERTURE}', '2025-01-01', '{DETTE}', '1200'), ouvert_sans_dette)
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D5. sans dette reprise au compte du rôle, le filet se tait comme hier : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valide, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D6. la restauration (sous le rôle de l''API) ne se rejuge pas', issue, issue = valide_ok);
  issue := pg_temp.joue(t || pg_temp.avec(piece, '{PID}', p2, '{DATE_P}', '2025-02-01', '{TTC}', '300')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(mouvement, '{ID}', l2, '{COMPTE}', 'null', '{DATE}', '2025-02-10', '{MONTANT}', '-300', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p2)),
    paie_l || valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D7. le jugement de la n° 75 tient : une autre pièce rapprochée sans sa ligne de banque retient 2025', issue,
    issue = fin || 'L''exercice 2025 porte le mouvement du 10/02/2025 (300,00 €), rapproché d''une pièce, sans la ligne de banque de cette pièce : générer ses écritures, ou les régénérer, avant la validation — ou annuler ce rapprochement.');
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2026-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D8. un paiement de 2026 ne retient pas 2025', issue, issue = valide_ok);
  issue := pg_temp.joue(replace(t, '''2024-12-15'', 1200, 3', '''2025-02-01'', 1200, 3')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-02-10', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, '', '2025-02-10', '218300', 1200, 'debit', 'proposee'), (%1$L, %2$L, '2025-02-10', '512000', 1200, 'credit', 'proposee')$q$, p, l)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D9. un bien acquis depuis l''ouverture, son acquisition écrite : 2025 se valide comme hier', issue, issue = valide_ok);
  issue := pg_temp.joue(replace(replace(t, '''2025-01-01''', '''2025-04-01'''), '''2024-12-15'', 1200, 3', '''2025-03-01'', 1200, 3')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-03-10', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D10. un paiement d''avant l''ouverture du 01/04/2025 n''est pas jugé', issue, issue = valide_ok);
  -- La borne de la dette, rejugée au 31 décembre.
  paie_au_jeu := format($q$select set_config('request.jwt.claims', '{"sub":"%s","role":"authenticated"}', true); set local role authenticated; %s reset role;$q$, chef, paie_l);
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || paie_au_jeu || format($q$update a_nouveaux set montant = case when compte = '404000' then 600 else 2400 end where dossier_id = %L and compte in ('404000', '108000');$q$, d),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D11. la balance reprise baissée à 600 € après le paiement de 1 200 € : la borne retient 2025', issue,
    issue = fin || pg_temp.avec(hors_dette, '{PAYE}', '1200,00', '{REPRISE}', '600,00'));
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || paie_au_jeu || format('delete from a_nouveaux where dossier_id = %L;', d) || ouvert_sans_dette,
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D12. la balance reprise remplacée, sans dette au compte, après le paiement : la borne retient 2025', issue,
    issue = fin || pg_temp.avec(hors_dette, '{PAYE}', '1200,00', '{REPRISE}', '0,00'));
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(mouvement, '{ID}', l2, '{COMPTE}', 'null', '{DATE}', '2025-02-03', '{MONTANT}', '1400', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || paie_au_jeu
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, %2$L, '2025-02-03', '404000', 1400, 'credit', 'proposee'), (%1$L, %2$L, '2025-02-03', '512000', 1400, 'debit', 'proposee')$q$, p, l2)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D13. un remboursement posé hors du geste au-delà du payé (1 400 € pour 1 200 €), son écriture juste : en deçà de zéro, la borne retient 2025', issue,
    issue = fin || pg_temp.avec(hors_dette, '{PAYE}', '-200,00', '{REPRISE}', '1200,00'));
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(mouvement, '{ID}', l2, '{COMPTE}', 'null', '{DATE}', '2026-02-03', '{MONTANT}', '-300', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || paie_au_jeu
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, %2$L, '2026-02-03', '404000', 300, 'debit', 'proposee'), (%1$L, %2$L, '2026-02-03', '512000', 300, 'credit', 'proposee')$q$, p, l2)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D14. ce qui se paie en 2026 (300 € posés hors du geste, au-delà de la dette) ne compte pas au 31/12/2025 : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-700', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(mouvement, '{ID}', l2, '{COMPTE}', 'null', '{DATE}', '2025-02-03', '{MONTANT}', '-500', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    pg_temp.paie(l, -700, '512000', '404000') || pg_temp.paie(l2, -500, '512000', '404000') || valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('PD-D15. la dette entière payée en deux fois (700 € et 500 €) : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || paie_au_jeu || format($q$update lignes_bancaires set statut = 'non_rapprochee', piece_id = null where id = %L;$q$, l)
      || pg_temp.avec(mouvement, '{ID}', l2, '{COMPTE}', 'null', '{DATE}', '2025-02-03', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || format($q$select set_config('request.jwt.claims', '{"sub":"%s","role":"authenticated"}', true); set local role authenticated; %s reset role;$q$, chef, pg_temp.paie(l2, -1200, '512000', '404000')),
    'select 1', 'chef', null);
  perform pg_temp.verdict('PD-D16. (établi) les lignes d''un paiement dont le rapprochement s''annule sans elles comptent encore au payé : le second paiement se refuse',
    issue, issue like 'le jeu : 22023 Ce paiement dépasserait la dette reprise au compte 404000 : 1200,00 € repris, dont 1200,00 €%');

  -- ══ Les mutations ══
  issue := pg_temp.mute(pg_temp.corps(fonction, 'if v_ligne.montant < 0 and v_paye + abs(v_ligne.montant) > v_reprise then', 'if false then'),
    pg_temp.avec(replace(t, pg_temp.avec(ouvert, '{OUVERTURE}', '2025-01-01', '{DETTE}', '1200'), ouvert), '{OUVERTURE}', '2025-01-01', '{DETTE}', '1000')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'chef', null);
  insert into pd_mutation (mutation, observe, mord) values ('M1 — sans la borne de la dette : le paiement plus fort s''écrit (PD-C9)', issue, issue like 'OK%');
  issue := pg_temp.mute(pg_temp.corps(fonction, 'if not exists (select 1 from public.immobilisations b', 'if false and not exists (select 1 from public.immobilisations b'),
    replace(t, '''2024-12-15'', 1200, 3', '''2025-01-10'', 1200, 3')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'chef', null);
  insert into pd_mutation (mutation, observe, mord) values ('M2 — sans le bien repris : la facture d''un bien acquis depuis l''ouverture se paie ici (PD-C5)', issue, issue like 'OK%');
  issue := pg_temp.mute(pg_temp.corps(fonction, 'if v_ligne.date < v_ouverture then', 'if false then'),
    replace(t, '''2025-01-01''', '''2025-02-01''')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l, 'chef', null);
  insert into pd_mutation (mutation, observe, mord) values ('M3 — sans la date de l''ouverture : le mouvement d''avant elle s''écrit (PD-C6)', issue, issue like 'OK%');
  issue := pg_temp.mute(pg_temp.corps(fonction, 'if not coalesce(v_conforme, false) then', 'if false then'),
    t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    pg_temp.paie(l, -1200, '512000', '401000'), 'chef', null);
  insert into pd_mutation (mutation, observe, mord) values ('M4 — sans la vérification de l''écriture : le 401000 s''écrit (PD-C14)', issue, issue like 'OK%');
  issue := pg_temp.mute(pg_temp.corps(fonction, 'where ligne_bancaire_id = p_ligne_bancaire_id and piece_id = v_ligne.piece_id', 'where false and ligne_bancaire_id = p_ligne_bancaire_id and piece_id = v_ligne.piece_id'),
    t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    paie_l || paie_l, 'chef', replace(verif_l, '{ID}', l));
  insert into pd_mutation (mutation, observe, mord) values ('M5 — sans le remplacement : rejouée, l''écriture double (PD-B2)', issue, issue is distinct from juste_ok);
  issue := pg_temp.mute(pg_temp.corps(fonction, 'if v_ligne.montant > 0 and v_paye - v_ligne.montant < 0 then', 'if false then'),
    t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    pg_temp.paie(l, 200, '512000', '404000'), 'chef', null);
  insert into pd_mutation (mutation, observe, mord) values ('M6 — sans la borne des remboursements : le remboursement sans paiement s''écrit (PD-C11)', issue, issue like 'OK%');
  issue := pg_temp.mute(pg_temp.corps(filet, 'if v_ouverture is not null and v_reprise > 0 then', 'if false then'),
    t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef', verif_2025);
  insert into pd_mutation (mutation, observe, mord) values ('M7 — le filet sans la dette reprise : 2025 se valide sans l''écriture du paiement (PD-D1)', issue, issue = valide_ok);
  issue := pg_temp.mute(pg_temp.corps(filet, 'if v_nb <> 2 or ', 'if '),
    t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, %2$L, '2025-01-20', '404000', 1200, 'debit', 'proposee'), (%1$L, %2$L, '2025-01-20', '512000', 1200, 'credit', 'proposee'),
            (%1$L, %2$L, '2025-01-20', '606000', 10, 'debit', 'proposee'), (%1$L, %2$L, '2025-01-20', '758000', 10, 'credit', 'proposee')$q$, p, l)),
    valider_2025, 'chef', verif_2025);
  insert into pd_mutation (mutation, observe, mord) values ('M8 — le filet sans le compte des lignes : deux lignes de plus passent (PD-D4)', issue, issue = valide_ok);
  issue := pg_temp.mute(pg_temp.corps(filet, ' or v_somme_dette <> -v_paiement.montant', ''),
    t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, %2$L, '2025-01-20', '404100', 1200, 'debit', 'proposee'), (%1$L, %2$L, '2025-01-20', '512000', 1200, 'credit', 'proposee')$q$, p, l)),
    valider_2025, 'chef', verif_2025);
  insert into pd_mutation (mutation, observe, mord) values ('M9 — le filet sans la ligne de la dette : la dette à un autre compte passe (PD-D2)', issue, issue = valide_ok);
  issue := pg_temp.mute(pg_temp.corps(filet, 'if v_nb <> 2 or v_somme <> v_paiement.montant or ', 'if v_nb <> 2 or '),
    t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, %2$L, '2025-01-20', '404000', 1200, 'debit', 'proposee'), (%1$L, %2$L, '2025-01-20', '512100', 1200, 'credit', 'proposee')$q$, p, l)),
    valider_2025, 'chef', verif_2025);
  insert into pd_mutation (mutation, observe, mord) values ('M10 — le filet sans la ligne de banque : la banque à un autre compte passe (PD-D3)', issue, issue = valide_ok);
  issue := pg_temp.mute(pg_temp.corps(filet, 'and m.date >= v_ouverture', ''),
    replace(replace(t, '''2025-01-01''', '''2025-04-01'''), '''2024-12-15'', 1200, 3', '''2025-03-01'', 1200, 3')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-03-10', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef', verif_2025);
  insert into pd_mutation (mutation, observe, mord) values ('M11 — le filet sans la borne de l''ouverture : le paiement d''avant elle retient 2025 (PD-D10)', issue, issue like fin || '%');
  issue := pg_temp.mute(pg_temp.corps(filet, 'where b.piece_id = m.piece_id and b.dossier_id = v_dossier and b.date_acquisition < v_ouverture', 'where b.piece_id = m.piece_id and b.dossier_id = v_dossier'),
    replace(t, '''2024-12-15'', 1200, 3', '''2025-02-01'', 1200, 3')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-02-10', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, '', '2025-02-10', '218300', 1200, 'debit', 'proposee'), (%1$L, %2$L, '2025-02-10', '512000', 1200, 'credit', 'proposee')$q$, p, l)),
    valider_2025, 'chef', verif_2025);
  insert into pd_mutation (mutation, observe, mord) values ('M12 — le filet sans le bien repris : l''acquisition d''un bien acquis depuis l''ouverture retient 2025 (PD-D9)', issue, issue like fin || '%');
  issue := pg_temp.mute(pg_temp.corps(filet, 'and m.date >= v_debut and m.date <= v_fin', 'and m.date >= v_debut'),
    t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2026-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef', verif_2025);
  insert into pd_mutation (mutation, observe, mord) values ('M13 — le filet sans la fin de l''exercice : le paiement de 2026 retient 2025 (PD-D8)', issue, issue like fin || '%');
  issue := pg_temp.mute(pg_temp.corps(filet, 'if v_paye > greatest(v_reprise, 0) or v_paye < 0 then', 'if false then'),
    t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || format($q$select set_config('request.jwt.claims', '{"sub":"%s","role":"authenticated"}', true); set local role authenticated; %s reset role;$q$, chef, paie_l)
      || format($q$update a_nouveaux set montant = case when compte = '404000' then 600 else 2400 end where dossier_id = %L and compte in ('404000', '108000');$q$, d),
    valider_2025, 'chef', verif_2025);
  insert into pd_mutation (mutation, observe, mord) values ('M14 — le filet sans la borne rejugée : la balance baissée après le paiement laisse valider 2025 (PD-D11)', issue, issue = valide_ok);
  issue := pg_temp.mute(pg_temp.corps(filet, 'and y.date >= v_ouverture and y.date <= v_fin', 'and y.date >= v_ouverture'),
    t || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-01-20', '{MONTANT}', '-1200', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(mouvement, '{ID}', l2, '{COMPTE}', 'null', '{DATE}', '2026-02-03', '{MONTANT}', '-300', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || format($q$select set_config('request.jwt.claims', '{"sub":"%s","role":"authenticated"}', true); set local role authenticated; %s reset role;$q$, chef, paie_l)
      || pg_temp.avec(lignes, '{LIGNES}', format($q$(%1$L, %2$L, '2026-02-03', '404000', 300, 'debit', 'proposee'), (%1$L, %2$L, '2026-02-03', '512000', 300, 'credit', 'proposee')$q$, p, l2)),
    valider_2025, 'chef', verif_2025);
  insert into pd_mutation (mutation, observe, mord) values ('M15 — la borne sans le 31 décembre : un paiement de 2026 retient 2025 (PD-D14)', issue, issue like fin || 'L''exercice 2025 porte, au 31/12/2025%');
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from pd_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from pd_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from pd_verdict) || ' en faute / ' || (select count(*) from pd_verdict) || ' ; '
  || (select count(*) filter (where mord) from pd_mutation) || ' mutations sur ' || (select count(*) from pd_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
