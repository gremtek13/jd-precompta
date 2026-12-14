-- LES ENVOIS D'E-MAILS RÉSERVÉS EN BASE, ET L'ENVOI À L'ISSUE INCONNUE NOTÉ ET COMPTÉ (MAIL-PLAFOND-Q1 (A) et MAIL-ISSUE-Q1 (A),
-- réponses du cabinet du 14/12/2026 sur la recommandation) — PRÉPARÉE le 14/12/2026, PAS APPLIQUÉE (la préparée 47). Son retour :
-- supabase/preparees/retour/20261214163100_retour_envois_reserves_et_issue_inconnue.sql. Son essai :
-- supabase/essais/envoisReservesEtIssueInconnue.sql (EN ATTENTE avant), et le bloc ER de supabase/essais/rls.sql. Le module qui
-- la redit : src/lib/envoisReserves.ts, confronté à ce texte par src/lib/envoisReserves.test.ts. La constante de send-email,
-- BAISSÉE : `ENVOIS_RESERVES_EN_BASE`.
--
-- LES CONSTATS (relecture adverse de send-email du 12/12/2026). (1) Le plafond de trente e-mails par dossier et par jour de Paris
-- d'un accès client, et de la relance d'une demande (B3BR-Q1), se LIT avant l'envoi — le nombre de lignes du journal du jour — et
-- ne se réserve pas : des envois lancés au même instant lisent tous vingt-neuf, et partent tous. (2) Un envoi dont Resend ne dit
-- pas l'issue (une exception, ou une erreur sans statut connu) a pu partir : l'écran le dit, mais rien ne s'écrit au journal des
-- envois, et rien ne se compte dans le plafond.
--
-- CE QU'ELLE POSE.
--   1. `envois_du_jour` : un COMPTEUR par dossier et par jour de Paris, que send-email écrit SEULE, sous la clé du service, à
--      l'image de celui des lectures directes (`lectures_directes_d_extract_piece`, 282) : sous RLS sans policy permissive, aucun
--      droit aux rôles de l'API (`revoke all`), la restrictive `deux_facteurs` sous condition, aucune fonction `security definer`
--      (ni porte `_acces_avant_les_gardes`, ni avertissement des advisors). `reserver_un_envoi(dossier, plafond)` l'avance d'UN en
--      une instruction (`insert … on conflict … do update … where nombre < plafond`), AVANT l'appel de Resend : la ligne du jour
--      se verrouille à la mise à jour — c'est le verrou par dossier —, et deux envois ensemble ne passent jamais tous deux
--      au-delà. Elle rend le jour de Paris de la réservation, ou nul quand le plafond est atteint (rien n'est alors compté) ; un
--      plafond nul compte sans plafonner : les envois du cabinet, que le plafond ne juge pas, entrent dans le même compte, comme
--      ils entrent aujourd'hui dans le même journal. `rendre_un_envoi(dossier, jour)` défait une réservation quand Resend a
--      REFUSÉ l'e-mail (un refus certain : rien n'est parti). Un envoi parti, ou dont l'issue n'est pas connue, garde la sienne.
--      Sa garde : le jour posé par la base, une ligne qui naît à un (23514) ; une mise à jour qui avance ou recule d'un, sans
--      changer de dossier ni de jour (42501), jamais sous zéro (23514) ; la sortie d'un jour passé, ou avec son dossier.
--   2. `emails_envoyes.issue_inconnue` : vraie sur la ligne du journal d'un envoi dont Resend n'a pas dit l'issue, notée sans
--      identifiant de Resend (une contrainte le tient) ; fausse par défaut, sur toute ligne d'hier et tout envoi parti. La ligne
--      se lit comme toute ligne du journal (le cabinet, et le client « Ventes » pour ses factures, devis et relances).
--
-- CE QUI A ÉTÉ CHOISI, ET POURQUOI :
--   - un COMPTEUR à part plutôt que la ligne du journal posée avant l'envoi : le journal reste ce qu'il dit (un e-mail parti, ou
--     désormais dont l'issue n'est pas connue), ses lecteurs d'hier (« Relancée le … », le journal de l'espace client, la
--     relance d'une demande et sa ligne) ne voient jamais un envoi en cours ni un envoi refusé, et aucun retrait de ligne n'est à
--     écrire ;
--   - le compteur part de zéro le jour où la constante se lève : les e-mails du journal de ce jour-là n'y sont pas (au plus
--     trente envois de plus ce jour-là, une fois) ;
--   - HORS de la sauvegarde d'un dossier : un compteur du jour ne se restaure pas ; une base rebâtie depuis l'export le rend
--     vide, et le plafond du jour repart de zéro (PLAN_DE_REPRISE.md). La colonne du journal, elle, voyage avec sa ligne
--     (`select('*')`).
--
-- CE QU'ELLE NE CHANGE PAS : aucune fonction d'hier ; l'application n'en lit rien, et send-email n'en lit rien tant que sa
-- constante est baissée. Une ligne d'hier du journal garde sa valeur (fausse).
--
-- À APPLIQUER PAR L'OUTIL : aucune instruction n'y retire quoi que ce soit. L'ORDRE : cette migration ; puis, dans un même
-- commit, le fichier rangé dans l'export sous sa version d'historique et la constante levée (avec son jumeau de l'application) ;
-- send-email déployée depuis ce commit. Ni barre oblique inverse, ni retour chariot.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_nombre integer;
begin
  if to_regclass('public.envois_du_jour') is not null
     or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                 and p.proname in ('reserver_un_envoi', 'rendre_un_envoi', 'garder_envois_du_jour'))
     or exists (select 1 from pg_attribute a where a.attrelid = 'public.emails_envoyes'::regclass
                 and a.attname = 'issue_inconnue' and not a.attisdropped) then
    raise exception 'La migration envois_reserves_et_issue_inconnue est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  select count(*) into v_nombre from pg_attribute a
   where not a.attisdropped
     and ((a.attrelid = 'public.dossiers'::regclass and a.attname = 'id')
       or (a.attrelid = 'public.emails_envoyes'::regclass and a.attname in ('dossier_id', 'resend_id', 'created_at')));
  if v_nombre <> 4 then
    raise exception 'Une colonne que cette migration lit manque (dossiers.id, emails_envoyes.dossier_id, resend_id, created_at) : relire la base.';
  end if;
