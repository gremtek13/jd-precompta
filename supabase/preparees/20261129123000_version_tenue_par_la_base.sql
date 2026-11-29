-- UNE COLONNE DE VERSION TENUE PAR LA BASE (VERS-Q1 (A), tranchée par le cabinet le 29/11/2026, à la recommandation) —
-- PRÉPARÉE le 29/11/2026, PAS APPLIQUÉE. Le constat : HISTORIQUE.md, « 28/11/2026 — LES MISES À JOUR DU NAVIGATEUR LISENT LEUR
-- LIGNE ET RETIENNENT LA VERSION LUE » ; le récit : « 29/11/2026 — VERS-Q1, SAUVQ1-Q1, RGPD5 ET PIECE-Q1 ». Son retour :
-- supabase/preparees/retour/20261129123100_retour_version_tenue_par_la_base.sql. Son essai : supabase/essais/versionTenueParLaBase.sql
-- (sur une réplique). Le module qui la redit : src/lib/versionTenueParLaBase.ts (`VERSION_TENUE_PAR_LA_BASE_PREVUE`, baissé),
-- confronté à ce texte par src/lib/versionTenueParLaBase.test.ts.
--
-- LE CONSTAT. Une mise à jour du navigateur retient la version qu'elle remplace colonne par colonne, choisies par chaque écran
-- (src/lib/versionLue.ts) : une colonne qu'on ajoute demain à un formulaire sans l'ajouter à la retenue passe sans contrôle.
-- `pieces.updated_at`, `informations_dossier.updated_at` et `vehicules.updated_at` existent, mais rien ne les tient : posées à
-- l'insertion, jamais à la modification, elles ne prouvent rien ; `dossiers` et `emprunts` n'en ont pas.
--
-- CE QU'ELLE POSE.
--   1. `updated_at` sur `dossiers` et `emprunts` (timestamptz, non nulle, l'instant de la migration pour les lignes d'hier) ;
--   2. `tenir_la_version()`, aux droits de l'appelant, le chemin vide : à chaque mise à jour d'une ligne, `updated_at` reçoit
--      l'instant de l'horloge, et au moins une microseconde de plus que la version remplacée — deux mises à jour d'une même
--      transaction, ou une horloge qui reculerait, rendent encore deux versions distinctes. Ce que l'auteur y écrit est remplacé ;
--   3. sur les cinq tables que des formulaires larges réécrivent (pièces, informations du dossier, emprunts, véhicules,
--      dossiers), le déclencheur `_version_tenue_par_la_base`, AVANT la mise à jour, ligne à ligne. Son nom le fait jouer juste
--      après la porte `_acces_avant_les_gardes` et avant toute garde : les gardes voient la version tenue, et la dernière des
--      gardes de `pieces` (`pieces_vers_un_autre_dossier`, SECU4-Q2) le reste. Les deux gardes qui comparent la ligne entière —
--      `garder_piece_validee` et `garder_vehicule_valide` — mettent déjà `updated_at` à part : une pièce ou un véhicule figés se
--      modifient comme hier dans ce que leur garde ouvre (le sous-dossier, la confiance), et rien d'autre ; la garde de tête
--      vérifie leurs corps à l'empreinte.
--
-- CE QUI A ÉTÉ CHOISI, ET POURQUOI :
--   - l'instant plutôt qu'un entier (VERS-Q1, option C écartée) : trois des cinq tables le portent déjà, l'écran le lit avec la
--     ligne, et un filtre d'égalité de PostgREST le retient comme une autre colonne ;
--   - aucune version à l'insertion : la valeur par défaut la pose, et une restauration réinsère la sienne ;
--   - rien ne change aux écritures d'hier : une mise à jour qui ne retient pas la version s'écrit comme avant ; l'écran ne la
--     retient qu'avec le drapeau levé.
--
-- CE QU'ELLE NE CHANGE PAS : aucune garde, aucune policy, aucune fonction d'hier ; l'empreinte d'un exercice validé (forme 2) ne
-- lit pas `updated_at` (le chemin et l'empreinte du fichier d'une pièce seulement) : une version tenue ne la change pas.
--
-- À APPLIQUER PAR L'OUTIL : aucune instruction n'y retire quoi que ce soit. L'ORDRE : cette migration ; puis, dans un même
-- commit, le fichier rangé dans l'export sous sa version d'historique, `updated_at` ajoutée aux types de `dossiers` et
-- d'`emprunts` (src/lib/types.ts) et le drapeau levé. VERSION PROVISOIRE, HORS DE L'EXPORT. Ni barre oblique inverse, ni retour
-- chariot.

-- ══ 0. La garde de tête ══════════
-- Elle refuse une seconde application ; une base où manquerait une table ou une colonne qu'elle suppose ; et les deux gardes qui
-- comparent la ligne entière, si elles ne sont plus celles qu'elle suppose (l'empreinte de leur corps, les retours chariot d'un
-- collage écartés, relevée le 29/11/2026 sur une copie de la réplique portée à la production du jour, 267).
do $garde$
declare
  v_nombre integer;
