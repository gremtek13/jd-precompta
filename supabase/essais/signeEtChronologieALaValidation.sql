-- LE TOTAL D'UNE FACTURE ET LA CHRONOLOGIE DU DOSSIER JUGÉS À LA VALIDATION (FACT2-Q3 ET FACT2-Q4), ÉPROUVÉS EN BASE
-- (02/12/2026) — à rejouer par `execute_sql` après toute migration qui touche `factures_emises`, ses déclencheurs,
-- `enregistrer_facture`, `admin_du_dossier`, `client_du_dossier` ou la garde des factures. La migration, PRÉPARÉE, pas
-- appliquée : supabase/schema/20261203072507_signe_et_chronologie_a_la_validation.sql (son retour : supabase/preparees/
-- retour/) ; le module dont elle dit les mots : src/lib/signeEtChronologieALaValidation.ts, confronté par son test ; le
-- récit : HISTORIQUE.md, « 02/12/2026 — FACT3 ».
--
-- Ce qui se prouve ici :
--   - LE CATALOGUE : le déclencheur, ligne, avant la mise à jour, au seul passage à « validée », sur sa fonction DEFINER au
--     chemin fixé, que personne n'exécute ; dans l'ordre des noms, après la numérotation et avant la source de la vente
--     (la garde des montants, si elle est en base, entre les mentions et les reprises : l'ordre se juge relatif) ;
--   - LE TOTAL NÉGATIF (FACT2-Q3, 22023, les mots de `refusDuTotalNegatif`), pour le cabinet comme pour le client « Ventes »,
--     chacun avec, à côté, la même facture au total nul ou positif, qui se valide (une mutation) ; un AVOIR, négatif par
--     nature, se valide ; la restauration du super-administrateur insère encore une facture validée au total négatif ;
--   - LA CHRONOLOGIE DU DOSSIER (FACT2-Q4, 22023), au client « Ventes » seul : sa facture, puis son avoir, datés d'avant la
--     facture que le cabinet a validée dans la série du mandataire, refusés, le même jour accepté (une mutation) ; le
--     cabinet, lui, date encore la sienne d'avant celle du client ; un brouillon plus récent ne compte pas ;
--   - L'ORDRE : la date dans sa série (la garde des factures, rang 18) se dit avant la chronologie du dossier, le total avant
--     la date ;
--   - et que RIEN ne reste en base.
-- Les dates de la chronologie sont celles de juin de l'année passée (D1 à D6) : une même série d'un bout à l'autre, quel que
-- soit le jour où l'essai se joue, et aucune à venir. Tout se joue dans trois dossiers JETABLES du cabinet du chef (R,
-- redevable ; V, en franchise, basculé, où le client de l'essai a un accès « Ventes » ; H, en franchise, sans série, pour la
-- restauration), au sein d'un bloc qui s'annule entièrement à la fin (`ANNULATION_ESSAI_GLOBALE`) ; chaque contrôle dans sa
-- sous-transaction, annulée elle aussi (`ANNULATION_ESSAI`) ; les étapes « jeu » et « fait » restent jusqu'à l'annulation
-- finale, et une étape peut rendre une valeur que les suivantes citent (`{CLE}`). Un refus se juge à son code ET à son
-- message (`like`). Le fichier se joue d'un seul appel, ne crée aucun objet et ne porte AUCUNE instruction de retrait de
-- ligne ; il ne rend rien qui dépende d'une ligne hors de ses dossiers (l'écart seul). SANS LA MIGRATION, une ligne dit
-- qu'il attend (EN ATTENTE) et rien ne s'écrit. Données FICTIVES.

do $essai$
declare
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  jour date := (now() at time zone 'Europe/Paris')::date;
  juin date := make_date(extract(year from (now() at time zone 'Europe/Paris'))::integer - 1, 6, 1);
  cabinet uuid;
  ids jsonb;
  verdicts jsonb := '[]'::jsonb;
  en_base boolean;
  chef_super boolean;
  s record;
  k text;
  ordre text;
  attendu text;
  libelle text;
  rendu text;
  code_recu text;
  message text;
  ok boolean;
  erreur text;
  avant text;
  apres text;
  n integer;
