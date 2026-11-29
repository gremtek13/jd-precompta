-- LA DATE DE CHAQUE SAUVEGARDE TÉLÉCHARGÉE (SAUVQ1-Q1 ; la migration `sauvegardes_telechargees`,
-- supabase/schema/20261129140356_…, en production depuis le 29/11/2026, 269). Le récit : HISTORIQUE.md, « 29/11/2026 — VERS-Q1, SAUVQ1-Q1, RGPD5 ET PIECE-Q1 ».
-- SUR UNE RÉPLIQUE SEULEMENT : il insère un dossier et affecte le membre d'essai de la réplique à lui. À rejouer, par psql (`-f`,
-- pas `-1` : le fichier ouvre et ANNULE sa propre transaction), après toute migration qui touche `sauvegardes_telechargees`,
-- `attester_sauvegarde_telechargee` ou `admin_du_dossier`.
--
-- Ce qui se prouve ici, par impersonation : le cabinet du dossier (le super-administrateur, le membre affecté) atteste une
-- sauvegarde, l'auteur et l'instant posés par la base ; un membre non affecté, le client d'essai, l'anonyme ne l'attestent pas ;
-- un nombre de lignes hors de ses bornes se refuse ; aucune session n'insère, ne réécrit ni ne retire une ligne en direct ; le
-- cabinet la lit, le client et l'anonyme jamais. Une mutation mord : la policy de lecture élargie, le client lit la trace.
begin;
create temp table essai_st (rang int, controle text, attendu text, observe text, ok boolean) on commit drop;
grant all on essai_st to public;

create function pg_temp.essayer(qui text, requete text) returns text language plpgsql as $f$
declare
  v text;
begin
  begin
    if qui = 'anon' then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      execute 'set local role anon';
    elsif qui is not null then
      perform set_config('request.jwt.claims', json_build_object('sub', qui, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
    end if;
    execute requete into v;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return 'OK:' || coalesce(v, '∅');
  exception when others then
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return sqlstate || ':' || sqlerrm;
  end;
end
$f$;

create function pg_temp.noter(p_rang int, p_controle text, p_attendu text, p_observe text) returns void
language sql as $f$ insert into essai_st values (p_rang, p_controle, p_attendu, p_observe, p_observe like p_attendu || '%') $f$;

do $essai$
declare
  cabinet constant uuid := 'cab10000-0000-4000-8000-000000000001';
  d constant uuid := 'c0de1129-0000-4000-8000-0000000000d2';
  super constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  membre constant text := '3e3b0000-0000-4000-8000-000000000001';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  dossier_du_client constant uuid := 'ac538d93-7da3-4403-bca6-2d7836810a6f';
  r text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai insère un dossier et affecte le membre d''essai ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
  if to_regclass('public.sauvegardes_telechargees') is null then
    insert into essai_st values (0, 'ST. EN ATTENTE de la migration sauvegardes_telechargees', 'la migration', 'absente', true);
    return;
  end if;
  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values (d, 'ESSAI ST', cabinet, 'tresorerie', '455000');

  perform pg_temp.noter(1, 'le super-administrateur atteste une sauvegarde du dossier',
    'OK:1', pg_temp.essayer(super, format('select count(*)::text from public.attester_sauvegarde_telechargee(%L, 1234)', d)));
  perform pg_temp.noter(2, 'l''auteur et l''instant posés par la base', 'posés',
    (select case when s.faite_par::text = super and s.faite_le = now() and s.nb_lignes = 1234 then 'posés' else 'faux' end
       from sauvegardes_telechargees s where s.dossier_id = d));
  perform pg_temp.noter(3, 'un membre non affecté n''atteste pas', '42501',
    pg_temp.essayer(membre, format('select count(*)::text from public.attester_sauvegarde_telechargee(%L, 1)', d)));
  insert into dossier_assignations (dossier_id, user_id) values (d, membre::uuid);
  perform pg_temp.noter(4, 'le membre affecté atteste', 'OK:1',
    pg_temp.essayer(membre, format('select count(*)::text from public.attester_sauvegarde_telechargee(%L, 0)', d)));
  perform pg_temp.noter(5, 'le client d''essai n''atteste pas, même sur son dossier', '42501',
    pg_temp.essayer(client, format('select count(*)::text from public.attester_sauvegarde_telechargee(%L, 1)', dossier_du_client)));
  perform pg_temp.noter(6, 'l''anonyme n''atteste pas', '42501',
    pg_temp.essayer('anon', format('select count(*)::text from public.attester_sauvegarde_telechargee(%L, 1)', d)));
  perform pg_temp.noter(7, 'un nombre de lignes négatif se refuse', '22023',
    pg_temp.essayer(super, format('select count(*)::text from public.attester_sauvegarde_telechargee(%L, -1)', d)));
  perform pg_temp.noter(8, 'aucune insertion directe, même du super-administrateur', '42501',
    pg_temp.essayer(super, format('insert into public.sauvegardes_telechargees (dossier_id, faite_par, nb_lignes) values (%L, %L, 1) returning 1', d, super)));
  perform pg_temp.noter(9, 'aucune réécriture directe : la RLS n''en atteint aucune ligne', 'OK:0',
    pg_temp.essayer(super, format('with t as (update public.sauvegardes_telechargees set nb_lignes = 9 where dossier_id = %L returning 1) select count(*)::text from t', d)));
  perform pg_temp.noter(10, 'aucun retrait direct : la RLS n''en atteint aucune ligne', 'OK:0',
    pg_temp.essayer(super, format('with t as (delete from public.sauvegardes_telechargees where dossier_id = %L returning 1) select count(*)::text from t', d)));
  perform pg_temp.noter(11, 'le membre affecté lit les deux attestations', 'OK:2',
    pg_temp.essayer(membre, format('select count(*)::text from public.sauvegardes_telechargees where dossier_id = %L', d)));
  -- Une attestation sur le dossier du client, que le client ne doit pas lire.
  perform pg_temp.noter(12, 'le super-administrateur atteste sur le dossier du client', 'OK:1',
    pg_temp.essayer(super, format('select count(*)::text from public.attester_sauvegarde_telechargee(%L, 5)', dossier_du_client)));
  perform pg_temp.noter(13, 'le client ne lit aucune attestation, pas même de son dossier', 'OK:0',
    pg_temp.essayer(client, 'select count(*)::text from public.sauvegardes_telechargees'));
  perform pg_temp.noter(14, 'l''anonyme ne lit aucune ligne', 'OK:0',
    pg_temp.essayer('anon', 'select count(*)::text from public.sauvegardes_telechargees'));

  -- 15. Mutation : la policy de lecture élargie, le client lit la trace.
  begin
    alter policy sauvegardes_telechargees_lecture on public.sauvegardes_telechargees using (true);
    r := pg_temp.essayer(client, 'select count(*)::text from public.sauvegardes_telechargees');
    raise exception using errcode = 'P0042', message = r;
  exception when sqlstate 'P0042' then
    perform pg_temp.noter(15, 'mutation : la lecture élargie, le client lit la trace (la mutation mord)', 'OK:3', sqlerrm);
  end;
end
$essai$;

select rang, ok, controle, attendu, observe from essai_st order by rang;
select count(*) filter (where not ok) as en_faute, count(*) as verdicts from essai_st;
rollback;
