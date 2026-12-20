-- LES PAGES RENDUES D'UNE LECTURE QUE TEXTRACT REFUSE D'EMBLÉE (PAGES-Q3 (B), réponse du cabinet du 20/12/2026, CONTRE la
-- recommandation de la fiche) — PRÉPARÉE le 20/12/2026, PAS APPLIQUÉE (la préparée 67). Son retour :
-- supabase/preparees/retour/20261220151800_retour_pages_rendues_au_refus_d_emblee.sql. Son essai :
-- supabase/essais/pagesRenduesAuRefusDEmblee.sql (EN ATTENTE avant). Le module qui la redit : src/lib/pagesRenduesAuRefusDEmblee.ts,
-- confronté à ce texte par src/lib/pagesRenduesAuRefusDEmblee.test.ts. La constante d'extract-piece, BAISSÉE :
-- `PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE`, et son jumeau de l'application ; src/lib/edgePagesRenduesAuRefusDEmblee.test.ts joue
-- la fonction en HTTP dans les deux états.
--
-- LE CONSTAT (relecture adverse des migrations 315 à 326, 18/12/2026, reproduit sur une copie de la réplique). Le compteur des pages
-- lues à la réception (`pages_lues_a_la_reception`, 322) réserve le pire d'une lecture avant Textract — 3 000 pages pour un PDF —, et
-- une lecture qui échoue le garde. Une pièce jointe que Textract refuse d'emblée garde donc ses 3 000 pages : quatre PDF illisibles
-- envoyés à l'adresse de collecte d'un dossier passent le plafond du jour (10 000 pages), et la lecture automatique du dossier
-- s'arrête jusqu'au lendemain ; avant ce compteur, il fallait cent pièces jointes (RECEP-Q1).
--
-- LA RÉPONSE DU CABINET, (B) : rendre la réservation d'un document que la lecture refuse d'emblée ; la garder sur un abandon en cours
-- de lecture. LE RISQUE QUE LA FICHE NOMMAIT, et pourquoi elle recommandait (A) : aucune page publique d'AWS ne dit si un document
-- refusé est facturé — AWS facture « the number of pages and images processed » (FAQ d'Amazon Textract, « Billing »). Si un refus se
-- facturait, rendre sans borne rouvrirait la dépense que 322 a fermée : cent pièces jointes par jour et par dossier (RECEP-Q1),
-- chacune refusée, rendue, et facturée.
--
-- CE QU'ELLE POSE, pour s'en garder :
--   - `pages_du_jour.pages_rendues` : les pages rendues ce jour-là pour ce dossier, nulles à la naissance de la ligne, qui ne font que
--     croître ; elles restent en base avec leur jour, à confronter jour par jour à la facturation d'AWS (la condition de (A)) ;
--   - `rendre_des_pages(dossier, jour, réservé, plafond)` : sous le verrou de la ligne du jour (la mise à jour), le réservé retiré du
--     compte et ajouté aux pages rendues, tant qu'elles restent sous le plafond des pages rendues que la fonction lui dit ; au-delà,
--     faux, rien ne change, la réservation se garde. D'où la borne : les pages que Textract peut facturer un jour pour un dossier ne
--     passent jamais le plafond des pages lues, plus le pire d'un document, plus le plafond des pages rendues — même si un refus se
--     facturait en entier ;
--   - sa garde, remplacée (le corps de 322, md5 4b91471a…) : une ligne naît sans page rendue (23514) ; les pages rendues ne baissent
--     jamais, n'avancent que d'une réservation au plus (3 000), et le compte baisse alors d'autant, jamais sous zéro (42501).
--
-- CE QUI A ÉTÉ CHOISI, ET POURQUOI :
--   - « D'emblée », au plus étroit : l'appel qui ouvre la lecture la refuse lui-même — StartDocumentTextDetection pour un PDF,
--     DetectDocumentText pour une image —, sous l'une des trois erreurs que la référence de l'API d'Amazon Textract attache au
--     DOCUMENT (« Errors », HTTP 400) : BadDocumentException (« Amazon Textract isn't able to read the document »),
--     UnsupportedDocumentException (« The format of the input document isn't supported »), DocumentTooLargeException (« The
--     document can't be processed because it's too large ») ; un PDF refusé ainsi n'a pas d'identifiant de travail. Tout le reste
--     garde son pire : un travail lancé puis FAILED, ou abandonné à la borne du temps (la lecture a commencé : la réponse du cabinet
--     le dit), le débit (ThrottlingException, LimitExceededException…), une panne, le dépôt sur S3 ;
--   - le plafond des pages rendues, dit par la fonction comme celui des pages lues (322) : 10 000 pages par dossier et par jour, soit
--     trois PDF refusés ; au pire, si un refus se facturait en entier, la dépense d'un dossier un jour doublerait, au lieu de
--     redevenir celle de cent PDF ;
--   - une colonne de la table de 322, pas une table : le même verrou, le même jour, la même sortie ; aucune fonction aux droits du
--     propriétaire, rien aux rôles de l'API, comme 322.
--
-- CE QU'ELLE NE CHANGE PAS : `reserver_des_pages` et `regler_des_pages` ; les lignes d'aujourd'hui (aucune page rendue) ;
-- extract-piece n'en lit rien tant que sa constante est baissée.
--
-- À APPLIQUER PAR L'OUTIL : aucune instruction n'y retire quoi que ce soit. L'ORDRE : cette migration ; puis, dans un même commit, le
-- fichier rangé dans l'export sous sa version d'historique et la constante d'extract-piece levée (avec son jumeau de l'application) ;
-- extract-piece redéployée depuis ce commit (receive-email ne change pas). Son retour se colle AVANT celui de 322. Ni barre oblique
-- inverse, ni retour chariot.

-- ══ 0. La garde de tête ══════════
do $garde$
begin
  if to_regclass('public.pages_du_jour') is null
     or to_regprocedure('public.reserver_des_pages(uuid, integer, integer)') is null
     or to_regprocedure('public.regler_des_pages(uuid, date, integer, integer)') is null
     or to_regprocedure('public.garder_pages_du_jour()') is null then
    raise exception 'La migration pages_lues_a_la_reception (322), que celle-ci suppose, n''est pas en base.';
  end if;
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.pages_du_jour'::regclass and a.attname = 'pages_rendues'
              and not a.attisdropped)
     or to_regprocedure('public.rendre_des_pages(uuid, date, integer, integer)') is not null then
    raise exception 'La migration pages_rendues_au_refus_d_emblee est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.garder_pages_du_jour()'::regprocedure)
     is distinct from '4b91471ad0b1b6b4054dcdc06b80c85e' then
    raise exception 'La garde du compteur des pages n''est plus celle que pose 322 (4b91471a…) : la migration se reprend sur le corps du jour.';
  end if;
  if (select count(*) from pg_trigger t where t.tgrelid = 'public.pages_du_jour'::regclass and not t.tgisinternal
        and t.tgname = 'pages_du_jour_garde' and t.tgenabled = 'O' and t.tgtype = 31
        and t.tgfoid = 'public.garder_pages_du_jour()'::regprocedure) <> 1 then
    raise exception 'La garde du compteur des pages n''est pas posée, active, avant les trois écritures.';
  end if;
