-- LA NATURE « TAXABLE » D'UNE CATÉGORIE DE RECETTE, ÉPROUVÉE EN BASE (TVACMP-Q1 (A), 09/12/2026 ; la migration n° 43,
-- `nature_taxable_des_recettes`, en production depuis le 10/12/2026 (310, collée) :
-- supabase/schema/20261210090100_nature_taxable_des_recettes.sql ; son retour :
-- supabase/preparees/retour/). À rejouer après toute migration qui touche `natures_de_recette_pour_la_franchise`, sa contrainte, sa
-- garde (`garder_natures_de_recette_pour_la_franchise`), `admin_du_dossier`, `dossiers.statut_tva` ou la porte d'accès. Le module qui
-- lit la nature : src/lib/franchiseDesRecettesTaxables.ts (`NATURE_TAXABLE_PREVUE`, levé). SANS LA MIGRATION (la contrainte des
-- natures sans « taxable » ET le commentaire de la table d'avant elle), il se dit EN ATTENTE et n'écrit rien. Deux marques plutôt
-- qu'une : la contrainte retirée seule, la migration en base (son commentaire), l'essai se joue et le dit en faute — il ne
-- prend pas pour « pas encore appliquée » ce qu'il éprouve.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : la contrainte élargie à trois natures, seule contrainte de vérification de la table, et le commentaire de la
--      table, à son empreinte ;
--   2. LA POSE : le cabinet (le chef) et le membre d'équipe des essais (outils/membre-d-essai/, pas super-administrateur, assigné au
--      dossier dans la transaction) disent « taxable » une catégorie du dossier ou une commune, l'auteur et la date imposés par la
--      base ; une nature changée en « taxable », ou de « taxable » à une autre, est une pose nouvelle ; l'insertion du
--      super-administrateur (la restauration) garde l'auteur et la date qu'elle dit ;
--   3. CE QUE LA BASE NE JUGE PAS : le statut de TVA du dossier — « taxable » se pose dans un dossier en franchise, et un dossier
--      exonéré qui la porte passe redevable sans refus (l'écran ne l'offre que dans un dossier exonéré, le calcul ne la lit que là) ;
--   4. LE CLIENT du dossier, sa case « Dossier » cochée, ne la pose pas (la porte, 42501), ne la voit, ne la change ni ne la retire ;
--      sur la catégorie d'un autre dossier, la porte répond avant la garde, jamais les mots de celle-ci ;
--   5. LA GARDE pour « taxable » comme pour les deux autres : la catégorie d'un autre dossier se refuse ; une seconde nature de la
--      même catégorie aussi (la contrainte d'unicité) ;
--   6. LA CONTRAINTE : une nature hors des trois, ou « Taxable » (la casse compte), se refuse sous son nom ; « exonérée » et
--      « activité propre » se posent comme hier.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `c0e43000-0000-4000-8000`) : DA, exonéré, où tout se joue, ses
-- catégories CA et CB, et DS, en franchise, dont la catégorie CS ne se marque pas dans DA ; une catégorie commune CC, posée dans la
-- transaction. Chaque étape se joue dans sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le
-- relit. Les verdicts voyagent dans un réglage LOCAL à la transaction (`essai.nature_taxable`) : le fichier se joue d'un seul appel,
-- ne crée ni table ni fonction, ne contient aucune instruction de suppression hors des gestes éprouvés (annulés), et ne rend rien
-- qui dépende d'une ligne hors de ses dossiers. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`). Données
-- FICTIVES.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  -- Le membre d'équipe des essais (ESSAIS-Q1), qui n'est pas super-administrateur : la base impose ce qu'il dit des traces.
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  da constant text := 'c0e43000-0000-4000-8000-0000000000d1';
  ds constant text := 'c0e43000-0000-4000-8000-0000000000d2';
  ca constant text := 'c0e43000-0000-4000-8000-0000000000c1';
  cb constant text := 'c0e43000-0000-4000-8000-0000000000c2';
  cs constant text := 'c0e43000-0000-4000-8000-0000000000c3';
  cc constant text := 'c0e43000-0000-4000-8000-0000000000c4';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regclass('public.natures_de_recette_pour_la_franchise') is not null
    and (exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.natures_de_recette_pour_la_franchise')
                   and c.conname = 'natures_de_recette_pour_la_franchise_nature' and strpos(pg_get_constraintdef(c.oid), '''taxable''') > 0)
         or strpos(coalesce(obj_description(to_regclass('public.natures_de_recette_pour_la_franchise'), 'pg_class'), ''), 'TVACMP-Q1') > 0);
  -- La nature {N} de la catégorie {C} dans DA.
  nature constant text := $q$insert into natures_de_recette_pour_la_franchise (dossier_id, categorie_id, nature) values ('{DA}', '{C}', '{N}');$q$;
  nature_datee constant text := $q$insert into natures_de_recette_pour_la_franchise (dossier_id, categorie_id, nature, pose_par, pose_le)
    values ('{DA}', '{C}', 'taxable', '{QUI}', '2001-02-03 04:05:06+00');$q$;
  de_da constant text := $q$ from natures_de_recette_pour_la_franchise where dossier_id = '{DA}')$q$;
  refus_categorie constant text := 'La nature d''une recette ne se pose que sur une catégorie du dossier ou une catégorie commune, jamais sur celle d''un autre dossier.';
  refus_contrainte constant text := 'new row for relation "natures_de_recette_pour_la_franchise" violates check constraint "natures_de_recette_pour_la_franchise_nature"%';
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.nature_taxable', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration nature_taxable_des_recettes (TVACMP-Q1, la préparée 43)', 'ok', true,
      'observe', 'absente : ni la contrainte des natures n''admet « taxable », ni le commentaire de la table ne nomme TVACMP-Q1 ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva) values
      (da::uuid, 'ESSAI TAXABLE DA', cabinet, 'tresorerie', '455000', 'exonere'),
      (ds::uuid, 'ESSAI TAXABLE DS', cabinet, 'tresorerie', '455000', 'franchise');
    insert into dossier_assignations (dossier_id, user_id) values (da::uuid, membre::uuid);
    insert into memberships (user_id, dossier_id, role, droit_dossier) values (client::uuid, da::uuid, 'client', true);
    insert into categories (id, dossier_id, code, libelle, ordre, compte_comptable) values
      (ca::uuid, da::uuid, 'ESSAI_TVACMP_CA', 'Expertises (essai)', 0, '706000'),
      (cb::uuid, da::uuid, 'ESSAI_TVACMP_CB', 'Redevance de collaboration (essai)', 0, '706000'),
      (cs::uuid, ds::uuid, 'ESSAI_TVACMP_CS', 'Expertises (essai, DS)', 0, '706000'),
      (cc::uuid, null, 'ESSAI_TVACMP_CC', 'Commune (essai)', 0, '706000');

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef`, `membre` ou `client` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}.
    for e in select * from (values
      (1, '1. le catalogue : la contrainte élargie à trois natures, seule contrainte de vérification de la table, et le commentaire de la table, à son empreinte',
        null, 'proprio', null,
        $q$(select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'public.natures_de_recette_pour_la_franchise'::regclass
             and c.conname = 'natures_de_recette_pour_la_franchise_nature')
           || ' | ' || (select count(*) from pg_constraint c where c.conrelid = 'public.natures_de_recette_pour_la_franchise'::regclass and c.contype = 'c')::text
           || ' | ' || md5(obj_description('public.natures_de_recette_pour_la_franchise'::regclass, 'pg_class'))$q$,
        'OK', 'CHECK ((nature = ANY (ARRAY[''exoneree''::text, ''activite_propre''::text, ''taxable''::text]))) | 1 | 7fb96c70c40f9a4d5276c8b7cbd2a439'),
      (2, '2a. le cabinet (le chef) dit « taxable » une catégorie de recette du dossier exonéré : l''auteur et la date de la pose posés',
        null, 'chef', replace(replace(nature, '{C}', '{CA}'), '{N}', 'taxable'),
        $q$(select nature || ' ' || (pose_par = '{CHEF}')::text || ' ' || (pose_le = now())::text$q$ || de_da, 'OK', 'taxable true true'),
      (3, '2b. le membre d''équipe des essais la dit d''une catégorie commune, pour ce dossier : l''auteur et la date qu''il dit remplacés par les siens',
        null, 'membre', replace(replace(nature_datee, '{C}', '{CC}'), '{QUI}', '{CHEF}'),
        $q$(select nature || ' ' || (pose_par = '{MEMBRE}')::text || ' ' || (pose_le = now())::text$q$ || de_da, 'OK', 'taxable true true'),
      (4, '2c. une nature « exonérée » changée en « taxable » est une pose nouvelle : l''auteur et la date du geste, jamais ceux qu''on dit',
        replace(replace(nature, '{C}', '{CA}'), '{N}', 'exoneree'), 'membre',
        $q$update natures_de_recette_pour_la_franchise set nature = 'taxable', pose_par = '{CHEF}', pose_le = '2010-01-01' where dossier_id = '{DA}';$q$,
        $q$(select nature || ' ' || (pose_par = '{MEMBRE}')::text || ' ' || (pose_le = now())::text$q$ || de_da, 'OK', 'taxable true true'),
      (5, '2d. « taxable » changée en « activité propre » par le chef : une pose nouvelle, comme hier',
        replace(replace(nature, '{C}', '{CA}'), '{N}', 'taxable'), 'chef',
        $q$update natures_de_recette_pour_la_franchise set nature = 'activite_propre' where dossier_id = '{DA}';$q$,
        $q$(select nature || ' ' || (pose_par = '{CHEF}')::text$q$ || de_da, 'OK', 'activite_propre true'),
      (6, '2e. la restauration (le chef, super-administrateur) insère une nature « taxable » sous l''auteur et la date qu''elle dit',
        null, 'chef', replace(replace(nature_datee, '{C}', '{CA}'), '{QUI}', '{MEMBRE}'),
        $q$(select nature || ' ' || (pose_par = '{MEMBRE}')::text || ' ' || (pose_le = '2001-02-03 04:05:06+00')::text$q$ || de_da,
        'OK', 'taxable true true'),
      (7, '3a. la base ne juge pas le statut de TVA : « taxable » se pose dans un dossier en franchise',
        null, 'chef',
        $q$insert into natures_de_recette_pour_la_franchise (dossier_id, categorie_id, nature) values ('{DS}', '{CS}', 'taxable');$q$,
        $q$(select string_agg(d.statut_tva || ':' || n.nature, ',') from natures_de_recette_pour_la_franchise n join dossiers d on d.id = n.dossier_id
             where n.dossier_id = '{DS}')$q$, 'OK', 'franchise:taxable'),
      (8, '3b. ni ne refuse le statut changé : le dossier exonéré qui porte une nature « taxable » passe redevable, la nature reste',
        replace(replace(nature, '{C}', '{CA}'), '{N}', 'taxable'), 'chef',
        $q$update dossiers set statut_tva = 'redevable' where id = '{DA}';$q$,
        $q$(select string_agg(d.statut_tva || ':' || n.nature, ',') from natures_de_recette_pour_la_franchise n join dossiers d on d.id = n.dossier_id
             where n.dossier_id = '{DA}')$q$, 'OK', 'redevable:taxable'),
      (9, '4a. le client du dossier (« Dossier » cochée) ne dit pas « taxable » une catégorie : la porte répond (42501)',
        null, 'client', replace(replace(nature, '{C}', '{CA}'), '{N}', 'taxable'),
        null, '42501', 'new row violates row-level security policy for table "natures_de_recette_pour_la_franchise"'),
      (10, '4b. ni ne voit, ne change ni ne retire une nature « taxable »',
        replace(replace(nature, '{C}', '{CA}'), '{N}', 'taxable'), 'client',
        $q$do $c$ begin
             if exists (select 1 from natures_de_recette_pour_la_franchise) then
               raise exception 'le client voit une nature';
             end if;
             update natures_de_recette_pour_la_franchise set nature = 'exoneree' where true;
             delete from natures_de_recette_pour_la_franchise where true;
           end $c$;$q$,
        $q$(select string_agg(nature, ',')$q$ || de_da, 'OK', 'taxable'),
      (11, '4c. sur la catégorie d''un autre dossier, le client reçoit la réponse de la porte (42501), jamais les mots de la garde',
        null, 'client', replace(replace(nature, '{C}', '{CS}'), '{N}', 'taxable'),
        null, '42501', 'new row violates row-level security policy for table "natures_de_recette_pour_la_franchise"'),
      (12, '5a. la garde, pour « taxable » aussi : la catégorie d''un autre dossier se refuse',
        null, 'chef', replace(replace(nature, '{C}', '{CS}'), '{N}', 'taxable'),
        null, '23514', refus_categorie),
      (13, '5b. une seconde nature de la même catégorie dans le dossier : « taxable » après « exonérée »',
        replace(replace(nature, '{C}', '{CA}'), '{N}', 'exoneree'), 'chef', replace(replace(nature, '{C}', '{CA}'), '{N}', 'taxable'),
        null, '23505', 'duplicate key value violates unique constraint "natures_de_recette_pour_la_franchise_une_par_categorie"%'),
      (14, '6a. une nature hors des trois se refuse, sous le nom de la contrainte',
        null, 'chef', replace(replace(nature, '{C}', '{CA}'), '{N}', 'autre'),
        null, '23514', refus_contrainte),
      (15, '6b. la casse compte : « Taxable » se refuse aussi',
        null, 'chef', replace(replace(nature, '{C}', '{CA}'), '{N}', 'Taxable'),
        null, '23514', refus_contrainte),
      (16, '6c. « exonérée » et « activité propre » se posent comme hier, à côté d''une « taxable »',
        replace(replace(nature, '{C}', '{CC}'), '{N}', 'taxable'), 'chef',
        replace(replace(nature, '{C}', '{CA}'), '{N}', 'exoneree') || replace(replace(nature, '{C}', '{CB}'), '{N}', 'activite_propre'),
        $q$(select string_agg(nature, ',' order by nature collate "C")$q$ || de_da, 'OK', 'activite_propre,exoneree,taxable')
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

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs catégories, ni la commune, ni leurs natures',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, ds::uuid))
      and not exists (select 1 from categories where id in (ca::uuid, cb::uuid, cs::uuid, cc::uuid))
      and not exists (select 1 from natures_de_recette_pour_la_franchise where dossier_id in (da::uuid, ds::uuid) or categorie_id = cc::uuid),
    'observe', 'relu');
  perform set_config('essai.nature_taxable', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.nature_taxable')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
