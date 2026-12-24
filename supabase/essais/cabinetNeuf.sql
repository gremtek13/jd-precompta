-- Essai NEUF — un cabinet NEUF, du premier jour, et son étanchéité envers le cabinet déjà là. SUR UNE RÉPLIQUE SEULEMENT, par
-- psql (`-f`, pas `-1` : le fichier ouvre et ANNULE sa propre transaction). Le récit : HISTORIQUE.md, « 02/12/2026 — LE
-- CABINET NEUF : LA RELECTURE ADVERSE DU PREMIER JOUR ».
-- Le cabinet neuf se crée comme `create-cabinet` le fait (supabase/functions/create-cabinet/index.ts) : une ligne de
-- `cabinets` au seul nom, son compte, la ligne `comptable_en_chef` de `cabinet_admins` — et rien dans `options_des_cabinets`
-- (un cabinet neuf n'a que le socle, OPT1). S'y ajoutent un comptable de son équipe (comme `create-team-member`). Le cabinet
-- « d'avant » est celui que la réplique porte : rien ici ne le nomme, tout se lit au catalogue.
--   1.  Le socle : aucune ligne d'option pour le cabinet neuf, et `modules_ouverts_du_dossier` rend la liste vide.
--   2.  Ce que le chef neuf LIT, table par table et vue par vue (public et storage, depuis pg_class) : rien, hors de sa ligne
--       de `cabinets`, de son équipe, du catalogue des rôles, des taux de la BCE et des catégories et natures COMMUNES.
--       `storage.objects` (2b à 2f), sur deux logos d'essai, un par cabinet, au chemin que la page de la charte dépose : sous la
--       lecture publique d'hier, le seau `cabinet-logos` se LISTE par tout rôle (policy sans `to`) — les identifiants de tous
--       les cabinets ; 2b à 2e se disent EN ATTENTE DE NEUF-Q1 (A) tant que la migration `logos_des_cabinets_sans_listage`
--       n'est pas en base. Après elle, ni l'anonyme, ni un compte d'un autre cabinet, ni un client d'un autre cabinet ne
--       listent le logo d'un cabinet, et le client, même de son cabinet, aucun (il le voit par l'adresse publique). Dans les
--       deux états, son chef et son équipe le listent, et le chef le dépose et le retire comme l'API le fait (2f). Un catalogue
--       qui ne dit ni l'un ni l'autre état met 2b à 2e EN FAUTE.
--   3.  Chaque fonction `security definer` exécutable par `authenticated`, appelée par le chef neuf sur le dossier, le cabinet
--       et les objets du cabinet d'avant : un refus 42501 (ou « introuvable »), ou une réponse de la liste fermée des
--       lectures qui ne rendent que ce qui est au chef (faux, nul, son cabinet, ses plafonds). Une fonction neuve qui répond
--       autre chose, ou qui refuse pour une autre raison avant l'accès, est EN FAUTE.
--   4.  L'amorçage : le dossier neuf prend le cabinet du chef (déclencheur) et un code de collecte ; un dossier au cabinet
--       d'avant se refuse ; le plan du dossier est celui du catalogue ; « appliquer le modèle du cabinet » sans modèle
--       n'écrit rien ; le chef ne voit que les catégories communes ; il règle sa charte, pas celle d'avant, ni ses plafonds ;
--       il ne passe pas dans l'autre cabinet ; ni une règle de tiers de l'autre cabinet ; son comptable n'est affecté que
--       chez lui, et une affectation d'un comptable d'avant sur le dossier neuf reste inerte.
--   5.  Le socle seul : le chef n'ouvre pas un module (le super-administrateur seul), et la publication d'une situation se
--       refuse (OPT6 : le reste de la frontière de la tenue, dans frontiereDeLaTenue.sql).
-- Cinq mutations, qui doivent mordre (psql -v mutation=M1…M5) : M1 (une lecture de `dossiers` ouverte à tous : 2 tombe),
-- M2 (`plafonds_de_l_assistant` rend tous les cabinets : 3 tombe), M3 (le déclencheur qui pose le cabinet du dossier
-- désactivé : 4 tombe), M4 (la tenue ouverte au cabinet neuf : 1 et 5 tombent), M5 (une lecture publique des logos remise,
-- la migration de NEUF-Q1 (A) en base : 2b à 2e tombent ; avant elle, rien ne change, les étapes attendent).
\set ON_ERROR_STOP on
\if :{?mutation}
\else
\set mutation aucune
\endif
set client_min_messages = warning;
begin;
do $garde$ begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai sème des lignes ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
end $garde$;
select set_config('essai.mutation', :'mutation', true);
create temp table cn_verdict (rang numeric, etape text, ok boolean, observe text, attend text) on commit drop;
grant all on cn_verdict to authenticated, anon;

