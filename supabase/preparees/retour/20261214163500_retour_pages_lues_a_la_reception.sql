-- RETOUR DE `pages_lues_a_la_reception` (supabase/schema/20261214161447_pages_lues_a_la_reception.sql, appliquée par l'outil le
-- 14/12/2026, en production depuis, 322 ; EXTRACT-PAGES-Q1 (B)) : le compteur des pages lues à la réception, sa garde et ses deux
-- fonctions retirés. À COLLER : il retire une table et des fonctions (« drop »), que l'outil d'application retient ; dans une
-- transaction, sur l'accord du cabinet, APRÈS que les constantes d'extract-piece et de receive-email sont rebaissées
-- (`PAGES_LUES_A_LA_RECEPTION_EN_BASE`, et son jumeau src/lib/pagesLuesALaReception.ts) et les deux fonctions redéployées,
-- extract-piece D'ABORD, puis receive-email (receive-email rebaissée la première, extract-piece levée refuserait en 400 chaque
-- lecture sans dossier : la pièce jointe déposée sans lecture, la photo d'un bordereau stockée au lieu d'être écartée) — sinon
-- chaque lecture de la réception rendrait 503, et la pièce jointe se déposerait sans lecture ; le fichier de la migration quitte
-- alors supabase/schema/. Ce
-- qu'il détruit : le compteur des pages du jour (la réception ne se borne plus qu'en documents, cent par dossier et par jour,
-- comme avant). Aucune autre donnée d'un dossier. La migration se réapplique ensuite telle quelle.
--
-- LA PRÉPARÉE 67 (`pages_rendues_au_refus_d_emblee`, PAGES-Q3) pose sur ce compteur la colonne `pages_rendues` et la fonction
-- `rendre_des_pages`, dont le corps nomme la table sans que le catalogue l'y lie : retiré sous elle, ce retour emporterait la
-- colonne (les pages rendues de chaque jour, sans un mot) et laisserait la fonction orpheline, que ni la 67 ni son retour ne
-- sauraient plus reprendre. Tant qu'elle est en base, il se refuse : le retour de la 67 se colle d'abord (prep-67#1, 01/01/2027).

do $garde$
begin
  if to_regclass('public.pages_du_jour') is null then
    raise exception 'La migration pages_lues_a_la_reception n''est pas en base : rien à retirer.';
  end if;
  if to_regprocedure('public.rendre_des_pages(uuid, date, integer, integer)') is not null
     or exists (select 1 from pg_attribute a where a.attrelid = 'public.pages_du_jour'::regclass and a.attname = 'pages_rendues'
                 and not a.attisdropped) then
    raise exception 'Le retour de pages_lues_a_la_reception ne se joue pas : la préparée 67 (pages_rendues_au_refus_d_emblee) est en base ; jouer d''abord son retour.';
  end if;
  if exists (select 1 from pg_constraint c where c.confrelid = 'public.pages_du_jour'::regclass) then
    raise exception 'Une clé étrangère d''ailleurs cite le compteur des pages : relire la base avant de le retirer.';
  end if;
end
$garde$;

drop function public.regler_des_pages(uuid, date, integer, integer);
drop function public.reserver_des_pages(uuid, integer, integer);
drop table public.pages_du_jour;
drop function public.garder_pages_du_jour();

do $fin$
begin
  if to_regclass('public.pages_du_jour') is not null
     or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                 and p.proname in ('reserver_des_pages', 'regler_des_pages', 'garder_pages_du_jour', 'rendre_des_pages')) then
    raise exception 'Le retour de pages_lues_a_la_reception n''a pas tout retiré.';
  end if;
end
$fin$;
