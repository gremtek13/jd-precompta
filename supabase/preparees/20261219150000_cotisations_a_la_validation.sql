-- LA VALIDATION D'UN EXERCICE REFUSE UNE ÉCHÉANCE DE COTISATION RAPPROCHÉE DONT L'ÉCRITURE N'EST PAS À JOUR (VALID-COTIS-Q1,
-- posée au cabinet le 19/12/2026, PAS ENCORE TRANCHÉE : ce fichier prépare sa réponse recommandée, « un filet en base »).
-- Migration PRÉPARÉE n° 59, pas appliquée. VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique.
-- Son essai : supabase/essais/cotisationsALaValidation.sql (une réplique seulement) ; son retour :
-- supabase/preparees/retour/20261219150100_retour_cotisations_a_la_validation.sql ; son test :
-- src/lib/cotisationsALaValidation.test.ts ; les préalables qui disent ses refus avant le clic : `cotisations-sans-ecriture` et
-- `cotisations-rapprochement-refuse` (src/lib/prealablesValidation.ts, `cotisationsAEcrire` et `rapprochementsCotisationRefuses`,
-- src/lib/cotisationRapprochee.ts), qui jugent au centime exact, comme lui, sous `COTISATIONS_A_LA_VALIDATION_PREVUES` levé.
--
-- LE DÉFAUT. Le rapprochement d'une échéance de cotisation écrit l'écriture de son mouvement (`rapprocher_cotisation`, 243) ;
-- « Modifier » une échéance rapprochée se fait en deux temps (src/lib/gestesDesEcheances.ts) : l'échéance, puis son écriture
-- réécrite par la même fonction. Le second temps perdu (une réponse coupée), ou la CSG-CRDS, la part « autres impôts » saisies
-- par un autre chemin, l'écriture ne porte plus les parts de l'échéance. L'écran le retient (les deux préalables, la concordance de
-- la 2035) ; `valider_exercice`, appelée directement, validait, et figeait dans le FEC et la 2035 une cotisation, une CSG-CRDS non
-- déductible ou une part d'impôt fausses : un exercice validé ne se réécrit plus. La répétition en base du 19/12/2026 l'a montré
-- (outils/repetition/enBase.mts, la variante c1 : +40 € de versé, tous de CSG-CRDS, l'écriture laissée).
--
-- LA RÈGLE, pour l'exercice qui se valide : chaque mouvement du relevé du dossier rapproché d'une échéance (statut « rapprochee »,
-- `cotisation_id`), DATÉ DE L'EXERCICE — une échéance compte à la date du mouvement qui la paie (src/lib/cotisationRapprochee.ts,
-- `cotisationsComptees` ; `garder_cotisation_valide` la fige à cette date) —, et tout mouvement rapproché DATÉ D'AILLEURS qui a
-- laissé une ligne propre dans l'exercice : sa date changée après son écriture (aucun écran ne la change, l'API le peut). Validé
-- ainsi, l'exercice figerait l'écriture d'un paiement qu'il ne compte pas, et le mouvement, jugé avec son propre exercice, ne
-- s'écrirait plus jamais (« Écrire », retirer le rapprochement ou l'échéance, le ramener : tout se refuse sous la frontière ; la
-- relecture adverse du 19/12/2026, F4) ; refusé ici, « Écrire » réécrit l'écriture à la date du mouvement. Sauf un mouvement
-- antérieur figé par une validation précédente, que rien ne réécrit plus. Dans l'ordre des dates :
--   - un rapprochement qui ne peut pas s'écrire se refuse, aux mots de `cotisations-rapprochement-refuse`, sa raison dite dans
--     l'ordre de l'écran (`refusRapprochementCotisationSelon`) et de `rapprocher_cotisation` : un mouvement ou une échéance de zéro
--     euro, deux signes qui ne vont pas ensemble, la CSG-CRDS (en trésorerie) ou la part « autres impôts » qui n'est pas au centime
--     ou qui dépasse le mouvement, l'échéance payée aussi depuis le compte personnel (les gardes du paiement personnel le refusent
--     déjà des deux côtés ; l'écran le dit, le filet aussi). Les classements que l'écran refuse encore (une pièce, une catégorie, un
--     emprunt, une ventilation, un règlement groupé, un compte de bilan, une déclaration de TVA, des encaissements, un virement
--     personnel) ne vont jamais avec une échéance : `lignes_bancaires_un_seul_rapprochement`, `lignes_bancaires_cotisation_rapprochee` ;
--   - sinon l'écriture attendue, recomposée comme `rapprocher_cotisation` la compose (le bloc « with attendues as », recopié à la
--     lettre, que src/lib/cotisationsALaValidation.test.ts confronte au texte de 243) : la jambe de banque au compte du mouvement
--     (`compte_de_banque_du_mouvement`, MCB5), la cotisation au compte du rôle `cotisations_exploitant`, la CSG-CRDS au compte de
--     l'exploitant (en trésorerie seulement), la part « autres impôts » au compte du rôle `autres_impots`, le sens tiré du signe du
--     mouvement, une ligne à zéro absente ; comparée en MULTIENSEMBLE (compte, sens, montant), montants exacts, aux lignes PROPRES du
--     mouvement — ni pièce, ni facture, ni encaissement : celles que `rapprocher_cotisation` retire et récrit —, chacune datée du
--     mouvement. Aucune ligne : l'écriture « manque » ; d'autres : elle « n'est plus à jour » — les mots de
--     `cotisations-sans-ecriture`. Le libellé ne se compare pas : l'écran ne le compare pas non plus.
-- Ce qui ne se juge pas ici, comme hier : une échéance payée depuis le compte personnel (son écriture s'écrit et se fige avec le
-- paiement, `enregistrer_paiement_personnel_cotisation` et `garder_paiement_personnel` ; le préalable `paiements-personnels-a-reprendre`
-- reste à l'écran) ; un mouvement d'un autre exercice écrit à sa date (l'échéance de décembre prélevée en janvier compte en
-- janvier) ; le montant
-- propre de l'échéance (versé, sinon appelé), qui n'entre pas dans l'écriture — celle-ci porte le mouvement, et `rapprocher_cotisation`
-- ne lit de l'échéance que son signe ; la part de régularisation d'un prélèvement mixte (TNS-Q2-B), qui n'y entre pas non plus ; une
-- échéance réunie, qui n'est plus qu'une échéance, sa somme portée par le geste qui la réunit.
--
-- CE QUI CHANGE, ET RIEN D'AUTRE : un déclencheur de contrainte sur `exercices_valides`, à part, sans réécrire `valider_exercice`
-- (que cinq chantiers préparés remplacent déjà), sur le modèle exact de 261, 264 et 313 : AFTER INSERT, FOR EACH ROW, DIFFÉRÉ
-- jusqu'à la fin de la transaction. Les lignes de l'exercice sont alors « validée » : le filet ne lit pas leur statut. Sa condition
-- `current_user <> 'authenticated'`, jugée à l'insertion (PostgreSQL 17, CREATE TRIGGER : « In the case of constraint triggers,
-- evaluation of the WHEN condition is not deferred »), exempte la restauration d'une sauvegarde, que le super-administrateur
-- réinsère sous le rôle de l'API ; sa fonction, en security definer, n'est exécutable par aucun rôle de l'API. Ni table, ni
-- colonne, ni policy, ni droit ouvert, ni donnée.
--
-- SON RANG. Les déclencheurs d'un même évènement tirent dans l'ordre de leur nom, différés compris : le sien
-- (`exercices_valides_releves_des_cotisations`) tire après ceux de la banque (261, 264), qui disent d'abord leurs refus, et avant
-- celui des sorties (313), qui se veut le dernier.
--
-- Aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction remplacée : par l'outil.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_corps text;
  v_f text;
