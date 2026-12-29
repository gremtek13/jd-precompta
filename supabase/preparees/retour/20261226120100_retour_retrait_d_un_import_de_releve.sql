-- RETOUR DE 20261226120000_retrait_d_un_import_de_releve (IMPORT-COMPTE-Q1 et Q2, RETRAITIMPORT-Q6 (A), la n° 128, en production depuis le 29/12/2026, 348, collée) — À COLLER, et seulement
-- sur l'accord du cabinet : il DÉTRUIT la fonction `retirer_import_de_releve`, la trace des imports retirés (sa table, ses lignes, ses
-- policies, sa garde, sa porte, sa restrictive si elle y est) et la fonction de sa garde. Ce qu'il rend : la base d'avant, où ni le
-- contrôle d'un relevé importé sous le mauvais compte, ni les mouvements d'un relevé importé sans ses soldes, ne se retirent par un
-- chemin de l'application (le fichier se renomme). Les imports déjà retirés NE REVIENNENT PAS : leurs mouvements et leurs contrôles
-- sont partis, et leur trace part avec ce retour — la relever d'abord (un SELECT sur `retraits_d_imports_de_releve`) si le cabinet
-- veut la garder hors de la base. Baisser d'abord `RETRAIT_D_UN_IMPORT_PREVU` (src/lib/retraitDUnImport.ts) : l'onglet Banque n'offre
-- plus le geste.

do $garde$
begin
  if to_regprocedure('public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer)') is null
     or to_regclass('public.retraits_d_imports_de_releve') is null then
    raise exception 'retour_retrait_d_un_import_de_releve : la migration retrait_d_un_import_de_releve n''est pas en base.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer)')) is distinct from 'bf62b9af8698ed1731474b90234a0a87'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.garder_retraits_d_imports_de_releve()')) is distinct from '93d92761232e53c9858532874f0ac598' then
    raise exception 'retour_retrait_d_un_import_de_releve : la fonction ou la garde en base n''est plus celle que la migration a posée : relire le retour contre la base.';
  end if;
end
$garde$;

drop function public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer);
drop table public.retraits_d_imports_de_releve;
drop function public.garder_retraits_d_imports_de_releve();
