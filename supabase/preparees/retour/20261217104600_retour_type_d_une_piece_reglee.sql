-- LE RETOUR DE LA MIGRATION n° 54, `type_d_une_piece_reglee` (PIECETYPEQ1-Q1 (A) ; supabase/schema/20261217170000_type_d_une_piece_reglee.sql,
-- appliquée par l'outil le 17/12/2026, en production depuis, 325 ; préparée sous `20261217104500`, le fichier quitte l'export
-- quand ce retour se joue). À COLLER, dans une transaction, sur l'accord
-- du cabinet (le mot qui retire retient l'outil) : il retire la garde et son déclencheur, rien d'autre — ni table, ni colonne, ni
-- donnée, ni policy. C'est un RELÂCHEMENT : le type d'une pièce rapprochée, réglée par la part d'un virement groupé ou payée par
-- la caisse change de nouveau par l'API ; seul l'écran (la fiche d'une pièce, `refusDuTypeDUnePieceReglee`) le refuse, et la
-- garde de la caisse retient encore ce qu'elle retenait (une pièce payée reste d'achat ou de vente). Aucun drapeau à baisser.
-- Il se refuse si la garde n'est plus celle que la migration a posée : rien à défaire sans la relire. Aucune barre oblique inverse.

do $garde$
begin
  if to_regprocedure('public.garder_type_d_une_piece_reglee()') is null then
    raise exception 'retour_type_d_une_piece_reglee : la migration n''est pas en base (ou ce retour est déjà fait) : rien à défaire.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.garder_type_d_une_piece_reglee()'::regprocedure) is distinct from '0a7397a70f2458f72d05ae39ffabc20a'
     or (select string_agg(t.tgrelid::regclass::text || ':' || t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
          where t.tgfoid = 'public.garder_type_d_une_piece_reglee()'::regprocedure)
        is distinct from 'pieces:pieces_reglees_gardent_leur_type' then
    raise exception 'retour_type_d_une_piece_reglee : la garde n''est plus celle que la migration a posée : rien à défaire sans la relire.';
  end if;
end
$garde$;

drop trigger pieces_reglees_gardent_leur_type on public.pieces;
drop function public.garder_type_d_une_piece_reglee();

do $fin$
begin
  if to_regprocedure('public.garder_type_d_une_piece_reglee()') is not null
     or exists (select 1 from pg_trigger t where t.tgname = 'pieces_reglees_gardent_leur_type' and not t.tgisinternal) then
    raise exception 'Garde de fin : la garde de la pièce réglée qui garde son type est encore en base.';
  end if;
end
$fin$;
