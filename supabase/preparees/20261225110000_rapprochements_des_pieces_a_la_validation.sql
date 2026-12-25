-- LA VALIDATION D'UN EXERCICE REFUSE UN MOUVEMENT RAPPROCHÉ D'UNE PIÈCE SANS LA LIGNE DE BANQUE DE CETTE PIÈCE (VALID-RAPP-Q1,
-- à poser au cabinet ; ce fichier prépare sa réponse recommandée, « un filet en base »).
-- Migration PRÉPARÉE n° 75, pas appliquée. VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique.
-- Son essai : supabase/essais/rapprochementsDesPiecesALaValidation.sql (une réplique seulement) ; son retour :
-- supabase/preparees/retour/20261225110100_retour_rapprochements_des_pieces_a_la_validation.sql ; son rangement d'avance :
-- src/lib/refusDeLaValidation.test.ts (le dernier `describe`). Les préalables qui disent ses refus avant le clic :
-- `ecritures-a-generer` (la pièce n'a aucune écriture : `sansEcriture`, une pièce payée n'attendant plus son paiement) et
-- `desynchronisees` (ses écritures ne sont plus celles que ses paiements commandent, `analyserEcritures`), src/lib/prealablesValidation.ts ;
-- l'attention `rapproches-sans-contrepartie` (src/lib/rapprochesSansContrepartie.ts) dit le même mouvement dans la Vue d'ensemble.
--
-- LE DÉFAUT (établi le 25/12/2026 sur une copie de la réplique à 334). La caisse a son filet dans `valider_exercice` (le paiement
-- d'une pièce par la caisse sans sa contrepartie entière, relecture du 01/11/2026) ; la banque n'en a aucun. « Tout rapprocher »
-- écrit en deux temps (le mouvement « rapproché », puis la contrepartie de banque de la pièce) ; une coupure entre les deux, un
-- onglet resté ouvert sur des préalables d'avant, ou un appel direct laissent un mouvement rapproché sans sa ligne au 512.
-- L'écran le retient (les deux préalables, la concordance de la 2035) ; `valider_exercice`, appelée directement, validait : un
-- dossier en trésorerie, une pièce validée de 120 €, le prélèvement du 05/03/2025 rapproché d'elle, aucune écriture — 2025 se
-- validait sur zéro écriture, la 2035 reçue figée, aucun solde reporté. Validé ainsi, l'exercice reporte au 1er janvier un 512 qui
-- n'est pas celui du relevé, le FEC ne porte pas la dépense que la 2035 déduit, et plus rien ne le rattrape : la frontière refuse
-- toute écriture datée de l'exercice, et le mouvement, figé (61), ne se rapproche plus ailleurs.
--
-- LA RÈGLE, pour l'exercice qui se valide : chaque mouvement du relevé du dossier « rapprochee » d'une pièce (`piece_id`), DATÉ DE
-- L'EXERCICE et pas avant l'ouverture du dossier (la date de ses à-nouveaux : ce qui la précède est dans les comptes repris, et rien
-- ne s'y écrit, `horsDeLAvantOuverture`), d'un montant non nul (`ligneContrepartieBanque` n'écrit rien pour zéro), dont la pièce,
-- du dossier, est de celles que la génération écrit (`piecesAComptabiliser`, src/lib/ecritures.ts) : VALIDÉE, d'un montant TTC non
-- nul, qui n'est pas l'exemplaire d'une facture source (`exemplaireDUneSource` : son écriture est sans objet, sa facture compte la
-- vente), ni un bien du registre sans compte d'immobilisation (sa nature absente ou sans compte : la génération n'en écrit rien),
-- ni un bien repris, acquis avant l'ouverture du dossier (`bienRepris` : la balance reprise le porte, la génération n'en écrit rien
-- — relecture adverse du 25/12/2026 : le filet le retenait, et aucun préalable ne le disait avant le clic). Une pièce sans
-- catégorie, ou d'une catégorie sans compte, reste jugée : la génération ne l'écrit pas, et l'écran la retient (`sans-categorie` ;
-- en trésorerie, la concordance de la 2035). En engagement, une catégorie sans compte n'est qu'une attention de la Vue d'ensemble
-- (`comptes-manquants`) : le refus d'ici la dit seul quand aucun relevé contrôlé ne finit le 31/12 (sinon `banque-au-releve-retenue`).
-- Attendu : les lignes du brouillon qui citent le mouvement AVEC sa pièce, au compte de banque du mouvement
-- (`compte_de_banque_du_mouvement`, MCB5 ; le compte du rôle `banque` pour un mouvement sans compte bancaire, comme
-- `planDuMouvement`), à sa date, font son montant signé (le débit en plus, le crédit en moins) — la contrepartie de banque en
-- trésorerie (`ligneContrepartieBanque`), la jambe de banque du règlement en engagement (lib/engagement.ts), un rejet comme un
-- paiement. Aucune ligne de la pièce ne cite le mouvement : la ligne « manque » ; d'autres : elle « ne fait pas son montant ».
-- Dans l'ordre des dates, le premier. Le libellé ne se compare pas, ni ce que la pièce porte d'autre (sa charge, sa TVA, sa part
-- personnelle) : la base ne recompose pas les écritures des pièces, l'écran les juge (`desynchronisees`, la concordance).
-- Ce qui ne se juge pas ici, comme hier : un règlement groupé (`reglements_groupes`, aucun `piece_id` sur le mouvement), une
-- ventilation, une catégorie, une cotisation (le filet de 329), les encaissements d'une facture source (VF7b), un mouvement d'un
-- autre exercice ; une pièce à valider qu'un mouvement de l'exercice cite (la question VALID-RAPP-Q2 : l'écran ne la retient pas
-- non plus quand elle est datée d'un autre exercice).
--
-- CE QUI CHANGE, ET RIEN D'AUTRE : un déclencheur de contrainte sur `exercices_valides`, à part, sans réécrire `valider_exercice`
-- (que cinq chantiers préparés remplacent déjà), sur le modèle exact de 261, 264, 313 et 329 : AFTER INSERT, FOR EACH ROW, DIFFÉRÉ
-- jusqu'à la fin de la transaction. Sa condition `current_user <> 'authenticated'`, jugée à l'insertion, exempte la restauration
-- d'une sauvegarde, que le super-administrateur réinsère sous le rôle de l'API ; sa fonction, en security definer, n'est exécutable
-- par aucun rôle de l'API. Ni table, ni colonne, ni policy, ni droit ouvert, ni donnée.
--
-- SON RANG. Les déclencheurs d'un même évènement tirent dans l'ordre de leur nom, différés compris : le sien
-- (`exercices_valides_releves_des_pieces`) tire après ceux de la banque (261, 264) et des cotisations (329), avant celui des
-- sorties (313), qui se veut le dernier.
--
-- SON ORDRE AVEC LA 76 (`banque_propre_des_pieces`, VALID-RAPP-Q3) : APRÈS ELLE. Rien ne l'impose à la base (ni l'une ni l'autre ne
-- lit ce que l'autre pose), mais sans la 76 une pièce payée par un compte au 512 propre n'a jamais sa ligne de banque (la garde des
-- comptes des pièces la refuse, 23514, et « Générer » avec elle pour tout le dossier) : la validation de son exercice se refuse ici,
-- et ni « générer » ni « régénérer » ne la font — seul « annuler ce rapprochement » reste, et le mouvement, de nouveau à traiter,
-- retient encore la validation tant qu'il n'est pas classé autrement (mesuré le 25/12/2026, outils/repetition/enBase.mts
-- `--second-compte`, la 75 seule). La 76 d'abord, le remède que le refus nomme est possible.
--
-- Aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction remplacée : par l'outil.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_corps text;
  v_f text;
begin
  -- LE DÉLAI D'ATTENTE D'UN VERROU, POSÉ EN PREMIER (la règle des n° 58 et 60) : la pose du déclencheur prend `exercices_valides`
  -- en SHARE ROW EXCLUSIVE (mesuré sur une copie le 25/12/2026) jusqu'à la fin de la transaction. Sous un verrou qu'on ne lui cède
  -- pas (une validation en cours), elle échoue entière au bout de trois secondes au lieu de faire attendre les validations
  -- derrière elle, et se rejoue à un moment calme.
  perform set_config('lock_timeout', '3s', true);
  if to_regprocedure('public.compte_de_banque_du_mouvement(uuid)') is null
     or to_regprocedure('public.compte_du_role(uuid, text)') is null
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.pieces'::regclass
                     and a.attname = 'facture_id' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.factures_emises'::regclass
                     and a.attname = 'source_de_la_vente' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.natures_immobilisation'::regclass
                     and a.attname = 'compte_immobilisation' and not a.attisdropped)
     or not exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                     and tgname = 'exercices_valides_releves_des_cotisations')
     or not exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                     and tgname = 'exercices_valides_sorties_ecrites') then
    raise exception 'La migration rapprochements_des_pieces_a_la_validation suit sorties_a_la_validation (313) et cotisations_a_la_validation (329) : appliquer celles-ci d''abord.';
  end if;
  if to_regprocedure('public.garder_rapprochements_des_pieces_a_la_validation()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.exercices_valides'::regclass
                 and tgname = 'exercices_valides_releves_des_pieces') then
    raise exception 'La migration rapprochements_des_pieces_a_la_validation est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les fonctions que le filet appelle, à l'empreinte de leur corps : celles sur lesquelles il a été écrit (la production à 334).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.compte_de_banque_du_mouvement(uuid)', '1bfff19c066149748844946cb5627037'),
    ('public.compte_du_role(uuid, text)', '6108ab75d148aa2800484b89bb112c70')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'rapprochements_des_pieces_a_la_validation : une fonction qu''elle appelle n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
  select p.prosrc into v_corps from pg_proc p
   where p.oid = 'public.valider_exercice(uuid, integer, jsonb, jsonb, jsonb)'::regprocedure and p.prosecdef;
  if v_corps is null then
    raise exception 'valider_exercice n''est plus en security definer : le filet des rapprochements se tairait sous le rôle de l''API. Relire la migration contre la base.';
  end if;
  if strpos(v_corps, 'insert into public.exercices_valides') = 0 then
    raise exception 'valider_exercice n''insère plus la ligne de l''exercice : le filet des rapprochements ne tirerait plus. Relire la migration contre la base.';
  end if;
