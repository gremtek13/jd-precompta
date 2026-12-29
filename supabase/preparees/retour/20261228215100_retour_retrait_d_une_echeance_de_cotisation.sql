-- RETOUR de la n° 215, `retrait_d_une_echeance_de_cotisation` (COURSES3-Q2 (A) et COURSES3-Q3 (A) ; en production depuis le
-- 29/12/2026, 352, collée, rangée dans supabase/schema/) : la fonction
-- `retirer_echeance_de_cotisation(dossier, échéance, version lue, mouvement lu)` retirée, la base rendue à son état d'avant (aucune
-- table, aucune donnée, aucune autre fonction ne change : `supprimer_echeance_cotisation`, qu'elle doublait, est restée en place et
-- reprend le geste « Retirer »).
--
-- À COLLER par le cabinet, dans une transaction (`drop function`, que l'outil retient). Baisser d'abord le drapeau
-- (`RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU`, src/lib/retraitDUneEcheanceEnBase.ts), et le déployer : un écran qui l'appellerait encore,
-- la fonction retirée, verrait son retrait refusé, sans rien retirer.

do $garde$
begin
  perform set_config('lock_timeout', '3s', true);
  if to_regprocedure('public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid)') is null then
    raise exception 'Le retour de retrait_d_une_echeance_de_cotisation n''a rien à retirer : la fonction n''est pas en base.';
  end if;
  -- Le corps que la migration a posé, et lui seul : une fonction remplacée depuis ne se retire pas d'ici.
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid)'::regprocedure)
     is distinct from '3c3ba23f7abd5558ac830cd9c1bde108' then
    raise exception 'La fonction retirer_echeance_de_cotisation n''est plus celle que la migration a posée : relire le retour contre la base.';
  end if;
  -- Rien de persistant ne doit l'appeler : un retrait les casserait.
  if exists (select 1 from pg_depend d
              where d.refobjid = 'public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid)'::regprocedure and d.deptype = 'n') then
    raise exception 'Un objet de la base dépend de retirer_echeance_de_cotisation : le retour ne se joue pas.';
  end if;
end
$garde$;

drop function public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid);
