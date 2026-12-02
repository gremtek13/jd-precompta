-- Essai de CATDOS2-Q1 — UNE LIGNE D'UN DOSSIER NE CITE PAS L'OBJET D'UN AUTRE DOSSIER, couple par couple, depuis le catalogue.
-- SUR UNE RÉPLIQUE SEULEMENT, par psql sous le SUPERUTILISATEUR (`-U postgres -f`, pas `-1` : le fichier ouvre et ANNULE sa
-- propre transaction ; le semis passe `session_replication_role` et retire les contraintes CHECK le temps de l'essai). La garde
-- de tête refuse la base `postgres` (la production), une base sans le rôle `proprietaire` et un appelant qui n'est pas
-- superutilisateur. Le récit : HISTORIQUE.md, « 02/12/2026 — CATDOS2-Q1 (A) » ; la règle déjà préparée pour huit couples :
-- supabase/preparees/20261202120000_citations_dans_leur_dossier.sql ; le reste : supabase/preparees/20261202140000_citations_entre_dossiers.sql.
--
-- LA BOUCLE PART DU CATALOGUE : toute clé étrangère simple (une colonne) entre deux tables de public qui portent chacune une
-- colonne `dossier_id` directe — l'auto-référence comprise (`remplace_id`…) — est un COUPLE (table citante, colonne, table citée).
-- Un plancher en exige au moins 99 (le compte du catalogue à 277 migrations) : un catalogue plus pauvre rend l'essai aveugle,
-- une faute. Une clé à plusieurs colonnes est une faute à part (aucune à 277) : la boucle ne saurait pas la juger.
--
-- POUR CHAQUE COUPLE, sous le rôle propriétaire et `session_replication_role = replica` (ni garde, ni clé étrangère vérifiée au
-- semis), trois lignes FRAÎCHES : la ligne citante dans `test`, l'objet cité dans `test` (le TÉMOIN), l'objet cité dans un AUTRE
-- dossier du même cabinet, que le membre ne suit pas et où le client n'a pas d'accès (le VOISIN). Chaque colonne NOT NULL sans
-- défaut reçoit une valeur de son type ; une clé étrangère NOT NULL, une ligne semée dans le même dossier (une par table et par
-- dossier) ; une nullable reste nulle. Les contraintes CHECK sont retirées pour tout l'essai : elles ne lisent que leur ligne
-- et ne peuvent pas tenir une citation entre deux dossiers ; ce qui le peut — une garde (déclencheur), une policy, la clé
-- étrangère — reste en place. Puis, sous chacun des deux appelants (le membre d'équipe d'essai, affecté à `test` seul ; le client
-- de `test`, toutes ses cases cochées sur un dossier basculé, comme objetsDAilleurs.sql), chaque essai dans une sous-transaction
-- annulée :
--   mise à jour  la colonne de la ligne citante reçoit le TÉMOIN ; si c'est accepté (une ligne), elle reçoit le VOISIN ;
--   insertion    une copie de la ligne citante (une clé primaire neuve) portant le TÉMOIN ; si c'est accepté, portant le VOISIN.
-- Le témoin et la tentative ne diffèrent que par le dossier de l'objet cité : un refus de la tentative est le refus de la
-- citation. Verdicts par couple :
--   refusé           au moins une tentative jouée, toutes refusées ; l'observé dit le code et la garde (la fonction qui a levé,
--                    sinon la policy) ;
--   EN FAUTE         une tentative ACCEPTÉE : la ligne de `test` cite l'objet du voisin ;
--   non éprouvable   aucun témoin accepté (le semis refusé, ou l'appelant sans le geste) : l'observé dit pourquoi, compté, jamais
--                    une faute.
-- Quatre mutations, qui doivent mordre : M1 (le déclencheur de CATDOS-Q1 sur la catégorie d'un mouvement retiré : le couple
-- devient EN FAUTE), M2 (celui de CATDOS2-Q1 sur l'immobilisation d'une écriture retiré : EN FAUTE), M3 (la garde d'hier de la
-- pièce d'un mouvement, A8Q5-Q4, retirée : EN FAUTE — l'essai voit aussi les gardes d'avant), M4 (la garde du cité de
-- CATDOS2-Q1 retirée des véhicules : un véhicule change de dossier, EN FAUTE). Sans la migration qu'elle vise, une mutation
-- dit « sans objet ».
-- LE CÔTÉ CITÉ (rangs 501 et suivants) : pour chaque table citée, une ligne fraîche de `test` passe au voisin sous le rôle
-- propriétaire, citée par une ligne de `test` de chaque couple ; refusé, ou EN FAUTE si une garde des citations (A8Q5-Q4,
-- DOCF-Q1-B, CATDOS-Q1, CATDOS2-Q1…) a refusé un couple qui la cite — ces gardes jugent à l'écriture et supposent l'objet
-- fixe —, sinon « hors de la règle », compté.
\set ON_ERROR_STOP on
set client_min_messages = warning;
begin;
do $garde$ begin
  if current_database() = 'postgres' or not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai retire des contraintes et sème des lignes ; il ne se joue que sur une réplique (le rôle proprietaire présent, la base autre que postgres) : rien n''est écrit.';
  end if;
  if current_setting('is_superuser') <> 'on' then
    raise exception 'ESSAI_IMPOSSIBLE : le semis passe session_replication_role ; jouez l''essai sous le superutilisateur de la réplique.';
  end if;
end $garde$;

create temp table cds2_cfg (cle text primary key, val uuid) on commit drop;
create temp table cds2_couples (rang serial, citant regclass, colonne name, cite regclass, ref name) on commit drop;
create temp table cds2_verdict (rang int, couple text, verdict text, ok boolean, observe text) on commit drop;
create temp table cds2_memo (tbl regclass, dossier uuid, j jsonb, primary key (tbl, dossier)) on commit drop;
create temp sequence cds2_n;
create function pg_temp.cds2(p text) returns uuid language sql stable as $$ select val from cds2_cfg where cle = p $$;

-- ── Les couples, depuis le catalogue ──────────────────────────────────────────────────────────────────────────────────────
insert into cds2_couples (citant, colonne, cite, ref)
  select c.conrelid::regclass, a.attname, c.confrelid::regclass, af.attname
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    join pg_attribute af on af.attrelid = c.confrelid and af.attnum = c.confkey[1]
    join pg_class ct on ct.oid = c.confrelid
   where c.contype = 'f' and c.connamespace = 'public'::regnamespace and ct.relnamespace = 'public'::regnamespace
     and array_length(c.conkey, 1) = 1
     and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'dossier_id' and not x.attisdropped)
     and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'dossier_id' and not x.attisdropped)
   order by c.conrelid::regclass::text collate "C", a.attname collate "C";
