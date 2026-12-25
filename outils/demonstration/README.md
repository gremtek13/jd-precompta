# Le dossier de démonstration

Deux chemins, pour deux usages. **Le script à coller** (02/12/2026, pour la rencontre de janvier 2027 avec un autre cabinet) :
un dossier « Démonstration » dont l'exercice 2025 est **validé** et 2026 tenu jusqu'au 30 novembre, écrit par les fonctions de
l'application, et les fichiers d'une démonstration en direct ; son déroulé : `DEROULE.md`. **Le fichier de sauvegarde**
(16/11/2026, plus bas) : un dossier non validé que le super-administrateur restaure d'un clic, pour se familiariser.

## Le script à coller (`demonstration.sql`)

Un praticien de santé **fictif** (un masseur-kinésithérapeute, code NAF 86.90E), BNC en trésorerie, exonéré de TVA, ventes par
les factures. Tiré de la répétition (`src/test/repetitionTiree.ts`, graines 20251 et 20262), les fournisseurs inventés
(`fichiers.mts`), aucun patient nommé. Récit : HISTORIQUE.md, « 02/12/2026 — LE DOSSIER DE DÉMONSTRATION EN PRODUCTION ».

**Ce que le cabinet fait** (cinq minutes) :

1. Ouvrir `demonstration.sql` (sur GitHub, « Raw ») et tout copier ; dans Supabase, projet jd-precompta, « SQL Editor »,
   « New query », coller.
2. À la ligne `-- PARAMÈTRE`, remplacer `ADRESSE DU CHEF DU CABINET` par l'adresse de connexion du chef du cabinet qui
   recevra le dossier (entre les apostrophes). Rien d'autre ne se modifie. Depuis que la base tient la date de dépôt
   (préparée 64), seul un chef qui est aussi super-administrateur garde la date de dépôt des pièces du script ; pour un autre,
   les 122 pièces se disent toutes déposées au jour du collage (aucun chiffre n'en dépend).
3. « Run ». Moins d'une minute. Le message final dit le nombre de pièces, de mouvements, de factures et d'écritures.
   Un refus (adresse non remplacée ou inconnue, dossier déjà là, catégories communes absentes) n'écrit rien.
4. Le jour de la démonstration : les fichiers de `fichiers/` sur l'ordinateur (relevé de décembre en CSV et en OFX, celui de
   janvier 2027 en CSV, six
   factures de fournisseurs en PDF, l'export des paiements de l'assurance maladie de décembre, et deux bordereaux de
   télétransmission fictifs en un PDF, tirés des lignes de cet export par `bordereaux.mts` — DEMO5 —, que
   `node outils/demonstration/lancer.mjs bordereaux` réécrit seul, sans réplique).

**Le jeu rendu vraisemblable** (DEMO-VRAI, 19/12/2026, `annees.mts`, bloc « LE JEU RENDU VRAISEMBLABLE ») : les acomptes de
l'Urssaf constants (245 € par mois en 2025, 255 € en 2026, la CSG-CRDS à la part de l'estimation) et la régularisation de
l'année d'avant le 20 novembre (96 € de 2024, puis les 123 € de 2025 que l'estimation de 2025 dit à payer) ; la CARPIMKO au
niveau estimé, en dix mensualités de 651,90 €, le 10 de janvier à octobre ; une CFE chaque année (412 €, puis 427 €), sous une catégorie du dossier au
635110, ligne 12 de la 2035 (JY), payée en ligne le 18 novembre ; l'assurance de responsabilité civile professionnelle
(« Assurance »), la cotisation ordinale (« Cotisations professionnelles », une catégorie du dossier au 628100, en BM et dans sa
case « dont » BY), le téléphone et le logiciel du cabinet (« Autre »), chacun une pièce rapprochée de son prélèvement ; une quittance pour chaque loyer de 2025 et de janvier à novembre 2026 (le loyer de 2026 révisé, 821,18 €) ; la
balance reprise portée au 101000 « Capital individuel », au crédit, la trésorerie de fin 2024 relevée de 9 000 € (le relevé de
2025 ne passe plus sous zéro). Le relevé de décembre 2026, importé en séance, n'a ni quittance, ni charge courante. La
relecture du 19/12/2026 a mis chaque prélèvement et chaque virement un jour d'ouverture de TARGET (ni samedi, ni dimanche, ni
1er janvier, Vendredi saint, lundi de Pâques, 1er mai, 25 et 26 décembre ; `jourOuvre`), l'encaissement d'une facture suivant
son crédit ; une carte et un versement d'espèces gardent leur jour. Elle a aussi posé des frais de tenue de compte fixes (7,80 €
par mois en 2025, 7,90 € en 2026), libellé un virement de patient « VIR SEPA RECU /MOTIF SEANCES KINE » (celui de la facture de
décembre 2025 restée due cite son numéro), le paiement de la CFE « PRLV SEPA DGFIP IMPOT CFE <année> », et saisi l'acompte de
l'Urssaf de décembre 2026 (05/12, 255 €), que le prélèvement du relevé de décembre, importé en séance, rapproche. La 2035 de
2025 : AA 58 850,05 €, CP 27 794,12 € (les frais, 2 centimes de plus), BY 298 €.

