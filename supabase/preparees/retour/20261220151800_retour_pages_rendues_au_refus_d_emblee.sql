-- RETOUR DE `pages_rendues_au_refus_d_emblee` (supabase/preparees/20261220151700_pages_rendues_au_refus_d_emblee.sql, la préparée
-- 67, PAGES-Q3 (B)) : les pages rendues d'une lecture que Textract refuse d'emblée retirées — la colonne, sa contrainte et
-- `rendre_des_pages` —, et la garde du compteur rendue au corps de 322 (md5 4b91471a…), son commentaire avec elle. À COLLER : il
-- retire une colonne et une fonction (« drop »), que l'outil d'application retient ; dans une transaction, sur l'accord du cabinet,
-- APRÈS que la constante d'extract-piece est rebaissée (`PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE`, et son jumeau
-- src/lib/pagesRenduesAuRefusDEmblee.ts) et extract-piece redéployée — devant une extract-piece levée, chaque refus d'emblée
-- appellerait une fonction absente, que le journal dirait, la réservation gardée : le côté fermé, rien d'autre ne casse. Ce qu'il
-- détruit : les pages rendues de chaque jour (le compte des refus d'emblée, à confronter à la facturation d'AWS : le relever
-- avant, s'il sert). Aucune autre donnée d'un dossier. Il se colle AVANT le retour de 322, qui se refuse tant que `rendre_des_pages`
-- ou la colonne `pages_rendues` est en base. La migration se réapplique ensuite telle quelle.

do $garde$
begin
  if to_regprocedure('public.rendre_des_pages(uuid, date, integer, integer)') is null
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.pages_du_jour'::regclass and a.attname = 'pages_rendues'
                     and not a.attisdropped) then
    raise exception 'La migration pages_rendues_au_refus_d_emblee n''est pas en base : rien à retirer.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.garder_pages_du_jour()'::regprocedure)
       is distinct from 'a3c6cf27a53ac5ffc41c8bf90121a246'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = 'public.rendre_des_pages(uuid, date, integer, integer)'::regprocedure) is distinct from '7da8356a48a7e4685b042f8a2e2fb492' then
    raise exception 'La garde du compteur des pages ou rendre_des_pages n''est plus celle que la migration a posée : relire la base avant le retour.';
  end if;
end
$garde$;

drop function public.rendre_des_pages(uuid, date, integer, integer);

-- La garde de 322, mot pour mot, avant que la colonne qu'elle ne nomme pas s'en aille.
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

alter table public.pages_du_jour drop constraint pages_du_jour_pages_rendues;
alter table public.pages_du_jour drop column pages_rendues;

do $fin$
begin
  if to_regprocedure('public.rendre_des_pages(uuid, date, integer, integer)') is not null
     or exists (select 1 from pg_attribute a where a.attrelid = 'public.pages_du_jour'::regclass and a.attname = 'pages_rendues'
                 and not a.attisdropped)
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.garder_pages_du_jour()'::regprocedure)
          is distinct from '4b91471ad0b1b6b4054dcdc06b80c85e' then
    raise exception 'Le retour de pages_rendues_au_refus_d_emblee n''a pas tout rendu.';
  end if;
end
$fin$;
