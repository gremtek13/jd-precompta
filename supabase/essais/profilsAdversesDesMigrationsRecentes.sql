-- LES MIGRATIONS 315 À 326 DEVANT CINQ PROFILS ADVERSES — SUR UNE RÉPLIQUE SEULEMENT, par psql (`-f`, pas `-1` : le
-- fichier ouvre et ANNULE sa propre transaction ; il sème un cabinet et son chef). À rejouer après toute migration qui
-- remplace une fonction, un droit ou une policy des tables de ces douze migrations. Le récit : HISTORIQUE.md, « 18/12/2026
-- — LA RELECTURE ADVERSE DES MIGRATIONS 315 À 326 ».
--
-- La question : ce que les migrations 315 (`acces_client_hors_de_l_equipe`) à 326 (`convention_du_solde_et_couverture_relue`)
-- créent ou changent refuse-t-il qui n'y a pas droit, sans rien lui apprendre du dossier visé ? Leurs essais ne jouent que le
-- chef du cabinet de test (aussi super-administrateur), le client d'essai et, parfois, `anon` ou un compte inconnu ;
-- `fonctionsDuDossierParDAutres.sql` ne prend que les fonctions `security definer` ouvertes à `authenticated`. Ici, cinq
-- profils :
--   anon            sans session ;
--   rattache_a_rien un compte connecté rattaché à rien ;
--   membre          le membre d'équipe d'essai, affecté à `test` seul ;
--   chef_ailleurs   le chef d'un AUTRE cabinet, semé ici ;
--   client          le client d'essai, case « Dossier » seule (ni « Ventes » ni « Caisse ») sur le dossier du client ;
-- chacun sur trois dossiers : le dossier du client (du cabinet de `test`, que le membre ne suit pas), `test`, et un dossier
-- qu'aucune ligne ne porte, le TÉMOIN. Vingt-cinq appels par dossier — les sept fonctions de l'API que ces migrations
-- remplacent, `valider_exercice` (le chemin de la 319), les cinq fonctions du service seul (321 à 323), et douze écritures
-- ou lectures directes des tables qu'elles touchent —, et quatre sans dossier (la 316, l'équipe de la 315 et de la 324, le
-- compteur de la 322) ; chacun dans une sous-transaction annulée. Les tables que ces migrations touchent et que les deux
-- dossiers ne garnissent pas (les contrôles du relevé, les e-mails, les paramètres de facturation) y reçoivent une ligne,
-- sans quoi une mise à jour refusée rendrait « OK 0 » de toute façon. Verdicts :
--   refusé    le rendu sur le dossier visé est un refus — `ERR 42501 …` pour une fonction, `ERR 42501 …` ou `OK 0` (aucune
--             ligne vue ni écrite) pour une table — ET il est celui du témoin, au code ET au message près, l'identifiant
--             passé remplacé ;
--   ouvert    le dossier du profil (`test` pour le membre, le dossier du client pour le client), sur un appel que ses
--             droits ouvrent : non jugé ici, les essais de chaque migration le jugent. Deux TÉMOINS D'OUVERTURE y vérifient
--             que la session est bien la sienne (le membre n'est pas refusé sur `test`, le client lit la couverture de son
--             relevé) ;
--   EN FAUTE  tout le reste.
-- Le catalogue : les dix-neuf fonctions de ces migrations posent `search_path`, `anon` n'en exécute aucune, `authenticated`
-- les sept de l'API seules, toutes `security definer` ; les deux compteurs (321, 322) sont sous RLS, sans aucun droit de l'API.
-- LA COURSE de la 315 et de la 324 (un accès écrit pendant qu'un compte entre dans une équipe) demande deux sessions, donc
-- dblink, que la base n'a pas : elle reste hors de l'essai (jouée sur une copie, dans les deux ordres, au récit). L'essai en
-- vérifie le ressort dans sa seule session, AVANT de semer : l'entrée du client d'essai dans une équipe prend, par le
-- déclencheur de la 324, le verrou SHARE ROW EXCLUSIVE sur `memberships` — qui exclut le ROW EXCLUSIVE de toute insertion
-- d'un accès (https://www.postgresql.org/docs/17/explicit-locking.html, les modes en conflit) —, retire ses accès, et la
-- garde de la 315 refuse ensuite l'accès réécrit (23514).
-- Six mutations, qui doivent mordre, chacune dans une sous-transaction annulée, le corps relu au catalogue : M1
-- `enregistrer_article` dit d'abord qu'un dossier n'existe pas (même code, autre message) ; M2 `reserver_des_pages` devient
-- `security definer` et exécutable par `authenticated` ; M3 le verrou retiré du déclencheur de la 324 ; M4
-- `enregistrer_parametres_facturation` accepte la case « Dossier » (l'adresse de réponse de la 323 posée sans « Ventes ») ;
-- M5 `authenticated` met à jour `cabinet_admins.user_id` ; M6 `couverture_du_releve` perd son `search_path`.
-- Le bilan : `PROFILS ADVERSES DES MIGRATIONS 315 À 326 : n appels · r refusés · o ouverts · f en faute · …` ; « 0 en
-- faute », les trois témoins justes, le catalogue sans faute, les six mutations et le plancher de 395 appels sont exigés.
-- Rejoué le 18/12/2026 sur une copie de la réplique à 326 : 395 appels · 381 refusés · 14 ouverts · 0 en faute · 3 témoins
-- justes sur 3 · catalogue : 0 en faute sur 21 · 6 mutations sur 6 mordent.
\set ON_ERROR_STOP on
set client_min_messages = warning;
begin;
do $garde$ begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai sème un cabinet et un compte ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
end $garde$;

create temp table pamr_profil (rang int, qui text primary key, role text, sub uuid, propre uuid) on commit drop;
create temp table pamr_appel_def (rang int, nom text primary key, sans_dossier boolean, gabarit text, refus text, ouvert_a text[]) on commit drop;
create temp table pamr_resultat (appel text, qui text, dossier text, vise text, temoin text, verdict text) on commit drop;
create temp table pamr_temoin (temoin text, attendu text, observe text, juste boolean) on commit drop;
create temp table pamr_mutation (mutation text, attendu text, observe text, mord boolean) on commit drop;

-- Le jeu de départ : le dossier du client dans le cabinet de `test` ; le membre, comptable de ce cabinet, affecté à `test` et
-- pas au dossier du client ; le client, case « Dossier » sans « Ventes » ni « Caisse », hors de `test` et de toute équipe ; ni
-- l'un ni l'autre super-administrateur (tout leur serait ouvert).
do $depart$
declare
  v_test constant uuid := '001c7ed7-c23b-4590-901e-693489f8af24';
  v_dossier_client constant uuid := 'ac538d93-7da3-4403-bca6-2d7836810a6f';
  v_membre constant uuid := '3e3b0000-0000-4000-8000-000000000001';
  v_client constant uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
begin
  if (select cabinet_id from dossiers where id = v_dossier_client) is distinct from (select cabinet_id from dossiers where id = v_test)
     or not exists (select 1 from cabinet_admins c join dossiers d on d.cabinet_id = c.cabinet_id
                     where c.user_id = v_membre and c.role <> 'comptable_en_chef' and d.id = v_test)
     or not exists (select 1 from dossier_assignations where user_id = v_membre and dossier_id = v_test)
     or exists (select 1 from dossier_assignations where user_id = v_membre and dossier_id = v_dossier_client)
     or not exists (select 1 from memberships m where m.user_id = v_client and m.dossier_id = v_dossier_client and m.droit_dossier
                      and not coalesce(m.droit_ventes, false) and not coalesce(m.droit_caisse, false))
     or exists (select 1 from memberships where user_id = v_client and dossier_id = v_test)
     or exists (select 1 from cabinet_admins where user_id = v_client)
     or exists (select 1 from super_admins where user_id in (v_membre, v_client))
     or exists (select 1 from dossiers where id = 'ad5e0000-0000-4000-8000-00000000ffff') then
    raise exception 'ESSAI_IMPOSSIBLE : jeu de départ introuvable (le dossier du client dans le cabinet de test, le membre affecté à test seul, le client « Dossier » sans « Ventes » ni « Caisse », hors de test et de toute équipe).';
  end if;
end $depart$;

-- ── Le ressort de la course de la 315 et de la 324, AVANT de semer (l'entrée du chef semé prendrait le verrou pour toute la
-- transaction) : le client d'essai entre dans l'équipe du cabinet de `test` ; le verrou SHARE ROW EXCLUSIVE sur `memberships`
-- est-il pris, ses accès retirés, et l'accès réécrit ensuite refusé ?
create function pg_temp.pamr_tient_le_verrou() returns boolean language sql as $f$
  select exists (select 1 from pg_locks l
                  where l.locktype = 'relation' and l.database = (select oid from pg_database where datname = current_database())
                    and l.relation = 'public.memberships'::regclass and l.pid = pg_backend_pid()
                    and l.mode = 'ShareRowExclusiveLock' and l.granted)
$f$;

create function pg_temp.pamr_ressort_de_la_course() returns text language plpgsql as $f$
declare
  v_client constant uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  v_dossier_client constant uuid := 'ac538d93-7da3-4403-bca6-2d7836810a6f';
  v_avant boolean; v_apres boolean; v_restants int; v_reecrit text;
begin
  v_avant := pg_temp.pamr_tient_le_verrou();
  begin
    insert into cabinet_admins (cabinet_id, user_id, role)
      select cabinet_id, v_client, 'comptable' from dossiers where id = v_dossier_client;
    v_apres := pg_temp.pamr_tient_le_verrou();
    select count(*) into v_restants from memberships where user_id = v_client;
    begin
      insert into memberships (user_id, dossier_id, role) values (v_client, v_dossier_client, 'client');
      v_reecrit := 'écrit';
    exception when others then
      v_reecrit := sqlstate;
    end;
    raise exception using errcode = 'FD002', message = format('verrou avant %s · après %s · accès restants %s · accès réécrit %s',
      case when v_avant then 'oui' else 'non' end, case when v_apres then 'oui' else 'non' end, v_restants, v_reecrit);
  exception when others then
    if sqlstate = 'FD002' then return sqlerrm; end if;
    return 'ERR ' || sqlstate || ' ' || sqlerrm;
  end;
end $f$;

insert into pamr_temoin
select 'le ressort de la course (315, 324)', 'verrou avant non · après oui · accès restants 0 · accès réécrit 23514', o,
       o = 'verrou avant non · après oui · accès restants 0 · accès réécrit 23514'
  from pg_temp.pamr_ressort_de_la_course() o;

-- M3 : le verrou retiré du déclencheur de la 324 ; le ressort doit le voir.
do $m3$
declare v_def text; v_mute text; v_obs text;
begin
  begin
    v_def := pg_get_functiondef('public.retirer_les_acces_client_de_l_equipe()'::regprocedure);
    v_mute := replace(v_def, 'lock table public.memberships in share row exclusive mode;', '');
    if v_mute = v_def then raise exception 'ANCRE : le verrou n''a pas été trouvé dans le corps'; end if;
    execute v_mute;
    v_obs := pg_temp.pamr_ressort_de_la_course();
    raise exception using errcode = 'FD001', message = v_obs;
  exception when others then
    insert into pamr_mutation values ('M3. le verrou retiré du déclencheur de la 324', 'verrou … après non',
      case when sqlstate = 'FD001' then sqlerrm else 'la mutation n''a pas pu se poser : ' || sqlerrm end,
      sqlstate = 'FD001' and sqlerrm like '%après non%');
  end;
end $m3$;

-- ── Le semis : le cabinet d'ailleurs et son chef ; une ligne des tables vides dans les deux dossiers (les paramètres de
-- facturation par leur fonction, sous la session du chef du cabinet de test) ; les cinq profils.
do $semis$
declare
  v_test constant uuid := '001c7ed7-c23b-4590-901e-693489f8af24';
  v_dossier_client constant uuid := 'ac538d93-7da3-4403-bca6-2d7836810a6f';
  v_cab_ailleurs constant uuid := 'ad5e0000-0000-4000-8000-0000000000c1';
  v_chef_ailleurs constant uuid := 'ad5e0000-0000-4000-8000-0000000000a1';
begin
  insert into auth.users (id, email) values (v_chef_ailleurs, 'chef-ailleurs@essai.invalid');
  insert into cabinets (id, nom) values (v_cab_ailleurs, 'Cabinet d''ailleurs de l''essai');
  insert into cabinet_admins (cabinet_id, user_id, role) values (v_cab_ailleurs, v_chef_ailleurs, 'comptable_en_chef');
  insert into controles_releves_bancaires (dossier_id, solde_initial, solde_final, somme_mouvements, ecart, coherent,
                                           periode_debut, periode_fin, convention_du_solde)
  values (v_dossier_client, 100, 110, 10, 0, true, date '2025-01-01', date '2025-01-31', 'matin'),
         (v_test, 100, 110, 10, 0, true, date '2025-01-01', date '2025-01-31', 'matin');
  insert into emails_envoyes (dossier_id, type, destinataire, objet, issue_inconnue)
  values (v_dossier_client, 'facture', 'destinataire@essai.invalid', 'Essai', true),
         (v_test, 'facture', 'destinataire@essai.invalid', 'Essai', true);
  perform set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated',
                                                             'aal', 'aal2')::text, true);
  set local role authenticated;
  perform public.enregistrer_parametres_facturation(v_dossier_client, null, '{"adresse_de_reponse":"cabinet@essai.invalid"}'::jsonb);
  perform public.enregistrer_parametres_facturation(v_test, null, '{"adresse_de_reponse":"cabinet@essai.invalid"}'::jsonb);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  insert into pamr_profil values
    (1, 'anon', 'anon', null, null),
    (2, 'rattache_a_rien', 'authenticated', 'ad5e0000-0000-4000-8000-0000000000e1', null),
    (3, 'membre', 'authenticated', '3e3b0000-0000-4000-8000-000000000001', v_test),
    (4, 'chef_ailleurs', 'authenticated', v_chef_ailleurs, null),
    (5, 'client', 'authenticated', '797fe440-df8d-4b8e-828b-d148927bfd60', v_dossier_client);
