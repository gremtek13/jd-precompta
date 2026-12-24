-- L'EMPREINTE UNIQUE AU DOSSIER : DEUX DÉPÔTS DU MÊME FICHIER AU MÊME INSTANT NE FONT QU'UNE PIÈCE (la préparée n° 72
-- `empreinte_unique_au_dossier`, COURSES-BASE-Q1 (A), préparée le 24/12/2026, pas appliquée :
-- supabase/preparees/20261224130000_empreinte_unique_au_dossier.sql ; son retour : supabase/preparees/retour/) — SUR UNE RÉPLIQUE
-- SEULEMENT, par psql (`-f`, sans `-1` : le fichier ouvre et ANNULE sa propre transaction, et trois sessions de plus, par dblink,
-- sèment, déposent, valident et retirent des dossiers jetables et un schéma jetable). À rejouer après toute migration qui touche
-- `pieces`, `documents_divers`, leurs contraintes uniques ou leurs policies d'insertion. Le récit : HISTORIQUE.md, « 24/12/2026 —
-- COURSES-BASE-Q1 : L'EMPREINTE UNIQUE AU DOSSIER ».
--
-- LA COURSE se joue ici à DEUX SESSIONS, ce qu'un essai d'une seule session ne sait pas faire : le chef du cabinet du dossier
-- `test`, sous la RLS dans les deux (`authenticated`, ses claims), dépose le même fichier — la même empreinte, sous deux clés du
-- stockage, comme deux onglets — dans un même dossier jetable (préfixe `e5e5e000-0000-4000-8000`, du cabinet de `test`) ; la
-- session A écrit sans valider, la session B écrit à son tour, puis A valide (ou annule) et B finit.
--   1. LE CATALOGUE : les deux contraintes, uniques, immédiates, `nulls distinct`, sur (dossier_id, storage_hash), leurs index
--      valides, leur commentaire.
--   2. LA COURSE DES PIÈCES : B attend A (`pg_blocking_pids`), puis reçoit 23505 au nom de `pieces_empreinte_unique_au_dossier` —
--      une pièce, pas deux.
--   3. LA COURSE DES DOCUMENTS : de même, sous `documents_divers_empreinte_unique_au_dossier` — un document.
--   4. A ANNULE : B attend A, puis écrit — une pièce, celle de B : la contrainte ne perd pas un dépôt quand le premier échoue.
--   5. CE QUI RESTE PERMIS, d'une seule session, chaque geste défait : la même empreinte dans deux dossiers ; deux pièces sans
--      empreinte ; une pièce et un document d'une même empreinte (deux tables, que la contrainte ne joint pas : la migration le dit).
--   6. LA MISE À JOUR : une pièce, ou un document, qui reçoit l'empreinte d'un autre du dossier, 23505 ; la sienne, rien.
--   7. LE DÉPÔT DU CLIENT (son fichier d'abord, à son nom, comme l'API du stockage le pose) : un fichier neuf passe, celui que le
--      cabinet a déjà déposé reçoit 23505 au nom de la contrainte, pas 42501 — le refus ne se masque pas, et le client n'apprend
--      rien que `doublon_au_depot` ne lui dise déjà.
--   8. LE TÉMOIN : une table jetable qui porte la contrainte telle que la base la rend (`pg_get_constraintdef`) rejoue la course,
--      les deux dossiers et les deux empreintes nulles comme les tables du dossier ; les mutations ne changent que ce texte.
--   M1 à M4, QUATRE MUTATIONS qui doivent mordre, chacune sur une table jetable : M1 sans la contrainte (B n'attend rien, deux
--      lignes), M2 la contrainte différée (B n'attend rien à son insertion : le refus ne tomberait qu'à la validation, qu'aucun
--      chemin ne lit), M3 l'empreinte seule (deux dossiers se heurtent), M4 `nulls not distinct` (deux empreintes nulles se
--      heurtent).
--   99. RIEN N'EST RESTÉ des dossiers jetables (la cascade) ni du schéma jetable, que la session de semis retire à la fin ; ce
--      qu'une partie interrompue aurait laissé, elle le retire d'abord, et une erreur en cours de partie le retire avant d'être
--      redite (ESSAI_INTERROMPU).
-- Sans la migration, une ligne EN ATTENTE, qui joue la course 2 et dit ce qu'elle a vu (deux pièces : la course établie), puis la
-- 99. Il refuse de se jouer sans le rôle `proprietaire`, que toute réplique porte, ou sans l'extension dblink parmi celles que le
-- serveur offre ; il la crée dans un schéma à lui, dans sa propre transaction, annulée à la fin : ni l'extension ni le schéma ne
-- restent. Le bilan : `EMPREINTE UNIQUE AU DOSSIER : n contrôles · f en faute · m mutations sur 4 mordent`.
\set ON_ERROR_STOP on
set client_min_messages = warning;
begin;
do $garde$ begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai sème et retire des dossiers par trois sessions de plus ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
  if not exists (select 1 from pg_available_extensions where name = 'dblink') then
    raise exception 'ESSAI_SANS_DBLINK : la course demande deux sessions, donc l''extension dblink, que ce serveur n''offre pas : rien n''est écrit.';
  end if;
  if exists (select 1 from pg_extension where extname = 'dblink') then
    raise exception 'ESSAI_DBLINK_DEJA_LA : l''extension dblink est déjà dans cette base ; l''essai la crée dans un schéma à lui et la retire : rien n''est écrit.';
  end if;
