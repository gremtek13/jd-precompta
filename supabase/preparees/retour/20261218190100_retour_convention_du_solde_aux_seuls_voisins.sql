-- LE RETOUR DE LA MIGRATION N° 56 (`convention_du_solde_aux_seuls_voisins`, REL-BQ1-Q9 ;
-- supabase/schema/20261218202731_convention_du_solde_aux_seuls_voisins.sql, appliquée par l'outil le 18/12/2026 sur l'accord du
-- cabinet, REL-BQ1-Q9-migration (A), en production depuis, 327 ; le fichier quitte l'export quand ce retour se joue) : PAR
-- L'OUTIL, sur l'accord du cabinet — il ne retire rien, il rend un corps de fonction. Il se joue AVANT celui de la n° 55, que
-- sa garde retient tant que la fonction n'est pas rendue au corps de la 55.
--
-- AVANT DE L'APPLIQUER : rebaisser `CONVENTION_AUX_SEULS_VOISINS_PREVUE` (src/lib/conventionAuxSeulsVoisins.ts) et mettre
-- l'application en ligne : le module et la base lisent alors de nouveau la même règle, celle de la n° 55.
--
-- CE QU'IL REND : `couverture_du_releve(uuid)` de la n° 55, au mot près (son corps à l'empreinte d3e5352f10209e09bd6a928ddc7118be) : la
-- convention d'un relevé que ses voisins ne datent pas redevient celle que tous les chaînages de son compte disent ensemble. Ni
-- table, ni colonne, ni donnée, ni droit (le remplacement les garde), ni commentaire. CE QU'IL DÉTRUIT : rien.

-- ══ 0. La garde de tête ══════════
do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.couverture_du_releve(uuid)'::regprocedure)
       is distinct from '76d212d379d12db05759647f1114c66c' then
    raise exception 'retour de convention_du_solde_aux_seuls_voisins : couverture_du_releve n''est pas celle que la migration a posée (elle n''est pas en base, ou la fonction a changé depuis) : relire la base.';
  end if;
end
$garde$;