end
$garde$;

-- ══ 1. Le compteur des envois du jour ══════════
create table public.envois_du_jour (
  dossier_id uuid not null references public.dossiers (id) on delete cascade,
  jour date not null,
  nombre integer not null,
  constraint envois_du_jour_pkey primary key (dossier_id, jour),
  constraint envois_du_jour_nombre check (nombre between 0 and 100000)
);

comment on table public.envois_du_jour is
  'Le compteur des e-mails de send-email (MAIL-PLAFOND-Q1) : par dossier et par jour de Paris, avancé d''un par reserver_un_envoi avant l''envoi, reculé d''un par rendre_un_envoi quand Resend refuse, sous la clé du service seule. Sous RLS, sans policy permissive, aucun droit aux rôles de l''API. Ni destinataire, ni objet.';
comment on column public.envois_du_jour.jour is
  'Le jour de Paris de la réservation, posé par la base (la garde), jamais par l''auteur.';
comment on column public.envois_du_jour.nombre is
  'Les envois réservés ce jour-là pour ce dossier : partis, à l''issue inconnue, ou en cours ; un envoi que Resend a refusé en est retiré.';

alter table public.envois_du_jour enable row level security;
revoke all on public.envois_du_jour from anon, authenticated;

-- Aux droits de l'appelant : la fonction, sous la clé du service.
create function public.garder_envois_du_jour() returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_jour constant date := (now() at time zone 'Europe/Paris')::date;
begin
  if tg_op = 'INSERT' then
    new.jour := v_jour;
    if new.nombre is distinct from 1 then
      raise exception 'Le compteur des envois d''un jour naît à un envoi.' using errcode = '23514';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.dossier_id is distinct from old.dossier_id or new.jour is distinct from old.jour
       or new.nombre is null or abs(new.nombre - old.nombre) <> 1 then
      raise exception 'Le compteur des envois n''avance ou ne recule que d''un envoi, sous son dossier et son jour.' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.jour < v_jour or not exists (select 1 from public.dossiers d where d.id = old.dossier_id) then
    return old;
  end if;
  raise exception 'Le compteur des envois du jour ne se retire pas : il part avec son dossier, ou le lendemain.' using errcode = '42501';
