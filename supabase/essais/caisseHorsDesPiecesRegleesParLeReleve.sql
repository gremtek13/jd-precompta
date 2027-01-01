-- LA CAISSE NE RÈGLE PAS UNE PIÈCE QUE LE RELEVÉ RÈGLE DÉJÀ (la préparée 74, `caisse_hors_des_pieces_reglees_par_le_releve`,
-- supabase/schema/20261227085430_caisse_hors_des_pieces_reglees_par_le_releve.sql ; COURSES2-Q1, l'établissement du 25/12/2026 ;
-- EN PRODUCTION depuis le 27/12/2026, 338, par l'outil).
-- SUR UNE RÉPLIQUE SEULEMENT, par psql, en UNE transaction annulée (`-1`, ou le `begin`/`rollback` du fichier). À rejouer après toute migration
-- qui touche `regler_piece_par_la_caisse`, `remplacer_paiement_par_la_caisse`, `retirer_operation_caisse` ou les déclencheurs de
-- `lignes_bancaires`, `reglements_groupes` et `operations_caisse`. SANS LA PRÉPARÉE (le corps de la n° 49 en base), il se dit EN
-- ATTENTE. Les deux courses (le rapprochement engagé avant ou après le paiement) se jouent à deux sessions dans
-- coursesADeuxSessions.sql, scénarios b et b2.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : la fonction aux droits de son propriétaire, son chemin fixé, exécutable par les connectés seuls ;
--   2. UNE PIÈCE QUE LE RELEVÉ RÈGLE — un mouvement rapproché, la part d'un virement groupé rapproché, un mouvement à l'écart
--      d'alignement près, une pièce à valider — ne se paie plus par la caisse : 23514, au client sous des mots sans la banque,
--      au cabinet sous les siens ; la correction d'un paiement de cette pièce non plus ; son retrait, si ;
--   3. CE QUI RESTE PAYABLE : une pièce dont le relevé a payé puis défait le paiement (un rejet), une pièce payée en partie pour
--      son reste, une pièce à valider au-delà (le montant lu peut être faux), une pièce au montant non lu ;
--   4. UNE PIÈCE VALIDÉE payée en partie par le relevé ne se paie pas au-delà de son reste : 22023, aux mots de chacun ;
--   5. UN AVOIR D'ACHAT RAPPROCHÉ ne se paie pas davantage (23514), et la lecture de « Mes pièces » ne le rend pas : l'écran l'offre,
--      la base le refuse après le clic (la limite dite dans src/lib/especesSurUnePieceRegleeParLeReleve.ts).
--
-- Un dossier jetable du cabinet du dossier `test` (préfixe `c0c0e740-0000-4000-8`), en trésorerie, exonéré, une caisse ouverte à
-- 500 € au 1er janvier 2026, son compte principal ; le compte client d'essai y a un accès « Caisse », « Dossier » et « Achats ». Chaque étape
-- sème ses pièces et ses mouvements (le propriétaire, hors de la RLS), puis fait son geste sous la RLS de son compte, et s'annule.
-- Le bilan : une ligne par étape, `ok` vrai partout.
\set ON_ERROR_STOP on
set client_min_messages = warning;
begin;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '83dfdfdd-8d8a-4cb6-a791-8443e60e1d3b';
  d constant text := 'c0c0e740-0000-4000-8000-000000000001';
  b constant text := 'c0c0e740-0000-4000-8100-000000000001';
  p constant text := 'c0c0e740-0000-4000-8200-000000000001';
  p2 constant text := 'c0c0e740-0000-4000-8300-000000000001';
  l1 constant text := 'c0c0e740-0000-4000-8500-000000000001';
  l2 constant text := 'c0c0e740-0000-4000-8600-000000000001';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := exists (select 1 from pg_proc x
    where x.oid = to_regprocedure('public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)')
      and position('réglerait deux fois' in x.prosrc) > 0);
  -- Les mots, ceux de la préparée ; src/lib/especesSurUnePieceRegleeParLeReleve.test.ts confronte ceux du client à l'écran.
  client_reglee constant text := 'Ton cabinet a déjà enregistré le règlement de cette pièce : un paiement en espèces la réglerait deux fois. Si tu l''as vraiment réglée en espèces, dis-le à ton cabinet.';
  chef_reglee constant text := 'Cette pièce est déjà réglée par le relevé (un mouvement rapproché, la part d''un virement groupé ou d''un virement mixte) : un paiement par la caisse la réglerait deux fois. Si ce rapprochement se trompe, annulez-le d''abord.';
  client_au_dela constant text := 'Avec ce que ton cabinet a déjà enregistré pour cette pièce, ce paiement la réglerait au-delà de son montant : vérifie le montant de tes espèces, ou demande à ton cabinet.';
  chef_au_dela constant text := 'Avec ce que le relevé et la caisse règlent déjà de cette pièce, ce paiement la réglerait de 40,00 € au-delà de son montant : saisissez au plus ce qui reste à régler.';
  -- Les semis : la pièce P (achat de 100 €, validée ou à valider, ou au montant non lu), un mouvement rapproché d'elle.
  piece constant text := $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, montant_ht, date_piece)
    values ('{P}', '{D}', '{D}/{P}.pdf', 'essai.pdf', 'achat', '{S}', {M}, {M}, '2026-03-01');$q$;
  rapproche constant text := $q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, source_fichier, statut, piece_id)
    values ('{L}', '{D}', '{B}', '2026-03-05', 'ESSAI', {M}, 'essai_74.csv', 'rapprochee', '{P}');$q$;
  payer constant text := $q$select (regler_piece_par_la_caisse('{D}', '{P}', '2026-03-06', {M})).genre::text$q$;
  e record; v_code text; v_msg text; v_textes text[]; v_res text;
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.caisse_hors_des_pieces_reglees', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la préparée 74 (caisse_hors_des_pieces_reglees_par_le_releve)', 'ok', true,
      'observe', 'absente : la caisse paie encore une pièce que le relevé règle déjà, retenue à la validation par pieces-payees-en-trop'))::text, true);
    return;
  end if;
  if cabinet is null or not exists (select 1 from auth.users where id = chef::uuid) or not exists (select 1 from auth.users where id = client::uuid) then
    raise exception 'ESSAI_IMPOSSIBLE : le dossier test, son chef de cabinet ou le client d''essai manque à cette réplique : rien n''est écrit.';
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values (d::uuid, 'ESSAI 74', cabinet, 'tresorerie', 'exonere');
    insert into comptes_bancaires (id, dossier_id, libelle, principal) values (b::uuid, d::uuid, 'Compte principal', true);
    -- « Achats » aussi : la lecture de « Mes pièces » (`achats_regles_par_le_releve`, étape 16) l'exige avec « Dossier ».
    insert into memberships (user_id, dossier_id, role, email, droit_caisse, droit_dossier, droit_achats)
      values (client::uuid, d::uuid, 'client', 'essai-74@example.test', true, true, true);
    insert into a_nouveaux (dossier_id, date, compte, compte_origine, libelle, sens, montant, source_nom, source_empreinte) values
      (d::uuid, '2026-01-01', '530000', '530000', 'Caisse', 'debit', 500, 'balance.csv', repeat('c', 64)),
      (d::uuid, '2026-01-01', '101000', '101000', 'Capital', 'credit', 500, 'balance.csv', repeat('c', 64));

    -- {rang, étape, le semis (le propriétaire), qui fait le geste (`client`, `chef`, `proprio`), le geste, le code attendu
    -- (`OK` : accepté) et le résultat ou les mots du refus}.
    for e in select * from (values
      (1, '1. le catalogue : aux droits de son propriétaire, son chemin fixé, exécutable par les connectés seuls, pas par l''anonyme',
        null, 'proprio',
        $q$select x.prosecdef || ':' || array_to_string(x.proconfig, ',') || ':' || has_function_privilege('authenticated', x.oid, 'execute')
             || ':' || has_function_privilege('anon', x.oid, 'execute') from pg_proc x
            where x.oid = 'public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)'::regprocedure$q$,
        'OK', 'true:search_path=public:true:false'),
      (2, '2. le client : une pièce validée rapprochée d''un mouvement ne se paie plus par la caisse (23514), sans un mot de la banque',
        replace(replace(piece, '{S}', 'validee'), '{M}', '100') || replace(rapproche, '{M}', '-100'), 'client', replace(payer, '{M}', '-100'),
        '23514', client_reglee),
      (3, '3. le cabinet : la même pièce, sous ses mots à lui, le remède dit',
        replace(replace(piece, '{S}', 'validee'), '{M}', '100') || replace(rapproche, '{M}', '-100'), 'chef', replace(payer, '{M}', '-100'),
        '23514', chef_reglee),
      (4, '4. le client : la part d''un virement groupé rapproché qui la règle',
        replace(replace(piece, '{S}', 'validee'), '{M}', '100')
          || $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, montant_ht, date_piece)
                values ('{P2}', '{D}', '{D}/{P2}.pdf', 'essai2.pdf', 'achat', 'validee', 50, 50, '2026-03-01');
              insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, source_fichier, statut, reglement_groupe)
                values ('{L}', '{D}', '{B}', '2026-03-05', 'ESSAI', -150, 'essai_74.csv', 'rapprochee', true);
              insert into reglements_groupes (dossier_id, ligne_bancaire_id, piece_id, montant) values ('{D}', '{L}', '{P}', -100), ('{D}', '{L}', '{P2}', -50);$q$,
        'client', replace(payer, '{M}', '-100'), '23514', client_reglee),
      (5, '5. le client : un mouvement rapproché à l''écart d''alignement près (99 € pour 100) la règle aussi',
        replace(replace(piece, '{S}', 'validee'), '{M}', '100') || replace(rapproche, '{M}', '-99'), 'client', replace(payer, '{M}', '-1'),
        '23514', client_reglee),
      (6, '6. le client : une pièce à valider rapprochée ne se paie pas davantage (le relevé la règle, quel que soit son statut)',
        replace(replace(piece, '{S}', 'a_valider'), '{M}', '100') || replace(rapproche, '{M}', '-100'), 'client', replace(payer, '{M}', '-100'),
        '23514', client_reglee),
      (7, '7. le client : un paiement du relevé puis son rejet (somme nulle) laissent la pièce payable par la caisse',
        replace(replace(piece, '{S}', 'validee'), '{M}', '100') || replace(rapproche, '{M}', '-100')
          || replace(replace(rapproche, '{L}', '{L2}'), '{M}', '100'), 'client', replace(payer, '{M}', '-100'),
        'OK', 'paiement'),
      (8, '8. le client : une pièce payée en partie par le relevé (40 € sur 100) se paie pour son reste',
        replace(replace(piece, '{S}', 'validee'), '{M}', '100') || replace(rapproche, '{M}', '-40'), 'client', replace(payer, '{M}', '-60'),
        'OK', 'paiement'),
      (9, '9. le client : la même, validée, ne se paie pas au-delà de son reste (22023)',
        replace(replace(piece, '{S}', 'validee'), '{M}', '100') || replace(rapproche, '{M}', '-40'), 'client', replace(payer, '{M}', '-100'),
        '22023', client_au_dela),
      (10, '10. le cabinet : la même, sous ses mots, l''excédent dit',
        replace(replace(piece, '{S}', 'validee'), '{M}', '100') || replace(rapproche, '{M}', '-40'), 'chef', replace(payer, '{M}', '-100'),
        '22023', chef_au_dela),
      (11, '11. le client : une pièce à valider payée en partie se paie au-delà, comme hier (son montant lu peut être faux)',
        replace(replace(piece, '{S}', 'a_valider'), '{M}', '100') || replace(rapproche, '{M}', '-40'), 'client', replace(payer, '{M}', '-100'),
        'OK', 'paiement'),
      (12, '12. le client : une pièce au montant non lu, rapprochée, n''est pas jugée par 8 bis (le préalable pieces-payees-en-trop reste son filet)',
        replace(replace(piece, '{S}', 'a_valider'), '{M}', 'null') || replace(rapproche, '{M}', '-100'), 'client', replace(payer, '{M}', '-100'),
        'OK', 'paiement'),
      (13, '13. le client : son paiement d''avant le rapprochement ne se corrige plus (le paiement corrigé, jugé par regler_piece_par_la_caisse)',
        replace(replace(piece, '{S}', 'validee'), '{M}', '100') || replace(rapproche, '{M}', '-100')
          || $q$insert into operations_caisse (id, dossier_id, genre, date, montant, piece_id, origine, cree_par)
                values ('c0c0e740-0000-4000-8700-000000000001', '{D}', 'paiement', '2026-03-02', -100, '{P}', 'client', '{CLIENT}');$q$,
        'client', $q$select (remplacer_paiement_par_la_caisse('{D}', 'c0c0e740-0000-4000-8700-000000000001', '2026-03-03', -100)).genre::text$q$,
        '23514', client_reglee),
      (14, '14. le client : ce paiement-là se retire encore',
        replace(replace(piece, '{S}', 'validee'), '{M}', '100') || replace(rapproche, '{M}', '-100')
          || $q$insert into operations_caisse (id, dossier_id, genre, date, montant, piece_id, origine, cree_par)
                values ('c0c0e740-0000-4000-8700-000000000001', '{D}', 'paiement', '2026-03-02', -100, '{P}', 'client', '{CLIENT}');$q$,
        'client', $q$select (retirer_operation_caisse('{D}', 'c0c0e740-0000-4000-8700-000000000001')).retire_le is not null$q$,
        'OK', 'true'),
      -- L'AVOIR D'ACHAT (relecture adverse du 26/12/2026, preparees-72-74#1) : 8 bis juge la valeur absolue du TTC, et refuse un
      -- avoir que le relevé a remboursé ; la lecture de « Mes pièces » (`achats_regles_par_le_releve`, `montant_ttc > 0`) ne le
      -- rend pas, l'écran l'offre donc avant le clic — la LIMITE dite en tête de src/lib/especesSurUnePieceRegleeParLeReleve.ts.
      (15, '15. le client : un avoir d''achat rapproché (le remboursement de 100 € au relevé) ne se paie pas par la caisse (23514)',
        replace(replace(replace(piece, '{S}', 'validee'), '{M}', '-100'), 'essai.pdf', 'avoir.pdf') || replace(rapproche, '{M}', '100'),
        'client', replace(payer, '{M}', '100'), '23514', client_reglee),
      (16, '16. le client : la lecture de « Mes pièces » ne rend pas cet avoir d''achat rapproché (le refus n''est dit qu''après le clic)',
        replace(replace(replace(piece, '{S}', 'validee'), '{M}', '-100'), 'essai.pdf', 'avoir.pdf') || replace(rapproche, '{M}', '100'),
        'client', $q$select coalesce(array_length(achats_regles_par_le_releve('{D}'), 1), 0)::text$q$, 'OK', '0')
    ) as x(rang, etape, semis, qui, geste, code, attendu)
    loop
      v_code := 'OK';
      v_msg := null;
      begin
        v_textes := array[e.semis, e.geste];
        for i in 1 .. 2 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(v_textes[i], '{D}', d), '{B}', b), '{P2}', p2), '{P}', p);
          v_textes[i] := replace(replace(replace(v_textes[i], '{L2}', l2), '{L}', l1), '{CLIENT}', client);
        end loop;
        if v_textes[1] is not null then
          -- Le semis d'un paiement d'avant (étapes 13 et 14) s'écrit sous le réglage de son opération, que la garde de la table exige.
          perform set_config('jd.caisse', 'c0c0e740-0000-4000-8700-000000000001', true);
          execute v_textes[1];
          perform set_config('jd.caisse', '', true);
        end if;
        begin
          if e.qui <> 'proprio' then
            execute 'set local role authenticated';
            perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'client' then client else chef end,
                                                                        'role', 'authenticated')::text, true);
          end if;
          execute v_textes[2] into v_res;
          reset role;
          perform set_config('request.jwt.claims', '', true);
          set constraints all immediate;
          set constraints all deferred;
          v_msg := coalesce(v_res, '');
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
        'ok', v_code = e.code and v_msg = e.attendu, 'observe', v_code || ' ' || coalesce(v_msg, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni le dossier jetable, ni ses pièces, son relevé, ses accès, sa caisse',
    'ok', not exists (select 1 from dossiers where id = d::uuid)
      and not exists (select 1 from pieces where dossier_id = d::uuid)
      and not exists (select 1 from lignes_bancaires where dossier_id = d::uuid)
      and not exists (select 1 from memberships where dossier_id = d::uuid)
      and not exists (select 1 from operations_caisse where dossier_id = d::uuid),
    'observe', 'relu');
  perform set_config('essai.caisse_hors_des_pieces_reglees', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.caisse_hors_des_pieces_reglees')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
rollback;
