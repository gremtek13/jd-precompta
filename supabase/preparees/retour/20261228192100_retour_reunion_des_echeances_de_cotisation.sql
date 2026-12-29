-- RETOUR DE 20261228192000_reunion_des_echeances_de_cotisation (COURSES3-Q1 (A), la n° 192, en production depuis le 29/12/2026, 350, collée) — À COLLER (`drop function`),
-- et seulement sur l'accord du cabinet : il retire la fonction `reunir_echeances_de_cotisation`, rien d'autre — aucune donnée,
-- aucune table, aucune policy. Ce qu'il rend : la base d'avant, où « Réunir » passe par deux requêtes du navigateur (la mise à jour
-- de la gardée sur sa version lue, puis `supprimer_echeance_cotisation`), et où deux réunions simultanées qui partagent une échéance
-- peuvent perdre ou doubler sa part (supabase/essais/coursesADeuxSessionsEtendues.sql, C1 et C2). Les réunions déjà faites restent
-- faites. Baisser d'abord `REUNION_DES_ECHEANCES_EN_BASE_PREVUE` (src/lib/reunionDesEcheancesEnBase.ts) : l'onglet Cotisations
-- reprend les deux requêtes d'hier.

do $garde$
begin
  perform set_config('lock_timeout', '3s', true);
  if to_regprocedure('public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)') is null then
    raise exception 'retour_reunion_des_echeances_de_cotisation : la migration reunion_des_echeances_de_cotisation n''est pas en base.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)')) is distinct from 'faad3ec4834e27d7f890786bbbceeb7d' then
    raise exception 'retour_reunion_des_echeances_de_cotisation : la fonction en base n''est plus celle que la migration a posée : relire le retour contre la base.';
  end if;
  if exists (select 1 from pg_depend d where d.refobjid = 'public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)'::regprocedure
               and d.deptype = 'n') then
    raise exception 'retour_reunion_des_echeances_de_cotisation : un objet de la base dépend de la fonction : relire le retour contre la base.';
  end if;
end
$garde$;

drop function public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb);
