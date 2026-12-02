-- Essai de CATDOS-Q1 — la catégorie d'une pièce, d'un mouvement ou d'un tiers tenue dans son dossier (la migration préparée
-- supabase/preparees/20261202120000_categorie_dans_son_dossier.sql). SUR UNE RÉPLIQUE SEULEMENT, par psql (`-f`, pas `-1` :
-- le fichier ouvre et ANNULE sa propre transaction). Sans la migration, une ligne dit qu'il attend, et rien d'autre. Le récit :
-- HISTORIQUE.md, « 02/12/2026 — LE CONTRÔLE DE LA SÉCURITÉ DE LA BASE À 277 ».
--   1 à 3. Le membre d'équipe d'essai, affecté à `test` seul, ne pose la catégorie propre d'un AUTRE dossier ni sur une pièce,
--          ni sur un mouvement, ni dans une règle de tiers de `test` (23514, les mots de la garde).
--   4.     Un identifiant de catégorie inconnu se refuse sous les mêmes mots que celle d'ailleurs.
--   5, 6.  Une catégorie commune, et une catégorie de `test`, passent (les contrôles POSITIFS).
--   7.     Le côté catégorie, tenu par PC7 (`garder_categorie_du_dossier`) : le chef ne fait pas passer dans `test` la catégorie
--          du voisin, citée ou non.
--   9.     Un compte rattaché à rien reçoit, sur `tiers_categories`, le refus de la porte (42501), jamais celui de la garde.
--   10.    Le catalogue : la garde `security definer`, exécutable par aucun rôle de l'API ; trois déclencheurs, la porte de
--          `tiers_categories` la première.
-- Deux mutations, qui doivent mordre : M1 (la garde accepte toute catégorie qui existe : 1 tombe), M2 (la porte retirée de
-- `tiers_categories` : 9 rend le refus de la garde).
\set ON_ERROR_STOP on
set client_min_messages = warning;
begin;
do $garde$ begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai sème des lignes ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
end $garde$;
create temp table cds_verdict (rang int, etape text, ok boolean, observe text) on commit drop;

