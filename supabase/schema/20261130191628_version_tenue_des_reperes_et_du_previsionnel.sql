-- LA VERSION TENUE PAR LA BASE, ÉTENDUE AUX REPÈRES DE L'ESTIMATION ET AU PRÉVISIONNEL BANCAIRE (RETVERS-Q1 (A), tranchée le
-- 30/11/2026 à la recommandation : le cabinet a demandé ce jour-là d'avancer en autonomie sur les recommandations) — PRÉPARÉE le
-- 30/11/2026, PAS APPLIQUÉE : elle attend l'accord du cabinet sur sa fiche (RETVERS-migration). Le récit : HISTORIQUE.md,
-- « 30/11/2026 — RETVERS-Q1 : LA VERSION TENUE DES REPÈRES ET DU PRÉVISIONNEL (PRÉPARÉE, PAS APPLIQUÉE) ». Son retour :
-- supabase/preparees/retour/20261130150100_retour_version_tenue_des_reperes_et_du_previsionnel.sql. Son essai :
-- supabase/essais/versionDesReperes.sql (sur une réplique). Le module qui la redit : src/lib/versionDesReperes.ts
-- (`VERSION_DES_REPERES_PREVUE`, baissé), confronté à ce texte par src/lib/versionDesReperes.test.ts.
--
-- LE CONSTAT. VERS-Q1 (`version_tenue_par_la_base`, en production depuis le 30/11/2026, 271) tient `updated_at` sur cinq tables ;
-- le formulaire des informations du dossier, qui les écrivait par un upsert, retient depuis la ligne lue et sa version. Restent
-- cinq upserts que src/lib/misesAJourAvecLeurVersion.test.ts compte encore (`EXCEPTIONS_UPSERTS`) : quatre dans l'Estimation
-- (le repère annuel saisi, le repère calculé, le détail par poste calculé, le poste saisi) et un dans le Financement (le
-- prévisionnel à trois ans). Chacun REMPLACE la ligne de la même clé quand elle existe, la dernière session l'emportant sans un
-- mot : un repère corrigé dans un autre onglet, ou une hypothèse du prévisionnel, disparaît sous l'enregistrement suivant.
-- `references_annuelles` et `references_postes_annuels` n'ont pas de colonne de version ; `previsionnels_bancaires.updated_at`
-- existe, mais c'est le navigateur qui l'écrit (son horloge, à chaque upsert) : elle ne prouve rien.
--
-- CE QU'ELLE POSE.
--   1. `updated_at` sur `references_annuelles` et `references_postes_annuels` (timestamptz, non nulle, l'instant de la migration
--      pour les lignes d'hier, la valeur par défaut pour une insertion) ;
--   2. sur les trois tables, le déclencheur `_version_tenue_par_la_base` de VERS-Q1, AVANT la mise à jour, ligne à ligne, sur la
--      fonction `tenir_la_version()` que VERS-Q1 a posée et qu'aucune ligne d'ici ne change : l'instant de l'horloge, au moins une
--      microseconde de plus que la version remplacée ; ce que l'auteur y écrit (le navigateur, dans le prévisionnel d'hier) est
--      remplacé. Une mise à jour faite par un upsert (`on conflict do update`, le code d'hier) passe par lui aussi.
--
-- CE QUI A ÉTÉ CHERCHÉ, ET CE QUI A ÉTÉ TROUVÉ (relevé le 30/11/2026 sur une copie de la réplique portée à la production du jour,
-- 272) : aucun déclencheur sur ces trois tables — ni garde, ni porte —, donc aucune garde qui comparerait la ligne entière sans
-- mettre `updated_at` à part ; deux fonctions les lisent, `centimes_du_repere_annuel` (un montant, un chiffre d'affaires, un
-- résultat) et `expliquer_variation` (un verrou `for share` sur les repères de l'année d'avant), colonne par colonne : une
-- version tenue ne change rien à ce qu'elles rendent. La garde de tête le revérifie au moment du collage.
--
-- CE QUI A ÉTÉ CHOISI, ET POURQUOI :
--   - la fonction de VERS-Q1, reprise telle quelle, plutôt qu'une seconde : une seule règle de version dans la base, que l'écran
--     lit de la même façon sur les huit tables ;
--   - l'instant plutôt qu'un entier (comme VERS-Q1, option C écartée) : `previsionnels_bancaires` le porte déjà, et le filtre
--     d'égalité de PostgREST le retient comme une autre colonne ;
--   - aucune version à l'insertion : la valeur par défaut la pose, et une restauration réinsère la sienne (une sauvegarde d'avant
--     cette migration ne la porte pas : la valeur par défaut la pose) ;
--   - rien ne change aux écritures d'hier : l'upsert de l'Estimation et du Financement s'écrit comme avant (sa mise à jour passe
--     par le déclencheur, sans refus) ; l'écran ne retient la version qu'avec le drapeau levé.
--
-- CE QU'ELLE NE CHANGE PAS : aucune policy, aucune garde, aucune fonction ; aucun droit. CE QUE LE CLIENT EN VOIT : il lit
-- `references_annuelles` et `references_postes_annuels` de ses dossiers (les policies « membres peuvent lire leurs references… »,
-- et « Ma simulation » les lit par `select('*')`) : il lira aussi la colonne neuve, l'instant de la dernière modification d'un
-- repère par le cabinet (il en lit déjà l'instant de création). `previsionnels_bancaires` reste au cabinet seul. Présenté au
-- cabinet dans la fiche RETVERS-migration.
--
-- À APPLIQUER PAR L'OUTIL : aucune instruction n'y retire quoi que ce soit. L'ORDRE : cette migration ; puis, dans un même
-- commit, le fichier rangé dans l'export sous sa version d'historique, le socle régénéré (`references_annuelles` et
-- `references_postes_annuels` y prennent `updated_at timestamp with time zone default now() not null`, leur dernière colonne,
-- comme `socle.sql` les rend), `updated_at` ajoutée aux types des deux repères (src/lib/types.ts) et le drapeau levé. VERSION
-- PROVISOIRE, HORS DE L'EXPORT. Ni barre oblique inverse, ni retour chariot.

-- ══ 0. La garde de tête ══════════
-- Elle refuse une base où manquerait une des trois tables ; une seconde application ; une base sans la fonction de VERS-Q1, ou
-- dont la fonction n'est plus celle qu'elle suppose (l'empreinte de son corps, les retours chariot d'un collage écartés, relevée
-- le 30/11/2026 sur une copie de la réplique portée à 272) ; un prévisionnel sans sa colonne d'instant ; un déclencheur venu sur
-- ces tables depuis le 30/11/2026 (une garde qui comparerait la ligne entière refuserait toute mise à jour dès que la version
-- bouge, et un nom rangé avant `_version_tenue_par_la_base` jouerait avant elle) — la porte `_acces_avant_les_gardes` seule est
-- admise ; et une fonction de plus qui lirait ces tables, à relire avant.
do $garde$
declare
  v_nombre integer;
begin
  if to_regclass('public.references_annuelles') is null or to_regclass('public.references_postes_annuels') is null
     or to_regclass('public.previsionnels_bancaires') is null then
    raise exception 'references_annuelles, references_postes_annuels ou previsionnels_bancaires manque : relire la base.';
  end if;
  if exists (select 1 from pg_trigger t
              where t.tgname = '_version_tenue_par_la_base'
                and t.tgrelid in ('public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass,
                                  'public.previsionnels_bancaires'::regclass))
     or exists (select 1 from pg_attribute a where not a.attisdropped and a.attname = 'updated_at'
                 and a.attrelid in ('public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass)) then
    raise exception 'La migration version_tenue_des_reperes_et_du_previsionnel est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regprocedure('public.tenir_la_version()') is null then
    raise exception 'La fonction tenir_la_version manque : la migration version_tenue_par_la_base (VERS-Q1, 271) s''applique avant celle-ci.';
  end if;
  if (select count(*) from pg_proc p
       where p.oid = 'public.tenir_la_version()'::regprocedure and not p.prosecdef
         and p.proconfig = array['search_path=""']
         and md5(replace(p.prosrc, chr(13), '')) = 'cc526ba4faec732cbf77debf0bc2f359'
         and not has_function_privilege('anon', p.oid, 'execute')
         and not has_function_privilege('authenticated', p.oid, 'execute')) <> 1 then
    raise exception 'tenir_la_version n''est plus celle que cette migration suppose (empreinte cc526ba4…, aux droits de l''appelant, le chemin vide, qu''aucun rôle de l''API n''exécute) : relire la base.';
  end if;
  if not exists (select 1 from pg_attribute a
                  where a.attrelid = 'public.previsionnels_bancaires'::regclass and a.attname = 'updated_at' and not a.attisdropped
                    and a.attnotnull and a.atttypid = 'timestamptz'::regtype) then
    raise exception 'La colonne updated_at de previsionnels_bancaires manque, ou n''est plus un instant non nul : relire la base.';
  end if;
  if exists (select 1 from pg_trigger t
              where not t.tgisinternal
                and t.tgrelid in ('public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass,
                                  'public.previsionnels_bancaires'::regclass)
                and t.tgname <> '_acces_avant_les_gardes') then
    raise exception 'Un déclencheur est venu sur references_annuelles, references_postes_annuels ou previsionnels_bancaires depuis le 30/11/2026 : vérifier qu''il met updated_at à part et qu''il se range après _version_tenue_par_la_base, puis relire cette garde.';
  end if;
  select count(*) into v_nombre from pg_proc p
   where p.prosrc ~ '(references_annuelles|references_postes_annuels|previsionnels_bancaires)'
     and p.oid is distinct from to_regprocedure('public.centimes_du_repere_annuel(uuid, integer, text, text, text)')
     and p.oid is distinct from to_regprocedure('public.expliquer_variation(uuid, integer, text, text, text, numeric, numeric, text, text, uuid)');
  if v_nombre <> 0 then
    raise exception 'Une fonction de plus lit references_annuelles, references_postes_annuels ou previsionnels_bancaires (% hors des deux relevées le 30/11/2026) : vérifier qu''elle ne compare pas la ligne entière, puis relire cette garde.', v_nombre;
  end if;
end
$garde$;

-- ══ 1. Les deux colonnes neuves ══════════
alter table public.references_annuelles add column updated_at timestamptz not null default now();
alter table public.references_postes_annuels add column updated_at timestamptz not null default now();

comment on column public.references_annuelles.updated_at is
  'La version du repère annuel (RETVERS-Q1), tenue par la base à chaque mise à jour (_version_tenue_par_la_base) : l''Estimation la retient en filtre de ce qu''elle réécrit.';
comment on column public.references_postes_annuels.updated_at is
  'La version du poste d''un repère (RETVERS-Q1), tenue par la base à chaque mise à jour (_version_tenue_par_la_base) : l''Estimation la retient en filtre de ce qu''elle réécrit.';
comment on column public.previsionnels_bancaires.updated_at is
  'La version du prévisionnel (RETVERS-Q1), tenue par la base à chaque mise à jour (_version_tenue_par_la_base) : ce que l''auteur y écrit est remplacé, et le Financement la retient en filtre de ce qu''il réécrit.';

-- ══ 2. Les trois déclencheurs ══════════
create trigger _version_tenue_par_la_base before update on public.references_annuelles
  for each row execute function public.tenir_la_version();
create trigger _version_tenue_par_la_base before update on public.references_postes_annuels
  for each row execute function public.tenir_la_version();
create trigger _version_tenue_par_la_base before update on public.previsionnels_bancaires
  for each row execute function public.tenir_la_version();

-- ══ 3. La garde de fin ══════════
-- Ce que la migration a posé, relu au catalogue : la colonne, instant non nul à valeur par défaut, sur les trois tables ; un
-- seul déclencheur par table, AVANT la mise à jour, ligne à ligne, sur `tenir_la_version()`, et rien d'autre qu'elle ; la
-- fonction de VERS-Q1 sur ses cinq tables et ces trois-ci, huit en tout.
do $fin$
begin
  if (select count(*) from pg_attribute a
       where not a.attisdropped and a.attname = 'updated_at' and a.attnotnull and a.atthasdef
         and a.atttypid = 'timestamptz'::regtype
         and a.attrelid in ('public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass,
                            'public.previsionnels_bancaires'::regclass)) <> 3 then
    raise exception 'La colonne updated_at manque à l''une des trois tables, ou n''y est pas un instant non nul à valeur par défaut.';
  end if;
  if (select count(*) from pg_trigger t
       where not t.tgisinternal and t.tgname = '_version_tenue_par_la_base' and t.tgtype = 19
         and t.tgfoid = 'public.tenir_la_version()'::regprocedure
         and t.tgrelid in ('public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass,
                           'public.previsionnels_bancaires'::regclass)) <> 3
     or exists (select 1 from pg_trigger t
                 where not t.tgisinternal
                   and t.tgrelid in ('public.references_annuelles'::regclass, 'public.references_postes_annuels'::regclass,
                                     'public.previsionnels_bancaires'::regclass)
                   and t.tgname not in ('_version_tenue_par_la_base', '_acces_avant_les_gardes'))
     or (select count(*) from pg_trigger t where not t.tgisinternal and t.tgfoid = 'public.tenir_la_version()'::regprocedure) <> 8 then
    raise exception 'Les trois déclencheurs de la version tenue ne sont pas ceux que la migration pose, ou la fonction ne tient plus huit tables (les cinq de VERS-Q1 et ces trois).';
  end if;
end
$fin$;