end
$garde$;

-- ══ 1. Le filet ══
create function public.garder_rapprochements_des_pieces_a_la_validation() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_debut date := make_date(new.annee, 1, 1);
  v_fin date := make_date(new.annee, 12, 31);
  v_dossier uuid := new.dossier_id;
  v_ouverture date;
  v_mouvement record;
  v_banque text;
  v_nb integer;
  v_somme numeric;
begin
  select min(a.date) into v_ouverture from public.a_nouveaux a where a.dossier_id = v_dossier;
  for v_mouvement in
    select l.id, l.date, l.montant, l.piece_id
      from public.lignes_bancaires l
      join public.pieces p on p.id = l.piece_id and p.dossier_id = l.dossier_id
     where l.dossier_id = v_dossier and l.statut = 'rapprochee' and l.date between v_debut and v_fin and l.montant <> 0
       and (v_ouverture is null or l.date >= v_ouverture)
       and p.statut = 'validee' and p.montant_ttc is not null and p.montant_ttc <> 0
       -- L'exemplaire d'une facture source : sa facture compte la vente, son écriture est sans objet.
       and not exists (select 1 from public.factures_emises f
                        where f.id = p.facture_id and f.dossier_id = v_dossier and f.source_de_la_vente)
       -- Un bien du registre sans compte d'immobilisation : la génération n'en écrit rien.
       and not exists (select 1 from public.immobilisations i
                         left join public.natures_immobilisation n on n.id = i.nature_id
                        where i.piece_id = p.id and i.dossier_id = v_dossier and n.compte_immobilisation is null)
       -- Un bien repris, acquis avant l'ouverture du dossier (`bienRepris`, src/lib/amortissements.ts) : la balance reprise le
       -- porte, la génération n'en écrit rien (`acquisitionsDesBiens`, son motif `repris`). Sans ouverture, aucun.
       and not exists (select 1 from public.immobilisations i
                        where i.piece_id = p.id and i.dossier_id = v_dossier and i.date_acquisition < v_ouverture)
     order by l.date, l.id
  loop
    v_banque := coalesce(public.compte_de_banque_du_mouvement(v_mouvement.id), public.compte_du_role(v_dossier, 'banque'));
    select count(*),
           coalesce(sum(case when e.compte = v_banque and e.date = v_mouvement.date
                             then case when e.sens = 'debit' then e.montant else -e.montant end end), 0)
      into v_nb, v_somme
      from public.ecritures_brouillon e
     where e.dossier_id = v_dossier and e.ligne_bancaire_id = v_mouvement.id and e.piece_id = v_mouvement.piece_id;
    if v_nb = 0 then
      raise exception 'L''exercice % porte le mouvement du % (% €), rapproché d''une pièce, sans la ligne de banque de cette pièce : générer ses écritures, ou les régénérer, avant la validation — ou annuler ce rapprochement.',
        new.annee, to_char(v_mouvement.date, 'DD/MM/YYYY'),
        replace(to_char(abs(v_mouvement.montant), 'FM999999999990.00'), '.', ',') using errcode = '23514';
    end if;
    if v_somme <> v_mouvement.montant then
      raise exception 'L''exercice % porte le mouvement du % (% €), rapproché d''une pièce dont la ligne de banque, au compte du mouvement et à sa date, ne fait pas son montant : régénérer ses écritures avant la validation.',
        new.annee, to_char(v_mouvement.date, 'DD/MM/YYYY'),
        replace(to_char(abs(v_mouvement.montant), 'FM999999999990.00'), '.', ',') using errcode = '23514';
    end if;
  end loop;
  return null;
