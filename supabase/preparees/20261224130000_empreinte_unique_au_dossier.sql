-- COURSES-BASE-Q1 (A) : UN MÊME FICHIER NE FAIT QU'UNE PIÈCE, OU QU'UN DOCUMENT, PAR DOSSIER — EN BASE. La préparée n° 72
-- `empreinte_unique_au_dossier`, préparée le 24/12/2026, PAS APPLIQUÉE. Rien ne se détruit : deux contraintes uniques
-- s'ajoutent, aucune ligne, aucun objet, aucune policy, aucun droit ne change, et le texte ne porte aucun mot de suppression :
-- elle passe par l'outil (`apply_migration`), sur l'accord du cabinet (la fiche EMPREINTE-migration). Le récit : HISTORIQUE.md,
-- « 24/12/2026 — COURSES-BASE-Q1 : L'EMPREINTE UNIQUE AU DOSSIER ». L'essai : supabase/essais/empreinteUniqueAuDossier.sql (sur
-- une réplique seulement : deux sessions de plus, par dblink, déposent le même fichier au même instant). Le retour :
-- supabase/preparees/retour/20261224130100_retour_empreinte_unique_au_dossier.sql (à coller : il retire les deux contraintes).
--
-- LE DÉFAUT (COURSES-BASE-Q1, relevé le 24/12/2026). Deux onglets — deux sessions, du cabinet ou du client — qui déposent le même
-- fichier au même instant font deux pièces : chaque chemin relit l'empreinte juste avant d'écrire (`doublon_au_depot`,
-- `fichierDejaPresent`, les empreintes chargées de l'import, de la réception par la plateforme, de `receive-email`, de
-- `recevoir_achat`), mais entre cette lecture et l'insertion une fenêtre reste, que l'écran ne ferme pas. La décision du cabinet
-- d'octobre 2026 est qu'« un même fichier ne fait ni deux pièces ni deux lectures facturées » (HISTORIQUE.md, 28.8-ClientUpload) ;
-- seule la base la tient pour deux sessions.
--
-- LA RÈGLE, une contrainte par table, TOTALE (comme `pieces_flux_unique`, et comme toute contrainte unique de ce schéma : aucun
-- index partiel, qu'un upsert ne saurait viser — aucun chemin n'en fait sur ces deux tables, relevé le 24/12/2026) :
--   - `pieces_empreinte_unique_au_dossier` : (dossier_id, storage_hash) unique ;
--   - `documents_divers_empreinte_unique_au_dossier` : de même.
-- `nulls distinct`, écrit pour qu'on le lise : une empreinte nulle ne se heurte à rien — les pièces que `superpdp-sync` écrit
-- sans fichier lu, celle qu'un document devient par « C'est une facture » (DocumentsTab), et les lignes d'avant l'empreinte
-- (33 pièces et 30 documents en production le 24/12/2026). Une contrainte IMMÉDIATE, jamais différée : le 23505 tombe à
-- l'insertion ou à la mise à jour qui la heurte, là où chaque chemin le lit à son nom (src/lib/empreinteUniqueAuDossier.ts).
-- La même empreinte dans deux dossiers reste permise : la facture d'honoraires que le cabinet dépose chez son client (LM8) est
-- un fichier du dossier du cabinet ET une pièce du dossier du client.
--
-- CE QU'ELLE NE COUVRE PAS, et pourquoi :
--   - une pièce et un document d'une même empreinte, dans le même dossier : deux tables, qu'aucune contrainte ne joint ; la
--     tenir demanderait un déclencheur sous un verrou du dossier sur chaque insertion des deux tables. Les écrans le refusent
--     avant le dépôt (`fichierDejaPresent` lit les deux), et aucun doublon croisé n'existe en production (relevé le 24/12/2026) ;
--   - une empreinte nulle (ci-dessus) ;
--   - les autres tables d'un dossier qui portent un fichier (les packs, les logos, les originaux des factures reprises, les
--     documents du cabinet) : chacune a sa clé, ou n'est écrite que par une fonction sous son verrou.
--
-- LES LIGNES EN BASE : relevé en production le 24/12/2026, en lecture agrégée, 159 pièces (33 sans empreinte) et 68 documents
-- (30 sans empreinte), aucune empreinte en double dans un dossier, ni dans pieces, ni dans documents_divers, ni de l'une à
-- l'autre. La garde de tête le relit sous un verrou des deux tables, et refuse de poser quoi que ce soit si un doublon est né
-- depuis, en le comptant ; il se règle alors à l'écran (garder une ligne, retirer l'autre), puis la migration se rejoue.
--
-- CE QUE LA POSE VERROUILLE : les deux tables, en ACCESS EXCLUSIVE (le mode que prend l'ajout d'une contrainte unique, mesuré
-- sur la réplique), pris d'un coup au début, dans un ordre fixe, jusqu'à la fin de la transaction — ni une lecture ni une
-- écriture ne passent pendant la construction des deux index, et aucune insertion ne se glisse entre le compte des doublons et
-- la pose. Mesuré le 24/12/2026 sur une copie de réplique de 164 pièces et 70 documents : 4 et 7 ms pour les deux index, une
-- vingtaine de millisecondes de verrou en tout. Mais une transaction qui tient déjà l'une des tables (une lecture longue, un
-- éditeur SQL resté ouvert) fait attendre la pose, et chaque requête de l'application sur ces deux tables, lectures comprises,
-- attend derrière elle jusqu'à son propre délai, que PostgREST abandonne à 8 s (relecture adverse du 24/12/2026, trois sessions
-- sur la copie : une lecture de l'application a attendu 3,1 s derrière la pose, qui attendait une lecture tenue 4 s). D'où le
-- délai d'attente de trois secondes par verrou que la garde de tête pose d'abord (`lock_timeout`, la règle des n° 58 et 60) :
-- au-delà, la pose échoue entière, rien n'est posé, les requêtes qui attendaient passent, et elle se rejoue à un moment calme.
-- Un interblocage (une transaction qui tient `documents_divers` et demande `pieces`), Postgres le tranche au bout d'une seconde
-- en annulant l'une des deux : la pose, qui se rejoue, ou la requête de l'application, qui se refait.
--
-- CE QUE CHAQUE CHEMIN EN FAIT, le drapeau EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE levé (src/lib/empreinteUniqueAuDossier.ts) : le
-- dépôt du client et l'import du cabinet disent « Déjà présent » (le fichier qu'ils venaient de déposer retiré, le retrait
-- vérifié), la fiche d'une pièce et Cotisations la phrase de leur relecture, la réception par la plateforme compte le flux comme
-- importé, le dépôt des honoraires (LM8) la phrase de sa fonction, et la restauration refuse AVANT toute écriture une sauvegarde
-- qui porte deux lignes d'une même empreinte dans un dossier (une sauvegarde prise avant la contrainte peut en porter). Côté Edge
-- Functions, `plateforme-agreee` (`recevoir_achat`) rend « doublon » sous sa jumelle ; `receive-email` noterait la pièce jointe
-- « écartée » au lieu de « déjà présente » tant qu'elle ne lit pas le 23505 à son nom (à écrire avant la levée, la fiche le dit).
--
-- LE RETOUR (à coller) retire les deux contraintes : rien ne se perd, la course se rouvre — deux sessions au même instant
-- refont deux pièces d'un même fichier, comme hier. Baisser d'abord le drapeau et sa jumelle.