**Recoller ce jeu à la place de l'ancien** : le dossier déjà collé en production est l'ancien jeu (2025 validé). Le retirer comme
ci-dessous (super-administrateur, « Supprimer ce dossier définitivement »), puis coller le nouveau `demonstration.sql` ; le
script refuse tant que l'ancien existe (« le dossier « Démonstration » existe déjà ; supprimez-le depuis l'application avant de
le recréer », rien d'écrit). La suppression emporte l'accès client de démonstration rattaché au dossier : le recréer la veille,
comme DEROULE.md, § 0, le dit.

**Le retirer** : connecté comme **super-administrateur**, onglet « Informations du dossier », carte « Zone dangereuse »,
« Supprimer ce dossier définitivement », puis taper `Démonstration`. Aucune instruction SQL de suppression n'est fournie, ni
nécessaire : la suppression d'un dossier est une des deux sorties qu'un exercice validé admet. Depuis le 04/12/2026 (291,
`depart_du_client`, INAL5), la base la refuse au chef du cabinet tant que le paquet d'archive de chaque exercice validé n'a pas
été téléchargé, et celui de 2025 ne se télécharge pas ici (aucune pièce n'a de fichier ; le paquet refuse un original
illisible) : seul le super-administrateur retire le dossier. Le coller donc, de préférence, pour le cabinet dont le chef est
aussi le super-administrateur. Un nouveau collage le recrée tel quel (le script
refuse tant qu'un dossier « Démonstration » existe). **Après une répétition, le retirer et le recoller** (DEMO5-Q2 (A)) : la
partie en direct ne se rejoue pas deux fois — les paiements de l'assurance maladie déjà importés sont refusés (« rien de neuf »)
et leur import, associé aux crédits, ne se retire plus ; un lot du facturé déjà importé est refusé ; le relevé de décembre et
les six PDF sont des doublons (DEROULE.md, § 0).

**Ce que le dossier porte** : 2025 validé **et clôturé**, son FEC à vingt-deux champs figés avec lui (le drapeau
`CHAMPS_BNC_EXPORTES` levé, 04/12/2026) (47 factures et leurs encaissements, 192 mouvements écrits un à un par
leur fonction, la caisse, l'emprunt, les échéances Urssaf et CARPIMKO, l'assurance maladie importée et associée, un bien acheté
et un bien repris amortis, le forfait kilométrique ; 2035 : recettes 58 850,05 €, résultat 27 794,12 € ; la clôture posée par
le geste de l'écran, DEMO2-Q9 (A), sans texte lu à purger : la Clôture de 2025 n'offre plus que « ↻ Effacer les textes lus devenus inutiles ») ;
2026 jusqu'au 30 novembre, avec, voulus pour la démonstration : trois mouvements à traiter en novembre (un crédit de
l'assurance maladie à associer, le débit d'une pièce validée — le rapprochement proposé —, des frais bancaires), deux pièces à
valider dont un doublon probable, une facture échue impayée (M2026-0040), un appel Urssaf de février 2027 saisi d'avance, des
seuils d'alerte du chiffre d'affaires à 5 % (au 3ᵉ trimestre, le trimestre seul se compare, −2,0 %, sans seuil atteint, donc rien n'est dit à l'écran ; le
cumul et les douze mois glissants ne se comparent pas, le relevé contrôlé de juin 2025 manquant — l'année tirée importe mars
deux fois et pas juin — et celui de la fin de 2024 aussi ; en janvier 2027, « en attente » tant que les crédits de novembre et
de décembre ne sont pas tous classés), les dotations de 2026 non écrites ; et, pour que l'estimation des cotisations de 2026
se montre (DEMO2-Q3 (A)) : le début d'activité au 01/03/2019 et l'ACRE « non » posés par
`enregistrer_parametres_des_cotisations`, le volet social de 2026 (auxiliaire médical, donc la CARPIMKO ; honoraires
conventionnés : 90 % des recettes de 2026 au 30 novembre, arrondis à l'euro inférieur), et celui de 2025, sur la même règle
(90 % de AA de 2025), pour que l'estimation de 2025 ne dise plus « Choisissez la profession » : posé après la validation,
il n'entre ni dans l'empreinte ni dans l'instantané. La facture de décembre 2025 restée due au 31/12 (M2025-0046) est réglée
par un virement du 09/01/2026, encaissé et écrit en 2026 (rien ne change en 2025, validé). Les pièces portent un nom de fichier
fictif qui dit ce qu'elles sont (« facture-hygiene-plus-2026-08-02.pdf », « photo-ticket-… » pour le doublon, DEMO2-Q1 (A)).
Ajoutés le 04/12/2026 (DEMO3, `annees.mts` et l'étape 4m du script) : quatre notes d'honoraires de 2026 sous « Honoraires »
(622600), payées par virements rapprochés — 3 000 € à « Ergonome Conseil Imaginaire », au-delà du seuil de la DAS2, 450 € à
« Formation Gestes Fictive », sous lui ; une amende « PRLV ANTAI AMENDE » (135 €, « Autre ») ; onze versements mensuels « PRLV
ASS VIE FICTIVE » (100 €, « Assurance ») ; une fiche client entreprise au SIREN fictif 111 111 118, deux devis (l'un accepté,
d'où la facture M2026-0048 du 30/11/2026, due le 29/01/2027 ; l'autre en attente) ; et `fichiers/releve-2027-01.csv`, du 01/01
au 12/01/2027, raccordé au solde du 31/12/2026 (30 558,82 €), portant « REMISE CHEQUES N 12 » le 05/01/2027, à importer en
séance. Le relevé de décembre (`fichiers/`) sépare les deux parts de l'assurance maladie : la CPAM ne verse que l'obligatoire, une
mutuelle fictive la complémentaire, quatre jours après la journée (DEMO2-Q5 (A)) ; le solde de fin d'année est inchangé. Joué
à l'écran : `outils/captures/demonstration.mjs` (DEROULE.md, dernière section). Ajoutés le 10/12/2026 (DEMO-1210G, `annees.mts`
et les étapes 4h2, 4n et 4o du script ; DEROULE.md, 6.8), en 2026 seulement : la part personnelle de la facture d'énergie du
06/02/2026 (usage mixte, 75 % professionnels, `poser_part_d_usage_mixte`, avant « Générer ») ; la facture M2026-0049 à
l'entreprise cliente, une ligne remisée de 24 € et son motif ; la mise au rebut de la table reprise le 15/10/2026 (une ligne de
`sorties_d_immobilisations` à identifiant fixe, puis `ecrire_sortie_d_immobilisation`). Ajoutée le 12/12/2026 (l'étape 4p, le
dernier geste) : la première année tenue, 2025 (`dossiers.premiere_annee_tenue`, 284), que la Vue d'ensemble réclame depuis ce
jour (« Première année tenue non dite ») ; un dossier collé avant la reçoit par la carte « Première année tenue » de l'onglet
Informations (DEROULE.md, « La veille »). **Un script s'écrit pour un schéma** :
celui généré sur une base à 311 migrations échouait sur une base à 314 (`demo_retrouver` reconnaît les lignes du brouillon par toutes
leurs colonnes, et la 312 en ajoute une, `sortie_id`). Depuis le 25/12/2026, le script NOMME les colonnes du brouillon qu'il
connaît (le cinquième argument de `demo_retrouver`, relevé dans le catalogue de la réplique) : une colonne posée depuis par une
migration n'entre dans la clé que remplie (ni nulle, ni à son défaut), une colonne connue absente arrête tout (« la table … n'a
plus la ou les colonnes … que le script attend »). Il se colle donc après les préparées qui ajoutent une colonne vide au
brouillon (13, 14, 15, 69 : essayé seule après chacune et après toute la chaîne) ; une colonne neuve REMPLIE sur ses lignes, ou
une valeur changée, le refusent toujours, et demandent de le régénérer.

