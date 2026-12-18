-- RETOUR ARRIÈRE de la migration `couverture_du_releve_par_compte` (ligne 26.6, MCB4) : `couverture_du_releve` reprend le
-- corps de la migration `banque_du_client` (10/10/2026) — les mois où le relevé du dossier porte un mouvement, tous comptes
-- confondus. Rien ne se perd (aucune donnée, aucune colonne) ; il s'applique par l'outil, et AVANT le retour de
-- `comptes_bancaires` s'il faut retirer les deux (sinon il reste ce qu'il est : la fonction ne nomme plus la table). Après lui,
-- le mois d'un compte couvre de nouveau le trou d'un autre, côté client.
-- La migration est en production depuis le 12/11/2026 (version 20261112140829) : supabase/schema/20261112140829_couverture_du_releve_par_compte.sql.
do $garde$
begin
  -- Le corps que la migration a posé pour chaque fonction que ce retour remplace, à son empreinte (les retours chariot
  -- écartés) : une migration d'après qui en a repris une verrait sa reprise écrasée par le corps d'hier. Ce retour se refuse
  -- alors ; le retour de la migration d'après se joue d'abord, qui rend ce corps (retoursQuiRemplacentUneFonction.test.ts).
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.couverture_du_releve(uuid)')) is distinct from '31448c136edc143091570bb674456444' then
    raise exception 'Retour de couverture_du_releve_par_compte : public.couverture_du_releve(uuid) n''a plus le corps que la migration a posé — une migration d''après l''a reprise, et ce retour l''écraserait. Rien n''est défait : jouer d''abord le retour de cette migration.';
  end if;
end
$garde$;

create or replace function public.couverture_du_releve(p_dossier_id uuid) returns date[]
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'membre')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  return coalesce((
    select array_agg(m.mois order by m.mois)
      from (select distinct date_trunc('month', l.date::timestamp)::date as mois
              from public.lignes_bancaires l where l.dossier_id = p_dossier_id) m
  ), '{}'::date[]);
end;
$$;

revoke execute on function public.couverture_du_releve(uuid) from public, anon;
grant execute on function public.couverture_du_releve(uuid) to authenticated;
