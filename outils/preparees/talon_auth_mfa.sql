-- TALON DE GOTRUE ET DE POSTGREST POUR UNE COPIE DE LA RÉPLIQUE MÈRE (outils/preparees/banc.py ; jamais en production).
--
-- Les fondations de la réplique n'ont ni auth.mfa_factors ni auth.sessions, ni le rôle `authenticator`, que la migration
-- préparée `deux_facteurs_exiges` suppose (sa garde de tête) et que l'essai supabase/essais/deuxFacteurs.sql écrit. Ce
-- talon les pose au minimum :
--   - auth.mfa_factors : les colonnes que la migration lit (user_id, status) et que l'essai écrit (friendly_name), plus
--     l'identifiant, le type et les dates de GoTrue (texte au lieu de ses deux énumérations) ;
--   - auth.sessions : l'identifiant, le compte et les dates ;
--   - le droit du rôle propriétaire de les lire et d'en supprimer (le relevé de la production du 07/11/2026 : postgres
--     SELECT et DELETE sur les deux) ;
--   - le rôle `authenticator`, créé PAR le propriétaire (qui en reçoit l'administration, PostgreSQL 16 et après), sans
--     héritage, comme celui de Supabase ;
--   - le droit du propriétaire de poser `pgrst.db_pre_request` (`grant set on parameter`) : un paramètre que PostgreSQL ne
--     connaît pas encore ne se pose par `alter role … set` qu'en super-utilisateur, ou avec ce droit — ce que la
--     production accorde à postgres par `supautils.privileged_role_allowed_configs` (`pgrst.*`, relevé du 07/11/2026).
-- À jouer par le super-utilisateur, dans chaque base de la copie qui doit recevoir la migration ; idempotent. Le rôle vit
-- dans la grappe : la pré-requête qu'y pose la migration (`alter role … set`, toutes bases) vaut pour TOUTES les bases de
-- la copie — une seconde base ne reçoit la migration qu'après `alter role authenticator reset pgrst.db_pre_request`.
\set ON_ERROR_STOP 1
begin;
create table if not exists auth.mfa_factors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  friendly_name text,
  factor_type text not null default 'totp',
  status text not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
grant select, delete on auth.mfa_factors, auth.sessions to proprietaire;
grant set on parameter pgrst.db_pre_request to proprietaire;
set local role proprietaire;
do $talon$
begin
  if to_regrole('authenticator') is null then
    create role authenticator noinherit login;
  end if;
end
$talon$;
reset role;
commit;
select 'talon' as quoi,
       to_regclass('auth.mfa_factors') is not null as facteurs,
       to_regclass('auth.sessions') is not null as sessions,
       to_regrole('authenticator') is not null as authenticator,
       has_table_privilege('proprietaire', 'auth.mfa_factors', 'SELECT') and has_table_privilege('proprietaire', 'auth.mfa_factors', 'DELETE')
         and has_table_privilege('proprietaire', 'auth.sessions', 'SELECT') and has_table_privilege('proprietaire', 'auth.sessions', 'DELETE') as droits;
