-- LES CATÉGORIES DU DOSSIER QUE COUVRENT LES 2 % DU MÉDECIN, EN BASE (conception 67, MEDS3 ; MEDS1-Q9 (A) ; la migration
-- `categories_couvertes_par_les_2_pourcent`, la préparée 36, en production depuis le 08/12/2026 :
-- supabase/schema/20261208052947_categories_couvertes_par_les_2_pourcent.sql). À rejouer après toute migration qui touche cette
-- table, sa garde, `categories` et sa garde (`garder_categorie_du_dossier`), `admin_du_dossier` ou la porte d'accès. SANS LA
-- MIGRATION (la table absente du catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : les colonnes (type, nullité, défaut), les contraintes, l'index du dossier, la policy du cabinet
--      (`to authenticated`), les déclencheurs — la porte d'abord, la garde security definer à l'insertion et à la mise à jour —,
--      la garde qu'aucun rôle de session n'exécute ;
--   2. LE CABINET pose la marque sur une catégorie du dossier et la retire ; le membre d'équipe des essais (outils/membre-d-essai/,
--      pas super-administrateur, assigné à DA dans la transaction) aussi, l'auteur et la date de la pose imposés par la base ; le
--      chef, super-administrateur (la restauration), les redit à l'insertion, gardés ; une modification ne les déplace pas ;
--   3. LES REFUS DE LA GARDE : la catégorie d'un autre dossier, une catégorie commune (au chef comme au propriétaire hors de la
--      RLS), une catégorie inconnue ; une marque qui passe à un autre dossier ou à une autre catégorie ;
--   4. LA CONTRAINTE DE LIGNE, sous son nom : une seconde marque de la même catégorie ;
--   5. LE CLIENT du dossier, sa case « Dossier » cochée, ne pose pas la marque (la porte, 42501), ne la voit, ne la change ni ne
--      la retire ;
--   6. LES SUPPRESSIONS : la catégorie retirée emporte sa marque, le dossier aussi ;
--   7. COUV-Q1 (A) : un exercice validé ne fige pas la marque — elle se pose et se retire encore.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `c0e32000-0000-4000-8000`) : DA, où tout se joue, ses catégories
-- CA et CB, et DS, dont la catégorie CS ne se marque pas dans DA ; une catégorie commune CC, posée dans la transaction. Chaque
-- étape se joue dans sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les verdicts
-- voyagent dans un réglage LOCAL à la transaction (`essai.categories_couvertes`) : le fichier se joue d'un seul appel, ne crée ni
-- table ni fonction, ne contient aucune instruction de suppression hors des gestes éprouvés (annulés), et ne rend rien qui dépende
-- d'une ligne hors de ses dossiers. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  -- Le membre d'équipe des essais (ESSAIS-Q1), qui n'est pas super-administrateur : la base impose ce qu'il dit des traces.
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  da constant text := 'c0e32000-0000-4000-8000-0000000000d1';
  ds constant text := 'c0e32000-0000-4000-8000-0000000000d2';
  ca constant text := 'c0e32000-0000-4000-8000-0000000000c1';
  cb constant text := 'c0e32000-0000-4000-8000-0000000000c2';
  cs constant text := 'c0e32000-0000-4000-8000-0000000000c3';
  cc constant text := 'c0e32000-0000-4000-8000-0000000000c4';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regclass('public.categories_couvertes_par_les_2_pourcent') is not null;
  valide_2025 constant text := $q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
    nb_ecritures, total_debit, total_credit, empreinte, declaration) values ('{DA}', 2025, now(), '{CHEF}', 'tresorerie', 0, 0, 0, 0,
    repeat('0', 64), '{}'::jsonb);$q$;
  -- La marque de la catégorie {C} dans DA.
  marque constant text := $q$insert into categories_couvertes_par_les_2_pourcent (dossier_id, categorie_id) values ('{DA}', '{C}');$q$;
  -- La même, l'auteur et la date de la pose dits (la forme d'une restauration).
  datee constant text := $q$insert into categories_couvertes_par_les_2_pourcent (dossier_id, categorie_id, cree_par, cree_le)
    values ('{DA}', '{CA}', '{QUI}', '2001-02-03 04:05:06+00');$q$;
  -- La même, posée sous la session du super-administrateur (le chef) : la forme d'une restauration, qui garde ce qu'elle dit.
  -- Posée hors de toute session (le propriétaire), la base imposerait l'auteur (nul) et l'instant, comme à tout autre auteur.
  restauree constant text := $q$select set_config('request.jwt.claims', '{"sub": "{CHEF}", "role": "authenticated"}', true);$q$
    || datee || $q$ select set_config('request.jwt.claims', '', true);$q$;
  de_da constant text := $q$ from categories_couvertes_par_les_2_pourcent where dossier_id = '{DA}')$q$;
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.categories_couvertes', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration categories_couvertes_par_les_2_pourcent (conception 67, MEDS3, MEDS1-Q9)', 'ok', true,
      'observe', 'absente : les catégories que couvrent les 2 % ne se marquent pas encore ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI COUVERTES DA', cabinet, 'tresorerie', '455000'),
      (ds::uuid, 'ESSAI COUVERTES DS', cabinet, 'tresorerie', '455000');
    insert into dossier_assignations (dossier_id, user_id) values (da::uuid, membre::uuid);
    insert into memberships (user_id, dossier_id, role, droit_dossier) values (client::uuid, da::uuid, 'client', true);
    insert into categories (id, dossier_id, code, libelle, ordre, compte_comptable) values
      (ca::uuid, da::uuid, 'ESSAI_COUV_CA', 'Cadeaux (essai)', 0, '623400'),
      (cb::uuid, da::uuid, 'ESSAI_COUV_CB', 'Réceptions (essai)', 0, '625700'),
      (cs::uuid, ds::uuid, 'ESSAI_COUV_CS', 'Cadeaux (essai, DS)', 0, '623400'),
      (cc::uuid, null, 'ESSAI_COUV_CC', 'Commune (essai)', 0, '623400');

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef`, `membre` ou `client` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}.
    for e in select * from (values
      (1, '1. le catalogue : colonnes, contraintes, index, policy du cabinet, déclencheurs (la porte d''abord), la garde qu''aucun rôle de session n''exécute',
        null, 'proprio', null,
        $q$(select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text, ', ' order by a.attnum)
             from pg_attribute a where a.attrelid = 'public.categories_couvertes_par_les_2_pourcent'::regclass and a.attnum > 0 and not a.attisdropped)
           || ' | ' || (select string_agg(c.conname || ' ' || c.contype::text, ',' order by c.conname collate "C") from pg_constraint c
                         where c.conrelid = 'public.categories_couvertes_par_les_2_pourcent'::regclass)
           || ' | ' || (select string_agg(pg_get_constraintdef(c.oid), ',' order by c.conname collate "C") from pg_constraint c
                         where c.conrelid = 'public.categories_couvertes_par_les_2_pourcent'::regclass and c.contype = 'f')
           || ' | ' || (select string_agg(i.indexrelid::regclass::text, ',' order by i.indexrelid::regclass::text collate "C") from pg_index i
                         where i.indrelid = 'public.categories_couvertes_par_les_2_pourcent'::regclass)
           || ' | ' || (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || p.polpermissive::text || ' ' || pg_get_expr(p.polqual, p.polrelid)
                                          || ' ' || pg_get_expr(p.polwithcheck, p.polrelid)
                                          || ' ' || (select string_agg(r::regrole::text, ',') from unnest(p.polroles) r), ' ; ' order by p.polname)
                         from pg_policy p where p.polrelid = 'public.categories_couvertes_par_les_2_pourcent'::regclass
                          and not (p.polname = 'deux_facteurs' and not p.polpermissive))
           || ' | ' || (select string_agg(t.tgname || ' ' || t.tgtype::text || ' ' || p.proname || ' ' || p.prosecdef::text, ' ; ' order by t.tgname collate "C")
                         from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                        where t.tgrelid = 'public.categories_couvertes_par_les_2_pourcent'::regclass and not t.tgisinternal)
           || ' | ' || (has_function_privilege('authenticated', 'public.garder_categories_couvertes_par_les_2_pourcent()', 'execute')
                        or has_function_privilege('anon', 'public.garder_categories_couvertes_par_les_2_pourcent()', 'execute'))::text$q$,
        'OK', 'id uuid true true, dossier_id uuid true false, categorie_id uuid true false, cree_par uuid false true, '
          || 'cree_le timestamp with time zone true true'
          || ' | categories_couvertes_par_les_2_pourcent_categorie_id_fkey f,categories_couvertes_par_les_2_pourcent_dossier_id_fkey f,'
          || 'categories_couvertes_par_les_2_pourcent_pkey p,categories_couvertes_par_les_2_pourcent_une_par_categorie u'
          || ' | FOREIGN KEY (categorie_id) REFERENCES categories(id) ON DELETE CASCADE,FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE'
          || ' | categories_couvertes_par_les_2_pourcent_dossier,categories_couvertes_par_les_2_pourcent_pkey,categories_couvertes_par_les_2_pourcent_une_par_categorie'
          || ' | categories_couvertes_par_les_2_pourcent_cabinet * true admin_du_dossier(dossier_id) admin_du_dossier(dossier_id) authenticated'
          || ' | _acces_avant_les_gardes 23 acces_avant_les_gardes false ; categories_couvertes_par_les_2_pourcent_garde 23 garder_categories_couvertes_par_les_2_pourcent true'
          || ' | false'),
      (2, '2a. le cabinet (le chef) marque une catégorie du dossier : l''auteur et la date de la pose posés',
        null, 'chef', replace(marque, '{C}', '{CA}'),
        $q$(select count(*) || ' ' || bool_and(categorie_id = '{CA}' and cree_par = '{CHEF}' and cree_le = now())::text$q$ || de_da, 'OK', '1 true'),
      (3, '2b. le cabinet marque deux catégories du dossier, puis retire une marque',
        replace(marque, '{C}', '{CA}'), 'chef',
        replace(marque, '{C}', '{CB}') || $q$ delete from categories_couvertes_par_les_2_pourcent where categorie_id = '{CA}';$q$,
        $q$(select string_agg(categorie_id::text, ',')$q$ || de_da, 'OK', '{CB}'),
      (4, '2c. le membre d''équipe marque, l''auteur et la date qu''il dit remplacés par la base (MEDS2-Q4 (B))',
        null, 'membre', replace(datee, '{QUI}', '{CHEF}'),
        $q$(select (cree_par = '{MEMBRE}')::text || ' ' || (cree_le = now())::text$q$ || de_da, 'OK', 'true true'),
      (5, '2d. le chef, super-administrateur (la restauration), redit l''auteur et la date de la pose : gardés',
        null, 'chef', replace(datee, '{QUI}', '{MEMBRE}'),
        $q$(select (cree_par = '{MEMBRE}')::text || ' ' || (cree_le = '2001-02-03 04:05:06+00')::text$q$ || de_da, 'OK', 'true true'),
      (6, '2e. une modification ne déplace ni l''auteur ni la date de la pose, pas même celle du super-administrateur',
        replace(restauree, '{QUI}', '{MEMBRE}'), 'chef',
        $q$update categories_couvertes_par_les_2_pourcent set cree_par = '{CHEF}', cree_le = '2010-01-01' where dossier_id = '{DA}';$q$,
        $q$(select (cree_par = '{MEMBRE}')::text || ' ' || (cree_le = '2001-02-03 04:05:06+00')::text$q$ || de_da, 'OK', 'true true'),
      (7, '2f. ni celle du membre d''équipe',
        replace(restauree, '{QUI}', '{CHEF}'), 'membre',
        $q$update categories_couvertes_par_les_2_pourcent set cree_par = '{MEMBRE}', cree_le = '2010-01-01' where dossier_id = '{DA}';$q$,
        $q$(select (cree_par = '{CHEF}')::text || ' ' || (cree_le = '2001-02-03 04:05:06+00')::text$q$ || de_da, 'OK', 'true true'),
      (8, '3a. la catégorie d''un autre dossier ne se marque pas dans le dossier',
        null, 'chef', replace(marque, '{C}', '{CS}'),
        null, '23514', 'La marque « couvert par les 2 % » ne se pose que sur une catégorie du dossier : ni sur une catégorie commune à tous les cabinets, ni sur celle d''un autre dossier.'),
      (9, '3b. une catégorie commune à tous les cabinets ne se marque pas, au chef (super-administrateur)',
        null, 'chef', replace(marque, '{C}', '{CC}'),
        null, '23514', 'La marque « couvert par les 2 % » ne se pose que sur une catégorie du dossier%'),
      (10, '3c. ni au propriétaire, hors de la RLS : la garde vaut pour tout auteur',
        null, 'proprio', replace(marque, '{C}', '{CC}'),
        null, '23514', 'La marque « couvert par les 2 % » ne se pose que sur une catégorie du dossier%'),
      (11, '3d. une catégorie inconnue se refuse sous les mêmes mots, avant la clé étrangère',
        null, 'chef', replace(marque, '{C}', 'c0e32000-0000-4000-8000-0000000000ff'),
        null, '23514', 'La marque « couvert par les 2 % » ne se pose que sur une catégorie du dossier%'),
      (12, '3e. une marque ne passe pas à une autre catégorie, même du dossier',
        replace(marque, '{C}', '{CA}'), 'chef',
        $q$update categories_couvertes_par_les_2_pourcent set categorie_id = '{CB}' where dossier_id = '{DA}';$q$,
        null, '23514', 'La marque « couvert par les 2 % » ne passe ni à un autre dossier ni à une autre catégorie : retirez-la, puis posez celle de l''autre catégorie.'),
      (13, '3f. ni à un autre dossier, hors de la RLS',
        replace(marque, '{C}', '{CA}'), 'proprio',
        $q$update categories_couvertes_par_les_2_pourcent set dossier_id = '{DS}', categorie_id = '{CS}' where dossier_id = '{DA}';$q$,
        null, '23514', 'La marque « couvert par les 2 % » ne passe ni à un autre dossier ni à une autre catégorie%'),
      (14, '4. une seconde marque de la même catégorie',
        replace(marque, '{C}', '{CA}'), 'chef', replace(marque, '{C}', '{CA}'),
        null, '23505', 'duplicate key value violates unique constraint "categories_couvertes_par_les_2_pourcent_une_par_categorie"%'),
      (15, '5a. le client du dossier (« Dossier » cochée) ne pose pas la marque : sur la catégorie d''un autre dossier, la porte répond (42501) avant la garde, qui dirait le dossier de la catégorie',
        null, 'client', replace(marque, '{C}', '{CS}'),
        null, '42501', 'new row violates row-level security policy for table "categories_couvertes_par_les_2_pourcent"'),
      (16, '5b. ni ne la voit, ne la change ni ne la retire',
        replace(marque, '{C}', '{CA}'), 'client',
        $q$do $c$ begin
             if exists (select 1 from categories_couvertes_par_les_2_pourcent) then raise exception 'le client voit une marque'; end if;
             update categories_couvertes_par_les_2_pourcent set cree_le = '2010-01-01' where true;
             delete from categories_couvertes_par_les_2_pourcent where true;
           end $c$;$q$,
        $q$(select count(*) || ' ' || bool_and(cree_le = now())::text$q$ || de_da, 'OK', '1 true'),
      (17, '6a. la catégorie retirée emporte sa marque',
        replace(marque, '{C}', '{CA}'), 'chef', $q$delete from categories where id = '{CA}';$q$,
        $q$(select count(*)::text$q$ || de_da, 'OK', '0'),
      (18, '6b. la suppression du dossier emporte ses marques',
        replace(marque, '{C}', '{CA}') || replace(marque, '{C}', '{CB}'), 'proprio', $q$delete from dossiers where id = '{DA}';$q$,
        $q$(select count(*)::text$q$ || de_da, 'OK', '0'),
      (19, '7. COUV-Q1 (A) : l''exercice 2025 validé, la marque se pose et se retire encore',
        valide_2025 || replace(marque, '{C}', '{CA}'), 'chef',
        replace(marque, '{C}', '{CB}') || $q$ delete from categories_couvertes_par_les_2_pourcent where categorie_id = '{CA}';$q$,
        $q$(select string_agg(categorie_id::text, ',')$q$ || de_da, 'OK', '{CB}')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(replace(replace(replace(replace(replace(v_textes[i], '{DA}', da), '{DS}', ds),
            '{CHEF}', chef), '{MEMBRE}', membre), '{CA}', ca), '{CB}', cb), '{CS}', cs), '{CC}', cc), '{CLIENT}', client);
        end loop;
        if v_textes[1] is not null then
          execute v_textes[1];
        end if;
        begin
          if v_textes[2] is not null then
            if e.qui in ('chef', 'client', 'membre') then
              execute 'set local role authenticated';
              perform set_config('request.jwt.claims', json_build_object('sub', case e.qui when 'chef' then chef when 'membre' then membre else client end,
                'role', 'authenticated')::text, true);
            end if;
            execute v_textes[2];
            reset role;
            perform set_config('request.jwt.claims', '', true);
          end if;
          set constraints all immediate;
          set constraints all deferred;
          if v_textes[3] is not null then
            execute 'select (' || v_textes[3] || ')::text' into v_obs;
          end if;
          v_msg := coalesce(v_obs, '');
        exception when others then
          v_code := sqlstate;
          v_msg := sqlerrm;
        end;
        reset role;
        perform set_config('request.jwt.claims', '', true);
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_code := 'ESSAI';
          v_msg := sqlstate || ' ' || sqlerrm;
        end if;
      end;
      reset role;
      perform set_config('request.jwt.claims', '', true);
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape,
        'ok', v_code = e.code and v_msg like v_textes[4], 'observe', v_code || ' ' || coalesce(v_msg, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs catégories, ni leurs marques, ni la catégorie commune, ni leurs exercices validés',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, ds::uuid))
      and not exists (select 1 from categories where id in (ca::uuid, cb::uuid, cs::uuid, cc::uuid))
      and not exists (select 1 from categories_couvertes_par_les_2_pourcent where dossier_id in (da::uuid, ds::uuid))
      and not exists (select 1 from exercices_valides where dossier_id in (da::uuid, ds::uuid)),
    'observe', 'relu');
  perform set_config('essai.categories_couvertes', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.categories_couvertes')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