-- ══ 0. La garde de tête : les tables et leurs colonnes, la migration pas encore en base, puis les deux tables verrouillées et
-- leurs doublons comptés ══
do $garde$
declare
  groupes_pieces integer;
  lignes_pieces integer;
  groupes_documents integer;
  lignes_documents integer;
begin
  -- LE DÉLAI D'ATTENTE D'UN VERROU, POSÉ EN PREMIER (relecture adverse du 24/12/2026, la règle des n° 58 et 60) : trois secondes
  -- au plus par verrou attendu, le temps de la transaction (`true`) ; au-delà, la pose échoue entière au lieu de faire attendre
  -- les écrans derrière elle, et se rejoue à un moment calme.
  perform set_config('lock_timeout', '3s', true);
  if to_regclass('public.pieces') is null or to_regclass('public.documents_divers') is null then
    raise exception 'empreinte_unique_au_dossier : une table dont elle dépend manque (pieces, documents_divers).';
  end if;
  if (select count(*) from pg_attribute a
       where a.attrelid in ('public.pieces'::regclass, 'public.documents_divers'::regclass)
         and a.attname in ('dossier_id', 'storage_hash') and a.attnum > 0) <> 4 then
    raise exception 'empreinte_unique_au_dossier : une colonne dont elle dépend manque (dossier_id, storage_hash des deux tables).';
  end if;
  if exists (select 1 from pg_constraint c
              where c.conname in ('pieces_empreinte_unique_au_dossier', 'documents_divers_empreinte_unique_au_dossier')) then
    raise exception 'La migration empreinte_unique_au_dossier est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Le verrou que prendra la pose, pris d'emblée et dans un ordre fixe : aucune insertion ne se glisse entre le compte et la
  -- pose, et le verrou ne monte pas d'un mode à l'autre en cours de route.
  lock table public.pieces, public.documents_divers in access exclusive mode;
  select count(*), coalesce(sum(g.n), 0) into groupes_pieces, lignes_pieces
    from (select count(*) as n from public.pieces p where p.storage_hash is not null
           group by p.dossier_id, p.storage_hash having count(*) > 1) g;
  select count(*), coalesce(sum(g.n), 0) into groupes_documents, lignes_documents
    from (select count(*) as n from public.documents_divers d where d.storage_hash is not null
           group by d.dossier_id, d.storage_hash having count(*) > 1) g;
  if groupes_pieces > 0 or groupes_documents > 0 then
    raise exception 'empreinte_unique_au_dossier : un même fichier fait deux lignes d''un même dossier — empreintes en double dans pieces : % (lignes : %) ; dans documents_divers : % (lignes : %). Rien n''est posé : chaque doublon se règle d''abord à l''écran (garder une ligne, retirer l''autre), puis la migration se rejoue.',
      groupes_pieces, lignes_pieces, groupes_documents, lignes_documents;
  end if;
