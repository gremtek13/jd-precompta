# La démonstration en vingt minutes

Le dossier « Démonstration » (un praticien de santé **fictif**, BNC en trésorerie, exonéré de TVA, ventes par les factures),
écrit en production par `demonstration.sql` (README.md, « Le script à coller »). L'ordre suit l'offre du 17/11/2026 :
précomptabilité, plateforme agréée, assurance maladie, envoi vers le logiciel de l'expert-comptable ; puis l'espace du
praticien sur téléphone. Les fichiers de la partie « en direct » sont dans `fichiers/` : les avoir sur l'ordinateur de la
démonstration (une clé, ou téléchargés depuis le dépôt).

À dire d'emblée : **tout est fictif** — les fournisseurs sont inventés, aucun patient n'est nommé ; les soins ne sont que des
agrégats par journée. Les pièces de 2025 et 2026 n'ont pas de fichier (le script n'écrit que la base) : leur fiche dit
« Aperçu indisponible. » ; les six pièces de décembre, elles, se déposent sous les yeux de l'interlocuteur.

## 0. Avant la séance (cinq minutes, la veille)

- Se connecter comme chef du cabinet ; ouvrir le dossier « Démonstration » ; vérifier que la Vue d'ensemble s'affiche.
- Si la séance a lieu **après le 31 décembre 2026** : l'alerte du chiffre d'affaires porte sur le 4ᵉ trimestre, et attend le
  relevé de décembre (« en attente ») ; elle apparaîtra au moment 2.3, une fois le relevé importé et ses crédits traités.
- Un accès client de démonstration pour la partie téléphone (onglet « Accès client », une adresse fictive que le cabinet
  contrôle, cases « Banque » et « Ventes ») : à créer la veille, pas pendant la séance.

## 1. Précomptabilité (sept minutes)

1. **Tableau de bord du cabinet** (accueil) : le dossier « Démonstration » parmi les dossiers ; dire « chaque dossier montre ce
   qui l'attend ». S'il y a la ligne de l'alerte du chiffre d'affaires, la montrer d'un mot (on y revient en 2.3).
2. **Vue d'ensemble** du dossier : les points à traiter — trois mouvements à traiter en novembre, deux pièces à valider (dont
   un doublon probable), une facture en retard. Dire : « l'application ne valide rien seule ; elle dit ce qui manque ».
3. **Banque** (janvier à novembre 2026 importés, un relevé par mois contrôlé par son solde) : ouvrir le débit
   « CB PHARMADEMO 15 » du 21/11 → la fiche **propose** la pièce de Pharmadémo, en disant les signaux (montant, date,
   fournisseur) ; cliquer « Associer ». Dire : « la proposition se justifie, le clic écrit ».