end
$$;

comment on function public.garder_envois_du_jour() is
  'La garde du compteur des envois (MAIL-PLAFOND-Q1) : le jour posé par la base, une ligne qui naît à un (23514), une mise à jour qui avance ou recule d''un sous son dossier et son jour (42501), jamais sous zéro (23514), la sortie d''un jour passé ou avec son dossier.';

create trigger envois_du_jour_garde
  before insert or update or delete on public.envois_du_jour
  for each row execute function public.garder_envois_du_jour();

-- La réservation, en une instruction, avant l'envoi : le jour de Paris de la réservation, ou nul quand le plafond est atteint.
create function public.reserver_un_envoi(p_dossier uuid, p_plafond integer) returns date
language plpgsql
set search_path = public
as $$
declare
  v_jour date;
begin
  if p_dossier is null then
    raise exception 'Dire le dossier dont l''envoi se réserve.' using errcode = '22023';
  end if;
  if p_plafond is not null and p_plafond not between 1 and 100000 then
    raise exception 'Le plafond des envois tient entre 1 et 100000, ou se tait.' using errcode = '22023';
  end if;
  insert into public.envois_du_jour as e (dossier_id, jour, nombre)
  values (p_dossier, (now() at time zone 'Europe/Paris')::date, 1)
  on conflict (dossier_id, jour) do update set nombre = e.nombre + 1 where p_plafond is null or e.nombre < p_plafond
  returning e.jour into v_jour;
  return v_jour;
end
$$;

comment on function public.reserver_un_envoi(uuid, integer) is
  'MAIL-PLAFOND-Q1 : réserve un envoi du dossier pour le jour de Paris, sous le plafond donné (nul : compté sans plafond) ; rend le jour de la réservation, ou nul quand le plafond est atteint (rien n''est alors compté). Au rôle du service seul.';

-- Le refus certain de Resend : la réservation se défait (rien n'est parti).
create function public.rendre_un_envoi(p_dossier uuid, p_jour date) returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_rendu boolean;
begin
  update public.envois_du_jour e set nombre = e.nombre - 1
   where e.dossier_id = p_dossier and e.jour = p_jour and e.nombre > 0
  returning true into v_rendu;
  return coalesce(v_rendu, false);
end
$$;

comment on function public.rendre_un_envoi(uuid, date) is
  'MAIL-PLAFOND-Q1 : défait une réservation du dossier pour ce jour, quand Resend a refusé l''e-mail ; vrai si le compteur a reculé. Au rôle du service seul.';

-- ══ 2. L'envoi à l'issue inconnue, noté au journal ══════════
alter table public.emails_envoyes add column issue_inconnue boolean not null default false;
alter table public.emails_envoyes add constraint emails_envoyes_issue_inconnue_sans_resend
  check (not issue_inconnue or resend_id is null);

comment on column public.emails_envoyes.issue_inconnue is
  'MAIL-ISSUE-Q1 : vrai quand Resend n''a pas dit si l''e-mail est parti (une exception, ou une erreur sans statut connu) ; noté sans identifiant de Resend, et compté dans le plafond du jour. Faux pour un e-mail parti, et pour toute ligne d''avant la migration.';

-- ══ 3. Les droits d'exécution : au rôle du service seul ══════════
revoke execute on function public.garder_envois_du_jour() from public, anon, authenticated;
revoke execute on function public.reserver_un_envoi(uuid, integer) from public, anon, authenticated;
revoke execute on function public.rendre_un_envoi(uuid, date) from public, anon, authenticated;
grant execute on function public.reserver_un_envoi(uuid, integer) to service_role;
grant execute on function public.rendre_un_envoi(uuid, date) to service_role;

-- ══ 4. La double authentification exigée (C7, second temps), si elle est déjà en base ══════════
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.envois_du_jour as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 5. La garde de fin ══════════
-- Relu au catalogue : la RLS, aucune policy hors de la restrictive ; aucun droit des rôles de l'API ni de PUBLIC (table et
-- colonnes), le DML au rôle du service ; la garde avant les trois écritures, seule ; aucune fonction aux droits du propriétaire,
-- les deux fonctions au rôle du service seul ; la table vide ; la colonne du journal, non nulle, fausse par défaut, sous sa
-- contrainte.
do $fin$
declare
  v_fonction regprocedure;
