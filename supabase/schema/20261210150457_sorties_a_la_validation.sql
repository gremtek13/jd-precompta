-- LA VALIDATION D'UN EXERCICE REFUSE UNE SORTIE DU REGISTRE DONT L'ÉCRITURE N'EST PAS À JOUR (conception 63, § 8 et § 10 ;
-- SORTIE8, écrite derrière la recommandation (A) de SORTIE5-Q2, sans réponse du cabinet : « préparer une migration après la
-- préparée 30, sur le patron des ventes facturées »). Migration PRÉPARÉE n° 33, pas appliquée : elle vient APRÈS
-- `sorties_d_immobilisations` (n° 26) et `ecritures_des_sorties` (n° 30), qu'elle lit. Le récit : HISTORIQUE.md, « 05/12/2026 —
-- LA SORTIE D'UNE IMMOBILISATION DEVANT LA VALIDATION, EN BASE (SORTIE8, SORTIE9) » ; son essai : supabase/essais/sortiesALaValidation.sql
-- (une réplique seulement) ; son retour : supabase/preparees/retour/20261205020100_retour_sorties_a_la_validation.sql ; le préalable
-- qui dit ses refus avant le clic : `sorties-a-ecrire` (src/lib/prealablesValidation.ts, `sortiesQuiRetiennentLaValidation`,
-- src/lib/sortiesDeLaValidation.ts).
--
-- LE DÉFAUT. `valider_exercice` fige les lignes `sortie_id` du brouillon avec les autres, sans rien savoir des sorties : une sortie
-- de l'exercice sans son écriture, ou dont l'écriture d'hier ne suit plus le bien (sa valeur, sa durée, son cumul repris, sa nature)
-- ou la sortie (sa date, son prix, sa nature), ou dont la dotation du 31 décembre est encore écrite à côté de celle que l'écriture
-- de la sortie porte jusqu'à la veille, se validait ; l'écriture manquante manquait au FEC, la fausse y restait — et la sortie, figée
-- avec son exercice (la garde de la n° 26), ne se réécrit plus. Seul l'écran le retenait (le préalable `sorties-a-ecrire`) : un
-- autre chemin de validation figeait l'écart.
--
-- LA RÈGLE. Pour l'exercice qui se valide, chaque sortie du dossier hors des exercices déjà validés, datée de l'exercice ou d'avant
-- lui — ou datée d'après lui alors qu'une ligne de son écriture est datée de lui (une sortie reportée après coup) —, dans l'ordre de
-- leurs dates : une écriture validée par un AUTRE exercice ne se juge plus ; sinon, dans l'ordre de l'écran (`etatDeLaSortieEcrite`)
-- et de `ecrire_sortie_d_immobilisation`, la sortie reportée, la dotation de son année encore écrite, la sortie que son bien ne
-- permet plus (avant l'acquisition, pas après le cumul repris, une part déduite au-delà du cumul repris), avant l'ouverture rien
-- d'attendu, le cumul repris qui n'est le départ d'aucun plan, la nature absente ou introuvable — chacun refuse —, puis l'écriture
-- attendue, recomposée en centimes entiers par le texte même de la fonction qui l'écrit (le bloc entre « v_compte_amortissement := »
-- et « where v_attendue … », que src/lib/sortiesALaValidation.test.ts confronte, aux blancs et aux commentaires près, à celui de
-- la n° 30), comparée en MULTIENSEMBLE (compte, sens, montant) aux lignes de la sortie, chacune datée du jour de la sortie :
-- « à écrire », « à réécrire », « à retirer ». Le libellé n'est pas comparé : la base ne le recompose pas, l'écran seul le juge
-- (SORTIE4-Q3 ; le préalable est tenu « en partie », src/lib/refusDeLaValidation.test.ts). Chaque refus nomme le bien, le jour de
-- la sortie et l'exercice validé.
--
-- CE QUI CHANGE, ET RIEN D'AUTRE : un déclencheur de contrainte sur `exercices_valides`, à part, sans réécrire `valider_exercice`
-- (que cinq chantiers préparés remplacent déjà), sur le modèle exact de 261 et de 264 : AFTER INSERT, FOR EACH ROW, DIFFÉRÉ jusqu'à
-- la fin de la transaction. Les lignes de l'exercice sont alors « validée » (la validation les marque avant d'insérer sa ligne) :
-- le filet ne lit donc pas leur statut, seulement leurs dates. Sa condition `current_user <> 'authenticated'`, jugée à l'insertion
-- (PostgreSQL 17, CREATE TRIGGER : « In the case of constraint triggers, evaluation of the WHEN condition is not deferred »),
-- exempte la restauration d'une sauvegarde, que le super-administrateur réinsère sous le rôle de l'API ; sa fonction, en security
-- definer, n'est exécutable par aucun rôle de l'API. Ni table, ni colonne, ni policy, ni droit ouvert.
--
-- SON RANG. Les déclencheurs d'un même évènement tirent dans l'ordre de leur nom, différés compris : le sien
-- (`exercices_valides_sorties_ecrites`) tire après ceux de 261 et de 264, qui disent d'abord leurs refus de la banque.
--
-- Aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction remplacée : par l'outil.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_corps text;
  v_f text;
