-- Essai de CATDOS-Q1 — ce qu'une ligne d'un dossier cite est de son dossier : la catégorie d'une pièce, d'un mouvement ou d'un
-- tiers, la nature d'un bien, l'échéance de cotisation d'un document ou d'un mouvement, la déclaration de TVA d'un mouvement ou
-- d'une écriture ; et ce qui est cité ne change pas de dossier (la migration préparée
-- supabase/schema/20261203072733_citations_dans_leur_dossier.sql). SUR UNE RÉPLIQUE SEULEMENT, par psql (`-f`, pas `-1` :
-- le fichier ouvre et ANNULE sa propre transaction). Sans la migration, une ligne dit qu'il attend, et rien d'autre. Le récit :
-- HISTORIQUE.md, « 02/12/2026 — LE CONTRÔLE DE LA SÉCURITÉ DE LA BASE À 277 » et « 02/12/2026 — CATDOS-Q1 (B) ».
--   1 à 3.  Le membre d'équipe d'essai, affecté à `test` seul, ne pose la catégorie propre d'un AUTRE dossier ni sur une pièce,
--           ni sur un mouvement, ni dans une règle de tiers de `test` (23514, les mots de la garde).
--   4.      Un identifiant de catégorie inconnu se refuse sous les mêmes mots que celle d'ailleurs.
--   5, 6.   Une catégorie commune, et une catégorie de `test`, passent (les contrôles POSITIFS).
--   7.      Le côté catégorie, tenu par PC7 (`garder_categorie_du_dossier`) : le chef ne fait pas passer dans `test` la catégorie
--           du voisin, citée ou non.
--   8.      Ni la nature propre du voisin sur un bien de `test`, à la mise à jour comme à l'insertion.
--   9.      Un compte rattaché à rien reçoit, sur `tiers_categories`, le refus de la porte (42501), jamais celui de la garde.
--   10.     Le catalogue : la garde du citant `security definer`, celle du cité non, aucune exécutable par un rôle de l'API ; huit
--           déclencheurs du citant, trois du cité ; la porte de `tiers_categories` la première ; la garde de SECU4-Q2 la dernière
--           des BEFORE de `pieces` et de `documents_divers`, la garde du cité la dernière de ses tables.
--   11, 12. Ni l'échéance de cotisation du voisin sur un document de `test` : le membre à la mise à jour, le CLIENT de `test` à
--           son dépôt.
--   13, 14. Ni son échéance, ni sa déclaration de TVA, sur un mouvement de `test`.
--   15.     Ni sa déclaration de TVA sur une écriture du brouillon de `test`, insérée directement.
--   16.     Les contrôles POSITIFS : une nature commune, une nature de `test`, l'échéance de `test` sur un document, la déclaration
--           de `test` sur une écriture.
--   17.     Le côté cité : le chef ne fait passer dans `test` ni la nature, ni l'échéance, ni la déclaration du voisin.
-- Quatre mutations, qui doivent mordre : M1 (la garde accepte toute catégorie qui existe : 1 tombe), M2 (la porte retirée de
-- `tiers_categories` : 9 rend le refus de la garde), M3 (la garde accepte toute échéance qui existe : 11 tombe), M4 (la garde du
-- cité retirée des échéances : 17 tombe).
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
  voisin uuid; client uuid;
  cat_v uuid := gen_random_uuid(); cat_t uuid := gen_random_uuid(); commune uuid;
  cb uuid := gen_random_uuid(); lb uuid := gen_random_uuid(); piece_t uuid := gen_random_uuid(); piece_v uuid := gen_random_uuid();
  nat_v uuid := gen_random_uuid(); nat_t uuid := gen_random_uuid(); nat_c uuid; bien uuid := gen_random_uuid();
  cot_v uuid := gen_random_uuid(); cot_t uuid := gen_random_uuid(); decl_v uuid := gen_random_uuid(); decl_t uuid := gen_random_uuid();
  doc uuid := gen_random_uuid();
  m_piece constant text := '23514 La catégorie d''une pièce est une catégorie commune ou une catégorie de son dossier.';
  m_mouvement constant text := '23514 La catégorie d''un mouvement est une catégorie commune ou une catégorie de son dossier.';
  m_tiers constant text := '23514 La catégorie d''un tiers est une catégorie commune ou une catégorie de son dossier.';
  m_pc7 constant text := '23514 Une catégorie ne change pas de dossier, ni ne devient commune ou propre à un dossier : ce qui la cite resterait où il est.';
  m_bien constant text := '23514 La nature d''un bien est une nature commune ou une nature de son dossier.';
  m_document constant text := '23514 L''échéance de cotisation d''un document est une échéance de son dossier.';
  m_mvt_cot constant text := '23514 L''échéance de cotisation d''un mouvement est une échéance de son dossier.';
  m_mvt_decl constant text := '23514 La déclaration de TVA d''un mouvement est une déclaration de son dossier.';
  m_ecriture constant text := '23514 La déclaration de TVA d''une écriture est une déclaration de son dossier.';
  m_nature_dossier constant text := '23514 Une nature d''immobilisation ne change pas de dossier, ni ne devient commune ou propre à un dossier : ce qui la cite resterait où il est.';
  m_cot_dossier constant text := '23514 Une échéance de cotisation reste dans son dossier : elle ne change pas de dossier.';
  m_decl_dossier constant text := '23514 Une déclaration de TVA reste dans son dossier : elle ne change pas de dossier.';
  o text; o2 text; q1 text; q9 text; q11 text; q17 text; def text;
  ecriture_positive constant text := 'insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, declaration_tva_id) values (%L, ''2026-02-10'', ''445510'', ''Liquidation (essai)'', 10, ''debit'', %L)';
