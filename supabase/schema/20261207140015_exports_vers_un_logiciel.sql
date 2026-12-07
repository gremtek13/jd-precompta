-- EXP-Q3 (A), LE TROISIÈME TEMPS : LE JOURNAL DES EXPORTS VERS UN LOGICIEL COMPTABLE — PRÉPARÉE le 04/12/2026, PAS APPLIQUÉE.
-- La décision du cabinet (EXP-Q3 (A) : « une période choisie, avec un journal des exports qui avertit », sans rien bloquer) ; la
-- conception : docs/conceptions/57-exports-vers-les-logiciels-comptables.md, § 11, et la recommandation (A) d'EXPPER-Q3, question
-- encore ouverte (une empreinte de la période, pas une par écriture). Le récit : HISTORIQUE.md, « 04/12/2026 — EXP-Q3 : LE
-- JOURNAL DES EXPORTS (PRÉPARÉE, PAS APPLIQUÉE) ». Le module qui redit ses refus et calcule ce que l'écran dit :
-- src/lib/journalDesExports.ts (`JOURNAL_DES_EXPORTS_PREVU`, baissé ; `REFUS_DE_LA_BASE`), que src/lib/journalDesExports.test.ts
-- confronte au texte de cette migration ; la lecture et l'écriture : src/lib/journalDesExportsLecture.ts. Son essai :
-- supabase/essais/exportsVersUnLogiciel.sql (une réplique seulement) ; son retour :
-- supabase/preparees/retour/20261204210100_retour_exports_vers_un_logiciel.sql.
--
-- CE QU'ELLE POSE :
--   1. `exports_vers_un_logiciel` : une ligne par fichier PARTI vers le logiciel de l'expert-comptable — le dossier, le
--      logiciel (la liste fermée `logiciels_d_export()`, `acd` seul aujourd'hui), l'année de l'exercice (celle de sa clôture),
--      les bornes `du` et `au` de la période (l'exercice entier compris), le choix « sans le journal des à-nouveaux », le
--      nombre d'écritures et de lignes du fichier, et deux empreintes SHA-256 en hexadécimal minuscule :
--        - `empreinte_du_fichier` : le fichier d'écritures tel qu'il est parti (ses octets en Windows-1252 ; dans l'archive des
--          justificatifs, le même fichier) ;
--        - `empreinte_des_lignes` : les lignes du FEC RÉGLEMENTAIRE de la période, indépendantes des réglages du profil — chaque
--          ligne datée de la période, sans le journal des à-nouveaux si l'export l'écartait, privée des quatre colonnes que le
--          FEC change sans que l'écriture change (EcritureNum, qui suit l'ordre des dates de tout l'exercice ; ValidDate, qui
--          devient la date de la validation ; EcritureLet et DateLet, le lettrage du jour), les lignes triées (la règle :
--          src/lib/journalDesExports.ts, `lignesDeLEmpreinte`). Elle permet de dire « une écriture de cette période a changé
--          depuis », jamais laquelle (la recommandation (A) d'EXPPER-Q3).
--      Puis le compte et l'instant de l'export (`exporte_par`, `exporte_le`), posés par la fonction : `exporte_par` sans clé
--      étrangère vers le compte, comme `sauvegardes_telechargees.faite_par` (retirer le compte d'un membre parti n'efface pas
--      qui a exporté). AUCUNE COLONNE DE TEXTE LIBRE : un code de la liste fermée et deux empreintes de forme fixe.
--   2. `noter_export_vers_un_logiciel(dossier, logiciel, année, du, au, sans à-nouveaux, écritures, lignes, empreinte du
--      fichier, empreinte des lignes)`, aux droits du propriétaire : l'accès d'abord (`admin_du_dossier`, avant toute lecture),
--      puis chaque valeur jugée, puis la ligne écrite d'un seul geste ; elle rend l'identifiant et l'instant écrits. L'écran
--      l'appelle APRÈS que le navigateur a reçu le fichier ; son échec se dit (« parti, mais pas noté ») sans défaire l'export.
--   3. Une garde, aux droits de l'appelant : une ligne ne s'écrit que par la fonction (le réglage local
--      `jd.exports_vers_un_logiciel`, qu'elle pose sur son dossier) ou ne se réinsère que par le super-administrateur (la
--      restauration) ; elle ne se réécrit jamais ; elle ne part qu'avec son dossier (la cascade de sa clé étrangère : le
--      dossier n'est déjà plus quand elle l'atteint). Elle ne lit que l'existence du dossier, au retrait seulement, et aucune
--      ligne à l'insertion ni à la mise à jour : elle n'a pas à passer derrière la porte d'accès devant les gardes, dont la règle
--      vise une garde security definer (accesAvantLesGardes.sql, étapes 31 et 32 : une porte de plus sans garde security
--      definer mettrait l'étape 31 en faute) — comme `reglages_d_export` et `remplacements_assurance_maladie`.
--   4. Les policies, à `authenticated` : la lecture au cabinet du dossier (`admin_du_dossier` : son chef, un membre de l'équipe
--      à qui le dossier est assigné, le super-administrateur), la réinsertion au super-administrateur. AUCUNE BRANCHE CLIENT
--      (EXP-Q8 (A) : l'export est un geste du cabinet du dossier seul). Aucune policy de mise à jour ni de retrait. Les droits
--      du DML restent ceux que toute table reçoit (`droits_hors_rls` ; rls.sql, HR5) : la RLS et la garde refusent.
--   5. Si la double authentification exigée (`deux_facteurs_exiges`) est déjà en base, la restrictive `deux_facteurs` (sinon,
--      sa boucle la posera) : les deux se collent dans les deux ordres.
--
-- LES REFUS, DANS L'ORDRE (que src/lib/journalDesExports.ts redit sous les mêmes mots, `REFUS_DE_LA_BASE`) :
--   l'appelant qui n'est pas le cabinet du dossier, ou un dossier inconnu (42501, sous les mêmes mots : rien n'apprend qu'il
--   existe) ; un logiciel hors de la liste (22023) ; une année hors de 2000 à 2100 (22023) ; une période sans ses deux bornes,
--   inversée ou hors de l'exercice de son année (22023) ; des nombres d'écritures et de lignes hors de leurs bornes (22023) ;
--   une empreinte qui n'a pas la forme d'un SHA-256 (22023). La garde : une écriture par un autre chemin (42501), une ligne
--   réécrite ou retirée hors de la cascade de son dossier (23514) ; les contraintes, une valeur hors de ses bornes écrite en
--   direct (23514).
--
-- CHOISI, ET ÉCARTÉ :
--   - une ligne par fichier parti, jamais réécrite : un export parti ne se défait pas ; un second export de la même période
--     est une ligne de plus. Écarté : une ligne par période, remplacée au dernier export (elle tairait le premier).
--   - la liste fermée de `reglages_d_export` (`logiciels_d_export()`), une seule source : Quadra et le TRA, derrière leurs
--     drapeaux baissés, ne se notent pas tant qu'ils n'y entrent pas. Écarté : une seconde liste, qui divergerait.
--   - la période bornée à l'exercice de son année (du 1er janvier de deux ans avant au 31 décembre de l'année : un premier
--     exercice long ou décalé y tient) ; l'écran la juge déjà dans l'exercice (src/lib/exportParPeriode.ts, `jugerLaPeriode`).
--   - l'empreinte calculée par l'application : la base ne compose pas le FEC. Elle n'en juge que la forme ; une empreinte fausse
--     ne trompe que le cabinet qui l'écrit, seul à la lire.
--
-- CE QU'ELLE NE CHANGE PAS : aucune fonction d'hier n'est remplacée (`admin_du_dossier`, `is_super_admin` et
-- `logiciels_d_export` sont appelées, jamais réécrites ; la garde de tête vérifie l'empreinte de leur corps), ni aucune table ;
-- aucune ligne écrite d'avance. Le FEC, l'export et ses réglages ne changent pas. Ni barre oblique inverse, ni retour chariot,
-- aucune instruction qui retire un objet ou une ligne. VERSION PROVISOIRE, HORS DE L'EXPORT : le fichier entre dans
-- `supabase/schema/` le jour de son application, sous la version que porte sa ligne d'historique, texte inchangé ;
-- `JOURNAL_DES_EXPORTS_PREVU` se lève alors, et la table entre au plan de sauvegarde.
--
-- À APPLIQUER PAR L'OUTIL : aucune instruction n'y retire quoi que ce soit. L'ORDRE : cette migration ; puis, dans un même
-- commit, le fichier rangé dans l'export sous sa version d'historique et `JOURNAL_DES_EXPORTS_PREVU` levé ; les trois contrôles
-- de l'export (supabase/schema/README.md) rejoués.

-- ══ 0. La garde de tête ══════════
-- Elle refuse une seconde application, une fonction appelée qui ne serait plus celle que cette migration suppose — à
-- l'empreinte de son corps, les retours chariot d'un collage écartés, relevée le 04/12/2026 sur une copie de la réplique
-- portée à la production du jour (294) —, et une base où manquerait la colonne qu'elle cite.
do $garde$
declare
  v_attendue record;
  v_nombre integer;
  v_empreinte text;
begin
  if to_regclass('public.exports_vers_un_logiciel') is not null
     or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                 and p.proname in ('noter_export_vers_un_logiciel', 'garder_exports_vers_un_logiciel')) then
    raise exception 'La migration exports_vers_un_logiciel est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  for v_attendue in select * from (values
      ('is_super_admin', 'public.is_super_admin()', 'a9159138778422a43ba8d8c21240c9bb'),
      ('admin_du_dossier', 'public.admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
      ('logiciels_d_export', 'public.logiciels_d_export()', '7138673303bb6d7c62dd2dc1823162b4')
    ) as t(nom, signature, empreinte) loop
    select count(*) into v_nombre from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v_attendue.nom;
    select md5(replace(p.prosrc, chr(13), '')) into v_empreinte from pg_proc p where p.oid = to_regprocedure(v_attendue.signature);
    if v_nombre <> 1 or v_empreinte is distinct from v_attendue.empreinte then
      raise exception 'La fonction % n''est plus celle que cette migration suppose (empreinte attendue %…) : la relire avant d''appliquer cette migration.',
        v_attendue.signature, left(v_attendue.empreinte, 8);
    end if;
  end loop;
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.dossiers'::regclass and a.attname = 'id' and not a.attisdropped) then
    raise exception 'La table dossiers n''a plus de colonne id : la relire avant d''appliquer cette migration.';
  end if;
end
$garde$;

-- ══ 1. Le journal des exports ══════════
create table public.exports_vers_un_logiciel (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers (id) on delete cascade,
  logiciel text not null
    constraint exports_vers_un_logiciel_logiciel check (logiciel = any (public.logiciels_d_export())),
  annee integer not null
    constraint exports_vers_un_logiciel_annee check (annee between 2000 and 2100),
  du date not null,
  au date not null,
  sans_a_nouveaux boolean not null,
  nb_ecritures integer not null,
  nb_lignes integer not null,
  empreinte_du_fichier text not null
    constraint exports_vers_un_logiciel_empreinte_du_fichier check (empreinte_du_fichier ~ '^[0-9a-f]{64}$'),
  empreinte_des_lignes text not null
    constraint exports_vers_un_logiciel_empreinte_des_lignes check (empreinte_des_lignes ~ '^[0-9a-f]{64}$'),
  exporte_par uuid not null,
  exporte_le timestamptz not null default now(),
  constraint exports_vers_un_logiciel_periode
    check (du <= au and du >= make_date(annee - 2, 1, 1) and au <= make_date(annee, 12, 31)),
  constraint exports_vers_un_logiciel_nombres
    check (nb_ecritures between 1 and 10000000 and nb_lignes between nb_ecritures and 100000000)
);

comment on table public.exports_vers_un_logiciel is
  'EXP-Q3 (A), 04/12/2026 : le journal des exports vers le logiciel comptable de l''expert-comptable, une ligne par fichier parti — la période, le nombre d''écritures et de lignes, l''empreinte du fichier et celle des lignes du FEC réglementaire de la période. Écrite par noter_export_vers_un_logiciel seule, lue par le cabinet du dossier ; aucun client ; ni réécrite ni retirée, hors de la cascade du dossier. Elle avertit, elle ne bloque rien.';
comment on column public.exports_vers_un_logiciel.logiciel is
  'Un logiciel de la liste fermée, logiciels_d_export() (acd aujourd''hui) : le profil de src/lib/profilsDExport.ts.';
comment on column public.exports_vers_un_logiciel.annee is
  'L''année de l''exercice exporté, celle de sa clôture : un export ne couvre jamais deux exercices.';
comment on column public.exports_vers_un_logiciel.du is
  'Le premier jour de la période exportée ; au, le dernier (l''exercice entier compris), dans l''exercice de l''année.';
comment on column public.exports_vers_un_logiciel.sans_a_nouveaux is
  'Le fichier écartait-il le journal des à-nouveaux ? L''empreinte des lignes suit le même choix.';
comment on column public.exports_vers_un_logiciel.empreinte_du_fichier is
  'Le SHA-256 du fichier d''écritures parti (ses octets en Windows-1252), en hexadécimal minuscule.';
comment on column public.exports_vers_un_logiciel.empreinte_des_lignes is
  'Le SHA-256 des lignes du FEC réglementaire de la période, hors EcritureNum, ValidDate, EcritureLet et DateLet, triées (src/lib/journalDesExports.ts) : « une écriture de cette période a changé depuis ».';
comment on column public.exports_vers_un_logiciel.exporte_par is
  'Le compte qui a exporté (auth.uid(), posé par la fonction), sans clé étrangère : il survit au retrait du compte.';
comment on column public.exports_vers_un_logiciel.exporte_le is
  'L''instant où l''export a été noté (posé par la fonction).';

create index exports_vers_un_logiciel_dossier on public.exports_vers_un_logiciel (dossier_id, logiciel, annee);

alter table public.exports_vers_un_logiciel enable row level security;

-- Le cabinet du dossier lit ; aucun client, aucune case d'accès. Aucune policy de mise à jour ni de retrait : la fonction
-- seule écrit, et la ligne part avec son dossier. La restauration réinsère par la porte du super-administrateur.
create policy exports_vers_un_logiciel_lecture on public.exports_vers_un_logiciel
  for select to authenticated using (public.admin_du_dossier(dossier_id));
create policy exports_vers_un_logiciel_restauration on public.exports_vers_un_logiciel
  for insert to authenticated with check (public.is_super_admin());

-- ══ 2. La garde ══════════
-- Aux droits de l'appelant. Une mise à jour se refuse toujours ; un retrait ne passe que par la cascade du dossier qu'on
-- supprime (la clé étrangère l'atteint quand le dossier n'est déjà plus) ; une insertion ne passe que sous le réglage local
-- que la fonction pose sur son dossier, ou par le super-administrateur (la restauration réinsère une ligne telle qu'elle a
-- été écrite). Tout autre chemin — le propriétaire, le rôle des Edge Functions — se refuse.
create function public.garder_exports_vers_un_logiciel() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'Un export noté ne se réécrit pas.' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.dossiers d where d.id = old.dossier_id) then
      return old;
    end if;
    raise exception 'Un export noté ne part qu’avec son dossier.' using errcode = '23514';
  end if;
  if coalesce(current_setting('jd.exports_vers_un_logiciel', true), '') is distinct from new.dossier_id::text
     and not public.is_super_admin() then
    raise exception 'Le journal des exports ne s’écrit que par noter_export_vers_un_logiciel.' using errcode = '42501';
  end if;
  return new;