begin
  if to_regprocedure('public.tenir_la_version()') is not null
     or exists (select 1 from pg_trigger t where t.tgname = '_version_tenue_par_la_base')
     or exists (select 1 from pg_attribute a where not a.attisdropped and a.attname = 'updated_at'
                 and a.attrelid in ('public.dossiers'::regclass, 'public.emprunts'::regclass)) then
    raise exception 'La migration version_tenue_par_la_base est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  select count(*) into v_nombre from pg_attribute a
   where not a.attisdropped and a.attname = 'updated_at' and a.attnotnull
     and a.atttypid = 'timestamptz'::regtype
     and a.attrelid in ('public.pieces'::regclass, 'public.informations_dossier'::regclass, 'public.vehicules'::regclass);
  if v_nombre <> 3 then
    raise exception 'La colonne updated_at de pieces, informations_dossier ou vehicules manque, ou n''est plus un instant non nul (% sur 3) : relire la base.', v_nombre;
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.garder_piece_validee()'))
       is distinct from 'dd346c293980604655f8bcb8d212614e'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.garder_vehicule_valide()'))
       is distinct from '54b03a3fca18e940dbfb6beeb5fdfa17' then
    raise exception 'garder_piece_validee ou garder_vehicule_valide n''est plus celle que cette migration suppose (empreintes dd346c29… et 54b03a3f…) : vérifier qu''elle met encore updated_at à part avant d''appliquer cette migration.';
  end if;
  -- Aucune garde ne doit jouer avant la version tenue, hors de la porte : un nom qui se rangerait avant le sien.
  if exists (select 1 from pg_trigger t
              where not t.tgisinternal and t.tgtype & 2 = 2 and t.tgtype & 16 = 16
                and t.tgrelid in ('public.pieces'::regclass, 'public.informations_dossier'::regclass, 'public.emprunts'::regclass,
                                  'public.vehicules'::regclass, 'public.dossiers'::regclass)
                and t.tgname <> '_acces_avant_les_gardes'
                and t.tgname collate "C" < '_version_tenue_par_la_base' collate "C") then
    raise exception 'Un déclencheur des cinq tables se range avant _version_tenue_par_la_base : relire l''ordre de leurs gardes.';
  end if;
end
$garde$;

-- ══ 1. Les deux colonnes neuves ══════════
alter table public.dossiers add column updated_at timestamptz not null default now();
alter table public.emprunts add column updated_at timestamptz not null default now();

comment on column public.dossiers.updated_at is
  'La version du dossier (VERS-Q1), tenue par la base à chaque mise à jour (_version_tenue_par_la_base) : un écran la retient en filtre de ce qu''il réécrit.';
comment on column public.emprunts.updated_at is
  'La version de l''emprunt (VERS-Q1), tenue par la base à chaque mise à jour (_version_tenue_par_la_base) : un écran la retient en filtre de ce qu''il réécrit.';

-- ══ 2. La fonction qui tient la version ══════════
create function public.tenir_la_version() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := greatest(pg_catalog.clock_timestamp(), old.updated_at operator(pg_catalog.+) interval '1 microsecond');
  return new;
end
$$;

comment on function public.tenir_la_version() is
  'VERS-Q1 : pose updated_at à chaque mise à jour d''une ligne — l''instant de l''horloge, au moins une microseconde de plus que la version remplacée ; ce que l''auteur y écrit est remplacé.';

revoke execute on function public.tenir_la_version() from public, anon, authenticated;

-- ══ 3. Les cinq déclencheurs ══════════
create trigger _version_tenue_par_la_base before update on public.pieces
  for each row execute function public.tenir_la_version();
create trigger _version_tenue_par_la_base before update on public.informations_dossier
  for each row execute function public.tenir_la_version();
create trigger _version_tenue_par_la_base before update on public.emprunts
  for each row execute function public.tenir_la_version();
create trigger _version_tenue_par_la_base before update on public.vehicules
  for each row execute function public.tenir_la_version();
create trigger _version_tenue_par_la_base before update on public.dossiers
  for each row execute function public.tenir_la_version();

-- ══ 4. La garde de fin ══════════
-- Ce que la migration a posé, relu au catalogue : la colonne sur les cinq tables ; la fonction aux droits de l'appelant, le
-- chemin vide, qu'aucun rôle de l'API n'exécute ; un seul déclencheur par table, AVANT la mise à jour, ligne à ligne, sur elle.
do $fin$
begin
  if (select count(*) from pg_attribute a
       where not a.attisdropped and a.attname = 'updated_at' and a.attnotnull and a.atttypid = 'timestamptz'::regtype
         and a.attrelid in ('public.pieces'::regclass, 'public.informations_dossier'::regclass, 'public.emprunts'::regclass,
                            'public.vehicules'::regclass, 'public.dossiers'::regclass)) <> 5 then
    raise exception 'La colonne updated_at manque à l''une des cinq tables.';
  end if;
  if (select count(*) from pg_proc p
       where p.oid = 'public.tenir_la_version()'::regprocedure and not p.prosecdef
         and p.proconfig = array['search_path=""']
         and not has_function_privilege('anon', p.oid, 'execute')
         and not has_function_privilege('authenticated', p.oid, 'execute')) <> 1 then
    raise exception 'La fonction tenir_la_version n''a pas les droits que la migration pose.';
  end if;
  if (select count(*) from pg_trigger t
       where not t.tgisinternal and t.tgname = '_version_tenue_par_la_base' and t.tgtype = 19
         and t.tgfoid = 'public.tenir_la_version()'::regprocedure
         and t.tgrelid in ('public.pieces'::regclass, 'public.informations_dossier'::regclass, 'public.emprunts'::regclass,
                           'public.vehicules'::regclass, 'public.dossiers'::regclass)) <> 5
     or (select count(*) from pg_trigger t where not t.tgisinternal and t.tgfoid = 'public.tenir_la_version()'::regprocedure) <> 5 then
    raise exception 'Les cinq déclencheurs de la version tenue ne sont pas ceux que la migration pose.';
  end if;
end
$fin$;
