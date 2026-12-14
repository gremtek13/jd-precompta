-- LE RETOUR DE LA MIGRATION n° 46, `acces_client_hors_de_l_equipe` (supabase/schema/20261214083443_acces_client_hors_de_l_equipe.sql,
-- en production depuis le 14/12/2026, 315 ; ACCEQ). À COLLER, sur l'accord du cabinet : il RETIRE le déclencheur et la garde
-- (`drop`), ce que l'outil retient. Rien d'autre :
-- aucune ligne, aucun accès, aucune policy ; un accès ouvert pendant que la garde était en base reste tel qu'il est. Après lui, un
-- accès client s'ouvre de nouveau, sous le rôle du service ou le propriétaire, au compte d'une équipe ou d'un super-administrateur
-- (`create-client-access` le refusant toujours en 409). L'ordre : d'abord baisser le drapeau `ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU`
-- (src/lib/accesClientHorsDeLEquipe.ts), puis coller ce retour. Aucune barre oblique inverse.

do $garde$
begin
  if to_regprocedure('public.garder_acces_hors_de_l_equipe()') is null
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.memberships'::regclass
                      and t.tgname = 'memberships_hors_de_l_equipe') then
    raise exception 'La migration acces_client_hors_de_l_equipe n''est pas en base (sa garde ou son déclencheur manque) : rien à retirer.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.garder_acces_hors_de_l_equipe()'))
     is distinct from '8bd056b426699faa593e2334061b29f2' then
    raise exception 'Le retour d''acces_client_hors_de_l_equipe ne se joue pas : la garde n''est plus celle que la 46 a posée (une migration plus récente l''a remplacée) — retirer d''abord celle-là.';
  end if;
end
$garde$;

drop trigger memberships_hors_de_l_equipe on public.memberships;
drop function public.garder_acces_hors_de_l_equipe();
