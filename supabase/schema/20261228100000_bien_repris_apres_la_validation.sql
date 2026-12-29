-- UN BIEN OUBLIÉ À LA REPRISE S'INSCRIT APRÈS LA VALIDATION, SON CUMUL REPRIS AU DERNIER 31 DÉCEMBRE VALIDÉ (BIENREPRIS2-Q1 (B),
-- réponse du cabinet du 27/12/2026 : « Admettre un bien repris dont le cumul est repris au dernier 31 décembre validé, sans rien
-- changer à l'exercice figé (une migration à préparer). »). PRÉPARÉE, PAS APPLIQUÉE : la n° 142,
-- `BIEN_REPRIS_APRES_LA_VALIDATION_PREVU` baissé (src/lib/bienReprisApresLaValidationDrapeau.ts ; la règle et les mots :
-- src/lib/bienReprisApresLaValidation.ts). À COLLER, dans une transaction, avec sa ligne d'historique : les corps de
-- `ecrire_dotation_amortissement` et de `ecrire_sortie_d_immobilisation` retirent les lignes qu'ils remplacent (le mot qui retient
-- l'outil) ; aucune barre oblique inverse.
--
-- LE CAS (établi le 25/12/2026, A8 de outils/repetition/bienReprisEtDeuxComptesEnBase.mts). « Ajouter un bien repris » inscrit un
-- bien acquis avant l'ouverture, sans pièce, avec son cumul repris au 31 décembre qui précède l'ouverture (EXP58-Q5). Dès qu'un
-- exercice est validé, `garder_bien_valide` refuse tout bien acquis à sa frontière ou avant (23514, « L'exercice 2023 est figé par la
-- validation de l'exercice 2025 : un bien acquis dans cet exercice ne s'inscrit plus au registre. ») : un bien oublié à la reprise
-- n'entre plus au registre, et ses dotations des années qui suivent manquent à la 2035.
--
-- CE QU'ELLE POSE.
--   1. `cumul_repris_apres_la_validation(dossier, date)`, le cas en un seul endroit : un cumul repris arrêté APRÈS le 31 décembre qui
--      précède l'ouverture du dossier, à un 31 décembre validé ou avant. Sous la session de l'appelant (`ecrire_dotation_amortissement`
--      l'appelle sous celle du cabinet, la RLS des à-nouveaux et des exercices validés s'applique), ouverte au rôle connecté.
--   2. `garder_bien_valide` : l'insertion d'un bien acquis dans un exercice figé passe dans ce seul cas — sans pièce, acquis avant
--      l'ouverture, son cumul repris arrêté au dernier 31 décembre validé (la frontière). Le reste à l'octet : une modification qui
--      porte la date d'acquisition dans un exercice figé, un bien qui porte une écriture validée, une pièce validée, sous les mêmes
--      mots. `garder_cumul_repris` le laisse passer telle qu'elle est (la frontière n'est pas après le cumul) et le fige dès la
--      validation de l'exercice qui suit.
--   3. `ecrire_dotation_amortissement` : le plan continue depuis ce cumul (`dotation_amortissement_continue`, inchangée) ; un
--      exercice qu'il couvre n'écrit rien (22023, « La dotation 2025 de ce bien est dans son cumul repris, arrêté au 31/12/2025 :
--      elle ne s'écrit pas. ») ; un cumul daté d'un autre jour hors de ce cas, ou sans ouverture, se refuse comme hier.
--   4. `ecrire_sortie_d_immobilisation` et le filet `garder_sorties_a_la_validation` : la sortie d'un tel bien se compose et se
--      juge comme celle d'un autre (le cumul n'y est plus « le départ d'aucun plan »).
--
-- CE QU'ELLE NE CHANGE PAS (prouvé par supabase/essais/bienReprisApresLaValidation.sql) : aucune dotation d'un exercice validé n'est
-- recalculée ni écrite ; l'empreinte des exercices validés (`empreinte_exercice_forme_2` ne lit un bien que par ses écritures
-- validées : `verifier_exercice_valide` rend vrai avant et après), leur ligne (l'instantané de la 2035 compris), les à-nouveaux et
-- les soldes reportés restent à l'octet. Modifier ou retirer le bien une fois inscrit suit les règles d'hier.
--
-- LES VOIES ÉCARTÉES. Le cumul au 31 décembre qui précède l'ouverture, comme hier : le plan en partirait, et la 2035 recalculée d'un
-- exercice validé compterait une dotation que l'exercice figé n'a pas (l'instantané et le recalcul ne s'accorderaient plus). Une
-- colonne qui marque le bien « inscrit après la validation » : une seconde vérité à tenir, quand la date du cumul suffit. Rouvrir
-- l'exercice figé : écarté par le cabinet (B).
--
-- LES PRÉPARÉES DE LA CHAÎNE. Aucune ne remplace ces quatre fonctions : la 65 (`part_professionnelle_des_biens`), la 73
-- (`acquisition_avant_les_parts_des_biens`, après la 65) et la 131 (`paiement_de_la_dette_reprise`) posent ou remplacent d'autres
-- gardes et filets, et se collent avant ou après celle-ci. Sa garde de tête vérifie l'empreinte de chaque corps remplacé et de ceux
-- qu'ils appellent : une préparée qui en changerait un avant elle la ferait refuser, à relire.
--
-- Son retour : supabase/preparees/retour/20261228100100_retour_bien_repris_apres_la_validation.sql (à coller aussi), qui se refuse
-- tant qu'un bien du registre porte un tel cumul. Son essai : supabase/essais/bienReprisApresLaValidation.sql.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_f text;
begin
  perform set_config('lock_timeout', '3s', true);
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.immobilisations'::regclass
                  and a.attname = 'cumul_repris_au' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass
                     and a.attname = 'sortie_id' and not a.attisdropped)
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.immobilisations'::regclass
                     and t.tgname = 'immobilisations_figees_par_la_validation')
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.exercices_valides'::regclass
                     and t.tgname = 'exercices_valides_sorties_ecrites') then
    raise exception 'La migration bien_repris_apres_la_validation suit le cumul repris des biens (EXP58-Q5) et les écritures des sorties (SORTIE3 à SORTIE9) : les appliquer d''abord.';
  end if;
  if to_regprocedure('public.cumul_repris_apres_la_validation(uuid, date)') is not null then
    raise exception 'La migration bien_repris_apres_la_validation est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les corps qu'elle remplace, et ceux qu'ils appellent ou dont ils supposent la règle, à l'empreinte sur laquelle ils ont été
  -- écrits (la production à 338, relue le 28/12/2026).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.garder_bien_valide()', '2b46434ab930b9f8d5a504acc983e714'),
    ('public.ecrire_dotation_amortissement(uuid, integer, jsonb)', '8e0d58fa720e1c4981fef82586c59295'),
    ('public.ecrire_sortie_d_immobilisation(uuid, jsonb)', '208e4aedd97db9799a340d63b61aad30'),
    ('public.garder_sorties_a_la_validation()', '803c3449ba540641d3160d898b5c782e'),
    ('public.frontiere_validation(uuid)', '24a04846471ec5e8cdbae6f3b9f4a2e8'),
    ('public.exercice_fige(uuid, integer)', 'b70cbdd4a870f5e17e8e4c6851506bdc'),
    ('public.cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
    ('public.retour_declencheur(text, anyelement, anyelement)', 'bc80cac6efe46d15f86d1820eb56c47e'),
    ('public.admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
    ('public.dotation_amortissement_continue(numeric, integer, date, numeric, date, integer)', 'b01f45c02836f707b27bf0dd9d149ff2'),
    ('public.amortissement_cumule_continue_centimes(numeric, integer, date, numeric, date, integer)', 'e9a17d10854f9bd927c6277fc2ddf4dd'),
    ('public.garder_cumul_repris()', '328132bb814c5fb7d0efaf606a114b50')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'bien_repris_apres_la_validation : une fonction qu''elle remplace ou appelle n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. Le cas, en un seul endroit ══
create function public.cumul_repris_apres_la_validation(p_dossier_id uuid, p_cumul_repris_au date) returns boolean
language sql
stable
security invoker
set search_path = public
as $fonction$
  select coalesce(
    p_cumul_repris_au > make_date(extract(year from (select min(a.date) from public.a_nouveaux a where a.dossier_id = p_dossier_id))::integer - 1, 12, 31)
    and p_cumul_repris_au <= (select make_date(max(v.annee), 12, 31) from public.exercices_valides v where v.dossier_id = p_dossier_id),
    false)
$fonction$;
revoke all on function public.cumul_repris_apres_la_validation(uuid, date) from public, anon;
grant execute on function public.cumul_repris_apres_la_validation(uuid, date) to authenticated, service_role;
comment on function public.cumul_repris_apres_la_validation(uuid, date) is
  'BIENREPRIS2-Q1 (B) : vrai quand le cumul repris d''un bien est arrêté après le 31 décembre qui précède l''ouverture de son dossier (le premier jour de ses à-nouveaux), à un 31 décembre validé ou avant — un bien oublié à la reprise, inscrit après la validation, dont le plan continue depuis ce cumul. Faux sans ouverture, sans exercice validé, ou sans date. Sous la session de l''appelant : la RLS des à-nouveaux et des exercices validés s''applique.';

-- ══ 2. La garde du registre figé : le bien oublié à la reprise s'inscrit encore ══
CREATE OR REPLACE FUNCTION public.garder_bien_valide()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_frontiere date;
  v_annee integer;
begin
  if tg_op <> 'INSERT' then
    if not exists (select 1 from public.dossiers where id = old.dossier_id) then
      return public.retour_declencheur(tg_op, old, new);
    end if;
    perform pg_advisory_xact_lock_shared(public.cle_validation(old.dossier_id));
    select min(extract(year from e.date))::integer into v_annee
      from public.ecritures_brouillon e
     where e.statut = 'validee'
       and (e.immobilisation_id = old.id or (old.piece_id is not null and e.piece_id = old.piece_id));
    if v_annee is not null then
      if tg_op = 'DELETE' then
        raise exception 'Ce bien porte une écriture validée de l''exercice % : il ne se retire plus du registre.', v_annee
          using errcode = '23514';
      end if;
      if to_jsonb(new) is distinct from to_jsonb(old) then
        raise exception 'Ce bien porte une écriture validée de l''exercice % : sa valeur, ses dates et sa durée ne changent plus.',
          v_annee using errcode = '23514';
      end if;
      return new;
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
  end if;
  perform pg_advisory_xact_lock_shared(public.cle_validation(new.dossier_id));
  -- Une modification n'est jugée que sur ce qu'elle change : un bien ancien sans écriture validée garde son libellé.
  if tg_op = 'INSERT' or (new.dossier_id, new.date_acquisition) is distinct from (old.dossier_id, old.date_acquisition) then
    v_frontiere := public.frontiere_validation(new.dossier_id);
    if v_frontiere is not null and new.date_acquisition <= v_frontiere then
      if tg_op = 'UPDATE' then
        raise exception '% : la date d''acquisition d''un bien ne s''y porte plus.',
          public.exercice_fige(new.dossier_id, extract(year from new.date_acquisition)::integer) using errcode = '23514';
      end if;
      -- UN BIEN OUBLIÉ À LA REPRISE s'inscrit encore (BIENREPRIS2-Q1 (B), migration bien_repris_apres_la_validation) : sans pièce,
      -- acquis avant l'ouverture du dossier, son cumul repris arrêté au dernier 31 décembre validé. Aucune dotation d'un exercice
      -- validé ne le compte (`ecrire_dotation_amortissement`) ; ni l'empreinte, qui ne lit un bien que par ses écritures validées,
      -- ni l'instantané, ni les à-nouveaux ne bougent. Tout autre bien acquis dans un exercice figé reste refusé.
      if new.piece_id is not null or new.cumul_repris_au is distinct from v_frontiere
         or not coalesce(new.date_acquisition < (select min(a.date) from public.a_nouveaux a where a.dossier_id = new.dossier_id), false)
         or not public.cumul_repris_apres_la_validation(new.dossier_id, new.cumul_repris_au) then
        raise exception '% : un bien acquis dans cet exercice ne s''inscrit plus au registre.',
          public.exercice_fige(new.dossier_id, extract(year from new.date_acquisition)::integer) using errcode = '23514';
      end if;
    end if;
  end if;
  if new.piece_id is not null and (tg_op = 'INSERT' or new.piece_id is distinct from old.piece_id) and exists (
    select 1 from public.ecritures_brouillon where piece_id = new.piece_id and statut = 'validee'
  ) then
    raise exception 'Cette pièce porte une écriture validée : elle ne devient plus une immobilisation.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

-- ══ 3. Les dotations : le plan continue depuis ce cumul, les exercices qu'il couvre n'écrivent rien ══
CREATE OR REPLACE FUNCTION public.ecrire_dotation_amortissement(p_immobilisation_id uuid, p_annee integer, p_ecritures jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
  v_sortie date;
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
  -- LA SORTIE DU BIEN (migration ecritures_des_sorties, conception 63, § 8) : l'année de sa sortie, la dotation est dans l'écriture
  -- de la sortie, arrêtée à la veille (`ecrire_sortie_d_immobilisation`) ; les années qui suivent, le bien n'est plus au registre.
  select s.date_sortie into v_sortie from public.sorties_d_immobilisations s where s.immobilisation_id = p_immobilisation_id;
  if v_ouverture is not null and v_date < v_ouverture then
    if jsonb_array_length(p_ecritures) > 0 then
      raise exception 'L''exercice % précède l''ouverture du dossier : sa dotation est déjà dans les à-nouveaux.', p_annee
        using errcode = '22023';
    end if;
    v_montant := 0;
  -- Le cumul repris d'un bien (EXP58-Q5) est celui de l'ancien tableau au 31 décembre qui précède l'année de l'ouverture :
  -- daté d'un autre jour, ou dans un dossier sans ouverture, il n'est le départ d'aucun plan, et rien ne s'écrit sur lui — il
  -- se corrige dans la fiche du bien. Une dotation déjà écrite peut encore se RETIRER. Sauf le cumul d'un bien oublié à la
  -- reprise (BIENREPRIS2-Q1 (B)), arrêté à un 31 décembre validé, après celui-là : le plan continue depuis lui.
  elsif v_immo.cumul_repris_au is not null
        and (v_ouverture is null or v_immo.cumul_repris_au <> make_date(extract(year from v_ouverture)::integer - 1, 12, 31))
        and not public.cumul_repris_apres_la_validation(v_immo.dossier_id, v_immo.cumul_repris_au) then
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
  -- Un exercice que le cumul repris couvre — celui d'un bien oublié à la reprise, arrêté à un 31 décembre validé (BIENREPRIS2-Q1
  -- (B)) — : sa dotation est dans le cumul, elle ne s'écrit pas. Ces exercices sont validés : rien n'y est à retirer.
  elsif v_immo.cumul_repris_au is not null and v_date <= v_immo.cumul_repris_au then
    if jsonb_array_length(p_ecritures) > 0 then
      raise exception 'La dotation % de ce bien est dans son cumul repris, arrêté au % : elle ne s''écrit pas.', p_annee,
        to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY') using errcode = '22023';
    end if;
    v_montant := 0;
  elsif v_sortie is not null and extract(year from v_sortie)::integer <= p_annee then
    if jsonb_array_length(p_ecritures) > 0 then
      raise exception 'Ce bien sort du registre le % : sa dotation % est dans l''écriture de sa sortie, arrêtée à la veille.',
        to_char(v_sortie, 'DD/MM/YYYY'), p_annee using errcode = '22023';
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
$function$;

-- ══ 4. La sortie d'un tel bien, et son filet à la validation ══
CREATE OR REPLACE FUNCTION public.ecrire_sortie_d_immobilisation(p_sortie_id uuid, p_ecritures jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_dossier uuid;
  v_sortie public.sorties_d_immobilisations%rowtype;
  v_immo public.immobilisations%rowtype;
  v_mode text;
  v_ouverture date;
  v_annee integer;
  v_reste integer;
  v_attendue boolean := true;
  v_valeur bigint;
  v_pratiques bigint;
  v_au_debut bigint;
  v_prix bigint;
  v_mise_en_service date;
  v_compte_immobilisation text;
  v_compte_amortissement text;
  v_compte_dotations text;
  v_compte_cedees text;
  v_compte_produits text;
  v_compte_contrepartie text;
  v_conforme boolean;
  v_nb integer;
  v_debit numeric;
  v_credit numeric;
begin
  -- L'accès d'abord, sur le seul dossier de la sortie : le cabinet qui suit le dossier (aucune branche client). Une sortie
  -- introuvable et celle d'un autre cabinet se disent de même.
  select s.dossier_id into v_dossier from public.sorties_d_immobilisations s where s.id = p_sortie_id;
  if v_dossier is null or not public.admin_du_dossier(v_dossier) then
    raise exception 'Accès refusé à cette sortie.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_ecritures) is distinct from 'array' then
    raise exception 'L''écriture proposée est incomplète.' using errcode = '22023';
  end if;
  -- Le verrou PARTAGÉ de la validation (la clé de `cle_validation`) : ni la validation de l'exercice ni un changement du plan (PC4)
  -- ne se croisent avec cet appel. Puis la sortie et son bien, verrouillés.
  perform pg_advisory_xact_lock_shared(hashtextextended('jd.validation_exercice:' || v_dossier::text, 0));
  select * into v_sortie from public.sorties_d_immobilisations where id = p_sortie_id for update;
  select * into v_immo from public.immobilisations where id = v_sortie.immobilisation_id for update;
  if v_immo.dossier_id is distinct from v_dossier then
    raise exception 'Accès refusé à cette sortie.' using errcode = '42501';
  end if;
  select d.mode_comptable into v_mode from public.dossiers d where d.id = v_dossier;
  v_annee := extract(year from v_sortie.date_sortie)::integer;

  -- Une sortie à venir ne s'écrit pas encore ; le jour se lit à Paris, comme dans l'application.
  if v_sortie.date_sortie > (now() at time zone 'Europe/Paris')::date then
    raise exception 'La sortie du % ne s''écrit pas avant son jour.', to_char(v_sortie.date_sortie, 'DD/MM/YYYY') using errcode = '22023';
  end if;
  if exists (select 1 from public.ecritures_brouillon e where e.sortie_id = p_sortie_id and e.statut <> 'proposee') then
    raise exception 'L''écriture de cette sortie est validée : elle ne se remplace plus.' using errcode = '23514';
  end if;
  -- La dotation du 31 décembre de l'année de la sortie, et de toute année qui suit, ne s'écrit plus (`ecrire_dotation_amortissement`) :
  -- celle qui l'a été avant la sortie se retire d'abord, sans quoi l'année compterait deux dotations.
  select min(extract(year from e.date)::integer) into v_reste from public.ecritures_brouillon e
   where e.immobilisation_id = v_immo.id and e.date >= make_date(v_annee, 12, 31);
  if v_reste is not null then
    raise exception 'La dotation % de ce bien est encore écrite : retirez-la d''abord, l''écriture de la sortie porte la dotation jusqu''à la veille.', v_reste
      using errcode = '23514';
  end if;

  -- Avant l'ouverture du dossier, la sortie est dans les à-nouveaux : rien ne s'écrit (une écriture déjà là se RETIRE). Un cumul
  -- repris qui n'est le départ d'aucun plan : rien non plus. Les deux règles de `ecrire_dotation_amortissement`, à ses mots — le
  -- cumul d'un bien oublié à la reprise, arrêté à un 31 décembre validé, part d'un plan (BIENREPRIS2-Q1 (B)).
  select min(date) into v_ouverture from public.a_nouveaux where dossier_id = v_dossier;
  if v_ouverture is not null and v_sortie.date_sortie < v_ouverture then
    if jsonb_array_length(p_ecritures) > 0 then
      raise exception 'La sortie du % précède l''ouverture du dossier : elle est déjà dans les à-nouveaux.',
        to_char(v_sortie.date_sortie, 'DD/MM/YYYY') using errcode = '22023';
    end if;
    v_attendue := false;
  elsif v_immo.cumul_repris_au is not null
        and (v_ouverture is null or v_immo.cumul_repris_au <> make_date(extract(year from v_ouverture)::integer - 1, 12, 31))
        and not public.cumul_repris_apres_la_validation(v_dossier, v_immo.cumul_repris_au) then
    if jsonb_array_length(p_ecritures) > 0 then
      if v_ouverture is null then
        raise exception 'Le cumul repris de ce bien, au %, suppose un dossier ouvert par une balance reprise : ce dossier n''en a pas.',
          to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      raise exception 'Le cumul repris de ce bien est daté du % : l''ouverture du dossier, le %, en demande un au %.',
        to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY'), to_char(v_ouverture, 'DD/MM/YYYY'),
        to_char(make_date(extract(year from v_ouverture)::integer - 1, 12, 31), 'DD/MM/YYYY') using errcode = '22023';
    end if;
    v_attendue := false;
  end if;

  if v_attendue then
    if v_immo.nature_id is null then
      raise exception 'Choisissez la nature de ce bien : c''est elle qui donne ses comptes.' using errcode = '22023';
    end if;
    select n.compte_immobilisation into v_compte_immobilisation from public.natures_immobilisation n where n.id = v_immo.nature_id;
    if v_compte_immobilisation is null then
      raise exception 'La nature de ce bien est introuvable.' using errcode = '22023';
    end if;
    v_compte_amortissement := public.compte_amortissement(v_compte_immobilisation);
    v_compte_dotations := public.compte_du_role(v_dossier, 'dotations_amortissements');
    v_compte_cedees := public.compte_du_role(v_dossier, 'valeur_des_immobilisations_cedees');
    v_compte_produits := public.compte_du_role(v_dossier, 'produits_des_cessions');
    v_compte_contrepartie := case
      when v_sortie.nature = 'retrait' then public.compte_du_role(v_dossier, 'exploitant')
      when v_mode = 'engagement' then public.compte_du_role(v_dossier, 'creances_sur_cessions')
    end;
    -- En centimes : la valeur d'origine ; les amortissements pratiqués jusqu'à la VEILLE de la sortie et au 31 décembre qui la
    -- précède, par le moteur du registre (30/360, le cumul repris compris) ; le prix.
    v_mise_en_service := coalesce(v_immo.date_mise_en_service, v_immo.date_acquisition);
    v_valeur := round(v_immo.valeur * 100)::bigint;
    v_pratiques := public.amortissement_cumule_continue_centimes(v_immo.valeur, v_immo.duree_annees, v_mise_en_service,
      v_immo.cumul_repris, v_immo.cumul_repris_au, public.rang_360(v_sortie.date_sortie) - 1);
    v_au_debut := public.amortissement_cumule_continue_centimes(v_immo.valeur, v_immo.duree_annees, v_mise_en_service,
      v_immo.cumul_repris, v_immo.cumul_repris_au, public.rang_360(make_date(v_annee - 1, 12, 31)));
    v_prix := round(v_sortie.prix * 100)::bigint;
  end if;

  -- L'écriture attendue, recomposée en centimes entiers et comparée en MULTIENSEMBLE à celle que l'application propose : autant de
  -- lignes, et chacune des attendues présente. Aucune ligne nulle ; le bien entier (la quote-part ne joue que dans la 2035).
  with attendues as (
    select a.compte, a.sens, a.centimes::numeric / 100 as montant from (values
      (v_compte_dotations, 'debit', v_pratiques - v_au_debut),
      (v_compte_amortissement, 'credit', v_pratiques - v_au_debut),
      (v_compte_amortissement, 'debit', v_pratiques),
      (v_compte_cedees, 'debit', v_valeur - v_pratiques),
      (v_compte_immobilisation, 'credit', v_valeur),
      (v_compte_contrepartie, 'debit', v_prix),
      (v_compte_produits, 'credit', case when v_compte_contrepartie is null then 0 else v_prix end)
    ) as a(compte, sens, centimes)
    where v_attendue and a.compte is not null and a.centimes > 0
  ), recues as (
    select e->>'compte' as compte, e->>'sens' as sens, (e->>'montant')::numeric as montant
    from jsonb_array_elements(p_ecritures) as e
  )
  select (select count(*) from recues) = (select count(*) from attendues)
     and not exists (select compte, sens, montant from attendues except all select compte, sens, montant from recues)
    into v_conforme;
  if not coalesce(v_conforme, false) then
    raise exception 'L''écriture proposée ne correspond pas à la sortie de ce bien.' using errcode = '22023';
  end if;

  -- Les lignes d'une sortie sont réservées à cette fonction (`garder_lignes_de_la_sortie`) : le réglage local, le temps du
  -- remplacement seulement.
  perform set_config('jd.ecriture_sortie', p_sortie_id::text, true);
  delete from public.ecritures_brouillon where sortie_id = p_sortie_id;
  insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, sortie_id)
  select v_dossier, v_sortie.date_sortie, e->>'compte', coalesce(e->>'libelle', ''), (e->>'montant')::numeric, e->>'sens', 'proposee',
         p_sortie_id
  from jsonb_array_elements(p_ecritures) as e;
  get diagnostics v_nb = row_count;
  perform set_config('jd.ecriture_sortie', '', true);

  select coalesce(sum(montant) filter (where sens = 'debit'), 0), coalesce(sum(montant) filter (where sens = 'credit'), 0)
    into v_debit, v_credit
  from public.ecritures_brouillon where sortie_id = p_sortie_id;
  if v_debit <> v_credit then
    raise exception 'Écriture déséquilibrée : % au débit, % au crédit.', v_debit, v_credit using errcode = '23514';
  end if;
  return v_nb;
end;
$function$;

CREATE OR REPLACE FUNCTION public.garder_sorties_a_la_validation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_debut date := make_date(new.annee, 1, 1);
  v_fin date := make_date(new.annee, 12, 31);
  v_dossier uuid := new.dossier_id;
  v_sortie public.sorties_d_immobilisations%rowtype;
  v_immo public.immobilisations%rowtype;
  v_mode text;
  v_ouverture date;
  v_annee integer;
  v_reste integer;
  v_jour date;
  v_attendue boolean;
  v_valeur bigint;
  v_pratiques bigint;
  v_au_debut bigint;
  v_prix bigint;
  v_mise_en_service date;
  v_compte_immobilisation text;
  v_compte_amortissement text;
  v_compte_dotations text;
  v_compte_cedees text;
  v_compte_produits text;
  v_compte_contrepartie text;
  v_nb_attendues integer;
  v_nb_ecrites integer;
  v_conforme boolean;
begin
  select d.mode_comptable into v_mode from public.dossiers d where d.id = v_dossier;
  select min(a.date) into v_ouverture from public.a_nouveaux a where a.dossier_id = v_dossier;
  for v_sortie in
    select s.* from public.sorties_d_immobilisations s
     where s.dossier_id = v_dossier
       and not exists (select 1 from public.exercices_valides x
                        where x.dossier_id = v_dossier and x.annee < new.annee and x.annee = extract(year from s.date_sortie)::integer)
       and (s.date_sortie <= v_fin
            or exists (select 1 from public.ecritures_brouillon e where e.sortie_id = s.id and e.date between v_debut and v_fin))
     order by s.date_sortie, s.id
  loop
    v_attendue := true;
    -- Une écriture qu'un AUTRE exercice a validée ne se juge plus (l'écran : `validee`, qui ne retient rien).
    if exists (select 1 from public.ecritures_brouillon e where e.sortie_id = v_sortie.id and e.statut <> 'proposee'
                and (e.date < v_debut or e.date > v_fin)) then
      continue;
    end if;
    select * into v_immo from public.immobilisations where id = v_sortie.immobilisation_id;
    v_annee := extract(year from v_sortie.date_sortie)::integer;

    -- La sortie reportée après l'exercice, son écriture d'hier datée de lui : la validation la figerait dans un exercice où le bien
    -- n'est pas sorti. Deux remèdes, le plus léger d'abord (SORTIE-MSG et SORTIE-REPORTEE-Q1 (A), la préparée 50) : ramener la
    -- sortie à une date passée, où elle redevient « à réécrire » — reportée à un jour à venir, `ecrire_sortie_d_immobilisation`
    -- refuse de la réécrire (« ne s'écrit pas avant son jour », 06/12/2026) —, ou la retirer (la cascade emporte son écriture),
    -- puis la ressaisir.
    if v_sortie.date_sortie > v_fin then
      select min(e.date) into v_jour from public.ecritures_brouillon e
       where e.sortie_id = v_sortie.id and e.date between v_debut and v_fin;
      raise exception 'L''écriture de la sortie du registre de « % », reportée au %, est encore datée du % : ramener la sortie à une date passée pour la réécrire, ou la retirer depuis l''onglet Immobilisations puis la ressaisir, avant la validation de l''exercice %.',
        v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), to_char(v_jour, 'DD/MM/YYYY'), new.annee using errcode = '23514';
    end if;
    -- La dotation du 31 décembre de l'année de la sortie, ou d'une année qui suit, encore écrite : l'année compterait deux dotations
    -- (la règle de `ecrire_sortie_d_immobilisation`).
    select min(extract(year from e.date)::integer) into v_reste from public.ecritures_brouillon e
     where e.immobilisation_id = v_immo.id and e.date >= make_date(v_annee, 12, 31);
    if v_reste is not null then
      raise exception 'La dotation % de « % » est encore écrite, alors que le bien sort du registre le % : la retirer avant la validation de l''exercice %, l''écriture de la sortie porte la dotation jusqu''à la veille.',
        v_reste, v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), new.annee using errcode = '23514';
    end if;
    -- La sortie que son bien ne permet plus, changé depuis : les règles de la garde de la n° 26, que l'écran redit (`refusDeLaSortie`).
    -- Le bien d'une sortie ne change plus (`biens_sortis_figes`, n° 34, la garde (b)) : le corriger, c'est retirer d'abord la sortie.
    if v_sortie.date_sortie < v_immo.date_acquisition then
      raise exception 'La sortie du registre de « % », le %, précède l''acquisition du bien, le % : corriger la sortie, ou la retirer d''abord pour corriger le bien, puis la ressaisir, avant la validation de l''exercice %.',
        v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), to_char(v_immo.date_acquisition, 'DD/MM/YYYY'), new.annee
        using errcode = '23514';
    end if;
    if v_immo.cumul_repris_au is not null and v_sortie.date_sortie <= v_immo.cumul_repris_au then
      raise exception 'La sortie du registre de « % », le %, n''est pas après le cumul repris du bien, arrêté au % : corriger la sortie, ou la retirer d''abord pour corriger le bien, puis la ressaisir, avant la validation de l''exercice %.',
        v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY'), new.annee
        using errcode = '23514';
    end if;
    if v_sortie.deduits_du_cumul_repris is not null
       and (v_immo.cumul_repris is null or v_sortie.deduits_du_cumul_repris > v_immo.cumul_repris) then
      raise exception 'La part déduite du cumul repris que porte la sortie du registre de « % », le %, ne va plus de zéro au cumul repris du bien : corriger la sortie, ou la retirer d''abord pour corriger le bien, puis la ressaisir, avant la validation de l''exercice %.',
        v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), new.annee using errcode = '23514';
    end if;
    -- Avant l'ouverture du dossier, la sortie est dans les à-nouveaux : rien d'attendu. Un cumul repris qui n'est le départ d'aucun
    -- plan : la sortie ne se compose pas — le cumul d'un bien oublié à la reprise, arrêté à un 31 décembre validé, en part un
    -- (BIENREPRIS2-Q1 (B)).
    if v_ouverture is not null and v_sortie.date_sortie < v_ouverture then
      v_attendue := false;
    elsif v_immo.cumul_repris_au is not null
          and (v_ouverture is null or v_immo.cumul_repris_au <> make_date(extract(year from v_ouverture)::integer - 1, 12, 31))
          and not public.cumul_repris_apres_la_validation(v_dossier, v_immo.cumul_repris_au) then
      if v_ouverture is null then
        raise exception 'Le cumul repris de « % », sorti du registre le %, est arrêté au % et suppose un dossier ouvert par une balance reprise : ce dossier n''en a pas — retirer d''abord la sortie pour corriger le bien, puis la ressaisir, avant la validation de l''exercice %.',
          v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY'), new.annee
          using errcode = '23514';
      end if;
      raise exception 'Le cumul repris de « % », sorti du registre le %, est arrêté au % : l''ouverture du dossier, le %, en demande un au % — retirer d''abord la sortie pour corriger le bien, puis la ressaisir, avant la validation de l''exercice %.',
        v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), to_char(v_immo.cumul_repris_au, 'DD/MM/YYYY'),
        to_char(v_ouverture, 'DD/MM/YYYY'), to_char(make_date(extract(year from v_ouverture)::integer - 1, 12, 31), 'DD/MM/YYYY'), new.annee
        using errcode = '23514';
    end if;

    if v_attendue then
      if v_immo.nature_id is null then
        raise exception '« % », sorti du registre le %, n''a pas de nature, qui donne les comptes de l''écriture de sa sortie : retirer d''abord la sortie pour choisir la nature du bien, puis la ressaisir, avant la validation de l''exercice %.',
          v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), new.annee using errcode = '23514';
      end if;
      select n.compte_immobilisation into v_compte_immobilisation from public.natures_immobilisation n where n.id = v_immo.nature_id;
      if v_compte_immobilisation is null then
        raise exception 'La nature de « % », sorti du registre le %, est introuvable : relire le bien avant la validation de l''exercice %.',
          v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), new.annee using errcode = '23514';
      end if;
      v_compte_amortissement := public.compte_amortissement(v_compte_immobilisation);
      v_compte_dotations := public.compte_du_role(v_dossier, 'dotations_amortissements');
      v_compte_cedees := public.compte_du_role(v_dossier, 'valeur_des_immobilisations_cedees');
      v_compte_produits := public.compte_du_role(v_dossier, 'produits_des_cessions');
      v_compte_contrepartie := case
        when v_sortie.nature = 'retrait' then public.compte_du_role(v_dossier, 'exploitant')
        when v_mode = 'engagement' then public.compte_du_role(v_dossier, 'creances_sur_cessions')
      end;
      -- En centimes : la valeur d'origine ; les amortissements pratiqués jusqu'à la VEILLE de la sortie et au 31 décembre qui la
      -- précède, par le moteur du registre (30/360, le cumul repris compris) ; le prix.
      v_mise_en_service := coalesce(v_immo.date_mise_en_service, v_immo.date_acquisition);
      v_valeur := round(v_immo.valeur * 100)::bigint;
      v_pratiques := public.amortissement_cumule_continue_centimes(v_immo.valeur, v_immo.duree_annees, v_mise_en_service,
        v_immo.cumul_repris, v_immo.cumul_repris_au, public.rang_360(v_sortie.date_sortie) - 1);
      v_au_debut := public.amortissement_cumule_continue_centimes(v_immo.valeur, v_immo.duree_annees, v_mise_en_service,
        v_immo.cumul_repris, v_immo.cumul_repris_au, public.rang_360(make_date(v_annee - 1, 12, 31)));
      v_prix := round(v_sortie.prix * 100)::bigint;
    end if;

    -- L'écriture attendue (le texte de `ecrire_sortie_d_immobilisation`), comparée en MULTIENSEMBLE aux lignes de la sortie, quel
    -- que soit leur statut, toutes datées du jour de la sortie.
    with attendues as (
      select a.compte, a.sens, a.centimes::numeric / 100 as montant from (values
        (v_compte_dotations, 'debit', v_pratiques - v_au_debut),
        (v_compte_amortissement, 'credit', v_pratiques - v_au_debut),
        (v_compte_amortissement, 'debit', v_pratiques),
        (v_compte_cedees, 'debit', v_valeur - v_pratiques),
        (v_compte_immobilisation, 'credit', v_valeur),
        (v_compte_contrepartie, 'debit', v_prix),
        (v_compte_produits, 'credit', case when v_compte_contrepartie is null then 0 else v_prix end)
      ) as a(compte, sens, centimes)
      where v_attendue and a.compte is not null and a.centimes > 0
    ), ecrites as (
      select e.compte, e.sens, e.montant from public.ecritures_brouillon e where e.sortie_id = v_sortie.id
    )
    select (select count(*) from attendues), (select count(*) from ecrites),
           (select count(*) from ecrites) = (select count(*) from attendues)
       and not exists (select compte, sens, montant from attendues except all select compte, sens, montant from ecrites)
       and not exists (select 1 from public.ecritures_brouillon e where e.sortie_id = v_sortie.id and e.date <> v_sortie.date_sortie)
      into v_nb_attendues, v_nb_ecrites, v_conforme;
    if not coalesce(v_conforme, false) then
      if v_nb_ecrites = 0 then
        raise exception 'La sortie du registre de « % », le %, n''est pas écrite : l''écrire depuis l''onglet Immobilisations avant la validation de l''exercice %.',
          v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), new.annee using errcode = '23514';
      end if;
      if v_nb_attendues = 0 then
        raise exception 'L''écriture de la sortie du registre de « % », le %, n''a plus rien à écrire : la retirer depuis l''onglet Immobilisations avant la validation de l''exercice %.',
          v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), new.annee using errcode = '23514';
      end if;
      raise exception 'L''écriture de la sortie du registre de « % », le %, ne suit plus le bien ou la sortie : la réécrire depuis l''onglet Immobilisations avant la validation de l''exercice %.',
        v_immo.libelle, to_char(v_sortie.date_sortie, 'DD/MM/YYYY'), new.annee using errcode = '23514';
    end if;
  end loop;
  return null;