end
$$;

comment on function public.garder_exports_vers_un_logiciel() is
  'La garde de exports_vers_un_logiciel : une ligne ne s''écrit que par noter_export_vers_un_logiciel, ou ne se réinsère que par le super-administrateur (42501) ; elle ne se réécrit pas et ne part qu''avec son dossier (23514).';

create trigger exports_vers_un_logiciel_garde
  before insert or update or delete on public.exports_vers_un_logiciel
  for each row execute function public.garder_exports_vers_un_logiciel();

revoke execute on function public.garder_exports_vers_un_logiciel() from public, anon, authenticated;

-- ══ 3. Noter un export ══════════
-- L'écran l'appelle après que le navigateur a reçu le fichier. L'accès se juge avant toute lecture, sous les mêmes mots pour
-- un dossier inconnu ; chaque valeur ensuite, dans l'ordre de `REFUS_DE_LA_BASE` ; puis la ligne, d'un seul geste.
create function public.noter_export_vers_un_logiciel(
  p_dossier_id uuid, p_logiciel text, p_annee integer, p_du date, p_au date, p_sans_a_nouveaux boolean,
  p_nb_ecritures integer, p_nb_lignes integer, p_empreinte_du_fichier text, p_empreinte_des_lignes text)
  returns table (id uuid, exporte_le timestamptz)
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  if auth.uid() is null or p_dossier_id is null or not coalesce(public.admin_du_dossier(p_dossier_id), false) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.dossiers d where d.id = p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  if p_logiciel is null or not (p_logiciel = any (public.logiciels_d_export())) then
    raise exception 'Ce logiciel n’a pas de profil d’export dans l’application.' using errcode = '22023';
  end if;
  if p_annee is null or p_annee < 2000 or p_annee > 2100 then
    raise exception 'L’année de l’exercice exporté va de 2000 à 2100.' using errcode = '22023';
  end if;
  if p_du is null or p_au is null or p_sans_a_nouveaux is null or p_du > p_au
     or p_du < make_date(p_annee - 2, 1, 1) or p_au > make_date(p_annee, 12, 31) then
    raise exception 'La période exportée va d’un jour à un autre de l’exercice de son année, et dit si les à-nouveaux en sont écartés.' using errcode = '22023';
  end if;
  if p_nb_ecritures is null or p_nb_lignes is null or p_nb_ecritures < 1 or p_nb_ecritures > 10000000
     or p_nb_lignes < p_nb_ecritures or p_nb_lignes > 100000000 then
    raise exception 'Un export porte au moins une écriture, et au moins autant de lignes que d’écritures.' using errcode = '22023';
  end if;
  if p_empreinte_du_fichier is null or p_empreinte_des_lignes is null
     or p_empreinte_du_fichier !~ '^[0-9a-f]{64}$' or p_empreinte_des_lignes !~ '^[0-9a-f]{64}$' then
    raise exception 'Les empreintes d’un export sont deux SHA-256 en hexadécimal minuscule.' using errcode = '22023';
  end if;
  perform set_config('jd.exports_vers_un_logiciel', p_dossier_id::text, true);
  return query
    insert into public.exports_vers_un_logiciel as e (dossier_id, logiciel, annee, du, au, sans_a_nouveaux, nb_ecritures,
      nb_lignes, empreinte_du_fichier, empreinte_des_lignes, exporte_par, exporte_le)
    values (p_dossier_id, p_logiciel, p_annee, p_du, p_au, p_sans_a_nouveaux, p_nb_ecritures, p_nb_lignes,
      p_empreinte_du_fichier, p_empreinte_des_lignes, auth.uid(), now())
    returning e.id, e.exporte_le;
  perform set_config('jd.exports_vers_un_logiciel', '', true);
