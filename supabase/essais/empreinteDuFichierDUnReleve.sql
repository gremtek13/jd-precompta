-- L'EMPREINTE DU FICHIER D'UN RELEVÉ, GARDÉE AVEC SON CONTRÔLE (BANQUENEUF4-Q1 (A) ; la préparée n° 191
-- `empreinte_du_fichier_d_un_releve`, supabase/schema/20261228190650_empreinte_du_fichier_d_un_releve.sql, EN PRODUCTION depuis le
-- 28/12/2026, 341, par l'outil ; son retour : supabase/preparees/retour/). À rejouer après toute migration qui touche `controles_releves_bancaires`, ses policies ou
-- ses droits. SANS LA MIGRATION (la colonne `empreinte_du_fichier` absente), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas — chaque forme refusée est aussi celle de src/lib/empreinteDuReleve.test.ts (« la forme
-- que la base garde »), qui la juge de même :
--   1. L'IMPORT : le cabinet garde l'empreinte avec le contrôle ; réimporter le même nom la remplace (l'upsert de l'import,
--      src/lib/controlesReleves.ts), une empreinte absente comprise (nulle, jamais l'ancienne) ; un contrôle écrit sans la nommer
--      reste sans empreinte, comme hier ;
--   2. LA FORME : soixante-quatre chiffres hexadécimaux minuscules, rien d'autre — des majuscules, soixante-trois ou soixante-cinq
--      chiffres, un caractère hors de l'hexadécimal, une chaîne vide se refusent (23514), au nom de la contrainte ;
--   3. LES ACCÈS : le client « Banque » lit l'empreinte de la ligne qu'il lisait déjà, et ne l'écrit pas (aucune ligne) ; un accès
--      sans « Banque » et un inconnu ne lisent rien ;
--   4. LE CATALOGUE : la colonne (texte, nullable, sans défaut, ordinaire, sans droit de colonne), sa contrainte, son commentaire ;
--      les deux policies de la table, inchangées.
--
-- Un dossier jetable du cabinet du dossier `test` (préfixe `c191e000-0000-4000-8000`), son accès du client d'essai sans case. Chaque
-- étape se joue dans sa sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) : ce que le cabinet pose (un relevé contrôlé, une case de
-- l'accès), puis le geste du profil ; le jeu s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit. Les
-- verdicts voyagent dans un réglage LOCAL à la transaction (`essai.empreinte_du_releve`) : le fichier se joue d'un seul appel, ne
-- crée ni table ni fonction, ne contient aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors de son
-- dossier. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`).
--
-- LES MUTATIONS (rejouées à la main sur une copie de réplique, la migration appliquée, chacune dans sa transaction annulée, le
-- 28/12/2026 : chacune met au moins une étape en faute) : la contrainte retirée ; la comparaison sans la casse (`~*`) ; l'ancre de fin
-- retirée ; l'ancre de tête retirée ; un défaut posé sur la colonne ; le commentaire retiré ; la lecture du client « Banque » retirée.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  inconnu constant text := 'c191e000-0000-4000-8000-0000000000ff';
  da constant text := 'c191e000-0000-4000-8000-0000000000d1';
  acces constant text := 'c191e000-0000-4000-8000-0000000000a1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                                          and a.attname = 'empreinte_du_fichier' and not a.attisdropped);
  -- Deux empreintes : le SHA-256 de deux textes, calculé par la base (la forme que l'application calcule, `hashFichier`).
  h1 constant text := encode(sha256(convert_to('essai BANQUENEUF4 : le relevé de janvier', 'UTF8')), 'hex');
  h2 constant text := encode(sha256(convert_to('essai BANQUENEUF4 : le relevé de janvier, réexporté', 'UTF8')), 'hex');
  e record; v_code text; v_obs text; v_contrainte text;
  verdicts jsonb := '[]'::jsonb;
  -- Un relevé contrôlé : {E} l'empreinte (une expression SQL), après le dossier.
  releve constant text := $q$insert into controles_releves_bancaires (dossier_id, source_fichier, solde_initial, solde_final,
    somme_mouvements, ecart, coherent, periode_debut, periode_fin, empreinte_du_fichier) values
    ('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2026-01-01', '2026-01-31', {E})$q$;
  upsert constant text := $q$ on conflict (dossier_id, source_fichier) do update set empreinte_du_fichier = excluded.empreinte_du_fichier$q$;
  lue constant text := $q$select coalesce(string_agg(coalesce(k.empreinte_du_fichier, 'nulle'), ','), 'aucune ligne')
    from controles_releves_bancaires k where k.dossier_id = '{DA}'$q$;
begin
  if not appliquee then
    perform set_config('essai.empreinte_du_releve', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration empreinte_du_fichier_d_un_releve (préparée n° 191)', 'ok', true,
      'observe', 'absente : l''essai se joue dès que la migration y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id) values (da::uuid, 'ESSAI BANQUENEUF4 DA', cabinet);
    insert into memberships (id, user_id, dossier_id, role, email) values
      (acces::uuid, client::uuid, da::uuid, 'client', 'essai-banqueneuf4@example.test');

    -- {rang, étape, profil, ce que le cabinet pose, geste du profil, code attendu, rendu attendu}.
    for e in select * from (values
      (1, '1. le cabinet garde l''empreinte du fichier avec le contrôle, à l''import', 'chef', '',
        replace(releve, '{E}', quote_literal(h1)) || ' returning empreinte_du_fichier', 'OK', h1),
      (2, '2. réimporter le même nom remplace l''empreinte (l''upsert de l''import)', 'chef',
        replace(releve, '{E}', quote_literal(h1)),
        replace(releve, '{E}', quote_literal(h2)) || upsert || ' returning empreinte_du_fichier', 'OK', h2),
      (3, '3. réimporté sans empreinte (le navigateur ne l''a pas calculée) : nulle, jamais l''ancienne', 'chef',
        replace(releve, '{E}', quote_literal(h1)),
        replace(releve, '{E}', 'null') || upsert || $v$ returning coalesce(empreinte_du_fichier, 'nulle')$v$, 'OK', 'nulle'),
      (4, '4. un contrôle écrit sans nommer la colonne reste sans empreinte, comme hier', 'chef', '',
        $v$insert into controles_releves_bancaires (dossier_id, source_fichier, solde_initial, solde_final, somme_mouvements, ecart,
          coherent, periode_debut, periode_fin) values ('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2026-01-01', '2026-01-31')
          returning coalesce(empreinte_du_fichier, 'nulle')$v$, 'OK', 'nulle'),
      (5, '5. des majuscules se refusent (23514)', 'chef', '',
        replace(releve, '{E}', quote_literal(upper(h1))) || ' returning empreinte_du_fichier', '23514', ''),
      (6, '6. soixante-trois chiffres se refusent (23514)', 'chef', '',
        replace(releve, '{E}', quote_literal(left(h1, 63))) || ' returning empreinte_du_fichier', '23514', ''),
      (7, '7. soixante-cinq chiffres se refusent (23514)', 'chef', '',
        replace(releve, '{E}', quote_literal(h1 || '0')) || ' returning empreinte_du_fichier', '23514', ''),
      (8, '8. un caractère hors de l''hexadécimal se refuse (23514)', 'chef', '',
        replace(releve, '{E}', quote_literal('g' || right(h1, 63))) || ' returning empreinte_du_fichier', '23514', ''),
      (9, '9. une chaîne vide se refuse (23514)', 'chef', '',
        replace(releve, '{E}', quote_literal('')) || ' returning empreinte_du_fichier', '23514', ''),
      (10, '10. le cabinet pose l''empreinte d''un contrôle d''avant (sa mise à jour, comme un réimport)', 'chef',
        replace(releve, '{E}', 'null'),
        $v$update controles_releves_bancaires set empreinte_du_fichier = $v$ || quote_literal(h2)
          || $v$ where dossier_id = '{DA}' returning empreinte_du_fichier$v$, 'OK', h2),
      (11, '11. le client « Banque » lit l''empreinte de la ligne qu''il lisait déjà', 'client',
        replace(releve, '{E}', quote_literal(h1)) || $v$; select changer_droits_acces('{ACC}', null, true, null, null, null, null, null, true);$v$,
        lue, 'OK', h1),
      (12, '12. … et ne l''écrit pas : sa mise à jour ne touche aucune ligne', 'client',
        replace(releve, '{E}', quote_literal(h1)) || $v$; select changer_droits_acces('{ACC}', null, true, null, null, null, null, null, true);$v$,
        $v$with m as (update controles_releves_bancaires set empreinte_du_fichier = $v$ || quote_literal(h2)
          || $v$ where dossier_id = '{DA}' returning 1) select count(*)::text from m$v$, 'OK', '0'),
      (13, '13. un accès sans « Banque » (la case « Dossier » seule) ne lit pas la ligne', 'client',
        replace(releve, '{E}', quote_literal(h1)) || $v$; select changer_droits_acces('{ACC}', null, null, null, null, null, null, null, true);$v$,
        lue, 'OK', 'aucune ligne'),
      (14, '14. un inconnu ne lit rien', 'inconnu', replace(releve, '{E}', quote_literal(h1)), lue, 'OK', 'aucune ligne')
    ) as t(rang, etape, profil, pose, geste, attendu, rend)
    loop
      v_code := 'OK'; v_obs := null; v_contrainte := null;
      begin
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
        if e.pose <> '' then
          execute replace(replace(e.pose, '{DA}', da), '{ACC}', acces);
        end if;
        perform set_config('request.jwt.claims', json_build_object('sub',
          case e.profil when 'client' then client when 'inconnu' then inconnu else chef end, 'role', 'authenticated')::text, true);
        begin
          execute replace(replace(e.geste, '{DA}', da), '{ACC}', acces) into v_obs;
        exception when others then
          get stacked diagnostics v_contrainte = constraint_name;
          v_code := sqlstate; v_obs := '';
          -- Un refus de la forme se lit au nom de la contrainte de la migration, jamais au code seul : une autre contrainte de la
          -- table qui refuserait la ligne (un solde, une période) ne passerait pas pour lui.
          if v_code = '23514' and v_contrainte is distinct from 'controles_releves_bancaires_empreinte_du_fichier' then
            v_code := '23514 (' || coalesce(v_contrainte, 'sans contrainte nommée') || ')';
          end if;
        end;
        reset role;
        perform set_config('request.jwt.claims', '', true);
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        reset role;
        perform set_config('request.jwt.claims', '', true);
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_code := 'PREPARATION ' || sqlstate; v_obs := sqlerrm;
        end if;
      end;
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape,
        'ok', v_code = e.attendu and coalesce(v_obs, '') = e.rend, 'observe', v_code || ' ' || coalesce(v_obs, ''));
    end loop;

    verdicts := verdicts || jsonb_build_object('rang', 15,
      'etape', '15. la colonne : texte, nullable, sans défaut, ordinaire, sans droit de colonne ; sa contrainte, au caractère près ; son commentaire',
      'ok', (select format_type(a.atttypid, a.atttypmod) = 'text' and not a.attnotnull and not a.atthasdef and a.attgenerated = ''
                    and a.attidentity = '' and a.attacl is null
               from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass and a.attname = 'empreinte_du_fichier')
        and (select pg_get_constraintdef(c.oid) from pg_constraint c
              where c.conrelid = 'public.controles_releves_bancaires'::regclass and c.conname = 'controles_releves_bancaires_empreinte_du_fichier')
            = 'CHECK ((empreinte_du_fichier ~ ''^[0-9a-f]{64}$''::text))'
        and coalesce(col_description('public.controles_releves_bancaires'::regclass,
              (select a.attnum from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                 and a.attname = 'empreinte_du_fichier')::integer), '') like 'BANQUENEUF4-Q1 (A)%',
      'observe', 'relu au catalogue');
    verdicts := verdicts || jsonb_build_object('rang', 16,
      'etape', '16. les policies de la table, hors la restrictive deux_facteurs, inchangées (le cabinet, et la lecture du client « Banque »)',
      'ok', (select string_agg(p.polname || ':' || p.polpermissive::text || ':' || p.polcmd::text || ':' || p.polroles::regrole[]::text || ':'
                               || coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''),
                               ',' order by p.polname)
               from pg_policy p where p.polrelid = 'public.controles_releves_bancaires'::regclass
                 and not (p.polname = 'deux_facteurs' and not p.polpermissive))
            = 'controles_releves_bancaires_all:true:*:{authenticated}:admin_du_dossier(dossier_id):admin_du_dossier(dossier_id),'
              || 'controles_releves_bancaires_lecture_banque:true:r:{authenticated}:client_du_dossier(dossier_id, ''banque''::text):',
      'observe', 'relu au catalogue');
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni le dossier jetable, ni l''accès, ni ses comptes, ni les relevés contrôlés',
    'ok', not exists (select 1 from dossiers where id = da::uuid)
      and not exists (select 1 from memberships where id = acces::uuid)
      and not exists (select 1 from comptes_bancaires where dossier_id = da::uuid)
      and not exists (select 1 from controles_releves_bancaires where dossier_id = da::uuid),
    'observe', 'relu');
  perform set_config('essai.empreinte_du_releve', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.empreinte_du_releve')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
