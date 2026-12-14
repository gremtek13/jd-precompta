-- LES PAGES LUES À LA RÉCEPTION PAR E-MAIL, COMPTÉES EN BASE (EXTRACT-PAGES-Q1 (B), réponse du cabinet du 14/12/2026 sur la
-- recommandation) — PRÉPARÉE le 14/12/2026, PAS APPLIQUÉE (la préparée 49). Son retour :
-- supabase/preparees/retour/20261214163500_retour_pages_lues_a_la_reception.sql. Son essai :
-- supabase/essais/pagesLuesALaReception.sql (EN ATTENTE avant), et le bloc PJ de supabase/essais/rls.sql. Le module qui la redit :
-- src/lib/pagesLuesALaReception.ts, confronté à ce texte par src/lib/pagesLuesALaReception.test.ts. Les constantes, BAISSÉES :
-- `PAGES_LUES_A_LA_RECEPTION_EN_BASE` d'extract-piece et de receive-email.
--
-- LE CONSTAT (relecture adverse d'extract-piece du 12/12/2026). Le plafond des lectures automatiques de la réception par e-mail
-- compte des DOCUMENTS : cent par dossier et par jour de Paris (RECEP-Q1). Textract, lui, facture des PAGES, et un PDF, lu par la
-- voie asynchrone, en porte jusqu'à 3 000 (documentation publique d'AWS, « Set quotas in Amazon Textract Core » : « PDF and TIFF
-- files have a limit of 500 MB in memory and a limit of 3,000 pages » ; une image, lue par la voie synchrone, est une page) ; il
-- les facture même quand la fonction abandonne la lecture. Or quiconque connaît l'adresse de collecte d'un dossier y écrit : au
-- pire, cent PDF de 3 000 pages par jour et par dossier, environ 450 $.
--
-- CE QU'ELLE POSE : `pages_du_jour`, un COMPTEUR par dossier et par jour de Paris, qu'extract-piece écrit SEULE, sous la clé du
-- service, pour les seules lectures de la réception par e-mail (la clé secrète de receive-email, qui lui dit son dossier) ; à
-- l'image du compteur des lectures directes (`lectures_directes_d_extract_piece`, 282) : sous RLS sans policy permissive, aucun
-- droit aux rôles de l'API (`revoke all`), la restrictive `deux_facteurs` sous condition, aucune fonction `security definer` (ni
-- porte `_acces_avant_les_gardes`, ni avertissement des advisors).
--   - `reserver_des_pages(dossier, pire, plafond)` : AVANT Textract, l'avance du PIRE de la lecture — 3 000 pages pour un PDF,
--     une pour une image —, en une instruction (`insert … on conflict … do update … where pages < plafond`) : la ligne du jour se
--     verrouille à la mise à jour, c'est le verrou par dossier. Elle n'est accordée que tant que le compte est sous le plafond, et
--     rend alors le jour de Paris de la réservation ; au plafond, nul, rien n'est compté, et rien ne part chez AWS.
--   - `regler_des_pages(dossier, jour, réservé, lues)` : APRÈS Textract, remplace le pire par les pages que Textract a rendues (un
--     bloc `PAGE` par page : « A document is made from one or more PAGE blocks », même documentation, « Document layout »). Une
--     lecture qui échoue, s'abandonne ou ne rend pas ses pages GARDE son pire : le côté fermé, puisque Textract facture ce qu'il a
--     lu. D'où la borne : chaque lecture en cours compte pour son pire, et une réservation ne s'accorde que sous le plafond — les
--     pages lues un jour pour un dossier ne passent jamais le plafond plus le pire d'UN document, lectures simultanées comprises.
--   - Sa garde : le jour posé par la base ; une ligne qui naît d'une réservation, de 1 à 3 000 pages (23514) ; une mise à jour qui
--     ne change ni de dossier ni de jour, et ne bouge le compte que d'une lecture au plus, 3 000 pages (42501) ; jamais sous zéro
--     (23514) ; la sortie d'un jour passé, ou avec son dossier.
--
-- CE QUI A ÉTÉ CHOISI, ET POURQUOI :
--   - le PIRE réservé avant la lecture, plutôt que les pages comptées après : compter après laisserait deux réceptions simultanées
--     lire chacune un document au-delà du plafond, et une lecture abandonnée (Textract continue, et facture) ne se compterait pas ;
--   - par DOSSIER, comme le plafond de RECEP-Q1 qu'il double sans le remplacer (cent documents, que le modèle de citation coûte
--     aussi) : la dépense que décide un expéditeur se borne à l'adresse de collecte qu'il connaît ;
--   - les lectures directes d'un compte (le dépôt, la relecture du cabinet) restent comptées en documents (EDGE-Q1) : la fiche dit
--     la réception d'abord ;
--   - HORS de la sauvegarde d'un dossier : un compteur du jour ne se restaure pas ; une base rebâtie depuis l'export le rend vide.
--
-- CE QU'ELLE NE CHANGE PAS : aucune fonction d'hier ; l'application n'en lit rien, et ni extract-piece ni receive-email n'en
-- lisent rien tant que leurs constantes sont baissées.
--
-- À APPLIQUER PAR L'OUTIL : aucune instruction n'y retire quoi que ce soit. L'ORDRE : cette migration ; puis, dans un même commit,
-- le fichier rangé dans l'export sous sa version d'historique et les deux constantes levées (avec leur jumeau de l'application) ;
-- receive-email déployée depuis ce commit (elle dit son dossier à une extract-piece qui ne le lit pas encore), PUIS extract-piece
-- (levée, elle refuse une lecture de la clé secrète qui ne dit pas son dossier). Ni barre oblique inverse, ni retour chariot.

-- ══ 0. La garde de tête ══════════
do $garde$
begin
  if to_regclass('public.pages_du_jour') is not null
     or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                 and p.proname in ('reserver_des_pages', 'regler_des_pages', 'garder_pages_du_jour')) then
    raise exception 'La migration pages_lues_a_la_reception est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.dossiers'::regclass and a.attname = 'id' and not a.attisdropped) then
    raise exception 'La colonne dossiers.id, que cette migration cite, manque : relire la base.';
  end if;
