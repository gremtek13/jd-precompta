-- LA CONVENTION DU SOLDE LUE AU CHAÎNAGE DES SEULS VOISINS (REL-BQ1-Q9 ; la n° 56 `convention_du_solde_aux_seuls_voisins`,
-- appliquée par l'outil le 18/12/2026, en production depuis (327) : supabase/schema/20261218202731_convention_du_solde_aux_seuls_voisins.sql ;
-- son retour : supabase/preparees/retour/).
-- À rejouer après toute migration qui touche `couverture_du_releve`, `controles_releves_bancaires`, `comptes_bancaires` ou
-- `lignes_bancaires`. SANS LA MIGRATION (le corps de `couverture_du_releve` n'est pas le sien), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas — les mêmes relevés que src/lib/conventionAuxSeulsVoisins.test.ts :
--   1-2. LE CONSTAT : trois relevés de 2025 sans convention gardée (janvier et février chaînés au matin, mars ouvert sur un autre
--        solde et suivi de rien), puis deux relevés de 2026 importés loin d'eux, gardés « matin » et « la veille au soir » : la
--        couverture ne change pas (sous la n° 55 non plus : mars n'y perdait que sa relecture) ;
--   3-4. L'INVERSE : deux relevés de 2025 qu'aucun chaînage ne date, janvier portant une opération à son premier jour ; les mêmes
--        relevés de 2026 : la couverture ne change pas — sous la n° 55, le compte les datait « la veille au soir », et janvier
--        2025 se perdait ;
--   5.   UN VOISIN DATE ENCORE : un relevé daté par son suivant (chaîné au matin) se relit, et perd son mois s'il ne tient plus ;
--   6.   « PAS LA VEILLE AU SOIR » SANS SUIVANT QUI LE DATE : il ne se relit plus et ne retire rien — sous la n° 55, le matin du
--        compte (un autre relevé, après un trou, chaîné au matin à son suivant) le relisait, et février se perdait ;
--   7.   LES ACCÈS : un inconnu se refuse (42501), comme hier ;
--   8.   LE CATALOGUE : la fonction (définisseur, `search_path`, stable, exécutée par authenticated et service_role, ni anon ni
--        public, à l'empreinte de son corps).
--
-- Un dossier jetable du cabinet du dossier `test` (préfixe `c56d0000-0000-4000-8000`). Chaque étape se joue dans sa
-- sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) : ce que le cabinet pose (mouvements, relevés contrôlés), puis le geste du
-- profil ; le jeu s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit. Les verdicts voyagent dans un
-- réglage LOCAL à la transaction (`essai.convention_aux_seuls_voisins`) : le fichier se joue d'un seul appel, ne crée ni table ni
-- fonction, ne contient aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors de son dossier. Hors de
-- l'outil d'exécution, il se joue en UNE transaction (`psql -1`).
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  inconnu constant text := 'c56d0000-0000-4000-8000-0000000000ff';
  da constant text := 'c56d0000-0000-4000-8000-0000000000d1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
                                  where p.oid = to_regprocedure('public.couverture_du_releve(uuid)')) is not distinct from '76d212d379d12db05759647f1114c66c';
  e record; v_code text; v_obs text;
  verdicts jsonb := '[]'::jsonb;
  -- Un relevé contrôlé : les valeurs après le dossier (fichier, soldes, somme, écart, cohérence, période, convention).
  releve constant text := $q$insert into controles_releves_bancaires (dossier_id, source_fichier, solde_initial, solde_final,
    somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde) values $q$;
  ligne constant text := $q$insert into lignes_bancaires (dossier_id, date, libelle, montant) values $q$;
  -- Le constat : janvier et février chaînés au matin ; mars ouvert 10 € au-dessus de la clôture de février, suivi de rien.
  constat constant text := $q$insert into lignes_bancaires (dossier_id, date, libelle, montant) values ('{DA}', '2025-01-10', 'ESSAI Q9', 100),
      ('{DA}', '2025-02-10', 'ESSAI Q9', -50), ('{DA}', '2025-03-10', 'ESSAI Q9', 10), ('{DA}', '2026-01-10', 'ESSAI Q9', 1),
      ('{DA}', '2026-02-10', 'ESSAI Q9', 2);
    insert into controles_releves_bancaires (dossier_id, source_fichier, solde_initial, solde_final, somme_mouvements, ecart, coherent,
      periode_debut, periode_fin, convention_du_solde) values
      ('{DA}', 'janvier.csv', 1000, 1100, 100, 0, true, '2025-01-01', '2025-01-31', null),
      ('{DA}', 'fevrier.csv', 1100, 1050, -50, 0, true, '2025-02-01', '2025-02-28', null),
      ('{DA}', 'mars.csv', 1060, 1070, 10, 0, true, '2025-03-01', '2025-03-31', null);$q$;
  -- L'inverse : janvier (une opération le 1er) et mars, qu'aucun chaînage ne date (février manque).
  inverse constant text := $q$insert into lignes_bancaires (dossier_id, date, libelle, montant) values ('{DA}', '2025-01-01', 'ESSAI Q9', 100),
      ('{DA}', '2025-01-15', 'ESSAI Q9', -50), ('{DA}', '2025-03-10', 'ESSAI Q9', 10), ('{DA}', '2026-01-10', 'ESSAI Q9', 1),
      ('{DA}', '2026-02-10', 'ESSAI Q9', 2);
    insert into controles_releves_bancaires (dossier_id, source_fichier, solde_initial, solde_final, somme_mouvements, ecart, coherent,
      periode_debut, periode_fin, convention_du_solde) values
      ('{DA}', 'a.csv', 1000, 1050, 50, 0, true, '2025-01-01', '2025-01-31', null),
      ('{DA}', 'b.csv', 2000, 2010, 10, 0, true, '2025-03-01', '2025-03-31', null);$q$;
  -- Les deux relevés de 2026, importés loin : janvier gardé « matin », février gardé « la veille au soir » (ouvert le 31 janvier).
  lointains constant text := $q$insert into controles_releves_bancaires (dossier_id, source_fichier, solde_initial, solde_final,
      somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde) values
      ('{DA}', 'k1.csv', 5000, 5001, 1, 0, true, '2026-01-01', '2026-01-31', 'matin'),
      ('{DA}', 'k2.csv', 5001, 5003, 2, 0, true, '2026-01-31', '2026-02-28', 'veille_au_soir');$q$;
  couverture constant text := $q$select coalesce(array_to_string(couverture_du_releve('{DA}'), ','), '')$q$;
  tous_f constant text := '2025-01-01,2025-02-01,2025-03-01,2026-01-01,2026-02-01';
  tous_r constant text := '2025-01-01,2025-03-01,2026-01-01,2026-02-01';
begin
  if not appliquee then
    perform set_config('essai.convention_aux_seuls_voisins', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration convention_du_solde_aux_seuls_voisins (préparée n° 56)', 'ok', true,
      'observe', 'absente : l''essai se joue dès que la migration y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id) values (da::uuid, 'ESSAI REL-BQ1-Q9 DA', cabinet);

    -- {rang, étape, profil, ce que le cabinet pose, code, rendu}.
    for e in select * from (values
      (1, '1. le constat, avant : mars, que seul le compte datait, ne se relit plus ; il ne retire rien', 'chef', constat, 'OK', tous_f),
      (2, '2. le constat, après l''import lointain de deux relevés de 2026 : rien ne change', 'chef', constat || lointains, 'OK', tous_f),
      (3, '3. l''inverse, avant : janvier et mars, qu''aucun chaînage ne date, ne se relisent pas', 'chef', inverse, 'OK', tous_r),
      (4, '4. l''inverse, après l''import lointain : janvier 2025 ne se perd pas (sous la n° 55, le compte le datait la veille au soir)', 'chef',
        inverse || lointains, 'OK', tous_r),
      (5, '5. un voisin date encore : janvier, que son suivant date au matin, se relit et perd son mois quand un mouvement s''y ajoute', 'chef',
        ligne || $v$('{DA}', '2025-01-10', 'ESSAI Q9', 100), ('{DA}', '2025-01-20', 'ESSAI Q9', -7), ('{DA}', '2025-02-10', 'ESSAI Q9', -5);$v$
          || releve || $v$('{DA}', 'janvier.csv', 1000, 1100, 100, 0, true, '2025-01-01', '2025-01-31', null),
          ('{DA}', 'fevrier.csv', 1100, 1095, -5, 0, true, '2025-02-01', '2025-02-28', null);$v$, 'OK', '2025-02-01'),
      (6, '6. « pas la veille au soir » sans suivant qui le date : il ne se relit plus, février ne se perd pas', 'chef',
        ligne || $v$('{DA}', '2025-01-10', 'ESSAI Q9', 100), ('{DA}', '2025-02-10', 'ESSAI Q9', -50), ('{DA}', '2025-02-20', 'ESSAI Q9', -7),
          ('{DA}', '2025-04-10', 'ESSAI Q9', 5), ('{DA}', '2025-05-10', 'ESSAI Q9', 1);$v$
          || releve || $v$('{DA}', 'x.csv', 1000, 1100, 100, 0, true, '2025-01-01', '2025-01-31', null),
          ('{DA}', 'y.csv', 2000, 1950, -50, 0, true, '2025-01-31', '2025-02-28', null),
          ('{DA}', 'z.csv', 3000, 3005, 5, 0, true, '2025-04-01', '2025-04-30', null),
          ('{DA}', 'w.csv', 3005, 3006, 1, 0, true, '2025-05-01', '2025-05-31', null);$v$,
        'OK', '2025-01-01,2025-02-01,2025-04-01,2025-05-01'),
      (7, '7. un inconnu se refuse', 'inconnu', '', '42501', '')
    ) as t(rang, etape, profil, pose, attendu, rend)
    loop
      v_code := 'OK'; v_obs := null;
      begin
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
        if e.pose <> '' then
          execute replace(e.pose, '{DA}', da);
        end if;
        perform set_config('request.jwt.claims', json_build_object('sub',
          case e.profil when 'inconnu' then inconnu else chef end, 'role', 'authenticated')::text, true);
        begin
          execute replace(couverture, '{DA}', da) into v_obs;
        exception when others then
          v_code := sqlstate; v_obs := '';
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

    verdicts := verdicts || jsonb_build_object('rang', 8,
      'etape', '8. la fonction : définisseur, search_path fixé, stable, exécutée par authenticated et service_role, ni anon ni public, à l''empreinte de son corps',
      'ok', (select p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=public']
               and has_function_privilege('authenticated', p.oid, 'execute')
               and has_function_privilege('service_role', p.oid, 'execute')
               and not has_function_privilege('anon', p.oid, 'execute')
               and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
               and md5(replace(p.prosrc, chr(13), '')) = '76d212d379d12db05759647f1114c66c'
             from pg_proc p where p.oid = 'public.couverture_du_releve(uuid)'::regprocedure),
      'observe', 'relu au catalogue');
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni le dossier jetable, ni ses comptes, ni ses mouvements, ni ses relevés contrôlés',
    'ok', not exists (select 1 from dossiers where id = da::uuid)
      and not exists (select 1 from comptes_bancaires where dossier_id = da::uuid)
      and not exists (select 1 from lignes_bancaires where dossier_id = da::uuid)
      and not exists (select 1 from controles_releves_bancaires where dossier_id = da::uuid),
    'observe', 'relu');
  perform set_config('essai.convention_aux_seuls_voisins', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.convention_aux_seuls_voisins')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
