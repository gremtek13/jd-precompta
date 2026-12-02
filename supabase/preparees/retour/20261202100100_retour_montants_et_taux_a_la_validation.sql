-- LE RETOUR DE `montants_et_taux_a_la_validation` (supabase/preparees/20261202100000_montants_et_taux_a_la_validation.sql ;
-- FACT2-Q1 et FACT2-Q2) : il retire le déclencheur et sa fonction, rien d'autre — aucune donnée : une facture validée sous
-- ces règles garde ses montants et ses lignes, et une facture dont l'en-tête n'est pas la somme de ses lignes, ou une ligne
-- taxée d'une franchise ou d'un exonéré, se valide de nouveau, comme avant. Il se COLLE (ses deux instructions de retrait
-- retiennent l'outil), dans une transaction, sur l'accord du cabinet.

do $garde$
begin
  if to_regprocedure('public.garder_montants_a_la_validation()') is null
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.factures_emises'::regclass
                     and t.tgname = 'factures_emises_figees_montants') then
    raise exception 'La migration montants_et_taux_a_la_validation n''est pas en base : rien à défaire.';
  end if;
end
$garde$;

drop trigger factures_emises_figees_montants on public.factures_emises;
drop function public.garder_montants_a_la_validation();
