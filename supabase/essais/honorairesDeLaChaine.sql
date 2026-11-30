-- UN JOUR DE FORFAIT SE FACTURE UNE SEULE FOIS POUR TOUTE LA CHAÎNE DES VERSIONS D'UNE LETTRE (ligne 47, LM7R-Q1 (A) ; la
-- migration `un_jour_de_forfait_pour_toute_la_chaine`, supabase/schema/20261129140202_…, après LM7 et HR-Q1, en production
-- depuis le 29/11/2026, 268). Le récit : HISTORIQUE.md, « 29/11/2026 — LM7R-Q1 ET LM7R-Q2 ».
-- SUR UNE RÉPLIQUE SEULEMENT : il désigne le dossier du cabinet de la réplique, y crée des brouillons et en supprime un. À
-- rejouer, par psql (`-f`, pas `-1` : le fichier ouvre et ANNULE sa propre transaction), après toute migration qui touche
-- `garder_honoraires_factures`, `facturer_honoraires` ou les lettres de mission.
--
-- Ce qui se prouve ici : une lettre facture avril en MENSUEL ; son avenant, d'effet au 1er avril, facture en TRIMESTRIEL. Sous
-- la migration, le deuxième trimestre de l'avenant se refuse (ses jours d'avril sont facturés), mai de son forfait mensuel se
-- facture (aucun jour en commun), avril de ce forfait mensuel se refuse comme hier, le troisième trimestre se facture ; le
-- brouillon d'avril supprimé, le deuxième trimestre se facture. SANS LA MIGRATION, les mêmes étapes constatent le défaut (le
-- deuxième trimestre se facture, avril l'est deux fois) : chaque attendu dit lequel des deux états il juge.
--
-- Le jeu, inséré par le propriétaire : au cabinet de la réplique (aucun dossier désigné), K le dossier du cabinet (SIRET,
-- adresse, redevable de la TVA) et un client C ; une lettre L1 ACCEPTÉE sur papier pour C (d'effet au 01/01/2026, un forfait
-- mensuel de 150 €) ; puis, en cours d'essai, L1B, son avenant (d'effet au 01/04/2026 : un forfait trimestriel de 450 €, un
-- forfait mensuel de 150 €), écrit comme une restauration le réinsère. Le membre d'essai de la réplique est affecté à K. Une
-- garde de tête refuse de le jouer hors d'une réplique (ESSAI_HORS_REPLIQUE), avant toute écriture.
--
-- LA SECONDE PARTIE (étapes 11 à 49) : L'AVENANT DIT CE QUE CHACUN DE SES FORFAITS CONTINUE (LM7RR-Q1 (A), la migration
-- `continuation_des_forfaits`, supabase/preparees/20261130170000_…, PRÉPARÉE le 30/11/2026). Sans elle, une ligne dit qu'elle
-- attend (EN ATTENTE). Le jeu, pour un second client C2 : S1, d'effet au 01/01/2026 (une tenue trimestrielle, un bilan
-- annuel, une 2035 à la tâche), dont le deuxième et le troisième trimestres et le bilan de 2026 sont facturés à échoir ;
-- S1B, son avenant d'effet au 01/05/2026 — la tenue CONTINUE la tenue, la paie mensuelle est une mission NEUVE, le social
-- mensuel ne déclare rien (comme une ligne d'avant la migration) — dont la paie d'août est facturée à échoir ; S1C, l'avenant
-- de S1B d'effet au 01/08/2026 — la tenue et la paie continuent, le bilan revient en mission neuve (S1B ne l'avait pas
-- repris), un conseil mensuel est neuf ; S1D, une autre version de S1, acceptée puis résiliée (une seconde branche) ; S1E,
-- la version de S1C que le super-administrateur réinsère comme une restauration. Ce qui se prouve : la paie neuve de mai se
-- facture (LE DÉFAUT CORRIGÉ) ; la tenue continuée reste refusée, d'une version et de deux ; une ligne sans déclaration
-- bloque comme hier ; une mission neuve d'une troisième version reste comparée à une mission que la deuxième n'a pas
-- reprise, puis libre quand sa facture part ; deux branches se comparent comme hier ; la relation, paire par paire ; la
-- garde de la lettre, la forme de la clé et le gel de la déclaration ; la fonction du brouillon ; la restauration ; les droits.
begin;
create temp table essai_hc (rang int, controle text, attendu text, observe text, ok boolean) on commit drop;

