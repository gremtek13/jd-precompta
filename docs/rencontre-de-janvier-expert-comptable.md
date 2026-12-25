# Rencontre de janvier 2027 avec l'expert-comptable : quatre points de contrôle interne

Une page à lire ensemble (EXPERT-JANV-Q1, décision du cabinet du 19/12/2026). Pour chacun des quatre points : ce que l'application
fait aujourd'hui, ce qu'elle ne garantit pas, la question posée, et ce que la réponse changerait. Chaque affirmation a été vérifiée les
19 et 20/12/2026 dans le code ou dans l'export du schéma de la base (`supabase/schema/`) ; ce qui n'a pas pu l'être est dit « à vérifier ».
Au 20/12/2026, la production était à 329 migrations, les préparées n° 63 et 64 (points 3 et 4) relues, pas appliquées ; la n° 64 est
en base depuis le 24/12/2026 (334), la n° 63 depuis le 25/12/2026 (335).

## 1. Le même justificatif déposé deux fois

**Aujourd'hui.** Avant tout dépôt, l'application calcule l'empreinte SHA-256 du fichier (`hashFichier`, `src/lib/extraction.ts`) et
refuse un fichier déjà présent dans le dossier, parmi les pièces comme parmi les documents (`src/lib/depot.ts`, la fonction de la base
`doublon_au_depot` ; la réception par e-mail fait la même vérification, `supabase/functions/receive-email/index.ts`). Deux dépôts
lancés en même temps depuis le même écran sont aussi arrêtés.
**Ce qu'elle ne garantit pas.** La base n'interdit pas le doublon : l'empreinte est indexée (`pieces_dossier_hash_idx`) mais sans
contrainte d'unicité. Deux dépôts simultanés depuis deux appareils, ou une écriture qui contournerait l'application, peuvent laisser
deux pièces au même fichier. Le même document scanné deux fois donne deux fichiers différents : seule une seconde vérification sur le
texte lu peut le rapprocher, et une même dépense saisie deux fois n'est signalée qu'en attention (« doublon probable »), jamais refusée.
**La question.** Ce contrôle par l'application suffit-il, ou attendez-vous que la base elle-même refuse un second dépôt du même
fichier dans un dossier ?
**Ce que la réponse changerait.** « Suffit » : rien. « La base doit refuser » : une migration (une contrainte d'unicité sur le dossier
et l'empreinte), précédée d'un relevé des doublons déjà présents dans les dossiers d'essai.

## 2. Qui a passé une écriture du brouillon

**Aujourd'hui.** Les écritures proposées avant validation (`ecritures_brouillon`) gardent leur date de création, posée par la base,
mais pas leur auteur : la table n'a aucune colonne d'auteur. L'écriture libre de l'expert-comptable garde le sien, posé par la base
(`ecritures_libres.cree_par`), et la validation d'un exercice aussi (`exercices_valides.valide_par`). Les écritures du brouillon sont
toutes composées par l'application à partir des pièces, du relevé, des cotisations ou des ventes, et des choix du cabinet (une
catégorie, un compte) ; aucune ligne ne se saisit librement hors de l'écriture libre.
**Ce qu'elle ne garantit pas.** Pour une écriture du brouillon, on ne sait pas qui, au cabinet, a déclenché sa génération ou sa
régénération. Après la validation, on sait qui a validé l'exercice, pas qui a préparé chaque écriture.
**La question.** Pour la piste d'audit, l'auteur de la validation et celui de chaque écriture libre suffisent-ils, ou faut-il garder
l'auteur de chaque écriture générée ?
**Ce que la réponse changerait.** « Suffisent » : rien. « Garder l'auteur » : une migration (une colonne d'auteur posée par la base) et
la reprise des fonctions qui écrivent le brouillon ; les écritures déjà présentes resteraient sans auteur, ce qui se dirait.

## 3. La pièce citée par une écriture libre, hors de l'empreinte de l'exercice validé

