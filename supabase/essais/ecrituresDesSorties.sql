-- LES ÉCRITURES DE LA SORTIE D'UNE IMMOBILISATION, EN BASE (conception 63, § 8 et § 9 ; la migration préparée n° 30
-- `ecritures_des_sorties`, supabase/preparees/20261205000000_ecritures_des_sorties.sql, après la n° 26). Le récit : HISTORIQUE.md,
-- « 04/12/2026 — LES ÉCRITURES DE LA SORTIE D'UNE IMMOBILISATION ». À rejouer après toute migration qui touche
-- `ecrire_sortie_d_immobilisation`, `ecrire_dotation_amortissement`, `ecritures_brouillon`, `sorties_d_immobilisations`, le
-- catalogue des rôles ou les fonctions du registre. SANS LA MIGRATION (la fonction absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : la colonne `sortie_id` (en cascade), ses contraintes (sans autre source, les paires), la garde de sa citation
--      et celle des lignes réservées (06/12/2026, ses trois déclencheurs) après la porte, la fonction security definer que
--      `authenticated` exécute et `anon` non, les gardes qu'aucun rôle de l'API n'exécute, les trois rôles du catalogue ;
--   2. L'ÉCRITURE : en trésorerie (le complément de dotation, la sortie de l'actif, aucun prix), en engagement (462 / 757), un
--      retrait (l'exploitant / 757) — les centimes de l'exemple du BOFiP (BOI-BNC-BASE-30-20, § 90 : 30 000 € mis en service le
--      11/12/2015, cédés le 1er juin 2018 : 14 833,33 € pratiqués, 15 166,67 € de valeur nette) ; une réécriture remplace ;
--   3. LES REFUS : une écriture fausse d'un centime ou augmentée d'un prix, le client (42501), une sortie à venir, la dotation de
--      l'année encore écrite, une ligne qui cite aussi une source d'hier ou la sortie d'un autre dossier, une écriture validée, une
--      sortie d'avant l'ouverture (rien ne s'écrit, une liste vide retire) ;
--   4. LA DOTATION DU 31 DÉCEMBRE : refusée l'année de la sortie, retirée par une liste vide, écrite comme hier l'année d'avant ;
--   5. LA CASCADE : la sortie retirée emporte son écriture proposée.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `c0e30000-0000-4000-8000`) : DT en trésorerie, DE en engagement.
-- Chaque étape se joue dans sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les
-- verdicts voyagent dans un réglage LOCAL à la transaction (`essai.ecritures_des_sorties`) : le fichier se joue d'un seul appel, ne
-- crée ni table ni fonction, ne contient aucune instruction de suppression hors des gestes éprouvés (annulés), et ne rend rien qui
-- dépende d'une ligne hors de ses dossiers. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  dt constant uuid := 'c0e30000-0000-4000-8000-0000000000d1';
  de constant uuid := 'c0e30000-0000-4000-8000-0000000000d2';
  nt constant uuid := 'c0e30000-0000-4000-8000-0000000000a1';
  ne constant uuid := 'c0e30000-0000-4000-8000-0000000000a2';
  bt constant uuid := 'c0e30000-0000-4000-8000-0000000000b1';
  br constant uuid := 'c0e30000-0000-4000-8000-0000000000b2';
  be constant uuid := 'c0e30000-0000-4000-8000-0000000000b3';
  bf constant uuid := 'c0e30000-0000-4000-8000-0000000000b4';
  st constant uuid := 'c0e30000-0000-4000-8000-0000000000c1';
  sr constant uuid := 'c0e30000-0000-4000-8000-0000000000c2';
  se constant uuid := 'c0e30000-0000-4000-8000-0000000000c3';
  sf constant uuid := 'c0e30000-0000-4000-8000-0000000000c4';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regprocedure('public.ecrire_sortie_d_immobilisation(uuid, jsonb)') is not null;
  -- L'écriture du BOFiP, en trésorerie : le complément (5 mois), la sortie de l'actif.
  sortie_t constant text := '[{"compte":"681100","sens":"debit","montant":2500},{"compte":"281820","sens":"credit","montant":2500},'
    || '{"compte":"281820","sens":"debit","montant":14833.33},{"compte":"657000","sens":"debit","montant":15166.67},'
    || '{"compte":"218200","sens":"credit","montant":30000}]';
  prix_e constant text := '[{"compte":"462000","sens":"debit","montant":18000},{"compte":"757000","sens":"credit","montant":18000}]';
  prix_r constant text := '[{"compte":"108000","sens":"debit","montant":10000},{"compte":"757000","sens":"credit","montant":10000}]';
  dotation constant text := '[{"compte":"681100","sens":"debit","montant":6000},{"compte":"281820","sens":"credit","montant":6000}]';
  lignes_de constant text := $q$(select count(*) || ' ' || (sum(montant) filter (where sens = 'debit'))::numeric(14,2) || ' ' || (sum(montant) filter (where sens = 'credit'))::numeric(14,2)
    || ' ' || count(*) filter (where date = '2018-06-01' and statut = 'proposee' and dossier_id = '%s') from ecritures_brouillon where sortie_id = '%s')$q$;
  e record; v_code text; v_msg text; v_obs text;
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.ecritures_des_sorties', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration ecritures_des_sorties (conception 63, n° 30)', 'ok', true,
      'observe', 'absente : la sortie d''un bien ne s''écrit pas encore ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (dt, 'ESSAI ECRITURE DT', cabinet, 'tresorerie', '455000'), (de, 'ESSAI ECRITURE DE', cabinet, 'engagement', '455000');
    insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut, compte_immobilisation) values
      (nt, dt, 'ESSAI ECRITURE NT', 5, '218200'), (ne, de, 'ESSAI ECRITURE NE', 5, '218200');
    insert into immobilisations (id, dossier_id, libelle, valeur, date_acquisition, duree_annees, nature_id) values
      (bt, dt, 'ESSAI ECRITURE BT', 30000, '2015-12-11', 5, nt), (br, dt, 'ESSAI ECRITURE BR', 30000, '2015-12-11', 5, nt),
      (be, de, 'ESSAI ECRITURE BE', 30000, '2015-12-11', 5, ne), (bf, dt, 'ESSAI ECRITURE BF', 1000, '2024-01-01', 5, nt);
    insert into sorties_d_immobilisations (id, dossier_id, immobilisation_id, nature, date_sortie, prix, quote_part_numerateur,
      quote_part_denominateur, annees_sous_bareme) values
      (st, dt, bt, 'cession', '2018-06-01', 18000, 1, 1, '{}'), (sr, dt, br, 'retrait', '2018-06-01', 10000, 1, 1, '{}'),
      (se, de, be, 'cession', '2018-06-01', 18000, 1, 1, '{}'),
      (sf, dt, bf, 'cession', (now() at time zone 'Europe/Paris')::date + 30, 500, 1, 1, '{}');

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef` ou `client` sous la RLS, `proprio`
    -- hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus (LIKE)}.
    for e in select * from (values
      (1, '1. le catalogue : la colonne en cascade, ses contraintes, la garde après la porte, la fonction, ses droits, les trois rôles',
        null, 'proprio', 'select 1',
        $q$(select string_agg(c.conname || '=' || c.contype::text || coalesce(nullif(c.confdeltype::text, ' '), ''), ',' order by c.conname collate "C")
              from pg_constraint c where c.conrelid = 'public.ecritures_brouillon'::regclass and pg_get_constraintdef(c.oid) like '%sortie_id%')
           || ' | ' || (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
                         where t.tgrelid = 'public.ecritures_brouillon'::regclass and (t.tgname = '_acces_avant_les_gardes' or t.tgname like '%sortie%'))
           || ' | ' || (select p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') from pg_proc p
                         where p.oid = 'public.ecrire_sortie_d_immobilisation(uuid, jsonb)'::regprocedure)
           || ' ' || has_function_privilege('authenticated', 'public.ecrire_sortie_d_immobilisation(uuid, jsonb)', 'execute')::text
           || ' ' || has_function_privilege('anon', 'public.ecrire_sortie_d_immobilisation(uuid, jsonb)', 'execute')::text
           || ' ' || has_function_privilege('authenticated', 'public.garder_sortie_citee_par_une_ecriture()', 'execute')::text
           || ' ' || has_function_privilege('authenticated', 'public.garder_lignes_de_la_sortie()', 'execute')::text
           || ' ' || (select p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') from pg_proc p
                         where p.oid = 'public.garder_lignes_de_la_sortie()'::regprocedure)
           || ' | ' || (select string_agg(r.role || ' ' || r.compte_defaut || ' ' || r.ordre, ',' order by r.ordre) from roles_comptables r
                         where r.role in ('valeur_des_immobilisations_cedees', 'produits_des_cessions', 'creances_sur_cessions'))$q$,
        -- les paires des sources sœurs (INV2, LIA2, AFF2), attendues quand leur colonne est en base
        'OK', concat_ws(',',
          case when exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'affectation_id' and not a.attisdropped) then 'ecritures_brouillon_affectation_hors_des_sorties=c' end,
          case when exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'operation_inventaire_id' and not a.attisdropped) then 'ecritures_brouillon_inventaire_hors_des_sorties=c' end,
          'ecritures_brouillon_libre_hors_des_sorties=c,ecritures_brouillon_sortie=fc,ecritures_brouillon_sortie_hors_de_l_ouverture=c',
          case when exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'compte_bancaire_ajoute_id' and not a.attisdropped) then 'ecritures_brouillon_sortie_hors_du_solde_d_ouverture=c' end,
          'ecritures_brouillon_sortie_sans_autre_source=c',
          case when exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'stock_de_cloture_id' and not a.attisdropped) then 'ecritures_brouillon_stock_hors_des_sorties=c' end)
        || ' | _acces_avant_les_gardes,ecritures_brouillon_sortie_lignes,ecritures_brouillon_sortie_lignes_modification,ecritures_brouillon_sortie_lignes_retrait,ecritures_brouillon_tient_sa_citation_sortie'
        || ' | true search_path=public true false false false true search_path=public | valeur_des_immobilisations_cedees 657000 700,produits_des_cessions 757000 710,creances_sur_cessions 462000 720'),
      (2, '2. en trésorerie : le complément et la sortie de l''actif, cinq lignes équilibrées, du jour de la sortie ; réécrite, remplacée',
        null, 'chef', format('select public.ecrire_sortie_d_immobilisation(%L, %L); select public.ecrire_sortie_d_immobilisation(%L, %L)', st, sortie_t, st, sortie_t),
        format(lignes_de, dt, st), 'OK', '5 32500.00 32500.00 5'),
      (3, '3. fausse d''un centime : refusée', null, 'chef',
        format('select public.ecrire_sortie_d_immobilisation(%L, %L)', st, replace(sortie_t, '15166.67', '15166.66')),
        null, '22023', 'L''écriture proposée ne correspond pas à la sortie de ce bien.'),
      (4, '4. en trésorerie, le prix n''entre pas par la sortie (le relevé l''apportera) : refusé', null, 'chef',
        format('select public.ecrire_sortie_d_immobilisation(%L, %L)', st, ((sortie_t::jsonb) || (prix_e::jsonb))::text),
        null, '22023', 'L''écriture proposée ne correspond pas%'),
      (5, '5. en engagement : le prix au 757 face au 462', null, 'chef',
        format('select public.ecrire_sortie_d_immobilisation(%L, %L)', se, ((sortie_t::jsonb) || (prix_e::jsonb))::text),
        format(lignes_de, de, se) || $q$ || ' ' || (select count(*) from ecritures_brouillon where sortie_id = '$q$ || se || $q$' and compte = '462000' and sens = 'debit' and montant = 18000)$q$,
        'OK', '7 50500.00 50500.00 7 1'),
      (6, '6. un retrait : la valeur vénale au 757 face à l''exploitant', null, 'chef',
        format('select public.ecrire_sortie_d_immobilisation(%L, %L)', sr, ((sortie_t::jsonb) || (prix_r::jsonb))::text),
        format(lignes_de, dt, sr), 'OK', '7 42500.00 42500.00 7'),
      (7, '7. le client du dossier : refusé', null, 'client',
        format('select public.ecrire_sortie_d_immobilisation(%L, %L)', st, sortie_t), null, '42501', 'Accès refusé à cette sortie.'),
      (8, '8. une sortie à venir ne s''écrit pas', null, 'chef',
        format('select public.ecrire_sortie_d_immobilisation(%L, %L)', sf, '[]'), null, '22023', 'La sortie du % ne s''écrit pas avant son jour.'),
      (9, '9. la dotation 2018 entière du bien sorti : refusée', null, 'chef',
        format('select public.ecrire_dotation_amortissement(%L, 2018, %L)', bt, dotation), null, '22023',
        'Ce bien sort du registre le 01/06/2018 : sa dotation 2018 est dans l''écriture de sa sortie, arrêtée à la veille.'),
      (10, '10. la dotation 2017 s''écrit comme hier', null, 'chef',
        format('select public.ecrire_dotation_amortissement(%L, 2017, %L)', bt, dotation),
        format($q$(select count(*)::text from ecritures_brouillon where immobilisation_id = %L and date = '2017-12-31')$q$, bt), 'OK', '2'),
      (11, '11. la dotation 2018 encore écrite retient la sortie ; une liste vide la retire, puis la sortie s''écrit',
        format($q$insert into ecritures_brouillon (dossier_id, immobilisation_id, date, compte, libelle, montant, sens, statut) values
          (%1$L, %2$L, '2018-12-31', '681100', 'x', 6000, 'debit', 'proposee'), (%1$L, %2$L, '2018-12-31', '281820', 'x', 6000, 'credit', 'proposee')$q$, dt, bt),
        'chef', format($q$do $g$ begin
            begin perform public.ecrire_sortie_d_immobilisation(%1$L, %2$L); raise exception 'non retenue';
            exception when sqlstate '23514' then if sqlerrm not like 'La dotation 2018 de ce bien est encore écrite : retirez-la d''abord%%' then raise; end if; end;
            perform public.ecrire_dotation_amortissement(%3$L, 2018, '[]'); perform public.ecrire_sortie_d_immobilisation(%1$L, %2$L); end $g$$q$, st, sortie_t, bt),
        format(lignes_de, dt, st) || format($q$ || ' ' || (select count(*) from ecritures_brouillon where immobilisation_id = %L)$q$, bt), 'OK', '5 32500.00 32500.00 5 0'),
      -- 12 et 13 : sous la réservation de la fonction qui écrit (06/12/2026), pour que ce soit la contrainte et la garde de la
      -- citation qui refusent ; sans elle, la garde des lignes refuse d'abord (lignesDesSorties.sql).
      (12, '12. une ligne qui cite la sortie et une source d''hier : refusée', null, 'proprio',
        format($q$select set_config('jd.ecriture_sortie', %2$L, true);
          insert into ecritures_brouillon (dossier_id, sortie_id, immobilisation_id, date, compte, libelle, montant, sens, statut)
          values (%1$L, %2$L, %3$L, '2018-12-31', '681100', 'x', 1, 'debit', 'proposee')$q$, dt, st, bt), null, '23514', '%ecritures_brouillon_sortie_sans_autre_source%'),
      (13, '13. une ligne qui cite la sortie d''un autre dossier : refusée', null, 'proprio',
        format($q$select set_config('jd.ecriture_sortie', %2$L, true);
          insert into ecritures_brouillon (dossier_id, sortie_id, date, compte, libelle, montant, sens, statut)
          values (%1$L, %2$L, '2018-06-01', '681100', 'x', 1, 'debit', 'proposee')$q$, de, st), null, '23514', 'Une écriture ne cite qu''une sortie de son dossier.'),
      (14, '14. une écriture de sortie validée ne se remplace plus',
        -- une ligne validée ne s'insère que sous le marqueur de la validation de son exercice (la garde du brouillon), et une ligne
        -- d'une sortie sous la réservation de la fonction qui l'écrit (06/12/2026) : posés ici, retirés aussitôt
        format($q$select set_config('jd.validation_exercice', %1$L, true); select set_config('jd.ecriture_sortie', %2$L, true);
          insert into ecritures_brouillon (dossier_id, sortie_id, date, compte, libelle, montant, sens, statut, valide_le, journal_code,
          numero_ecriture, piece_ref, piece_date, compte_lib) values (%1$L, %2$L, '2018-06-01', '681100', 'x', 1, 'debit', 'validee', now(), 'OD', 1, 'S1',
          '2018-06-01', 'Dotations');
          select set_config('jd.validation_exercice', '', true); select set_config('jd.ecriture_sortie', '', true)$q$, dt, st),
        'chef', format('select public.ecrire_sortie_d_immobilisation(%L, %L)', st, sortie_t), null, '23514', 'L''écriture de cette sortie est validée : elle ne se remplace plus.'),
      (15, '15. la sortie retirée emporte son écriture proposée', null, 'chef',
        format('select public.ecrire_sortie_d_immobilisation(%1$L, %2$L); delete from sorties_d_immobilisations where id = %1$L', st, sortie_t),
        format($q$(select count(*)::text from ecritures_brouillon where sortie_id = %L or dossier_id = %L)$q$, st, dt), 'OK', '0'),
      (16, '16. avant l''ouverture : rien ne s''écrit, une liste vide retire',
        format($q$insert into a_nouveaux (dossier_id, date, compte, sens, montant, source_nom, source_empreinte) values
          (%L, '2019-01-01', '512000', 'debit', 1, 'essai', repeat('0', 64))$q$, de),
        'chef', format($q$do $g$ begin
            begin perform public.ecrire_sortie_d_immobilisation(%1$L, %2$L); raise exception 'non retenue';
            exception when sqlstate '22023' then if sqlerrm not like 'La sortie du 01/06/2018 précède l''ouverture du dossier%%' then raise; end if; end;
            perform public.ecrire_sortie_d_immobilisation(%1$L, '[]'); end $g$$q$, se, sortie_t),
        format($q$(select count(*)::text from ecritures_brouillon where sortie_id = %L)$q$, se), 'OK', '0')
    ) as t(rang, etape, pose, qui, geste, relu, code, attendu)
    loop
      v_code := null; v_msg := null; v_obs := null;
      begin
        if e.pose is not null then execute e.pose; end if;
        if e.qui <> 'proprio' then
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'chef' then chef else client end,
            'role', 'authenticated', 'aal', 'aal2')::text, true);
        end if;
        execute e.geste;
        execute 'reset role';
        perform set_config('request.jwt.claims', '', true);
        if e.relu is not null then execute 'select ' || e.relu into v_obs; end if;
        raise exception 'ESSAI_OK:%', coalesce(v_obs, '-');
      exception when others then
        get stacked diagnostics v_code = returned_sqlstate, v_msg = message_text;
        if v_msg like 'ESSAI_OK:%' then v_code := 'OK'; v_obs := substr(v_msg, 10); v_msg := null; end if;
      end;
      execute 'reset role';
      perform set_config('request.jwt.claims', '', true);
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape,
        'ok', v_code = e.code and (case when e.code = 'OK' then v_obs like e.attendu else v_msg like e.attendu end),
        'observe', v_code || ' ' || coalesce(v_msg, v_obs, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs natures, biens, sorties ou écritures',
    'ok', not exists (select 1 from dossiers where id in (dt, de))
      and not exists (select 1 from natures_immobilisation where id in (nt, ne))
      and not exists (select 1 from immobilisations where id in (bt, br, be, bf))
      and not exists (select 1 from sorties_d_immobilisations where dossier_id in (dt, de))
      and not exists (select 1 from ecritures_brouillon where dossier_id in (dt, de)),
    'observe', 'relu');
  perform set_config('essai.ecritures_des_sorties', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.ecritures_des_sorties')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