end $garde$;
create schema essai_empreinte_x;
create extension dblink schema essai_empreinte_x;
set local search_path = public, essai_empreinte_x;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  jetables constant text[] := array['e5e5e000-0000-4000-8000-0000000000d1', 'e5e5e000-0000-4000-8000-0000000000d2',
    'e5e5e000-0000-4000-8000-0000000000d3', 'e5e5e000-0000-4000-8000-0000000000d4', 'e5e5e000-0000-4000-8000-0000000000d5',
    'e5e5e000-0000-4000-8000-0000000000d6'];
  acces_client constant text := 'e5e5e000-0000-4000-8000-0000000000a6';
  cp constant text := 'pieces_empreinte_unique_au_dossier';
  cd constant text := 'documents_divers_empreinte_unique_au_dossier';
  connexion text := format('host=%s port=%s dbname=%s user=%s application_name=essai_empreinte',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user);
  claims_chef text := json_build_object('sub', chef, 'role', 'authenticated')::text;
  claims_client text := json_build_object('sub', client, 'role', 'authenticated')::text;
  -- La fonction que A et B appellent : l'insertion, sous le rôle de la session, et son issue — « ok », ou le code et la
  -- contrainte d'un refus, que la transaction de la session survit (le refus reste dans sa sous-transaction).
  inserer constant text := $cr$create function pg_temp.inserer(p_sql text) returns text language plpgsql as $f$
    declare etat text; contrainte text;
    begin
      execute p_sql;
      return 'ok';
    exception when others then
      get stacked diagnostics etat = returned_sqlstate, contrainte = constraint_name;
      return etat || '|' || coalesce(contrainte, '');
    end $f$; grant execute on function pg_temp.inserer(text) to authenticated$cr$;
  posees integer;
  etat text;
  definition text;
  scenarios jsonb;
  sequences jsonb;
  sc jsonb;
  d text;
  h text;
  pid_a integer;
  pid_b integer;
  bloque boolean;
  bloqueurs text;
  r_a text;
  r_b text;
  commit_b text;
  lignes integer;
  detail text;
  issue text;
  st text;
  ok boolean;
  mord boolean;
  restes text;
  erreur text;
  verdicts jsonb := '[]'::jsonb;
  nb_mutations integer := 0;
  nb_mordent integer := 0;
  -- Les gabarits d'une insertion : une pièce, un document (le chef, sous la RLS), une ligne d'une table jetable.
  piece constant text := 'insert into public.pieces (dossier_id, storage_path, nom_fichier, storage_hash) values (%L, %L, %L, %s)';
  document constant text := 'insert into public.documents_divers (dossier_id, storage_path, nom_fichier, categorie, storage_hash) values (%L, %L, %L, ''autre'', %s)';
  jetable constant text := 'insert into essai_empreinte_t.%I (dossier_id, storage_hash) values (%L, %s)';