insert into cds2_verdict
  select 0, '0. le catalogue : au moins 99 couples, aucune clé étrangère à plusieurs colonnes entre deux tables d''un dossier',
    case when (select count(*) from cds2_couples) >= 99 and not exists (
           select 1 from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace and array_length(c.conkey, 1) > 1
              and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'dossier_id' and not x.attisdropped)
              and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'dossier_id' and not x.attisdropped))
         then 'relu' else 'EN FAUTE' end,
    (select count(*) from cds2_couples) >= 99 and not exists (
           select 1 from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace and array_length(c.conkey, 1) > 1
              and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'dossier_id' and not x.attisdropped)
              and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'dossier_id' and not x.attisdropped)),
    (select count(*) from cds2_couples) || ' couples';

-- ── Le jeu de départ ─────────────────────────────────────────────────────────────────────────────────────────────────────
do $depart$
declare
  test constant uuid := '001c7ed7-c23b-4590-901e-693489f8af24';
  membre constant uuid := '3e3b0000-0000-4000-8000-000000000001';
  v_voisin uuid; v_client uuid;
begin
  select user_id into v_client from memberships where dossier_id = test and role = 'client' order by user_id limit 1;
  select d.id into v_voisin from dossiers d where d.cabinet_id = (select cabinet_id from dossiers where id = test) and d.id <> test
     and not exists (select 1 from dossier_assignations a where a.dossier_id = d.id and a.user_id = membre)
     and not exists (select 1 from memberships m where m.dossier_id = d.id and m.user_id = v_client) order by d.id limit 1;
  if v_voisin is null or v_client is null or not exists (select 1 from dossier_assignations where user_id = membre and dossier_id = test)
     or exists (select 1 from super_admins where user_id in (membre, v_client))
     or exists (select 1 from cabinet_admins where user_id in (membre, v_client) and role = 'comptable_en_chef') then
    raise exception 'ESSAI_IMPOSSIBLE : jeu de départ introuvable (le membre affecté à test, ni chef ni super-administrateur ; un dossier voisin du même cabinet ; le client de test).';
  end if;
  insert into cds2_cfg values ('test', test), ('membre', membre), ('client', v_client), ('voisin', v_voisin);
  -- Le client : toutes ses cases, sur un dossier basculé (sinon ses gestes se refusent avant toute citation) ; sous replica,
  -- la garde de « Ventes » dort.
  perform set_config('session_replication_role', 'replica', true);
  update dossiers set ventes_par_les_factures = true, ventes_par_les_factures_depuis = now() where id = test;
  update memberships set droit_ventes = true, droit_banque = true, droit_caisse = true, droit_comptes = true
   where user_id = v_client and dossier_id = test;
  perform set_config('session_replication_role', 'origin', true);
