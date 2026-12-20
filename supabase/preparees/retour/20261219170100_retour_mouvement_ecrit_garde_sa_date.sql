-- LE RETOUR DE LA MIGRATION n° 61, `mouvement_ecrit_garde_sa_date` (en production depuis le 20/12/2026, collée par le
-- cabinet, 330 : supabase/schema/20261220123000_mouvement_ecrit_garde_sa_date.sql).
-- À COLLER, sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire la garde de la date et du montant d'un
-- mouvement écrit et sa fonction, rien d'autre — ni table, ni colonne, ni donnée. Ce qu'il rend : la base d'avant, où la date et
-- le montant d'un mouvement classé d'un exercice ouvert se changent par l'API (aucun écran ne le fait). Aucun mouvement ne change :
-- la garde n'écrit rien. Aucune barre oblique inverse.

do $garde$
begin
  if to_regprocedure('public.garder_date_et_montant_d_un_mouvement_ecrit()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.lignes_bancaires'::regclass
                     and tgname = 'lignes_bancaires_une_fois_ecrites_gardent_date_et_montant') then
    raise exception 'La migration mouvement_ecrit_garde_sa_date n''est pas en base : rien à retirer.';
  end if;
end
$garde$;

drop trigger lignes_bancaires_une_fois_ecrites_gardent_date_et_montant on public.lignes_bancaires;
drop function public.garder_date_et_montant_d_un_mouvement_ecrit();

do $fin$
begin
  if to_regprocedure('public.garder_date_et_montant_d_un_mouvement_ecrit()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.lignes_bancaires'::regclass
                 and tgname = 'lignes_bancaires_une_fois_ecrites_gardent_date_et_montant') then
    raise exception 'Garde de fin : la garde de la date d''un mouvement écrit est encore en base.';
  end if;
end
$fin$;
