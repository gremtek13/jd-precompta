-- LA CONVENTION DU SOLDE D'OUVERTURE ET LA COUVERTURE DU RELEVÉ RELUE EN BASE (REL-BQ1-Q2 (A), REL-BQ1-Q3 (A) ; la n° 55
-- `convention_du_solde_et_couverture_relue`, appliquée par l'outil le 18/12/2026, en production depuis (326) :
-- supabase/schema/20261218152118_convention_du_solde_et_couverture_relue.sql ; son retour : supabase/preparees/retour/). À rejouer après toute migration qui touche `couverture_du_releve`, `controles_releves_bancaires`, `comptes_bancaires`
-- ou `lignes_bancaires`. SANS LA MIGRATION (la colonne `convention_du_solde` absente), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas — chaque cas est aussi celui de src/lib/couvertureRelue.test.ts (« les cas de l'essai en
-- base »), qui rend les mêmes relevés tenant ou non :
--   1. LA RÈGLE D'HIER : sans relevé contrôlé, les mois des mouvements ; un relevé qui tient ne retire rien ;
--   2. UN MOIS PERDU : un mouvement ajouté dans la période d'un relevé « matin » retire son mois ; lu « la veille au soir », le jour
--      d'ouverture n'est pas à lui (le mouvement du 31/12 du relevé précédent ne le défait pas), et un relevé « la veille au soir »
--      qui ne tient plus ne retire que les mois de ses jours, du lendemain à sa fin ; le même relevé gardé « matin » perd aussi le
--      31/12 ;
--   3. LA CONVENTION : la gardée l'emporte sur le chaînage ; nulle, celle du chaînage (le matin d'un relevé qui suit son précédent,
--      et celui-ci par son suivant ; le précédent, celui d'avant qui va le plus loin ; « pas la veille au soir », le matin que dit
--      son suivant quand les chaînages du compte se contredisent) ; inconnue (un relevé seul, nul), le relevé ne se relit pas et ne
--      retire rien ; un relevé incohérent, un relevé d'un seul jour lu la veille au soir, ne retirent rien ;
--   4. DEUX RELEVÉS QUI SE RECOUVRENT : les jours qu'un relevé qui tient couvre ne se perdent pas ; DEUX COMPTES : chaque relevé se
--      juge sur les seuls mouvements de son compte, un second compte perd son mois pour le dossier, et le relevé qui tient d'un
--      autre compte ne le rend pas ;
--   5. LES ACCÈS : le client qui porte « Dossier » reçoit la même couverture ; un inconnu se refuse (42501) ; le client « Banque »
--      lit la colonne et ne l'écrit pas (aucune ligne) ; le cabinet la pose et la change ; une valeur hors des deux se refuse (23514) ;
--   6. LE CATALOGUE : la fonction (définisseur, `search_path`, stable, exécutée par authenticated et service_role, ni anon ni
--      public, à l'empreinte de son corps) ; la colonne (texte, nullable, sa contrainte) ; les deux policies de la table, inchangées.
--
-- Un dossier jetable du cabinet du dossier `test` (préfixe `c55d0000-0000-4000-8000`), son accès du client d'essai sans case ; ses
-- mouvements sur le compte principal : -5 le 31/12/2025, +100 le 01/01/2026, -30 le 15/01, -20 le 10/02, -1 le 05/03. Chaque étape
-- se joue dans sa sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) : les mouvements, ce que le cabinet pose (relevés contrôlés,
-- un mouvement ajouté, un second compte, une case de l'accès), puis le geste du profil ; le jeu s'annule à la fin
-- (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL à la transaction
-- (`essai.convention_du_solde`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune instruction
-- de suppression, et ne rend rien qui dépende d'une ligne hors de son dossier. Hors de l'outil d'exécution, il se joue en UNE
-- transaction (`psql -1`).
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  inconnu constant text := 'c55d0000-0000-4000-8000-0000000000ff';
  da constant text := 'c55d0000-0000-4000-8000-0000000000d1';
  acces constant text := 'c55d0000-0000-4000-8000-0000000000a1';
  cb constant text := 'c55d0000-0000-4000-8000-0000000000b1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                                          and a.attname = 'convention_du_solde' and not a.attisdropped);
  e record; v_code text; v_obs text;
  verdicts jsonb := '[]'::jsonb;
  mouvements constant text := $q$insert into lignes_bancaires (dossier_id, date, libelle, montant) values
    ('{DA}', '2025-12-31', 'ESSAI REL', -5), ('{DA}', '2026-01-01', 'ESSAI REL', 100), ('{DA}', '2026-01-15', 'ESSAI REL', -30),
    ('{DA}', '2026-02-10', 'ESSAI REL', -20), ('{DA}', '2026-03-05', 'ESSAI REL', -1);$q$;
  -- Un relevé contrôlé : {R} les valeurs après le dossier (fichier, soldes, somme, écart, cohérence, période, convention).
  releve constant text := $q$insert into controles_releves_bancaires (dossier_id, source_fichier, solde_initial, solde_final,
    somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde) values $q$;
  ajout constant text := $q$insert into lignes_bancaires (dossier_id, date, libelle, montant) values ('{DA}', '2026-01-20', 'ESSAI REL AJOUT', -7);$q$;
  couverture constant text := $q$select coalesce(array_to_string(couverture_du_releve('{DA}'), ','), '')$q$;
  tous constant text := '2025-12-01,2026-01-01,2026-02-01,2026-03-01';
  sans_janvier constant text := '2025-12-01,2026-02-01,2026-03-01';
begin
  if not appliquee then
    perform set_config('essai.convention_du_solde', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration convention_du_solde_et_couverture_relue (préparée n° 55)', 'ok', true,
      'observe', 'absente : l''essai se joue dès que la migration y est'))::text, true);
    return;
  end if;
  begin
    insert into dossiers (id, nom, cabinet_id) values (da::uuid, 'ESSAI REL-BQ1 DA', cabinet);
    insert into memberships (id, user_id, dossier_id, role, email) values
      (acces::uuid, client::uuid, da::uuid, 'client', 'essai-relbq1@example.test');

    -- {rang, étape, profil, ce que le cabinet pose (après les mouvements), geste du profil (nul : la couverture), code, rendu}.
    for e in select * from (values
      (1, '1. sans relevé contrôlé : les mois des mouvements, comme hier', 'chef', '', null, 'OK', tous),
      (2, '2. un relevé « matin » de janvier qui tient ne retire rien', 'chef',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2026-01-01', '2026-01-31', 'matin');$v$, null, 'OK', tous),
      (3, '3. un mouvement ajouté depuis dans sa période : janvier n''est plus reçu', 'chef',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2026-01-01', '2026-01-31', 'matin');$v$ || ajout, null, 'OK', sans_janvier),
      (4, '4. « la veille au soir » (solde du 31/12 au soir) : le mouvement du 31/12 n''est pas à lui, il tient', 'chef',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2025-12-31', '2026-01-31', 'veille_au_soir');$v$, null, 'OK', tous),
      (5, '5. le même relevé gardé « matin » ne tient pas : le 31/12 et janvier sont perdus', 'chef',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2025-12-31', '2026-01-31', 'matin');$v$, null, 'OK', '2026-02-01,2026-03-01'),
      (6, '6. « la veille au soir » qui ne tient plus : seuls les mois de ses jours (du lendemain) se perdent', 'chef',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2025-12-31', '2026-01-31', 'veille_au_soir');$v$ || ajout, null, 'OK', sans_janvier),
      (7, '7. sans convention gardée, celle du chaînage : décembre et janvier au matin ; janvier ne tient pas, décembre tient', 'chef',
        releve || $v$('{DA}', 'decembre.csv', 1005, 1000, -5, 0, true, '2025-12-01', '2025-12-31', null),
          ('{DA}', 'janvier.csv', 1000, 1077, 77, 0, true, '2026-01-01', '2026-01-31', null);$v$, null, 'OK', sans_janvier),
      (8, '8. un relevé seul, sans convention : inconnue, il ne se relit pas et ne retire rien', 'chef',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1077, 77, 0, true, '2026-01-01', '2026-01-31', null);$v$, null, 'OK', tous),
      (9, '9. la convention gardée l''emporte sur le chaînage : janvier gardé « la veille au soir » tient', 'chef',
        releve || $v$('{DA}', 'decembre.csv', 1005, 1000, -5, 0, true, '2025-12-01', '2025-12-31', null),
          ('{DA}', 'janvier.csv', 1000, 970, -30, 0, true, '2026-01-01', '2026-01-31', 'veille_au_soir');$v$, null, 'OK', tous),
      (10, '10. un relevé incohérent ne couvrait rien : il ne retire rien', 'chef',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1100, 77, -23, false, '2026-01-01', '2026-01-31', 'matin');$v$, null, 'OK', tous),
      (11, '11. deux relevés qui se recouvrent : du 1er au 15 février, celui qui tient couvre encore ; janvier seul est perdu', 'chef',
        releve || $v$('{DA}', 'a.csv', 1000, 1050, 50, 0, true, '2026-01-01', '2026-02-15', 'matin'),
          ('{DA}', 'b.csv', 1070, 1050, -20, 0, true, '2026-02-01', '2026-02-28', 'matin');$v$ || ajout, null, 'OK', sans_janvier),
      (12, '12. un second compte : deux relevés de février qui tiennent, chacun sur les seuls mouvements de son compte', 'chef',
        $v$insert into comptes_bancaires (id, dossier_id, libelle, principal, compte, compte_propre_depuis, ouvert_le, clos_le)
          values ('{B}', '{DA}', 'ESSAI B', false, '512100', '2027-01-01', null, null);
        insert into lignes_bancaires (dossier_id, compte_bancaire_id, date, libelle, montant) values
          ('{DA}', '{B}', '2026-01-12', 'ESSAI REL B', -3), ('{DA}', '{B}', '2026-02-12', 'ESSAI REL B', -4),
          ('{DA}', '{B}', '2026-03-12', 'ESSAI REL B', -6);
        insert into controles_releves_bancaires (dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
          somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde) values
          ('{DA}', (select c.id from comptes_bancaires c where c.dossier_id = '{DA}' and c.principal), 'p-fevrier.csv',
            1070, 1050, -20, 0, true, '2026-02-01', '2026-02-28', 'matin'),
          ('{DA}', '{B}', 'b-fevrier.csv', 500, 496, -4, 0, true, '2026-02-01', '2026-02-28', 'matin');$v$,
        null, 'OK', tous),
      (13, '13. un second compte : son relevé de février qui ne tient plus perd février, que le relevé du principal ne rend pas', 'chef',
        $v$insert into comptes_bancaires (id, dossier_id, libelle, principal, compte, compte_propre_depuis, ouvert_le, clos_le)
          values ('{B}', '{DA}', 'ESSAI B', false, '512100', '2027-01-01', null, null);
        insert into lignes_bancaires (dossier_id, compte_bancaire_id, date, libelle, montant) values
          ('{DA}', '{B}', '2026-01-12', 'ESSAI REL B', -3), ('{DA}', '{B}', '2026-02-12', 'ESSAI REL B', -4),
          ('{DA}', '{B}', '2026-03-12', 'ESSAI REL B', -6);
        insert into controles_releves_bancaires (dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
          somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde) values
          ('{DA}', (select c.id from comptes_bancaires c where c.dossier_id = '{DA}' and c.principal), 'p-fevrier.csv',
            1070, 1050, -20, 0, true, '2026-02-01', '2026-02-28', 'matin'),
          ('{DA}', '{B}', 'b-fevrier.csv', 500, 490, -10, 0, true, '2026-02-01', '2026-02-28', 'matin');$v$,
        null, 'OK', '2025-12-01,2026-01-01,2026-03-01'),
      (14, '14. le précédent est celui qui va le plus loin : février suit janvier au matin, par-dessus un relevé de quelques jours de janvier', 'chef',
        releve || $v$('{DA}', 'a.csv', 1005, 1070, 65, 0, true, '2025-12-01', '2026-01-31', null),
          ('{DA}', 'b.csv', 1100, 1070, -30, 0, true, '2026-01-10', '2026-01-20', null),
          ('{DA}', 'c.csv', 1070, 1045, -25, 0, true, '2026-02-01', '2026-02-28', null);$v$, null, 'OK', '2025-12-01,2026-01-01,2026-03-01'),
      (15, '15. « pas la veille au soir » : le matin que dit son suivant, quand les chaînages du compte se contredisent', 'chef',
        releve || $v$('{DA}', 'x.csv', 1000, 1070, 70, 0, true, '2026-01-01', '2026-01-31', null),
          ('{DA}', 'y.csv', 2000, 1975, -25, 0, true, '2026-01-31', '2026-02-28', null),
          ('{DA}', 'z.csv', 1975, 1974, -1, 0, true, '2026-03-01', '2026-03-31', null),
          ('{DA}', 'v.csv', 1974, 1974, 0, 0, true, '2026-04-01', '2026-04-30', null),
          ('{DA}', 'w.csv', 1974, 1974, 0, 0, true, '2026-04-30', '2026-05-31', null);$v$, null, 'OK', '2025-12-01,2026-03-01'),
      (16, '16. un relevé d''un seul jour lu la veille au soir ne couvre aucun jour : il ne retire rien, même s''il ne tient pas', 'chef',
        releve || $v$('{DA}', 'jour.csv', 1000, 1005, 5, 0, true, '2026-01-15', '2026-01-15', 'veille_au_soir');$v$, null, 'OK', tous),
      (17, '17. le client qui porte « Dossier » reçoit la même couverture que le cabinet', 'client',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2026-01-01', '2026-01-31', 'matin');$v$ || ajout
          || $v$select changer_droits_acces('{ACC}', null, null, null, null, null, null, null, true);$v$, null, 'OK', sans_janvier),
      (18, '18. un inconnu se refuse', 'inconnu', '', null, '42501', ''),
      (19, '19. une valeur hors des deux se refuse (23514)', 'chef', '',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2026-01-01', '2026-01-31', 'midi') returning convention_du_solde$v$,
        '23514', ''),
      (20, '20. le cabinet pose la convention à l''import puis la change (l''upsert de l''import)', 'chef',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2026-01-01', '2026-01-31', null);$v$,
        releve || $v$('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2026-01-01', '2026-01-31', 'veille_au_soir')
          on conflict (dossier_id, source_fichier) do update set convention_du_solde = excluded.convention_du_solde
          returning convention_du_solde$v$, 'OK', 'veille_au_soir'),
      (21, '21. le client « Banque » lit la convention de la ligne qu''il lisait déjà', 'client',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2026-01-01', '2026-01-31', 'matin');
          select changer_droits_acces('{ACC}', null, true, null, null, null, null, null, true);$v$,
        $v$select string_agg(coalesce(k.convention_du_solde, 'nulle'), ',') from controles_releves_bancaires k where k.dossier_id = '{DA}'$v$,
        'OK', 'matin'),
      (22, '22. … et ne l''écrit pas : sa mise à jour ne touche aucune ligne', 'client',
        releve || $v$('{DA}', 'janvier.csv', 1000, 1070, 70, 0, true, '2026-01-01', '2026-01-31', 'matin');
          select changer_droits_acces('{ACC}', null, true, null, null, null, null, null, true);$v$,
        $v$with m as (update controles_releves_bancaires set convention_du_solde = 'veille_au_soir' where dossier_id = '{DA}' returning 1)
          select count(*)::text from m$v$,
        'OK', '0')
    ) as t(rang, etape, profil, pose, geste, attendu, rend)
    loop
      v_code := 'OK'; v_obs := null;
      begin
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
        execute replace(mouvements, '{DA}', da);
        if e.pose <> '' then
          execute replace(replace(replace(e.pose, '{DA}', da), '{B}', cb), '{ACC}', acces);
        end if;
        perform set_config('request.jwt.claims', json_build_object('sub',
          case e.profil when 'client' then client when 'inconnu' then inconnu else chef end, 'role', 'authenticated')::text, true);
        begin
          execute replace(replace(coalesce(e.geste, couverture), '{DA}', da), '{ACC}', acces) into v_obs;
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

    verdicts := verdicts || jsonb_build_object('rang', 23,
      'etape', '23. la fonction : définisseur, search_path fixé, stable, exécutée par authenticated et service_role, ni anon ni public, à l''empreinte de son corps (la n° 55, ou la n° 56 qui la remplace, 327)',
      'ok', (select p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=public']
               and has_function_privilege('authenticated', p.oid, 'execute')
               and has_function_privilege('service_role', p.oid, 'execute')
               and not has_function_privilege('anon', p.oid, 'execute')
               and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
               -- Le corps de la n° 55, ou celui de la n° 56 (REL-BQ1-Q9, `convention_du_solde_aux_seuls_voisins`, 327), qui n'en
               -- retire que le chaînage du compte : chaque cas de cet essai rend la même couverture sous les deux.
               and md5(replace(p.prosrc, chr(13), '')) in ('d3e5352f10209e09bd6a928ddc7118be', '76d212d379d12db05759647f1114c66c')
             from pg_proc p where p.oid = 'public.couverture_du_releve(uuid)'::regprocedure),
      'observe', 'relu au catalogue');
    verdicts := verdicts || jsonb_build_object('rang', 24,
      'etape', '24. la colonne : texte, nullable, sans défaut, ses deux valeurs ; les policies de la table, hors la restrictive deux_facteurs, inchangées',
      'ok', (select format_type(a.atttypid, a.atttypmod) = 'text' and not a.attnotnull and not a.atthasdef
               from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass and a.attname = 'convention_du_solde')
        and (select pg_get_constraintdef(c.oid) from pg_constraint c
              where c.conrelid = 'public.controles_releves_bancaires'::regclass and c.conname = 'controles_releves_bancaires_convention_du_solde')
            = 'CHECK ((convention_du_solde = ANY (ARRAY[''matin''::text, ''veille_au_soir''::text])))'
        and (select string_agg(p.polname || ':' || p.polpermissive::text || ':' || p.polcmd::text || ':' || p.polroles::regrole[]::text || ':'
                               || coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''),
                               ',' order by p.polname)
               from pg_policy p where p.polrelid = 'public.controles_releves_bancaires'::regclass
                 and not (p.polname = 'deux_facteurs' and not p.polpermissive))
            -- Le rôle de la policy du cabinet : public, ou authenticated seul une fois la préparée 58 en base
            -- (`policies_anciennes_aux_seuls_connectes`, POLPUB-Q1 (A)), lue au catalogue — plus aucune policy de public ni de
            -- storage au rôle public, ce que le bloc PU de rls.sql juge.
            = 'controles_releves_bancaires_all:true:*:'
              || case when exists (select 1 from pg_policy p2 join pg_class c2 on c2.oid = p2.polrelid
                                    where c2.relnamespace in ('public'::regnamespace, 'storage'::regnamespace)
                                      and 0::oid = any (p2.polroles) and not (p2.polname = 'deux_facteurs' and not p2.polpermissive)) then '{-}' else '{authenticated}' end
              || ':admin_du_dossier(dossier_id):admin_du_dossier(dossier_id),'
              || 'controles_releves_bancaires_lecture_banque:true:r:{authenticated}:client_du_dossier(dossier_id, ''banque''::text):',
      'observe', 'relu au catalogue');
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni le dossier jetable, ni l''accès, ni les comptes, ni les mouvements, ni les relevés contrôlés',
    'ok', not exists (select 1 from dossiers where id = da::uuid)
      and not exists (select 1 from memberships where id = acces::uuid)
      and not exists (select 1 from comptes_bancaires where dossier_id = da::uuid)
      and not exists (select 1 from lignes_bancaires where dossier_id = da::uuid)
      and not exists (select 1 from controles_releves_bancaires where dossier_id = da::uuid),
    'observe', 'relu');
  perform set_config('essai.convention_du_solde', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.convention_du_solde')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