4. **Importer le relevé de décembre en direct** : Banque → importer `fichiers/releve-2026-12.csv` (ou l'OFX) ; l'aperçu
   montre les mouvements signés et le contrôle du solde (le solde d'ouverture = celui de novembre en base) ; importer.
5. **Justificatifs** → déposer les six PDF `fichiers/facture-*.pdf` : la lecture (OCR) cite le fournisseur, la date et les
   montants ; les pièces arrivent « à valider ». Valider la sélection (la phrase dit ce qui part). Revenir à Banque : les
   débits de décembre « CB MEDIFOURNI FICTIF »… proposent chacun sa pièce.
6. **Justificatifs** : les deux pièces à valider de 2026 — dont le doublon probable, que l'écran signale — et la
   **Caisse** (les recettes en espèces du mois, une pièce payée par la caisse).
7. **Écritures** : « Générer les écritures » des pièces nouvellement validées ; montrer le brouillon et la Balance.

## 2. Facturation, plateforme agréée, assurance maladie (six minutes)

1. **Factures émises** : la série M2026-…, une facture validée et figée ; la facture **en retard** (M2026-0040, échue le
   22/10/2026) et le geste de relance (l'e-mail ne part que sur un clic ; ne pas l'envoyer pendant la séance, l'adresse
   d'un « Particulier » fictif n'existe pas). Dire : « une facture validée ne se modifie plus : un avoir, puis une nouvelle ».
2. **Plateforme agréée** : dans « Informations du dossier », la carte « Facture électronique » et l'adresse de réception ;
   dire ce qui est prêt (le CII, le dépôt sur la plateforme du client, la réception, le cycle de vie) et ce qui ne se montre
   pas en direct (voir plus bas : aucune plateforme réelle n'est reliée à ce dossier).
3. **L'assurance maladie** : Banque → section « Paiements de l'assurance maladie » : importer
   `fichiers/paiements-assurance-maladie-2026-12.csv` ; régler les colonnes (journée : « Journée comptable » ; part
   obligatoire : montant « Part obligatoire », régime « Régime », caisse « Caisse », statut « Statut » ; part complémentaire :
   montant « Part complémentaire », statut « Statut ») ; l'écran montre les agrégats AVANT le clic (trois : deux journées,
   une part complémentaire) — aucun nom, aucun numéro de facture. Puis ouvrir le crédit « VIR CPAM 751 261116 » du 18/11 :
   la fiche propose les paiements de sa journée ; associer, puis affecter la recette. Faire de même pour un crédit CPAM de
   décembre. Montrer « ce que l'assurance maladie doit » (le dû contre le payé, estimé).
4. Si l'alerte du chiffre d'affaires est affichée (Vue d'ensemble, carte « Variation du chiffre d'affaires ») : la lire
   (« des mots neutres, jamais un conseil »), et « Vue avec le client ».

## 3. L'envoi vers le logiciel de l'expert-comptable (quatre minutes)

1. **Clôture**, exercice **2025** : validé ; la 2035 de 2025 (recettes 58 850,05 €, résultat 26 570,27 €), son PDF, la
   concordance avec les écritures. Dire : « l'exercice validé est figé en base, son empreinte se vérifie ».
2. **Écritures**, exercice 2025 : télécharger le **FEC** (415 lignes, 188 écritures), puis l'**export vers un logiciel
   comptable**, profil ACD (le FEC remis en forme, Windows-1252, et les justificatifs en ZIP sous leur référence). Dire :
   « l'expert-comptable importe ce fichier ; rien ne change au FEC ».
3. **Clôture**, exercice **2026** : les préalables de la validation, dits avant le clic — l'exercice en cours, les
   mouvements et pièces à traiter, les dotations de fin d'année à écrire. Dire : « on sait toujours ce qui retient ».

## 4. L'espace du praticien, sur téléphone (trois minutes)

Se connecter sur le téléphone avec l'accès client de démonstration (créé la veille) :

1. L'accueil : le solde du compte et sa courbe (« Banque »), les tuiles.
2. **Mes pièces** : déposer une photo de ticket (une pièce arrive « à valider » chez le cabinet).
3. **Ma banque** → « Mon année » et « Comparer les années » (2025 contre 2026).
4. **Mes ventes › Factures** : la facture en retard, vue par le praticien ; **Mon échéancier** : l'appel Urssaf de février 2027
   saisi d'avance, la 2035 de mai.

## Ce qui N'EST PAS montrable aujourd'hui, et ce qui le débloquerait

| Ce qui manque | Pourquoi | Ce qui le débloquerait |
|---|---|---|
| L'aperçu des pièces de 2025 et 2026 | Le script n'écrit que la base ; le stockage ne se remplit que par un dépôt | Déposer des PDF par l'écran (question DEMO-Q1) |
| Un dépôt ou une réception réels sur une plateforme agréée | Aucune plateforme réelle n'a encore été appelée ; Super PDP en bac à sable, l'essai réel attend le cabinet | L'essai réel sur le bac à sable de Super PDP, puis la plateforme d'un client |
| La connexion bancaire automatique | Enable Banking en bac à sable ; prestataire définitif sur devis | Le contrat du prestataire (ligne 24) |
| La télédéclaration de la TVA | Partenaire EDI non branché (Teledec attend de voir l'application) | L'API du partenaire (ligne 28) |
| Le profil Cegid Quadra et le TRA de l'export | Drapeaux `PROFIL_QUADRA_OFFERT` et `PROFIL_TRA_OFFERT` baissés | Un essai d'import réel chez l'expert-comptable |
| Les saisies de la 2035 (CC, CL, DE…) à l'écran | `SAISIES_2035_EXPORTEES` baissé jusqu'à la 2035 déposée | La 2035 de 2025 déposée (2035S3-Q3) |
| L'import du facturé (bordereaux) avec une vraie page | Le gabarit attend un premier bordereau réel | Un premier import réel (BOR6, BOR7) |
| L'export NOEMIE brut (576/580) | Arrêté : le cahier public n'en cède aucun droit (NOE2-Q1) | Une source dont les conditions permettent l'exploitation |
| L'inventaire, la liasse 2033, l'impôt sur les sociétés | Hors BNC ; migrations préparées, drapeaux baissés | INV8 (mise en production), LIA… |
| La facture à un client établi hors de France | `FACTURE_INTERNATIONALE_EXPORTEE` baissé, migration e7a préparée | Le collage d'e7a |
| Les exercices décalés | EXD2 préparée, à coller avec EXD3 | Le collage d'EXD2 et EXD3 |
| Le départ d'un client (conservation dix ans) | `depart_du_client` préparée, drapeau baissé | Le collage d'INAL5 |
| La double authentification EXIGÉE | Second temps préparé, pas appliqué | Le collage de `deux_facteurs_exiges` |
| L'assistant IA | Montrable, mais chaque question se paie et part vers Bedrock | Le montrer seulement si le cabinet le veut (une question au plus) |
