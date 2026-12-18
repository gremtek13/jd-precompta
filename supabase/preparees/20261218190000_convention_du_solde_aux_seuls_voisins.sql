-- LA CONVENTION DU SOLDE D'UN RELEVÉ LUE AU CHAÎNAGE DE SES SEULS VOISINS (préparée n° 56 ; REL-BQ1-Q9, posée au cabinet le
-- 18/12/2026). PRÉPARÉE le 18/12/2026, PAS APPLIQUÉE. Le retour :
-- supabase/preparees/retour/20261218190100_retour_convention_du_solde_aux_seuls_voisins.sql ; l'essai :
-- supabase/essais/conventionDuSoldeAuxSeulsVoisins.sql (une réplique, ou la production en une transaction : il ne laisse rien) ; le
-- module dont elle redit la règle : src/lib/couvertureRelue.ts, derrière `CONVENTION_AUX_SEULS_VOISINS_PREVUE`
-- (src/lib/conventionAuxSeulsVoisins.ts), BAISSÉ jusqu'à son application, levé dans le commit qui range ce fichier dans
-- supabase/schema/ ; confrontés par src/lib/conventionDuSoldeAuxSeulsVoisins.test.ts.
--
-- LE DÉFAUT (docs/conceptions/70-releve-rapproche-sans-contrepartie-et-couverture-relue.md, § 6). La n° 55
-- (`convention_du_solde_et_couverture_relue`, 326) lit la convention du solde d'ouverture d'un relevé sans convention gardée au
-- chaînage de son précédent, sinon de ses suivants, sinon de TOUS les chaînages de son compte, quand ils disent la même chose. Ce
-- dernier recours n'est pas local : un relevé importé n'importe où sur le compte, des mois plus tard, y ajoute son chaînage.
--   - Un chaînage contraire (un relevé ouvert le jour où son précédent ferme, après des relevés chaînés au matin) ôte leur
--     convention à des relevés d'avant que rien n'a touché : ils ne se relisent plus (« Mon année » ne les compte plus, l'alerte du
--     chiffre d'affaires se tait ; ici, ils ne perdent rien), et l'attention se tait.
--   - Un premier chaînage en impose une à des relevés d'avant qu'aucun ne datait : un relevé dont le premier jour porte une
--     opération, lu la veille au soir, se dit « ne tient plus », et cette fonction retire son mois — le praticien se voit réclamer de
--     nouveau un relevé de l'an passé, pour un import de cette année.
-- Les deux sont rejoués sur une copie de la réplique à 326 (l'essai, étapes 1 à 4 ; lib/conventionAuxSeulsVoisins.test.ts).
--
-- CE QU'ELLE POSE, rien d'autre : `couverture_du_releve(uuid)` REMPLACÉE, même signature, même définisseur, même `search_path`,
-- mêmes droits (le remplacement les garde), même commentaire. Le corps de la n° 55 au mot près, moins le chaînage du compte : la
-- convention d'un relevé est la gardée, sinon celle du chaînage avec son précédent, sinon celle que ses suivants disent ensemble
-- (« pas la veille au soir » : le matin que disent ses suivants), sinon aucune — un relevé que ses voisins ne datent pas ne se
-- relit pas et ne retire rien, comme un relevé seul. Un import ne change plus que la convention de ses voisins.
--
-- CE QU'ELLE COÛTE. Un relevé que seul le compte datait ne se relit plus : ici, il ne retire jamais un mois (la fonction rend
-- toujours les mois de la n° 55, ou plus, jamais un de plus qu'avant elle) ; dans « Mon année », il ne couvre plus rien. Relevé en
-- production le 18/12/2026, en lecture seule : sur 45 contrôles datés, un seul — le second import de mars 2025 de
-- « Démonstration » (`releve-2025-03-bis.csv`), que son jumeau couvre en entier : aucun mois ne change. Un nouvel import le date
-- (REL-BQ1-Q6 : le fichier ou l'enchaînement la prouvent et la gardent, sinon le cabinet la dit).
--
-- CE QU'ELLE NE CHANGE PAS : ni table, ni colonne, ni policy, ni droit, ni donnée ; la convention gardée, le précédent, la règle
-- du chaînage et la somme relue, mot pour mot ; la règle d'hier d'un mois sans relevé contrôlé ; l'accès (le cabinet du dossier, un
-- accès client qui porte « Dossier », 42501 sinon).
--
-- COMMENT ELLE S'APPLIQUE : PAR L'OUTIL — aucune instruction de retrait ni de vidage, aucune barre oblique inverse ; une fonction
-- remplacée, son corps d'aujourd'hui relu à l'empreinte par la garde de tête ; indépendante des préparées de la chaîne. Le jour de
-- son application, le fichier entre dans supabase/schema/ sous la version que porte sa ligne d'historique, texte inchangé, et le
-- drapeau `CONVENTION_AUX_SEULS_VOISINS_PREVUE` se lève dans le même commit ; les essais qui appellent la fonction se rejouent
-- (conventionDuSoldeAuxSeulsVoisins.sql, conventionDuSoldeEtCouvertureRelue.sql, couvertureDuReleveParCompte.sql,
-- banqueClient.sql, caseDossier.sql, lecturesDuClientResserrees.sql) ; rls.sql n'est pas touché (aucune policy). SON RETOUR passe
-- aussi par l'outil (il rend le corps de la n° 55) : le drapeau se rebaisse d'abord.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
  v_corps text := (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.couverture_du_releve(uuid)'));
begin
  if v_corps = '76d212d379d12db05759647f1114c66c' then
    raise exception 'La migration convention_du_solde_aux_seuls_voisins est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                   and a.attname = 'convention_du_solde' and not a.attisdropped) then
    raise exception 'convention_du_solde_aux_seuls_voisins : la colonne convention_du_solde manque (la n° 55 n''est pas en base) : relire la base.';
  end if;
  -- Les fonctions dont elle suppose le comportement, à l'empreinte de leur corps (les retours chariot écartés), relevées le
  -- 18/12/2026 sur une copie de réplique égale à la production (326) : celle qu'elle remplace (le corps de la n° 55), et les deux
  -- prédicats d'accès qu'elle garde.
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.couverture_du_releve(uuid)', 'd3e5352f10209e09bd6a928ddc7118be'),
    ('public.admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
    ('public.client_du_dossier(uuid, text)', '7f8ce87cbead9e001d58ff19a2466506')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'convention_du_solde_aux_seuls_voisins : une fonction qu''elle suppose n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. La couverture du relevé, la convention lue aux seuls voisins ══════════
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
    ), lus as (
      -- La convention de chaque relevé cohérent, aux dates dans l'ordre : la gardée, sinon celle du chaînage avec ses seuls voisins
      -- (son précédent, sinon ses suivants), jamais celle du reste du compte (REL-BQ1-Q9).
      select j.compte, j.debut, j.fin, j.somme_mouvements,
             coalesce(j.gardee,
                      case when j.propre in ('matin', 'veille_au_soir') then j.propre
                           when j.propre = 'pas_le_soir' then case when s.dite = 'matin' then 'matin' end
                           else s.dite end) as convention
        from jonctions j
        left join par_le_suivant s on s.id = j.id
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
       is distinct from '76d212d379d12db05759647f1114c66c'
     or not (select p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=public']
               and pg_get_function_result(p.oid) = 'date[]'
               and has_function_privilege('authenticated', p.oid, 'execute')
               and has_function_privilege('service_role', p.oid, 'execute')
               and not has_function_privilege('anon', p.oid, 'execute')
               and not exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
             from pg_proc p where p.oid = 'public.couverture_du_releve(uuid)'::regprocedure) then
    raise exception 'convention_du_solde_aux_seuls_voisins : couverture_du_releve n''est pas celle qui vient d''être posée, ou ses droits ont changé.';
  end if;
end
$fin$;
