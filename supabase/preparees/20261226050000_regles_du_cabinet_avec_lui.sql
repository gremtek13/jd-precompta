-- LES RÈGLES APPRISES POUR TOUT LE CABINET PARTENT AVEC LUI (établi le 25/12/2026 par la répétition des chemins destructifs,
-- outils/repetition/fonctionsEnBase.mts, section 12, sur une copie de la réplique à 334). Migration PRÉPARÉE n° 101, pas appliquée.
-- VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique. Son retour :
-- supabase/preparees/retour/20261226050100_retour_regles_du_cabinet_avec_lui.sql ; son essai : supabase/essais/reglesDuCabinetAvecLui.sql
-- (une réplique, une transaction qui s'annule).
--
-- LE DÉFAUT. Une règle de `tiers_categories_cabinet` (FichePiece, « pour tout le cabinet » ; CategoriserTiersModal) cite son cabinet
-- par une clé étrangère SANS action (`tiers_categories_cabinet_cabinet_id_fkey`, NO ACTION) et sa catégorie par une clé en cascade.
-- Posée sur une catégorie d'un dossier, elle part avec le dossier ; posée sur une catégorie COMMUNE (`dossier_id` nul), elle ne
-- part avec rien, et aucun écran ne la retire. Le cabinet vidé de ses dossiers et de son équipe, delete-cabinet voit la base refuser
-- sa ligne (23503) : le super-administrateur ne peut plus le supprimer par l'application. Rejoué : un cabinet qui a appris une
-- règle sur la catégorie commune « loyer », ses cinq dossiers supprimés par l'écran, son équipe retirée, son chef confirmé —
-- « cabinets 23503 … tiers_categories_cabinet_cabinet_id_fkey », le chef rétabli, le cabinet resté.
--
-- CE QU'ELLE POSE, et rien d'autre : la même clé étrangère, au même nom, sur la même colonne, `on delete cascade` — comme les
-- cinq autres tables qui ne vivent que par leur cabinet (`plan_comptable_cabinet`, `options_des_cabinets`, `copies_des_fichiers`,
-- `originaux_liberes`, `consommations_de_l_assistant` ; relevé au catalogue de la production à 337 le 25/12/2026, avec les trois clés
-- sans action vers `cabinets` : `dossiers`, `cabinet_admins` et celle-ci ; aucune clé ne cite `tiers_categories_cabinet`, la cascade
-- n'emporte rien d'autre ; aucune policy n'ouvre la suppression d'un cabinet, que seule la clé du service fait). La ligne du cabinet ne part toujours que vide de dossiers et de membres : les clés de `dossiers` et de
-- `cabinet_admins` restent sans action, et c'est elles que delete-cabinet attend (son en-tête) ; les règles d'un cabinet n'ont aucun
-- sens sans lui (elles ne se lisent que par `cabinet_id`), et la sauvegarde d'un dossier ne les porte pas (`acces: 'cabinet'`) — une
-- règle posée sur une catégorie DU dossier part déjà avec lui (la clé de sa catégorie), et sa restauration ne la rend pas : hier comme
-- demain, la 101 n'y change rien. delete-cabinet n'a rien à changer : il ne lit les règles qu'après un refus (23503).
-- ÉCARTÉES : retirer les règles dans delete-cabinet avant le cabinet (sans transaction, un refus qui suit les aurait perdues, le
-- cabinet resté) ; un écran qui les retire (un geste de plus pour un super-administrateur qui supprime, et rien ne le dirait) ;
-- `on delete set null` (la colonne est NOT NULL, et une règle sans cabinet ne serait plus lue par personne).
--
-- CE QU'ELLE DÉTRUIT : rien à l'application. Ensuite, la suppression d'un cabinet — le geste du seul super-administrateur, après la
-- confirmation de delete-cabinet — retire avec lui ses règles apprises. C'est une suppression de données en cascade de plus : elle
-- attend l'ACCORD EXPLICITE du cabinet.
--
-- CE QU'ELLE NE CHANGE PAS : aucune autre table, colonne, donnée, policy, aucun droit, aucun déclencheur, aucune fonction.
--
-- COMMENT ELLE S'APPLIQUE : COLLÉE — la clé se retire pour se reposer (`alter table … drop constraint`, le mot retient l'outil), dans
-- une transaction, avec sa ligne d'historique (CLAUDE.md, « Quand apply_migration attend une confirmation »). Indépendante des autres
-- préparées. Le jour de son application : le fichier entre dans supabase/schema/ sous la version que porte sa ligne d'historique,
-- texte inchangé ; dans src/lib/sauvegarde.ts, la relation `tiers_categories_cabinet → cabinets` passe de `aLaSuppression: 'bloque'`
-- à `'cascade'` (le test qui la confronte à l'export le demande) ; le refus des règles de delete-cabinet (`seulesSesReglesLeRetiennent`)
-- ne se voit plus, et peut rester.
--
-- SON RETOUR rend la clé sans action, collé aussi.

-- ══ 0. La garde de tête ══════════
do $garde$
begin
  if exists (select 1 from pg_constraint c where c.conname = 'tiers_categories_cabinet_cabinet_id_fkey'
               and c.conrelid = 'public.tiers_categories_cabinet'::regclass and c.confdeltype = 'c') then
    raise exception 'La migration regles_du_cabinet_avec_lui est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- La clé qu'elle remplace, telle qu'elle est en production (relevée le 25/12/2026 sur une copie de la réplique égale à 334).
  if (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conname = 'tiers_categories_cabinet_cabinet_id_fkey'
        and c.conrelid = 'public.tiers_categories_cabinet'::regclass)
     is distinct from 'FOREIGN KEY (cabinet_id) REFERENCES cabinets(id)' then
    raise exception 'regles_du_cabinet_avec_lui : la clé tiers_categories_cabinet_cabinet_id_fkey n''est plus celle sur laquelle elle a été écrite : relire la migration.';
  end if;
end
$garde$;

-- ══ 1. La clé, en cascade ══════════
alter table public.tiers_categories_cabinet
  drop constraint tiers_categories_cabinet_cabinet_id_fkey,
  add constraint tiers_categories_cabinet_cabinet_id_fkey foreign key (cabinet_id) references public.cabinets (id) on delete cascade;

comment on constraint tiers_categories_cabinet_cabinet_id_fkey on public.tiers_categories_cabinet is
  'Une règle apprise pour tout le cabinet part avec lui (préparée n° 101, regles_du_cabinet_avec_lui) : le cabinet ne part que vide de dossiers et de membres.';
