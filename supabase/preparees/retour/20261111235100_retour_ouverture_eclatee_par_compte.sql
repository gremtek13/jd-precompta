-- LE RETOUR de la migration `ouverture_eclatee_par_compte` (supabase/schema/20261127055700_…, en production depuis le
-- 27/11/2026, 258 ; ligne 26.6, MCB5, sixième
-- partie). Il retire la garde, les trois fonctions, la contrainte, l'index et la colonne `ouverture_compte_bancaire_id` du
-- brouillon : DESTRUCTIF par sa forme (des `drop`), il ne perd pourtant rien, car il se REFUSE tant qu'une écriture porte
-- cette source — sans elle, l'éclatement deviendrait une écriture que rien n'explique, et que la validation figerait. À
-- coller par le cabinet, avant le retour de `comptes_bancaires` (MCB1), que la colonne cite. `COMPTES_BANCAIRES_PREVUS` se
-- rebaisse AVANT lui (src/lib/comptesBancaires.ts, et sa copie dans l'assistant, redéployé) : levé, les écrans, la sauvegarde
-- et l'assistant liraient la colonne qu'il retire.

do $garde$
begin
  if to_regprocedure('public.ecrire_ouverture_eclatee(uuid, integer, jsonb)') is null then
    raise exception 'La migration ouverture_eclatee_par_compte n''est pas en base : rien à retirer.';
  end if;
  -- Le filet de la validation (MCB5G-Q2) appelle `ouverture_eclatee_attendue` : retirée sous lui, toute validation tomberait.
  if to_regprocedure('public.garder_ouverture_eclatee_a_la_validation()') is not null then
    raise exception 'Le filet de la validation (ouverture_eclatee_a_la_validation, MCB5G-Q2) est en base : son retour se colle d''abord.';
  end if;
  -- Et celui de l'ouverture suivante (MCBR-Q2), préparé le 27/11/2026, qui l'appelle aussi, à la fin de chaque validation.
  if to_regprocedure('public.garder_ouverture_suivante_a_la_validation()') is not null then
    raise exception 'Le filet de l''ouverture suivante (ouverture_suivante_a_la_validation, MCBR-Q2) est en base : son retour se colle d''abord.';
  end if;
  -- Et celui de la banque partagée (MCBR2-Q2), en production depuis le 28/11/2026 (264), qui lit `soldes_des_comptes_au_trente_et_un` à la fin de
  -- chaque validation.
  if to_regprocedure('public.garder_banque_partagee_a_la_validation()') is not null then
    raise exception 'Le filet de la banque partagée (banque_partagee_a_la_validation, MCBR2-Q2) est en base : son retour se colle d''abord.';
  end if;
  if exists (select 1 from public.ecritures_brouillon where ouverture_compte_bancaire_id is not null) then
    raise exception 'Des écritures éclatent l''ouverture de la banque : le retour se refuse tant qu''elles existent (une validation les aurait figées, ou les recomposer à vide les retire).';
  end if;
end
$garde$;

drop trigger ecritures_brouillon_ouverture_eclatee on public.ecritures_brouillon;
drop function public.garder_ecriture_ouverture_eclatee();
drop function public.ecrire_ouverture_eclatee(uuid, integer, jsonb);
drop function public.ouverture_eclatee_attendue(uuid, integer);
drop function public.soldes_des_comptes_au_trente_et_un(uuid, integer);
alter table public.ecritures_brouillon drop constraint ecritures_brouillon_ouverture_eclatee;
-- Les contraintes de ses paires avec les sources sœurs (INV2, LIA2), si l'une d'elles est en base, quel que soit l'ordre
-- des collages : la colonne retirée les emporterait, le retour les nomme.
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_inventaire_hors_de_l_ouverture;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_stock_hors_de_l_ouverture;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_affectation_hors_de_l_ouverture;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_libre_hors_de_l_ouverture;
drop index public.ecritures_brouillon_ouverture_compte_bancaire_id_idx;
alter table public.ecritures_brouillon drop column ouverture_compte_bancaire_id;