end
$garde$;

-- ══ 1. Le compteur des pages lues à la réception ══════════
create table public.pages_du_jour (
  dossier_id uuid not null references public.dossiers (id) on delete cascade,
  jour date not null,
  pages integer not null,
  constraint pages_du_jour_pkey primary key (dossier_id, jour),
  constraint pages_du_jour_pages check (pages between 0 and 2000000)
);

comment on table public.pages_du_jour is
  'Le compteur des pages que Textract lit pour la réception par e-mail (EXTRACT-PAGES-Q1) : par dossier et par jour de Paris, avancé du pire d''une lecture par reserver_des_pages avant Textract, ramené aux pages rendues par regler_des_pages après, sous la clé du service seule. Sous RLS, sans policy permissive, aucun droit aux rôles de l''API. Ni fichier, ni expéditeur.';
comment on column public.pages_du_jour.jour is
  'Le jour de Paris de la réservation, posé par la base (la garde), jamais par l''auteur.';
comment on column public.pages_du_jour.pages is
  'Les pages lues ce jour-là pour ce dossier, plus le pire de chaque lecture en cours, ou abandonnée, ou dont Textract n''a pas rendu les pages.';

alter table public.pages_du_jour enable row level security;
revoke all on public.pages_du_jour from anon, authenticated;

-- Aux droits de l'appelant : la fonction, sous la clé du service.
create function public.garder_pages_du_jour() returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_jour constant date := (now() at time zone 'Europe/Paris')::date;
begin
  if tg_op = 'INSERT' then
    new.jour := v_jour;
    if new.pages is null or new.pages not between 1 and 3000 then
      raise exception 'Le compteur des pages d''un jour naît d''une réservation, de 1 à 3000 pages.' using errcode = '23514';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.dossier_id is distinct from old.dossier_id or new.jour is distinct from old.jour
       or new.pages is null or abs(new.pages - old.pages) > 3000 then
      raise exception 'Le compteur des pages ne bouge que d''une lecture au plus, sous son dossier et son jour.' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.jour < v_jour or not exists (select 1 from public.dossiers d where d.id = old.dossier_id) then
    return old;
  end if;
  raise exception 'Le compteur des pages du jour ne se retire pas : il part avec son dossier, ou le lendemain.' using errcode = '42501';