end
$garde$;

-- ══ 1. Les deux contraintes, en clair ══
alter table public.pieces
  add constraint pieces_empreinte_unique_au_dossier unique nulls distinct (dossier_id, storage_hash);
comment on constraint pieces_empreinte_unique_au_dossier on public.pieces is
  'COURSES-BASE-Q1 (A) : un même fichier (son empreinte SHA-256) ne fait qu''une pièce par dossier ; une empreinte nulle ne se heurte à rien. Le 23505 se lit à ce nom (src/lib/empreinteUniqueAuDossier.ts).';

alter table public.documents_divers
  add constraint documents_divers_empreinte_unique_au_dossier unique nulls distinct (dossier_id, storage_hash);
comment on constraint documents_divers_empreinte_unique_au_dossier on public.documents_divers is
  'COURSES-BASE-Q1 (A) : un même fichier (son empreinte SHA-256) ne fait qu''un document par dossier ; une empreinte nulle ne se heurte à rien. Le 23505 se lit à ce nom (src/lib/empreinteUniqueAuDossier.ts).';

-- ══ 2. La garde de fin : les deux contraintes posées telles que la migration les écrit ══
do $fin$
begin
  if (select count(*) from pg_constraint c
       where ((c.conrelid = 'public.pieces'::regclass and c.conname = 'pieces_empreinte_unique_au_dossier')
           or (c.conrelid = 'public.documents_divers'::regclass and c.conname = 'documents_divers_empreinte_unique_au_dossier'))
         and c.contype = 'u' and not c.condeferrable
         and pg_get_constraintdef(c.oid) = 'UNIQUE (dossier_id, storage_hash)'
         and not (select i.indnullsnotdistinct from pg_index i where i.indexrelid = c.conindid)) <> 2 then
    raise exception 'empreinte_unique_au_dossier : les deux contraintes ne sont pas posées telles que la migration les écrit.';
  end if;
end
$fin$;