create function pg_temp.essayer(qui text, requete text) returns text language plpgsql as $f$
declare
  v text;
begin
  begin
    if qui = 'anon' then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      execute 'set local role anon';
    elsif qui is not null then
      perform set_config('request.jwt.claims', json_build_object('sub', qui, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
    end if;
    execute requete into v;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return 'OK:' || coalesce(v, '∅');
  exception when others then
    return sqlstate || ':' || sqlerrm;
  end;
end
$f$;

create function pg_temp.noter(p_rang int, p_controle text, p_attendu text, p_observe text) returns void
language sql as $f$ insert into essai_hc values (p_rang, p_controle, p_attendu, p_observe, p_observe like p_attendu || '%') $f$;

create function pg_temp.facturer(k uuid, l uuid, ligne int, debut text, fin text) returns text language sql as $f$
  select format('select facturer_honoraires(%L, %L::jsonb, 20, null)::text', k,
    jsonb_build_array(jsonb_build_object('lettre_id', l, 'ligne', ligne, 'periode_debut', debut, 'periode_fin', fin))) $f$;

create function pg_temp.id(r text) returns uuid language sql as $f$
  select case when r ~ '^OK:[0-9a-f-]{36}$' then substr(r, 4)::uuid end $f$;

-- L'insertion d'une lettre ACCEPTÉE sur papier dans K (la seconde partie), comme une restauration la réinsère : le texte de
-- la requête, que `essayer` joue sous le profil voulu. Proposée trente jours avant son effet, acceptée vingt-cinq jours
-- avant ; résiliée à `p_fin_au` quand il est donné.
create function pg_temp.lettre(p_id uuid, p_client uuid, p_remplace uuid, p_honoraires jsonb, p_effet date, p_fin date,
                               p_marque text, p_fin_au date) returns text language sql as $f$
  select format($q$insert into lettres_de_mission (id, dossier_id, dossier_client_id, remplace_id, missions, honoraires,
      date_effet, premier_exercice, fin_initiale, reconduction_tacite, signataire_nom, identite_client, identite_cabinet, clauses,
      empreinte, proposee_le, proposee_par, acceptee_le, acceptee_par, mode_acceptation, empreinte_acceptee, document_signe_id,
      empreinte_papier, signee_le, retiree_le, retiree_par, fin_au, auteur)
    values (%L, '1ba00000-0000-4000-8000-0000000000a1', %L, %L, '{tenue_comptable}', %L::jsonb, %L::date, 2026, %L::date, true,
      'Signataire', '{}', '{}', '{sous_traitance}', repeat(%L, 64), %L::date - 30, 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162',
      %L::date - 25, 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'papier', repeat(%L, 64), '1ba00000-0000-4000-8000-0000000000d1',
      repeat('cd', 32), %L::date - 26, %s, %s, %s, 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162')
    returning id::text$q$,
    p_id, p_client, p_remplace, p_honoraires, p_effet, p_fin, p_marque, p_effet, p_effet, p_marque, p_effet,
    case when p_fin_au is null then 'null' else 'now()' end,
    case when p_fin_au is null then 'null' else quote_literal('bd6bd047-0ef0-4c9d-a319-1b642aaf2162') end,
    coalesce(quote_literal(p_fin_au), 'null')) $f$;

do $essai$
declare
  cabinet constant uuid := 'cab10000-0000-4000-8000-000000000001';
  k constant uuid := '1ba00000-0000-4000-8000-0000000000a1';
  c constant uuid := '1ba00000-0000-4000-8000-0000000000c1';
  dk constant uuid := '1ba00000-0000-4000-8000-0000000000d1';
  l1 constant uuid := '1ba00000-0000-4000-8000-0000000000e1';
  l1b constant uuid := '1ba00000-0000-4000-8000-0000000000e2';
  super constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  hash_dk constant text := repeat('cd', 32);
  -- La seconde partie (LM7RR-Q1).
  c2 constant uuid := '1ba00000-0000-4000-8000-0000000000c2';
  s1 constant uuid := '1ba00000-0000-4000-8000-0000000000e3';
  s1b constant uuid := '1ba00000-0000-4000-8000-0000000000e4';
  s1c constant uuid := '1ba00000-0000-4000-8000-0000000000e5';
  s1d constant uuid := '1ba00000-0000-4000-8000-0000000000e6';
  s1e constant uuid := '1ba00000-0000-4000-8000-0000000000e7';
  tenue constant jsonb := '{"forme": "forfait", "libelle": "Tenue trimestrielle", "montant_ht": 450, "periodicite": "trimestre"}';
  bilan constant jsonb := '{"forme": "forfait", "libelle": "Bilan annuel", "montant_ht": 1200, "periodicite": "annee"}';
  paie constant jsonb := '{"forme": "forfait", "libelle": "Paie mensuelle", "montant_ht": 80, "periodicite": "mois"}';
  social constant jsonb := '{"forme": "forfait", "libelle": "Social mensuel", "montant_ht": 60, "periodicite": "mois"}';
  conseil constant jsonb := '{"forme": "forfait", "libelle": "Conseil mensuel", "montant_ht": 100, "periodicite": "mois"}';
  tache_2035 constant jsonb := '{"forme": "tache", "libelle": "Déclaration 2035", "montant_ht": 500, "livrable": "declaration_2035"}';
  continuee boolean;
  fb uuid;
  fs uuid;
  b uuid;
  v_paires text;
  migree boolean;
  f1 uuid;
  r text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai désigne le dossier du cabinet, y crée des brouillons et en supprime un ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
  if to_regclass('public.honoraires_factures') is null then
    insert into essai_hc values (0, 'HC. EN ATTENTE de la migration honoraires_factures', 'la migration', 'absente', true);
    return;
  end if;
  -- 268 seule (55c6c5f7…), ou 268 reprise par `continuation_des_forfaits` (346c5b3d…), qui la garde pour ce qui ne déclare rien.
  migree := (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.garder_honoraires_factures()'::regprocedure)
              in ('55c6c5f76b737f9d84d896043390b095', '346c5b3d7990e9f14a1f601587745046');
  continuee := to_regprocedure('public.forfaits_relies(uuid, integer, uuid, integer)') is not null;
  insert into essai_hc values (0, case when migree then 'HC. la migration un_jour_de_forfait_pour_toute_la_chaine est en base : les attendus d''après'
    else 'HC. SANS la migration un_jour_de_forfait_pour_toute_la_chaine : les attendus constatent le défaut' end, '', '', true);
  if (select dossier_du_cabinet from cabinets where id = cabinet) is not null then
    insert into essai_hc values (1, 'le cabinet de la réplique ne désigne aucun dossier', 'aucun', 'un dossier désigné', false);
    return;
  end if;

  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, siret, adresse, statut_tva) values
    (k, 'ESSAI HC CABINET', cabinet, 'tresorerie', '455000', '12345678200010', 'ESSAI HC ADRESSE DU CABINET', 'redevable'),
    (c, 'ESSAI HC CLIENT', cabinet, 'tresorerie', '455000', '98765432100017', 'ESSAI HC ADRESSE DU CLIENT', null);
  insert into documents_divers (id, dossier_id, storage_path, nom_fichier, categorie, storage_hash) values
    (dk, k, k || '/divers/signee.pdf', 'signee.pdf', 'autre', hash_dk);
  r := pg_temp.essayer(super, format($q$select designer_dossier_du_cabinet(%L, %L)$q$, cabinet, k));
  perform pg_temp.noter(1, 'le chef désigne le dossier du cabinet (LM1)', 'OK:' || k, r);
  insert into lettres_de_mission (id, dossier_id, dossier_client_id, missions, honoraires, date_effet, premier_exercice,
      fin_initiale, reconduction_tacite, signataire_nom, identite_client, identite_cabinet, clauses, empreinte, proposee_le,
      proposee_par, acceptee_le, acceptee_par, mode_acceptation, empreinte_acceptee, document_signe_id, empreinte_papier,
      signee_le, auteur)
  values (l1, k, c, '{tenue_comptable}', '[{"forme": "forfait", "libelle": "Tenue mensuelle", "montant_ht": 150, "periodicite": "mois"}]',
          '2026-01-01', 2026, '2026-12-31', true, 'Signataire', '{}', '{}', '{sous_traitance}', repeat('7', 64), '2025-12-01',
          super::uuid, '2025-12-05', super::uuid, 'papier', repeat('7', 64), dk, hash_dk, '2025-12-04', super::uuid);
  insert into dossier_assignations (dossier_id, user_id) values (k, membre::uuid);

  -- Avril, facturé en mensuel sous la lettre d'avant (à échoir, ou avant l'avenant).
  r := pg_temp.essayer(membre, pg_temp.facturer(k, l1, 1, '2026-04-01', '2026-04-30'));
  f1 := pg_temp.id(r);
  perform pg_temp.noter(2, 'avril se facture en mensuel sous la lettre d''avant', 'OK:', r);

  -- L'avenant, d'effet au 1er avril : un forfait trimestriel, puis un mensuel.
  insert into lettres_de_mission (id, dossier_id, dossier_client_id, remplace_id, missions, honoraires, date_effet, premier_exercice,
      fin_initiale, reconduction_tacite, signataire_nom, identite_client, identite_cabinet, clauses, empreinte, proposee_le,
      proposee_par, acceptee_le, acceptee_par, mode_acceptation, empreinte_acceptee, document_signe_id, empreinte_papier,
      signee_le, auteur)
  values (l1b, k, c, l1, '{tenue_comptable}', '[{"forme": "forfait", "libelle": "Tenue trimestrielle (avenant)", "montant_ht": 450, "periodicite": "trimestre"},
            {"forme": "forfait", "libelle": "Social mensuel (avenant)", "montant_ht": 150, "periodicite": "mois"}]',
          '2026-04-01', 2026, '2027-03-31', true, 'Signataire', '{}', '{}', '{sous_traitance}', repeat('8', 64), '2026-05-01',
          super::uuid, '2026-05-10', super::uuid, 'papier', repeat('8', 64), dk, hash_dk, '2026-05-09', super::uuid);

  r := pg_temp.essayer(membre, pg_temp.facturer(k, l1b, 1, '2026-04-01', '2026-06-30'));
  perform pg_temp.noter(3, case when migree then 'le trimestre de l''avenant qui couvre avril, facturé en mensuel, se refuse (LM7R-Q1 (A))'
    else 'LE DÉFAUT : le trimestre de l''avenant se facture, et avril l''est deux fois' end,
    case when migree then '23514:Cette période est déjà facturée' else 'OK:' end, r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, l1b, 2, '2026-04-01', '2026-04-30'));
  perform pg_temp.noter(4, 'avril du forfait mensuel de l''avenant se refuse, dans les deux états (même périodicité)',
    '23514:Cette période est déjà facturée', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, l1b, 2, '2026-05-01', '2026-05-31'));
  perform pg_temp.noter(5, 'mai du forfait mensuel de l''avenant se facture : aucun jour en commun', 'OK:', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, l1b, 1, '2026-07-01', '2026-09-30'));
  perform pg_temp.noter(6, 'le troisième trimestre de l''avenant se facture : aucun jour en commun', 'OK:', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, l1, 1, '2026-03-01', '2026-03-31'));
  perform pg_temp.noter(7, 'mars se facture encore sous la lettre d''avant (deux versions, des jours distincts)', 'OK:', r);

  -- Le brouillon d'avril supprimé rend ses jours : le deuxième trimestre de l'avenant se facture.
  r := pg_temp.essayer(membre, format($q$select supprimer_brouillon_facture(%L, %L)::text$q$, k, f1));
  perform pg_temp.noter(8, 'le brouillon d''avril se supprime', 'OK:' || f1, r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, l1b, 1, '2026-04-01', '2026-06-30'));
  perform pg_temp.noter(9, case when migree then 'avril rendu, le deuxième trimestre de l''avenant se facture'
    else 'sans la migration, le deuxième trimestre est déjà facturé par l''avenant lui-même (étape 3)' end,
    case when migree then 'OK:' else '23514:Cette période est déjà facturée' end, r);
  perform pg_temp.noter(10, 'la garde ne s''exécute par aucun rôle de session', 'false false',
    has_function_privilege('anon', 'public.garder_honoraires_factures()', 'execute')::text || ' '
    || has_function_privilege('authenticated', 'public.garder_honoraires_factures()', 'execute')::text);

  -- ══ LA SECONDE PARTIE : L'AVENANT DIT CE QUE CHACUN DE SES FORFAITS CONTINUE (LM7RR-Q1 (A)) ══════════
  if not continuee then
    insert into essai_hc values (11, 'HC2. EN ATTENTE de la migration continuation_des_forfaits', 'la migration', 'absente', true);
    return;
  end if;
  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, siret, adresse, statut_tva) values
    (c2, 'ESSAI HC CLIENT DEUX', cabinet, 'tresorerie', '455000', '98765432100025', 'ESSAI HC ADRESSE DU CLIENT DEUX', null);
  r := pg_temp.essayer(null, pg_temp.lettre(s1, c2, null, jsonb_build_array(tenue, bilan, tache_2035), '2026-01-01', '2026-12-31', '1', null));
  perform pg_temp.noter(11, 'S1 s''insère : une tenue trimestrielle, un bilan annuel, une 2035 à la tâche', 'OK:' || s1, r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1, 1, '2026-04-01', '2026-06-30'));
  perform pg_temp.noter(12, 'S1 : le deuxième trimestre de la tenue se facture à échoir', 'OK:', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1, 1, '2026-07-01', '2026-09-30'));
  perform pg_temp.noter(13, 'S1 : le troisième trimestre de la tenue se facture à échoir', 'OK:', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1, 2, '2026-01-01', '2026-12-31'));
  fb := pg_temp.id(r);
  perform pg_temp.noter(14, 'S1 : le bilan de 2026 se facture à échoir', 'OK:', r);

  -- S1B, d'effet au 1er mai : la tenue CONTINUE la tenue (1), la paie est NEUVE, le social ne déclare rien.
  r := pg_temp.essayer(null, pg_temp.lettre(s1b, c2, s1, jsonb_build_array(tenue || '{"continue": 1}', paie || '{"continue": null}', social),
                                            '2026-05-01', '2027-04-30', '2', null));
  perform pg_temp.noter(15, 'S1B s''insère : la tenue continue la tenue, la paie est neuve, le social ne déclare rien', 'OK:' || s1b, r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1b, 2, '2026-05-01', '2026-05-31'));
  perform pg_temp.noter(16, 'LE DÉFAUT CORRIGÉ : la paie de mai, mission neuve de l''avenant, se facture, la tenue et le bilan de S1 couvrant mai', 'OK:', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1b, 1, '2026-05-01', '2026-06-30'));
  perform pg_temp.noter(17, 'la tenue de mai et juin de S1B, continuée, se refuse : le deuxième trimestre de S1 la couvre',
    '23514:Cette période est déjà facturée', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1b, 3, '2026-05-01', '2026-05-31'));
  perform pg_temp.noter(18, 'le social de mai, qui ne déclare rien, se refuse comme depuis 268', '23514:Cette période est déjà facturée', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1b, 1, '2026-07-01', '2026-09-30'));
  perform pg_temp.noter(19, 'le troisième trimestre de la tenue de S1B se refuse : celui de S1 le couvre', '23514:Cette période est déjà facturée', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1b, 2, '2026-08-01', '2026-08-31'));
  perform pg_temp.noter(20, 'S1B : la paie d''août se facture à échoir', 'OK:', r);

  -- S1C, d'effet au 1er août : la tenue continue celle de S1B (1), la paie sa paie (2), le bilan revient en mission NEUVE (S1B
  -- ne l'avait pas repris), un conseil est NEUF.
  r := pg_temp.essayer(null, pg_temp.lettre(s1c, c2, s1b, jsonb_build_array(tenue || '{"continue": 1}', paie || '{"continue": 2}',
                                            bilan || '{"continue": null}', conseil || '{"continue": null}'), '2026-08-01', '2027-07-31', '3', null));
  perform pg_temp.noter(21, 'S1C s''insère : la tenue et la paie continuent, le bilan revient en mission neuve, le conseil est neuf', 'OK:' || s1c, r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1c, 1, '2026-08-01', '2026-09-30'));
  perform pg_temp.noter(22, 'la tenue d''août et de septembre de S1C se refuse : continuée deux fois, jusqu''au troisième trimestre de S1',
    '23514:Cette période est déjà facturée', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1c, 2, '2026-08-01', '2026-08-31'));
  perform pg_temp.noter(23, 'la paie d''août de S1C se refuse : celle de S1B la couvre', '23514:Cette période est déjà facturée', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1c, 2, '2026-09-01', '2026-09-30'));
  fs := pg_temp.id(r);
  perform pg_temp.noter(24, 'la paie de septembre de S1C se facture : ni la tenue ni le bilan de S1 ne sont sa mission', 'OK:', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1c, 3, '2026-08-01', '2026-12-31'));
  perform pg_temp.noter(25, 'le bilan repris en mission neuve se refuse : S1B ne l''avait pas continué, et celui de S1 couvre 2026',
    '23514:Cette période est déjà facturée', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1c, 4, '2026-08-01', '2026-08-31'));
  perform pg_temp.noter(26, 'le conseil neuf d''août se refuse aussi : rien ne prouve qu''il n''est pas le bilan que S1B n''a pas repris',
    '23514:Cette période est déjà facturée', r);
  r := pg_temp.essayer(membre, format($q$select supprimer_brouillon_facture(%L, %L)::text$q$, k, fb));
  perform pg_temp.noter(27, 'le brouillon du bilan de S1 se supprime', 'OK:' || fb, r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1c, 4, '2026-08-01', '2026-08-31'));
  perform pg_temp.noter(28, 'le conseil d''août se facture : S1B continue la tenue de S1, qui n''est donc pas lui', 'OK:', r);
  r := pg_temp.essayer(membre, pg_temp.facturer(k, s1c, 3, '2026-08-01', '2026-12-31'));
  perform pg_temp.noter(29, 'le bilan d''août à décembre se facture : celui de S1 est parti', 'OK:', r);

  -- La relation, paire par paire (la même que src/lib/honorairesAFacturer.test.ts tient en mémoire).
  v_paires := concat_ws(' ',
    forfaits_relies(s1c, 1, s1, 1)::text, forfaits_relies(s1, 1, s1c, 1)::text, forfaits_relies(s1c, 1, s1, 2)::text, forfaits_relies(s1c, 2, s1, 1)::text,
    forfaits_relies(s1c, 2, s1, 2)::text, forfaits_relies(s1c, 3, s1, 2)::text, forfaits_relies(s1c, 4, s1, 1)::text, forfaits_relies(s1c, 4, s1, 2)::text,
    forfaits_relies(s1c, 4, s1b, 3)::text, forfaits_relies(s1c, 2, s1b, 2)::text, forfaits_relies(s1c, 2, s1b, 3)::text, forfaits_relies(s1b, 3, s1, 1)::text,
    forfaits_relies(s1b, 2, s1, 2)::text);
  perform pg_temp.noter(30, 'la relation, paire par paire : S1C.1-S1.1, son inverse, S1C.1-S1.2, S1C.2-S1.1, S1C.2-S1.2, S1C.3-S1.2, '
    || 'S1C.4-S1.1, S1C.4-S1.2, S1C.4-S1B.3, S1C.2-S1B.2, S1C.2-S1B.3, S1B.3-S1.1, S1B.2-S1.2',
    'true true false false false true false true false true false true false', v_paires);
  r := pg_temp.essayer(null, pg_temp.lettre(s1d, c2, s1, jsonb_build_array(tenue || '{"continue": 1}'), '2026-05-01', '2027-04-30', '4', '2026-06-30'));
  perform pg_temp.noter(31, 'S1D, une autre version de S1, acceptée puis résiliée, s''insère : une seconde branche', 'OK:' || s1d, r);
  perform pg_temp.noter(32, 'deux branches se comparent comme hier ; une branche et la version qu''elle remplace, selon ses déclarations ; deux chaînes, comme hier',
    'true false true', concat_ws(' ', forfaits_relies(s1d, 1, s1b, 2)::text, forfaits_relies(s1d, 1, s1, 2)::text, forfaits_relies(s1, 1, l1, 1)::text));

  -- La garde de la lettre, la forme de la clé, le gel de la déclaration. Chaque lettre éprouvée est résiliée : refusée ou
  -- admise, elle ne prend la place d'aucune suite vivante.
  r := pg_temp.essayer(null, pg_temp.lettre(gen_random_uuid(), c2, null, jsonb_build_array(tenue || '{"continue": null}'), '2027-01-01', '2027-12-31', '9', '2027-01-31'));
  perform pg_temp.noter(33, 'une lettre qui ne remplace aucune version ne déclare rien, pas même une mission neuve',
    '23514:Seul le forfait d''une nouvelle version dit ce qu''il continue', r);
  r := pg_temp.essayer(null, pg_temp.lettre(gen_random_uuid(), c2, s1c, jsonb_build_array(paie || '{"continue": 5}'), '2027-01-01', '2027-12-31', '9', '2027-01-31'));
  perform pg_temp.noter(34, 'un forfait ne continue pas une ligne que la version remplacée n''a pas',
    '23514:Un forfait continue un forfait de la lettre que sa version remplace', r);
  r := pg_temp.essayer(null, pg_temp.lettre(gen_random_uuid(), c2, s1, jsonb_build_array(paie || '{"continue": 3}'), '2027-01-01', '2027-12-31', '9', '2027-01-31'));
  perform pg_temp.noter(35, 'ni la tâche de la version remplacée (la 2035 de S1)', '23514:Un forfait continue un forfait de la lettre que sa version remplace', r);
  r := pg_temp.essayer(null, pg_temp.lettre(gen_random_uuid(), c2, s1, jsonb_build_array(tache_2035 || '{"continue": 1}'), '2027-01-01', '2027-12-31', '9', '2027-01-31'));
  perform pg_temp.noter(36, 'la clé ne se pose que sur un forfait (la forme, contrainte de la table)', '23514:%lettres_de_mission_honoraires', r);
  r := pg_temp.essayer(null, pg_temp.lettre(gen_random_uuid(), c2, s1, jsonb_build_array(paie || '{"continue": "1"}'), '2027-01-01', '2027-12-31', '9', '2027-01-31'));
  perform pg_temp.noter(37, 'un rang écrit en texte ne se lit pas', '23514:%lettres_de_mission_honoraires', r);
  r := pg_temp.essayer(null, pg_temp.lettre(gen_random_uuid(), c2, s1, jsonb_build_array(paie || '{"continue": 1.5}'), '2027-01-01', '2027-12-31', '9', '2027-01-31'));
  perform pg_temp.noter(38, 'ni un rang qui n''est pas entier', '23514:%lettres_de_mission_honoraires', r);

  -- La restauration du super-administrateur : une version qui déclare, puis deux liens jugés par la relation sous sa session.
  r := pg_temp.essayer(super, pg_temp.lettre(s1e, c2, s1c, jsonb_build_array(paie || '{"continue": 2}', social || '{"continue": null}'),
                                             '2026-10-01', '2027-09-30', '5', null));
  perform pg_temp.noter(40, 'la restauration réinsère une version qui déclare ses continuations', 'OK:' || s1e, r);
  r := pg_temp.essayer(super, format($q$insert into honoraires_factures (dossier_id, facture_id, lettre_id, ligne, periode_debut, periode_fin, auteur)
    values (%L, %L, %L, 1, '2026-09-01', '2026-09-30', %L) returning id::text$q$, k, fs, s1e, super));
  perform pg_temp.noter(41, 'la restauration d''un lien juge la relation sous sa session : la paie de septembre de S1E, continuée, se refuse',
    '23514:Cette période est déjà facturée', r);
  r := pg_temp.essayer(super, format($q$insert into honoraires_factures (dossier_id, facture_id, lettre_id, ligne, periode_debut, periode_fin, auteur)
    values (%L, %L, %L, 2, '2026-10-01', '2026-10-31', %L) returning id::text$q$, k, fs, s1e, super));
  perform pg_temp.noter(42, 'et le social neuf d''octobre se lie, le bilan de S1C couvrant octobre', 'OK:', r);
  -- S1E est la version courante (aucune suite encore) : sa déclaration ne change plus, la garde de LM4 le dit d'abord.
  r := pg_temp.essayer(null, format($q$update lettres_de_mission set honoraires = %L::jsonb where id = %L returning id::text$q$,
    jsonb_build_array(paie || '{"continue": 1}', social || '{"continue": null}'), s1e));
  perform pg_temp.noter(39, 'une version proposée ne change plus sa déclaration : la garde de LM4, jugée d''abord, la refuse',
    '23514:Une lettre de mission proposée ne se modifie plus', r);

  -- La fonction du brouillon : un avenant de S1E qui déclare, puis réécrit avec une ligne absente, puis mal formée.
  r := pg_temp.essayer(membre, format($q$select (enregistrer_brouillon_de_lettre(%L, null, %L::jsonb, null)).id::text$q$, k,
    jsonb_build_object('dossier_client_id', c2, 'remplace_id', s1e, 'missions', jsonb_build_array('tenue_comptable'),
                       'honoraires', jsonb_build_array(paie || '{"continue": 1}', conseil || '{"continue": null}'))));
  b := pg_temp.id(r);
  perform pg_temp.noter(43, 'la fonction du brouillon écrit un avenant qui déclare ses continuations', 'OK:', r);
  r := pg_temp.essayer(membre, format($q$select (enregistrer_brouillon_de_lettre(%L, %L, %L::jsonb, (select modifiee_le from lettres_de_mission where id = %L))).id::text$q$,
    k, b, jsonb_build_object('dossier_client_id', c2, 'missions', jsonb_build_array('tenue_comptable'),
                             'honoraires', jsonb_build_array(paie || '{"continue": 7}')), b));
  perform pg_temp.noter(44, 'réécrit, son forfait ne continue pas une ligne absente de S1E', '23514:Un forfait continue un forfait de la lettre que sa version remplace', r);
  r := pg_temp.essayer(membre, format($q$select (enregistrer_brouillon_de_lettre(%L, %L, %L::jsonb, (select modifiee_le from lettres_de_mission where id = %L))).id::text$q$,
    k, b, jsonb_build_object('dossier_client_id', c2, 'missions', jsonb_build_array('tenue_comptable'),
                             'honoraires', jsonb_build_array(paie || '{"continue": "deux"}')), b));
  perform pg_temp.noter(45, 'une valeur mal formée se refuse aux mots de la fonction', '22023:Les honoraires sont illisibles', r);

  -- Les droits : la comparaison aux droits de l'appelant, la garde de la lettre à aucun rôle de session.
  perform pg_temp.noter(46, 'la comparaison : authenticated, ni l''anonyme ni security definer ; la garde de la lettre : aucun rôle de session',
    'true false false false false',
    concat_ws(' ', has_function_privilege('authenticated', 'public.forfaits_relies(uuid, integer, uuid, integer)', 'execute')::text,
                   has_function_privilege('anon', 'public.forfaits_relies(uuid, integer, uuid, integer)', 'execute')::text,
                   (select p.prosecdef from pg_proc p where p.oid = 'public.forfaits_relies(uuid, integer, uuid, integer)'::regprocedure)::text,
                   has_function_privilege('anon', 'public.garder_continuation_des_forfaits()', 'execute')::text,
                   has_function_privilege('authenticated', 'public.garder_continuation_des_forfaits()', 'execute')::text));
  r := pg_temp.essayer('anon', format($q$select forfaits_relies(%L, 2, %L, 1)::text$q$, s1c, s1));
  perform pg_temp.noter(47, 'l''anonyme n''exécute pas la comparaison', '42501', r);
  r := pg_temp.essayer(gen_random_uuid()::text, format($q$select forfaits_relies(%L, 2, %L, 1)::text$q$, s1c, s1));
  perform pg_temp.noter(48, 'un compte rattaché à rien ne voit aucune des deux versions : la réponse du côté qui refuse, rien d''appris', 'OK:true', r);
  r := pg_temp.essayer(membre, format($q$select forfaits_relies(%L, 2, %L, 1)::text$q$, s1c, s1));
  perform pg_temp.noter(49, 'le membre qui suit le dossier du cabinet lit la réponse de la garde', 'OK:false', r);
end
$essai$;

select case when ok then 'OK  ' else 'FAUX' end || ' ' || lpad(rang::text, 2) || '. ' || controle
       || case when ok then '' else ' — attendu « ' || attendu || ' », observé « ' || observe || ' »' end as ligne
  from essai_hc order by rang, controle;
select count(*) filter (where not ok) || ' en faute / ' || count(*) || ' étapes' as bilan from essai_hc;
rollback;