end
$garde$;

-- ══ 1. Les pages rendues, dans le compteur du jour ══════════
alter table public.pages_du_jour add column pages_rendues integer not null default 0;
alter table public.pages_du_jour add constraint pages_du_jour_pages_rendues check (pages_rendues between 0 and 2000000);

comment on column public.pages_du_jour.pages_rendues is
  'Les pages rendues ce jour-là pour ce dossier par rendre_des_pages (PAGES-Q3) : le pire réservé d''une lecture que Textract a refusée d''emblée, retiré du compte. Nulles à la naissance de la ligne, elles ne font que croître, sous le plafond que la fonction dit ; elles se confrontent jour par jour à la facturation d''AWS.';

-- La garde : celle de 322, et les pages rendues.
create or replace function public.garder_pages_du_jour() returns trigger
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
    if new.pages_rendues is distinct from 0 then
      raise exception 'Le compteur des pages d''un jour naît sans page rendue : une réservation ne se rend qu''après elle.' using errcode = '23514';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.dossier_id is distinct from old.dossier_id or new.jour is distinct from old.jour
       or new.pages is null or abs(new.pages - old.pages) > 3000 then
      raise exception 'Le compteur des pages ne bouge que d''une lecture au plus, sous son dossier et son jour.' using errcode = '42501';
    end if;
    if new.pages_rendues is null or new.pages_rendues < old.pages_rendues or new.pages_rendues - old.pages_rendues > 3000
       or (new.pages_rendues > old.pages_rendues
           and new.pages <> greatest(old.pages - (new.pages_rendues - old.pages_rendues), 0)) then
      raise exception 'Les pages rendues d''un jour ne baissent jamais, n''avancent que d''une réservation au plus, et le compte baisse alors d''autant.' using errcode = '42501';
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
  'La garde du compteur des pages lues à la réception (EXTRACT-PAGES-Q1, PAGES-Q3) : le jour posé par la base, une ligne qui naît d''une réservation de 1 à 3000 pages et sans page rendue (23514), une mise à jour d''une lecture au plus sous son dossier et son jour (42501), des pages rendues qui ne baissent jamais, n''avancent que d''une réservation au plus et retirent autant du compte (42501), jamais sous zéro (23514), la sortie d''un jour passé ou avec son dossier.';