end
$function$;

-- ══ 5. La garde de fin ══
do $garde$
begin
  if not exists (select 1 from pg_proc p where p.oid = 'public.cumul_repris_apres_la_validation(uuid, date)'::regprocedure
                  and not p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=public'])
     or has_function_privilege('anon', 'public.cumul_repris_apres_la_validation(uuid, date)', 'execute')
     or not has_function_privilege('authenticated', 'public.cumul_repris_apres_la_validation(uuid, date)', 'execute')
     or exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                 where p.oid = 'public.cumul_repris_apres_la_validation(uuid, date)'::regprocedure and a.grantee = 0) then
    raise exception 'Garde de fin : la fonction du cas n''est pas celle que la migration pose (sous la session de l''appelant, stable, son chemin posé, ouverte au seul rôle connecté de l''API).';
  end if;
  if (select count(*) from pg_proc p
       where p.oid in ('public.garder_bien_valide()'::regprocedure, 'public.ecrire_dotation_amortissement(uuid, integer, jsonb)'::regprocedure,
                       'public.ecrire_sortie_d_immobilisation(uuid, jsonb)'::regprocedure, 'public.garder_sorties_a_la_validation()'::regprocedure)
         and p.proconfig @> array['search_path=public'] and strpos(p.prosrc, 'cumul_repris_apres_la_validation(') > 0
         and not has_function_privilege('anon', p.oid, 'execute')
         and p.prosecdef = (p.proname <> 'ecrire_dotation_amortissement')
         and has_function_privilege('authenticated', p.oid, 'execute') = (p.proname in ('ecrire_dotation_amortissement', 'ecrire_sortie_d_immobilisation'))) <> 4
     or not exists (select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid where t.tgrelid = 'public.immobilisations'::regclass
                     and t.tgname = 'immobilisations_figees_par_la_validation' and p.proname = 'garder_bien_valide')
     or not exists (select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid where t.tgrelid = 'public.exercices_valides'::regclass
                     and t.tgname = 'exercices_valides_sorties_ecrites' and p.proname = 'garder_sorties_a_la_validation') then
    raise exception 'Garde de fin : les quatre fonctions ne sont pas celles que la migration pose (leur sécurité, leurs droits, leur chemin, le cas lu, leurs déclencheurs).';
  end if;
end
$garde$;
