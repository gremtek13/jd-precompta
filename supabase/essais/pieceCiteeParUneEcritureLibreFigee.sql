-- LA PIÈCE QU'UNE ÉCRITURE LIBRE FIGÉE CITE GARDE SON FICHIER ET SON IDENTITÉ (fiche P3-INTEG, option A1 ; la migration n° 63
-- `piece_citee_par_une_ecriture_libre_figee`, préparée le 19/12/2026, en production depuis le 25/12/2026, collée par le cabinet,
-- 335 : supabase/schema/20261220140000_piece_citee_par_une_ecriture_libre_figee.sql) — SUR UNE RÉPLIQUE
-- SEULEMENT : il retire des lignes de `storage.objects` comme l'API du stockage, supprime un dossier sous
-- `session_replication_role`, suspend et renomme des déclencheurs, mute la garde et la tenue de la date de dépôt, qu'on ne
-- joue pas sur la base du cabinet. Joué ENTIER, en une transaction qui s'annule (`begin` … `rollback`), par psql, sans `-1`,
-- sous le super-utilisateur de la réplique :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/pieceCiteeParUneEcritureLibreFigee.sql
-- Sans la migration (la garde absente du catalogue), sa ligne 0 rejoue le défaut du 19/12/2026 — le chemin de la pièce qu'une
-- écriture libre figée cite change, puis l'original se retire du stockage (la 254 contournée en deux temps) — et dit EN ATTENTE.
--
-- CE QUI SE PROUVE, par impersonation, dans deux dossiers jetables du cabinet du dossier `test` : DA, 2024 validé ; DB, sans
-- exercice validé. Les écritures libres par leur fonction (`enregistrer_ecriture_libre`), avant la validation de 2024 :
--   PF (DA) citée par EL2024-0001, figée ;          PM (DA) par EL2024-0002 et EL2024-0003, figées, et EL2025-0001, ouverte ;
--   PX (DA) par EL2024-0004, figée, et EL2025-0003 ;  PO (DA) par EL2025-0002, ouverte ;  PL (DA), que rien ne cite ;
--   PB (DB) par EL2025-0001 de DB, ouverte, puis figée par une ligne du brouillon validée (le second bras de la règle).
--   PF-0. le jeu ; PF-1. le catalogue (security definer, son chemin, son empreinte, aucun rôle de l'API ; le déclencheur, son rang) ;
--   PF-2, PF-3. le chef (super-administrateur, sous la RLS), puis un membre assigné : chacune des sept colonnes de PF refusée en
--          23514 sous les mots de l'écran (le fichier pour le chemin, l'empreinte et la version lisible ; le reste de l'identité
--          pour le nom, la date de dépôt et le déposant) ; le dossier, sous les mots de la 260, qui tire avant ; la suppression.
--          La garde seule : la tenue de la date de dépôt (la préparée n° 64), quand elle est en base, tire avant elle et lui
--          cacherait la date changée ; elle se suspend le temps des deux balayages et de M-8 (PF-12 juge les deux ensemble) ;
--   PF-3b. le dossier jugé par la garde seule, la 260 suspendue ;
--   PF-4. les mots au pluriel, dans l'ordre des exercices puis des numéros (PM, PX) ;
--   PF-5. ce qui passe sur PF : le tiers, la date, les montants, la validation « à valider » → « validée », l'enregistrement de la
--         fiche qui réécrit le chemin, le nom et le dossier à l'identique ;
--   PF-6. une pièce qu'une écriture OUVERTE cite (PO) : les six colonnes passent, le dossier reste à la 260, la suppression à la
--         clé (23503) ; PL, que rien ne cite, passe et se supprime ;
--   PF-7. le contournement en deux temps fermé : le chemin refusé, l'original reste figé et ne se retire pas ;
--   PF-8. le client du dossier n'atteint pas la garde (la RLS : zéro ligne) ;
--   PF-9. le second bras de la règle : une ligne du brouillon validée fige l'écriture de DB, sans exercice validé ;
--   PF-10. l'insertion n'est pas jugée (la restauration) ;
--   PF-11. la cascade d'un dossier qu'on supprime passe ; la sortie de la garde, le dossier déjà parti : la clé juge seule (23503) ;
--   PF-12. avec la préparée n° 64 (`date_de_depot_tenue_par_la_base`), quand elle est en base (sinon EN ATTENTE) : sa tenue tire
--          avant la garde, son nom passant devant ; la date de dépôt de PF changée seule, par le chef puis le membre, se garde
--          sans refus ; changée avec le nom, la garde refuse sous les mots de l'identité (la relecture adverse du 20/12/2026).
-- MUTATIONS, chacune doit MORDRE : M-0, la garde suspendue (l'état d'aujourd'hui : le contournement passe) ; M-1, le bras de la
-- date retiré ; M-2, celui de la ligne validée ; M-3, la sortie du dossier parti ; M-4 à M-10, chaque colonne retirée de la
-- comparaison ; M-11, la branche de la suppression ; M-12, celle du fichier ; M-13, l'ordre des références ; avec la n° 64, M-14,
-- la tenue sans sa branche de la mise à jour, et M-15, la tenue renommée pour tirer après la garde. Chacune altère la fonction
-- réelle (sa définition lue au catalogue, un fragment remplacé ; un fragment introuvable arrête l'essai), suspend ou renomme un
-- déclencheur, dans une sous-transaction annulée. Le verrou partagé de la validation ne se juge pas à une session : le texte le
-- garde (src/lib/pieceCiteeParUneEcritureLibreFigee.test.ts).

begin;

create temp table pf_verdict (rang serial, controle text, observe text, ok boolean);
create temp table pf_mutation (rang serial, mutation text, observe text, mord boolean);

-- Tente une requête SOUS une identité, et l'annule : « OK <résultat> » ou « <sqlstate> <message> ».
create function pg_temp.tente(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare
  v_resultat text;
  v_issue text;
begin
  begin
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute p_sql into v_resultat;
    v_issue := 'OK ' || coalesce(v_resultat, '∅');
    raise exception 'ANNULATION_TENTATIVE';
  exception when others then
    if sqlerrm <> 'ANNULATION_TENTATIVE' then
      v_issue := sqlstate || ' ' || sqlerrm;
    end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_issue;
end
$$;

-- La même, qui GARDE ce qu'elle a écrit.
create function pg_temp.fait(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare
  v_resultat text;
  v_issue text;
begin
  begin
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute p_sql into v_resultat;
    v_issue := 'OK ' || coalesce(v_resultat, '∅');
  exception when others then
    v_issue := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_issue;
end
$$;

-- Une mise à jour d'une pièce, en texte pour `tente` : le nombre de lignes écrites.
create function pg_temp.maj(p_piece uuid, p_ensemble text) returns text language sql as $$
  select format('with u as (update pieces set %s where id = %L returning 1) select count(*)::text from u', p_ensemble, p_piece)
$$;

-- La suppression d'une pièce, en texte pour `tente` : le nombre de lignes retirées.
create function pg_temp.retire_piece(p_piece uuid) returns text language sql as $$
  select format('with u as (delete from pieces where id = %L returning 1) select count(*)::text from u', p_piece)
$$;

-- La suppression d'un fichier telle que l'API la fait (le patron de pieceFigeeDansLeStockage.sql), en texte pour `tente`.
create function pg_temp.retrait(p_chemin text) returns text language sql as $$
  select format($q$select set_config('storage.allow_delete_query', 'true', true) is null; with u as (delete from storage.objects where bucket_id = 'pieces' and name = %L returning 1) select count(*)::text from u$q$, p_chemin)
$$;

-- Une mutation : le texte visé remplacé dans le corps de la fonction, qui doit y être UNE fois — sinon l'essai s'arrête.
create function pg_temp.muter(p_fonction regprocedure, p_avant text, p_apres text) returns void language plpgsql as $$
declare
  v_def text := pg_get_functiondef(p_fonction);
begin
  if (length(v_def) - length(replace(v_def, p_avant, ''))) / length(p_avant) <> 1 then
    raise exception 'MUTATION_INTROUVABLE % : %', p_fonction, p_avant;
  end if;
  execute replace(v_def, p_avant, p_apres);
end
$$;

-- L'enregistrement d'une écriture libre qui cite une pièce, en texte pour `fait` : deux lignes, hors de la 2035.
create function pg_temp.saisie(p_dossier uuid, p_date text, p_piece uuid) returns text language sql as $$
  select format('select public.enregistrer_ecriture_libre(%L::uuid, %L::jsonb, %L::jsonb, null)::text', p_dossier,
    jsonb_build_object('id', null, 'date', p_date, 'libelle', 'Reclassement de l''essai', 'motif', 'Motif de l''essai.',
      'avec_extourne', false, 'piece_citee_id', p_piece,
      'lignes', jsonb_build_array(
        jsonb_build_object('compte', '606400', 'sens', 'debit', 'centimes', 12000, 'poste_2035', null, 'compte_lib', null),
        jsonb_build_object('compte', '606300', 'sens', 'credit', 'centimes', 12000, 'poste_2035', null, 'compte_lib', null))),
    jsonb_build_array(jsonb_build_object('date', p_date, 'journal', 'OD', 'libelle', 'Reclassement de l''essai',
      'lignes', jsonb_build_array(jsonb_build_object('compte', '606400', 'sens', 'debit', 'centimes', 12000),
                                  jsonb_build_object('compte', '606300', 'sens', 'credit', 'centimes', 12000)))))
$$;

-- Les écritures d'une colonne tentées une à une sous une identité, la GARDE SEULE : la tenue de la date de dépôt (la préparée
-- n° 64), quand elle est en base, tire avant la garde et remet à toute mise à jour la date d'avant ; elle se suspend le temps
-- du balayage, dans une sous-transaction annulée (PF-2, PF-3).
create function pg_temp.balayage(p_uid uuid, p_piece uuid, p_ensembles text[]) returns text language plpgsql as $$
declare
  v_texte text;
begin
  begin
    if exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass and t.tgname = '_date_de_depot_tenue_par_la_base') then
      alter table public.pieces disable trigger _date_de_depot_tenue_par_la_base;
    end if;
    select string_agg(pg_temp.tente(p_uid, pg_temp.maj(p_piece, x.e)), ' ¦ ' order by x.n) into v_texte
      from unnest(p_ensembles) with ordinality as x(e, n);
    raise exception 'ANNULATION_BALAYAGE';
  exception when others then
    if sqlerrm <> 'ANNULATION_BALAYAGE' then raise; end if;
  end;
  return v_texte;
end
$$;

-- La date de dépôt d'une pièce changée seule par deux comptes, qui GARDENT ce qu'ils écrivent, la date relue, puis changée avec
-- le nom (annulée) : ce que PF-12 et ses mutations observent.
create function pg_temp.date_de_depot(p_chef uuid, p_membre uuid, p_piece uuid) returns text language plpgsql as $$
declare
  v_avant timestamptz := (select created_at from public.pieces where id = p_piece);
begin
  return concat_ws(' | ',
    pg_temp.fait(p_chef, pg_temp.maj(p_piece, 'created_at = created_at - interval ''1 day''')),
    pg_temp.fait(p_membre, pg_temp.maj(p_piece, 'created_at = created_at - interval ''1 day''')),
    'date gardée ' || ((select created_at from public.pieces where id = p_piece) = v_avant)::text,
    pg_temp.tente(p_chef, pg_temp.maj(p_piece, 'created_at = created_at - interval ''1 day'', nom_fichier = ''autre-nom.pdf''')));
end
$$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into pf_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;
create function pg_temp.mutation(p_mutation text, p_observe text, p_mord boolean) returns void language sql as $$
  insert into pf_mutation (mutation, observe, mord) values (p_mutation, p_observe, coalesce(p_mord, false))
$$;

do $essai$
declare
  chef uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';     -- le super-administrateur, chef du cabinet du dossier `test`
  membre uuid := '3e3b0000-0000-4000-8000-000000000001';   -- un membre de l'équipe, assigné aux deux dossiers jetables
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';   -- le client d'essai, un accès au dossier DA
  da uuid := '9c1e0000-0000-4000-8000-0000000000a1';       -- 2024 validé
  db uuid := '9c1e0000-0000-4000-8000-0000000000b2';       -- sans exercice validé
  pf uuid := '9c1e0000-0000-4000-8000-0000000000f1';
  pm uuid := '9c1e0000-0000-4000-8000-0000000000f2';
  px uuid := '9c1e0000-0000-4000-8000-0000000000f3';
  po uuid := '9c1e0000-0000-4000-8000-0000000000f4';
  pl uuid := '9c1e0000-0000-4000-8000-0000000000f5';
  pb uuid := '9c1e0000-0000-4000-8000-0000000000f6';
  pn uuid := '9c1e0000-0000-4000-8000-0000000000f7';       -- insérée par le super-administrateur (la restauration)
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  fn regprocedure;
  eb uuid;
  issue text; texte text; bon text; colonne text; rang integer;
  appliquee constant boolean := to_regprocedure('public.garder_piece_citee_par_une_ecriture_libre_figee()') is not null;
  -- La tenue de la date de dépôt (la préparée n° 64), quand elle est en base : sa fonction, que M-14 mute (PF-12).
  tenir constant regprocedure := (select t.tgfoid::regprocedure from pg_trigger t
                                   where t.tgrelid = 'public.pieces'::regclass and t.tgname = '_date_de_depot_tenue_par_la_base');
  date_gardee text;
  -- Les mots de l'écran (src/lib/pieceCiteeParUneEcritureLibre.ts), que src/lib/pieceCiteeParUneEcritureLibreFigee.test.ts
  -- recalcule par le module et compare à ces constantes.
  suppression_pf constant text := 'Cette pièce est citée par l’écriture libre EL2024-0001 : elle ne se supprime plus, sauf avec son dossier. L’écriture EL2024-0001 est d’un exercice validé : sa citation ne se retire plus, et la pièce reste au dossier.';
  fichier_pf constant text := 'Son fichier ne se remplace plus : l’écriture libre EL2024-0001 cite ce fichier-là. L’écriture EL2024-0001 est d’un exercice validé : sa citation ne se retire plus, et le fichier reste celui-ci.';
  identite_pf constant text := 'Cette pièce est citée par l’écriture libre EL2024-0001 : le nom de son fichier, sa date de dépôt, son déposant et son dossier ne changent plus. L’écriture EL2024-0001 est d’un exercice validé : sa citation ne se retire plus, et la pièce reste telle qu’elle a été déposée.';
  suppression_pm constant text := 'Cette pièce est citée par les écritures libres EL2024-0002, EL2024-0003 et EL2025-0001 : elle ne se supprime plus, sauf avec son dossier. Les écritures EL2024-0002 et EL2024-0003 sont d’exercices validés : leur citation ne se retire plus, et la pièce reste au dossier.';
  fichier_pm constant text := 'Son fichier ne se remplace plus : les écritures libres EL2024-0002, EL2024-0003 et EL2025-0001 citent ce fichier-là. Les écritures EL2024-0002 et EL2024-0003 sont d’exercices validés : leur citation ne se retire plus, et le fichier reste celui-ci.';
  identite_pm constant text := 'Cette pièce est citée par les écritures libres EL2024-0002, EL2024-0003 et EL2025-0001 : le nom de son fichier, sa date de dépôt, son déposant et son dossier ne changent plus. Les écritures EL2024-0002 et EL2024-0003 sont d’exercices validés : leur citation ne se retire plus, et la pièce reste telle qu’elle a été déposée.';
  suppression_px constant text := 'Cette pièce est citée par les écritures libres EL2024-0004 et EL2025-0003 : elle ne se supprime plus, sauf avec son dossier. L’écriture EL2024-0004 est d’un exercice validé : sa citation ne se retire plus, et la pièce reste au dossier.';
  fichier_pb constant text := 'Son fichier ne se remplace plus : l’écriture libre EL2025-0001 cite ce fichier-là. L’écriture EL2025-0001 est d’un exercice validé : sa citation ne se retire plus, et le fichier reste celui-ci.';
  -- Les mots de la 260 (`garder_piece_d_une_ecriture_libre`), qui tire avant sur le changement de dossier.
  dossier_pf constant text := 'Cette pièce est citée par l''écriture libre EL2024-0001 de son dossier : elle ne change pas de dossier.';
  -- Les sept écritures d'une colonne de PF, et ce que chacune attend.
  ensembles constant text[] := array[
    format('storage_path = %L', da || '/pf-deplacee.pdf'), format('storage_hash = %L', repeat('b', 64)),
    format('lisible_path = %L', da || '/pf-lisible-autre.pdf'), 'lisible_path = null', 'nom_fichier = ''autre-nom.pdf''',
    'created_at = created_at - interval ''1 day''', format('uploaded_by = %L', membre), format('dossier_id = %L', db)];
  attendus text[];
  constructeur constant text := '(new.storage_path, new.storage_hash, new.lisible_path, new.nom_fichier, new.created_at, new.uploaded_by, new.dossier_id)';
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') or cabinet is null
     or not exists (select 1 from super_admins where user_id = chef) then
    raise exception 'ESSAI_IMPOSSIBLE : une réplique seulement, avec son jeu de départ (le dossier test, le chef super-administrateur)';
  end if;
  attendus := array['23514 ' || fichier_pf, '23514 ' || fichier_pf, '23514 ' || fichier_pf, '23514 ' || fichier_pf,
                    '23514 ' || identite_pf, '23514 ' || identite_pf, '23514 ' || identite_pf, '23514 ' || dossier_pf];
  -- PF-12 : la date changée seule se garde sans refus (deux fois), elle reste ; changée avec le nom, les mots de l'identité.
  date_gardee := 'OK 1 | OK 1 | date gardée true | 23514 ' || identite_pf;

  -- ── Le jeu : deux dossiers, sept pièces et leurs fichiers, neuf écritures libres par leur fonction, puis 2024 validé ──
  insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values
    (da, 'ESSAI PIÈCE CITÉE FIGÉE A', cabinet, 'tresorerie', 'franchise'), (db, 'ESSAI PIÈCE CITÉE FIGÉE B', cabinet, 'tresorerie', 'franchise');
  insert into dossier_assignations (dossier_id, user_id) values (da, membre), (db, membre);
  insert into memberships (user_id, dossier_id, role, email) values (client, da, 'client', 'essai-piece-citee-figee@exemple.invalid');
  insert into pieces (id, dossier_id, statut, date_piece, montant_ttc, storage_path, lisible_path, uploaded_by, nom_fichier) values
    (pf, da, 'a_valider', '2026-02-01', 120, da || '/pf.pdf', da || '/pf-lisible.pdf', chef, 'pf.pdf'),
    (pm, da, 'a_valider', '2026-02-02', 50, da || '/pm.pdf', null, chef, 'pm.pdf'),
    (px, da, 'a_valider', '2026-02-03', 40, da || '/px.pdf', null, chef, 'px.pdf'),
    (po, da, 'a_valider', '2026-02-04', 30, da || '/po.pdf', null, chef, 'po.pdf'),
    (pl, da, 'a_valider', '2026-02-05', 20, da || '/pl.pdf', null, chef, 'pl.pdf'),
    (pb, db, 'a_valider', '2026-02-06', 10, db || '/pb.pdf', null, chef, 'pb.pdf');
  insert into storage.objects (bucket_id, name)
    select 'pieces', x from unnest(array[da || '/pf.pdf', da || '/pf-lisible.pdf', da || '/pm.pdf', da || '/px.pdf', da || '/po.pdf',
                                         da || '/pl.pdf', db || '/pb.pdf']) x;
  texte := concat_ws(' ',
    left(pg_temp.fait(chef, pg_temp.saisie(da, '2024-06-30', pf)), 2), left(pg_temp.fait(chef, pg_temp.saisie(da, '2024-07-31', pm)), 2),
    left(pg_temp.fait(chef, pg_temp.saisie(da, '2024-08-31', pm)), 2), left(pg_temp.fait(chef, pg_temp.saisie(da, '2024-09-30', px)), 2),
    left(pg_temp.fait(chef, pg_temp.saisie(da, '2025-03-31', pm)), 2), left(pg_temp.fait(chef, pg_temp.saisie(da, '2025-04-30', po)), 2),
    left(pg_temp.fait(chef, pg_temp.saisie(da, '2025-05-31', px)), 2), left(pg_temp.fait(chef, pg_temp.saisie(db, '2025-06-30', pb)), 2));
  -- (Une ligne d'exercices_valides posée par le propriétaire, sans la validation : seul compte ici le gel, le patron de
  -- contrePassationDesEcrituresLibres.sql et de fichierCiteParUneEcritureLibre.sql.)
  insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes, nb_ecritures, total_debit, total_credit, empreinte)
    values (da, 2024, now(), chef, 'engagement', 0, 0, 0, 0, repeat('0', 64));
  select string_agg(case when e.dossier_id = db then 'B:' else '' end || 'EL' || e.exercice || '-' || lpad(e.numero::text, 4, '0') || '>'
                    || case e.piece_citee_id when pf then 'PF' when pm then 'PM' when px then 'PX' when po then 'PO' when pb then 'PB' end,
                    ' ' order by e.dossier_id = db, e.exercice, e.numero)
    into issue from ecritures_libres e where e.dossier_id in (da, db);
  perform pg_temp.verdict('PF-0. le jeu : huit écritures libres enregistrées par leur fonction, chacune citant sa pièce ; 2024 validé dans DA, rien dans DB',
    texte || ' | ' || issue || ' | ' || coalesce(public.frontiere_validation(da)::text, '∅') || ' ' || coalesce(public.frontiere_validation(db)::text, '∅'),
    texte = 'OK OK OK OK OK OK OK OK'
      and issue = 'EL2024-0001>PF EL2024-0002>PM EL2024-0003>PM EL2024-0004>PX EL2025-0001>PM EL2025-0002>PO EL2025-0003>PX B:EL2025-0001>PB'
      and public.frontiere_validation(da) = '2024-12-31' and public.frontiere_validation(db) is null);

  if not appliquee then
    -- Le défaut d'aujourd'hui, rejoué : le chemin de PF change, puis l'original se retire du stockage.
    texte := concat_ws(' | ', pg_temp.fait(chef, pg_temp.maj(pf, format('storage_path = %L', da || '/pf-deplacee.pdf'))),
                       pg_temp.tente(chef, pg_temp.retrait(da || '/pf.pdf')));
    perform pg_temp.verdict('0. EN ATTENTE de la migration piece_citee_par_une_ecriture_libre_figee — le défaut rejoué : le chemin de la pièce qu''une écriture libre figée cite change, puis son original se retire du stockage',
      texte, texte = 'OK 1 | OK 1');
    return;
  end if;
  fn := 'public.garder_piece_citee_par_une_ecriture_libre_figee()'::regprocedure;

  -- ══ PF-1. Le catalogue ══
  select (p.prosecdef and p.proconfig = array['search_path=public'] and md5(replace(p.prosrc, chr(13), '')) = 'c6f0caf4cbca581e96cfa0cedb0154cf')::text
         || ' | anon ' || has_function_privilege('anon', p.oid, 'execute')::text
         || ' | authenticated ' || has_function_privilege('authenticated', p.oid, 'execute')::text
         || ' | service_role ' || has_function_privilege('service_role', p.oid, 'execute')::text
         || ' | public ' || exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')::text
    into texte from pg_proc p where p.oid = fn;
  select texte || ' | ' || string_agg(pg_get_triggerdef(t.oid) || ' ' || t.tgenabled::text, ' ; ') into texte
    from pg_trigger t where t.tgfoid = fn and not t.tgisinternal;
  perform pg_temp.verdict('PF-1a. security definer, son chemin, l''empreinte de son corps ; aucun rôle de l''API ne l''exécute ; un seul déclencheur, BEFORE DELETE OR UPDATE par ligne, sans liste de colonnes, actif',
    texte, texte = 'true | anon false | authenticated false | service_role false | public false | CREATE TRIGGER pieces_citees_par_une_ecriture_libre_figee BEFORE DELETE OR UPDATE ON public.pieces FOR EACH ROW EXECUTE FUNCTION garder_piece_citee_par_une_ecriture_libre_figee() O');
  select string_agg(t.tgname, ',' order by t.tgname collate "C") into texte from pg_trigger t
   where t.tgrelid = 'public.pieces'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0;
  perform pg_temp.verdict('PF-1b. son rang : après la porte et la garde de la 260, avant la garde de la validation et la dernière',
    texte, texte ~ '^_acces_avant_les_gardes,(.*,)?pieces_citees_par_une_ecriture_libre,pieces_citees_par_une_ecriture_libre_figee,(.*,)?pieces_figees_par_la_validation,(.*,)?pieces_vers_un_autre_dossier$');

  -- ══ PF-2, PF-3. Le chef, puis le membre assigné : chacune des sept colonnes de PF, puis la suppression ══
  -- (La garde seule : la tenue de la n° 64, quand elle est en base, se suspend le temps de chaque balayage ; PF-12.)
  texte := pg_temp.balayage(chef, pf, ensembles);
  perform pg_temp.verdict('PF-2. le chef (super-administrateur, sous la RLS) : le chemin, l''empreinte, la version lisible (changée, retirée) refusés sous les mots du fichier ; le nom, la date de dépôt, le déposant sous ceux de l''identité ; le dossier sous ceux de la 260 (la garde seule, la tenue de la n° 64 suspendue)',
    texte, texte = array_to_string(attendus, ' ¦ '));
  issue := pg_temp.tente(chef, pg_temp.retire_piece(pf));
  perform pg_temp.verdict('PF-2b. le chef ne supprime pas PF : 23514, les mots de l''écran (et non plus l''anglais de la clé)', issue, issue = '23514 ' || suppression_pf);
  texte := pg_temp.balayage(membre, pf, ensembles);
  perform pg_temp.verdict('PF-3. un membre assigné aux deux dossiers : les mêmes refus, colonne par colonne (la garde seule)', texte, texte = array_to_string(attendus, ' ¦ '));
  issue := pg_temp.tente(membre, pg_temp.retire_piece(pf));
  perform pg_temp.verdict('PF-3a. le membre ne supprime pas PF', issue, issue = '23514 ' || suppression_pf);
  begin
    alter table public.pieces disable trigger pieces_citees_par_une_ecriture_libre;
    texte := concat_ws(' | ', pg_temp.tente(chef, pg_temp.maj(pf, format('dossier_id = %L', db))),
                       pg_temp.tente(membre, pg_temp.maj(pf, format('dossier_id = %L, storage_path = %L', db, db || '/pf.pdf'))));
    raise exception 'ANNULATION_ETAPE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ETAPE' then raise; end if;
  end;
  perform pg_temp.verdict('PF-3b. la 260 suspendue, la garde juge seule le dossier : refusé sous les mots de l''identité (chef ; membre, chemin compris)',
    texte, texte = '23514 ' || identite_pf || ' | 23514 ' || fichier_pf);

  -- ══ PF-4. Les mots au pluriel, dans l'ordre des exercices puis des numéros ══
  texte := concat_ws(' ¦ ', pg_temp.tente(chef, pg_temp.retire_piece(pm)),
                     pg_temp.tente(chef, pg_temp.maj(pm, format('storage_path = %L', da || '/pm-deplacee.pdf'))),
                     pg_temp.tente(membre, pg_temp.maj(pm, 'nom_fichier = ''autre-nom.pdf''')),
                     pg_temp.tente(chef, pg_temp.retire_piece(px)));
  perform pg_temp.verdict('PF-4. PM (trois écritures, deux figées) et PX (une figée, une ouverte) : qui cite, puis les figées, aux mots de l''écran',
    texte, texte = concat_ws(' ¦ ', '23514 ' || suppression_pm, '23514 ' || fichier_pm, '23514 ' || identite_pm, '23514 ' || suppression_px));

  -- ══ PF-5. Ce qui passe sur PF ══
  texte := concat_ws(' | ',
    pg_temp.tente(chef, pg_temp.maj(pf, 'tiers = ''Tiers de l''''essai'', date_piece = ''2026-03-01'', montant_ht = 120, montant_tva = 0, montant_ttc = 120')),
    pg_temp.tente(membre, pg_temp.maj(pf, 'statut = ''validee'', montant_ttc = 120')),
    pg_temp.tente(membre, pg_temp.maj(pf, format('dossier_id = %L, storage_path = %L, nom_fichier = %L, statut = %L, montant_ttc = 120', da, da || '/pf.pdf', 'pf.pdf', 'validee'))));
  perform pg_temp.verdict('PF-5. passent : le tiers, la date et les montants (chef) ; la validation « à valider » → « validée » (membre) ; l''enregistrement de la fiche, qui réécrit le dossier, le chemin et le nom à l''identique',
    texte, texte = 'OK 1 | OK 1 | OK 1');

  -- ══ PF-6. Une pièce qu'une écriture OUVERTE cite, et une pièce que rien ne cite ══
  select string_agg(pg_temp.tente(membre, pg_temp.maj(po, x.e)), ' ¦ ' order by x.n) into texte from unnest(array[
    format('storage_path = %L', da || '/po-deplacee.pdf'), format('storage_hash = %L', repeat('c', 64)),
    format('lisible_path = %L', da || '/po-lisible.pdf'), 'nom_fichier = ''autre-nom.pdf''', 'created_at = created_at - interval ''1 day''',
    format('uploaded_by = %L', membre)]) with ordinality as x(e, n);
  issue := pg_temp.tente(chef, pg_temp.retire_piece(po));
  perform pg_temp.verdict('PF-6. PO, qu''une écriture ouverte cite : ses six colonnes passent ; sa suppression reste à la clé (23503), comme hier',
    texte || ' | ' || left(issue, 5), texte = 'OK 1 ¦ OK 1 ¦ OK 1 ¦ OK 1 ¦ OK 1 ¦ OK 1' and issue like '23503 %ecritures_libres_piece_citee_id_fkey%');
  issue := pg_temp.tente(chef, pg_temp.maj(po, format('dossier_id = %L', db)));
  perform pg_temp.verdict('PF-6a. … et son dossier reste à la 260', issue,
    issue = '23514 Cette pièce est citée par l''écriture libre EL2025-0002 de son dossier : elle ne change pas de dossier.');
  texte := concat_ws(' | ', pg_temp.tente(membre, pg_temp.maj(pl, format('storage_path = %L, nom_fichier = %L', da || '/pl-deplacee.pdf', 'autre.pdf'))),
                     pg_temp.tente(membre, pg_temp.retire_piece(pl)));
  perform pg_temp.verdict('PF-6b. PL, que rien ne cite : son chemin et son nom changent, elle se supprime (le contrôle positif)', texte, texte = 'OK 1 | OK 1');

  -- ══ PF-7. Le contournement en deux temps, fermé ══
  texte := concat_ws(' | ', left(pg_temp.fait(chef, pg_temp.maj(pf, format('storage_path = %L', da || '/pf-deplacee.pdf'))), 5),
                     pg_temp.tente(chef, format('select public.fichier_fige(%L)::text', da || '/pf.pdf')),
                     pg_temp.tente(chef, pg_temp.retrait(da || '/pf.pdf')), pg_temp.tente(membre, pg_temp.retrait(da || '/pf-lisible.pdf')),
                     ((select p.storage_path from pieces p where p.id = pf) = da || '/pf.pdf')::text);
  perform pg_temp.verdict('PF-7. le chemin de PF refusé, son original reste figé et ne se retire pas, ni sa version lisible ; la ligne garde son chemin',
    texte, texte = '23514 | OK true | OK 0 | OK 0 | true');

  -- ══ PF-8. Le client n'atteint pas la garde ══
  texte := concat_ws(' | ', pg_temp.tente(client, pg_temp.maj(pf, format('storage_path = %L', da || '/pf-deplacee.pdf'))),
                     pg_temp.tente(client, pg_temp.retire_piece(pf)));
  perform pg_temp.verdict('PF-8. le client du dossier : aucune ligne écrite ni retirée (la RLS, sans erreur)', texte, texte = 'OK 0 | OK 0');

  -- ══ PF-9. Le second bras de la règle : une ligne du brouillon validée fige l'écriture ══
  issue := pg_temp.tente(membre, pg_temp.maj(pb, format('storage_path = %L', db || '/pb-deplacee.pdf')));
  select e.id into eb from ecritures_libres e where e.dossier_id = db and e.piece_citee_id = pb;
  set local session_replication_role = replica;
  update ecritures_brouillon set statut = 'validee', valide_le = now(), journal_code = 'OD', numero_ecriture = 1, piece_ref = 'EL2025-0001',
         piece_date = date, compte_lib = 'Compte de l''essai'
   where ecriture_libre_id = eb;
  set local session_replication_role = origin;
  texte := pg_temp.tente(membre, pg_temp.maj(pb, format('storage_path = %L', db || '/pb-deplacee.pdf')));
  perform pg_temp.verdict('PF-9. PB (DB, sans exercice validé) : ouverte, son chemin change ; sa ligne du brouillon validée, il est refusé',
    issue || ' | ' || texte, issue = 'OK 1' and texte = '23514 ' || fichier_pb
      and (select count(*) from ecritures_brouillon b where b.ecriture_libre_id = eb and b.statut = 'validee') = 2);

  -- ══ PF-10. L'insertion n'est pas jugée ══
  issue := pg_temp.tente(chef, format('with u as (insert into pieces (id, dossier_id, statut, date_piece, montant_ttc, storage_path, uploaded_by, nom_fichier, created_at) values (%L, %L, ''a_valider'', ''2026-02-07'', 5, %L, %L, ''pn.pdf'', ''2024-01-15 10:00:00+00'') returning 1) select count(*)::text from u', pn, da, da || '/pn.pdf', membre));
  perform pg_temp.verdict('PF-10. l''insertion du super-administrateur passe (la restauration), sa date de dépôt et son déposant compris', issue, issue = 'OK 1');

  -- ══ PF-11. La cascade d'un dossier qu'on supprime ; la sortie de la garde, le dossier déjà parti ══
  issue := pg_temp.tente(chef, format('with u as (delete from dossiers where id = %L returning 1) select count(*)::text from u', da));
  begin
    set local session_replication_role = replica;
    delete from dossiers where id = da;
    set local session_replication_role = origin;
    begin
      delete from pieces where id = pf;
      texte := 'OK';
    exception when others then
      texte := sqlstate;
    end;
    raise exception 'ANNULATION_ETAPE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ETAPE' then raise; end if;
  end;
  perform pg_temp.verdict('PF-11. le chef supprime DA, et ses pièces avec, figées comprises ; le dossier parti d''abord, la garde rend la main et la clé juge seule (23503)',
    issue || ' | ' || texte, issue = 'OK 1' and texte = '23503');

  -- ══ PF-12. Avec la tenue de la date de dépôt (la préparée n° 64), quand elle est en base ══
  -- Son déclencheur (`_date_de_depot_tenue_par_la_base`) passe devant la garde : à une mise à jour, la date d'avant est remise
  -- avant que la garde la lise. Une date changée seule se garde donc sans refus ; une identité changée avec elle reste refusée.
  if tenir is null then
    perform pg_temp.verdict('PF-12. EN ATTENTE de la préparée n° 64 `date_de_depot_tenue_par_la_base` : sans sa tenue, la garde seule juge la date de dépôt (PF-2, PF-3)', '∅', true);
  else
    begin
      texte := pg_temp.date_de_depot(chef, membre, pf);
      raise exception 'ANNULATION_ETAPE';
    exception when others then
      if sqlerrm <> 'ANNULATION_ETAPE' then raise; end if;
    end;
    perform pg_temp.verdict('PF-12. avec la n° 64, sa tenue tire avant la garde : la date de dépôt de PF changée seule (chef, membre) se garde, sans refus ; changée avec le nom, la garde refuse sous les mots de l''identité',
      texte, texte = date_gardee);
  end if;

  -- ══ MUTATIONS ══
  -- M-0. La garde suspendue : l'état d'aujourd'hui. Le contournement en deux temps passe.
  begin
    alter table public.pieces disable trigger pieces_citees_par_une_ecriture_libre_figee;
    texte := concat_ws(' | ', pg_temp.fait(chef, pg_temp.maj(pf, format('storage_path = %L', da || '/pf-deplacee.pdf'))),
                       pg_temp.tente(chef, pg_temp.retrait(da || '/pf.pdf')));
    raise exception 'ANNULATION_MUTATION';
  exception when others then
    if sqlerrm <> 'ANNULATION_MUTATION' then raise; end if;
  end;
  -- Le verdict hors de la sous-transaction annulée, qui l'emporterait avec elle.
  perform pg_temp.mutation('M-0 — la garde suspendue (l''état d''aujourd''hui) : le chemin change et l''original se retire, PF-7 tombe', texte, texte <> '23514 ' || fichier_pf || ' | OK 0');
  begin
    perform pg_temp.muter(fn, 'and e.date <= public.frontiere_validation(e.dossier_id)', 'and false');
    texte := pg_temp.tente(chef, pg_temp.maj(pf, format('storage_path = %L', da || '/pf-deplacee.pdf')));
    raise exception 'ANNULATION_MUTATION';
  exception when others then
    if sqlerrm <> 'ANNULATION_MUTATION' then raise; end if;
  end;
  perform pg_temp.mutation('M-1 — le bras de la date retiré : PF passe, PF-2 tombe', texte, texte <> '23514 ' || fichier_pf);
  begin
    perform pg_temp.muter(fn, 'b.statut <> ''proposee''', 'false');
    texte := pg_temp.tente(membre, pg_temp.maj(pb, format('storage_path = %L', db || '/pb-deplacee.pdf')));
    raise exception 'ANNULATION_MUTATION';
  exception when others then
    if sqlerrm <> 'ANNULATION_MUTATION' then raise; end if;
  end;
  perform pg_temp.mutation('M-2 — le bras de la ligne validée retiré : PB passe, PF-9 tombe', texte, texte <> '23514 ' || fichier_pb);
  begin
    perform pg_temp.muter(fn, 'if not exists (select 1 from public.dossiers where id = old.dossier_id) then', 'if false then');
    set local session_replication_role = replica;
    delete from dossiers where id = da;
    set local session_replication_role = origin;
    begin
      delete from pieces where id = pf;
      texte := 'OK';
    exception when others then
      texte := sqlstate;
    end;
    raise exception 'ANNULATION_MUTATION';
  exception when others then
    if sqlerrm <> 'ANNULATION_MUTATION' then raise; end if;
  end;
  perform pg_temp.mutation('M-3 — la sortie du dossier parti retirée : la garde refuse à la place de la clé, PF-11 tombe', texte, texte <> '23503');
  -- M-4 à M-10. Chaque colonne retirée de la comparaison (`new.<colonne>` lu `old.<colonne>` dans le constructeur de l'étape 0) :
  -- son écriture seule passe la garde. Le dossier se juge la 260 suspendue (PF-3b) : la dernière garde le refuse alors sous ses
  -- propres mots, et non plus la garde sous les siens. La date de dépôt, la tenue de la n° 64 suspendue quand elle est en base
  -- (PF-2) : sinon elle remettrait la date d'avant, et la mutation mordrait sans que la garde ait rien lu.
  for colonne, rang in select x.c, x.n from unnest(array['storage_path', 'storage_hash', 'lisible_path', 'nom_fichier', 'created_at',
                                                         'uploaded_by', 'dossier_id']) with ordinality as x(c, n) loop
    begin
      perform pg_temp.muter(fn, constructeur, replace(constructeur, 'new.' || colonne, 'old.' || colonne));
      if colonne = 'dossier_id' then
        alter table public.pieces disable trigger pieces_citees_par_une_ecriture_libre;
      end if;
      if colonne = 'created_at' and tenir is not null then
        alter table public.pieces disable trigger _date_de_depot_tenue_par_la_base;
      end if;
      -- L'écriture de cette colonne dans `ensembles` (la version lisible y a deux écritures : changée, retirée).
      texte := pg_temp.tente(chef, pg_temp.maj(pf, ensembles[rang + case when rang >= 4 then 1 else 0 end]));
      raise exception 'ANNULATION_MUTATION';
    exception when others then
      if sqlerrm <> 'ANNULATION_MUTATION' then raise; end if;
    end;
    bon := case when rang <= 3 then '23514 ' || fichier_pf else '23514 ' || identite_pf end;
    perform pg_temp.mutation(format('M-%s — %s retirée de la comparaison : son écriture passe la garde, %s tombe', 3 + rang, colonne,
      case when colonne = 'dossier_id' then 'PF-3b' else 'PF-2' end), texte, texte <> bon);
  end loop;
  begin
    perform pg_temp.muter(fn, 'if tg_op = ''DELETE'' then', 'if false then');
    texte := pg_temp.tente(chef, pg_temp.retire_piece(pf));
    raise exception 'ANNULATION_MUTATION';
  exception when others then
    if sqlerrm <> 'ANNULATION_MUTATION' then raise; end if;
  end;
  perform pg_temp.mutation('M-11 — la branche de la suppression retirée : la suppression dit d''autres mots, PF-2b tombe', texte, texte <> '23514 ' || suppression_pf);
  begin
    perform pg_temp.muter(fn, 'if (new.storage_path, new.storage_hash, new.lisible_path) is distinct from (old.storage_path, old.storage_hash, old.lisible_path) then', 'if false then');
    texte := pg_temp.tente(chef, pg_temp.maj(pf, format('storage_path = %L', da || '/pf-deplacee.pdf')));
    raise exception 'ANNULATION_MUTATION';
  exception when others then
    if sqlerrm <> 'ANNULATION_MUTATION' then raise; end if;
  end;
  perform pg_temp.mutation('M-12 — la branche du fichier retirée : le chemin se refuse sous les mots de l''identité, PF-2 tombe', texte, texte <> '23514 ' || fichier_pf);
  begin
    perform pg_temp.muter(fn, 'array_agg(c.reference order by c.exercice, c.numero),', 'array_agg(c.reference order by c.exercice desc, c.numero desc),');
    texte := pg_temp.tente(chef, pg_temp.retire_piece(pm));
    raise exception 'ANNULATION_MUTATION';
  exception when others then
    if sqlerrm <> 'ANNULATION_MUTATION' then raise; end if;
  end;
  perform pg_temp.mutation('M-13 — l''ordre des références renversé : PF-4 tombe', texte, texte <> '23514 ' || suppression_pm);
  if tenir is not null then
    begin
      perform pg_temp.muter(tenir, 'new.created_at := old.created_at;', 'null;');
      texte := pg_temp.date_de_depot(chef, membre, pf);
      raise exception 'ANNULATION_MUTATION';
    exception when others then
      if sqlerrm <> 'ANNULATION_MUTATION' then raise; end if;
    end;
    perform pg_temp.mutation('M-14 — la tenue de la n° 64 sans sa branche de la mise à jour : la date changée seule atteint la garde, qui la refuse ; PF-12 tombe', texte, texte <> date_gardee);
    begin
      alter trigger _date_de_depot_tenue_par_la_base on public.pieces rename to zz_date_de_depot_tenue_par_la_base;
      texte := pg_temp.date_de_depot(chef, membre, pf);
      raise exception 'ANNULATION_MUTATION';
    exception when others then
      if sqlerrm <> 'ANNULATION_MUTATION' then raise; end if;
    end;
    perform pg_temp.mutation('M-15 — la tenue de la n° 64 renommée pour tirer après la garde : la garde lit la date changée et la refuse ; PF-12 tombe', texte, texte <> date_gardee);
  end if;
end
$essai$;

select 'INVARIANTS' as bloc, controle, case when ok then 'juste' else 'EN FAUTE' end as verdict, observe from pf_verdict order by rang;
select 'MUTATIONS' as bloc, mutation, case when mord then 'le contrôle mord' else 'NE MORD PAS' end as verdict, observe from pf_mutation order by rang;
select 'BILAN' as bloc, 'invariants et mutations' as controle,
       (select count(*) filter (where not ok) from pf_verdict) || ' en faute / ' || (select count(*) from pf_verdict) || ' ; '
       || (select count(*) filter (where mord) from pf_mutation) || ' mutations sur ' || (select count(*) from pf_mutation) || ' qui mordent' as verdict,
       '' as observe;

rollback;
