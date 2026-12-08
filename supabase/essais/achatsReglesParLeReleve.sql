-- LES FACTURES D'ACHAT RÉGLÉES PAR LE RELEVÉ, DITES AU CLIENT « ACHATS » (ACHREG-Q2 (B) ; la migration `achats_regles_par_le_releve`,
-- la préparée 38, en production depuis le 08/12/2026 : supabase/schema/20261208052854_achats_regles_par_le_releve.sql). À rejouer
-- après toute migration qui touche la fonction, `client_du_dossier`, `memberships` (ses cases), `lignes_bancaires`,
-- `reglements_groupes` ou `pieces` (leurs colonnes, leurs gardes). SANS LA MIGRATION (la fonction absente du catalogue), il se
-- dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas :
--   1. LE CATALOGUE : la fonction, security definer, stable, au chemin fixé, rend un tableau d'identifiants ; `authenticated`
--      l'exécute, ni `anon` ni `public` ;
--   2. CE QU'ELLE REND au client « Achats » et « Dossier » de DA : les factures d'achat que le relevé règle, et elles seules —
--      un mouvement rapproché (e1) ; un mouvement et une part de virement groupé (e2) ; une part seule (e9) ; un reste de 4,00 €
--      sur 200 €, l'écart d'alignement atteint (e4) ; un reste de 5,00 € sur 1 000 €, le plafond atteint (e6) ; un paiement
--      au-delà du TTC (e8) — et ni un paiement défait par son rejet (e3), ni un reste de 4,01 € sur 200 € (e5) ou de 5,01 € sur
--      1 000 € (e7), ni une vente (ea), ni un avoir (eb), ni un TTC non lu (ec), ni une pièce seulement proposée sur un mouvement
--      non rapproché (ed) ; triées ;
--   3. UN DOSSIER SANS RIEN DE RÉGLÉ rend un tableau vide, jamais nul (DE) ;
--   4. CE QU'ELLE REFUSE, sous les mêmes mots (42501) : l'accès « Dossier » sans « Achats » (DS), l'accès « Achats » sans
--      « Dossier » qu'une restauration a pu réinsérer (DSA), un dossier sans accès (DX), un dossier inconnu, un dossier nul, le
--      super-administrateur, qui n'est pas un client ; et `anon`, que les droits arrêtent avant elle.
--
-- Six dossiers jetables du cabinet du dossier `test` (préfixe `c0e38000-0000-4000-8000`) : DA, DS, DSA et DE, où le client
-- d'essai a un accès (« Achats » et « Dossier » ; « Dossier » seul ; « Achats » seul, posé par le super-administrateur comme
-- une restauration ; « Achats » et « Dossier »), et DX, où il n'en a pas. Le jeu est posé par le propriétaire ; chaque étape se
-- joue dans sa sous-transaction et s'y ANNULE ; le jeu s'annule à la fin, et « rien n'est resté » le relit. Les verdicts
-- voyagent dans un réglage LOCAL à la transaction (`essai.achats_regles_par_le_releve`) : le fichier se joue d'un seul appel,
-- ne crée ni table ni fonction, ne contient aucune instruction de suppression, et ne rend rien qui dépende d'une ligne hors de
-- ses dossiers. Hors de l'outil d'exécution, il se joue en UNE transaction (`psql -1`), sur une réplique.
do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  pfx constant text := 'c0e38000-0000-4000-8000-0000000000';
  da constant text := pfx || 'd1';
  ds constant text := pfx || 'd2';
  dsa constant text := pfx || 'd3';
  de constant text := pfx || 'd4';
  dx constant text := pfx || 'd5';
  inconnu constant text := pfx || 'f1';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  appliquee constant boolean := to_regprocedure('public.achats_regles_par_le_releve(uuid)') is not null;
  refus constant text := 'Accès refusé à ce dossier.';
  e record; v_code text; v_msg text; v_obs text; v_appel text;
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.achats_regles_par_le_releve', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration achats_regles_par_le_releve (ACHREG-Q2)', 'ok', true,
      'observe', 'absente : le client « Achats » ne lit pas encore ce que le relevé règle ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  begin
    -- ══ Le jeu, posé par le propriétaire ══
    insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais, statut_tva) values
      (da::uuid, 'ESSAI ACHREG-Q2 DA', cabinet, 'tresorerie', '455000', 'exonere'),
      (ds::uuid, 'ESSAI ACHREG-Q2 DS', cabinet, 'tresorerie', '455000', 'exonere'),
      (dsa::uuid, 'ESSAI ACHREG-Q2 DSA', cabinet, 'tresorerie', '455000', 'exonere'),
      (de::uuid, 'ESSAI ACHREG-Q2 DE', cabinet, 'tresorerie', '455000', 'exonere'),
      (dx::uuid, 'ESSAI ACHREG-Q2 DX', cabinet, 'tresorerie', '455000', 'exonere');
    insert into memberships (id, user_id, dossier_id, role, email, droit_achats, droit_dossier) values
      ((pfx || 'a1')::uuid, client::uuid, da::uuid, 'client', 'essai-achreg-a@example.test', true, true),
      ((pfx || 'a2')::uuid, client::uuid, ds::uuid, 'client', 'essai-achreg-s@example.test', false, true),
      ((pfx || 'a4')::uuid, client::uuid, de::uuid, 'client', 'essai-achreg-e@example.test', true, true);
    -- « Achats » sans « Dossier » : seule l'insertion du super-administrateur (la restauration) la pose (garder_droit_dossier).
    perform set_config('request.jwt.claims', json_build_object('sub', chef, 'role', 'authenticated')::text, true);
    insert into memberships (id, user_id, dossier_id, role, email, droit_achats, droit_dossier) values
      ((pfx || 'a3')::uuid, client::uuid, dsa::uuid, 'client', 'essai-achreg-sa@example.test', true, false);
    perform set_config('request.jwt.claims', '', true);
    insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, montant_ttc)
    select (pfx || x.suffixe)::uuid, x.dossier::uuid, x.dossier || '/essai-achreg-' || x.suffixe || '.pdf', 'essai-achreg.pdf', x.genre, x.ttc
      from (values ('e1', da, 'achat', 120.00), ('e2', da, 'achat', 300.00), ('e3', da, 'achat', 100.00),
                   ('e4', da, 'achat', 200.00), ('e5', da, 'achat', 200.00), ('e6', da, 'achat', 1000.00),
                   ('e7', da, 'achat', 1000.00), ('e8', da, 'achat', 50.00), ('e9', da, 'achat', 60.00),
                   ('ea', da, 'vente', 120.00), ('eb', da, 'achat', -50.00), ('ec', da, 'achat', null),
                   ('ed', da, 'achat', 80.00), ('71', ds, 'achat', 90.00), ('72', dsa, 'achat', 90.00), ('73', dx, 'achat', 90.00))
           as x(suffixe, dossier, genre, ttc);
    insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut, piece_id, reglement_groupe)
    select (pfx || x.suffixe)::uuid, x.dossier::uuid, '2026-03-10', 'ESSAI ACHREG-Q2', x.montant, x.statut,
           (pfx || x.piece)::uuid, x.groupe
      from (values ('b1', da, -120.00, 'rapprochee', 'e1', false), ('b2', da, -100.00, 'rapprochee', 'e2', false),
                   ('b3', da, -260.00, 'rapprochee', null, true), ('b4', da, -100.00, 'rapprochee', 'e3', false),
                   ('b5', da, 100.00, 'rapprochee', 'e3', false), ('b6', da, -196.00, 'rapprochee', 'e4', false),
                   ('b7', da, -195.99, 'rapprochee', 'e5', false), ('b8', da, -995.00, 'rapprochee', 'e6', false),
                   ('b9', da, -994.99, 'rapprochee', 'e7', false), ('ba', da, -60.00, 'rapprochee', 'e8', false),
                   ('bb', da, 120.00, 'rapprochee', 'ea', false), ('bc', da, 50.00, 'rapprochee', 'eb', false),
                   ('bd', da, -40.00, 'rapprochee', 'ec', false), ('be', da, -80.00, 'non_rapprochee', 'ed', false),
                   ('c1', ds, -90.00, 'rapprochee', '71', false), ('c2', dsa, -90.00, 'rapprochee', '72', false),
                   ('c3', dx, -90.00, 'rapprochee', '73', false))
           as x(suffixe, dossier, montant, statut, piece, groupe);
    insert into reglements_groupes (dossier_id, ligne_bancaire_id, piece_id, montant) values
      (da::uuid, (pfx || 'b3')::uuid, (pfx || 'e2')::uuid, -200.00),
      (da::uuid, (pfx || 'b3')::uuid, (pfx || 'e9')::uuid, -60.00);

    -- Une étape : {rang, étape, qui appelle (`client`, `chef` : le super-administrateur, `anon`, `proprio` : hors des droits),
    -- l'appel, le code attendu (`OK` : rendu) et ce qu'il rend, ou les mots du refus}.
    for e in select * from (values
      (1, '1. le catalogue : security definer, stable, au chemin fixé, un tableau d''identifiants ; authenticated seul l''exécute',
        'proprio',
        $q$select p.prosecdef::text || ' ' || p.provolatile::text || ' ' || p.prorettype::regtype::text || ' ' || array_to_string(p.proconfig, ',')
             || ' anon:' || has_function_privilege('anon', p.oid, 'execute')::text
             || ' public:' || exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')::text
             || ' authenticated:' || has_function_privilege('authenticated', p.oid, 'execute')::text
             from pg_proc p where p.oid = 'public.achats_regles_par_le_releve(uuid)'::regprocedure$q$,
        'OK', 'true s uuid[] search_path=public anon:false public:false authenticated:true'),
      (2, '2. le client « Achats » et « Dossier » de DA lit les seules factures d''achat que le relevé règle, triées',
        'client', $q$select public.achats_regles_par_le_releve('{DA}')::text$q$,
        'OK', '{' || pfx || 'e1,' || pfx || 'e2,' || pfx || 'e4,' || pfx || 'e6,' || pfx || 'e8,' || pfx || 'e9}'),
      (3, '3. un dossier sans rien de réglé rend un tableau vide, jamais nul',
        'client', $q$select coalesce(public.achats_regles_par_le_releve('{DE}')::text, 'nul')$q$, 'OK', '{}'),
      (4, '4a. l''accès « Dossier » sans « Achats » se refuse', 'client',
        $q$select public.achats_regles_par_le_releve('{DS}')::text$q$, '42501', refus),
      (5, '4b. l''accès « Achats » sans « Dossier » (réinséré par une restauration) se refuse', 'client',
        $q$select public.achats_regles_par_le_releve('{DSA}')::text$q$, '42501', refus),
      (6, '4c. un dossier du cabinet où le client n''a pas d''accès se refuse', 'client',
        $q$select public.achats_regles_par_le_releve('{DX}')::text$q$, '42501', refus),
      (7, '4d. un dossier inconnu se refuse sous les mêmes mots', 'client',
        $q$select public.achats_regles_par_le_releve('{INCONNU}')::text$q$, '42501', refus),
      (8, '4e. un dossier nul se refuse', 'client', $q$select public.achats_regles_par_le_releve(null)::text$q$, '42501', refus),
      (9, '4f. le super-administrateur, qui n''est pas un client du dossier, se refuse', 'chef',
        $q$select public.achats_regles_par_le_releve('{DA}')::text$q$, '42501', refus),
      (10, '4g. anon ne l''exécute pas', 'anon',
        $q$select public.achats_regles_par_le_releve('{DA}')::text$q$, '42501', 'permission denied for function achats_regles_par_le_releve')
    ) as v(rang, etape, qui, appel, code, attendu) order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      v_obs := null;
      v_appel := replace(replace(replace(replace(replace(replace(e.appel, '{DA}', da), '{DS}', ds), '{DSA}', dsa), '{DE}', de),
                 '{DX}', dx), '{INCONNU}', inconnu);
      begin
        begin
          if e.qui in ('client', 'chef') then
            execute 'set local role authenticated';
            perform set_config('request.jwt.claims',
              json_build_object('sub', case e.qui when 'chef' then chef else client end, 'role', 'authenticated')::text, true);
          elsif e.qui = 'anon' then
            execute 'set local role anon';
            perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
          end if;
          execute v_appel into v_obs;
          v_msg := coalesce(v_obs, 'nul');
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
        'ok', v_code = e.code and v_msg = e.attendu, 'observe', v_code || ' ' || coalesce(v_msg, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni les dossiers jetables, ni leurs accès, pièces et mouvements',
    'ok', not exists (select 1 from dossiers where id::text like pfx || '%')
      and not exists (select 1 from memberships where id::text like pfx || '%')
      and not exists (select 1 from pieces where id::text like pfx || '%')
      and not exists (select 1 from lignes_bancaires where id::text like pfx || '%'),
    'observe', 'relu');
  perform set_config('essai.achats_regles_par_le_releve', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.achats_regles_par_le_releve')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