begin
  if to_regprocedure('public.rapprocher_cotisation(uuid, uuid, jsonb)') is null
     or to_regprocedure('public.compte_de_banque_du_mouvement(uuid)') is null
     or to_regprocedure('public.compte_du_role(uuid, text)') is null
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.cotisations_declarees'::regclass
                     and a.attname = 'montant_autres_impots' and not a.attisdropped)
     or not exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                     and tgname = 'exercices_valides_releves_de_la_banque_partagee')
     or not exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                     and tgname = 'exercices_valides_sorties_ecrites') then
    raise exception 'La migration cotisations_a_la_validation suit autres_impots_des_cotisations (243), banque_partagee_a_la_validation (264) et sorties_a_la_validation (313) : appliquer celles-ci d''abord.';
  end if;
  if to_regprocedure('public.garder_cotisations_a_la_validation()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                 and tgname = 'exercices_valides_releves_des_cotisations') then
    raise exception 'La migration cotisations_a_la_validation est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les fonctions que le filet appelle, et celle dont il redit la composition et les refus, à l'empreinte de leur corps : celles
  -- sur lesquelles il a été écrit (la production à 327).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.compte_de_banque_du_mouvement(uuid)', '1bfff19c066149748844946cb5627037'),
    ('public.compte_du_role(uuid, text)', '6108ab75d148aa2800484b89bb112c70'),
    ('public.rapprocher_cotisation(uuid, uuid, jsonb)', '1335506cd5644999189fb74496a06ea8')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'cotisations_a_la_validation : une fonction qu''elle appelle ou dont elle redit la composition n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
  select p.prosrc into v_corps from pg_proc p
   where p.oid = 'public.valider_exercice(uuid, integer, jsonb, jsonb, jsonb)'::regprocedure and p.prosecdef;
  if v_corps is null then
    raise exception 'valider_exercice n''est plus en security definer : le filet des cotisations se tairait sous le rôle de l''API. Relire la migration contre la base.';
  end if;
  if strpos(v_corps, 'insert into public.exercices_valides') = 0 then
    raise exception 'valider_exercice n''insère plus la ligne de l''exercice : le filet des cotisations ne tirerait plus. Relire la migration contre la base.';
  end if;
end
$garde$;

-- ══ 1. Le filet ══
create function public.garder_cotisations_a_la_validation() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debut date := make_date(new.annee, 1, 1);
  v_fin date := make_date(new.annee, 12, 31);
  v_dossier uuid := new.dossier_id;
  v_mode text;
  v_paiement record;
  v_echeance numeric;
  v_total numeric;
  v_csg numeric;
  v_impots numeric;
  v_raison text;
  v_banque text;
  v_compte_cotisations text;
  v_compte_exploitant text;
  v_compte_impots text;
  v_sens_banque text;
  v_sens_compte text;
  v_nb_ecrites integer;
  v_conforme boolean;
begin
  select d.mode_comptable into v_mode from public.dossiers d where d.id = v_dossier;
  v_compte_cotisations := public.compte_du_role(v_dossier, 'cotisations_exploitant');
  v_compte_exploitant := public.compte_du_role(v_dossier, 'exploitant');
  v_compte_impots := public.compte_du_role(v_dossier, 'autres_impots');
  for v_paiement in
    select l.id, l.date, l.montant, c.echeance, c.montant_verse, c.montant_appele, c.montant_csg_crds, c.montant_autres_impots,
           c.paiement_personnel_le
      from public.lignes_bancaires l
      join public.cotisations_declarees c on c.id = l.cotisation_id and c.dossier_id = l.dossier_id
     where l.dossier_id = v_dossier and l.statut = 'rapprochee'
       and (l.date between v_debut and v_fin
            -- Daté d'ailleurs, mais une ligne propre datée de l'exercice : la date du mouvement changée après son écriture.
            -- Sauf un mouvement antérieur, figé par une validation précédente : rien ne le réécrit plus.
            or (exists (select 1 from public.ecritures_brouillon e
                         where e.ligne_bancaire_id = l.id and e.piece_id is null and e.facture_id is null
                           and e.encaissement_id is null and e.date between v_debut and v_fin)
                and not (l.date < v_debut
                         and exists (select 1 from public.exercices_valides v
                                      where v.dossier_id = v_dossier and v.annee < new.annee))))
     order by l.date, l.id
  loop
    -- Les montants de `rapprocher_cotisation` : le mouvement, en valeur absolue ; la CSG-CRDS en trésorerie seulement ; la part.
    v_echeance := coalesce(v_paiement.montant_verse, v_paiement.montant_appele);
    v_total := abs(v_paiement.montant);
    v_csg := case when v_mode = 'tresorerie' and v_paiement.montant_csg_crds is not null then abs(v_paiement.montant_csg_crds) else 0 end;
    v_impots := coalesce(abs(v_paiement.montant_autres_impots), 0);
    -- Un rapprochement qui ne peut pas s'écrire : la raison, dans l'ordre de l'écran (`refusRapprochementCotisationSelon`).
    v_raison := case
      when v_paiement.montant = 0 then 'un mouvement de zéro euro n''a rien à écrire'
      when v_echeance = 0 then 'une échéance de zéro euro ne se rapproche pas'
      when v_echeance > 0 and v_paiement.montant > 0 then 'un encaissement ne paie pas un appel de cotisation'
      when v_echeance < 0 and v_paiement.montant < 0 then 'un prélèvement ne paie pas une échéance négative, un remboursement'
      when v_csg <> round(v_csg, 2) then 'sa CSG-CRDS n''est pas au centime'
      when v_csg > v_total then 'sa CSG-CRDS dépasse le mouvement'
      when v_impots <> round(v_impots, 2) then 'sa part « autres impôts » n''est pas au centime'
      when v_csg + v_impots > v_total and v_csg = 0 then 'sa part « autres impôts » dépasse le mouvement'
      when v_csg + v_impots > v_total then 'sa CSG-CRDS et sa part « autres impôts » dépassent le mouvement'
      when v_paiement.paiement_personnel_le is not null then 'l''échéance est aussi payée depuis le compte personnel'
    end;
    if v_raison is not null then
      raise exception 'Le rapprochement de l''échéance de cotisation du % et du mouvement du % (% €) ne peut pas s''écrire — % : l''annuler dans l''onglet Banque, ou corriger l''échéance, avant la validation de l''exercice %.',
        to_char(v_paiement.echeance, 'DD/MM/YYYY'), to_char(v_paiement.date, 'DD/MM/YYYY'),
        replace(to_char(v_total, 'FM999999999990.00'), '.', ','), v_raison, new.annee using errcode = '23514';
    end if;

    -- L'écriture attendue, comme `rapprocher_cotisation` la compose, comparée en MULTIENSEMBLE aux lignes propres du mouvement,
    -- toutes datées de lui.
    v_sens_banque := case when v_paiement.montant > 0 then 'debit' else 'credit' end;
    v_sens_compte := case when v_paiement.montant > 0 then 'credit' else 'debit' end;
    v_banque := public.compte_de_banque_du_mouvement(v_paiement.id);
    with attendues as (
      select a.compte, a.sens, a.montant from (values
        (v_banque, v_sens_banque, v_total),
        (v_compte_cotisations, v_sens_compte, v_total - v_csg - v_impots),
        (v_compte_exploitant, v_sens_compte, v_csg),
        (v_compte_impots, v_sens_compte, v_impots)
      ) as a(compte, sens, montant)
      where a.montant > 0
    ), ecrites as (
      select e.compte, e.sens, e.montant, e.date from public.ecritures_brouillon e
       where e.ligne_bancaire_id = v_paiement.id and e.piece_id is null and e.facture_id is null and e.encaissement_id is null
    )
    select (select count(*) from ecrites),
           (select count(*) from ecrites) = (select count(*) from attendues)
       and not exists (select compte, sens, montant from attendues except all select compte, sens, montant from ecrites)
       and not exists (select 1 from ecrites where ecrites.date <> v_paiement.date)
      into v_nb_ecrites, v_conforme;
    if not coalesce(v_conforme, false) then
      if v_nb_ecrites = 0 then
        raise exception 'L''écriture de l''échéance de cotisation du %, payée par le mouvement du % (% €), manque : l''écrire depuis l''onglet Cotisations avant la validation de l''exercice %.',
          to_char(v_paiement.echeance, 'DD/MM/YYYY'), to_char(v_paiement.date, 'DD/MM/YYYY'),
          replace(to_char(v_total, 'FM999999999990.00'), '.', ','), new.annee using errcode = '23514';
      end if;
      raise exception 'L''écriture de l''échéance de cotisation du %, payée par le mouvement du % (% €), n''est plus à jour : l''écrire depuis l''onglet Cotisations avant la validation de l''exercice %.',
        to_char(v_paiement.echeance, 'DD/MM/YYYY'), to_char(v_paiement.date, 'DD/MM/YYYY'),
        replace(to_char(v_total, 'FM999999999990.00'), '.', ','), new.annee using errcode = '23514';
    end if;
  end loop;
  return null;
end
$$;
revoke all on function public.garder_cotisations_a_la_validation() from public, anon, authenticated, service_role;
comment on function public.garder_cotisations_a_la_validation() is
  'Filet de la validation (VALID-COTIS-Q1) : à la fin de la transaction qui valide un exercice, chaque mouvement de l''exercice rapproché d''une échéance de cotisation, et chaque mouvement rapproché daté d''ailleurs qui y a laissé une ligne propre (sauf un mouvement antérieur figé par une validation précédente), a son écriture à jour — recomposée comme rapprocher_cotisation la compose (la banque du mouvement, la cotisation, la CSG-CRDS en trésorerie, la part « autres impôts »), comparée en multiensemble (compte, sens, montant exact) aux lignes propres du mouvement, à sa date, sans le libellé — sinon la validation se refuse : l''écriture manque, n''est plus à jour, ou le rapprochement ne peut pas s''écrire. Tire après les filets de la banque (261, 264), avant celui des sorties (313). La restauration (sous le rôle de l''API) ne se rejuge pas.';
create constraint trigger exercices_valides_releves_des_cotisations
  after insert on public.exercices_valides
  deferrable initially deferred
  for each row when (current_user <> 'authenticated')
  execute function public.garder_cotisations_a_la_validation();

-- ══ 2. La garde de fin ══
do $fin$
begin
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.exercices_valides'::regclass and t.tgname = 'exercices_valides_releves_des_cotisations'
                    and t.tgenabled = 'O' and t.tgtype = 5 and t.tgconstraint <> 0 and t.tgdeferrable and t.tginitdeferred
                    and t.tgfoid = 'public.garder_cotisations_a_la_validation()'::regprocedure
                    and pg_get_triggerdef(t.oid) = 'CREATE CONSTRAINT TRIGGER exercices_valides_releves_des_cotisations AFTER INSERT ON public.exercices_valides DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((CURRENT_USER <> ''authenticated''::name)) EXECUTE FUNCTION garder_cotisations_a_la_validation()')
     or not exists (select 1 from pg_proc where oid = 'public.garder_cotisations_a_la_validation()'::regprocedure
                     and prosecdef and proconfig @> array['search_path=public'])
     or has_function_privilege('anon', 'public.garder_cotisations_a_la_validation()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_cotisations_a_la_validation()', 'execute')
     or has_function_privilege('service_role', 'public.garder_cotisations_a_la_validation()', 'execute') then
    raise exception 'Garde de fin : le déclencheur ou la fonction du filet des cotisations ne sont pas ceux que la migration pose.';
  end if;
  -- Son rang, dans l'ordre des noms, octet par octet : après les filets de la banque (261, 264), avant celui des sorties (313),
  -- toujours le dernier des différés.
  if (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
       where t.tgrelid = 'public.exercices_valides'::regclass and not t.tgisinternal and t.tgdeferrable)
     is distinct from 'exercices_valides_ouverture_suivante,exercices_valides_releves_de_la_banque_partagee,exercices_valides_releves_des_cotisations,exercices_valides_sorties_ecrites' then
    raise exception 'Garde de fin : le filet des cotisations ne tirerait pas entre ceux de la banque et celui des sorties.';
  end if;
end
$fin$;