begin
  select count(*) into posees from pg_constraint c
   where ((c.conrelid = 'public.pieces'::regclass and c.conname = cp) or (c.conrelid = 'public.documents_divers'::regclass and c.conname = cd))
     and c.contype = 'u' and not c.condeferrable and pg_get_constraintdef(c.oid) = 'UNIQUE (dossier_id, storage_hash)';
  etat := case when posees = 2 then 'posee'
               when not exists (select 1 from pg_constraint c where c.conname in (cp, cd)) then 'attente' end;
  if etat is null then
    perform set_config('essai.empreinte', jsonb_build_array(jsonb_build_object('controle',
      '0. les deux contraintes de la n° 72, ou aucune', 'ok', false, 'observe', 'posées telles que la migration les écrit : ' || posees, 'morsure', ''))::text, true);
    return;
  end if;
  select pg_get_constraintdef(c.oid) into definition from pg_constraint c where c.conrelid = 'public.pieces'::regclass and c.conname = cp;

  -- Les trois sessions : le semis et le retrait (le super-utilisateur, hors de la RLS, chaque instruction validée d'elle-même),
  -- puis A et B, qui déposent.
  perform dblink_connect('emp_semis', connexion);
  perform dblink_connect('emp_a', connexion);
  perform dblink_connect('emp_b', connexion);
  perform dblink_exec(c, 'set client_min_messages = warning') from unnest(array['emp_semis', 'emp_a', 'emp_b']) c;
  perform dblink_exec(c, inserer) from unnest(array['emp_a', 'emp_b']) c;
  select x.pid into pid_a from dblink('emp_a', 'select pg_backend_pid()') as x(pid integer);
  select x.pid into pid_b from dblink('emp_b', 'select pg_backend_pid()') as x(pid integer);
  -- Ce qu'une partie interrompue aurait laissé, retiré d'abord : les dossiers jetables (la cascade), le schéma jetable.
  perform dblink_exec('emp_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));
  perform dblink_exec('emp_semis', 'drop schema if exists essai_empreinte_t cascade');

  begin
    -- La graine, validée par la session de semis : six dossiers jetables du cabinet de `test`, l'accès du client d'essai au
    -- sixième, le schéma des tables jetables.
    perform dblink_exec('emp_semis', format($q$begin;
      insert into dossiers (id, nom, cabinet_id) select j::uuid, 'ESSAI EMPREINTE ' || n, %2$L::uuid from unnest(%1$L::text[]) with ordinality as t(j, n);
      insert into memberships (id, user_id, dossier_id, role, email) values (%3$L, %4$L, %5$L, 'client', 'essai-empreinte@example.test');
      create schema essai_empreinte_t;
      commit;$q$, jetables, cabinet, acces_client, client, jetables[6]));

    if etat = 'attente' then
      scenarios := jsonb_build_array(jsonb_build_object('n', '0. EN ATTENTE de la préparée n° 72 empreinte_unique_au_dossier — la course jouée sans la contrainte',
        'genre', 'attente', 'cible', 'public.pieces', 'rls', true, 'dossier', jetables[1], 'hash', repeat('2', 64),
        'a', format(piece, jetables[1], jetables[1] || '/essai-empreinte-a.pdf', 'essai-empreinte.pdf', quote_literal(repeat('2', 64))),
        'b', format(piece, jetables[1], jetables[1] || '/essai-empreinte-b.pdf', 'essai-empreinte.pdf', quote_literal(repeat('2', 64))),
        'issue_a', 'commit'));
      sequences := '[]'::jsonb;
    else
      -- ══ 1. Le catalogue ══
      verdicts := verdicts || jsonb_build_object('controle',
        '1. les deux contraintes uniques, immédiates, nulls distinct, sur (dossier_id, storage_hash), leurs index valides, leur commentaire',
        'observe', (select string_agg(c.conname || ' ' || pg_get_constraintdef(c.oid) || ' ' || c.condeferrable || ' ' || i.indisvalid
                                      || ' ' || i.indnullsnotdistinct || ' ' || (obj_description(c.oid, 'pg_constraint') is not null), ' ; ' order by c.conname)
                      from pg_constraint c join pg_index i on i.indexrelid = c.conindid where c.conname in (cp, cd)),
        'ok', (select count(*) = 2 from pg_constraint c join pg_index i on i.indexrelid = c.conindid
                where c.conname in (cp, cd) and c.contype = 'u' and not c.condeferrable and i.indisunique and i.indisvalid
                  and not i.indnullsnotdistinct and obj_description(c.oid, 'pg_constraint') like 'COURSES-BASE-Q1 (A)%'),
        'morsure', '');
      -- Les tables jetables : le témoin, à la définition que la base rend, et les quatre mutations de ce seul texte.
      perform dblink_exec('emp_semis', format('create table essai_empreinte_t.%I (id uuid primary key default gen_random_uuid(), dossier_id uuid not null, storage_hash text%s)',
          t.nom, case when t.def is null then '' else ', constraint ' || t.nom || '_empreinte ' || t.def end))
        from (values ('t0', definition), ('t1', null),
                     ('t2', definition || ' DEFERRABLE INITIALLY DEFERRED'),
                     ('t3', replace(definition, '(dossier_id, storage_hash)', '(storage_hash)')),
                     ('t4', replace(definition, 'UNIQUE (', 'UNIQUE NULLS NOT DISTINCT ('))) as t(nom, def);
      scenarios := jsonb_build_array(
        jsonb_build_object('n', '2. la course des pièces : B attend A, puis 23505 au nom de pieces_empreinte_unique_au_dossier — une pièce',
          'genre', 'controle', 'cible', 'public.pieces', 'rls', true, 'dossier', jetables[1], 'hash', repeat('2', 64),
          'a', format(piece, jetables[1], jetables[1] || '/essai-empreinte-a.pdf', 'essai-empreinte.pdf', quote_literal(repeat('2', 64))),
          'b', format(piece, jetables[1], jetables[1] || '/essai-empreinte-b.pdf', 'essai-empreinte.pdf', quote_literal(repeat('2', 64))),
          'issue_a', 'commit', 'lignes', 1, 'bloque', true, 'issue_b', '23505|' || cp),
        jsonb_build_object('n', '3. la course des documents : B attend A, puis 23505 au nom de documents_divers_empreinte_unique_au_dossier — un document',
          'genre', 'controle', 'cible', 'public.documents_divers', 'rls', true, 'dossier', jetables[2], 'hash', repeat('3', 64),
          'a', format(document, jetables[2], jetables[2] || '/essai-empreinte-a.pdf', 'essai-empreinte.pdf', quote_literal(repeat('3', 64))),
          'b', format(document, jetables[2], jetables[2] || '/essai-empreinte-b.pdf', 'essai-empreinte.pdf', quote_literal(repeat('3', 64))),
          'issue_a', 'commit', 'lignes', 1, 'bloque', true, 'issue_b', '23505|' || cd),
        jsonb_build_object('n', '4. A annule : B attend A, puis écrit — une pièce, celle de B',
          'genre', 'controle', 'cible', 'public.pieces', 'rls', true, 'dossier', jetables[3], 'hash', repeat('4', 64),
          'a', format(piece, jetables[3], jetables[3] || '/essai-empreinte-a.pdf', 'essai-empreinte.pdf', quote_literal(repeat('4', 64))),
          'b', format(piece, jetables[3], jetables[3] || '/essai-empreinte-b.pdf', 'essai-empreinte.pdf', quote_literal(repeat('4', 64))),
          'issue_a', 'rollback', 'lignes', 1, 'bloque', true, 'issue_b', 'ok'),
        jsonb_build_object('n', '8a. le témoin, à la définition que la base rend : la course — B attend A, 23505, une ligne',
          'genre', 'controle', 'cible', 'essai_empreinte_t.t0', 'rls', false, 'dossier', jetables[1], 'hash', repeat('8', 64),
          'a', format(jetable, 't0', jetables[1], quote_literal(repeat('8', 64))), 'b', format(jetable, 't0', jetables[1], quote_literal(repeat('8', 64))),
          'issue_a', 'commit', 'lignes', 1, 'bloque', true, 'issue_b', '23505|t0_empreinte'),
        jsonb_build_object('n', 'M1. sans la contrainte : B n''attend rien, deux lignes',
          'genre', 'mutation', 'cible', 'essai_empreinte_t.t1', 'rls', false, 'dossier', jetables[1], 'hash', repeat('8', 64),
          'a', format(jetable, 't1', jetables[1], quote_literal(repeat('8', 64))), 'b', format(jetable, 't1', jetables[1], quote_literal(repeat('8', 64))),
          'issue_a', 'commit', 'lignes', 1, 'bloque', true, 'issue_b', '23505|t1_empreinte'),
        jsonb_build_object('n', 'M2. la contrainte différée : B n''attend rien à son insertion, le refus tombe à sa validation',
          'genre', 'mutation', 'cible', 'essai_empreinte_t.t2', 'rls', false, 'dossier', jetables[1], 'hash', repeat('8', 64),
          'a', format(jetable, 't2', jetables[1], quote_literal(repeat('8', 64))), 'b', format(jetable, 't2', jetables[1], quote_literal(repeat('8', 64))),
          'issue_a', 'commit', 'lignes', 1, 'bloque', true, 'issue_b', '23505|t2_empreinte'));
      -- Les gestes d'une seule session, chacun défait : {n, genre, les instructions d'avant (validées dans le geste), la dernière
      -- et son issue attendue}.
      sequences := jsonb_build_array(
        jsonb_build_object('n', '5a. la même empreinte dans deux dossiers : permise', 'genre', 'controle',
          'avant', jsonb_build_array(format(piece, jetables[4], jetables[4] || '/e5a.pdf', 'e5a.pdf', quote_literal(repeat('5', 64)))),
          'dernier', format(piece, jetables[5], jetables[5] || '/e5a.pdf', 'e5a.pdf', quote_literal(repeat('5', 64))), 'issue', 'ok'),
        jsonb_build_object('n', '5b. deux pièces sans empreinte dans un dossier : permises', 'genre', 'controle',
          'avant', jsonb_build_array(format(piece, jetables[4], jetables[4] || '/e5b-1.pdf', 'e5b.pdf', 'null')),
          'dernier', format(piece, jetables[4], jetables[4] || '/e5b-2.pdf', 'e5b.pdf', 'null'), 'issue', 'ok'),
        jsonb_build_object('n', '5c. une pièce et un document d''une même empreinte, dans un dossier : permis (deux tables)', 'genre', 'controle',
          'avant', jsonb_build_array(format(piece, jetables[4], jetables[4] || '/e5c.pdf', 'e5c.pdf', quote_literal(repeat('c', 64)))),
          'dernier', format(document, jetables[4], jetables[4] || '/documents/e5c.pdf', 'e5c.pdf', quote_literal(repeat('c', 64))), 'issue', 'ok'),
        jsonb_build_object('n', '6a. une pièce qui reçoit l''empreinte d''une autre pièce du dossier : 23505', 'genre', 'controle',
          'avant', jsonb_build_array(
            format(piece, jetables[4], jetables[4] || '/e6a-1.pdf', 'e6a.pdf', quote_literal(repeat('6', 64))),
            format(piece, jetables[4], jetables[4] || '/e6a-2.pdf', 'e6a.pdf', quote_literal(repeat('7', 64)))),
          'dernier', format('update public.pieces set storage_hash = %L where dossier_id = %L and storage_hash = %L', repeat('6', 64), jetables[4], repeat('7', 64)),
          'issue', '23505|' || cp),
        jsonb_build_object('n', '6b. une pièce qui reçoit sa propre empreinte : rien', 'genre', 'controle',
          'avant', jsonb_build_array(format(piece, jetables[4], jetables[4] || '/e6b.pdf', 'e6b.pdf', quote_literal(repeat('6', 64)))),
          'dernier', format('update public.pieces set storage_hash = %L where dossier_id = %L and storage_hash = %L', repeat('6', 64), jetables[4], repeat('6', 64)),
          'issue', 'ok'),
        jsonb_build_object('n', '6c. un document qui reçoit l''empreinte d''un autre document du dossier : 23505', 'genre', 'controle',
          'avant', jsonb_build_array(
            format(document, jetables[4], jetables[4] || '/documents/e6c-1.pdf', 'e6c.pdf', quote_literal(repeat('6', 64))),
            format(document, jetables[4], jetables[4] || '/documents/e6c-2.pdf', 'e6c.pdf', quote_literal(repeat('7', 64)))),
          'dernier', format('update public.documents_divers set storage_hash = %L where dossier_id = %L and storage_hash = %L', repeat('6', 64), jetables[4], repeat('7', 64)),
          'issue', '23505|' || cd),
        jsonb_build_object('n', '7a. le dépôt du client d''un fichier neuf, sous la RLS : il passe (le témoin du 7b)', 'genre', 'controle',
          'avant', jsonb_build_array(
            format(piece, jetables[6], jetables[6] || '/e7-cabinet.pdf', 'e7.pdf', quote_literal(repeat('d', 64))),
            format('insert into storage.objects (bucket_id, name, owner, owner_id) values (''pieces'', %L, %L, %L)', jetables[6] || '/e7-client.pdf', client, client),
            'set local role authenticated', format('select set_config(%L, %L, true)', 'request.jwt.claims', claims_client)),
          'dernier', format('insert into public.pieces (dossier_id, uploaded_by, source, statut, storage_path, nom_fichier, storage_hash) values (%L, %L, ''upload'', ''a_valider'', %L, %L, %L)',
            jetables[6], client, jetables[6] || '/e7-client.pdf', 'e7.pdf', repeat('e', 64)), 'issue', 'ok'),
        jsonb_build_object('n', '7b. le dépôt du client du fichier que le cabinet a déposé : 23505 au nom de la contrainte, pas 42501', 'genre', 'controle',
          'avant', jsonb_build_array(
            format(piece, jetables[6], jetables[6] || '/e7-cabinet.pdf', 'e7.pdf', quote_literal(repeat('d', 64))),
            format('insert into storage.objects (bucket_id, name, owner, owner_id) values (''pieces'', %L, %L, %L)', jetables[6] || '/e7-client.pdf', client, client),
            'set local role authenticated', format('select set_config(%L, %L, true)', 'request.jwt.claims', claims_client)),
          'dernier', format('insert into public.pieces (dossier_id, uploaded_by, source, statut, storage_path, nom_fichier, storage_hash) values (%L, %L, ''upload'', ''a_valider'', %L, %L, %L)',
            jetables[6], client, jetables[6] || '/e7-client.pdf', 'e7.pdf', repeat('d', 64)), 'issue', '23505|' || cp),
        jsonb_build_object('n', '8b. le témoin : la même empreinte dans deux dossiers, permise', 'genre', 'controle',
          'avant', jsonb_build_array(format(jetable, 't0', jetables[4], quote_literal(repeat('5', 64)))),
          'dernier', format(jetable, 't0', jetables[5], quote_literal(repeat('5', 64))), 'issue', 'ok'),
        jsonb_build_object('n', '8c. le témoin : deux empreintes nulles dans un dossier, permises', 'genre', 'controle',
          'avant', jsonb_build_array(format(jetable, 't0', jetables[4], 'null')),
          'dernier', format(jetable, 't0', jetables[4], 'null'), 'issue', 'ok'),
        jsonb_build_object('n', 'M3. l''empreinte seule : deux dossiers se heurtent', 'genre', 'mutation',
          'avant', jsonb_build_array(format(jetable, 't3', jetables[4], quote_literal(repeat('5', 64)))),
          'dernier', format(jetable, 't3', jetables[5], quote_literal(repeat('5', 64))), 'issue', 'ok'),
        jsonb_build_object('n', 'M4. nulls not distinct : deux empreintes nulles se heurtent', 'genre', 'mutation',
          'avant', jsonb_build_array(format(jetable, 't4', jetables[4], 'null')),
          'dernier', format(jetable, 't4', jetables[4], 'null'), 'issue', 'ok'));
    end if;

    -- ══ Les courses ══
    for sc in select * from jsonb_array_elements(scenarios) loop
      d := sc->>'dossier';
      h := sc->>'hash';
      -- La course : A écrit sans valider ; B écrit ; on regarde si B attend A ; A valide ou annule ; B finit et valide.
      perform dblink_exec(c, 'begin') from unnest(array['emp_a', 'emp_b']) c;
      if (sc->>'rls')::boolean then
        perform dblink_exec(c, 'set local role authenticated') from unnest(array['emp_a', 'emp_b']) c;
        perform x.v from unnest(array['emp_a', 'emp_b']) c,
          lateral dblink(c, format('select set_config(%L, %L, true)', 'request.jwt.claims', claims_chef)) as x(v text);
      end if;
      select x.r into r_a from dblink('emp_a', format('select pg_temp.inserer(%L)', sc->>'a')) as x(r text);
      perform dblink_send_query('emp_b', format('select pg_temp.inserer(%L)', sc->>'b'));
      bloque := false;
      bloqueurs := null;
      for i in 1 .. 200 loop
        select string_agg(b::text, ',') into bloqueurs from unnest(pg_blocking_pids(pid_b)) b;
        if bloqueurs is not null then
          bloque := true;
          exit;
        end if;
        exit when dblink_is_busy('emp_b') = 0;
        perform pg_sleep(0.025);
      end loop;
      perform dblink_exec('emp_a', sc->>'issue_a');
      r_b := null;
      select x.r into r_b from dblink_get_result('emp_b', false) as x(r text);
      perform x.r from dblink_get_result('emp_b', false) as x(r text);
      commit_b := dblink_exec('emp_b', 'commit', false);
      -- Ce que la table porte, validé des deux côtés, lu par la session de semis (la session de l'essai ne garde aucun verrou
      -- sur une table jetable, que le retrait du schéma attendrait).
      select x.n into lignes from dblink('emp_semis', format('select count(*) from %s where dossier_id = %L and storage_hash = %L', sc->>'cible', d, h)) as x(n integer);
      detail := format('%s ligne(s) ; A %s, B %s, sa validation %s ; B %s', lignes, coalesce(r_a, '?'), coalesce(r_b, '?'),
        case commit_b when 'COMMIT' then 'faite'
          when 'ERROR' then 'refusée (' || left(regexp_replace(split_part(dblink_error_message('emp_b'), chr(10), 1), '^[A-Z]+:\s*', ''), 100) || ')'
          else coalesce(commit_b, '?') end,
        case when bloque then 'a attendu A (' || bloqueurs || case when bloqueurs = pid_a::text then ', la session A' else '' end || ')' else 'n''a rien attendu' end);
      ok := sc->>'genre' <> 'attente' and lignes = (sc->>'lignes')::integer and bloque = (sc->>'bloque')::boolean
            and bloqueurs is not distinct from pid_a::text and r_a = 'ok' and r_b = sc->>'issue_b' and commit_b = 'COMMIT';
      if sc->>'genre' = 'attente' then
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', true,
          'observe', detail || case when lignes = 2 then ' — la course établie' else '' end, 'morsure', '');
      elsif sc->>'genre' = 'controle' then
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', ok, 'observe', detail, 'morsure', '');
      else
        mord := not ok;
        nb_mutations := nb_mutations + 1;
        nb_mordent := nb_mordent + mord::integer;
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', mord, 'observe', detail,
          'morsure', case when mord then 'la mutation mord' else 'NE MORD PAS' end);
      end if;
    end loop;

    -- ══ Les gestes d'une seule session, chacun défait ══
    for sc in select * from jsonb_array_elements(sequences) loop
      issue := null;
      begin
        for st in select * from jsonb_array_elements_text(sc->'avant') loop
          execute st;
        end loop;
        begin
          execute sc->>'dernier';
          issue := 'ok';
        exception when others then
          get stacked diagnostics erreur = returned_sqlstate, detail = constraint_name;
          issue := erreur || '|' || coalesce(detail, '');
        end;
        raise exception using errcode = 'ZZ001', message = 'le geste se défait';
      exception when sqlstate 'ZZ001' then null;
      end;
      ok := issue = sc->>'issue';
      if sc->>'genre' = 'controle' then
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', ok, 'observe', coalesce(issue, '?'), 'morsure', '');
      else
        mord := not ok;
        nb_mutations := nb_mutations + 1;
        nb_mordent := nb_mordent + mord::integer;
        verdicts := verdicts || jsonb_build_object('controle', sc->>'n', 'ok', mord, 'observe', coalesce(issue, '?'),
          'morsure', case when mord then 'la mutation mord' else 'NE MORD PAS' end);
      end if;
    end loop;
  exception when others then
    -- Une partie interrompue : les sessions remises au repos, les dossiers et le schéma jetables retirés, puis l'erreur redite.
    get stacked diagnostics erreur = message_text;
    begin
      if dblink_is_busy('emp_b') = 1 then
        perform dblink_cancel_query('emp_b');
      end if;
      perform x.r from dblink_get_result('emp_b', false) as x(r text);
      perform x.r from dblink_get_result('emp_b', false) as x(r text);
    exception when others then null;
    end;
    begin perform dblink_exec('emp_b', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('emp_a', 'rollback'); exception when others then null; end;
    begin perform dblink_exec('emp_semis', 'rollback'); exception when others then null; end;
    perform dblink_exec('emp_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));
    perform dblink_exec('emp_semis', 'drop schema if exists essai_empreinte_t cascade');
    perform dblink_disconnect(c) from unnest(array['emp_semis', 'emp_a', 'emp_b']) c;
    raise exception 'ESSAI_INTERROMPU : % — les dossiers et le schéma jetables sont retirés.', erreur;
  end;

  -- ══ 99. Le retrait des dossiers jetables (la cascade) et du schéma jetable, et rien n'est resté ══
  perform dblink_exec('emp_semis', format('delete from dossiers where id = any (%L::uuid[])', jetables));
  perform dblink_exec('emp_semis', 'drop schema if exists essai_empreinte_t cascade');
  select concat_ws('/', (select count(*) from dossiers where id = any (jetables::uuid[])),
      (select count(*) from pieces where dossier_id = any (jetables::uuid[])),
      (select count(*) from documents_divers where dossier_id = any (jetables::uuid[])),
      (select count(*) from memberships where dossier_id = any (jetables::uuid[])),
      (select count(*) from storage.objects o where o.name like 'e5e5e000-0000-4000-8000-%'),
      (select count(*) from pg_namespace where nspname = 'essai_empreinte_t'))
    into restes;
  verdicts := verdicts || jsonb_build_object('controle', '99. rien n''est resté des dossiers jetables ni du schéma jetable',
    'observe', restes, 'ok', restes = '0/0/0/0/0/0', 'morsure', '');
  perform dblink_disconnect(c) from unnest(array['emp_semis', 'emp_a', 'emp_b']) c;
  if etat = 'posee' then
    verdicts := verdicts || jsonb_build_object('controle', format('EMPREINTE UNIQUE AU DOSSIER : %s contrôles · %s en faute · %s mutations sur %s mordent',
        (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%')),
        (select count(*) from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
        nb_mordent, nb_mutations),
      'ok', nb_mordent = 4 and nb_mutations = 4
        and not exists (select 1 from jsonb_array_elements(verdicts) v where not (v->>'controle' like 'M%') and not (v->>'ok')::boolean),
      'observe', '', 'morsure', '');
  end if;
  perform set_config('essai.empreinte', verdicts::text, true);
end $essai$;

select x.controle, x.ok, x.observe, x.morsure
from jsonb_to_recordset(current_setting('essai.empreinte')::jsonb) as x(controle text, ok boolean, observe text, morsure text)
order by case when x.controle like 'EMPREINTE%' then 2 when x.controle like 'M%' then 1 else 0 end,
         (regexp_match(x.controle, '^M?([0-9]+)'))[1]::int, x.controle;
rollback;
