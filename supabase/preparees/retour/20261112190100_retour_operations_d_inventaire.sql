-- RETOUR DE 20261112190000_operations_d_inventaire (INV2, ligne 35) — À COLLER, et seulement sur l'accord du cabinet : il
-- DÉTRUIT la table des régularisations d'inventaire, la colonne `ecritures_brouillon.operation_inventaire_id`, leurs
-- contraintes, leurs déclencheurs et leurs quatre fonctions, et retire du catalogue les six rôles des régularisations. Ce
-- qu'il rend : la base d'avant la migration.
-- Il se refuse tant qu'une régularisation existe ou qu'un plan de dossier règle l'un des six rôles : les relever (un SELECT),
-- les retirer par `retirer_operation_inventaire` et rendre au plan son défaut (`regler_plan_du_dossier`), puis le coller.
-- Baisser `INVENTAIRE_PREVU` (src/lib/inventaire.ts) dans le même déploiement.
-- Il se refuse aussi tant qu'INV4 (`provisions`) ou INV3 (`validation_de_l_inventaire`) est en base, une fonction de l'une
-- suffisant à la dire là — toutes sont nommées, une préparée retirée à moitié comprise (06/12/2026) : leurs corps lisent la
-- table et la colonne qu'il retire sans laisser de dépendance au catalogue, et lèveraient à leur premier appel, le
-- `valider_exercice` d'INV3 compris ; et INV4 pose sur la table une colonne et un déclencheur qu'elle emporterait en silence.
-- Leurs retours d'abord, à rebours de la chaîne : 17, 16, puis celui-ci (retoursDesPreparees.test.ts).

do $garde$
declare
  v_reste text;
begin
  if to_regclass('public.operations_inventaire') is null then
    raise exception 'retour_operations_d_inventaire : la migration operations_d_inventaire n''est pas en base.';
  end if;
  select string_agg(distinct x.migration, ', ' order by x.migration) into v_reste
    from (values
      ('provisions', 'public.provision_cible_precedente(uuid, integer)'),
      ('provisions', 'public.garder_provisions()'),
      ('provisions', 'public.garder_evaluations_de_provision()'),
      ('provisions', 'public.enregistrer_provision(uuid, jsonb, integer)'),
      ('provisions', 'public.retirer_provision(uuid, uuid, integer)'),
      ('provisions', 'public.enregistrer_evaluation_provision(uuid, jsonb, jsonb, integer)'),
      ('validation_de_l_inventaire', 'public.garder_inventaires_declares()'),
      ('validation_de_l_inventaire', 'public.declarer_inventaire(uuid, integer)'),
      ('validation_de_l_inventaire', 'public.retirer_declaration_inventaire(uuid)'),
      ('validation_de_l_inventaire', 'public.inventaire_a_jour(uuid)'),
      ('validation_de_l_inventaire', 'public.inventaire_extourne_entiere(uuid)'),
      ('validation_de_l_inventaire', 'public.regularisations_scellees(uuid, integer)'),
      ('validation_de_l_inventaire', 'public.pieces_scellees_par_l_inventaire(uuid, integer)'),
      ('validation_de_l_inventaire', 'public.exercice_scellant_la_piece_citee(uuid)'),
      ('validation_de_l_inventaire', 'public.garder_fichier_scelle_par_l_inventaire()')) as x(migration, fonction)
   where to_regprocedure(x.fonction) is not null;
  if v_reste is not null then
    raise exception 'retour_operations_d_inventaire : une migration qui lit les régularisations est encore en base (%) ; jouer d''abord son retour, à rebours de la chaîne (17, puis 16).', v_reste;
  end if;
  if exists (select 1 from public.operations_inventaire)
     or exists (select 1 from public.ecritures_brouillon e where e.operation_inventaire_id is not null) then
    raise exception 'retour_operations_d_inventaire : des régularisations d''inventaire existent ; les relever et les retirer d''abord.';
  end if;
  if exists (select 1 from public.plan_comptable_dossier p where p.role in ('charges_constatees_avance', 'produits_constates_avance',
               'factures_non_parvenues', 'factures_a_etablir', 'tva_factures_non_parvenues', 'tva_factures_a_etablir')) then
    raise exception 'retour_operations_d_inventaire : un plan de dossier règle un rôle des régularisations ; le rendre au défaut d''abord.';
  end if;
end
$garde$;

drop function public.retirer_operation_inventaire(uuid, integer);
drop function public.enregistrer_operation_inventaire(uuid, jsonb, jsonb, integer);
drop trigger ecritures_brouillon_inventaire on public.ecritures_brouillon;
drop function public.garder_ecriture_d_inventaire();
-- Les contraintes de ses paires avec les sources sœurs (MCB5g, LIA2, AFF2, EL2, la sortie), si l'une d'elles est en base, quel
-- que soit l'ordre des collages : la colonne retirée les emporterait, le retour les nomme.
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_inventaire_hors_de_l_ouverture;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_inventaire_hors_des_stocks;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_inventaire_hors_de_l_affectation;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_libre_hors_de_l_inventaire;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_inventaire_hors_des_sorties;
-- La paire avec le solde d'ouverture d'un compte ajouté (BANQUE-NEUF-Q1 (A), la préparée 69), si elle est en base.
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_inventaire_hors_du_solde_d_ouverture;
alter table public.ecritures_brouillon drop constraint ecritures_brouillon_inventaire_sans_autre_source;
drop index public.ecritures_brouillon_operation_inventaire;
alter table public.ecritures_brouillon drop column operation_inventaire_id;
drop table public.operations_inventaire;
drop function public.garder_operations_inventaire();
drop function public.inventaire_rogne(text);
drop function public.inventaire_entier(jsonb);
delete from public.roles_comptables where role in ('charges_constatees_avance', 'produits_constates_avance',
  'factures_non_parvenues', 'factures_a_etablir', 'tva_factures_non_parvenues', 'tva_factures_a_etablir');
