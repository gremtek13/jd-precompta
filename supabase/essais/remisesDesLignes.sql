-- LA REMISE PAR LIGNE D'UNE FACTURE, ÉPROUVÉE EN BASE (RL1, 08/12/2026) — à rejouer par `execute_sql` après toute migration
-- qui touche `facture_lignes`, ses déclencheurs, `enregistrer_facture`, `centimes_ligne_facture`, `centimes_ligne_remisee`,
-- `montants_par_taux_facture` ou la garde des montants à la validation. La migration, en production depuis le
-- 10/12/2026 (311, collée) : supabase/schema/20261210100000_remises_des_lignes.sql (son retour : supabase/preparees/retour/) ; le module qui redit
-- son calcul et ses refus : src/lib/remiseParLigne.ts, confronté par src/lib/remiseParLigne.test.ts ; sa batterie de calcul :
-- supabase/essais/batterieDesRemises.mjs ; la conception : docs/conceptions/68-remise-par-ligne.md ; le récit : HISTORIQUE.md,
-- « 08/12/2026 — RL1 : LA REMISE PAR LIGNE, LE MODULE ET LA PRÉPARÉE 42 ».
--
-- Ce qui se prouve ici :
--   - LE CATALOGUE : la garde, ligne, avant l'insertion et la mise à jour, sur une ligne qui porte une remise, sur sa
--     fonction DEFINER au chemin fixé, que personne n'exécute, la dernière des gardes de la table par son nom ; les trois
--     contraintes ; le calcul immuable, que personne n'exécute non plus ;
--   - LE NET : une facture remisée se valide sous l'en-tête net (et se refuse sous l'en-tête brut, une mutation) ; les
--     montants par taux, ceux du document et le plafond des encaissements comptent le net ; une ligne sans remise se compte
--     comme hier ;
--   - LES FORMES (22023, `enregistrer_facture`, toutes avant toute écriture, dans l'ordre des lignes) : la remise sans son
--     motif et l'inverse, un montant qui n'est pas un entier de centimes d'un centime au moins, un motif vide de bord ou trop
--     long ; les contraintes (23514) pour une écriture directe ;
--   - LA GARDE (23514, pour tout auteur, par la fonction comme par l'API) : la remise au-delà du brut, sur une ligne nulle ou de
--     réduction, sur une ligne qui change sous elle ; la remise égale au brut (la ligne offerte) se valide ;
--   - L'AVOIR : sa ligne dans le sens du document, remisée, se valide sous l'en-tête net ; au-delà, refusée ;
--   - LE CLIENT « VENTES » valide une facture remisée, et le refus d'un IBAN lit le motif de la remise ;
--   - LE GEL : une ligne d'une facture validée ne reçoit ni ne change de remise (la garde du gel, d'abord) ;
--   - LA CHAÎNE D'UN DEVIS (RL-Q3) : ni la facture tirée d'un devis, ni l'acompte (sa comparaison, puis sa garde), ni — par la
--     restauration seule, le chef d'essai super-administrateur — une facture d'acompte ou une ligne qui reprend un acompte ;
--     ni une facture reprise de l'ancien logiciel (sous l'annonce de l'import) ;
--   - et que RIEN ne reste en base.
-- Tout se joue dans trois dossiers JETABLES du cabinet du chef (R, redevable ; V, redevable, basculé, où le client de l'essai a
-- un accès « Ventes » ; H, redevable, sans série, pour la restauration), au sein d'un bloc qui s'annule entièrement à la fin
-- (`ANNULATION_ESSAI_GLOBALE`) ; chaque contrôle dans sa sous-transaction, annulée elle aussi (`ANNULATION_ESSAI`) ; les
-- étapes « jeu » et « fait » restent jusqu'à l'annulation finale, et une étape peut rendre une valeur que les suivantes citent
-- (`{CLE}`). Un refus se juge à son code ET à son message (`like`). Le fichier se joue d'un seul appel, ne crée aucun objet
-- et ne porte AUCUNE instruction de retrait de ligne ; il ne rend rien qui dépende d'une ligne hors de ses dossiers (l'écart
-- seul). SANS LA MIGRATION, une ligne dit qu'il attend (EN ATTENTE) et rien ne s'écrit. Données FICTIVES.

