-- LES TROIS PREMIERS CARACTÈRES D'UN COMPTE D'ÉCRITURE, EN BASE (PCG3-Q4 (A) ; la migration `compte_au_plan_general`, la préparée
-- 37, en production depuis le 08/12/2026 : supabase/schema/20261208052821_compte_au_plan_general.sql). À rejouer après toute
-- migration qui touche `ecritures_brouillon`, ses contraintes ou ses gardes. SANS LA MIGRATION (la contrainte absente du
-- catalogue), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : la contrainte, de ligne, validée, telle que le catalogue la rend ;
--   2. CE QUI PASSE : sous la session du chef (la RLS jugée), cinq comptes que l'écran AVERTIT sans que la base les refuse — une
--      racine du plan (628900), des lettres après trois chiffres (401AE), la classe 8 (899), un chapitre absent du cadre (191000),
--      un compte en zéro terminal (610500, art. 1131-2 : conforme, il ne s'avertit même pas) ;
--   3. CE QUI SE REFUSE (23514, sous le nom de la contrainte) : une classe 0 (006000), une classe 9 (906000), des lettres en tête
--      (AB1000), une lettre en deuxième place (6A1000), une espace dans les trois premiers caractères (« 60 6000 », que l'écran
--      lit 606000 : la base juge ce qu'elle garde), un compte vide, des chiffres arabes-indiens (٦٠٦000) ; au propriétaire hors
--      de la RLS aussi ;
--   4. LA MISE À JOUR d'une ligne : vers une classe 9, refusée ; vers une classe 7, acceptée ;
--   5. UNE INSERTION DE PLUSIEURS LIGNES dont une seule est fausse : rien n'est écrit.
--
-- Un dossier jetable du cabinet du dossier `test` (préfixe `c0e37000-0000-4000-8000`), DA, où tout se joue. Chaque étape se joue
-- dans sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les verdicts voyagent dans
-- un réglage LOCAL à la transaction (`essai.compte_au_plan_general`) : le fichier se joue d'un seul appel, ne crée ni table ni
-- fonction, ne contient aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors de son dossier. Hors de
-- l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  da constant text := 'c0e37000-0000-4000-8000-0000000000d1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := exists (select 1 from pg_constraint c where c.conrelid = 'public.ecritures_brouillon'::regclass
                                          and c.conname = 'ecritures_brouillon_compte_au_plan_general');
  -- Une ligne du brouillon de DA, sans source, au compte {C}.
  ligne constant text := $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens)
    values ('{DA}', '2026-03-02', '{C}', 'Essai PCG3-Q4', 10, 'debit');$q$;
  de_da constant text := $q$ from ecritures_brouillon where dossier_id = '{DA}')$q$;
  refus constant text := 'new row for relation "ecritures_brouillon" violates check constraint "ecritures_brouillon_compte_au_plan_general"';
  e record; v_code text; v_msg text; v_obs text; v_textes text[];
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.compte_au_plan_general', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration compte_au_plan_general (PCG3-Q4)', 'ok', true,
      'observe', 'absente : le compte d''une ligne du brouillon ne se juge pas encore ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values
      (da::uuid, 'ESSAI PCG3-Q4 DA', cabinet, 'tresorerie', '455000');
    -- Une étape : {rang, étape, ce que le PROPRIÉTAIRE pose d'abord, qui fait le geste (`chef` sous la RLS, `proprio` hors
    -- d'elle), le geste, ce qu'on relit, le code attendu (`OK` : accepté) et ce qu'on relit, ou les mots du refus}.
    for e in select * from (values
      (1, '1. le catalogue : la contrainte de ligne, validée, telle que le catalogue la rend',
        null, 'proprio', null,
        $q$(select string_agg(c.conname || ' ' || c.contype::text || ' ' || c.convalidated::text || ' ' || pg_get_constraintdef(c.oid), ' ; ')
             from pg_constraint c where c.conrelid = 'public.ecritures_brouillon'::regclass and c.conname like '%compte_au_plan_general%')$q$,
        'OK', 'ecritures_brouillon_compte_au_plan_general c true CHECK ((compte ~ ''^[1-8][0-9]{2}''::text))'),
      (2, '2. le chef écrit cinq comptes que l''écran avertit sans que la base les refuse : 628900, 401AE, 899, 191000, 610500',
        null, 'chef',
        replace(ligne, '{C}', '628900') || replace(ligne, '{C}', '401AE') || replace(ligne, '{C}', '899')
          || replace(ligne, '{C}', '191000') || replace(ligne, '{C}', '610500'),
        $q$(select string_agg(compte, ',' order by compte collate "C")$q$ || de_da, 'OK', '191000,401AE,610500,628900,899'),
      (3, '3a. une classe 0 se refuse', null, 'chef', replace(ligne, '{C}', '006000'), null, '23514', refus),
      (4, '3b. une classe 9 se refuse', null, 'chef', replace(ligne, '{C}', '906000'), null, '23514', refus),
      (5, '3c. des lettres en tête se refusent', null, 'chef', replace(ligne, '{C}', 'AB1000'), null, '23514', refus),
      (6, '3d. une lettre en deuxième place se refuse', null, 'chef', replace(ligne, '{C}', '6A1000'), null, '23514', refus),
      (7, '3e. une espace dans les trois premiers caractères se refuse (la base juge ce qu''elle garde)', null, 'chef',
        replace(ligne, '{C}', '60 6000'), null, '23514', refus),
      (8, '3f. un compte vide se refuse', null, 'chef', replace(ligne, '{C}', ''), null, '23514', refus),
      (9, '3g. des chiffres arabes-indiens se refusent (des chiffres ASCII seulement)', null, 'chef',
        replace(ligne, '{C}', '٦٠٦000'), null, '23514', refus),
      (10, '3h. une classe 9 se refuse au propriétaire, hors de la RLS', null, 'proprio', replace(ligne, '{C}', '906000'), null, '23514', refus),
      (11, '4a. une ligne présente ne passe pas à une classe 9', replace(ligne, '{C}', '606000'), 'chef',
        $q$update ecritures_brouillon set compte = '906000' where dossier_id = '{DA}';$q$, null, '23514', refus),
      (12, '4b. une ligne présente passe à une classe 7', replace(ligne, '{C}', '606000'), 'chef',
        $q$update ecritures_brouillon set compte = '706000' where dossier_id = '{DA}';$q$,
        $q$(select string_agg(compte, ',')$q$ || de_da, 'OK', '706000'),
      (13, '5. trois lignes d''une seule instruction, dont une fausse : rien n''est écrit', null, 'chef',
        $q$insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens) values
             ('{DA}', '2026-03-02', '606000', 'Essai PCG3-Q4', 10, 'debit'), ('{DA}', '2026-03-02', '906000', 'Essai PCG3-Q4', 10, 'credit'),
             ('{DA}', '2026-03-02', '512000', 'Essai PCG3-Q4', 10, 'credit');$q$, null, '23514', refus)
    ) as v(rang, etape, pose, qui, geste, relu, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      begin
        v_textes := array[e.pose, e.geste, e.relu, e.attendu];
        for i in 1 .. 4 loop
          if v_textes[i] is null then continue; end if;
          v_textes[i] := replace(v_textes[i], '{DA}', da);
        end loop;
        if v_textes[1] is not null then
          execute v_textes[1];
        end if;
        begin
          if v_textes[2] is not null then
            if e.qui = 'chef' then
              execute 'set local role authenticated';
              perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
            end if;
            execute v_textes[2];
            reset role;
            perform set_config('request.jwt.claims', '', true);
          end if;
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
        'ok', v_code = e.code and v_msg = v_textes[4], 'observe', v_code || ' ' || coalesce(v_msg, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni le dossier jetable, ni ses lignes',
    'ok', not exists (select 1 from dossiers where id = da::uuid)
      and not exists (select 1 from ecritures_brouillon where dossier_id = da::uuid),
    'observe', 'relu');
  perform set_config('essai.compte_au_plan_general', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.compte_au_plan_general')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