-- ══ 1. La couverture du relevé de la n° 55 ══════════
create or replace function public.couverture_du_releve(p_dossier_id uuid) returns date[]
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'dossier')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  return coalesce((
    with datees as (
      -- Les relevés contrôlés et datés du dossier, cohérents ou non (le chaînage les lit tous), rangés compte par compte comme
      -- lib/suiteDesReleves.ts : par début, fin, identifiant.
      select k.id, k.compte_bancaire_id as compte, k.coherent, k.periode_debut as debut, k.periode_fin as fin,
             k.solde_initial, k.solde_final, k.somme_mouvements, k.convention_du_solde as gardee,
             row_number() over (partition by k.compte_bancaire_id order by k.periode_debut, k.periode_fin, k.id) as rang
        from public.controles_releves_bancaires k
       where k.dossier_id = p_dossier_id and k.periode_debut is not null and k.periode_fin is not null
    ), jonctions as (
      -- Le précédent de chaque relevé (parmi ceux d'avant, le premier qui va le plus loin), et ce que leur chaînage dit.
      select d.id, d.compte, d.coherent, d.debut, d.fin, d.somme_mouvements, d.gardee, p.id as precedent,
             case when p.id is null then 'inconnue'
                  when p.fin = d.debut - 1 then case when p.solde_final = d.solde_initial then 'matin' else 'inconnue' end
                  when p.fin = d.debut then case when p.solde_final = d.solde_initial then 'veille_au_soir' else 'pas_le_soir' end
                  else 'inconnue' end as propre
        from datees d
        left join lateral (
          select a.id, a.fin, a.solde_final from datees a
           where a.compte = d.compte and a.rang < d.rang
           order by a.fin desc, a.rang
           limit 1) p on true
    ), par_le_suivant as (
      -- Ce que les chaînages d'un relevé avec ses suivants disent de lui, quand ils disent la même chose.
      select j.precedent as id, case when count(distinct j.propre) = 1 then min(j.propre) end as dite
        from jonctions j
       where j.precedent is not null and j.propre in ('matin', 'veille_au_soir')
       group by j.precedent
    ), du_compte as (
      -- Ce que tous les chaînages d'un compte disent ensemble, quand ils disent la même chose.
      select j.compte, case when count(distinct j.propre) = 1 then min(j.propre) end as dite
        from jonctions j
       where j.propre in ('matin', 'veille_au_soir')
       group by j.compte
    ), lus as (
      -- La convention de chaque relevé cohérent, aux dates dans l'ordre : la gardée, sinon celle de son chaînage.
      select j.compte, j.debut, j.fin, j.somme_mouvements,
             coalesce(j.gardee,
                      case when j.propre in ('matin', 'veille_au_soir') then j.propre
                           when j.propre = 'pas_le_soir' then case when coalesce(s.dite, c.dite) = 'matin' then 'matin' end
                           else coalesce(s.dite, c.dite) end) as convention
        from jonctions j
        left join par_le_suivant s on s.id = j.id
        left join du_compte c on c.compte = j.compte
       where j.coherent and j.debut <= j.fin
    ), relus as (
      -- Ses jours (du matin du premier, ou du lendemain) et s'il tient : la somme des mouvements de son compte datés de ces
      -- jours, égale à la sienne. Une convention inconnue ne se relit pas.
      select r.compte, r.du, r.fin as au,
             (select coalesce(sum(m.montant), 0) from public.lignes_bancaires m
               where m.compte_bancaire_id = r.compte and m.date >= r.du and m.date <= r.fin) = r.somme_mouvements as tient
        from (select l.compte, l.fin, l.somme_mouvements,
                     case l.convention when 'matin' then l.debut when 'veille_au_soir' then l.debut + 1 end as du
                from lus l) r
       where r.du is not null
    ), perdus as (
      -- Les mois d'un jour qu'un relevé qui ne tient plus couvrait, et qu'aucun relevé du même compte qui tient ne couvre.
      select distinct date_trunc('month', j.jour)::date as mois
        from relus r
        cross join lateral generate_series(r.du::timestamp, r.au::timestamp, interval '1 day') as j(jour)
       where not r.tient
         and not exists (select 1 from relus t where t.tient and t.compte = r.compte and j.jour::date between t.du and t.au)
    )
    select array_agg(m.mois order by m.mois)
      from (select distinct date_trunc('month', l.date::timestamp)::date as mois
              from public.lignes_bancaires l where l.dossier_id = p_dossier_id) m
     where not exists (
       select 1
         from public.comptes_bancaires c
        where c.dossier_id = p_dossier_id
          -- le compte attend un relevé de ce mois : jusqu'à sa clôture,
          and (c.clos_le is null or date_trunc('month', c.clos_le::timestamp)::date >= m.mois)
          -- depuis son ouverture ; sans date, le principal toujours, un autre compte depuis son premier mouvement,
          and (case when c.ouvert_le is not null then date_trunc('month', c.ouvert_le::timestamp)::date <= m.mois
                    when c.principal then true
                    else (select date_trunc('month', min(p.date)::timestamp)::date
                            from public.lignes_bancaires p where p.compte_bancaire_id = c.id) <= m.mois end)
          -- et n'y porte aucun mouvement.
          and not exists (select 1 from public.lignes_bancaires a
                           where a.compte_bancaire_id = c.id
                             and a.date >= m.mois and a.date < (m.mois + interval '1 month')::date)
     )
       -- REL-BQ1-Q2 (A) : ni un mois dont un jour couvert par un relevé contrôlé ne l'est plus.
       and not exists (select 1 from perdus p where p.mois = m.mois)
  ), '{}'::date[]);
end;
$$;

-- ══ 2. La garde de fin ══════════
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.couverture_du_releve(uuid)'::regprocedure)
       is distinct from 'd3e5352f10209e09bd6a928ddc7118be'
     or not (select p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=public']
               and pg_get_function_result(p.oid) = 'date[]'
               and has_function_privilege('authenticated', p.oid, 'execute')
               and has_function_privilege('service_role', p.oid, 'execute')
               and not has_function_privilege('anon', p.oid, 'execute')
               and not exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
             from pg_proc p where p.oid = 'public.couverture_du_releve(uuid)'::regprocedure) then
    raise exception 'retour de convention_du_solde_aux_seuls_voisins : couverture_du_releve n''est pas celle de la n° 55, ou ses droits ont changé.';
  end if;
end
$fin$;