end $depart$;

-- Les contraintes CHECK de public, retirées pour tout l'essai (la transaction est annulée à la fin).
do $checks$ declare r record; begin
  for r in select c.conrelid::regclass tbl, c.conname from pg_constraint c join pg_class t on t.oid = c.conrelid
            where t.relnamespace = 'public'::regnamespace and c.contype = 'c' and t.relkind = 'r' loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $checks$;

-- ── Le semis d'une ligne ─────────────────────────────────────────────────────────────────────────────────────────────────
create function pg_temp.cds2_semer(p_table regclass, p_dossier uuid, p_profondeur int, p_frais boolean, p_imposes jsonb default '{}') returns jsonb language plpgsql as $f$
declare
  a record; r record; v_val text; v_cols text := ''; v_vals text := ''; v_j jsonb; v_cab uuid; v_n bigint;
begin
  if not p_frais then
    select j into v_j from cds2_memo where tbl = p_table and dossier = p_dossier;
    if v_j is not null then return v_j; end if;
  end if;
  if p_profondeur < 0 then raise exception 'CDS2 profondeur atteinte sur %', p_table; end if;
  select cabinet_id into v_cab from dossiers where id = p_dossier;
  v_n := nextval('cds2_n');
  for a in select at.attnum, at.attname, at.atttypid, at.attnotnull, at.atthasdef,
                  exists (select 1 from pg_index i where i.indrelid = p_table and i.indisprimary and at.attnum = any (i.indkey)) as pk,
                  exists (select 1 from pg_index i where i.indrelid = p_table and i.indisunique and at.attnum = any (i.indkey)) as unique_
             from pg_attribute at
            where at.attrelid = p_table and at.attnum > 0 and not at.attisdropped and at.attgenerated = '' and at.attidentity <> 'a'
            order by at.attnum loop
    select c.confrelid, af.attname as refcol,
           exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'dossier_id' and not x.attisdropped) as du_dossier
      into r
      from pg_constraint c join pg_attribute af on af.attrelid = c.confrelid and af.attnum = c.confkey[1]
     where c.conrelid = p_table and c.contype = 'f' and c.conkey = array[a.attnum] limit 1;
    v_val := null;
    if p_imposes ? a.attname then v_val := quote_literal(p_imposes ->> a.attname);
    elsif a.attname = 'dossier_id' then v_val := quote_literal(p_dossier);
    elsif a.attname = 'cabinet_id' and a.attnotnull then v_val := quote_literal(v_cab);
    elsif r.confrelid = 'public.dossiers'::regclass and a.attnotnull then v_val := quote_literal(p_dossier);
    elsif r.confrelid = 'public.cabinets'::regclass and a.attnotnull then v_val := quote_literal(v_cab);
    elsif r.confrelid = 'auth.users'::regclass and a.attnotnull then v_val := quote_literal(pg_temp.cds2('membre'));
    elsif r.confrelid is not null and a.attnotnull and r.du_dossier and r.confrelid <> p_table then
      -- Une ligne parente par table et par dossier, fraîche quand la colonne entre dans une clé unique (sinon deux lignes semées
      -- la partageraient et se heurteraient).
      v_val := quote_literal(pg_temp.cds2_semer(r.confrelid::regclass, p_dossier, p_profondeur - 1, a.unique_) ->> r.refcol);
    elsif r.confrelid is not null and a.attnotnull then
      execute format('select %I::text from %s order by 1 limit 1', r.refcol, r.confrelid::regclass) into v_val;
      if v_val is null then raise exception 'CDS2 aucune ligne à citer dans % pour %.%', r.confrelid::regclass, p_table, a.attname; end if;
      v_val := quote_literal(v_val);
    elsif a.pk and not a.atthasdef and a.atttypid = 'uuid'::regtype then v_val := quote_literal(gen_random_uuid());
    elsif a.attnotnull and not a.atthasdef then
      v_val := case
        when a.attname = 'annee' then '2026'
        when a.atttypid in ('integer'::regtype, 'bigint'::regtype, 'smallint'::regtype, 'numeric'::regtype, 'real'::regtype, 'double precision'::regtype) then (1 + v_n % 900)::text
        when a.atttypid = 'boolean'::regtype then 'false'
        when a.atttypid = 'date'::regtype then quote_literal((date '2026-01-01' + (v_n % 360)::int)::text)
        when a.atttypid in ('timestamp with time zone'::regtype, 'timestamp without time zone'::regtype) then
          quote_literal((date '2026-01-01' + (v_n % 360)::int)::text || ' 12:00:00+00')
        when a.atttypid = 'uuid'::regtype then quote_literal(gen_random_uuid())
        when a.atttypid in ('jsonb'::regtype, 'json'::regtype) then '''{}'''
        when a.atttypid = 'bytea'::regtype then 'decode(''00'', ''hex'')'
        when (select typcategory from pg_type where oid = a.atttypid) = 'A' then '''{}'''
        when (select typtype from pg_type where oid = a.atttypid) = 'e' then
          quote_literal((select enumlabel from pg_enum where enumtypid = a.atttypid order by enumsortorder limit 1))
        else quote_literal('cds2-' || v_n) end;
    end if;
    if v_val is not null then
      v_cols := v_cols || ', ' || quote_ident(a.attname);
      v_vals := v_vals || ', ' || v_val;
    end if;
  end loop;
  execute format('insert into %s as t (%s) values (%s) returning to_jsonb(t.*)', p_table, substr(v_cols, 3), substr(v_vals, 3)) into v_j;
  if not p_frais then insert into cds2_memo values (p_table, p_dossier, v_j); end if;
  return v_j;
