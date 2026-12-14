-- LA DATE D'ÉMISSION EXIGÉE À LA VALIDATION, ÉPROUVÉE EN BASE (DATEEM, 12/12/2026) — à rejouer par `execute_sql` après toute
-- migration qui touche `enregistrer_facture` ou `date_d_emission_a_enregistrer`. La migration, collée par le cabinet, en
-- production depuis le 14/12/2026 (316) : supabase/schema/20261212090000_date_d_emission_exigee.sql (n° 45 ; son retour :
-- supabase/preparees/retour/) ; le refus
-- qu'elle pose est celui de l'écran, `REFUS_SANS_DATE_D_EMISSION` (src/lib/validationDeLaFacture.ts), confronté par
-- src/lib/dateDEmissionExigee.test.ts.
--
-- Ce qui se prouve ici :
--   - LE CATALOGUE : la fonction de la date, INVOKER, `stable`, au chemin fixé, que ni l'anonyme ni un connecté n'exécutent ;
--     `enregistrer_facture` l'appelle, DEFINER, sans plus aucun jour du serveur dans son corps ;
--   - LA VALIDATION SANS DATE (22023, aux mots de l'écran) : la clé absente, vide, nulle ou faite de blancs ; une facture neuve,
--     un brouillon validé, un avoir ; par le cabinet et par le client « Ventes » — et, une date portée, la validation comme hier ;
--   - LE BROUILLON SANS DATE : daté du jour de PARIS, à la création comme à la mise à jour, `p_valider` nul compris, et sous un
--     fuseau de session où le jour du serveur n'est pas celui de Paris ;
--   - CE QUI NE CHANGE PAS : une chaîne qui n'est pas une date lève comme hier ; une date à venir reste refusée par la garde du
--     gel ; un avoir sans date ne devient pas un brouillon ;
--   - et que RIEN ne reste en base.
-- Tout se joue dans deux dossiers JETABLES du cabinet du chef (R, redevable ; V, redevable, basculé, où le client de l'essai a un
-- accès « Ventes »), au sein d'un bloc qui s'annule entièrement à la fin (`ANNULATION_ESSAI_GLOBALE`) ; chaque contrôle dans sa
-- sous-transaction, annulée elle aussi (`ANNULATION_ESSAI`) — un fuseau de session qu'un contrôle pose s'annule avec elle ; les
-- étapes « jeu » et « fait » restent jusqu'à l'annulation finale, et une étape peut rendre une valeur que les suivantes citent
-- (`{CLE}`). Un refus se juge à son code ET à son message (`like`). Le fichier se joue d'un seul appel, ne crée aucun objet et ne
-- porte AUCUNE instruction de retrait de ligne ; il ne rend rien qui dépende d'une ligne hors de ses dossiers (l'écart seul). SANS
-- LA MIGRATION, une ligne dit qu'il attend (EN ATTENTE) et rien ne s'écrit. Données FICTIVES.

do $essai$
declare
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  jour date := (now() at time zone 'Europe/Paris')::date;
  refus text := 'La date d’émission est à saisir avant la validation : sans elle, la facture serait datée du jour du serveur, '
    || 'que l’écran ne montre pas, et une facture validée ne se corrige plus que par un avoir.';
  cabinet uuid;
  ids jsonb;
  verdicts jsonb := '[]'::jsonb;
  en_base boolean;
  s record;
  k text;
  ordre text;
  attendu text;
  rendu text;
  code_recu text;
  message text;
  ok boolean;
  erreur text;
  avant text;
  apres text;
