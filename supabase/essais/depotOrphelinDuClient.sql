-- LE CLIENT RETIRE LE FICHIER QU'IL VIENT DE DÉPOSER, QUAND AUCUNE LIGNE NE LE DÉSIGNE (DEPOT-CLIENT-Q1 (A) ; migration
-- `orphelin_du_depot_du_client`, en production depuis le 01/12/2026, 276) — SUR UNE RÉPLIQUE SEULEMENT, par psql -1 : ce fichier porte des SUPPRESSIONS de lignes
-- de `storage.objects`, un compte jetable d'`auth.users` et des mutations du schéma, qu'on ne joue pas sur la base du cabinet ;
-- tout se joue dans des sous-transactions annulées, il ne laisse rien. Le catalogue et le prédicat jugé sans suppression se
-- rejouent par le bloc OD de `rls.sql`, en production aussi. Le récit : HISTORIQUE.md, « 01/12/2026 — DEPOT-CLIENT-Q1 ».
--
-- POURQUOI LE RÉGLAGE DE L'API. Le stockage refuse toute suppression SQL directe de `storage.objects` (`protect_objects_delete` →
-- `storage.protect_delete`, 42501) : un essai de suppression passerait au vert avec une policy grande ouverte (RGPD.md §8.6).
-- L'API supprime sous la session de l'appelant, le réglage `storage.allow_delete_query` posé, en nommant ses lignes et en les
-- rendant : les policies de LECTURE et de SUPPRESSION décident seules, et une ligne qu'elles écartent n'est pas supprimée. Le
-- NOMBRE de lignes rendues dit donc si la policy l'admet. Ce que l'essai ne prouve pas : que l'API pose ce réglage comme ici, ni
-- rien du fichier lui-même, que seule l'API retire (l'essai manuel, RGPD.md §8.6).
--
-- SANS LA MIGRATION, une ligne 0 rejoue le DÉFAUT : le client ne retire pas son propre fichier qu'aucune ligne ne désigne (aucune
-- ligne rendue, aucune erreur) — et l'essai s'arrête là.
--
-- CE QUI SE PROUVE, AVEC ELLE, par impersonation, dans deux dossiers jetables A et B du cabinet du chef — le client d'essai membre
-- de A seulement, un second compte jetable membre de A et de B —, sur des fichiers déposés à l'instant sous la forme du dépôt du
-- client (`<dossier>/<horodatage>-<nom>`), sauf ceux qui éprouvent la forme ou la borne :
--   1. le client retire SON fichier qu'aucune ligne ne désigne (le contrôle POSITIF) ;
--   2 à 4. pas un fichier qu'une pièce désigne, ni la version lisible d'une pièce, ni le fichier d'un document divers ;
--   5 et 6. pas le fichier d'un autre compte du même dossier — que ce compte-là retire, lui ;
--   7. pas son fichier dans un dossier dont il n'est pas membre ;
--   8 et 9. pas un fichier figé (une écriture validée cite sa pièce) — que le super-administrateur ne retire pas non plus
--      (`fichier_fige`, INAL1 : la nouvelle policy ne défait rien de ce que celle du cabinet refuse) ;
--   10 et 11. pas un fichier déposé il y a seize minutes ; celui d'il y a quatorze minutes, si ;
--   12 et 13. pas un chemin hors de la forme du dépôt : un sous-dossier, un nom sans horodatage ;
--   14. pas un fichier sans propriétaire (déposé sous la clé de service : la réception par e-mail ou par la plateforme) ;
--   15. le client écrit la ligne de sa pièce (l'insertion du dépôt, réussie mais dont la réponse se serait perdue) : son
--       retrait ne la prive plus de son fichier ;
--   16. un lot sur tout le préfixe de A : seuls ses fichiers que rien ne désigne partent ;
--   17. son accès retiré, rien ;
--   18. sans le réglage de l'API, le stockage le refuse à lui aussi (42501) — la protection de la plateforme s'applique avant ;
--   19 et 20. un compte rattaché à rien, l'anonyme : rien ;
--   21 et 22. le cabinet comme avant : le super-administrateur retire l'orphelin du client et le fichier de l'autre compte ; le
--       membre de l'équipe affecté au dossier, l'orphelin, pas le fichier figé ;
--   23 à 25. `fichier_designe` : au client, vrai pour les trois fichiers désignés, faux pour son orphelin ; NUL à un compte
--       rattaché à rien, pour un chemin qui ne commence pas par un dossier et pour un chemin nul (sans rien lever) ; vrai au chef
--       pour le fichier figé ;
--   26. le prédicat de la policy, lu au catalogue, sur un chemin dont le premier segment n'est pas un UUID : faux, sans lever ;
--   27. le prédicat seul, pour un compte du cabinet propriétaire d'un fichier du dossier sans en être membre (le
--       super-administrateur) : faux — il passe par la policy du cabinet. (Un non-membre qui n'est pas du cabinet est refusé
--       trois fois : par la lecture du seau, par `fichier_designe`, par la policy ; seul le prédicat isole la dernière.)
-- MUTATIONS, chacune doit MORDRE : M1 à M5, la policy sans le propriétaire, sans la désignation, sans la borne de temps, sans la
-- forme, sans l'appartenance au dossier (jugée par le contrôle 27) ; M6 à M8, la fonction sans la version lisible, sans les
-- documents, qui répond à tous.
-- Chacune altère l'objet réel (son texte lu au catalogue, un fragment remplacé ; un fragment introuvable fait tomber la
-- mutation), dans la sous-transaction de son étape.
--
-- Le moteur est celui de `pieceFigeeDansLeStockage.sql`. Profils : `client` (le client d'essai), `second` (un compte jetable,
-- membre de A), `chef` (le super-administrateur, chef du cabinet des dossiers), `comptable` (le membre de l'équipe du cabinet,
-- affecté à A le temps de son étape), `inconnu`, `anon`.
--
-- La garde de tête : une réplique seulement (le rôle `proprietaire`, absent de la production), avant toute écriture.
do $essai$
declare
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  comptable uuid := '3e3b0000-0000-4000-8000-000000000001';
  second uuid := 'de90a000-0000-4000-8000-000000000c02';
  inconnu uuid := gen_random_uuid();
  cabinet uuid;
  ids jsonb;
  avant text; apres text;
  s record; k text; ordre text; prelude text; partie text; attendu text; rendu text; accepte boolean; code_recu text;
  message text; ok boolean;
  erreur text;
  migration boolean := to_regprocedure('public.fichier_designe(text)') is not null;
  verdicts jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai supprime des lignes et ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
  select ca.cabinet_id into cabinet from cabinet_admins ca where ca.user_id = chef and ca.role = 'comptable_en_chef'
   order by ca.cabinet_id limit 1;
  if cabinet is null or exists (select 1 from cabinet_admins where user_id = client)
     or exists (select 1 from super_admins where user_id = client)
     or not exists (select 1 from super_admins where user_id = chef)
     or not exists (select 1 from cabinet_admins where user_id = comptable and cabinet_id = cabinet and role = 'comptable')
     or exists (select 1 from super_admins where user_id = comptable)
     or exists (select 1 from auth.users where id = second) then
    raise exception 'ESSAI_IMPOSSIBLE : jeu de départ introuvable, ou comptes rattachés autrement qu''attendu';
  end if;

  -- Une mutation altère l'objet réel : son texte lu au catalogue (sous un chemin vide, qui nomme le schéma de chaque fonction),
  -- un fragment remplacé. Introuvable, le fragment fait lever : la mutation tombe, au lieu de passer pour un contrôle qui mord.
  create function pg_temp.muter_la_policy(p_de text, p_vers text) returns text language plpgsql as $m$
  declare
    chemin text := current_setting('search_path');
    d text;
  begin
    perform set_config('search_path', '', true);
    select regexp_replace(pg_get_expr(p.polqual, p.polrelid), '[[:space:]]+', ' ', 'g') into d from pg_policy p
     where p.polrelid = 'storage.objects'::regclass and p.polname = 'pieces_storage_orphelin_du_deposant';
    perform set_config('search_path', chemin, true);
    if d is null or position(p_de in d) = 0 then
      raise exception 'MUTATION_SANS_PRISE : %', p_de;
    end if;
    execute format('alter policy pieces_storage_orphelin_du_deposant on storage.objects using (%s)', replace(d, p_de, p_vers));
    return 'mutée';
  end
  $m$;
  create function pg_temp.muter_la_fonction(p_de text, p_vers text) returns text language plpgsql as $m$
  declare
    d text := pg_get_functiondef('public.fichier_designe(text)'::regprocedure);
  begin
    if position(p_de in d) = 0 then
      raise exception 'MUTATION_SANS_PRISE : %', p_de;
    end if;
    execute replace(d, p_de, p_vers);
    return 'mutée';
  end
  $m$;
  -- La case « Dossier » d'un accès, cochée dès que la base la porte (B6a) : depuis B6c (`lectures_du_client_resserrees`), la
  -- lecture du seau ne rend à un accès sans elle que ses propres dépôts (et son orphelin du quart d'heure), et la suppression de
  -- l'API relit l'objet sous elle ; la case cochée, la policy du déposant reste la seule juge de ce qui se retire.
  create function pg_temp.cocher_la_case_dossier(p_acces text) returns text language plpgsql as $c$
  begin
    if not exists (select 1 from pg_attribute a where a.attrelid = 'public.memberships'::regclass and a.attname = 'droit_dossier'
                    and not a.attisdropped) then
      return 'sans case';
    end if;
    execute format('update public.memberships set droit_dossier = true where id = %L', p_acces);
    return 'cochée';
  end
  $c$;
  -- Le prédicat de la policy, tel que le catalogue le porte, jugé sur une ligne CONSTRUITE (hors de la table : ses policies de
  -- lecture ne s'y appliquent pas, et le prédicat se juge seul), sous la session de l'appelant.
  create function pg_temp.predicat_sur(p_nom text) returns text language plpgsql as $f$
  declare
    chemin text := current_setting('search_path');
    q text; r text;
  begin
    perform set_config('search_path', '', true);
    select pg_get_expr(p.polqual, p.polrelid) into q from pg_policy p
     where p.polrelid = 'storage.objects'::regclass and p.polname = 'pieces_storage_orphelin_du_deposant';
    perform set_config('search_path', chemin, true);
    execute format('select (%s)::text from (select ''pieces''::text, $1, (select auth.uid())::text, now()) as objects(bucket_id, name, owner_id, created_at)', q)
      into r using p_nom;
    return coalesce(r, 'nul');
  end
  $f$;

  ids := jsonb_build_object('CLIENT', client, 'CHEF', chef, 'CAB', cabinet, 'SECOND', second, 'COMPTABLE', comptable,
    'DA', 'de90a000-0000-4000-8000-0000000000a1', 'DB', 'de90a000-0000-4000-8000-0000000000b1',
    'ACCES1', 'de90a000-0000-4000-8000-0000000000c1', 'ACCES2', 'de90a000-0000-4000-8000-0000000000c2',
    'ACCES3', 'de90a000-0000-4000-8000-0000000000c3',
    'PD', 'de90a000-0000-4000-8000-000000000f01', 'PL', 'de90a000-0000-4000-8000-000000000f02',
    'PF', 'de90a000-0000-4000-8000-000000000f03', 'PC', 'de90a000-0000-4000-8000-000000000f04',
    'DD', 'de90a000-0000-4000-8000-000000000d01');

  select string_agg(n::text, '/') into avant from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from cabinet_admins)),
    ((select count(*) from dossier_assignations)), ((select count(*) from pieces)), ((select count(*) from documents_divers)),
    ((select count(*) from ecritures_brouillon)), ((select count(*) from storage.objects)), ((select count(*) from auth.users))
  ) as t(n);

  begin
    for s in select * from (values
      ('j1', 'jeu', 'les dossiers jetables A et B du cabinet du chef, un second compte, et trois accès : le client à A, le second à A et à B', 'proprietaire', null,
        $q$insert into dossiers (id, nom, cabinet_id) values ('{DA}', 'ESSAI DEPOT A', '{CAB}'), ('{DB}', 'ESSAI DEPOT B', '{CAB}')
          §§ insert into auth.users (id, email) values ('{SECOND}', 'essai-depot-second@exemple.invalid')
          §§ insert into memberships (id, user_id, dossier_id, role, email) values
               ('{ACCES1}', '{CLIENT}', '{DA}', 'client', 'essai-depot-client@exemple.invalid'),
               ('{ACCES2}', '{SECOND}', '{DA}', 'client', 'essai-depot-second@exemple.invalid'),
               ('{ACCES3}', '{SECOND}', '{DB}', 'client', 'essai-depot-second@exemple.invalid')$q$, 'OK', null),
      ('j1b', 'jeu', 'la case « Dossier » des trois accès, dès que la base la porte (B6a) : la policy du déposant seule juge de ce qui se retire', 'proprietaire', null,
        $q$select pg_temp.cocher_la_case_dossier('{ACCES1}') §§ select pg_temp.cocher_la_case_dossier('{ACCES2}') §§ select pg_temp.cocher_la_case_dossier('{ACCES3}')$q$, 'OK', null),
      ('j2', 'jeu', 'les lignes de A : une pièce, une pièce et sa version lisible, une pièce que la validation figera, un document', 'proprietaire', null,
        $q$insert into pieces (id, dossier_id, storage_path, nom_fichier, lisible_path, storage_hash) values
            ('{PD}', '{DA}', '{DA}/1764600000001-designe.pdf', 'designe.pdf', null, repeat('1', 64)),
            ('{PL}', '{DA}', '{DA}/1764600000020-original.xml', 'original.xml', '{DA}/1764600000002-lisible.pdf', repeat('2', 64)),
            ('{PF}', '{DA}', '{DA}/1764600000006-fige.pdf', 'fige.pdf', null, repeat('3', 64))
          §§ insert into documents_divers (id, dossier_id, storage_path, nom_fichier, categorie) values
            ('{DD}', '{DA}', '{DA}/1764600000003-document.pdf', 'document.pdf', 'autre')$q$, 'OK', null),
      ('j3', 'jeu', 'l''écriture validée qui cite la pièce PF (le réglage que pose valider_exercice, le temps de l''insertion)', 'proprietaire', null,
        $q$select set_config('jd.validation_exercice', '{DA}', true)
          §§ insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, piece_id, valide_le, journal_code, numero_ecriture, piece_ref, piece_date, compte_lib) values
            ('{DA}', '2025-03-10', '606100', 'ESSAI DEPOT achat', 100, 'debit', 'validee', '{PF}', now(), 'AC', 1, 'F1', '2025-03-10', 'Achats'),
            ('{DA}', '2025-03-10', '512000', 'ESSAI DEPOT achat', 100, 'credit', 'validee', '{PF}', now(), 'AC', 1, 'F1', '2025-03-10', 'Banque')
          §§ select set_config('jd.validation_exercice', '', true)$q$, 'OK', null),
      ('j4', 'jeu', 'les fichiers du seau, déposés à l''instant (sauf deux), leurs propriétaires tels que l''API les pose', 'proprietaire', null,
        $q$insert into storage.objects (bucket_id, name, owner, owner_id, created_at, metadata)
           select 'pieces', f.nom, f.qui, f.qui::text, now() - f.age, '{"size": 1000, "mimetype": "application/pdf"}'::jsonb
             from (values
               ('{DA}/1764600000000-orphelin.pdf', '{CLIENT}'::uuid, interval '0'),
               ('{DA}/1764600000001-designe.pdf', '{CLIENT}'::uuid, interval '0'),
               ('{DA}/1764600000002-lisible.pdf', '{CLIENT}'::uuid, interval '0'),
               ('{DA}/1764600000003-document.pdf', '{CLIENT}'::uuid, interval '0'),
               ('{DA}/1764600000004-autre_compte.pdf', '{SECOND}'::uuid, interval '0'),
               ('{DB}/1764600000005-autre_dossier.pdf', '{CLIENT}'::uuid, interval '0'),
               ('{DA}/1764600000006-fige.pdf', '{CLIENT}'::uuid, interval '0'),
               ('{DA}/1764600000007-ancien.pdf', '{CLIENT}'::uuid, interval '16 minutes'),
               ('{DA}/sous/1764600000008-sous_dossier.pdf', '{CLIENT}'::uuid, interval '0'),
               ('{DA}/orphelin-hors-forme.pdf', '{CLIENT}'::uuid, interval '0'),
               ('{DA}/1764600000009-sans_proprietaire.pdf', null::uuid, interval '0'),
               ('{DA}/1764600000010-propose.pdf', '{CLIENT}'::uuid, interval '0'),
               ('{DA}/1764600000011-a_la_limite.pdf', '{CLIENT}'::uuid, interval '14 minutes')) f(nom, qui, age)$q$, 'OK', null),

      ('1', 'controle', 'le client retire SON fichier qu''aucune ligne ne désigne (le contrôle positif)', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000000-orphelin.pdf' returning 1) select count(*)::text from d$q$, 'OK', '1'),
      ('2', 'controle', 'pas le fichier qu''une pièce désigne', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000001-designe.pdf' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('3', 'controle', 'ni la version lisible d''une pièce', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000002-lisible.pdf' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('4', 'controle', 'ni le fichier d''un document divers', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000003-document.pdf' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('5', 'controle', 'pas le fichier d''un autre compte du même dossier', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000004-autre_compte.pdf' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('6', 'controle', 'que cet autre compte retire, lui (le contrôle positif)', 'second', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000004-autre_compte.pdf' returning 1) select count(*)::text from d$q$, 'OK', '1'),
      ('7', 'controle', 'pas son fichier dans un dossier dont il n''est pas membre', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DB}/1764600000005-autre_dossier.pdf' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('8', 'controle', 'pas un fichier figé (une écriture validée cite sa pièce)', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000006-fige.pdf' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('9', 'controle', 'que le super-administrateur ne retire pas non plus : la nouvelle policy ne défait rien de fichier_fige', 'chef', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000006-fige.pdf' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('10', 'controle', 'pas un fichier déposé il y a seize minutes', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000007-ancien.pdf' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('11', 'controle', 'celui d''il y a quatorze minutes, si (le contrôle positif de la borne)', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000011-a_la_limite.pdf' returning 1) select count(*)::text from d$q$, 'OK', '1'),
      ('12', 'controle', 'pas un chemin hors de la forme du dépôt : un sous-dossier', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/sous/1764600000008-sous_dossier.pdf' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('13', 'controle', 'ni un nom sans horodatage', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/orphelin-hors-forme.pdf' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('14', 'controle', 'pas un fichier sans propriétaire (déposé sous la clé de service)', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000009-sans_proprietaire.pdf' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('15', 'controle', 'le client écrit la ligne de sa pièce (le dépôt dont la réponse se serait perdue) : son retrait ne prend plus le fichier', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true)
          §§ insert into pieces (id, dossier_id, uploaded_by, source, storage_path, storage_hash, nom_fichier, type_piece, statut) values
             ('{PC}', '{DA}', '{CLIENT}', 'upload', '{DA}/1764600000010-propose.pdf', repeat('4', 64), 'propose.pdf', 'achat', 'a_valider') returning statut
          §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000010-propose.pdf' returning 1) select '{RENDU}/' || count(*) from d$q$, 'OK', 'a_valider/0'),
      ('16', 'controle', 'un lot sur tout le préfixe de A : seuls ses fichiers que rien ne désigne, déposés depuis moins d''un quart d''heure, partent', 'client', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name like '{DA}/%' returning name) select string_agg(name, ',' order by name collate "C") from d$q$,
        'OK', '{DA}/1764600000000-orphelin.pdf,{DA}/1764600000010-propose.pdf,{DA}/1764600000011-a_la_limite.pdf'),
      ('17', 'controle', 'son accès au dossier retiré, rien', 'client',
        $p$delete from memberships where id = 'de90a000-0000-4000-8000-0000000000c1'$p$,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name like '{DA}/%' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('18', 'controle', 'sans le réglage de l''API, le stockage le refuse à lui aussi : la protection de la plateforme s''applique avant', 'client', null,
        $q$with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000000-orphelin.pdf' returning 1) select count(*)::text from d$q$,
        '42501', 'Direct deletion from storage tables is not allowed. Use the Storage API instead.'),
      ('19', 'controle', 'un compte rattaché à rien : rien', 'inconnu', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name like '{DA}/%' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('20', 'controle', 'l''anonyme : rien', 'anon', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name like '{DA}/%' returning 1) select count(*)::text from d$q$, 'OK', '0'),
      ('21', 'controle', 'le cabinet comme avant : le super-administrateur retire l''orphelin du client et le fichier de l''autre compte', 'chef', null,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name in ('{DA}/1764600000000-orphelin.pdf', '{DA}/1764600000004-autre_compte.pdf') returning 1) select count(*)::text from d$q$, 'OK', '2'),
      ('22', 'controle', 'le membre de l''équipe affecté au dossier : l''orphelin, pas le fichier figé', 'comptable',
        $p$insert into dossier_assignations (dossier_id, user_id) values ('de90a000-0000-4000-8000-0000000000a1', '3e3b0000-0000-4000-8000-000000000001')$p$,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000000-orphelin.pdf' returning 1) select count(*)::text from d
          §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000006-fige.pdf' returning 1) select '{RENDU}/' || count(*) from d$q$, 'OK', '1/0'),
      ('23', 'controle', 'fichier_designe, au client : vrai pour la pièce, la version lisible et le document, faux pour son orphelin', 'client', null,
        $q$select fichier_designe('{DA}/1764600000001-designe.pdf')::text || '/' || fichier_designe('{DA}/1764600000002-lisible.pdf')::text
            || '/' || fichier_designe('{DA}/1764600000003-document.pdf')::text || '/' || fichier_designe('{DA}/1764600000000-orphelin.pdf')::text$q$, 'OK', 'true/true/true/false'),
      ('24', 'controle', 'fichier_designe : nul à un compte rattaché à rien, sans rien lever', 'inconnu', null,
        $q$select coalesce(fichier_designe('{DA}/1764600000001-designe.pdf')::text, 'nul')$q$, 'OK', 'nul'),
      ('24b', 'controle', 'fichier_designe, au client : nul pour un chemin qui ne commence pas par un dossier, et pour un chemin nul', 'client', null,
        $q$select coalesce(fichier_designe('essai-sans-dossier/1764600000001-designe.pdf')::text, 'nul') || '/' || coalesce(fichier_designe(null)::text, 'nul')$q$, 'OK', 'nul/nul'),
      ('25', 'controle', 'fichier_designe, au chef : vrai pour le fichier figé', 'chef', null,
        $q$select fichier_designe('{DA}/1764600000006-fige.pdf')::text$q$, 'OK', 'true'),
      ('26', 'controle', 'le prédicat de la policy, lu au catalogue, sur un chemin dont le premier segment n''est pas un UUID : faux, sans lever', 'client', null,
        $q$select pg_temp.predicat_sur('essai-sans-dossier/1764600000000-orphelin.pdf') || '/' || pg_temp.predicat_sur('{DA}/1764600000000-orphelin.pdf')$q$, 'OK', 'false/true'),
      ('27', 'controle', 'le prédicat seul, pour un compte du cabinet propriétaire d''un fichier du dossier sans en être membre (le super-administrateur) : faux — il passe par la policy du cabinet, pas par celle du déposant', 'chef', null,
        $q$select pg_temp.predicat_sur('{DA}/1764600000012-du_cabinet.pdf')$q$, 'OK', 'false'),

      ('M1', 'mutation', 'la policy sans le propriétaire : le contrôle 5 tombe', 'client',
        $p$select pg_temp.muter_la_policy('(owner_id = ( SELECT (auth.uid())::text AS uid)) AND ', '')$p$,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000004-autre_compte.pdf' returning 1) select count(*)::text from d$q$, 'OK', '1'),
      ('M2', 'mutation', 'la policy sans la désignation : le contrôle 2 tombe', 'client',
        $p$select pg_temp.muter_la_policy(' AND (NOT public.fichier_designe(name))', '')$p$,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000001-designe.pdf' returning 1) select count(*)::text from d$q$, 'OK', '1'),
      ('M3', 'mutation', 'la policy sans la borne de temps : le contrôle 10 tombe', 'client',
        $p$select pg_temp.muter_la_policy('(created_at > (now() - ''00:15:00''::interval)) AND ', '')$p$,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000007-ancien.pdf' returning 1) select count(*)::text from d$q$, 'OK', '1'),
      ('M4', 'mutation', 'la policy sans la forme du dépôt : le contrôle 12 tombe', 'client',
        $p$select pg_temp.muter_la_policy('/[0-9]{1,20}-[A-Za-z0-9._]*$', '/')$p$,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/sous/1764600000008-sous_dossier.pdf' returning 1) select count(*)::text from d$q$, 'OK', '1'),
      ('M5', 'mutation', 'la policy sans l''appartenance au dossier : le contrôle 27 tombe', 'chef',
        $p$select pg_temp.muter_la_policy(' AND (m.user_id = ( SELECT auth.uid() AS uid))', '')$p$,
        $q$select pg_temp.predicat_sur('{DA}/1764600000012-du_cabinet.pdf')$q$, 'OK', 'true'),
      ('M6', 'mutation', 'la fonction sans la version lisible : le contrôle 3 tombe', 'client',
        $p$select pg_temp.muter_la_fonction('or exists (select 1 from public.pieces p where p.lisible_path = p_chemin)', '')$p$,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000002-lisible.pdf' returning 1) select count(*)::text from d$q$, 'OK', '1'),
      ('M7', 'mutation', 'la fonction sans les documents : le contrôle 4 tombe', 'client',
        $p$select pg_temp.muter_la_fonction('or exists (select 1 from public.documents_divers d where d.storage_path = p_chemin)', '')$p$,
        $q$select set_config('storage.allow_delete_query', 'true', true) §§ with d as (delete from storage.objects where bucket_id = 'pieces' and name = '{DA}/1764600000003-document.pdf' returning 1) select count(*)::text from d$q$, 'OK', '1'),
      ('M8', 'mutation', 'la fonction qui répond à tous : le contrôle 24 tombe', 'inconnu',
        $p$select pg_temp.muter_la_fonction('when not (public.admin_du_dossier(', 'when false and not (public.admin_du_dossier(')$p$,
        $q$select coalesce(fichier_designe('{DA}/1764600000001-designe.pdf')::text, 'nul')$q$, 'OK', 'true')
    ) as x(num, genre, controle, qui, prelude, ordre, code, attendu)
    loop
      -- Sans la migration : une seule ligne, le défaut rejoué, après le jeu.
      if not migration and s.genre <> 'jeu' then
        continue;
      end if;
      ordre := s.ordre;
      prelude := s.prelude;
      attendu := s.attendu;
      for k in select jsonb_object_keys(ids) loop
        ordre := replace(ordre, '{' || k || '}', ids ->> k);
        attendu := replace(attendu, '{' || k || '}', ids ->> k);
      end loop;
      accepte := false; code_recu := null; message := null; rendu := null;
      begin
        -- Le prélude, en propriétaire : une mutation, ou l'état d'une étape, dans la sous-transaction de l'étape.
        if prelude ~* '^\s*select' then
          execute prelude into rendu;
        elsif prelude is not null then
          execute prelude;
        end if;
        if s.qui = 'anon' then
          set local role anon;
          perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
        elsif s.qui in ('inconnu', 'client', 'second', 'chef', 'comptable') then
          set local role authenticated;
          perform set_config('request.jwt.claims', json_build_object('sub',
            case s.qui when 'inconnu' then inconnu when 'chef' then chef when 'second' then second when 'comptable' then comptable
                       else client end, 'role', 'authenticated')::text, true);
        else
          perform set_config('request.jwt.claims', '', true);
        end if;
        rendu := null;
        foreach partie in array string_to_array(ordre, '§§') loop
          partie := replace(partie, '{RENDU}', coalesce(rendu, ''));
          if partie ~* '^\s*(insert|update)' and partie !~* 'returning' then
            execute partie;
          else
            execute partie into rendu;
          end if;
        end loop;
        accepte := true;
        if s.genre in ('controle', 'mutation') then
          raise exception 'ANNULATION_ESSAI';
        end if;
      exception when others then code_recu := sqlstate; message := sqlerrm;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      perform set_config('storage.allow_delete_query', '', true);
      perform set_config('jd.validation_exercice', '', true);
      ok := case
        when s.code = 'OK' then accepte and (attendu is null or coalesce(rendu, '') = attendu)
        else not accepte and code_recu = s.code and message like attendu
      end;
      if s.genre = 'jeu' and not ok then
        raise exception 'ESSAI_IMPOSSIBLE : le jeu % n''a pas pu être posé (% %)', s.num, code_recu, message;
      end if;
      if s.genre <> 'jeu' then
        verdicts := verdicts || jsonb_build_object('controle', s.num || '. ' || s.controle, 'genre', s.genre,
          'observe', case when accepte then 'accepté : ' || coalesce(rendu, '—') else coalesce(code_recu, '?') || ' ' || coalesce(message, '') end,
          'ok', ok);
      end if;
    end loop;

    -- Sans la migration : le défaut, rejoué sur le jeu posé — le client ne retire pas son propre fichier qu'aucune ligne ne
    -- désigne ; ni ligne rendue, ni erreur.
    if not migration then
      accepte := false; code_recu := null; message := null; rendu := null;
      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
        perform set_config('storage.allow_delete_query', 'true', true);
        with d as (delete from storage.objects where bucket_id = 'pieces'
                     and name = (ids ->> 'DA') || '/1764600000000-orphelin.pdf' returning 1)
        select count(*)::text into rendu from d;
        accepte := true;
        raise exception 'ANNULATION_ESSAI';
      exception when others then code_recu := sqlstate; message := sqlerrm;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      perform set_config('storage.allow_delete_query', '', true);
      verdicts := verdicts || jsonb_build_object('controle', '0. EN ATTENTE de la migration orphelin_du_depot_du_client : le défaut, rejoué — le client ne retire pas son propre fichier qu''aucune ligne ne désigne (aucune ligne rendue, aucune erreur)',
        'genre', 'controle', 'observe', case when accepte then 'accepté : ' || coalesce(rendu, '—') else coalesce(code_recu, '?') || ' ' || coalesce(message, '') end,
        'ok', accepte and rendu = '0');
    end if;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception
    when sqlstate 'P0001' then if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then erreur := sqlerrm; end if;
    when others then erreur := sqlstate || ' ' || sqlerrm;
  end;
  reset role;

  select string_agg(n::text, '/') into apres from (values
    ((select count(*) from dossiers)), ((select count(*) from memberships)), ((select count(*) from cabinet_admins)),
    ((select count(*) from dossier_assignations)), ((select count(*) from pieces)), ((select count(*) from documents_divers)),
    ((select count(*) from ecritures_brouillon)), ((select count(*) from storage.objects)), ((select count(*) from auth.users))
  ) as t(n);
  verdicts := verdicts || jsonb_build_object('controle', '99. l''essai s''est joué jusqu''au bout, et rien n''est resté en base', 'genre', 'controle',
    'observe', coalesce(erreur || ' — ', '') || case when avant = apres then 'rien de resté' else 'des lignes sont restées' end,
    'ok', erreur is null and avant = apres);
  perform set_config('essai.depot_orphelin_du_client', verdicts::text, true);
end
$essai$;

select x.genre, x.controle, x.verdict, x.observe from (
  select v.genre, v.controle, case when v.genre = 'mutation' then case when v.ok then 'mord' else '*** NE MORD PAS ***' end
                                   else case when v.ok then 'ok' else '*** EN FAUTE ***' end end as verdict, v.observe
  from jsonb_to_recordset(current_setting('essai.depot_orphelin_du_client')::jsonb) as v(controle text, genre text, ok boolean, observe text)
) x
order by x.genre desc, (regexp_match(x.controle, '^M?(\d+)'))[1]::int, x.controle;
