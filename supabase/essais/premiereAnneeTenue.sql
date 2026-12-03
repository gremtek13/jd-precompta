-- LA PREMIÈRE ANNÉE TENUE D'UN DOSSIER (NEUF3-Q3 (A) ; la migration préparée `premiere_annee_tenue`,
-- supabase/preparees/20261203120000_premiere_annee_tenue.sql). Le récit : HISTORIQUE.md, « 03/12/2026 — NEUF3-Q3 (A) : LA
-- PREMIÈRE ANNÉE TENUE D'UN DOSSIER (PRÉPARÉE, PAS APPLIQUÉE) ». À rejouer après toute migration qui touche `dossiers` : ses
-- policies d'écriture, ses déclencheurs ou ses contraintes. SANS LA MIGRATION (la colonne absente du catalogue), il se dit EN
-- ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : un entier nullable SANS défaut ; sa borne, telle que le module la redit (`PREMIERE_ANNEE_MINIMALE` et
--      `PREMIERE_ANNEE_MAXIMALE`, src/lib/premiereAnneeTenue.ts) ; le déclencheur qui fait avancer la version du dossier à toute mise
--      à jour, avec le corps de sa fonction ; et ce que dit l'en-tête de la migration de qui peut écrire : aucun droit par colonne
--      sur `dossiers`, et les deux policies d'écriture — la mise à jour au cabinet du dossier, l'insertion au chef ;
--   2. LA BORNE : le chef dit une année de 2000 à 2100, la remet à « non dite » (nulle) ; avant 2000, après 2100, sur deux chiffres,
--      sur cinq, zéro : la base refuse, sous le nom de la contrainte, au chef comme au propriétaire hors de la RLS ; à la création,
--      avec l'année ou sans elle (la base ne pose AUCUN défaut : une restauration d'avant réinsère la colonne nulle) ;
--   3. QUI ÉCRIT, QUI LIT : le membre d'équipe assigné au dossier écrit l'année, pas celui qui ne l'est pas, et aucun ne crée de
--      dossier ; le client du dossier LIT l'année avec le reste de la ligne mais ne l'écrit pas (aucune ligne atteinte, sans erreur),
--      ni ne la remet à nul, ni ne crée de dossier (42501) ;
--   4. LA VERSION : changer l'année fait avancer `updated_at` ; une écriture qui retient la version lue avant un autre changement
--      n'atteint plus la ligne (VERS-Q2 : la carte de l'onglet Informations le dit et relit), la version à jour s'écrit.
--
-- Trois comptes nommés par les autres essais : le chef (super-administrateur du cabinet du dossier `test`), le client d'essai (que le
-- jeu rattache à DA par `memberships`) et le membre d'équipe d'essai (ESSAIS-Q1 ; assigné à DA, jamais à DB). Un jeu qui a changé
-- (le client du cabinet, le membre chef ou rattaché) arrête l'essai plutôt que de le laisser ne rien prouver.
--
-- Deux dossiers jetables du cabinet du dossier `test` (préfixe `9a3e0000-0000-4000-8000`) : DA, assigné au membre, rattaché au client ;
-- DB, nu ; et DC, que le chef crée dans l'étape qui l'éprouve. Chaque étape se joue dans sa sous-transaction et s'y ANNULE
-- (`ANNULATION_ETAPE`) : ce que le propriétaire pose d'abord, puis le geste (du chef, du membre ou du client sous la RLS, ou du
-- propriétaire), puis la fin de la transaction simulée (`set constraints all immediate`), puis ce qu'on relit ; le jeu s'annule à la
-- fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL à la transaction
-- (`essai.premiere_annee_tenue`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune instruction de
-- suppression, ne met jamais à jour sans `where`, et ne rend rien qui dépende d'une ligne hors de ses dossiers. Hors de l'outil
-- d'exécution, il se joue en UNE transaction (`psql -1`).
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  da constant text := '9a3e0000-0000-4000-8000-0000000000d1';
  db constant text := '9a3e0000-0000-4000-8000-0000000000d2';
  dc constant text := '9a3e0000-0000-4000-8000-0000000000d3';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := exists (select 1 from pg_attribute a where a.attrelid = 'public.dossiers'::regclass
                                          and a.attname = 'premiere_annee_tenue' and not a.attisdropped);
  hors_borne constant text := 'new row for relation "dossiers" violates check constraint "dossiers_premiere_annee_tenue_bornee"';
  refus_rls constant text := 'new row violates row-level security policy for table "dossiers"';
  e record; v_code text; v_msg text; v_obs text; v_textes text[]; v_sub text;
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.premiere_annee_tenue', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration premiere_annee_tenue (NEUF3-Q3)', 'ok', true,
      'observe', 'absente : la première année tenue d''un dossier ne se garde pas encore ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  if exists (select 1 from super_admins where user_id in (client::uuid, membre::uuid))
     or exists (select 1 from cabinet_admins where user_id = client::uuid)
     or exists (select 1 from memberships where user_id = membre::uuid)
     or not exists (select 1 from cabinet_admins where user_id = membre::uuid and cabinet_id = cabinet and role <> 'comptable_en_chef') then
    raise exception 'Le jeu a changé : le client est du cabinet, ou le membre n''est pas un simple membre du cabinet du dossier test ; l''essai ne prouverait rien.';
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id) values
      (da::uuid, 'ESSAI NEUF3Q3 DA', cabinet),
      (db::uuid, 'ESSAI NEUF3Q3 DB', cabinet);
    insert into memberships (user_id, dossier_id, role) values (client::uuid, da::uuid, 'client');
    insert into dossier_assignations (user_id, dossier_id) values (membre::uuid, da::uuid);

    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef`, `membre` ou `client` sous la RLS,
    -- `proprio` hors d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus
    -- (un `%` s'y lit comme dans LIKE)}.
    for e in select * from (values
      (1, '1. le catalogue : un entier nullable sans défaut ; sa borne de 2000 à 2100 ; le déclencheur de version sur toute mise à jour, avec le corps qui la fait avancer',
        null, 'proprio', null,
        $q$(select format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text from pg_attribute a
             where a.attrelid = 'public.dossiers'::regclass and a.attname = 'premiere_annee_tenue' and not a.attisdropped)
           || ' | ' || (select pg_get_constraintdef(c.oid) from pg_constraint c
                         where c.conrelid = 'public.dossiers'::regclass and c.conname = 'dossiers_premiere_annee_tenue_bornee')
           || ' | ' || (select t.tgtype::text || ' ' || coalesce(nullif(t.tgattr::text, ''), 'toute') || ' ' || t.tgenabled::text
                         from pg_trigger t where t.tgrelid = 'public.dossiers'::regclass and t.tgname = '_version_tenue_par_la_base')
           || ' | ' || (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.tenir_la_version()'::regprocedure)$q$,
        'OK', 'integer false false | CHECK (((premiere_annee_tenue >= 2000) AND (premiere_annee_tenue <= 2100))) | 19 toute O | cc526ba4faec732cbf77debf0bc2f359'),
      (2, '1b. à qui la colonne s''ouvre : aucun droit par colonne sur dossiers, et les deux policies d''écriture que la migration décrit (le cabinet du dossier met à jour, le chef insère)',
        null, 'proprio', null,
        $q$(select count(*)::text from pg_attribute a where a.attrelid = 'public.dossiers'::regclass and a.attnum > 0 and not a.attisdropped and a.attacl is not null)
           || ' | ' || (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || coalesce(pg_get_expr(p.polqual, p.polrelid), '-')
                                          || ' ' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-'), ' ; ' order by p.polname)
                         from pg_policy p where p.polrelid = 'public.dossiers'::regclass and p.polname in ('dossiers_update', 'dossiers_write'))$q$,
        'OK', '0 | dossiers_update w admin_du_dossier(id) admin_du_dossier(id) ; dossiers_write a - est_chef_du_cabinet(cabinet_id)'),
      (3, '2. le chef du cabinet dit la première année tenue de DA : acceptée',
        null, 'chef', $q$update dossiers set premiere_annee_tenue = 2026 where id = '{DA}';$q$,
        $q$(select premiere_annee_tenue::text from dossiers where id = '{DA}')$q$, 'OK', '2026'),
      (4, '2b. … la borne basse, 2000 : acceptée',
        null, 'chef', $q$update dossiers set premiere_annee_tenue = 2000 where id = '{DA}';$q$,
        $q$(select premiere_annee_tenue::text from dossiers where id = '{DA}')$q$, 'OK', '2000'),
      (5, '2c. … la borne haute, 2100 : acceptée',
        null, 'chef', $q$update dossiers set premiere_annee_tenue = 2100 where id = '{DA}';$q$,
        $q$(select premiere_annee_tenue::text from dossiers where id = '{DA}')$q$, 'OK', '2100'),
      (6, '2d. … et la remet à « non dite » (nulle) : acceptée, tout se réclame comme hier',
        $q$update dossiers set premiere_annee_tenue = 2026 where id = '{DA}';$q$, 'chef', $q$update dossiers set premiere_annee_tenue = null where id = '{DA}';$q$,
        $q$(select coalesce(premiere_annee_tenue::text, 'nul') from dossiers where id = '{DA}')$q$, 'OK', 'nul'),
      (7, '3. une année avant la borne (1999) : refusée, sous le nom de la contrainte',
        null, 'chef', $q$update dossiers set premiere_annee_tenue = 1999 where id = '{DA}';$q$,
        null, '23514', hors_borne),
      (8, '3b. … après la borne (2101) : refusée de même',
        null, 'chef', $q$update dossiers set premiere_annee_tenue = 2101 where id = '{DA}';$q$,
        null, '23514', hors_borne),
      (9, '3c. … une année sur deux chiffres (26) : refusée de même',
        null, 'chef', $q$update dossiers set premiere_annee_tenue = 26 where id = '{DA}';$q$,
        null, '23514', hors_borne),
      (10, '3d. … un millésime mal frappé (20266) : refusé de même',
        null, 'chef', $q$update dossiers set premiere_annee_tenue = 20266 where id = '{DA}';$q$,
        null, '23514', hors_borne),
      (11, '3e. … zéro : refusé de même',
        null, 'chef', $q$update dossiers set premiere_annee_tenue = 0 where id = '{DA}';$q$,
        null, '23514', hors_borne),
      (12, '3f. le propriétaire, hors de la RLS : refusé de même',
        null, 'proprio', $q$update dossiers set premiere_annee_tenue = 1999 where id = '{DA}';$q$,
        null, '23514', hors_borne),
      (13, '4. le chef crée un dossier en posant l''année en cours (« Nouveau dossier » la pose) : accepté',
        null, 'chef', $q$insert into dossiers (id, nom, cabinet_id, premiere_annee_tenue) values ('{DC}', 'ESSAI NEUF3Q3 DC', '{CABINET}', 2026);$q$,
        $q$(select premiere_annee_tenue::text from dossiers where id = '{DC}')$q$, 'OK', '2026'),
      (14, '4b. … l''insertion d''hier, sans l''année : acceptée, l''année nulle — la base ne pose aucun défaut',
        null, 'chef', $q$insert into dossiers (id, nom, cabinet_id) values ('{DC}', 'ESSAI NEUF3Q3 DC', '{CABINET}');$q$,
        $q$(select coalesce(premiere_annee_tenue::text, 'nul') from dossiers where id = '{DC}')$q$, 'OK', 'nul'),
      (15, '4c. … la création d''un dossier à l''année hors borne : refusée de même',
        null, 'chef', $q$insert into dossiers (id, nom, cabinet_id, premiere_annee_tenue) values ('{DC}', 'ESSAI NEUF3Q3 DC', '{CABINET}', 1999);$q$,
        null, '23514', hors_borne),
      (16, '5. le membre d''équipe assigné à DA dit l''année : acceptée',
        null, 'membre', $q$update dossiers set premiere_annee_tenue = 2026 where id = '{DA}';$q$,
        $q$(select premiere_annee_tenue::text from dossiers where id = '{DA}')$q$, 'OK', '2026'),
      (17, '5b. … le même membre, sur DB où il n''est pas assigné : aucune ligne atteinte, sans erreur',
        null, 'membre', $q$update dossiers set premiere_annee_tenue = 2026 where id = '{DB}';$q$,
        $q$(select coalesce(premiere_annee_tenue::text, 'nul') from dossiers where id = '{DB}')$q$, 'OK', 'nul'),
      (18, '5c. … il ne crée pas de dossier (le chef seul), avec l''année ou sans elle : refusé par la RLS',
        null, 'membre', $q$insert into dossiers (id, nom, cabinet_id, premiere_annee_tenue) values ('{DC}', 'ESSAI NEUF3Q3 DC', '{CABINET}', 2026);$q$,
        null, '42501', refus_rls),
      (19, '6. le client de DA lit la première année avec le reste de la ligne',
        $q$update dossiers set premiere_annee_tenue = 2026 where id = '{DA}';$q$, 'client',
        $q$select set_config('essai.lu_par_le_client', coalesce((select premiere_annee_tenue::text from dossiers where id = '{DA}'), 'ligne non lue'), true);$q$,
        $q$current_setting('essai.lu_par_le_client')$q$, 'OK', '2026'),
      (20, '6b. … il ne l''écrit pas : sa mise à jour n''atteint aucune ligne, sans erreur — l''année reste celle du cabinet',
        $q$update dossiers set premiere_annee_tenue = 2020 where id = '{DA}';$q$, 'client',
        $q$update dossiers set premiere_annee_tenue = 2026 where id = '{DA}';$q$,
        $q$(select premiere_annee_tenue::text from dossiers where id = '{DA}')$q$, 'OK', '2020'),
      (21, '6c. … ni ne la remet à « non dite » : l''année reste celle du cabinet',
        $q$update dossiers set premiere_annee_tenue = 2020 where id = '{DA}';$q$, 'client',
        $q$update dossiers set premiere_annee_tenue = null where id = '{DA}';$q$,
        $q$(select coalesce(premiere_annee_tenue::text, 'nul') from dossiers where id = '{DA}')$q$, 'OK', '2020'),
      (22, '6d. … ni ne crée de dossier : refusé par la RLS',
        null, 'client', $q$insert into dossiers (id, nom, cabinet_id, premiere_annee_tenue) values ('{DC}', 'ESSAI NEUF3Q3 DC', '{CABINET}', 2026);$q$,
        null, '42501', refus_rls),
      (23, '7. la version : changer l''année fait avancer `updated_at` (la carte de l''onglet Informations retient la version lue)',
        $q$select set_config('essai.version_avant', (select updated_at::text from dossiers where id = '{DA}'), true);$q$, 'chef',
        $q$update dossiers set premiere_annee_tenue = 2026 where id = '{DA}';$q$,
        $q$(select (updated_at > current_setting('essai.version_avant')::timestamptz)::text from dossiers where id = '{DA}')$q$, 'OK', 'true'),
      (24, '7b. … une écriture qui retient la version lue avant un autre changement n''atteint plus la ligne : l''année du premier changement reste (VERS-Q2)',
        $q$select set_config('essai.version_lue', (select updated_at::text from dossiers where id = '{DA}'), true);
           update dossiers set premiere_annee_tenue = 2026 where id = '{DA}';$q$, 'chef',
        $q$update dossiers set premiere_annee_tenue = 2025 where id = '{DA}' and updated_at = current_setting('essai.version_lue')::timestamptz;$q$,
        $q$(select premiere_annee_tenue::text from dossiers where id = '{DA}')$q$, 'OK', '2026'),
      (25, '7c. … le contrôle positif : la version lue à jour s''écrit',
        $q$select set_config('essai.version_lue', (select updated_at::text from dossiers where id = '{DA}'), true);$q$, 'chef',
        $q$update dossiers set premiere_annee_tenue = 2025 where id = '{DA}' and updated_at = current_setting('essai.version_lue')::timestamptz;$q$,
        $q$(select premiere_annee_tenue::text from dossiers where id = '{DA}')$q$, 'OK', '2025')
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(replace(replace(replace(v_textes[i], '{DA}', da), '{DB}', db), '{DC}', dc), '{CABINET}', cabinet::text);
        end loop;
        if v_textes[1] is not null then
          execute v_textes[1];
        end if;
        begin
          if v_textes[2] is not null then
            if e.qui <> 'proprio' then
              v_sub := case e.qui when 'chef' then chef when 'membre' then membre else client end;
              execute 'set local role authenticated';
              perform set_config('request.jwt.claims', json_build_object('sub', v_sub, 'role', 'authenticated')::text, true);
            end if;
            execute v_textes[2];
            reset role;
            perform set_config('request.jwt.claims', '', true);
          end if;
          -- La fin de la transaction, simulée : les déclencheurs différés jugent ce que le geste a laissé.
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

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni le rattachement du client, ni l''assignation du membre',
    'ok', not exists (select 1 from dossiers where id in (da::uuid, db::uuid, dc::uuid))
      and not exists (select 1 from memberships where dossier_id in (da::uuid, db::uuid, dc::uuid))
      and not exists (select 1 from dossier_assignations where dossier_id in (da::uuid, db::uuid, dc::uuid)),
    'observe', 'relu');
  perform set_config('essai.premiere_annee_tenue', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.premiere_annee_tenue')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
