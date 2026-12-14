-- LA FACTURE DÉJÀ PAYÉE À SON ÉMISSION, ÉPROUVÉE EN BASE (MANQ2-Q1, 10/12/2026) — à rejouer par `execute_sql` après toute
-- migration qui touche `factures_emises`, ses déclencheurs ou `enregistrer_facture`. La migration, collée par le cabinet, en
-- production depuis le 14/12/2026 (317) : supabase/schema/20261212090200_facture_deja_payee.sql (n° 44 ; son retour :
-- supabase/preparees/retour/) ; le module qui
-- redit ses refus : src/lib/factureDejaPayee.ts, confronté par src/lib/factureDejaPayee.test.ts ; la conception :
-- docs/conceptions/69-facture-deja-payee.md ; le récit : HISTORIQUE.md, « 10/12/2026 — MANQ2-Q1 : LA FACTURE DÉJÀ PAYÉE, CONÇUE
-- ET PRÉPARÉE (44) ».
--
-- Ce qui se prouve ici :
--   - LE CATALOGUE : la colonne, booléenne, jamais nulle, fausse d'emblée ; la contrainte de l'avoir, validée ; la fonction
--     DEFINER au chemin fixé, que l'anonyme n'exécute pas ; la garde du gel en place ;
--   - LA CASE (22023, `enregistrer_facture`) : posée à la création, fausse sans clé ; sur un brouillon, changée seulement par une
--     clé portée, gardée sans elle ; vrai ou faux seulement (une chaîne refusée, nulle tenue pour fausse) ; validée, elle reste ;
--   - LE GEL : sur une facture validée, la case ne change plus, même par l'API du cabinet (la garde du gel) ;
--   - L'AVOIR : il ne la porte pas — refusé par la fonction, par la contrainte pour une écriture directe ; celui d'une facture
--     déjà payée ne la recopie pas ;
--   - LA CHAÎNE D'UN DEVIS : la facture d'acompte la porte (MANQ2Q1-Q2 (A)) ; la facture finale qui reprend un acompte ne la porte
--     pas, ni par la fonction, ni posée par l'API puis réenregistrée ;
--   - LE CLIENT « VENTES » coche la case et valide ;
--   - et que RIEN ne reste en base.
-- Tout se joue dans deux dossiers JETABLES du cabinet du chef (R, redevable ; V, redevable, basculé, où le client de l'essai a un
-- accès « Ventes »), au sein d'un bloc qui s'annule entièrement à la fin (`ANNULATION_ESSAI_GLOBALE`) ; chaque contrôle dans sa
-- sous-transaction, annulée elle aussi (`ANNULATION_ESSAI`) ; les étapes « jeu » et « fait » restent jusqu'à l'annulation finale,
-- et une étape peut rendre une valeur que les suivantes citent (`{CLE}`). Un refus se juge à son code ET à son message (`like`).
-- Le fichier se joue d'un seul appel, ne crée aucun objet et ne porte AUCUNE instruction de retrait de ligne ; il ne rend rien qui
-- dépende d'une ligne hors de ses dossiers (l'écart seul). SANS LA MIGRATION, une ligne dit qu'il attend (EN ATTENTE) et rien ne
-- s'écrit. Données FICTIVES.

