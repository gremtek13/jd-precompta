-- LE RETOUR DE LA MIGRATION n° 63, `piece_citee_par_une_ecriture_libre_figee` (fiche P3-INTEG, option A1 ; préparée sous
-- `20261219190000` le 19/12/2026 ; en production depuis le 25/12/2026, collée par le cabinet, 335 :
-- supabase/schema/20261220140000_piece_citee_par_une_ecriture_libre_figee.sql). À COLLER, dans une transaction, sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire la garde et son
-- déclencheur, rien d'autre — ni table, ni colonne, ni donnée, ni policy. C'est un RELÂCHEMENT : la pièce qu'une écriture libre
-- figée cite redevient modifiable par l'API (son chemin, son empreinte, sa version lisible, son nom, sa date de dépôt, son
-- déposant), son original redevient retirable du stockage une fois son chemin changé, et sa suppression répond de nouveau
-- l'anglais de la clé étrangère (23503) ; l'écran retient toujours « Supprimer » et « Remplacer le fichier » d'une pièce citée
-- (ELQ8Q1-Q1 (A), RA253-Q3 (A)). Aucun drapeau à baisser. Il se refuse si la garde n'est plus celle que la migration a posée :
-- rien à défaire sans la relire. Aucune barre oblique inverse.

do $garde$
begin
  if to_regprocedure('public.garder_piece_citee_par_une_ecriture_libre_figee()') is null then
    raise exception 'retour_piece_citee_par_une_ecriture_libre_figee : la migration n''est pas en base (ou ce retour est déjà fait) : rien à défaire.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.garder_piece_citee_par_une_ecriture_libre_figee()'::regprocedure) is distinct from 'c6f0caf4cbca581e96cfa0cedb0154cf'
     or (select string_agg(t.tgrelid::regclass::text || ':' || t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
          where t.tgfoid = 'public.garder_piece_citee_par_une_ecriture_libre_figee()'::regprocedure)
        is distinct from 'pieces:pieces_citees_par_une_ecriture_libre_figee' then
    raise exception 'retour_piece_citee_par_une_ecriture_libre_figee : la garde n''est plus celle que la migration a posée : rien à défaire sans la relire.';
  end if;
end
$garde$;

drop trigger pieces_citees_par_une_ecriture_libre_figee on public.pieces;
drop function public.garder_piece_citee_par_une_ecriture_libre_figee();

do $fin$
begin
  if to_regprocedure('public.garder_piece_citee_par_une_ecriture_libre_figee()') is not null
     or exists (select 1 from pg_trigger t where t.tgname = 'pieces_citees_par_une_ecriture_libre_figee' and not t.tgisinternal) then
    raise exception 'Garde de fin : la garde de la pièce citée par une écriture libre figée est encore en base.';
  end if;
end
$fin$;
