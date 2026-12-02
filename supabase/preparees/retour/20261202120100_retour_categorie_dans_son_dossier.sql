-- LE RETOUR DE CATDOS-Q1 (`categorie_dans_son_dossier`, supabase/preparees/20261202120000_categorie_dans_son_dossier.sql) :
-- retire ce que la migration a posé, et rien d'autre — les trois déclencheurs de la garde, la porte d'accès de
-- `tiers_categories` (que la migration y a posée), puis la fonction. Aucune donnée ne change : les clés étrangères
-- simples d'hier restent, et une ligne qui cite la catégorie d'un autre dossier redevient possible, comme avant.
-- Il contient des retraits : il se colle dans l'éditeur SQL de Supabase, dans une transaction, avec la ligne d'historique
-- (CLAUDE.md, « Quand `apply_migration` attend une confirmation qui n'arrive pas »).
do $garde$
begin
  if to_regprocedure('public.garder_categorie_dans_son_dossier()') is null then
    raise exception 'CATDOS-Q1, retour : la migration n''est pas en base : rien à retirer.';
  end if;
end
$garde$;
drop trigger tiers_categories_a_categorie_de_leur_dossier on public.tiers_categories;
drop trigger lignes_bancaires_a_categorie_de_leur_dossier on public.lignes_bancaires;
drop trigger pieces_a_categorie_de_leur_dossier on public.pieces;
drop trigger _acces_avant_les_gardes on public.tiers_categories;
drop function public.garder_categorie_dans_son_dossier();