begin
  en_base := to_regprocedure('public.garder_signe_et_chronologie_a_la_validation()') is not null
    and exists (select 1 from pg_trigger where tgrelid = 'public.factures_emises'::regclass
                 and tgname = 'factures_emises_signe_et_chronologie');
  if not en_base then
    perform set_config('essai.signe_et_chronologie', jsonb_build_array(jsonb_build_object('controle',
      '00. la migration signe_et_chronologie_a_la_validation est en base (son témoin : la fonction garder_signe_et_chronologie_a_la_validation et le déclencheur factures_emises_signe_et_chronologie)',
      'genre', 'attente', 'observe', 'absente : rien ne s''est joué ni écrit', 'ok', false))::text, true);
    return;
  end if;
  select ca.cabinet_id into cabinet from cabinet_admins ca where ca.user_id = chef and ca.role = 'comptable_en_chef'
   order by ca.cabinet_id limit 1;
  if cabinet is null or exists (select 1 from cabinet_admins where user_id = client)
     or exists (select 1 from super_admins where user_id = client) then
    raise exception 'ESSAI_IMPOSSIBLE : le chef de l''essai ou le client d''essai (sans cabinet) manque';
  end if;
  chef_super := exists (select 1 from super_admins where user_id = chef);

  ids := jsonb_build_object('CLIENT', client, 'CHEF', chef, 'CAB', cabinet,
    'DR', 'f3a00000-0000-4000-8000-0000000000a1', 'DV', 'f3a00000-0000-4000-8000-0000000000a4',
    'DH', 'f3a00000-0000-4000-8000-0000000000a5', 'ACCES', 'f3a00000-0000-4000-8000-0000000000c1', 'ACCES2', 'f3a00000-0000-4000-8000-0000000000c2',
    'JOUR', to_char(jour, 'YYYY-MM-DD'),
    -- Une facture à un particulier, de services, du jour ; l'émetteur, celui des dossiers jetables.
    'BASE', jsonb_build_object('type', 'facture', 'tiers_nom', 'ESSAI FACT3 CLIENT', 'type_client', 'non_assujetti',
      'nature_operation', 'services', 'date_emission', to_char(jour, 'YYYY-MM-DD'),
      'emetteur_nom', 'ESSAI FACT3 SAS', 'emetteur_siret', '12345678200010', 'emetteur_adresse', '1 rue de l Essai, 75001 Paris')::text,
    'MF', '{"mentions_legales":"TVA non applicable, art. 293 B du CGI."}',
    'H100', '{"montant_ht":100,"montant_tva":20,"montant_ttc":120}',
    'H0', '{"montant_ht":100,"montant_tva":0,"montant_ttc":100}',
    'HN', '{"montant_ht":-100,"montant_tva":-20,"montant_ttc":-120}',
    'HN0', '{"montant_ht":-100,"montant_tva":0,"montant_ttc":-100}',
    'HZ', '{"montant_ht":0,"montant_tva":0,"montant_ttc":0}',
    -- Les lignes : 100 € à 20 % ; à 0 % ; -100 € à 20 % ; -100 € à 0 % ; +100 et -100 à 20 % (un total nul).
    'L20', '[{"designation":"ESSAI FACT3 PRESTATION","quantite":1,"prix_unitaire_ht":100,"taux_tva":20}]',
    'L0', '[{"designation":"ESSAI FACT3 SOIN","quantite":1,"prix_unitaire_ht":100,"taux_tva":0}]',
    'LN', '[{"designation":"ESSAI FACT3 REMISE","quantite":1,"prix_unitaire_ht":-100,"taux_tva":20}]',
    'LN0', '[{"designation":"ESSAI FACT3 REMISE","quantite":1,"prix_unitaire_ht":-100,"taux_tva":0}]',
    'LZ', '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20},{"designation":"b","quantite":1,"prix_unitaire_ht":-100,"taux_tva":20}]',
    'LAV', '[{"designation":"ESSAI FACT3 AVOIR","quantite":-1,"prix_unitaire_ht":100,"taux_tva":20}]',
    'LAV0', '[{"designation":"ESSAI FACT3 AVOIR","quantite":-1,"prix_unitaire_ht":100,"taux_tva":0}]',
    'VENTES', '{"emetteur_nom":"ESSAI FACT3 VENTES SAS","emetteur_adresse":"3 rue de l Essai, 75001 Paris"}',
    'TOTAL', 'Le total TTC de cette facture est négatif : une facture ne peut pas valoir un montant à rendre. Pour défaire tout ou partie d’une facture déjà validée, établis un avoir qui la cite ; sinon, corrige les lignes.',
    'LIRE', 'select statut || ''|'' || coalesce(statut_tva, ''∅'') || ''|'' || montant_ht || ''/'' || montant_tva || ''/'' || montant_ttc from factures_emises where id = ');
  -- Les six jours de juin de l'année passée, en AAAA-MM-JJ (Dn) et tels que la base les écrit (Cn).
  for n in 1..6 loop
    ids := ids || jsonb_build_object('D' || n, to_char(juin + n - 1, 'YYYY-MM-DD'), 'C' || n, to_char(juin + n - 1, 'DD/MM/YYYY'));
  end loop;

  select string_agg(x.n::text, '/') into avant from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from factures_emises)),
    ((select count(*) from facture_lignes)), ((select count(*) from facture_numerotation))
  ) as x(n);

  verdicts := verdicts || jsonb_build_object('controle', '00. la migration signe_et_chronologie_a_la_validation est en base', 'genre', 'controle',
    'observe', 'présente ; le chef d''essai ' || case when chef_super then 'est' else 'n''est pas' end || ' super-administrateur', 'ok', true);

  begin
    for s in select * from (values
      -- (numéro, genre, contrôle, qui, ordre, code attendu ou OK, message ou valeur attendus, clé)

      -- ══ Le jeu ══════════
      ('j1', 'jeu', 'dossiers jetables R (redevable), V (franchise, basculé) et H (franchise, sans série)', 'proprietaire',
        $q$insert into dossiers (id, nom, cabinet_id, siret, adresse, statut_tva, assujetti_tva, article_exoneration, numero_tva_attribue,
             ventes_par_les_factures, forme_juridique, denomination_imprimee) values
          ('{DR}', 'ESSAI FACT3 R', '{CAB}', '12345678200010', '1 rue de l''Essai, 75001 Paris', 'redevable', true, null, false, false, '5710', 'ESSAI FACT3 SAS'),
          ('{DV}', 'ESSAI FACT3 V', '{CAB}', '12345678200010', '3 rue de l Essai, 75001 Paris', 'franchise', false, null, false, true, '5710', 'ESSAI FACT3 VENTES SAS'),
          ('{DH}', 'ESSAI FACT3 H', '{CAB}', '12345678200010', '1 rue de l''Essai, 75001 Paris', 'franchise', false, null, false, false, '5710', 'ESSAI FACT3 SAS')
          returning id::text$q$, 'OK', null, null),
      ('j2', 'jeu', 'l''accès « Ventes » du client d''essai au dossier V', 'proprietaire',
        $q$insert into memberships (id, user_id, dossier_id, role, email, droit_ventes) values ('{ACCES}', '{CLIENT}', '{DV}', 'client', 'essai-fact3@example.test', true) returning id::text$q$, 'OK', null, null),
      -- Le chef porte aussi un accès « Ventes » au dossier V : la règle juge le client qui n'est pas du cabinet, et le contrôle
      -- 20 le prouve même ainsi. Depuis la préparée 46 (ACCEQ, `acces_client_hors_de_l_equipe`), le compte d'une équipe ne
      -- reçoit plus d'accès client que par la restauration — l'insertion sous la session d'un super-administrateur, que le
      -- chef d'essai est (00 le dit) ; le propriétaire sans session ne le pose plus que sur une base sans elle.
      ('j3', 'jeu', 'un accès « Ventes » du chef d''essai au dossier V', case when chef_super then 'chef' else 'proprietaire' end,
        $q$insert into memberships (id, user_id, dossier_id, role, email, droit_ventes) values ('{ACCES2}', '{CHEF}', '{DV}', 'client', 'essai-fact3-chef@example.test', true) returning id::text$q$, 'OK', null, null),

      -- ══ 0. Le catalogue ══════════
      ('01', 'controle', 'le déclencheur : ligne, avant la mise à jour, au seul passage à « validée », sur sa fonction DEFINER au chemin fixé', 'proprietaire',
        $q$select t.tgfoid::regproc::text || '|' || ((t.tgtype & 1) <> 0)::text || '|' || ((t.tgtype & 2) <> 0)::text || '|'
              || ((t.tgtype & 4) <> 0)::text || '|' || ((t.tgtype & 8) <> 0)::text || '|' || ((t.tgtype & 16) <> 0)::text || '|' || t.tgenabled::text
              || '|' || (pg_get_triggerdef(t.oid) like '%WHEN (((new.statut = ''validee''::text) AND (old.statut IS DISTINCT FROM ''validee''::text)))%')::text
              || '|' || (select p.prosecdef::text || '|' || array_to_string(p.proconfig, ',') from pg_proc p where p.oid = t.tgfoid)
            from pg_trigger t where t.tgrelid = 'public.factures_emises'::regclass and t.tgname = 'factures_emises_signe_et_chronologie'$q$,
        'OK', 'garder_signe_et_chronologie_a_la_validation|true|true|false|false|true|O|true|true|search_path=public', null),
      ('02', 'controle', 'sa fonction : personne ne l''exécute, ni l''anonyme ni les connectés', 'proprietaire',
        $q$select has_function_privilege('anon', 'public.garder_signe_et_chronologie_a_la_validation()', 'execute')::text
            || '|' || has_function_privilege('authenticated', 'public.garder_signe_et_chronologie_a_la_validation()', 'execute')::text$q$,
        'OK', 'false|false', null),
      ('03', 'controle', 'l''ordre des noms : après la garde des factures, celle des mentions, des reprises, la marque d''acompte et la numérotation ; avant la source de la vente', 'proprietaire',
        $q$select (array_position(a, 'factures_emises_signe_et_chronologie') > array_position(a, 'factures_emises_numerotation'))::text
              || '|' || (array_position(a, 'factures_emises_numerotation') > array_position(a, 'factures_emises_figees_reprises'))::text
              || '|' || (array_position(a, 'factures_emises_signe_et_chronologie') < array_position(a, 'factures_emises_source_de_la_vente'))::text
              || '|' || (array_position(a, 'factures_emises_signe_et_chronologie') = array_position(a, 'factures_emises_source_de_la_vente') - 1)::text
            from (select array_agg(t.tgname::text order by t.tgname::text collate "C") as a from pg_trigger t
                   where t.tgrelid = 'public.factures_emises'::regclass and not t.tgisinternal
                     and (t.tgtype & 1) <> 0 and (t.tgtype & 2) <> 0 and (t.tgtype & 16) <> 0) x$q$,
        'OK', 'true|true|true|true', null),

      -- ══ 1. Le total négatif (FACT2-Q3) ══════════
      ('10', 'controle', 'le cabinet : une facture de -100 € à 20 % (TTC -120 €), refusée sous les mots de l''écran', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{HN}'::jsonb, '{LN}'::jsonb, true) f$q$,
        '22023', '{TOTAL}', null),
      ('M10', 'mutation', 'le contrôle 10 au total nul (+100 et -100 à 20 %) : elle se valide', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{HZ}'::jsonb, '{LZ}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|0/0/0', null),
      ('11', 'controle', 'le client « Ventes » : une facture de -100 € à 0 %, refusée de même', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{HN0}'::jsonb, '{LN0}'::jsonb, true) f$q$,
        '22023', '{TOTAL}', null),
      ('M11', 'mutation', 'le contrôle 11 à +100 € : le client la valide', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb, '{L0}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|franchise|100/0/100', null),
      ('12', 'controle', 'un brouillon au total négatif s''enregistre (seule la validation se juge)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{HN}'::jsonb, '{LN}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|∅|-100/-20/-120', null),
      ('f1', 'fait', 'FR : une facture de 100 € à 20 % du dossier R, validée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f$q$, 'OK', null, 'FR'),
      ('13', 'controle', 'l''avoir de FR, négatif par nature (-100, -20, -120) : il se valide', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FR}","date_emission":"{JOUR}","montant_ht":-100,"montant_tva":-20,"montant_ttc":-120}'::jsonb, '{LAV}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|-100/-20/-120', null),
      ('14', 'controle', 'le super-administrateur restaure, dans le dossier H sans série, une facture validée au total négatif : acceptée (sans super-administrateur : refusée comme hier)', 'chef',
        $q$insert into factures_emises (dossier_id, tiers_nom, statut, numero, validated_at, date_emission, montant_ht, montant_tva, montant_ttc)
            values ('{DH}', 'ESSAI FACT3 RESTAUREE', 'validee', 'F2025-0001', now(), '2025-06-01', -100, 0, -100) returning id::text ;; select f.statut || '|' || f.montant_ttc from factures_emises f where f.id = '{RENDU}'$q$,
        case when chef_super then 'OK' else '42501' end,
        case when chef_super then 'validee|-100' else 'Une facture ne naît pas validée%' end, null),

      -- ══ 2. La chronologie du dossier (FACT2-Q4), dans le dossier V ══════════
      ('f2', 'fait', 'FC : le client valide une facture du {D2}, la première de sa série', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb || '{"date_emission":"{D2}"}'::jsonb, '{L0}'::jsonb, true) f$q$,
        'OK', null, 'FC'),
      ('20', 'controle', 'le cabinet valide une facture du {D1}, d''avant celle du client : acceptée (le cabinet n''est pas jugé, même porteur d''un accès « Ventes »)', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb || '{"date_emission":"{D1}"}'::jsonb, '{L0}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|franchise|100/0/100', null),
      ('f3', 'fait', 'FM : le cabinet valide une facture du {D4}, dans la série du mandataire', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb || '{"date_emission":"{D4}"}'::jsonb, '{L0}'::jsonb, true) f$q$,
        'OK', null, 'FM'),
      ('21', 'controle', 'le client valide une facture du {D3} : d''après la sienne, d''avant celle du cabinet, refusée', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb || '{"date_emission":"{D3}"}'::jsonb, '{L0}'::jsonb, true) f$q$,
        '22023', 'La date d''émission, le {C3}, précède celle de M% (le {C4}), la plus récente des factures et des avoirs validés du dossier, toutes séries confondues : depuis l''espace client, rien ne se date d''avant ce qui est déjà validé. Une date du {C4} ou d''après se valide.', null),
      ('M21', 'mutation', 'le contrôle 21 daté du {D4}, le même jour : le client la valide', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb || '{"date_emission":"{D4}"}'::jsonb, '{L0}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|franchise|100/0/100', null),
      ('22', 'controle', 'l''avoir du client sur FC, daté du {D3} : refusé de même', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{"type":"avoir","facture_origine_id":"{FC}","date_emission":"{D3}","montant_ht":-100,"montant_tva":0,"montant_ttc":-100}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb, '{LAV0}'::jsonb, true) f$q$,
        '22023', 'La date d''émission, le {C3}, précède celle de M% (le {C4}), la plus récente des factures et des avoirs validés du dossier%', null),
      ('M22', 'mutation', 'le contrôle 22 daté du {D4} : l''avoir se valide', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{"type":"avoir","facture_origine_id":"{FC}","date_emission":"{D4}","montant_ht":-100,"montant_tva":0,"montant_ttc":-100}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb, '{LAV0}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|franchise|-100/0/-100', null),
      ('f4', 'fait', 'un brouillon du cabinet daté du {D6}', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb || '{"date_emission":"{D6}"}'::jsonb, '{L0}'::jsonb, false) f$q$,
        'OK', null, null),
      ('23', 'controle', 'le client valide une facture du {D5}, après le brouillon du {D6} : acceptée (un brouillon ne compte pas)', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb || '{"date_emission":"{D5}"}'::jsonb, '{L0}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|franchise|100/0/100', null),

      -- ══ 3. L'ordre ══════════
      ('30', 'controle', 'le client date une facture du {D1}, d''avant la sienne du {D2} : la date dans sa série se dit d''abord (la garde des factures)', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{H0}'::jsonb || '{"date_emission":"{D1}"}'::jsonb, '{L0}'::jsonb, true) f$q$,
        '22023', 'La date d''émission, le {C1}, précède celle de % (le {C2}), la plus récente de la même série : %', null),
      ('31', 'controle', 'le client valide une facture au total négatif datée du {D3} : le total se dit avant la date', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{MF}'::jsonb || '{HN0}'::jsonb || '{"date_emission":"{D3}"}'::jsonb, '{LN0}'::jsonb, true) f$q$,
        '22023', '{TOTAL}', null)
    ) as x(num, genre, controle, qui, ordre, code, attendu, cle)
    loop
      if s.genre = 'saute' then
        continue;
      end if;
      ordre := s.ordre;
      attendu := s.attendu;
      libelle := s.controle;
      for k in select jsonb_object_keys(ids) order by 1 desc loop
        ordre := replace(ordre, '{' || k || '}', ids ->> k);
        attendu := replace(attendu, '{' || k || '}', ids ->> k);
        libelle := replace(libelle, '{' || k || '}', ids ->> k);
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
        verdicts := verdicts || jsonb_build_object('controle', s.num || '. ' || libelle, 'genre', s.genre,
          'observe', case when ok then coalesce(rendu, code_recu) else coalesce(code_recu || ' ' || message, 'rendu « ' || coalesce(rendu, '—') || ' »') end, 'ok', ok);
      end if;
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception
    when sqlstate 'P0001' then if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then erreur := sqlerrm; end if;
    when others then erreur := sqlstate || ' ' || sqlerrm;
  end;
  reset role;

  select string_agg(x.n::text, '/') into apres from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from factures_emises)),
    ((select count(*) from facture_lignes)), ((select count(*) from facture_numerotation))
  ) as x(n);
  -- L'écart seul, non les comptes de toute la base, qui diraient le volume d'un dossier réel.
  verdicts := verdicts || jsonb_build_object('controle', '999. l''essai s''est joué jusqu''au bout, et rien n''est resté en base', 'genre', 'controle',
    'observe', coalesce(erreur || ' — ', '') || 'écarts ' || (select string_agg((a.n::bigint - b.n::bigint)::text, '/' order by a.r)
      from unnest(string_to_array(apres, '/')) with ordinality as a(n, r) join unnest(string_to_array(avant, '/')) with ordinality as b(n, r) using (r)),
    'ok', erreur is null and apres = avant);
  perform set_config('essai.signe_et_chronologie', verdicts::text, true);
end
$essai$;

select v.genre, v.controle, case when v.genre = 'attente' then '*** EN ATTENTE ***'
                                 when v.genre = 'mutation' then case when v.ok then 'mord' else '*** NE MORD PAS ***' end
                                 else case when v.ok then 'ok' else '*** EN FAUTE ***' end end as verdict, v.observe
from jsonb_to_recordset(current_setting('essai.signe_et_chronologie')::jsonb) as v(controle text, genre text, ok boolean, observe text)
order by v.genre desc, v.controle collate "C";