**Ce qu'il ne porte pas** : aucun fichier de pièce (le script n'écrit que la base ; « Aperçu indisponible. », dit en séance —
DEMO-Q1 (A)), aucun accès client, aucune connexion de banque ni de plateforme. **La clé d'un fichier absent** : chaque pièce a
sa clé de stockage propre, à la forme de PATIENT-Q2 (`<dossier>/<horodatage>-<32 hex>.pdf`, les 32 caractères tirés de son
identifiant), qu'aucun fichier ne porte ; jusqu'au 02/12/2026, `piece-N.pdf` se partageait entre 2025 et 2026. **L'empreinte d'un fichier absent** : chaque pièce
porte pour `storage_hash` le SHA-256 du texte « jd-precompta, dossier de démonstration, fichier absent : pièce <identifiant> »,
et la balance reprise celui de « … : balance reprise au 01/01/2025 » — la forme d'une empreinte, unique, la même à chaque
génération, qu'aucun fichier ne porte. La PieceRef du FEC (« AAAAMMJJ » et ses huit premiers caractères) et la piste d'audit la
lisent comme celle d'un dépôt réel ; aucune PieceRef n'est en double (l'outil le vérifie avant d'écrire). Jusqu'au 02/12/2026,
« demonstration-0000000000NN » n'en avait pas la forme : toutes les PieceRef finissaient par `de300000` (EXPDEMO).

