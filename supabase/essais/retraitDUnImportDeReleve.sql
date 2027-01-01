-- ESSAI DU RETRAIT D'UN IMPORT DE RELEVÉ (IMPORT-COMPTE-Q1 et Q2 (A) ; la préparée n° 128 `retrait_d_un_import_de_releve`, PRÉPARÉE
-- le 25/12/2026, étendue le 28/12/2026 à l'import sans contrôle, puis à sa désignation par son LOT (RETRAITIMPORT-Q6 (A)), pas appliquée :
-- supabase/schema/20261226120000_retrait_d_un_import_de_releve.sql, en production depuis le 29/12/2026, 348), SUR UNE RÉPLIQUE SEULEMENT : il
-- crée un dossier, deux comptes, des relevés, des mouvements et un exercice validé fictifs, en supprime par la fonction, et falsifie
-- la fonction et la garde de sa trace. Joué ENTIER, en une transaction qui s'annule (`begin` … `rollback`), par psql sous le
-- super-utilisateur, sans option de transaction unique :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/retraitDUnImportDeReleve.sql
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. À rejouer après toute migration qui touche
-- `lignes_bancaires`, `controles_releves_bancaires`, `couverture_du_releve`, la garde de la préparée 62 ou une table qui cite un
-- mouvement.
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `128c0000-0000-4000-8000`), en trésorerie, posé dans la
-- sous-transaction de chaque contrôle : deux comptes (« Compte courant », principal ; « Compte épargne », au 512200 propre), et
-- sous le second le relevé « x.csv » de mars 2025 (contrôlé, du 01/03 au 31/03, convention gardée « matin ») et ses deux mouvements
-- libres (-100 € le 05/03, -40 € le 10/03) — le relevé du compte courant importé sous le mauvais compte (le cas 6d de
-- outils/repetition/importsEnBase.mts).
-- Ce qu'il juge :
--   RI-A. le catalogue : la fonction en definer, son chemin posé, à `authenticated` seul ; la trace, sa RLS, ses deux policies, sa
--         garde et sa porte ; la garde en definer, exécutable par aucun rôle de l'API ; le jugement d'un mouvement lié, celui de la
--         préparée 62 à la lettre (les deux corps en base) ; le compte du contrôle verrouillé avant lui (RI-A5 : la course de
--         deux retraits du même compte, et d'un import vers lui, se joue à deux sessions, HISTORIQUE.md) ;
--   RI-B. ce qui se refuse, sous le chef du cabinet, aux mots de la base : le défaut d'abord (le même fichier sous le bon compte,
--         refusé par `poser_compte_bancaire`) ; un compte qui n'a pas le dossier ; un relevé dont la période ou le nombre de
--         mouvements a changé depuis la lecture ; un contrôle nommé sous un autre compte ou un autre nom que les siens (RI-B4c,
--         RI-B4d : le retrait emporterait le contrôle d'un autre import) ; un relevé reçu de la connexion bancaire ; un relevé d'un
--         exercice validé, et celui dont seul le premier jour de la période en est (janvier 2026 sous la convention de la veille
--         au soir, partie du 31/12/2025 : RI-B6c, M33 et M34) ; un mouvement de son nom entré par un autre import, hors de sa
--         période (RI-B6b) ; un mouvement lié (rapproché, puis deux liés,
--         puis écrit au brouillon, ventilé, associé à l'assurance maladie) ; une précision ; une pièce proposée qui attend (RI-B12b) ;
--         un autre relevé du compte qui tient et ne tiendrait plus, par ses mouvements puis par son enchaînement ;
--   RI-C. ce qui passe : le retrait, ses mouvements et son contrôle partis, sa trace juste, puis le même fichier importé sous le bon
--         compte ; un mouvement ignoré part avec lui ; un mouvement d'un autre fichier du même compte, daté dans sa période, reste ;
--         un relevé qui ne tenait pas, que le retrait répare, ne retient rien ; le même fichier redéposé (un autre import dans sa
--         période, RI-C7) et un mouvement du même import après la fin du contrôle (RI-C8) partent avec lui ; une proposition
--         écartée ne retient pas (RI-C9) ;
--   RI-D. la trace : lue par le chef, refusée à son insertion directe (la porte), à l'insertion du propriétaire hors de la fonction
--         (la garde), à la réécriture et au retrait ; partie avec son dossier ; ce que le contrôle disait, tout ou rien (RI-D7) ;
--   RI-E. l'import SANS contrôle (IMPORT-COMPTE-Q2 (A) : « x.csv » importé sous « Je n'ai pas ce solde », le jeu sans son
--         contrôle) : le défaut d'abord (le même fichier sous le bon compte : son contrôle refusé) ; le retrait, sa trace sans soldes,
--         puis le même fichier sous le bon compte ; ce qui se refuse — un contrôle de son nom apparu depuis la lecture, le nombre,
--         le premier ou le dernier jour changés, aucun mouvement, un compte qui n'est pas du dossier, la connexion, le gel, un
--         mouvement lié, une précision, une pièce proposée qui attend, un relevé contrôlé du compte qui ne tiendrait plus — et ce
--         qui passe : une proposition écartée, deux lots du même nom (chacun part seul, RI-E14), le même nom sous l'autre compte (il
--         reste), un relevé contrôlé du compte qui tient sans lui, un mouvement ignoré ;
--   RI-F. le LOT (RETRAITIMPORT-Q6 (A)) : l'import sans contrôle désigné par l'instant d'insertion de ses mouvements (`created_at`,
--         posé explicitement ici : dans la transaction de l'essai, `now()` est un seul instant) — le cas de la fiche (le lot d'avril
--         sans soldes sous le nom du relevé de mars contrôlé : il part seul, puis mars), un lot dont un jour tombe dans la période du
--         contrôle de son nom (il est de ce relevé : refusé), un contrôle et un lot désignés ensemble (refusé), le même mouvement
--         réimporté une microseconde plus tard (un autre lot, qui reste), le lot donné dans un autre fuseau (le même instant), deux
--         autres lots hors de la période d'un relevé contrôlé (le refus compte les imports), la trace du lot.
-- Puis des MUTATIONS de la fonction et de la garde, chacune dans une sous-transaction annulée, qui doivent faire virer un contrôle
-- au rouge. Les deux sessions (le retrait pendant un rapprochement d'un de ses mouvements ; deux lots du même nom retirés en même
-- temps ; un lot retiré pendant un import du même nom) se jouent à part, sur une copie : HISTORIQUE.md, « IMPORT-COMPTE-Q1 (A) » et
-- « RETRAITIMPORT-Q6 ».
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien.

begin;

create temp table ri_verdict (rang serial, controle text, observe text, ok boolean);
create temp table ri_mutation (rang serial, mutation text, observe text, mord boolean);