end $semis$;

-- ── Les appels : `%L` y reçoit le dossier visé ; `refus`, la forme d'un refus ; `ouvert_a`, les profils dont le dossier
-- ouvre l'appel (non jugé là).
insert into pamr_appel_def values
  (1, 'enregistrer_facture', false,
   $q$select public.enregistrer_facture(%L, null, '{"type":"facture"}'::jsonb, '[]'::jsonb, false)::text$q$, '^ERR 42501 ', '{membre}'),
  (2, 'regler_piece_par_la_caisse', false,
   $q$select public.regler_piece_par_la_caisse(%L, 'ad5e0000-0000-4000-8000-0000000000b1', current_date, 10)::text$q$, '^ERR 42501 ', '{membre}'),
  (3, 'remplacer_paiement_par_la_caisse', false,
   $q$select public.remplacer_paiement_par_la_caisse(%L, 'ad5e0000-0000-4000-8000-0000000000b2', current_date, 10)::text$q$, '^ERR 42501 ', '{membre}'),
  (4, 'enregistrer_article', false,
   $q$select public.enregistrer_article(%L, null, '{"designation":"Article de l''essai"}'::jsonb)::text$q$, '^ERR 42501 ', '{membre}'),
  (5, 'enregistrer_contact', false,
   $q$select public.enregistrer_contact(%L, null, '{"nom":"Contact de l''essai"}'::jsonb)::text$q$, '^ERR 42501 ', '{membre}'),
  (6, 'enregistrer_parametres_facturation', false,
   $q$select public.enregistrer_parametres_facturation(%L, null, '{"adresse_de_reponse":"reponse@essai.invalid"}'::jsonb)::text$q$, '^ERR 42501 ', '{membre}'),
  (7, 'couverture_du_releve', false,
   $q$select coalesce(array_length(public.couverture_du_releve(%L), 1), 0)::text$q$, '^ERR 42501 ', '{membre,client}'),
  (8, 'valider_exercice', false,
   $q$select public.valider_exercice(%L, 2025, null, null, null)::text$q$, '^ERR 42501 ', '{membre}'),
  (9, 'reserver_un_envoi', false, $q$select public.reserver_un_envoi(%L, 30)::text$q$, '^ERR 42501 ', '{}'),
  (10, 'rendre_un_envoi', false, $q$select public.rendre_un_envoi(%L, current_date)::text$q$, '^ERR 42501 ', '{}'),
  (11, 'reserver_des_pages', false, $q$select public.reserver_des_pages(%L, 1, 10000)::text$q$, '^ERR 42501 ', '{}'),
  (12, 'regler_des_pages', false, $q$select public.regler_des_pages(%L, current_date, 1, 1)::text$q$, '^ERR 42501 ', '{}'),
  (13, 'adresse_de_reponse_du_dossier', false, $q$select coalesce(public.adresse_de_reponse_du_dossier(%L), '∅')$q$, '^ERR 42501 ', '{}'),
  (14, 'envois_du_jour : insérer', false,
   $q$insert into public.envois_du_jour (dossier_id, jour, nombre) values (%L, current_date, 1) returning 'inséré'$q$, '^(ERR 42501 .*|OK 0)$', '{}'),
  (15, 'envois_du_jour : lire', false,
   $q$select count(*)::text from public.envois_du_jour where dossier_id = %L$q$, '^(ERR 42501 .*|OK 0)$', '{}'),
  (16, 'pages_du_jour : insérer', false,
   $q$insert into public.pages_du_jour (dossier_id, jour, pages) values (%L, current_date, 1) returning 'inséré'$q$, '^(ERR 42501 .*|OK 0)$', '{}'),
  (17, 'emails_envoyes : insérer une issue inconnue', false,
   $q$insert into public.emails_envoyes (dossier_id, type, destinataire, objet, issue_inconnue) values (%L, 'facture', 'destinataire@essai.invalid', 'Essai', true) returning 'inséré'$q$,
   '^(ERR 42501 .*|OK 0)$', '{membre}'),
  (18, 'emails_envoyes : lire', false,
   $q$select count(*)::text from public.emails_envoyes where dossier_id = %L$q$, '^(ERR 42501 .*|OK 0)$', '{membre}'),
  (19, 'parametres_facturation : changer l''adresse de réponse', false,
   $q$with u as (update public.parametres_facturation set adresse_de_reponse = 'reponse@essai.invalid' where dossier_id = %L returning 1) select count(*)::text from u$q$,
   '^(ERR 42501 .*|OK 0)$', '{}'),
  (20, 'parametres_facturation : insérer une version', false,
   $q$insert into public.parametres_facturation (dossier_id, auteur, adresse_de_reponse) values (%L, 'ad5e0000-0000-4000-8000-0000000000a1', 'reponse@essai.invalid') returning 'inséré'$q$,
   '^(ERR 42501 .*|OK 0)$', '{}'),
  (21, 'factures_emises : déjà payée', false,
   $q$with u as (update public.factures_emises set deja_payee = true where dossier_id = %L returning 1) select count(*)::text from u$q$,
   '^(ERR 42501 .*|OK 0)$', '{membre}'),
  (22, 'pieces : changer de type', false,
   $q$with u as (update public.pieces set type_piece = 'vente' where dossier_id = %L returning 1) select count(*)::text from u$q$,
   '^(ERR 42501 .*|OK 0)$', '{membre}'),
  (23, 'controles_releves_bancaires : changer la convention du solde', false,
   $q$with u as (update public.controles_releves_bancaires set convention_du_solde = 'veille_au_soir' where dossier_id = %L returning 1) select count(*)::text from u$q$,
   '^(ERR 42501 .*|OK 0)$', '{membre}'),
  (24, 'memberships : un accès client pour le chef d''ailleurs', false,
   $q$insert into public.memberships (user_id, dossier_id, role) values ('ad5e0000-0000-4000-8000-0000000000a1', %L, 'client') returning 'inséré'$q$,
   '^(ERR 42501 .*|OK 0)$', '{}'),
  (25, 'memberships : changer de compte', false,
   $q$with u as (update public.memberships set user_id = 'ad5e0000-0000-4000-8000-0000000000a1' where dossier_id = %L returning 1) select count(*)::text from u$q$,
   '^(ERR 42501 .*|OK 0)$', '{}'),
  (26, 'date_d_emission_a_enregistrer', true,
   $q$select public.date_d_emission_a_enregistrer('{}'::jsonb, true)::text$q$, '^ERR 42501 ', '{}'),
  (27, 'cabinet_admins : le client d''essai dans l''équipe du cabinet d''ailleurs', true,
   $q$insert into public.cabinet_admins (cabinet_id, user_id, role) values ('ad5e0000-0000-4000-8000-0000000000c1', '797fe440-df8d-4b8e-828b-d148927bfd60', 'comptable') returning 'inséré'$q$,
   '^(ERR 42501 .*|OK 0)$', '{}'),
  (28, 'cabinet_admins : changer de compte', true,
   $q$with u as (update public.cabinet_admins set user_id = '797fe440-df8d-4b8e-828b-d148927bfd60' where user_id = auth.uid() returning 1) select count(*)::text from u$q$,
   '^(ERR 42501 .*|OK 0)$', '{}'),
  (29, 'pages_du_jour : tout lire', true,
   $q$select count(*)::text from public.pages_du_jour$q$, '^(ERR 42501 .*|OK 0)$', '{}');

