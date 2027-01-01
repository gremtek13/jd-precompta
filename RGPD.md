# RGPD — registre des traitements, sous-traitants, conservation

État au 19 septembre 2026. Les chiffres viennent de la base, pas d'une estimation ; les régions et
les flux, du code des Edge Functions. Ce qui reste à décider est nommé comme tel, à la fin.

**Relu contre le dépôt le 28/11/2026**, avant le premier dossier réel : le §2 complété des traitements apparus depuis
le 05/11/2026, l'inventaire des tables et des seaux ajouté (§4 bis, une table de l'export qu'il ne nomme pas fait échouer
la suite : `src/lib/registreDesTraitements.test.ts`), les §7, §8.7 et §8.9 remis à l'état de la production. Les
chiffres du §4 restent ceux du 19/09/2026 : ils se remesurent au premier dossier réel.

---

## 1. Qui est responsable de quoi

La distinction commande tout le reste, et elle est double parce que l'application est
multi-cabinets dès l'origine.

- **Chaque cabinet est responsable de traitement** pour les dossiers de ses clients. C'est lui qui
  décide pourquoi et comment les données sont traitées : quelles pièces collecter, quelles
  catégories, quand clôturer.
- **L'éditeur de la plateforme est sous-traitant** au sens de l'article 28 : il héberge et fait
  fonctionner l'outil, sans finalité propre sur les données des cabinets.