end
$$;

comment on function public.noter_export_vers_un_logiciel(uuid, text, integer, date, date, boolean, integer, integer, text, text) is
  'EXP-Q3 (A) : note un export parti vers le logiciel de l''expert-comptable — le cabinet du dossier seul (42501), le logiciel, l''année, la période, les nombres et les deux empreintes jugés (22023), l''auteur et l''instant posés par la base. Rend l''identifiant et l''instant écrits.';

revoke execute on function public.noter_export_vers_un_logiciel(uuid, text, integer, date, date, boolean, integer, integer, text, text) from public, anon;
grant execute on function public.noter_export_vers_un_logiciel(uuid, text, integer, date, date, boolean, integer, integer, text, text) to authenticated;

-- ══ 4. La double authentification exigée (C7, second temps), si elle est déjà en base ══════════
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.exports_vers_un_logiciel as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 5. La garde de fin ══════════
-- Relu au catalogue : la RLS active ; les deux policies permissives que la migration pose, et la restrictive de la double
-- authentification quand elle est en base ; la fonction aux droits du propriétaire, le chemin fixé, exécutée par
-- authenticated, ni par l'anonyme ni par PUBLIC ; la garde aux droits de l'appelant, exécutée par personne, seul déclencheur
-- de la table, avant l'insertion, la mise à jour et le retrait de chaque ligne ; les contraintes nommées ; aucune colonne de
-- texte hors du logiciel et des deux empreintes ; la table vide.
do $fin$
declare
  v_table constant regclass := 'public.exports_vers_un_logiciel'::regclass;
