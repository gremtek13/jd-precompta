-- LE RETOUR DE LA MIGRATION N° 55 (`convention_du_solde_et_couverture_relue`, REL-BQ1-Q2 et Q3 ;
-- supabase/schema/20261218152118_convention_du_solde_et_couverture_relue.sql, appliquée par l'outil le 18/12/2026, en production
-- depuis, 326 ; le fichier quitte l'export quand ce retour se joue) : À COLLER dans l'éditeur SQL de Supabase, dans une
-- transaction, avec sa ligne d'historique (le mot qui retire la colonne retient l'outil), sur l'accord du cabinet.
--
-- AVANT DE COLLER : rebaisser `COUVERTURE_RELUE_PREVUE` (src/lib/couvertureRelue.ts) et mettre l'application en ligne. Levé, le
-- drapeau fait lire et écrire la colonne par l'import et par les lectures de la couverture : la colonne partie, chacune de ces
-- requêtes échouerait (l'import ne garderait plus le contrôle de son relevé, « Mon année » se tairait). Baissé, rien ne la nomme.
--
-- CE QU'IL DÉTRUIT : la colonne `controles_releves_bancaires.convention_du_solde`, et avec elle chaque convention gardée depuis
-- l'application — prouvée par un fichier, prouvée par l'enchaînement avec le relevé précédent du compte (REL-BQ1-Q6 (A)), ou
-- dite par le cabinet à l'import. Les contrôles eux-mêmes restent (leurs soldes, leur somme, leur période) ; une convention
-- perdue se relit au chaînage des soldes quand le drapeau se relève avec la préparée, et un relevé seul sur son compte ne la dit
-- plus. Rien d'autre : ni policy, ni droit, ni donnée d'une autre table.
--
-- CE QU'IL REND : `couverture_du_releve(uuid)` d'hier, au mot près (le corps de `lectures_du_client_resserrees`, B6c, à
-- l'empreinte 6644243629fc7c29f678237ff66a5158) et son commentaire : « reste à envoyer » redit les mois des mouvements, sans
-- relire les relevés contrôlés. Le remplacement garde les droits de la fonction.

-- ══ 0. La garde de tête ══════════
do $garde$
begin
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                   and a.attname = 'convention_du_solde' and not a.attisdropped) then
    raise exception 'La migration convention_du_solde_et_couverture_relue n''est pas en base : rien à défaire.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.couverture_du_releve(uuid)'::regprocedure)
       is distinct from 'd3e5352f10209e09bd6a928ddc7118be' then
    raise exception 'retour de convention_du_solde_et_couverture_relue : couverture_du_releve n''est plus celle que la migration a posée : relire la base.';
  end if;
end
$garde$;

-- ══ 1. La couverture d'hier ══════════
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
  ), '{}'::date[]);
end;
$$;

comment on function public.couverture_du_releve(uuid) is
  'Les mois (premier jour) où le relevé du dossier porte au moins un mouvement, sans montant ni libellé. Lisible par le cabinet et par un accès client qui porte « Dossier » (étape B6c) ; refuse (42501) tout autre appelant.';

-- ══ 2. La colonne part, sa contrainte avec elle ══════════
alter table public.controles_releves_bancaires drop column convention_du_solde;

-- ══ 3. La garde de fin ══════════
do $fin$
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
               and a.attname = 'convention_du_solde' and not a.attisdropped)
     or exists (select 1 from pg_constraint c where c.conrelid = 'public.controles_releves_bancaires'::regclass
                  and c.conname = 'controles_releves_bancaires_convention_du_solde') then
    raise exception 'retour de convention_du_solde_et_couverture_relue : la colonne ou sa contrainte est restée.';
  end if;
  if not (select md5(replace(p.prosrc, chr(13), '')) = '6644243629fc7c29f678237ff66a5158'
               and p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=public']
               and has_function_privilege('authenticated', p.oid, 'execute')
               and has_function_privilege('service_role', p.oid, 'execute')
               and not has_function_privilege('anon', p.oid, 'execute')
               and not exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
             from pg_proc p where p.oid = 'public.couverture_du_releve(uuid)'::regprocedure) then
    raise exception 'retour de convention_du_solde_et_couverture_relue : couverture_du_releve n''est pas celle d''hier, ou ses droits ont changé.';
  end if;
end
$fin$;