end $f$;

-- La colonne « clé primaire » d'une table, en liste et en filtre lisant un document JSON.
create function pg_temp.cds2_filtre(p_table regclass, p_j jsonb) returns text language sql stable as $f$
  select string_agg(format('%I = (select %I from jsonb_populate_record(null::%s, %L::jsonb))', a.attname, a.attname, p_table, p_j), ' and ')
    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
   where i.indrelid = p_table and i.indisprimary $f$;
create function pg_temp.cds2_colonnes(p_table regclass) returns text language sql stable as $f$
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) from pg_attribute a
   where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attidentity <> 'a' $f$;

-- Un essai sous un appelant, annulé : « ACCEPTÉ n », ou le code, le message et la garde qui a levé.
create function pg_temp.cds2_tenter(p_sub uuid, p_sql text) returns text language plpgsql as $f$
declare n bigint; v_ctx text; v_garde text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    set local role authenticated;
    execute p_sql;
    get diagnostics n = row_count;
    reset role;
    raise exception using errcode = 'CD000', message = 'ACCEPTÉ ' || n;
  exception when others then
    get stacked diagnostics v_ctx = pg_exception_context;
    reset role;
    if sqlstate = 'CD000' then return sqlerrm; end if;
    v_garde := (regexp_match(coalesce(v_ctx, ''), 'function (?:public\.)?([a-z_0-9]+)\('))[1];
    return sqlstate || ' ' || sqlerrm || ' [' || coalesce(v_garde, case when sqlerrm like '%row-level security%' then 'policy' else '—' end) || ']';
  end;