**Comment il est fait.** `script.mts` joue l'année sur une RÉPLIQUE par les fonctions de l'application, sous le chef d'un
cabinet jetable, et enregistre chaque geste accepté (un refus arrête tout). Le script les rejoue dans le même ordre, dans une
transaction, sous le chef du cabinet du paramètre (`set_config('role', 'authenticated')` et les revendications de son jeton,
le temps de chaque geste seulement). Les identifiants que la base tire diffèrent d'une base à l'autre : le script les porte en
**jetons** (`dddddddd-…`), remplacés au moment de jouer, et reconnaît les lignes nouvelles de six tables par une clé relevée
sur la réplique (`pg_temp.demo_retrouver` : une ligne de trop ou de moins arrête tout). Les identifiants que l'outil pose sont
fixes (`de300000-0000-4000-8…`). Le test `src/lib/scriptDeDemonstration.test.ts` garde l'empreinte du manifeste, l'absence de
suppression, d'adresse électronique et de tout autre identifiant.

```bash
# une copie de la réplique portée à la production (291 au 04/12/2026), démarrée sur un port à soi (une exécution précédente sur
# la même copie y est retirée par un super-administrateur de la réplique) :
node outils/demonstration/lancer.mjs script "postgresql://postgres@localhost/mere?host=<socket>&port=<port>"
# puis une AUTRE copie neuve (la génération laisse son dossier) :
node outils/demonstration/lancer.mjs preuve "postgresql://postgres@localhost/mere?host=<socket>&port=<port>"
```

