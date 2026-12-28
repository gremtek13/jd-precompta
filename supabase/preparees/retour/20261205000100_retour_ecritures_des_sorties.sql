-- LE RETOUR DE LA MIGRATION n° 30, `ecritures_des_sorties` (supabase/preparees/20261205000000_ecritures_des_sorties.sql).
-- DESTRUCTIF, À COLLER SUR L'ACCORD DU CABINET : il retire la colonne `ecritures_brouillon.sortie_id`, la fonction qui écrit la
-- sortie, la garde de sa citation, celle qui lui réserve ses lignes (et ses trois déclencheurs) et les trois rôles du catalogue, et
-- rend à `ecrire_dotation_amortissement` son corps d'avant, au caractère près. Il se refuse tant qu'une écriture de sortie existe
-- (elle perdrait sa source) ou qu'un plan de dossier ou le modèle d'un cabinet règle un des trois rôles : retirer d'abord ces
-- écritures (la liste vide de la fonction) et ces réglages. Il se refuse aussi tant que `sorties_a_la_validation` (n° 33) est en
-- base (06/12/2026) : son filet lit `ecritures_brouillon.sortie_id` et appelle la composition de cette fonction, et lèverait à
-- toute validation ; son retour se joue d'abord. De même tant que `solde_d_ouverture_d_un_compte_ajoute` (n° 69, préparée le
-- 22/12/2026) l'est : sa paire avec les sorties, posée en clair, lit `ecritures_brouillon.sortie_id`. Aucune barre oblique inverse. Le drapeau `ECRITURES_DES_SORTIES_PREVUES` se
-- baisse AVANT de le coller.

do $garde$
begin
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'sortie_id'
                   and not a.attisdropped)
     or to_regprocedure('public.ecrire_sortie_d_immobilisation(uuid, jsonb)') is null then
    raise exception 'La migration ecritures_des_sorties n''est pas en base : rien à retirer.';
  end if;
  if to_regprocedure('public.garder_sorties_a_la_validation()') is not null then
    raise exception 'La migration sorties_a_la_validation (n° 33) est encore en base : son filet lit les écritures des sorties ; jouer d''abord son retour.';
  end if;
  if to_regprocedure('public.solde_d_ouverture_attendu(uuid, uuid)') is not null
     or to_regprocedure('public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)') is not null
     or to_regprocedure('public.garder_ecriture_solde_d_ouverture()') is not null then
    raise exception 'La migration solde_d_ouverture_d_un_compte_ajoute (n° 69) est encore en base : sa paire avec les sorties lit ecritures_brouillon.sortie_id ; jouer d''abord son retour.';
  end if;
  -- La préparée 142 (BIENREPRIS2-Q1 (B)) remplace l'écriture d'une sortie et celle d'une dotation : son retour d'abord.
  if to_regprocedure('public.cumul_repris_apres_la_validation(uuid, date)') is not null then
    raise exception 'La migration bien_repris_apres_la_validation (n° 142) est encore en base : elle remplace ecrire_sortie_d_immobilisation et ecrire_dotation_amortissement ; jouer d''abord son retour.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.ecrire_dotation_amortissement(uuid, integer, jsonb)')) is distinct from '8e0d58fa720e1c4981fef82586c59295' then
    raise exception 'ecrire_dotation_amortissement n''a plus le corps que la migration ecritures_des_sorties a posé : le retour ne le remplace pas.';
  end if;
  if exists (select 1 from public.ecritures_brouillon e where e.sortie_id is not null) then
    raise exception 'Des écritures de sortie sont au brouillon : les retirer d''abord, le retour leur ôterait leur source.';
  end if;
  if exists (select 1 from public.plan_comptable_dossier p
              where p.role in ('valeur_des_immobilisations_cedees', 'produits_des_cessions', 'creances_sur_cessions'))
     or exists (select 1 from public.plan_comptable_cabinet p
                 where p.role in ('valeur_des_immobilisations_cedees', 'produits_des_cessions', 'creances_sur_cessions')) then
    raise exception 'Un plan de dossier ou le modèle d''un cabinet règle un rôle de la sortie : retirer d''abord ce réglage.';
  end if;
end
$garde$;

