-- LE RETOUR DE CATDOS2-Q1 (`citations_entre_dossiers`, supabase/preparees/20261202140000_citations_entre_dossiers.sql) : retire
-- ce que la migration a posé, et rien d'autre — les onze déclencheurs du citant, les six du cité, la porte d'accès des trois
-- tables qui ne la portaient pas (`emails_envoyes`, `facture_superpdp_events`, `supplements`), puis les deux fonctions. Aucune
-- donnée ne change : les clés étrangères simples d'hier restent, et une ligne qui cite ce qui appartient à un autre dossier
-- redevient possible sur ces onze couples, comme avant ; un bien, un mouvement, un véhicule, un devis, un e-mail envoyé ou un emprunt peut de
-- nouveau changer de dossier. CATDOS-Q1 (`citations_dans_leur_dossier`) reste en place : son retour, s'il le faut, vient APRÈS
-- celui-ci.
-- Il contient des retraits : il se colle dans l'éditeur SQL de Supabase, dans une transaction, avec la ligne d'historique
-- (CLAUDE.md, « Quand `apply_migration` attend une confirmation qui n'arrive pas »).
do $garde$
begin
  if to_regprocedure('public.garder_citation_entre_dossiers()') is null
     or to_regprocedure('public.garder_dossier_d_un_objet_cite_entre_dossiers()') is null then
    raise exception 'CATDOS2-Q1, retour : la migration n''est pas en base : rien à retirer.';
  end if;
end
$garde$;
drop trigger emails_envoyes_vers_un_autre_dossier on public.emails_envoyes;
drop trigger emprunts_vers_un_autre_dossier on public.emprunts;
drop trigger devis_vers_un_autre_dossier on public.devis;
drop trigger vehicules_vers_un_autre_dossier on public.vehicules;
drop trigger lignes_bancaires_vers_un_autre_dossier on public.lignes_bancaires;
drop trigger immobilisations_vers_un_autre_dossier on public.immobilisations;
drop trigger supplements_tient_sa_citation_facture on public.supplements;
drop trigger lignes_bancaires_tient_sa_citation_emprunt on public.lignes_bancaires;
drop trigger immobilisations_tient_sa_citation_piece on public.immobilisations;
drop trigger factures_emises_tient_sa_citation_facture_origine on public.factures_emises;
drop trigger facture_superpdp_events_tient_sa_citation_facture on public.facture_superpdp_events;
drop trigger emails_envoyes_tient_sa_citation_facture on public.emails_envoyes;
drop trigger emails_envoyes_tient_sa_citation_devis on public.emails_envoyes;
drop trigger ecritures_brouillon_tient_sa_citation_vehicule on public.ecritures_brouillon;
drop trigger ecritures_brouillon_tient_sa_citation_piece on public.ecritures_brouillon;
drop trigger ecritures_brouillon_tient_sa_citation_ligne_bancaire on public.ecritures_brouillon;
drop trigger ecritures_brouillon_tient_sa_citation_immobilisation on public.ecritures_brouillon;
drop trigger _acces_avant_les_gardes on public.supplements;
drop trigger _acces_avant_les_gardes on public.facture_superpdp_events;
drop trigger _acces_avant_les_gardes on public.emails_envoyes;
drop function public.garder_dossier_d_un_objet_cite_entre_dossiers();
drop function public.garder_citation_entre_dossiers();
