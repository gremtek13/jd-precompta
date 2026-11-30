-- LA VERSION TENUE DES REPÈRES DE L'ESTIMATION ET DU PRÉVISIONNEL BANCAIRE (RETVERS-Q1 ; la migration préparée
-- `version_tenue_des_reperes_et_du_previsionnel`, supabase/preparees/20261130150000_…). Le récit : HISTORIQUE.md, « 30/11/2026 —
-- RETVERS-Q1 : LA VERSION TENUE DES REPÈRES ET DU PRÉVISIONNEL ». SUR UNE RÉPLIQUE SEULEMENT : il insère un dossier, ses repères,
-- un poste et un prévisionnel, et un repère dans le dossier du client d'essai, puis plante une garde le temps d'une mutation. À
-- rejouer, par psql (`-f`, pas `-1` : le fichier ouvre et ANNULE sa propre transaction), après toute migration qui touche
-- `tenir_la_version`, ces trois tables ou l'ordre de leurs déclencheurs. Sans la migration, sa seule ligne 0 dit « EN ATTENTE ».
--
-- Ce qui se prouve ici : sur chacune des trois tables, une mise à jour change `updated_at` ; ce que l'auteur y écrit (le
-- navigateur, dans le prévisionnel d'hier) est remplacé ; l'upsert d'hier (`on conflict do update`) écrit comme avant et sa
-- version bouge ; deux mises à jour d'une même transaction rendent deux versions croissantes ; une mise à jour qui retient la
-- version lue (le filtre de l'écran, le drapeau levé) n'écrit qu'une fois, sur chacune des trois tables ; une insertion sans
-- version reçoit l'instant, une insertion qui porte la sienne (la restauration) la garde ; au catalogue, un seul déclencheur
-- hors de la porte sur chaque table ; le client du dossier lit la colonne (par impersonation : la policy des membres). Deux
-- mutations mordent : le déclencheur des repères écarté, la version ne bouge plus ; une garde plantée qui compare la ligne
-- entière sans mettre `updated_at` à part refuse une mise à jour qui ne change rien d'autre — la raison de la garde de tête.
begin;
create temp table essai_vr (rang int, controle text, attendu text, observe text, ok boolean) on commit drop;

create function pg_temp.noter(p_rang int, p_controle text, p_attendu text, p_observe text) returns void
language sql as $f$ insert into essai_vr values (p_rang, p_controle, p_attendu, p_observe, p_observe like p_attendu || '%') $f$;

do $essai$
declare
  cabinet constant uuid := 'cab10000-0000-4000-8000-000000000001';
  d constant uuid := 'c0de1130-0000-4000-8000-0000000000d1';
  ra constant uuid := 'c0de1130-0000-4000-8000-0000000000a1';
  rp constant uuid := 'c0de1130-0000-4000-8000-0000000000b1';
  client constant uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  dossier_client constant uuid := 'ac538d93-7da3-4403-bca6-2d7836810a6f';
  hier constant timestamptz := '2026-01-01 00:00:00+00';
  restauree constant timestamptz := '2025-06-30 12:00:00+00';
  avant timestamptz;
  apres timestamptz;
  t1 timestamptz;
  t2 timestamptz;
  n integer;
  r text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai insère un dossier, ses repères et un prévisionnel, et plante une garde ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
  if not exists (select 1 from pg_trigger t where t.tgname = '_version_tenue_par_la_base'
                  and t.tgrelid = 'public.references_annuelles'::regclass) then
    insert into essai_vr values (0, 'VR. EN ATTENTE de la migration version_tenue_des_reperes_et_du_previsionnel', 'la migration', 'absente', true);
    return;
  end if;

  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values (d, 'ESSAI VR', cabinet, 'tresorerie', '455000');
  insert into references_annuelles (id, dossier_id, annee, chiffre_affaires, total_cotisations_sociales, source)
    values (ra, d, 2024, 50000, 9000, 'calculee');
  insert into references_postes_annuels (id, dossier_id, annee, poste, montant) values (rp, d, 2024, 'Loyer', 6000);
  insert into previsionnels_bancaires (dossier_id, annee_reference, ca_reference, charges_reference) values (d, 2025, 60000, 25000);
  -- Les versions d'hier, posées sans le déclencheur (une mise à jour le jouerait).
  alter table references_annuelles disable trigger _version_tenue_par_la_base;
  alter table references_postes_annuels disable trigger _version_tenue_par_la_base;
  alter table previsionnels_bancaires disable trigger _version_tenue_par_la_base;
  update references_annuelles set updated_at = hier where id = ra;
  update references_postes_annuels set updated_at = hier where id = rp;
  update previsionnels_bancaires set updated_at = hier where dossier_id = d;
  alter table references_annuelles enable trigger _version_tenue_par_la_base;
  alter table references_postes_annuels enable trigger _version_tenue_par_la_base;
  alter table previsionnels_bancaires enable trigger _version_tenue_par_la_base;

  -- 1 à 3. Chaque table : une mise à jour change sa version.
  update references_annuelles set resultat_net = 30000 where id = ra;
  perform pg_temp.noter(1, 'references_annuelles : une mise à jour change updated_at', 'changée', case when (select updated_at from references_annuelles where id = ra) > hier then 'changée' else 'inchangée' end);
  update references_postes_annuels set montant = 6100 where id = rp;
  perform pg_temp.noter(2, 'references_postes_annuels : une mise à jour change updated_at', 'changée', case when (select updated_at from references_postes_annuels where id = rp) > hier then 'changée' else 'inchangée' end);
  update previsionnels_bancaires set taux_croissance_ca = 3 where dossier_id = d;
  perform pg_temp.noter(3, 'previsionnels_bancaires : une mise à jour change updated_at', 'changée', case when (select updated_at from previsionnels_bancaires where dossier_id = d) > hier then 'changée' else 'inchangée' end);

  -- 4. Ce que l'auteur écrit dans updated_at (le navigateur, dans le prévisionnel d'hier) est remplacé.
  select updated_at into avant from previsionnels_bancaires where dossier_id = d;
  update previsionnels_bancaires set updated_at = '2000-01-01 00:00:00+00', note_hypotheses = 'ESSAI VR' where dossier_id = d;
  select updated_at into apres from previsionnels_bancaires where dossier_id = d;
  perform pg_temp.noter(4, 'une version écrite par l''auteur est remplacée, croissante', 'remplacée', case when apres > avant then 'remplacée' else 'gardée : ' || apres::text end);

  -- 5. L'upsert d'hier : sa mise à jour passe par le déclencheur, écrit comme avant, et la version bouge.
  select updated_at into avant from references_annuelles where id = ra;
  insert into references_annuelles (dossier_id, annee, chiffre_affaires, total_cotisations_sociales, source)
    values (d, 2024, 51000, 9100, 'saisie_manuelle')
    on conflict (dossier_id, annee) do update set chiffre_affaires = excluded.chiffre_affaires,
      total_cotisations_sociales = excluded.total_cotisations_sociales, source = excluded.source;
  select updated_at into apres from references_annuelles where id = ra;
  perform pg_temp.noter(5, 'l''upsert d''hier écrit comme avant, et sa version bouge', '51000.00 saisie_manuelle, changée',
    (select to_char(chiffre_affaires, 'FM999999990.00') || ' ' || source from references_annuelles where id = ra)
      || ', ' || case when apres > avant then 'changée' else 'inchangée' end);

  -- 6. Deux mises à jour d'une même transaction : deux versions croissantes.
  update references_postes_annuels set montant = 6200 where id = rp;
  select updated_at into t1 from references_postes_annuels where id = rp;
  update references_postes_annuels set montant = 6300 where id = rp;
  select updated_at into t2 from references_postes_annuels where id = rp;
  perform pg_temp.noter(6, 'deux mises à jour d''une transaction : deux versions croissantes', 'croissantes', case when t2 > t1 then 'croissantes' else 'égales' end);

  -- 7 à 9. La version lue retenue : la première écriture passe, la seconde, sur la même version lue, n'écrit rien.
  select updated_at into avant from references_annuelles where id = ra;
  update references_annuelles set chiffre_affaires = 52000 where id = ra and dossier_id = d and updated_at = avant;
  get diagnostics n = row_count;
  r := n::text;
  update references_annuelles set chiffre_affaires = 53000 where id = ra and dossier_id = d and updated_at = avant;
  get diagnostics n = row_count;
  r := r || ' puis ' || n || ', ' || (select to_char(chiffre_affaires, 'FM999999990.00') from references_annuelles where id = ra);
  perform pg_temp.noter(7, 'references_annuelles : la version lue retenue, la seconde écriture n''écrit rien', '1 puis 0, 52000.00', r);
  select updated_at into avant from references_postes_annuels where id = rp;
  update references_postes_annuels set montant = 6400 where id = rp and dossier_id = d and updated_at = avant;
  get diagnostics n = row_count;
  r := n::text;
  update references_postes_annuels set montant = 6500 where id = rp and dossier_id = d and updated_at = avant;
  get diagnostics n = row_count;
  r := r || ' puis ' || n || ', ' || (select to_char(montant, 'FM999999990.00') from references_postes_annuels where id = rp);
  perform pg_temp.noter(8, 'references_postes_annuels : la version lue retenue, la seconde écriture n''écrit rien', '1 puis 0, 6400.00', r);
  select updated_at into avant from previsionnels_bancaires where dossier_id = d;
  update previsionnels_bancaires set taux_croissance_charges = 2 where dossier_id = d and updated_at = avant;
  get diagnostics n = row_count;
  r := n::text;
  update previsionnels_bancaires set taux_croissance_charges = 5 where dossier_id = d and updated_at = avant;
  get diagnostics n = row_count;
  r := r || ' puis ' || n || ', ' || (select to_char(taux_croissance_charges, 'FM990.00') from previsionnels_bancaires where dossier_id = d);
  perform pg_temp.noter(9, 'previsionnels_bancaires : la version lue retenue, la seconde écriture n''écrit rien', '1 puis 0, 2.00', r);

  -- 10. Une insertion sans version reçoit l'instant ; une insertion qui porte la sienne (la restauration) la garde.
  insert into references_annuelles (dossier_id, annee, chiffre_affaires, source) values (d, 2023, 40000, 'saisie_manuelle');
  insert into references_postes_annuels (dossier_id, annee, poste, montant, updated_at) values (d, 2023, 'Assurance', 800, restauree);
  perform pg_temp.noter(10, 'une insertion sans version reçoit l''instant, une restauration garde la sienne', 'l''instant, la sienne',
    case when (select updated_at from references_annuelles where dossier_id = d and annee = 2023) >= now() then 'l''instant' else 'autre' end
    || ', ' || case when (select updated_at from references_postes_annuels where dossier_id = d and annee = 2023) = restauree then 'la sienne' else 'remplacée' end);

  -- 11. Au catalogue : sur chacune des trois tables, le seul déclencheur hors de la porte, avant la mise à jour, ligne à ligne.
  select count(*) into n from pg_trigger t
   where not t.tgisinternal and t.tgname = '_version_tenue_par_la_base' and t.tgtype = 19
     and t.tgfoid = 'public.tenir_la_version()'::regprocedure
     and t.tgrelid in ('public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass,
                       'public.previsionnels_bancaires'::regclass);
  r := n::text || ' déclencheurs, ' || (select count(*) from pg_trigger t
         where not t.tgisinternal and t.tgname not in ('_version_tenue_par_la_base', '_acces_avant_les_gardes')
           and t.tgrelid in ('public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass,
                             'public.previsionnels_bancaires'::regclass)) || ' autre';
  perform pg_temp.noter(11, 'au catalogue : la version tenue sur les trois tables, et rien d''autre que la porte', '3 déclencheurs, 0 autre', r);

  -- 12. Le client du dossier lit la colonne (la policy « membres peuvent lire leurs references annuelles ») : impersonation.
  insert into references_annuelles (dossier_id, annee, chiffre_affaires, source) values (dossier_client, 2024, 1000, 'saisie_manuelle');
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', client, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) filter (where x.updated_at is not null) || ' sur ' || count(*) into r
      from references_annuelles x where x.dossier_id = dossier_client and x.annee = 2024;
    -- L'impersonation tient : le repère du dossier d'essai, qui n'est pas le sien, ne se lit pas.
    r := r || ', ' || (select count(*) from references_annuelles x where x.dossier_id = d) || ' hors de ses dossiers';
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
  exception when others then
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    r := sqlstate || ':' || sqlerrm;
  end;
  perform pg_temp.noter(12, 'le client du dossier lit la colonne neuve d''un repère (à présenter au cabinet)', '1 sur 1, 0 hors de ses dossiers', r);

  -- 13. Mutation : le déclencheur des repères écarté, la version ne bouge plus.
  begin
    alter table references_annuelles disable trigger _version_tenue_par_la_base;
    select updated_at into avant from references_annuelles where id = ra;
    update references_annuelles set chiffre_affaires = 54000 where id = ra;
    select updated_at into apres from references_annuelles where id = ra;
    raise exception using errcode = 'P0042', message = case when apres > avant then 'changée' else 'inchangée' end;
  exception when sqlstate 'P0042' then
    perform pg_temp.noter(13, 'mutation : sans le déclencheur, la version ne bouge plus (la mutation mord)', 'inchangée', sqlerrm);
  end;

  -- 14. Mutation : une garde plantée, rangée après la version, qui compare la ligne entière sans mettre updated_at à part (la
  -- forme d'une garde de gel) refuse une mise à jour qui ne change aucune autre colonne — ce que la garde de tête écarte.
  begin
    execute $planter$
      create function public.garde_plantee_essai_vr() returns trigger language plpgsql as $g$
      begin
        if to_jsonb(new) is distinct from to_jsonb(old) then
          raise exception 'garde plantée : la ligne a changé' using errcode = '23514';
        end if;
        return new;
      end
      $g$
    $planter$;
    execute 'create trigger zz_garde_plantee_essai_vr before update on public.references_postes_annuels for each row execute function public.garde_plantee_essai_vr()';
    begin
      update references_postes_annuels set montant = montant where id = rp;
      r := 'OK';
    exception when others then
      r := sqlstate;
    end;
    raise exception using errcode = 'P0042', message = r;
  exception when sqlstate 'P0042' then
    perform pg_temp.noter(14, 'mutation : une garde qui compare la ligne entière refuse une mise à jour sans changement (la mutation mord)', '23514', sqlerrm);
  end;
end
$essai$;

select rang, ok, controle, attendu, observe from essai_vr order by rang;
select count(*) filter (where not ok) as en_faute, count(*) as verdicts from essai_vr;
rollback;
