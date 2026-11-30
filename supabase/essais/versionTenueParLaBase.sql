-- LA VERSION TENUE PAR LA BASE (VERS-Q1 ; la migration `version_tenue_par_la_base`, en production depuis le 30/11/2026, 271,
-- supabase/schema/20261130082310_…). Le récit : HISTORIQUE.md, « 29/11/2026 — VERS-Q1, SAUVQ1-Q1, RGPD5 ET PIECE-Q1 ».
-- SUR UNE RÉPLIQUE SEULEMENT : il insère un dossier, une pièce, un emprunt, un véhicule et leurs informations, puis une ligne
-- validée du brouillon, ses déclencheurs écartés le temps de l'insérer, pour figer la pièce. À rejouer, par psql (`-f`, pas
-- `-1` : le fichier ouvre et ANNULE sa propre transaction), après toute migration qui touche `tenir_la_version`, les gardes des
-- cinq tables ou l'ordre de leurs déclencheurs.
--
-- Ce qui se prouve ici : sur chacune des cinq tables, une mise à jour change `updated_at` ; ce que l'auteur y écrit est
-- remplacé ; deux mises à jour d'une même transaction rendent deux versions croissantes ; une mise à jour qui retient la version
-- lue (le filtre de l'écran) n'écrit qu'une fois ; une pièce figée par une écriture validée reçoit encore ce que sa garde ouvre
-- (le sous-dossier, la confiance), sa version tenue, et refuse le reste comme hier. Deux mutations mordent : le déclencheur de
-- `pieces` écarté, la version ne bouge plus ; `garder_piece_validee` sans `updated_at` à part, la pièce figée ne se range plus.
begin;
create temp table essai_vt (rang int, controle text, attendu text, observe text, ok boolean) on commit drop;

create function pg_temp.noter(p_rang int, p_controle text, p_attendu text, p_observe text) returns void
language sql as $f$ insert into essai_vt values (p_rang, p_controle, p_attendu, p_observe, p_observe like p_attendu || '%') $f$;

do $essai$
declare
  cabinet constant uuid := 'cab10000-0000-4000-8000-000000000001';
  d constant uuid := 'c0de1129-0000-4000-8000-0000000000d1';
  p constant uuid := 'c0de1129-0000-4000-8000-0000000000a1';
  e constant uuid := 'c0de1129-0000-4000-8000-0000000000b1';
  v constant uuid := 'c0de1129-0000-4000-8000-0000000000c1';
  hier constant timestamptz := '2026-01-01 00:00:00+00';
  avant timestamptz;
  apres timestamptz;
  t1 timestamptz;
  t2 timestamptz;
  n integer;
  r text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai insère un dossier, une pièce, un emprunt, un véhicule et une ligne validée ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
  if to_regprocedure('public.tenir_la_version()') is null then
    insert into essai_vt values (0, 'VT. EN ATTENTE de la migration version_tenue_par_la_base', 'la migration', 'absente', true);
    return;
  end if;

  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values (d, 'ESSAI VT', cabinet, 'tresorerie', '455000');
  insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, montant_ttc, date_piece)
    values (p, d, d || '/essai-vt.pdf', 'essai-vt.pdf', 'achat', 'validee', 120, '2025-03-01');
  insert into emprunts (id, dossier_id, nom, capital_initial, taux_annuel, date_debut, duree_mois) values (e, d, 'ESSAI VT', 1000, 1, '2025-01-01', 12);
  insert into vehicules (id, dossier_id, annee) values (v, d, 2026);
  insert into informations_dossier (dossier_id) values (d);
  update dossiers set updated_at = hier where id = d;
  -- Les versions d'hier, posées sans le déclencheur (une mise à jour le jouerait).
  alter table pieces disable trigger _version_tenue_par_la_base;
  alter table emprunts disable trigger _version_tenue_par_la_base;
  alter table vehicules disable trigger _version_tenue_par_la_base;
  alter table informations_dossier disable trigger _version_tenue_par_la_base;
  alter table dossiers disable trigger _version_tenue_par_la_base;
  update pieces set updated_at = hier where id = p;
  update emprunts set updated_at = hier where id = e;
  update vehicules set updated_at = hier where id = v;
  update informations_dossier set updated_at = hier where dossier_id = d;
  update dossiers set updated_at = hier where id = d;
  alter table pieces enable trigger _version_tenue_par_la_base;
  alter table emprunts enable trigger _version_tenue_par_la_base;
  alter table vehicules enable trigger _version_tenue_par_la_base;
  alter table informations_dossier enable trigger _version_tenue_par_la_base;
  alter table dossiers enable trigger _version_tenue_par_la_base;

  -- 1 à 5. Chaque table : une mise à jour change sa version.
  update pieces set tiers = 'ESSAI VT FOURNISSEUR' where id = p;
  perform pg_temp.noter(1, 'pieces : une mise à jour change updated_at', 'changée', case when (select updated_at from pieces where id = p) > hier then 'changée' else 'inchangée' end);
  update emprunts set nom = 'ESSAI VT BIS' where id = e;
  perform pg_temp.noter(2, 'emprunts : une mise à jour change updated_at', 'changée', case when (select updated_at from emprunts where id = e) > hier then 'changée' else 'inchangée' end);
  update vehicules set km_professionnel = 10 where id = v;
  perform pg_temp.noter(3, 'vehicules : une mise à jour change updated_at', 'changée', case when (select updated_at from vehicules where id = v) > hier then 'changée' else 'inchangée' end);
  update informations_dossier set tickets_restaurant = not tickets_restaurant where dossier_id = d;
  perform pg_temp.noter(4, 'informations_dossier : une mise à jour change updated_at', 'changée', case when (select updated_at from informations_dossier where dossier_id = d) > hier then 'changée' else 'inchangée' end);
  update dossiers set nom = 'ESSAI VT BIS' where id = d;
  perform pg_temp.noter(5, 'dossiers : une mise à jour change updated_at', 'changée', case when (select updated_at from dossiers where id = d) > hier then 'changée' else 'inchangée' end);

  -- 6. Ce que l'auteur écrit dans updated_at est remplacé.
  select updated_at into avant from dossiers where id = d;
  update dossiers set updated_at = '2000-01-01 00:00:00+00' where id = d;
  select updated_at into apres from dossiers where id = d;
  perform pg_temp.noter(6, 'une version écrite par l''auteur est remplacée, croissante', 'remplacée', case when apres > avant then 'remplacée' else 'gardée : ' || apres::text end);

  -- 7. Deux mises à jour d'une même transaction : deux versions croissantes.
  update emprunts set duree_mois = 13 where id = e;
  select updated_at into t1 from emprunts where id = e;
  update emprunts set duree_mois = 14 where id = e;
  select updated_at into t2 from emprunts where id = e;
  perform pg_temp.noter(7, 'deux mises à jour d''une transaction : deux versions croissantes', 'croissantes', case when t2 > t1 then 'croissantes' else 'égales' end);

  -- 8. La version lue retenue : la première écriture passe, la seconde, sur la même version lue, n'écrit rien.
  select updated_at into avant from pieces where id = p;
  update pieces set tiers = 'ESSAI VT PREMIER' where id = p and updated_at = avant;
  get diagnostics n = row_count;
  r := n::text;
  update pieces set tiers = 'ESSAI VT SECOND' where id = p and updated_at = avant;
  get diagnostics n = row_count;
  r := r || ' puis ' || n || ', ' || (select tiers from pieces where id = p);
  perform pg_temp.noter(8, 'la version lue retenue : la seconde écriture n''écrit rien', '1 puis 0, ESSAI VT PREMIER', r);

  -- 9 à 11. La pièce figée par une écriture validée (ses déclencheurs écartés le temps de l'insérer).
  alter table ecritures_brouillon disable trigger user;
  insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, piece_id, valide_le, journal_code,
      numero_ecriture, piece_ref, piece_date, compte_lib)
    values (d, '2025-03-01', '606000', 'ESSAI VT', 120, 'debit', 'validee', p, now(), 'AC', 1, 'ESSAI-VT', '2025-03-01', 'Achats');
  alter table ecritures_brouillon enable trigger user;
  select updated_at into avant from pieces where id = p;
  begin
    update pieces set confiance = 'haute' where id = p;
    r := 'OK';
  exception when others then
    r := sqlstate || ':' || sqlerrm;
  end;
  perform pg_temp.noter(9, 'pièce figée : la confiance, que sa garde ouvre, se change', 'OK', r);
  perform pg_temp.noter(10, 'pièce figée : sa version tenue', 'changée', case when (select updated_at from pieces where id = p) > avant then 'changée' else 'inchangée' end);
  begin
    update pieces set montant_ttc = 121 where id = p;
    r := 'OK';
  exception when others then
    r := sqlstate || ':' || sqlerrm;
  end;
  perform pg_temp.noter(11, 'pièce figée : son montant ne change plus, comme hier', '23514', r);

  -- 12. Mutation : le déclencheur de pieces écarté, la version ne bouge plus.
  begin
    alter table pieces disable trigger _version_tenue_par_la_base;
    select updated_at into avant from pieces where id = p;
    update pieces set confiance = 'moyenne' where id = p;
    select updated_at into apres from pieces where id = p;
    raise exception using errcode = 'P0042', message = case when apres > avant then 'changée' else 'inchangée' end;
  exception when sqlstate 'P0042' then
    perform pg_temp.noter(12, 'mutation : sans le déclencheur, la version ne bouge plus (la mutation mord)', 'inchangée', sqlerrm);
  end;

  -- 13. Mutation : garder_piece_validee sans updated_at à part, la pièce figée refuse même la confiance.
  begin
    execute replace(pg_get_functiondef('public.garder_piece_validee()'::regprocedure), ', ''updated_at''', '');
    begin
      update pieces set confiance = 'basse' where id = p;
      r := 'OK';
    exception when others then
      r := sqlstate;
    end;
    raise exception using errcode = 'P0042', message = r;
  exception when sqlstate 'P0042' then
    perform pg_temp.noter(13, 'mutation : la garde qui ne met plus updated_at à part refuse la pièce figée (la mutation mord)', '23514', sqlerrm);
  end;
end
$essai$;

select rang, ok, controle, attendu, observe from essai_vt order by rang;
select count(*) filter (where not ok) as en_faute, count(*) as verdicts from essai_vt;
rollback;