drop trigger ecritures_brouillon_tient_sa_citation_sortie on public.ecritures_brouillon;
drop function public.garder_sortie_citee_par_une_ecriture();
-- Leur `when` lit `sortie_id` : ils partent avant la colonne.
drop trigger ecritures_brouillon_sortie_lignes on public.ecritures_brouillon;
drop trigger ecritures_brouillon_sortie_lignes_retrait on public.ecritures_brouillon;
drop trigger ecritures_brouillon_sortie_lignes_modification on public.ecritures_brouillon;
drop function public.garder_lignes_de_la_sortie();
drop function public.ecrire_sortie_d_immobilisation(uuid, jsonb);
-- Les contraintes de ses paires avec les sources sœurs (EL2 et MCB5g en clair ; INV2, LIA2, AFF2 si l'une d'elles est en base,
-- quel que soit l'ordre des collages) : la colonne retirée les emporterait avec son index, sa clé étrangère et sa source seule, le
-- retour les nomme (07/12/2026).
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_libre_hors_des_sorties;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_sortie_hors_de_l_ouverture;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_inventaire_hors_des_sorties;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_stock_hors_des_sorties;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_affectation_hors_des_sorties;
alter table public.ecritures_brouillon drop column sortie_id;

-- Le corps d'avant, au caractère près (supabase/schema/20261119080000_cumul_repris_des_biens.sql, empreinte 003224434bcfa6fe945b16da31eecc0f).
create or replace function public.ecrire_dotation_amortissement(
  p_immobilisation_id uuid,
  p_annee integer,
  p_ecritures jsonb
) returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_immo public.immobilisations%rowtype;
  v_date date;
  v_ouverture date;
  v_montant numeric;
  v_compte_immobilisation text;
  v_compte_amortissement text;
  v_compte_dotations text;
  v_conforme boolean;
  v_nb integer;
  v_debit numeric;
  v_credit numeric;
begin
  select * into v_immo from public.immobilisations where id = p_immobilisation_id for update;
  if not found or not admin_du_dossier(v_immo.dossier_id) then
    raise exception 'Accès refusé à ce bien.' using errcode = '42501';
  end if;
  if p_annee is null then
    raise exception 'L''exercice de la dotation manque.' using errcode = '22023';
  end if;
  -- L'exercice en cours s'écrit dès aujourd'hui, au 31 décembre ; un exercice à venir, pas encore. L'année
  -- se lit à Paris, comme dans l'application, sans quoi la nuit du 1er janvier les ferait diverger.
  if p_annee > extract(year from (now() at time zone 'Europe/Paris'))::integer then
    raise exception 'La dotation d''un exercice à venir ne s''écrit pas encore.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_ecritures) is distinct from 'array' then
    raise exception 'L''écriture proposée est incomplète.' using errcode = '22023';
  end if;
  v_date := make_date(p_annee, 12, 31);
  if exists (
    select 1 from public.ecritures_brouillon
    where immobilisation_id = p_immobilisation_id and date = v_date and statut <> 'proposee'
  ) then
    raise exception 'La dotation % de ce bien est validée : elle ne se remplace plus.', p_annee using errcode = '23514';
  end if;

  -- Avant l'ouverture du dossier (ses à-nouveaux), l'amortissement est déjà dans les soldes repris : la
  -- dotation de cet exercice ne s'écrit pas ici. Elle peut encore s'y RETIRER, si elle y avait été écrite
  -- avant la reprise.
  select min(date) into v_ouverture from public.a_nouveaux where dossier_id = v_immo.dossier_id;
  if v_ouverture is not null and v_date < v_ouverture then
    if jsonb_array_length(p_ecritures) > 0 then
      raise exception 'L''exercice % précède l''ouverture du dossier : sa dotation est déjà dans les à-nouveaux.', p_annee
        using errcode = '22023';
    end if;
    v_montant := 0;
  -- Le cumul repris d'un bien (EXP58-Q5) est celui de l'ancien tableau au 31 décembre qui précède l'année de l'ouverture :
  -- daté d'un autre jour, ou dans un dossier sans ouverture, il n'est le départ d'aucun plan, et rien ne s'écrit sur lui — il
  -- se corrige dans la fiche du bien. Une dotation déjà écrite peut encore se RETIRER.
  elsif v_immo.cumul_repris_au is not null
        and (v_ouverture is null or v_immo.cumul_repris_au <> make_date(extract(year from v_ouverture)::integer - 1, 12, 31)) then
    if jsonb_array_length(p_ecritures) > 0 then
      if v_ouverture is null then
        raise exception 'Le cumul repris de ce bien, au %, suppose un dossier ouvert par une balance reprise : ce dossier n''en a pas.',
          to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      raise exception 'Le cumul repris de ce bien est daté du % : l''ouverture du dossier, le %, en demande un au %.',
        to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY'), to_char(v_ouverture, 'DD/MM/YYYY'),
        to_char(make_date(extract(year from v_ouverture)::integer - 1, 12, 31), 'DD/MM/YYYY') using errcode = '22023';
    end if;
    v_montant := 0;
  else
    -- Le plan continué depuis le cumul repris ; sans lui, le calcul d'hier.
    v_montant := public.dotation_amortissement_continue(v_immo.valeur, v_immo.duree_annees,
      coalesce(v_immo.date_mise_en_service, v_immo.date_acquisition), v_immo.cumul_repris, v_immo.cumul_repris_au, p_annee);
  end if;

  if v_montant > 0 then
    if v_immo.nature_id is null then
      raise exception 'Choisissez la nature de ce bien : c''est elle qui donne son compte d''amortissement.'
        using errcode = '22023';
    end if;
    select compte_immobilisation into v_compte_immobilisation
      from public.natures_immobilisation where id = v_immo.nature_id;
    if v_compte_immobilisation is null then
      raise exception 'La nature de ce bien est introuvable.' using errcode = '22023';
    end if;
    v_compte_amortissement := public.compte_amortissement(v_compte_immobilisation);
  end if;

  -- Le plan du dossier (ligne 43) se lit sous son verrou PARTAGÉ — la clé de `cle_validation`, que l'appelant
  -- n'exécute pas — : un changement du plan (étape PC4) et cet appel ne se croisent pas.
  perform pg_advisory_xact_lock_shared(hashtextextended('jd.validation_exercice:' || v_immo.dossier_id::text, 0));
  v_compte_dotations := public.compte_du_role(v_immo.dossier_id, 'dotations_amortissements');

  -- L'écriture attendue, comparée en MULTIENSEMBLE : autant de lignes, et chacune des attendues présente. Une
  -- dotation nulle n'en attend aucune — l'appel retire alors celle qui aurait été écrite.
  with attendues as (
    select a.compte, a.sens, a.montant from (values
      (v_compte_dotations, 'debit', v_montant),
      (v_compte_amortissement, 'credit', v_montant)
    ) as a(compte, sens, montant)
    where a.montant > 0
  ), recues as (
    select e->>'compte' as compte, e->>'sens' as sens, (e->>'montant')::numeric as montant
    from jsonb_array_elements(p_ecritures) as e
  )
  select (select count(*) from recues) = (select count(*) from attendues)
     and not exists (select compte, sens, montant from attendues except all select compte, sens, montant from recues)
    into v_conforme;
  if not coalesce(v_conforme, false) then
    raise exception 'L''écriture proposée ne correspond pas à la dotation % de ce bien.', p_annee using errcode = '22023';
  end if;

  delete from public.ecritures_brouillon where immobilisation_id = p_immobilisation_id and date = v_date;

  insert into public.ecritures_brouillon (dossier_id, piece_id, ligne_bancaire_id, immobilisation_id, date, compte,
                                          libelle, montant, sens, statut)
  select v_immo.dossier_id, null, null, p_immobilisation_id, v_date, e->>'compte', coalesce(e->>'libelle', ''),
         (e->>'montant')::numeric, e->>'sens', 'proposee'
  from jsonb_array_elements(p_ecritures) as e;
  get diagnostics v_nb = row_count;

  select coalesce(sum(montant) filter (where sens = 'debit'), 0),
         coalesce(sum(montant) filter (where sens = 'credit'), 0)
    into v_debit, v_credit
  from public.ecritures_brouillon where immobilisation_id = p_immobilisation_id and date = v_date;
  if v_debit <> v_credit then
    raise exception 'Écriture déséquilibrée : % au débit, % au crédit.', v_debit, v_credit using errcode = '23514';
  end if;

  return v_nb;
end;
$$;

delete from public.roles_comptables
 where role in ('valeur_des_immobilisations_cedees', 'produits_des_cessions', 'creances_sur_cessions');