begin
  en_base := to_regprocedure('public.date_d_emission_a_enregistrer(jsonb, boolean)') is not null;
  if not en_base then
    perform set_config('essai.date_d_emission_exigee', jsonb_build_array(jsonb_build_object('controle',
      '00. la migration date_d_emission_exigee est en base (son témoin : la fonction date_d_emission_a_enregistrer)',
      'genre', 'attente', 'observe', 'absente : rien ne s''est joué ni écrit', 'ok', false))::text, true);
    return;
  end if;
  select ca.cabinet_id into cabinet from cabinet_admins ca where ca.user_id = chef and ca.role = 'comptable_en_chef'
   order by ca.cabinet_id limit 1;
  if cabinet is null or exists (select 1 from cabinet_admins where user_id = client)
     or exists (select 1 from super_admins where user_id = client) then
    raise exception 'ESSAI_IMPOSSIBLE : le chef de l''essai ou le client d''essai (sans cabinet) manque';
  end if;

  ids := jsonb_build_object('CLIENT', client, 'CHEF', chef, 'CAB', cabinet,
    'DR', 'dea45000-0000-4000-8000-0000000000a1', 'DV', 'dea45000-0000-4000-8000-0000000000a2',
    'ACCES', 'dea45000-0000-4000-8000-0000000000c1',
    'JOUR', to_char(jour, 'YYYY-MM-DD'), 'DEMAIN', to_char(jour + 1, 'YYYY-MM-DD'), 'REFUS', refus,
    -- Une facture à un particulier, de services, SANS date d'émission ; l'émetteur, celui des dossiers jetables.
    'BASE', jsonb_build_object('type', 'facture', 'tiers_nom', 'ESSAI DATEEM CLIENT', 'type_client', 'non_assujetti',
      'nature_operation', 'services',
      'emetteur_nom', 'ESSAI DATEEM SAS', 'emetteur_siret', '12345678200010', 'emetteur_adresse', '1 rue de l Essai, 75001 Paris')::text,
    'DATE', jsonb_build_object('date_emission', to_char(jour, 'YYYY-MM-DD'))::text,
    'VENTES', '{"emetteur_nom":"ESSAI DATEEM VENTES SAS","emetteur_adresse":"3 rue de l Essai, 75001 Paris"}',
    -- Une ligne de 100 € à 20 %, et son avoir dans son sens de stockage (une quantité négative).
    'L20', '[{"designation":"ESSAI DATEEM PRESTATION","quantite":1,"prix_unitaire_ht":100,"taux_tva":20}]',
    'H100', '{"montant_ht":100,"montant_tva":20,"montant_ttc":120}',
    'AV20', '[{"designation":"ESSAI DATEEM PRESTATION","quantite":-1,"prix_unitaire_ht":100,"taux_tva":20}]',
    'LIRE', 'select f.statut || ''|'' || f.type || ''|'' || f.date_emission from factures_emises f where f.id = ',
    -- Un fuseau de session où le jour du serveur n'est pas celui de Paris : à 26 heures l'un de l'autre, UTC+14 et UTC−12 n'ont
    -- jamais le même jour, et l'un des deux au moins diffère de celui de Paris.
    'FUSEAU', format('set_config(''timezone'', case when (now() at time zone ''Etc/GMT-14'')::date <> %L::date then ''Etc/GMT-14'' else ''Etc/GMT+12'' end, true)',
      to_char(jour, 'YYYY-MM-DD')));

  select string_agg(n::text, '/') into avant from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from factures_emises)),
    ((select count(*) from facture_lignes)), ((select count(*) from facture_numerotation))
  ) as x(n);

  verdicts := verdicts || jsonb_build_object('controle', '00. la migration date_d_emission_exigee est en base', 'genre', 'controle',
    'observe', 'présente', 'ok', true);

  begin
    for s in select * from (values
      -- (numéro, genre, contrôle, qui, ordre, code attendu ou OK, message ou valeur attendus, clé)

      -- ══ Le jeu ══════════
      ('j1', 'jeu', 'dossiers jetables R (redevable) et V (redevable, basculé)', 'proprietaire',
        $q$insert into dossiers (id, nom, cabinet_id, siret, adresse, statut_tva, assujetti_tva, numero_tva_attribue,
             ventes_par_les_factures, forme_juridique, denomination_imprimee) values
          ('{DR}', 'ESSAI DATEEM R', '{CAB}', '12345678200010', '1 rue de l''Essai, 75001 Paris', 'redevable', true, false, false, '5710', 'ESSAI DATEEM SAS'),
          ('{DV}', 'ESSAI DATEEM V', '{CAB}', '12345678200010', '3 rue de l Essai, 75001 Paris', 'redevable', true, false, true, '5710', 'ESSAI DATEEM VENTES SAS')
          returning id::text$q$, 'OK', null, null),
      ('j2', 'jeu', 'l''accès « Ventes » du client d''essai au dossier V', 'proprietaire',
        $q$insert into memberships (id, user_id, dossier_id, role, email, droit_ventes) values ('{ACCES}', '{CLIENT}', '{DV}', 'client', 'essai-dateem@example.test', true) returning id::text$q$, 'OK', null, null),

      -- ══ 0. Le catalogue ══════════
      ('01', 'controle', 'la fonction de la date : INVOKER, stable, au chemin fixé ; ni l''anonyme ni un connecté ne l''exécutent ; commentée', 'proprietaire',
        $q$select p.prosecdef::text || '|' || p.provolatile::text || '|' || array_to_string(p.proconfig, ',')
              || '|' || has_function_privilege('anon', p.oid, 'execute')::text || '|' || has_function_privilege('authenticated', p.oid, 'execute')::text
              || '|' || (obj_description(p.oid, 'pg_proc') like 'La date d''émission qu''enregistrer_facture écrit :%DATEEM, préparée 45.')::text
            from pg_proc p where p.oid = 'public.date_d_emission_a_enregistrer(jsonb, boolean)'::regprocedure$q$,
        'OK', 'false|s|search_path=public|false|false|true', null),
      ('02', 'controle', 'enregistrer_facture l''appelle, sans plus aucun jour du serveur ; DEFINER au chemin fixé, que l''anonyme n''exécute pas', 'proprietaire',
        $q$select (strpos(p.prosrc, 'v_date_emission := public.date_d_emission_a_enregistrer(p_facture, p_valider);') > 0)::text
              || '|' || (p.prosrc ~* 'current_date')::text || '|' || p.prosecdef::text || '|' || array_to_string(p.proconfig, ',')
              || '|' || has_function_privilege('anon', p.oid, 'execute')::text || '|' || has_function_privilege('authenticated', p.oid, 'execute')::text
            from pg_proc p where p.oid = 'public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)'::regprocedure$q$,
        'OK', 'true|false|true|search_path=public|false|true', null),
      ('03', 'controle', 'un connecté n''appelle pas la fonction de la date lui-même', 'chef',
        $q$select public.date_d_emission_a_enregistrer('{}'::jsonb, false)::text$q$,
        '42501', '%date_d_emission_a_enregistrer%', null),
      ('M03', 'mutation', 'le contrôle 03 sous le propriétaire : le jour de Paris', 'proprietaire',
        $q$select public.date_d_emission_a_enregistrer('{}'::jsonb, false)::text$q$,
        'OK', '{JOUR}', null),

      -- ══ 1. Une facture neuve validée sans date ══════════
      ('10', 'controle', 'une facture neuve validée, la date absente : refusée, aux mots de l''écran', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', '{REFUS}', null),
      ('M10', 'mutation', 'le contrôle 10, la date portée : validée, datée d''elle', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{DATE}'::jsonb, '{L20}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|facture|{JOUR}', null),
      ('11', 'controle', 'la date vide : refusée de même', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{"date_emission":""}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', '{REFUS}', null),
      ('12', 'controle', 'la date nulle : refusée de même', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{"date_emission":null}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', '{REFUS}', null),
      ('13', 'controle', 'une date faite de blancs (espace, tabulation, espace insécable, espace idéographique) : refusée de même', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || jsonb_build_object('date_emission', ' ' || chr(9) || chr(160) || chr(12288)), '{L20}'::jsonb, true) f$q$,
        '22023', '{REFUS}', null),
      ('M13', 'mutation', 'le contrôle 13 sur un brouillon : daté du jour de Paris', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || jsonb_build_object('date_emission', ' ' || chr(9) || chr(160) || chr(12288)), '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|facture|{JOUR}', null),

      -- ══ 2. Le brouillon sans date ══════════
      ('14', 'controle', 'un brouillon neuf, la date absente : daté du jour de Paris', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|facture|{JOUR}', null),
      ('15', 'controle', 'le même sous un fuseau de session où le jour du serveur n''est pas celui de Paris : le jour de Paris (et le jour du serveur en diffère bien)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || jsonb_build_object('essai_fuseau', {FUSEAU}), '{L20}'::jsonb, false) f ;; select f.statut || '|' || f.date_emission || '|' || (current_date <> f.date_emission)::text from factures_emises f where f.id = '{RENDU}'$q$,
        'OK', 'brouillon|{JOUR}|true', null),
      ('M15', 'mutation', 'le contrôle 15, la date portée (le 02/01/2026) : la date du document, sous le même fuseau', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || jsonb_build_object('essai_fuseau', {FUSEAU}, 'date_emission', '2026-01-02'), '{L20}'::jsonb, false) f ;; select f.statut || '|' || f.date_emission || '|' || (current_date <> f.date_emission)::text from factures_emises f where f.id = '{RENDU}'$q$,
        'OK', 'brouillon|2026-01-02|true', null),
      ('16', 'controle', 'p_valider nul, la date absente : un brouillon, daté du jour de Paris', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, null) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|facture|{JOUR}', null),

      -- ══ 3. Un brouillon daté, validé ou réenregistré sans date ══════════
      ('f1', 'fait', 'FB : un brouillon daté du 02/01/2026', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{"date_emission":"2026-01-02"}'::jsonb, '{L20}'::jsonb, false) f$q$, 'OK', null, 'FB'),
      ('20', 'controle', 'FB validé, la date absente du document : refusé — la date d''un brouillon ne se fige pas sans être redite', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FB}', '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', '{REFUS}', null),
      ('M20', 'mutation', 'le contrôle 20, la date du jour portée : validé, daté d''elle', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FB}', '{BASE}'::jsonb || '{H100}'::jsonb || '{DATE}'::jsonb, '{L20}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|facture|{JOUR}', null),
      ('21', 'controle', 'FB réenregistré en brouillon, la date absente : daté du jour de Paris (le 02/01/2026 remplacé, comme hier par le jour du serveur)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FB}', '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|facture|{JOUR}', null),

      -- ══ 4. L'avoir ══════════
      ('f2', 'fait', 'FV : une facture validée, datée du jour', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{DATE}'::jsonb, '{L20}'::jsonb, true) f$q$, 'OK', null, 'FV'),
      ('30', 'controle', 'l''avoir de FV, la date absente : refusé, aux mots de l''écran', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FV}","montant_ht":-100,"montant_tva":-20,"montant_ttc":-120}'::jsonb, '{AV20}'::jsonb, true) f$q$,
        '22023', '{REFUS}', null),
      ('M30', 'mutation', 'le contrôle 30, la date du jour portée : l''avoir validé, daté d''elle', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FV}","date_emission":"{JOUR}","montant_ht":-100,"montant_tva":-20,"montant_ttc":-120}'::jsonb, '{AV20}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|avoir|{JOUR}', null),
      ('31', 'controle', 'l''avoir de FV sans date ni validation : il ne devient pas un brouillon daté du jour', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FV}","montant_ht":-100,"montant_tva":-20,"montant_ttc":-120}'::jsonb, '{AV20}'::jsonb, false) f$q$,
        '22023', 'Un avoir se crée validé : il n''a pas de brouillon.', null),

      -- ══ 5. Le client « Ventes » ══════════
      ('40', 'controle', 'le client « Ventes » valide une facture, la date absente : refusée, aux mêmes mots', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', '{REFUS}', null),
      ('M40', 'mutation', 'le contrôle 40, la date du jour portée : validée', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{H100}'::jsonb || '{DATE}'::jsonb, '{L20}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|facture|{JOUR}', null),
      ('41', 'controle', 'le client « Ventes » enregistre un brouillon sans date : daté du jour de Paris', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|facture|{JOUR}', null),

      -- ══ 6. Ce qui ne change pas ══════════
      ('50', 'controle', 'une chaîne qui n''est pas une date : elle lève comme hier, à la validation comme au brouillon', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{"date_emission":"pas une date"}'::jsonb, '{L20}'::jsonb, false) f$q$,
        '22007', 'invalid input syntax for type date%', null),
      ('M50', 'mutation', 'le contrôle 50 sous la date de demain, validée : la garde du gel la refuse toujours', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{"date_emission":"{DEMAIN}"}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', 'La date d''émission, le %, est à venir%', null)
    ) as v(num, genre, controle, qui, ordre, code, attendu, cle)
    loop
      ordre := s.ordre;
      attendu := s.attendu;
      for k in select jsonb_object_keys(ids) order by 1 desc loop
        ordre := replace(ordre, '{' || k || '}', ids ->> k);
        attendu := replace(attendu, '{' || k || '}', ids ->> k);
      end loop;
      code_recu := null; message := null; rendu := null;
      begin
        if s.qui in ('client', 'chef') then
          set local role authenticated;
          perform set_config('request.jwt.claims', json_build_object('sub',
            case s.qui when 'chef' then chef else client end, 'role', 'authenticated')::text, true);
        else
          perform set_config('request.jwt.claims', '', true);
        end if;
        -- « A ;; B » : B lit ce que A vient d'écrire, dans une seconde instruction qui le voit ({RENDU}, ce que A a rendu).
        if position(' ;; ' in ordre) > 0 then
          execute split_part(ordre, ' ;; ', 1) into rendu;
          execute replace(split_part(ordre, ' ;; ', 2), '{RENDU}', coalesce(rendu, '')) into rendu;
        else
          execute ordre into rendu;
        end if;
        code_recu := 'OK';
        if s.genre in ('controle', 'mutation') then
          raise exception 'ANNULATION_ESSAI';
        end if;
      exception when others then
        if sqlerrm <> 'ANNULATION_ESSAI' then code_recu := sqlstate; message := sqlerrm; end if;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      if s.cle is not null and code_recu = 'OK' then
        ids := ids || jsonb_build_object(s.cle, rendu);
      end if;
      -- Un refus attendu aux mots de l'écran se compare au mot près (`=`), non par `like` : ses mots portent des caractères
      -- qu'un motif lirait autrement.
      ok := code_recu = s.code and (attendu is null
        or (s.code = 'OK' and rendu is not distinct from attendu)
        or (s.code <> 'OK' and s.attendu = '{REFUS}' and message = attendu)
        or (s.code <> 'OK' and s.attendu <> '{REFUS}' and message like attendu));
      if s.genre in ('jeu', 'fait') and not ok then
        erreur := s.num || ' : ' || coalesce(code_recu || ' ' || message, code_recu);
        raise exception 'ANNULATION_ESSAI_GLOBALE';
      end if;
      if s.genre in ('controle', 'mutation') then
        verdicts := verdicts || jsonb_build_object('controle', s.num || '. ' || s.controle, 'genre', s.genre,
          'observe', case when ok then case when code_recu = 'OK' then rendu else code_recu end else coalesce(code_recu || ' ' || message, 'rendu « ' || coalesce(rendu, '—') || ' »') end, 'ok', ok);
      end if;
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception
    when sqlstate 'P0001' then if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then erreur := sqlerrm; end if;
    when others then erreur := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  select string_agg(n::text, '/') into apres from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from factures_emises)),
    ((select count(*) from facture_lignes)), ((select count(*) from facture_numerotation))
  ) as x(n);
  -- L'écart seul, non les comptes de toute la base, qui diraient le volume d'un dossier réel.
  verdicts := verdicts || jsonb_build_object('controle', '999. l''essai s''est joué jusqu''au bout, et rien n''est resté en base', 'genre', 'controle',
    'observe', coalesce(erreur || ' — ', '') || 'écarts ' || (select string_agg((a.n::bigint - b.n::bigint)::text, '/' order by a.r)
      from unnest(string_to_array(apres, '/')) with ordinality as a(n, r) join unnest(string_to_array(avant, '/')) with ordinality as b(n, r) using (r)),
    'ok', erreur is null and apres = avant);
  perform set_config('essai.date_d_emission_exigee', verdicts::text, true);
end
$essai$;
select v.genre, v.controle, case when v.genre = 'attente' then '*** EN ATTENTE ***'
                                 when v.genre = 'mutation' then case when v.ok then 'mord' else '*** NE MORD PAS ***' end
                                 else case when v.ok then 'ok' else '*** EN FAUTE ***' end end as verdict, v.observe
from jsonb_to_recordset(current_setting('essai.date_d_emission_exigee')::jsonb) as v(controle text, genre text, ok boolean, observe text)
order by v.genre desc, v.controle collate "C";
