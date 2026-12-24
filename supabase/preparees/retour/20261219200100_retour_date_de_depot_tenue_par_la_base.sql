-- LE RETOUR DE LA MIGRATION n° 64, `date_de_depot_tenue_par_la_base` (préparée sous `20261219200000` ; en production depuis le
-- 24/12/2026, collée par le cabinet, 334 : supabase/schema/20261220143000_date_de_depot_tenue_par_la_base.sql).
-- À COLLER, sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire les trois déclencheurs de la tenue de la date
-- de dépôt et leur fonction, rien d'autre — ni table, ni colonne, ni donnée. Ce qu'il rend : la base d'avant, où une date de dépôt
-- fournie à l'insertion se garde telle quelle, et où le cabinet la change par une mise à jour tant que la pièce n'est pas figée.
-- Aucune date ne change : la tenue n'a réécrit que ce qui s'insérait ou se mettait à jour pendant qu'elle était en base, et ces
-- dates restent. Aucune barre oblique inverse.

do $garde$
begin
  if to_regprocedure('public.tenir_la_date_de_creation()') is null
     or (select count(*) from pg_trigger t where t.tgname = '_date_de_depot_tenue_par_la_base' and not t.tgisinternal
          and t.tgrelid in ('public.pieces'::regclass, 'public.documents_divers'::regclass, 'public.piece_commentaires'::regclass)) <> 3 then
    raise exception 'La migration date_de_depot_tenue_par_la_base n''est pas en base, ou pas entière : rien à retirer ainsi.';
  end if;
end
$garde$;

drop trigger _date_de_depot_tenue_par_la_base on public.pieces;
drop trigger _date_de_depot_tenue_par_la_base on public.documents_divers;
drop trigger _date_de_depot_tenue_par_la_base on public.piece_commentaires;
drop function public.tenir_la_date_de_creation();

do $fin$
begin
  if to_regprocedure('public.tenir_la_date_de_creation()') is not null
     or exists (select 1 from pg_trigger t where t.tgname = '_date_de_depot_tenue_par_la_base' and not t.tgisinternal) then
    raise exception 'Garde de fin : la tenue de la date de dépôt est encore en base.';
  end if;
end
$fin$;