begin
  if to_regclass('public.sorties_d_immobilisations') is null
     or to_regprocedure('public.ecrire_sortie_d_immobilisation(uuid, jsonb)') is null
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'sortie_id'
                     and not a.attisdropped) then
    raise exception 'La migration sorties_a_la_validation suit sorties_d_immobilisations (n° 26) et ecritures_des_sorties (n° 30) : appliquer celles-ci d''abord.';
  end if;
  if to_regprocedure('public.garder_sorties_a_la_validation()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                 and tgname = 'exercices_valides_sorties_ecrites') then
    raise exception 'La migration sorties_a_la_validation est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les fonctions que le filet appelle, et celle dont il redit la composition, à l'empreinte de leur corps : celles sur lesquelles
  -- il a été écrit (la n° 30 vérifie les quatre mêmes).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.amortissement_cumule_continue_centimes(numeric, integer, date, numeric, date, integer)', 'e9a17d10854f9bd927c6277fc2ddf4dd'),
    ('public.compte_amortissement(text)', 'de265454d31226a29357dac2f9daf07f'),
    ('public.compte_du_role(uuid, text)', '6108ab75d148aa2800484b89bb112c70'),
    ('public.rang_360(date)', 'e62533d72b410f34c08012800de4e8ed'),
    ('public.ecrire_sortie_d_immobilisation(uuid, jsonb)', '208e4aedd97db9799a340d63b61aad30')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'sorties_a_la_validation : une fonction qu''elle appelle ou dont elle redit la composition n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
  select p.prosrc into v_corps from pg_proc p
   where p.oid = 'public.valider_exercice(uuid, integer, jsonb, jsonb, jsonb)'::regprocedure and p.prosecdef;
  if v_corps is null then
    raise exception 'valider_exercice n''est plus en security definer : le filet des sorties se tairait sous le rôle de l''API. Relire la migration contre la base.';
  end if;
  if strpos(v_corps, 'insert into public.exercices_valides') = 0 then
    raise exception 'valider_exercice n''insère plus la ligne de l''exercice : le filet des sorties ne tirerait plus. Relire la migration contre la base.';
  end if;
end
$garde$;

-- ══ 1. Le filet ══
create function public.garder_sorties_a_la_validation() returns trigger
language plpgsql
security definer
set search_path = public
as $$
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
    -- n'est pas sorti. Le remède : retirer la sortie (la cascade emporte son écriture), puis la ressaisir — jamais « la réécrire » :
    -- reportée à un jour à venir, `ecrire_sortie_d_immobilisation` le refuse (« ne s'écrit pas avant son jour », 06/12/2026).
    if v_sortie.date_sortie > v_fin then
      select min(e.date) into v_jour from public.ecritures_brouillon e
       where e.sortie_id = v_sortie.id and e.date between v_debut and v_fin;
      raise exception 'L''écriture de la sortie du registre de « % », reportée au %, est encore datée du % : retirer la sortie depuis l''onglet Immobilisations, puis la ressaisir, avant la validation de l''exercice %.',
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
    -- plan : la sortie ne se compose pas.
    if v_ouverture is not null and v_sortie.date_sortie < v_ouverture then
      v_attendue := false;
    elsif v_immo.cumul_repris_au is not null
          and (v_ouverture is null or v_immo.cumul_repris_au <> make_date(extract(year from v_ouverture)::integer - 1, 12, 31)) then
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
$$;
revoke all on function public.garder_sorties_a_la_validation() from public, anon, authenticated, service_role;
comment on function public.garder_sorties_a_la_validation() is
  'Filet de la validation (SORTIE8, conception 63) : à la fin de la transaction qui valide un exercice, chaque sortie du registre hors des exercices validés, datée de lui ou d''avant (ou reportée après lui, son écriture datée de lui), a son écriture à jour — recomposée comme ecrire_sortie_d_immobilisation l''écrit, comparée en multiensemble (compte, sens, montant) et à la date de la sortie, sans le libellé — sinon la validation se refuse : à écrire, à réécrire, à retirer, ou ce qui l''empêche (la dotation de l''année encore écrite, le bien changé, le cumul repris, la nature). Tire après les filets de la banque (261, 264). La restauration (sous le rôle de l''API) ne se rejuge pas.';
create constraint trigger exercices_valides_sorties_ecrites
  after insert on public.exercices_valides
  deferrable initially deferred
  for each row when (current_user <> 'authenticated')
  execute function public.garder_sorties_a_la_validation();

-- ══ 2. La garde de fin ══
do $fin$
begin
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.exercices_valides'::regclass and t.tgname = 'exercices_valides_sorties_ecrites'
                    and t.tgenabled = 'O' and t.tgtype = 5 and t.tgconstraint <> 0 and t.tgdeferrable and t.tginitdeferred
                    and t.tgfoid = 'public.garder_sorties_a_la_validation()'::regprocedure
                    and pg_get_triggerdef(t.oid) = 'CREATE CONSTRAINT TRIGGER exercices_valides_sorties_ecrites AFTER INSERT ON public.exercices_valides DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((CURRENT_USER <> ''authenticated''::name)) EXECUTE FUNCTION garder_sorties_a_la_validation()')
     or not exists (select 1 from pg_proc where oid = 'public.garder_sorties_a_la_validation()'::regprocedure
                     and prosecdef and proconfig @> array['search_path=public'])
     or has_function_privilege('anon', 'public.garder_sorties_a_la_validation()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_sorties_a_la_validation()', 'execute')
     or has_function_privilege('service_role', 'public.garder_sorties_a_la_validation()', 'execute') then
    raise exception 'Garde de fin : le déclencheur ou la fonction du filet des sorties ne sont pas ceux que la migration pose.';
  end if;
  -- Son rang : le dernier des déclencheurs différés de exercices_valides, dans l'ordre des noms, octet par octet.
  if exists (select 1 from pg_trigger t
              where t.tgrelid = 'public.exercices_valides'::regclass and not t.tgisinternal and t.tgdeferrable
                and t.tgname collate "C" > 'exercices_valides_sorties_ecrites' collate "C") then
    raise exception 'Garde de fin : le filet des sorties ne tirerait pas après les autres filets différés de la validation.';
  end if;
end
$fin$;