-- Rendre, après un refus d'emblée de Textract : le réservé retiré du compte, sous le plafond des pages rendues.
create function public.rendre_des_pages(p_dossier uuid, p_jour date, p_reserve integer, p_plafond integer) returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_rendue boolean;
begin
  if p_dossier is null or p_jour is null then
    raise exception 'Dire le dossier et le jour de la réservation qui se rend.' using errcode = '22023';
  end if;
  if p_reserve is null or p_reserve not between 1 and 3000 then
    raise exception 'Une réservation se rend de 1 à 3000 pages.' using errcode = '22023';
  end if;
  if p_plafond is null or p_plafond not between 1 and 1000000 then
    raise exception 'Le plafond des pages rendues tient entre 1 et 1000000.' using errcode = '22023';
  end if;
  update public.pages_du_jour p
     set pages = greatest(p.pages - p_reserve, 0), pages_rendues = p.pages_rendues + p_reserve
   where p.dossier_id = p_dossier and p.jour = p_jour and p.pages_rendues + p_reserve <= p_plafond
  returning true into v_rendue;
  return coalesce(v_rendue, false);
end
$$;

comment on function public.rendre_des_pages(uuid, date, integer, integer) is
  'PAGES-Q3 : rend, dans le compte du dossier pour ce jour, le pire réservé d''une lecture que Textract a refusée d''emblée, tant que les pages rendues de ce jour restent sous le plafond dit ; vrai si la réservation est rendue, faux sinon (elle se garde). Au rôle du service seul.';

-- ══ 2. Les droits d'exécution : au rôle du service seul ══════════
revoke execute on function public.rendre_des_pages(uuid, date, integer, integer) from public, anon, authenticated;
grant execute on function public.rendre_des_pages(uuid, date, integer, integer) to service_role;

-- ══ 3. La garde de fin ══════════
-- Relu au catalogue : les deux corps posés ; la colonne, entière, jamais nulle, nulle à la naissance, sous sa contrainte ; aucun
-- droit des rôles de l'API ni de PUBLIC sur la table ; la fonction aux droits de l'appelant, son chemin fixé, au rôle du service
-- seul ; aucune policy hors de la restrictive de la double authentification ; aucune page rendue.
do $fin$
declare
  v_fonction constant regprocedure := 'public.rendre_des_pages(uuid, date, integer, integer)'::regprocedure;
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.garder_pages_du_jour()'::regprocedure)
       is distinct from 'a3c6cf27a53ac5ffc41c8bf90121a246'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = v_fonction) is distinct from '7da8356a48a7e4685b042f8a2e2fb492' then
    raise exception 'La garde du compteur des pages ou rendre_des_pages n''est pas celle que la migration pose.';
  end if;
  if not exists (select 1 from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                  where a.attrelid = 'public.pages_du_jour'::regclass and a.attname = 'pages_rendues' and not a.attisdropped
                    and a.atttypid = 'integer'::regtype and a.attnotnull and pg_get_expr(d.adbin, d.adrelid) = '0')
     or not exists (select 1 from pg_constraint c where c.conrelid = 'public.pages_du_jour'::regclass
                     and c.conname = 'pages_du_jour_pages_rendues' and c.contype = 'c') then
    raise exception 'La colonne pages_rendues n''est pas celle que la migration pose : un entier, jamais nul, nul à la naissance, sous sa contrainte.';
  end if;
  if exists (select 1
               from (values ('anon'), ('authenticated'), ('public')) r(n)
              cross join (select distinct d.privilege_type from aclexplode(acldefault('r', to_regrole('anon'))) d) p
              where has_table_privilege(r.n, 'public.pages_du_jour', p.privilege_type))
     or exists (select 1 from (values ('anon'), ('authenticated'), ('public')) r(n)
                 cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p(p)
                 where has_any_column_privilege(r.n, 'public.pages_du_jour', p.p)) then
    raise exception 'Un rôle de l''API ou PUBLIC a un droit sur pages_du_jour.';
  end if;
  if (select p.prosecdef or not exists (select 1 from unnest(p.proconfig) c where c = 'search_path=public')
        from pg_proc p where p.oid = v_fonction)
     or has_function_privilege('anon', v_fonction, 'execute') or has_function_privilege('authenticated', v_fonction, 'execute')
     or exists (select 1 from pg_proc p cross join lateral aclexplode(p.proacl) a where p.oid = v_fonction and a.grantee = 0)
     or not has_function_privilege('service_role', v_fonction, 'execute') then
    raise exception 'La fonction rendre_des_pages n''a pas les droits que la migration pose : aux droits de l''appelant, son chemin fixé, au rôle du service seul.';
  end if;
  if exists (select 1 from pg_policy p where p.polrelid = 'public.pages_du_jour'::regclass
              and (p.polpermissive or p.polname <> 'deux_facteurs')) then
    raise exception 'La table pages_du_jour porte une policy que les migrations ne posent pas.';
  end if;
  if exists (select 1 from public.pages_du_jour c where c.pages_rendues <> 0) then
    raise exception 'Aucune page n''est rendue à la pose de la migration.';
  end if;
end
$fin$;
