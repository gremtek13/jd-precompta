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
  migree := (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.garder_honoraires_factures()'::regprocedure)
              = '55c6c5f76b737f9d84d896043390b095';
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
end
$essai$;

select case when ok then 'OK  ' else 'FAUX' end || ' ' || lpad(rang::text, 2) || '. ' || controle
       || case when ok then '' else ' — attendu « ' || attendu || ' », observé « ' || observe || ' »' end as ligne
  from essai_hc order by rang, controle;
select count(*) filter (where not ok) || ' en faute / ' || count(*) || ' étapes' as bilan from essai_hc;
rollback;
