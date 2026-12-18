-- LA CONVENTION DU SOLDE D'OUVERTURE GARDÉE AVEC LE CONTRÔLE D'UN RELEVÉ, ET LA COUVERTURE DU RELEVÉ RELUE EN BASE (préparée
-- n° 55 ; décisions du cabinet du 17/12/2026, toutes à la recommandation : REL-BQ1-Q2 (A) « Oui, par une migration préparée après le
-- module de lecture, à présenter avant d'être appliquée » ; REL-BQ1-Q3 (A) « une information gardée avec le contrôle, dans la
-- migration que vous avez demandée ; l'import vous la demande seulement quand le fichier ne la prouve pas. Le drapeau ne se lève pas
-- avant » ; REL-BQ1-Q5 (A) « Avec la migration, dans le même commit »). PRÉPARÉE le 17/12/2026, PAS APPLIQUÉE.
-- Le retour : supabase/preparees/retour/20261217180100_retour_convention_du_solde_et_couverture_relue.sql ; l'essai :
-- supabase/essais/conventionDuSoldeEtCouvertureRelue.sql (une réplique, ou la production en une transaction : il ne laisse rien) ;
-- le module dont elle redit la règle : src/lib/couvertureRelue.ts (REL-BQ1 (A), la couverture relue à la lecture), confronté à ce
-- texte par src/lib/conventionDuSoldeEtCouvertureRelue.test.ts. Le drapeau de l'application, `COUVERTURE_RELUE_PREVUE`, reste
-- BAISSÉ jusqu'à son application : il se lève dans le commit qui range ce fichier dans supabase/schema/ (REL-BQ1-Q5 (A)).
--
-- LA RÈGLE (docs/conceptions/70-releve-rapproche-sans-contrepartie-et-couverture-relue.md, § 2). Le contrôle d'un relevé se juge
-- une fois, à l'import : `coherent` dit que le solde d'ouverture plus les mouvements du fichier font le solde de clôture, et
-- `somme_mouvements` garde la somme de ces mouvements. Un mouvement retiré ou ajouté ensuite dans sa période laissait le mois
-- « couvert ». À la lecture, un contrôle cohérent et daté TIENT quand la somme des mouvements de son compte datés de sa période,
-- lue sous la convention de son solde d'ouverture — le MATIN de `periode_debut` (le relevé porte les mouvements de ce jour) ou la
-- VEILLE AU SOIR (« solde au 31/12 » en tête du relevé de janvier : ses jours commencent le lendemain) —, égale encore sa somme.
--
-- LE DÉFAUT. La convention ne se lisait qu'au chaînage des soldes (lib/couvertureRelue.ts, `conventionsDesSoldes`) : un relevé
-- seul sur son compte ne la disait pas, et le premier mois importé d'un dossier neuf se serait dit « non couvert ». Et la
-- couverture que lit le praticien (« reste à envoyer », l'accueil et « Mes pièces », par `couverture_du_releve`) ne suivait pas le
-- module : ouvrir l'un sans l'autre aurait fait dire « non couvert » d'un côté et « rien à envoyer » de l'autre (REL-BQ1-Q5).
--
-- CE QU'ELLE POSE, rien d'autre :
--   (1) la colonne `controles_releves_bancaires.convention_du_solde`, nullable, 'matin' ou 'veille_au_soir' (une contrainte de
--       valeurs ; nulle : un contrôle d'avant, ou un import dont le cabinet a répondu « je ne sais pas ») ; elle s'écrit par le chemin
--       d'écriture du contrôle (l'upsert de l'import, `enregistrerControleReleve`, sous la policy du cabinet du dossier) et se
--       remplace avec lui ; rien ne fige un contrôle (aucune garde sur cette table), rien ne la fige donc. Aucune donnée n'est
--       écrite : les contrôles d'avant restent nuls, et la lecture les relit au chaînage, ce qu'elle sait prouver ;
--   (2) `couverture_du_releve(uuid)` REMPLACÉE, même signature, même définisseur, même `search_path`, mêmes droits (le
--       remplacement les garde) : les mois d'hier (ceux où le relevé du dossier porte un mouvement, chaque compte qui l'attend y
--       portant le sien), MOINS les mois d'un jour PERDU — un jour qu'un relevé qui ne tient plus couvrait, et qu'aucun relevé du
--       même compte qui tient ne couvre. La convention d'un relevé est la gardée, sinon celle du chaînage, la règle du module mot
--       pour mot : le précédent (parmi les relevés datés d'avant, rangés par début, fin, identifiant, le premier qui va le plus
--       loin) ferme la veille du premier jour sur le solde d'ouverture : le matin ; le jour même sur ce solde : la veille au soir ;
--       le jour même sur un autre : pas la veille au soir ; sinon celle que dit son suivant, sinon celle que tous les chaînages du
--       compte disent ensemble. Un relevé dont la convention reste inconnue ne se relit pas : il ne perd rien, comme un mois sans
--       relevé contrôlé (le module le dit « convention inconnue », jamais « ne tient plus »). Un relevé incohérent, ou sans ses deux
--       dates, ne couvrait déjà rien : il ne perd rien.
-- Un mois sans relevé contrôlé garde la règle d'hier (des mouvements, aucun compte attendu sans le sien) : la couverture ne devient
-- pas « relevés contrôlés seulement », ce qui réclamerait au praticien chaque mois d'un relevé importé sans ses soldes.
--
-- PARITÉ AVEC LE MODULE. Les sommes en centimes exacts (`numeric(12,2)` des deux côtés), les dates civiles, l'ordre des
-- identifiants (uuid, l'ordre de leur texte), le solde comparé au centime : ce que `conventionsDesSoldes` et `relireLesControles`
-- calculent. Le module dit les relevés qui ne tiennent plus (l'onglet Banque et l'attention `releves-qui-ne-tiennent-plus`) ; la
-- fonction en tire les mois à réclamer. Deux relevés qui se recouvrent se jugent chacun seul, sur tous les mouvements de son compte.
--
-- CE QU'ELLE NE CHANGE PAS : ni policy (la lecture du client « Banque », `controles_releves_bancaires_lecture_banque`, lit la ligne
-- entière, la colonne neuve comprise : une information de même nature que le solde d'ouverture qu'il lit déjà ; aucune écriture
-- ne s'ouvre au client), ni droit, ni table, ni donnée ; la fonction ne rend toujours que des dates, à qui elle les rendait (le
-- cabinet du dossier, un accès client qui porte « Dossier ») ; aucun mois n'y entre qui n'y était hier. Les mouvements, les
-- comptes et les contrôles se lisent comme hier, hors de la RLS (définisseur), sans rien en rendre d'autre que des mois.
--
-- LA CHARGE. Les relevés d'un dossier se rangent une fois par compte ; chaque relevé lit sa somme sur l'index du compte des
-- mouvements ; les jours ne se déroulent que pour un relevé qui ne tient plus.
--
-- COMMENT ELLE S'APPLIQUE : PAR L'OUTIL — aucune instruction de retrait ni de vidage, aucune barre oblique inverse ; une fonction
-- remplacée, son corps d'aujourd'hui relu à l'empreinte par la garde de tête ; indépendante des préparées de la chaîne. Le jour de
-- son application, le fichier entre dans supabase/schema/ sous la version que porte sa ligne d'historique, texte inchangé, et le
-- drapeau `COUVERTURE_RELUE_PREVUE` se lève dans le même commit ; conventionDuSoldeEtCouvertureRelue.sql,
-- couvertureDuReleveParCompte.sql, banqueClient.sql, caseDossier.sql et lecturesDuClientResserrees.sql se rejouent ; rls.sql
-- n'est pas touché (aucune policy). SON RETOUR se colle (le mot qui retire la colonne retient l'outil) : le drapeau se rebaisse
-- d'abord, puis la fonction d'hier revient et la colonne part, avec les conventions gardées depuis.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
               and a.attname = 'convention_du_solde' and not a.attisdropped) then
    raise exception 'La migration convention_du_solde_et_couverture_relue est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les colonnes qu'elle lit : le contrôle d'un relevé, ses mouvements, ses comptes (la règle d'hier).
  select string_agg(c.tab || '.' || c.col, ', ') into v_f from (values
    ('public.controles_releves_bancaires', 'dossier_id'), ('public.controles_releves_bancaires', 'compte_bancaire_id'),
    ('public.controles_releves_bancaires', 'coherent'), ('public.controles_releves_bancaires', 'periode_debut'),
    ('public.controles_releves_bancaires', 'periode_fin'), ('public.controles_releves_bancaires', 'solde_initial'),
    ('public.controles_releves_bancaires', 'solde_final'), ('public.controles_releves_bancaires', 'somme_mouvements'),
    ('public.lignes_bancaires', 'dossier_id'), ('public.lignes_bancaires', 'compte_bancaire_id'),
    ('public.lignes_bancaires', 'date'), ('public.lignes_bancaires', 'montant'),
    ('public.comptes_bancaires', 'dossier_id'), ('public.comptes_bancaires', 'principal'),
    ('public.comptes_bancaires', 'ouvert_le'), ('public.comptes_bancaires', 'clos_le')
  ) as c(tab, col)
  where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass(c.tab) and a.attname = c.col and not a.attisdropped);
  if v_f is not null then
    raise exception 'convention_du_solde_et_couverture_relue : une colonne qu''elle lit manque (%) : relire la base.', v_f;
  end if;
  -- Des montants au centime, comparés exactement : la somme d'un relevé et le chaînage de ses soldes le supposent.
  select string_agg(c.tab || '.' || c.col, ', ') into v_f from (values
    ('public.controles_releves_bancaires', 'solde_initial'), ('public.controles_releves_bancaires', 'solde_final'),
    ('public.controles_releves_bancaires', 'somme_mouvements'), ('public.lignes_bancaires', 'montant')
  ) as c(tab, col)
  where (select format_type(a.atttypid, a.atttypmod) from pg_attribute a
          where a.attrelid = to_regclass(c.tab) and a.attname = c.col and not a.attisdropped) is distinct from 'numeric(12,2)';
  if v_f is not null then
    raise exception 'convention_du_solde_et_couverture_relue : un montant n''est plus au centime (%) : relire la migration.', v_f;
  end if;
  -- Les fonctions dont elle suppose le comportement, à l'empreinte de leur corps (les retours chariot écartés), relevées le
  -- 17/12/2026 sur une copie de réplique égale à la production (324, et 325 avec la préparée 54, qui n'y touche pas) : celle
  -- qu'elle remplace, et les deux prédicats d'accès qu'elle garde.
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.couverture_du_releve(uuid)', '6644243629fc7c29f678237ff66a5158'),
    ('public.admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
    ('public.client_du_dossier(uuid, text)', '7f8ce87cbead9e001d58ff19a2466506')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'convention_du_solde_et_couverture_relue : une fonction qu''elle suppose n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. La convention du solde d'ouverture, gardée avec le contrôle ══════════
alter table public.controles_releves_bancaires add column convention_du_solde text
  constraint controles_releves_bancaires_convention_du_solde check (convention_du_solde in ('matin', 'veille_au_soir'));
comment on column public.controles_releves_bancaires.convention_du_solde is
  'REL-BQ1-Q3 (A), préparée n° 55 : la date du solde d''ouverture du relevé — ''matin'' (le solde d''avant les mouvements de periode_debut, que le relevé porte) ou ''veille_au_soir'' (le solde du soir de periode_debut, le relevé commençant le lendemain) ; prouvée par le fichier (une opération datée de son premier jour) ou dite par le cabinet à l''import ; nulle, la lecture la tire du chaînage des soldes (src/lib/couvertureRelue.ts).';

-- ══ 2. La couverture du relevé, relue ══════════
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
comment on function public.couverture_du_releve(uuid) is
  'Les mois (premier jour) où le relevé du dossier porte au moins un mouvement, sans montant ni libellé, hors des mois d''un jour qu''un relevé contrôlé couvrait et qui ne l''est plus (REL-BQ1-Q2 (A), préparée n° 55 : la somme de ses mouvements, sous la convention de son solde d''ouverture, n''est plus la sienne). Lisible par le cabinet et par un accès client qui porte « Dossier » (étape B6c) ; refuse (42501) tout autre appelant.';

-- ══ 3. La garde de fin ══════════
do $fin$
begin
  if (select format_type(a.atttypid, a.atttypmod) || '|' || a.attnotnull::text || '|' || a.atthasdef::text
        from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
         and a.attname = 'convention_du_solde' and not a.attisdropped) is distinct from 'text|false|false'
     or (select pg_get_constraintdef(c.oid) from pg_constraint c
          where c.conrelid = 'public.controles_releves_bancaires'::regclass
            and c.conname = 'controles_releves_bancaires_convention_du_solde')
        is distinct from 'CHECK ((convention_du_solde = ANY (ARRAY[''matin''::text, ''veille_au_soir''::text])))' then
    raise exception 'convention_du_solde_et_couverture_relue : la colonne ou sa contrainte n''est pas celle qui vient d''être posée.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.couverture_du_releve(uuid)'::regprocedure)
       is distinct from 'd3e5352f10209e09bd6a928ddc7118be'
     or not (select p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=public']
               and pg_get_function_result(p.oid) = 'date[]'
               and has_function_privilege('authenticated', p.oid, 'execute')
               and has_function_privilege('service_role', p.oid, 'execute')
               and not has_function_privilege('anon', p.oid, 'execute')
               and not exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
             from pg_proc p where p.oid = 'public.couverture_du_releve(uuid)'::regprocedure) then
    raise exception 'convention_du_solde_et_couverture_relue : couverture_du_releve n''est pas celle qui vient d''être posée, ou ses droits ont changé.';
  end if;
  -- Les deux policies permissives de la table, inchangées : le cabinet du dossier, et la lecture du client « Banque » (une
  -- restrictive posée par une autre préparée, la double authentification, n'y change rien).
  if (select string_agg(p.polname || ':' || p.polcmd::text || ':' || p.polroles::regrole[]::text, ',' order by p.polname)
        from pg_policy p where p.polrelid = 'public.controles_releves_bancaires'::regclass and p.polpermissive)
     is distinct from 'controles_releves_bancaires_all:*:{-},controles_releves_bancaires_lecture_banque:r:{authenticated}' then
    raise exception 'convention_du_solde_et_couverture_relue : les policies du contrôle des relevés ont changé : relire la base.';
  end if;
end
$fin$;
