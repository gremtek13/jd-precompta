-- LA REPRISE D'UN ACOMPTE NE RETIENT PLUS LA SUPPRESSION DE SON DOSSIER (établi le 25/12/2026 par la sauvegarde des dossiers riches,
-- outils/repetition/sauvegardeEnBase.mts, sur une copie de la réplique à 334). Migration PRÉPARÉE n° 119, pas appliquée.
-- VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique. Son retour :
-- supabase/preparees/retour/20261226060100_retour_reprise_d_acompte_differee.sql ; son essai : supabase/essais/repriseDAcompteDifferee.sql
-- (une réplique, une transaction qui s'annule).
--
-- LE DÉFAUT. `facture_lignes.reprise_facture_id` (P5b, `acomptes_des_devis`, 05/11/2026) cite la facture d'acompte que la ligne d'une
-- finale reprend, par une clé étrangère SANS action, non différable. La migration d'origine le voulait ainsi : « une facture validée ne
-- se supprime qu'avec son dossier, qui emporte aussi la ligne qui la reprend ». Ce n'est pas vrai : la ligne qui reprend n'a pas de
-- `dossier_id`, elle part avec SA facture (la cascade de `facture_lignes_facture_id_fkey`), au second rang de la cascade du dossier.
-- Les deux factures partent dans la même instruction de retrait (la cascade de `factures_emises_dossier_id_fkey`), et Postgres joue ensuite,
-- ligne par ligne, les déclencheurs des clés : pour l'acompte, rangé AVANT sa finale, il vérifie la clé sans action pendant que la
-- ligne de la finale est encore là — 23503, « Key is still referenced from table facture_lignes ». Rejoué : le dossier redevable de
-- facturationEnBase.mts et celui du praticien (praticienEnBase.mts), qui portent un acompte et sa finale, ne se suppriment ni par
-- `supprimerDossierDefinitivement` (le chef), ni par le super-administrateur ; le départ d'un client (INAL5) s'arrête là, et toute
-- répétition de la restauration de ce dossier aussi (la restauration n'écrase jamais un dossier resté). Aucune autre clé sans action ni
-- restrictive de `public` ne part d'une table sans `dossier_id` vers une table d'un dossier (relevé au catalogue le même jour).
--
-- CE QU'ELLE POSE, et rien d'autre : la même clé, sur la même colonne, au même nom, DIFFÉRABLE, DIFFÉRÉE d'emblée (`deferrable initially
-- deferred`) : vérifiée à la fin de la transaction, quand la finale et sa ligne sont parties avec le dossier. Une ligne qui reprend
-- retient toujours la suppression de l'acompte seul — à la validation de la transaction au lieu de la fin de l'ordre ; aucune fonction
-- de la base n'attrape ce refus-là (aucune ne nomme `foreign_key_violation` ou 23503 sur `facture_lignes`, relevé le même jour), et une
-- facture validée ne se supprime de toute façon pas (sa garde) : rien ne change pour l'application. Relu au catalogue de la
-- production à 337 le 25/12/2026 : aucune fonction de `public` n'attrape `foreign_key_violation` ni ne pose `set constraints` (une seule
-- fonction du schéma `storage` le fait, dans sa transaction à elle) ; aucun écran ne redit un 23503 d'une facture ; une ligne
-- ne reçoit `reprise_facture_id` que de `facturer_devis` (sous `jd.reprises_facture`), qui la tire des acomptes en vigueur : la
-- clé différée ne laisse passer, le temps d'une transaction, aucune reprise d'une facture absente qu'une fonction lirait.
-- ÉCARTÉES : `on delete cascade` (la suppression d'un acompte emporterait la ligne d'une AUTRE facture, celle qui le reprend, sans le
-- dire) ; `on delete set null` (une ligne négative sans ce qu'elle reprend, ce que la migration d'origine refusait) ; un `dossier_id`
-- sur `facture_lignes` (une colonne, sa garde, la sauvegarde et la restauration à reprendre pour un ordre de déclencheurs).
--
-- CE QU'ELLE DÉTRUIT : rien. Aucune ligne, aucune colonne, aucun droit ; elle ne supprime rien et ne change le sens d'aucune clé.
--
-- CE QU'ELLE NE CHANGE PAS : aucune autre table, colonne, donnée, policy, aucun droit, aucun déclencheur, aucune fonction ; la sauvegarde
-- (lib/sauvegarde.ts) garde la relation `facture_lignes.reprise_facture_id → factures_emises` telle quelle (`aLaSuppression` : la
-- suppression de l'acompte seul reste retenue).
--
-- COMMENT ELLE S'APPLIQUE : par l'outil `apply_migration` (aucun mot qui le retienne). Indépendante des autres préparées. Le jour de son
-- application : le fichier entre dans supabase/schema/ sous la version que porte sa ligne d'historique, texte inchangé, puis les trois
-- contrôles de l'export ; sauvegardeEnBase.mts rejoué rend les deux dossiers supprimés et restaurés.
--
-- SON RETOUR rend la clé non différable, par l'outil aussi.

-- ══ 0. La garde de tête ══════════
do $garde$
begin
  if exists (select 1 from pg_constraint c where c.conname = 'facture_lignes_reprise_facture_id_fkey'
               and c.conrelid = 'public.facture_lignes'::regclass and c.condeferrable and c.condeferred) then
    raise exception 'La migration reprise_d_acompte_differee est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- La clé qu'elle change, telle qu'elle est en production (relevée le 25/12/2026 sur une copie de la réplique égale à 334).
  if (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conname = 'facture_lignes_reprise_facture_id_fkey'
        and c.conrelid = 'public.facture_lignes'::regclass)
     is distinct from 'FOREIGN KEY (reprise_facture_id) REFERENCES factures_emises(id)' then
    raise exception 'reprise_d_acompte_differee : la clé facture_lignes_reprise_facture_id_fkey n''est plus celle sur laquelle elle a été écrite : relire la migration.';
  end if;
end
$garde$;

-- ══ 1. La clé, différée ══════════
alter table public.facture_lignes
  alter constraint facture_lignes_reprise_facture_id_fkey deferrable initially deferred;

comment on constraint facture_lignes_reprise_facture_id_fkey on public.facture_lignes is
  'La facture d''acompte que la ligne reprend (P5b). Différée (la préparée n° 119, reprise_d_acompte_differee) : vérifiée à la fin de la transaction, pour que la suppression d''un dossier emporte l''acompte et la finale qui le reprend quel que soit l''ordre de leurs déclencheurs ; la suppression de l''acompte seul reste refusée.';
