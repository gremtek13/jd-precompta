-- LA DATE DE DÉPÔT TENUE PAR LA BASE (P4-DATE ; la migration n° 64 `date_de_depot_tenue_par_la_base`, préparée le 19/12/2026,
-- collée par le cabinet le 24/12/2026, en production depuis (334) : supabase/schema/20261220143000_date_de_depot_tenue_par_la_base.sql ;
-- son retour : supabase/preparees/retour/). Le récit : HISTORIQUE.md, « 19/12/2026 — P4-DATE ».
-- SUR UNE RÉPLIQUE SEULEMENT : pour figer une pièce, il insère une ligne validée du brouillon, les déclencheurs de
-- `ecritures_brouillon` écartés le temps de l'insérer ; ses mutations réécrivent la tenue et `is_super_admin()`. À rejouer en UNE
-- transaction (`psql -1`), sous le propriétaire de la réplique, après toute migration qui touche `tenir_la_date_de_creation`,
-- `is_super_admin`, les déclencheurs BEFORE de `pieces`, `documents_divers` ou `piece_commentaires`, ou leurs policies
-- d'insertion et de mise à jour. SANS LA MIGRATION (la fonction absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : la fonction (security invoker, son chemin vide, qu'aucun rôle de l'API n'exécute), ses trois déclencheurs
--      (l'insertion et la mise à jour des pièces et des documents, l'insertion seule des commentaires), leur rang — juste après
--      la porte, la garde du changement de dossier restant la dernière des BEFORE des pièces ;
--   2. L'INSERTION SOUS LA RLS : une date fournie, passée ou à venir, devient l'instant de la transaction, sur les trois tables,
--      pour le chef d'un cabinet qui n'est pas super-administrateur, un membre de l'équipe affecté au dossier, et l'accès
--      « Dossier » sur ses dépôts ; une insertion sans date est inchangée (l'instant de la transaction, le défaut) ;
--   3. LA RESTAURATION ET CE QUI EST HORS DE LA RLS : l'insertion du super-administrateur (le chef d'essai de la réplique, sous
--      sa session) garde la date qu'elle dit, sur les trois tables ; le propriétaire et le rôle des Edge Functions aussi ;
--   4. LA MISE À JOUR : une date dite est sans effet sur les pièces et les documents, pour le chef, le membre, le
--      super-administrateur et le propriétaire, et le reste s'écrit (la version tenue avance) ; sur les commentaires, aucune
--      policy n'ouvre la mise à jour : sous la RLS elle ne touche aucune ligne, et seul le propriétaire, hors d'elle, y change
--      encore une date (aucun déclencheur de mise à jour n'y est posé : sans objet sous la RLS) ;
--   5. LA PIÈCE FIGÉE : une mise à jour qui ne change que sa date de dépôt, refusée hier (23514), passe sans effet ; une autre
--      colonne changée se refuse comme hier.
-- Neuf mutations mordent : chacun des trois déclencheurs retiré ; la tenue sans l'exception du super-administrateur, puis sans
-- le test de la RLS, puis en security definer, puis sans sa branche de mise à jour ; le déclencheur des pièces renommé pour
-- tirer après les gardes ; `is_super_admin()` en security invoker.
--
-- Le jeu : un dossier jetable du cabinet du dossier `test` (préfixe `64de0000-0000-4000-8000`), une pièce, un document et un
-- commentaire que le propriétaire date du 02/02/2020 ; les profils sont ceux du compte client d'essai (ni de l'équipe, ni
-- super-administrateur), posés par le propriétaire dans chaque étape : chef du cabinet, membre affecté au dossier, accès
-- « Dossier » (le chemin de create-client-access) ; le super-administrateur est le chef d'essai. Chaque étape se joue dans sa
-- sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les verdicts voyagent dans un
-- réglage LOCAL à la transaction (`essai.date_de_depot`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction, et
-- ne rend rien qui dépende d'une ligne hors de son dossier.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  da constant text := '64de0000-0000-4000-8000-0000000000d1';
  p0 constant text := '64de0000-0000-4000-8000-0000000000a1';
  d0 constant text := '64de0000-0000-4000-8000-0000000000b1';
  k0 constant text := '64de0000-0000-4000-8000-0000000000c1';
  acces constant text := '64de0000-0000-4000-8000-0000000000e1';
  hier constant text := '2020-02-02 02:02:02+00';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  -- Ce que vaut une date relue : l'instant de la transaction, la date fournie (passée, à venir), celle du jeu, ou autre chose.
  quand constant text := $q$case when created_at = now() then 'maintenant' when created_at = timestamptz '{PASSE}' then 'passée'
    when created_at = timestamptz '{FUTUR}' then 'à venir' when created_at = timestamptz '{HIER}' then 'hier'
    else 'autre ' || created_at::text end$q$;
  l_pieces constant text := $q$(select coalesce(string_agg({QUAND}, ',' order by nom_fichier), 'aucune') from pieces
    where dossier_id = '{DA}' and nom_fichier like 'essai-dd-n%')$q$;
  l_docs constant text := $q$(select coalesce(string_agg({QUAND}, ',' order by nom_fichier), 'aucun') from documents_divers
    where dossier_id = '{DA}' and nom_fichier like 'essai-dd-n%')$q$;
  l_coms constant text := $q$(select coalesce(string_agg({QUAND}, ',' order by texte), 'aucun') from piece_commentaires
    where dossier_id = '{DA}' and texte like 'essai-dd-n%')$q$;
  l_maj constant text := $q$(select {QUAND} || ' ' || coalesce(tiers, '-') || ' ' || (updated_at > now())::text from pieces where id = '{P0}')
    || ' ; ' || (select {QUAND} || ' ' || nom_fichier from documents_divers where id = '{D0}')$q$;
  -- Les dépôts : deux lignes, l'une datée du passé, l'autre de l'avenir.
  g_pieces constant text := $q$with i as (insert into pieces (dossier_id, uploaded_by, storage_path, nom_fichier, created_at) values
    ('{DA}', {AUTEUR}, '{DA}/essai-dd-n1.pdf', 'essai-dd-n1.pdf', '{PASSE}'),
    ('{DA}', {AUTEUR}, '{DA}/essai-dd-n2.pdf', 'essai-dd-n2.pdf', '{FUTUR}') returning 1) select count(*)::text from i$q$;
  g_docs constant text := $q$with i as (insert into documents_divers (dossier_id, storage_path, nom_fichier, categorie, created_at) values
    ('{DA}', '{DA}/documents/essai-dd-n1.pdf', 'essai-dd-n1.pdf', 'attestation', '{PASSE}'),
    ('{DA}', '{DA}/documents/essai-dd-n2.pdf', 'essai-dd-n2.pdf', 'attestation', '{FUTUR}') returning 1) select count(*)::text from i$q$;
  g_coms constant text := $q$with i as (insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte, created_at) values
    ('{DA}', '{P0}', {AUTEUR}, '{ORIGINE}', 'essai-dd-n1', '{PASSE}'),
    ('{DA}', '{P0}', {AUTEUR}, '{ORIGINE}', 'essai-dd-n2', '{FUTUR}') returning 1) select count(*)::text from i$q$;
  -- Les trois tables d'un seul geste, datées (hors de la RLS) ou non (sous elle).
  g_trois constant text := $q$with a as (insert into pieces (dossier_id, storage_path, nom_fichier, created_at) values
      ('{DA}', '{DA}/essai-dd-n1.pdf', 'essai-dd-n1.pdf', '{PASSE}'), ('{DA}', '{DA}/essai-dd-n2.pdf', 'essai-dd-n2.pdf', '{FUTUR}') returning 1),
    b as (insert into documents_divers (dossier_id, storage_path, nom_fichier, categorie, created_at) values
      ('{DA}', '{DA}/documents/essai-dd-n1.pdf', 'essai-dd-n1.pdf', 'attestation', '{PASSE}'),
      ('{DA}', '{DA}/documents/essai-dd-n2.pdf', 'essai-dd-n2.pdf', 'attestation', '{FUTUR}') returning 1),
    c as (insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte, created_at) values
      ('{DA}', '{P0}', null, 'cabinet', 'essai-dd-n1', '{PASSE}'), ('{DA}', '{P0}', null, 'cabinet', 'essai-dd-n2', '{FUTUR}') returning 1)
    select ((select count(*) from a) + (select count(*) from b) + (select count(*) from c))::text$q$;
  g_trois_sans_date constant text := $q$with a as (insert into pieces (dossier_id, uploaded_by, storage_path, nom_fichier) values
      ('{DA}', {AUTEUR}, '{DA}/essai-dd-n1.pdf', 'essai-dd-n1.pdf') returning 1),
    b as (insert into documents_divers (dossier_id, storage_path, nom_fichier, categorie) values
      ('{DA}', '{DA}/documents/essai-dd-n1.pdf', 'essai-dd-n1.pdf', 'attestation') returning 1),
    c as (insert into piece_commentaires (dossier_id, piece_id, auteur_id, origine, texte) values
      ('{DA}', '{P0}', {AUTEUR}, '{ORIGINE}', 'essai-dd-n1') returning 1)
    select ((select count(*) from a) + (select count(*) from b) + (select count(*) from c))::text$q$;
  -- Les fichiers du client dans le seau, à son nom, comme l'API les pose avant son dépôt.
  f_pieces constant text := $q$insert into storage.objects (bucket_id, name, owner, owner_id) values
    ('pieces', '{DA}/essai-dd-n1.pdf', '{CLIENT}', '{CLIENT}'), ('pieces', '{DA}/essai-dd-n2.pdf', '{CLIENT}', '{CLIENT}')$q$;
  f_docs constant text := $q$insert into storage.objects (bucket_id, name, owner, owner_id) values
    ('pieces', '{DA}/documents/essai-dd-n1.pdf', '{CLIENT}', '{CLIENT}'), ('pieces', '{DA}/documents/essai-dd-n2.pdf', '{CLIENT}', '{CLIENT}')$q$;
  -- La mise à jour d'une date et d'une autre colonne, sur la pièce et le document du jeu.
  g_maj constant text := $q$with a as (update pieces set created_at = '{PASSE}', tiers = 'ESSAI DD' where id = '{P0}' returning 1),
    b as (update documents_divers set created_at = '{FUTUR}', nom_fichier = 'essai-dd-d0-renomme.pdf' where id = '{D0}' returning 1)
    select ((select count(*) from a) + (select count(*) from b))::text$q$;
  g_maj_com constant text := $q$with u as (update piece_commentaires set created_at = '{PASSE}', texte = 'essai-dd-modifie' where id = '{K0}' returning 1)
    select count(*)::text from u$q$;
  l_com0 constant text := $q$(select {QUAND} || ' ' || texte from piece_commentaires where id = '{K0}')$q$;
  -- La pièce du jeu figée par une ligne validée du brouillon (les déclencheurs de la table écartés le temps de l'insérer).
  figer constant text := $q$alter table ecritures_brouillon disable trigger user;
    insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, piece_id, valide_le, journal_code,
        numero_ecriture, piece_ref, piece_date, compte_lib)
      values ('{DA}', '2025-03-01', '606000', 'ESSAI DD', 120, 'debit', 'validee', '{P0}', now(), 'AC', 1, 'ESSAI-DD', '2025-03-01', 'Achats');
    alter table ecritures_brouillon enable trigger user;$q$;
  figee constant text := 'Cette pièce porte une écriture validée de l''exercice 2025 : ses montants, sa date et sa catégorie ne changent plus.';
  valeurs jsonb;
  k record;
  e record;
  v_pose text; v_geste text; v_lecture text; v_avant text; v_ddl text;
  v_rendu text; v_lu text; v_obs text; v_code text; v_ok boolean;
  v_definition_avant text;
  verdicts jsonb := '[]'::jsonb;
  mutations jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai fige une pièce en écartant les déclencheurs du brouillon, et ses mutations réécrivent is_super_admin() ; il ne se joue que sur une réplique (le rôle proprietaire, que toute réplique porte, est absent) : rien n''a été écrit.';
  end if;
  if to_regprocedure('public.tenir_la_date_de_creation()') is null then
    perform set_config('essai.date_de_depot', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration date_de_depot_tenue_par_la_base (P4-DATE, la préparée n° 64)', 'ok', true,
      'observe', 'absente : la date de dépôt se garde telle qu''on la fournit ; l''essai se joue dès que la migration y est'))::text, true);
    return;
  end if;
  v_definition_avant := md5(pg_get_functiondef('public.tenir_la_date_de_creation()'::regprocedure))
    || md5(pg_get_functiondef('public.is_super_admin()'::regprocedure));
  verdicts := verdicts || jsonb_build_object('rang', 0,
    'etape', '0. les profils : le chef d''essai, chef du cabinet et super-administrateur ; le compte client d''essai, ni de l''équipe ni super-administrateur',
    'ok', exists (select 1 from cabinet_admins where user_id::text = chef and cabinet_id = cabinet and role = 'comptable_en_chef')
      and exists (select 1 from super_admins where user_id::text = chef)
      and not exists (select 1 from cabinet_admins where user_id::text = client)
      and not exists (select 1 from super_admins where user_id::text = client),
    'observe', 'lus');

  valeurs := jsonb_build_object('{DA}', da, '{P0}', p0, '{D0}', d0, '{K0}', k0, '{CHEF}', chef, '{CLIENT}', client,
    '{HIER}', hier, '{PASSE}', '2001-01-01 00:00:00+00', '{FUTUR}', '2099-12-31 00:00:00+00');

  begin
    -- ── Le jeu, posé par le propriétaire : ses dates gardées (hors de la RLS), ce que l'étape 1b relit ──
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva)
      values (da::uuid, 'ESSAI DATE DE DEPOT', cabinet, 'tresorerie', '455000', 'exonere');
    insert into pieces (id, dossier_id, uploaded_by, storage_path, nom_fichier, type_piece, statut, montant_ttc, date_piece, created_at)
      values (p0::uuid, da::uuid, chef::uuid, da || '/essai-dd-p0.pdf', 'essai-dd-p0.pdf', 'achat', 'validee', 120, '2025-03-01', hier::timestamptz);
    insert into documents_divers (id, dossier_id, deposant, storage_path, nom_fichier, categorie, created_at)
      values (d0::uuid, da::uuid, chef::uuid, da || '/documents/essai-dd-d0.pdf', 'essai-dd-d0.pdf', 'attestation', hier::timestamptz);
    insert into piece_commentaires (id, dossier_id, piece_id, auteur_id, origine, texte, created_at)
      values (k0::uuid, da::uuid, p0::uuid, chef::uuid, 'cabinet', 'ESSAI DD', hier::timestamptz);

    -- Une étape : {rang, étape, profil, ce que le PROPRIÉTAIRE pose d'abord, le geste (une requête qui rend un texte : le nombre
    -- de lignes écrites), ce que le propriétaire relit ensuite, l'attendu (« OK <rendu> — <relu> », ou le code et les mots du
    -- refus)}. Les profils : `chef` (le compte client d'essai, chef du cabinet le temps de l'étape), `membre` (de l'équipe,
    -- affecté au dossier), `dirigeant` (son accès « Dossier »), `chef_sa` (le chef d'essai, super-administrateur), `proprio`
    -- (hors de la RLS) et `service` (le rôle des Edge Functions). {AUTEUR} et {ORIGINE} : l'auteur et l'origine d'un dépôt.
    for e in
      with etapes (rang, etape, profil, pose, geste, lecture, attendu) as (values
        (1, '1. le catalogue : la tenue en security invoker, son chemin vide, qu''aucun rôle de l''API n''exécute ; trois déclencheurs (pièces et documents : insertion et mise à jour ; commentaires : insertion) ; leur rang, juste après la porte ; la dernière garde des pièces inchangée',
          'proprio', null, null,
          $q$(select p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') || ' ' || has_function_privilege('anon', p.oid, 'execute')::text
               || ' ' || has_function_privilege('authenticated', p.oid, 'execute')::text || ' ' || has_function_privilege('service_role', p.oid, 'execute')::text
               from pg_proc p where p.oid = 'public.tenir_la_date_de_creation()'::regprocedure)
             || ' / ' || (select string_agg(t.tgrelid::regclass::text || ':' || t.tgtype || ':' || t.tgname, ',' order by t.tgrelid::regclass::text collate "C")
                           from pg_trigger t where t.tgfoid = 'public.tenir_la_date_de_creation()'::regprocedure)
             || ' / ' || (select string_agg(x.r || ':' || x.premiers, ' ' order by x.r collate "C")
                           from (select t.tgrelid::regclass::text as r, ((array_agg(t.tgname::text order by t.tgname collate "C"))[1:2])::text as premiers
                                   from pg_trigger t
                                  where t.tgrelid in ('public.pieces'::regclass, 'public.documents_divers'::regclass, 'public.piece_commentaires'::regclass)
                                    and not t.tgisinternal and (t.tgtype & 2) <> 0
                                  group by t.tgrelid) x)
             || ' / ' || (select max(t.tgname collate "C") from pg_trigger t where t.tgrelid = 'public.pieces'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)$q$,
          'OK - — false search_path="" false false false / documents_divers:23:_date_de_depot_tenue_par_la_base,piece_commentaires:7:_date_de_depot_tenue_par_la_base,pieces:23:_date_de_depot_tenue_par_la_base'
            || ' / documents_divers:{_acces_avant_les_gardes,_date_de_depot_tenue_par_la_base} piece_commentaires:{_date_de_depot_tenue_par_la_base} pieces:{_acces_avant_les_gardes,_date_de_depot_tenue_par_la_base}'
            || ' / pieces_vers_un_autre_dossier'),
        (2, '1b. le jeu posé par le propriétaire, hors de la RLS : la pièce, le document et le commentaire gardent la date qu''il leur donne',
          'proprio', null, null,
          $q$(select {QUAND} from pieces where id = '{P0}') || ',' || (select {QUAND} from documents_divers where id = '{D0}') || ',' || (select {QUAND} from piece_commentaires where id = '{K0}')$q$,
          'OK - — hier,hier,hier'),
        (3, '2. le chef d''un cabinet (pas super-administrateur) dépose deux pièces datées, du passé et de l''avenir : l''instant de la transaction',
          'chef', null, replace(g_pieces, '{AUTEUR}', 'null'), l_pieces, 'OK 2 — maintenant,maintenant'),
        (4, '2b. … deux documents : de même',
          'chef', null, g_docs, l_docs, 'OK 2 — maintenant,maintenant'),
        (5, '2c. … deux commentaires : de même',
          'chef', null, replace(replace(g_coms, '{AUTEUR}', '''{CLIENT}'''), '{ORIGINE}', 'cabinet'), l_coms, 'OK 2 — maintenant,maintenant'),
        (6, '2d. un membre de l''équipe affecté au dossier, deux pièces datées : l''instant de la transaction',
          'membre', null, replace(g_pieces, '{AUTEUR}', 'null'), l_pieces, 'OK 2 — maintenant,maintenant'),
        (7, '2e. … deux documents : de même',
          'membre', null, g_docs, l_docs, 'OK 2 — maintenant,maintenant'),
        (8, '2f. … deux commentaires : de même',
          'membre', null, replace(replace(g_coms, '{AUTEUR}', '''{CLIENT}'''), '{ORIGINE}', 'cabinet'), l_coms, 'OK 2 — maintenant,maintenant'),
        (9, '2g. l''accès « Dossier » dépose deux pièces datées, ses fichiers dans le seau à son nom : l''instant de la transaction',
          'dirigeant', f_pieces, replace(g_pieces, '{AUTEUR}', '''{CLIENT}'''), l_pieces, 'OK 2 — maintenant,maintenant'),
        (10, '2h. … deux documents : de même',
          'dirigeant', f_docs, g_docs, l_docs, 'OK 2 — maintenant,maintenant'),
        (11, '2i. … deux commentaires sur la pièce du cabinet : de même',
          'dirigeant', null, replace(replace(g_coms, '{AUTEUR}', '''{CLIENT}'''), '{ORIGINE}', 'client'), l_coms, 'OK 2 — maintenant,maintenant'),
        (12, '2j. sans date dite, l''accès « Dossier » dépose une pièce, un document et un commentaire : l''instant de la transaction, comme hier',
          'dirigeant', f_pieces || '; ' || f_docs, replace(replace(g_trois_sans_date, '{AUTEUR}', '''{CLIENT}'''), '{ORIGINE}', 'client'),
          $q$(select string_agg(q, ' ; ' order by o) from (select 1 as o, {LP} as q union all select 2, {LD} union all select 3, {LC}) x)$q$, 'OK 3 — maintenant ; maintenant ; maintenant'),
        (13, '3. le super-administrateur (la restauration) réinsère deux pièces datées : il garde leurs dates',
          'chef_sa', null, replace(g_pieces, '{AUTEUR}', '''{CHEF}'''), l_pieces, 'OK 2 — passée,à venir'),
        (14, '3b. … deux documents : de même',
          'chef_sa', null, g_docs, l_docs, 'OK 2 — passée,à venir'),
        (15, '3c. … deux commentaires d''un autre auteur (le client) : de même',
          'chef_sa', null, replace(replace(g_coms, '{AUTEUR}', '''{CLIENT}'''), '{ORIGINE}', 'client'), l_coms, 'OK 2 — passée,à venir'),
        (16, '3d. sans date dite, le super-administrateur : l''instant de la transaction, comme hier',
          'chef_sa', null, replace(replace(g_trois_sans_date, '{AUTEUR}', '''{CHEF}'''), '{ORIGINE}', 'cabinet'),
          $q$(select string_agg(q, ' ; ' order by o) from (select 1 as o, {LP} as q union all select 2, {LD} union all select 3, {LC}) x)$q$, 'OK 3 — maintenant ; maintenant ; maintenant'),
        (17, '3e. le propriétaire, hors de la RLS, dépose dans les trois tables avec des dates : gardées',
          'proprio', null, g_trois,
          $q$(select string_agg(q, ' ; ' order by o) from (select 1 as o, {LP} as q union all select 2, {LD} union all select 3, {LC}) x)$q$,
          'OK 6 — passée,à venir ; passée,à venir ; passée,à venir'),
        (18, '3f. le rôle des Edge Functions (service_role), de même : gardées',
          'service', null, g_trois,
          $q$(select string_agg(q, ' ; ' order by o) from (select 1 as o, {LP} as q union all select 2, {LD} union all select 3, {LC}) x)$q$,
          'OK 6 — passée,à venir ; passée,à venir ; passée,à venir'),
        (19, '4. le chef (pas super-administrateur) met à jour la pièce et le document avec une autre date : sans effet sur elle, le reste écrit, la version tenue avancée',
          'chef', null, g_maj, l_maj, 'OK 2 — hier ESSAI DD true ; hier essai-dd-d0-renomme.pdf'),
        (20, '4b. le membre affecté : de même',
          'membre', null, g_maj, l_maj, 'OK 2 — hier ESSAI DD true ; hier essai-dd-d0-renomme.pdf'),
        (21, '4c. le super-administrateur : de même (une date de dépôt ne se réécrit pour personne)',
          'chef_sa', null, g_maj, l_maj, 'OK 2 — hier ESSAI DD true ; hier essai-dd-d0-renomme.pdf'),
        (22, '4d. le propriétaire, hors de la RLS : de même',
          'proprio', null, g_maj, l_maj, 'OK 2 — hier ESSAI DD true ; hier essai-dd-d0-renomme.pdf'),
        (23, '4e. un commentaire ne se met pas à jour sous la RLS (aucune policy) : le super-administrateur n''y touche aucune ligne',
          'chef_sa', null, g_maj_com, l_com0, 'OK 0 — hier ESSAI DD'),
        (24, '4f. … l''accès « Dossier » non plus',
          'dirigeant', null, g_maj_com, l_com0, 'OK 0 — hier ESSAI DD'),
        (25, '4g. … le propriétaire, hors de la RLS, l''y change encore (aucun déclencheur de mise à jour sur les commentaires : sans objet sous la RLS)',
          'proprio', null, g_maj_com, l_com0, 'OK 1 — passée essai-dd-modifie'),
        (26, '5. la pièce figée par une écriture validée : une mise à jour qui ne dit que sa date de dépôt, refusée hier, passe sans effet',
          'chef', figer, $q$with u as (update pieces set created_at = '{PASSE}' where id = '{P0}' returning 1) select count(*)::text from u$q$,
          $q$(select {QUAND} from pieces where id = '{P0}')$q$, 'OK 1 — hier'),
        (27, '5b. … une mise à jour qui change aussi son montant se refuse comme hier',
          'chef', figer, $q$with u as (update pieces set created_at = '{PASSE}', montant_ttc = 121 where id = '{P0}' returning 1) select count(*)::text from u$q$,
          null, '23514 ' || figee)
      ),
      mutation (m, libelle, ddl, rang) as (values
        ('M1', 'M1. le déclencheur des pièces retiré : la date fournie se garde', 'drop trigger _date_de_depot_tenue_par_la_base on public.pieces', 3),
        ('M2', 'M2. celui des documents retiré', 'drop trigger _date_de_depot_tenue_par_la_base on public.documents_divers', 4),
        ('M3', 'M3. celui des commentaires retiré', 'drop trigger _date_de_depot_tenue_par_la_base on public.piece_commentaires', 5),
        ('M4', 'M4. la tenue sans l''exception du super-administrateur : la restauration perd ses dates',
          'FONCTION§ and not public.is_super_admin()§', 13),
        ('M5', 'M5. la tenue sans le test de la RLS : le propriétaire perd les siennes',
          'FONCTION§pg_catalog.row_security_active(tg_relid) and §', 17),
        ('M6', 'M6. la tenue en security definer : le test de la RLS se lit pour son propriétaire, et le chef garde la date qu''il dit',
          'alter function public.tenir_la_date_de_creation() security definer', 3),
        ('M7', 'M7. la tenue sans sa branche de mise à jour : le chef réécrit la date d''une pièce',
          'FONCTION§new.created_at := old.created_at;§null;', 19),
        ('M8', 'M8. le déclencheur des pièces renommé pour tirer après les gardes : la pièce figée se refuse comme hier',
          'alter trigger _date_de_depot_tenue_par_la_base on public.pieces rename to pieces_zz_date_de_depot_tenue_par_la_base', 26),
        ('M9', 'M9. is_super_admin() en security invoker : la session ne voit pas super_admins, et la restauration perd ses dates',
          'alter function public.is_super_admin() security invoker', 13)
      )
      select s.rang, s.etape, s.profil, s.pose, s.geste, s.lecture, s.attendu, null::text as m, null::text as libelle, null::text as ddl
        from etapes s
      union all
      select s.rang, s.etape, s.profil, s.pose, s.geste, s.lecture, s.attendu, u.m, u.libelle, u.ddl
        from mutation u join etapes s on s.rang = u.rang
      order by m nulls first, rang
    loop
      v_code := 'OK'; v_obs := null; v_rendu := '-'; v_lu := '';
      begin
        -- Une mutation : l'instruction, ou le remplacement d'un fragment dans le corps de la tenue
        -- (`FONCTION§fragment§remplacement`) ; un fragment introuvable ne s'applique pas, et la mutation le dit.
        if e.ddl is not null then
          if left(e.ddl, 9) = 'FONCTION§' then
            v_avant := pg_get_functiondef('public.tenir_la_date_de_creation()'::regprocedure);
            v_ddl := replace(v_avant, split_part(e.ddl, '§', 2), split_part(e.ddl, '§', 3));
            if v_ddl = v_avant then
              raise exception 'MUTATION_SANS_EFFET';
            end if;
            execute v_ddl;
          else
            execute e.ddl;
          end if;
        end if;
        -- Le profil du compte client d'essai, posé par le propriétaire (le chemin de create-client-access, ou de l'équipe).
        perform set_config('request.jwt.claims', '', true);
        if e.profil = 'chef' then
          insert into cabinet_admins (user_id, cabinet_id, role) values (client::uuid, cabinet, 'comptable_en_chef');
        elsif e.profil = 'membre' then
          insert into cabinet_admins (user_id, cabinet_id, role) values (client::uuid, cabinet, 'comptable');
          insert into dossier_assignations (dossier_id, user_id) values (da::uuid, client::uuid);
        elsif e.profil = 'dirigeant' then
          insert into memberships (id, user_id, dossier_id, role, email)
            values (acces::uuid, client::uuid, da::uuid, 'client', 'essai-date-de-depot@example.test');
          update memberships set droit_dossier = true where id = acces::uuid;
        end if;
        v_pose := e.pose;
        v_geste := e.geste;
        v_lecture := replace(replace(replace(e.lecture, '{LP}', l_pieces), '{LD}', l_docs), '{LC}', l_coms);
        v_lecture := replace(v_lecture, '{QUAND}', quand);
        for k in select g.key, g.value from jsonb_each_text(valeurs) g loop
          v_pose := replace(v_pose, k.key, k.value);
          v_geste := replace(v_geste, k.key, k.value);
          v_lecture := replace(v_lecture, k.key, k.value);
        end loop;
        if v_pose is not null then
          execute v_pose;
        end if;
        begin
          if v_geste is not null then
            if e.profil = 'service' then
              execute 'set local role service_role';
              perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
            elsif e.profil <> 'proprio' then
              execute 'set local role authenticated';
              perform set_config('request.jwt.claims', json_build_object('sub', case e.profil when 'chef_sa' then chef else client end,
                'role', 'authenticated', 'aal', 'aal2')::text, true);
            end if;
            execute v_geste into v_rendu;
            reset role;
            perform set_config('request.jwt.claims', '', true);
          end if;
          if v_lecture is not null then
            execute 'select ' || v_lecture into v_lu;
          end if;
          v_obs := v_rendu || ' — ' || coalesce(v_lu, 'nul');
        exception when others then
          reset role;
          perform set_config('request.jwt.claims', '', true);
          v_code := sqlstate;
          v_obs := sqlerrm;
        end;
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_code := 'ESSAI';
          v_obs := sqlstate || ' ' || sqlerrm;
        end if;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      v_ok := (v_code || ' ' || coalesce(v_obs, '-')) = e.attendu;
      if e.m is null then
        verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape, 'ok', v_ok,
          'observe', v_code || ' ' || coalesce(v_obs, '-'));
      else
        mutations := mutations || jsonb_build_object('rang', 100 + substr(e.m, 2)::int, 'etape', e.libelle || ' (l''étape ' || e.rang || ')',
          'ok', not v_ok and v_code <> 'ESSAI',
          'observe', case when v_ok then '*** NE MORD PAS *** ' else 'le contrôle mord : ' end || v_code || ' ' || coalesce(v_obs, '-'));
      end if;
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    reset role;
    perform set_config('request.jwt.claims', '', true);
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99,
    'etape', '99. rien n''est resté : ni le dossier jetable, ses lignes, ses fichiers et son accès, ni le compte d''essai dans l''équipe, ni une mutation de la tenue ou d''is_super_admin()',
    'ok', not exists (select 1 from dossiers where id = da::uuid)
      and not exists (select 1 from pieces where dossier_id = da::uuid)
      and not exists (select 1 from documents_divers where dossier_id = da::uuid)
      and not exists (select 1 from piece_commentaires where dossier_id = da::uuid)
      and not exists (select 1 from memberships where id = acces::uuid)
      and not exists (select 1 from storage.objects where bucket_id = 'pieces' and split_part(name, '/', 1) = da)
      and not exists (select 1 from cabinet_admins where user_id::text = client)
      and md5(pg_get_functiondef('public.tenir_la_date_de_creation()'::regprocedure))
          || md5(pg_get_functiondef('public.is_super_admin()'::regprocedure)) = v_definition_avant
      and (select count(*) from pg_trigger t where t.tgname = '_date_de_depot_tenue_par_la_base'
            and t.tgfoid = 'public.tenir_la_date_de_creation()'::regprocedure) = 3,
    'observe', 'relu');
  perform set_config('essai.date_de_depot', (verdicts || mutations)::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.date_de_depot')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
