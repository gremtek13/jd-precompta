-- LE RETOUR DE CATDOS-Q1 (`citations_dans_leur_dossier`, supabase/preparees/20261202120000_citations_dans_leur_dossier.sql) :
-- retire ce que la migration a posé, et rien d'autre — les huit déclencheurs du citant, les trois du cité, la porte d'accès de
-- `tiers_categories` (que la migration y a posée), puis les deux fonctions. Aucune donnée ne change : les clés étrangères
-- simples d'hier restent, et une ligne qui cite ce qui appartient à un autre dossier redevient possible, comme avant ; une
-- nature, une échéance ou une déclaration peut de nouveau changer de dossier.
-- Il contient des retraits : il se colle dans l'éditeur SQL de Supabase, dans une transaction, avec la ligne d'historique
-- (CLAUDE.md, « Quand `apply_migration` attend une confirmation qui n'arrive pas »).
do $garde$
begin
  if to_regprocedure('public.garder_citation_dans_son_dossier()') is null
     or to_regprocedure('public.garder_dossier_d_un_objet_cite()') is null then
    raise exception 'CATDOS-Q1, retour : la migration n''est pas en base : rien à retirer.';
  end if;
end
$garde$;
drop trigger declarations_tva_vers_un_autre_dossier on public.declarations_tva;
drop trigger cotisations_declarees_vers_un_autre_dossier on public.cotisations_declarees;
drop trigger natures_immobilisation_vers_un_autre_dossier on public.natures_immobilisation;
drop trigger ecritures_brouillon_tient_sa_citation_declaration on public.ecritures_brouillon;
drop trigger documents_divers_tient_sa_citation_cotisation on public.documents_divers;
drop trigger immobilisations_tient_sa_citation_nature on public.immobilisations;
drop trigger tiers_categories_tient_sa_citation_categorie on public.tiers_categories;
drop trigger lignes_bancaires_tient_sa_citation_declaration on public.lignes_bancaires;
drop trigger lignes_bancaires_tient_sa_citation_cotisation on public.lignes_bancaires;
drop trigger lignes_bancaires_tient_sa_citation_categorie on public.lignes_bancaires;
drop trigger pieces_verifie_sa_citation_categorie on public.pieces;
drop trigger _acces_avant_les_gardes on public.tiers_categories;
drop function public.garder_dossier_d_un_objet_cite();
drop function public.garder_citation_dans_son_dossier();
