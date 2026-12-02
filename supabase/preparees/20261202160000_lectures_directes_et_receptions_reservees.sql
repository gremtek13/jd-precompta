-- LE PLAFOND DES LECTURES DIRECTES D'EXTRACT-PIECE ET LA RÉSERVATION D'UNE PIÈCE JOINTE REÇUE (EDGE-Q1 (A) et EDGE-Q2 (A),
-- réponses du cabinet sur la recommandation) — PRÉPARÉE le 02/12/2026, PAS APPLIQUÉE. Le constat : HISTORIQUE.md, « 02/12/2026 —
-- RELECTURE ADVERSE DES SEIZE EDGE FUNCTIONS AVANT LE PREMIER DOSSIER RÉEL » ; le récit : « 02/12/2026 — EDGE-Q1, EDGE-Q2 ET
-- PATIENT-Q2 ». Son retour : supabase/preparees/retour/20261202160100_retour_lectures_directes_et_receptions_reservees.sql.
-- Son essai : supabase/essais/lecturesDirectesEtReceptionsReservees.sql (joué en production après le collage ; EN ATTENTE
-- avant), et le bloc LR de supabase/essais/rls.sql. Le module qui la redit : src/lib/lecturesDirectesEtReceptions.ts, confronté
-- à ce texte par src/lib/lecturesDirectesEtReceptions.test.ts. Les deux constantes des fonctions, BAISSÉES :
-- `PLAFOND_DES_LECTURES_DIRECTES_EN_BASE` (extract-piece) et `RECEPTIONS_RESERVEES_EN_BASE` (receive-email).
--
-- LES CONSTATS. (1) extract-piece accepte tout compte rattaché — chef, membre, client — et ne reçoit que des octets : aucun
-- plafond ; un compte client l'appelle en boucle hors de l'écran, chaque appel payé par le cabinet (Textract, puis le modèle).
-- (2) Resend rejoue un webhook resté sans réponse ; la recherche du doublon (l'empreinte du fichier) précède la lecture, qui
-- dure plusieurs secondes : un rejeu arrivé pendant que le premier lit encore dépose la même pièce deux fois et paie deux lectures.
--
-- CE QU'ELLE POSE. Deux journaux que les fonctions écrivent SEULES, sous la clé du service, à l'image de celui de l'assistant
-- (ASSIST-Q1, `consommations_de_l_assistant`) : sous RLS sans policy permissive, aucun droit aux rôles de l'API (`revoke all`),
-- la restrictive `deux_facteurs` sous condition ; aucune fonction `security definer` (rien qu'un rôle de l'API atteigne : ni
-- porte `_acces_avant_les_gardes`, ni avertissement des advisors).
--   1. `lectures_directes_d_extract_piece` : un COMPTEUR par compte et par jour de Paris (le compte de la session, sans clé
--      étrangère, comme le journal de l'assistant ; le jour posé par la base, jamais par l'auteur) — jamais une ligne par
--      lecture : le plafond ne lit que le jour, et rien d'autre ne se garde. `compter_une_lecture_directe(compte, plafond)`
--      l'avance d'UN en une instruction (`insert … on conflict … do update … where nombre < plafond`) : deux appels ensemble
--      ne passent jamais tous deux au-delà, la ligne se verrouillant à la mise à jour. Elle rend le nombre du jour, lecture
--      comprise, ou nul quand le plafond est atteint (rien n'est alors compté). Sa garde : le jour posé par la base, une ligne
--      qui naît à un, une mise à jour qui n'avance que d'un, sans changer de compte ni de jour (42501) ; la sortie d'un jour
--      passé seulement (une purge, que rien ne fait encore), jamais celle du jour (le plafond tiendrait moins).
--   2. `receptions_reservees` : une RÉSERVATION par pièce jointe reçue, sous l'EMPREINTE SHA-256 des deux identifiants que
--      Resend lui donne (celle des pièces jointes écartées, jamais les identifiants eux-mêmes, ni l'objet, ni l'expéditeur, ni
--      le nom du fichier), le dossier (la réservation part avec lui), l'instant de la réservation et celui de son achèvement.
--      `reserver_une_reception(dossier, empreinte)` la pose AVANT tout traitement de la pièce jointe (son téléchargement
--      compris) et rend vrai, ou faux quand une réception l'a déjà prise : le rejeu la saute, et rend 200 sans rien refaire.
--      Une réservation que personne n'a achevée et qui a plus de quatre minutes se REPREND (le mur d'une fonction est à
--      150 s : celle qui l'a posée ne tourne plus) — un rejeu après une réception interrompue reprend ce qu'elle n'a pas fini,
--      et le dédoublonnage par l'empreinte du fichier attrape une pièce déposée avant l'interruption.
--      `achever_une_reception(empreinte)` marque la pièce jointe traitée quand son issue est finale (déposée, écartée, déjà au
--      dossier) ; un dépôt échoué laisse la réservation ouverte, qu'un rejeu plus tardif reprend. Sa garde : les instants posés par la base, l'empreinte et le dossier figés, l'achèvement une fois, la reprise
--      d'une réservation morte seulement (42501) ; la sortie avec le dossier, ou d'une réservation de plus de sept jours (Resend
--      cesse de rejouer après moins d'un jour), une purge que rien ne fait encore.
--
-- CE QUI A ÉTÉ CHOISI, ET POURQUOI :
--   - par COMPTE, pas par dossier (la fiche EDGE-Q1 : « un plafond par compte et par jour ») : extract-piece ne reçoit aucun
--     dossier, et lui en faire dire un changerait le contrat de ses quatre appelants pour un plafond qu'un compte contournerait
--     en nommant un autre de ses dossiers. receive-email, qui l'appelle sous la clé secrète, garde son propre plafond par dossier
--     (RECEP-Q1) et ne se compte pas ici ;
--   - une réservation par PIÈCE JOINTE plutôt que par évènement : une réception interrompue au milieu d'un e-mail reprend les
--     pièces jointes qu'elle n'a pas atteintes, et deux réceptions concurrentes du même e-mail se partagent ses pièces jointes
--     sans jamais en lire une deux fois ;
--   - la MÊME migration pour les deux : deux journaux de même forme, un collage, un retour ; chaque fonction garde sa constante ;
--   - HORS de la sauvegarde d'un dossier : un compteur du jour et des réservations de moins d'un jour ne se restaurent pas ;
--     une base rebâtie depuis l'export les rend vides, et le plafond du jour repart de zéro (PLAN_DE_REPRISE.md).
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune fonction d'hier. L'application n'en lit rien ; les fonctions n'en lisent rien
-- tant que leurs constantes sont baissées.
--
-- À APPLIQUER PAR L'OUTIL : aucune instruction n'y retire quoi que ce soit. L'ORDRE : cette migration ; puis, dans un même
-- commit, le fichier rangé dans l'export sous sa version d'historique et les deux constantes levées ; les deux fonctions
-- déployées depuis ce commit. VERSION PROVISOIRE, HORS DE L'EXPORT. Ni barre oblique inverse, ni retour chariot.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_nombre integer;
begin
  if to_regclass('public.lectures_directes_d_extract_piece') is not null or to_regclass('public.receptions_reservees') is not null
     or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                 and p.proname in ('compter_une_lecture_directe', 'reserver_une_reception', 'achever_une_reception',
                                   'garder_lectures_directes_d_extract_piece', 'garder_receptions_reservees')) then
    raise exception 'La migration lectures_directes_et_receptions_reservees est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  select count(*) into v_nombre from pg_attribute a
   where not a.attisdropped and a.attrelid = 'public.dossiers'::regclass and a.attname = 'id';
  if v_nombre <> 1 then
    raise exception 'La colonne dossiers.id que cette migration lit manque : relire la base.';
  end if;
end
$garde$;

-- ══ 1. Le compteur des lectures directes d'extract-piece ══════════
create table public.lectures_directes_d_extract_piece (
  compte uuid not null,
  jour date not null,
  nombre integer not null,
  constraint lectures_directes_d_extract_piece_pkey primary key (compte, jour),
  constraint lectures_directes_d_extract_piece_nombre check (nombre between 1 and 100000)
);

comment on table public.lectures_directes_d_extract_piece is
  'Le compteur des lectures directes d''extract-piece (EDGE-Q1) : par compte et par jour de Paris, avancé d''un par compter_une_lecture_directe seule, sous la clé du service. Sous RLS, sans policy permissive, aucun droit aux rôles de l''API. Aucun texte, aucun dossier.';
comment on column public.lectures_directes_d_extract_piece.compte is
  'Le compte (auth.uid) de la session qui a demandé la lecture, sans clé étrangère : retirer un compte n''efface pas son jour.';
comment on column public.lectures_directes_d_extract_piece.jour is
  'Le jour de Paris de la lecture, posé par la base (la garde), jamais par l''auteur.';

alter table public.lectures_directes_d_extract_piece enable row level security;
revoke all on public.lectures_directes_d_extract_piece from anon, authenticated;

-- Aux droits de l'appelant : la fonction, sous la clé du service.
create function public.garder_lectures_directes_d_extract_piece() returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_jour constant date := (now() at time zone 'Europe/Paris')::date;
begin
  if tg_op = 'INSERT' then
    new.jour := v_jour;
    if new.nombre is distinct from 1 then
      raise exception 'Le compteur d''un jour naît à une lecture.' using errcode = '23514';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.compte is distinct from old.compte or new.jour is distinct from old.jour or new.nombre is distinct from old.nombre + 1 then
      raise exception 'Le compteur des lectures directes n''avance que d''une lecture, sous son compte et son jour.' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.jour < v_jour then
    return old;
  end if;
  raise exception 'Le compteur du jour ne se retire pas : le plafond tiendrait moins.' using errcode = '42501';
end
$$;

comment on function public.garder_lectures_directes_d_extract_piece() is
  'La garde du compteur des lectures directes (EDGE-Q1) : le jour posé par la base, une ligne qui naît à un (23514), une mise à jour qui n''avance que d''un sous son compte et son jour, la sortie d''un jour passé seulement (42501).';

create trigger lectures_directes_d_extract_piece_garde
  before insert or update or delete on public.lectures_directes_d_extract_piece
  for each row execute function public.garder_lectures_directes_d_extract_piece();

-- L'avance d'une lecture, en une instruction : le nombre du jour, lecture comprise, ou nul quand le plafond est atteint.
create function public.compter_une_lecture_directe(p_compte uuid, p_plafond integer) returns integer
language plpgsql
set search_path = public
as $$
declare
  v_nombre integer;
begin
  if p_compte is null then
    raise exception 'Dire le compte dont la lecture se compte.' using errcode = '22023';
  end if;
  if p_plafond is null or p_plafond not between 1 and 100000 then
    raise exception 'Le plafond des lectures directes tient entre 1 et 100000.' using errcode = '22023';
  end if;
  insert into public.lectures_directes_d_extract_piece as l (compte, jour, nombre)
  values (p_compte, (now() at time zone 'Europe/Paris')::date, 1)
  on conflict (compte, jour) do update set nombre = l.nombre + 1 where l.nombre < p_plafond
  returning l.nombre into v_nombre;
  return v_nombre;
end
$$;

comment on function public.compter_une_lecture_directe(uuid, integer) is
  'EDGE-Q1 : avance d''un le compteur du compte pour le jour de Paris, sous le plafond donné ; rend le nombre du jour, lecture comprise, ou nul quand le plafond est atteint (rien n''est compté). Au rôle du service seul.';

-- ══ 2. Les réservations des pièces jointes reçues ══════════
create table public.receptions_reservees (
  empreinte text not null,
  dossier_id uuid not null references public.dossiers (id) on delete cascade,
  reservee_le timestamptz not null default now(),
  achevee_le timestamptz,
  constraint receptions_reservees_pkey primary key (empreinte),
  constraint receptions_reservees_empreinte check (empreinte ~ '^[0-9a-f]{64}$'),
  constraint receptions_reservees_achevee_apres check (achevee_le is null or achevee_le >= reservee_le)
);

comment on table public.receptions_reservees is
  'Les réservations des pièces jointes reçues par e-mail (EDGE-Q2) : une par pièce jointe, sous l''empreinte SHA-256 des deux identifiants que Resend lui donne, posée par reserver_une_reception avant tout traitement, achevée par achever_une_reception ; un rejeu la saute. Écrite sous la clé du service seule ; sous RLS, sans policy permissive, aucun droit aux rôles de l''API. Ni objet, ni expéditeur, ni nom de fichier.';
comment on column public.receptions_reservees.empreinte is
  'L''empreinte SHA-256 (hexadécimale) des deux identifiants Resend de la pièce jointe, celle des pièces jointes écartées ; jamais les identifiants eux-mêmes.';
comment on column public.receptions_reservees.reservee_le is
  'L''instant de la réservation, ou de sa reprise, posé par la base.';
comment on column public.receptions_reservees.achevee_le is
  'L''instant où la pièce jointe a été traitée, quelle qu''en soit l''issue, posé par la base ; nul tant qu''elle ne l''est pas.';

create index receptions_reservees_dossier on public.receptions_reservees (dossier_id);

alter table public.receptions_reservees enable row level security;
revoke all on public.receptions_reservees from anon, authenticated;

create function public.garder_receptions_reservees() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.reservee_le := now();
    new.achevee_le := null;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.empreinte is distinct from old.empreinte or new.dossier_id is distinct from old.dossier_id or old.achevee_le is not null then
      raise exception 'Une réservation ne change ni d''empreinte ni de dossier, et une réception achevée ne se reprend pas.' using errcode = '42501';
    end if;
    -- L'achèvement : l'instant posé par la base, la réservation inchangée.
    if new.achevee_le is not null and new.reservee_le is not distinct from old.reservee_le then
      new.achevee_le := now();
      return new;
    end if;
    -- La reprise d'une réservation morte (plus de quatre minutes, personne ne l'a achevée).
    if new.achevee_le is null and old.reservee_le < now() - interval '4 minutes' then
      new.reservee_le := now();
      return new;
    end if;
    raise exception 'Une réservation ne se reprend que morte (plus de quatre minutes sans achèvement).' using errcode = '42501';
  end if;
  if not exists (select 1 from public.dossiers d where d.id = old.dossier_id) or old.reservee_le < now() - interval '7 days' then
    return old;
  end if;
  raise exception 'Une réservation de moins de sept jours ne se retire pas : elle part avec son dossier.' using errcode = '42501';
end
$$;

comment on function public.garder_receptions_reservees() is
  'La garde des réservations des pièces jointes reçues (EDGE-Q2) : les instants posés par la base ; ni empreinte ni dossier changés, l''achèvement une fois, la reprise d''une réservation morte seulement ; la sortie avec le dossier ou après sept jours (42501).';

create trigger receptions_reservees_garde
  before insert or update or delete on public.receptions_reservees
  for each row execute function public.garder_receptions_reservees();

-- La réservation, avant tout traitement : vrai si cette réception prend la pièce jointe, faux si une autre l'a déjà prise.
create function public.reserver_une_reception(p_dossier uuid, p_empreinte text) returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_prise boolean;
begin
  if p_dossier is null or p_empreinte is null or p_empreinte !~ '^[0-9a-f]{64}$' then
    raise exception 'Dire le dossier et l''empreinte (64 chiffres hexadécimaux) de la pièce jointe à réserver.' using errcode = '22023';
  end if;
  insert into public.receptions_reservees as r (empreinte, dossier_id)
  values (p_empreinte, p_dossier)
  on conflict (empreinte) do update set reservee_le = now()
    where r.achevee_le is null and r.reservee_le < now() - interval '4 minutes' and r.dossier_id = excluded.dossier_id
  returning true into v_prise;
  return coalesce(v_prise, false);
end
$$;

comment on function public.reserver_une_reception(uuid, text) is
  'EDGE-Q2 : réserve une pièce jointe reçue sous son empreinte, avant tout traitement ; vrai si cette réception la prend (neuve, ou morte depuis plus de quatre minutes sans achèvement), faux sinon. Au rôle du service seul.';

create function public.achever_une_reception(p_empreinte text) returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_faite boolean;
begin
  update public.receptions_reservees r set achevee_le = now()
   where r.empreinte = p_empreinte and r.achevee_le is null
  returning true into v_faite;
  return coalesce(v_faite, false);
end
$$;

comment on function public.achever_une_reception(text) is
  'EDGE-Q2 : marque traitée la pièce jointe réservée sous cette empreinte ; vrai si elle l''était encore à achever. Au rôle du service seul.';

-- ══ 3. Les droits d'exécution : au rôle du service seul ══════════
revoke execute on function public.garder_lectures_directes_d_extract_piece() from public, anon, authenticated;
revoke execute on function public.garder_receptions_reservees() from public, anon, authenticated;
revoke execute on function public.compter_une_lecture_directe(uuid, integer) from public, anon, authenticated;
revoke execute on function public.reserver_une_reception(uuid, text) from public, anon, authenticated;
revoke execute on function public.achever_une_reception(text) from public, anon, authenticated;
grant execute on function public.compter_une_lecture_directe(uuid, integer) to service_role;
grant execute on function public.reserver_une_reception(uuid, text) to service_role;
grant execute on function public.achever_une_reception(text) to service_role;

-- ══ 4. La double authentification exigée (C7, second temps), si elle est déjà en base ══════════
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.lectures_directes_d_extract_piece as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
    execute 'create policy deux_facteurs on public.receptions_reservees as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 5. La garde de fin ══════════
-- Relu au catalogue, tout chemin compris : la RLS, aucune policy hors de la restrictive ; aucun droit des rôles de l'API ni de
-- PUBLIC (table et colonnes), le DML au rôle du service ; les gardes avant les trois écritures, aux droits de l'appelant ;
-- aucune fonction aux droits du propriétaire ; les trois fonctions au rôle du service seul ; les tables vides.
do $fin$
declare
  v_table regclass;
  v_fonction regprocedure;
begin
  foreach v_table in array array['public.lectures_directes_d_extract_piece'::regclass, 'public.receptions_reservees'::regclass] loop
    if not (select c.relrowsecurity from pg_class c where c.oid = v_table) then
      raise exception 'La table % n''a pas sa RLS.', v_table;
    end if;
    if exists (select 1 from pg_policy p where p.polrelid = v_table and (p.polpermissive or p.polname <> 'deux_facteurs'))
       or (select count(*) from pg_policy p where p.polrelid = v_table)
          <> (case when to_regprocedure('public.deux_facteurs_satisfaits()') is null then 0 else 1 end) then
      raise exception 'La table % porte une policy que la migration ne pose pas.', v_table;
    end if;
    if exists (select 1
                 from (values ('anon'), ('authenticated'), ('public')) r(n)
                cross join (select distinct d.privilege_type from aclexplode(acldefault('r', to_regrole('anon'))) d) p
                where has_table_privilege(r.n, v_table, p.privilege_type))
       or exists (select 1 from (values ('anon'), ('authenticated'), ('public')) r(n)
                   cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p(p)
                   where has_any_column_privilege(r.n, v_table, p.p))
       or exists (select 1 from (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(p)
                   where not has_table_privilege('service_role', v_table, p.p)) then
      raise exception 'Les droits sur % ne sont pas ceux que la migration pose : rien aux rôles de l''API ni à PUBLIC, le DML au rôle du service.', v_table;
    end if;
    if (select count(*) from pg_trigger t where t.tgrelid = v_table and not t.tgisinternal and t.tgtype = 31) <> 1
       or (select count(*) from pg_trigger t where t.tgrelid = v_table and not t.tgisinternal) <> 1 then
      raise exception 'La table % n''a pas sa seule garde avant les trois écritures.', v_table;
    end if;
    if exists (select 1 from pg_class c where c.oid = v_table and c.reltuples > 0) then
      raise exception 'La table % n''est pas vide.', v_table;
    end if;
  end loop;
  foreach v_fonction in array array['public.garder_lectures_directes_d_extract_piece()'::regprocedure,
                                    'public.garder_receptions_reservees()'::regprocedure,
                                    'public.compter_une_lecture_directe(uuid, integer)'::regprocedure,
                                    'public.reserver_une_reception(uuid, text)'::regprocedure,
                                    'public.achever_une_reception(text)'::regprocedure] loop
    if (select p.prosecdef or not exists (select 1 from unnest(p.proconfig) c where c = 'search_path=public')
         from pg_proc p where p.oid = v_fonction)
       or has_function_privilege('anon', v_fonction, 'execute') or has_function_privilege('authenticated', v_fonction, 'execute')
       or exists (select 1 from pg_proc p cross join lateral aclexplode(p.proacl) a where p.oid = v_fonction and a.grantee = 0) then
      raise exception 'La fonction % n''a pas les droits que la migration pose : aux droits de l''appelant, son chemin fixé, ni à l''anonyme, ni aux connectés, ni à PUBLIC.', v_fonction;
    end if;
  end loop;
  if not has_function_privilege('service_role', 'public.compter_une_lecture_directe(uuid, integer)', 'execute')
     or not has_function_privilege('service_role', 'public.reserver_une_reception(uuid, text)', 'execute')
     or not has_function_privilege('service_role', 'public.achever_une_reception(text)', 'execute') then
    raise exception 'Le rôle du service n''exécute pas les trois fonctions des journaux.';
  end if;
  if exists (select 1 from public.lectures_directes_d_extract_piece) or exists (select 1 from public.receptions_reservees) then
    raise exception 'Les journaux naissent vides.';
  end if;
end
$fin$;