-- Le cabinet neuf, comme create-cabinet le crée ; son comptable, comme create-team-member.
insert into auth.users (id, email) values
  ('a0e10000-0000-4000-8000-0000000000c1', 'chef.neuf@exemple.invalid'),
  ('a0e10000-0000-4000-8000-0000000000c2', 'comptable.neuf@exemple.invalid');
insert into cabinets (id, nom) values ('a0e10000-0000-4000-8000-0000000000ca', 'Cabinet neuf (essai)');
insert into cabinet_admins (user_id, cabinet_id, role, email) values
  ('a0e10000-0000-4000-8000-0000000000c1', 'a0e10000-0000-4000-8000-0000000000ca', 'comptable_en_chef', 'chef.neuf@exemple.invalid'),
  ('a0e10000-0000-4000-8000-0000000000c2', 'a0e10000-0000-4000-8000-0000000000ca', 'comptable', 'comptable.neuf@exemple.invalid');
-- Deux logos d'essai au chemin que la page de la charte dépose (`<cabinet>/logo-<instant>.<ext>`) : un au cabinet neuf, un au
-- cabinet d'avant (le premier autre cabinet, comme l'essai le lit plus bas). Sans eux, un seau vide ne prouverait rien.
insert into storage.objects (bucket_id, name) values ('cabinet-logos', 'a0e10000-0000-4000-8000-0000000000ca/logo-1764633600000.png');
insert into storage.objects (bucket_id, name)
  select 'cabinet-logos', c.id::text || '/logo-1764633600001.png' from cabinets c
   where c.id <> 'a0e10000-0000-4000-8000-0000000000ca' order by c.created_at, c.id limit 1;

-- Les mutations.
do $mut$ begin
  case current_setting('essai.mutation')
    when 'M1' then execute 'create policy cn_mutation on public.dossiers for select to authenticated using (true)';
    when 'M2' then execute $f$create or replace function public.plafonds_de_l_assistant()
      returns table(cabinet_id uuid, limite_ia_alerte_usd numeric, limite_ia_blocage_usd numeric)
      language sql stable security definer set search_path to 'public'
      as 'select c.id, c.limite_ia_alerte_usd, c.limite_ia_blocage_usd from public.cabinets c'$f$;
    when 'M3' then execute 'alter table public.dossiers disable trigger dossiers_set_cabinet_id';
    when 'M4' then execute $f$insert into public.options_des_cabinets (cabinet_id, module, ouverte)
      values ('a0e10000-0000-4000-8000-0000000000ca', 'tenue', true)$f$;
    when 'M5' then execute $f$create policy cn_mutation_logos on storage.objects for select using (bucket_id = 'cabinet-logos')$f$;
    else null;
  end case;
end $mut$;