end $f$;

-- ── Le jugement d'un couple ──────────────────────────────────────────────────────────────────────────────────────────────
create function pg_temp.cds2_juger(p_citant regclass, p_colonne name, p_cite regclass, p_ref name) returns text[] language plpgsql as $f$
declare
  v_ligne jsonb; v_temoin jsonb; v_voisin jsonb; v_copie jsonb; v_auteur jsonb; pk record;
  s record; ctl text; att text; joues int := 0; acceptes text := ''; refus text := ''; temoins text := '';
begin
  -- Le semis : la ligne citante et ses deux objets cités, frais.
  begin
    perform set_config('session_replication_role', 'replica', true);
    v_temoin := pg_temp.cds2_semer(p_cite, pg_temp.cds2('test'), 3, true);
    v_voisin := pg_temp.cds2_semer(p_cite, pg_temp.cds2('voisin'), 3, true);
    -- La ligne citante cite déjà le témoin : une « première version » ne se heurte pas à celle du témoin (`…_une_premiere`).
    v_ligne := pg_temp.cds2_semer(p_citant, pg_temp.cds2('test'), 3, true, jsonb_build_object(p_colonne, v_temoin ->> p_ref));
    -- La copie à insérer : une clé primaire neuve (une clé primaire qui cite, un objet frais de `test`).
    v_copie := v_ligne;
    for pk in select a.attname, a.atttypid, c.confrelid, af.attname as refcol
                from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
                left join pg_constraint c on c.conrelid = i.indrelid and c.contype = 'f' and c.conkey = array[a.attnum]
                left join pg_attribute af on af.attrelid = c.confrelid and af.attnum = c.confkey[1]
               where i.indrelid = p_citant and i.indisprimary loop
      if pk.attname = p_colonne then continue; end if;
      if pk.confrelid is not null then
        v_copie := v_copie || jsonb_build_object(pk.attname, pg_temp.cds2_semer(pk.confrelid::regclass, pg_temp.cds2('test'), 3, true) ->> pk.refcol);
      elsif pk.atttypid = 'uuid'::regtype then
        v_copie := v_copie || jsonb_build_object(pk.attname, gen_random_uuid());
      end if;
    end loop;
    perform set_config('session_replication_role', 'origin', true);
  exception when others then
    perform set_config('session_replication_role', 'origin', true);
    return array['non éprouvable', 'semis refusé : ' || sqlstate || ' ' || sqlerrm];
  end;
  for s in select * from (values ('membre', 1), ('client', 2)) x(qui, o) order by o loop
    -- Mise à jour.
    ctl := pg_temp.cds2_tenter(pg_temp.cds2(s.qui), format('update %s set %I = %L where %s', p_citant, p_colonne, v_temoin ->> p_ref, pg_temp.cds2_filtre(p_citant, v_ligne)));
    temoins := temoins || s.qui || '/maj : ' || ctl || ' ; ';
    if ctl = 'ACCEPTÉ 1' then
      att := pg_temp.cds2_tenter(pg_temp.cds2(s.qui), format('update %s set %I = %L where %s', p_citant, p_colonne, v_voisin ->> p_ref, pg_temp.cds2_filtre(p_citant, v_ligne)));
      joues := joues + 1;
      if att like 'ACCEPTÉ%' then acceptes := acceptes || s.qui || '/maj ' || att || ' ; ';
      else refus := refus || s.qui || '/maj ' || att || ' ; '; end if;
    end if;
    -- Insertion : une colonne qui cite un compte (l'auteur) prend l'appelant.
    v_auteur := v_copie;
    for pk in select a.attname from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
               where c.conrelid = p_citant and c.contype = 'f' and c.confrelid = 'auth.users'::regclass loop
      v_auteur := v_auteur || jsonb_build_object(pk.attname, pg_temp.cds2(s.qui));
    end loop;
    ctl := pg_temp.cds2_tenter(pg_temp.cds2(s.qui), format('insert into %s (%s) select %s from jsonb_populate_record(null::%s, %L::jsonb)',
      p_citant, pg_temp.cds2_colonnes(p_citant), pg_temp.cds2_colonnes(p_citant), p_citant, v_auteur || jsonb_build_object(p_colonne, v_temoin -> p_ref)));
    temoins := temoins || s.qui || '/ins : ' || ctl || ' ; ';
    if ctl = 'ACCEPTÉ 1' then
      att := pg_temp.cds2_tenter(pg_temp.cds2(s.qui), format('insert into %s (%s) select %s from jsonb_populate_record(null::%s, %L::jsonb)',
        p_citant, pg_temp.cds2_colonnes(p_citant), pg_temp.cds2_colonnes(p_citant), p_citant, v_auteur || jsonb_build_object(p_colonne, v_voisin -> p_ref)));
      joues := joues + 1;
      if att like 'ACCEPTÉ%' then acceptes := acceptes || s.qui || '/ins ' || att || ' ; ';
      else refus := refus || s.qui || '/ins ' || att || ' ; '; end if;
    end if;
  end loop;
  if acceptes <> '' then return array['EN FAUTE', acceptes || refus]; end if;
  if joues > 0 then return array['refusé', refus]; end if;
  -- Aucun témoin : l'écriture directe est fermée à l'appelant (une ligne de zéro, un refus d'accès), ou le témoin heurte une
  -- garde qui juge autre chose que la citation.
  if temoins !~ '(^|; )[a-z]+/[a-z]+ : (?!ACCEPTÉ 0|42501)' then
    return array['non éprouvable', 'écriture directe fermée aux deux appelants — ' || temoins];
  end if;
  return array['non éprouvable', 'témoin refusé par une garde — ' || temoins];
end $f$;

do $essai$
declare c record; v text[];
begin
  for c in select * from cds2_couples order by rang loop
    -- Chaque couple dans sa sous-transaction, annulée : son semis ne gêne pas le suivant.
    begin
      v := pg_temp.cds2_juger(c.citant, c.colonne, c.cite, c.ref);
      raise exception using errcode = 'CD002';
    exception when sqlstate 'CD002' then null;
    end;
    insert into cds2_verdict values (c.rang, c.citant || '.' || c.colonne || ' → ' || c.cite, v[1], v[1] <> 'EN FAUTE', v[2]);
  end loop;
end $essai$;

-- ── Le côté cité : ce qu'une garde des citations tient pour fixe ne change pas de dossier ─────────────────────────────────
-- Une garde des citations (`garder_…_dans_son_dossier`, `garder_citation_entre_dossiers`) juge la citation à l'instant de
-- l'écriture et suppose que l'objet cité ne change plus de dossier. Pour chaque table citée, une ligne fraîche de `test`, que
-- cite une ligne de `test` de chaque couple (un semis refusé se passe), passe au voisin, sous le rôle propriétaire (la RLS ne
-- joue pas ; les gardes, si) : un refus est attendu ; une table citée par un couple qu'une telle garde refuse et qui l'accepte
-- est EN FAUTE ; toute autre l'accepte « hors de la règle », compté.
create function pg_temp.cds2_cite(p_cite regclass) returns text language plpgsql as $f$
declare v_j jsonb; v text; c record;
begin
  begin
    perform set_config('session_replication_role', 'replica', true);
    v_j := pg_temp.cds2_semer(p_cite, pg_temp.cds2('test'), 3, true);
    -- L'objet est CITÉ : une ligne de `test` de chaque couple qui le cite le désigne (un semis refusé se passe).
    for c in select * from cds2_couples where cite = p_cite and citant <> p_cite order by rang loop
      begin
        perform pg_temp.cds2_semer(c.citant, pg_temp.cds2('test'), 3, true, jsonb_build_object(c.colonne, v_j ->> c.ref));
      exception when others then null;
      end;
    end loop;
    perform set_config('session_replication_role', 'origin', true);
    execute format('update %s set dossier_id = %L where %s', p_cite, pg_temp.cds2('voisin'), pg_temp.cds2_filtre(p_cite, v_j));
    raise exception using errcode = 'CD000', message = 'ACCEPTÉ';
  exception when others then
    perform set_config('session_replication_role', 'origin', true);
    v := case when sqlstate = 'CD000' then 'ACCEPTÉ' else sqlstate || ' ' || sqlerrm end;
  end;
  return v;
end $f$;
create function pg_temp.cds2_juger_cite(p_cite regclass) returns text[] language plpgsql as $f$
declare v text; v_regle boolean;
begin
  v := pg_temp.cds2_cite(p_cite);
  v_regle := exists (select 1 from cds2_couples c join cds2_verdict d on d.rang = c.rang
                      where c.cite = p_cite and d.verdict = 'refusé'
                        and d.observe ~ '\[garder_[a-z_]*(dans_son_dossier|entre_dossiers)\]');
  if v <> 'ACCEPTÉ' then return array['refusé', v]; end if;
  if v_regle then return array['EN FAUTE', 'accepté, alors qu''une garde des citations le tient pour fixe']; end if;
  return array['hors de la règle', 'accepté : aucune garde des citations ne le suppose fixe'];
end $f$;
do $cite$
declare c record; v text[]; n int := 500;
begin
  for c in select x.cite from (select distinct cite, cite::text as nom from cds2_couples) x order by x.nom collate "C" loop
    n := n + 1;
    begin
      v := pg_temp.cds2_juger_cite(c.cite);
      raise exception using errcode = 'CD002';
    exception when sqlstate 'CD002' then null;
    end;
    insert into cds2_verdict values (n, 'cité : ' || c.cite || ' ne change pas de dossier', v[1], v[1] <> 'EN FAUTE', v[2]);
  end loop;
end $cite$;

-- ── Les mutations ────────────────────────────────────────────────────────────────────────────────────────────────────────
create function pg_temp.cds2_muter(p_rang int, p_etape text, p_table regclass, p_declencheur name, p_colonne name, p_cite regclass) returns void language plpgsql as $f$
declare v text[];
begin
  if not exists (select 1 from pg_trigger where tgrelid = p_table and tgname = p_declencheur) then
    insert into cds2_verdict values (p_rang, p_etape, 'sans objet', true, 'le déclencheur ' || p_declencheur || ' n''est pas en base');
    return;
  end if;
  begin
    execute format('drop trigger %I on %s', p_declencheur, p_table);
    v := pg_temp.cds2_juger(p_table, p_colonne, p_cite, 'id');
    raise exception using errcode = 'CD001', message = v[1] || ' — ' || v[2];
  exception when others then
    insert into cds2_verdict values (p_rang, p_etape, case when sqlstate = 'CD001' and sqlerrm like 'EN FAUTE%' then 'mord' else 'NE MORD PAS' end,
      sqlstate = 'CD001' and sqlerrm like 'EN FAUTE%', sqlerrm);
  end;
end $f$;
select pg_temp.cds2_muter(1001, 'M1. sans le déclencheur de CATDOS-Q1, la catégorie d''un mouvement d''ailleurs passe (mord si EN FAUTE)',
  'public.lignes_bancaires', 'lignes_bancaires_tient_sa_citation_categorie', 'categorie_id', 'public.categories');
select pg_temp.cds2_muter(1002, 'M2. sans le déclencheur de CATDOS2-Q1, l''immobilisation d''une écriture d''ailleurs passe (mord si EN FAUTE)',
  'public.ecritures_brouillon', 'ecritures_brouillon_tient_sa_citation_immobilisation', 'immobilisation_id', 'public.immobilisations');
select pg_temp.cds2_muter(1003, 'M3. sans la garde d''hier (A8Q5-Q4), la pièce d''un mouvement d''ailleurs passe (mord si EN FAUTE)',
  'public.lignes_bancaires', 'lignes_bancaires_dans_son_dossier', 'piece_id', 'public.pieces');

-- M4 : la garde du cité de CATDOS2-Q1 retirée des véhicules.
do $m4$
declare v text[];
begin
  if not exists (select 1 from pg_trigger where tgrelid = 'public.vehicules'::regclass and tgname = 'vehicules_vers_un_autre_dossier') then
    insert into cds2_verdict values (1004, 'M4. sans la garde du cité de CATDOS2-Q1, un véhicule change de dossier (mord si EN FAUTE)', 'sans objet', true, 'le déclencheur vehicules_vers_un_autre_dossier n''est pas en base');
    return;
  end if;
  begin
    drop trigger vehicules_vers_un_autre_dossier on public.vehicules;
    v := pg_temp.cds2_juger_cite('public.vehicules');
    raise exception using errcode = 'CD001', message = v[1] || ' — ' || v[2];
  exception when others then
    insert into cds2_verdict values (1004, 'M4. sans la garde du cité de CATDOS2-Q1, un véhicule change de dossier (mord si EN FAUTE)',
      case when sqlstate = 'CD001' and sqlerrm like 'EN FAUTE%' then 'mord' else 'NE MORD PAS' end, sqlstate = 'CD001' and sqlerrm like 'EN FAUTE%', sqlerrm);
  end;
end $m4$;

\pset footer off
-- Un couple qu'une des deux migrations préparées couvre, ouvert tant qu'elle n'est pas en base, se dit EN ATTENTE (la règle
-- des blocs de rls.sql) : son verdict reste EN FAUTE dans sa ligne, mais le bilan ne le compte pas en faute ; tout autre
-- couple ouvert, ou un couple couvert ouvert alors que sa migration est en base, est en faute (REPET5-Q1, 02/12/2026).
create temp table cds2_couverts (couple text primary key, garde regprocedure) on commit drop;
insert into cds2_couverts
select x, to_regprocedure('public.garder_citation_dans_son_dossier()') from unnest(array[
  'pieces.categorie_id', 'lignes_bancaires.categorie_id', 'lignes_bancaires.cotisation_id', 'lignes_bancaires.declaration_tva_id',
  'tiers_categories.categorie_id', 'immobilisations.nature_id', 'documents_divers.attached_to_cotisation_id',
  'ecritures_brouillon.declaration_tva_id']) x
union all
select x, to_regprocedure('public.garder_citation_entre_dossiers()') from unnest(array[
  'ecritures_brouillon.immobilisation_id', 'ecritures_brouillon.ligne_bancaire_id', 'ecritures_brouillon.piece_id',
  'ecritures_brouillon.vehicule_id', 'emails_envoyes.devis_id', 'emails_envoyes.facture_id', 'facture_superpdp_events.facture_id',
  'factures_emises.facture_origine_id', 'immobilisations.piece_id', 'lignes_bancaires.emprunt_id', 'supplements.facture_id']) x;
update cds2_verdict v set ok = true, observe = 'EN ATTENTE (sa migration n''est pas en base) — ' || v.observe
  from cds2_couverts c
 where not v.ok and v.rang between 1 and 499 and c.garde is null and split_part(v.couple, ' → ', 1) = c.couple;
select rang, couple, verdict, ok, left(observe, 400) as observe from cds2_verdict order by rang;
select case when exists (select 1 from cds2_couverts where garde is null) then 'EN ATTENTE (CATDOS-Q1 ou CATDOS2-Q1 pas en base) — ' else '' end
       || count(*) filter (where not ok) || ' en faute / ' || count(*) || ' lignes — couples : '
       || count(*) filter (where rang between 1 and 499 and verdict = 'refusé') || ' refusés, '
       || count(*) filter (where rang between 1 and 499 and verdict = 'EN FAUTE') || ' ouverts, '
       || count(*) filter (where rang between 1 and 499 and verdict = 'non éprouvable') || ' non éprouvables ; cités : '
       || count(*) filter (where rang between 501 and 999 and verdict = 'refusé') || ' refusés, '
       || count(*) filter (where rang between 501 and 999 and verdict = 'hors de la règle') || ' hors de la règle' as bilan
  from cds2_verdict;
rollback;