begin
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.envois_du_jour'::regclass) then
    raise exception 'La table envois_du_jour n''a pas sa RLS.';
  end if;
  if exists (select 1 from pg_policy p where p.polrelid = 'public.envois_du_jour'::regclass
              and (p.polpermissive or p.polname <> 'deux_facteurs'))
     or (select count(*) from pg_policy p where p.polrelid = 'public.envois_du_jour'::regclass)
        <> (case when to_regprocedure('public.deux_facteurs_satisfaits()') is null then 0 else 1 end) then
    raise exception 'La table envois_du_jour porte une policy que la migration ne pose pas.';
  end if;
  if exists (select 1
               from (values ('anon'), ('authenticated'), ('public')) r(n)
              cross join (select distinct d.privilege_type from aclexplode(acldefault('r', to_regrole('anon'))) d) p
              where has_table_privilege(r.n, 'public.envois_du_jour', p.privilege_type))
     or exists (select 1 from (values ('anon'), ('authenticated'), ('public')) r(n)
                 cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p(p)
                 where has_any_column_privilege(r.n, 'public.envois_du_jour', p.p))
     or exists (select 1 from (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(p)
                 where not has_table_privilege('service_role', 'public.envois_du_jour', p.p)) then
    raise exception 'Les droits sur envois_du_jour ne sont pas ceux que la migration pose : rien aux rôles de l''API ni à PUBLIC, le DML au rôle du service.';
  end if;
  if (select count(*) from pg_trigger t where t.tgrelid = 'public.envois_du_jour'::regclass and not t.tgisinternal and t.tgtype = 31) <> 1
     or (select count(*) from pg_trigger t where t.tgrelid = 'public.envois_du_jour'::regclass and not t.tgisinternal) <> 1 then
    raise exception 'La table envois_du_jour n''a pas sa seule garde avant les trois écritures.';
  end if;
  foreach v_fonction in array array['public.garder_envois_du_jour()'::regprocedure,
                                    'public.reserver_un_envoi(uuid, integer)'::regprocedure,
                                    'public.rendre_un_envoi(uuid, date)'::regprocedure] loop
    if (select p.prosecdef or not exists (select 1 from unnest(p.proconfig) c where c = 'search_path=public')
         from pg_proc p where p.oid = v_fonction)
       or has_function_privilege('anon', v_fonction, 'execute') or has_function_privilege('authenticated', v_fonction, 'execute')
       or exists (select 1 from pg_proc p cross join lateral aclexplode(p.proacl) a where p.oid = v_fonction and a.grantee = 0) then
      raise exception 'La fonction % n''a pas les droits que la migration pose : aux droits de l''appelant, son chemin fixé, ni à l''anonyme, ni aux connectés, ni à PUBLIC.', v_fonction;
    end if;
  end loop;
  if not has_function_privilege('service_role', 'public.reserver_un_envoi(uuid, integer)', 'execute')
     or not has_function_privilege('service_role', 'public.rendre_un_envoi(uuid, date)', 'execute') then
    raise exception 'Le rôle du service n''exécute pas les deux fonctions du compteur des envois.';
  end if;
  if exists (select 1 from public.envois_du_jour) then
    raise exception 'Le compteur des envois naît vide.';
  end if;
  if not exists (select 1 from pg_attribute a
                  where a.attrelid = 'public.emails_envoyes'::regclass and a.attname = 'issue_inconnue' and not a.attisdropped
                    and a.attnotnull and a.atttypid = 'boolean'::regtype
                    and pg_get_expr((select d.adbin from pg_attrdef d where d.adrelid = a.attrelid and d.adnum = a.attnum), a.attrelid) = 'false')
     or not exists (select 1 from pg_constraint c where c.conrelid = 'public.emails_envoyes'::regclass
                     and c.conname = 'emails_envoyes_issue_inconnue_sans_resend' and c.contype = 'c') then
    raise exception 'La colonne emails_envoyes.issue_inconnue n''est pas celle que la migration pose.';
  end if;
end
$fin$;
