-- ESSAI DU FILET DES RAPPROCHEMENTS DES PIÈCES À LA VALIDATION (VALID-RAPP-Q1 ; la migration n° 75
-- `rapprochements_des_pieces_a_la_validation`, préparée, puis en production depuis le 25/12/2026, par l'outil, 337 :
-- supabase/schema/20261225111411_rapprochements_des_pieces_a_la_validation.sql ; son retour : supabase/preparees/retour/). Le défaut, établi le 25/12/2026 sur une copie de la réplique à 334 : un mouvement du relevé
-- rapproché d'une pièce validée, sans aucune écriture, laissait `valider_exercice` (appelée directement) figer 2025 sur zéro écriture.
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un dossier, des pièces, des mouvements, des écritures et des exercices validés fictifs,
-- simule la fin de la transaction en rendant les contraintes immédiates, passe outre des gardes (`session_replication_role`) pour
-- poser une facture source, un bien sans nature et un bien repris, et falsifie la fonction et le déclencheur du filet. Joué ENTIER,
-- en une transaction qui s'annule (`begin` … `rollback`), par psql sous le super-utilisateur, sans option de transaction unique :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/rapprochementsDesPiecesALaValidation.sql
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. À rejouer après toute migration qui touche
-- `valider_exercice`, `compte_de_banque_du_mouvement`, `compte_du_role`, `lignes_bancaires`, `pieces`, `immobilisations` ou les
-- déclencheurs de `exercices_valides`.
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `75c00000-0000-4000-8000`), en trésorerie sauf dit, sans
-- plan (512000 au rôle `banque`) : une pièce d'achat validée de 120 €, le prélèvement du 05/03/2025 de 120 € rapproché d'elle ;
-- son écriture juste : 606000 D 120, 512000 C 120 (la ligne de banque citant le mouvement et la pièce).
-- Ce qu'il juge :
--   RP-A. le catalogue : un déclencheur de contrainte AFTER INSERT par ligne, différé, sous condition, entre les cotisations et les
--         sorties ; la fonction en definer, son chemin posé, exécutable par aucun rôle de l'API ;
--   RP-B. de bout en bout : l'écriture juste — 2025 se valide ; sans écriture, sans la ligne de banque, d'un centime de moins, datée
--         du lendemain, au 512 d'un autre compte, en engagement sans règlement, le rejet repris sans sa ligne — l'appel rend, la fin
--         de la transaction refuse, aux mots du filet ;
--   RP-C. hors de ce cas, 2025 se valide comme hier : une pièce à valider (VALID-RAPP-Q2), un mouvement de 2026, l'exemplaire d'une
--         facture source, un bien sans nature, une pièce sans montant, un mouvement libre, un mouvement d'avant l'ouverture du dossier
--         (une balance reprise au 01/04/2025), la pièce d'un bien repris (acquis avant l'ouverture du 01/01/2025 : la génération
--         n'en écrit rien, `acquisitionsDesBiens`, son motif `repris`) ;
--   RP-D. qui est jugé : la ligne qu'insère le propriétaire ; jamais celle que la restauration réinsère sous le rôle de l'API.
-- Puis des MUTATIONS, chacune dans une sous-transaction annulée, qui doivent faire virer un contrôle au rouge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien.

begin;

create temp table rp_verdict (rang serial, controle text, observe text, ok boolean);
create temp table rp_mutation (rang serial, mutation text, observe text, mord boolean);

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
  insert into rp_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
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
  d constant text := '75c00000-0000-4000-8000-0000000000d1';
  p constant text := '75c00000-0000-4000-8000-0000000000e1';
  l constant text := '75c00000-0000-4000-8000-0000000000a1';
  l2 constant text := '75c00000-0000-4000-8000-0000000000a2';
  b constant text := '75c00000-0000-4000-8000-0000000000b2';
  fin constant text := 'la fin de la transaction : 23514 ';
  valide_ok constant text := 'OK 1';
  dossier text; piece text; mouvement text; ecriture text; valide text; valider_2025 text; verif_2025 text; inventaire text;
  t text; te text; juste text; j1 text; issue text; source text; bien text; second_compte text; ouvert text; bien_repris text;
  banque_propre constant boolean := exists (select 1 from pg_proc where oid = to_regprocedure('public.garder_comptes_des_pieces()')
                                            and position('compte_de_banque_du_mouvement' in prosrc) > 0);
  manque constant text := 'L''exercice 2025 porte le mouvement du 05/03/2025 (120,00 €), rapproché d''une pièce, sans la ligne de banque de cette pièce : générer ses écritures, ou les régénérer, avant la validation — ou annuler ce rapprochement.';
  pas_a_jour constant text := 'L''exercice 2025 porte le mouvement du 05/03/2025 (120,00 €), rapproché d''une pièce dont la ligne de banque, au compte du mouvement et à sa date, ne fait pas son montant : régénérer ses écritures avant la validation.';