begin
  if to_regprocedure('public.garder_citation_dans_son_dossier()') is null then
    insert into cds_verdict values (0, '0. EN ATTENTE de la migration citations_dans_leur_dossier', true, 'absente : l''essai se joue dès que la migration y est');
    return;
  end if;
  select d.id into voisin from dossiers d where d.cabinet_id = (select cabinet_id from dossiers where id = test) and d.id <> test
     and not exists (select 1 from dossier_assignations a where a.dossier_id = d.id and a.user_id = membre) order by d.id limit 1;
  select id into commune from categories where dossier_id is null order by id limit 1;
  select id into nat_c from natures_immobilisation where dossier_id is null order by id limit 1;
  select user_id into client from memberships where dossier_id = test and role = 'client' order by user_id limit 1;
  if voisin is null or commune is null or nat_c is null or client is null
     or not exists (select 1 from dossier_assignations where user_id = membre and dossier_id = test) then
    raise exception 'ESSAI_IMPOSSIBLE : jeu de départ introuvable (le membre affecté à test, un dossier voisin, une catégorie et une nature communes, le client de test).';
  end if;
  -- Le semis, sous le rôle propriétaire des tables.
  insert into categories (id, dossier_id, code, libelle, compte_comptable) values
    (cat_v, voisin, 'essai_cds_voisin', 'Catégorie du voisin', '606100'),
    (cat_t, test, 'essai_cds_test', 'Catégorie de test', '606300');
  insert into comptes_bancaires (id, dossier_id, libelle, compte, compte_propre_depuis) values (cb, test, 'Compte de l''essai', '512109', '2026-01-01');
  insert into lignes_bancaires (id, dossier_id, date, libelle, montant, compte_bancaire_id) values (lb, test, '2026-03-05', 'ESSAI CDS', -100, cb);
  insert into pieces (id, dossier_id, storage_path, nom_fichier) values
    (piece_t, test, test::text || '/1-essai-cds.pdf', 'essai-cds.pdf'), (piece_v, voisin, voisin::text || '/1-essai-cds.pdf', 'essai-cds.pdf');
  update pieces set categorie_id = cat_v where id = piece_v;
  insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut) values
    (nat_v, voisin, 'Nature du voisin (essai)', 5), (nat_t, test, 'Nature de test (essai)', 3);
  insert into immobilisations (id, dossier_id, libelle, valeur, date_acquisition) values (bien, test, 'Bien de l''essai', 1000, '2026-02-01');
  insert into cotisations_declarees (id, dossier_id, echeance, montant_appele) values (cot_v, voisin, '2026-03-05', 100), (cot_t, test, '2026-03-05', 100);
  insert into declarations_tva (id, dossier_id, periode_debut, periode_fin, tva_declaree) values
    (decl_v, voisin, '2032-01-01', '2032-01-31', 0), (decl_t, test, '2031-01-01', '2031-01-31', 0);
  insert into documents_divers (id, dossier_id, storage_path, nom_fichier, categorie) values
    (doc, test, test::text || '/1-essai-cds-doc.pdf', 'essai-cds-doc.pdf', 'cotisation');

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
  o := pg_temp.cds_tenter(membre, format('update immobilisations set nature_id = %L where id = %L', nat_v, bien));
  o2 := pg_temp.cds_tenter(membre, format('insert into immobilisations (dossier_id, libelle, valeur, date_acquisition, nature_id) values (%L, ''Bien deux'', 10, ''2026-02-02'', %L)', test, nat_v));
  insert into cds_verdict values (8, '8. ni la nature du voisin sur un bien de test (mise à jour, insertion)', o = m_bien and o2 = m_bien, o || ' | ' || o2);
  q9 := format('insert into tiers_categories (dossier_id, tiers_normalise, categorie_id) values (%L, ''essai cds'', %L)', test, cat_v);
  o := pg_temp.cds_tenter(rien, q9);
  insert into cds_verdict values (9, '9. un compte rattaché à rien reçoit le refus de la porte, jamais celui de la garde', o like '42501 %', o);
  insert into cds_verdict values (10, '10. le catalogue : les gardes, leurs droits, huit et trois déclencheurs, la porte d''abord, SECU4-Q2 en dernier',
    (select p.prosecdef from pg_proc p where p.oid = 'public.garder_citation_dans_son_dossier()'::regprocedure)
    and not (select p.prosecdef from pg_proc p where p.oid = 'public.garder_dossier_d_un_objet_cite()'::regprocedure)
    and not has_function_privilege('authenticated', 'public.garder_citation_dans_son_dossier()', 'execute')
    and not has_function_privilege('anon', 'public.garder_citation_dans_son_dossier()', 'execute')
    and not has_function_privilege('authenticated', 'public.garder_dossier_d_un_objet_cite()', 'execute')
    and not has_function_privilege('anon', 'public.garder_dossier_d_un_objet_cite()', 'execute')
    and (select count(*) from pg_trigger t where not t.tgisinternal
          and t.tgfoid = 'public.garder_citation_dans_son_dossier()'::regprocedure) = 8
    and (select count(*) from pg_trigger t where not t.tgisinternal
          and t.tgfoid = 'public.garder_dossier_d_un_objet_cite()'::regprocedure) = 3
    and (select min(t.tgname collate "C") from pg_trigger t where t.tgrelid = 'public.tiers_categories'::regclass and not t.tgisinternal
          and (t.tgtype & 2) = 2) = '_acces_avant_les_gardes'
    and (select max(t.tgname collate "C") from pg_trigger t where t.tgrelid = 'public.pieces'::regclass and not t.tgisinternal
          and (t.tgtype & 2) = 2) = 'pieces_vers_un_autre_dossier'
    and (select max(t.tgname collate "C") from pg_trigger t where t.tgrelid = 'public.documents_divers'::regclass and not t.tgisinternal
          and (t.tgtype & 2) = 2) = 'documents_divers_vers_un_autre_dossier'
    and (select max(t.tgname collate "C") from pg_trigger t where t.tgrelid = 'public.cotisations_declarees'::regclass and not t.tgisinternal
          and (t.tgtype & 2) = 2) = 'cotisations_declarees_vers_un_autre_dossier'
    and (select max(t.tgname collate "C") from pg_trigger t where t.tgrelid = 'public.declarations_tva'::regclass and not t.tgisinternal
          and (t.tgtype & 2) = 2) = 'declarations_tva_vers_un_autre_dossier', 'relu');

  q11 := format('update documents_divers set attached_to_cotisation_id = %L where id = %L', cot_v, doc);
  o := pg_temp.cds_tenter(membre, q11);
  insert into cds_verdict values (11, '11. le membre ne rattache pas un document de test à l''échéance du voisin', o = m_document, o);
  -- Son fichier d'abord, à son nom : sous B6c, la ligne du client ne désigne qu'un fichier neuf de lui (« 04/12/2026 — B6C RELUE »).
  insert into storage.objects (bucket_id, name, owner, owner_id) values ('pieces', test::text || '/2-essai-cds-client.pdf', client, client::text);
  o := pg_temp.cds_tenter(client, format('insert into documents_divers (dossier_id, storage_path, nom_fichier, categorie, attached_to_cotisation_id) values (%L, %L, ''essai-cds-client.pdf'', ''cotisation'', %L)',
    test, test::text || '/2-essai-cds-client.pdf', cot_v));
  insert into cds_verdict values (12, '12. ni le client de test à son dépôt', o = m_document, o);
  o := pg_temp.cds_tenter(membre, format('update lignes_bancaires set cotisation_id = %L, categorie_id = null, statut = ''rapprochee'' where id = %L', cot_v, lb));
  insert into cds_verdict values (13, '13. ni l''échéance du voisin sur un mouvement de test', o = m_mvt_cot, o);
  o := pg_temp.cds_tenter(membre, format('update lignes_bancaires set declaration_tva_id = %L, categorie_id = null, statut = ''rapprochee'' where id = %L', decl_v, lb));
  insert into cds_verdict values (14, '14. ni sa déclaration de TVA sur un mouvement de test', o = m_mvt_decl, o);
  o := pg_temp.cds_tenter(membre, format(ecriture_positive, test, decl_v));
  insert into cds_verdict values (15, '15. ni sa déclaration de TVA sur une écriture de test insérée directement', o = m_ecriture, o);
  o := pg_temp.cds_tenter(membre, format('update immobilisations set nature_id = %L where id = %L', nat_c, bien))
    || ' | ' || pg_temp.cds_tenter(membre, format('update immobilisations set nature_id = %L where id = %L', nat_t, bien))
    || ' | ' || pg_temp.cds_tenter(membre, format('update documents_divers set attached_to_cotisation_id = %L where id = %L', cot_t, doc))
    || ' | ' || pg_temp.cds_tenter(membre, format(ecriture_positive, test, decl_t));
  insert into cds_verdict values (16, '16. une nature commune, une nature, une échéance et une déclaration de test passent (contrôles positifs)',
    o = 'ACCEPTÉ 1 | ACCEPTÉ 1 | ACCEPTÉ 1 | ACCEPTÉ 1', o);
  q17 := format('update cotisations_declarees set dossier_id = %L where id = %L', test, cot_v);
  o := pg_temp.cds_tenter(chef, format('update natures_immobilisation set dossier_id = %L where id = %L', test, nat_v))
    || ' | ' || pg_temp.cds_tenter(chef, q17)
    || ' | ' || pg_temp.cds_tenter(chef, format('update declarations_tva set dossier_id = %L where id = %L', test, decl_v));
  insert into cds_verdict values (17, '17. le chef ne fait passer dans test ni la nature, ni l''échéance, ni la déclaration du voisin',
    o = m_nature_dossier || ' | ' || m_cot_dossier || ' | ' || m_decl_dossier, o);

  -- M1 : la garde accepte toute catégorie qui existe.
  begin
    def := pg_get_functiondef('public.garder_citation_dans_son_dossier()'::regprocedure);
    if position('where c.id = v_cite and (c.dossier_id is null or c.dossier_id = new.dossier_id)' in def) = 0 then raise exception 'ANCRE M1 absente'; end if;
    execute replace(def, 'where c.id = v_cite and (c.dossier_id is null or c.dossier_id = new.dossier_id)', 'where c.id = v_cite');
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
  -- M3 : la garde accepte toute échéance de cotisation qui existe.
  begin
    def := pg_get_functiondef('public.garder_citation_dans_son_dossier()'::regprocedure);
    if position('where c.id = v_cite and c.dossier_id = new.dossier_id' in def) = 0 then raise exception 'ANCRE M3 absente'; end if;
    execute replace(def, 'where c.id = v_cite and c.dossier_id = new.dossier_id', 'where c.id = v_cite');
    o := pg_temp.cds_tenter(membre, q11);
    raise exception using errcode = 'CD001', message = o;
  exception when others then
    insert into cds_verdict values (103, 'M3. la garde accepte toute échéance : l''étape 11 tombe (mord si accepté)',
      sqlstate = 'CD001' and sqlerrm = 'ACCEPTÉ 1', sqlerrm);
  end;
  -- M4 : la garde du cité retirée des échéances.
  begin
    execute 'drop trigger cotisations_declarees_vers_un_autre_dossier on public.cotisations_declarees';
    o := pg_temp.cds_tenter(chef, q17);
    raise exception using errcode = 'CD001', message = o;
  exception when others then
    insert into cds_verdict values (104, 'M4. sans la garde du cité, l''échéance du voisin passe dans test : l''étape 17 tombe (mord si accepté)',
      sqlstate = 'CD001' and sqlerrm = 'ACCEPTÉ 1', sqlerrm);
  end;
end $essai$;

\pset footer off
select rang, etape, ok, observe from cds_verdict order by rang;
select count(*) filter (where not ok) || ' en faute / ' || count(*) || ' étapes' as bilan from cds_verdict;
rollback;