`preuve.mts` colle le script d'un bloc (`psql -1`, sous `postgres`, comme l'éditeur SQL), le recolle (refusé), puis vérifie :
`verifier_exercice_valide`, la 2035 de 2025 recalculée contre l'instantané validé et contre les écritures, le FEC relu des
colonnes figées et son export ACD, le FEC jugé par `outils/fec/controleur.mjs` (sans aucune fonction de l'application) et
confronté à la 2035 et au relevé du 31/12, la Balance (706…) contre AA, aucune PieceRef en double, l'écran de Clôture de 2026,
l'exercice clôturé, l'estimation des cotisations de 2026 refaite comme l'écran la fait, l'alerte (chaque période et son
verdict), les fichiers relus par les modules d'import, la sauvegarde du dossier, sa suppression refusée au chef (le paquet
d'archive de 2025, INAL5) puis faite par un super-administrateur, et sa restauration par lui.

**Ce qu'un expert-comptable ouvrira** (02/12/2026) : sur la copie où la preuve a collé le script, `node outils/fec/lancer.mjs
demonstration "<adresse>" <dossier hors du dépôt>` écrit, par les fonctions des écrans, le FEC 2025 (22 champs, relus des colonnes figées), le FEC 2026
en cours, l'export ACD et son archive, la piste d'audit et le PDF de la 2035 ; `node outils/fec/controleur.mjs fec|acd|confronter …`
les juge sans aucune fonction de l'application (article A47 A-1, Windows-1252, archive, 2035 et relevé du 31/12). Le FEC s'appelle
`123456782FEC20251231.txt` : le dossier porte le SIRET fictif des jeux d'essai (`12345678200010`, valide à la clé de Luhn),
posé à sa création, avant toute facture — il entre dans l'émetteur figé des factures et l'en-tête de l'instantané de la 2035
(EXPDEMO-Q1 ; avant, `A_COMPLETERFEC20251231.txt`). Depuis le 04/12/2026 (DEMO10), son identité est entière, fictive, posée à
sa création comme la carte « Identité du dossier » la pose : l'adresse « 12 rue des Exemples, 99999 Ville-Fictive », la forme d'un
entrepreneur individuel (1000) et la dénomination « Camille Démonstration EI » — chaque facture validée les fige (avant, aucune
n'imprimait l'adresse de l'émetteur), et la 2035-SD porte l'« Adresse du déclarant » ; `preuve.mts` le vérifie.

## Le fichier de sauvegarde (16/11/2026)

Un dossier **fictif** complet — un infirmier libéral, BNC en trésorerie, exonéré de TVA, l'année 2025 entière et 2026
jusqu'à la mi-novembre — livré comme un **fichier de sauvegarde** que le super-administrateur restaure d'un clic depuis
l'application (« Comptes master », en bas : « Restaurer une sauvegarde »). Rien ne s'écrit en production par SQL : la
restauration de l'écran est le chemin que les gardes de la base admettent. Demande du cabinet du 16/11/2026 ; récit dans
HISTORIQUE.md (« 16/11/2026 — LE DOSSIER DE DÉMONSTRATION »).

- La composition : `src/test/dossierDeDemonstration.ts` (déterministe, aucun tirage : deux compositions rendent le même
  fichier à l'octet ; les écritures sont celles des vrais moteurs, l'enchaînement de `src/test/fecFictif.ts`).
- Le test : `src/lib/dossierDeDemonstration.test.ts` (le lecteur de l'écran accepte le fichier, rien que la restauration
  refuserait, les points de la Vue d'ensemble voulus et eux seuls, la 2035 de 2025 qui concorde, 2025 validable).
- Le fichier **ne se commite pas** (l'outil refuse un dossier de sortie dans le dépôt).

## Écrire le fichier

```bash
node outils/demonstration/lancer.mjs <dossier hors du dépôt> <identifiant du cabinet>
```

L'identifiant est celui du cabinet qui recevra le dossier (`cabinets.id`) : la sauvegarde ne porte pas la ligne du
cabinet, et la restauration refuse, avant toute écriture, un cabinet absent de la base. L'outil relit le fichier par
`lireSauvegarde` avant de l'écrire, et dit son chemin, sa taille et son SHA-256.

## Ce que le dossier porte

| | |
|---|---|
| Relevés | 21 relevés mensuels contrôlés (2025 ; 2026 de janvier à octobre **sauf juillet**, volontairement absent) |
| Mouvements | 211 : 186 rapprochés, 21 virements au compte personnel ignorés, **4 à rapprocher** (octobre et septembre 2026) |
| Pièces | 35 : 31 validées (dont 2 notes d'honoraires de vente et l'appareil immobilisé), **4 à valider** (une à faible confiance, un doublon probable) |
| Cotisations | 28 échéances (Urssaf mensuelle, CARPIMKO semestrielle, une régularisation) ; 26 rapprochées — juillet et novembre 2026 non |
| Caisse | 24 opérations : 22 recettes en espèces, un achat payé en espèces, un prélèvement de l'exploitant ; 5 versements en banque |
| Inventaire | un électrocardiographe amorti sur 5 ans (dotation 2025 écrite), un véhicule au barème en 2025 (forfait écrit) et en 2026 |
| Écritures | 490 au brouillon (287 en 2025, 203 en 2026), aucune validée ; une balance reprise au 01/01/2025 (banque 6 000,00) |
| Cotisations (paramètres) | début d'activité au 01/03/2019, ACRE dite « non » pour 2025 et 2026 |

Les points de la Vue d'ensemble au 16/11/2026 : la rupture de la suite des soldes (juillet absent) et sa suite — l'achat de
juillet validé dont le montant n'est dans aucun mouvement (« erreur ») ; sans paiement, il n'a pas d'écriture, « Générer »
attendant son paiement (DEMO2-Q4 (A)) —, le doublon probable, la pièce à faible confiance, les quatre mouvements à
rapprocher. 2025 est muette, sa 2035 se calcule (recettes 77 835,00, résultat 50 864,25) et concorde avec les écritures ;
elle se validerait sans préalable.

Ce qu'il ne porte pas : aucun exercice validé, aucune connexion (banque, plateforme), aucun accès client, aucun compte
utilisateur, aucune facture émise (dans un dossier non basculé, une facture validée n'est pas la source de sa vente ; en
restaurer une demanderait d'imiter ses mentions figées, sa série et son exemplaire — le cabinet en crée lui-même), aucun
**fichier** de pièce : une sauvegarde porte les lignes, pas le stockage ; la fiche d'une pièce dit « Aperçu indisponible. »
et sa relecture « Impossible de récupérer le fichier existant. ». Ni la table `categories` : les catégories citées sont
cinq catégories communes de la production (les identifiants relevés le 08/11/2026), que la restauration **vérifie avant
toute écriture** comme références externes ; une catégorie inconnue de la base refuse tout, jamais une catégorie commune
créée pour tous les cabinets. Les horodatages précèdent tous l'instant du fichier (16/11/2026 08:00 UTC) : les gardes ne
laissent passer une insertion de restauration que datée d'avant `now()`.

## L'éprouver sur une réplique

Sur une copie de la réplique portée à la production du jour, les cinq catégories communes posées à leurs identifiants de
production, le fichier écrit pour le cabinet de la réplique :

```bash
node outils/demonstration/lancer.mjs replique sql <sauvegarde.json> <uid d'un super-administrateur> > restaurer.sql
psql … -f restaurer.sql                       # une instruction par lot, sous le rôle authenticated
node outils/demonstration/lancer.mjs replique relire <sauvegarde.json> <uid> > relire.sql
psql … -At -f relire.sql > relu.json
node outils/demonstration/lancer.mjs replique controler <sauvegarde.json> relu.json
```

`sql` rejoue les refus d'avant écriture, `planReinsertion` et `lotsDEcriture` de l'écran, chaque lot écrit comme
PostgREST l'écrit ; `controler` compare les lignes relues à la sauvegarde puis rejoue sur elles la Vue d'ensemble, la 2035
de 2025, sa concordance et les préalables de la validation.

## Retirer le dossier

Onglet « Informations » du dossier, carte « Zone dangereuse », « Supprimer ce dossier définitivement », puis taper le nom
`Dossier fictif de démonstration` (sans ponctuation, pour un iPhone). La base emporte tout en cascade ; aucune catégorie
commune n'est touchée. Restaurer de nouveau le fichier redonne le dossier tel qu'au premier jour.

## Constaté à la restauration en production (16/11/2026)

Le fichier ne porte pas les natures d'immobilisation communes (`dossier_id` nul), qu'une vraie sauvegarde embarque
(accès `partage`). La relecture les lit donc « en trop » : l'écran dit « Restauration terminée mais INCOMPLÈTE : 8
écart(s) », alors que le dossier est entier (compté en base : 35 pièces, 211 mouvements, 491 écritures). Ce n'est pas
un défaut de la relecture : c'est ce fichier qui diffère d'une sauvegarde. La copie de la réplique n'avait aucune
nature commune, d'où l'essai sans écart. À faire si le fichier est refait : y joindre les natures communes lues en
production, que la restauration laisse telles quelles.