end
$$;

comment on function public.garder_pages_du_jour() is
  'La garde du compteur des pages lues à la réception (EXTRACT-PAGES-Q1) : le jour posé par la base, une ligne qui naît d''une réservation de 1 à 3000 pages (23514), une mise à jour d''une lecture au plus sous son dossier et son jour (42501), jamais sous zéro (23514), la sortie d''un jour passé ou avec son dossier.';

create trigger pages_du_jour_garde
  before insert or update or delete on public.pages_du_jour
  for each row execute function public.garder_pages_du_jour();

-- La réservation, en une instruction, avant Textract : le jour de Paris de la réservation, ou nul quand le plafond est atteint.
create function public.reserver_des_pages(p_dossier uuid, p_pire integer, p_plafond integer) returns date
language plpgsql
set search_path = public
as $$
declare
  v_jour date;
begin
  if p_dossier is null then
    raise exception 'Dire le dossier dont la lecture se réserve.' using errcode = '22023';
  end if;
  if p_pire is null or p_pire not between 1 and 3000 then
    raise exception 'Le pire d''une lecture tient entre 1 et 3000 pages.' using errcode = '22023';
  end if;
  if p_plafond is null or p_plafond not between 1 and 1000000 then
    raise exception 'Le plafond des pages lues tient entre 1 et 1000000.' using errcode = '22023';
  end if;
  insert into public.pages_du_jour as p (dossier_id, jour, pages)
  values (p_dossier, (now() at time zone 'Europe/Paris')::date, p_pire)
  on conflict (dossier_id, jour) do update set pages = p.pages + p_pire where p.pages < p_plafond
  returning p.jour into v_jour;
  return v_jour;
end
$$;

comment on function public.reserver_des_pages(uuid, integer, integer) is
  'EXTRACT-PAGES-Q1 : réserve le pire d''une lecture (1 à 3000 pages) pour le dossier et le jour de Paris, tant que le compte est sous le plafond ; rend le jour de la réservation, ou nul au plafond (rien n''est alors compté). Au rôle du service seul.';

-- Le règlement, après Textract : le pire remplacé par les pages rendues.
create function public.regler_des_pages(p_dossier uuid, p_jour date, p_reserve integer, p_lues integer) returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_regle boolean;
begin
  if p_dossier is null or p_jour is null then
    raise exception 'Dire le dossier et le jour de la réservation que la lecture règle.' using errcode = '22023';
  end if;
  if p_reserve is null or p_reserve not between 1 and 3000 or p_lues is null or p_lues not between 0 and 3000 then
    raise exception 'Une lecture se règle de 1 à 3000 pages réservées, et de 0 à 3000 pages lues.' using errcode = '22023';
  end if;
  update public.pages_du_jour p set pages = greatest(p.pages - p_reserve + p_lues, 0)
   where p.dossier_id = p_dossier and p.jour = p_jour
  returning true into v_regle;
  return coalesce(v_regle, false);
end
$$;

comment on function public.regler_des_pages(uuid, date, integer, integer) is
  'EXTRACT-PAGES-Q1 : remplace, dans le compte du dossier pour ce jour, le pire réservé d''une lecture par les pages que Textract a rendues ; vrai si le compte a été réglé. Au rôle du service seul.';

-- ══ 2. Les droits d'exécution : au rôle du service seul ══════════
revoke execute on function public.garder_pages_du_jour() from public, anon, authenticated;
revoke execute on function public.reserver_des_pages(uuid, integer, integer) from public, anon, authenticated;
revoke execute on function public.regler_des_pages(uuid, date, integer, integer) from public, anon, authenticated;
grant execute on function public.reserver_des_pages(uuid, integer, integer) to service_role;
grant execute on function public.regler_des_pages(uuid, date, integer, integer) to service_role;