Aujourd'hui JD Consult est les deux à la fois — le seul cabinet en production est le sien. C'est
confortable et trompeur : **le jour où un second cabinet arrive, il faudra un contrat de
sous-traitance entre lui et l'éditeur**, et l'éditeur ne pourra plus regarder les données d'un
dossier sans mandat. Le super-admin, qui voit tout par construction (`is_super_admin()` figure dans
le OR de chaque fonction d'accès), devient à ce moment-là un pouvoir à encadrer par écrit, pas
seulement par le code.

Un troisième acteur existe et n'est utilisateur de rien : **le patient**. Son nom, sa date de
naissance et parfois son NIR figurent sur les bordereaux de télétransmission du praticien — et
**ces bordereaux n'ont pas à être transmis au cabinet** : ils relèvent du secret médical, et c'est
le relevé SNIR, sans identité de patient, qui justifie les recettes auprès de l'expert-comptable
(règle rappelée par le cabinet le 24/09/2026). Le patient n'entre donc dans l'application que si un
bordereau y est déposé par erreur. Il n'a alors aucun compte, aucun écran, aucun moyen de savoir que
ses données sont là. Voir §6 et §8.7.

Un quatrième acteur est entré avec le fichier des clients du client (espace client, étape A4a,
appliquée sur l'accord du cabinet) : **les clients et les prospects du client**. La configuration
écrite pour les devis (§8.9) s'y étend — le client est responsable des données de SES clients, le
cabinet, qui lui fournit l'outil et agit pour lui, son sous-traitant (art. 28), l'éditeur un
sous-traitant ultérieur ; la clause tient dans la lettre de mission (hypothèse MEG1-Q11, question
au cabinet). Voir §6 et §8.7.

---

## 2. Registre des traitements

| Traitement | Finalité | Base légale | Personnes concernées | Données |
|---|---|---|---|---|
| **Tenue de la pré-comptabilité** | Produire la comptabilité et les déclarations d'un client | Obligation légale du client (Code de commerce L123-12 et s., CGI) + exécution du contrat de mission | Client, ses fournisseurs, ses clients | Identité, SIRET, adresse, montants, mouvements bancaires ; soldes d'ouverture d'un dossier repris (`a_nouveaux` : comptes, libellés — qui peuvent nommer un fournisseur ou un client —, montants, nom et empreinte du fichier de balance) ; chiffres du volet social d'un praticien conventionné (`volet_social_pamc` : honoraires du relevé SNIR, dépassements, recettes en structures de soins, profession — les revenus du praticien lui-même, aucune donnée de patient) |
| **Plan comptable d'un dossier** *(base posée le 10/10/2026 ; écrit par `regler_plan_du_dossier` seule depuis l'étape PC4, en production le 10/11/2026 ; le modèle du cabinet, `plan_comptable_cabinet`, depuis le 12/11/2026)* | Tenir les comptes d'un dossier sous les numéros que le cabinet choisit pour lui (la banque, les tiers, le dirigeant…), plutôt que sous ceux de l'application | Obligation légale du client (Code de commerce L123-12 ; PCG, art. 1121-1 et 1131-1) + exécution du contrat de mission | Client ; un associé ou un tiers, seulement si un libellé le nomme | `plan_comptable_dossier` : pour chaque rôle que le dossier règle, le numéro du compte, son libellé — un texte du cabinet, qui peut nommer un associé (le compte courant d'un associé désigné par son nom) —, le préfixe des comptes auxiliaires d'un rôle de tiers, l'origine de la ligne, l'identifiant de qui l'a réglée et quand ; `roles_comptables` ne porte que des numéros et des intitulés du plan comptable général, rien d'un dossier. Lu par le cabinet du dossier seul — le client n'en voit rien —, écrit par personne tant qu'aucune policy ne l'ouvre (étape PC4), retiré avec le dossier |
| **Collecte des justificatifs** | Rassembler les pièces (dépôt, e-mail, Super PDP) | Exécution du contrat de mission | Client, tiers figurant sur les pièces — des **patients** seulement si un bordereau est déposé par erreur (§8.7) | Fichiers, empreintes SHA-256, horodatages |
| **Collecte par e-mail : les pièces jointes écartées** *(en base depuis le 13/10/2026, ligne 22.7 — migration `pieces_jointes_ecartees` ; la troisième raison, ligne 22.8 — migration `pieces_jointes_ecartees_depot`, appliquée le 13/10/2026 ; la quatrième, ligne 22.91 — migration `pieces_jointes_ecartees_vide`, appliquée le 13/10/2026 ; la lecture du client, ligne 22.9 — migration `pieces_jointes_ecartees_au_client`, appliquée le 13/10/2026)* | Dire au cabinet qu'une pièce jointe reçue à l'adresse de collecte d'un dossier n'a pas été déposée — son format n'est pas celui d'une pièce (PDF, JPEG, PNG, CSV), ou elle pèse plus de 20 Mo —, pour qu'il demande au client de la renvoyer autrement (décision du cabinet du 13/10/2026, S226-Q3) ; ou que son dépôt a échoué — Resend ne l'a pas rendue, son téléchargement, la recherche de doublon, le stockage ou l'insertion ont échoué —, pour qu'il la lui fasse renvoyer telle quelle (décision du cabinet du 13/10/2026, S227-Q3) ; ou qu'elle est arrivée vide (0 octet), pour qu'il demande au client de vérifier son fichier avant de la renvoyer (décision du cabinet du 13/10/2026, S228-Q2) ; et le dire au client lui-même dans « Mes pièces », pour qu'il la renvoie (ligne 22.9, migration `pieces_jointes_ecartees_au_client` ; décision du cabinet du 13/10/2026, S227-Q6, et son accord sur la lecture, S228B-Q1) | Exécution du contrat de mission | Client — une personne physique quand il exerce en nom propre ; membres du cabinet (auteur de la marque « vue ») | `pieces_jointes_ecartees` : le dossier, l'instant de la réception, la raison (format, taille, dépôt échoué, ou arrivée vide), le poids en octets (inconnu d'un dépôt échoué avant toute lecture, zéro d'une pièce jointe arrivée vide et d'elle seule), l'empreinte SHA-256 des deux identifiants que Resend donne à l'e-mail et à la pièce jointe (elle rend l'écriture idempotente et ne se relit pas chez Resend sans eux), la marque « vue » du cabinet (instant, identifiant du compte). JAMAIS le nom du fichier, son extension, l'expéditeur, l'objet ni le contenu ; aucune donnée de patient. Écrite par `receive-email` (clé secrète), lue par le cabinet du dossier — et tout accès client du dossier en LIT, par la fonction `pieces_jointes_ecartees_du_client` seule (migration `pieces_jointes_ecartees_au_client`), le jour de la réception à Paris, la raison et le poids de celles des 90 derniers jours, jamais l'empreinte, la marque « vue » ni son auteur, la table lui restant fermée —, marquée vue par `marquer_pieces_jointes_vues` seule ; rien ne s'y modifie ni ne s'y supprime, sauf avec le dossier. Dans la sauvegarde d'un dossier. Durée de conservation : celle du dossier (décision du cabinet du 13/10/2026, S227-Q4 : la ligne ne porte ni nom ni contenu) |
| **Connexion bancaire** *(preuve de concept, bac à sable seulement)* | Récupérer les mouvements d'un compte directement à la banque, sans relevé déposé, sur le clic d'un membre du cabinet | Exécution du contrat de mission ; l'accès au compte repose sur l'accord que le titulaire donne lui-même, à sa banque et au prestataire (DSP2) | Client titulaire du compte ; tiers nommés dans les libellés | `connexions_bancaires` : banque, échéance de l'accord, identifiant de session chez le prestataire, comptes ouverts (nom du compte, devise, quatre derniers chiffres de l'IBAN, empreinte) — jamais le nom du titulaire ni l'IBAN entier ; les mouvements importés (date, libellé, montant, identifiant externe) vont dans `lignes_bancaires`, comme ceux d'un relevé |
| **Propositions de justificatif et précisions sur un mouvement** *(en base depuis le 10/10/2026, espace client P7, migration `banque_du_client`)* | Que le client dise quelle pièce justifie un mouvement de son relevé, et réponde aux questions du cabinet sur un mouvement — sans rien écrire dans le relevé : le rapprochement reste au cabinet | Exécution du contrat de mission | Client et membres du cabinet (auteurs) ; tiers, et chez un praticien un patient, seulement si un texte les nomme | `justificatifs_proposes` : le mouvement, la pièce, l'identifiant de l'auteur, son origine (client ou cabinet), l'instant, et pour une proposition retirée l'instant et l'auteur du retrait — elle se retire, elle ne s'efface pas ; `precisions_mouvements` : un texte libre de 2 000 caractères au plus, son auteur, son origine, l'instant — il ne se modifie pas, seul le cabinet en supprime un. Lus par le cabinet du dossier et par un accès qui porte la case « Banque », sur son dossier seulement ; écrits par trois fonctions seules ; partis avec le mouvement, la pièce ou le dossier (cascade). Conservation : celle du dossier. Depuis l'étape P9a (11/10/2026), l'accès qui porte « Banque » les voit et les écrit à l'ÉCRAN, dans « Ma banque » : ses propositions et celles de son cabinet (le nom du fichier de la pièce et le jour), le fil de chaque mouvement avec son auteur dit « Toi », « Ton cabinet » ou « Un autre accès de ta société » — jamais un nom ni une adresse. Aucune donnée nouvelle n'est collectée ni stockée |
| **Notes internes du cabinet** *(dans leur propre table depuis le 09/10/2026)* | Garder ce que le cabinet remarque sur une pièce ou un document — pour lui seul — jusqu'à sa validation et au-delà | Exécution du contrat de mission ; intérêt légitime du cabinet | Client, tiers nommés sur la pièce | `notes_internes` : le texte libre du cabinet (il peut nommer une personne), sa cible, la date de sa création et celle de sa dernière modification, posée par la base. Le cabinet du dossier SEUL la lit et l'écrit — aucune branche pour un accès client. Jusqu'au 09/10/2026 ces notes vivaient dans `pieces.notes` et `documents_divers.notes`, des colonnes que le client du dossier lit — **supprimées en production le 06/11/2026** (migration `anciennes_notes_supprimees`, avec `dossiers.notes`) ; ce qui suit décrit l'état d'avant : elles y restaient, recopiées et figées (plus aucun code ne les lit ni ne les écrit), jusqu'à leur suppression, qui attend l'accord du cabinet (EC-Q7) ; d'ici là, le client peut encore les lire, et y écrire à l'insertion d'une pièce ou d'un document — ce que plus personne ne lit |
| **Extraction automatique (OCR)** | Lire tiers, date et montants pour éviter la ressaisie | Intérêt légitime du cabinet (réduction de la saisie) | Idem collecte | Texte intégral du document (`piece_textes_ocr`) |
| **Assistant comptable** | Répondre à des questions sur un dossier, en lecture seule | Intérêt légitime du cabinet | Client ; toute personne qu'une question nomme | `agent_conversations` : la question et la réponse en texte libre, les outils appelés, le compte qui l'a posée, l'instant, le comptage de tokens ; lu et écrit par le cabinet du dossier seul (`admin_du_dossier`) ; gardé douze mois, puis retiré sur un clic du cabinet (RGPD5-Q2 (A), 29/11/2026 ; la migration `purges_de_minimisation`, en production depuis le 29/11/2026, offerte dans l'onglet Informations) |
| **Journal de consommation de l'assistant** *(en production depuis le 29/11/2026, ASSIST-Q1 — migration `consommations_de_l_assistant`)* | Borner le coût mensuel de l'assistant d'un cabinet : compter, appel par appel, ce que le modèle consomme, sous la clé du service, que la fonction écrit seule | Intérêt légitime du cabinet (la maîtrise d'une dépense) | Les membres du cabinet qui interrogent l'assistant | L'identifiant du compte de la session, le cabinet, le dossier (mis à nul quand il part), l'instant, deux nombres de tokens ; aucun texte — ni question, ni réponse, ni outil ; aucun rôle de l'API ne le lit, le super-administrateur n'en lit que des sommes par cabinet |
| **Proposition de catégorie** | Proposer la catégorie d'une pièce d'après son texte, sur le clic d'un membre du cabinet ; rien n'est écrit sans lui | Intérêt légitime du cabinet (réduction de la saisie) | Idem collecte | Texte OCR de la pièce, liste des catégories ; journal : tokens et issue, jamais l'extrait |
| **Facturation et relances** | Émettre et transmettre les factures d'honoraires | Exécution du contrat + obligation légale (facturation) | Client | Identité, adresse, e-mail, montants ; depuis l'espace client, étape P3 (10/10/2026), le client qui porte le droit « Ventes » envoie lui-même une facture par e-mail à son propre client, par le domaine d'envoi du cabinet (`precompta.jdarnis.fr`, Resend) : le journal `emails_envoyes` garde le destinataire, l'objet, la facture, l'identifiant Resend et le compte qui l'a envoyée, et la réponse va à l'adresse de ce compte — sauf, depuis la migration `adresse_de_reponse` (en production le 14/12/2026, 323, MAIL-REPONSE-Q1 (A)) et le redéploiement de `send-email` qui la lit, pour une facture, un devis ou la relance d'une facture, quand les paramètres de facturation du dossier portent une adresse de réponse : elle part alors dans l'en-tête de réponse (`Reply-To`) de l'e-mail, chez Resend et chez le destinataire ; la relance de pièces et celle d'une demande répondent toujours au compte qui les envoie ; trente e-mails par dossier et par jour de Paris pour un client, comptés avant l'envoi ; la relance de pièces reste au cabinet ; depuis l'étape C5 (07/11/2026, migration `relances_des_factures`), la relance d'une facture en retard (`emails_envoyes.type` = `relance_facture`) part du cabinet ou du client « Ventes », dans le même plafond |
| **Facturation électronique** | Émettre et recevoir des factures au format réglementaire | Obligation légale (réforme de la facturation électronique) | Client et ses tiers | Facture complète, identité émetteur/destinataire ; pour chaque envoi d'une facture émise, sa transmission (`transmissions_factures` : canal, hôte, identifiant du flux, empreinte du fichier, état, et le détail que la plateforme rend — un motif de rejet peut citer la facture) ; pour chaque paiement reçu d'une facture émise, son encaissement (`encaissements_factures`, `encaissements_factures_taux` : date, montant, moyen de paiement, mouvement bancaire qui le prouve, répartition par taux de TVA, auteur et horodatages de l'enregistrement et du retrait ; pour l'annulation d'un encaissement déclaré, son motif — un texte du cabinet, qui peut nommer le client) ; pour chaque statut du cycle de vie qu'une facture émise reçoit sur la plateforme du client et que l'application relève sur un clic (`statuts_factures_recus`, depuis le 09/10/2026 : code du statut, identifiant et horodatage du message, rôle de son auteur, date du statut, motifs et commentaire de l'acheteur ou d'une plateforme — un texte libre, qui peut nommer une personne —, montants par taux de TVA, hôte et identifiant du flux, auteur et instant de la lecture ; un statut qui ne se rattache à aucune facture du dossier n'est pas gardé) ; depuis l'espace client, étape P2 (appliquée le 10/10/2026, avec l'accord du cabinet), l'identifiant du compte qui a VALIDÉ chaque facture — le cabinet, ou le client qui porte le droit « Ventes » (`factures_emises.valide_par`, figé avec la facture ; nul avant la migration) — et de celui qui a réservé chaque transmission (`transmissions_factures.cree_par`) ; depuis l'étape P3 (10/10/2026), le client qui porte « Ventes » transmet ses factures par sa plateforme ou par Super PDP, les suit et relève leurs statuts depuis l'application : `transmissions_factures.cree_par` et `statuts_factures_recus.lu_par` nomment son compte comme celui du cabinet ; sous l'hypothèse EC-Q4 (pas encore tranchée), il relie aussi lui-même sa plateforme et Super PDP — il saisit l'identifiant et le secret, que la fonction écrit sans jamais les rendre, et qui ne partent vers une adresse changée qu'une fois ressaisis ; la création d'une connexion garde son auteur (`connexions_plateformes.created_by`), pas sa modification ni son retrait, et Super PDP n'en garde aucun ; depuis B4RS-Q1 (migration `auteur_des_connexions_plateformes`, en production depuis le 15/11/2026), la connexion garde aussi le compte du CABINET qui a écrit sa configuration en vigueur, et l'instant (`ecrite_par`, `ecrite_le`, un identifiant et une date), que la base efface à toute écriture de la configuration et ne pose que pour le cabinet — jamais le compte d'un client —, que l'écran ne lit que comme un booléen (« écrite par le cabinet »), et qui partent avec la connexion ; depuis l'étape P4a (11/10/2026), le client qui porte « Ventes » VOIT à l'écran les factures et avoirs de sa société, leurs lignes — donc les identités et adresses de SES clients —, leurs transmissions, statuts, encaissements et déclarations, et l'état (nom, hôte, date du dernier relevé) de sa plateforme agréée ; il y écrit des notes de facture, des motifs d'avoir et de contre-passation et des notes de déclaration que le cabinet lit aussi, et le libellé de chaque champ le lui dit ; sans « Banque », aucun mouvement du relevé ne lui est montré, ni lu par l'écran. Depuis l'étape P4b (11/10/2026), l'écran lui offre ce que P3 avait ouvert dans les fonctions sous l'hypothèse EC-Q4 : dans « Mes ventes › Tes plateformes », il relie, teste et retire lui-même sa plateforme agréée et Super PDP — il y saisit l'identifiant et le secret de l'application que SON entreprise a créée, que la fenêtre n'affiche jamais, ni après l'enregistrement ni à la modification — et relit les statuts depuis le début ; la fenêtre lui dit, avant de relier, que son cabinet se sert de la même connexion pour recevoir ses factures (la réception reste au cabinet) ; l'accueil compte ses factures « À encaisser » et « À déclarer » (des nombres, aucun montant ni aucun nom). Depuis l'étape P4c (11/10/2026), le cabinet VOIT à l'écran QUI, du client, a validé ou transmis : sur chaque facture et avoir validé (`factures_emises.valide_par`), sur chaque brouillon (`created_by`), transmission (`transmissions_factures.cree_par`), encaissement et contre-passation (`encaissements_factures.cree_par`) et déclaration (`transmissions_encaissements.cree_par`), la mention « par le client » quand l'auteur est un compte qui porte un accès du dossier (reconnu parmi les accès du dossier, `memberships.user_id`, que l'onglet Factures du cabinet lit une fois), et un filtre « Émises par le client » ; l'écran ne nomme personne (ni nom ni adresse e-mail du compte), n'attribue pas au cabinet un compte qu'il ne reconnaît pas (un accès retiré depuis), et le client n'a pas cet écran. Aucune donnée nouvelle n'est collectée ni stockée : ce sont les tables et les fonctions de P2 et P3. Depuis l'étape VF1a (chantier EC-Q3, migration `exemplaires_des_factures`, préparée, présentée au cabinet et appliquée sur son accord le 18/10/2026), une pièce de vente peut porter la facture émise dont elle est un EXEMPLAIRE — l'original revenu de la plateforme, ou le PDF déposé (`pieces.facture_id`) —, que le cabinet seul désigne et défait, depuis la fiche de la pièce (étape VF1b) : un lien, aucune donnée nouvelle sur une personne ; le client du dossier le lit avec la ligne de ses pièces, quelles que soient ses cases — un identifiant, rien de la facture sans « Ventes » — ; la sauvegarde d'un dossier l'emporte avec la pièce. Depuis l'étape VF2 (migrations `source_de_la_vente` et `encaissements_de_la_vente_facturee`, présentées au cabinet et appliquées sur son accord les 18 et 19/10/2026), un dossier porte un réglage — ses factures sont-elles la source de leurs ventes (`dossiers.ventes_par_les_factures`) —, une facture validée la source qu'elle prend à sa validation (`factures_emises.source_de_la_vente`), un mouvement du relevé son classement par les encaissements qu'il justifie (`lignes_bancaires.encaissements_de_factures`), une écriture l'encaissement ou la facture qu'elle portera à l'étape VF4 (`ecritures_brouillon.encaissement_id`, `facture_id`, fermées jusque-là) : des drapeaux et des liens, aucune donnée nouvelle sur une personne ; le client du dossier ne les lit qu'avec les lignes que la base lui ouvre déjà ; la sauvegarde d'un dossier les emporte avec leurs lignes. Depuis l'étape VF8a (migration `reglage_des_ventes`, appliquée le 26/10/2026), la ligne de `dossiers` porte aussi l'instant où ce réglage a été posé (`dossiers.ventes_par_les_factures_depuis`), que la base pose et efface elle-même : aucune donnée sur une personne — l'auteur de la bascule n'est pas gardé (P1-trace) — ; le client du dossier la lit avec la ligne de son dossier, comme le réglage ; la sauvegarde l'emporte avec la ligne, et la restauration la réinsère telle qu'elle a été ; durée : celle du dossier |
| **Réception par la plateforme du client** *(depuis le 07/10/2026)* | Faire entrer dans le dossier, sur le clic d'un membre du cabinet, les factures que le client reçoit et émet par SA plateforme agréée — chacune en pièce « à valider » | Exécution du contrat de mission ; l'accès repose sur l'identité que le client ouvre lui-même au cabinet sur sa plateforme | Client, ses fournisseurs et ses clients | `connexions_plateformes` : nom donné à la plateforme, adresses de son service, identifiant et secret OAuth2, organisation, points de reprise de la recherche et du relevé des statuts (`cycle_vie_depuis`, `cycle_vie_lu_le`) ; pour chaque facture importée, l'original transmis (XML ou PDF) et la version lisible que la plateforme en rend, l'hôte et l'identifiant du flux (`pieces.flux_hote`, `flux_id`, `lisible_path`), les remarques de l'import dans la note interne de la pièce (`notes_internes`, que le client ne lit pas — sur la pièce elle-même jusqu'au 09/10/2026), et, pour une VENTE seulement, l'identité que son original dit — numéro, SIREN du vendeur (le client lui-même), date d'émission, nature (`pieces.identite_numero`, `identite_siren_vendeur`, `identite_date`, `identite_nature`, depuis le 09/10/2026 : ce qui relie la vente à la facture émise dans l'application) |
| **Révision des comptes (dossier de travail du cabinet)** *(base posée le 09/10/2026, à l'écran depuis le 10/10/2026)* | Justifier chaque solde de bilan d'un exercice terminé et en garder la trace — ce qu'un expert-comptable doit pouvoir montrer de ses travaux (NP 2300, A8 ; NPMQ, A28-2) | Intérêt légitime du cabinet ; obligations professionnelles de l'expert-comptable | Membres du cabinet (auteur de chaque décision) ; le client et ses tiers, seulement si un texte du cabinet les nomme | `revision_justifications` : compte, exercice, solde, état (justifié, accepté sur motif, anomalie), motif — un texte du cabinet, qui ne doit porter AUCUNE donnée de patient —, portée, instantané de ce que l'écran a montré, identifiant de l'auteur, horodatage ; `revision_preuves` : la pièce ou le document cité, son empreinte SHA-256 au moment de la citation, une précision. Lu par le cabinet seul — le client n'en voit rien —, écrit par la fonction `justifier_solde` seule ; rien ne s'y modifie ni ne s'y supprime, sauf avec le dossier entier. Durée de conservation : question Q7 au cabinet (proposé : dix ans après la fin de l'exercice, comme les pièces), jusqu'à sa réponse celle du dossier |
| **Révision des comptes : les cycles (programme, conclusion, journal, revue)** *(base posée et à l'écran le 10/10/2026)* | Documenter le travail de révision cycle par cycle — le programme exécuté, la conclusion, les échanges avec la direction et les consultations, la revue du chef du cabinet — ce que le dossier de travail doit montrer (NP 2300, A8 et A9 ; NPMQ, § 29 et § 30) | Intérêt légitime du cabinet ; obligations professionnelles de l'expert-comptable | Membres du cabinet (auteur de chaque conclusion et de chaque note, celui qui revoit) ; le client et ses tiers, seulement si un texte du cabinet les nomme | `revision_conclusions` : exercice, cycle, état (révisé, anomalie), programme de travail exécuté (libellés, fait ou non, notes), conclusion, points à suivre, identifiant de l'auteur, horodatage ; `revision_notes` : nature (échange avec la direction, consultation, travail), texte, auteur, horodatage ; `revision_revues` : avis (approuvé, à reprendre), observation, identifiant de qui revoit, horodatage — des textes du cabinet, qui ne doivent porter AUCUNE donnée de patient. Lu par le cabinet seul — le client n'en voit rien —, écrit par `conclure_cycle`, `noter_revision` et `revoir_cycle` seules ; rien ne s'y modifie ni ne s'y supprime, sauf avec le dossier entier. Durée de conservation : question Q7 au cabinet, comme la ligne précédente |
| **Révision des comptes : la revue analytique (seuil de signification, explications des variations)** *(en base et à l'écran le 11/10/2026)* | Comparer chaque exercice au précédent — poste de la 2035, total, compte —, fixer le seuil au-delà duquel une variation demande une explication, et garder l'explication obtenue (NP 2300, § 13 à 15 et A7) | Intérêt légitime du cabinet ; obligations professionnelles de l'expert-comptable | Membres du cabinet (auteur de chaque seuil et de chaque explication) ; le client et ses tiers, seulement si un texte du cabinet les nomme | `revision_seuils` : exercice, montant du seuil, motif — un texte du cabinet —, identifiant de l'auteur, horodatage ; `revision_explications` : exercice, la ligne commentée (un poste ou un total de la 2035, ou un numéro de compte), les deux montants qu'elle compare et la source de l'exercice précédent (exercice validé, repère annuel, aucune), l'explication — un texte du cabinet, qui ne doit porter AUCUNE donnée de patient —, identifiant de l'auteur, horodatage. Lu par le cabinet seul — le client n'en voit rien —, écrit par `fixer_seuil_de_signification` et `expliquer_variation` seules ; rien ne s'y modifie ni ne s'y supprime, sauf avec le dossier entier. Durée de conservation : question Q7 au cabinet, comme les deux lignes précédentes |
| **Révision des comptes : le dossier permanent (lettre de mission, description de l'entité, organisation comptable, statuts, baux et contrats)** *(en base et à l'écran le 12/10/2026)* | Garder ce que le cabinet sait durablement d'un dossier et de sa mission, valable pour plusieurs exercices — la lettre de mission, qui définit la mission (décret n° 2012-432, art. 151), la description de l'entité et de son activité, la présentation de son organisation comptable, ses documents juridiques et contrats importants —, ce que le dossier de travail « comprend » et « peut contenir » (NP 2300, § 16 et A9) | Intérêt légitime du cabinet ; obligations professionnelles de l'expert-comptable | Client — une personne physique quand il exerce en nom propre, qu'un texte du cabinet peut décrire ; ses cocontractants (un bailleur, un prêteur), seulement si un texte du cabinet ou la pièce citée les nomme ; membres du cabinet (auteur de chaque entrée et de son retrait) | `dossier_permanent` : la nature de l'entrée (huit, fermées), un titre (500 caractères) et un texte (8 000) — des textes du cabinet, qui ne doivent porter AUCUNE donnée de patient —, la pièce ou le document du dossier qu'elle cite et l'empreinte SHA-256 de ce fichier au moment de la citation (jamais son nom), la période de validité, la version qu'elle remplace, l'identifiant de l'auteur et celui de l'auteur du retrait, les horodatages. Lu par le cabinet seul — le client n'en voit rien —, écrit par `consigner_au_dossier_permanent` et `retirer_du_dossier_permanent` seules ; rien ne s'y modifie ni ne s'y supprime, sauf avec le dossier entier ; une pièce ou un document cité ne se supprime plus (hypothèse Q8). Dans la sauvegarde d'un dossier. Durée de conservation : question Q7 au cabinet, comme les lignes précédentes de la révision |
| **E-reporting des achats à l'étranger : la fiche « hors de France » d'une pièce** *(base posée et à l'écran le 10/10/2026)* | Décrire, facture par facture, ce que le client achète à un fournisseur établi hors de France, pour le transmettre à l'administration à partir des opérations du 01/09/2027 (e-reporting) ; le cabinet la saisit, rien ne s'en déduit | Obligation légale du client (CGI, art. 290, I-3°) | Client ; ses fournisseurs établis hors de France — une personne physique seulement quand le fournisseur en est une ; membres du cabinet (auteur de chaque version) | `pieces_hors_de_france` : numéro, date et type de la facture, la facture qu'un avoir corrige, devise, pays du fournisseur et son identifiant — son numéro de TVA dans l'Union ; hors de l'Union, son code pays suivi des seize premiers caractères de sa dénomination, qui peut être le nom d'une personne —, nature de l'achat, autoliquidation, date de livraison ou période, identifiant de l'auteur et horodatages de chaque version et de son retrait ; `pieces_hors_de_france_taux` : code et taux de TVA, base, TVA, motif d'exonération (code VATEX et libellé). Ni l'adresse du fournisseur, ni sa dénomination entière : la facture reste dans le fichier de la pièce ; aucune donnée de patient. Lue par le cabinet seul — le client n'en voit rien —, écrite par `enregistrer_fiche_hors_de_france` et `retirer_fiche_hors_de_france` seules ; rien ne s'y modifie ni ne s'y supprime, sauf avec la pièce ou le dossier. Durée de conservation : celle de la pièce qu'elle décrit, avec laquelle elle part |
| **E-reporting : le régime confirmé d'un dossier, son histoire, et les pièces écartées** *(en base et à l'écran le 11/10/2026)* | Garder le régime de TVA que le client a déclaré à sa plateforme agréée et ses changements datés — sous lequel chaque période d'e-reporting se déclare à partir des opérations du 01/09/2027 —, et les pièces d'achat que le cabinet a vérifiées et écartées de l'e-reporting des achats, avec ce que la vérification a établi | Obligation légale du client (CGI, art. 290 et 290 A ; « communiquer à leur plateforme agréée leur régime de TVA et tout changement de régime », impots.gouv.fr, 22/09/2026) | Client — une personne physique quand il exerce en nom propre ; membres du cabinet (auteur de chaque confirmation, de chaque écart et de leur retrait) | `regimes_ereporting` : le jour à partir duquel le régime vaut, le statut de TVA (redevable, franchise en base, exonéré), l'article d'exonération, la périodicité de la déclaration de TVA et l'option pour les débits, les fréquences d'e-reporting, une note libre du cabinet (2 000 caractères), l'identifiant de l'auteur, les horodatages de la confirmation et du retrait ; `pieces_ecartees_ereporting` : la pièce visée, le motif libre de l'écart (2 000 caractères), l'identifiant de l'auteur, les horodatages de l'écart et de sa reprise. La note et le motif sont des textes du cabinet sur la situation fiscale du client : le libellé de leur champ dira qu'ils ne doivent porter aucune donnée de patient. Lus par le cabinet seul — le client n'en voit rien —, écrits par `confirmer_regime_ereporting`, `retirer_regime_ereporting`, `ecarter_piece_ereporting` et `reprendre_piece_ereporting` seules ; rien ne s'y modifie ni ne s'y supprime, sauf avec la pièce (l'écart) ou le dossier. Dans la sauvegarde d'un dossier. Durée de conservation : celle du dossier — l'histoire du régime justifie chaque déclaration passée, jusqu'à la prescription du droit de reprise |
| **E-reporting : les déclarations faites hors de l'application, et leurs sources** *(en base et à l'écran le 11/10/2026)* | Garder ce que le cabinet a déclaré pour le client à l'administration, période par période, sur la plateforme agréée du client — le contenu calculé par l'application, figé, son empreinte, l'initiale et ses rectificatives —, pour pouvoir le justifier, le rectifier et retenir les pièces qui le fondent, à partir des opérations du 01/09/2027 | Obligation légale du client (CGI, art. 290 et 290 A ; ann. II, art. 242 nonies O) | Client — une personne physique quand il exerce en nom propre ; ses fournisseurs établis hors de France (le contenu d'un achat porte leur numéro de TVA ou leur dénomination tronquée, comme la fiche d'e2) ; ses clients particuliers n'y paraissent PAS (les ventes et les paiements se déclarent agrégés par jour et par taux) ; membres du cabinet (auteur de chaque déclaration) | `declarations_ereporting` : l'objet, la période, le régime sous lequel elle a été jugée, initiale ou rectificative, la plateforme nommée par le cabinet, le CONTENU (un objet JSON d'un mégaoctet au plus : pour les achats, ce que la fiche « hors de France » dit de chaque facture — numéro, dates, pays, identifiant du fournisseur, montants par taux ; pour les ventes et les paiements, des montants par jour et par taux et les identifiants des factures et des encaissements), son empreinte, le nombre d'opérations, l'état, une note libre du cabinet (2 000 caractères), l'identifiant de l'auteur, l'horodatage ; `declarations_ereporting_sources` : l'identifiant de chaque fiche, facture ou encaissement que le contenu déclare. La note est un texte du cabinet : le libellé de son champ dira qu'elle ne doit porter aucune donnée de patient. Lues par le cabinet seul — le client n'en voit rien —, écrites par `declarer_ereporting_hors_application` seule ; rien ne s'y modifie ni ne s'y supprime, sauf avec le dossier ; une pièce dont la fiche est déclarée ne se supprime plus (hypothèse E5-Q6). Dans la sauvegarde d'un dossier. Durée de conservation : celle du dossier — ce qui a été déclaré se justifie jusqu'à la prescription du droit de reprise |
| **Gestion des accès** | Ouvrir et fermer les comptes cabinet et client ; depuis le 09/10/2026, rendre l'accès à qui a oublié son mot de passe (lien « Mot de passe oublié »), et poser les droits de chaque accès client (espace client, étape P1) | Exécution du contrat | Membres du cabinet, clients | E-mail, identifiant, rôle ; pour un mot de passe oublié : l'adresse saisie à l'écran de connexion, et l'e-mail que le service d'authentification envoie au compte — un lien à usage unique, valable une heure, que rien n'envoie quand aucun compte n'existe ; tant que le nouveau mot de passe n'est pas choisi, le navigateur garde l'identifiant du compte (`localStorage`, `jd-precompta-recuperation`) ; pour chaque accès client, deux droits, « Ventes » et « Banque » (`memberships.droit_ventes`, `droit_banque`), faux par défaut, cochés par le cabinet — leur auteur et leur date sont gardés depuis le 07/11/2026 (« Trace des droits d'un accès client », ci-dessous) ; le client lit les siens, jamais ceux d'une autre personne. « Banque » ouvre à l'écran « Ma simulation » (P7) et « Ma banque » (P9a, 11/10/2026 : les mouvements du relevé — date, libellé, montant et leur état pour le client —, le solde du dernier relevé contrôlé, les noms et jours de dépôt de ses pièces ; jamais la catégorie, le compte ni l'écriture), et l'écran relit la case à la base avant de rien montrer ; « Ventes » ouvre « Mes ventes › Factures » (P4a, 11/10/2026) sur la société affichée, la liaison de sa plateforme agréée et de Super PDP, et les tuiles « À encaisser » et « À déclarer » de l'accueil (P4b, 11/10/2026), et l'écran relit les deux cases à la base avant de rien montrer ; la base honore les deux depuis P2 et P7 (§7) ; depuis le 03/12/2026 (B1, migration `trois_cases_de_l_acces`), trois cases de plus, « Achats », « Notes de frais » et « Documents » (`droit_achats`, `droit_frais`, `droit_documents`), fausses par défaut, cochées par le cabinet et tracées comme les autres ; depuis B6a (296, migration `case_dossier_de_l_acces`, collée par le cabinet), une neuvième, « Dossier » (`droit_dossier`) : vraie sur chaque accès d'alors, sans ligne de trace (personne ne l'a cochée), fausse par défaut ensuite, cochée par le cabinet et tracée comme les autres ; « Banque », « Caisse » et « Achats » la supposent ; depuis B6c (297, migration `lectures_du_client_resserrees`, par l'outil, 06/12/2026), sans elle un accès ne lit plus en base que ses propres dépôts — ses pièces, leurs fichiers, leur texte lu et leurs précisions, ses documents — et ce que ses autres cases lui ouvrent : les pièces des autres et celles reçues par e-mail, les documents administratifs, les cotisations, les repères annuels, les informations du dossier, les demandes du cabinet et les mois couverts du relevé ne se lisent plus qu'avec elle (art. 5 § 1 c et 25 § 2) |
| **Trace des droits d'un accès client, et l'adresse d'un accès retiré** *(la trace en base depuis le 07/11/2026, étape P1-trace ; l'adresse en base depuis le 11/11/2026 sur la décision du cabinet P1T-E2 — migration `adresse_des_acces_retires`)* | Savoir qui a ouvert ou fermé quel droit d'un accès client, et quand ; nommer un accès retiré par l'adresse à laquelle il était ouvert — le cabinet garde cette donnée de plus en connaissant son coût (P1T-E2, contre la recommandation de ne pas la garder) | Intérêt légitime du cabinet (art. 6 § 1 f) : établir qui a eu accès à quelles données du client, depuis quand et jusqu'à quand (art. 5 § 2 et 32) | Clients titulaires d'un accès ; membres du cabinet, auteurs d'un changement | `trace_des_droits` : le dossier, l'accès et son compte (des identifiants), la case, son état après le geste, le geste, l'auteur (un identifiant, nul sans session) et l'instant ; `adresses_des_acces_retires` : l'adresse électronique qu'un accès que la trace nomme portait au moment de son départ (`memberships.email`), une ligne par départ, et l'instant — ni nom, ni compte, ni auteur, et rien pour un accès que la trace ne nomme pas ou qui n'a pas d'adresse. Lues par le cabinet du dossier seul (`admin_du_dossier`), jamais par un client, pas même le titulaire ; écrites par leurs déclencheurs seuls ; ni modifiées ni supprimées, par personne, hors de la suppression du dossier ; la sauvegarde d'un dossier les emporte, la restauration les réinsère telles qu'elles ont été. Depuis P1T-Q2 (migration `arrivee_et_depart_des_acces`, PRÉPARÉE le 13/11/2026, pas appliquée), la trace écrit aussi l'arrivée et le départ de l'accès lui-même (le mot « acces »), qu'il porte ou non des cases : un accès retiré sans case est alors nommé par la trace, et son adresse retenue à son départ comme celle des autres — aucune donnée d'une autre nature, une ligne de plus par accès ouvert ou retiré. Depuis P1TQ2-Q1 (migration `auteur_des_ouvertures_d_acces`, PRÉPARÉE le 16/11/2026, pas appliquée), `auteurs_des_ouvertures` garde aussi, pour l'ouverture d'un accès écrite sans session, le compte du cabinet qui l'a attestée sous sa session (un identifiant, jamais une adresse) et l'instant ; l'onglet Accès ne nomme ce compte par son adresse qu'à qui la lit déjà dans l'équipe (le chef du cabinet, le super-administrateur, le membre lui-même) — aucune donnée d'une autre nature, une ligne de plus par accès ouvert depuis l'application. Éprouvées par `traceDesDroits.sql`, `adresseDesAccesRetires.sql` et leurs essais de suppression (réplique), et les blocs TD et AR de `rls.sql`. **Durée : celle du dossier** — elles partent avec lui, et rien d'autre ne les retire. **Limite nommée** : une demande d'effacement de l'adresse (art. 17) ne trouve aucun geste dans l'application hors de la suppression du dossier ; le cabinet la juge au cas par cas (art. 17 § 3 e : la constatation, l'exercice ou la défense de droits en justice), et l'effacer demanderait une migration qui lève la garde |
| **Journalisation** | Savoir qui a reçu quoi et quand (envois d'e-mails, événements Super PDP) | Intérêt légitime (preuve et diagnostic) | Client | Destinataire, objet, horodatage, statut |
| **Devis** *(préparés le 10/10/2026, espace client P5 ; en production depuis le 05/11/2026 — trois migrations —, l'acompte depuis le 06/11/2026, et à l'écran)* | Établir, émettre et suivre les devis que le client adresse à SES clients — par le cabinet, ou par le client qui porte le droit « Ventes » —, enregistrer leur réponse, et tirer la facture d'un devis accepté | Pour le client : l'exécution de mesures précontractuelles prises à la demande de son propre client (RGPD, art. 6, 1, b) ; pour le cabinet : l'exécution du contrat de mission — la qualification de chacun est une question au cabinet (§8.9) | Client ; les clients du client — le destinataire de chaque devis, une personne physique quand c'est un particulier ; membres du cabinet et client (auteurs) | `devis` : le destinataire (nom, adresse, SIRET, e-mail) et ses mentions (SIREN, adresse de facturation électronique, code service et numéro d'engagement d'un organisme public, nature des opérations, date ou période d'exécution PRÉVUE, adresse de livraison), l'objet, les lignes (désignation, quantité, prix, taux), les montants, les conditions, les mentions légales, des notes PARTAGÉES — le client qui porte « Ventes » les lit comme le cabinet —, l'émetteur figé à l'émission, le numéro, les dates (du devis, de validité, de la réponse), la réponse, et qui a créé, émis, répondu (identifiants des comptes, horodatages) ; `devis_factures` : le lien d'un devis accepté à la facture qui en est tirée, et qui l'a tirée ; `devis_numerotation` : le dernier numéro de la série, par année. Lus par le cabinet du dossier et par l'accès qui porte « Ventes » ; écrits par quatre fonctions seules. Aucune donnée de patient : l'information écrite préalable d'un professionnel de santé n'est pas un devis de l'application (§8.7, §8.9). Durée de conservation : question au cabinet (§8.9) |
| **Catalogue d'articles** *(en base, espace client A1 — migration `articles`, présentée au cabinet et appliquée sur son accord ; à l'écran depuis A2a : la vue « Articles » de l'onglet Factures et de « Mes ventes », la liste et ses gestes ; depuis A2b, le choix d'un article dans le formulaire d'une facture)* | Pré-remplir les lignes des factures du client à partir d'un catalogue qu'il tient avec le cabinet | Exécution du contrat de mission | Client ; membres du cabinet et client (auteurs) | `articles` range, par dossier, une désignation et sa description, une référence, une unité, un prix hors taxes, un taux de TVA et une nature — aucune donnée personnelle attendue, hors l'identifiant du compte qui a créé, changé ou retiré chaque article — ; le cabinet du dossier et l'accès client qui porte « Ventes » la lisent, trois fonctions seules l'écrivent ; un article ne se supprime pas : il part avec le dossier, et la sauvegarde d'un dossier l'emporte |
| **Adresse de réception des factures électroniques** *(en base, espace client A6a — migration `adresses_reception`, présentée au cabinet et appliquée sur son accord ; à l'écran depuis A6b1, le 14/10/2026 : la fenêtre « Adresse de réception » de Justificatifs, au cabinet, et le bloc « Ton adresse de réception » de « Tes plateformes », chez le client qui porte « Ventes »)* | Garder, version par version, l'adresse à laquelle le client reçoit ses factures électroniques, telle que le cabinet ou le client qui porte « Ventes » la déclare après l'avoir vérifiée sur l'annuaire ou sur sa plateforme, pour dire si sa facture électronique est en place | Exécution du contrat de mission ; obligation légale du client (réforme de la facturation électronique) | Client — une personne physique quand il exerce en nom propre ; membres du cabinet et client (auteurs) | `adresses_reception` range, par dossier, un identifiant d'adressage de l'annuaire qui commence par le SIREN du dossier (une donnée personnelle quand l'entreprise est individuelle), sa maille, le nom de la plateforme, la date de prise d'effet, la source et le jour de la vérification, l'identifiant du compte qui l'a déclarée et l'instant ; le cabinet du dossier et l'accès client qui porte « Ventes » la lisent, la fonction `declarer_adresse_reception` seule l'écrit, une version ne se modifie ni ne se supprime — elle part avec le dossier —, et la sauvegarde d'un dossier l'emporte ; l'écran lit la table en entier et le SIRET du dossier, n'écrit que par cette fonction, sur un clic, et n'appelle jamais l'annuaire — son portail public ne s'ouvre que sur un clic, dans une autre page, hors de l'application ; l'auteur d'une version n'y est montré qu'au cabinet, et seulement comme « par le client » |
| **Fichier des clients du client (contacts)** *(en base, espace client A4a — migration `contacts`, présentée au cabinet et appliquée sur son accord ; à l'écran depuis A4b1 : la vue « Clients » de l'onglet Factures et de « Mes ventes » — la liste, la recherche, nouveau client, modifier, retirer, reprendre, et effacer après une confirmation qui nomme ce qui part ; le choix d'un client dans la facture, « Enregistrer ce client » et l'échéance proposée par son délai depuis A4b2, l'import d'un fichier depuis A4b3b et l'export d'une fiche depuis A4b3c ; la proposition d'effacement après trois ans sans activité viendra après l'étape A7, qui relie une facture à son contact)* | Tenir les clients et les prospects du client, pour remplir ses factures — et ses devis, quand ils existeront — sans ressaisie | Pour le client : l'exécution du contrat avec son client (RGPD, art. 6, 1, b), l'intérêt légitime pour un prospect (art. 6, 1, f) ; pour le cabinet : l'exécution du contrat de mission, comme sous-traitant du client (§1, hypothèse MEG1-Q11) | Les clients et les prospects du client — une personne physique quand c'est un particulier ou un entrepreneur individuel —, JAMAIS des patients : un dossier qui dispense des soins exonérés n'y range aucun particulier, et la fonction le refuse nommément (§8.7) ; membres du cabinet et client (auteurs) | `contacts` range, par dossier, le nom, le type (entreprise assujettie, organisme public, non-assujetti, client établi hors de France), l'adresse, le SIREN et le SIRET, l'adresse de facturation électronique et le code service d'un organisme public, l'e-mail, le délai de paiement, des observations PARTAGÉES — le client qui porte « Ventes » les lit comme le cabinet —, et qui a créé, changé, retiré ou effacé chaque contact (identifiants des comptes, horodatages) ; aucun téléphone, aucune date de naissance. Le cabinet du dossier et l'accès client qui porte « Ventes » la lisent, quatre fonctions seules l'écrivent ; un contact ne se supprime pas : il se retire, se reprend, ou s'EFFACE — ses données vidées, la ligne gardée sous « Contact effacé le … » —, part avec le dossier, et la sauvegarde d'un dossier l'emporte. Une facture ne pointe pas son contact : elle garde la COPIE de son client, et ses dix ans — « Choisir un client », dans le formulaire d'une facture, ne fait que remplir cette copie (le nom, l'adresse, le SIRET, le type, le SIREN, l'adresse de facturation électronique, le code service ; jamais l'e-mail, que la facture n'a pas), sans rien écrire dans le contact ni garder de lien en base. Durée : la relation, puis trois ans sans facture ni devis (le référentiel de la CNIL cité au §8.9), au terme desquels l'écran PROPOSERA l'effacement, jamais seul (après l'étape A7, qui relie une facture à son contact). Un contact rangé avant que le dossier passe aux soins est signalé à l'écran dès A4b1 et l'effacement lui est proposé, jamais fait d'office (A4-Q4) ; un contact effacé ne s'affiche jamais, ni dans la liste ni dans la recherche. L'EXPORT d'une fiche (étape A4b3c : « Exporter la fiche », sur chaque client affiché de la vue « Clients », au cabinet comme au client qui porte « Ventes ») télécharge la fiche complète d'un contact — toutes ses données saisies, observations comprises — dans un fichier CSV composé dans le navigateur ; il ne part nulle part, rien ne s'écrit ni ne se garde de plus (§6). L'IMPORT d'un fichier de clients (étape A4b3a : la migration `importer_contacts`, présentée au cabinet et appliquée sur son accord ; à l'écran depuis A4b3b : « Importer des clients », dans la vue « Clients » du cabinet et de « Mes ventes ») range d'un coup les lignes d'une liste tirée de l'ancien logiciel du client — mille au plus —, chacune par la fonction qui range un contact saisi, sous les mêmes refus (la règle des soins comprise), toutes ou aucune, pour le cabinet comme pour le client qui porte « Ventes » ; chaque contact importé est signé de l'importateur, et ceux d'un même import portent le même instant de création. Rien d'autre n'est gardé : ni le fichier — lu dans le navigateur (étape A4b3b), il ne part nulle part, ni au stockage, ni dans un journal, ni vers une Edge Function ; seules les lignes de l'aperçu, une fois ses colonnes choisies une à une (ou « Ne pas importer », nommée), atteignent la base, au clic —, ni une colonne qu'un contact n'a pas — une colonne inconnue fait refuser l'import, plutôt que d'être perdue en silence ou rangée ailleurs (minimisation, art. 5, 1, c) — ; un import ne modifie jamais un contact déjà rangé. Le CODE d'une fiche (EXP58-Q2 ; migration `codes_des_clients`, préparée le 24/11/2026, en production depuis le 25/11/2026) : C et cinq chiffres, posé par la base à la création — le rang de la fiche dans le dossier, jamais tiré de son nom ni de son SIREN —, il ne dit rien de la personne sans la fiche qui l'y rattache (une pseudonymisation, art. 4, 5°) ; il désigne le client dans l'identification du client du FEC que le cabinet remet à l'expert-comptable, la fiche exportée le porte (la table de correspondance), le client « Ventes » le lit, et il reste à une fiche effacée, que plus rien ne rattache alors à la personne ; son compteur (`contacts_numerotation`, sans policy) ne garde qu'un nombre par dossier |
| **Paramètres de facturation** *(en base, espace client A5a — migration `parametres_facturation`, présentée au cabinet et appliquée sur son accord le 16/10/2026 ; à l'écran depuis l'étape A5b1 — la vue « Paramètres » de l'onglet Factures et de « Mes ventes » : la version courante, l'état de son RIB, l'historique, une version nouvelle, la confirmation d'un RIB par le cabinet — ; l'identité légale à l'écran depuis l'étape A5b2 — quatre champs de la carte « Identité du dossier » de l'onglet Informations du cabinet, écrits avec le SIRET et l'adresse — ; l'avis d'un changement de RIB à l'écran depuis l'étape A5b3b ; la validation d'une facture les fige depuis l'étape A7a — migration `mentions_figees`, appliquée le 29/10/2026 —, et aucun écran ne les imprime avant l'étape A7b)* | Proposer, puis imprimer sur les factures du client, ses conditions de paiement, son RIB et son identité légale, sans ressaisie | Pour le client : l'obligation légale de mentionner sur ses factures les conditions de règlement (C. com., art. L441-9, I) et son identité (art. R123-237, 2° ; art. R526-27 pour l'entrepreneur individuel), l'exécution de ses contrats pour le RIB ; pour le cabinet : l'exécution du contrat de mission | Le client — une personne physique quand il est entrepreneur individuel : son IBAN, le titulaire du compte (son nom) et sa dénomination (« <nom> EI ») sont alors des données personnelles — ; membres du cabinet et client (auteurs, confirmateurs) | `parametres_facturation` range, par dossier et par VERSION, le délai de paiement, le moyen de paiement proposé, quatre textes (les conditions d'escompte, les pénalités de retard, des mentions complémentaires, un pied de page — le client qui porte « Ventes » les lit comme le cabinet), le RIB imprimé (IBAN, BIC, titulaire du compte), son état (proposé ou confirmé), qui a enregistré chaque version et quand, qui a confirmé le RIB et quand (identifiants des comptes, horodatages) ; et, depuis l'étape A5c1 (migration `logo_des_factures`, appliquée sur l'accord du cabinet), le logo de ses factures — son chemin dans le seau privé `ventes` et son empreinte SHA-256, le fichier dans le stockage et, depuis l'étape A5c2b, dans la sauvegarde du dossier — voir §7, « Le logo des factures d'un dossier » ; et, depuis la migration `adresse_de_reponse` (en production le 14/12/2026, 323, MAIL-REPONSE-Q1 (A)), une adresse électronique de plus, facultative, par version : celle où répondent les clients du praticien à l'e-mail d'une facture, d'un devis ou de la relance d'une facture (nulle, la réponse va au compte qui envoie) — une donnée personnelle quand elle nomme une personne, saisie par le cabinet ou par l'accès « Ventes », lue par `send-email` sous la clé du service (`adresse_de_reponse_du_dossier`, la version courante seule) et mise dans l'en-tête `Reply-To` de l'e-mail, jamais imprimée ni figée sur une facture. Une version ne se modifie pas et ne se supprime pas : une nouvelle la remplace, et l'HISTOIRE du RIB reste — qui l'a posé, qui l'a confirmé, quand —, celle qu'on relirait après une fraude au faux RIB ; elle part avec le dossier, et la sauvegarde d'un dossier l'emporte. Le cabinet du dossier et l'accès client qui porte « Ventes » la lisent, toutes colonnes ; un accès qui ne porte que « Banque » ne la lit pas ; deux fonctions seules l'écrivent : un RIB posé ou changé par le client n'est que PROPOSÉ, seul le cabinet le confirme, et un RIB posé par le cabinet est confirmé d'emblée, la version disant par qui (MEG1-Q12, décision du cabinet du 16/10/2026) ; l'écran (A5b1) montre l'IBAN par groupes de quatre, qui l'a posé et confirmé et quand, et, au cabinet, « par le client » sur des accès lus en entier, sans jamais nommer un compte ; la confirmation d'un RIB le nomme en entier et conseille de le vérifier auprès du client par un autre moyen que l'application ; un changement de RIB se dit depuis l'étape A5b3b en tête de la Vue d'ensemble du cabinet et sur l'accueil des accès « Ventes » et « Banque » (§7 ; à un accès « Banque », seulement le jour, l'auteur — le cabinet ou un accès client — et l'état du dernier changement, jamais l'IBAN : A5-Q2, décision du cabinet du 16/10/2026). Sur `dossiers`, quatre colonnes — la dénomination imprimée, la ville du greffe, la forme juridique (une catégorie de l'INSEE) et le capital d'une société —, et, depuis l'étape A7a (29/10/2026), une cinquième, les autres mentions de l'identité légale (`mentions_identite`, A5-Q9 : liquidation, location-gérance, capital variable, répertoire des métiers, agrément), que le cabinet écrit seul (MEG1-Q14, décision du cabinet du 16/10/2026) et que le client lit comme tout son dossier — pas seulement le client qui porte « Ventes » : tout accès du dossier, comme son SIRET et son adresse. Depuis l'étape A5b2 le cabinet les écrit dans la carte « Identité du dossier » de l'onglet Informations, avec le SIRET et l'adresse, en une seule écriture : les libellés de l'adresse, de la dénomination et de la ville du greffe disent que « le client du dossier » les lit ; la dénomination d'un entrepreneur individuel (son nom suivi de « EI », proposée par un bouton, jamais d'elle-même) est une donnée personnelle, et son capital — qu'il n'a pas — est remis à nul à l'enregistrement, et dit avant. Durée : celle du dossier, versions remplacées comprises ; une facture validée en garde sa copie dix ans (étape A7a, en base depuis le 29/10/2026 : la validation copie sur la facture la version courante et ce qu'elle porte — moyen, escompte, pénalités, mentions complémentaires, pied de page, logo —, le RIB CONFIRMÉ en vigueur — IBAN, BIC, titulaire —, la dénomination, la forme, le capital, la ville du greffe et les autres mentions, le statut et le numéro de TVA, le nom du cabinet quand c'est lui qui valide, et le contact d'où vient le client, une provenance sans clé ; un RIB seulement proposé ne se copie jamais ; une facture d'avant n'en porte rien) |
| **Factures reprises de l'ancien logiciel, et leurs originaux** *(lignes : A8a, en base depuis le 10/11/2026 ; l'original : migration `originaux_des_imports`, en production depuis le 11/11/2026 — A8d2a, A8d2c)* | Continuer la numérotation et l'historique des ventes d'un client qui quitte son ancien logiciel, et garder chaque facture telle qu'elle a été émise | Obligation légale du client (conservation des factures : LPF art. L102 B ; Code de commerce art. L123-22) | Client et ses clients — des **patients** pour un praticien qui facture des particuliers | Lignes des factures reprises (`imports_factures`, `factures_importees`) ; l'ORIGINAL (PDF, XML ou CSV) dans le seau privé `ventes`, sous `<dossier>/imports/<lot>/<empreinte>`, son nom réduit à son empreinte SHA-256 (§7) |
| **Journal des désignations d'une pièce de vente** *(préparé le 23/10/2026, chantier EC-Q3 étape VF6b — migration `jumelle_inversee`, en production depuis le 24/10/2026)* | Garder qui a relié une pièce de vente à une facture émise de l'application — ou l'a déclarée hors de ces factures —, et quand : la piste d'audit fiable relie une facture à l'opération qui la fonde (CGI, art. 289, VII, 1°) | Obligation légale (piste d'audit fiable) ; intérêt légitime du cabinet (la preuve de ses gestes) | Membres du cabinet (auteurs) | `designations_des_pieces` : la pièce, le geste (désignation, retrait de la désignation, déclaration, retrait de la déclaration), la facture d'une désignation ou de son retrait, l'identifiant du compte qui l'a fait (sans clé vers les comptes : un compte effacé n'efface ni ne bloque l'histoire), l'instant. Écrit par les quatre fonctions du cabinet seules, réinséré par la restauration du super-administrateur ; ne se modifie ni ne se supprime ; parti avec sa pièce ou son dossier (cascade). Lu par le cabinet du dossier seul — aucune branche pour un accès client (VF6-Q3). Aucun texte libre, aucun nom : un identifiant de compte et un instant. Conservation : celle du dossier |
| **Caisse d'un dossier BNC** *(ligne 26.6 — migrations `caisse` et `caisse_retrait_et_versement`, appliquées le 30/10/2026 ; le module, la lecture et la sauvegarde depuis l'étape C2, leur drapeau levé le même jour ; l'onglet Caisse du cabinet et la fiche d'un mouvement depuis l'étape C4 ; le paiement d'une pièce par la caisse (`paiement_par_la_caisse`) et le droit « Caisse » d'un accès client (`caisse_du_client`), appliqués le 02/11/2026)* | Tenir les espèces d'un praticien — le total des recettes en espèces d'un jour sans facture de l'application, ses apports et ses prélèvements, le paiement d'une pièce par la caisse — et en passer les écritures, la caisse jamais négative | Obligation légale : le livre-journal d'un titulaire de bénéfices non commerciaux (CGI, art. 99) et la tenue des comptes (PCG, art. 1032-2 et 1215-53) ; pour le cabinet, l'exécution du contrat de mission | L'exploitant ; membres du cabinet (auteurs) — jamais un patient : la table ne porte aucune identité | `operations_caisse` range, par dossier, le genre de l'opération, sa date, son montant, sa nature (une catégorie), son taux de TVA, les encaissements de factures de son jour qu'une recette a reconnus (des identifiants), la pièce d'un paiement, l'origine de la saisie (« cabinet » ou « client »), l'opération qu'elle remplace, les identifiants des comptes qui l'ont saisie et retirée et leurs horodatages ; et `ecritures_brouillon` désigne l'opération dont une ligne est l'écriture. AUCUN texte libre, aucune identité, aucun fichier : le détail, recette par recette, reste au brouillard du praticien, sous le secret professionnel (BOI-BNC-DECLA-10-20, § 280 ; décision du cabinet du 24/09/2026), et le libellé d'une écriture se compose en base, sans nom. Lue par le cabinet du dossier, et, depuis le 02/11/2026 (migration `caisse_du_client`, présentée au cabinet et accordée ; CAISSE-Q1), par un accès client qui porte le droit « Caisse » — faux par défaut, posé par le cabinet seul, sur un dossier exonéré de TVA ou en franchise en base : toute la caisse de son dossier, et par `caisse_du_client` ses totaux jour par jour, jamais un libellé, un numéro, un nom ni une pièce ; aucun accès ne le porte encore (l'écran du cabinet, C11, le posera) ; écrite avec son écriture par les fonctions de la caisse seules, réinsérée par la restauration du super-administrateur ; rien ne se supprime ni ne se modifie : une opération se retire ou se remplace, et l'histoire reste ; partie avec son dossier (cascade), emportée par la sauvegarde d'un dossier. Conservation : celle des livres comptables — dix ans à compter de la dernière opération mentionnée sur les livres (LPF, art. L102 B, I, version du 01/01/2027 ; six ans jusqu'au 31/12/2026 ; §5) |
| **Documents mis à disposition et demandes du cabinet** *(préparé le 11/11/2026, espace client B2 — migration `documents_et_demandes`, en production depuis le 03/12/2026 ; ses écrans, étape B3a ; la relance par e-mail, B3b, préparée, pas appliquée)* | Mettre à disposition du client les documents que le cabinet produit pour lui (la 2035, la liasse, les comptes annuels, les attestations, la lettre de mission, un courrier), en garder la preuve de lecture ; lui demander des pièces ou des réponses, suivre et relancer ces demandes | Exécution du contrat de mission ; intérêt légitime du cabinet (la preuve de la mise à disposition) | Client (le dirigeant, ses accès) ; les tiers nommés dans un document ou une réponse | Le document (fichier dans le seau privé `documents-cabinet`, sous son empreinte, jamais sous son nom), son titre, sa nature, son exercice, qui l'a publié ou retiré et quand ; chaque première ouverture d'un accès « Documents » (le compte, l'instant) ; l'objet, le détail, l'échéance et la clôture d'une demande (motif d'une liste fermée) ; les réponses (texte, dépôt joint et son empreinte) ; les relances (canal, auteur, instant). Lu : les documents par le cabinet et l'accès « Documents » seulement ; les demandes, réponses et relances par tout accès du dossier. Durée : à fixer par le cabinet (MEG2-Q10, ouverte) — rien n'est purgé seul ; tout part avec le dossier |
| **Les achats du client : l'échéance, le paiement déclaré, les pièces vues** *(préparé le 11/11/2026, espace client B4 — migration `achats_du_client`, en production depuis le 03/12/2026 ; ses écrans, étape B5)* | Que l'accès « Achats » suive les factures d'achat de son dossier : leur échéance, lue sur la facture électronique ou saisie ; « je l'ai payée le …, par … », déclaré ; ce qu'il a déjà vu | Exécution du contrat de mission | Le client et ses accès ; les fournisseurs que portent les pièces | Trois colonnes de `pieces` (l'échéance, qui l'a fixée et quand) ; `paiements_declares` (la pièce, la date, le moyen, le montant, qui l'a déclaré ou retiré et quand) — une proposition : rien ne s'écrit au relevé, en caisse ni en comptabilité ; `pieces_vues` (la pièce, le compte, l'instant de la première vue). Ni texte libre ni nom. Lues par le cabinet et l'accès « Achats » (les vues, les siennes seules) ; depuis le 08/12/2026 (ACHREG-Q2 (B)), l'accès « Achats » sur un accès « Dossier » apprend aussi, de chaque facture d'achat, si le rapprochement du relevé par le cabinet l'a réglée — un oui ou un non, rien de la banque ; tout part avec sa pièce ou son dossier |
| **Les notes de frais du client** *(préparé le 11/11/2026, espace client B7 — migration `notes_de_frais`, en production depuis le 03/12/2026 ; ses écrans, étape B8)* | Que l'accès « Notes de frais » saisisse et suive ses notes de frais, et que l'accès « Achats » (le dirigeant) ou le cabinet les approuve ou les refuse et déclare leur remboursement | Exécution du contrat de mission | Le client et ses accès ; un salarié sans accès que le dirigeant saisit ; membres du cabinet (auteurs) | `notes_de_frais` : l'auteur (un identifiant de compte), le nom du salarié sans accès (une ligne de 120 caractères au plus), la date, la nature, le motif, le TTC et la TVA déclarée ; des kilomètres, la distance et le véhicule (type, puissance, électrique), jamais une adresse de trajet ; le justificatif (une pièce du dossier) ; chaque passage daté et signé, le motif d'un refus. Le remboursement est déclaré : rien ne s'écrit au relevé, en caisse ni en comptabilité. Lues par le cabinet, l'accès « Notes de frais » (les siennes) et l'accès « Achats » (hors brouillons et notes retirées) ; tout part avec le dossier |
| **Paiements et facturé de l'assurance maladie** *(NOE3, NOE5 et BOR3 en production depuis le 20/11/2026 — migrations `paiements_assurance_maladie`, `association_paiements_assurance_maladie`, `factures_assurance_maladie` ; écrans NOE4, NOE5b et BOR4 ; NOE4R-Q2 en production depuis le 29/11/2026 — migration `remplacement_des_journees_assurance_maladie`)* | Contrôler les crédits du relevé d'un praticien par ce que l'assurance maladie lui a payé (le retour NOEMIE) et estimer ce qu'elle lui doit encore (le bordereau de télétransmission), sans donnée de patient | Obligation légale du client (justifier ses recettes : CGI, art. 99) ; exécution du contrat de mission | Le praticien ; ses **patients**, seulement au sens où un agrégat d'un jour à une seule facture, et l'empreinte d'un lot, restent des données pseudonymisées concernant la santé (§8.7) | `imports_assurance_maladie`, `paiements_assurance_maladie` (journée comptable, régime, caisse, organisme complémentaire, part, montants en centimes, nombre de factures), `paiements_assurance_maladie_mouvements` (le paiement, le crédit du relevé, qui l'a associé et quand), `remplacements_assurance_maladie` (la trace d'un paiement qu'un nouvel export a remplacé : sa clé, ses chiffres d'avant et d'après, les deux imports, qui et quand), `imports_factures_assurance_maladie`, `factures_assurance_maladie` (date de création du lot, part, régime, caisse, organisme, montant, nombre de lots et de factures) : aucune colonne de texte libre, ni nom, ni NIR, ni acte, ni numéro de facture ou de lot. `lots_teletransmission_importes` (l'empreinte HMAC-SHA-256 d'un lot) et `cles_des_lots_teletransmission` (la clé du dossier) : aucune policy, aucun rôle de l'API ne les lit, hors de la sauvegarde. Les sept autres tables : lues par le cabinet du dossier et par le client « Banque », écrites par les fonctions d'import, d'association et de remplacement seules ; le fichier lu reste dans le navigateur, il ne part ni au stockage, ni à une Edge Function, ni au modèle |
| **Écritures libres de l'expert-comptable** *(EL2 en production depuis le 23/11/2026, la contre-passation depuis le 25/11/2026 — migrations `ecritures_libres`, `contre_passation_des_ecritures_libres`)* | Passer une opération diverse que les sources de l'application n'écrivent pas (une régularisation, une extourne), sous le poste de la 2035 qu'elle touche | Obligation légale du client (CGI, art. 99) ; exécution du contrat de mission | Le client ; un tiers, seulement si un libellé ou un motif le nomme ; membres du cabinet (auteurs) | `ecritures_libres` : exercice, numéro, date, libellé et motif (textes libres du cabinet), lignes (comptes, montants, postes), la pièce citée, l'auteur et l'instant de la création et de la modification, l'écriture contre-passée. Lue par le cabinet du dossier seul (`admin_du_dossier`), aucune branche client ; écrite par ses fonctions. L'assistant n'en reçoit que le numéro, la date, les comptes et les montants, jamais le libellé, le motif ni le libellé d'un compte (`supabase/functions/agent-comptable/index.ts`, `lister_ecritures_libres`) |
| **Plusieurs comptes bancaires d'un dossier** *(MCB1 en production depuis le 12/11/2026 — migration `comptes_bancaires` ; l'ouverture éclatée depuis le 27/11/2026)* | Tenir chaque compte bancaire du client sous son propre compte 512, et importer chaque relevé sur le sien | Obligation légale du client ; exécution du contrat de mission | Le client titulaire | `comptes_bancaires` : un libellé (texte du cabinet), le numéro du compte comptable, la fin de l'identifiant du compte (pour confronter un relevé OFX), les dates d'ouverture et de clôture, l'auteur — jamais l'IBAN entier ni le titulaire. Lu et écrit par le cabinet, lu par le client « Banque » ; l'assistant n'en lit que le compte comptable et les dates |
| **Honoraires du cabinet : lettres de mission, périodes à facturer, dépôt chez le client** *(ligne 47, en production depuis le 12/11/2026 — migrations `dossier_du_cabinet`, `lettres_de_mission`, `fiche_liee_au_dossier_du_client`, `missions_du_client`, `honoraires_factures`, `depot_des_honoraires`)* | Tenir les lettres de mission que le cabinet signe avec ses clients, leurs versions figées, facturer ses honoraires depuis son propre dossier et déposer la facture validée dans le dossier du client | Exécution du contrat de mission ; obligation légale du cabinet (décret n° 2012-432, art. 151 : la lettre de mission ; facturation) | Les clients du cabinet — le signataire d'une lettre (nom, qualité), l'identité du client et celle du cabinet figées dans la version ; membres du cabinet (auteurs) | `lettres_de_mission` (missions, honoraires, dates, signataire, identités figées, empreintes, acceptation, refus, retrait), `modeles_lettre_de_mission`, `honoraires_factures` (la période facturée d'une ligne de lettre), `honoraires_deposes` (la facture déposée, la pièce créée chez le client, son empreinte). Lues par le cabinet du dossier du cabinet seul ; aucun accès client ne lit ces tables (l'acceptation en ligne reste fermée ; les lettres au client, migration `lettres_du_client`, en production depuis le 03/12/2026 : l'accès « Documents » lit, par la fonction `lettres_de_mission_du_client` seule, les lettres que son cabinet lui a proposées — leur contenu figé et leur histoire, jamais leurs auteurs ni le papier signé) ; les missions sans les honoraires, par qui suit le dossier du client (`missions_du_client`) ; la désignation du dossier du cabinet (`cabinets.dossier_du_cabinet`) n'est dans aucune sauvegarde (PLAN_DE_REPRISE.md §3) |
| **Ce que le cabinet publie au client : situations et prévision de trésorerie** *(C4a en production depuis le 07/11/2026 — migration `situations_publiees` ; C8-Q2 depuis le 18/11/2026 — migration `previsions_publiees`)* | Montrer au client une situation intermédiaire arrêtée par le cabinet, et sa prévision de trésorerie à 90 jours, telles qu'elles ont été publiées | Exécution du contrat de mission | Le client ; membres du cabinet (auteurs) | `situations_publiees` et `previsions_publiees` : le geste (publication, retrait), le contenu figé (des chiffres, en JSON), la version remplacée, l'auteur, l'instant. Lues par le cabinet ; la publication en cours, par le client « Comptes » (la situation) ou « Banque » (la prévision) ; écrites par leurs fonctions |
| **L'alerte du chiffre d'affaires** *(en production depuis le 16/11/2026 — migration `hausse_du_chiffre_d_affaires` ; l'auteur de chaque seuil depuis le 17/11/2026)* | Signaler au cabinet une hausse ou une baisse du chiffre d'affaires d'un trimestre au-delà du seuil qu'il a réglé pour le dossier | Intérêt légitime du cabinet (le suivi de sa mission) | Membres du cabinet (auteurs) | `seuils_du_chiffre_d_affaires` (deux seuils en entiers, qui les a réglés et quand), `hausses_vues_avec_le_client` (le trimestre marqué « vu avec le client », qui et quand). Cabinet du dossier seul |
| **La copie des fichiers sur un support du cabinet** *(INAL6, en production depuis le 12/11/2026 — migration `copies_des_fichiers`)* | Garder, hors de l'hébergeur, une copie de tous les fichiers des dossiers d'un cabinet, et la preuve qu'elle a été faite et relue | Intérêt légitime du cabinet (la disponibilité des pièces : art. 32 § 1 c) ; son obligation de conservation (§5) | Tous ceux que portent les fichiers copiés — des patients si un bordereau a été déposé (§8.7) | La table `copies_des_fichiers` ne porte que des comptes (dossiers, fichiers, vérifiés, écarts, manquants, octets), l'empreinte du manifeste, l'auteur et les instants ; lue par le cabinet (`admin_du_cabinet`), attestée par `attester_copie_des_fichiers`. Le ZIP s'écrit dans le navigateur, sur le support que le cabinet choisit, et ne passe par aucun sous-traitant : ce qu'il devient (chiffrement, lieu, durée) relève du cabinet, hors de l'application |
| **Les modules ouverts d'un cabinet** *(OPT1 en production depuis le 19/11/2026 — migration `options_des_cabinets`)* | Ouvrir ou fermer à un cabinet les huit modules au-delà de la précomptabilité | Exécution du contrat avec le cabinet | Le super-administrateur (auteur) | `options_des_cabinets` : le module, ouvert ou non, qui l'a changé et quand. Lue par le cabinet, écrite par le super-administrateur seul ; aucune donnée d'un dossier |
| **L'export vers un logiciel comptable** *(EXP-Q4 et EXP58-Q2 en production depuis le 25/11/2026, le journal des exports depuis le 07/12/2026 — migrations `reglages_d_export`, `codes_des_clients`, `exports_vers_un_logiciel`)* | Remettre le FEC d'un dossier à la forme qu'attend le logiciel de l'expert-comptable, désigner chaque client d'une facture par un code opaque plutôt que par son nom, et noter chaque fichier parti pour avertir d'un second export ou d'une écriture changée depuis | Exécution du contrat de mission | Le client ; ses clients (le code d'une fiche, posé par la base) | `reglages_d_export` (logiciel, longueur des comptes, forme des tiers, codes des journaux, qui les a réglés et quand), lus par le cabinet du dossier seul ; `contacts.code_client` (C et cinq chiffres posés par la base, sans rapport avec le nom) : le FEC le porte en IdClient ; sans fiche, la règle d'avant (le SIREN d'une entreprise, sinon le numéro de la facture) ; `exports_vers_un_logiciel` (chaque fichier parti : le logiciel, la période, ses nombres, deux empreintes SHA-256 — du fichier et des lignes du FEC de la période —, le compte qui a exporté et quand ; aucun texte), lu par le cabinet du dossier seul, jamais par un client, gardé avec le dossier |
| **Le mode de règlement et la date de valeur d'un mouvement** *(en production depuis les 17 et 18/11/2026 — migrations `date_de_valeur_des_mouvements`, `mode_de_reglement_des_mouvements`)* | Porter au FEC le mode de règlement d'un mouvement, et garder la date de valeur que donne le relevé | Obligation légale du client (le FEC : LPF, art. A47 A-1) | Le client | Deux colonnes de `lignes_bancaires` : `mode_reglement` (une valeur d'une liste fermée de sept) et `date_valeur` ; aucune donnée personnelle de plus que le mouvement lui-même |
| **La double authentification, premier temps** *(06/11/2026, sans migration ; le second temps, qui l'exige en base, est PRÉPARÉ, pas appliqué — `supabase/preparees/20261107160000_deux_facteurs_exiges.sql`)* | Protéger un compte par un code à usage unique en plus de son mot de passe | Sécurité du traitement (art. 32 § 1 b) | Membres du cabinet, clients | Le facteur TOTP d'un compte (son secret, le nom que le titulaire lui donne) vit dans le service d'authentification de Supabase (`auth.mfa_factors`), hors du schéma de l'application ; l'application ne le lit que par `supabase.auth.mfa` (`src/lib/doubleAuthentificationAppels.ts`) |
| **Le plafond des lectures reçues par e-mail** *(RECEP-Q1 (A), 27/11/2026, sans migration ; `receive-email` redéployée le 28/11/2026)* | Borner la dépense qu'un expéditeur peut imposer en écrivant à l'adresse de collecte : au-delà de cent pièces jointes lues pour un dossier dans le jour de Paris, une pièce jointe se dépose sans lecture | Intérêt légitime du cabinet (la maîtrise d'une dépense) | Aucune donnée nouvelle | Rien n'est gardé de plus : le compte se lit dans les pièces, les documents et les pièces jointes écartées du jour ; le journal dit combien de pièces jointes sont parties sans lecture, jamais le compte lu ni un expéditeur (`supabase/functions/receive-email/index.ts`, `PLAFOND_DES_LECTURES_PAR_JOUR`) |

**Aucune décision automatisée au sens de l'article 22.** C'est une propriété du produit, pas un
hasard : l'application signale et propose, elle ne tranche jamais — une pièce importée arrive
toujours « à valider », et la catégorie reste un arbitrage humain.

---

## 3. Sous-traitants et transferts

| Sous-traitant | Rôle | Région vérifiée | Transfert hors UE |
|---|---|---|---|
| **Supabase** | Base, stockage des fichiers, authentification | `eu-west-1` (Irlande) | Non |
| **AWS Textract** | OCR des pièces déposées | `eu-central-1` (Francfort), repli du code **gardé par un test**, secret **mesuré** le 21/09/2026 (§8.1) | Non |
| **AWS Bedrock** | Assistant comptable (Claude), citation des champs d'une pièce lue, et proposition de sa catégorie (`proposer-categorie`, sur clic, depuis le 26/09/2026). Devant un dossier dont les factures sont la source de ses ventes (étape VF9c, écrite le 27/10/2026, en ligne à son déploiement), l'assistant transmet au modèle les numéros, les dates et les montants de ses factures, avoirs et encaissements, jamais le client d'une facture (`tiers_nom`) : le libellé d'une écriture de vente facturée, qui le cite, se recompose du numéro — celui d'une source des ventes illisible aussi. Et, pour tout dossier (étape VF9C-Q1, écrite le 28/10/2026, en ligne au même déploiement), une pièce de vente part sans son tiers, sans le nom de son fichier et sans le libellé de ses écritures — elle se nomme par sa date et son montant —, l'exemplaire d'une facture source compris. Et, pour tout dossier (étape VF9CQ1, écrite le 28/10/2026, en ligne au même déploiement), une écriture d'un crédit du relevé — affecté, ventilé, un apport, un compte de bilan, un emprunt, une cotisation, la TVA, classé par ses encaissements — part sous la date et le montant du mouvement, jamais sous le libellé que la banque lui a donné, qui nomme souvent qui a payé (un patient qui règle par virement) ; et une écriture rattachée à rien, restée d'une pièce supprimée, part sans libellé. Et, pour tout dossier (étape VF9CQ1B, écrite le 28/10/2026, en ligne au même déploiement), une écriture d'un débit qui rend ou défait l'argent d'un client — écrit en tout ou en partie sur un compte de produit ou de client, ou classé par les contre-passations d'un encaissement : un trop-perçu remboursé, un impayé, une somme rendue — part de même sous la date et le montant du mouvement, jamais sous le libellé qui nomme ce client. Partent encore : le libellé d'un autre débit du relevé (un fournisseur, un organisme, un virement personnel, un emprunt — et, rarement, la ligne de banque restée sur un débit d'une pièce de vente supprimée, en trésorerie, que rien ne relie plus à un client), et le tiers et le fichier d'une pièce d'achat, d'une note de frais ou d'une pièce « autre » (un fournisseur, le dirigeant, un organisme). Une écriture libre de l'expert-comptable (EL6, 24/11/2026) part sous son numéro, sa date, ses comptes et ses montants, jamais son libellé, son motif ni le libellé d'un compte ; les paiements et le facturé de l'assurance maladie ne partent pas (l'assistant ne lit aucune de leurs tables). **Risque résiduel accepté (SECU7-Q1 (A), décision du cabinet du 03/12/2026)** : hors d'un dossier de santé, la recherche par tiers de `lister_pieces` porte aussi sur les pièces de vente, qu'elle rend sans leur tiers ; en enchaînant des recherches par sous-chaîne, le modèle pourrait reconstituer le nom du client d'une pièce de vente qu'on ne lui rend jamais. Seul un compte du cabinet du dossier interroge l'assistant, il lit déjà ce nom à l'écran, aucune voie ne le fait sortir ailleurs que dans la réponse qui lui est faite, et la reconstruction supposerait que le modèle la mène de lui-même, contre sa consigne ; dans un dossier de santé, l'oracle est fermé (SECU5-Q1 (B) : la recherche n'y porte que sur les achats et les notes de frais). Un praticien de santé sans code NAF saisi et sans import est tenu pour « hors santé » (la règle de PATIENT-Q3) | Le **profil d'inférence européen** de Bedrock (identifiant de modèle préfixé « `eu.` ») : la requête entre par `eu-west-1` (Irlande) pour l'assistant, écrit dans son code, et par `eu-central-1` (Francfort) pour la citation et la catégorie, même secret que Textract ; Bedrock la traite ensuite dans l'une des régions de l'Union européenne du profil, pas forcément celle d'entrée. D'après la documentation publique d'AWS (Bedrock, « Geographic cross-Region inference » ; billet « Unlocking AI flexibility in Europe »), une requête partie d'une région de l'Union sur le profil « `eu.` » n'est routée que vers des régions de l'Union (ni Londres ni Zurich) ; les invites et les réponses ne sont stockées, pour la détection des abus, que dans la région qui les traite. Le point d'entrée ET le profil « `eu.` » de chaque appel sont **gardés par un test** (`edgeFunctionsRegions.test.ts`, qui refuse `global.`, `us.` et tout autre profil, et l'identifiant sans profil) ; le modèle au choix de l'appelant du harnais `evaluer-extraction`, fermé depuis le 25/09/2026, y est une exception comptée | Non |
| **Super PDP** | Plateforme de dématérialisation agréée DGFiP | France | Non |
| **La plateforme agréée du client** *(choisie par le client, depuis le 07/10/2026)* | Celle par laquelle le client reçoit et émet ses factures ; le cabinet y lit ses factures par l'API de flux que publient les plateformes (dite « API AFNOR »), et y déposera celles que le dossier émet (écrit le 08/10/2026, mis en ligne avec les écrans) ; depuis l'espace client, étape P3 (10/10/2026), le client qui porte « Ventes » y dépose aussi les factures du dossier et en relève les statuts | Celle de la plateforme : immatriculée par l'administration fiscale, elle n'est **ni choisie ni mesurée** par le cabinet | À vérifier plateforme par plateforme |
| **Enable Banking** *(bac à sable seulement, depuis le 30/09/2026)* | Connexion bancaire (DSP2) : l'accord du titulaire, la lecture de ses comptes et de leurs mouvements | EEE — Google Cloud EMEA (Irlande) et AWS EMEA (Luxembourg), **déclarés** par sa notice aux utilisateurs de l'API, lue le 30/09/2026, pas mesurés | Non, selon cette notice |
| **Resend** | Envoi et réception d'e-mails ; depuis le 09/10/2026, aussi ceux du service d'authentification de Supabase (SMTP réglé au tableau de bord : le lien « Mot de passe oublié » y transite, et se lit dans le journal des envois de Resend — sans effet une fois servi ou expiré) ; depuis l'espace client, étape P3 (10/10/2026), aussi les factures que le client « Ventes » adresse à ses clients | `eu-west-1` (Irlande), confirmé par le cabinet le 22/09/2026 | Non, **sous réserve du DPA — voir §8.2** |
| **GitHub Pages** | Hébergement du front (fichiers statiques) | — | Aucune donnée de dossier n'y transite |
| **API SIRENE** | Code NAF depuis un SIRET | France (service public) | Non |

Deux précisions qui comptent :

- **GitHub Pages ne reçoit aucune donnée de dossier.** L'application est une SPA qui parle
  directement à Supabase depuis le navigateur ; GitHub ne sert que des fichiers statiques. Il voit
  en revanche les adresses IP des visiteurs, comme tout hébergeur.
- **Enable Banking n'est pas un sous-traitant ordinaire.** Enable Banking Oy (Espoo, Finlande) est un
  prestataire de services d'information sur les comptes enregistré auprès de l'autorité finlandaise
  (FIN-FSA), et le titulaire du compte accepte SES conditions avant de s'authentifier à sa banque : pour
  l'accès au compte, il agit sous le consentement du titulaire, pas seulement pour le compte du
  cabinet. Sa notice déclare garder les données de compte 60 secondes au plus (le temps de les
  convertir), les identifiants d'accès 15 minutes, la session le temps de l'accord (180 jours au
  plus), et ne stocker ni numéro de compte ni nom de titulaire. C'est l'application qui garde les
  mouvements. Et la règle du projet tient : à l'ouverture de l'onglet Banque, l'état de la connexion se
  lit dans la base, sans appel au prestataire ; tout le reste — la liste des banques, la demande
  d'accord, la récupération, le retrait — part d'un clic. Voir §8.8 pour ce qui reste avant la
  production.
- **La plateforme agréée du client n'est pas un sous-traitant du cabinet.** C'est le client qui la
  choisit et la contracte — depuis le 1er septembre 2026, toute entreprise reçoit ses factures par la
  sienne —, et le cabinet n'y entre que par l'identité que le client lui ouvre. Son secret vit dans
  `connexions_plateformes`, une table sans aucune policy que seule l'Edge Function `plateforme-agreee`
  atteint, à la clé de service : il ne revient jamais au navigateur, pas même masqué. La fonction ne
  l'envoie qu'en https, et ses journaux ne portent que des statuts et des comptes — jamais le secret ni
  le contenu d'une facture.
  La règle du projet tient ici aussi : ouvrir la fenêtre « Plateforme du client » ne lit que la base ;
  tester la connexion, chercher les factures et les importer partent chacun d'un clic. Ce qui arrive
  se conserve comme toute pièce (§5), et retirer la connexion ne retire rien de ce qui a été importé.
  **Ce qui reste à vérifier, plateforme par plateforme** : la région où elle héberge les factures. Une
  plateforme est immatriculée par l'administration fiscale française, ce qui n'est pas une garantie
  d'hébergement dans l'UE.
- **L'API SIRENE ne reçoit qu'un SIRET**, et seulement sur clic explicite. Aucun appel réseau
  externe n'est silencieux dans cette application — c'est une règle du projet, pas une constatation.
- **Les polices ne partent plus chez Google** (25/09/2026). Jusque-là, `index.html` et la charte
  d'un cabinet les demandaient à Google Fonts à chaque ouverture : l'adresse IP de chaque
  utilisateur, clients compris, partait chez un destinataire absent de ce tableau, et la phrase
  ci-dessus était fausse sur ce point. Elles sont désormais servies par l'application elle-même
  (paquets @fontsource, licence OFL), et `src/lib/polices.test.ts` refuse toute adresse de Google
  Fonts dans ce que le navigateur reçoit.

---

## 4. Ce que la base contient réellement

> **Précision décisive, ajoutée le 19/09/2026 : la base ne contient aujourd'hui que des données
> FICTIVES.** Aucun patient réel, aucun praticien réel. Un seul dossier est vivant (`test`), les
> trois autres sont d'anciens bacs à sable.
>
> Ce que les chiffres ci-dessous décrivent est donc la **forme** de ce que l'application stocke —
> quel type de contenu entre en base, par quel chemin, et où il se loge — pas une exposition
> constatée. La conclusion du §4 (« les données de patients sont dans les FICHIERS, pas dans les
> tables ») reste valable comme propriété de l'ARCHITECTURE, et c'est bien ainsi qu'elle gouverne
> les §5 à §8.
>
> **Ce registre devra être remesuré au premier dossier réel**, et c'est à ce moment-là seulement
> qu'il décrira un traitement de données personnelles au sens du RGPD. D'ici là il documente une
> conception, ce qui est le bon moment pour le faire : la protection des données par conception
> (art. 25) se décide avant les données, pas après.

Mesuré le 19/09/2026, en comptant sans jamais extraire :

- **2 comptes** utilisateurs, **4 dossiers**, **1 cabinet**.
- **148 fichiers** dans le stockage, **23 Mo** — répartis en trois seaux : `pieces` (privé),
  `packs` (privé), `cabinet-logos` (public, logos seulement). Depuis l'étape A5c1 (migration `logo_des_factures`), un
  quatrième, `ventes` (privé : le logo des factures d'un dossier, §7) — vide le jour de son application ; la migration
  `originaux_des_imports` (en production depuis le 11/11/2026) y range aussi l'original d'une facture reprise (§7).
- **41 textes OCR** conservés, sur 108 fichiers déposés : les 67 documents antérieurs au 18/09/2026
  n'en ont pas.
- Dans ces 41 textes : **0 numéro de sécurité sociale apparent**, **0 date de naissance**,
  **1 bordereau de télétransmission**, 4 textes employant un vocabulaire de patient.
- **0 commentaire** de pièce, **0 e-mail journalisé**, **2 messages** d'assistant.

**Ce que ces chiffres disent, et c'est la conclusion utile : les données de patients sont dans les
FICHIERS, pas dans la base.** Un bordereau déposé — par erreur, il n'a pas à l'être (§8.7) — porte
des noms et des numéros ; sa ligne en base
ne porte qu'un chemin, un montant et une date. Le seul endroit où le contenu d'un document entre en
base est `piece_textes_ocr`, et il n'y en a aujourd'hui qu'un seul de cette famille.

Conséquence pratique : l'effort de protection porte d'abord sur le **stockage** (policies
`storage.objects`, URLs signées, exports), pas sur les tables.

---

## 4 bis. L'inventaire des tables et des seaux *(dressé le 28/11/2026 depuis l'export, 261 migrations ; les trois appliquées le même jour, 262 à 264, ne créent aucune table ; les huit tables de B2, B4 et B7, en production le 03/12/2026 (286 à 288), rangées le même jour ; les deux d'INAL5 (291), le 04/12/2026)*

Chaque table que l'export crée (`supabase/schema/`, migrations et socle, moins celles qu'il supprime) est nommée ici, une
fois au moins : `src/lib/registreDesTraitements.test.ts` fait échouer la suite quand une table de l'export n'y paraît pas.
Ce tableau dit la FORME (§4) ; le détail d'un traitement est au §2. Toutes vivent chez Supabase (`eu-west-1`), toutes
sous RLS. « Cabinet » veut dire le cabinet qui suit le dossier (`admin_du_dossier`, ou `admin_du_cabinet` pour une table
d'un cabinet) ; « client » un accès client du dossier, sous le droit nommé. **Durée** : sauf mention, celle du dossier —
rien ne se purge seul (§5) —, et ce qui appuie un exercice se garde dix ans (LPF, art. L102 B). Les tables des migrations
préparées et non appliquées (`supabase/preparees/`) n'y sont pas : elles entreront ici avec leur migration.

| Tables | Données personnelles, et de qui | Qui lit | Hors de Supabase |
|---|---|---|---|
| **Cabinets et comptes** : `cabinets`, `cabinet_admins`, `super_admins`, `dossier_assignations`, `memberships`, `options_des_cabinets` | Membres du cabinet et clients : l'adresse électronique (`cabinet_admins.email`, `memberships.email`), le rôle, les droits d'un accès ; le nom et la charte du cabinet | Le cabinet ; un client, sa propre adhésion et le nom de son cabinet ; `super_admins`, aucune policy | Resend, pour l'e-mail d'un lien « Mot de passe oublié » |
| **La trace des accès** : `trace_des_droits`, `adresses_des_acces_retires`, `auteurs_des_ouvertures` | Clients titulaires d'un accès : les identifiants de leur compte, l'adresse d'un accès retiré ; membres du cabinet, auteurs | Le cabinet seul | Non |
| **Le dossier et ses réglages** : `dossiers`, `informations_dossier`, `sous_dossiers`, `plan_comptable_dossier`, `plan_comptable_cabinet`, `roles_comptables`, `categories`, `natures_immobilisation`, `tiers_categories`, `tiers_categories_cabinet`, `reglages_d_export`, `exports_vers_un_logiciel`, `professions_a_seuils_propres` et `natures_de_recette_pour_la_franchise` (préparée 39, en production depuis la levée de son drapeau, TVA4-Q1 (A) : la case « profession à seuils propres » d'un dossier et la nature d'une catégorie pour la franchise en base, le compte du cabinet qui les a posées et l'instant, aucune branche client) | Le client — une personne physique en nom propre : identité légale, SIRET, adresse, code NAF, adresse de collecte ; un associé, si un libellé du plan le nomme ; le nom normalisé d'un fournisseur (`tiers_categories`) ; le compte du cabinet qui a exporté un fichier vers le logiciel de l'expert-comptable (`exports_vers_un_logiciel`) | Le cabinet ; le client lit son dossier, ses sous-dossiers, les catégories et les règles de fournisseurs, jamais le journal des exports ni la case et les natures de la franchise ; `roles_comptables` ne porte que le catalogue | API SIRENE (le SIRET seul, sur un clic) |
| **Les pièces et les documents** : `pieces`, `piece_textes_ocr`, `documents_divers`, `piece_commentaires`, `notes_internes`, `pieces_jointes_ecartees`, `packs`, `pieces_hors_de_france`, `pieces_hors_de_france_taux`, `taux_change_bce` | Tout ce que porte un justificatif : le client, ses fournisseurs, et des **patients** si un bordereau entrait (§8.7) — dans les FICHIERS et dans le texte OCR ; le tiers lu, les montants, le chemin et l'empreinte du fichier ; d'un document déposé depuis B6a (296), le compte qui l'a déposé (`documents_divers.deposant`, l'identifiant de la session, nul pour un dépôt par le serveur et pour tout document d'avant) ; les commentaires du client et du cabinet ; les notes du cabinet ; d'une pièce jointe écartée, le jour, la raison et le poids, jamais le nom ni l'expéditeur | Le cabinet ; le client, ses pièces, documents, commentaires et pièces jointes écartées ; `notes_internes`, le cabinet seul ; `taux_change_bce` ne porte que des taux | AWS Textract (`eu-central-1`) pour la lecture d'un fichier ; AWS Bedrock pour la citation des champs et la proposition de catégorie (le texte lu) ; Resend pour une pièce reçue par e-mail |
| **La banque et la caisse** : `lignes_bancaires`, `comptes_bancaires`, `controles_releves_bancaires`, `connexions_bancaires`, `regles_affectation_bancaire`, `regles_bancaires_ignorees`, `ventilations_bancaires`, `reglements_groupes`, `justificatifs_proposes`, `precisions_mouvements`, `previsionnels_bancaires`, `previsions_publiees`, `emprunts`, `operations_caisse`, `retraits_d_imports_de_releve` (la trace d'un import de relevé retiré : le nom du fichier, la période, le compte, le nombre et la somme des mouvements, qui et quand ; en production depuis le 29/12/2026, la n° 128) | Le client titulaire ; les tiers que nomment les libellés du relevé — chez un praticien, le patient qui paie par virement (§8.8) ; un prêteur ; les textes du client et du cabinet sur un mouvement | Le cabinet ; le client « Banque » (relevé, comptes, contrôles, prévision publiée), le client « Caisse » (la caisse) ; `connexions_bancaires`, aucune policy | Enable Banking (bac à sable) pour la connexion ; AWS Bedrock : l'assistant reçoit les débits sous leur libellé, les crédits sous leur date et leur montant seulement (§3) |
| **L'assurance maladie** : `imports_assurance_maladie`, `paiements_assurance_maladie`, `paiements_assurance_maladie_mouvements`, `remplacements_assurance_maladie`, `imports_factures_assurance_maladie`, `factures_assurance_maladie`, `lots_teletransmission_importes`, `cles_des_lots_teletransmission` | Le praticien ; des agrégats et des empreintes HMAC, données pseudonymisées concernant la santé (§8.7) ; aucune colonne de texte | Le cabinet et le client « Banque » ; l'empreinte d'un lot et la clé, aucune policy | Non : ni le fichier, ni ces tables ne partent à l'assistant |
| **La comptabilité** : `ecritures_brouillon`, `ecritures_libres`, `a_nouveaux`, `soldes_reportes`, `lettrages_manuels`, `exercices_valides`, `exercices_clotures`, `immobilisations`, `sorties_d_immobilisations` (rangée dans l'export avec son application en production, conception 63 : la sortie d'un bien du registre, sa nature, son jour, son prix et ses quotes-parts, aucun texte libre, aucune branche client), `vehicules`, `vehicules_au_reel` (préparée 28, en production avec la 35 depuis la levée de son drapeau), `comptes_courants_associes`, `mouvements_cca`, `declarations_tva`, `references_annuelles`, `references_postes_annuels`, `supplements` | Le client ; les tiers que nomment les libellés d'écriture et de balance ; le nom d'un associé (`comptes_courants_associes`) ; le modèle d'un véhicule ; le libellé d'une location (`vehicules_au_reel.libelle`, 80 caractères, une phrase sous le champ demande ni nom de personne ni immatriculation) | Le cabinet seul (le client lit l'état de ses exercices par une fonction, sans les écritures) | AWS Bedrock : l'assistant lit ces tables sous les règles du §3 (jamais le client d'une vente, le libellé d'un crédit, le libellé ni le motif d'une écriture libre) ; le FEC et la piste d'audit sortent par un clic du cabinet |
| **Cotisations et déclarations** : `cotisations_declarees`, `parametres_des_cotisations`, `debuts_d_activite`, `volet_social_pamc`, `deductions_du_medecin` (en production depuis le 07/12/2026, conception 67 : les conditions des déductions du médecin, ni nom ni donnée de patient, aucune branche client), `categories_couvertes_par_les_2_pourcent` (en production depuis le 08/12/2026, conception 67, MEDS3 : la marque « couvert par les 2 % » d'une catégorie du dossier, le compte du cabinet qui l'a posée et l'instant, aucune branche client), `saisies_2035`, `saisies_2035e`, `seuils_du_chiffre_d_affaires`, `hausses_vues_avec_le_client`, `situations_publiees` | Le praticien lui-même : ses revenus, ses cotisations, sa date de début d'activité, l'ACRE, le cumul emploi-retraite, une exonération ; le texte d'une annexe ; aucun patient | Le cabinet ; la situation publiée en cours, au client « Comptes » | AWS Bedrock : l'assistant lit les cotisations |
| **La révision** : `revision_justifications`, `revision_preuves`, `revision_conclusions`, `revision_notes`, `revision_revues`, `revision_seuils`, `revision_explications`, `dossier_permanent` | Membres du cabinet (auteurs) ; le client et ses cocontractants, seulement si un texte du cabinet les nomme | Le cabinet seul | Non |
| **Les ventes du client** : `factures_emises`, `facture_lignes`, `facture_numerotation`, `modeles_numerotation`, `continuite_des_series`, `contacts`, `contacts_numerotation`, `articles`, `parametres_facturation`, `adresses_reception`, `devis`, `devis_factures`, `devis_numerotation`, `encaissements_factures`, `encaissements_factures_taux`, `designations_des_pieces`, `imports_factures`, `factures_importees`, `pieces_des_factures_reprises`, `originaux_liberes`, `emails_envoyes` | Les clients du client — des particuliers, donc des **patients** chez un praticien qui leur facture : nom, adresse, e-mail, montants ; le RIB du client ; le destinataire et l'objet d'un e-mail envoyé | Le cabinet ; le client « Ventes » ; les trois compteurs, `originaux_liberes`, aucune policy | Resend (une facture, un devis, une relance envoyés) ; AWS Bedrock : l'assistant reçoit les numéros, dates et montants, jamais le client d'une facture (§3) |
| **La facture électronique et l'e-reporting** : `transmissions_factures`, `transmissions_encaissements`, `statuts_factures_recus`, `facture_superpdp_events`, `superpdp_credentials`, `connexions_plateformes`, `regimes_ereporting`, `pieces_ecartees_ereporting`, `declarations_ereporting`, `declarations_ereporting_sources` | Le client et ses tiers (ce que porte une facture transmise et son cycle de vie) ; un fournisseur établi hors de France ; le secret OAuth d'une plateforme | Le cabinet ; le client « Ventes » (transmissions, statuts) ; `superpdp_credentials` et `connexions_plateformes`, aucune policy | Super PDP ; la plateforme agréée du client |
| **Les documents et les demandes du cabinet** : `documents_cabinet`, `lectures_documents`, `demandes_cabinet`, `demandes_reponses`, `relances_demandes` | Le client et ses accès (la première ouverture d'un document, une réponse et son dépôt) ; les tiers que nomme un document ou une réponse ; membres du cabinet (auteurs) — le fichier sous son empreinte, jamais sous son nom | Le cabinet ; l'accès « Documents » (les documents publiés, ses propres ouvertures) ; tout accès du dossier (demandes, réponses, relances) | Non (la relance par e-mail, B3b, n'est pas appliquée) |
| **Les achats et les notes de frais du client** : `paiements_declares`, `pieces_vues`, `notes_de_frais` | Le client et ses accès ; un salarié sans accès (son nom, ses frais, leurs motifs, ses distances) ; les fournisseurs des pièces citées | Le cabinet ; l'accès « Achats » (les paiements déclarés, ses vues, les notes hors brouillons et notes retirées ; depuis le 08/12/2026, sur un accès « Dossier », de chaque facture d'achat un oui ou un non : le rapprochement du cabinet l'a-t-il réglée, par la fonction `achats_regles_par_le_releve`, jamais un montant, une date, un libellé ni un compte de la banque) ; l'accès « Notes de frais » (les siennes) | Non |
| **Les honoraires du cabinet** : `lettres_de_mission`, `modeles_lettre_de_mission`, `honoraires_factures`, `honoraires_deposes` | Les clients du cabinet : le signataire, les identités figées, les honoraires | Le cabinet, dans son propre dossier ; l'accès « Documents » du client, les lettres qui lui ont été proposées, par `lettres_de_mission_du_client` seule (leur contenu figé, honoraires, signataire et identités compris, et leur histoire ; ni les auteurs ni le papier signé), en production depuis le 03/12/2026 ; qui suit le dossier du client, les missions sans honoraires (`missions_du_client`) | Non |
| **Le départ d'un client** *(INAL5, en production depuis le 04/12/2026, 291)* : `paquets_d_archive_telecharges`, `conservations_des_dossiers` | Membres du cabinet (l'auteur d'un téléchargement, d'une pose, d'une levée) ; rien d'un client : l'année et l'empreinte d'un exercice, celle du manifeste, des comptes de fichiers, le terme d'une conservation | Le cabinet seul (`admin_du_dossier`), écrites par trois fonctions ; le client n'en lit rien | Non |
| **L'assistant et les copies** : `agent_conversations`, `copies_des_fichiers` | Questions et réponses en texte libre (toute personne qu'une question nomme) ; des comptes de fichiers | Le cabinet | AWS Bedrock (profil européen « `eu.` », point d'entrée `eu-west-1`, §3) reçoit la question et ce que les outils lisent ; la copie des fichiers s'écrit sur le support du cabinet |

**Les seaux du stockage** (Supabase Storage) : `pieces` (privé : les justificatifs, les documents, la version lisible
d'une facture reçue), `packs` (privé : les packs ZIP et XLSX d'un dossier), `cabinet-logos` (PUBLIC : le logo d'un cabinet
seulement), `ventes` (privé : le logo des factures d'un dossier et l'original d'une facture reprise). Le premier segment du
chemin est le dossier ; aucun seau n'ouvre la mise à jour d'un objet (§7). Le seau `documents-cabinet` (privé : les documents que le cabinet met à
disposition, sous leur empreinte) est en production depuis le 03/12/2026 (B2). **Ce que le schéma de l'application ne porte pas** : les comptes eux-mêmes (`auth.users`) et leurs facteurs de double
authentification (`auth.mfa_factors`), tenus par le service d'authentification de Supabase.

---

## 5. Durées de conservation

### Ce que la loi impose de garder

| Donnée | Durée | Fondement |
|---|---|---|
| Livres, registres, documents et pièces sur lesquels s'exerce le contrôle de l'administration — pour un titulaire de BNC : le livre-journal, le registre des immobilisations et leurs pièces justificatives (CGI, art. 99), les factures émises et reçues, les déclarations et leurs pièces | **10 ans** à compter de la date de la dernière opération mentionnée sur les livres ou registres, ou de la date à laquelle le document ou la pièce a été établi | LPF, art. L102 B, I, al. 1, **version à venir du 01/01/2027** (loi n° 2026-534 du 25 juin 2026, art. 36), qui s'applique aux documents dont le délai de conservation expire après le 01/01/2027 (même loi, art. 36, I et II) |
| Les mêmes, jusqu'au 31/12/2026 | **6 ans**, même point de départ | LPF, art. L102 B, I, al. 1, version en vigueur depuis le 01/01/2023 (loi n° 2022-1726, art. 62) ; BOI-BNC-DECLA-10-20, § 180 |
| La forme | celle sous laquelle le document a été établi ou reçu, s'il l'a été sur support informatique, pendant toute la durée | LPF, art. L102 B, I, al. 2 (les deux versions) |
| Les livres et pièces d'un **commerçant** (un dossier BIC ou une société commerciale, pas un titulaire de BNC) | **10 ans** | C. com., art. L123-22, qui ne vise que les personnes ayant la qualité de commerçant (art. L123-12) |

Relu sur Légifrance le 10/11/2026 : l'article L102 B en vigueur (« six ans à compter de la date de la dernière
opération ») et sa version du 01/01/2027 (« dix ans », même point de départ), dont la note rapporte la règle de
transition. Jusqu'au 09/11/2026 ce paragraphe rangeait les livres d'un BNC sous le code de commerce et donnait six ans au
fiscal : le code de commerce ne vise pas un titulaire de BNC, et le fiscal passe à dix ans. Ce que l'application porte en
relève tout entier : un document dont les six ans courent encore au 01/01/2027 — tout ce qui date d'après le
01/01/2021, la pièce la plus ancienne étant du 31/12/2022 — prend les dix ans.

C'est donc **10 ans** qui commande, comptés pour les livres d'un exercice depuis sa dernière opération (au plus tard son
31 décembre) : rien de ce qui appuie un exercice ne se purge avant le 31 décembre de sa dixième année suivante, et un
contrôle qui proposerait de le faire serait une faute. L'obligation pèse sur le contribuable : l'application la sert,
aucun texte ne certifie un logiciel de comptabilité (HISTORIQUE.md, « L'INALTÉRABILITÉ ET L'ARCHIVAGE À VALEUR PROBANTE :
LA CONCEPTION (LIGNE 44) »). Comment l'application produit les écritures qu'elle garde : DOCUMENTATION_DES_TRAITEMENTS.md
(PCG, art. 1011-2 et 1011-4 : la documentation se garde aussi longtemps que les documents qu'elle décrit).

### Ce qui n'a AUCUNE durée légale propre, et c'est le levier

**Le texte OCR (`piece_textes_ocr`) est une copie dérivée.** Il sert à classer le document, à
retrouver une date et à aider l'arbitrage — aucune obligation comptable ne porte sur lui : c'est le
fichier d'origine qui fait foi devant un contrôle. Le supprimer ne retire rien à la comptabilité.

Or c'est précisément le seul endroit où le contenu d'un bordereau — donc des données de patients —
entre en base sous forme exploitable et interrogeable.

**D'où la mesure de minimisation qui se présente d'elle-même : purger le texte OCR des pièces
validées depuis un certain temps.** Une fois la pièce arbitrée, catégorisée et rapprochée, le texte
a fait son travail. Le combien de temps est une décision du cabinet (§8.3), pas une constante que
l'application devrait choisir seule.

### État aujourd'hui

- Pièce la plus ancienne : **31/12/2022**. Premier dépôt dans l'application : **26/08/2026**.
- **0 pièce** et **0 document** ont dépassé l'obligation de 10 ans. La première purge légalement
  possible n'aura pas lieu avant 2033.
- Il n'existe **aucun mécanisme de purge** dans l'application. Ce n'est pas urgent au sens des
  durées, et ça l'est au sens de la minimisation (le texte OCR, ci-dessus).
- **Dossier « conservé »** (INAL5, en production depuis le 04/12/2026, `conservations_des_dossiers`) : gardé jusqu'au 31/12 de la 10ᵉ année après son dernier exercice
  validé (L102 B), sans ajout ni suppression avant (sauf super-administrateur) ; au terme, rien ne se purge seul (§8).
- **Journal de consommation de l'assistant** (ASSIST-Q1, §2 ; ASSIST1-Q2 (A), décision du cabinet du 28/11/2026) : aucun texte,
  gardé avec le cabinet — il part avec lui —, sans purge ; sa durée se revoit avec celle de l'historique de l'assistant
  (`agent_conversations`), gardé douze mois depuis RGPD5-Q2 (ci-dessous).
- **Décisions du cabinet du 29/11/2026 (RGPD5-Q1 à Q5, PIECE-Q1, PIECE-Q2, SAUVQ1-Q1)** :
  - les agrégats de l'assurance maladie (paiements et facturé) se gardent avec le dossier : ils justifient les recettes ; les
    empreintes HMAC des lots (`lots_teletransmission_importes`) se purgent un an après la validation de TOUTES les années de leur
    import, sur un clic du cabinet — l'import et ses totaux restent, et un lot de leur période ne se réimporte plus (RGPD5-Q1 (A)) ;
  - les conversations de l'assistant se gardent douze mois, puis se retirent ENTIÈRES, sur un clic du cabinet, quand leur dernier
    message a plus de douze mois (RGPD5-Q2 (A)). Les deux purges : la migration `purges_de_minimisation`, en production depuis le
    29/11/2026 (270, collée), offertes au cabinet dans l'onglet Informations du dossier (chacune sous son module, la confirmation
    nommant ce qui part) ; aucune ne part seule ;
  - la trace des droits d'un accès, l'adresse d'un accès retiré et l'auteur de l'ouverture d'un accès se gardent aussi longtemps
    que le dossier : la preuve d'accès couvre les pièces qu'il garde (RGPD5-Q3 (A)) ;
  - le §4 se remesure un mois après l'entrée des données réelles, en comptant sans jamais extraire, comme le 19/09/2026 (RGPD5-Q4 (A)) ;
  - le ZIP de la copie des fichiers, écrit sur un support du cabinet, n'a AUCUNE consigne écrite : chiffrement, lieu, nombre de copies
    et destruction restent au jugement du cabinet (RGPD5-Q5 (B), contre la recommandation : un support chiffré, deux copies au plus,
    la plus ancienne détruite à chaque nouvelle) ; il porte tous les fichiers des dossiers, des patients compris si un bordereau est entré ;
  - l'ancien fichier d'une pièce dont le cabinet remplace le fichier reste au stockage, sans ligne qui le désigne : il part avec le
    dossier, dont la suppression retire le préfixe ; rien ne le retire avant, faute de prouver qu'aucune autre ligne ne le désigne (PIECE-Q2 (A)) ;
  - le texte lu d'une pièce ou d'un document reçu par e-mail s'enregistre dans `piece_textes_ocr`, comme aux trois autres chemins du
    dépôt (PIECE-Q1 (A), `receive-email` déployée le 29/11/2026) : la même copie dérivée, sans durée légale propre (§8.3) ;
  - la date, l'auteur (un identifiant de compte) et le nombre de lignes de chaque sauvegarde téléchargée d'un dossier se gardent
    avec lui (`sauvegardes_telechargees`, SAUVQ1-Q1 (A), en production depuis le 29/11/2026), lus par son cabinet seul : aucun
    contenu ; hors de la sauvegarde d'un dossier, ils partent avec lui.
  - deux journaux que les fonctions de lecture et de réception écrivent seules, sous la clé du service, sans policy ni droit d'API
    (EDGE-Q1 et EDGE-Q2 (A), en production depuis le 03/12/2026) : `lectures_directes_d_extract_piece`, un compteur par compte (un
    identifiant) et par jour de Paris, qui borne à 500 les lectures directes d'un compte (refus 429 `plafond`, 503 sans compteur,
    avant tout appel à Textract) ; `receptions_reservees`, l'empreinte des
    identifiants d'une pièce jointe reçue par e-mail, son dossier et ses instants, pour qu'un rejeu ne dépose rien deux fois. Ni nom,
    ni expéditeur, ni objet, ni contenu ; lus par personne hors de la fonction ; hors de la sauvegarde d'un dossier ; une
    réservation part avec son dossier.
  - deux compteurs du jour que les fonctions d'envoi et de lecture écrivent seules, sous la clé du service, sans policy ni droit
    d'API (MAIL-PLAFOND-Q1 et EXTRACT-PAGES-Q1, en production depuis le 14/12/2026, 321 et 322) : `envois_du_jour`, le nombre
    d'e-mails envoyés par dossier et par jour de Paris, qui borne ceux d'un accès client à trente ; `pages_du_jour`, le nombre de
    pages lues pour la réception par e-mail, par dossier et par jour de Paris (10 000 au plus). Un nombre par dossier et par jour :
    ni adresse, ni objet, ni contenu ; lus par personne hors de la fonction ; hors de la sauvegarde d'un dossier (un dossier
    restauré repart sans compteur) ; ils partent avec leur dossier. Le journal des envois (`emails_envoyes`) note aussi un envoi
    dont l'issue n'est pas connue (`issue_inconnue`, MAIL-ISSUE-Q1), sous le destinataire et l'objet que tout envoi y laisse :
    aucune donnée de plus, et la même durée que le journal.

---

## 6. Droits des personnes

Pour le **client du cabinet**, les droits s'exercent auprès de son cabinet, et l'application les
sert déjà en pratique : il voit ses pièces et ses informations dans son espace, la sauvegarde d'un
dossier constitue une portabilité complète (JSON lisible tel quel, le logo de ses factures compris
depuis l'étape A5c2b), l'export de pack rassemble ses fichiers, et la suppression d'un dossier efface
en cascade tout ce qui s'y rattache, fichiers compris.

Pour le **patient**, non. Et il faut le dire plutôt que de le contourner :

- il ne sait pas que son nom figure dans l'outil comptable de son praticien ;
- il ne peut pas s'adresser au cabinet, qui ne le connaît pas comme personne mais comme une ligne
  d'un bordereau ;
- aucune recherche de l'application ne permet aujourd'hui de retrouver « toutes les pièces où
  figure Monsieur X » — l'application n'indexe pas les patients, et c'est heureux.

**La position qui correspond à la pratique, rappelée par le cabinet le 24/09/2026 : ces données
n'ont pas à entrer du tout.** Le praticien reste seul responsable des données de ses patients, et il
n'a pas le droit de transmettre ses bordereaux à son expert-comptable — c'est le relevé SNIR, qui
totalise les honoraires sans identifier personne, qui justifie les recettes. Le cabinet ne traite
donc aucune donnée de patient au titre de sa mission : un bordereau reçu est une erreur d'envoi, pas
un flux du traitement.

*Cette section disait auparavant que le cabinet traitait ces données « pour le compte » du
praticien.* C'est cette rédaction qui plaçait l'application dans le champ de l'hébergement de
données de santé (§8.7) : elle décrivait l'erreur d'envoi comme si c'était la règle. La
minimisation (§5) reste la réponse pour ce qui arrive malgré la consigne.

Pour les **clients du client** (le fichier des contacts, étape A4a), les droits s'exercent auprès
du client, responsable de leurs données (§1). L'application lui donne, par la base, l'effacement
d'un contact — ses données vidées, la ligne gardée — sans toucher aux factures, qui
gardent leur copie et leurs dix ans (LPF, art. L102 B, version du 01/01/2027 ; §5). L'écran « Clients » (étape A4b1) l'offre
au cabinet comme au client « Ventes » : « Effacer », jamais d'office, après une confirmation qui nomme le
contact et ce qui part, dit que les factures gardent leur copie et que le geste ne se défait pas. Il lui offre
aussi l'export d'une fiche (étape A4b3c) : « Exporter la fiche », sur chaque client affiché — en cours ou retiré,
jamais un effacé —, télécharge la fiche COMPLÈTE de ce contact (nom, type, adresse, SIREN et SIRET, adresse de
facturation électronique, code service, e-mail, délai de paiement, observations) dans un fichier CSV, pour répondre à
la personne qui lui demande ce qu'il garde sur elle (accès, art. 15 ; portabilité, art. 20 : un format courant, que
l'import d'un fichier de clients relit tel quel). Le fichier se compose dans le navigateur depuis la ligne déjà lue :
il ne part nulle part, ni au stockage, ni dans un journal, ni vers une Edge Function, et rien ne s'écrit. Il ne porte
ni l'état du contact (en cours, retiré), ni ses dates, ni l'identité de qui l'a rangé, ni les factures qui nomment la
personne : elles gardent leur copie et leurs dix ans, et rien ne les relie à un contact avant l'étape A7 — répondre
pour elles reste, d'ici là, un geste du client sur ses factures.

---

## 7. Mesures de sécurité

Ce qui est **prouvé**, pas seulement affirmé :

- **RLS sur l'intégralité du schéma**, avec une convention unique (`admin_du_dossier`) et trois
  tables volontairement fermées à tout accès client (`super_admins`, `superpdp_credentials`,
  `facture_numerotation`). *(Relu le 28/11/2026 : elles sont dix, sans aucune policy, que seules leurs fonctions
  atteignent — les trois, plus `connexions_bancaires`, `connexions_plateformes`, `devis_numerotation`,
  `contacts_numerotation`, `originaux_liberes`, `lots_teletransmission_importes` et `cles_des_lots_teletransmission` ;
  relu le 19/12/2026 : quinze, avec `consommations_de_l_assistant` (29/11/2026), `lectures_directes_d_extract_piece`,
  `receptions_reservees` (03/12/2026), `envois_du_jour` et `pages_du_jour` (14/12/2026), toutes écrites par une Edge Function
  seule, sous la clé du service ;
  la policy restrictive `deux_facteurs` que certaines migrations posent sous condition n'existe pas en production tant
  que le second temps de la double authentification n'est pas appliqué.)*
- **Isolation des fichiers entre cabinets**, corrigée après audit : les policies du stockage
  vérifient le dossier propriétaire et non plus « est admin d'un cabinet quelconque »
  (migration `storage_pieces_packs_isolation_cabinet`) — et **rejouée** depuis le 19/09/2026 par la
  section S de `supabase/essais/rls.sql`, qui est la seule partie de ce registre à porter sur les
  fichiers eux-mêmes plutôt que sur les lignes qui les décrivent. Mesuré : un anonyme et un
  authentifié rattaché à rien voient 0 des 146 fichiers privés ; le client en voit 61, exactement
  les siens, et aucun des 85 autres ; il ne peut pas déposer dans le dossier d'un tiers.
  Un contrôle POSITIF accompagne les autres — le client doit voir ses propres fichiers — sans quoi
  un bucket devenu illisible à tous passerait pour un succès.
- **Inférence IA en Europe** : Bedrock par son profil d'inférence européen « `eu.` », le point d'entrée `eu-west-1` ou `eu-central-1` : choix explicite et commenté dans le code, le profil et le point d'entrée gardés par `edgeFunctionsRegions.test.ts` (§3).
- **Secrets hors du bundle client** : clés Resend et Bedrock en secrets de fonctions,
  identifiants Super PDP dans une table sans aucune policy, atteinte uniquement par la clé de
  service. Même règle pour la connexion bancaire : la clé privée de l'application Enable Banking est
  un secret de fonction, et `connexions_bancaires` n'a AUCUNE policy — l'identifiant de session, qui
  ouvre les mouvements du compte avec cette clé, ne quitte jamais le serveur. Éprouvé par
  impersonation des trois profils (`supabase/essais/connexionBancaire.sql`, 22 contrôles), et la
  fonction ne rend jamais ni session, ni identifiant de compte, ni jeton de retour : un test le vérifie
  sur chacune de ses réponses (`src/lib/banqueConnexion.test.ts`).
- **Les notes internes du cabinet hors de portée du client** (09/10/2026, art. 5 § 1 f et 32 § 1 b) : un texte du cabinet
  seul ne se range plus dans une table que le client lit. `notes_internes` n'a qu'une policy, `to authenticated` sur
  `admin_du_dossier`, sans branche client ; éprouvée par impersonation de six profils (anonyme, compte rattaché à
  rien, client du dossier, chef, membre affecté au dossier, membre d'un autre dossier) dans
  `supabase/essais/notesInternes.sql` — 29 verdicts dont cinq mutations qui mordent, la recopie vérifiée note par note
  par égalité, sans qu'aucun texte soit lu —, et `rls.sql` rejoué entier le même jour. Côté code, un scanner
  (`src/lib/notesInternesEcritures.test.ts`) refuse toute écriture ou lecture des anciennes colonnes, et une restauration
  range les notes d'une sauvegarde d'hier dans la nouvelle table. **Limite nommée** : tant que les anciennes colonnes
  ne sont pas supprimées (EC-Q7), le client lit encore leur copie figée au 09/10/2026.
- **Les droits d'un accès client tenus en base** (09/10/2026, espace client P1 ; art. 25 § 2, protection des données par
  défaut) : deux cases par accès, « Ventes » et « Banque », fausses par défaut ; `memberships` n'a aucune policy de mise à
  jour, pour personne, et seule `changer_droits_acces` les change, réservée au cabinet du dossier de l'accès. Éprouvé par
  impersonation de sept profils dans `supabase/essais/droitsAcces.sql` (43 verdicts, dont neuf mutations qui mordent :
  la table de vérité des quatre fonctions de lecture, le client qui ne lit que ses lignes et ne se donne aucun droit, la
  fonction refusée en 42501 à tout profil qui n'est pas le cabinet du dossier) ; `rls.sql` rejoué entier, avec un profil
  de plus — le client portant les deux droits, qui ne voit toujours que ses dossiers et n'écrit directement ni une
  facture ni un mouvement. **Limite nommée** : ces droits n'ont rien ouvert jusqu'au 10/10/2026 ; depuis, « Banque »
  ouvre la lecture des deux registres de P7 et du contrôle de solde des relevés, et « Ma simulation » (ci-dessous), et
  « Ventes » la lecture des ventes du dossier et leurs gestes par les fonctions du cabinet (P2, ci-dessous). Ce qu'ils
  ouvriront ensuite (P5, la suite de P7) sera une policy élargie, présentée au cabinet avant.
- **La banque d'un dossier sous la case « Banque »** (espace client P7, décision du cabinet du 10/10/2026 : les deux
  migrations appliquées ce jour-là, `banque_du_client` puis, la bascule de l'application en ligne, le resserrement
  `lectures_bancaires_au_droit_banque` ; art. 5 § 1 c, 25 § 2 et 32 § 1 b). Jusque-là, tout accès client LISAIT en
  base les mouvements de son relevé (date, libellé, montant, catégorie, compte), les parts d'un mouvement ventilé et
  les règlements groupés, sans qu'aucun écran les lui montre. Désormais, seul un accès qui porte la case les lit, avec
  le contrôle de solde des relevés importés et les deux registres ci-dessus ; tout accès lit les mois couverts — sans
  montant ni libellé — par `couverture_du_releve`, d'où l'Accueil et « Mes pièces » les tirent (depuis B6c, 06/12/2026, un
  accès qui porte la case « Dossier » seulement) ; « Ma simulation »,
  calculée sur la banque, se tait sans la case (EC-Q1, décidée). Depuis P9a (11/10/2026), ce que la base ouvre ainsi à
  la session du client lui est MONTRÉ, dans « Ma banque » : la limite « sans écran » ne vaut plus. Éprouvé sur une
  réplique (neuf
  familles égales à la production) : `supabase/essais/banqueClient.sql` (86 verdicts, 0 en faute, sept profils, chaque
  refus par sa raison), `rls.sql` (3bis, son contrôle positif, 4bis : 28 lignes, 0 en faute, 19 mutations sur 19), et 47
  mutations des migrations, qui mordent toutes ; puis EN PRODUCTION, après chacune : `banqueClient.sql` rendait après
  la première les trois fautes attendues avant le resserrement, et elles seules, et après la seconde 86 verdicts, 0 en
  faute ; `rls.sql` entier, 0 en faute et 19 mutations sur 19. **Limites nommées** : les relevés DÉPOSÉS en
  fichier — par le client ou par le cabinet — restent lisibles par tout accès du dossier (`documents_divers`, seau
  `pieces` ; depuis B6c, 06/12/2026, par un accès qui porte « Dossier », et par celui qui l'a déposé), comme l'a décidé le
  cabinet le 10/10/2026 : la case porte sur les mouvements que l'application tient, pas
  sur les fichiers ; et une précision est un texte libre qui peut nommer une personne — chez un praticien, un patient :
  la consigne aux clients (§8.7) vaut pour elle comme pour les pièces.
- **Les ventes du client, en base** (espace client, étape P2 : décision du cabinet du 10/10/2026, les deux migrations
  appliquées ce jour-là, `ventes_du_client` puis `ventes_du_client_facturation`, collée par le cabinet ; art. 25 § 2 et
  32 § 1 b). Ce qu'elles ouvrent, et à qui : au seul accès client qui porte le droit « Ventes »
  — faux par défaut, coché par le cabinet —, la LECTURE des ventes de SON dossier, par neuf policies `for select to
  authenticated` ajoutées à côté de celles du cabinet : ses factures et leurs lignes, leurs transmissions et les
  événements de Super PDP, les statuts lus sur sa plateforme, ses encaissements, leurs parts et leurs déclarations, et
  les e-mails qui ont envoyé une facture — jamais la relance de pièces. Aucune écriture directe : ses gestes (créer,
  valider, supprimer un brouillon, encaisser, déclarer, contre-passer, abandonner une transmission) passent par les
  fonctions du cabinet, qui l'acceptent désormais (`gere_les_ventes`) et notent qui a validé (`valide_par`) ; désigner
  le mouvement bancaire d'un encaissement demande AUSSI le droit « Banque ». Éprouvé sur une réplique dont la signature
  égale la production : `supabase/essais/ventesClient.sql` (90 verdicts), `rls.sql` entier avec deux invariants de plus
  — sans le droit, aucune ligne des ventes, même de son dossier ; avec lui, toutes, et aucune écriture directe — et les
  six essais des factures et des encaissements ; vingt-huit mutations des deux migrations, toutes vues ; puis EN
  PRODUCTION, après la seconde : la signature égale à la réplique sur ses neuf familles, `ventesClient.sql` 90 verdicts
  à 0 en faute (sept mutations qui mordent), `rls.sql` entier 35 lignes à 0 en faute et 31 mutations sur 31, les six
  essais sans une faute, rien resté. Au jour de l'application, aucun accès ne porte « Ventes ». **Limites
  nommées** : le client qui porte « Ventes » lit aussi ce que le cabinet écrit sur ces lignes — les notes d'une facture,
  le motif d'un avoir (rangé dans ses notes), le motif d'une contre-passation et la note d'une déclaration : dans un
  domaine ouvert, un texte saisi est PARTAGÉ (conception de l'espace client, §3.6). Aucune facture n'est annotée au
  10/10/2026, et depuis ce jour, avant l'application, le libellé de chacun de ces quatre champs le dit au-dessus du champ
  (« … le client qui porte la case « Ventes » les lit » ; condition du cabinet à son accord). Et
  `valide_par`, sans clé vers les comptes, reste nul sur les factures validées avant la migration. Aucun écran du
  client ne montre encore ses ventes (étape P4) : ce que la case ouvre, sa session l'atteint par la base, et l'onglet
  Accès le dit au cabinet avant qu'il la coche.
- **Les fonctions de la vente acceptent le client** (espace client, étape P3, 10/10/2026 ; art. 25 § 2 et 32 § 1 b) :
  `plateforme-agreee`, `superpdp-emit`, `superpdp-credentials` et `send-email` lisent les droits de l'appelant
  (`droits_sur_le_dossier`, avec son jeton) avant toute lecture d'un secret et tout appel extérieur, et ne font que ce que
  leur table « qui peut quoi » ouvre à la case « Ventes » ; sans elle — client sans la case, client d'un autre dossier,
  compte rattaché à rien —, la réponse d'avant, et rien de lu ; des droits illisibles refusent. Un secret enregistré ne
  part jamais vers une adresse changée sans être ressaisi. Le plafond d'e-mails borne ce qu'un compte client enverrait
  sous le domaine du cabinet. L'onglet Accès dit, avant que la case se coche, chaque geste qu'elle ouvre dans ces
  fonctions. Éprouvé par les contrats HTTP (chaque action, cinq profils) et quarante-cinq mutations. **Limites
  nommées** : le plafond se lit, il ne se réserve pas (des envois parallèles le dépassent d'autant) ; il compte aussi les
  e-mails du cabinet ; le message personnel d'un e-mail n'a pas de longueur bornée.
- **Une restauration éprouvée** contre Postgres, avec son plan de reprise (`PLAN_DE_REPRISE.md`).
- **Les policies RLS rejouées en bloc**, par impersonation réelle de quatre profils — le quatrième, depuis le
  09/10/2026, est le client dont les accès portent les deux droits (`supabase/essais/rls.sql`) : 68 tables, 59 d'entre
  elles portant un `dossier_id`, les trois buckets du stockage, les tentatives d'écriture de ses invariants 4 à 5 bis,
  et les blocs de la banque et des ventes du client. Dernier passage complet le 10/10/2026, après les deux migrations
  des ventes : 35 lignes, 0 en faute. La boucle part de `pg_class` et
  non d'une liste tenue à la main, donc une table ajoutée demain sans policy est attrapée sans que
  personne ait eu à y penser.
  **Et le harnais est lui-même éprouvé** : trente et une mutations délibérées (contrôles rejoués sous le
  super-admin, liste d'exceptions retirée) doivent toutes virer au rouge, et elles le font. Sans
  cela, une impersonation qui échouerait silencieusement rendrait zéro partout et afficherait « 0 en
  faute » sur une base grande ouverte — la panne qui ressemble exactement au succès.
- **Les devis du client, en base** (espace client, étape P5 : PRÉPARÉE le 10/10/2026, en production depuis le
  05/11/2026 ; art. 25 § 2 et 32 § 1 b). Trois tables neuves, sous RLS : le cabinet du dossier et l'accès client qui
  porte « Ventes » LISENT les devis et leurs liens (une policy `for select to authenticated` chacun, celle du client à
  part) ; PERSONNE n'écrit directement — quatre fonctions `SECURITY DEFINER` qui vérifient l'accès d'abord
  (`gere_les_ventes`), énumèrent leurs colonnes et refusent dans un ordre fixé ; le super-administrateur seul insère,
  pour restaurer une sauvegarde ; la série n'a aucune policy. Un devis émis est figé par une garde (seule sa réponse
  s'écrit, une fois) ; un brouillon seul se supprime. Éprouvé sur une réplique dont la signature égale la production
  (113 migrations, plus les deux de P2) : `supabase/essais/devis.sql` (167 verdicts, 0 en faute, chaque refus par sa
  raison, rien resté), `rls.sql` entier (onze tables des ventes au catalogue, contrôle positif, aucune écriture directe ;
  avant la migration, une ligne « en attente »), la restauration (68 tables, 0 écart), cinq courses à deux sessions, et
  42 mutations des migrations, toutes vues. **Limites nommées** : les notes d'un devis sont PARTAGÉES (un texte saisi
  dans un domaine ouvert au client, conception §3.6) — l'écran de l'étape P6 doit le dire au-dessus du champ ; et la
  durée de conservation des devis refusés ou expirés n'est pas tranchée (§8.9) : rien ne les purge.
- **Les pièces jointes écartées, dites au client dans « Mes pièces »** (ligne 22.9, migration
  `pieces_jointes_ecartees_au_client` : préparée le 13/10/2026, présentée au cabinet, appliquée sur son accord,
  S228B-Q1 ; art. 5 § 1 c, 25 § 2 et 32 § 1 b). Ce qu'elle ouvre, et à qui : à TOUT accès client du dossier — avec ou
  sans les cases « Ventes » et « Banque », comme « Mes pièces » —, par une fonction de lecture seule,
  `pieces_jointes_ecartees_du_client` (`SECURITY DEFINER`, l'accès vérifié avant toute lecture), le JOUR de la réception
  à Paris, la RAISON et le POIDS des pièces jointes que la réception par e-mail a écartées ces 90 derniers jours —
  jamais l'identifiant de la ligne, l'empreinte des identifiants Resend, la marque « vue » ni son auteur, un membre du
  cabinet ; la table elle-même lui reste FERMÉE (sa policy de lecture inchangée). Écartée : une policy de lecture, qui
  aurait ouvert les huit colonnes et toutes les lignes depuis la création du dossier (le droit de lire une colonne se
  donne à un rôle, et le cabinet et le client sont le même). Rien ne s'écrit : le client ne marque rien. Éprouvé sur une
  réplique dont la signature égale la production (130 migrations) : `supabase/essais/piecesJointesEcartees.sql`
  (81 verdicts, 0 en faute ; sans la migration, une ligne « EN ATTENTE » qui n'est pas une faute), `rls.sql` entier (0
  en faute, 31 mutations sur 31), et 27 mutations de la migration, toutes vues. En production le 13/10/2026, la
  migration appliquée (`20261013174021`) : le même essai, 81 verdicts, 0 en faute ; `signature.sql`, seules les
  fonctions et leurs droits changés. Le jour est celui de Paris, calculé par la base ; « Mes pièces » le montre depuis
  la bascule de l'application (`ECARTEES_DU_CLIENT_EXPORTEES`).
  Depuis la ligne 22.93 (13/10/2026), « Mes pièces » montre aussi au client l'adresse de collecte de son dossier — le
  `code_email` de SA ligne de `dossiers` (son nom en tirets et six caractères de l'identifiant), que la policy de lecture
  de `dossiers` lui ouvrait déjà ; rien de plus n'est ouvert en base, aucune donnée nouvelle ne sort, et la lecture ne
  part qu'avec la société affichée.
  Depuis la ligne 22.94 (13/10/2026), l'accueil du client lit la MÊME fonction, par le même crochet
  (`lib/piecesJointesEcarteesClientLecture.ts`), pour dire en une ligne combien de pièces jointes écartées l'attendent
  dans « Mes pièces » : rien de plus n'est ouvert ni lu — les mêmes trois champs, la même fenêtre de 90 jours, et l'accueil
  n'en montre que le compte (ni raison, ni jour, ni poids) ; la lecture ne part qu'avec la société affichée.
- **L'état de la facture électronique d'un dossier** (espace client, étape A6a : présentée au cabinet le 14/10/2026,
  appliquée sur son accord ; art. 5 § 1 c, 25 § 2 et 32 § 1 b) : la fonction `etat_facture_electronique`
  (`SECURITY DEFINER`, l'accès vérifié avant toute lecture — le cabinet du dossier, ou l'accès client qui porte
  « Ventes ») rend seulement si la plateforme agréée du client et Super PDP sont reliés, le nom donné à la
  plateforme, leurs dates (création, dernière récupération, dernier relevé des statuts) et l'adresse de réception
  courante — jamais une adresse de service, un identifiant ou un secret OAuth2, une organisation ni une portée, que
  l'essai `supabase/essais/etatFactureElectronique.sql` cherche, plantés, dans le texte rendu.
  Depuis l'étape A6b2 (14/10/2026), l'état est à l'écran : l'encart « Facture électronique » de l'accueil du client qui
  porte « Ventes » et la carte de la Vue d'ensemble du cabinet le lisent par un seul crochet
  (`lib/etatFactureElectroniqueLecture.ts`). Rien de plus n'est ouvert ni lu — la même valeur, lue sans rien deviner
  (une valeur d'une autre forme est dite illisible, jamais montrée) —, la lecture ne part qu'avec la société affichée,
  et l'encart n'appelle aucune plateforme. Il montre l'adresse (identifiant, maille, plateforme, prise d'effet,
  vérification) et le nom de la plateforme, jamais l'auteur de l'adresse ; « ce qui attend », chez le client seul, se
  compte des listes de ventes que l'onglet Factures lit déjà, par UNE lecture partagée avec les tuiles de l'accueil.
- **Le dernier changement du RIB des factures d'un dossier** (espace client, étape A5b3a : la migration
  `dernier_changement_de_rib`, préparée le 16/10/2026 et éprouvée sur une réplique, présentée au cabinet, appliquée sur
  son accord le 17/10/2026 sous la version `20261016220724` (A5B3-Q1) ; art. 5 § 1 c, 25 § 2 et 32 § 1 b ; décision du
  cabinet A5-Q2) : une fonction de lecture seule, `dernier_changement_de_rib` (`SECURITY DEFINER`, l'accès vérifié avant
  toute lecture — le cabinet du dossier, ou l'accès client qui porte « Ventes » ou « Banque »), rend le JOUR à Paris du
  dernier changement du RIB des factures — une version qui pose, change ou retire le RIB, ou la confirmation d'un RIB
  proposé —, son geste, son AUTEUR — le cabinet ou un accès client, « inconnu » quand la base ne l'écrit pas, jamais la
  personne —, son ÉTAT et ce qu'il a fait au RIB en vigueur ; jamais l'IBAN, le BIC, le titulaire, l'identifiant d'un
  compte ou d'une version, ni l'heure, que l'essai `supabase/essais/dernierChangementDeRib.sql` cherche, plantés, dans
  chaque réponse de chaque profil. L'accès qui ne porte que « Banque » ne lit toujours pas la table des paramètres : il
  n'en apprend que cela. Écartée : une policy de lecture, qui lui aurait ouvert toutes les colonnes de toutes les
  versions (le cabinet et le client sont le même rôle). Rien ne s'écrit ; `CHANGEMENT_DE_RIB_EXPORTE`, levé avec la
  migration : l'onglet Accès dit ce que la case « Banque » ouvre de plus. **Depuis l'étape A5b3b (17/10/2026), deux
  écrans la lisent** — la Vue d'ensemble de chaque dossier du cabinet, et l'accueil du client qui porte « Ventes » ou
  « Banque » sur la société affichée — pour dire ce changement en une ligne (le jour, l'auteur — « un accès client de
  ton dossier », jamais la personne —, ce que les factures porteront, un conseil) : chez le cabinet, un RIB proposé tant
  qu'il n'est ni confirmé ni remplacé, le reste trente jours depuis le jour du changement ; chez le client, tout
  changement trente jours (décision du cabinet A5B3-Q4). Une lecture par écran, à son ouverture et pour son dossier ; un
  client sans l'une des deux cases n'appelle pas la fonction. Aucune marque « vu », aucune table, aucune donnée de plus
  stockée ni transmise : l'avis se calcule de la valeur lue et du jour de Paris, à chaque affichage.
- **Les ventes facturées de « Ma simulation »** (chantier EC-Q3, étape VF8e : la migration
  `simulation_des_ventes_facturees`, préparée le 26/10/2026 et éprouvée sur une réplique, présentée au cabinet,
  appliquée le 27/10/2026 sur son accord, son essai joué en production ; décision du cabinet VF8-Q2 ; art. 5 § 1 c, 25
  § 2 et 32 § 1 b) : une fonction de lecture seule, `ventes_facturees_de_la_simulation` (`SECURITY DEFINER`, l'accès
  vérifié avant toute lecture — le cabinet du dossier, ou l'accès client qui porte « Banque »), rend, d'un dossier dont
  les factures sont la source des ventes et pour une année, le total hors taxe de chaque mois de ses ventes facturées et
  les identifiants de ses factures et avoirs sources ; jamais un numéro, un client, une date ni un montant par facture —
  l'essai `supabase/essais/simulationDesVentesFacturees.sql` exige chaque réponse mot pour mot. C'est une lecture NEUVE
  pour l'accès qui ne porte que « Banque », qui ne lit aucune facture : il en apprend ces totaux — l'activité de sa
  propre société, aucune donnée de plus sur une personne, ni sur ses clients — et des identifiants, que la ligne d'une
  pièce désignée comme l'exemplaire d'une facture lui montre déjà (`pieces.facture_id`). Écartée : une policy de lecture
  des factures, qui lui aurait ouvert toutes leurs colonnes. Rien ne s'écrit ; aucune table, aucune donnée de plus
  stockée ni transmise ; « Ma simulation » la lit à son ouverture, derrière `SIMULATION_VENTES_FACTUREES_EXPORTEE`, levé
  le 27/10/2026, la migration appliquée — et l'onglet Accès dit ce que la case « Banque » ouvre de plus.
- **Le logo des factures d'un dossier, et le seau des ventes** (espace client, étape A5c1 : la migration
  `logo_des_factures`, préparée le 17/10/2026 et éprouvée sur une réplique, présentée au cabinet, appliquée sur son
  accord le 17/10/2026 sous la version `20261017120403` (A5C-Q1) ; art. 5 § 1 c et f, 25 § 2 et 32 § 1 b) : un quatrième
  seau du stockage, `ventes`, PRIVÉ — jamais une adresse publique : un logo ne se lit que dans une session à qui une
  policy l'ouvre — et borné en base (500 Kio, une image PNG ou JPEG, jamais un SVG, qui porte du script) ; le logo s'y
  range sous `<dossier>/logos/<empreinte>.png` ou `.jpg`, nommé par son SHA-256, et une version des paramètres de
  facturation le désigne par son chemin et son empreinte (deux colonnes, leur forme tenue par trois contraintes). **Ce
  qui y vit** : le logo du client — pour un entrepreneur individuel, une image qui peut porter son nom, sa signature ou
  son visage : une donnée personnelle, au même titre que sa dénomination « <nom> EI ». **Qui le lit** : le cabinet du
  dossier et l'accès client qui porte « Ventes », les fichiers de CE dossier seulement ; personne d'autre — l'anonyme,
  un compte rattaché à rien, un accès sans case ou qui ne porte que « Banque », un membre du cabinet non affecté, un
  compte d'un autre cabinet. **Qui dépose** : les mêmes, sous `<dossier>/logos/` et à la seule forme d'un logo ; un
  fichier déposé ne se met jamais à jour (aucune policy de mise à jour) et un dépôt qui le remplacerait est refusé.
  **Qui supprime** : le chef du cabinet du dossier seul — celui qui supprime le dossier, et la suppression d'un dossier
  vide ce seau comme ceux des pièces et des packs (`supprimerDossierDefinitivement`, le drapeau
  `LOGO_DES_FACTURES_EXPORTE` levé avec la migration) ; le client ne supprime rien. **Durée** : celle du dossier ; un
  logo qu'une version ne désigne plus reste dans le seau jusqu'à la suppression du dossier (décision du cabinet A5C-Q3,
  17/10/2026). La fonction `enregistrer_parametres_facturation` refuse un logo d'un autre dossier, d'une autre forme,
  absent du seau, d'un type ou d'un poids que le seau n'admet pas (tels que le catalogue les dit) ; un logo inchangé ne
  se rejuge pas ; le retirer est une version qui ne le porte plus. Depuis l'étape A5c2b (17/10/2026, décision du
  cabinet A5C-Q5), la sauvegarde d'un dossier PORTE le fichier de chaque logo qu'une version désigne — relu par la
  session du cabinet qui sauvegarde, son empreinte recalculée, en base64 dans le fichier téléchargé, qui se range
  comme le reste du dossier (PLAN_DE_REPRISE.md, §2) —, et non les fichiers du seau qu'aucune version ne désigne ; un
  logo qu'elle n'a pas pu lire est nommé dans son manifeste, avec sa raison. La restauration, par le
  super-administrateur, le redépose au chemin que la version désigne, sous le dossier restauré et nul autre, son
  empreinte vérifiée avant ; rien d'autre ne part ni n'est gardé. Prouvé par impersonation
  sur une réplique égale à la production, puis en production le 17/10/2026 (`supabase/essais/logoDesFactures.sql`, 126
  verdicts, `rls.sql` et son bloc « Le seau des ventes ») ; les SUPPRESSIONS, sur la réplique seulement
  (`supabase/essais/logoDesFacturesSuppression.sql`, §8.6). Depuis l'étape A5c2a (17/10/2026), le bloc « Logo des
  factures » de la vue « Paramètres » le montre au cabinet et au client « Ventes » — le fichier relu dans le seau et son
  empreinte recalculée avant toute image, l'image gardée dans le navigateur le temps de l'écran (une adresse d'objet
  locale, révoquée ensuite) —, le dépose, le change ou le retire, et, depuis l'étape A5c2b, redépose le fichier qu'une
  version désigne quand le seau ne le rend plus (le même fichier, reconnu à son empreinte) ; aucune facture ne
  l'imprime avant l'étape A7.
- **L'original d'une facture reprise de l'ancien logiciel** (A8d2a : la migration `originaux_des_imports`, en production
  depuis le 11/11/2026 ; A8d2c ; art. 5 § 1 c et e, 25 § 2 et 32 § 1 b) : dans le même seau privé `ventes`, sous
  `<dossier>/imports/<lot>/<empreinte>.<pdf|xml|csv>` — le chemin ne porte que l'identifiant du dossier, celui du lot et
  l'empreinte SHA-256 du fichier, jamais le nom qu'il portait ; un XML y est rangé en `text/plain` (servi sous un type XML,
  il peut porter du script). **Ce qui y vit** : la facture telle que l'ancien logiciel l'a émise, avec l'identité de son
  destinataire — une personne physique, un **patient** pour un praticien. **Qui le lit** : le cabinet du dossier seul
  (`admin_du_dossier`) ; ni le client, même « Ventes » — il lit le logo de son dossier, jamais ce sous-arbre —, ni
  personne d'autre. **Qui dépose** : le cabinet du dossier seul, sous la forme exacte du chemin ; aucune mise à jour.
  **Combien de temps** : la durée des factures (§5), tant que les lignes de son import vivent. **Comment il part** : avec
  le dossier — `supprimerDossierDefinitivement` descend, depuis A8d2c, jusqu'aux fichiers des lots (jusque-là d'un niveau
  seulement : l'original serait resté, le dossier parti), et son bilan dit ce qui n'a pas pu partir — ou au retrait de son
  import : `retirer_import` retire les lignes, et le fichier, qu'une fonction SQL ne peut pas retirer, part par le
  stockage, ce que l'écran d'import (A8d2) doit faire et dire. **Où il voyage** : dans l'export de pack (dossier
  `Factures_reprises/`, les originaux des factures de la période), jamais dans la sauvegarde, dont le manifeste le dit ;
  l'un et l'autre derrière `ORIGINAUX_DES_IMPORTS_PREVUS`, baissé tant que la migration attend. Ce que les policies
  ouvrent se rejoue par `rls.sql` (bloc OI) et `originauxDesImports.sql`.
- **Les dossiers dont un RIB proposé attend la confirmation du cabinet** (espace client, étape A5b3c : la migration
  `dossiers_au_rib_a_confirmer`, préparée le 17/10/2026 et éprouvée sur une réplique, présentée au cabinet, appliquée
  sur son accord (A5B3C-Q1) ; art. 5 § 1 c, 25 § 2 et 32 § 1 b ; décision du cabinet A5B3-Q5) : une fonction de lecture seule,
  `dossiers_au_rib_a_confirmer` (`SECURITY DEFINER`, l'accès vérifié avant toute lecture), réservée au CABINET — le
  super-administrateur, le chef d'un cabinet, un membre de son équipe ; un accès client, quelles que soient ses cases, ou
  un compte rattaché à rien est refusé, jamais servi d'une liste vide —, rend, pour chaque dossier que l'appelant
  administre (`admin_du_dossier` : les dossiers de son cabinet pour le chef, ceux qui lui sont affectés pour un membre) et
  dont le dernier changement du RIB des factures est un RIB proposé, l'identifiant et le nom du dossier, s'il est
  archivé, et ce que `dernier_changement_de_rib` en dit — le jour, le geste, l'auteur (un accès client, jamais la
  personne), l'état, ce qu'il a fait au RIB en vigueur ; jamais l'IBAN, le BIC, le titulaire, l'identifiant d'un compte
  ou d'une version, ni rien d'un dossier que l'appelant n'administre pas, que l'essai
  `supabase/essais/dossiersAuRibAConfirmer.sql` cherche, plantés, dans chaque réponse de chaque profil. Rien de plus
  n'est ouvert : le cabinet lit déjà ces paramètres (la policy de lecture de l'étape A5a) et ce dernier changement
  (étape A5b3a) ; la fonction les dit en une fois, pour son tableau de bord. Rien ne s'écrit ;
  `DOSSIERS_AU_RIB_A_CONFIRMER_EXPORTE`, levé avec la migration. **À l'écran depuis l'étape A5b3d** (18/10/2026) : le tableau
  de bord du cabinet (`DossiersList`, `components/RibsAConfirmer.tsx`) la lit à chaque affichage, gardée avec le compte
  connecté, à part de ses autres lectures — le compte, puis une ligne par dossier (son nom, la marque d'un dossier archivé, le jour et
  la phrase de l'avis de la Vue d'ensemble, un lien vers l'onglet Factures de ce dossier), dans l'ordre que la fonction rend
  (le plus ancien d'abord) et le conseil de vérification du RIB dit une fois ; rien quand aucun RIB n'attend, une ligne
  discrète quand la liste n'a pas pu être lue. Aucune donnée de plus que celles que la fonction rend : jamais le RIB ; rien
  ne s'écrit, aucune marque « vu » ; la liste vit dans le navigateur le temps de l'écran.

Ce qui est **affirmé sans être rejoué** — et c'est la limite à connaître :

- **Le plan Supabase est Pro depuis le 12/11/2026** (jusque-là `free`) : la base est sauvegardée chaque jour par
  l'hébergeur, pas les fichiers du stockage, et le refus des mots de passe divulgués est activé au tableau de bord.
  Affirmé par le cabinet et par la session de ce jour-là, pas relisible depuis le dépôt. Voir PLAN_DE_REPRISE.md §1.
- **Les Edge Functions** s'appellent en HTTP dans la suite depuis le 09/10/2026 — leur vraie source devant un monde
  factice (`src/lib/edgeFunctionsHttp.test.ts`, `src/test/fonctionsEdge.ts`, `src/test/contratsFonctions.ts` : aucune
  dépense avant un refus, ni secret ni valeur de pièce au journal) ; ce qui reste affirmé sans être rejoué, c'est que la
  version DÉPLOYÉE est celle du dépôt, que `supabase/essais/allerretour.py` vérifie à chaque déploiement.
- **La SUPPRESSION d'un fichier n'est pas démontrée**, et c'est une limite nommée plutôt qu'un
  oubli — voir §8.6.

---

## 8. Ce qui reste à décider ou à faire

### 8.1 — Lire le secret `AWS_REGION` *(FAIT le 21/09/2026 — `eu-central-1`, donc UE)*

Le contenu INTÉGRAL de chaque document déposé part chez AWS pour être lu, bordereaux compris. La
région décide si c'est un traitement en Europe ou un transfert hors UE.

**La moitié que le code gouverne est désormais gardée** : `edgeFunctionsRegions.test.ts` lit la
vraie source déployée et refuse toute région hors UE, pour Textract comme pour Bedrock — et vérifie
au passage que les fonctions qui lisent le secret retombent toutes sur la même région, sans quoi une
partie des documents partirait ailleurs pendant que le registre annoncerait une seule région.
**Il part de TOUTE fonction qui importe un SDK AWS** (26/09/2026) : sa première version nommait les
siennes, et `proposer-categorie` serait arrivée sans lui. Il exige aussi que chaque client AWS NOMME
sa région — sans elle, le SDK Bedrock prend le secret `AWS_REGION`, puis **`us-east-1`** (vérifié dans
le paquet 0.33.4) : sur un projet recréé dont le secret n'est pas encore posé, les textes partiraient
aux États-Unis sans qu'aucun fichier ne change.
Pour Bedrock, la région n'est que le POINT D'ENTRÉE (docs-rgpd#1, 01/01/2027) : l'identifiant du
modèle désigne un profil d'inférence, et le profil « `eu.` » route la requête parmi les régions de
l'Union du profil (§3). Le même test exige ce profil sur chaque appel et refuse tout autre préfixe,
le profil mondial compris, et l'identifiant nu.

**La moitié qu'il ne gouverne pas est désormais MESURÉE, et c'est mieux qu'une lecture de tableau
de bord** : le secret `AWS_REGION` l'emporte sur le repli du code, et aucun fichier de ce dépôt ne
peut dire sa valeur. Plutôt que d'aller la lire dans Supabase → Edge Functions → Secrets — une
vérification humaine qu'on oublie de refaire, et que rien ne rappelle le jour où le secret change —
`evaluer-extraction` résout le MÊME secret que la production et REND la région obtenue. Appelée avec
`limite: 0` elle ne parcourt aucune pièce, donc ne facture rien.

**Résultat, le 21/09/2026 : `eu-central-1` (Francfort).** C'est bien la région annoncée au §3 comme
repli du code, elle est dans l'Union, et ce point est clos. **Il se rouvre en un appel** le jour où
le secret change ou qu'on veut s'en assurer, sans accès au tableau de bord.

### 8.2 — Établir le statut de Resend *(partiellement fait — deux points restent)*

Les e-mails sortants (factures, relances) et surtout les **pièces jointes entrantes** transitent par
Resend. Trois points étaient à établir : où les données sont traitées, ce que dit leur accord de
sous-traitance, et combien de temps ils conservent les messages.

**La région est confirmée le 22/09/2026 (réponse du cabinet dans « Décisions en attente ») :
`eu-west-1`.** Ce n'est donc pas un transfert hors UE au sens du traitement géographique — la case
« transfert hors UE » du §3 se referme sur ce point précis.

**Ce qui reste ouvert, et ce n'est pas la même question** : le contenu de l'accord de
sous-traitance (DPA) avec Resend, et la durée pendant laquelle ils conservent les messages et leurs
pièces jointes une fois traités. Une région correcte ne dit rien de la durée de rétention côté
Resend ni des garanties contractuelles — les deux restent à obtenir directement auprès d'eux avant
de clore ce point.

### 8.3 — Durée de conservation du texte OCR *(tranchée le 22/09/2026, implémentée le même jour)*

Le cabinet a choisi l'option B — purger après clôture de l'exercice — restreinte aux pièces
sensibles (celles qui portent des données de patients) : « Comme ta préférence, le B, et que pour
les documents sensibles » (« Décisions en attente »).

**Ce que « sensible » veut dire ici** : les justificatifs de recette (bordereaux de
télétransmission), seule famille de pièces à porter des noms de patients — voir §4 et §6. Une
facture EDF n'a aucune raison d'être purgée, et ne l'est pas. **Depuis le 24/09/2026, ces
bordereaux n'ont plus vocation à entrer (§8.7)** : la purge reste en place comme défense en
profondeur, pour ceux qui arriveraient malgré la consigne.

**Le geste** : `ClotureTab` porte un bouton « Clôturer l'exercice » par exercice affiché. Il pose une
ligne dans `exercices_clotures` (date de la demande, pas un vrai calcul de résultat — ce reste un
brouillon, voir le bandeau de l'écran) puis supprime le texte OCR (`piece_textes_ocr`) des pièces
validées de cet exercice dont `type_piece = 'vente'`. **Les fichiers déposés ne sont pas touchés** —
seul le texte déjà lu, la copie dérivée sans durée légale propre (voir §4), disparaît. Rejouer le
bouton sur un exercice déjà clôturé rattrape les pièces sensibles validées depuis, sans reposer une
seconde ligne de clôture.

**Ce que ce geste n'est PAS** : une clôture comptable réelle. `exercices_clotures` ne porte qu'une
date, exactement ce qu'il faut pour décider si la purge a été demandée — rien de plus.

Voir `src/lib/clotureExercice.ts` (logique, testée par mutation) et la migration
`20260922071331_creation_exercices_clotures` (RLS vérifiée par impersonation réelle : anonyme et
utilisateur étranger au dossier refusés, admin du dossier autorisé en lecture/écriture/suppression).

### 8.4 — Contrats de sous-traitance *(à faire avant le second cabinet)*

Aucun contrat n'existe aujourd'hui, et c'est cohérent : JD Consult est à la fois le cabinet et
l'éditeur. Le jour où un cabinet tiers arrive, il faut un contrat de sous-traitance éditeur/cabinet
et la liste des sous-traitants ultérieurs (§3) annexée.

### 8.5 — Rejouer les policies RLS après chaque migration *(fait le 19/09/2026)*

`supabase/essais/rls.sql` le fait, et la section 7 est passée de « affirmée » à « démontrée ».

**Ce qu'il a trouvé à sa première exécution justifie à lui seul le chantier** : un visiteur
**anonyme** — non connecté, muni de la seule clé publique de l'application — lisait les 10 catégories
comptables et les 8 natures d'immobilisation du cabinet. Les deux policies disaient
`using (dossier_id is null or ...)` sans clause `to`, or une policy sans `to` s'applique au rôle
`public`, donc à `anon`. La branche « dossier_id is null » voulait dire « partagé par tout le
cabinet » ; elle disait en fait « lisible par tout Internet ». Corrigé par la migration
`categories_et_natures_reservees_aux_connectes`.

Aucune donnée personnelle n'était exposée, aucune donnée de dossier — la configuration comptable du
cabinet seulement. Ce qui compte ici n'est pas le contenu mais la **forme du défaut** : une porte
qui s'élargit toute seule, le jour où une ligne partagée porte autre chose. Et surtout : ces deux
policies avaient été relues, plusieurs fois, sans que personne ne voie la clause manquante. Il
fallait l'exécuter pour la voir.

**Reste à faire** : le rejouer après chaque migration qui touche une policy. Ce n'est pas automatisé
— le harnais vit dans `supabase/essais/`, qui se rejoue à la main par l'outil MCP, comme la
restauration. L'automatiser supposerait un accès à la base depuis la CI, que ce dépôt n'a pas.

### 8.6 — La suppression d'un fichier reste un essai manuel *(limite assumée)*

Le harnais couvre la lecture et le dépôt des fichiers. Il ne couvre **pas** la suppression, et la
raison mérite d'être écrite parce qu'elle piège :

Un trigger de la plateforme, `protect_objects_delete` (BEFORE DELETE → `storage.protect_delete`),
refuse toute suppression SQL directe sur `storage.objects` — *« Direct deletion from storage tables
is not allowed. Use the Storage API instead. »* Il refuse pour **tout le monde**, et il refuse avec
le SQLSTATE **42501**, celui-là même qu'utilise un refus de policy.

Un essai de suppression est donc indiscernable d'un refus RLS : il **passerait au vert avec une
policy grande ouverte**. C'est ce qui s'est produit — le contrôle avait d'abord été écrit comme les
autres et il était vert. C'est sa MUTATION qui l'a démasqué : rejoué sous le super-admin, à qui la
suppression est permise, il refusait de mordre. Un contrôle vert dont la mutation ne mord pas ne
prouve rien.

Ce qui est gardé à la place est plus faible et dit comme tel : le harnais lit le catalogue et vérifie
que `pieces_storage_delete` existe toujours et porte encore `admin_du_dossier`. Cela ne prouve pas
que Postgres l'applique — seulement qu'aucune migration ne l'a supprimée ni élargie.

Le seau des ventes (étape A5c1, migration appliquée le 17/10/2026) va un pas plus loin, **sur une réplique seulement** :
`supabase/essais/logoDesFacturesSuppression.sql` pose le réglage que l'API Storage pose elle-même
(`storage.allow_delete_query`), qui lève la protection de la plateforme, puis fait supprimer un logo
par chaque profil — et prouve ainsi ce que Postgres applique : le chef du cabinet du dossier seul. Il
porte des suppressions : il ne se joue jamais en production, où `rls.sql` (bloc « Le seau des
ventes ») et `logoDesFactures.sql` lisent la policy au catalogue. Appris en l'écrivant : une
suppression qui nomme ses lignes ne voit que ce que les policies de LECTURE ouvrent — le droit réel
de supprimer est celui de supprimer ET de lire.

**Pour le démontrer vraiment, il faut passer par l'API Storage**, qu'un script SQL ne peut pas
appeler : c'est un essai manuel, depuis un client authentifié. À faire une fois, et à refaire le jour
où les policies du stockage changent. Depuis A8d2c (11/11/2026), la suppression d'un dossier descend
jusqu'aux fichiers des lots du seau `ventes` (`<dossier>/imports/<lot>/`) ; la policy de suppression
de ce seau, au chef du cabinet du dossier, vaut pour eux : le même essai manuel, depuis le 11/11/2026,
où la migration `originaux_des_imports` a été appliquée. Depuis A8D2A-Q1 (migration
`originaux_retenus_par_leur_import`, préparée le 11/11/2026, NON APPLIQUÉE), l'original d'un import qui existe
ne se supprime plus ; la suppression du dossier reste complète d'un seul geste : un déclencheur range, à la
suppression de la ligne du dossier, les chemins de ses originaux sous son cabinet (`originaux_liberes` : un
chemin, le cabinet, l'instant — ni nom, ni contenu), que le second passage retire ; la ligne s'efface à la
suppression de dossier suivante, une fois le fichier parti. L'essai manuel, le jour où elle est appliquée :
supprimer un dossier qui porte un original, par un chef qui n'est pas super-administrateur, et constater le
seau vide sous `<dossier>/`.

Le seau `documents-cabinet` (B2, migration `documents_et_demandes`, en production depuis le 03/12/2026, 286) suit le même
patron : sa policy de suppression, au chef du cabinet du dossier, se lit au catalogue (`rls.sql`, bloc DM ;
`documentsCabinet.sql`), et `supabase/essais/documentsCabinetSuppression.sql` la joue sur une réplique, le réglage de
l'API posé. L'essai manuel, qui reste à faire : supprimer un dossier qui porte un document mis à
disposition, par un chef qui n'est pas super-administrateur, et constater le seau vide sous `<dossier>/`.

Le seau `pieces` (INAL1, en production depuis le 10/11/2026) : sa policy de suppression refuse le fichier, et la version
lisible, d'une pièce que la base fige (une écriture validée la cite, ou son bien) ou que la révision ou le dossier permanent
citent (`fichier_fige`) ; depuis le 26/11/2026 (migration `fichier_cite_par_une_ecriture_libre`, 254), aussi celui d'une pièce
qu'une écriture libre cite, ouverte ou figée : l'écriture d'un exercice validé ne perd plus son justificatif par l'API du
stockage. La fiche de la pièce, elle, reste modifiable (RA253-Q2 (B), 26/11/2026) : ses champs ne comptent dans aucune
déclaration tant qu'elle n'est pas validée. Lue au catalogue par `rls.sql` (bloc PF) et par les essais qui épinglent le corps de
`fichier_fige`, jouée sur une réplique par `pieceFigeeDansLeStockage.sql` et `fichierCiteParUneEcritureLibre.sql`, le réglage de
l'API posé. L'essai manuel : retirer par l'API, depuis un client authentifié, le fichier d'une pièce qu'une écriture libre cite,
et constater le refus.

Le seau `pieces`, le dépôt du CLIENT (DEPOT-CLIENT-Q1 (A), décision du cabinet du 01/12/2026 ; migration
`orphelin_du_depot_du_client`, en production depuis le 01/12/2026, 276, collée) : quand la base refuse la ligne d'un fichier que le client
vient de déposer, le dépôt le retire — mais aucune policy ne lui ouvrait ce retrait, et le fichier restait au stockage, qu'aucun
écran ne montre, jusqu'à la suppression du dossier. La policy du déposant le lui ouvre, et rien d'autre : son propre fichier
(`owner_id`, tiré de son jeton par l'API), dans un dossier dont il est membre, sous la forme exacte du chemin de son dépôt
(`<dossier>/<horodatage>-<nom>` pour un fichier d'avant le 02/12/2026, `<dossier>/<horodatage>-<32 chiffres hexadécimaux>.<extension>`
depuis : la forme du dépôt d'aujourd'hui, PATIENT-Q2 (A), que la même expression accepte), déposé depuis moins d'un quart d'heure, qu'aucune ligne de pièce ni de document ne désigne
(`fichier_designe` : donc jamais un fichier figé, ni l'ancien fichier d'une pièce remplacée, PIECE-Q2, déposé plus tôt). Un
fichier qui peut porter des données personnelles ne reste plus sans raison (minimisation, art. 5, 1, c). L'écran du client ne le
retire que sur un refus que la base a rendu, et dit le fichier resté quand le retrait échoue (`lib/depot.ts`, « il reste dans ton
dossier, sans pièce qui le désigne »). Le stockage note bien le déposant : relevé en production le 01/12/2026, 137 objets du seau
`pieces` sur 146 portent un `owner_id`, les 9 autres déposés sous la clé de service (la réception par e-mail ou par la plateforme),
que la policy n'ouvre à personne. Lue au catalogue par `rls.sql` (bloc OD), jouée sur une réplique par
`depotOrphelinDuClient.sql`, le réglage de l'API posé. L'essai manuel, à faire depuis sa mise en production : sous une session client,
déposer un fichier par l'API au chemin de son dépôt, puis le retirer (la réponse le nomme) ; retirer de même le fichier d'une
pièce qu'il a déposée (la réponse est vide).

### 8.7 — Hébergement de données de santé (HDS) *(tranché le 24/09/2026 : non requis, sous condition)*

**La question** : l'article L.1111-8 du Code de la santé publique impose un hébergeur certifié HDS à
« toute personne qui héberge pour le compte de tiers des données de santé […] recueillies à
l'occasion d'activités de […] soins ». Supabase n'est pas certifié HDS. Tant que ce registre disait
que le cabinet traite les données des patients « pour le compte » du praticien (ancienne rédaction
du §6), l'application était dans le cas prévu par ce texte.

**La réponse du cabinet** : le praticien n'a pas le droit de transmettre ses bordereaux de
télétransmission à son expert-comptable, et n'en a pas besoin — le relevé SNIR justifie les recettes
sans identifier aucun patient. Aucune donnée de santé n'a donc vocation à entrer dans l'application,
et l'HDS n'est pas requis.

**La condition, écrite plutôt que sous-entendue** : c'est vrai tant qu'aucun bordereau n'entre, et
aujourd'hui **seule la consigne donnée aux clients le garantit, pas le code**. L'application accepte
toujours les bordereaux : `extract-piece` les reconnaît à leur titre, `orientationDe` les range en
Pièces comme recettes, la fiche pièce annonce à l'opérateur « un justificatif de RECETTE, pas une
dépense », et la purge du §8.3 a été construite autour d'eux. **Décision du cabinet, le 24/09/2026 :
ne rien changer au code.** Deux options avaient été proposées et écartées — refuser le bordereau à
l'arrivée (détectable à son titre, et même dans le navigateur avant tout envoi pour un PDF généré
par le logiciel de télétransmission), ou l'accepter en le signalant comme à supprimer.

**Ce qui rouvrirait la question** : un bordereau, ou tout autre document portant des patients,
constaté dans un dossier réel. Le remède serait alors l'une des deux options ci-dessus, pas un
changement d'hébergeur.

**Ce que le code tient depuis, relu le 28/11/2026** : la première option a été prise pour le bordereau de
télétransmission (BOR6, BOR-Q9 (A), sur la conception du facturé ci-dessous) — un PDF qui en a la forme se refuse dans
les quatre préparateurs d'un fichier choisi, avant tout envoi (`src/lib/refusDesBordereauxAuDepot.test.ts`) ; la
réception par e-mail l'écarte avant tout dépôt, la raison `bordereau` dite au cabinet et au client (migration
`pieces_jointes_ecartees_bordereau`, en production le 21/11/2026 ; `receive-email` déployée le 22/11/2026) ; une photo ou un PDF numérisé se reconnaît à la
lecture de `extract-piece`, qui refuse en 422 sans rien rendre ni passer au modèle (troisième partie, déployée le 27/11/2026). La
décision du 24/09/2026 vaut encore pour tout autre document qui porterait des patients. **Une limite nouvelle** : au-delà
du plafond des lectures reçues par e-mail (cent par dossier et par jour, RECEP-Q1, 27/11/2026, `receive-email` déployée le
28/11/2026), une photo de bordereau n'est plus lue, donc plus reconnue, et entre au stockage comme une pièce non lue ; la
relecture du cabinet la reconnaît alors (RECEPQ1-Q1, au cabinet) — le PDF à couche de texte reste écarté avant la lecture.

**Les paiements et le facturé de l'assurance maladie** *(tranché le 19/11/2026 : BOR3-RGPD (B), contre la recommandation ;
conceptions 53 et 59 ; migrations NOE3, NOE5 et BOR3 en production depuis le 20/11/2026, collées par le cabinet)*. Deux fichiers qui portent des patients se LISENT
désormais, sans entrer : le retour NOEMIE du logiciel du praticien (le payé) et son bordereau de télétransmission (le facturé).
Chacun s'ouvre dans le navigateur de celui qui importe, et rien d'autre n'en sort qu'un agrégat — par journée comptable ou date de
création du lot, organisme et part, en centimes, avec un nombre de factures ; ni nom, ni NIR, ni date de naissance, ni acte, ni
date de soins, ni numéro de facture ; le fichier ne part ni au stockage, ni vers une Edge Function, ni dans un journal, ni au
modèle de l'assistant (décision du cabinet du 16/11/2026, « on récupère que les chiffres et on stocke pas de données patients »).
Les tables n'ont aucune colonne de texte libre, et leurs fonctions refusent toute autre clé.
**Ce que la base garde de plus, et pourquoi** : pour refuser un lot importé deux fois (BOR1-Q1 (C)), une EMPREINTE de chaque lot —
un HMAC-SHA-256 de son numéro, de sa date de création et de sa caisse, sous une clé secrète propre au dossier que seule la
fonction d'import lit, jamais le numéro (BOR1Q1-Q1 (A)). Dans le logiciel du praticien, un numéro de lot désigne des factures,
donc des patients : son empreinte est une donnée pseudonymisée (RGPD, art. 4, 5°), qui reste une donnée personnelle concernant
la santé, comme un agrégat d'un jour où une seule facture est partie. Ni le cabinet ni le client ne lisent l'empreinte ni la clé
(aucune policy), la sauvegarde d'un dossier ne les porte pas, et rien hors de la base ne relie une empreinte à un numéro.
**Ce qui est hébergé, et ce qui ne l'est pas** : aucun fichier, ni aucune ligne par patient — en base, des agrégats et des
empreintes seulement. Que ces agrégats et ces empreintes, données pseudonymisées concernant la santé, sortent du champ de
l'article L. 1111-8 du code de la santé publique n'est pas établi ici. **Décision du cabinet, le 20/11/2026 (BOR3RGPD-Q1 (C),
contre la recommandation)** : accepter ce paragraphe tel qu'il est, et coller NOE3, NOE5 et BOR3 sans seuil de nombre de
factures. La recherche du 19/11/2026 dans les sources publiques (Agence du Numérique en Santé, référentiel HDS v2, CNIL, groupe
de l'article 29) ne tranche pas le cas d'un total d'un jour où une seule facture est partie : le doute reste, écrit ici.
**Qui lit le fichier, et d'où il vient** (NOE-Q1, BOR-Q8 (A), BORQ8-Q1 (A), BOR3-RGPD (B)) : le praticien, depuis son espace
client, sous sa case « Banque » — la voie que la consigne aux clients recommande, le fichier ne quittant pas son poste ; le
cabinet, quand c'est lui qui importe, sur place (sur l'ordinateur du praticien) ou d'un fichier que le praticien lui remet de la
main à la main — JAMAIS par e-mail : l'adresse de collecte écarte un bordereau avant tout dépôt depuis le 22/11/2026 (BOR6 :
`receive-email`, la raison `bordereau` dite au cabinet, sans nom) et écartera un retour NOEMIE (NOE-Q6, BOR-Q9 (A), à faire :
NOE7), ce qui remplace, pour eux, la décision du 24/09/2026 de ne rien changer au code. Une PHOTO d'un bordereau, ou un PDF
numérisé sans couche de texte, ne se reconnaît qu'à la lecture de `extract-piece` (BOR6, troisième partie, 27/11/2026) : l'image
passe donc par Textract (AWS, Union européenne ; un PDF transite sur S3 et en est
retiré), comme toute pièce lue ; reconnue, rien ne part au modèle de citation, rien n'est rendu, et ni le dépôt du navigateur ni
`receive-email` ne la déposent. Dans tous les cas, le
fichier se lit dans le navigateur de celui qui importe et n'en sort qu'en agrégats. **La remise de la main à la main est une
transmission** : le bordereau quitte le poste du praticien pour le cabinet, et les informations qu'il porte sont couvertes par le
secret professionnel du praticien (code de la santé publique, art. L. 1110-4) ; c'est le praticien qui la décide et qui en
répond. Pour ce seul cas, elle revient sur la réponse du 24/09/2026 ci-dessus (« le praticien n'a pas le droit de transmettre
ses bordereaux de télétransmission à son expert-comptable ») : le cabinet l'a choisi le 19/11/2026, contre la recommandation,
qui était l'import sur place seulement. Ce que l'application tient : le fichier remis n'entre ni au stockage, ni dans un
journal, ni dans une Edge Function, ni dans la base. Ce qu'elle ne tient pas : le support remis et sa copie chez le cabinet,
hors de l'application — ce qu'ils deviennent après l'import est laissé au jugement du cabinet, sans consigne (BOR3RGPD-Q2 (B),
décision du cabinet du 20/11/2026, contre la recommandation). **La consigne aux clients** : un
bordereau ne se dépose jamais comme pièce et ne s'envoie jamais par e-mail ; il s'importe depuis l'espace du praticien, ou par
le cabinet, sur place ou remis de la main à la main. **Il ne se photographie pas** (BOR6T-Q1 (A), décision du cabinet du
27/11/2026) : il s'enregistre en PDF depuis le logiciel de télétransmission et s'importe dans « Ma banque » — une photo, elle,
passerait par Textract avant d'être refusée. Les refus du dépôt, l'écart d'une pièce jointe et la section « Facturé à
l'assurance maladie » de « Ma banque » le disent au praticien. **Un bordereau déjà au dossier** (BOR6T-Q2 (A)) : la Vue
d'ensemble du cabinet, d'un clic, liste les pièces et les documents dont le texte lu a la forme d'un bordereau, par leur seule
date de dépôt ; le texte se juge dans le navigateur et n'en sort pas, et la suppression reste un geste confirmé du cabinet.

**Le contrôle du 02/12/2026 : où un nom de patient peut aller** (relecture adverse par l'exécution, un marqueur fictif et un
faux numéro à treize chiffres posés à chaque entrée). *Absent* : de tout ce que l'assistant transmet au modèle, ses douze formes
d'outils jouées sur un dossier de santé marqué (pièce de vente, crédit, remboursement, facture à un particulier, libellés
d'avant JJ1), et de son journal (`src/lib/aucunPatientAuModele.test.ts`) ; du FEC, de la piste d'audit et des profils d'export
(JJ1, JJ1-Q1, JJ1Q1-Q1 et Q2, FEC22-Q7 ; les justificatifs du ZIP sous leur PieceRef) ; des tables de l'assurance maladie
(aucune colonne de texte, relu dans l'export à 277 migrations) ; des journaux des Edge Functions (`receive-email` ne lit ni
l'objet ni l'expéditeur) ; de l'URL, du titre de l'onglet et du stockage du navigateur (des réglages d'affichage et des
identifiants seulement) ; de la plateforme agréée (une facture à un particulier s'y refuse). *Présent, et pourquoi* : dans la
base et le stockage du dossier (la pièce, son texte lu, le libellé du relevé, le client d'une facture : la tenue elle-même), dans
la sauvegarde, le pack et le paquet d'archive (qui les portent pour le cabinet), dans l'e-mail d'une facture (adressé au patient
lui-même) ; chez AWS (Union européenne), le texte lu d'une pièce de vente, par Textract puis par le modèle de citation
(`extract-piece`), et par la proposition de catégorie (`proposer-categorie`, sur clic), que la règle de l'assistant (VF9C-Q1)
ne couvre pas — question PATIENT-Q1, tranchée (A) : une pièce de vente est refusée à `proposer-categorie` en 422 avant toute dépense,
et le bouton est absent de sa fiche (déployée le 02/12/2026, v6) ; dans la CLÉ du fichier au stockage, qui reprenait le nom du fichier déposé
(`<dossier>/<horodatage>-<nom>`), donc dans les journaux de requêtes de Supabase et l'historique du navigateur qui ouvre son
lien — question PATIENT-Q2, tranchée (A) : la clé d'un NOUVEAU dépôt ne porte plus le nom (`<dossier>/<horodatage>-<32 chiffres hexadécimaux>.<extension>`,
`src/lib/cleDuFichier.ts`, copiée dans `receive-email`), le nom restant dans la ligne ; les clés d'avant gardent le leur, rien ne les réécrit ; dans le tiers et le nom de fichier qu'une pièce « autre » ou mal classée en « achat » rend à
l'assistant, et dans le libellé d'une écriture de crédit qui cite une telle pièce — question PATIENT-Q3, tranchée (A) et écrite le
02/12/2026 : dans un dossier de santé (la règle de la section de l'assurance maladie, des imports illisibles comptant pour la
santé), une pièce « autre » part sans tiers ni nom de fichier, et l'écriture d'un crédit se nomme par le mouvement, quelle que
soit la pièce citée (`agent-comptable` déployée le 02/12/2026, v71) ; reste le tiers d'une pièce « achat » dans `lister_pieces`, un fournisseur
par sa nature, et un patient seulement si la pièce est mal classée.

**Les réponses du cabinet du 25/12/2026 sur les données de patients.** *Le pack* (PATIENT-PACK-Q1 (A)) : le tiers d'une pièce de
vente, de tout dossier, et celui d'une pièce « autre » d'un dossier de santé deviennent « Recette » ou « Pièce » dans les noms
de l'archive et le récapitulatif, et le nom donné au dépôt laisse la place au nom bâti (`src/lib/tiersDuPack.ts`) ; les fichiers
restent, ce sont les justificatifs. *Le FEC* (PATIENT-FEC-Q1 (A)) : dans un dossier de santé, l'écriture d'une pièce « autre »
porte « Pièce du JJ/MM/AAAA » et le compte de tiers « divers » (FEC, piste d'audit, profils d'export) ; une pièce d'achat garde
son fournisseur ; ce qui est déjà au brouillon garde son libellé jusqu'à « Régénérer », et un exercice validé ses colonnes figées.
*La proposition de catégorie* (PATIENT-CAT-Q1 (A)) : une pièce « autre » d'un dossier de santé est refusée à `proposer-categorie`
en 422 avant toute dépense, comme une pièce de vente, et le bouton est absent de sa fiche. *Le débit vers un patient*
(PATIENT-DEBIT-Q1 (A)) : la règle reste celle de JJ1-Q1 et VF9CQ1B — un débit du relevé ne se nomme par sa date et son montant
que si son écriture touche un compte de produit (classe 7) ou de client (41), le classement juste d'un remboursement de recette en
trésorerie ; classé ailleurs (628, 622, 658, 671, un virement personnel, un 467 ou un 471), il garde le libellé de la banque, qui
peut nommer le patient remboursé, au FEC, à la piste et aux exports. Rien dans le mouvement ne distingue un patient d'un
fournisseur personne physique : c'est à l'expert-comptable de corriger le classement, et le libellé se compose alors
(`src/lib/debitVersUnPatientHorsDesClasses7Et41.test.ts`).

**Pour mémoire, si un hébergement HDS devenait un jour nécessaire** (recherché le 24/09/2026) :
411 hébergeurs certifiés en mai 2026, liste tenue par l'Agence du Numérique en Santé ; depuis le
16/05/2026 seuls comptent les certificats au référentiel v2, qui impose l'Espace économique européen
et la déclaration de toute exposition à une loi extraterritoriale comme le CLOUD Act. Clever Cloud
est le seul hébergeur vérifié à proposer du PostgreSQL managé dans sa région HDS ; Scaleway certifie
son stockage objet mais pas ses bases managées ; chaque offre impose un contrat HDS et un support
payant, de l'ordre de 200 à 300 € par mois avant la première ressource. AWS n'est certifié que pour
une liste de services et de régions : il faudrait y vérifier Textract.

**La règle des soins, pour le fichier des clients du client** (étape A4a ; hypothèse MEG1-Q10) : un dossier qui dispense des soins exonérés (CGI, art. 261, 4, 1° — l'article
d'exonération du dossier, quel que soit son statut de TVA, question A4-Q1) ne range aucun
particulier dans ses contacts — ni un non-assujetti sans SIREN, ni un client établi hors de France
(questions A4-Q2 et A4-Q3) —, et la fonction le refuse nommément : un patient n'entre pas dans le
fichier des clients. Ce que devient un particulier déjà rangé quand l'article du dossier change
ensuite est la question A4-Q4 : depuis l'étape A4b1, l'écran « Clients » le signale (il ne se modifie plus
tel quel ni ne se reprend) et propose de l'effacer, jamais d'office, et dit la règle au-dessus de la liste
d'un dossier de soins. **La facture, elle, le permet encore, et le DIT depuis l'étape A4b2** : rien
n'empêche un brouillon de nommer un particulier dans un dossier de soins (trouvé en passant par la
conception de l'espace client) ; quand le client de la facture est un particulier (un non-assujetti
sans SIREN) ou un client établi hors de France, le formulaire — au cabinet comme au client « Ventes » —
dit que la règle des soins ne le range pas dans les clients du dossier, et pourquoi (une facture à un
particulier y nomme un patient), sans rien refuser : la facture s'enregistre et se valide, seul
« Enregistrer ce client » est refusé avant le clic, sous les mots de la base. « Choisir un client » ne
propose pas non plus les contacts rangés avant le passage aux soins, et le dit. Avertir seulement,
plutôt que refuser la facture, est la lecture que le cabinet a retenue le 15/10/2026 (A4B2-Q2,
« comme recommandé ») : la facture est une pièce légale que le professionnel doit pouvoir émettre,
et la consigne aux clients (ci-dessus) reste ce qui tient la condition.

### 8.8 — Connexion bancaire : ce qui reste avant la production *(ouvert le 30/09/2026)*

La preuve de concept tourne sur le **bac à sable** d'Enable Banking : banques et mouvements fictifs, et
l'écran le dit avant tout import. Rien de ce qui suit ne se pose tant qu'elle y reste ; tout se pose
avant la première connexion d'un vrai compte.

- **Le prestataire n'est pas choisi** — il est sur devis (ligne 24 de la feuille de route). Le
  contrat, sa liste de sous-traitants et la question du rôle (voir §3 : un prestataire agréé qui agit
  sous le consentement du titulaire) se tranchent avec lui, et rejoignent le §8.4.
- **Qui se connecte.** L'accord se donne sur le site de la banque, avec les identifiants du
  titulaire : c'est le CLIENT qui doit le donner, jamais le cabinet à sa place. La preuve de concept
  fait cliquer le cabinet ; en production, il faudra soit un chemin dans l'espace client — pas encore
  construit —, soit une connexion faite par le client lui-même, cabinet à ses côtés.
- **Les libellés nomment des tiers, et pour un praticien parfois un patient** — celui qui règle par
  virement. Ce n'est pas nouveau : un relevé déposé en CSV ou en PDF importe les mêmes libellés depuis
  le début, et la connexion n'y ajoute rien. Mais le §4, qui situe les données de patients dans les
  FICHIERS et non dans les tables, ne compte pas `lignes_bancaires.libelle` : à remesurer au premier
  dossier réel, sans rouvrir le §8.7 pour autant — un nom de payeur n'est pas un bordereau.
- **Retirer la connexion referme l'accord chez la banque**, puis efface la ligne. Si la banque ne
  répond pas, l'écran le dit et propose de retirer quand même : l'accord expire alors de lui-même, à
  sa date, et plus rien dans l'application ne permet de s'en servir.

### 8.9 — Les devis du client : qui en répond, et combien de temps *(questions au cabinet, 10/10/2026)*

L'étape P5 de l'espace client (préparée le 10/10/2026, en production depuis le 05/11/2026) range dans l'application les devis que le client adresse à ses
propres clients. Trois questions se posent avant l'application, et aucune ne se tranche dans le code :

- **Qui est responsable de ces données ?** Un devis nomme le client du client — un particulier, parfois. Quand le
  client établit ses devis lui-même dans l'application, c'est LUI qui décide pourquoi et comment ces données sont
  traitées : il en serait le responsable, et le cabinet (qui lui fournit l'outil) son sous-traitant pour cette part —
  ce qui appelle un contrat au sens de l'article 28 — la conception de l'espace client le recommande dans la lettre de
  mission (question EC-Q2, sans réponse au 10/10/2026). Hypothèse retenue en attendant : la recommandation ; rien ne
  s'écrit dans le code, et le premier devis réel attend la réponse.
- **Combien de temps les garder ?** Aucun texte ne fixe la durée de conservation d'un devis. Un devis REFUSÉ ou EXPIRÉ
  ne nomme qu'un prospect : le référentiel de la CNIL sur la gestion des activités commerciales retient trois ans
  après le dernier contact (repris de la conception de l'espace client) ; un devis ACCEPTÉ fait partie du contrat et
  accompagne la facture qui en est tirée, que le livre des procédures fiscales fait garder dix ans (art. L102 B, version du 01/01/2027, §5). Aucune purge
  n'existe ; la décider, c'est choisir ces durées.
- **Aucun devis de soins.** L'information écrite préalable qu'un professionnel de santé remet à un patient (arrêté du
  30 mai 2018) nomme un patient et a son propre modèle : elle n'entre pas dans l'application, comme les bordereaux
  (§8.7). La consigne aux clients le dira ; le code ne le distingue pas.