begin
  if not (select c.relrowsecurity from pg_class c where c.oid = v_table) then
    raise exception 'La table exports_vers_un_logiciel n''a pas sa RLS.';
  end if;
  if (select count(*) from pg_policy p
       where p.polrelid = v_table and p.polpermissive and p.polname = 'exports_vers_un_logiciel_lecture' and p.polcmd = 'r'
         and p.polroles = array['authenticated'::regrole]::oid[]
         and pg_get_expr(p.polqual, p.polrelid) = 'admin_du_dossier(dossier_id)' and p.polwithcheck is null) <> 1
     or (select count(*) from pg_policy p
       where p.polrelid = v_table and p.polpermissive and p.polname = 'exports_vers_un_logiciel_restauration' and p.polcmd = 'a'
         and p.polroles = array['authenticated'::regrole]::oid[]
         and pg_get_expr(p.polwithcheck, p.polrelid) = 'is_super_admin()' and p.polqual is null) <> 1
     or (select count(*) from pg_policy p where p.polrelid = v_table and p.polpermissive) <> 2
     or exists (select 1 from pg_policy p where p.polrelid = v_table and not p.polpermissive and p.polname <> 'deux_facteurs')
     or (select count(*) from pg_policy p where p.polrelid = v_table and not p.polpermissive)
        <> (case when to_regprocedure('public.deux_facteurs_satisfaits()') is null then 0 else 1 end) then
    raise exception 'La table exports_vers_un_logiciel porte une policy que la migration ne pose pas.';
  end if;
  if (select count(*) from pg_proc p
       where p.oid = 'public.noter_export_vers_un_logiciel(uuid, text, integer, date, date, boolean, integer, integer, text, text)'::regprocedure
         and p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
         and not has_function_privilege('anon', p.oid, 'execute')
         and has_function_privilege('authenticated', p.oid, 'execute')
         and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)) <> 1 then
    raise exception 'La fonction qui note un export n''a pas les droits que la migration pose.';
  end if;
  if (select count(*) from pg_proc p
       where p.oid = 'public.garder_exports_vers_un_logiciel()'::regprocedure
         and not p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
         and not has_function_privilege('anon', p.oid, 'execute')
         and not has_function_privilege('authenticated', p.oid, 'execute')
         and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)) <> 1 then
    raise exception 'La garde du journal des exports n''a pas les droits que la migration pose.';
  end if;
  if (select count(*) from pg_trigger t where t.tgrelid = v_table and not t.tgisinternal) <> 1
     or not exists (select 1 from pg_trigger t
                     where t.tgrelid = v_table and not t.tgisinternal and t.tgname = 'exports_vers_un_logiciel_garde'
                       and t.tgtype = 31 and t.tgenabled = 'O'
                       and t.tgfoid = 'public.garder_exports_vers_un_logiciel()'::regprocedure) then
    raise exception 'La garde du journal des exports n''est pas le seul déclencheur de sa table, avant chaque ligne écrite ou retirée.';
  end if;
  if (select count(*) from pg_constraint c where c.conrelid = v_table and c.contype = 'c' and c.conname in (
        'exports_vers_un_logiciel_logiciel', 'exports_vers_un_logiciel_annee', 'exports_vers_un_logiciel_periode',
        'exports_vers_un_logiciel_nombres', 'exports_vers_un_logiciel_empreinte_du_fichier',
        'exports_vers_un_logiciel_empreinte_des_lignes')) <> 6
     or not exists (select 1 from pg_constraint c where c.conrelid = v_table and c.contype = 'f' and c.confdeltype = 'c'
                     and c.confrelid = 'public.dossiers'::regclass) then
    raise exception 'Une contrainte du journal des exports manque.';
  end if;
  if (select string_agg(a.attname, ',' order by a.attname collate "C") from pg_attribute a
       where a.attrelid = v_table and a.attnum > 0 and not a.attisdropped and a.atttypid = 'text'::regtype)
     is distinct from 'empreinte_des_lignes,empreinte_du_fichier,logiciel' then
    raise exception 'Le journal des exports porte une colonne de texte que la migration ne pose pas.';
  end if;
  if exists (select 1 from public.exports_vers_un_logiciel) then
    raise exception 'Le journal des exports n''est pas vide.';
  end if;
end
$fin$;