do $essai$
declare
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  jour date := (now() at time zone 'Europe/Paris')::date;
  cabinet uuid;
  ids jsonb;
  verdicts jsonb := '[]'::jsonb;
  en_base boolean;
  chef_super boolean;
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
  en_base := to_regprocedure('public.garder_remises_des_lignes()') is not null
    and to_regprocedure('public.centimes_ligne_remisee(numeric, numeric, numeric, boolean, bigint)') is not null
    and exists (select 1 from pg_attribute a where a.attrelid = 'public.facture_lignes'::regclass
                  and a.attname = 'remise_centimes' and not a.attisdropped);
  if not en_base then
    perform set_config('essai.remises_des_lignes', jsonb_build_array(jsonb_build_object('controle',
      '00. la migration remises_des_lignes est en base (ses témoins : la colonne remise_centimes, centimes_ligne_remisee et garder_remises_des_lignes)',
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
    'DR', 'b1e00000-0000-4000-8000-0000000000a1', 'DV', 'b1e00000-0000-4000-8000-0000000000a2',
    'DH', 'b1e00000-0000-4000-8000-0000000000a3', 'ACCES', 'b1e00000-0000-4000-8000-0000000000c1',
    'FI', 'b1e00000-0000-4000-8000-0000000000f1',
    'JOUR', to_char(jour, 'YYYY-MM-DD'),
    -- Une facture à un particulier, de services, du jour ; l'émetteur, celui des dossiers jetables.
    'BASE', jsonb_build_object('type', 'facture', 'tiers_nom', 'ESSAI RL1 CLIENT', 'type_client', 'non_assujetti',
      'nature_operation', 'services', 'date_emission', to_char(jour, 'YYYY-MM-DD'),
      'emetteur_nom', 'ESSAI RL1 SAS', 'emetteur_siret', '12345678200010', 'emetteur_adresse', '1 rue de l Essai, 75001 Paris')::text,
    'VENTES', '{"emetteur_nom":"ESSAI RL1 VENTES SAS","emetteur_adresse":"3 rue de l Essai, 75001 Paris"}',
    -- La ligne remisée : 3 × 33,33 € à 20 %, 99,99 € brut, 10 € de remise ; 89,99 € net, 18,00 € de TVA, 107,99 € TTC.
    -- Sous le brut : 99,99 €, 20,00 € de TVA (19,998 arrondis), 119,99 €.
    'LR', '[{"designation":"ESSAI RL1 PRESTATION","quantite":3,"prix_unitaire_ht":33.33,"taux_tva":20,"remise_centimes":1000,"remise_motif":"Remise fidélité"}]',
    'LB', '[{"designation":"ESSAI RL1 PRESTATION","quantite":3,"prix_unitaire_ht":33.33,"taux_tva":20}]',
    'HR', '{"montant_ht":89.99,"montant_tva":18,"montant_ttc":107.99}',
    'HB', '{"montant_ht":99.99,"montant_tva":20,"montant_ttc":119.99}',
    -- Une ligne de 100 € à 20 %, sans remise.
    'L20', '[{"designation":"ESSAI RL1 PRESTATION","quantite":1,"prix_unitaire_ht":100,"taux_tva":20}]',
    'H100', '{"montant_ht":100,"montant_tva":20,"montant_ttc":120}',
    -- L'avoir de la ligne remisée, dans son sens de stockage (une quantité négative).
    'AVR', '[{"designation":"ESSAI RL1 PRESTATION","quantite":-3,"prix_unitaire_ht":33.33,"taux_tva":20,"remise_centimes":1000,"remise_motif":"Remise fidélité"}]',
    'LIRE', 'select f.statut || ''|'' || coalesce(f.statut_tva, ''∅'') || ''|'' || f.montant_ht || ''/'' || f.montant_tva || ''/'' || f.montant_ttc || ''|'' || coalesce((select string_agg(coalesce(l.remise_centimes::text, ''-'') || '':'' || coalesce(l.remise_motif, ''-''), '','' order by l.ordre) from facture_lignes l where l.facture_id = f.id), '''') from factures_emises f where f.id = ',
    'TAUX', 'select string_agg(m.taux || ''|'' || m.base_centimes || ''|'' || m.tva_centimes || ''|'' || m.ttc_centimes, '','' order by m.taux) from ');

  select string_agg(n::text, '/') into avant from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from factures_emises)),
    ((select count(*) from facture_lignes)), ((select count(*) from facture_numerotation)), ((select count(*) from devis)),
    ((select count(*) from devis_factures)), ((select count(*) from encaissements_factures))
  ) as x(n);

  verdicts := verdicts || jsonb_build_object('controle', '00. la migration remises_des_lignes est en base', 'genre', 'controle',
    'observe', 'présente ; le chef d''essai ' || case when chef_super then 'est' else 'n''est pas' end || ' super-administrateur', 'ok', true);

  begin
    for s in select * from (values
      -- (numéro, genre, contrôle, qui, ordre, code attendu ou OK, message ou valeur attendus, clé)

      -- ══ Le jeu ══════════
      ('j1', 'jeu', 'dossiers jetables R (redevable), V (redevable, basculé) et H (redevable, sans série)', 'proprietaire',
        $q$insert into dossiers (id, nom, cabinet_id, siret, adresse, statut_tva, assujetti_tva, numero_tva_attribue,
             ventes_par_les_factures, forme_juridique, denomination_imprimee) values
          ('{DR}', 'ESSAI RL1 R', '{CAB}', '12345678200010', '1 rue de l''Essai, 75001 Paris', 'redevable', true, false, false, '5710', 'ESSAI RL1 SAS'),
          ('{DV}', 'ESSAI RL1 V', '{CAB}', '12345678200010', '3 rue de l Essai, 75001 Paris', 'redevable', true, false, true, '5710', 'ESSAI RL1 VENTES SAS'),
          ('{DH}', 'ESSAI RL1 H', '{CAB}', '12345678200010', '1 rue de l''Essai, 75001 Paris', 'redevable', true, false, false, '5710', 'ESSAI RL1 SAS')
          returning id::text$q$, 'OK', null, null),
      ('j2', 'jeu', 'l''accès « Ventes » du client d''essai au dossier V', 'proprietaire',
        $q$insert into memberships (id, user_id, dossier_id, role, email, droit_ventes) values ('{ACCES}', '{CLIENT}', '{DV}', 'client', 'essai-rl1@example.test', true) returning id::text$q$, 'OK', null, null),

      -- ══ 0. Le catalogue ══════════
      ('01', 'controle', 'la garde : ligne, avant l''insertion et la mise à jour, sur une ligne qui porte une remise, sur sa fonction DEFINER au chemin fixé', 'proprietaire',
        $q$select t.tgfoid::regproc::text || '|' || ((t.tgtype & 1) <> 0)::text || '|' || ((t.tgtype & 2) <> 0)::text || '|'
              || ((t.tgtype & 4) <> 0)::text || '|' || ((t.tgtype & 8) <> 0)::text || '|' || ((t.tgtype & 16) <> 0)::text || '|' || t.tgenabled::text
              || '|' || (pg_get_triggerdef(t.oid) like '%WHEN ((new.remise_centimes IS NOT NULL))%')::text
              || '|' || (select p.prosecdef::text || '|' || array_to_string(p.proconfig, ',') from pg_proc p where p.oid = t.tgfoid)
            from pg_trigger t where t.tgrelid = 'public.facture_lignes'::regclass and t.tgname = 'facture_lignes_remises'$q$,
        'OK', 'garder_remises_des_lignes|true|true|true|false|true|O|true|true|search_path=public', null),
      ('02', 'controle', 'la garde et le calcul : personne ne les exécute, ni l''anonyme ni les connectés', 'proprietaire',
        $q$select has_function_privilege('anon', 'public.garder_remises_des_lignes()', 'execute')::text
            || '|' || has_function_privilege('authenticated', 'public.garder_remises_des_lignes()', 'execute')::text
            || '|' || has_function_privilege('anon', 'public.centimes_ligne_remisee(numeric, numeric, numeric, boolean, bigint)', 'execute')::text
            || '|' || has_function_privilege('authenticated', 'public.centimes_ligne_remisee(numeric, numeric, numeric, boolean, bigint)', 'execute')::text$q$,
        'OK', 'false|false|false|false', null),
      ('03', 'controle', 'l''ordre des noms : le gel, le gel des reprises, l''acompte, puis la garde des remises', 'proprietaire',
        $q$select string_agg(t.tgname::text, ',' order by t.tgname::text collate "C") from pg_trigger t
            where t.tgrelid = 'public.facture_lignes'::regclass and not t.tgisinternal
              and (t.tgtype & 1) <> 0 and (t.tgtype & 2) <> 0 and t.tgname <> '_acces_avant_les_gardes'$q$,
        'OK', 'facture_lignes_figees,facture_lignes_figees_reprises,facture_lignes_gardes_d_acompte,facture_lignes_remises', null),
      ('04', 'controle', 'les trois contraintes des deux colonnes, validées', 'proprietaire',
        $q$select string_agg(c.conname || ':' || c.convalidated, ',' order by c.conname collate "C") from pg_constraint c
            where c.conrelid = 'public.facture_lignes'::regclass and c.conname like 'facture_lignes_remise%'$q$,
        'OK', 'facture_lignes_remise_et_son_motif:true,facture_lignes_remise_motif_forme:true,facture_lignes_remise_positive:true', null),
      ('05', 'controle', 'le calcul : immuable, sans DEFINER ; 3 × 33,33 € à 20 % moins 10 €, sans remise, en avoir, et le demi-centime de la TVA du net', 'proprietaire',
        $q$select (select p.provolatile::text || '|' || p.prosecdef::text from pg_proc p where p.oid = 'public.centimes_ligne_remisee(numeric, numeric, numeric, boolean, bigint)'::regprocedure)
            || '|' || (select c.ht_centimes || '/' || c.tva_centimes from centimes_ligne_remisee(3, 33.33, 20, false, 1000) c)
            || '|' || (select c.ht_centimes || '/' || c.tva_centimes from centimes_ligne_remisee(3, 33.33, 20, false, null) c)
            || '|' || (select c.ht_centimes || '/' || c.tva_centimes from centimes_ligne_remisee(-3, 33.33, 20, true, 1000) c)
            || '|' || (select c.ht_centimes || '/' || c.tva_centimes from centimes_ligne_remisee(1, 11, 10, false, 95) c)$q$,
        'OK', 'i|false|8999/1800|9999/2000|8999/1800|1005/101', null),

      -- ══ 1. Le net ══════════
      ('10', 'controle', 'une facture remisée sous l''en-tête net : validée, la remise et son motif figés avec la ligne', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{HR}'::jsonb, '{LR}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|89.99/18/107.99|1000:Remise fidélité', null),
      ('M10', 'mutation', 'le contrôle 10 sous l''en-tête brut : refusé, la somme des lignes nettes dite', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{HB}'::jsonb, '{LR}'::jsonb, true) f$q$,
        '22023', 'Les montants de la facture ne font pas la somme de ses lignes : 89,99 € HT et 18,00 € de TVA d’après ses lignes, 99,99 € HT et 20,00 € de TVA à son en-tête.%', null),
      ('f1', 'fait', 'FR : la facture remisée du dossier R, validée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{HR}'::jsonb, '{LR}'::jsonb, true) f$q$, 'OK', null, 'FR'),
      ('11', 'controle', 'ses montants par taux : le net', 'proprietaire',
        $q${TAUX} montants_par_taux_facture('{FR}') m$q$, 'OK', '20|8999|1800|10799', null),
      ('f1b', 'fait', 'FBB : les mêmes lignes sans remise, en brouillon', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{HB}'::jsonb, '{LB}'::jsonb, false) f$q$, 'OK', null, 'FBB'),
      ('M11', 'mutation', 'les montants par taux des mêmes lignes sans remise : le brut, comme hier', 'proprietaire',
        $q${TAUX} montants_par_taux_facture('{FBB}') m$q$, 'OK', '20|9999|2000|11999', null),
      ('12', 'controle', 'les montants du document (ceux de la facture électronique, des écritures et de la CA3) : le net', 'proprietaire',
        $q${TAUX} montants_par_taux_du_document('{FR}') m$q$, 'OK', '20|8999|1800|10799', null),
      ('13', 'controle', 'le plafond des encaissements lit le net : 108,00 € refusés, il reste 107,99 €', 'chef',
        $q$select e.id::text from enregistrer_encaissement('{DR}', '{FR}', '{JOUR}'::date, 108, 'virement', null, '[{"taux": 20, "montant": 108}]'::jsonb) e$q$,
        '22023', 'L''encaissement dépasserait le total de la facture : il reste 107,99 € à encaisser.', null),
      ('M13', 'mutation', 'le contrôle 13 à 107,99 € : l''encaissement s''enregistre', 'chef',
        $q$select e.id::text from enregistrer_encaissement('{DR}', '{FR}', '{JOUR}'::date, 107.99, 'virement', null, '[{"taux": 20, "montant": 107.99}]'::jsonb) e ;; select (count(*) = 1)::text from encaissements_factures where id = '{RENDU}'$q$,
        'OK', 'true', null),
      ('14', 'controle', 'une facture sans remise : validée et comptée comme hier', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|100/20/120|-:-', null),

      -- ══ 2. Les formes (enregistrer_facture, avant toute écriture) ══════════
      ('20', 'controle', 'une remise sans son motif : refusée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":1000}]'::jsonb, false) f$q$,
        '22023', 'Ligne 1 : une remise porte son montant et son motif, l’un avec l’autre.', null),
      ('21', 'controle', 'un motif sans remise : refusé', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_motif":"Remise"}]'::jsonb, false) f$q$,
        '22023', 'Ligne 1 : une remise porte son montant et son motif, l’un avec l’autre.', null),
      ('22', 'controle', 'une remise de 10,5 centimes : refusée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":10.5,"remise_motif":"Remise"}]'::jsonb, false) f$q$,
        '22023', 'Ligne 1 : le montant de la remise est un nombre entier de centimes, d’un centime au moins.', null),
      ('23', 'controle', 'une remise nulle : refusée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":0,"remise_motif":"Remise"}]'::jsonb, false) f$q$,
        '22023', 'Ligne 1 : le montant de la remise est un nombre entier de centimes, d’un centime au moins.', null),
      ('24', 'controle', 'une remise écrite en texte : refusée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":"1000","remise_motif":"Remise"}]'::jsonb, false) f$q$,
        '22023', 'Ligne 1 : le montant de la remise est un nombre entier de centimes, d’un centime au moins.', null),
      ('25', 'controle', 'un motif qui finit par un blanc : refusé', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":1000,"remise_motif":"Remise "}]'::jsonb, false) f$q$,
        '22023', 'Ligne 1 : le motif de la remise tient en un à cent caractères, sans blanc au début ni à la fin.', null),
      ('26', 'controle', 'un motif de cent un caractères : refusé', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, jsonb_build_array(jsonb_build_object('designation', 'a', 'quantite', 1, 'prix_unitaire_ht', 100, 'taux_tva', 20, 'remise_centimes', 1000, 'remise_motif', repeat('é', 101))), false) f$q$,
        '22023', 'Ligne 1 : le motif de la remise tient en un à cent caractères, sans blanc au début ni à la fin.', null),
      ('M26', 'mutation', 'le contrôle 26 à cent caractères : le brouillon s''enregistre', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, jsonb_build_array(jsonb_build_object('designation', 'a', 'quantite', 1, 'prix_unitaire_ht', 100, 'taux_tva', 20, 'remise_centimes', 1000, 'remise_motif', repeat('é', 100))), false) f ;; select char_length(l.remise_motif)::text from facture_lignes l where l.facture_id = '{RENDU}'$q$,
        'OK', '100', null),
      ('27', 'controle', 'toutes les formes avant toute écriture : la ligne 2 mal formée se dit avant la ligne 1 au-delà de son brut', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":20000,"remise_motif":"Remise"},{"designation":"b","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":-1,"remise_motif":"Remise"}]'::jsonb, false) f$q$,
        '22023', 'Ligne 2 : le montant de la remise est un nombre entier de centimes, d’un centime au moins.', null),
      ('f2', 'fait', 'FB : un brouillon du dossier R, une ligne de 100 € sans remise', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, false) f$q$, 'OK', null, 'FB'),
      ('28', 'controle', 'par l''API, une ligne qui porte une remise sans motif : la contrainte la refuse', 'chef',
        $q$insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, remise_centimes) values ('{FB}', 1, 'b', 1, 100, 20, 1000) returning facture_id::text$q$,
        '23514', '%"facture_lignes_remise_et_son_motif"%', null),
      ('29', 'controle', 'par l''API, une remise négative : la contrainte la refuse', 'chef',
        $q$insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, remise_centimes, remise_motif) values ('{FB}', 1, 'b', 1, 100, 20, -5, 'Remise') returning facture_id::text$q$,
        '23514', '%"facture_lignes_remise_positive"%', null),
      ('2A', 'controle', 'par l''API, un motif qui commence par un blanc : la contrainte le refuse', 'chef',
        $q$insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, remise_centimes, remise_motif) values ('{FB}', 1, 'b', 1, 100, 20, 500, ' Remise') returning facture_id::text$q$,
        '23514', '%"facture_lignes_remise_motif_forme"%', null),

      -- ══ 3. La garde ══════════
      ('30', 'controle', 'une remise de 100,01 € sur une ligne de 100 € : refusée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":10001,"remise_motif":"Remise"}]'::jsonb, false) f$q$,
        '23514', 'Ligne 1 : la remise de 100,01 € dépasse le montant hors taxes de la ligne, 100,00 €.', null),
      ('M30', 'mutation', 'le contrôle 30 à 100,00 € : la ligne offerte se valide, à zéro', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"montant_ht":0,"montant_tva":0,"montant_ttc":0}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":10000,"remise_motif":"Offerte"}]'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|0/0/0|10000:Offerte', null),
      ('31', 'controle', 'une remise sur une ligne de réduction (-10 €) : refusée, la ligne 2 nommée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"montant_ht":90,"montant_tva":18,"montant_ttc":108}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20},{"designation":"Remise commerciale","quantite":1,"prix_unitaire_ht":-10,"taux_tva":20,"remise_centimes":100,"remise_motif":"Remise"}]'::jsonb, false) f$q$,
        '23514', 'Ligne 2 : une remise se porte sur une ligne d’un montant positif, jamais sur une ligne nulle ou de réduction.', null),
      ('32', 'controle', 'une remise sur une ligne nulle : refusée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"montant_ht":0,"montant_tva":0,"montant_ttc":0}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":0,"taux_tva":20,"remise_centimes":1,"remise_motif":"Remise"}]'::jsonb, false) f$q$,
        '23514', 'Ligne 1 : une remise se porte sur une ligne d’un montant positif, jamais sur une ligne nulle ou de réduction.', null),
      ('33', 'controle', 'par l''API, une ligne de 100 € remisée de 200 € : la garde la refuse', 'chef',
        $q$insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, remise_centimes, remise_motif) values ('{FB}', 1, 'b', 1, 100, 20, 20000, 'Remise') returning facture_id::text$q$,
        '23514', 'Ligne 2 : la remise de 200,00 € dépasse le montant hors taxes de la ligne, 100,00 €.', null),
      ('34', 'controle', 'par l''API, une remise de 200 € posée sur la ligne de 100 € d''un brouillon : refusée', 'chef',
        $q$update facture_lignes set remise_centimes = 20000, remise_motif = 'Remise' where facture_id = '{FB}' and ordre = 0 returning remise_centimes::text$q$,
        '23514', 'Ligne 1 : la remise de 200,00 € dépasse le montant hors taxes de la ligne, 100,00 €.', null),
      ('M34', 'mutation', 'le contrôle 34 à 5 € : posée', 'chef',
        $q$update facture_lignes set remise_centimes = 500, remise_motif = 'Remise' where facture_id = '{FB}' and ordre = 0 returning remise_centimes::text || ':' || remise_motif$q$,
        'OK', '500:Remise', null),
      ('f3', 'fait', 'FB2 : un brouillon du dossier R, une ligne de 100 € remisée de 50 €', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{"montant_ht":50,"montant_tva":10,"montant_ttc":60}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":5000,"remise_motif":"Remise"}]'::jsonb, false) f$q$, 'OK', null, 'FB2'),
      ('35', 'controle', 'par l''API, le prix de la ligne remisée ramené à 40 € : la ligne se rejuge et se refuse', 'chef',
        $q$update facture_lignes set prix_unitaire_ht = 40 where facture_id = '{FB2}' and ordre = 0 returning prix_unitaire_ht::text$q$,
        '23514', 'Ligne 1 : la remise de 50,00 € dépasse le montant hors taxes de la ligne, 40,00 €.', null),
      ('M35', 'mutation', 'le contrôle 35 à 60 € : accepté', 'chef',
        $q$update facture_lignes set prix_unitaire_ht = 60 where facture_id = '{FB2}' and ordre = 0 returning prix_unitaire_ht::text$q$,
        'OK', '60', null),
      ('36', 'controle', 'par l''API, la quantité de la ligne remisée rendue négative : refusée', 'chef',
        $q$update facture_lignes set quantite = -1 where facture_id = '{FB2}' and ordre = 0 returning quantite::text$q$,
        '23514', 'Ligne 1 : une remise se porte sur une ligne d’un montant positif, jamais sur une ligne nulle ou de réduction.', null),

      -- ══ 4. L'avoir ══════════
      ('40', 'controle', 'l''avoir de FR, sa ligne remisée dans le sens du document : validé sous l''en-tête net', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FR}","date_emission":"{JOUR}","montant_ht":-89.99,"montant_tva":-18,"montant_ttc":-107.99}'::jsonb, '{AVR}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|-89.99/-18/-107.99|1000:Remise fidélité', null),
      ('M40', 'mutation', 'le contrôle 40 remisé de 100 € sur 99,99 € : refusé', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FR}","date_emission":"{JOUR}","montant_ht":-89.99,"montant_tva":-18,"montant_ttc":-107.99}'::jsonb, '[{"designation":"ESSAI RL1 PRESTATION","quantite":-3,"prix_unitaire_ht":33.33,"taux_tva":20,"remise_centimes":10000,"remise_motif":"Remise fidélité"}]'::jsonb, true) f$q$,
        '23514', 'Ligne 1 : la remise de 100,00 € dépasse le montant hors taxes de la ligne, 99,99 €.', null),
      ('41', 'controle', 'l''avoir de FR sous l''en-tête brut : refusé, le reste à créditer de FR étant net', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FR}","date_emission":"{JOUR}","montant_ht":-99.99,"montant_tva":-20,"montant_ttc":-119.99}'::jsonb, '{AVR}'::jsonb, true) f$q$,
        '22023', 'Cet avoir créditerait 119,99 € : la facture % n''a plus que 107,99 € à créditer.', null),
      ('43', 'controle', 'l''avoir de FR à un centime de la somme de ses lignes nettes : refusé', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FR}","date_emission":"{JOUR}","montant_ht":-89.98,"montant_tva":-18,"montant_ttc":-107.98}'::jsonb, '{AVR}'::jsonb, true) f$q$,
        '22023', 'Les montants de l’avoir ne font pas la somme de ses lignes : -89,99 € HT et -18,00 € de TVA d’après ses lignes, -89,98 € HT et -18,00 € de TVA à son en-tête.%', null),
      ('42', 'controle', 'un avoir dont la ligne 2 est une réduction (à prix négatif) : sa remise refusée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{"type":"avoir","facture_origine_id":"{FR}","date_emission":"{JOUR}","montant_ht":-89.99,"montant_tva":-18,"montant_ttc":-107.99}'::jsonb, '[{"designation":"ESSAI RL1 PRESTATION","quantite":-3,"prix_unitaire_ht":33.33,"taux_tva":20},{"designation":"b","quantite":-1,"prix_unitaire_ht":-10,"taux_tva":20,"remise_centimes":100,"remise_motif":"Remise"}]'::jsonb, true) f$q$,
        '23514', 'Ligne 2 : une remise se porte sur une ligne d’un montant positif, jamais sur une ligne nulle ou de réduction.', null),

      -- ══ 5. Le client « Ventes » ══════════
      ('50', 'controle', 'le client « Ventes » valide une facture remisée sous l''en-tête net', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{HR}'::jsonb, '{LR}'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|89.99/18/107.99|1000:Remise fidélité', null),
      ('51', 'controle', 'le client « Ventes » : une remise au-delà du brut, refusée de même', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{H100}'::jsonb, '[{"designation":"a","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":10001,"remise_motif":"Remise"}]'::jsonb, true) f$q$,
        '23514', 'Ligne 1 : la remise de 100,01 € dépasse le montant hors taxes de la ligne, 100,00 €.', null),
      ('52', 'controle', 'le client « Ventes » : un IBAN dans le motif de la remise, refusé sous son nom', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{HR}'::jsonb, '[{"designation":"ESSAI RL1 PRESTATION","quantite":3,"prix_unitaire_ht":33.33,"taux_tva":20,"remise_centimes":1000,"remise_motif":"Remise FR7630006000011234567890189"}]'::jsonb, true) f$q$,
        '22023', 'Un IBAN figure dans le motif de la remise de la ligne 1 : sur une facture, un IBAN ne s''imprime que dans le RIB des paramètres de facturation, confirmé par le cabinet.', null),
      ('M52', 'mutation', 'le contrôle 52 sans l''IBAN : validée', 'client',
        $q$select f.facture_id::text from enregistrer_facture('{DV}', null, '{BASE}'::jsonb || '{VENTES}'::jsonb || '{HR}'::jsonb, '[{"designation":"ESSAI RL1 PRESTATION","quantite":3,"prix_unitaire_ht":33.33,"taux_tva":20,"remise_centimes":1000,"remise_motif":"Remise 3000600001"}]'::jsonb, true) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'validee|redevable|89.99/18/107.99|1000:Remise 3000600001', null),
      ('53', 'controle', 'le cabinet, sur un brouillon : l''IBAN du motif se refuse aussi, à chaque enregistrement', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{HR}'::jsonb, '[{"designation":"ESSAI RL1 PRESTATION","quantite":3,"prix_unitaire_ht":33.33,"taux_tva":20,"remise_centimes":1000,"remise_motif":"FR76 3000 6000 0112 3456 7890 189"}]'::jsonb, false) f$q$,
        '22023', 'Un IBAN figure dans le motif de la remise de la ligne 1 : %', null),

      -- ══ 6. Le gel ══════════
      ('60', 'controle', 'la remise d''une ligne de FR, validée : ne change plus (le gel)', 'chef',
        $q$update facture_lignes set remise_centimes = 500 where facture_id = '{FR}' returning remise_centimes::text$q$,
        '23514', 'La facture % est validée : ses lignes ne changent plus — la corriger passe par un avoir.', null),
      ('61', 'controle', 'son motif non plus', 'chef',
        $q$update facture_lignes set remise_motif = 'Autre motif' where facture_id = '{FR}' returning remise_motif$q$,
        '23514', 'La facture % est validée : ses lignes ne changent plus — la corriger passe par un avoir.', null),
      ('f4', 'fait', 'FV : une facture du dossier R sans remise, validée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', null, '{BASE}'::jsonb || '{H100}'::jsonb, '{L20}'::jsonb, true) f$q$, 'OK', null, 'FV'),
      ('62', 'controle', 'une remise posée sur la ligne de FV, validée sans remise : le gel la refuse d''abord', 'chef',
        $q$update facture_lignes set remise_centimes = 500, remise_motif = 'Remise' where facture_id = '{FV}' returning remise_centimes::text$q$,
        '23514', 'La facture % est validée : ses lignes ne changent plus — la corriger passe par un avoir.', null),
      ('63', 'controle', 'le client « Ventes » n''écrit pas une ligne par l''API : aucune ligne touchée', 'client',
        $q$with u as (update facture_lignes set remise_centimes = 1, remise_motif = 'Remise' where facture_id in (select id from factures_emises where dossier_id = '{DV}') returning 1) select count(*)::text from u$q$,
        'OK', '0', null),

      -- ══ 7. La chaîne d'un devis (RL-Q3) ══════════
      ('j3', 'jeu', 'DVA : un devis de 100 € à 20 % du dossier R', 'chef',
        $q$select e.devis_id::text from enregistrer_devis('{DR}', null, '{"tiers_nom":"ESSAI RL1 DEVIS","date_emission":"{JOUR}","date_validite":"{JOUR}","nature_operation":"services","montant_ht":100,"montant_tva":20,"montant_ttc":120}'::jsonb, '{L20}'::jsonb, true) e$q$, 'OK', null, 'DVA'),
      ('j4', 'jeu', 'DVA accepté', 'chef',
        $q$select decider_devis('{DR}', '{DVA}', 'acceptee', '{JOUR}'::date, false)::text$q$, 'OK', null, null),
      ('f5', 'fait', 'FD : la facture tirée de DVA, en brouillon', 'chef',
        $q$select facturer_devis('{DR}', '{DVA}')::text$q$, 'OK', null, 'FD'),
      ('70', 'controle', 'par l''API, une remise sur la ligne de la facture tirée d''un devis : refusée', 'chef',
        $q$update facture_lignes set remise_centimes = 100, remise_motif = 'Remise' where facture_id = '{FD}' and ordre = 0 returning remise_centimes::text$q$,
        '23514', 'Ligne 1 : une facture d’acompte, une facture tirée d’un devis et leurs avoirs ne portent pas encore de remise par ligne.', null),
      ('71', 'controle', 'par enregistrer_facture, la même : refusée', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FD}', (select to_jsonb(x) from factures_emises x where x.id = '{FD}'), '[{"designation":"ESSAI RL1 PRESTATION","quantite":1,"prix_unitaire_ht":100,"taux_tva":20,"remise_centimes":100,"remise_motif":"Remise"}]'::jsonb, false) f$q$,
        '23514', 'Ligne 1 : une facture d’acompte, une facture tirée d’un devis et leurs avoirs ne portent pas encore de remise par ligne.', null),
      ('M71', 'mutation', 'le contrôle 71 sans remise : le brouillon s''enregistre', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FD}', (select to_jsonb(x) from factures_emises x where x.id = '{FD}'), '{L20}'::jsonb, false) f ;; {LIRE} '{RENDU}'$q$,
        'OK', 'brouillon|∅|100.00/20.00/120.00|-:-', null),
      ('j5', 'jeu', 'DVB : un second devis de 100 € à 20 %, accepté', 'chef',
        $q$select e.devis_id::text from enregistrer_devis('{DR}', null, '{"tiers_nom":"ESSAI RL1 DEVIS","date_emission":"{JOUR}","date_validite":"{JOUR}","nature_operation":"services","montant_ht":100,"montant_tva":20,"montant_ttc":120}'::jsonb, '{L20}'::jsonb, true) e$q$, 'OK', null, 'DVB'),
      ('j6', 'jeu', 'DVB accepté', 'chef',
        $q$select decider_devis('{DR}', '{DVB}', 'acceptee', '{JOUR}'::date, false)::text$q$, 'OK', null, null),
      ('f6', 'fait', 'FA : l''acompte de 10 % de DVB, en brouillon', 'chef',
        $q$select facturer_acompte_devis('{DR}', '{DVB}', '{"mode":"pourcentage","pourcentage":10}'::jsonb, null)::text$q$, 'OK', null, 'FA'),
      ('72', 'controle', 'l''acompte réenregistré avec une remise sur sa ligne : la comparaison de ses lignes la refuse', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FA}', (select to_jsonb(x) from factures_emises x where x.id = '{FA}'),
             (select jsonb_agg(jsonb_build_object('designation', l.designation, 'quantite', l.quantite, 'prix_unitaire_ht', l.prix_unitaire_ht,
                'taux_tva', l.taux_tva, 'unite', l.unite, 'reference', l.reference, 'article_id', l.article_id, 'nature', l.nature,
                'remise_centimes', 1, 'remise_motif', 'Remise') order by l.ordre) from facture_lignes l where l.facture_id = '{FA}'), false) f$q$,
        '22023', 'Les lignes et les montants d’une facture d’acompte se calculent du devis : ils ne se retouchent pas.%', null),
      ('M72', 'mutation', 'le contrôle 72 sans remise : l''acompte se réenregistre tel quel', 'chef',
        $q$select f.facture_id::text from enregistrer_facture('{DR}', '{FA}', (select to_jsonb(x) from factures_emises x where x.id = '{FA}'),
             (select jsonb_agg(jsonb_build_object('designation', l.designation, 'quantite', l.quantite, 'prix_unitaire_ht', l.prix_unitaire_ht,
                'taux_tva', l.taux_tva, 'unite', l.unite, 'reference', l.reference, 'article_id', l.article_id, 'nature', l.nature) order by l.ordre)
                from facture_lignes l where l.facture_id = '{FA}'), false) f ;; select (count(*) = 1)::text from facture_lignes where facture_id = '{RENDU}' and remise_centimes is null$q$,
        'OK', 'true', null),
      ('73', 'controle', 'par l''API, une remise sur la ligne de l''acompte : la garde de l''acompte la refuse d''abord', 'chef',
        $q$update facture_lignes set remise_centimes = 1, remise_motif = 'Remise' where facture_id = '{FA}' returning remise_centimes::text$q$,
        '42501', 'Les lignes d’une facture d’acompte se calculent du devis : elles ne se retouchent pas.', null),

      -- ══ 8. La restauration et la reprise ══════════
      ('f7', case when chef_super then 'fait' else 'saute' end, 'FAH : restaurée dans le dossier H sans série, une facture d''acompte en brouillon', 'chef',
        $q$insert into factures_emises (dossier_id, tiers_nom, statut, date_emission, montant_ht, montant_tva, montant_ttc, acompte)
            values ('{DH}', 'ESSAI RL1 RESTAUREE', 'brouillon', '{JOUR}', 10, 2, 12, true) returning id::text$q$, 'OK', null, 'FAH'),
      ('80', case when chef_super then 'controle' else 'saute' end, 'la restauration d''une ligne remisée de la facture d''acompte : refusée', 'chef',
        $q$insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, remise_centimes, remise_motif) values ('{FAH}', 0, 'Acompte', 1, 10, 20, 100, 'Remise') returning facture_id::text$q$,
        '23514', 'Ligne 1 : une facture d’acompte, une facture tirée d’un devis et leurs avoirs ne portent pas encore de remise par ligne.', null),
      ('M80', case when chef_super then 'mutation' else 'saute' end, 'le contrôle 80 sans remise : la ligne se restaure', 'chef',
        $q$insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva) values ('{FAH}', 0, 'Acompte', 1, 10, 20) returning (remise_centimes is null)::text$q$,
        'OK', 'true', null),
      ('f8', case when chef_super then 'fait' else 'saute' end, 'FH2 : restaurée dans le dossier H, une facture en brouillon', 'chef',
        $q$insert into factures_emises (dossier_id, tiers_nom, statut, date_emission, montant_ht, montant_tva, montant_ttc)
            values ('{DH}', 'ESSAI RL1 RESTAUREE', 'brouillon', '{JOUR}', 100, 20, 120) returning id::text$q$, 'OK', null, 'FH2'),
      ('81', case when chef_super then 'controle' else 'saute' end, 'la restauration d''une ligne qui reprend l''acompte FAH, remisée : refusée', 'chef',
        $q$insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, reprise_facture_id, remise_centimes, remise_motif) values ('{FH2}', 0, 'Reprise', 1, 10, 20, '{FAH}', 100, 'Remise') returning facture_id::text$q$,
        '23514', 'Ligne 1 : une ligne qui reprend un acompte ne porte pas de remise.', null),
      ('f9', 'fait', 'FI : une facture reprise de l''ancien logiciel dans le dossier V, sous l''annonce de l''import', 'proprietaire',
        $q$select set_config('jd.import_facture', '{FI}', true) ;; insert into factures_emises (id, dossier_id, tiers_nom, statut, numero, date_emission, montant_ht, montant_tva, montant_ttc,
              source_de_la_vente, nature_operation, option_debits, type_client)
            values ('{FI}', '{DV}', 'ESSAI RL1 REPRISE', 'importee', 'ANCIEN-0001', '2025-06-01', 100, 20, 120, true, 'services', false, 'non_assujetti') returning id::text$q$, 'OK', null, null),
      ('82', 'controle', 'une ligne remisée de la facture reprise, sous la même annonce : refusée', 'proprietaire',
        $q$select set_config('jd.import_facture', '{FI}', true) ;; insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, remise_centimes, remise_motif) values ('{FI}', 0, 'ESSAI RL1 REPRISE', 1, 100, 20, 1000, 'Remise') returning facture_id::text$q$,
        '23514', 'Ligne 1 : une facture reprise de l’ancien logiciel ne porte pas de remise par ligne : son montant hors taxes est déjà net.', null),
      ('M82', 'mutation', 'le contrôle 82 sans remise : la ligne s''écrit', 'proprietaire',
        $q$select set_config('jd.import_facture', '{FI}', true) ;; insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva) values ('{FI}', 0, 'ESSAI RL1 REPRISE', 1, 100, 20) returning (remise_centimes is null)::text$q$,
        'OK', 'true', null)
    ) as x(num, genre, controle, qui, ordre, code, attendu, cle)
    loop
      if s.genre = 'saute' then
        verdicts := verdicts || jsonb_build_object('controle', s.num || '. ' || s.controle, 'genre', 'attente',
          'observe', 'sans objet : le chef d''essai n''est pas super-administrateur, rien ne se restaure', 'ok', false);
        continue;
      end if;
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
      perform set_config('jd.import_facture', '', true);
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
          'observe', case when ok then coalesce(rendu, code_recu) else coalesce(code_recu || ' ' || message, 'rendu « ' || coalesce(rendu, '—') || ' »') end, 'ok', ok);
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
    ((select count(*) from devis_factures)), ((select count(*) from encaissements_factures))
  ) as x(n);
  -- L'écart seul, non les comptes de toute la base, qui diraient le volume d'un dossier réel.
  verdicts := verdicts || jsonb_build_object('controle', '999. l''essai s''est joué jusqu''au bout, et rien n''est resté en base', 'genre', 'controle',
    'observe', coalesce(erreur || ' — ', '') || 'écarts ' || (select string_agg((a.n::bigint - b.n::bigint)::text, '/' order by a.r)
      from unnest(string_to_array(apres, '/')) with ordinality as a(n, r) join unnest(string_to_array(avant, '/')) with ordinality as b(n, r) using (r)),
    'ok', erreur is null and apres = avant);
  perform set_config('essai.remises_des_lignes', verdicts::text, true);
end
$essai$;

select v.genre, v.controle, case when v.genre = 'attente' then '*** EN ATTENTE ***'
                                 when v.genre = 'mutation' then case when v.ok then 'mord' else '*** NE MORD PAS ***' end
                                 else case when v.ok then 'ok' else '*** EN FAUTE ***' end end as verdict, v.observe
from jsonb_to_recordset(current_setting('essai.remises_des_lignes')::jsonb) as v(controle text, genre text, ok boolean, observe text)
order by v.genre desc, v.controle collate "C";