-- ══ 3. La double authentification exigée (C7, second temps), si elle est déjà en base ══════════
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.pages_du_jour as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 4. La garde de fin ══════════
-- Relu au catalogue : la RLS, aucune policy hors de la restrictive ; aucun droit des rôles de l'API ni de PUBLIC (table et
-- colonnes), le DML au rôle du service ; la garde avant les trois écritures, seule ; aucune fonction aux droits du propriétaire,
-- les deux fonctions au rôle du service seul ; la table vide.
do $fin$
declare
  v_fonction regprocedure;
begin
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.pages_du_jour'::regclass) then
    raise exception 'La table pages_du_jour n''a pas sa RLS.';
  end if;
  if exists (select 1 from pg_policy p where p.polrelid = 'public.pages_du_jour'::regclass
              and (p.polpermissive or p.polname <> 'deux_facteurs'))
     or (select count(*) from pg_policy p where p.polrelid = 'public.pages_du_jour'::regclass)
        <> (case when to_regprocedure('public.deux_facteurs_satisfaits()') is null then 0 else 1 end) then
    raise exception 'La table pages_du_jour porte une policy que la migration ne pose pas.';
  end if;
  if exists (select 1
               from (values ('anon'), ('authenticated'), ('public')) r(n)
              cross join (select distinct d.privilege_type from aclexplode(acldefault('r', to_regrole('anon'))) d) p
              where has_table_privilege(r.n, 'public.pages_du_jour', p.privilege_type))
     or exists (select 1 from (values ('anon'), ('authenticated'), ('public')) r(n)
                 cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p(p)
                 where has_any_column_privilege(r.n, 'public.pages_du_jour', p.p))
     or exists (select 1 from (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(p)
                 where not has_table_privilege('service_role', 'public.pages_du_jour', p.p)) then
    raise exception 'Les droits sur pages_du_jour ne sont pas ceux que la migration pose : rien aux rôles de l''API ni à PUBLIC, le DML au rôle du service.';
  end if;
  if (select count(*) from pg_trigger t where t.tgrelid = 'public.pages_du_jour'::regclass and not t.tgisinternal and t.tgtype = 31) <> 1
     or (select count(*) from pg_trigger t where t.tgrelid = 'public.pages_du_jour'::regclass and not t.tgisinternal) <> 1 then
    raise exception 'La table pages_du_jour n''a pas sa seule garde avant les trois écritures.';
  end if;
  foreach v_fonction in array array['public.garder_pages_du_jour()'::regprocedure,
                                    'public.reserver_des_pages(uuid, integer, integer)'::regprocedure,
                                    'public.regler_des_pages(uuid, date, integer, integer)'::regprocedure] loop
    if (select p.prosecdef or not exists (select 1 from unnest(p.proconfig) c where c = 'search_path=public')
         from pg_proc p where p.oid = v_fonction)
       or has_function_privilege('anon', v_fonction, 'execute') or has_function_privilege('authenticated', v_fonction, 'execute')
       or exists (select 1 from pg_proc p cross join lateral aclexplode(p.proacl) a where p.oid = v_fonction and a.grantee = 0) then
      raise exception 'La fonction % n''a pas les droits que la migration pose : aux droits de l''appelant, son chemin fixé, ni à l''anonyme, ni aux connectés, ni à PUBLIC.', v_fonction;
    end if;
  end loop;
  if not has_function_privilege('service_role', 'public.reserver_des_pages(uuid, integer, integer)', 'execute')
     or not has_function_privilege('service_role', 'public.regler_des_pages(uuid, date, integer, integer)', 'execute') then
    raise exception 'Le rôle du service n''exécute pas les deux fonctions du compteur des pages.';
  end if;
  if exists (select 1 from public.pages_du_jour) then
    raise exception 'Le compteur des pages naît vide.';
  end if;
end
$fin$;
