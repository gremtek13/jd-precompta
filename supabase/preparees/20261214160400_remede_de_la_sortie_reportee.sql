-- SORTIE-MSG (A) ET SORTIE-REPORTEE-Q1 (A) — LE REMÈDE DE LA SORTIE REPORTÉE, ADOUCI (préparée n° 50 ; décisions du cabinet,
-- fiche SORTIE-MSG, « (A) Préparer cette migration, qui ne s'appliquera que sur votre accord à sa fiche », et fiche
-- SORTIE-REPORTEE-Q1, « (A) Adoucir : « …ramener la sortie à une date passée pour la réécrire, ou la retirer depuis l'onglet
-- Immobilisations puis la ressaisir… » »).
-- PRÉPARÉE le 14/12/2026, PAS APPLIQUÉE. Le retour :
-- supabase/preparees/retour/20261214160500_retour_remede_de_la_sortie_reportee.sql ; l'essai : supabase/essais/sortiesALaValidation.sql
-- (SV-B9 attend le remède de la fonction qu'il trouve en base, la mutation M11 sous elle seulement) ; le jumeau à l'écran :
-- src/lib/etatDeLaSortieEcrite.ts (`sortieReporteeEncoreEcriteSelon`, le drapeau `REMEDE_DE_LA_SORTIE_REPORTEE_PREVU`, baissé
-- jusqu'à l'application) ; la confrontation : src/lib/remedeDeLaSortieReportee.test.ts.
--
-- CE QU'ELLE CORRIGE. Le filet de la validation (`garder_sorties_a_la_validation`, migration 313, SORTIE8) refuse l'exercice où
-- l'écriture d'une sortie reportée après lui est encore datée, et n'y disait que le remède le plus lourd : retirer la sortie,
-- puis la ressaisir. Une sortie ramenée à une date passée redevient « à réécrire » : `ecrire_sortie_d_immobilisation` la réécrit
-- dès que son jour est venu, ses lignes d'hier remplacées. C'est le geste le plus léger, et les autres refus du même filet disent
-- d'abord le leur (« corriger la sortie, ou la retirer d'abord… »).
--
-- CE QU'ELLE POSE, rien d'autre : `garder_sorties_a_la_validation` remplacée, son corps celui de la migration 313
-- (md5 75f7af86…, jamais remplacé depuis) au caractère près, sauf le texte de ce seul refus — « … est encore datée du % : ramener
-- la sortie à une date passée pour la réécrire, ou la retirer depuis l'onglet Immobilisations puis la ressaisir, avant la
-- validation de l'exercice %. » —, sous le même code (23514), au même rang, aux mêmes conditions et aux mêmes valeurs ; le
-- commentaire du corps qui le motive, et celui de la fonction, qui la nomme. Le propriétaire, `security definer`, le chemin de
-- recherche, les droits d'exécution (aucun rôle de l'API) et le déclencheur de contrainte `exercices_valides_sorties_ecrites`
-- restent ceux d'hier (`create or replace`) ; la garde de fin les relit.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune colonne, aucune donnée, aucune policy ; aucun autre refus ; ce que le filet
-- accepte et refuse est ce qu'il acceptait et refusait hier. Le préalable de l'écran (`sorties-a-ecrire`) dit déjà « la réécrire
-- ou la retirer ».
--
-- COMMENT ELLE S'APPLIQUE : PAR L'OUTIL — aucune instruction de retrait ni de vidage, aucune barre oblique inverse ; une fonction
-- remplacée à l'empreinte de son corps (la garde de tête). Indépendante des n° 44, 45, 47, 48 et 49. Le jour de son application,
-- `REMEDE_DE_LA_SORTIE_REPORTEE_PREVU` se lève (l'écran dit le même remède que la base, ensemble), le fichier entre dans
-- supabase/schema/ sous la version que porte sa ligne d'historique, texte inchangé, et la clé du refus dans
-- refusDeLaValidation.test.ts suit d'elle-même (`migrationRangee`) ; sortiesALaValidation.sql se rejoue sur une réplique.
--
-- SON RETOUR rend le corps d'hier (« retirer la sortie depuis l'onglet Immobilisations, puis la ressaisir »), par l'outil aussi ;
-- le drapeau se baisse d'abord.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.garder_sorties_a_la_validation()'))
     = '803c3449ba540641d3160d898b5c782e' then
    raise exception 'La migration remede_de_la_sortie_reportee est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Le corps qu'elle remplace, à l'empreinte de son corps (les retours chariot écartés), relevé le 14/12/2026 en production et
  -- sur la copie de réplique : celui de la migration `sorties_a_la_validation` (313).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.garder_sorties_a_la_validation()', '75f7af86290054a930b4c04b62d1f2a2')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'remede_de_la_sortie_reportee : une fonction qu''elle remplace n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. Le filet de la validation : le remède de la sortie reportée, le plus léger d'abord ══════════
create or replace function public.garder_sorties_a_la_validation() returns trigger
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

comment on function public.garder_sorties_a_la_validation() is
  'Filet de la validation (SORTIE8, conception 63 ; le remède de la sortie reportée adouci, SORTIE-MSG, préparée 50) : à la fin de la transaction qui valide un exercice, chaque sortie du registre hors des exercices validés, datée de lui ou d''avant (ou reportée après lui, son écriture datée de lui), a son écriture à jour — recomposée comme ecrire_sortie_d_immobilisation l''écrit, comparée en multiensemble (compte, sens, montant) et à la date de la sortie, sans le libellé — sinon la validation se refuse : à écrire, à réécrire, à retirer, ou ce qui l''empêche (la dotation de l''année encore écrite, le bien changé, le cumul repris, la nature). Tire après les filets de la banque (261, 264). La restauration (sous le rôle de l''API) ne se rejuge pas.';

-- ══ 2. La garde de fin ══════════
do $fin$
declare
  v_etat text;
begin
  select md5(replace(p.prosrc, chr(13), '')) || '|' || p.prosecdef || '|' || coalesce(array_to_string(p.proconfig, ','), '')
         || '|' || has_function_privilege('anon', p.oid, 'execute')
         || '|' || has_function_privilege('authenticated', p.oid, 'execute')
         || '|' || has_function_privilege('service_role', p.oid, 'execute')
    into v_etat
    from pg_proc p where p.oid = to_regprocedure('public.garder_sorties_a_la_validation()');
  if v_etat is distinct from '803c3449ba540641d3160d898b5c782e|true|search_path=public|false|false|false' then
    raise exception 'remede_de_la_sortie_reportee : la fonction posée n''est pas celle attendue (%) : rien n''est appliqué.', v_etat;
  end if;
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.exercices_valides'::regclass and t.tgname = 'exercices_valides_sorties_ecrites'
                    and t.tgfoid = to_regprocedure('public.garder_sorties_a_la_validation()') and t.tgenabled = 'O') then
    raise exception 'remede_de_la_sortie_reportee : le filet de exercices_valides n''appelle plus la fonction : rien n''est appliqué.';
  end if;
end
$fin$;