end
$$;
revoke all on function public.garder_rapprochements_des_pieces_a_la_validation() from public, anon, authenticated, service_role;
comment on function public.garder_rapprochements_des_pieces_a_la_validation() is
  'Filet de la validation (VALID-RAPP-Q1) : à la fin de la transaction qui valide un exercice, chaque mouvement de l''exercice (pas avant l''ouverture du dossier, d''un montant non nul) rapproché d''une pièce que la génération écrit (validée, d''un TTC non nul, ni exemplaire d''une facture source, ni bien sans compte d''immobilisation, ni bien repris avant l''ouverture) a, au brouillon, les lignes de cette pièce qui le citent, au compte de banque du mouvement et à sa date, pour son montant signé — sinon la validation se refuse : la ligne de banque manque, ou ne fait pas son montant. Tire après les filets de la banque (261, 264) et des cotisations (329), avant celui des sorties (313). La restauration (sous le rôle de l''API) ne se rejuge pas.';
create constraint trigger exercices_valides_releves_des_pieces
  after insert on public.exercices_valides
  deferrable initially deferred
  for each row when (current_user <> 'authenticated')
  execute function public.garder_rapprochements_des_pieces_a_la_validation();

-- ══ 2. La garde de fin ══
do $fin$
declare
  v_ordre text[];