-- Joue un contrôle dans une sous-transaction annulée : le jeu sous le super-utilisateur, puis l'appel — sous le chef du cabinet
-- (`chef`, le rôle de l'API) ou hors de la RLS (`proprietaire`). Rend « OK », ou « <étape> : <sqlstate> <message> ».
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
  insert into ri_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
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
  -- Le membre d'équipe d'essai (outils/membre-d-essai/, ESSAIS-Q1), qui n'est pas super-administrateur : affecté au dossier
  -- jetable par `affecte`, il en est ; sans, il n'en est pas.
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  sous_le_membre constant text := $q$select set_config('request.jwt.claims', '{"sub":"3e3b0000-0000-4000-8000-000000000001","role":"authenticated"}', true);$q$;
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant text := '128c0000-0000-4000-8000-0000000000d1';
  c1 constant text := '128c0000-0000-4000-8000-0000000000c1';
  c2 constant text := '128c0000-0000-4000-8000-0000000000c2';
  kx constant text := '128c0000-0000-4000-8000-0000000000e1';
  a1 constant text := '128c0000-0000-4000-8000-0000000000a1';
  a2 constant text := '128c0000-0000-4000-8000-0000000000a2';
  jeu text; retire text; retire_et_verifie text; sous_le_bon text; relu text; rapproche text; personnel text; ecrit text;
  ventile text; assurance text; precise text; externe text; valide text; ignore text; autre text; suivant text; enchaine text;
  troue text; affecte text; fonction text; garde text; issue text; ecrire_la_trace text; autre_lot text; autre_lot_dans text;
  meme_lot_apres text; propose text; propose_ecarte text;
  jeu_sans text; retire_sans text; retire_sans_et_verifie text; apparu text; ailleurs text; independant text; trace_sans text;
  trace_incoherente text; avril text; retire_avril text; autre_lot_bis text; reimporte text;
  -- RI-B6c : « x.csv » en janvier 2026, sa période partie du 31/12/2025 (la veille au soir), et son retrait.
  janvier text; retire_janvier text;
  -- Les lots (RETRAITIMPORT-Q6 (A)) : l'instant d'insertion des mouvements de « x.csv » du jeu, celui d'un autre import du même nom,
  -- un troisième, et le premier une microseconde plus tard.
  lot1 constant text := '2026-04-01 10:00:00.123456+00';
  lot2 constant text := '2026-04-15 08:30:00.000001+00';
  lot3 constant text := '2026-04-20 16:45:00.5+00';
  lot1_plus constant text := '2026-04-01 10:00:00.123457+00';
  -- La signature (IMPORT-COMPTE-Q2, RETRAITIMPORT-Q6 (A)) : le dossier, le compte, le nom du fichier, le contrôle (nul sans
  -- contrôle), le lot (nul sous un contrôle), le premier et le dernier jour lus, le nombre de mouvements lus.
  signature constant text := 'public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer)';
  le_compte_verrouille constant text := format($q$select 1 / (case when (select prosrc from pg_proc where oid = %L::regprocedure)
      ~ 'comptes_bancaires c where c\.id = p_compte_bancaire_id and c\.dossier_id = p_dossier_id for update;.*from public\.controles_releves_bancaires k'
      then 1 else 0 end)$q$, 'public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer)');
  meme_jugement constant text := $q$select 1 / (case when (select replace(regexp_replace(regexp_replace(substring(prosrc from 'case\s+when m\.statut.*?\send as raison'),
        '\mm\.', 'old.', 'g'), '\s+', ' ', 'g'), ' end as raison', ' end')
        from pg_proc where oid = 'public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer)'::regprocedure)
      = (select replace(regexp_replace(substring(replace(prosrc, chr(13), '') from 'case\s+when old\.statut.*?\send;'), '\s+', ' ', 'g'), ' end;', ' end')
        from pg_proc where oid = 'public.garder_suppression_d_un_mouvement_lie()'::regprocedure) then 1 else 0 end)$q$;
  change constant text := 'l''appel : 23514 Ce relevé n''est plus celui que vous avez lu : il a été retiré ou réimporté depuis. Relisez l''onglet Banque.';
  lie constant text := 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : son mouvement du 05/03/2025 (-100,00 €) est déjà {RAISON}. Retirez d''abord ce qui le classe, dans l''onglet Banque.';
begin
  if to_regprocedure(signature) is null then
    perform pg_temp.verdict('0. EN ATTENTE de la migration retrait_d_un_import_de_releve (IMPORT-COMPTE-Q1 et Q2, n° 128)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    return;
  end if;
  fonction := pg_get_functiondef(signature::regprocedure);
  garde := pg_get_functiondef('public.garder_retraits_d_imports_de_releve()'::regprocedure);

  -- ══ RI-A. Le catalogue ══
  perform pg_temp.verdict('RI-A1. la fonction en definer, son chemin posé, exécutable par authenticated, ni par anon ni par public',
    (select case when prosecdef then 'definer' else 'invoker' end || ' ' || coalesce(array_to_string(proconfig, ','), '')
       from pg_proc where oid = signature::regprocedure),
    (select prosecdef and proconfig @> array['search_path=public']
            and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
            and not exists (select 1 from aclexplode(proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
       from pg_proc where oid = signature::regprocedure));
  perform pg_temp.verdict('RI-A2. la trace : la RLS, la lecture du cabinet et l''insertion de la restauration, au rôle authenticated',
    (select string_agg(policyname || ':' || cmd || ':' || roles::text, ',' order by policyname collate "C") from pg_policies
      where schemaname = 'public' and tablename = 'retraits_d_imports_de_releve' and not (policyname = 'deux_facteurs' and permissive = 'RESTRICTIVE')),
    (select relrowsecurity from pg_class where oid = 'public.retraits_d_imports_de_releve'::regclass)
      and (select string_agg(policyname || ':' || cmd || ':' || roles::text, ',' order by policyname collate "C") from pg_policies
            where schemaname = 'public' and tablename = 'retraits_d_imports_de_releve' and not (policyname = 'deux_facteurs' and permissive = 'RESTRICTIVE'))
          = 'retraits_d_imports_de_releve_lecture:SELECT:{authenticated},retraits_d_imports_de_releve_restauration:INSERT:{authenticated}');
  perform pg_temp.verdict('RI-A3. la garde de la trace et la porte, BEFORE par ligne, actives ; la garde en definer, à aucun rôle de l''API',
    (select string_agg(t.tgname || ':' || t.tgtype, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.retraits_d_imports_de_releve'::regclass and not t.tgisinternal),
    (select string_agg(t.tgname || ':' || t.tgtype || ':' || t.tgenabled::text, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.retraits_d_imports_de_releve'::regclass and not t.tgisinternal)
        = '_acces_avant_les_gardes:23:O,retraits_d_imports_de_releve_garde:31:O'
      and (select prosecdef from pg_proc where oid = 'public.garder_retraits_d_imports_de_releve()'::regprocedure)
      and not has_function_privilege('anon', 'public.garder_retraits_d_imports_de_releve()', 'execute')
      and not has_function_privilege('authenticated', 'public.garder_retraits_d_imports_de_releve()', 'execute'));
  issue := pg_temp.joue('select 1', meme_jugement, 'proprietaire');
  perform pg_temp.verdict('RI-A4. le jugement d''un mouvement lié, celui de la préparée 62 à la lettre (les deux corps en base)', issue, issue = 'OK');
  issue := pg_temp.joue('select 1', le_compte_verrouille, 'proprietaire');
  perform pg_temp.verdict('RI-A5. le compte de l''import verrouillé avant son contrôle (deux retraits du même compte se suivent)', issue, issue = 'OK');

  -- ══ Le jeu ══
  -- Le jeu sans contrôle (RI-E) : le dossier, ses comptes, les deux mouvements de « x.csv » sous le mauvais compte ; puis, pour le
  -- jeu d'hier, son contrôle.
  jeu_sans := format($q$insert into dossiers (id, nom, cabinet_id, mode_comptable) values (%L, 'ESSAI RETRAIT', %L, 'tresorerie');
      insert into comptes_bancaires (id, dossier_id, libelle, principal) values (%L, %L, 'Compte courant', true);
      insert into comptes_bancaires (id, dossier_id, libelle, principal, compte, compte_propre_depuis, ouvert_le)
        values (%L, %L, 'Compte épargne', false, '512200', '2025-01-01', '2025-01-01');
      insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, created_at) values
        (%L, %L, %L, '2025-03-05', 'ESSAI RETRAIT 1', -100, 'non_rapprochee', 'x.csv', %L),
        (%L, %L, %L, '2025-03-10', 'ESSAI RETRAIT 2', -40, 'non_rapprochee', 'x.csv', %L);$q$,
    d, cabinet, c1, d, c2, d, a1, d, c2, lot1, a2, d, c2, lot1);
  jeu := jeu_sans || format($q$
      insert into controles_releves_bancaires (id, dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
          somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde)
        values (%L, %L, %L, 'x.csv', 1000, 860, -140, 0, true, '2025-03-01', '2025-03-31', 'matin');$q$, kx, d, c2);
  retire := format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 2)$q$, d, c2, kx);
  -- Sans contrôle : l'import désigné par son lot (RETRAITIMPORT-Q6 (A)), la période lue celle de ses mouvements.
  retire_sans := format($q$select retirer_import_de_releve(%L, %L, 'x.csv', null, %L, '2025-03-05', '2025-03-10', 2)$q$, d, c2, lot1);
  -- Le retrait, et ce qu'il laisse : ni mouvement de ce nom, ni contrôle, une trace juste.
  retire_et_verifie := retire || format($q$;
      reset role;
      select 1 / (case when not exists (select 1 from lignes_bancaires where dossier_id = %L and source_fichier = 'x.csv')
        and not exists (select 1 from controles_releves_bancaires where id = %L)
        and (select count(*) from retraits_d_imports_de_releve where dossier_id = %L) = 1
        and exists (select 1 from retraits_d_imports_de_releve where dossier_id = %L and compte_bancaire_id = %L
          and compte_libelle = 'Compte épargne' and source_fichier = 'x.csv' and periode_debut = '2025-03-01' and periode_fin = '2025-03-31'
          and solde_initial = 1000 and solde_final = 860 and somme_mouvements = -140 and coherent and convention_du_solde = 'matin'
          and mouvements = 2 and somme_des_mouvements = -140 and premier_mouvement = '2025-03-05' and dernier_mouvement = '2025-03-10'
          and imports = 1 and lot_importe_le is null and retire_par = %L)
        then 1 else 0 end)$q$, d, kx, d, d, c2, chef);
  -- Sans contrôle : ni mouvement de ce nom sous ce compte, une trace sans soldes, juste.
  retire_sans_et_verifie := retire_sans || format($q$;
      reset role;
      select 1 / (case when not exists (select 1 from lignes_bancaires where dossier_id = %L and source_fichier = 'x.csv')
        and (select count(*) from retraits_d_imports_de_releve where dossier_id = %L) = 1
        and exists (select 1 from retraits_d_imports_de_releve where dossier_id = %L and compte_bancaire_id = %L
          and compte_libelle = 'Compte épargne' and source_fichier = 'x.csv' and periode_debut is null and periode_fin is null
          and solde_initial is null and solde_final is null and somme_mouvements is null and coherent is null
          and convention_du_solde is null and controle_cree_le is null
          and mouvements = 2 and somme_des_mouvements = -140 and premier_mouvement = '2025-03-05' and dernier_mouvement = '2025-03-10'
          and imports = 1 and ignores = 0 and retire_par = %L and lot_importe_le = %L::timestamptz)
        then 1 else 0 end)$q$, d, d, d, c2, chef, lot1);
  -- Le même fichier sous le bon compte : ses mouvements et son contrôle sous le compte courant.
  sous_le_bon := format($q$;
      set local role authenticated;
      insert into lignes_bancaires (dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier)
        values (%L, %L, '2025-03-05', 'ESSAI RETRAIT 1', -100, 'non_rapprochee', 'x.csv');
      insert into controles_releves_bancaires (dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
          somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde)
        values (%L, %L, 'x.csv', 1000, 860, -140, 0, true, '2025-03-01', '2025-03-31', 'matin')$q$, d, c1, d, c1);
  rapproche := format($q$update lignes_bancaires set statut = 'rapprochee' where id = %L;$q$, a1);
  personnel := format($q$update lignes_bancaires set statut = 'ignoree', prelevement_personnel = true where id = %L;$q$, a2);
  ecrit := format($q$insert into ecritures_brouillon (dossier_id, ligne_bancaire_id, date, compte, libelle, montant, sens, statut)
      values (%L, %L, '2025-03-05', '580000', 'ESSAI RETRAIT', 100, 'debit', 'proposee');$q$, d, a1);
  ventile := format($q$insert into ventilations_bancaires (dossier_id, ligne_bancaire_id, montant, part_personnelle) values (%L, %L, 100, true);$q$, d, a1);
  -- L'association à un paiement de l'assurance maladie et la précision, posées hors des gardes et des clés (le paiement qu'elle
  -- nomme n'existe pas dans ce dossier jetable), comme dans l'essai de la 62.
  assurance := format($q$select set_config('session_replication_role', 'replica', true);
      insert into paiements_assurance_maladie_mouvements (dossier_id, paiement_id, ligne_bancaire_id, associe_par)
      values (%L, '128c0000-0000-4000-8000-0000000000f2', %L, %L);
      select set_config('session_replication_role', 'origin', true);$q$, d, a1, chef);
  precise := format($q$select set_config('session_replication_role', 'replica', true);
      insert into precisions_mouvements (dossier_id, ligne_bancaire_id, auteur_id, origine, texte)
        values (%L, %L, %L, 'cabinet', 'ESSAI RETRAIT');
      select set_config('session_replication_role', 'origin', true);$q$, d, a2, chef);
  externe := format($q$update lignes_bancaires set id_externe = 'ESSAI-RETRAIT-1' where id = %L;$q$, a2);
  valide := format($q$insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes,
      nb_ecritures, total_debit, total_credit, empreinte, declaration)
      values (%L, 2025, now(), %L, 'tresorerie', 0, 0, 0, 0, repeat('c', 64), '{}'::jsonb);$q$, d, chef);
  -- Le relevé « x.csv » de janvier 2026 sous la convention de la veille au soir : sa période part du 31/12/2025, dont le soir
  -- porte le solde initial, ses deux mouvements sont du 05/01/2026 et du 10/01/2026 — le premier jour de sa période, seul,
  -- tombe dans 2025 (RI-B6c).
  janvier := replace(replace(jeu_sans, '''2025-03-05''', '''2026-01-05'''), '''2025-03-10''', '''2026-01-10''') || format($q$
      insert into controles_releves_bancaires (id, dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
          somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde)
        values (%L, %L, %L, 'x.csv', 1000, 860, -140, 0, true, '2025-12-31', '2026-01-31', 'veille_au_soir');$q$, kx, d, c2);
  retire_janvier := format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-12-31', '2026-01-31', 2)$q$, d, c2, kx);
  ignore := format($q$update lignes_bancaires set statut = 'ignoree' where id = %L;$q$, a2);
  -- Un mouvement d'un autre fichier du même compte, daté dans la période du relevé : il reste (et le relevé, qui le compte depuis,
  -- ne tient plus : son retrait ne casse rien).
  autre := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier)
      values ('128c0000-0000-4000-8000-0000000000b4', %L, %L, '2025-03-15', 'ESSAI RETRAIT AUTRE', -7, 'non_rapprochee', 'autre.csv');$q$, d, c2);
  -- Le relevé « y.csv », du 05/03 au 31/03, importé après : son dédoublonnage a reconnu les deux mouvements de « x.csv », il n'a
  -- écrit que le sien (-25 € le 25/03), et il tient — sur les mouvements de « x.csv ».
  suivant := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier)
      values ('128c0000-0000-4000-8000-0000000000b1', %L, %L, '2025-03-25', 'ESSAI RETRAIT Y', -25, 'non_rapprochee', 'y.csv');
      insert into controles_releves_bancaires (id, dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
          somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde)
        values ('128c0000-0000-4000-8000-0000000000e2', %L, %L, 'y.csv', 1000, 835, -165, 0, true, '2025-03-05', '2025-03-31', 'matin');$q$,
    d, c2, d, c2);
  -- Le relevé « z.csv » d'avril, sans convention gardée (un contrôle d'avant la n° 55), qui suit « x.csv » à son solde : il lit
  -- dans ce chaînage la date de son solde d'ouverture, et il tient.
  enchaine := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier)
      values ('128c0000-0000-4000-8000-0000000000b3', %L, %L, '2025-04-15', 'ESSAI RETRAIT Z', -60, 'non_rapprochee', 'z.csv');
      insert into controles_releves_bancaires (id, dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
          somme_mouvements, ecart, coherent, periode_debut, periode_fin)
        values ('128c0000-0000-4000-8000-0000000000e3', %L, %L, 'z.csv', 860, 800, -60, 0, true, '2025-04-01', '2025-04-30');$q$,
    d, c2, d, c2);
  -- Un relevé qui ne tient pas parce que « x.csv » a écrit un mouvement de trop dans sa période (le même jour qu'un mouvement de
  -- « t.csv » qu'il porte déjà, sous un autre libellé) : le retrait le répare.
  troue := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier)
      values ('128c0000-0000-4000-8000-0000000000b5', %L, %L, '2025-03-05', 'ESSAI RETRAIT T', -100, 'non_rapprochee', 't.csv');
      insert into controles_releves_bancaires (id, dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
          somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde)
        values ('128c0000-0000-4000-8000-0000000000e4', %L, %L, 't.csv', 1000, 900, -100, 0, true, '2025-03-05', '2025-03-05', 'matin');$q$,
    d, c2, d, c2);

  -- Un mouvement de « x.csv » entré par un AUTRE import (un autre instant d'insertion), en février, hors de la période du contrôle :
  -- un autre fichier du même nom, que ce contrôle ne prouve pas.
  autre_lot := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, created_at)
      values ('128c0000-0000-4000-8000-0000000000b6', %L, %L, '2025-02-10', 'ESSAI RETRAIT FEVRIER', -30, 'non_rapprochee', 'x.csv', %L);$q$, d, c2, lot2);
  -- Un second mouvement d'un autre import hors de la période (le 12/02) : du même lot que le premier, ou d'un troisième (RI-F5).
  autre_lot_bis := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, created_at)
      values ('128c0000-0000-4000-8000-0000000000ba', %L, %L, '2025-02-12', 'ESSAI RETRAIT FEVRIER BIS', -20, 'non_rapprochee', 'x.csv', %L);$q$, d, c2, lot3);
  -- Le cas de la fiche (RETRAITIMPORT-Q6) : « x.csv » d'avril, importé sans ses soldes sous le même compte, un autre lot ; puis son
  -- retrait seul, par son lot.
  avril := replace(autre_lot, '2025-02-10', '2025-04-10');
  retire_avril := format($q$select retirer_import_de_releve(%L, %L, 'x.csv', null, %L, '2025-04-10', '2025-04-10', 1)$q$, d, c2, lot2);
  -- Le même mouvement réimporté (retiré puis rentré par un autre import) une microseconde après le premier : un autre lot.
  reimporte := format($q$update lignes_bancaires set created_at = %L where id = %L;$q$, lot1_plus, a2);
  -- Le même, daté dans la période : le relevé redéposé (son lot a un jour dans la période), il part avec lui.
  autre_lot_dans := replace(autre_lot, '2025-02-10', '2025-03-20');
  -- Un mouvement du MÊME import, daté après la fin du contrôle (un OFX dont le contrôle s'arrête avant son dernier jour) : de ce relevé.
  meme_lot_apres := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, created_at)
      values ('128c0000-0000-4000-8000-0000000000b7', %L, %L, '2025-04-02', 'ESSAI RETRAIT APRES', -5, 'non_rapprochee', 'x.csv', %L);$q$, d, c2, lot1);
  -- Une pièce proposée par le client pour le premier mouvement, qui attend ; puis la même, écartée (`retirer_proposition` la date,
  -- elle ne se supprime pas), posées hors des gardes et des clés (la pièce qu'elle nomme n'existe pas dans ce dossier jetable).
  propose := format($q$select set_config('session_replication_role', 'replica', true);
      insert into justificatifs_proposes (id, dossier_id, ligne_bancaire_id, piece_id, auteur_id, origine)
        values ('128c0000-0000-4000-8000-0000000000f3', %L, %L, '128c0000-0000-4000-8000-0000000000f4', %L, 'client');
      select set_config('session_replication_role', 'origin', true);$q$, d, a1, chef);
  propose_ecarte := replace(propose, $q$'client');$q$, $q$'client');
      update justificatifs_proposes set retire_le = now(), retire_par = auteur_id where id = '128c0000-0000-4000-8000-0000000000f3';$q$);

  -- Sans contrôle (RI-E) : un contrôle de « x.csv » apparu sous ce compte depuis la lecture, sa période celle des mouvements (le même
  -- fichier réimporté avec ses soldes) ; le même nom importé sous l'autre compte, sans contrôle non plus ; un relevé contrôlé du
  -- compte qui tient sans lui (avril, sa convention gardée).
  apparu := format($q$insert into controles_releves_bancaires (id, dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
          somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde)
        values ('128c0000-0000-4000-8000-0000000000e5', %L, %L, 'x.csv', 1000, 860, -140, 0, true, '2025-03-05', '2025-03-10', 'matin');$q$, d, c2);
  -- (Au même instant que le lot de « x.csv » sous le compte épargne : seul le compte les distingue, RI-E15 et M23.)
  ailleurs := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier, created_at)
      values ('128c0000-0000-4000-8000-0000000000b8', %L, %L, '2025-03-07', 'ESSAI RETRAIT AILLEURS', -12, 'non_rapprochee', 'x.csv', %L);$q$, d, c1, lot1);
  independant := format($q$insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, source_fichier)
      values ('128c0000-0000-4000-8000-0000000000b9', %L, %L, '2025-04-15', 'ESSAI RETRAIT W', -60, 'non_rapprochee', 'w.csv');
      insert into controles_releves_bancaires (id, dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final,
          somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde)
        values ('128c0000-0000-4000-8000-0000000000e6', %L, %L, 'w.csv', 860, 800, -60, 0, true, '2025-04-01', '2025-04-30', 'matin');$q$,
    d, c2, d, c2);

  affecte := format($q$insert into dossier_assignations (dossier_id, user_id) values (%L, %L);$q$, d, membre);
  ecrire_la_trace := format($q$insert into retraits_d_imports_de_releve (dossier_id, compte_bancaire_id, compte_libelle, source_fichier,
      solde_initial, solde_final, somme_mouvements, coherent, controle_cree_le, mouvements, somme_des_mouvements, imports, ignores, retire_par)
      values (%L, %L, 'Compte épargne', 'faux.csv', 0, 0, 0, true, now(), 0, 0, 0, 0, %L)$q$, d, c2, membre);
  -- La trace d'un import sans contrôle (la restauration) ; puis une trace qui dit des soldes sans dire son contrôle.
  trace_sans := format($q$insert into retraits_d_imports_de_releve (dossier_id, compte_bancaire_id, compte_libelle, source_fichier,
      mouvements, somme_des_mouvements, premier_mouvement, dernier_mouvement, imports, ignores, lot_importe_le, retire_par)
      values (%L, %L, 'Compte épargne', 'faux.csv', 2, -140, '2025-03-05', '2025-03-10', 1, 0, %L, %L)$q$, d, c2, lot1, membre);
  trace_incoherente := format($q$insert into retraits_d_imports_de_releve (dossier_id, compte_bancaire_id, compte_libelle, source_fichier,
      solde_initial, solde_final, somme_mouvements, coherent, mouvements, somme_des_mouvements, imports, ignores, retire_par)
      values (%L, %L, 'Compte épargne', 'faux.csv', 1000, 860, -140, true, 2, -140, 1, 0, %L)$q$, d, c2, membre);

  -- ══ RI-B. Ce qui se refuse ══
  issue := pg_temp.joue(jeu, ltrim(sous_le_bon, ';'), 'chef');
  perform pg_temp.verdict('RI-B0. le défaut : le même fichier sous le bon compte, refusé tant que son contrôle reste sous le mauvais', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » est d''un autre compte bancaire : ses mouvements sont du compte de son contrôle.');
  issue := pg_temp.joue(jeu || $q$select set_config('request.jwt.claims', '{"sub":"128c0000-0000-4000-8000-0000000000ee","role":"authenticated"}', true);$q$,
    retire, 'chef');
  perform pg_temp.verdict('RI-B1. un compte qui n''a pas le dossier : refusé avant toute lecture', issue,
    issue = 'l''appel : 42501 Accès refusé à ce dossier.');
  issue := pg_temp.joue(jeu || sous_le_membre, retire, 'chef');
  perform pg_temp.verdict('RI-B1b. un membre de l''équipe que le dossier n''est pas affecté : refusé', issue,
    issue = 'l''appel : 42501 Accès refusé à ce dossier.');
  issue := pg_temp.joue(jeu, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-30', 2)$q$, d, c2, kx), 'chef');
  perform pg_temp.verdict('RI-B2. une période qui n''est plus celle lue : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 1)$q$, d, c2, kx), 'chef');
  perform pg_temp.verdict('RI-B3. un nombre de mouvements qui n''est plus celui lu : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', '128c0000-0000-4000-8000-0000000000e9', null, '2025-03-01', '2025-03-31', 2)$q$, d, c2), 'chef');
  perform pg_temp.verdict('RI-B4. un contrôle qui n''est pas (ou plus) au dossier : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu, format($q$select retirer_import_de_releve(%L, '128c0000-0000-4000-8000-0000000000c9', 'x.csv', %L, null, '2025-03-01', '2025-03-31', 2)$q$, d, kx), 'chef');
  perform pg_temp.verdict('RI-B4b. un compte qui n''est pas (ou plus) au dossier : refusé', issue, issue = change);
  -- Le contrôle nommé sous un autre nom, ou sous l'autre compte, que les siens, aucun mouvement lu : refusé — sinon le retrait
  -- emportait le contrôle de « x.csv » et laissait ses mouvements.
  issue := pg_temp.joue(jeu, format($q$select retirer_import_de_releve(%L, %L, 'autre.csv', %L, null, '2025-03-01', '2025-03-31', 0)$q$, d, c2, kx), 'chef');
  perform pg_temp.verdict('RI-B4c. un contrôle nommé sous un autre nom que le sien : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 0)$q$, d, c1, kx), 'chef');
  perform pg_temp.verdict('RI-B4d. un contrôle nommé sous l''autre compte : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu || externe, retire, 'chef');
  perform pg_temp.verdict('RI-B5. un mouvement reçu de la connexion bancaire : refusé', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » vient de la connexion bancaire : il ne se retire pas d''ici.');
  issue := pg_temp.joue(jeu || valide, retire, 'chef');
  perform pg_temp.verdict('RI-B6. un relevé d''un exercice validé : refusé, aux mots du gel', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » couvre des jours de l''exercice 2025, validé : il ne se retire plus.');
  issue := pg_temp.joue(jeu || autre_lot, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 3)$q$, d, c2, kx), 'chef');
  perform pg_temp.verdict('RI-B6b. un mouvement de son nom entré par un autre import, hors de sa période : refusé, nommé', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : son mouvement du 10/02/2025 (-30,00 €) est entré par un autre import, sans aucun mouvement dans sa période (du 01/03/2025 au 31/03/2025) — ce contrôle ne le prouve pas, et le retrait l''emporterait. Retirez d''abord l''import de ce mouvement, sa ligne dans cette carte, puis celui-ci.');
  issue := pg_temp.joue(janvier || valide, retire_janvier, 'chef');
  perform pg_temp.verdict('RI-B6c. un relevé de janvier 2026 dont la période part du 31/12/2025 (la veille au soir), 2025 validé : refusé, aux mots du gel', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » couvre des jours de l''exercice 2025, validé : il ne se retire plus.');
  issue := pg_temp.joue(jeu || rapproche, retire, 'chef');
  perform pg_temp.verdict('RI-B7. un mouvement rapproché : refusé, nommé', issue, issue = replace(lie, '{RAISON}', 'rapproché ou classé'));
  issue := pg_temp.joue(jeu || rapproche || personnel, retire, 'chef');
  perform pg_temp.verdict('RI-B8. deux mouvements liés : refusé, leur nombre et le premier dits', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : 2 de ses mouvements sont déjà rapprochés, classés ou écrits, dont celui du 05/03/2025 (-100,00 €), rapproché ou classé. Retirez d''abord ce qui les classe, dans l''onglet Banque.');
  issue := pg_temp.joue(jeu || ecrit, retire, 'chef');
  perform pg_temp.verdict('RI-B9. libre, mais écrit au brouillon : refusé', issue, issue = replace(lie, '{RAISON}', 'écrit au brouillon'));
  issue := pg_temp.joue(jeu || ventile, retire, 'chef');
  perform pg_temp.verdict('RI-B10. ventilé : refusé', issue, issue = replace(lie, '{RAISON}', 'ventilé'));
  issue := pg_temp.joue(jeu || assurance, retire, 'chef');
  perform pg_temp.verdict('RI-B11. associé à un paiement de l''assurance maladie : refusé', issue,
    issue = replace(lie, '{RAISON}', 'associé à un paiement de l''assurance maladie'));
  issue := pg_temp.joue(jeu || precise, retire, 'chef');
  perform pg_temp.verdict('RI-B12. un mouvement qui porte une précision : refusé (la cascade l''effacerait)', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : son mouvement du 10/03/2025 (-40,00 €) porte une précision ou une pièce proposée, que le retrait effacerait. Retirez d''abord la précision, ou écartez la proposition, dans la fiche du mouvement.');
  issue := pg_temp.joue(jeu || propose, retire, 'chef');
  perform pg_temp.verdict('RI-B12b. une pièce proposée qui attend : refusé', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : son mouvement du 05/03/2025 (-100,00 €) porte une précision ou une pièce proposée, que le retrait effacerait. Retirez d''abord la précision, ou écartez la proposition, dans la fiche du mouvement.');
  issue := pg_temp.joue(jeu || suivant, retire, 'chef');
  perform pg_temp.verdict('RI-B13. le relevé suivant tient sur ses mouvements : refusé, nommé', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : le relevé « y.csv », du 05/03/2025 au 31/03/2025, ne tiendrait plus — il compte des mouvements que « x.csv » a importés, ou lit dans son enchaînement avec lui la date de son solde d''ouverture. Retirez d''abord « y.csv ».');
  issue := pg_temp.joue(jeu || enchaine, retire, 'chef');
  perform pg_temp.verdict('RI-B14. le relevé suivant lit sa convention dans son enchaînement : refusé, nommé', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : le relevé « z.csv », du 01/04/2025 au 30/04/2025, ne tiendrait plus — il compte des mouvements que « x.csv » a importés, ou lit dans son enchaînement avec lui la date de son solde d''ouverture. Retirez d''abord « z.csv ».');
  issue := pg_temp.joue(jeu || suivant || enchaine, retire, 'chef');
  perform pg_temp.verdict('RI-B15. deux relevés qui ne tiendraient plus : leur nombre, et le premier par date', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : 2 autres relevés de ce compte ne tiendraient plus, dont « y.csv », du 05/03/2025 au 31/03/2025 — ils comptent des mouvements que « x.csv » a importés, ou lisent dans leur enchaînement avec lui la date de leur solde d''ouverture. Retirez-les d''abord.');

  -- ══ RI-C. Ce qui passe ══
  issue := pg_temp.joue(jeu, retire_et_verifie, 'chef');
  perform pg_temp.verdict('RI-C1. le retrait : ses mouvements et son contrôle partis, sa trace juste', issue, issue = 'OK');
  issue := pg_temp.joue(jeu, retire_et_verifie || sous_le_bon, 'chef');
  perform pg_temp.verdict('RI-C2. puis le même fichier sous le bon compte, sans le renommer : il entre', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || ignore, retire || format($q$;
      reset role;
      select 1 / (select count(*)::int from retraits_d_imports_de_releve where dossier_id = %L and mouvements = 2 and ignores = 1)$q$, d), 'chef');
  perform pg_temp.verdict('RI-C3. un mouvement ignoré part avec lui, compté par la trace', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || autre, retire || format($q$;
      reset role;
      select 1 / (select count(*)::int from lignes_bancaires where dossier_id = %L and source_fichier = 'autre.csv')$q$, d), 'chef');
  perform pg_temp.verdict('RI-C4. un mouvement d''un autre fichier du même compte, daté dans sa période, reste', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || troue, retire, 'chef');
  perform pg_temp.verdict('RI-C5. un relevé qui ne tenait pas à cause de lui ne retient rien (le retrait le répare)', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || affecte || sous_le_membre, retire || format($q$;
      reset role;
      select 1 / (select count(*)::int from retraits_d_imports_de_releve where dossier_id = %L and retire_par = %L)$q$, d, membre), 'chef');
  perform pg_temp.verdict('RI-C6. le membre de l''équipe affecté au dossier retire, et la trace le nomme', issue, issue = 'OK');

  issue := pg_temp.joue(jeu || autre_lot_dans, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 3)$q$, d, c2, kx) || format($q$;
      reset role;
      select 1 / (select count(*)::int from retraits_d_imports_de_releve where dossier_id = %L and mouvements = 3 and imports = 2)$q$, d), 'chef');
  perform pg_temp.verdict('RI-C7. le même fichier redéposé (un autre import, daté dans sa période) : il part avec lui, deux imports comptés', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || meme_lot_apres, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 3)$q$, d, c2, kx), 'chef');
  perform pg_temp.verdict('RI-C8. un mouvement du même import daté après la fin du contrôle : de ce relevé, il part avec lui', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || propose_ecarte, retire || $q$;
      reset role;
      select 1 / (case when exists (select 1 from justificatifs_proposes where id = '128c0000-0000-4000-8000-0000000000f3') then 0 else 1 end)$q$, 'chef');
  perform pg_temp.verdict('RI-C9. une proposition écartée ne retient pas : elle part avec son mouvement', issue, issue = 'OK');

  -- ══ RI-D. La trace ══
  issue := pg_temp.joue(jeu, retire || format($q$;
      select 1 / (select count(*)::int from retraits_d_imports_de_releve where dossier_id = %L)$q$, d), 'chef');
  perform pg_temp.verdict('RI-D1. le chef du cabinet lit la trace', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || affecte || sous_le_membre, ecrire_la_trace, 'chef');
  perform pg_temp.verdict('RI-D2. l''insertion directe d''un membre du cabinet : refusée (la RLS, à la porte)', issue, issue like 'l''appel : 42501 %');
  issue := pg_temp.joue(jeu || affecte || sous_le_membre, ecrire_la_trace, 'proprietaire');
  perform pg_temp.verdict('RI-D3. l''insertion du propriétaire hors de la fonction : refusée par la garde', issue,
    issue = 'l''appel : 42501 Le retrait d''un import ne s''écrit que par retirer_import_de_releve.');
  issue := pg_temp.joue(jeu, ecrire_la_trace, 'proprietaire');
  perform pg_temp.verdict('RI-D3b. l''insertion du super-administrateur (la restauration) : admise', issue, issue = 'OK');
  issue := pg_temp.joue(jeu, retire || format($q$; reset role; update retraits_d_imports_de_releve set mouvements = 3 where dossier_id = %L$q$, d), 'chef');
  perform pg_temp.verdict('RI-D4. la trace ne se réécrit pas', issue, issue = 'l''appel : 23514 Le retrait d''un import ne se réécrit pas.');
  issue := pg_temp.joue(jeu, retire || format($q$; reset role; delete from retraits_d_imports_de_releve where dossier_id = %L$q$, d), 'chef');
  perform pg_temp.verdict('RI-D5. la trace ne se retire pas, son dossier là', issue,
    issue = 'l''appel : 23514 Le retrait d''un import ne se supprime qu''avec son dossier.');
  issue := pg_temp.joue(jeu, retire || format($q$; reset role;
      with retire as (delete from dossiers where id = %L returning id) select 1 / (select count(*)::int from retire);
      select 1 / (case when exists (select 1 from retraits_d_imports_de_releve where dossier_id = %L) then 0 else 1 end)$q$, d, d), 'chef');
  perform pg_temp.verdict('RI-D6. le dossier supprimé : sa trace part avec lui', issue, issue = 'OK');
  issue := pg_temp.joue(jeu, trace_incoherente, 'proprietaire');
  perform pg_temp.verdict('RI-D7. une trace qui dit des soldes sans dire son contrôle : refusée (la restauration aussi)', issue,
    issue like 'l''appel : 23514 %retraits_d_imports_de_releve_controle%');
  issue := pg_temp.joue(jeu, replace(trace_sans, ', 2, -140,', ', 0, 0,'), 'proprietaire');
  perform pg_temp.verdict('RI-D7b. la trace d''un import sans contrôle ni mouvement : refusée', issue,
    issue like 'l''appel : 23514 %retraits_d_imports_de_releve_controle%');
  issue := pg_temp.joue(jeu, trace_sans, 'proprietaire');
  perform pg_temp.verdict('RI-D7c. la trace d''un import sans contrôle, restaurée : admise', issue, issue = 'OK');
  issue := pg_temp.joue(jeu, replace(trace_sans, quote_literal(lot1), 'null'), 'proprietaire');
  perform pg_temp.verdict('RI-D7d. la trace d''un import sans contrôle qui ne dit pas son lot : refusée', issue,
    issue like 'l''appel : 23514 %retraits_d_imports_de_releve_controle%');
  issue := pg_temp.joue(jeu, replace(trace_sans, '''2025-03-10'', 1, 0,', '''2025-03-10'', 2, 0,'), 'proprietaire');
  perform pg_temp.verdict('RI-D7e. la trace d''un lot entré en deux imports : refusée (un lot est un import)', issue,
    issue like 'l''appel : 23514 %retraits_d_imports_de_releve_controle%');
  issue := pg_temp.joue(jeu, replace(replace(ecrire_la_trace, 'controle_cree_le, mouvements', 'controle_cree_le, lot_importe_le, mouvements'),
    'true, now(), 0,', 'true, now(), now(), 0,'), 'proprietaire');
  perform pg_temp.verdict('RI-D7f. la trace d''un relevé contrôlé qui dit un lot : refusée', issue,
    issue like 'l''appel : 23514 %retraits_d_imports_de_releve_controle%');

  -- ══ RI-E. L'import sans contrôle (IMPORT-COMPTE-Q2 (A)) ══
  issue := pg_temp.joue(jeu_sans, ltrim(sous_le_bon, ';'), 'chef');
  perform pg_temp.verdict('RI-E0. le défaut sans contrôle : le même fichier sous le bon compte, son contrôle refusé tant que ses mouvements restent sous le mauvais', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » est d''un autre compte bancaire : ses mouvements sont du compte de son contrôle.');
  issue := pg_temp.joue(jeu_sans, retire_sans_et_verifie, 'chef');
  perform pg_temp.verdict('RI-E1. le retrait sans contrôle : ses mouvements partis, sa trace sans soldes, juste', issue, issue = 'OK');
  issue := pg_temp.joue(jeu_sans, retire_sans_et_verifie || sous_le_bon, 'chef');
  perform pg_temp.verdict('RI-E2. puis le même fichier sous le bon compte, avec son contrôle, sans le renommer : il entre', issue, issue = 'OK');
  issue := pg_temp.joue(jeu_sans || apparu, retire_sans, 'chef');
  perform pg_temp.verdict('RI-E3. un contrôle de son nom apparu sous ce compte depuis la lecture, sa période sur le lot : refusé (le lot est de ce relevé)', issue, issue = change);
  issue := pg_temp.joue(jeu_sans || replace(apparu, '''2025-03-05'', ''2025-03-10''', '''2025-01-01'', ''2025-01-31'''), retire_sans || $q$;
      reset role;
      select 1 / (case when exists (select 1 from controles_releves_bancaires where id = '128c0000-0000-4000-8000-0000000000e5')
        and not exists (select 1 from lignes_bancaires where source_fichier = 'x.csv' and dossier_id = '128c0000-0000-4000-8000-0000000000d1')
        then 1 else 0 end)$q$, 'chef');
  perform pg_temp.verdict('RI-E3b. un contrôle de son nom dont la période ne touche pas le lot : le lot part seul, le contrôle reste', issue, issue = 'OK');
  issue := pg_temp.joue(jeu_sans, replace(retire_sans, '''2025-03-10'', 2)', '''2025-03-10'', 1)'), 'chef');
  perform pg_temp.verdict('RI-E4. un nombre de mouvements qui n''est plus celui lu : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu_sans, replace(retire_sans, '''2025-03-05'', ''2025-03-10''', '''2025-03-04'', ''2025-03-10'''), 'chef');
  perform pg_temp.verdict('RI-E5. un premier jour qui n''est plus celui lu : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu_sans, replace(retire_sans, '''2025-03-05'', ''2025-03-10''', '''2025-03-05'', ''2025-03-11'''), 'chef');
  perform pg_temp.verdict('RI-E5b. un dernier jour qui n''est plus celui lu : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu_sans, format($q$select retirer_import_de_releve(%L, %L, 'vide.csv', null, %L, null, null, 0)$q$, d, c2, lot1), 'chef');
  perform pg_temp.verdict('RI-E6. un nom sans aucun mouvement sous ce compte : refusé (l''import n''est fait que d''eux)', issue, issue = change);
  issue := pg_temp.joue(jeu_sans, format($q$select retirer_import_de_releve(%L, '128c0000-0000-4000-8000-0000000000c9', 'x.csv', null, %L, '2025-03-05', '2025-03-10', 2)$q$, d, lot1), 'chef');
  perform pg_temp.verdict('RI-E7. un compte qui n''est pas (ou plus) au dossier : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu_sans || externe, retire_sans, 'chef');
  perform pg_temp.verdict('RI-E8. un mouvement reçu de la connexion bancaire : refusé', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » vient de la connexion bancaire : il ne se retire pas d''ici.');
  issue := pg_temp.joue(jeu_sans || valide, retire_sans, 'chef');
  perform pg_temp.verdict('RI-E9. un mouvement d''un exercice validé : refusé, aux mots du gel', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » couvre des jours de l''exercice 2025, validé : il ne se retire plus.');
  issue := pg_temp.joue(jeu_sans || rapproche, retire_sans, 'chef');
  perform pg_temp.verdict('RI-E10. un mouvement rapproché : refusé, nommé', issue, issue = replace(lie, '{RAISON}', 'rapproché ou classé'));
  issue := pg_temp.joue(jeu_sans || precise, retire_sans, 'chef');
  perform pg_temp.verdict('RI-E11. un mouvement qui porte une précision : refusé', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : son mouvement du 10/03/2025 (-40,00 €) porte une précision ou une pièce proposée, que le retrait effacerait. Retirez d''abord la précision, ou écartez la proposition, dans la fiche du mouvement.');
  issue := pg_temp.joue(jeu_sans || propose, retire_sans, 'chef');
  perform pg_temp.verdict('RI-E11b. une pièce proposée qui attend : refusé', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : son mouvement du 05/03/2025 (-100,00 €) porte une précision ou une pièce proposée, que le retrait effacerait. Retirez d''abord la précision, ou écartez la proposition, dans la fiche du mouvement.');
  issue := pg_temp.joue(jeu_sans || propose_ecarte, retire_sans || $q$;
      reset role;
      select 1 / (case when exists (select 1 from justificatifs_proposes where id = '128c0000-0000-4000-8000-0000000000f3') then 0 else 1 end)$q$, 'chef');
  perform pg_temp.verdict('RI-E12. une proposition écartée ne retient pas : elle part avec son mouvement', issue, issue = 'OK');
  issue := pg_temp.joue(jeu_sans || suivant, retire_sans, 'chef');
  perform pg_temp.verdict('RI-E13. un relevé contrôlé du compte tient sur ses mouvements : refusé, nommé', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : le relevé « y.csv », du 05/03/2025 au 31/03/2025, ne tiendrait plus — il compte des mouvements que « x.csv » a importés, ou lit dans son enchaînement avec lui la date de son solde d''ouverture. Retirez d''abord « y.csv ».');
  issue := pg_temp.joue(jeu_sans || autre_lot, retire_sans || format($q$;
      reset role;
      select 1 / (case when (select count(*) from lignes_bancaires where dossier_id = %L and source_fichier = 'x.csv') = 1
        and exists (select 1 from lignes_bancaires where id = '128c0000-0000-4000-8000-0000000000b6')
        and exists (select 1 from retraits_d_imports_de_releve where dossier_id = %L and mouvements = 2 and imports = 1
          and lot_importe_le = %L::timestamptz)
        then 1 else 0 end)$q$, d, d, lot1), 'chef');
  perform pg_temp.verdict('RI-E14. deux lots du même nom sous ce compte : celui désigné part seul, l''autre reste (RETRAITIMPORT-Q6 (A))', issue, issue = 'OK');
  issue := pg_temp.joue(jeu_sans || autre_lot, retire_sans || ';'
    || format($q$select retirer_import_de_releve(%L, %L, 'x.csv', null, %L, '2025-02-10', '2025-02-10', 1)$q$, d, c2, lot2) || format($q$;
      reset role;
      select 1 / (case when not exists (select 1 from lignes_bancaires where dossier_id = %L and source_fichier = 'x.csv')
        and (select count(*) from retraits_d_imports_de_releve where dossier_id = %L and imports = 1 and mouvements = 1
               and lot_importe_le = %L::timestamptz) = 1
        and (select count(*) from retraits_d_imports_de_releve where dossier_id = %L) = 2 then 1 else 0 end)$q$, d, d, lot2, d), 'chef');
  perform pg_temp.verdict('RI-E14b. puis l''autre lot, seul à son tour : deux traces d''un import chacune', issue, issue = 'OK');
  issue := pg_temp.joue(jeu_sans || autre_lot,
    format($q$select retirer_import_de_releve(%L, %L, 'x.csv', null, %L, '2025-02-10', '2025-03-10', 3)$q$, d, c2, lot1), 'chef');
  perform pg_temp.verdict('RI-E14c. les deux lots lus comme un seul import (l''écran d''avant le lot) : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu_sans || ailleurs, retire_sans || format($q$;
      reset role;
      select 1 / (select count(*)::int from lignes_bancaires where dossier_id = %L and compte_bancaire_id = %L and source_fichier = 'x.csv')$q$, d, c1), 'chef');
  perform pg_temp.verdict('RI-E15. le même nom sous l''autre compte : un autre import, il reste', issue, issue = 'OK');
  issue := pg_temp.joue(jeu_sans || independant, retire_sans, 'chef');
  perform pg_temp.verdict('RI-E16. un relevé contrôlé du compte qui tient sans lui ne retient rien', issue, issue = 'OK');
  issue := pg_temp.joue(jeu_sans || ignore, retire_sans || format($q$;
      reset role;
      select 1 / (select count(*)::int from retraits_d_imports_de_releve where dossier_id = %L and mouvements = 2 and ignores = 1)$q$, d), 'chef');
  perform pg_temp.verdict('RI-E17. un mouvement ignoré part avec lui, compté par la trace', issue, issue = 'OK');

  -- ══ RI-F. Le lot (RETRAITIMPORT-Q6 (A)) ══
  issue := pg_temp.joue(jeu || avril, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 3)$q$, d, c2, kx), 'chef');
  perform pg_temp.verdict('RI-F1. le cas de la fiche : le relevé de mars, retenu par le lot d''avril du même nom, dit le remède qui existe', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : son mouvement du 10/04/2025 (-30,00 €) est entré par un autre import, sans aucun mouvement dans sa période (du 01/03/2025 au 31/03/2025) — ce contrôle ne le prouve pas, et le retrait l''emporterait. Retirez d''abord l''import de ce mouvement, sa ligne dans cette carte, puis celui-ci.');
  issue := pg_temp.joue(jeu || avril, retire_avril || format($q$;
      reset role;
      select 1 / (case when not exists (select 1 from lignes_bancaires where id = '128c0000-0000-4000-8000-0000000000b6')
        and (select count(*) from lignes_bancaires where dossier_id = %L and source_fichier = 'x.csv') = 2
        and exists (select 1 from controles_releves_bancaires where id = %L)
        and exists (select 1 from retraits_d_imports_de_releve where dossier_id = %L and controle_cree_le is null and mouvements = 1
          and imports = 1 and somme_des_mouvements = -30 and premier_mouvement = '2025-04-10' and dernier_mouvement = '2025-04-10'
          and lot_importe_le = %L::timestamptz)
        then 1 else 0 end)$q$, d, kx, d, lot2), 'chef');
  perform pg_temp.verdict('RI-F2. le lot d''avril se retire seul, par son lot : le relevé de mars et ses mouvements restent, et tiennent', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || avril, retire_avril || ';' || retire || format($q$;
      reset role;
      select 1 / (case when not exists (select 1 from lignes_bancaires where dossier_id = %L and source_fichier = 'x.csv')
        and not exists (select 1 from controles_releves_bancaires where id = %L)
        and (select count(*) from retraits_d_imports_de_releve where dossier_id = %L) = 2 then 1 else 0 end)$q$, d, kx, d) || sous_le_bon, 'chef');
  perform pg_temp.verdict('RI-F3. puis le relevé de mars, et le même fichier sous le bon compte : il entre', issue, issue = 'OK');
  issue := pg_temp.joue(jeu, retire_sans, 'chef');
  perform pg_temp.verdict('RI-F4. un lot dont un jour tombe dans la période du contrôle de son nom : il est de ce relevé, refusé', issue, issue = change);
  issue := pg_temp.joue(jeu, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, %L, '2025-03-01', '2025-03-31', 2)$q$, d, c2, kx, lot1), 'chef');
  perform pg_temp.verdict('RI-F5. un contrôle et un lot désignés ensemble : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu_sans, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', null, null, '2025-03-05', '2025-03-10', 2)$q$, d, c2), 'chef');
  perform pg_temp.verdict('RI-F6. ni contrôle ni lot : refusé (aucun mouvement ne se désigne)', issue, issue = change);
  issue := pg_temp.joue(jeu_sans || reimporte,
    format($q$select retirer_import_de_releve(%L, %L, 'x.csv', null, %L, '2025-03-05', '2025-03-05', 1)$q$, d, c2, lot1) || format($q$;
      reset role;
      select 1 / (case when exists (select 1 from lignes_bancaires where id = %L)
        and not exists (select 1 from lignes_bancaires where id = %L)
        and exists (select 1 from retraits_d_imports_de_releve where dossier_id = %L and mouvements = 1 and lot_importe_le = %L::timestamptz)
        then 1 else 0 end)$q$, a2, a1, d, lot1), 'chef');
  perform pg_temp.verdict('RI-F7. un mouvement réimporté une microseconde plus tard est un autre lot : seul le sien part', issue, issue = 'OK');
  issue := pg_temp.joue(jeu_sans || reimporte, retire_sans, 'chef');
  perform pg_temp.verdict('RI-F7b. le même, lu comme un seul lot de deux mouvements : refusé', issue, issue = change);
  issue := pg_temp.joue(jeu_sans || $q$set local timezone = 'Pacific/Auckland';$q$,
    replace(retire_sans, lot1, '2026-04-01 12:00:00.123456+02') || format($q$;
      reset role;
      select 1 / (case when not exists (select 1 from lignes_bancaires where dossier_id = %L and source_fichier = 'x.csv') then 1 else 0 end)$q$, d),
    'chef');
  perform pg_temp.verdict('RI-F8. le lot écrit dans un autre fuseau, la session dans un troisième : le même instant, il part', issue, issue = 'OK');
  issue := pg_temp.joue(jeu || autre_lot || replace(autre_lot_bis, lot3, lot2),
    format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 4)$q$, d, c2, kx), 'chef');
  perform pg_temp.verdict('RI-F9. deux mouvements d''un autre lot hors de sa période : leur nombre, un import', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : 2 mouvements qui portent son nom, dont celui du 10/02/2025 (-30,00 €), sont entrés par un autre import, sans aucun mouvement dans sa période (du 01/03/2025 au 31/03/2025) — ce contrôle ne les prouve pas, et le retrait les emporterait. Retirez d''abord l''import de ces mouvements, sa ligne dans cette carte, puis celui-ci.');
  issue := pg_temp.joue(jeu || autre_lot || autre_lot_bis,
    format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 4)$q$, d, c2, kx), 'chef');
  perform pg_temp.verdict('RI-F10. deux autres lots hors de sa période : le refus compte les imports', issue,
    issue = 'l''appel : 23514 Le relevé « x.csv » ne se retire pas : 2 mouvements qui portent son nom, dont celui du 10/02/2025 (-30,00 €), sont entrés par 2 autres imports, sans aucun mouvement dans sa période (du 01/03/2025 au 31/03/2025) — ce contrôle ne les prouve pas, et le retrait les emporterait. Retirez d''abord ces imports, leurs lignes dans cette carte, puis celui-ci.');
  issue := pg_temp.joue(jeu || autre_lot || autre_lot_bis,
    format($q$select retirer_import_de_releve(%L, %L, 'x.csv', null, %L, '2025-02-10', '2025-02-10', 1);
      select retirer_import_de_releve(%L, %L, 'x.csv', null, %L, '2025-02-12', '2025-02-12', 1)$q$, d, c2, lot2, d, c2, lot3)
    || ';' || retire || format($q$;
      reset role;
      select 1 / (case when not exists (select 1 from lignes_bancaires where dossier_id = %L and source_fichier = 'x.csv')
        and (select count(*) from retraits_d_imports_de_releve where dossier_id = %L) = 3 then 1 else 0 end)$q$, d, d), 'chef');
  perform pg_temp.verdict('RI-F11. chaque lot seul, puis le relevé : trois retraits, rien de « x.csv » ne reste', issue, issue = 'OK');

  -- ══ Les mutations ══
  issue := pg_temp.mute(replace(fonction, 'if not public.admin_du_dossier(p_dossier_id) then', 'if false then'),
    jeu || $q$select set_config('request.jwt.claims', '{"sub":"128c0000-0000-4000-8000-0000000000ee","role":"authenticated"}', true);$q$, retire, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M1 — l''accès n''est plus jugé (RI-B1)', issue,
    issue is distinct from 'l''appel : 42501 Accès refusé à ce dossier.');
  issue := pg_temp.mute(replace(fonction, 'if v_n is distinct from p_mouvements_lus', 'if false'),
    jeu, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 1)$q$, d, c2, kx), 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M2 — le nombre lu n''est plus confronté (RI-B3)', issue, issue is distinct from change);
  issue := pg_temp.mute(replace(fonction, 'and m.id_externe is not null', 'and false'), jeu || externe, retire, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M3 — la connexion bancaire ne compte plus (RI-B5)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(fonction, 'if v_frontiere is not null and v_jour <= v_frontiere then', 'if false then'),
    jeu || valide, retire, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M4 — le gel n''est plus jugé : la garde de la suppression parle, autrement (RI-B6)', issue,
    issue is distinct from 'l''appel : 23514 Le relevé « x.csv » couvre des jours de l''exercice 2025, validé : il ne se retire plus.');
  issue := pg_temp.mute(replace(fonction, 'where j.raison is not null', 'where false'), jeu || ecrit, retire, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M5 — un mouvement lié ne compte plus : la 62 parle à la suppression (RI-B9)', issue,
    issue is distinct from replace(lie, '{RAISON}', 'écrit au brouillon'));
  issue := pg_temp.mute(replace(fonction, 'or exists (select 1 from public.justificatifs_proposes c', 'and exists (select 1 from public.justificatifs_proposes c'),
    jeu || precise, retire, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M6 — la précision ne compte plus : elle part en cascade (RI-B12)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(fonction, 'and (v_passe = 1 or m.source_fichier is distinct from v_nom or (p_lot is not null and m.created_at is distinct from p_lot))', ''),
    jeu || suivant, retire, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M7 — la seconde passe garde ses mouvements : le relevé suivant semble tenir (RI-B13)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(fonction, 'and (v_passe = 1 or k.id is distinct from v_controle.id)', ''), jeu || enchaine, retire, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M8 — la seconde passe garde son contrôle : l''enchaînement semble tenir (RI-B14)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(fonction, 'if cardinality(v_perdus) > 0 then', 'if false then'), jeu || suivant, retire, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M9 — les relevés qui ne tiendraient plus ne retiennent plus (RI-B13)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(fonction, 'delete from public.controles_releves_bancaires k where k.id = v_controle.id;', ''),
    jeu, retire_et_verifie || sous_le_bon, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M10 — le contrôle reste : le défaut revient (RI-C2)', issue, issue <> 'OK');
  issue := pg_temp.mute(replace(garde, 'and not public.is_super_admin() then', 'and false then'),
    jeu || affecte || sous_le_membre, ecrire_la_trace, 'proprietaire');
  insert into ri_mutation (mutation, observe, mord) values ('M11 — la garde laisse écrire la trace hors de la fonction (RI-D3)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(garde, 'if not exists (select 1 from public.dossiers where id = old.dossier_id) then', 'if false then'),
    jeu, retire || format($q$; reset role;
      with retire as (delete from dossiers where id = %L returning id) select 1 / (select count(*)::int from retire)$q$, d), 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M12 — la garde ne lit plus le dossier : sa suppression se refuse (RI-D6)', issue, issue <> 'OK');
  issue := pg_temp.mute(replace(fonction, 'then ''ventilé''', 'then ''ventilée'''), 'select 1', meme_jugement, 'proprietaire');
  insert into ri_mutation (mutation, observe, mord) values ('M13 — un mot du jugement change : il n''est plus celui de la 62 (RI-A4)', issue, issue <> 'OK');
  issue := pg_temp.mute(replace(fonction, 'and l.date >= v_controle.periode_debut and l.date <= v_controle.periode_fin)', ')'),
    jeu || autre_lot, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 3)$q$, d, c2, kx), 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M14 — la période ne compte plus : l''autre import part avec lui (RI-B6b)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(fonction, 'and l.created_at = m.created_at', ''),
    jeu || autre_lot, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 3)$q$, d, c2, kx), 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M15 — l''import ne compte plus : un mouvement de la période couvre l''autre lot (RI-B6b)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(fonction, 'and c.retire_le is null', ''), jeu || propose_ecarte, retire, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M16 — une proposition écartée retient encore : le retrait se ferme à jamais (RI-C9)', issue, issue <> 'OK');
  issue := pg_temp.mute(replace(fonction, 'c.dossier_id = p_dossier_id for update;', 'c.dossier_id = p_dossier_id;'),
    'select 1', le_compte_verrouille, 'proprietaire');
  insert into ri_mutation (mutation, observe, mord) values ('M17 — le compte n''est plus verrouillé (RI-A5 ; la course se joue à deux sessions)', issue, issue <> 'OK');
  -- Celles de l'import sans contrôle, et du contrôle nommé (IMPORT-COMPTE-Q2 (A)).
  issue := pg_temp.mute(replace(fonction, 'and l.date >= v_controle_du_nom.periode_debut and l.date <= v_controle_du_nom.periode_fin', 'and false'),
    jeu_sans || apparu, retire_sans, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M18 — un lot sur la période du contrôle de son nom n''est plus de ce relevé : le contrôle ne tiendrait plus, autrement (RI-E3)', issue, issue is distinct from change);
  issue := pg_temp.mute(replace(fonction, ' or v_premier is distinct from p_periode_debut_lue or v_dernier is distinct from p_periode_fin_lue', ''),
    jeu_sans, replace(retire_sans, '''2025-03-05'', ''2025-03-10''', '''2025-03-04'', ''2025-03-10'''), 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M19 — les jours lus ne sont plus confrontés (RI-E5)', issue, issue is distinct from change);
  issue := pg_temp.mute(replace(fonction, '(v_n = 0 or ', '('),
    jeu_sans, format($q$select retirer_import_de_releve(%L, %L, 'vide.csv', null, %L, null, null, 0)$q$, d, c2, lot1), 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M20 — un import sans mouvement passe la lecture : la trace seule le refuse, autrement (RI-E6)', issue, issue is distinct from change);
  issue := pg_temp.mute(replace(fonction, 'if v_avec_controle then' || chr(10) || '    v_periode', 'if true then' || chr(10) || '    v_periode'),
    jeu_sans, retire_sans, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M21 — sans contrôle, le lot se juge sur une période nulle : tout est « hors » (RI-E1)', issue, issue <> 'OK');
  issue := pg_temp.mute(replace(fonction, 'k.id is distinct from v_controle.id', 'k.id <> v_controle.id'), jeu_sans || independant, retire_sans, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M22 — « <> » sur un contrôle nul : la seconde passe perd tous les relevés, un relevé qui tient retient (RI-E16)', issue, issue <> 'OK');
  issue := pg_temp.mute(replace(fonction, 'and m.compte_bancaire_id = v_compte' || chr(10), chr(10)), jeu_sans || ailleurs, retire_sans, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M23 — les mouvements ne se cherchent plus sous le compte : le même nom sous l''autre compte compte (RI-E15)', issue, issue <> 'OK');
  issue := pg_temp.mute(replace(fonction, 'or v_controle.source_fichier is distinct from p_source_fichier', ''),
    jeu, format($q$select retirer_import_de_releve(%L, %L, 'autre.csv', %L, null, '2025-03-01', '2025-03-31', 0)$q$, d, c2, kx), 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M24 — le nom du contrôle n''est plus confronté : le contrôle de « x.csv » part seul (RI-B4c)', issue, issue is distinct from change);
  issue := pg_temp.mute(replace(fonction, 'v_controle.compte_bancaire_id is distinct from v_compte' || chr(10) || '                              or ', ''),
    jeu, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 0)$q$, d, c1, kx), 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M25 — le compte du contrôle n''est plus confronté : le contrôle de l''autre compte part (RI-B4d)', issue, issue is distinct from change);
  issue := pg_temp.mute('alter table public.retraits_d_imports_de_releve drop constraint retraits_d_imports_de_releve_controle', jeu, trace_incoherente, 'proprietaire');
  insert into ri_mutation (mutation, observe, mord) values ('M26 — la trace ne tient plus ensemble ce que le contrôle disait (RI-D7)', issue, issue = 'OK');
  -- Celles du lot (RETRAITIMPORT-Q6 (A)).
  issue := pg_temp.mute(replace(fonction, '(p_controle_id is not null and (p_lot is not null' || chr(10) || '                              or ', '(p_controle_id is not null and ('),
    jeu, format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, %L, '2025-03-01', '2025-03-31', 2)$q$, d, c2, kx, lot1), 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M27 — un contrôle et un lot désignés ensemble passent la lecture : la trace seule refuse, autrement (RI-F5)', issue, issue is distinct from change);
  issue := pg_temp.mute(replace(fonction, 'where m.id = any (v_du_nom) and m.created_at = p_lot', 'where m.id = any (v_du_nom)'),
    jeu_sans || autre_lot, retire_sans, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M28 — le lot ne filtre plus : les deux lots du nom font un import (RI-E14)', issue, issue <> 'OK');
  issue := pg_temp.mute(replace(fonction, 'and (p_lot is null or m.created_at = p_lot)', 'and true'), jeu_sans || autre_lot, retire_sans, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M29 — la vérification d''après le retrait ne lit plus le lot : l''autre lot qui reste le refuse (RI-E14)', issue, issue <> 'OK');
  issue := pg_temp.mute(replace(fonction, ' or (p_lot is not null and m.created_at is distinct from p_lot)', ''), jeu || avril, retire_avril, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M30 — la seconde passe ôte tout le nom, pas le seul lot : le relevé de mars semble ne plus tenir (RI-F2)', issue, issue <> 'OK');
  issue := pg_temp.mute(replace(fonction, 'v_ignores, p_lot, auth.uid())', 'v_ignores, p_lot + interval ''1 microsecond'', auth.uid())'),
    jeu_sans, retire_sans_et_verifie, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M31 — la trace ne dit plus l''instant du lot retiré, à la microseconde (RI-E1)', issue, issue <> 'OK');
  issue := pg_temp.mute(replace(fonction, 'if v_lots_hors = 1 then', 'if true then'), jeu || autre_lot || autre_lot_bis,
    format($q$select retirer_import_de_releve(%L, %L, 'x.csv', %L, null, '2025-03-01', '2025-03-31', 4)$q$, d, c2, kx), 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M32 — les autres imports ne se comptent plus : deux lots se disent un (RI-F10)', issue,
    issue not like '%sont entrés par 2 autres imports%');
  -- Le gel de RI-B6c : le premier jour de la période compte, et le dernier jour de l'exercice validé en est.
  issue := pg_temp.mute(replace(fonction, 'v_jour := least(v_controle.periode_debut, v_premier);', 'v_jour := v_premier;'),
    janvier || valide, retire_janvier, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M33 — le gel ne lit plus que les mouvements : le premier jour de la période ne compte plus (RI-B6c)', issue, issue = 'OK');
  issue := pg_temp.mute(replace(fonction, 'and v_jour <= v_frontiere then', 'and v_jour < v_frontiere then'),
    janvier || valide, retire_janvier, 'chef');
  insert into ri_mutation (mutation, observe, mord) values ('M34 — le gel laisse passer le dernier jour de l''exercice validé (RI-B6c)', issue, issue = 'OK');
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from ri_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from ri_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from ri_verdict) || ' en faute / ' || (select count(*) from ri_verdict) || ' ; '
  || (select count(*) filter (where mord) from ri_mutation) || ' mutations sur ' || (select count(*) from ri_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
