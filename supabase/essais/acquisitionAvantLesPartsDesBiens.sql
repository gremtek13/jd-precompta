-- LA DATE D'ACQUISITION D'UN BIEN NE PASSE PAS APRÈS SES PARTS PROFESSIONNELLES, EN BASE (conception 71 ; MIXTE5-Q1 (A) ; la
-- préparée 73, supabase/preparees/20261224140000_acquisition_avant_les_parts_des_biens.sql, préparée le 24/12/2026, pas appliquée).
-- À rejouer après toute migration qui touche `immobilisations`, ses déclencheurs, `parts_professionnelles_des_biens`, sa garde ou la
-- porte d'accès. SANS LA MIGRATION (la garde de la date absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : le déclencheur (BEFORE UPDATE OF date_acquisition, la ligne dont la date change), sa fonction security definer
--      qu'aucun rôle de session n'exécute, son rang parmi les BEFORE du registre (après la porte et la garde de la validation, avant
--      `immobilisations_vers_un_autre_dossier`, la dernière) ; la garde des parts de la 65 reprise, la date relue APRÈS le verrou ;
--   2. LE REFUS, pour tout auteur (le chef, super-administrateur ; le propriétaire hors de la RLS ; le membre de l'équipe assigné) :
--      une date dont l'année suit une année où le bien porte une part, la plus ancienne nommée ; l'année même de la date passe ;
--   3. CE QUI N'EST PAS JUGÉ : une date avancée, un bien sans part, les parts d'un autre bien, le libellé et la mise en service, une
--      date redite ; le client, qui ne lit pas ce dossier, ne change rien ;
--   4. LE VERROU exclusif du bien, relu dans `pg_locks` ; la part refusée sur la date changée dans la même transaction ;
--   5. L'ORDRE : un exercice validé — la date portée dans son année se refuse d'abord pour l'exercice figé ; un bien sorti du
--      registre — la garde de la sortie parle, avec son remède, et celle-ci se tait (relecture adverse du 24/12/2026).
-- La course entre deux sessions (une part dite pendant que la date change, des deux côtés) ne se joue pas dans une transaction : elle
-- s'éprouve sur une réplique, en deux sessions (HISTORIQUE.md, « 24/12/2026 — MIXTE5-Q1 (A) »).
--
-- Un dossier jetable du cabinet du dossier `test` (préfixe `c0e73000-0000-4000-8000`) : DA, ses biens BA, BB et BC, acquis le
-- 1er juin 2024. Chaque étape se joue dans sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le
-- relit. Les verdicts voyagent dans un réglage LOCAL à la transaction (`essai.acquisition_avant_les_parts`) : le fichier se joue d'un
-- seul appel, ne crée ni table ni fonction, ne contient aucune instruction de suppression hors des gestes éprouvés (annulés), et ne
-- rend rien qui dépende d'une ligne hors de son dossier. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur
-- une réplique.

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  -- Le membre d'équipe des essais (ESSAIS-Q1), qui n'est pas super-administrateur, assigné à DA dans la transaction.
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  da constant text := 'c0e73000-0000-4000-8000-0000000000d1';
  ba constant text := 'c0e73000-0000-4000-8000-0000000000b1';
  bb constant text := 'c0e73000-0000-4000-8000-0000000000b2';
  bc constant text := 'c0e73000-0000-4000-8000-0000000000b3';
  -- La nature du dossier DA, qu'une sortie demande (elle donne les comptes de son écriture).
  na constant text := 'c0e73000-0000-4000-8000-0000000000a1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regprocedure('public.garder_acquisition_avant_les_parts_des_biens()') is not null;
  valide_2025 constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte, declaration) values ('{DA}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0,
    repeat('0', 64), '{}'::jsonb);$q$;
  -- La part du bien {B} pour l'année {A} : les deux tiers.
  part constant text := $q$insert into parts_professionnelles_des_biens (dossier_id, immobilisation_id, annee, part_pro_numerateur,
    part_pro_denominateur) values ('{DA}', '{B}', {A}, 2, 3);$q$;
  -- La date d'acquisition du bien {B} portée au {J}.
  date_ constant text := $q$update immobilisations set date_acquisition = '{J}' where id = '{B}';$q$;
  relue constant text := $q$(select date_acquisition::text from immobilisations where id = '{B}')$q$;
  -- Le bien {B} sorti du registre le 30/06/2026 (cédé), sous la nature {NA} du dossier.
  sortie constant text := $q$insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut, compte_immobilisation)
    values ('{NA}', '{DA}', 'ESSAI ACQUISITION DES BIENS NA', 3, '218300');
    update immobilisations set nature_id = '{NA}' where id = '{B}';
    insert into sorties_d_immobilisations (dossier_id, immobilisation_id, nature, date_sortie, prix, quote_part_numerateur,
      quote_part_denominateur, annees_sous_bareme) values ('{DA}', '{B}', 'cession', '2026-06-30', 100, 1, 1, '{}');$q$;
  -- Le verrou exclusif du bien BA, pris dans cette transaction (la clé à deux entiers des gardes de la 65).
  verrou constant text := $q$(select count(*)::text from pg_locks l where l.locktype = 'advisory' and l.pid = pg_backend_pid()
    and l.mode = 'ExclusiveLock' and l.objsubid = 2
    and l.classid = (hashtext('parts_des_biens_et_vehicules_au_reel')::bigint & 4294967295)::oid
    and l.objid = (hashtext('{BA}')::bigint & 4294967295)::oid)$q$;
  refus constant text := 'Ce bien porte une part professionnelle en {A}, une année qui précède cette date d''acquisition : retirez '
    || 'les parts des années d''avant l''acquisition avant de changer sa date.';
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.acquisition_avant_les_parts', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration acquisition_avant_les_parts_des_biens (la préparée 73, MIXTE5-Q1 (A))', 'ok', true,
      'observe', 'absente : la date d''acquisition d''un bien n''est pas encore jugée contre ses parts ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI ACQUISITION DES BIENS DA', cabinet, 'tresorerie', '455000');
    insert into immobilisations (id, dossier_id, libelle, valeur, date_acquisition, duree_annees) values
      (ba::uuid, da::uuid, 'ESSAI ACQUISITION DES BIENS BA', 3000, '2024-06-01', 3),
      (bb::uuid, da::uuid, 'ESSAI ACQUISITION DES BIENS BB', 1200, '2024-06-01', 3),
      (bc::uuid, da::uuid, 'ESSAI ACQUISITION DES BIENS BC', 1800, '2024-06-01', 3);
    insert into dossier_assignations (dossier_id, user_id) values (da::uuid, membre::uuid);

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef`, `client` ou `membre` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}.
    for e in select * from (values
      (1, '1. le catalogue : BEFORE UPDATE OF date_acquisition sur la ligne dont la date change, actif ; la fonction security definer, son chemin posé, qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(pg_get_triggerdef(t.oid) || ' ' || t.tgenabled::text, ' ; ') from pg_trigger t
             where t.tgfoid = 'public.garder_acquisition_avant_les_parts_des_biens()'::regprocedure and not t.tgisinternal)
           || ' | ' || (select p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') from pg_proc p
                         where p.oid = 'public.garder_acquisition_avant_les_parts_des_biens()'::regprocedure)
           || ' | ' || (has_function_privilege('anon', 'public.garder_acquisition_avant_les_parts_des_biens()', 'execute')
                        or has_function_privilege('authenticated', 'public.garder_acquisition_avant_les_parts_des_biens()', 'execute')
                        or has_function_privilege('service_role', 'public.garder_acquisition_avant_les_parts_des_biens()', 'execute'))::text$q$,
        'OK', 'CREATE TRIGGER immobilisations_tient_l_acquisition_avant_ses_parts BEFORE UPDATE OF date_acquisition ON public.immobilisations '
          || 'FOR EACH ROW WHEN ((old.date_acquisition IS DISTINCT FROM new.date_acquisition)) EXECUTE FUNCTION '
          || 'garder_acquisition_avant_les_parts_des_biens() O | true search_path=public | false'),
      (2, '2. son rang parmi les BEFORE du registre : après la porte et la garde de la validation, avant le déclencheur du dossier d''un bien, qui reste le dernier',
        null, 'proprio', null,
        $q$((select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
              where t.tgrelid = 'public.immobilisations'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
            ~ '^_acces_avant_les_gardes,immobilisations_figees_par_la_validation,(.*,)?immobilisations_tient_l_acquisition_avant_ses_parts,(.*,)?immobilisations_vers_un_autre_dossier$')::text$q$,
        'OK', 'true'),
      (3, '3. la garde des parts de la 65 reprise : la date d''acquisition relue APRÈS le verrou du bien, sa fonction toujours security definer, qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select (strpos(p.prosrc, 'perform pg_advisory_xact_lock(hashtext(''parts_des_biens_et_vehicules_au_reel''), hashtext(new.immobilisation_id::text));') > 0
                and strpos(p.prosrc, 'perform pg_advisory_xact_lock(hashtext(''parts_des_biens_et_vehicules_au_reel''), hashtext(new.immobilisation_id::text));')
                    < strpos(p.prosrc, 'if new.annee < (select extract(year from i.date_acquisition) from public.immobilisations i where i.id = new.immobilisation_id) then')
                and p.prosecdef and not has_function_privilege('authenticated', p.oid, 'execute'))::text
             from pg_proc p where p.oid = 'public.garder_parts_professionnelles_des_biens()'::regprocedure)$q$,
        'OK', 'true'),
      (4, '4. le cabinet porte la date au dernier jour de l''année de la plus ancienne part : acceptée, l''année même de la date garde sa part',
        replace(part, '{A}', '2024') || replace(part, '{A}', '2025'), 'chef', replace(date_, '{J}', '2024-12-31'),
        relue, 'OK', '2024-12-31'),
      (5, '5. au 1er janvier de l''année d''après : refusée (23514), l''année en cause nommée',
        replace(part, '{A}', '2024') || replace(part, '{A}', '2025'), 'chef', replace(date_, '{J}', '2025-01-01'),
        null, '23514', replace(refus, '{A}', '2024')),
      (6, '6. au-delà des deux parts : refusée, la PLUS ANCIENNE année en cause nommée (2024, non 2025)',
        replace(part, '{A}', '2025') || replace(part, '{A}', '2024'), 'chef', replace(date_, '{J}', '2026-03-01'),
        null, '23514', replace(refus, '{A}', '2024')),
      (7, '7. … ni hors de la RLS (le propriétaire)',
        replace(part, '{A}', '2024'), 'proprio', replace(date_, '{J}', '2025-01-01'),
        null, '23514', replace(refus, '{A}', '2024')),
      (8, '8. … ni par le membre de l''équipe assigné au dossier',
        replace(part, '{A}', '2024'), 'membre', replace(date_, '{J}', '2025-01-01'),
        null, '23514', replace(refus, '{A}', '2024')),
      (9, '9. la seule part de 2025 : la date portée en 2025 passe, en 2026 se refuse (2025 nommée)',
        replace(part, '{A}', '2025') || replace(date_, '{J}', '2025-07-01'), 'chef', replace(date_, '{J}', '2026-01-01'),
        null, '23514', replace(refus, '{A}', '2025')),
      (10, '10. une date avancée sous des parts : acceptée',
        replace(part, '{A}', '2024') || replace(part, '{A}', '2025'), 'chef', replace(date_, '{J}', '2023-01-15'),
        relue, 'OK', '2023-01-15'),
      (11, '11. un bien sans part : sa date change librement',
        null, 'chef', replace(replace(date_, '{J}', '2026-01-01'), '{B}', '{BC}'),
        replace(relue, '{B}', '{BC}'), 'OK', '2026-01-01'),
      (12, '12. les parts d''un autre bien ne retiennent rien',
        replace(replace(part, '{A}', '2024'), '{B}', '{BB}'), 'chef', replace(date_, '{J}', '2026-01-01'),
        relue, 'OK', '2026-01-01'),
      (13, '13. le libellé et la mise en service changés sous des parts : rien n''est jugé (le WHEN)',
        replace(part, '{A}', '2024'), 'chef',
        $q$update immobilisations set libelle = 'ESSAI ACQUISITION DES BIENS BA2', date_mise_en_service = '2025-02-01' where id = '{B}';$q$,
        $q$(select libelle || ' ' || date_mise_en_service::text || ' ' || date_acquisition::text from immobilisations where id = '{B}')$q$,
        'OK', 'ESSAI ACQUISITION DES BIENS BA2 2025-02-01 2024-06-01'),
      (14, '14. la date redite à l''identique sous des parts : rien n''est jugé',
        replace(part, '{A}', '2024'), 'chef', replace(date_, '{J}', '2024-06-01'),
        relue, 'OK', '2024-06-01'),
      (15, '15. le client, qui ne lit pas ce dossier, ne change rien : la date reste',
        replace(part, '{A}', '2024'), 'client', replace(date_, '{J}', '2025-01-01'),
        relue, 'OK', '2024-06-01'),
      (16, '16. le verrou exclusif du bien, pris par la garde de la date avant de lire les parts',
        replace(part, '{A}', '2024'), 'chef', replace(date_, '{J}', '2024-12-31'),
        verrou, 'OK', '1'),
      (17, '17. … et sur un bien sans part, la date changée : le même verrou',
        null, 'chef', replace(date_, '{J}', '2026-01-01'),
        verrou, 'OK', '1'),
      (18, '18. la date portée en 2025 dans la même transaction, la part de 2024 ensuite : refusée par la garde des parts',
        null, 'chef', replace(date_, '{J}', '2025-03-01') || replace(part, '{A}', '2024'),
        null, '23514', 'L''année précède l''acquisition du bien.'),
      (19, '19. un exercice 2025 validé : la date portée en 2025 se refuse d''abord pour l''exercice figé (la garde de la validation tire avant)',
        replace(part, '{A}', '2024') || valide_2025, 'chef', replace(date_, '{J}', '2025-03-01'),
        null, '23514', '%la date d''acquisition d''un bien ne s''y porte plus%'),
      (20, '20. … la date portée en 2026, au-delà de l''exercice figé : refusée pour la part de 2024',
        replace(part, '{A}', '2024') || valide_2025, 'chef', replace(date_, '{J}', '2026-03-01'),
        null, '23514', replace(refus, '{A}', '2024')),
      (21, '21. un bien sorti du registre, sa date portée au-delà de sa part : la garde de la sortie parle, avec son remède (retirer la sortie) ; celle-ci se tait (retirer la part ne lèverait rien)',
        replace(part, '{A}', '2024') || replace(sortie, '{NA}', na), 'chef', replace(date_, '{J}', '2026-01-01'),
        null, '23514', 'Ce bien est sorti du registre le 30/06/2026 : %')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(v_textes[i], '{B}', '{BA}'), '{DA}', da), '{BB}', bb), '{BC}', bc);
          v_textes[i] := replace(replace(replace(v_textes[i], '{BA}', ba), '{CHEF}', chef), '{MEMBRE}', membre);
        end loop;
        if v_textes[1] is not null then
          execute v_textes[1];
        end if;
        begin
          if v_textes[2] is not null then
            if e.qui in ('chef', 'client', 'membre') then
              execute 'set local role authenticated';
              perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'chef' then chef when 'membre' then membre else client end,
                'role', 'authenticated')::text, true);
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
        'ok', v_code = e.code and v_msg like v_textes[4], 'observe', v_code || ' ' || coalesce(v_msg, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni le dossier jetable, ni ses biens, leurs parts, leur sortie, sa nature, ses exercices validés ou son assignation',
    'ok', not exists (select 1 from dossiers where id = da::uuid)
      and not exists (select 1 from immobilisations where id in (ba::uuid, bb::uuid, bc::uuid) or libelle like 'ESSAI ACQUISITION DES BIENS%')
      and not exists (select 1 from parts_professionnelles_des_biens where dossier_id = da::uuid)
      and not exists (select 1 from sorties_d_immobilisations where dossier_id = da::uuid)
      and not exists (select 1 from natures_immobilisation where id = na::uuid or dossier_id = da::uuid)
      and not exists (select 1 from exercices_valides where dossier_id = da::uuid)
      and not exists (select 1 from dossier_assignations where dossier_id = da::uuid),
    'observe', 'relu');
  perform set_config('essai.acquisition_avant_les_parts', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.acquisition_avant_les_parts')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
