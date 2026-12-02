-- LE RETOUR DE `signe_et_chronologie_a_la_validation` (supabase/preparees/20261202160000_signe_et_chronologie_a_la_validation.sql ;
-- FACT2-Q3 et FACT2-Q4) : il retire le déclencheur et sa fonction, rien d'autre — aucune donnée : une facture validée sous
-- ces règles garde ses montants et sa date, et une facture au TTC négatif, ou une facture du client « Ventes » datée d'avant
-- la plus récente du dossier dans une autre série, se valide de nouveau, comme avant. Il se COLLE (ses deux instructions de
-- retrait retiennent l'outil), dans une transaction, sur l'accord du cabinet.

do $garde$
begin
  if to_regprocedure('public.garder_signe_et_chronologie_a_la_validation()') is null
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.factures_emises'::regclass
                     and t.tgname = 'factures_emises_signe_et_chronologie') then
    raise exception 'La migration signe_et_chronologie_a_la_validation n''est pas en base : rien à défaire.';
  end if;
end
$garde$;

drop trigger factures_emises_signe_et_chronologie on public.factures_emises;
drop function public.garder_signe_et_chronologie_a_la_validation();
