-- LES OBJETS D'HIER : ce qu'une migration de l'export trouvait en base, que l'instantané du socle ne porte plus (une
-- migration suivante les a supprimés ou remplacés), et que `rejouer.py` pose juste avant elle. Leur forme vient de
-- l'histoire du dépôt — le socle d'avant cette migration —, jamais d'une supposition : chaque bloc cite son commit.
-- Un bloc s'ouvre par une ligne « -- avant <version>_<nom> » et se pose dans une transaction à lui, sous le propriétaire.
--
-- Les objets d'hier que la migration supprime aussitôt sans en lire la forme (les policies « cabinet admins full access »
-- de multi_cabinet_rls, la contrainte lignes_bancaires_un_seul_rapprochement d'avant affectation_des_mouvements_bancaires)
-- ne sont pas ici : `rejouer.py` leur pose une forme provisoire (règle 4), dite à son journal.

-- avant 20261009185236_notes_internes_du_cabinet
-- La note d'un document divers, que cette migration recopie dans `notes_internes` et que P0 (20261106120000) supprime :
-- le socle la portait jusqu'à P0 (`git show 10754fb~1:supabase/schema/socle/1_tables_sans_migration.sql`, table
-- documents_divers : « notes text »).
alter table public.documents_divers add column notes text;

-- avant 20261103114023_sens_des_regles_ignorees
-- La clé unique d'hier des règles « toujours ignorer », que la garde de tête de cette migration exige avant de la
-- remplacer par regles_bancaires_ignorees_unique (même source : « UNIQUE (dossier_id, motif) »).
alter table public.regles_bancaires_ignorees add constraint regles_bancaires_ignorees_dossier_id_motif_key UNIQUE (dossier_id, motif);

-- avant 20261204111313_adresse_de_collecte_sans_accents
-- Le corps d'hier de `generate_code_email` (990ac43e… sans ses fins de ligne Windows) et son déclencheur, que la garde de tête de
-- cette migration (CODEMAIL) exige avant de remplacer le corps. Le socle porte depuis le corps qu'elle a posé (le premier manque,
-- 42883, l'y fait poser), et la règle 1 laisse le déclencheur à cette migration, son nom paraissant dans le texte de sa garde :
-- sans ce bloc, sa garde la refuserait. Même source que le socle d'avant elle (`git show <le commit qui pose ce bloc>~1:supabase/
-- schema/socle/2_objets_sans_migration.sql`) et que son retour (supabase/preparees/retour/20261204100100_retour_adresse_de_collecte_
-- sans_accents.sql) ; le déclencheur, celui que sa garde relit (`pg_get_triggerdef`).
CREATE OR REPLACE FUNCTION public.generate_code_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if new.code_email is null then
    new.code_email := lower(regexp_replace(coalesce(new.nom, 'dossier'), '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(new.id::text, 1, 6);
  end if;
  return new;
end;
$function$;
create or replace trigger trg_generate_code_email BEFORE INSERT ON public.dossiers FOR EACH ROW EXECUTE FUNCTION generate_code_email();

-- avant 20261206191106_lectures_du_client_resserrees
-- Les huit policies d'hier des tables du socle que cette migration (B6c) récrit en place (`alter policy`) et dont sa garde de
-- tête relit la forme (la commande, la nature, les rôles et l'empreinte de chaque expression) : aucune migration ne les crée, le
-- socle les pose donc dès qu'il le peut (règle 2) — sous la forme qu'elle leur a donnée, que sa garde refuserait, et « membres
-- peuvent deposer des documents » pas avant elle (elle appelle `fichier_neuf_de_l_appelant`, qu'elle crée). Chacune se retire et
-- se pose ici sous sa forme d'avant, puis la migration la récrit. Même source que le socle d'avant elle (`git show <le commit qui
-- pose ce bloc>~1:supabase/schema/socle/1_tables_sans_migration.sql`) et que son retour (supabase/preparees/retour/
-- 20261204200100_retour_lectures_du_client_resserrees.sql). `sous_dossiers_select` et `tiers_categories_select`, que la règle 1
-- laisse à multi_cabinet_rls, n'y sont pas.
drop policy if exists "membres peuvent lire leurs cotisations" on public.cotisations_declarees;
create policy "membres peuvent lire leurs cotisations" on public.cotisations_declarees
  for select to public
  using ((EXISTS ( SELECT 1
   FROM memberships m
  WHERE ((m.dossier_id = cotisations_declarees.dossier_id) AND (m.user_id = auth.uid())))));
drop policy if exists "membres peuvent lire leurs documents" on public.documents_divers;
create policy "membres peuvent lire leurs documents" on public.documents_divers
  for select to public
  using ((EXISTS ( SELECT 1
   FROM memberships m
  WHERE ((m.dossier_id = documents_divers.dossier_id) AND (m.user_id = auth.uid())))));
drop policy if exists "membres peuvent deposer des documents" on public.documents_divers;
create policy "membres peuvent deposer des documents" on public.documents_divers
  for insert to public
  with check ((EXISTS ( SELECT 1
   FROM memberships m
  WHERE ((m.dossier_id = documents_divers.dossier_id) AND (m.user_id = auth.uid())))));
drop policy if exists "membres peuvent lire leurs informations" on public.informations_dossier;
create policy "membres peuvent lire leurs informations" on public.informations_dossier
  for select to public
  using ((EXISTS ( SELECT 1
   FROM memberships m
  WHERE ((m.dossier_id = informations_dossier.dossier_id) AND (m.user_id = auth.uid())))));
drop policy if exists "membres peuvent deposer leurs informations" on public.informations_dossier;
create policy "membres peuvent deposer leurs informations" on public.informations_dossier
  for insert to public
  with check ((EXISTS ( SELECT 1
   FROM memberships m
  WHERE ((m.dossier_id = informations_dossier.dossier_id) AND (m.user_id = auth.uid())))));
drop policy if exists "membres peuvent modifier leurs informations" on public.informations_dossier;
create policy "membres peuvent modifier leurs informations" on public.informations_dossier
  for update to public
  using ((EXISTS ( SELECT 1
   FROM memberships m
  WHERE ((m.dossier_id = informations_dossier.dossier_id) AND (m.user_id = auth.uid())))))
  with check ((EXISTS ( SELECT 1
   FROM memberships m
  WHERE ((m.dossier_id = informations_dossier.dossier_id) AND (m.user_id = auth.uid())))));
drop policy if exists "membres peuvent lire leurs references annuelles" on public.references_annuelles;
create policy "membres peuvent lire leurs references annuelles" on public.references_annuelles
  for select to public
  using ((EXISTS ( SELECT 1
   FROM memberships m
  WHERE ((m.dossier_id = references_annuelles.dossier_id) AND (m.user_id = auth.uid())))));
drop policy if exists "membres peuvent lire leurs references postes" on public.references_postes_annuels;
create policy "membres peuvent lire leurs references postes" on public.references_postes_annuels
  for select to public
  using ((EXISTS ( SELECT 1
   FROM memberships m
  WHERE ((m.dossier_id = references_postes_annuels.dossier_id) AND (m.user_id = auth.uid())))));