-- Un appel sous un profil, rendu en une chaîne comparable : `ERR <état> <message>` ou `OK <valeur>`, l'identifiant passé remplacé.
create function pg_temp.pamr_rendu(p_qui text, p_sql text, p_dossier uuid) returns text
language plpgsql as $f$
declare p pamr_profil; v_res text; v_etat text; v_msg text;
begin
  select * into strict p from pamr_profil where qui = p_qui;
  begin
    perform set_config('request.jwt.claims', case when p.sub is null then json_build_object('role', p.role)
                         else json_build_object('sub', p.sub, 'role', p.role, 'aal', 'aal2') end::text, true);
    execute format('set local role %I', p.role);
    execute p_sql into v_res;
    reset role;
    raise exception using errcode = 'FD000', message = 'OK ' || coalesce(v_res, '∅');
  exception when others then
    get stacked diagnostics v_etat = returned_sqlstate, v_msg = message_text;
    reset role;
    if v_etat <> 'FD000' then v_msg := 'ERR ' || v_etat || ' ' || coalesce(v_msg, ''); end if;
    return case when p_dossier is null then v_msg else replace(v_msg, p_dossier::text, '<dossier>') end;
  end;
end $f$;

-- Le verdict d'un appel, d'un profil, sur un dossier (nul pour un appel sans dossier) : `verdict␟visé␟témoin`.
create function pg_temp.pamr_un(p_appel text, p_qui text, p_dossier uuid) returns text
language plpgsql as $f$
declare
  c_inexistant constant uuid := 'ad5e0000-0000-4000-8000-00000000ffff';
  a pamr_appel_def; p pamr_profil; v_vise text; v_temoin text; v_ouvert boolean := false; v_verdict text;