do $essai$
declare
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  jour date := (now() at time zone 'Europe/Paris')::date;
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
  en_base := exists (select 1 from pg_attribute a where a.attrelid = 'public.factures_emises'::regclass
                       and a.attname = 'deja_payee' and not a.attisdropped);
  if not en_base then
    perform set_config('essai.facture_deja_payee', jsonb_build_array(jsonb_build_object('controle',
      '00. la migration facture_deja_payee est en base (son témoin : la colonne deja_payee de factures_emises)',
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
    'DR', 'dea00000-0000-4000-8000-0000000000a1', 'DV', 'dea00000-0000-4000-8000-0000000000a2',
    'ACCES', 'dea00000-0000-4000-8000-0000000000c1',
    'JOUR', to_char(jour, 'YYYY-MM-DD'),
    -- Une facture à un particulier, de services, du jour ; l'émetteur, celui des dossiers jetables.
    'BASE', jsonb_build_object('type', 'facture', 'tiers_nom', 'ESSAI MANQ2Q1 CLIENT', 'type_client', 'non_assujetti',
      'nature_operation', 'services', 'date_emission', to_char(jour, 'YYYY-MM-DD'),
      'emetteur_nom', 'ESSAI MANQ2Q1 SAS', 'emetteur_siret', '12345678200010', 'emetteur_adresse', '1 rue de l Essai, 75001 Paris')::text,
    'VENTES', '{"emetteur_nom":"ESSAI MANQ2Q1 VENTES SAS","emetteur_adresse":"3 rue de l Essai, 75001 Paris"}',
    -- Une ligne de 100 € à 20 %, et son avoir dans son sens de stockage (une quantité négative).
    'L20', '[{"designation":"ESSAI MANQ2Q1 PRESTATION","quantite":1,"prix_unitaire_ht":100,"taux_tva":20}]',
    'H100', '{"montant_ht":100,"montant_tva":20,"montant_ttc":120}',
    'AV20', '[{"designation":"ESSAI MANQ2Q1 PRESTATION","quantite":-1,"prix_unitaire_ht":100,"taux_tva":20}]',
    'OUI', '{"deja_payee":true}', 'NON', '{"deja_payee":false}',
    'LIRE', 'select f.statut || ''|'' || f.type || ''|'' || f.deja_payee from factures_emises f where f.id = ',
    -- Les lignes d'une facture telles qu'elles sont, pour la réenregistrer sans les retoucher (un acompte, une finale).
    'LIGNES', '(select jsonb_agg(jsonb_build_object(''designation'', l.designation, ''quantite'', l.quantite, ''prix_unitaire_ht'', l.prix_unitaire_ht, ''taux_tva'', l.taux_tva, ''unite'', l.unite, ''reference'', l.reference, ''article_id'', l.article_id, ''nature'', l.nature, ''reprise_facture_id'', l.reprise_facture_id) order by l.ordre) from facture_lignes l where l.facture_id = ');

  select string_agg(n::text, '/') into avant from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from factures_emises)),
    ((select count(*) from facture_lignes)), ((select count(*) from facture_numerotation)), ((select count(*) from devis)),
    ((select count(*) from devis_factures))
  ) as x(n);

  verdicts := verdicts || jsonb_build_object('controle', '00. la migration facture_deja_payee est en base', 'genre', 'controle',
    'observe', 'présente', 'ok', true);

  begin
    for s in select * from (values
      -- (numéro, genre, contrôle, qui, ordre, code attendu ou OK, message ou valeur attendus, clé)

      -- ══ Le jeu ══════════
      ('j1', 'jeu', 'dossiers jetables R (redevable) et V (redevable, basculé)', 'proprietaire',
        $q$insert into dossiers (id, nom, cabinet_id, siret, adresse, statut_tva, assujetti_tva, numero_tva_attribue,
             ventes_par_les_factures, forme_juridique, denomination_imprimee) values
          ('{DR}', 'ESSAI MANQ2Q1 R', '{CAB}', '12345678200010', '1 rue de l''Essai, 75001 Paris', 'redevable', true, false, false, '5710', 'ESSAI MANQ2Q1 SAS'),
          ('{DV}', 'ESSAI MANQ2Q1 V', '{CAB}', '12345678200010', '3 rue de l Essai, 75001 Paris', 'redevable', true, false, true, '5710', 'ESSAI MANQ2Q1 VENTES SAS')
          returning id::text$q$, 'OK', null, null),
      ('j2', 'jeu', 'l''accès « Ventes » du client d''essai au dossier V', 'proprietaire',
        $q$insert into memberships (id, user_id, dossier_id, role, email, droit_ventes) values ('{ACCES}', '{CLIENT}', '{DV}', 'client', 'essai-manq2q1@example.test', true) returning id::text$q$, 'OK', null, null),

      -- ══ 0. Le catalogue ══════════
      ('01', 'controle', 'la colonne : booléenne, jamais nulle, fausse d''emblée, commentée', 'proprietaire',
        $q$select format_type(a.atttypid, a.atttypmod) || '|' || a.attnotnull::text || '|' || pg_get_expr(d.adbin, d.adrelid)
              || '|' || (col_description(a.attrelid, a.attnum) like 'La case « déjà payée » (MANQ2-Q1, préparée 44)%')::text
            from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
            where a.attrelid = 'public.factures_emises'::regclass and a.attname = 'deja_payee' and not a.attisdropped$q$,
        'OK', 'boolean|true|false|true', null),
      ('02', 'controle', 'la contrainte de l''avoir, validée', 'proprietaire',
        $q$select c.conname || ':' || c.convalidated || ':' || pg_get_constraintdef(c.oid) from pg_constraint c
            where c.conrelid = 'public.factures_emises'::regclass and c.conname = 'factures_emises_deja_payee_d_une_facture'$q$,
        'OK', 'factures_emises_deja_payee_d_une_facture:true:CHECK (((NOT deja_payee) OR (type = ''facture''::text)))', null),
      ('03', 'controle', 'enregistrer_facture : DEFINER au chemin fixé ; l''anonyme ne l''exécute pas, un connecté si', 'proprietaire',
        $q$select p.prosecdef::text || '|' || array_to_string(p.proconfig, ',')
              || '|' || has_function_privilege('anon', p.oid, 'execute')::text || '|' || has_function_privilege('authenticated', p.oid, 'execute')::text
            from pg_proc p where p.oid = 'public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)'::regprocedure$q$,
        'OK', 'true|search_path=public|false|true', null),
      ('04', 'controle', 'la garde du gel des factures validées, qui fige la case, en place', 'proprietaire',
        $q$select t.tgfoid::regproc::text || '|' || t.tgenabled::text from pg_trigger t
            where t.tgrelid = 'public.factures_emises'::regclass and t.tgname = 'factures_emises_figees'$q$,
        'OK', 'garder_factures_validees|O', null),

      -- ══ 1. La case ══════════
      ('10', 'controle', 'une facture créée case cochée, en brouillon : la case posée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{OUI}'::jsonb, '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|facture|true', null),
      ('M10', 'mutation', 'le contrôle 10 sans la clé, comme le formulaire d''hier : la case fausse', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|facture|false', null),
      ('f1', 'fait', 'FB : un brouillon case cochée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{OUI}'::jsonb, '{L20}'::jsonb, false) f$q$, 'OK', null, 'FB'),
      ('11', 'controle', 'FB réenregistré sans la clé : la case gardée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FB}', '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|facture|true', null),
      ('M11', 'mutation', 'le contrôle 11 sous la clé fausse : la case décochée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FB}', '{BASE}'::jsonb || '{H100}'::jsonb || '{NON}'::jsonb, '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|facture|false', null),
      ('12', 'controle', 'FB validé sans la clé : validé, la case gardée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FB}', '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|facture|true', null),
      ('13', 'controle', 'la case sous une chaîne : refusée, avant toute écriture', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{"deja_payee":"oui"}'::jsonb, '{L20}'::jsonb, false) f$q$,
        '22023', 'La case « déjà payée » ne reçoit que vrai ou faux.', null),
      ('M13', 'mutation', 'le contrôle 13 sous une case nulle : tenue pour fausse', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{"deja_payee":null}'::jsonb, '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|facture|false', null),

      -- ══ 2. Le gel ══════════
      ('f2', 'fait', 'FV : une facture validée case cochée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb || '{OUI}'::jsonb, '{L20}'::jsonb, true) f$q$, 'OK', null, 'FV'),
      ('20', 'controle', 'par l''API du cabinet, la case d''une facture validée décochée : refusée par la garde du gel', 'chef',
        $q$update factures_emises set deja_payee = false where id = '{FV}' returning id::text$q$,
        '23514', 'La facture % est validée : elle ne se modifie plus — la corriger passe par un avoir.', null),
      ('M20', 'mutation', 'le contrôle 20 sur l''adresse électronique du client, que le gel laisse changer : écrite, la case intacte', 'chef',
        $q$update factures_emises set tiers_email = 'essai-manq2q1-client@example.test' where id = '{FV}' returning deja_payee::text$q$,
        'OK', 'true', null),
      ('21', 'controle', 'FV réenregistrée : une facture validée ne se modifie plus', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FV}', '{BASE}'::jsonb || '{H100}'::jsonb || '{NON}'::jsonb, '{L20}'::jsonb, false) f$q$,
        '22023', 'Une facture validée ne peut plus être modifiée — passer par un avoir.', null),

      -- ══ 3. L'avoir ══════════
      ('30', 'controle', 'l''avoir de FV case cochée : refusé, avant toute écriture', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FV}","date_emission":"{JOUR}","montant_ht":-100,"montant_tva":-20,"montant_ttc":-120,"deja_payee":true}'::jsonb, '{AV20}'::jsonb, true) f$q$,
        '22023', 'Un avoir ne se dit pas déjà payé : la case « déjà payée » est celle d’une facture.', null),
      ('M30', 'mutation', 'le contrôle 30 sans la case : l''avoir validé, et la case de sa facture pas recopiée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FV}","date_emission":"{JOUR}","montant_ht":-100,"montant_tva":-20,"montant_ttc":-120}'::jsonb, '{AV20}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|avoir|false', null),
      ('31', 'controle', 'par l''API du cabinet, un avoir case cochée : la contrainte le refuse', 'chef',
        $q$insert into factures_emises (dossier_id, type, facture_origine_id, tiers_nom, date_emission, montant_ht, montant_tva, montant_ttc, deja_payee)
             values ('{DR}', 'avoir', '{FV}', 'ESSAI MANQ2Q1 CLIENT', '{JOUR}', 0, 0, 0, true) returning id::text$q$,
        '23514', '%factures_emises_deja_payee_d_une_facture%', null),
      ('M31', 'mutation', 'le contrôle 31 sans la case : la contrainte le laisse passer, comme toute écriture directe d''un brouillon par le cabinet', 'chef',
        $q$insert into factures_emises (dossier_id, type, facture_origine_id, tiers_nom, date_emission, montant_ht, montant_tva, montant_ttc, deja_payee)
             values ('{DR}', 'avoir', '{FV}', 'ESSAI MANQ2Q1 CLIENT', '{JOUR}', 0, 0, 0, false) returning deja_payee::text$q$,
        'OK', 'false', null),

      -- ══ 4. La chaîne d'un devis ══════════
      ('j3', 'jeu', 'DVB : un devis de 100 € à 20 % du dossier R', 'chef',
        $q$select e.devis_id::text from enregistrer_devis('{DR}', null, '{"tiers_nom":"ESSAI MANQ2Q1 DEVIS","date_emission":"{JOUR}","date_validite":"{JOUR}","nature_operation":"services","montant_ht":100,"montant_tva":20,"montant_ttc":120}'::jsonb, '{L20}'::jsonb, true) e$q$, 'OK', null, 'DVB'),
      ('j4', 'jeu', 'DVB accepté', 'chef',
        $q$select decider_devis('{DR}', '{DVB}', 'acceptee', '{JOUR}'::date, false)::text$q$, 'OK', null, null),
      ('f3', 'fait', 'FA : l''acompte de 10 % de DVB, en brouillon', 'chef',
        $q$select facturer_acompte_devis('{DR}', '{DVB}', '{"mode":"pourcentage","pourcentage":10}'::jsonb, null)::text$q$, 'OK', null, 'FA'),
      ('40', 'controle', 'la facture d''acompte case cochée : validée, la case posée (MANQ2Q1-Q2 (A))', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FA}', (select to_jsonb(x) from factures_emises x where x.id = '{FA}') || '{OUI}'::jsonb, {LIGNES} '{FA}'), true) f ;; select f.statut || '|' || f.acompte || '|' || f.deja_payee from factures_emises f where f.id = '{RENDU}'$q$,
        'OK', 'validee|true|true', null),
      ('f4', 'fait', 'FA validée, sans la case', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FA}', (select to_jsonb(x) from factures_emises x where x.id = '{FA}'), {LIGNES} '{FA}'), true) f$q$, 'OK', null, null),
      ('f5', 'fait', 'FF : la facture finale de DVB, qui reprend FA, en brouillon', 'chef',
        $q$select facturer_devis('{DR}', '{DVB}')::text$q$, 'OK', null, 'FF'),
      ('41', 'controle', 'la facture finale qui reprend un acompte, case cochée : refusée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FF}', (select to_jsonb(x) from factures_emises x where x.id = '{FF}') || '{OUI}'::jsonb, {LIGNES} '{FF}'), false) f$q$,
        '22023', 'Une facture qui reprend un acompte part sous le cadre « après acompte » (B4, S4 ou M4) : elle ne se dit pas déjà payée, aucun cadre de facturation ne disant les deux (DGFiP, règle G1.02).', null),
      ('M41', 'mutation', 'le contrôle 41 sans la case : le brouillon de la finale s''enregistre, ses reprises comprises', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FF}', (select to_jsonb(x) from factures_emises x where x.id = '{FF}') || '{NON}'::jsonb, {LIGNES} '{FF}'), false) f ;; select f.statut || '|' || f.deja_payee || '|' || (select count(*) from facture_lignes l where l.facture_id = f.id and l.reprise_facture_id is not null) from factures_emises f where f.id = '{RENDU}'$q$,
        'OK', 'brouillon|false|1', null),
      ('42', 'controle', 'la case posée par l''API sur le brouillon de la finale, puis la finale réenregistrée sans la clé : refusée, sur la facture telle qu''elle est écrite', 'chef',
        $q$update factures_emises set deja_payee = true where id = '{FF}' returning id::text ;; select f.facture_id::text from enregistrer_facture('{DR}', '{FF}', (select to_jsonb(x) - 'deja_payee' from factures_emises x where x.id = '{FF}'), {LIGNES} '{FF}'), false) f$q$,
        '22023', 'Une facture qui reprend un acompte part sous le cadre « après acompte »%', null),

      -- ══ 5. Le client « Ventes » ══════════
      ('50', 'controle', 'le client « Ventes » coche la case et valide', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{H100}'::jsonb || '{OUI}'::jsonb, '{L20}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|facture|true', null),
      ('M50', 'mutation', 'le contrôle 50 sous une case qui n''est pas un booléen : refusé de même', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{H100}'::jsonb || '{"deja_payee":1}'::jsonb, '{L20}'::jsonb, true) f$q$,
        '22023', 'La case « déjà payée » ne reçoit que vrai ou faux.', null)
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
      ok := code_recu = s.code and (attendu is null
        or (s.code = 'OK' and rendu is not distinct from attendu)
        or (s.code <> 'OK' and message like attendu));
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
    ((select count(*) from facture_lignes)), ((select count(*) from facture_numerotation)), ((select count(*) from devis)),
    ((select count(*) from devis_factures))
  ) as x(n);
  -- L'écart seul, non les comptes de toute la base, qui diraient le volume d'un dossier réel.
  verdicts := verdicts || jsonb_build_object('controle', '999. l''essai s''est joué jusqu''au bout, et rien n''est resté en base', 'genre', 'controle',
    'observe', coalesce(erreur || ' — ', '') || 'écarts ' || (select string_agg((a.n::bigint - b.n::bigint)::text, '/' order by a.r)
      from unnest(string_to_array(apres, '/')) with ordinality as a(n, r) join unnest(string_to_array(avant, '/')) with ordinality as b(n, r) using (r)),
    'ok', erreur is null and apres = avant);
  perform set_config('essai.facture_deja_payee', verdicts::text, true);
end
$essai$;
select v.genre, v.controle, case when v.genre = 'attente' then '*** EN ATTENTE ***'
                                 when v.genre = 'mutation' then case when v.ok then 'mord' else '*** NE MORD PAS ***' end
                                 else case when v.ok then 'ok' else '*** EN FAUTE ***' end end as verdict, v.observe
from jsonb_to_recordset(current_setting('essai.facture_deja_payee')::jsonb) as v(controle text, genre text, ok boolean, observe text)
order by v.genre desc, v.controle collate "C";