begin
  if to_regprocedure('public.garder_rapprochements_des_pieces_a_la_validation()') is null then
    perform pg_temp.verdict('0. EN ATTENTE de la migration rapprochements_des_pieces_a_la_validation (VALID-RAPP-Q1, n° 75)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    return;
  end if;

  -- ══ RP-A. Le catalogue ══
  perform pg_temp.verdict('RP-A1. un déclencheur de contrainte AFTER INSERT par ligne, différé, actif, sous condition',
    (select pg_get_triggerdef(t.oid) from pg_trigger t
      where t.tgrelid = 'public.exercices_valides'::regclass and t.tgname = 'exercices_valides_releves_des_pieces'),
    exists (select 1 from pg_trigger t where t.tgrelid = 'public.exercices_valides'::regclass
             and t.tgname = 'exercices_valides_releves_des_pieces' and t.tgtype = 5 and t.tgenabled = 'O'
             and t.tgconstraint <> 0 and t.tgdeferrable and t.tginitdeferred
             and pg_get_triggerdef(t.oid) like '% WHEN ((CURRENT_USER <> ''authenticated''::name)) %'
             and t.tgfoid = 'public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure));
  perform pg_temp.verdict('RP-A2. la fonction en definer, son chemin posé, exécutable par aucun rôle de l''API',
    (select case when prosecdef then 'definer' else 'invoker' end || ' ' || coalesce(array_to_string(proconfig, ','), '')
       from pg_proc where oid = 'public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure),
    exists (select 1 from pg_proc where oid = 'public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure
             and prosecdef and proconfig @> array['search_path=public'])
      and not has_function_privilege('anon', 'public.garder_rapprochements_des_pieces_a_la_validation()', 'execute')
      and not has_function_privilege('authenticated', 'public.garder_rapprochements_des_pieces_a_la_validation()', 'execute')
      and not has_function_privilege('service_role', 'public.garder_rapprochements_des_pieces_a_la_validation()', 'execute'));
  perform pg_temp.verdict('RP-A3. les déclencheurs différés de exercices_valides, dans l''ordre où ils tirent : la banque, les cotisations, les pièces, puis les sorties',
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.exercices_valides'::regclass and not t.tgisinternal and t.tgdeferrable),
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.exercices_valides'::regclass and not t.tgisinternal and t.tgdeferrable)
      = 'exercices_valides_ouverture_suivante,exercices_valides_releves_de_la_banque_partagee,exercices_valides_releves_des_cotisations,exercices_valides_releves_des_pieces,exercices_valides_sorties_ecrites');

  -- ══ Le jeu ══
  dossier := format($q$insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values (%L, 'ESSAI VALIDRAPP', %L, '{MODE}', '455000');$q$, d, cabinet);
  piece := format($q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, date_piece, montant_ttc, montant_ht, montant_tva, tiers)
      values (%1$L, %2$L, %2$L || '/essai-validrapp.pdf', 'essai-validrapp.pdf', 'achat', '{STATUT}', '2025-03-01', {TTC}, {TTC}, 0, 'ESSAI VALIDRAPP');$q$, p, d);
  mouvement := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, piece_id)
      values ('{ID}', %L, {COMPTE}, '{DATE}', 'ESSAI VALIDRAPP', {MONTANT}, '{STATUT_L}', {PIECE});$q$, d);
  ecriture := format($q$insert into ecritures_brouillon (dossier_id, piece_id, ligne_bancaire_id, date, compte, libelle, montant, sens, statut)
      select %L, %L, nullif(x.ligne, '')::uuid, x.jour::date, x.compte, 'Achat', x.montant::numeric, x.sens, 'proposee'
        from (values {LIGNES}) as x(ligne, jour, compte, montant, sens);$q$, d, p);
  second_compte := format($q$insert into comptes_bancaires (dossier_id, libelle, principal) values (%1$L, 'Compte principal', true);
      insert into comptes_bancaires (id, dossier_id, libelle, compte, compte_propre_depuis) values (%2$L, %1$L, 'ESSAI VALIDRAPP SECOND', '512100', '2025-01-01');$q$, d, b);
  -- L'exemplaire d'une facture source : une facture validée du semis recopiée dans le dossier, source de sa vente, la pièce le
  -- citant (posé en passant outre les gardes : seul l'état compte ici).
  source := format($q$select set_config('session_replication_role', 'replica', true);
      insert into factures_emises select (jsonb_populate_record(null::factures_emises, to_jsonb(f)
        || jsonb_build_object('id', '75c00000-0000-4000-8000-0000000000f1', 'dossier_id', %1$L, 'source_de_la_vente', true, 'contact_id', null))).*
        from factures_emises f where f.statut = 'validee' order by f.id limit 1;
      update pieces set facture_id = '75c00000-0000-4000-8000-0000000000f1', type_piece = 'vente' where id = %2$L;
      select set_config('session_replication_role', 'origin', true);$q$, d, p);
  -- Un bien du registre sans nature, acquis par la pièce.
  bien := format($q$select set_config('session_replication_role', 'replica', true);
      insert into immobilisations (id, dossier_id, piece_id, libelle, date_acquisition, valeur, duree_annees)
        values ('75c00000-0000-4000-8000-0000000000c1', %1$L, %2$L, 'ESSAI VALIDRAPP', '2025-03-01', 120, 3);
      select set_config('session_replication_role', 'origin', true);$q$, d, p);
  -- L'ouverture du dossier : une balance reprise à son premier jour, la banque et l'exploitant, équilibrés.
  ouvert := format($q$insert into a_nouveaux (dossier_id, date, compte, libelle, sens, montant, source_nom, source_empreinte)
      values (%1$L, '{OUVERTURE}', '512000', 'Banque', 'debit', 1000, 'essai-validrapp.csv', repeat('a', 64)),
             (%1$L, '{OUVERTURE}', '108000', 'Exploitant', 'credit', 1000, 'essai-validrapp.csv', repeat('a', 64));$q$, d);
  -- Un bien repris : acquis le 20/12/2024, avant l'ouverture, d'une nature au compte d'immobilisation, sa pièce datée du même jour
  -- (posé en passant outre les gardes : seul l'état compte ici).
  bien_repris := format($q$select set_config('session_replication_role', 'replica', true);
      insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut, ordre, compte_immobilisation)
        values ('75c00000-0000-4000-8000-0000000000c2', %1$L, 'ESSAI VALIDRAPP', 3, 1, '218300');
      insert into immobilisations (id, dossier_id, piece_id, nature_id, libelle, date_acquisition, valeur, duree_annees)
        values ('75c00000-0000-4000-8000-0000000000c1', %1$L, %2$L, '75c00000-0000-4000-8000-0000000000c2', 'ESSAI VALIDRAPP', '2024-12-20', 120, 3);
      update pieces set date_piece = '2024-12-20' where id = %2$L;
      select set_config('session_replication_role', 'origin', true);$q$, d, p);
  valide := format($q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
      nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values (%L, {ANNEE}, now(), %L, 'tresorerie', 0, 0, 0, 0, repeat('c', 64), '{}'::jsonb);$q$, d, chef);
  -- Les lignes de 2025 numérotées par écriture (la date, puis la pièce), un libellé par compte ; la 2035 en trésorerie, aucune en
  -- engagement.
  valider_2025 := format($q$select valider_exercice(%1$L, 2025,
      (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'journal', 'OD', 'numero', x.n, 'piece_ref', 'P' || x.n,
              'piece_date', x.date, 'compte_lib', 'Compte ' || x.compte)), '[]'::jsonb)
         from (select e.id, e.date, e.compte, dense_rank() over (order by e.date, e.piece_id) as n
                 from ecritures_brouillon e where e.dossier_id = %1$L and e.date between '2025-01-01' and '2025-12-31') x),
      (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'compte_lib', 'Compte ' || a.compte, 'ecriture_lib', 'Reprise')), '[]'::jsonb)
         from a_nouveaux a where a.dossier_id = %1$L and a.date between '2025-01-01' and '2025-12-31'),
      (select case when d.mode_comptable = 'tresorerie' then '{}'::jsonb end from dossiers d where d.id = %1$L))$q$, d);
  verif_2025 := format($q$select count(*)::text from exercices_valides where dossier_id = %L and annee = 2025$q$, d);
  inventaire := format($q$do $inv3$ begin
      if to_regclass('public.inventaires_declares') is not null then
        perform set_config('jd.inventaire_declare', %1$L, true);
        insert into inventaires_declares (dossier_id, exercice, declare_par) values (%1$L, 2025, %2$L);
        perform set_config('jd.inventaire_declare', '', true);
      end if;
    end $inv3$;$q$, d, chef);

  t := pg_temp.avec(dossier, '{MODE}', 'tresorerie') || pg_temp.avec(piece, '{STATUT}', 'validee', '{TTC}', '120')
    || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '-120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p));
  j1 := format($q$('', '2025-03-05', '606000', 120, 'debit'), (%L, '2025-03-05', '512000', 120, 'credit')$q$, l);
  juste := pg_temp.avec(ecriture, '{LIGNES}', j1);

  -- ══ RP-B. De bout en bout, par valider_exercice ══
  issue := pg_temp.joue(t || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-B1. l''écriture juste, la ligne de banque du jour du mouvement : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-B2. rapprochée sans aucune écriture (« Tout rapprocher » coupé) : l''appel rend, la fin refuse, la ligne « manque »', issue, issue = fin || manque);
  issue := pg_temp.joue(t || pg_temp.avec(ecriture, '{LIGNES}', $q$('', '2025-03-05', '606000', 120, 'debit'), ('', '2025-03-05', '108000', 120, 'credit')$q$),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-B3. une écriture de la pièce sans la ligne qui cite le mouvement : « manque »', issue, issue = fin || manque);
  issue := pg_temp.joue(t || pg_temp.avec(ecriture, '{LIGNES}', replace(j1, '120,', '119.99,')), valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-B4. la ligne de banque d''un centime de moins (l''écriture équilibrée) : « ne fait pas son montant »', issue, issue = fin || pas_a_jour);
  issue := pg_temp.joue(t || pg_temp.avec(ecriture, '{LIGNES}', replace(j1, '2025-03-05', '2025-03-06')), valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-B5. la ligne de banque datée du lendemain du mouvement : « ne fait pas son montant »', issue, issue = fin || pas_a_jour);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie') || second_compte || pg_temp.avec(piece, '{STATUT}', 'validee', '{TTC}', '120')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', quote_literal(b), '{DATE}', '2025-03-05', '{MONTANT}', '-120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-B6. le mouvement d''un compte au 512 propre, la ligne de banque au 512 du rôle : « ne fait pas son montant »', issue, issue = fin || pas_a_jour);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie') || second_compte || pg_temp.avec(piece, '{STATUT}', 'validee', '{TTC}', '120')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', quote_literal(b), '{DATE}', '2025-03-05', '{MONTANT}', '-120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      -- La garde des comptes des pièces (PC4, `garder_comptes_des_pieces`) refuse une ligne de pièce au 512 d'un compte au 512
      -- propre tant que la préparée 76 (`banque_propre_des_pieces`, VALID-RAPP-Q3) n'est pas en base : posée alors en passant
      -- outre, pour que le filet seul soit jugé ; la 76 en base, posée comme l'application l'écrit.
      || case when banque_propre then '' else 'select set_config(''session_replication_role'', ''replica'', true);' end
      || pg_temp.avec(ecriture, '{LIGNES}', replace(j1, '512000', '512100'))
      || case when banque_propre then '' else 'select set_config(''session_replication_role'', ''origin'', true);' end, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-B7. le même, la ligne de banque au 512 de son compte : 2025 se valide', issue, issue = valide_ok);
  te := pg_temp.avec(dossier, '{MODE}', 'engagement') || pg_temp.avec(piece, '{STATUT}', 'validee', '{TTC}', '120')
    || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '-120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
    || inventaire;
  issue := pg_temp.joue(te || pg_temp.avec(ecriture, '{LIGNES}', format($q$('', '2025-03-01', '606000', 120, 'debit'), ('', '2025-03-01', '401000', 120, 'credit'),
      (%1$L, '2025-03-05', '401000', 120, 'debit'), (%1$L, '2025-03-05', '512000', 120, 'credit')$q$, l)), valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-B8. en engagement, la facture et son règlement : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(te || pg_temp.avec(ecriture, '{LIGNES}', $q$('', '2025-03-01', '606000', 120, 'debit'), ('', '2025-03-01', '401000', 120, 'credit')$q$),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-B9. en engagement, la facture sans son règlement : « manque »', issue, issue = fin || manque);
  -- Le rejet repris : le prélèvement du 05/03 rejeté le 10/03 (+120), les deux rapprochés de la pièce.
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l2, '{COMPTE}', 'null', '{DATE}', '2025-03-10', '{MONTANT}', '120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || pg_temp.avec(ecriture, '{LIGNES}', format($q$('', '2025-03-05', '606000', 120, 'debit'), (%1$L, '2025-03-05', '512000', 120, 'credit'),
           ('', '2025-03-10', '606000', 120, 'credit'), (%2$L, '2025-03-10', '512000', 120, 'debit')$q$, l, l2)), valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-B10. le rejet, chacun sa ligne de banque dans son sens : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t || pg_temp.avec(mouvement, '{ID}', l2, '{COMPTE}', 'null', '{DATE}', '2025-03-10', '{MONTANT}', '120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || juste, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-B11. le rejet sans sa ligne de banque : refusé, au mouvement du rejet', issue,
    issue = fin || replace(replace(manque, '05/03/2025', '10/03/2025'), 'xx', ''));

  -- ══ RP-C. Hors de ce cas, comme hier ══
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie') || pg_temp.avec(piece, '{STATUT}', 'a_valider', '{TTC}', '120')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '-120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-C1. une pièce à valider rapprochée, sans écriture : 2025 se valide (VALID-RAPP-Q2, hors du filet)', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie') || pg_temp.avec(piece, '{STATUT}', 'validee', '{TTC}', '120')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2026-01-05', '{MONTANT}', '-120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-C2. un mouvement de 2026 rapproché, sans écriture : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t || source, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-C3. l''exemplaire d''une facture source rapproché, sans écriture : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t || bien, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-C4. un bien du registre sans nature, rapproché, sans écriture : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie') || pg_temp.avec(piece, '{STATUT}', 'validee', '{TTC}', 'null')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '-120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-C5. une pièce sans montant, rapprochée, sans écriture : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(pg_temp.avec(dossier, '{MODE}', 'tresorerie') || pg_temp.avec(piece, '{STATUT}', 'validee', '{TTC}', '120')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '-120', '{STATUT_L}', 'ignoree', '{PIECE}', 'null'),
    valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-C6. un mouvement ignoré, sans pièce : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t || replace(ouvert, '{OUVERTURE}', '2025-04-01'), valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-C7. un mouvement d''avant l''ouverture du dossier (01/04/2025), rapproché, sans écriture : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t || replace(ouvert, '{OUVERTURE}', '2025-01-01') || bien_repris, valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-C8. la pièce d''un bien repris (acquis avant l''ouverture), rapprochée, sans écriture : 2025 se valide', issue, issue = valide_ok);
  issue := pg_temp.joue(t || replace(ouvert, '{OUVERTURE}', '2025-01-01'), valider_2025, 'chef', verif_2025);
  perform pg_temp.verdict('RP-C9. le même dossier repris, la pièce sans bien : « manque », comme sans reprise', issue, issue = fin || manque);

  -- ══ RP-D. Qui est jugé ══
  issue := pg_temp.joue(t, replace(valide, '{ANNEE}', '2025'), 'proprietaire', null);
  perform pg_temp.verdict('RP-D1. la ligne de 2025 insérée hors de la RLS, comme valider_exercice : jugée, refusée à la fin', issue, issue = fin || manque);
  issue := pg_temp.joue(t, replace(valide, '{ANNEE}', '2025'), 'chef', verif_2025);
  perform pg_temp.verdict('RP-D2. la restauration (sous le rôle de l''API) ne se rejuge pas : 2025 réinséré sans écriture', issue, issue = valide_ok);

  -- ══ Les mutations ══
  issue := pg_temp.mute('create or replace function public.garder_rapprochements_des_pieces_a_la_validation() returns trigger language plpgsql security definer set search_path = public as $f$ begin return null; end $f$',
    t, valider_2025, 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M1 — le filet ne juge rien : la pièce rapprochée sans écriture passe (RP-B2)', issue, issue like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure),
      'e.compte = v_banque and e.date = v_mouvement.date', 'e.compte = v_banque'),
    t || pg_temp.avec(ecriture, '{LIGNES}', replace(j1, '2025-03-05', '2025-03-06')), valider_2025, 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M2 — sans la date : la ligne de banque du lendemain passe (RP-B5)', issue, issue like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure),
      'e.compte = v_banque and e.date', 'true and e.date'),
    pg_temp.avec(dossier, '{MODE}', 'tresorerie') || second_compte || pg_temp.avec(piece, '{STATUT}', 'validee', '{TTC}', '120')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', quote_literal(b), '{DATE}', '2025-03-05', '{MONTANT}', '-120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p))
      || juste, valider_2025, 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M3 — sans le compte : la ligne au 512 du rôle passe pour un compte au 512 propre (RP-B6)', issue, issue like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure),
      'and p.statut = ''validee''', ''),
    pg_temp.avec(dossier, '{MODE}', 'tresorerie') || pg_temp.avec(piece, '{STATUT}', 'a_valider', '{TTC}', '120')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '-120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M4 — les pièces à valider jugées : la pièce à valider retient 2025 (RP-C1)', issue, issue like 'la fin de la transaction : 23514 %');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure),
      'l.date between v_debut and v_fin and', ''),
    pg_temp.avec(dossier, '{MODE}', 'tresorerie') || pg_temp.avec(piece, '{STATUT}', 'validee', '{TTC}', '120')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2026-01-05', '{MONTANT}', '-120', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M5 — tous les exercices jugés : le mouvement de 2026 retient 2025 (RP-C2)', issue, issue like 'la fin de la transaction : 23514 %');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure),
      'and f.source_de_la_vente', 'and false'),
    t || source, valider_2025, 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M6 — l''exemplaire d''une source jugé : il retient 2025 (RP-C3)', issue, issue like 'la fin de la transaction : 23514 %');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure),
      'and n.compte_immobilisation is null', 'and false'),
    t || bien, valider_2025, 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M7 — le bien sans nature jugé : il retient 2025 (RP-C4)', issue, issue like 'la fin de la transaction : 23514 %');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure),
      'case when e.sens = ''debit'' then e.montant else -e.montant end', 'e.montant'),
    t || juste, valider_2025, 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M8 — le sens oublié : l''écriture juste se refuse (RP-B1)', issue, issue like 'la fin de la transaction : 23514 %');
  issue := pg_temp.mute('drop trigger exercices_valides_releves_des_pieces on public.exercices_valides; '
      || 'create constraint trigger exercices_valides_releves_des_pieces after insert on public.exercices_valides deferrable initially deferred for each row execute function public.garder_rapprochements_des_pieces_a_la_validation()',
    t, replace(valide, '{ANNEE}', '2025'), 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M9 — sans la condition sur le rôle : la restauration se rejuge et se refuse (RP-D2)', issue, issue like 'la fin de la transaction : 23514 %');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure),
      'and l.montant <> 0', ''),
    pg_temp.avec(dossier, '{MODE}', 'tresorerie') || pg_temp.avec(piece, '{STATUT}', 'validee', '{TTC}', '120')
      || pg_temp.avec(mouvement, '{ID}', l, '{COMPTE}', 'null', '{DATE}', '2025-03-05', '{MONTANT}', '0', '{STATUT_L}', 'rapprochee', '{PIECE}', quote_literal(p)),
    valider_2025, 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M10 — un mouvement de zéro euro jugé : il retient 2025, la génération n''écrivant rien pour lui', issue, issue like 'la fin de la transaction : 23514 %');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure),
      'and (v_ouverture is null or l.date >= v_ouverture)', ''),
    t || replace(ouvert, '{OUVERTURE}', '2025-04-01'), valider_2025, 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M11 — sans la borne de l''ouverture : le mouvement d''avant elle retient 2025 (RP-C7)', issue, issue like 'la fin de la transaction : 23514 %');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure),
      'and i.date_acquisition < v_ouverture', 'and false'),
    t || replace(ouvert, '{OUVERTURE}', '2025-01-01') || bien_repris, valider_2025, 'chef');
  insert into rp_mutation (mutation, observe, mord) values ('M12 — le bien repris jugé : il retient 2025 (RP-C8)', issue, issue like 'la fin de la transaction : 23514 %');
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from rp_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from rp_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from rp_verdict) || ' en faute / ' || (select count(*) from rp_verdict) || ' ; '
  || (select count(*) filter (where mord) from rp_mutation) || ' mutations sur ' || (select count(*) from rp_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
