-- UNE PIÈCE RÉGLÉE GARDE SON TYPE (PIECETYPEQ1-Q1 (A) ; la n° 54 `type_d_une_piece_reglee`, appliquée par l'outil le 17/12/2026,
-- en production depuis (325) : supabase/schema/20261217170000_type_d_une_piece_reglee.sql ; son retour :
-- supabase/preparees/retour/). À rejouer après toute migration qui touche
-- `garder_type_d_une_piece_reglee`, la garde de l'exemplaire ou celle de la caisse, ou qui pose un déclencheur BEFORE sur `pieces`.
-- SANS LA MIGRATION (la garde absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : la garde `security definer`, son chemin fixé, exécutable par aucun rôle de l'API, à l'empreinte de son
--      corps ; son déclencheur BEFORE UPDATE par ligne, sans liste de colonnes, sous la condition que le type change ; son rang
--      (après la garde de l'exemplaire et celle de la caisse, avant la dernière, qui juge le dossier de la pièce) ;
--   2. LES REFUS, pour tout auteur, sous les mots de l'écran (src/lib/typeDUnePieceReglee.ts) : une pièce rapprochée d'un
--      mouvement du relevé (le membre de l'équipe, le super-administrateur sous la RLS, le propriétaire hors d'elle, l'upsert dont
--      la ligne en conflit se met à jour, vers chacun des autres types) ; une pièce réglée par la part d'un virement groupé ; une
--      pièce payée par la caisse (d'une vente vers un achat ; vers « autre », les mots de la garde de la caisse, qui tire avant) ;
--      une pièce rapprochée ET payée par la caisse, sous les mots du rapprochement, d'abord comme à l'écran ;
--   3. CE QUI PASSE : une écriture de la pièce rapprochée qui garde son type (un autre champ ; le même type réécrit) ; une pièce que
--      rien ne règle ; la pièce dont le rapprochement est annulé, celle dont le virement groupé est retiré, celle dont le paiement
--      de la caisse est retiré ; la pièce qu'un mouvement cite sans être rapproché, ou que règle la part d'un mouvement que rien ne
--      marque « virement groupé » (l'écran ne les compte pas) ; l'insertion du super-administrateur (la restauration réinsère).
--
-- Un dossier jetable du cabinet du dossier `test` (préfixe `7e9e5400-0000-4000-8000`), en trésorerie, sans reprise : DA ; ses
-- pièces PR, PG1, PG2, PK, PM, PL, PN ; ses mouvements LR, LG, LN, LH, LM ; la part de LH qui règle PN, posée hors de toute
-- fonction (un état que l'écran ignore) ; le membre de l'équipe du dossier `test` assigné à DA le temps de l'essai. Chaque étape
-- se joue dans sa sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) : ce que le membre pose d'abord (un rapprochement, un
-- virement groupé, un paiement de la caisse, et leur retrait), puis le geste (du membre ou du super-administrateur sous la RLS, ou
-- du propriétaire), puis ce qu'on relit ; le jeu s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit.
-- Les verdicts voyagent dans un réglage LOCAL à la transaction (`essai.type_d_une_piece_reglee`) : le fichier se joue d'un seul
-- appel, ne crée ni table ni fonction, ne contient aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors
-- de son dossier. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`).
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  da constant text := '7e9e5400-0000-4000-8000-0000000000d1';
  pr constant text := '7e9e5400-0000-4000-8000-0000000000b1';
  pg1 constant text := '7e9e5400-0000-4000-8000-0000000000b2';
  pg2 constant text := '7e9e5400-0000-4000-8000-0000000000b3';
  pk constant text := '7e9e5400-0000-4000-8000-0000000000b4';
  pm constant text := '7e9e5400-0000-4000-8000-0000000000b5';
  pl constant text := '7e9e5400-0000-4000-8000-0000000000b6';
  pn constant text := '7e9e5400-0000-4000-8000-0000000000b7';
  ps constant text := '7e9e5400-0000-4000-8000-0000000000b8';
  lr constant text := '7e9e5400-0000-4000-8000-0000000000e1';
  lg constant text := '7e9e5400-0000-4000-8000-0000000000e2';
  ln constant text := '7e9e5400-0000-4000-8000-0000000000e3';
  lh constant text := '7e9e5400-0000-4000-8000-0000000000e4';
  lm constant text := '7e9e5400-0000-4000-8000-0000000000e5';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  -- Le 15 janvier de l'année en cours à Paris, ou de la précédente avant qu'il soit passé : une opération de caisse ne se date
  -- pas dans l'avenir (le 01/01/2027, le 15/01/2027 l'était, et les deux cas de la caisse tombaient sur ce refus).
  date_e constant date := make_date(extract(year from ((now() at time zone 'Europe/Paris')::date - 15))::integer, 1, 15);
  appliquee constant boolean := to_regprocedure('public.garder_type_d_une_piece_reglee()') is not null;
  rapprochee constant text := 'Cette pièce est rapprochée d’un mouvement du relevé : son type ne change pas, il inverserait le sens d’une écriture déjà passée. Annulez d’abord le rapprochement dans Banque, puis changez le type.';
  payee constant text := 'Un paiement de la caisse règle cette pièce : son type ne change pas, il inverserait le sens d’une opération déjà écrite. Retirez d’abord ce paiement, puis changez le type.';
  -- Les gestes que le membre pose d'abord, comme l'écran : le rapprochement de PR (Banque), le virement groupé de PG1 et PG2, le
  -- paiement de PK par la caisse.
  rapprocher_pr constant text := $q$update lignes_bancaires set statut = 'rapprochee', piece_id = '{PR}' where id = '{LR}';$q$;
  grouper constant text := $q$select regler_pieces_par_mouvement('{LG}', '[{"piece_id": "{PG1}", "montant": -10}, {"piece_id": "{PG2}", "montant": -20}]'::jsonb);$q$;
  payer_pk constant text := $q$select regler_piece_par_la_caisse('{DA}', '{PK}', '{DE}', 15);$q$;
  -- L'upsert d'une application : la pièce PR réécrite par son identifiant, son type pris dans la proposition.
  upsert constant text := $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, storage_hash, type_piece, statut, date_piece,
      montant_ht, montant_tva, montant_ttc)
    values ('{PR}', '{DA}', '{DA}/essai-piecetype-pr.pdf', 'essai-piecetype-pr.pdf', repeat('1', 64), 'vente', 'a_valider', '{DE}', 10, 0, 10)
    on conflict (id) do update set type_piece = excluded.type_piece;$q$;
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.type_d_une_piece_reglee', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la préparée n° 54 type_d_une_piece_reglee (PIECETYPEQ1-Q1)', 'ok', true,
      'observe', 'absente : seul l''écran refuse le changement de type d''une pièce réglée ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI PIECETYPE DA', cabinet, 'tresorerie', '455000');
    insert into dossier_assignations (dossier_id, user_id) values (da::uuid, membre::uuid);
    insert into pieces (id, dossier_id, storage_path, nom_fichier, storage_hash, type_piece, statut, date_piece, montant_ht,
                        montant_tva, montant_ttc) values
      (pr::uuid, da::uuid, da || '/essai-piecetype-pr.pdf', 'essai-piecetype-pr.pdf', repeat('1', 64), 'achat', 'a_valider', date_e, 10, 0, 10),
      (pg1::uuid, da::uuid, da || '/essai-piecetype-pg1.pdf', 'essai-piecetype-pg1.pdf', repeat('2', 64), 'achat', 'a_valider', date_e, 10, 0, 10),
      (pg2::uuid, da::uuid, da || '/essai-piecetype-pg2.pdf', 'essai-piecetype-pg2.pdf', repeat('3', 64), 'achat', 'a_valider', date_e, 20, 0, 20),
      (pk::uuid, da::uuid, da || '/essai-piecetype-pk.pdf', 'essai-piecetype-pk.pdf', repeat('4', 64), 'vente', 'a_valider', date_e, 15, 0, 15),
      (pm::uuid, da::uuid, da || '/essai-piecetype-pm.pdf', 'essai-piecetype-pm.pdf', repeat('5', 64), 'vente', 'a_valider', date_e, 20, 0, 20),
      (pl::uuid, da::uuid, da || '/essai-piecetype-pl.pdf', 'essai-piecetype-pl.pdf', repeat('6', 64), 'achat', 'a_valider', date_e, 10, 0, 10),
      (pn::uuid, da::uuid, da || '/essai-piecetype-pn.pdf', 'essai-piecetype-pn.pdf', repeat('7', 64), 'achat', 'a_valider', date_e, 10, 0, 10);
    -- LN cite PN sans être rapproché ; LH est rapproché sans rien qui le marque « virement groupé », et une part de LH règle PN :
    -- deux états que l'écran ne compte pas (`paiementsDesPieces`), posés hors de toute fonction.
    insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, piece_id) values
      (lr::uuid, da::uuid, date_e, 'ESSAI PIECETYPE LR', -10, 'non_rapprochee', null),
      (lg::uuid, da::uuid, date_e, 'ESSAI PIECETYPE LG', -30, 'non_rapprochee', null),
      (ln::uuid, da::uuid, date_e, 'ESSAI PIECETYPE LN', -10, 'non_rapprochee', pn::uuid),
      (lh::uuid, da::uuid, date_e, 'ESSAI PIECETYPE LH', -10, 'rapprochee', null),
      (lm::uuid, da::uuid, date_e, 'ESSAI PIECETYPE LM', 5, 'rapprochee', pm::uuid);
    insert into reglements_groupes (dossier_id, ligne_bancaire_id, piece_id, montant) values (da::uuid, lh::uuid, pn::uuid, -10);

    -- Une étape : {rang, étape, ce que le membre pose d'abord, qui fait le geste (`membre` ou `super` sous la RLS, `proprio`
    -- hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus}.
    for e in select * from (values
      (1, '1. le catalogue : la garde aux droits de son propriétaire, son chemin fixé, exécutable par aucun rôle de l''API, à l''empreinte de son corps ; son déclencheur BEFORE UPDATE par ligne',
        null, 'proprio', null,
        $q$(select p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') || ' ' || md5(replace(p.prosrc, chr(13), '')) from pg_proc p
             where p.oid = 'public.garder_type_d_une_piece_reglee()'::regprocedure)
           || ' ' || has_function_privilege('authenticated', 'public.garder_type_d_une_piece_reglee()', 'execute')
           || ' ' || has_function_privilege('anon', 'public.garder_type_d_une_piece_reglee()', 'execute')
           || ' ' || has_function_privilege('service_role', 'public.garder_type_d_une_piece_reglee()', 'execute')
           || ' ' || (select string_agg(t.tgrelid::regclass::text || ':' || t.tgtype || ':' || t.tgenabled::text, ',' order by t.tgname collate "C")
                        from pg_trigger t where t.tgfoid = 'public.garder_type_d_une_piece_reglee()'::regprocedure and not t.tgisinternal)$q$,
        'OK', 'true search_path=public 0a7397a70f2458f72d05ae39ffabc20a false false false pieces:19:O'),
      (2, '1b. sa définition : sans liste de colonnes, sous la condition que le type change',
        null, 'proprio', null,
        $q$(select string_agg(pg_get_triggerdef(t.oid), ' ; ' order by t.tgname collate "C") from pg_trigger t
             where t.tgfoid = 'public.garder_type_d_une_piece_reglee()'::regprocedure and not t.tgisinternal)$q$,
        'OK', 'CREATE TRIGGER pieces_reglees_gardent_leur_type BEFORE UPDATE ON public.pieces FOR EACH ROW WHEN ((old.type_piece IS DISTINCT FROM new.type_piece)) EXECUTE FUNCTION garder_type_d_une_piece_reglee()'),
      (3, '1c. son rang parmi les BEFORE de la pièce : après la garde de l''exemplaire et celle de la caisse, avant la dernière',
        null, 'proprio', null,
        $q$(select string_agg(t.tgname, '<' order by t.tgname collate "C") from pg_trigger t
             where t.tgrelid = 'public.pieces'::regclass and not t.tgisinternal and (t.tgtype & 2) = 2
               and t.tgname in ('pieces_exemplaire_de_facture', 'pieces_payees_par_la_caisse', 'pieces_reglees_gardent_leur_type', 'pieces_vers_un_autre_dossier'))
           || ' ; la dernière : ' || (select t.tgname from pg_trigger t
             where t.tgrelid = 'public.pieces'::regclass and not t.tgisinternal and (t.tgtype & 2) = 2
             order by t.tgname collate "C" desc limit 1)$q$,
        'OK', 'pieces_exemplaire_de_facture<pieces_payees_par_la_caisse<pieces_reglees_gardent_leur_type<pieces_vers_un_autre_dossier ; la dernière : pieces_vers_un_autre_dossier'),
      (4, '2. le membre fait d''une pièce d''achat rapprochée d''un mouvement du relevé une pièce de vente : refusé',
        rapprocher_pr, 'membre', $q$update pieces set type_piece = 'vente' where id = '{PR}';$q$,
        null, '23514', rapprochee),
      (5, '2b. … le super-administrateur, sous la RLS : refusé de même',
        rapprocher_pr, 'super', $q$update pieces set type_piece = 'vente' where id = '{PR}';$q$,
        null, '23514', rapprochee),
      (6, '2c. … le propriétaire, hors de la RLS : refusé de même',
        rapprocher_pr, 'proprio', $q$update pieces set type_piece = 'vente' where id = '{PR}';$q$,
        null, '23514', rapprochee),
      (7, '2d. … l''upsert dont la ligne en conflit se met à jour : refusé de même',
        rapprocher_pr, 'membre', upsert,
        null, '23514', rapprochee),
      (8, '2e. … vers une note de frais : refusé de même',
        rapprocher_pr, 'membre', $q$update pieces set type_piece = 'note_frais' where id = '{PR}';$q$,
        null, '23514', rapprochee),
      (9, '2f. … vers « autre » : refusé de même',
        rapprocher_pr, 'membre', $q$update pieces set type_piece = 'autre' where id = '{PR}';$q$,
        null, '23514', rapprochee),
      (10, '3. une pièce réglée par la part d''un virement groupé, passée de l''achat à la vente : refusé, sous les mots du rapprochement',
        grouper, 'membre', $q$update pieces set type_piece = 'vente' where id = '{PG2}';$q$,
        null, '23514', rapprochee),
      (11, '4. une pièce de vente payée par la caisse, passée à l''achat : refusé',
        payer_pk, 'membre', $q$update pieces set type_piece = 'achat' where id = '{PK}';$q$,
        null, '23514', payee),
      (12, '4b. … par le propriétaire, hors de la RLS : refusé de même',
        payer_pk, 'proprio', $q$update pieces set type_piece = 'achat' where id = '{PK}';$q$,
        null, '23514', payee),
      (13, '4c. … vers « autre » : les mots de la garde de la caisse, qui tire avant',
        payer_pk, 'membre', $q$update pieces set type_piece = 'autre' where id = '{PK}';$q$,
        null, '23514', 'Cette pièce est payée par la caisse : elle reste une pièce d''achat ou de vente tant que ce paiement n''est pas retiré.'),
      (14, '5. une pièce de vente rapprochée d''un crédit ET payée par la caisse : les mots du rapprochement, d''abord, comme à l''écran',
        $q$select regler_piece_par_la_caisse('{DA}', '{PM}', '{DE}', 15);$q$, 'membre', $q$update pieces set type_piece = 'achat' where id = '{PM}';$q$,
        null, '23514', rapprochee),
      (15, '6. la pièce rapprochée, un autre champ changé, son type renvoyé tel quel (la fiche d''une pièce) : accepté (le contrôle positif)',
        rapprocher_pr, 'membre', $q$update pieces set type_piece = 'achat', tiers = 'ESSAI PIECETYPE TIERS' where id = '{PR}';$q$,
        $q$(select type_piece || ' ' || tiers from pieces where id = '{PR}')$q$, 'OK', 'achat ESSAI PIECETYPE TIERS'),
      (16, '6b. une pièce que rien ne règle passe de l''achat à la vente : accepté',
        rapprocher_pr, 'membre', $q$update pieces set type_piece = 'vente' where id = '{PL}';$q$,
        $q$(select type_piece from pieces where id = '{PL}')$q$, 'OK', 'vente'),
      (17, '6c. le rapprochement annulé, la pièce passe à la vente : accepté',
        rapprocher_pr || $q$ update lignes_bancaires set statut = 'non_rapprochee', piece_id = null where id = '{LR}';$q$,
        'membre', $q$update pieces set type_piece = 'vente' where id = '{PR}';$q$,
        $q$(select type_piece from pieces where id = '{PR}')$q$, 'OK', 'vente'),
      (18, '6d. le virement groupé retiré, sa pièce passe à la vente : accepté',
        grouper || $q$ select retirer_reglement_groupe('{LG}');$q$,
        'membre', $q$update pieces set type_piece = 'vente' where id = '{PG2}';$q$,
        $q$(select type_piece from pieces where id = '{PG2}')$q$, 'OK', 'vente'),
      (19, '6e. le paiement de la caisse retiré, la pièce passe à l''achat : accepté',
        payer_pk || $q$ select retirer_operation_caisse('{DA}', (select o.id from operations_caisse o where o.piece_id = '{PK}' and o.retire_le is null));$q$,
        'membre', $q$update pieces set type_piece = 'achat' where id = '{PK}';$q$,
        $q$(select type_piece from pieces where id = '{PK}')$q$, 'OK', 'achat'),
      (20, '6f. une pièce qu''un mouvement cite sans être rapproché, et que règle la part d''un mouvement que rien ne marque « virement groupé » : accepté, comme à l''écran',
        null, 'membre', $q$update pieces set type_piece = 'vente' where id = '{PN}';$q$,
        $q$(select type_piece from pieces where id = '{PN}')$q$, 'OK', 'vente'),
      (21, '6g. le super-administrateur insère une pièce de vente, comme la restauration la réinsère : accepté',
        null, 'super', $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, storage_hash, type_piece, statut, date_piece,
             montant_ht, montant_tva, montant_ttc)
           values ('{PS}', '{DA}', '{DA}/essai-piecetype-ps.pdf', 'essai-piecetype-ps.pdf', repeat('8', 64), 'vente', 'a_valider', '{DE}', 10, 0, 10);$q$,
        $q$(select type_piece from pieces where id = '{PS}')$q$, 'OK', 'vente')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(replace(v_textes[i], '{DA}', da), '{PR}', pr), '{PG1}', pg1), '{PG2}', pg2), '{PK}', pk);
          v_textes[i] := replace(replace(replace(replace(replace(v_textes[i], '{PM}', pm), '{PL}', pl), '{PN}', pn), '{PS}', ps), '{DE}', date_e::text);
          v_textes[i] := replace(replace(replace(v_textes[i], '{LR}', lr), '{LG}', lg), '{LM}', lm);
        end loop;
        if v_textes[1] is not null then
          execute 'set local role authenticated';
          perform set_config('request.jwt.claims', json_build_object('sub', membre, 'role', 'authenticated')::text, true);
          execute v_textes[1];
          reset role;
          perform set_config('request.jwt.claims', '', true);
        end if;
        begin
          if v_textes[2] is not null then
            if e.qui in ('membre', 'super') then
              execute 'set local role authenticated';
              perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'membre' then membre else chef end,
                'role', 'authenticated')::text, true);
            end if;
            execute v_textes[2];
            reset role;
            perform set_config('request.jwt.claims', '', true);
          end if;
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
        'ok', v_code = e.code and v_msg = v_textes[4], 'observe', v_code || ' ' || coalesce(v_msg, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni le dossier jetable, ni ses pièces, mouvements, parts, opérations de caisse, assignation',
    'ok', not exists (select 1 from dossiers where id = da::uuid)
      and not exists (select 1 from pieces where id in (pr::uuid, pg1::uuid, pg2::uuid, pk::uuid, pm::uuid, pl::uuid, pn::uuid, ps::uuid))
      and not exists (select 1 from lignes_bancaires where id in (lr::uuid, lg::uuid, ln::uuid, lh::uuid, lm::uuid))
      and not exists (select 1 from reglements_groupes where dossier_id = da::uuid)
      and not exists (select 1 from operations_caisse where dossier_id = da::uuid)
      and not exists (select 1 from dossier_assignations where dossier_id = da::uuid),
    'observe', 'relu');
  perform set_config('essai.type_d_une_piece_reglee', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.type_d_une_piece_reglee')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