**Aujourd'hui.** À la validation, l'exercice reçoit une empreinte qui scelle ses écritures, l'en-tête de la validation, la 2035
validée et les pièces que ses écritures citent, chacune avec l'empreinte de son fichier (la « forme 2 »,
`supabase/schema/20261110124917_empreinte_des_exercices_forme_2.sql`). Une écriture libre ne cite pas sa pièce par ce chemin
(`ecritures_libres.piece_citee_id`), si bien que cette pièce n'entre pas dans l'empreinte. Elle est protégée autrement : sa ligne ne
peut pas être supprimée ni changer de dossier, son fichier ne peut pas être retiré du stockage tant que la ligne le désigne
(`supabase/schema/20261126065131_fichier_cite_par_une_ecriture_libre.sql`), et l'écran ne propose plus d'en remplacer le fichier.
**Ce qu'elle ne garantit pas.** Vérifié le 19/12/2026 sur une copie de la base égale à la production (329 migrations, la même
signature du schéma), jusqu'à la garde du 25/12/2026 : aucune garde ne figeait la fiche d'une pièce que seule une écriture libre d'un
exercice validé cite. Un compte du cabinet (le chef, ou un membre de l'équipe affecté au dossier) pouvait, hors de l'écran, en
changer le fichier désigné (son chemin dans le stockage, son empreinte, sa version lisible), le nom du fichier, la date de dépôt et
le déposant, comme ses montants et sa date ; seul le changement de dossier était refusé. Le fichier n'était protégé qu'au chemin que
la ligne porte : ce chemin changé, l'original se retirait du stockage, la protection contournée en deux temps. Le client du dossier
ne le peut pas : la base ne lui laisse modifier ni supprimer aucune pièce. Rien de cela ne se voit à la vérification de l'empreinte,
qui ne lit pas cette pièce (`empreinte_exercice_forme_2` ne lit que les pièces des écritures du brouillon et des biens du registre).
La suppression de la pièce était refusée, mais sous un message technique en anglais. Une garde est en base depuis le 25/12/2026 (la
migration n° 63, collée par le cabinet, 335 : `supabase/schema/20261220140000_piece_citee_par_une_ecriture_libre_figee.sql` ; le
cabinet a choisi de figer l'identité de la pièce citée, P3-INTEG (A), PIECECITEE-migration (A)) : la pièce qu'une écriture libre
figée cite ne se supprime plus et garde son fichier, son empreinte, sa version lisible, son nom, sa date de dépôt, son déposant et
son dossier, pour tout auteur, sous les mots de l'écran. Ses montants, sa date, son tiers, sa catégorie et son statut restent
modifiables, et la pièce reste hors de l'empreinte de l'exercice : la question ci-dessous reste entière.
**La question.** (Le point reste entier : le cabinet n'a pas encore tranché l'empreinte, P3-INTEG (B).) La pièce qui fonde une
écriture libre doit-elle être scellée avec l'exercice validé, comme celles des autres écritures ?
**Ce que la réponse changerait.** « Non » : rien de plus que la garde, en base depuis le 25/12/2026. « Oui » : une migration (la
pièce citée ajoutée à l'empreinte, et ses montants et sa date figés à la validation, au-delà de ce que la garde fige) ; elle doit
passer avant la validation du premier exercice réel, sinon deux formes d'empreinte coexisteraient dix ans.

## 4. Aucun horodatage des pièces par un tiers

**Aujourd'hui.** Les dates de dépôt et de validation sont posées par la base au moment de l'écriture quand celle-ci n'en fournit pas
(par exemple `pieces.created_at`, `exercices_valides.valide_le`) ; l'application n'en fournit jamais, sauf la restauration d'une
sauvegarde, qui remet les dates d'origine. Le témoin extérieur à la base est le paquet d'archive téléchargé et la copie des fichiers
sur un support du cabinet, chacun avec un manifeste des empreintes SHA-256. Le cabinet a décidé de ne pas recourir à un horodatage par
un tiers pour le premier dossier (INAL-Q2 : un prestataire qualifié, sur devis, plus tard).
**Ce qu'elle ne garantit pas.** Rien ne prouve, face à un tiers, la date à laquelle une pièce ou un exercice existait sous cette forme :
qui administre la base pourrait réécrire une date. Et une date de dépôt fournie par une écriture directe dans la base, hors de
l'application, était gardée telle quelle jusqu'au 24/12/2026 (vérifié le 20/12/2026 sur une réplique égale à la production) : par le
client, sur ses propres dépôts (pièces, documents, commentaires), et par le cabinet partout, qui pouvait aussi la changer ensuite tant
que la pièce n'était pas figée par un exercice validé. Aucun calcul fiscal n'en dépend, sauf en repli pour une pièce sans date (le jour de son dépôt
tient alors lieu de date dans le FEC, la TVA et les écritures), qu'un préalable de la validation retient ; elle sert aussi de borne au
contrôle des dates impossibles, et la piste d'audit la cite (« déposée le »). Une tenue de cette date par la base (l'instant de
l'écriture, la restauration par le super-administrateur exceptée, et plus aucune mise à jour) est en production depuis le
24/12/2026 (`supabase/schema/20261220143000_date_de_depot_tenue_par_la_base.sql`, 334, collée par le cabinet ; P4-DATE (A), sur les trois
tables où le client écrit, DATEDEPOT-migration (A)). L'horodatage par un tiers n'est imposé par aucun texte à
une comptabilité ; il ne vaut que comme preuve renforcée.
**La question.** Pour les dossiers que vous suivrez, la copie gardée par le cabinet suffit-elle comme témoin, ou souhaitez-vous un
horodatage par un prestataire qualifié, et à quel moment (à chaque validation, ou au dépôt de chaque pièce) ?
**Ce que la réponse changerait.** « Suffit » : rien. « À la validation » : un réglage et un appel à un prestataire choisi sur devis (le
jeton gardé avec l'exercice), donc une migration et une fonction serveur. « Au dépôt de chaque pièce » : le même dispositif, d'un coût
plus élevé, à chiffrer.