begin
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.exercices_valides'::regclass and t.tgname = 'exercices_valides_releves_des_pieces'
                    and t.tgenabled = 'O' and t.tgtype = 5 and t.tgconstraint <> 0 and t.tgdeferrable and t.tginitdeferred
                    and t.tgfoid = 'public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure
                    and pg_get_triggerdef(t.oid) = 'CREATE CONSTRAINT TRIGGER exercices_valides_releves_des_pieces AFTER INSERT ON public.exercices_valides DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((CURRENT_USER <> ''authenticated''::name)) EXECUTE FUNCTION garder_rapprochements_des_pieces_a_la_validation()')
     or not exists (select 1 from pg_proc where oid = 'public.garder_rapprochements_des_pieces_a_la_validation()'::regprocedure
                     and prosecdef and proconfig @> array['search_path=public'])
     or has_function_privilege('anon', 'public.garder_rapprochements_des_pieces_a_la_validation()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_rapprochements_des_pieces_a_la_validation()', 'execute')
     or has_function_privilege('service_role', 'public.garder_rapprochements_des_pieces_a_la_validation()', 'execute') then
    raise exception 'Garde de fin : le déclencheur ou la fonction du filet des rapprochements ne sont pas ceux que la migration pose.';
  end if;
  -- Son rang, dans l'ordre des noms, octet par octet : après les filets de la banque et des cotisations, avant celui des sorties,
  -- toujours le dernier des différés.
  select array_agg(t.tgname::text order by t.tgname collate "C") into v_ordre from pg_trigger t
   where t.tgrelid = 'public.exercices_valides'::regclass and not t.tgisinternal and t.tgdeferrable;
  if array_position(v_ordre, 'exercices_valides_releves_des_pieces') <= array_position(v_ordre, 'exercices_valides_releves_des_cotisations')
     or array_position(v_ordre, 'exercices_valides_releves_des_pieces') <= array_position(v_ordre, 'exercices_valides_releves_de_la_banque_partagee')
     or v_ordre[array_length(v_ordre, 1)] <> 'exercices_valides_sorties_ecrites' then
    raise exception 'Garde de fin : le filet des rapprochements ne tirerait pas entre ceux de la banque et des cotisations et celui des sorties.';
  end if;
end
$fin$;
