-- ESSAI DES BIENS SORTIS DU REGISTRE (conception 63, § 8 ; SORTIE9 ; la migration préparée n° 34 `biens_sortis_figes`,
-- supabase/preparees/20261205030000_biens_sortis_figes.sql, après la n° 26). Le récit : HISTORIQUE.md, « 05/12/2026 — LA SORTIE
-- D'UNE IMMOBILISATION DEVANT LA VALIDATION, EN BASE (SORTIE8, SORTIE9) ».
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un dossier, des biens, des sorties et un exercice validé fictifs, et falsifie les fonctions
-- et les déclencheurs de la migration. Joué ENTIER, en une transaction qui s'annule (`begin` … `rollback`), par psql sous le
-- super-utilisateur, sans option de transaction unique :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/biensSortisFiges.sql
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. À rejouer après toute migration qui touche
-- `immobilisations`, ses déclencheurs, `sorties_d_immobilisations`, `frontiere_validation` ou `exercice_fige`.
-- Le jeu, dans un dossier JETABLE en trésorerie du cabinet du dossier `test` (préfixe `5e090000-0000-4000-8000`), posé dans la
-- sous-transaction de chaque contrôle : un bien de 3 000 € sur cinq ans acquis le 01/01/2023 (« ESSAI SORTIE9 ECHOGRAPHE »),
-- sorti le 01/03/2026 (aucun exercice validé) ou le 01/07/2025 (2025 validé, réinséré comme le fait la restauration, sans
-- écriture validée du bien : `garder_bien_valide` ne le fige pas) ; un second bien, jamais sorti.
-- Ce qu'il juge :
--   BS-A. le catalogue : les deux déclencheurs BEFORE, leurs évènements et leurs colonnes, leur rang (après la porte, avant le
--         dernier) ; les deux fonctions en definer, leur chemin posé, exécutables par aucun rôle de l'API ;
--   BS-B. (b), un bien qui a une sortie, sous le chef du cabinet : sa valeur, ses dates, sa durée, sa nature, son cumul repris ne
--         changent plus, il ne se retire plus (ni directement ni par `retirer_immobilisation`) ; son libellé change, une valeur
--         réécrite à l'identique passe ; sa sortie retirée, tout redevient libre ; un bien jamais sorti, comme hier ;
--   BS-C. (a), un bien sorti dans un exercice validé : il ne change plus en rien (le libellé compris) ni ne se retire, pour le
--         chef comme hors de la RLS ; un bien sorti en 2026 change encore son libellé ; la suppression du dossier emporte tout,
--         avec ou sans exercice validé, dans l'ordre que la base choisit, puis dans l'ordre où le bien part avant sa sortie.
--         Cet ordre suit le nom des déclencheurs internes de `dossiers`, donc leurs OID : selon la base, la sortie part d'abord,
--         et le passage de la cascade n'y est pas mis à l'épreuve (le 05/12/2026, deux passes du banc sur la même copie, les deux
--         ordres). BS-C8 et BS-C9 posent l'autre à la main — la ligne du dossier retirée sans cascade, sous
--         `session_replication_role = replica` (le super-utilisateur), puis le bien retiré —, et les mutations M2 et M3 s'y jouent.
-- Puis des MUTATIONS des fonctions et des déclencheurs, chacune dans une sous-transaction annulée, qui doivent faire virer un
-- contrôle au rouge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien.

begin;

create temp table bs_verdict (rang serial, controle text, observe text, ok boolean);
create temp table bs_mutation (rang serial, mutation text, observe text, mord boolean);