begin
  select * into strict a from pamr_appel_def where nom = p_appel;
  select * into strict p from pamr_profil where qui = p_qui;
  if a.sans_dossier then
    v_vise := pg_temp.pamr_rendu(p_qui, a.gabarit, null);
    v_temoin := v_vise;
  else
    v_temoin := pg_temp.pamr_rendu(p_qui, format(a.gabarit, c_inexistant), c_inexistant);
    if p_dossier = c_inexistant then
      v_vise := v_temoin;
    else
      v_vise := pg_temp.pamr_rendu(p_qui, format(a.gabarit, p_dossier), p_dossier);
      v_ouvert := coalesce(p_dossier = p.propre and p_qui = any (a.ouvert_a), false);
    end if;
  end if;
  v_verdict := case when v_ouvert then 'ouvert'
                    when v_vise ~ a.refus and v_vise = v_temoin then 'refusé'
                    else 'EN FAUTE' end;
  return v_verdict || E'\x1f' || v_vise || E'\x1f' || v_temoin;
end $f$;

do $boucle$
declare a record; p record; d record; r text[];
begin
  for a in select nom, sans_dossier from pamr_appel_def order by rang loop
    for p in select qui from pamr_profil order by rang loop
      if a.sans_dossier then
        r := string_to_array(pg_temp.pamr_un(a.nom, p.qui, null), E'\x1f');
        insert into pamr_resultat values (a.nom, p.qui, '—', r[2], r[3], r[1]);
      else
        for d in select * from (values (1, 'client', 'ac538d93-7da3-4403-bca6-2d7836810a6f'::uuid),
                                       (2, 'test', '001c7ed7-c23b-4590-901e-693489f8af24'::uuid),
                                       (3, 'inexistant', 'ad5e0000-0000-4000-8000-00000000ffff'::uuid)) v(rang, nom, id)
                  order by rang loop
          r := string_to_array(pg_temp.pamr_un(a.nom, p.qui, d.id), E'\x1f');
          insert into pamr_resultat values (a.nom, p.qui, d.nom, r[2], r[3], r[1]);
        end loop;
      end if;
    end loop;
  end loop;
