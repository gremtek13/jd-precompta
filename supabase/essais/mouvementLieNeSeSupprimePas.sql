-- ESSAI DE LA GARDE DE LA SUPPRESSION D'UN MOUVEMENT LIÉ (MOUV-SUPPR-Q1 ; la n° 62 `mouvement_lie_ne_se_supprime_pas`,
-- collée par le cabinet le 20/12/2026, en production depuis (332) : supabase/schema/20261220133000_mouvement_lie_ne_se_supprime_pas.sql). Le défaut, montré sur
-- une réplique le 19/12/2026 : sur un exercice ouvert, un mouvement affecté à une catégorie se supprimait par l'API, et ses
-- écritures du brouillon restaient sans source (la validation les refusait ensuite, sans plus dire d'où elles venaient).
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un dossier, des mouvements, des écritures et un exercice validé fictifs, en supprime, et
-- falsifie la fonction et le déclencheur de la garde. Joué ENTIER, en une transaction qui s'annule (`begin` … `rollback`), par psql
-- sous le super-utilisateur, sans option de transaction unique :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/mouvementLieNeSeSupprimePas.sql
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. À rejouer après toute migration qui touche
-- `lignes_bancaires`, ses déclencheurs, ou une table qui cite un mouvement.
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `62c00000-0000-4000-8000`), en trésorerie, sans plan
-- (les comptes à leur défaut), posé dans la sous-transaction de chaque contrôle : un débit de 100 € du 05/03/2025, libre, et un
-- second mouvement libre du même jour.
-- Ce qu'il juge :
--   MS-A. le catalogue : le déclencheur BEFORE DELETE par ligne, la dernière garde de la suppression, le gel avant elle, et le
--         changement de dossier toujours la dernière des BEFORE ; la fonction en definer, son chemin posé, exécutable par aucun
--         rôle de l'API ; son jugement, celui de la préparée 61 à la lettre quand la 61 est en base ;
--   MS-B. ce qui se refuse, sous le chef du cabinet et sous le propriétaire, aux mots de la base : la suppression d'un mouvement
--         affecté à une catégorie (par `affecter_mouvement_bancaire`), écrit sur un compte de bilan (par
--         `ecrire_mouvement_compte_bilan`), classé en virement personnel, cité par une seule ligne du brouillon, par une part de
--         ventilation, par une part de règlement groupé, par un encaissement de facture (le refus en français, avant la clé), par
--         une association à un paiement de l'assurance maladie (ces deux dernières citations posées hors des gardes et des clés,
--         `session_replication_role`, comme dans l'essai de la 61) ; et une suppression de plusieurs mouvements dont un lié,
--         refusée entière ;
--   MS-C. ce qui passe comme hier, la ligne retirée vérifiée : un mouvement libre ; la suppression même du remède du relevé (ses
--         filtres) ; un mouvement ignoré ; un mouvement dont l'affectation a été retirée ; un mouvement libre que citent une
--         précision et une pièce proposée par le client, qui partent avec lui ; la suppression du dossier entier (et le retrait
--         d'une restauration interrompue, RESTAU-Q2, qui est la même), sous le chef et sous le propriétaire, ses mouvements liés
--         compris ;
--   MS-D. l'ordre : un mouvement classé d'un exercice validé dit d'abord le refus du gel ;
--   MS-E. un compte qui ne voit pas le dossier ne supprime rien et n'apprend rien : la policy écarte la ligne avant la garde.
-- Puis des MUTATIONS de la fonction et du déclencheur, chacune dans une sous-transaction annulée, qui doivent faire virer un
-- contrôle au rouge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien.

begin;

create temp table ms_verdict (rang serial, controle text, observe text, ok boolean);
create temp table ms_mutation (rang serial, mutation text, observe text, mord boolean);

-- Joue un contrôle dans une sous-transaction annulée : le jeu sous le super-utilisateur, puis l'appel — sous le chef du cabinet
-- (`chef`, le rôle de l'API) ou hors de la RLS (`proprietaire`). Rend « OK », ou « <étape> : <sqlstate> <message> ». Un appel
-- qui doit retirer une ligne le vérifie lui-même (une division par le nombre de lignes retirées : zéro ligne, 22012).
create function pg_temp.joue(p_jeu text, p_appel text, p_role text) returns text language plpgsql as $$
declare
  v_etape text := 'le jeu';
  v_issue text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated')::text, true);
    execute p_jeu;
    v_etape := 'l''appel';
    if p_role = 'chef' then
      set local role authenticated;
    end if;
    execute p_appel;
    reset role;
    v_issue := 'OK';
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := v_etape || ' : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_issue;
end $$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into ms_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

-- Une mutation : la falsification, puis le contrôle rejoué, dans une sous-transaction annulée ; rend l'issue du contrôle.
create function pg_temp.mute(p_falsification text, p_jeu text, p_appel text, p_role text) returns text language plpgsql as $$
declare
  v_issue text;
begin
  begin
    execute p_falsification;
    v_issue := pg_temp.joue(p_jeu, p_appel, p_role);
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := 'la falsification : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  return v_issue;
end $$;

do $essai$
declare
  chef constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant text := '62c00000-0000-4000-8000-0000000000d1';
  l constant text := '62c00000-0000-4000-8000-0000000000a1';
  l2 constant text := '62c00000-0000-4000-8000-0000000000a2';
  p constant text := '62c00000-0000-4000-8000-0000000000b1';
  jeu text; affecte text; bilan text; perso text; perso2 text; ligne text; ventile text; groupe text; ignore text; retire text;
  encaisse text; assurance text; precisee text; valide_2024 text;
  supprime text; supprime_et_verifie text; remede text; dossier_supprime text; bloc text; issue text;
  meme_jugement constant text := $q$select 1 / (case when (select substring(prosrc from 'v_raison := case.*?end;') from pg_proc
        where oid = 'public.garder_suppression_d_un_mouvement_lie()'::regprocedure)
      = (select substring(prosrc from 'v_raison := case.*?end;') from pg_proc
        where oid = 'public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure) then 1 else 0 end)$q$;
  refus constant text := 'l''appel : 23514 Le mouvement du relevé du 05/03/2025 (-100,00 €) est déjà {RAISON} : il ne se supprime plus. Retirez d''abord ce qui le classe, dans l''onglet Banque.';
begin
  if to_regprocedure('public.garder_suppression_d_un_mouvement_lie()') is null then
    perform pg_temp.verdict('0. EN ATTENTE de la migration mouvement_lie_ne_se_supprime_pas (MOUV-SUPPR-Q1, n° 62)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    return;
  end if;

  -- ══ MS-A. Le catalogue ══
  perform pg_temp.verdict('MS-A1. un déclencheur BEFORE DELETE, par ligne, actif',
    (select pg_get_triggerdef(t.oid) from pg_trigger t where t.tgrelid = 'public.lignes_bancaires'::regclass
      and t.tgname = 'lignes_bancaires_liees_ne_se_suppriment_pas'),
    exists (select 1 from pg_trigger t where t.tgrelid = 'public.lignes_bancaires'::regclass
             and t.tgname = 'lignes_bancaires_liees_ne_se_suppriment_pas' and t.tgtype = 11 and t.tgenabled = 'O'
             and t.tgfoid = 'public.garder_suppression_d_un_mouvement_lie()'::regprocedure
             and pg_get_triggerdef(t.oid) = 'CREATE TRIGGER lignes_bancaires_liees_ne_se_suppriment_pas BEFORE DELETE ON public.lignes_bancaires FOR EACH ROW EXECUTE FUNCTION garder_suppression_d_un_mouvement_lie()'));
  perform pg_temp.verdict('MS-A2. la fonction en definer, son chemin posé, exécutable par aucun rôle de l''API',
    (select case when prosecdef then 'definer' else 'invoker' end || ' ' || coalesce(array_to_string(proconfig, ','), '')
       from pg_proc where oid = 'public.garder_suppression_d_un_mouvement_lie()'::regprocedure),
    exists (select 1 from pg_proc where oid = 'public.garder_suppression_d_un_mouvement_lie()'::regprocedure
             and prosecdef and proconfig @> array['search_path=public'])
      and not has_function_privilege('anon', 'public.garder_suppression_d_un_mouvement_lie()', 'execute')
      and not has_function_privilege('authenticated', 'public.garder_suppression_d_un_mouvement_lie()', 'execute')
      and not has_function_privilege('service_role', 'public.garder_suppression_d_un_mouvement_lie()', 'execute'));
  perform pg_temp.verdict('MS-A3. les gardes BEFORE de la suppression, dans l''ordre où elles tirent : le gel, puis celle-ci ; le changement de dossier la dernière des BEFORE',
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.lignes_bancaires'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0 and (t.tgtype & 8) <> 0),
    (select array_agg(t.tgname order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.lignes_bancaires'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0 and (t.tgtype & 8) <> 0)
      = array['lignes_bancaires_figees_par_la_validation', 'lignes_bancaires_liees_ne_se_suppriment_pas']::name[]
    and (select (array_agg(t.tgname order by t.tgname collate "C" desc))[1] from pg_trigger t
          where t.tgrelid = 'public.lignes_bancaires'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
      = 'lignes_bancaires_vers_un_autre_dossier');
  if to_regprocedure('public.garder_date_et_montant_d_un_mouvement_ecrit()') is null then
    perform pg_temp.verdict('MS-A4. le jugement, celui de la préparée 61 : la 61 n''est pas en base, src/lib/mouvementLieNeSeSupprimePas.test.ts compare les deux fichiers',
      'la 61 absente', true);
  else
    issue := pg_temp.joue('select 1', meme_jugement, 'proprietaire');
    perform pg_temp.verdict('MS-A4. le jugement, celui de la préparée 61 à la lettre (les deux fonctions en base)', issue, issue = 'OK');
  end if;

  -- ══ Le jeu ══
  jeu := format($q$insert into dossiers (id, nom, cabinet_id, mode_comptable) values (%L, 'ESSAI MOUVSUPPR', %L, 'tresorerie');
      insert into lignes_bancaires (id, dossier_id, date, libelle, montant, statut) values
        (%L, %L, '2025-03-05', 'ESSAI MOUVSUPPR', -100, 'non_rapprochee'),
        (%L, %L, '2025-03-05', 'ESSAI MOUVSUPPR BIS', -40, 'non_rapprochee');$q$,
    d, cabinet, l, d, l2, d);
  affecte := format($q$set local role authenticated;
      select affecter_mouvement_bancaire(%L, 'a8bd39e8-2516-4fc1-ab4b-ae9b84800cfe',
        '[{"compte":"512000","sens":"credit","montant":100},{"compte":"606100","sens":"debit","montant":100}]', null);
      reset role;$q$, l);
  bilan := format($q$set local role authenticated;
      select ecrire_mouvement_compte_bilan(%L, '580000',
        '[{"compte":"512000","sens":"credit","montant":100},{"compte":"580000","sens":"debit","montant":100}]');
      reset role;$q$, l);
  perso := format($q$update lignes_bancaires set statut = 'ignoree', prelevement_personnel = true where id = %L;$q$, l);
  perso2 := format($q$update lignes_bancaires set statut = 'ignoree', prelevement_personnel = true where id = %L;$q$, l2);
  ligne := format($q$insert into ecritures_brouillon (dossier_id, ligne_bancaire_id, date, compte, libelle, montant, sens, statut)
      values (%L, %L, '2025-03-05', '580000', 'ESSAI MOUVSUPPR', 100, 'debit', 'proposee');$q$, d, l);
  ventile := format($q$insert into ventilations_bancaires (dossier_id, ligne_bancaire_id, montant, part_personnelle) values (%L, %L, 100, true);$q$, d, l);
  groupe := format($q$insert into reglements_groupes (dossier_id, ligne_bancaire_id, montant) values (%L, %L, 100);$q$, d, l);
  -- Un encaissement de facture et une association à un paiement de l'assurance maladie : la seule ligne qui cite, posée hors des
  -- gardes et des clés (la facture et le paiement qu'elle nomme n'existent pas dans ce dossier jetable), comme dans l'essai de la
  -- 61 ; le mouvement reste libre par ailleurs. La suppression, elle, se joue gardes et clés rétablies.
  encaisse := format($q$select set_config('session_replication_role', 'replica', true);
      insert into encaissements_factures (dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id)
      values (%L, '62c00000-0000-4000-8000-0000000000f1', '2025-03-05', 100, 'virement', %L);
      select set_config('session_replication_role', 'origin', true);$q$, d, l);
  assurance := format($q$select set_config('session_replication_role', 'replica', true);
      insert into paiements_assurance_maladie_mouvements (dossier_id, paiement_id, ligne_bancaire_id, associe_par)
      values (%L, '62c00000-0000-4000-8000-0000000000e1', %L, %L);
      select set_config('session_replication_role', 'origin', true);$q$, d, l, chef);
  -- Une précision du cabinet et une pièce que le client a proposée pour le mouvement, posées de même (la proposition exige un
  -- client du dossier) : elles ne le classent pas, et partent avec lui en cascade, leurs clés et leurs gardes rétablies.
  precisee := format($q$insert into pieces (id, dossier_id, storage_path, nom_fichier) values (%L, %L, %L, 'essai.pdf');
      select set_config('session_replication_role', 'replica', true);
      insert into precisions_mouvements (dossier_id, ligne_bancaire_id, auteur_id, origine, texte)
        values (%L, %L, %L, 'cabinet', 'ESSAI MOUVSUPPR');
      insert into justificatifs_proposes (dossier_id, ligne_bancaire_id, piece_id, auteur_id, origine)
        values (%L, %L, %L, %L, 'client');
      select set_config('session_replication_role', 'origin', true);$q$,
    p, d, d || '/essai-mouvsuppr.pdf', d, l, chef, d, l, p, chef);
  ignore := format($q$update lignes_bancaires set statut = 'ignoree' where id = %L;$q$, l);
  retire := format($q$set local role authenticated; select retirer_affectation_mouvement_bancaire(%L); reset role;$q$, l);
  valide_2024 := format($q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
      nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values (%L, 2024, now(), %L, 'tresorerie', 0, 0, 0, 0, repeat('c', 64), '{}'::jsonb);$q$, d, chef);
  supprime := format($q$delete from lignes_bancaires where id = %L$q$, l);
  supprime_et_verifie := format($q$with retiree as (delete from lignes_bancaires where id = %L returning id)
      select 1 / (select count(*)::int from retiree)$q$, l);
  -- La suppression du remède d'un relevé qui ne tient plus, ses filtres mêmes (`retirerLeMouvement`,
  -- src/lib/remedeDuReleveLecture.ts), sa ligne rendue.
  remede := format($q$with retiree as (delete from lignes_bancaires where id = %L and dossier_id = %L and statut = 'non_rapprochee'
        and prelevement_personnel = false and ventilee = false and reglement_groupe = false and encaissements_de_factures = false
        and piece_id is null and cotisation_id is null and categorie_id is null and emprunt_id is null and compte_bilan is null
        and declaration_tva_id is null and id_externe is null returning id)
      select 1 / (select count(*)::int from retiree)$q$, l, d);
  dossier_supprime := format($q$with retire as (delete from dossiers where id = %L returning id)
      select 1 / (select count(*)::int from retire);
      reset role;
      select 1 / (case when exists (select 1 from lignes_bancaires where dossier_id = %L)
        or exists (select 1 from ecritures_brouillon where dossier_id = %L) then 0 else 1 end)$q$, d, d, d);

  -- ══ MS-B. Ce qui se refuse ══
  issue := pg_temp.joue(jeu || affecte, supprime, 'chef');
  perform pg_temp.verdict('MS-B1. affecté à une catégorie, supprimé (le défaut) : refusé', issue,
    issue = replace(refus, '{RAISON}', 'rapproché ou classé'));
  issue := pg_temp.joue(jeu || affecte, supprime, 'proprietaire');
  perform pg_temp.verdict('MS-B2. … sous le propriétaire aussi', issue, issue = replace(refus, '{RAISON}', 'rapproché ou classé'));
  issue := pg_temp.joue(jeu || bilan, supprime, 'chef');
  perform pg_temp.verdict('MS-B3. écrit sur un compte de bilan : refusé', issue, issue = replace(refus, '{RAISON}', 'rapproché ou classé'));
  issue := pg_temp.joue(jeu || perso, supprime, 'chef');
  perform pg_temp.verdict('MS-B4. classé en mouvement personnel (un virement personnel) : refusé', issue,
    issue = replace(refus, '{RAISON}', 'classé en mouvement personnel'));
  issue := pg_temp.joue(jeu || ligne, supprime, 'chef');
  perform pg_temp.verdict('MS-B5. libre, mais cité par une ligne du brouillon (son classement retiré à moitié) : refusé', issue,
    issue = replace(refus, '{RAISON}', 'écrit au brouillon'));
  issue := pg_temp.joue(jeu || ventile, supprime, 'chef');
  perform pg_temp.verdict('MS-B6. cité par une part de ventilation : refusé', issue, issue = replace(refus, '{RAISON}', 'ventilé'));
  issue := pg_temp.joue(jeu || groupe, supprime, 'chef');
  perform pg_temp.verdict('MS-B7. cité par une part de règlement groupé : refusé', issue,
    issue = replace(refus, '{RAISON}', 'cité par un règlement groupé'));
  issue := pg_temp.joue(jeu || encaisse, supprime, 'chef');
  perform pg_temp.verdict('MS-B8. libre, mais cité par un encaissement de facture : refusé en français, avant la clé', issue,
    issue = replace(refus, '{RAISON}', 'cité par un encaissement de facture'));
  issue := pg_temp.joue(jeu || assurance, supprime, 'chef');
  perform pg_temp.verdict('MS-B9. libre, mais associé à un paiement de l''assurance maladie : refusé', issue,
    issue = replace(refus, '{RAISON}', 'associé à un paiement de l''assurance maladie'));
  issue := pg_temp.joue(jeu || affecte, format($q$delete from lignes_bancaires where dossier_id = %L$q$, d), 'chef');
  perform pg_temp.verdict('MS-B10. les deux mouvements du dossier d''une seule suppression, l''un affecté : refusée entière', issue,
    issue = replace(refus, '{RAISON}', 'rapproché ou classé'));

  -- ══ MS-C. Ce qui passe comme hier ══
  issue := pg_temp.joue(jeu, supprime_et_verifie, 'chef');
  perform pg_temp.verdict('MS-C1. un mouvement libre : supprimé', issue, issue = 'OK');
  issue := pg_temp.joue(jeu, remede, 'chef');
  perform pg_temp.verdict('MS-C2. la suppression du remède du relevé, ses filtres mêmes : le mouvement libre retiré', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || ignore, supprime_et_verifie, 'chef');
  perform pg_temp.verdict('MS-C3. un mouvement ignoré, sans virement personnel : supprimé', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || affecte || retire, supprime_et_verifie, 'chef');
  perform pg_temp.verdict('MS-C4. l''affectation retirée (ses lignes avec elle) : supprimé', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || precisee, supprime_et_verifie || format($q$;
      reset role;
      select 1 / (case when exists (select 1 from precisions_mouvements where ligne_bancaire_id = %L)
        or exists (select 1 from justificatifs_proposes where ligne_bancaire_id = %L) then 0 else 1 end)$q$, l, l), 'chef');
  perform pg_temp.verdict('MS-C5. libre, cité par une précision et une pièce proposée : supprimé, elles avec lui', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || affecte || perso2, dossier_supprime, 'chef');
  perform pg_temp.verdict('MS-C6. le dossier supprimé par le chef, un mouvement affecté et un virement personnel compris : tout part', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || affecte || perso2 || ventile, dossier_supprime, 'proprietaire');
  perform pg_temp.verdict('MS-C7. … sous le propriétaire (le retrait d''une restauration interrompue, RESTAU-Q2, la même cascade) : tout part', issue, issue = 'OK');

  -- ══ MS-D. L'ordre ══
  -- Un mouvement classé de 2024, posé en passant outre les gardes (le super-utilisateur), dans l'exercice validé.
  issue := pg_temp.joue(jeu || affecte || format($q$select set_config('session_replication_role', 'replica', true);
      update lignes_bancaires set date = '2024-06-05' where id = %L;
      select set_config('session_replication_role', 'origin', true);$q$, l) || valide_2024, supprime, 'chef');
  perform pg_temp.verdict('MS-D1. un mouvement classé d''un exercice validé : le refus du gel d''abord', issue,
    issue like 'l''appel : %ce mouvement ne se supprime plus.');

  -- ══ MS-E. Un compte qui ne voit pas le dossier ══
  bloc := format($q$select set_config('request.jwt.claims', '{"sub":"62c00000-0000-4000-8000-0000000000ee","role":"authenticated"}', true);
      with retiree as (delete from lignes_bancaires where id = %L returning id)
      select 1 / (1 - (select count(*)::int from retiree))$q$, l);
  issue := pg_temp.joue(jeu || affecte, bloc, 'chef');
  perform pg_temp.verdict('MS-E1. un compte d''ailleurs, sur un mouvement affecté : rien de retiré, aucun refus de la garde', issue, issue = 'OK');

  -- ══ Les mutations ══
  issue := pg_temp.mute($q$create or replace function public.garder_suppression_d_un_mouvement_lie() returns trigger
      language plpgsql security definer set search_path = public as $f$ begin return old; end $f$;$q$,
    jeu || affecte, supprime, 'chef');
  insert into ms_mutation (mutation, observe, mord) values ('M1 — la garde se tait : le défaut passe (MS-B1)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_suppression_d_un_mouvement_lie()'::regprocedure),
      'if not exists (select 1 from public.dossiers where id = old.dossier_id) then', 'if false then'),
    jeu || affecte || perso2, dossier_supprime, 'chef');
  insert into ms_mutation (mutation, observe, mord) values ('M2 — le dossier n''est plus lu : sa suppression se refuse (MS-C6)', issue,
    issue is distinct from 'OK');
  issue := pg_temp.mute($q$drop trigger lignes_bancaires_liees_ne_se_suppriment_pas on public.lignes_bancaires;
      create trigger lignes_bancaires_a_liees_ne_se_suppriment_pas before delete on public.lignes_bancaires
        for each row execute function public.garder_suppression_d_un_mouvement_lie();$q$,
    jeu || affecte || format($q$select set_config('session_replication_role', 'replica', true);
      update lignes_bancaires set date = '2024-06-05' where id = %L;
      select set_config('session_replication_role', 'origin', true);$q$, l) || valide_2024, supprime, 'chef');
  insert into ms_mutation (mutation, observe, mord) values ('M3 — la garde tire avant le gel : son refus parle d''abord (MS-D1)', issue,
    issue not like '%ce mouvement ne se supprime plus.');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_suppression_d_un_mouvement_lie()'::regprocedure),
      'when exists (select 1 from public.ecritures_brouillon e where e.ligne_bancaire_id = old.id)',
      'when false and exists (select 1 from public.ecritures_brouillon e where e.ligne_bancaire_id = old.id)'),
    jeu || ligne, supprime, 'chef');
  insert into ms_mutation (mutation, observe, mord) values ('M4 — une ligne du brouillon ne compte plus (MS-B5)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_suppression_d_un_mouvement_lie()'::regprocedure),
      'when old.prelevement_personnel then', 'when false then'),
    jeu || perso, supprime, 'chef');
  insert into ms_mutation (mutation, observe, mord) values ('M5 — le virement personnel ne compte plus (MS-B4)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_suppression_d_un_mouvement_lie()'::regprocedure),
      'when exists (select 1 from public.reglements_groupes r', 'when false and exists (select 1 from public.reglements_groupes r'),
    jeu || groupe, supprime, 'chef');
  insert into ms_mutation (mutation, observe, mord) values ('M6 — le règlement groupé ne compte plus (MS-B7)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_suppression_d_un_mouvement_lie()'::regprocedure),
      'when exists (select 1 from public.ventilations_bancaires v', 'when false and exists (select 1 from public.ventilations_bancaires v'),
    jeu || ventile, supprime, 'chef');
  insert into ms_mutation (mutation, observe, mord) values ('M7 — la ventilation ne compte plus (MS-B6)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_suppression_d_un_mouvement_lie()'::regprocedure),
      'SECURITY DEFINER', 'SECURITY INVOKER'),
    jeu || groupe || 'revoke select on public.reglements_groupes from authenticated;', supprime, 'chef');
  insert into ms_mutation (mutation, observe, mord) values ('M8 — la garde sous les droits de l''appelant : ce qu''il ne lit pas la fait taire, ou la fait lever (MS-B7)', issue,
    issue is distinct from replace(refus, '{RAISON}', 'cité par un règlement groupé'));
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_suppression_d_un_mouvement_lie()'::regprocedure),
      'when exists (select 1 from public.encaissements_factures e', 'when false and exists (select 1 from public.encaissements_factures e'),
    jeu || encaisse, supprime, 'chef');
  insert into ms_mutation (mutation, observe, mord) values ('M9 — l''encaissement de facture ne compte plus : la clé parle, en anglais (MS-B8)', issue,
    issue is distinct from replace(refus, '{RAISON}', 'cité par un encaissement de facture'));
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_suppression_d_un_mouvement_lie()'::regprocedure),
      'when exists (select 1 from public.paiements_assurance_maladie_mouvements p', 'when false and exists (select 1 from public.paiements_assurance_maladie_mouvements p'),
    jeu || assurance, supprime, 'chef');
  insert into ms_mutation (mutation, observe, mord) values ('M10 — l''association à l''assurance maladie ne compte plus (MS-B9)', issue, issue = 'OK');
  issue := pg_temp.mute($q$drop trigger lignes_bancaires_liees_ne_se_suppriment_pas on public.lignes_bancaires;
      create trigger lignes_bancaires_liees_ne_se_suppriment_pas before delete on public.lignes_bancaires
        for each statement execute function public.garder_suppression_d_un_mouvement_lie();$q$,
    jeu || affecte, supprime, 'chef');
  insert into ms_mutation (mutation, observe, mord) values ('M11 — la garde par instruction, sans ligne à lire (MS-B1)', issue,
    issue is distinct from replace(refus, '{RAISON}', 'rapproché ou classé'));
  if to_regprocedure('public.garder_date_et_montant_d_un_mouvement_ecrit()') is not null then
    issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_suppression_d_un_mouvement_lie()'::regprocedure),
        'then ''ventilé''', 'then ''ventilée'''),
      'select 1', meme_jugement, 'proprietaire');
    insert into ms_mutation (mutation, observe, mord) values ('M12 — un mot du jugement change, la 61 en base : les deux jugements divergent (MS-A4)', issue,
      issue is distinct from 'OK');
  end if;
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from ms_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from ms_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from ms_verdict) || ' en faute / ' || (select count(*) from ms_verdict) || ' ; '
  || (select count(*) filter (where mord) from ms_mutation) || ' mutations sur ' || (select count(*) from ms_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