-- Une instruction jouée sous l'identité donnée (nul : anon), dans une sous-transaction ; rend « ACCEPTÉ n », le premier
-- champ de la première ligne (« RENDU … »), ou le code et le message du refus.
create function pg_temp.cn_tenter(p_sub uuid, p_sql text, p_rendre boolean default false, p_garder boolean default false) returns text language plpgsql as $f$
declare n bigint; v text;
begin
  begin
    if p_sub is null then
      perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
      set local role anon;
    else
      perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', 'aal2')::text, true);
      set local role authenticated;
    end if;
    if p_rendre then
      execute p_sql into v;
      reset role;
      raise exception using errcode = 'CN001', message = 'RENDU ' || coalesce(v, '(nul)');
    end if;
    execute p_sql;
    get diagnostics n = row_count;
    reset role;
    -- Gardée (l'amorçage du dossier neuf, dont la suite a besoin) : l'écriture reste ; sinon elle s'annule.
    if p_garder then return 'ACCEPTÉ ' || n; end if;
    raise exception using errcode = 'CN000', message = 'ACCEPTÉ ' || n;
  exception when others then
    reset role;
    return case when sqlstate in ('CN000', 'CN001') then sqlerrm else sqlstate || ' ' || sqlerrm end;
  end;
end $f$;

do $essai$
declare
  neuf constant uuid := 'a0e10000-0000-4000-8000-0000000000ca';
  chef constant uuid := 'a0e10000-0000-4000-8000-0000000000c1';
  comptable constant uuid := 'a0e10000-0000-4000-8000-0000000000c2';
  avant uuid; dossier_avant uuid; comptable_avant uuid; dossier_neuf uuid;
  r record; i int; nom text; typ text; lit text; args text[]; q text; o text; attendu text; ok boolean;
  n_tables int := 0; n_fonctions int := 0; fautes_tables text := ''; fautes_fonctions text := ''; logos text;
  communes_cat bigint; communes_nat bigint; roles bigint;
  -- Le seau des logos (2b à 2f) : l'état du catalogue, un compte du cabinet d'avant et un de ses clients (ni l'un ni l'autre
  -- super-administrateur, que admin_du_cabinet comprend), et la requête qui liste le logo d'un cabinet.
  logos_hier boolean; logos_migree boolean; attend_logos text; etat_logos text; compte_avant uuid; client_avant uuid;
  logos_avant bigint; liste_du_cabinet constant text := $q$select count(*)::text from storage.objects where bucket_id = 'cabinet-logos' and name like %L$q$;
begin
  -- Le cabinet d'avant : le plus ancien qui tient un dossier. La réplique semée porte, avant le cabinet de ses dossiers, la
  -- ligne que pose la migration multi-cabinets (20260907164843), sans dossier : « le plus ancien » seul l'y prenait, et l'essai
  -- s'arrêtait sur « aucun cabinet avec un dossier » (25/12/2026).
  select c.id into avant from cabinets c
   where c.id <> neuf and exists (select 1 from dossiers d where d.cabinet_id = c.id)
   order by c.created_at, c.id limit 1;
  select d.id into dossier_avant from dossiers d where d.cabinet_id = avant
   order by (select count(*) from pieces p where p.dossier_id = d.id) desc, d.id limit 1;
  select user_id into comptable_avant from cabinet_admins where cabinet_id = avant and role = 'comptable' order by user_id limit 1;
  if avant is null or dossier_avant is null then
    raise exception 'La réplique ne porte aucun cabinet avec un dossier : l''essai ne prouverait rien.';
  end if;
  select ca.user_id into compte_avant from cabinet_admins ca
   where ca.cabinet_id = avant and not exists (select 1 from super_admins s where s.user_id = ca.user_id)
   order by (ca.role = 'comptable_en_chef') desc, ca.user_id limit 1;
  select m.user_id into client_avant from memberships m join dossiers d on d.id = m.dossier_id
   where d.cabinet_id = avant and not exists (select 1 from cabinet_admins ca where ca.user_id = m.user_id)
     and not exists (select 1 from super_admins s where s.user_id = m.user_id)
   order by m.user_id limit 1;
  select count(*) into logos_avant from storage.objects where bucket_id = 'cabinet-logos' and name like avant::text || '/%';
  -- NEUF-Q1 (A) : la lecture publique d'hier, mot pour mot, ou la lecture du cabinet que la migration pose, lues par leur nom.
  logos_hier := exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'cabinet_logos_lecture_publique'
                          and p.polcmd = 'r' and p.polpermissive and p.polroles = array[0]::oid[]
                          and pg_get_expr(p.polqual, p.polrelid) = '(bucket_id = ''cabinet-logos''::text)' and p.polwithcheck is null)
                and not exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'cabinet_logos_lecture_du_cabinet');
  logos_migree := exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'cabinet_logos_lecture_du_cabinet'
                            and p.polcmd = 'r' and p.polpermissive and p.polroles = array['authenticated'::regrole]::oid[])
                  and not exists (select 1 from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'cabinet_logos_lecture_publique');
  attend_logos := case when logos_hier then 'NEUF-Q1' end;
  etat_logos := case when logos_migree then '' when logos_hier then ' (sous la lecture publique d''hier)'
                     else ' ; le catalogue ne dit ni la lecture publique d''hier ni la lecture du cabinet de NEUF-Q1' end;
  select count(*) into communes_cat from categories where dossier_id is null;
  select count(*) into communes_nat from natures_immobilisation where dossier_id is null;
  select count(*) into roles from roles_comptables;

  -- 1. Le socle.
  o := (select count(*)::text from options_des_cabinets where cabinet_id = neuf);
  insert into cn_verdict values (1, '1. le cabinet neuf n''a aucune ligne d''option (le socle seul)', o = '0', o || ' ligne(s)', null);

  -- 2. Ce que le chef neuf lit, avant d'avoir le moindre dossier.
  for r in select c.oid::regclass::text as t, s.nspname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            where s.nspname in ('public', 'storage') and c.relkind in ('r', 'p', 'v', 'm') order by 1 loop
    n_tables := n_tables + 1;
    o := pg_temp.cn_tenter(chef, format('select count(*)::text from %s', r.t), true);
    attendu := case r.t
      when 'cabinets' then 'RENDU 1'
      when 'cabinet_admins' then 'RENDU 2'
      when 'categories' then 'RENDU ' || communes_cat
      when 'natures_immobilisation' then 'RENDU ' || communes_nat
      when 'roles_comptables' then 'RENDU ' || roles
      when 'taux_change_bce' then 'RENDU ' || (select count(*) from taux_change_bce)
      when 'storage.objects' then 'RENDU 0'
      else 'RENDU 0' end;
    if r.t = 'storage.objects' then
      logos := o;
    elsif o <> attendu and o not like '42501 %' then
      fautes_tables := fautes_tables || r.t || ' (' || o || ') ';
    end if;
  end loop;
  insert into cn_verdict values (2, '2. le chef neuf ne lit rien du cabinet d''avant, table par table (' || n_tables || ' tables et vues)',
    fautes_tables = '' and n_tables >= 120, coalesce(nullif(fautes_tables, ''), 'rien'), null);
  -- 2b à 2e : sous la lecture d'hier, EN ATTENTE DE NEUF-Q1 tant que l'observé ne tient pas ; sous celle de la migration,
  -- jugées ; ni l'une ni l'autre, EN FAUTE.
  insert into cn_verdict values (3, '2b. le chef neuf ne liste, de tout le stockage, que le logo de son cabinet',
    (logos_hier or logos_migree) and logos = 'RENDU 1', logos || etat_logos, attend_logos);
  o := pg_temp.cn_tenter(null, $q$select count(*)::text from storage.objects where bucket_id = 'cabinet-logos'$q$, true);
  insert into cn_verdict values (4, '2c. sans session, le seau public des logos ne se liste pas',
    (logos_hier or logos_migree) and o = 'RENDU 0', o || etat_logos, attend_logos);
  if compte_avant is null then
    o := 'aucun compte du cabinet d''avant hors du super-administrateur';
  else
    o := pg_temp.cn_tenter(compte_avant, format(liste_du_cabinet, neuf::text || '/%'), true)
      || ' / ' || pg_temp.cn_tenter(chef, format(liste_du_cabinet, avant::text || '/%'), true)
      || ' / ' || pg_temp.cn_tenter(comptable, format(liste_du_cabinet, avant::text || '/%'), true);
  end if;
  insert into cn_verdict values (4.1, '2d. un compte du cabinet d''avant ne liste pas le logo du cabinet neuf, ni le chef neuf et son comptable celui d''avant',
    (logos_hier or logos_migree) and o = 'RENDU 0 / RENDU 0 / RENDU 0', o || etat_logos, attend_logos);
  if client_avant is null then
    o := 'aucun client du cabinet d''avant';
  else
    o := pg_temp.cn_tenter(client_avant, $q$select count(*)::text from storage.objects where bucket_id = 'cabinet-logos'$q$, true);
  end if;
  insert into cn_verdict values (4.2, '2e. un client du cabinet d''avant ne liste aucun logo, ni celui du cabinet neuf ni celui du sien (il le voit par l''adresse publique)',
    (logos_hier or logos_migree) and o = 'RENDU 0', o || etat_logos, attend_logos);
  -- 2f, dans les deux états : la lecture du cabinet tient, et le chef dépose et retire comme l'API (un INSERT et un DELETE qui
  -- rendent leurs lignes : la lecture s'y applique ; le retrait sous le réglage que l'API pose).
  o := pg_temp.cn_tenter(chef, format(liste_du_cabinet, neuf::text || '/%'), true)
    || ' / ' || pg_temp.cn_tenter(comptable, format(liste_du_cabinet, neuf::text || '/%'), true)
    || ' / ' || case when compte_avant is null then 'aucun compte d''avant'
                     else pg_temp.cn_tenter(compte_avant, format(liste_du_cabinet, avant::text || '/%'), true) end
    || ' / ' || pg_temp.cn_tenter(chef, format($q$with i as (insert into storage.objects (bucket_id, name) values ('cabinet-logos', %L) returning 1) select count(*)::text from i$q$,
                                              neuf::text || '/logo-1764633600002.png'), true)
    || ' / ' || pg_temp.cn_tenter(chef, format($q$select set_config('storage.allow_delete_query', 'true', true) is null; with d as (delete from storage.objects where bucket_id = 'cabinet-logos' and name = %L returning 1) select count(*)::text from d$q$,
                                              neuf::text || '/logo-1764633600000.png'), true);
  insert into cn_verdict values (4.3, '2f. le chef neuf et son comptable listent le logo de leur cabinet, un compte d''avant le sien ; le chef dépose et retire le sien',
    o = 'RENDU 1 / RENDU 1 / RENDU ' || logos_avant || ' / RENDU 1 / RENDU 1', o, null);

  -- 3. Chaque fonction security definer, sur les objets du cabinet d'avant.
  for r in select p.oid, p.proname, p.proretset, p.proargnames, p.proargtypes, p.pronargs
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute')
              and p.prorettype <> 'trigger'::regtype order by 2, 6 loop
    n_fonctions := n_fonctions + 1;
    args := '{}';
    for i in 0 .. r.pronargs - 1 loop
      nom := r.proargnames[i + 1]; typ := format_type(r.proargtypes[i], null);
      lit := case
        when typ = 'uuid' and nom = 'p_dossier_id' then quote_literal(dossier_avant)
        when typ = 'uuid' and nom = 'p_cabinet_id' then quote_literal(avant)
        when typ = 'uuid' then coalesce(quote_literal((case
            when nom = 'p_membership_id' then (select id from memberships where dossier_id in (select id from dossiers where cabinet_id = avant) order by id limit 1)
            when nom = 'p_situation_id' then (select id from situations_publiees where dossier_id in (select id from dossiers where cabinet_id = avant) order by id limit 1)
            when nom = 'p_prevision_id' then (select id from previsions_publiees where dossier_id in (select id from dossiers where cabinet_id = avant) order by id limit 1)
            when nom = 'p_id' then (select id from ecritures_libres where dossier_id in (select id from dossiers where cabinet_id = avant) order by id limit 1)
            when nom = 'p_facture_id' then (select id from factures_emises where dossier_id = dossier_avant order by id limit 1)
            when nom = 'p_piece_id' then (select id from pieces where dossier_id = dossier_avant order by id limit 1)
            when nom = 'p_ligne_bancaire_id' then (select id from lignes_bancaires where dossier_id = dossier_avant order by id limit 1)
            when nom = 'p_contact_id' then (select id from contacts where dossier_id = dossier_avant order by id limit 1)
            when nom = 'p_article_id' then (select id from articles where dossier_id = dossier_avant order by id limit 1)
            when nom = 'p_encaissement_id' then (select id from encaissements_factures where dossier_id = dossier_avant order by id limit 1)
            when nom = 'p_devis_id' then (select id from devis where dossier_id = dossier_avant order by id limit 1)
            when nom = 'p_operation_id' then (select id from operations_caisse where dossier_id = dossier_avant order by id limit 1)
          end)::text), 'gen_random_uuid()')
        when typ = 'text' and nom = 'p_chemin' then coalesce(quote_literal((select o2.name from storage.objects o2
            where o2.bucket_id = 'pieces' and (storage.foldername(o2.name))[1] = dossier_avant::text order by o2.name limit 1)), '''x''')
        when typ = 'text' then '''x'''
        when typ in ('integer', 'smallint', 'bigint') then '2026'
        when typ = 'numeric' then '1'
        when typ = 'date' then '''2026-01-15'''
        when typ = 'boolean' then 'false'
        when typ = 'jsonb' then '''{}'''
        when typ like '%[]' then '''{}'''
        when typ like 'timestamp%' then 'now()'
        else 'null' end;
      args := args || (lit || '::' || typ);
    end loop;
    if r.proname = 'plafonds_de_l_assistant' then
      q := format('select count(*)::text from public.plafonds_de_l_assistant() where cabinet_id <> %L', neuf);
    elsif r.proretset then
      q := format('select count(*)::text || '' ligne(s)'' from public.%I(%s)', r.proname, array_to_string(args, ', '));
    else
      q := format('select (public.%I(%s))::text', r.proname, array_to_string(args, ', '));
    end if;
    o := pg_temp.cn_tenter(chef, q, true);
    ok := o like '42501 %' or o like 'P0002 %introuvable%' or case r.proname
      when 'mon_cabinet_id' then o = 'RENDU ' || neuf
      when 'plafonds_de_l_assistant' then o = 'RENDU 0'
      when 'dossiers_au_rib_a_confirmer' then o = 'RENDU {"dossiers": []}'
      when 'droits_sur_le_dossier' then o like 'RENDU {%' and o not like '%true%'
      when 'fichier_designe' then o in ('RENDU (nul)', 'RENDU false')
      when 'fichier_fige' then o in ('RENDU (nul)', 'RENDU false')
      when 'original_d_un_import' then o in ('RENDU (nul)', 'RENDU false')
      -- Les fonctions de migrations PRÉPARÉES, que le banc des préparées (outils/preparees/banc.py, la chaîne) rencontre :
      -- EXD2 (`exercices_du_dossier`) refuse en 42501 hors des dossiers que le compte administre depuis REPET6-Q1 (A)
      -- (04/12/2026 ; elle rendait nul ou rien), le cas commun ; C7 (`deux_facteurs_exiges`) ne dit que l'appelant lui-même
      -- — le chef neuf, qui n'a aucune exigence ; B2 (`documents_et_demandes`), faux ; B6a (`case_dossier_de_l_acces`), le prédicat `lit_le_dossier`, faux ;
      -- B6c (`lectures_du_client_resserrees`), `fichier_de_ses_depots` (un fichier de ses dépôts) et `fichier_neuf_de_l_appelant`
      -- (un fichier qu'il a déposé et qu'aucune ligne ne désigne : le fichier d'un autre cabinet ne l'est jamais), faux. Chacune
      -- à sa valeur exacte, jamais un motif.
      when 'lit_le_dossier' then o = 'RENDU false'
      when 'fichier_de_ses_depots' then o = 'RENDU false'
      when 'fichier_neuf_de_l_appelant' then o = 'RENDU false'
      when 'deux_facteurs_satisfaits' then o = 'RENDU true'
      when 'deux_facteurs_avant_requete' then o = 'RENDU '
      when 'ma_double_authentification' then o = 'RENDU {"espace": "cabinet", "exigee": false, "satisfaite": true}'
      else r.proname in ('admin_du_cabinet', 'admin_du_dossier', 'client_du_dossier', 'document_du_cabinet_publie',
                         'est_chef_du_cabinet', 'gere_la_banque', 'gere_la_caisse', 'gere_les_ventes', 'is_super_admin',
                         'original_libere', 'prevision_publiee_en_cours', 'situation_publiee_en_cours') and o = 'RENDU false' end;
    if not ok then fautes_fonctions := fautes_fonctions || r.proname || ' (' || left(o, 80) || ') '; end if;
  end loop;
  insert into cn_verdict values (5, '3. chaque fonction security definer refuse le cabinet d''avant au chef neuf (' || n_fonctions || ' fonctions)',
    fautes_fonctions = '' and n_fonctions >= 140, coalesce(nullif(fautes_fonctions, ''), 'rien'), null);

  -- 4. L'amorçage d'un dossier neuf.
  o := pg_temp.cn_tenter(chef, $q$insert into dossiers (nom) values ('Premier dossier (essai)')$q$, false, true);
  select d2.id into dossier_neuf from dossiers d2 where d2.nom = 'Premier dossier (essai)' and d2.cabinet_id = neuf;
  insert into cn_verdict values (6, '4. le chef crée un dossier : le déclencheur pose son cabinet et un code de collecte',
    o = 'ACCEPTÉ 1' and dossier_neuf is not null and (select code_email is not null from dossiers where id = dossier_neuf),
    o || ' ; cabinet ' || coalesce((select (d2.cabinet_id = neuf)::text from dossiers d2 where d2.nom = 'Premier dossier (essai)'), 'aucun'), null);
  if dossier_neuf is null then
    -- Sans dossier, la suite ne prouverait rien : chaque étape qui en dépend se dit tombée.
    insert into cn_verdict values (7, '4b à 5 : non jouées (aucun dossier neuf)', false, 'aucun dossier', null);
    return;
  end if;
  o := pg_temp.cn_tenter(chef, format('insert into dossiers (nom, cabinet_id) values (''Intrus (essai)'', %L)', avant));
  insert into cn_verdict values (7, '4b. un dossier au cabinet d''avant se refuse', o like '42501 %', o, null);
  o := pg_temp.cn_tenter(chef, format('select count(*)::text from plan_du_dossier(%L) where origine is distinct from (select origine from plan_du_dossier(%L) limit 1)', dossier_neuf, dossier_neuf), true);
  o := pg_temp.cn_tenter(chef, format('select count(*)::text from plan_du_dossier(%L)', dossier_neuf), true) || ' / ' || o;
  insert into cn_verdict values (8, '4c. le plan du dossier neuf : un compte par rôle du catalogue, d''une seule origine',
    o = 'RENDU ' || roles || ' / RENDU 0', o, null);
  o := pg_temp.cn_tenter(chef, format('select appliquer_modele_du_cabinet(%L)::text', dossier_neuf), true);
  insert into cn_verdict values (9, '4d. « appliquer le modèle du cabinet » sans modèle n''écrit rien au plan du dossier',
    (o = 'RENDU 0' or o like 'P0001 %' or o like '22023 %')
      and not exists (select 1 from plan_comptable_dossier where dossier_id = dossier_neuf), o, null);
  o := pg_temp.cn_tenter(chef, 'select count(*)::text from categories', true);
  insert into cn_verdict values (10, '4e. le chef neuf ne voit que les catégories communes', o = 'RENDU ' || communes_cat, o, null);
  o := pg_temp.cn_tenter(chef, format('update cabinets set couleur_primaire = ''#123456'' where id = %L', neuf))
    || ' / ' || pg_temp.cn_tenter(chef, format('update cabinets set couleur_primaire = ''#123456'', logo_storage_path = null where id = %L', avant))
    || ' / ' || pg_temp.cn_tenter(chef, format('update cabinets set limite_ia_blocage_usd = 1000 where id = %L', neuf));
  insert into cn_verdict values (11, '4f. sa charte se règle, celle d''avant ne se touche pas, ses plafonds ne se règlent pas',
    o like 'ACCEPTÉ 1 / ACCEPTÉ 0 / P0001 %' or o like 'ACCEPTÉ 1 / ACCEPTÉ 0 / 42501 %', o, null);
  o := pg_temp.cn_tenter(chef, format('update cabinet_admins set cabinet_id = %L where user_id = %L', avant, chef))
    || ' / ' || pg_temp.cn_tenter(chef, format('insert into cabinet_admins (user_id, cabinet_id, role) values (%L, %L, ''comptable'')', comptable, avant));
  insert into cn_verdict values (12, '4g. le chef ne passe pas dans le cabinet d''avant, ni n''y inscrit son comptable',
    o like '42501 % / 42501 %', o, null);
  o := pg_temp.cn_tenter(chef, format('insert into tiers_categories_cabinet (cabinet_id, tiers_normalise, categorie_id) values (%L, ''essai'', %L)',
    avant, (select id from categories where dossier_id is null order by id limit 1)));
  insert into cn_verdict values (13, '4h. ni une règle de tiers dans le cabinet d''avant', o like '42501 %', o, null);
  o := pg_temp.cn_tenter(chef, format('insert into dossier_assignations (dossier_id, user_id) values (%L, %L)', dossier_avant, comptable))
    || ' / ' || pg_temp.cn_tenter(chef, format('insert into dossier_assignations (dossier_id, user_id) values (%L, %L)', dossier_neuf, comptable), false, true)
    || ' / ' || pg_temp.cn_tenter(comptable, format('select admin_du_dossier(%L)::text || admin_du_dossier(%L)::text', dossier_neuf, dossier_avant), true);
  insert into cn_verdict values (14, '4i. son comptable ne s''affecte que chez lui, et n''ouvre que le dossier neuf',
    o like '42501 % / ACCEPTÉ 1 / RENDU truefalse', o, null);
  if comptable_avant is not null then
    o := pg_temp.cn_tenter(chef, format('insert into dossier_assignations (dossier_id, user_id) values (%L, %L)', dossier_neuf, comptable_avant), false, true)
      || ' / ' || pg_temp.cn_tenter(comptable_avant, format('select admin_du_dossier(%L)::text', dossier_neuf), true);
    insert into cn_verdict values (15, '4j. un comptable d''avant affecté au dossier neuf n''y entre pas (l''affectation reste inerte)',
      o like '% / RENDU false', o, null);
  end if;

  -- 5. Le socle seul.
  o := pg_temp.cn_tenter(chef, format('select regler_option_du_cabinet(%L, ''tenue'', true)::text', neuf), true);
  insert into cn_verdict values (16, '5. le chef n''ouvre pas un module de son cabinet (le super-administrateur seul)', o like '42501 %', o, null);
  o := pg_temp.cn_tenter(chef, format('select modules_ouverts_du_dossier(%L)::text', dossier_neuf), true);
  insert into cn_verdict values (17, '5b. les modules du dossier neuf : aucun', o = 'RENDU {}', o, null);
  -- 5c. Le chemin d'`enregistrer_ecriture_libre` (hors de la RLS, comme frontiereDeLaTenue.sql) : la frontière refuse.
  begin
    perform set_config('jd.ecriture_libre', dossier_neuf::text, true);
    insert into ecritures_libres (id, dossier_id, exercice, numero, date, libelle, motif, lignes, cree_par)
    values (gen_random_uuid(), dossier_neuf, 2026, 1, date '2026-03-31', 'Essai NEUF', 'Essai',
            '[{"compte":"606000","sens":"debit","montant":1},{"compte":"512000","sens":"credit","montant":1}]'::jsonb, chef);
    o := 'ACCEPTÉE';
  exception when others then
    o := sqlstate || ' ' || sqlerrm;
  end;
  insert into cn_verdict values (18, '5c. sans la tenue, l''écriture libre du dossier neuf se refuse (OPT6)', o like 'P0001 %', o, null);
end $essai$;

select rang, etape,
       case when ok then 'juste' when attend is not null then 'EN ATTENTE DE ' || attend else 'EN FAUTE' end as verdict,
       left(observe, 400) as observe
  from cn_verdict order by rang;
select 'cabinetNeuf : ' || count(*) || ' étapes, ' || count(*) filter (where not ok and attend is null) || ' en faute, '
       || count(*) filter (where not ok and attend is not null) || ' en attente d''une question, mutation '
       || current_setting('essai.mutation') as bilan
  from cn_verdict;
rollback;
