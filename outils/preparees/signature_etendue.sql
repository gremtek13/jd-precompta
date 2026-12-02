-- Au-delà des neuf familles de signature.sql : le stockage, auth, les réglages des rôles, les extensions, les commentaires,
-- et les données de public et de storage (empreinte table par table). Lue par outils/preparees/banc.py après signature.sql.
select 'stockage_policies|' || count(*) || '|' || md5(coalesce(string_agg(tablename || '.' || policyname || '|' || cmd || '|' || permissive || '|'
       || coalesce(qual, '') || '|' || coalesce(with_check, '') || '|' || array_to_string(roles, ','), E'\n' order by tablename, policyname), ''))
  from pg_policies where schemaname = 'storage';
select 'stockage_fonctions|' || count(*) || '|' || md5(coalesce(string_agg(p.proname || '/' || md5(p.prosrc), E'\n' order by p.proname, md5(p.prosrc)), ''))
  from pg_proc p where p.pronamespace = 'storage'::regnamespace;
select 'seaux|' || count(*) || '|' || md5(coalesce(string_agg(id || '|' || public::text || '|' || coalesce(file_size_limit::text, '') || '|'
       || coalesce(array_to_string(allowed_mime_types, ','), ''), E'\n' order by id), '')) from storage.buckets;
select 'reglages_roles|' || md5(coalesce(string_agg(coalesce(setrole::regrole::text, '-') || '@' || setdatabase || '|' || array_to_string(setconfig, ','), E'\n'
       order by coalesce(setrole::regrole::text, '-'), setdatabase), '')) from pg_db_role_setting where setdatabase in (0, (select oid from pg_database where datname = current_database()));
select 'auth_colonnes|' || count(*) || '|' || md5(coalesce(string_agg(table_name || '.' || column_name || ':' || data_type, E'\n' order by table_name, column_name), ''))
  from information_schema.columns where table_schema = 'auth';
select 'extensions|' || string_agg(extname, ',' order by extname) from pg_extension;
select 'commentaires|' || count(*) || '|' || md5(coalesce(string_agg(x, E'\n' order by x collate "C"), ''))
  from (select pg_describe_object(classoid, objoid, objsubid) || '=' || description as x from pg_description
        where objoid >= 16384) s;
select 'donnees|' || count(*) || '|' || md5(string_agg(t, E'\n' order by t collate "C")) from (
  select n.nspname || '.' || c.relname || '=' || (xpath('/row/m/text()', query_to_xml(format(
         'select md5(coalesce(string_agg(x::text, E''\n'' order by x::text collate "C"), '''')) as m from %I.%I x', n.nspname, c.relname),
         false, true, '')))[1]::text as t
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname in ('public', 'storage') and c.relname <> 'buckets') s;
select 'seaux_lignes|' || md5(coalesce(string_agg(id || '|' || name || '|' || public::text, E'\n' order by id), '')) from storage.buckets;