create function pg_temp.cds_tenter(p_sub uuid, p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    set local role authenticated;
    execute p_sql;
    get diagnostics n = row_count;
    reset role;
    raise exception using errcode = 'CD000', message = 'ACCEPTÉ ' || n;
  exception when others then
    reset role;
    return case when sqlstate = 'CD000' then sqlerrm else sqlstate || ' ' || sqlerrm end;
  end;
end $f$;

do $essai$
declare
  test constant uuid := '001c7ed7-c23b-4590-901e-693489f8af24';
  membre constant uuid := '3e3b0000-0000-4000-8000-000000000001';
  chef constant uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  rien constant uuid := 'c4d00000-0000-4000-8000-0000000000e1';
  voisin uuid;
  cat_v uuid := gen_random_uuid(); cat_t uuid := gen_random_uuid(); commune uuid;
  cb uuid := gen_random_uuid(); lb uuid := gen_random_uuid(); piece_t uuid := gen_random_uuid(); piece_v uuid := gen_random_uuid();
  m_piece constant text := '23514 La catégorie d''une pièce est une catégorie commune ou une catégorie de son dossier.';
  m_mouvement constant text := '23514 La catégorie d''un mouvement est une catégorie commune ou une catégorie de son dossier.';
  m_tiers constant text := '23514 La catégorie d''un tiers est une catégorie commune ou une catégorie de son dossier.';
  m_pc7 constant text := '23514 Une catégorie ne change pas de dossier, ni ne devient commune ou propre à un dossier : ce qui la cite resterait où il est.';
  o text; q1 text; q9 text; def text;
begin
  if to_regprocedure('public.garder_categorie_dans_son_dossier()') is null then
    insert into cds_verdict values (0, '0. EN ATTENTE de la migration categorie_dans_son_dossier', true, 'absente : l''essai se joue dès que la migration y est');
    return;
  end if;
  select d.id into voisin from dossiers d where d.cabinet_id = (select cabinet_id from dossiers where id = test) and d.id <> test
     and not exists (select 1 from dossier_assignations a where a.dossier_id = d.id and a.user_id = membre) order by d.id limit 1;
  select id into commune from categories where dossier_id is null order by id limit 1;
  if voisin is null or commune is null or not exists (select 1 from dossier_assignations where user_id = membre and dossier_id = test) then
    raise exception 'ESSAI_IMPOSSIBLE : jeu de départ introuvable (le membre affecté à test, un dossier voisin, une catégorie commune).';
  end if;
  -- Le semis, en super-utilisateur.
  insert into categories (id, dossier_id, code, libelle, compte_comptable) values
    (cat_v, voisin, 'essai_cds_voisin', 'Catégorie du voisin', '606100'),
    (cat_t, test, 'essai_cds_test', 'Catégorie de test', '606300');
  insert into comptes_bancaires (id, dossier_id, libelle, compte, compte_propre_depuis) values (cb, test, 'Compte de l''essai', '512109', '2026-01-01');
  insert into lignes_bancaires (id, dossier_id, date, libelle, montant, compte_bancaire_id) values (lb, test, '2026-03-05', 'ESSAI CDS', -100, cb);
  insert into pieces (id, dossier_id, storage_path, nom_fichier) values
    (piece_t, test, test::text || '/1-essai-cds.pdf', 'essai-cds.pdf'), (piece_v, voisin, voisin::text || '/1-essai-cds.pdf', 'essai-cds.pdf');
  update pieces set categorie_id = cat_v where id = piece_v;

  q1 := format('update pieces set categorie_id = %L where id = %L', cat_v, piece_t);
  o := pg_temp.cds_tenter(membre, q1);
  insert into cds_verdict values (1, '1. le membre ne pose pas sur une pièce de test la catégorie du voisin', o = m_piece, o);
  o := pg_temp.cds_tenter(membre, format('update lignes_bancaires set categorie_id = %L, statut = ''rapprochee'' where id = %L', cat_v, lb));
  insert into cds_verdict values (2, '2. ni sur un mouvement de test', o = m_mouvement, o);
  o := pg_temp.cds_tenter(membre, format('insert into tiers_categories (dossier_id, tiers_normalise, categorie_id) values (%L, ''essai cds'', %L)', test, cat_v));
  insert into cds_verdict values (3, '3. ni dans une règle de tiers de test', o = m_tiers, o);
  o := pg_temp.cds_tenter(membre, format('update pieces set categorie_id = %L where id = %L', gen_random_uuid(), piece_t));
  insert into cds_verdict values (4, '4. un identifiant inconnu se refuse sous les mêmes mots', o = m_piece, o);
  o := pg_temp.cds_tenter(membre, format('update pieces set categorie_id = %L where id = %L', commune, piece_t));
  insert into cds_verdict values (5, '5. une catégorie commune passe (contrôle positif)', o = 'ACCEPTÉ 1', o);
  o := pg_temp.cds_tenter(membre, format('update lignes_bancaires set categorie_id = %L, statut = ''rapprochee'' where id = %L', cat_t, lb));
  insert into cds_verdict values (6, '6. une catégorie de test passe (contrôle positif)', o = 'ACCEPTÉ 1', o);
  o := pg_temp.cds_tenter(chef, format('update categories set dossier_id = %L where id = %L', test, cat_v));
  insert into cds_verdict values (7, '7. le chef ne fait pas passer dans test la catégorie du voisin (PC7)', o = m_pc7, o);
  q9 := format('insert into tiers_categories (dossier_id, tiers_normalise, categorie_id) values (%L, ''essai cds'', %L)', test, cat_v);
  o := pg_temp.cds_tenter(rien, q9);
  insert into cds_verdict values (9, '9. un compte rattaché à rien reçoit le refus de la porte, jamais celui de la garde', o like '42501 %', o);
  insert into cds_verdict values (10, '10. le catalogue : la garde, ses droits, trois déclencheurs, la porte d''abord',
    (select p.prosecdef from pg_proc p where p.oid = 'public.garder_categorie_dans_son_dossier()'::regprocedure)
    and not has_function_privilege('authenticated', 'public.garder_categorie_dans_son_dossier()', 'execute')
    and not has_function_privilege('anon', 'public.garder_categorie_dans_son_dossier()', 'execute')
    and (select count(*) from pg_trigger t where not t.tgisinternal
          and t.tgfoid = 'public.garder_categorie_dans_son_dossier()'::regprocedure) = 3
    and (select min(t.tgname collate "C") from pg_trigger t where t.tgrelid = 'public.tiers_categories'::regclass and not t.tgisinternal
          and (t.tgtype & 2) = 2) = '_acces_avant_les_gardes', 'relu');

  -- M1 : la garde accepte toute catégorie qui existe.
  begin
    def := pg_get_functiondef('public.garder_categorie_dans_son_dossier()'::regprocedure);
    if position('and (c.dossier_id is null or c.dossier_id = new.dossier_id)' in def) = 0 then raise exception 'ANCRE M1 absente'; end if;
    execute replace(def, 'and (c.dossier_id is null or c.dossier_id = new.dossier_id)', '');
    o := pg_temp.cds_tenter(membre, q1);
    raise exception using errcode = 'CD001', message = o;
  exception when others then
    insert into cds_verdict values (101, 'M1. la garde accepte toute catégorie : l''étape 1 tombe (mord si accepté)',
      sqlstate = 'CD001' and sqlerrm = 'ACCEPTÉ 1', sqlerrm);
  end;
  -- M2 : la porte retirée de `tiers_categories`.
  begin
    execute 'drop trigger _acces_avant_les_gardes on public.tiers_categories';
    o := pg_temp.cds_tenter(rien, q9);
    raise exception using errcode = 'CD001', message = o;
  exception when others then
    insert into cds_verdict values (102, 'M2. sans la porte, l''étape 9 rend le refus de la garde (mord si 23514)',
      sqlstate = 'CD001' and sqlerrm = m_tiers, sqlerrm);
  end;
end $essai$;

\pset footer off
select rang, etape, ok, observe from cds_verdict order by rang;
select count(*) filter (where not ok) || ' en faute / ' || count(*) || ' étapes' as bilan from cds_verdict;
rollback;