-- Joue un contrôle dans une sous-transaction annulée : le jeu sous le super-utilisateur, puis le geste — sous le chef du cabinet
-- (`chef`, le rôle de l'API) ou hors de la RLS (`proprietaire`) —, puis la vérification. Rend « OK <vérification> », ou
-- « <étape> : <sqlstate> <message> ».
create function pg_temp.joue(p_jeu text, p_geste text, p_role text, p_verif text) returns text language plpgsql as $$
declare
  v_etape text := 'le jeu';
  v_issue text;
  v_obs text;
begin
  begin
    execute p_jeu;
    v_etape := 'le geste';
    perform set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated')::text, true);
    if p_role = 'chef' then
      set local role authenticated;
    end if;
    execute p_geste;
    reset role;
    if p_verif is not null then
      execute p_verif into v_obs;
    end if;
    v_issue := 'OK' || coalesce(' ' || v_obs, '');
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := v_etape || ' : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_issue;
end $$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into bs_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

create function pg_temp.mute(p_falsification text, p_jeu text, p_geste text, p_role text) returns text language plpgsql as $$
declare
  v_issue text;
begin
  begin
    execute p_falsification;
    v_issue := pg_temp.joue(p_jeu, p_geste, p_role, null);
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
  d constant text := '5e090000-0000-4000-8000-0000000000d1';
  n constant text := '5e090000-0000-4000-8000-0000000000c1';
  n2 constant text := '5e090000-0000-4000-8000-0000000000c2';
  b constant text := '5e090000-0000-4000-8000-0000000000b1';
  b2 constant text := '5e090000-0000-4000-8000-0000000000b2';
  s constant text := '5e090000-0000-4000-8000-0000000000e1';
  modifie constant text := 'le geste : 23514 Ce bien est sorti du registre le 01/03/2026 : sa valeur, ses dates, sa durée, sa nature et son cumul repris ne changent plus. Pour le corriger, retirer d''abord sa sortie, puis la ressaisir.';
  retire constant text := 'le geste : 23514 Ce bien est sorti du registre le 01/03/2026 : il ne se retire plus. Pour le retirer, retirer d''abord sa sortie.';
  fige constant text := 'le geste : 23514 L''exercice 2025 est validé : ce bien, sorti du registre le 01/07/2025, ne change plus.';
  fige_retire constant text := 'le geste : 23514 L''exercice 2025 est validé : ce bien, sorti du registre le 01/07/2025, ne se retire plus.';
  jeu text; jeu26 text; jeu25 text; sortie text; valide_2025 text; issue text; maj text; libelle text; verif_bien text; verif_dossier text;
  retrait_sans_dossier text; verif_retrait text;
begin
  if to_regprocedure('public.garder_bien_sorti_valide()') is null then
    perform pg_temp.verdict('0. EN ATTENTE de la migration biens_sortis_figes (SORTIE9, n° 34)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    return;
  end if;

  -- ══ BS-A. Le catalogue ══
  perform pg_temp.verdict('BS-A1. (a) BEFORE UPDATE OR DELETE sur la ligne entière ; (b) BEFORE DELETE OR UPDATE des sept colonnes ; actifs',
    (select string_agg(pg_get_triggerdef(t.oid), ' ; ' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.immobilisations'::regclass
        and t.tgname in ('immobilisations_sortie_figee_par_la_validation', 'immobilisations_tient_sa_sortie')),
    (select string_agg(pg_get_triggerdef(t.oid) || ' ' || t.tgenabled::text, ' ; ' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.immobilisations'::regclass
        and t.tgname in ('immobilisations_sortie_figee_par_la_validation', 'immobilisations_tient_sa_sortie'))
      = 'CREATE TRIGGER immobilisations_sortie_figee_par_la_validation BEFORE DELETE OR UPDATE ON public.immobilisations FOR EACH ROW EXECUTE FUNCTION garder_bien_sorti_valide() O ; '
        || 'CREATE TRIGGER immobilisations_tient_sa_sortie BEFORE DELETE OR UPDATE OF valeur, date_acquisition, date_mise_en_service, duree_annees, nature_id, cumul_repris, cumul_repris_au ON public.immobilisations FOR EACH ROW EXECUTE FUNCTION garder_bien_sorti() O');
  perform pg_temp.verdict('BS-A2. les deux fonctions en definer, leur chemin posé, exécutables par aucun rôle de l''API',
    (select string_agg(proname || ' ' || case when prosecdef then 'definer' else 'invoker' end || ' ' || coalesce(array_to_string(proconfig, ','), ''), ' ; ' order by proname)
       from pg_proc where oid in ('public.garder_bien_sorti_valide()'::regprocedure, 'public.garder_bien_sorti()'::regprocedure)),
    (select count(*) from pg_proc where oid in ('public.garder_bien_sorti_valide()'::regprocedure, 'public.garder_bien_sorti()'::regprocedure)
       and prosecdef and proconfig @> array['search_path=public']) = 2
      and not exists (select 1 from (values ('anon'), ('authenticated'), ('service_role')) r(role),
                        (values ('public.garder_bien_sorti_valide()'), ('public.garder_bien_sorti()')) f(fonction)
                       where has_function_privilege(r.role, f.fonction, 'execute')));
  perform pg_temp.verdict('BS-A3. leur rang parmi les BEFORE : après la porte, avant le déclencheur du dossier d''un bien, qui reste le dernier',
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.immobilisations'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0),
    (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
      where t.tgrelid = 'public.immobilisations'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
      ~ '^_acces_avant_les_gardes,.*immobilisations_sortie_figee_par_la_validation,.*immobilisations_tient_sa_sortie,immobilisations_vers_un_autre_dossier$');

  -- ══ Le jeu ══
  jeu := format($q$insert into dossiers (id, nom, cabinet_id, mode_comptable) values (%1$L, 'ESSAI SORTIE9', %2$L, 'tresorerie');
      insert into natures_immobilisation (id, dossier_id, libelle, duree_annees_defaut, compte_immobilisation)
        values (%3$L, %1$L, 'ESSAI SORTIE9 NATURE', 5, '218200'), (%4$L, %1$L, 'ESSAI SORTIE9 NATURE BIS', 3, '218300');
      insert into immobilisations (id, dossier_id, libelle, valeur, date_acquisition, duree_annees, nature_id)
        values (%5$L, %1$L, 'ESSAI SORTIE9 ECHOGRAPHE', 3000, '2023-01-01', 5, %3$L), (%6$L, %1$L, 'ESSAI SORTIE9 TABLE', 1000, '2023-01-01', 5, %3$L);$q$,
    d, cabinet, n, n2, b, b2);
  sortie := format($q$insert into sorties_d_immobilisations (id, dossier_id, immobilisation_id, nature, date_sortie, prix,
      quote_part_numerateur, quote_part_denominateur, annees_sous_bareme) values (%L, %L, %L, 'cession', '{DATE}', 1500, 1, 1, '{}');$q$, s, d, b);
  -- 2025 réinséré comme le fait la restauration (sous le rôle de l'API) : aucun filet de la validation ne le juge.
  valide_2025 := format($q$select set_config('request.jwt.claims', json_build_object('sub', %2$L, 'role', 'authenticated')::text, true);
      set local role authenticated;
      insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes, nb_ecritures, total_debit,
        total_credit, empreinte, declaration) values (%1$L, 2025, now(), %2$L, 'tresorerie', 0, 0, 0, 0, repeat('c', 64), '{}'::jsonb);
      reset role;$q$, d, chef);
  jeu26 := jeu || replace(sortie, '{DATE}', '2026-03-01');
  jeu25 := jeu || replace(sortie, '{DATE}', '2025-07-01') || valide_2025;
  maj := format('update immobilisations set %%s where id = %L', b);
  libelle := format($q$update immobilisations set libelle = 'ESSAI SORTIE9 ECHOGRAPHE RENOMMÉ' where id = %L$q$, b);
  verif_bien := format($q$select coalesce((select libelle || ' ' || valeur from immobilisations where id = %L), 'retiré')$q$, b);
  verif_dossier := format($q$select (select count(*) from immobilisations where dossier_id = %1$L) || ' ' || (select count(*) from sorties_d_immobilisations where dossier_id = %1$L) || ' ' || (select count(*) from dossiers where id = %1$L)$q$, d);
  -- L'état de la cascade quand le bien part avant sa sortie, posé à la main : la ligne du dossier retirée sans que rien ne se
  -- déclenche (sous `replica`, ni les gardes ni les déclencheurs internes de la cascade), puis le bien retiré, sa sortie encore là.
  retrait_sans_dossier := format($q$set local session_replication_role = replica; delete from dossiers where id = %1$L;
      set local session_replication_role = origin; delete from immobilisations where id = %2$L$q$, d, b);
  verif_retrait := format($q$select (select count(*) from immobilisations where id = %1$L) || ' ' || (select count(*) from sorties_d_immobilisations where id = %2$L)$q$, b, s);

  -- ══ BS-B. (b) Un bien qui a une sortie, sous le chef du cabinet ══
  issue := pg_temp.joue(jeu26, format(maj, 'valeur = 3100'), 'chef', verif_bien);
  perform pg_temp.verdict('BS-B1. sa valeur : refusée', issue, issue = modifie);
  issue := pg_temp.joue(jeu26, format(maj, 'date_acquisition = ''2023-02-01'''), 'chef', verif_bien);
  perform pg_temp.verdict('BS-B2. sa date d''acquisition : refusée', issue, issue = modifie);
  issue := pg_temp.joue(jeu26, format(maj, 'date_mise_en_service = ''2023-03-01'''), 'chef', verif_bien);
  perform pg_temp.verdict('BS-B3. sa date de mise en service : refusée', issue, issue = modifie);
  issue := pg_temp.joue(jeu26, format(maj, 'duree_annees = 4'), 'chef', verif_bien);
  perform pg_temp.verdict('BS-B4. sa durée : refusée', issue, issue = modifie);
  issue := pg_temp.joue(jeu26, format(maj, format('nature_id = %L', n2)), 'chef', verif_bien);
  perform pg_temp.verdict('BS-B5. sa nature : refusée', issue, issue = modifie);
  issue := pg_temp.joue(jeu26, format(maj, 'cumul_repris = 600, cumul_repris_au = ''2023-12-31'''), 'chef', verif_bien);
  perform pg_temp.verdict('BS-B6. son cumul repris : refusé', issue, issue = modifie);
  issue := pg_temp.joue(jeu26, libelle, 'chef', verif_bien);
  perform pg_temp.verdict('BS-B7. son libellé : changé (l''écran, plus strict, ne l''offre pas)', issue, issue = 'OK ESSAI SORTIE9 ECHOGRAPHE RENOMMÉ 3000');
  issue := pg_temp.joue(jeu26, format(maj, 'valeur = 3000, duree_annees = 5'), 'chef', verif_bien);
  perform pg_temp.verdict('BS-B8. sa valeur et sa durée réécrites à l''identique : rien ne change, rien ne se refuse', issue, issue = 'OK ESSAI SORTIE9 ECHOGRAPHE 3000');
  issue := pg_temp.joue(jeu26, format('delete from immobilisations where id = %L', b), 'chef', verif_bien);
  perform pg_temp.verdict('BS-B9. son retrait : refusé', issue, issue = retire);
  issue := pg_temp.joue(jeu26, format('select public.retirer_immobilisation(%L)', b), 'chef', verif_bien);
  perform pg_temp.verdict('BS-B10. son retrait par retirer_immobilisation : refusé de même', issue, issue = retire);
  issue := pg_temp.joue(jeu26, format('delete from sorties_d_immobilisations where id = %L; ', s) || format(maj, 'valeur = 3100')
      || format('; delete from immobilisations where id = %L', b), 'chef', verif_bien);
  perform pg_temp.verdict('BS-B11. sa sortie retirée : le bien change, puis se retire', issue, issue = 'OK retiré');
  issue := pg_temp.joue(jeu26, format('update immobilisations set valeur = 1100, duree_annees = 4 where id = %1$L; delete from immobilisations where id = %1$L', b2),
    'chef', format('select count(*)::text from immobilisations where id = %L', b2));
  perform pg_temp.verdict('BS-B12. un bien jamais sorti : il change et se retire comme hier', issue, issue = 'OK 0');

  -- ══ BS-C. (a) Un bien sorti dans un exercice validé ══
  issue := pg_temp.joue(jeu25, libelle, 'chef', verif_bien);
  perform pg_temp.verdict('BS-C1. 2025 validé, le bien sorti le 01/07/2025 : son libellé ne change plus', issue, issue = fige);
  issue := pg_temp.joue(jeu25, format(maj, 'valeur = 3100'), 'chef', verif_bien);
  perform pg_temp.verdict('BS-C2. sa valeur : refusée par la règle de la validation, dite d''abord', issue, issue = fige);
  issue := pg_temp.joue(jeu25, format('delete from immobilisations where id = %L', b), 'chef', verif_bien);
  perform pg_temp.verdict('BS-C3. son retrait : refusé', issue, issue = fige_retire);
  issue := pg_temp.joue(jeu25, libelle, 'proprietaire', verif_bien);
  perform pg_temp.verdict('BS-C4. hors de la RLS (le propriétaire) : refusé de même, pour tout auteur', issue, issue = fige);
  issue := pg_temp.joue(jeu || replace(sortie, '{DATE}', '2026-03-01') || valide_2025, libelle, 'chef', verif_bien);
  perform pg_temp.verdict('BS-C5. 2025 validé, le bien sorti en 2026 : son libellé change encore', issue, issue = 'OK ESSAI SORTIE9 ECHOGRAPHE RENOMMÉ 3000');
  issue := pg_temp.joue(jeu25, format('delete from dossiers where id = %L', d), 'proprietaire', verif_dossier);
  perform pg_temp.verdict('BS-C6. la suppression du dossier, 2025 validé : la cascade passe, tout part', issue, issue = 'OK 0 0 0');
  issue := pg_temp.joue(jeu26, format('delete from dossiers where id = %L', d), 'proprietaire', verif_dossier);
  perform pg_temp.verdict('BS-C7. la suppression du dossier, aucun exercice validé : la cascade passe, tout part', issue, issue = 'OK 0 0 0');
  issue := pg_temp.joue(jeu25, retrait_sans_dossier, 'proprietaire', verif_retrait);
  perform pg_temp.verdict('BS-C8. 2025 validé, l''autre ordre de la cascade (le dossier parti, le bien avant sa sortie) : le bien part, sa sortie avec lui', issue, issue = 'OK 0 0');
  issue := pg_temp.joue(jeu26, retrait_sans_dossier, 'proprietaire', verif_retrait);
  perform pg_temp.verdict('BS-C9. de même, aucun exercice validé', issue, issue = 'OK 0 0');

  -- ══ Les mutations ══
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_bien_sorti_valide()'::regprocedure), 'and s.date_sortie <= v_frontiere', ''),
    jeu || replace(sortie, '{DATE}', '2026-03-01') || valide_2025, libelle, 'chef');
  insert into bs_mutation (mutation, observe, mord) values ('M1 — (a) sans la frontière : un bien sorti en 2026 se fige avec 2025 (BS-C5)', issue, issue not like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_bien_sorti_valide()'::regprocedure),
      'if not exists (select 1 from public.dossiers where id = old.dossier_id) then', 'if false then'),
    jeu25, retrait_sans_dossier, 'proprietaire');
  insert into bs_mutation (mutation, observe, mord) values ('M2 — (a) sans le passage de la cascade : le bien qui part avant sa sortie se refuse (BS-C8)', issue, issue not like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_bien_sorti()'::regprocedure),
      'if not exists (select 1 from public.dossiers where id = old.dossier_id) then', 'if false then'),
    jeu26, retrait_sans_dossier, 'proprietaire');
  insert into bs_mutation (mutation, observe, mord) values ('M3 — (b) sans le passage de la cascade : de même, aucun exercice validé (BS-C9)', issue, issue not like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_bien_sorti()'::regprocedure),
      'if (new.valeur, new.date_acquisition', 'if true or (new.valeur, new.date_acquisition'),
    jeu26, format(maj, 'valeur = 3000, duree_annees = 5'), 'chef');
  insert into bs_mutation (mutation, observe, mord) values ('M4 — (b) refuse sans comparer : une valeur réécrite à l''identique se refuse (BS-B8)', issue, issue not like 'OK%');
  issue := pg_temp.mute('drop trigger immobilisations_tient_sa_sortie on public.immobilisations; '
      || 'create trigger immobilisations_tient_sa_sortie before update of valeur, date_acquisition, date_mise_en_service, duree_annees, nature_id, cumul_repris, cumul_repris_au on public.immobilisations for each row execute function public.garder_bien_sorti()',
    jeu26, format('delete from immobilisations where id = %L', b), 'chef');
  insert into bs_mutation (mutation, observe, mord) values ('M5 — (b) sans la suppression : le bien sorti se retire, sa sortie avec lui (BS-B9)', issue, issue like 'OK%');
  issue := pg_temp.mute('drop trigger immobilisations_tient_sa_sortie on public.immobilisations; '
      || 'create trigger immobilisations_tient_sa_sortie before update of valeur, date_acquisition, date_mise_en_service, duree_annees, cumul_repris, cumul_repris_au or delete on public.immobilisations for each row execute function public.garder_bien_sorti()',
    jeu26, format(maj, format('nature_id = %L', n2)), 'chef');
  insert into bs_mutation (mutation, observe, mord) values ('M6 — (b) sans la nature dans ses colonnes : la nature change (BS-B5)', issue, issue like 'OK%');
  issue := pg_temp.mute('drop trigger immobilisations_sortie_figee_par_la_validation on public.immobilisations', jeu25, libelle, 'chef');
  insert into bs_mutation (mutation, observe, mord) values ('M7 — sans (a) : le libellé d''un bien sorti dans 2025 validé change (BS-C1)', issue, issue like 'OK%');
  issue := pg_temp.mute(replace(pg_get_functiondef('public.garder_bien_sorti_valide()'::regprocedure),
      'if to_jsonb(new) is distinct from to_jsonb(old) then', 'if new.valeur is distinct from old.valeur then'),
    jeu25, libelle, 'chef');
  insert into bs_mutation (mutation, observe, mord) values ('M8 — (a) ne fige que la valeur : le libellé change (BS-C1)', issue, issue like 'OK%');
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from bs_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from bs_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from bs_verdict) || ' en faute / ' || (select count(*) from bs_verdict) || ' ; '
  || (select count(*) filter (where mord) from bs_mutation) || ' mutations sur ' || (select count(*) from bs_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