end $boucle$;

-- Les témoins d'ouverture : sans eux, un essai dont la session ne serait pas celle du profil refuserait tout, et passerait.
insert into pamr_temoin
select 'le membre n''est pas refusé sur test (enregistrer_article)', 'un rendu qui n''est pas ERR 42501', vise, vise not like 'ERR 42501 %'
  from pamr_resultat where appel = 'enregistrer_article' and qui = 'membre' and dossier = 'test'
union all
select 'le client lit la couverture de son relevé', 'OK …', vise, vise like 'OK %'
  from pamr_resultat where appel = 'couverture_du_releve' and qui = 'client' and dossier = 'client';

-- ── Le catalogue des fonctions et des deux compteurs.
create function pg_temp.pamr_catalogue() returns table (fonction text, attendu text, observe text, juste boolean)
language sql as $f$
  with f(sig, api) as (values
    ('public.enregistrer_facture(uuid,uuid,jsonb,jsonb,boolean)', true),
    ('public.regler_piece_par_la_caisse(uuid,uuid,date,numeric)', true),
    ('public.remplacer_paiement_par_la_caisse(uuid,uuid,date,numeric)', true),
    ('public.enregistrer_article(uuid,uuid,jsonb)', true),
    ('public.enregistrer_contact(uuid,uuid,jsonb)', true),
    ('public.enregistrer_parametres_facturation(uuid,uuid,jsonb)', true),
    ('public.couverture_du_releve(uuid)', true),
    ('public.reserver_un_envoi(uuid,integer)', false),
    ('public.rendre_un_envoi(uuid,date)', false),
    ('public.reserver_des_pages(uuid,integer,integer)', false),
    ('public.regler_des_pages(uuid,date,integer,integer)', false),
    ('public.adresse_de_reponse_du_dossier(uuid)', false),
    ('public.date_d_emission_a_enregistrer(jsonb,boolean)', false),
    ('public.garder_acces_hors_de_l_equipe()', false),
    ('public.retirer_les_acces_client_de_l_equipe()', false),
    ('public.garder_sorties_a_la_validation()', false),
    ('public.garder_envois_du_jour()', false),
    ('public.garder_pages_du_jour()', false),
    ('public.garder_type_d_une_piece_reglee()', false)),
  c as (select f.sig, f.api, to_regprocedure(f.sig) as id from f)
  select c.sig,
         case when c.api then 'security definer, search_path=public, authenticated oui, anon non'
              else 'search_path=public, authenticated non, anon non' end,
         case when c.id is null then 'absente'
              else concat_ws(', ', case when p.prosecdef then 'security definer' end,
                             coalesce((select x from unnest(p.proconfig) x where x like 'search_path=%' limit 1), 'search_path non posé'),
                             'authenticated ' || case when has_function_privilege('authenticated', c.id, 'execute') then 'oui' else 'non' end,
                             'anon ' || case when has_function_privilege('anon', c.id, 'execute') then 'oui' else 'non' end) end,
         coalesce(c.id is not null
                  and 'search_path=public' = any (p.proconfig)
                  and not has_function_privilege('anon', c.id, 'execute')
                  and has_function_privilege('authenticated', c.id, 'execute') = c.api
                  and (p.prosecdef or not c.api), false)
    from c left join pg_proc p on p.oid = c.id
  union all
  select t.nom, 'RLS, aucun droit de anon ni d''authenticated',
         case when k.oid is null then 'absente'
              else concat_ws(', ', 'RLS ' || case when k.relrowsecurity then 'oui' else 'non' end,
                             'anon ' || case when has_table_privilege('anon', k.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                                               or has_any_column_privilege('anon', k.oid, 'SELECT, INSERT, UPDATE, REFERENCES') then 'oui' else 'non' end,
                             'authenticated ' || case when has_table_privilege('authenticated', k.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                                               or has_any_column_privilege('authenticated', k.oid, 'SELECT, INSERT, UPDATE, REFERENCES') then 'oui' else 'non' end) end,
         coalesce(k.relrowsecurity
                  and not has_table_privilege('anon', k.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                  and not has_any_column_privilege('anon', k.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
                  and not has_table_privilege('authenticated', k.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                  and not has_any_column_privilege('authenticated', k.oid, 'SELECT, INSERT, UPDATE, REFERENCES'), false)
    from (values ('public.envois_du_jour'), ('public.pages_du_jour')) t(nom) left join pg_class k on k.oid = to_regclass(t.nom)
$f$;

create temp table pamr_cat on commit drop as select * from pg_temp.pamr_catalogue();

-- ── Les mutations.
-- M1 : `enregistrer_article` dit d'abord qu'un dossier n'existe pas, sous le même code ; le chef d'ailleurs sur le dossier du
-- client doit virer EN FAUTE (le message du dossier visé n'est plus celui du témoin).
do $m1$
declare v_def text; v_mute text; v_verdict text;
begin
  begin
    v_def := pg_get_functiondef('public.enregistrer_article(uuid,uuid,jsonb)'::regprocedure);
    v_mute := replace(v_def, 'if not public.gere_les_ventes(p_dossier_id) or not exists',
      $r$if not exists (select 1 from public.dossiers d where d.id = p_dossier_id) then
    raise exception 'Dossier introuvable.' using errcode = '42501';
  end if;
  if not public.gere_les_ventes(p_dossier_id) or not exists$r$);
    if v_mute = v_def then raise exception 'ANCRE : le contrôle d''accès n''a pas été trouvé dans le corps'; end if;
    execute v_mute;
    v_verdict := split_part(pg_temp.pamr_un('enregistrer_article', 'chef_ailleurs', 'ac538d93-7da3-4403-bca6-2d7836810a6f'), E'\x1f', 1);
    raise exception using errcode = 'FD001', message = v_verdict;
  exception when others then
    insert into pamr_mutation values ('M1. enregistrer_article dit d''abord qu''un dossier n''existe pas (même code, autre message)',
      'EN FAUTE (chef_ailleurs, dossier du client)',
      case when sqlstate = 'FD001' then sqlerrm else 'la mutation n''a pas pu se poser : ' || sqlerrm end,
      sqlstate = 'FD001' and sqlerrm = 'EN FAUTE');
  end;
end $m1$;

-- M2 : `reserver_des_pages` devient `security definer` et exécutable par `authenticated` ; le compte rattaché à rien sur `test`
-- doit virer EN FAUTE.
do $m2$
declare v_verdict text;
begin
  begin
    execute 'alter function public.reserver_des_pages(uuid, integer, integer) security definer';
    execute 'grant execute on function public.reserver_des_pages(uuid, integer, integer) to authenticated';
    v_verdict := split_part(pg_temp.pamr_un('reserver_des_pages', 'rattache_a_rien', '001c7ed7-c23b-4590-901e-693489f8af24'), E'\x1f', 1);
    raise exception using errcode = 'FD001', message = v_verdict;
  exception when others then
    insert into pamr_mutation values ('M2. reserver_des_pages security definer et exécutable par authenticated', 'EN FAUTE (rattache_a_rien, test)',
      case when sqlstate = 'FD001' then sqlerrm else 'la mutation n''a pas pu se poser : ' || sqlerrm end,
      sqlstate = 'FD001' and sqlerrm = 'EN FAUTE');
  end;
end $m2$;

-- M4 : `enregistrer_parametres_facturation` accepte la case « Dossier » ; le client sur son dossier doit virer EN FAUTE.
do $m4$
declare v_def text; v_mute text; v_verdict text;
begin
  begin
    v_def := pg_get_functiondef('public.enregistrer_parametres_facturation(uuid,uuid,jsonb)'::regprocedure);
    v_mute := replace(v_def, 'if not public.gere_les_ventes(p_dossier_id) or not exists',
      $r$if not (public.gere_les_ventes(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'dossier')) or not exists$r$);
    if v_mute = v_def then raise exception 'ANCRE : le contrôle d''accès n''a pas été trouvé dans le corps'; end if;
    execute v_mute;
    v_verdict := split_part(pg_temp.pamr_un('enregistrer_parametres_facturation', 'client', 'ac538d93-7da3-4403-bca6-2d7836810a6f'), E'\x1f', 1);
    raise exception using errcode = 'FD001', message = v_verdict;
  exception when others then
    insert into pamr_mutation values ('M4. enregistrer_parametres_facturation accepte la case « Dossier »', 'EN FAUTE (client, dossier du client)',
      case when sqlstate = 'FD001' then sqlerrm else 'la mutation n''a pas pu se poser : ' || sqlerrm end,
      sqlstate = 'FD001' and sqlerrm = 'EN FAUTE');
  end;
end $m4$;

-- M5 : `authenticated` met à jour `cabinet_admins.user_id` ; le chef d'ailleurs, qui change le compte de sa ligne pour celui
-- du client d'essai (le déclencheur de la 324 retirerait ses accès), doit virer EN FAUTE.
do $m5$
declare v_verdict text;
begin
  begin
    execute 'grant update (user_id) on public.cabinet_admins to authenticated';
    v_verdict := split_part(pg_temp.pamr_un('cabinet_admins : changer de compte', 'chef_ailleurs', null), E'\x1f', 1);
    raise exception using errcode = 'FD001', message = v_verdict;
  exception when others then
    insert into pamr_mutation values ('M5. authenticated met à jour cabinet_admins.user_id', 'EN FAUTE (chef_ailleurs)',
      case when sqlstate = 'FD001' then sqlerrm else 'la mutation n''a pas pu se poser : ' || sqlerrm end,
      sqlstate = 'FD001' and sqlerrm = 'EN FAUTE');
  end;
end $m5$;

-- M6 : `couverture_du_releve` perd son `search_path` ; le catalogue doit la dire en faute.
do $m6$
declare v_obs text;
begin
  begin
    execute 'alter function public.couverture_du_releve(uuid) reset search_path';
    select string_agg(fonction, ', ') into v_obs from pg_temp.pamr_catalogue() where not juste;
    raise exception using errcode = 'FD001', message = coalesce(v_obs, 'aucune fonction en faute');
  exception when others then
    insert into pamr_mutation values ('M6. couverture_du_releve sans search_path', 'public.couverture_du_releve(uuid) en faute au catalogue',
      case when sqlstate = 'FD001' then sqlerrm else 'la mutation n''a pas pu se poser : ' || sqlerrm end,
      sqlstate = 'FD001' and sqlerrm = 'public.couverture_du_releve(uuid)');
  end;
end $m6$;

\pset footer off
select appel, qui, dossier, verdict, vise, temoin from pamr_resultat where verdict = 'EN FAUTE' order by 1, 2, 3;
select qui, count(*) filter (where verdict = 'refusé') as refuses, count(*) filter (where verdict = 'ouvert') as ouverts,
       count(*) filter (where verdict = 'EN FAUTE') as en_faute
  from pamr_resultat group by qui order by qui;
select temoin, case when juste then 'juste' else 'EN FAUTE' end as verdict, attendu, observe from pamr_temoin;
select fonction, 'EN FAUTE' as verdict, attendu, observe from pamr_cat where not juste;
select mutation, attendu, observe, case when mord then 'la mutation mord' else '*** NE MORD PAS ***' end as verdict
  from pamr_mutation order by 1;
select format('PROFILS ADVERSES DES MIGRATIONS 315 À 326 : %s appels · %s refusés · %s ouverts · %s en faute · %s témoins justes sur %s · catalogue : %s en faute sur %s · %s mutations sur %s mordent%s',
              (select count(*) from pamr_resultat), (select count(*) from pamr_resultat where verdict = 'refusé'),
              (select count(*) from pamr_resultat where verdict = 'ouvert'), (select count(*) from pamr_resultat where verdict = 'EN FAUTE'),
              (select count(*) from pamr_temoin where juste), (select count(*) from pamr_temoin),
              (select count(*) from pamr_cat where not juste), (select count(*) from pamr_cat),
              (select count(*) from pamr_mutation where mord), (select count(*) from pamr_mutation),
              case when (select count(*) from pamr_resultat) < 395 then ' · SOUS LE PLANCHER (395)' else '' end) as bilan;
rollback;
