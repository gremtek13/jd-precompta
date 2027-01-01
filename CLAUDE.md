# CLAUDE.md — jd-precompta

Documentation durable du projet : son état et les règles qui le gouvernent, à tenir à jour au fil des évolutions.

**Ce fichier est rechargé en entier à chaque reprise de la mémoire de travail, des dizaines de fois par jour : chaque
ligne s'y paie autant de fois.** Il a été réduit deux fois à la demande du cabinet : le 08/10/2026 (863 000 caractères,
dont 81 % de récits de débogage, environ 475 000 tokens par reprise), puis le 18/10/2026 (228 000 caractères, 107 000
tokens par reprise). Les textes d'avant sont dans **HISTORIQUE.md**, que rien ne charge automatiquement — le second sous
l'entrée « CLAUDE.MD RÉDUIT UNE SECONDE FOIS : LE TEXTE D'AVANT », et les trois entrées condensées le 06/11/2026 sous
l'entrée « CLAUDE.MD CONDENSÉ : TROIS ENTRÉES D'AVANT », puis les passages condensés le 24/12/2026 sous « 24/12/2026 — CLAUDE.MD CONDENSÉ : LES PASSAGES D'AVANT », et ceux du
01/01/2027 (283 000 caractères ramenés à 211 000, ses règles vérifiées une à une) sous « 01/01/2027 — CLAUDE.MD CONDENSÉ UNE
QUATRIÈME FOIS : LES PASSAGES D'AVANT ». **Une condensation se vérifie avant d'être fusionnée** : l'ancien texte confronté au
nouveau, morceau par morceau, chaque perte relue par un vérificateur, puis remise en une ligne → « LA CONDENSATION VÉRIFIÉE ».

- Ici : l'état du projet et la règle, en quelques lignes. Le récit — comment un défaut a été trouvé et mesuré, ce que
  les mutations ont montré, les résultats négatifs à ne pas réenquêter — va dans HISTORIQUE.md (sous « Entrées
  postérieures au 08/10/2026 », daté) et dans la demande de fusion. Pas de compte de mutations, pas d'essai abandonné,
  pas de récit de session ici.
- Un renvoi `→ « … »` désigne un passage de HISTORIQUE.md : le chercher sans tenir compte de la casse, et le lire avant
  de toucher au domaine concerné. Un renvoi « voir CLAUDE.md » d'un commentaire ou d'un autre document vers un passage
  qui n'est plus ici se trouve dans HISTORIQUE.md, sous le même titre.

## Objectif et périmètre

Application de comptabilité pour cabinets comptables (multi-cabinets, multi-dossiers clients). Pour chaque dossier (=
client), le cabinet collecte les pièces, tient la comptabilité (rapprochement bancaire, écritures, validation des
exercices), prépare les déclarations (2035, CA3, volet social), suit les cotisations sociales, facture, et reçoit ou
transmet des factures électroniques (plateforme agréée du client, Super PDP).

Client historique : JD Consult (cabinet `jeremy.darnis@gmail.com`), mais l'application est multi-cabinets dès l'origine
(`cabinets`, `cabinet_admins`).

**Le but, fixé par le cabinet le 29/09/2026** : une application qui rend l'expert-comptable indépendant — sans autre
logiciel, tout centralisé ici, de la pièce à la déclaration. Pas de calendrier : le logiciel le plus complet et le plus
fiable possible, même si c'est long. Tenir la comptabilité d'autrui étant réservé aux experts-comptables inscrits à
l'Ordre, l'application est leur logiciel, ou celui d'un praticien qui tient la sienne ; un cabinet non inscrit en reste
à la précomptabilité.

**Le MVP, fixé par le cabinet le 28/10/2026** : un premier dossier BNC réel — un praticien en trésorerie —, de la pièce
à la 2035 de l'exercice 2026, avec la facturation et le relevé importé par fichier ; le dossier attendu vers la mi-janvier 2027
(la mi-décembre 2026 passée ; ce jour-là, `docs/jour-j-premier-dossier-reel.md`), la 2035 déposée en mai 2027 par
l'expert-comptable, qui importe le FEC (MVP-D5). La répétition générale rejoue son année 2025 réelle, dans le même dossier (MVP-D7),
comparée à la 2035 déposée (MVP-D6). Le praticien valide ses factures (MVP-D1) ; la caisse entre (MVP-D2), ses règles sous « La
caisse d'un BNC » (Comptabilité, plus bas) → « LA CAISSE D'UN DOSSIER BNC : LA CONCEPTION » ; le plan Pro de Supabase sauvegarde la
base chaque jour (MVP-D3 ; les fichiers du stockage n'y sont pas : le pack et la copie des fichiers les portent). La case « MVP » de la
feuille de route marque les lignes qui y comptent, souvent pour une partie, et rien d'autre ne passe avant elles → « LE MVP : UN
PREMIER DOSSIER BNC RÉEL, VERS LA MI-DÉCEMBRE 2026 ».

**La priorité, fixée par le cabinet le 17/11/2026** : l'offre « précomptabilité + plateforme agréée + assurance maladie
(NOEMIE) + envoi vers le logiciel de l'expert-comptable » pour les BNC de santé passe devant, sans abandonner le plan
initial ; un choix qui fermerait la porte aux autres professions ou aux sociétés se signale au cabinet avant d'être fait.
L'expert-comptable ne se sollicite plus : ce qui manque se cherche dans les sources publiques → « LA PRIORITÉ DU 17/11/2026 ».

## État des données (19/09/2026) — à lire avant tout chiffre

**La base ne contient que des données FICTIVES** : six dossiers (relus le 19/12/2026). `test` (`001c7ed7`, créé le 16/09/2026)
est le dossier d'essai vivant ; « Démonstration » (`de300000`, collé le 16/12/2026, 2025 validé, basculé) sert la rencontre de
janvier 2027 ; « Dossier fictif de démonstration » (`de305000`, restauré le 16/11/2026, DEMO305-Q1 ouverte) ; `deltasoins 10`
(`fa9d4123`), `2023` et `DARNIS` sont des bacs à sable abandonnés. Le client d'essai a quatre accès.

- Mesurer sur `test`, jamais sur l'ensemble des dossiers.
- Un défaut trouvé dans un ancien dossier reste un défaut du CODE, mais ne se raconte pas comme un préjudice comptable.
- RGPD.md décrit la FORME de ce que l'application stockera, pas une exposition constatée (son §4).
- Les dossiers de test se suppriment le jour où le premier dossier réel arrive, et les autorisations permanentes de la
  session se resserrent alors (décision du cabinet du 18/10/2026). Ce jour est attendu vers la mi-janvier 2027 ; les
  trois dossiers dont la plupart des fichiers de `supabase/essais/` se servent restent, `test` compris, avec le compte client
  d'essai, et le quatrième se supprime ce jour-là (MVP-D8) → « NEUF RÉPONSES DU CABINET : VF9CQ1-Q1 ET Q2, MVP-D7 ET D8,
  CAISSE-Q1 À Q4, 28.5E-Q1 ». Le resserrement est préparé (MVP-D9, 13/11/2026), branché le jour où le premier dossier réel
  arrive (MVPD9-Q2 (B)), pas avant : `outils/gardefou/lectureSeule.mjs` juge chaque requête du côté fermé (`gardefouLectureSeule.test.ts`)
  → « MVP-D9 : LE GARDE-FOU DES LECTURES SIMPLES, PRÉPARÉ, PAS BRANCHÉ ».

## Architecture actuelle

- **SPA React sur Supabase** (Postgres, Auth, Storage, Edge Functions), sans backend applicatif : la logique serveur vit
  dans les policies RLS, les fonctions SQL et les Edge Functions Deno.
- **Trois profils d'accès** : cabinet (chef de cabinet, ou membre d'équipe assigné à des dossiers) ; client (un compte
  créé par `create-client-access`, restreint à ses dossiers par `memberships` ; seuls chemins : `signInWithPassword`
  dans `Login.tsx`, et le lien « Mot de passe oublié », qui passe par `NouveauMotDePasse` avant tout autre écran) ;
  super-admin (`SuperAdminPage`). **Aucun écran ne s'affiche sans session** (`App.tsx`) : aucun chemin anonyme.
- **Routage** : `HashRouter` (react-router-dom 7), pour GitHub Pages sans réécriture serveur ; l'onglet d'un dossier
  fait partie de l'URL (`/dossiers/:id/:tab`).
- **Coque d'ordinateur en trois volets** : barre latérale (`Layout.tsx`, `BarreDossiers.tsx`), réductible (la barre
  d'onglets `DossierParcours` réapparaît alors) ; `.main` ; panneau de droite. Menu du compte et menu « … » du téléphone
  écrits une fois (`entreesDuCompte`). **Le mobile ne change pas** : barre du haut, navigation en bas. La liste des
  dossiers (`lib/listeDossiers.ts`), tronquée ou refusée, le dit ; elle ne montre que les dossiers que le cabinet ouvre
  au compte (`lib/dossiersOuverts.ts`, `admin_du_dossier`), jamais un dossier lu par un seul accès client, dont
  l'adresse directe le dit → « LA LISTE D'UN MEMBRE DE L'ÉQUIPE NE MONTRE QUE LES DOSSIERS QUE LE CABINET LUI OUVRE ».
  Côté cabinet, la barre nomme le cabinet dès que la lecture de sa charte revient, logo ou non ; avant, « JD Precompta » ; le
  client garde le nom avec le logo seul (`lib/nomDeLaCoque.ts`) → « NEUF3-Q2, Q4 ET Q5 ».
- **Le bouton « Retour »** (`lib/historiqueNavigation.ts`) : la coque note les emplacements VISITÉS depuis son montage, sous la clé du
  routeur ; « Retour » fait `navigate(-n)` vers l'entrée d'avant au chemin différent, jamais `history.length`, jamais vers
  `/retour-banque` ; absent quand rien ne précède. Barre du haut du téléphone, tête du panneau central sur ordinateur ; il ne
  consulte pas la garde du panneau → « LE BOUTON « RETOUR » DE LA COQUE, DANS LES DEUX ESPACES ».
- **Le panneau de droite** (`components/PanneauDroit.tsx`) : rendu par PORTAIL, un seul contenu désigné par son nom ;
  `fermer()` ne ferme que s'il occupe encore le volet ; vide, l'emplacement n'existe pas (`:empty`). Sous 1 280 px il se
  superpose ; sur mobile, carte flottante. **Garde de sortie** (`useGardePanneau`) : `ouvrir()` et `fermer()` la
  consultent avant qu'un AUTRE contenu prenne la place ; quitter l'onglet par la barre latérale n'est PAS couvert
  (`HashRouter` n'a pas de bloqueur).
- **Volets redimensionnables** (`lib/largeurVolets.ts`) : le panneau central garde 560 px ; une largeur n'est retenue
  qu'après un vrai glissé ; la poignée de droite vit AVANT l'emplacement (sinon `:empty` mentirait).
- **La fiche d'une pièce** (`FichePiece.tsx`) suit la liste AFFICHÉE, est clée par pièce ; une réponse pour une pièce quittée ne
  déplace rien ; « Remplacer la part » s'ouvre sur le genre et les valeurs de la part en place (`saisieDeLaPartEnPlace`), la clé de la
  section de la part est à elle → « LA FICHE D'UNE PIÈCE : LA CLÉ DE LA PART GARDÉE, « REMPLACER LA PART » SUR SON GENRE ». **Le
  rapprochement d'un mouvement** (`FicheMouvement.tsx`) justifie la pièce proposée par les signaux mesurés et dit ce que la banque ne
  confirme pas ; à égalité, aucune proposée ; l'onglet retient l'IDENTIFIANT et relit la ligne ; le choix à la main ne part qu'au clic
  sur « Associer ».
- **La fiche d'un document** (`FicheDocument.tsx`, onglet Documents administratifs) : le clic sur une ligne l'ouvre dans le volet, au
  lieu du fichier ; elle suit la liste affichée, est clée par document, n'offre que les gestes de la ligne, plus le choix du
  sous-dossier (parmi les sous-dossiers du dossier lus en entier ; tenu dans son dossier en base, pour un document comme pour une pièce,
  `sous_dossier_dans_son_dossier`),
  chacun la fonction de l'onglet, et se ferme quand son document part. L'aperçu d'un fichier, commun aux deux fiches :
  `components/ApercuDuFichier.tsx` → « LA FICHE D'UN DOCUMENT DANS LE PANNEAU DE DROITE ».
- **Les onglets d'un dossier se chargent à leur première visite** (`lazy`) : la limite et le `Suspense` entourent les seuls onglets,
  les gardes de la page restent hors du morceau ; l'onglet de l'adresse part avec la page, par la route
  (`pages/dossier/chargeursDesOnglets.ts`, seule table des imports) ; un test qui monte la page les charge d'avance
  (`src/test/ongletsDuDossier.ts`) ; les pages d'`App.tsx` de même (`pages/chargeursDesPages.ts`), celle de l'adresse demandée dès le
  rôle lu ; la coque n'importe d'un gros module que des feuilles sans import (`lib/*Drapeau.ts`, `lib/droitsAccesParDossier.ts`), le
  morceau d'entrée à 181 Ko gzip (`coqueSansModuleLourd.test.ts`) ; l'accueil du client de même, ses ventes en morceau paresseux
  (`accueilSansModuleLourd.test.ts`, suivi des imports `src/test/importsStatiques.ts`) → « LES ONGLETS D'UN DOSSIER CHARGÉS À LEUR
  PREMIÈRE VISITE ».
- **Une page ne se remonte pas d'un dossier à l'autre** (`DossierDetail` reste monté) : sous `AnneeProvider key={id}`,
  ou clé par dossier, ou gardant ce qu'il lit AVEC l'identifiant lu. Côté client, `<Outlet key>` dans la coque → « LA
  BARRE LATÉRALE A ROUVERT UNE COURSE ».
- **Hébergement** : GitHub Pages, publié par `deploy.yml` à chaque push sur `main` (Node 22, `npm test` puis
  `npm ci && npm run build`) ; domaine `compta.jdarnis.fr` (`public/CNAME`, d'où `base: '/'`). Le dépôt est PUBLIC ; son passage en
  privé est préparé, pas fait : `docs/passage-en-prive.md` (Pages payant, les minutes de test comptées, `deployer-fonction.yml` à la
  place de la ligne d'import) → « LE PASSAGE DU DÉPÔT EN PRIVÉ, PRÉPARÉ ».
- **Backend Supabase** : projet `jd-precompta`, id `mztayrhfgtsfjqighlue`, eu-west-1 — distinct de `jd-factu`.
- **Migrations** : uniquement par l'outil MCP `apply_migration`, jamais par `execute_sql`. Consulter l'état réel
  (`list_tables`, `execute_sql`) plutôt que supposer. `supabase/schema/` porte un EXPORT, pas la source de vérité. Après
  toute migration : y ajouter son fichier et rejouer les trois contrôles de `supabase/schema/README.md` (dérive, socle,
  inventaire).
- **Edge Functions** (`supabase/functions/`, Deno, déployées par MCP `deploy_edge_function` ; leurs versions et commits
  déployés : HISTORIQUE.md, la dernière entrée de redéploiement) :
  - `agent-comptable` — l'assistant IA (Bedrock) : un plafond de coût mensuel par cabinet, compté sur un journal que la fonction écrit
    seule après chaque appel au modèle (`consommations_de_l_assistant`, sans policy ni droit d'API ; jumelle
    `lib/consommationDeLAssistant.ts`), l'appel qui ne rend pas son décompte à sa borne supérieure, une tentative par appel, aucun
    appel engagé après 120 s de question (504), le plafond relu avant chaque appel de plus (402 ou 503), au tarif du profil européen
    (3,30 $ et 16,50 $ par million, liste de prix publique d'AWS) → « 28/12/2026 — LE LOT DES RÉPONSES DU 27 ET DU 28 » ;
    aucun nom de cabinet (`cabinetEnDur.test.ts`), la TVA selon `lib/statutTva.ts` (`agentComptableConsigne.test.ts`) ; devant un
    dossier basculé, elle ne ferme qu'une source des ventes illisible → « VF9C, LES POINTS ET LES OUTILS DE L'ASSISTANT » ; aucun
    client d'une pièce de vente au modèle — ni tiers, ni fichier, ni libellé —, par le seul bloc PIÈCES DE VENTE ; la ligne d'un
    crédit du relevé sous la date et le montant du mouvement, jamais qui a payé, une ligne rattachée à rien sans libellé ; un débit
    garde le sien, sauf celui qui rend ou défait l'argent d'un client, nommé de même → « VF9C-Q1, AUCUN CLIENT D'UNE PIÈCE DE VENTE AU
    MODÈLE » ; dans un dossier de santé (la
    règle de la section, copiée : `sectionAssuranceMaladieCopie.test.ts`), une pièce « autre » sans tiers ni fichier, et la ligne d'une
    pièce sur un crédit sous le mouvement → « PATIENT-Q3 ET GARD-Q2 » ; la recherche par tiers de `lister_pieces`, en santé parmi les
    achats et notes de frais seuls, dite au modèle, partout littérale (« * » refusé) → « SECU5-Q1 (B) » ; sa copie des cotisations
    jugée comme en base, au centime, sur les seules lignes propres au mouvement (`agentComptableCotisation.test.ts`).
  - `create-cabinet`, `delete-cabinet` (super-admin) ; `create-team-member`, `create-client-access` ; les trois retirent le compte
    qu'elles viennent de CRÉER, jamais un compte repris, quand l'écriture qui suit est refusée.
  - `extract-piece` — OCR (Textract) puis citation des champs ; réservée à un compte RATTACHÉ et à `receive-email` (clé secrète en
    `apikey`) ; le corps lu sous la borne de la lecture (10 Mio, 413), jamais en entier avant elle ; un plafond par compte et par jour
    de Paris (500, 429 `plafond`, 503 sans compteur, avant Textract ; `lectures_directes_d_extract_piece`) → « 02/12/2026 — EDGE-Q1,
    EDGE-Q2 ET PATIENT-Q2 ». L'échéancier d'un avis lit ses dates à venir (`dateDuCalendrier`, `edgeEcheancierDUnAvis.test.ts`) ; il ne
    propose ni total, ni solde, ni date limite, ni date d'édition : le libellé lu sur la ligne de la date, le reste à payer de l'Urssaf
    nul ou négatif tu, deux années d'en-tête ou un mois qui recule tus, ni zéro ni doublon ; CARMF et CARCDSF en date numérique ou en
    « € » tues, à vérifier sur le premier avis réel (`edgeFormesDesAvisDeCotisation.test.ts`) → « LES FORMES DES AVIS DE COTISATIONS
    LUES PAR EXTRACT-PIECE ».
  - `receive-email` (webhook Resend, par dossier) : au-delà de `PLAFOND_DES_LECTURES_PAR_JOUR` (100) pièces jointes lues par dossier et
    par jour de Paris, ou sur un compte illisible, la pièce jointe se dépose sans lecture ; le fichier déposé ne se retire que sur un
    refus rendu par la base, le retrait vérifié, ce qui reste compté ; chaque pièce jointe réservée en base avant son téléchargement
    (`receptions_reservees`), un rejeu rendant 200 sans rien refaire, un dépôt échoué repris après quatre minutes ; l'écart d'une photo
    HEIC, chaque lecture sous un délai et une borne, un échec passager rendu 503 pour que Resend rejoue, consigné au-delà de 22 h,
    `npm:resend@6.50.0` épinglé, la dernière tentative consignée, 401 et 403 de Resend passagers, un fichier sans réponse retiré, une panne passagère de la
    lecture ou du compteur ne déposant rien (l'e-mail se rejoue) ; un relevé OFX ou QIF reçu rangé en relevé bancaire, sans lecture → « DEPOT-EDGE-Q1 : LES EDGE FUNCTIONS NE RETIRENT QUE SUR UN REFUS
    RENDU ».
    Une trace de pièce jointe écartée que la base n'écrit pas, en panne passagère, se rejoue (503) ; la seconde des PDF ne compte que
    leurs lectures ; le lecteur de PDF (`lib/texteDUnPdf.ts`, copié) vérifie sa durée dans chaque boucle que le fichier fait durer, et
    une recherche s'arrête à la fin de son morceau (`texteDUnPdfHostile.test.ts`) → « 01/01/2027 — LE LECTEUR DE PDF ET L'OFX DEVANT UN
    FICHIER HOSTILE » et « 01/01/2027 — LES CORRECTIONS DE LA RELECTURE, SECONDE PARTIE ».
  - `send-email` (facture : le cabinet et le client « Ventes », trente e-mails par dossier et par jour de Paris pour un client ; relance
    de pièces : le cabinet seul ; relance d'une facture en retard : le cabinet et le client « Ventes », dans le même plafond ; relance
    d'une demande du cabinet : vers un accès « Dossier » seul, dans le plafond commun aux relances) ; l'e-mail d'une facture qu'une
    plateforme a reçue (transmission « déposée » ou « acceptée ») dit que la facture électronique seule fait foi, toute autre à l'octet
    comme hier → « FE-023 » ; une facture figée et sa relance nomment la dénomination figée (`lib/nomDeLEmetteur.ts`, copié), l'e-mail
    d'un avoir cite sa facture, lue en base → « FACT-Q1 À Q3 ET DEUX DURCISSEMENTS DES EDGE FUNCTIONS ».
  - `superpdp-credentials`, `superpdp-sync`, `superpdp-emit` — Super PDP ; le client « Ventes » relie et transmet, la réception reste
    au cabinet ; un identifiant de la liste qui n'est pas un entier exact s'écarte et se compte.
    `superpdp-sync` pagine la relève vers les plus anciennes (`ending_before_id`, `has_before`), 100 factures nouvelles et 20 pages au
    plus, `tronquee` le dit ; un avoir ou un type BT-3 inconnu entre sans montants, en confiance « basse »
    (`typesDeDocumentCopie.test.ts`, SPDP-AVOIR-Q1) → « 01/01/2027 — LES CORRECTIONS DE LA RELECTURE, SECONDE PARTIE ».
  - `proposer-categorie` (sur un clic, rien d'écrit ; une pièce de vente, ou « autre » en santé, refusée en 422 avant toute dépense, le
    bouton absent de sa fiche) ; `evaluer-extraction` (harnais de MESURE, facturé dans une fenêtre datée seulement) ;
    `taux-change-bce`, réservée à un compte RATTACHÉ comme `extract-piece` (son bloc APPELANT recopié) → « TAUX-CHANGE-BCE CONTRÔLE SON
    APPELANT (LIGNE 23.4) ».
  - `banque-connexion` (Enable Banking, bac à sable) et `plateforme-agreee` (la plateforme du CLIENT : rend les factures, dépose,
    relève les statuts) RENDENT, l'écran importe ; le secret d'une connexion ne revient jamais au navigateur, ni ne part vers une
    adresse changée sans être ressaisi ; `recevoir_achat` ne retire ses fichiers que sur un refus rendu par la base, le retrait vérifié
    (bloc `retraitDuDepot`, copié de `lib/retraitDuDepot.ts`) → « DEPOT-EDGE-Q1 : LES EDGE FUNCTIONS NE RETIRENT QUE SUR UN REFUS
    RENDU ».
    `plateforme-agreee` refuse un nom qui embarque une adresse IP (formes de nip.io et sslip.io) ; un nom ordinaire qui résout vers une
    adresse interne reste hors d'atteinte (ADRESSES-Q1) → « 01/01/2027 — LES CORRECTIONS DE LA RELECTURE, SECONDE PARTIE ».

## Stack technique

- React 19 + TypeScript ~6 + Vite 8, `react-router-dom` 7 (`HashRouter`).
- `@supabase/supabase-js` 2.x — client unique exporté par `src/lib/supabase.ts`, sur la clé publishable du projet
  (`sb_publishable_…`), que `lib/clePublique.ts` vérifie au démarrage.
- `exceljs` (packs Excel), `jszip` (packs ZIP), `pdfjs-dist` (lecture de PDF), `pdf-lib` (2035 remplie).
- Lint : `oxlint` (`npm run lint`), pas d'ESLint. Tests : Vitest (`npm test`).
- Aucun framework CSS — styles maison (`src/index.css`, `lib/theme.ts`, `lib/colors.ts`).
- Le nom du produit et les domaines ne s'écrivent que dans `lib/identiteDuProduit.ts` (NEUFQ3-Q1 (A)) ; les copies hors de `src/` et toute
  autre occurrence sont comptées par `identiteDuProduit.test.ts` ; le jour du changement : `docs/changement-de-nom.md` → « NEUFQ3-Q1 (A) ».

## Structure importante du projet

```
src/
  lib/            logique métier sans JSX. Client : lib/supabase.ts. Erreurs : lib/invokeErreur.ts,
                  lib/messageErreur.ts. Lecture d'une collection : lib/lectureComplete.ts (lireTout).
  components/     composants transverses (coque, PanneauDroit, modales, widgets). BarreRecherche +
                  lib/recherche.ts : le moteur de recherche commun — tout écran de liste s'y branche.
  pages/          un composant par écran ; pages/dossier/ les onglets d'un dossier, dont lib/ongletsDossier.ts
                  (GROUPES_PARCOURS, DossierTab) est la source UNIQUE de la barre latérale et des onglets.
  test/           fabriques des tests (faux clients, filtres PostgREST, harnais des Edge Functions). Un tirage
                  « au hasard » passe par `tirage` (tirage.test.ts) → « TROIS TESTS TIRAIENT LEURS CAS ».
supabase/
  functions/      une Edge Function par sous-dossier, auto-portée.
  essais/         essais à REJOUER, jamais seulement relire, par impersonation. Sans suppression ni mise à
                  jour sans `where` en production (l'outil les retient et l'appel expire) : ce qu'une
                  suppression rencontre se joue sur une réplique. rls.sql (toutes les tables, boucle sur
                  pg_class, se mute lui-même) ; restauration.sql (réplique, psql, gardé par
                  restaurationEssai.test.ts) ; allerretour.py (après chaque déploiement) ; bordures.py ;
                  socle.py/.sql et inventaire.py/.sql (après chaque migration) ; signature.sql (réplique ↔
                  production) ; un essai par mécanisme, à rejouer après toute migration qui touche ses
                  fonctions, ses tables ou les contraintes de lignes_bancaires et ecritures_brouillon ;
                  bornesStockage en lecture seule ; logoDesFacturesSuppression, frontiereDesEncaissements et
                  recompositionDesVentes (une batterie tirée d'une graine fixe) sur une réplique seulement ;
                  validationExercice, liquidationTva et factures en UNE transaction (psql -1). Joué en
                  production, un essai ne rend rien qui dépende d'une ligne hors de ses dossiers (pas même un
                  compte : l'écart seul) ; outils/leurre/banc.py le rejoue avec un leurre, sur une réplique, après
                  tout changement d'un essai, « Démonstration » collé d'office (`--sans-demonstration`) → « CE QUE RENDENT LES ESSAIS DE LA BASE REJOUÉS EN PRODUCTION », « LES ESSAIS REJOUÉS EN PRODUCTION NE DÉPENDENT PAS DE « DÉMONSTRATION » ».
                  outils/leurre/semis/replique/ : le jeu FICTIF d'une réplique, à la forme des dossiers d'essai de la production (aucun basculé), jamais ses données.
  types/          prothèses de type des Edge Functions, HORS de functions/ (que des scanners énumèrent).
  schema/         export du schéma (voir PLAN_DE_REPRISE.md).
  config.toml     le réglage verify_jwt de chaque Edge Function, et rien d'autre.
PLAN_DE_REPRISE.md  quoi faire quand quelque chose a disparu ; RGPD.md, les traitements ; HISTORIQUE.md, le récit.
.github/workflows/  tests.yml (verifier : tests multi-fuseaux, lint, build), deploy.yml, deployer-fonction.yml (préparé, pas lancé).
outils/captures/  banc VERSIONNÉ : l'application et un faux Supabase sous Playwright (mode d'emploi en tête de
                  vitrine.mjs) ; les visites `ereporting/*` (horloge au 5/11/2027) restent EN FIN de `VISITES`.
                  gestes.mjs : les gestes qui écrivent, sous le levier `banc-ecritures` du faux (l'effet seul, jamais un refus de la base).
                  fenetres.mjs : chaque fenêtre que les visites de debordements.mjs ouvrent, jugée au clavier (focus, Tab, Échap, ouvreur).
                  saisies.mjs : les champs de nombre tapés au clavier sous un Chromium français puis anglais, ce qui part confronté (saisiesDuBanc.test.ts).
                  parcoursDuPraticien.mjs et parcoursDuCabinet.mjs : le parcours entier du praticien, puis du cabinet, sur un iPhone émulé, ses fautes comptées ; parcoursDuCabinetNeuf.mjs : le premier quart d'heure d'un cabinet sans dossier, socle seul puis tout ouvert ; `PARCOURS_DATE` rejoue un parcours à une autre date ; demonstration.mjs et demonstrationClient.mjs : les deux déroulés.
outils/cotisations/  oracle.mjs : les cas de référence Urssaf (moteur installé à la demande, jamais en dépendance).
outils/facturation/  valider.mjs, cdar/valider.mjs, ereporting/valider.mjs : les exemples fictifs jugés par les
                  instruments officiels (hors du dépôt, à leur empreinte), confrontés par leurs tests.
outils/fec/      lancer.mjs : le FEC FICTIF d'une année à 18 et à 22 champs (FEC22f), et les exports de la démonstration ;
                  controleur.mjs les juge sans rien de src/ (A47 A-1, une PieceRef une PieceDate par journal ; le plan général de
                  2026 recopié de lib/compteAuPlanGeneral.ts, confronté par controleurDuFec.test.ts) → « EXPDEMO », « FEC8 ».
outils/gardefou/ lectureSeule.mjs : le garde-fou de MVP-D9 (un hook qui ne laisse partir seule qu'une LECTURE SIMPLE
                  par execute_sql) ; préparé, PAS branché — le bloc à poser et ce qu'il retire dans son README.
outils/preparees/ banc.py : les migrations préparées rejouées sur une COPIE de réplique — seules, puis en chaîne, retours à
                  rebours —, son tableau dans tableau.json (bancDesPreparees.test.ts) → « LE BANC DES MIGRATIONS PRÉPARÉES » ; `tous` joue les 248 essais
                  avant et après la chaîne, chacun confronté à la liste fermée `tous` du tableau, `restauration.sql` compris, sur
                  « Démonstration » et `outils/leurre/semis/restauration/complement.sql` → « LA PASSE « TOUS » DU BANC DES PRÉPARÉES ».
outils/repetition/ enBase.mts : l'année tirée de la répétition écrite dans une RÉPLIQUE par les fonctions de l'application,
                  validée, ouverte, sauvegardée et restaurée, par l'OFX enchaîné et les jumeaux (refuse une base `postgres`) → « LA
                  RÉPÉTITION D'UNE ANNÉE, EN BASE ». `lancer.mjs` et ses passes (leur objet en tête du fichier) : `--second-compte`,
                  `--deux-comptes`, `--bien-repris-et-deux-comptes` (`--parcours=B4` ; `--parcours=E`, le solde d'ouverture d'un compte ajouté, sous février), `--lever=NOM` (un drapeau baissé levé le temps
                  d'une passe), `--tout-le-parcours`, `--praticien`, `--espace-client`, `--imports`, `--facturation`, `--revision`,
                  `--assurance-maladie`, `--deux-facteurs`, `--fonctions` (la vraie source des Edge Functions, prestataires simulés) :
                  à rejouer avant une migration qui touche le relevé, les droits du client ou une fonction.
outils/demonstration/  demonstration.sql : le dossier « Démonstration » (2025 validé, 2026 en cours) à coller par le cabinet,
                  généré sur une réplique par script.mts (des jetons ; l'empreinte SHA-256 d'un fichier absent, aucune
                  PieceRef en double), prouvé par preuve.mts ; fichiers/, DEROULE.md → « LE DOSSIER DE DÉMONSTRATION EN PRODUCTION ».
outils/references/  quatre dossiers fictifs que l'expert-comptable recalcule ; `donnees.ts` seule source ; nos
                  chiffres jamais commités, seule leur empreinte → « LES DOSSIERS DE RÉFÉRENCE ».
```

## Conventions de développement

- **Système visuel = `src/index.css` seul, aucune couleur d'accent en dur** : la charte d'un cabinet (`lib/branding.ts`)
  ne remplace que `--color-primary`, `-hover` et `-light` ; toute nuance dérivée par `color-mix()` depuis
  `--color-primary` ; fonds plats, ombres `--shadow-*`, rayons `--radius-*`, transitions `var(--duree) var(--ease)`.
- **Pièges de positionnement** : jamais de `backdrop-filter`, `filter` ni `transform` sur `.sidebar` ; jamais de
  `container-type` sur un ancêtre d'éléments `position: fixed` → « LA BARRE DU BAS NE RECOUVRE PAS LES BOUTONS D'UNE
  FENÊTRE ».
- **Tableaux de bord** : widgets partagés (`src/components/widgets/`) en grille `.bento` de 12 colonnes qui suit SA
  largeur ; le statut se lit à une pastille, jamais comme une série ; squelettes ; aucune fenêtre superposée dans une
  grille ni dans une carte.
- **Dans `.sidebar`, une seule `<nav>`** (sur mobile, la barre du bas) ; texte discret par `--color-text-barre`.
- **Une rangée de boutons ou de champs passe à la ligne** (`flex-wrap`), jamais ne déborde ; un tableau vit dans un
  `.table-scroll` ; un bouton aligné sur le bas des champs passe par `.field-row.aligne-bas`. Un tableau qui se replie
  en fiches (`table-empilable`, `data-libelle`) vit dans `.tableau-adaptable` (`tableauxFormulaires.test.ts`, compté au nombre près, le récapitulatif d'une 2035 validée hors de la règle) ; le
  téléphone ne comprime jamais un tableau ; un nom de fichier porte `.nom-fichier`, une adresse électronique `.courriel`
  → « UN MOT NE SE COUPE PLUS AU MILIEU », « L'ADRESSE D'UN CLIENT NE SE COUPE PLUS AU MILIEU D'UN MOT ».
- **Les gestes secondaires d'une ligne vont sous un menu « … »** (`components/MenuDeLigne.tsx` ; les factures émises) : aucun geste
  retiré, un geste refusé y reste, désactivé, avec sa raison ; un test le prend par `src/test/menuDeLigne.ts`, le banc par son aide.
- **Un tableau de liste se trie par un clic sur l'en-tête** (`lib/triDesTableaux.ts`, `EnTeteTriable`, `SelecteurDeTri` pour
  le tableau replié, `useTriDuTableau` remis à l'origine au changement de dossier) : un type déclaré par
  colonne, les vides en fin, un tri stable sur l'ordre d'origine de l'écran ; il ordonne l'AFFICHAGE et la fiche
  « précédent / suivant », jamais une sélection, un total, un export ni un lot (`recherchesEtTotaux.test.ts`) → « LE TRI
  DES TABLEAUX PAR UN CLIC SUR L'EN-TÊTE ».
- **Vérification visuelle** : `outils/captures/` après toute modification de `index.css` ou de la coque ;
  `debordements.mjs` rend 0 aux quatre largeurs de référence, à 720 px et aux volets extrêmes ; un bouton de fenêtre
  qu'aucune position ne dégage est une faute ; la passe du client : `debordements.mjs <largeur> client` (ou
  `client-banque`). Ne JAMAIS donner au navigateur le mandataire de l'environnement (en-tête de `vitrine.mjs`). Sous un
  `node_modules` fait de liens, `outils/captures/vite.config.ts` autorise le réel et ne surveille pas `.claude` (jamais
  `**/.claude/**`) → « LE BANC D'UN WORKTREE MESURAIT LA POLICE DE REPLI ». Un montant ne se coupe pas : `formatMoney`
  ou `formaterMontant(n)` ; un test lit `textContent` → « UN MONTANT SE COUPAIT EN FIN DE LIGNE ».
- **Ce qui s'imprime n'a aucune mise en page en ligne** (elle l'emporte sur `@media print`) ; le bloc du téléphone vaut
  aussi à l'impression ; une impression se mesure sur un vrai PDF → « ET LA FACTURE IMPRIMÉE PORTAIT SES BOUTONS ».
- **Exercice partagé entre onglets** (`useAnnee()`) : toute vue dont un total dépend de l'exercice le rejoint, jamais un
  `useState` local (exceptions légitimes : « sans date » de `PiecesTab`, `AnneeTabs`, `ChecklistTab`) → « BALAYÉ LE
  21/09/2026, RÉSULTAT NÉGATIF ».
- **Un nombre saisi se lit par `lib/saisieDecimale.ts` seul** (`components/ChampNombre.tsx`) : jamais `type="number"`, `parseFloat` ni `Number(` sur la valeur d'un champ (`saisiesNumeriques.test.ts`, exceptions comptées) — un navigateur à l'interface anglaise rendait « 45,90 » en 4590 ; virgule ou point, espaces en milliers, une saisie ambiguë refusée et dite, une valeur réaffichée à la virgule (`nombreEnSaisie`) → « TROISIÈME VAGUE : LA SAISIE DÉCIMALE ».
- **Français partout** ; un commentaire dit le POURQUOI. **Le cabinet se vouvoie, le client se tutoie** (`registreDuCabinet.test.ts` :
  aucun pronom « tu » hors des fichiers exceptés et comptés ; il ne voit pas les impératifs ; `registreDesEdgeFunctions.test.ts` garde de même `supabase/functions/*/index.ts`, pronoms et impératifs connus, chaque exception nommée par fonction et extrait avec son nombre, les « À CORRIGER » en attente ; les refus de la base qui tutoient, une seule migration plus tard, VOUV-Q1 et Q2 (A)) → « LES ÉCRANS DU CABINET VOUVOIENT ». **Mutations optimistes** quand c'est simple et sûr ; annuler et
  dire l'erreur si l'appel échoue.
- **Un compte s'accorde par `lib/pluriel.ts`, jamais « (s) » dans un texte neuf** (`accorder`, `forme`, et pour un groupe le gabarit
  `pièce[s] validée[s] qui ne [suit|suivent] plus` d'`accorderLeGroupe` ; zéro et un au singulier) → « LES PLURIELS ACCORDÉS SUR LE PARCOURS DU CABINET ».
- **Aucun appel réseau externe silencieux** : toute API tierce part d'un clic, jamais au chargement ; les polices sont
  servies par l'application (`polices.test.ts`). **Rien n'est jamais validé ni importé automatiquement** : tout document
  importé arrive « à valider ».
- **Une facture validée est figée** par la base : un avoir puis une nouvelle facture, jamais en place ; elle fige aussi
  ce qu'elle imprime, des VALEURS lues en base, jamais un texte de l'appelant (A7a, en base depuis le 29/10/2026 → « LA
  FACTURE FIGE SES MENTIONS, EN BASE », « LES DEUX MIGRATIONS D'A7 EN PRODUCTION »). **Doublons** : SHA-256 du fichier
  avant tout dépôt ; l'empreinte du TEXTE OCR attrape deux exports du même document.
- **Edge Functions** : fichiers plats, un `Deno.serve`, helpers locaux au fichier.

## Décisions techniques déjà prises

- **RLS multi-cabinets** : `cabinet_admins`, `dossier_assignations`, fonctions `security definer`
  `est_chef_du_cabinet()`, `admin_du_dossier()`, `admin_du_cabinet()`, `is_super_admin()` (chacune inclut le
  super-admin). Toute table métier d'un dossier : une policy `FOR ALL to authenticated` sur
  `admin_du_dossier(dossier_id)` ; une table enfant remonte à son parent ; vérifiée par impersonation avant d'être crue.
- **Toute table neuve qui porte une garde `security definer` porte aussi la porte `_acces_avant_les_gardes`** (posée directement, ou
  sous condition que sa fonction existe), éprouvée par l'étape 32 de `accesAvantLesGardes.sql`
  et, pour les préparées, par `porteDevantLesGardes.test.ts` → « LA PORTE COUVRE LES GARDES DES MIGRATIONS PRÉPARÉES ».
  **Posée EN CLAIR, jamais dans un bloc `do`**, que `inventaire.py` ne lit pas : la garde de tête exige sa fonction ;
  `creationsDansLesBlocs.test.ts` refuse toute création dans un bloc, hors de cas nommés et comptés ; l'inventaire compte la
  restrictive de `deux_facteurs_exiges` (sa boucle, ses poses sous condition, son retrait) comme la base, et `socle.sql` la rend
  `as restrictive` → « LES PORTES POSÉES EN CLAIR DANS LES PRÉPARÉES », « DF-INV-Q1 ».
- **Un prédicat de policy ne doit JAMAIS pouvoir être vrai sans session** : sans `to`, une policy vise `public`, donc
  `anon` ; toute nouvelle porte `to authenticated`, et plus aucune ne vise `public` ; le retour de `policies_anciennes_aux_seuls_connectes`,
  un élargissement, se joue AVANT ceux de `stockage_sans_mise_a_jour`, `logos_des_cabinets_sans_listage` et
  `piece_figee_dans_le_stockage` → « Une policy sans clause `to` s'applique à `public` ».
- **Les policies se REJOUENT** (`rls.sql`) : quatre profils, boucle sur `pg_class`, écritures annulées par
  sous-transaction, refus exigé en 42501, des mutations qui doivent virer au rouge ; un bloc dont la migration manque se
  dit EN ATTENTE ; le fichier se rejoue ENTIER, son empreinte comparée à la copie transmise ; ce qui contourne la RLS se
  rejoue aussi, et un refus plpgsql (P0001) exige sa RAISON → « CE QUI CONTOURNE LA RLS ».
- **La clé d'un fichier déposé ne porte pas son nom** : `<dossier>/[documents/]<horodatage>-<32 hex>.<ext>`
  par `lib/cleDuFichier.ts` seule (copiée dans `receive-email`, `cleDuFichierCopie.test.ts`) ; le nom reste dans la ligne, l'écran, le
  pack et le ZIP ; les anciennes clés restent lues.
- **Stockage** : le premier segment du chemin EST le dossier (`(storage.foldername(name))[1]::uuid`) — un chemin
  non-UUID fait lever le cast pour tout le monde ; le seau `ventes` juge d'abord la FORME du chemin dans un `case`. Une
  suppression de fichier ne se teste pas en SQL : gardée par une lecture du catalogue (RGPD.md §8.6). Le chemin d'une
  LIGNE (`pieces.storage_path`, `documents_divers.storage_path`) commence par son dossier, en base (`chemin_dans_son_dossier`), et le
  client en insère : tout lecteur qui télécharge ou retire avec les droits du cabinet le vérifie aussi lui-même
  (`lib/cheminDuDossier.ts`, dans `ouvrirApercu` et `retirerFichiers` ; ni barre oblique inversée, ni `%`, ni segment `.`/`..`), gardé
  par le scanner `cheminsDuStockage.test.ts` → « LE CHEMIN D'UNE LIGNE VÉRIFIÉ PAR CHAQUE LECTEUR DU CABINET », « CFCS-Q1 : LE CHEMIN
  D'UN FICHIER DANS SON DOSSIER, EN BASE ». Le dépôt du client dit le fichier resté, et son orphelin se retire
  (`orphelin_du_depot_du_client`) → « DEPOT-CLIENT-Q1 » ; le dépôt du cabinet suit la même règle (import, « Ajouter des documents »,
  réception par la plateforme, honoraires : retrait sur un refus rendu seulement, vérifié, dit ; `fichierLaisseAuCabinet`) → « VALSEL-Q1
  ET DEPOT-CABINET-Q1 ».
- **Une table que le CLIENT écrit** liste ses droits un par un (`piece_commentaires`) ; une parole datée ne se réécrit
  pas (aucune policy `UPDATE`).
- **Ni une pièce ni un document ne change de dossier, pour tout auteur** (en base) : une garde qui ne lit rien, la DERNIÈRE des BEFORE de sa table, après celles qui disent ce qui cite la pièce → « SECU4-Q2 ET
  MCBR2-Q2 ».
- **Ce qu'une ligne cite est de son dossier** (`citations_dans_leur_dossier`, en base) : la
  catégorie, la nature d'un bien, l'échéance de cotisation, la déclaration de TVA, commune ou du dossier ; le cité ne change pas de dossier.
  Toute clé étrangère entre deux tables d'un dossier est balayée par `citationsEntreDossiers.sql` (réplique seule, depuis le catalogue) ;
  onze couples de plus et cinq cités fermés par `citations_entre_dossiers` → « CATDOS2-Q1 (A) ».
- **Edge Functions auto-porteuses** : aucun import de `src/` ; une logique partagée est COPIÉE entre des bornes
  `── DÉBUT/FIN …`, gardée par un test qui l'extrait, la transpile et l'exécute contre `src/lib`, jamais l'une contre
  l'autre → « Une Edge Function auto-portée duplique du code ».
- **Erreurs** : `invoke()` lève avant de lire le corps — toujours `extraireErreurFonction(error, repli)` ; une erreur
  Postgrest est un OBJET NU : `messageErreur(erreur, repli)` ; `erreursSupabase.test.ts` interdit `instanceof Error`
  hors de `invokeErreur.ts` (plus aucun) ; un refus sans phrase de la fonction se dit par statut, en français impersonnel, jamais l'anglais du client (`erreursDesFonctions.test.ts`) ; côté Edge Functions on ne lève que des `new …` → « ET LE MÊME DÉFAUT VIVAIT SUR L'AUTRE
  PORTE ».
- **Une réponse perdue n'est pas un échec** : `messageErreur` remplace à la source le message du moteur
  (« Failed to fetch », « Load failed ») ; un geste d'écriture coupé dit ce qui est PEUT-ÊTRE fait (`gesteDuCabinetCoupe`,
  `echecDuGeste`, `lib/gesteDuClientCoupe.ts`, `lib/venteCoupee.ts`), l'écran se relit avant de relâcher son verrou et la liste relue
  en entier tranche (`lib/creationCoupee.ts`, `importCoupe`, `passationCoupee`), un lot
  s'arrête à la coupure et dit « N sur M », et un geste qui créerait un doublon que la base ne retire plus (facture, avoir,
  modèle, lettre) est retenu tant que sa fenêtre reste ouverte ; une suppression coupée, la liste relue EN ENTIER la tranche
  (`lib/suppressionCoupee.ts`) ; un envoi au stockage coupé rend `envoi_sans_reponse` ; côté Edge Functions, ni message de la
  base, d'AWS, du modèle ou d'un prestataire à l'écran ni au journal : le code ou le statut seul, chaque appel sortant sous un
  délai et une borne de lecture ; le motif d'une lecture `lireTout` refusée ne porte que le code de l'erreur → « LOT 4 : LES RELECTURES
  ADVERSES ÉCRAN PAR ÉCRAN ET FONCTION PAR FONCTION », « LOT 5 », « LOT 6 ».
  Tenu par un scanner (`messagesDesErreursDesFonctions.test.ts`, toutes les fonctions, exceptions comptées ; `lib/citationDeLErreur.ts`
  copié : le code, le statut ou le nom) et par le harnais HTTP (`textesDesPannes`) ; un refus définitif connu de la base se rend en 409 sous une phrase de la
  fonction, reconnu au code ET à sa raison confrontée à l'export (`lib/refusDeLaReservation.ts`) → « 25/12/2026 — ONZE EDGE FUNCTIONS REDÉPLOYÉES » ; les
  règles du validateur de Super PDP gardées à l'écran (VALIDATEUR-Q1 ouverte) → « 25/12/2026 ».
  Cela vaut aussi pour les Edge Functions : un 502 à 530 sans phrase se dit délai, seul un 503 BOOT_ERROR reste « indisponible » ; sous
  une passerelle, un geste coupé le dit du service, jamais de la connexion → « 01/01/2027 — LES CORRECTIONS DE LA RELECTURE, SECONDE
  PARTIE ».
  Un envoi d'e-mail dont l'issue n'est pas connue se reconnaît par `issueDeLEnvoiInconnue` (`lib/envoisReserves.ts`) : coupure, délai,
  502 sans corps ou 502 « issue inconnue » de `send-email`, jamais le 502 définitif → « 01/01/2027 — LES CORRECTIONS DE LA RELECTURE,
  SECONDE PARTIE ».
- **Extraction : le modèle CITE, il ne calcule jamais** (`lib/extractionChamps.ts`) : la chaîne imprimée, vérifiée dans
  le texte source (accents jamais aplatis), puis analysée ; OCR obligatoire, citation best-effort ; jamais les valeurs
  au journal → « le modèle CITE, il ne calcule jamais ».
- **Modèle de citation : Haiku 4.5 (`MODELE_CITATION`)** ; en changer demande une mesure ET un appel réel avec les
  identifiants de production → « HAIKU 4.5 CITE AUSSI FIDÈLEMENT ». **L'OCR local est écarté** (21/09/2026) ; **l'étage
  2 tourne aussi sur les documents** : le sauter serait un paramètre de l'APPELANT, jamais la classification → « QUATRE
  CITATIONS SUR CINQ SONT PAYÉES PUIS JETÉES ».
- **Proposition de catégorie** (`lib/categorisationIa.ts`) : liste fermée filtrée sur le SENS, indice vérifié dans le
  texte, rien d'écrit, règles apprises d'abord, sur clic sous verrou → « UN MODÈLE PEUT PROPOSER UNE CATÉGORIE ».
- **N° de TVA intracommunautaire** calculé du SIREN (`FR` + `(12 + 3 × (SIREN mod 97)) mod 97` + SIREN). **GitHub
  Pages** malgré un signalement Safe Browsing (remédié) ; à reconsidérer seulement s'il revient.

## Services externes et MCP utilisés

- **Supabase** (MCP `Supabase`) — base, auth, stockage, Edge Functions du projet `mztayrhfgtsfjqighlue`.
- **Resend** (MCP `Resend`) — `send-email` et `receive-email`, domaine `precompta.jdarnis.fr` ; `RESEND_API_KEY` en
  secret Supabase ; un seul webhook, `email.received` → `receive-email`. Aussi le SMTP du service d'authentification (le
  lien « Mot de passe oublié »), réglé au tableau de bord avec sa propre clé, hors du dépôt ; ce lien reste lisible dans
  le journal de Resend tant qu'il vaut.
- **Super PDP** (`api.superpdp.tech`) — plateforme agréée partenaire, une application OAuth par entreprise
  (`superpdp_credentials`). **Cet environnement ne peut pas l'atteindre** : tout diagnostic passe par `query_logs` après
  un essai réel du cabinet.
- **API SIRENE** — code NAF depuis un SIRET (`lib/sirene.ts`), sur un clic.
- **Enable Banking** — agrégateur DSP2, BAC À SABLE ; jeton RS256 (secret `ENABLE_BANKING_CLE_PRIVEE`, jamais dans le
  dépôt ni la conversation) ; retour `https://compta.jdarnis.fr/retour-banque.html`. Prestataire définitif sur devis.
- **La plateforme agréée de chaque client** (depuis le 1er septembre 2026) : une connexion par dossier
  (`connexions_plateformes`), appelée sur clic ; Super PDP en est une ; aucune plateforme réelle n'a encore été appelée.
- **AWS** — Textract et Bedrock, régions de l'Union européenne seulement. **GitHub Actions** — `tests.yml` et
  `deploy.yml`.

## Contraintes de sécurité et RGPD

- **Registre : `RGPD.md`.** Les données de patients sont dans les FICHIERS, pas dans les tables ; le texte OCR est une
  copie dérivée sans durée légale propre (seul levier de minimisation) ; aucune pièce n'atteint ses 10 ans avant 2033. Les purges de
  minimisation (`lib/purgesDeMinimisation.ts`, deux sections de l'onglet Informations, les empreintes sous la règle de la section de
  l'assurance maladie ou dès qu'un import du facturé est lu) ; le refus d'un lot sous un import sans registre dit la restauration et la
  purge, et le retrait d'un import purgé reste ouvert ; `receive-email` garde le texte lu → « VERS-Q1, SAUVQ1-Q1, RGPD5 ET PIECE-Q1 ».
- **Pas d'hébergement HDS** (RGPD.md §8.7) : un praticien ne dépose pas ses bordereaux de télétransmission (secret médical), le relevé
  SNIR justifie les recettes ; un import NOEMIE ou BOR ne garde que des agrégats et des empreintes, le fichier lu dans le navigateur —
  du praticien, ou du cabinet sur place ou remis de la main à la main, jamais par e-mail : une transmission que le praticien décide
  sous son secret ; § 8.7 accepté tel quel, sans seuil de factures, le doute sur un total à une seule facture écrit, le support remis
  laissé au jugement du cabinet, contre la recommandation. Décision du cabinet : la condition tient à la consigne aux clients ; ne pas
  réenquêter (le refus d'un bordereau au dépôt et à la réception la tient).
- **Où partent les données** : `edgeFunctionsRegions.test.ts` (toute région AWS dans l'UE, tout appel à Bedrock par le profil
  d'inférence « eu. », `evaluer-extraction` exceptée et nommée ; `AWS_REGION` relu par `evaluer-extraction` avec `limite: 0`). **Les droits chez AWS** : `edgeFunctionsIam.test.ts` (la policy vit chez AWS).
  **Qui voit quoi** : `rls.sql` (tables et stockage, pas la suppression d'un fichier) ; `edgeFunctionsHttp.test.ts` (les
  Edge Functions en HTTP).
- **Les droits d'une table que la RLS ne garde pas** (TRUNCATE, TRIGGER, REFERENCES, et MAINTAIN de PostgreSQL 17,
  qu'`information_schema` tait : lire `aclexplode`) : `anon` et `authenticated` n'ont plus, sur les tables de public et
  dans le défaut de `postgres`, que SELECT, INSERT, UPDATE et DELETE (`droits_hors_rls`) ; une table neuve naît ainsi. Le bloc HR de
  `rls.sql` le juge (une régression y est EN FAUTE), `droitsHorsRls.sql` (réplique) tente chaque geste ; LOCK reste ouvert
  par UPDATE et DELETE ; le défaut de `supabase_admin` et le schéma `net` sont hors de portée → « LES DROITS QUE LA RLS NE
  GARDE PAS ».
- **Aucun seau n'ouvre la mise à jour d'un objet, et une mise à jour relit la cible comme l'insertion** : trois scanners gardent la
  règle, sans exception (`stockageSansMiseAJour.test.ts`, `policiesDeMiseAJour.test.ts`, `deuxFacteursDesTablesNeuves.test.ts` : toute
  préparée qui crée une table pose la restrictive `deux_facteurs` sous condition) ; un essai qui compte des policies met cette
  restrictive à part (`essaisHorsLaRestrictive.test.ts`) → « SECU3-Q1 ET SECU3-Q2 ».
- **Le seau public des logos ne se liste que par son cabinet** : une lecture `to authenticated` au cabinet du logo, la forme du chemin
  jugée avant `admin_du_cabinet` ; l'image reste servie par l'adresse publique, seule lecture de l'application
  (`logosDesCabinetsSansListage.test.ts`) ; son retour avant celui de SECU3-Q1 → « NEUF-Q1 EN PRODUCTION (283) ».
- RLS activée sur toutes les tables. **Les accès clients sont restreints** (dépôt de pièces, pas de montants,
  catégories, packs ni autres onglets) — ne jamais les élargir sans décision explicite. **Trois domaines font
  exception** (décision du cabinet du 09/10/2026, « remplacer MEG ») : les devis, les factures et leur facture
  électronique, la vue de la banque — pour un accès qui en porte le DROIT, tenu en base, jamais par l'écran seul ; le
  client y écrit par les fonctions du cabinet, et une policy qui lui ouvre une lecture se présente au cabinet avant
  d'être appliquée.
- **Sans la case « Dossier », un accès client ne lit en base que ses propres dépôts** : ses pièces (`uploaded_by`), leurs fichiers
  (`fichier_de_ses_depots`), leur texte lu et leurs précisions, ses documents (`deposant`), plus les années clôturées, la coque et ce que
  ses autres cases ouvrent ; son dépôt exige son auteur et un fichier neuf de lui (`fichier_neuf_de_l_appelant`) ; le reste du dossier et
  quatre fonctions sous « Dossier », la règle de `lit_le_dossier` dépliée dans les policies ; l'onglet Accès le dit (`CE_QUE_LIT_TOUT_ACCES`,
  `ceQueDitLaCaseDossier`, confrontées à l'export par `droitsAcces.test.ts`) ; « Banque », « Caisse » et « Achats » supposent la case ;
  `send-email` ne relance une demande que vers un accès « Dossier », qui recommande la double authentification ; le retour de ce
  resserrement, un élargissement, se colle → « B6C RELUE ».
- **Un accès client ne s'ouvre que par `create-client-access`** (sous la clé du service) ou par la restauration : l'insertion directe dans
  `memberships` est au seul super-administrateur, `to authenticated` ; un chef ou un membre qui l'essaie voit 42501 ; le compte d'une
  équipe ne reçoit pas d'accès client (23514 pour tout auteur, la restauration exceptée), et son entrée dans une équipe retire ses accès
  client → « 04/12/2026 — ACCES1 ET CODEMAIL EN PRODUCTION (292, 293) ». **Le cabinet d'un dossier ne change que par le
  super-administrateur**, dans la RLS (42501) → « CFCS-Q1 ET RATT-Q1 EN PRODUCTION ».
- **Les droits sont en base** : `memberships.droit_ventes`, `droit_banque`, `droit_caisse` (et « Achats », « Notes de frais »,
  « Documents », « Comptes », « Dossier »), faux par défaut, changés par `changer_droits_acces` seule (un droit nul y est inchangé ;
  « Caisse » sur un dossier exonéré ou en franchise seulement, `garder_droit_caisse`, l'onglet TVA disant ce refus avant le clic,
  `avisDuStatutSousLaCase`, et l'onglet Accès ne cochant pas « Caisse » en engagement, l'écran plus strict que la base) — une insertion
  les pose aussi, celle du service ou du super-administrateur seuls ; « Ventes » ne se porte que sur un dossier basculé
  (`garder_droit_ventes` : 23514 pour tout auteur, l'insertion du super-administrateur exceptée — la restauration) ; prédicats
  `client_du_dossier`, `gere_les_ventes`, `gere_la_banque`, `droits_sur_le_dossier`. « Banque » ouvre la banque du client ; « Ventes »
  ses ventes et leurs gestes (un mouvement désigné demande aussi « Banque », le débit qu'une contre-passation cite compris), articles,
  adresse de réception, clients, paramètres (un RIB qu'il pose n'est que PROPOSÉ jusqu'à `confirmer_rib`, le cabinet seul) et le seau
  `ventes` (lire, déposer ; jamais modifier ni supprimer) ; « Banque » seul n'apprend du RIB que `dernier_changement_de_rib`, jamais le
  RIB ; l'identité légale, le client ne l'écrit jamais. L'onglet Accès dit ce que la base ouvre à la SESSION du client
  (`ceQueDisentLesCases`, confronté à l'export) → « LES DROITS D'UN ACCÈS CLIENT, TENUS EN BASE ». **Un texte libre que le cabinet saisit dans une table qu'un droit du client ouvre le dit dans son libellé**
  (`LIBELLE_*` de `lib/droitsAcces.ts`).
- **Un resserrement vient en dernier** : ce qui s'ajoute, puis la bascule de l'application, puis le resserrement — une
  lecture que la RLS refuse rend ZÉRO ligne sans erreur, et un écran d'avant croirait le relevé vide → « LA BANQUE DU
  CLIENT : LE RESSERREMENT APPLIQUÉ ».
- **Aujourd'hui la restriction est une règle d'ÉCRAN** : la base laisse déjà le client lire les montants de ses pièces
  et les catégories ; un texte du cabinet seul ne se range jamais dans une table que le client lit → « L'ESPACE CLIENT
  DEVIENT LE LOGICIEL DE GESTION DU CLIENT : LA CONCEPTION ». **Les notes internes** vivent dans `notes_internes`
  (aucune branche client) ; les anciennes colonnes `notes` n'existent plus → « LES NOTES INTERNES DU CABINET, HORS DE PORTÉE DU
  CLIENT ».
- **Les fonctions de la vente acceptent le client** (quatre) : `droits_sur_le_dossier` lu au jeton de l'appelant
  (`droitsDeLAppelant`) avant toute autre lecture, puis l'action jugée par `QUI_PEUT_QUOI` ; sans le droit 404, droits
  illisibles 503 ; le plafond d'e-mails se LIT, il ne se réserve pas → « LES FONCTIONS DE LA VENTE ACCEPTENT LE
  CLIENT ».
- **Les écrans de l'espace client — règles communes** : un écran des ventes sert les deux espaces, `espace` OBLIGATOIRE
  (union typée), sous le drapeau de sa migration (`*_EXPORTE(E)S`) ; la règle et les mots dans un module pur, la lecture
  à part (elle ne rejette jamais et se garde avec le dossier) ; liste lue EN ENTIER, rien avant le retour ; lue en
  partie, refusée ou rompue, l'écran le dit et n'offre AUCUN geste ; un geste passe la fonction SQL seule, sous un
  verrou `useRef` relâché après la relecture ; le refus du module se dit avant le clic, sur la saisie TELLE QU'ELLE
  PART, jamais une règle recopiée ; une saisie RETIENT la version qu'elle remplace ; une confirmation NOMME ce qui
  part ; « par le client » au cabinet seul, sur des accès lus en entier, jamais deviné (`lib/auteursVentes.ts`) ; les mots du client
  passent `MOTS_DU_CABINET` (aucun onglet, tutoiement), ses refus `REECRITURES_CLIENT` ; `MOTS_REECRITS_CLIENT` passe les phrases
  entières AVANT les mots à mot (« SIREN_SIRET », « contre-passe », « annulé par une contre-passation »), un mot ne se réécrit pas dans
  une forme d'adresse ni dans la question d'une fenêtre (`pourLEspace`) → « RELECTURE DU LOT 53 : TROIS RESTES DE VOC-Q1 DANS LES MOTS DU
  CLIENT ». Écran par écran (le détail → « L'ESPACE CLIENT, LOGICIEL DE GESTION DU CLIENT : LE PREMIER GROUPE, LA PARITÉ, ET AU-DELÀ ») :
  - Téléphone : la barre du bas porte quatre entrées, le reste au menu « … » et en tuiles (`lib/barreDuBasDuClient.ts`) ; « À
    encaisser » sur toute facture validée, avoirs déduits ; la CVAE hors de l'échéancier d'un dossier en trésorerie ; plus de « J'ai
    payé » quand les déclarations couvrent le TTC, ni sur une facture que le relevé règle (un oui par facture à l'accès « Achats » et
    « Dossier », en base) → « CINQ RÉPONSES D'ÉCRAN DE L'ESPACE CLIENT ».
  - « Mes ventes › Factures » sous `mesVentesOuvertes`, la case de la société AFFICHÉE relue ; sans « Banque », rien de la banque.
    « Tes plateformes » : ni réception ni secret. « Règlements » : rien ne s'écrit d'ici ; totaux et CSV sur les lignes FILTRÉES ; chez
    le client seul, filtres et totaux se replient (`<details class="filtres-repliables">`, `titreDesFiltres`). « Articles » : un prix
    infidèle est « illisible », jamais arrondi.
  - « Ma caisse » sous `maCaisseOuverte` : la caisse rejouée sur ce que le client lit, confrontée au total et au solde de la base,
    sinon aucun geste (le solde gardé, sous une phrase qui le dit), la caisse au soir de la veille du mois dite
    (`soldeDeLaVeilleDuMois`) ; aucune catégorie, aucun compte, aucun nom ; le paiement d'une pièce depuis « Mes pièces » : le sens tiré
    de la pièce, jamais son montant, ce que le client ne lit pas jugé par la base seule ; « Corriger » un paiement d'un seul geste, cabinet
    et client (`remplacer_paiement_par_la_caisse`, son retour un `drop function`), les mots qui disent comment le reprendre dans `motsDuRemedeSelon`, jamais en dur ; la saisie
    d'un mois, tout ou rien par `enregistrer_operations_de_caisse`, jugée par `jugerLaSaisieDUnMois` sur la caisse rejouée, une recette
    portant l'ensemble de son jour, sans catégorie, taux ni écriture → « LA CAISSE : « MA CAISSE », L'ÉCRAN DU PRATICIEN (C12A, LIGNE
    26.6) ».
  - « Ma banque » sous `maBanqueOuverte` : l'état DÉDUIT, le solde LU au dernier relevé contrôlé, jamais calculé ; ni catégorie ni
    écriture ; avec « Ventes », le registre lu APRÈS la case dit le mouvement classé ou réservé par ses encaissements, lu en partie il
    tait les mouvements libres ; l'accueil en montre le solde et sa courbe, un point par relevé contrôlé (`lib/soldeDeLAccueil.ts`),
    muet sur une lecture partielle, jamais 0. « Mon année » (`lib/analyseDeMaBanque.ts`) : entrées, sorties et différence, mois par
    mois et par année, le cumul à date contre la même période de l'année d'avant, et « Mon analyse » compte le mois en cours jusqu'au
    jour même contre le même jour de l'an d'avant (`chiffreDAffairesFacture`) ; un mois ne se compte que couvert par un relevé
    contrôlé cohérent, sinon « non couvert », jamais 0 ; plusieurs comptes, un à la fois, jamais leur total ; « Comparer les années »
    (`courbesDesAnnees`) : une courbe par année cochée, un mois non couvert sans point, un mois en partie en point creux, chaque année
    une nuance de la charte ET un trait. Côté cabinet, la pièce proposée en tête de la fiche ; écarter par `retirer_proposition` seule
    → « « MA BANQUE » : L'ÉCRAN DU CLIENT « BANQUE » ».
  - L'adresse de réception : sans SIRET lisible, aucun geste ; « Vérifier sur l'annuaire » est un LIEN. L'encart « Facture
    électronique » : jamais « active » d'une valeur non lue ; aucune fenêtre dans la grille.
  - « Clients » : un effacé ne s'affiche jamais ; dans une facture, le choix remplit le client ENTIER et l'échéance AU CHOIX, la règle
    des soins se DIT et ne refuse rien ; l'import : le fichier ne part nulle part, son encodage dit ; tout ou rien, « ne se défait
    pas » ; l'export, une copie FIDÈLE que l'import relit.
  - « Paramètres » : la validation d'une facture les fige, le RIB CONFIRMÉ seul, et l'aperçu les imprime ; un RIB proposé retouché par
    le cabinet est confirmé d'emblée, dit avant le clic (`CONSEIL_VERIFICATION_RIB`). « Identité du dossier » : relue après écriture ;
    un entrepreneur individuel a son capital REMIS À NUL ; une colonne absente n'est pas nulle.
  - L'avis d'un changement de RIB : un RIB proposé reste chez le cabinet tant qu'il est le dernier changement, le reste trente jours ;
    illisible, une ligne discrète, jamais le silence ; les RIB à confirmer en tête du tableau de bord, hors de la grille ; le logo : son
    empreinte recalculée AVANT toute image.
  - « Mes pièces » et la photo de l'accueil disent sous le dépôt « un fichier par pièce », une facture de plusieurs pages en un seul
    PDF (`lib/consigneDesPages.ts`) ; « Mes pièces » et « Mes derniers envois » ouvrent le fichier d'un envoi, et lui seul : chemin
    jugé contre son dossier avant le stockage (`lib/ouvertureDeMesPieces.ts`), `ouvrirApercu` sous verrou, échec dit d'après la `cause`
    d'`ApercuRefuse` ; les pièces jointes écartées, dites au client : jour, raison et poids sur 90 jours, jamais l'identifiant.
- **Secrets** côté Supabase, jamais au bundle ni dans un journal ; les tables de connexions n'ont aucune policy ; la clé
  SECRÈTE n'entre ni au dépôt (public) ni au navigateur (`clesSupabase.test.ts`).
- **Mot de passe oublié** (`lib/recuperationMotDePasse.ts`) : flux IMPLICITE, gardé (le PKCE lierait le lien à son
  navigateur) ; `redirectTo` toujours passé, `https://compta.jdarnis.fr/`, sans « # » (`ADRESSE_DE_RETOUR`) ; `main.tsx`
  lit l'adresse AVANT le premier rendu ; le message de la demande est NEUTRE ; un code d'erreur ne s'affiche que s'il en
  a la forme. Le même lien part de l'onglet Accès, sur un clic confirmé, jamais sur une liste d'accès partielle → « MOT
  DE PASSE OUBLIÉ ».
- **La double authentification** : une application d'authentification s'inscrit dans « Sécurité du compte » (`/securite`, monté dans
  les deux espaces), et un compte qui en a une vérifiée donne son code à la connexion (`CodeDeConnexion`) ; le second temps, préparé
  derrière ses drapeaux, s'applique en DERNIER (`deux_facteurs_exiges` : l'exigence compte par compte, une policy RESTRICTIVE
  `deux_facteurs` sur chaque table et sur le stockage, la pré-requête de PostgREST pour les fonctions `security definer`, le bloc DEUX
  FACTEURS de quatorze Edge Functions) ; une fois appliquée, toute table neuve porte la policy `deux_facteurs` (le bloc DF de
  `rls.sql`) → « LA DOUBLE AUTHENTIFICATION, PREMIER TEMPS ».
- **Créer un accès ne touche jamais au mot de passe d'un compte existant** (décision du cabinet du 10/10/2026) :
  `compte: "cree"` ou `"existant"` ; d'un compte d'ailleurs, le 409 dit qu'il existe, rien de plus, et l'onglet Accès le
  rattache après une confirmation qui nomme l'adresse (le marqueur, puis le booléen `true` seul), jamais un membre d'un
  cabinet ni un super-administrateur, la fenêtre disant que son mot de passe a pu être choisi ailleurs et envoyant le lien « Mot de
  passe oublié » dans le même geste, la case cochée d'emblée, un échec qui ne défait rien ; un compte dont le dernier accès au cabinet a
  été retiré se rattache de nouveau après une confirmation ; l'équipe n'accueille pas un compte client d'un autre cabinet, sous une
  phrase qui ne le dit pas ; le client d'un dossier du cabinet n'entre dans l'équipe qu'après une confirmation qui nomme l'adresse, le
  rôle et l'espace client perdu ; l'équipe ne se modifie que par son rôle (`equipe_par_son_role`) ; une lecture qui dit un compte connu
  lit son erreur (500, rien d'écrit) → « LA CRÉATION D'UN ACCÈS NE CHANGE PLUS LE MOT DE PASSE D'UN COMPTE EXISTANT ».
- **La règle des mots de passe est celle du tableau de bord** (une minuscule, une majuscule, un chiffre, un symbole ;
  dix caractères, soixante-douze OCTETS au plus : le maximum de bcrypt, que les trois fonctions refusent en 400 français
  avant tout appel) : les quatre écrans en portent un REFLET (`REGLE_DU_MOT_DE_PASSE`), appliqué avant tout appel, et un
  réglage changé se reporte là et dans PLAN_DE_REPRISE.md ; le refus du service se lit au CODE, jamais au statut ni au
  message (`refusDuService`) → « UN MOT DE PASSE REFUSÉ SE DISAIT « UN COMPTE EXISTE DÉJÀ » ».
- **Variables d'environnement** : nommées dans PLAN_DE_REPRISE.md (§3), comparées au code
  (`variablesEnvironnement.test.ts`). Les données fictives sont traitées comme identifiantes : aucun service tiers hors
  de cette liste.

## Fonctionnalités déjà implémentées

- **Cabinets et accès** : multi-cabinets, super-admin, charte, équipe ; accès clients, droits « Ventes » et « Banque » ;
  client à plusieurs sociétés ; accueil client ; mot de passe oublié.
- **Espace client** : « Mes ventes » et « Ma banque », écran par écran dans les contraintes ci-dessus.
- **Dossiers, pièces, banque** : trois volets, PWA ; dépôt, OCR et citation, classification, doublons, validation, fil
  de précisions, notes internes, proposition de catégorie, fiche hors de France, bornes du stockage, pièces jointes
  écartées ; import des relevés (contrôle de solde), rapprochement, connexion bancaire (bac à sable) ; plusieurs comptes bancaires
  par dossier, un 512 chacun.
- **Comptabilité et déclarations** : chaque mouvement du relevé s'écrit (ligne 26.6) ; inventaire ; validation d'un
  exercice ; engagement, étape 1 ; lettrage ; TVA liquidée ; report des soldes ; 2035, volet social et estimation
  Urssaf, CA3, FEC et piste d'audit, à-nouveaux, 2035-E et calendrier CFE-CVAE.
- **Facturation** : factures, avoirs, e-mail ; statut de TVA, CII, facture figée ; transmission et réception (plateforme
  du client, Super PDP) ; encaissements et leur déclaration ; cycle de vie ; vente entrée deux fois, l'exemplaire
  d'une facture, la source de la vente en base ; e-reporting e1 à e6.
- **Bilan**, **révision**, **plan comptable** lu par la base et l'application ; financement ; immobilisations,
  cotisations, Clôture, Estimation, Balance, Virements ; assistant IA.
- **Exports** : « FEC et sa description » (onglet Écritures, LPF-021 : le FEC, la description de son organisation tirée
  du fichier et la documentation des traitements, en ZIP, `lib/fecAvecSaDescription.ts`) ; pack, sauvegarde et restauration (plus d'export d'un cabinet : la copie des fichiers le remplace) — **une sauvegarde n'est pas un pack** : le pack
  porte les fichiers, la sauvegarde les lignes qui les relient, et les logos des factures (PLAN_DE_REPRISE.md §4, point
  6). Avant une suppression, la zone dangereuse renvoie à la sauvegarde et à la copie des fichiers attestée, sans pack,
  la confirmation disant la dernière copie attestée, ses écarts et manquants (`lib/avantLaSuppression.ts`), et la dernière
  sauvegarde gardée : la carte de la sauvegarde atteste chaque téléchargement restaurable et complet (`lib/sauvegardesTelechargees.ts`,
  la table hors de la sauvegarde d'un dossier).
- **La restauration, éprouvée de bout en bout** (MVP-D3) : arrêtée après la création du dossier, elle se retire sur
  confirmation, le stockage intact ; la sauvegarde dit les connexions, les identifiants Super PDP et les compteurs qu'elle ne porte
  pas ; les commentaires se restaurent et une règle du cabinet part avec sa catégorie → « RESTAU-Q2 ET RESTAU-Q3 : LA RESTAURATION INTERROMPUE ET CE QUE LA SAUVEGARDE
  NE PORTE PAS ».

## Fonctionnalités actuellement en cours

Chaque chantier y tient en quelques lignes : ce qu'il fait, son module, son renvoi ; le récit de sa mise en production est dans
HISTORIQUE.md, et le texte d'avant du 01/01/2027 → « CLAUDE.MD CONDENSÉ UNE QUATRIÈME FOIS ». Un chantier dit « en production » a
ses drapeaux levés, sauf mention.

### L'état d'aujourd'hui — à relire avant de coller, de lever ou de redéployer

- **La production porte 352 migrations** (tout `supabase/schema/`) → « 29/12/2026 — DIX MIGRATIONS EN PRODUCTION (343 À 352) ».
  Aucun exercice d'un dossier d'essai n'est validé en base, sauf 2025 de « Démonstration ». La veille et le jour J du premier
  dossier réel : `docs/jour-j-premier-dossier-reel.md`.
- **Préparées, pas appliquées**, chacune derrière son drapeau BAISSÉ, dans l'ordre de la chaîne (`ordre_de_la_chaine` de
  `outils/preparees/tableau.json` ; tableau et ordre de collage : `docs/conceptions/60-…`) ; un texte qui porte un mot de
  suppression se colle, le reste passe par l'outil :
  - 12 `identifiant_du_fichier_ereporting` (e6b, l'identifiant tiré au téléchargement, donné à la base ;
    `IDENTIFIANT_DU_FICHIER_EXPORTE`) ;
  - 13 à 18, l'inventaire et la liasse : INV2 `operations_d_inventaire` et LIA2 `stocks_de_cloture` (dans n'importe quel ordre), AFF2
    `affectation_du_resultat`, INV4 `provisions` et INV3 `validation_de_l_inventaire` (après INV2), EXD2 `exercices_du_dossier` (à
    coller avec EXD3, la validation qui la lit, jamais seule) (`INVENTAIRE_EXPORTE`, `INVENTAIRE_PREVU`, `STOCKS_PREVUS`,
    `LIASSE_EXPORTEE`, `CALENDRIER_IS_EXPORTE`, `AFFECTATION_PREVUE`, `AFFECTATION_EXPORTEE`, `EXERCICES_DECALES_PREVUS`) ; l'assistant
    lit l'inventaire derrière la jumelle d'`INVENTAIRE_EXPORTE`, au jeton de l'appelant, jamais l'objet saisi d'une régularisation ni
    d'une provision ;
  - 29 `cases_scm_et_etablissement` (CD, CM, CG, BE de la 2035 ; `CASES_SCM_ET_ETABLISSEMENT_PREVUES`) ;
  - 65 `part_professionnelle_des_biens`, appliquée le jour du drapeau levé, puis 73 `acquisition_avant_les_parts_des_biens` (par
    l'outil, son retour collé) — `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` ;
  - 66 `adresse_de_reponse_confirmee` (l'adresse posée par un client n'est que proposée et ne vaut que pour les envois de son compte,
    jusqu'à `confirmer_adresse_de_reponse` par le cabinet ; `ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE`, `…_EN_BASE` ; MAIL-REPONSE-Q3
    ouverte) ;
  - 67 `pages_rendues_au_refus_d_emblee` (`PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE` et sa jumelle ; PAGESQ3-Q1 ouverte) ;
  - 68 `recettes_d_avant_la_reprise` (`RECETTES_D_AVANT_LA_REPRISE_PREVUES`) ;
  - 70 `verrou_de_l_ouverture_eclatee` (à coller : deux clics concurrents écrivaient l'éclatement de l'ouverture deux fois, un verrou
    exclusif par dossier ; essai à deux sessions, réplique seule) ;
  - 71 `pieces_jointes_ecartees_numero_de_securite_sociale` (à coller ; `REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE`) : la 71, puis
    `receive-email`, puis le drapeau et `extract-piece` ensemble ;
  - 72 `empreinte_unique_au_dossier` (par l'outil : un même fichier ne fait qu'une pièce, ou qu'un document, par dossier, deux
    contraintes uniques totales (dossier_id, storage_hash), `nulls distinct` ; `EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE`,
    `lib/empreinteUniqueAuDossier.ts`, et ses jumelles) : à `receive-email`, un 23505 au NOM de l'une des deux contraintes, jamais au
    code seul, est le doublon connu (le fichier retiré, rien de consigné, la réservation achevée) ; le jour du oui, les trois
    constantes dans un commit, `receive-email` puis `plateforme-agreee` déployées AVANT la 72 → « 24/12/2026 — COURSES-BASE-Q1 :
    L'EMPREINTE UNIQUE AU DOSSIER » ;
  - 101 `regles_du_cabinet_avec_lui` (les règles apprises pour tout le cabinet partent avec lui, en cascade : à coller ;
    `REGLES_PARTENT_AVEC_LE_CABINET_EN_BASE`) ;
  - 217 `refus_sans_numero_des_avoirs_de_reprise` (l'accord donné) puis 218 `refus_sans_numero_au_plafond_d_un_avoir` (le plafond
    d'un avoir nomme une reprise par sa date et son TTC), dans cet ordre (`REFUS_SANS_NUMERO_DES_AVOIRS_DE_REPRISE_EN_BASE`,
    `REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE`) ; les autres refus qui citent ce numéro, relevés (PATIENTSQL-Q8)
    → « 29/12/2026 — PATIENTSQL-Q7 : LA PRÉPARÉE 218 » ;
  - 20 `deux_facteurs_exiges`, en DERNIER (la double authentification, second temps ; `DEUX_FACTEURS_EXIGES_EXPORTE`) ;
  - hors de la chaîne, e7a `facture_internationale` (au banc, elle refuse : son corps ne part plus de la production ;
    `FACTURE_INTERNATIONALE_EXPORTEE`, derrière lequel le module, ses refus aux mots de la base, et l'écran e7b sont écrits,
    `lib/factureInternationale.ts`, `lib/factureInternationaleVue.ts` ; une facture sans pays, numéro de TVA ni régime se valide
    comme hier).
- **Drapeaux baissés sur une migration en production** : `BIEN_REPRIS_APRES_LA_VALIDATION_PREVU` (l'écriture d'une sortie, la
  concordance et la jumelle de l'assistant prêtes derrière lui) ; `FACTURE_DEJA_PAYEE_PREVUE` et `…_EN_BASE` des deux fonctions qui
  transmettent (jusqu'à l'essai sur le bac à sable de Super PDP, MANQ2Q1-Q6) ; `SAISIES_2035_EXPORTEES` (jusqu'à la 2035 déposée) ;
  `ACCEPTATION_EN_LIGNE_OUVERTE` (jusqu'à LM-Q10), le seul reflet du drapeau de la base `acceptation_en_ligne_ouverte()`, dont la garde
  refuse l'acceptation en ligne à tout auteur, la restauration comprise : l'ouvrir est une migration (ce drapeau remplacé, la fonction
  du client ajoutée), jamais la constante seule. Sans migration : `DU_CONTRE_PAYE_PREVU` (jusqu'à un premier import réel),
  `PROFIL_QUADRA_OFFERT` et `PROFIL_TRA_OFFERT` (jusqu'à un essai réel).
- **À redéployer**, dans cet ordre, `receive-email` TOUJOURS avant `extract-piece` : `receive-email` (une pièce jointe que le temps
  restant ne permet pas de lire ne se dépose plus sans lecture ; la lecture d'un PDF hostile bornée en durée, blocs `texteDUnPdf` et
  `formatOfxQif` ; une trace écartée en panne passagère se rejoue), puis `extract-piece` (un mois abrégé lu, « APPEL » en mot entier,
  les deux compteurs de pages sous leur borne ; `lecture_passagere` sur un appel sans réponse, Textract non interrogé sous 3 s de
  reste), puis `send-email` (Resend épinglé, envoi sous 25 s, issue inconnue notée), `plateforme-agreee` (noms embarquant une adresse
  IP refusés, retrait cherché au stockage, `decimal` du CII), `superpdp-sync` (relève par `ending_before_id`, copie de `lireTout`),
  `superpdp-emit` (dépôt retenté, `decimal` du CII, « Actualiser » d'une facture jamais transmise refusé), `agent-comptable` (copie de
  `lireTout`, ligne de la sortie d'un bien, barème repris), `create-client-access`, `create-team-member`, `create-cabinet`,
  `delete-cabinet` (la réponse perdue d'un compte créé ou d'un cabinet retiré dite « peut-être »), `superpdp-credentials` (une erreur
  sans code est une réponse perdue) et `evaluer-extraction` (sonde « cles » sous 15 s) (01/01/2027, sur l'accord du cabinet) → «
  01/01/2027 — LES CORRECTIONS DE LA RELECTURE, SECONDE PARTIE ».
- **Questions ouvertes nommées dans ce fichier** : COURSES2-Q2, PAGESQ3-Q1, MAIL-REPONSE-Q3, PATIENTSQL-Q8, VALIDATEUR-Q1,
  CC2035-Q1, COT-DEBUT-Q2, MANQ2Q1-Q6 et Q7, BANQUENEUF-Q1 à Q5, CONC-SORTIE-Q2 à Q4, OEC9Q2Q1-Q1, NOE7-Q1, BOR6-Q2, A4B3-Q6,
  P3-INTEG (B), EXP-Q2 à Q5, EXP5-Q1 et Q2, LM-Q10, INV-Q12, BLANCH-Q1, 48-Q9, EXD-Q1 à Q8, et celles de
  la page des arbitrages. La répétition générale des préparées et ses règles : la fin de cette section.

### Comptabilité, 2035 et contrôles

- **Les attentions de la Vue d'ensemble** (jamais des préalables ; muettes sur une lecture partielle), un module chacune : une amende,
  forfait post-stationnement compris, et une assurance-vie probable à part (`lib/amendesEnCharge.ts`) ; le petit outillage au-delà de
  500 € HT (`lib/petitOutillageAuDelaDuSeuil.ts`) ; une mise en service avant l'acquisition, un bien inscrit pour 500 € ou moins
  (`lib/miseEnServiceAvantLAcquisition.ts`, `lib/bienInscritSousLeSeuil.ts`) ; un mouvement au-delà de dix fois la médiane du même
  sens de l'exercice, dès trente mouvements de ce sens, en centimes, muet sur un exercice validé (`lib/montantsInhabituels.ts`) ; une
  durée d'amortissement à plus de 20 % de celle de sa nature, la nature seule référence (`lib/dureeEcarteeDeSaNature.ts`) ; la CFP
  restée en BK (`lib/formationProfessionnelleNonSaisie.ts`) ; un exercice non validé dès le 1er octobre suivant (`lib/delaiDeCloture.ts`,
  PCG art. 1031-4) ; la caisse d'un redevable (`lib/caisseDUnRedevable.ts`) ; un mouvement rapproché sans son écriture de banque, un
  signal par pièce (`lib/rapprochesSansContrepartie.ts`) ; le micro-BNC : N-1, sinon N-2, sous le seuil, « relèverait du micro-BNC »,
  muet en engagement et sur une année non couverte, débours et rétrocessions retranchés (`lib/regimeSpecialBnc.ts`) → « BNC-048 ».
- **La part non déductible d'une pièce** (repas, BOI-BNC-BASE-40-60-60 § 170 ; usage mixte, BOI-BNC-BASE-40-10 § 240 ;
  `lib/partNonDeductible.ts`, les montants des repas à UN endroit) : en centimes, posée par trois fonctions seules, lue par tous les
  moteurs et exports (au compte `exploitant`) ; une part qui ne se partage pas retient la validation ; l'assistant la reçoit, jamais le
  barème ; une pièce qui la porte ne s'inscrit pas au registre, en base aussi ; une pièce d'un jeu d'essai porte
  `part_personnelle_centimes: null` ; la note de l'exploitant à part payée par le relevé est retenue à la génération
  (`refusDeLaNoteRembourseeAvecSaPart`) → « PARTND EN PRODUCTION (299) ».
- **Les déductions du médecin de secteur I** (2 % DF, groupe III DH, 3 % DG ; `lib/deductionsDuMedecinConventionne.ts`,
  `DeductionsDuMedecin.tsx`, au cabinet seul, figées avec l'exercice, l'auteur et les dates tenus par la base, l'insertion du
  super-administrateur (la restauration) exceptée ; DG et DH calculés, DF sans montant) : AUCUN moteur ne les compte avant la loi de
  finances pour 2026 promulguée et lue, l'avertissement de 2026 restant ; la proposition depuis le volet social
  (`lib/deductionsDuVoletSocial.ts`) ; la marque « couvert par les 2 % » (`CategoriesCouvertes.tsx`) → « MEDS2 EN PRODUCTION (300) ».
- **La 2035** : une case « dont » s'AJOUTE, jamais retirée de la porteuse (BY, BW, BZ, BU ; BT des seules échéances de Cotisations ; DB
  des indemnités journalières), plus forte que sa porteuse elle retient la validation ; BZ + BU au-delà de l'art. 154 bis, II en
  attention (`lib/plafondDesFacultatives.ts`) ; un modèle par millésime, le dernier livré sans le sien imprimé sur le dernier avec
  l'avertissement (`lib/modeles2035.ts`) ; CC, CL, DE et le reste de DB saisis (`saisies_2035`) ; CB et CK calculés, jamais saisis ;
  AK, CV ou AT et DA déduits (`casesDeduites2035.ts`, jamais sur un instantané validé) ; regarder d'abord la 2035 déposée à la
  répétition générale → « LA 2035 : LES CASES « DONT », LA PRÉVISIONNELLE REMPLACÉE ET LE PDF D'UN MILLÉSIME (2035S1, S2 ET S6) ». **La
  2035-SD** (cerfa 11176*28, `2035-sd-declaration-2026.pdf`, `2035-sd-2026.pdf` n'étant que la liasse des annexes ;
  `lib/gabarit2035SD.ts`) : l'identité, la ligne 1, le tableau I du registre, le cadre 7 ; le reste vide ou « à saisir » (au cadre 1,
  le code d'un médecin de secteur 1, C1 ou C2 ; C3 en secteur 2), le cadre de l'expert-comptable, l'ECF et le prélèvement à la source
  dits en rouge → « LA DÉCLARATION PRINCIPALE N° 2035-SD ». **L'annexe 2035-E** : la saisie par exercice (`saisies_2035e`, nul « à
  saisir »), le PDF qui dit « à saisir » en rouge, retenu tant que la saisie n'est pas lue en entier ; les dates d'activité jugées à la
  main ; restent le millésime 2027 et le plafonnement de la CET → « LA SAISIE DE L'ANNEXE 2035-E PAR EXERCICE, EN BASE ».
- **L'état préparatoire de la DAS2** (`lib/etatDas2.ts`, section de Clôture, `das2-a-deposer`) : AC et honoraires payés, TTC, par
  `cleFournisseur`, seuil et date limite par millésime sourcé ; les pièces à valider dites, jamais comptées ; les redevances de
  collaboration hors de l'état ; les amendes par `lib/sanctionsDeLaDas2.ts` seul, sous condition, jamais devinées → « L'ÉTAT
  PRÉPARATOIRE DE LA DAS2 ».
  Les AC et honoraires que la 2035 compte sans pièce (relevé, écritures libres) sont listés à part, « bénéficiaire à identifier »,
  comptés au total, jamais « rien à déclarer » (das2#1) → « 01/01/2027 — LES CORRECTIONS DE LA RELECTURE, SECONDE PARTIE ».
- **L'écriture libre de l'expert-comptable** (une OD source du brouillon ; `lib/ecritureLibre.ts`, la lecture
  `lib/ecrituresLibresLecture.ts`, nulle = aucun calcul, passée à chaque moteur) : tout compte du cabinet qui suit le dossier l'écrit ;
  en trésorerie, chaque ligne de résultat sous un poste ou « hors de la 2035 » (un écart déclaré, dit à la validation), une charge ou
  un produit rattaché hors de la 2035 seulement (`rattacheeComptee`) ; les moteurs la comptent à sa date, signée, l'extourne inverse,
  par un dernier paramètre OBLIGATOIRE (`lib/ecrituresLibresDeLa2035.ts`), les cotisations de l'estimation sous les deux postes
  génériques de BK, la somme de la période, jamais l'échéancier par organisme ni la régularisation (`cotisDontEcrituresLibres`) ; la
  CA3 aveugle ; « Ma simulation » ne la compte pas et le dit ; au FEC la sorte `libre` (le libellé d'un compte saisi dit qu'il y part)
  ; l'état se retient sur des pièces lues en partie ; l'assistant la lit au jeton de l'appelant (`lister_ecritures_libres`) et la nomme
  par son numéro, jamais libellé, motif ni `compte_lib` ; la pièce citée, du dossier, figée pour tout auteur, choisie parmi toutes les
  pièces du dossier lues en entier, « à valider » comprises, sa suppression dite avant le clic et son fichier qui ne se remplace plus à
  l'écran (`lib/pieceCiteeParUneEcritureLibre.ts`, `remplacementDuFichierRetenu`) ; une écriture figée se contre-passe, la case rendue
  négative dite, jamais refusée ; le dégel du dernier exercice validé, par le chef seul, conçu, pas codé, après le MVP (lot EL9,
  `docs/conceptions/54-ecriture-libre-de-l-expert-comptable.md`) → « L'ÉCRITURE
  LIBRE DE L'EXPERT-COMPTABLE : LA CONCEPTION ».
- **Les cotisations** (ligne 27) : secteurs 1 et 2 estimés contre l'oracle, la retraite des quatre caisses ; rien à la CARMF, la
  CARPIMKO ou la CARCDSF l'année du début qui précède l'affiliation (la CIPAV hors de la règle) ; le début d'activité, l'ACRE et le
  taux dentiste (`parametres_des_cotisations`, entrée obligatoire : sans début d'activité l'estimation se tait), sous la tenue ; la
  régularisation (`lib/regularisationDesCotisations.ts`, muet sur ce qu'il ne sait pas) ; l'appel définitif remplace au clic la
  prévisionnelle DU MÊME MOIS qu'aucun paiement ne date, une autre dite en attention (`lib/previsionnelles.ts`), l'organisme de l'avis
  dit avant de créer ; seule une échéance du même organisme que l'avis se confirme ou se remplace, une sans organisme à la date retient
  la proposition ; la CARMF estimée sans attendre la case de la dispense ; l'exonération de retraite d'un médecin en cumul en zone
  d'intervention prioritaire, une case de 2025 seulement, avec le cumul (`exoneration_en_zone_prioritaire`) ; la DSCS proposée depuis
  la ligne 4 de la 2035-A, à confirmer sur une première déclaration réelle ; dit, non estimé : le complémentaire et l'ASV de la CARMF,
  l'OPTAM, les revenus de remplacement, les exonérations, l'outre-mer (ces trois-là demandent une entrée en base chacun, le moteur de
  l'Urssaf les couvrant, sauf les DROM) ; la CFP et la CURPS en BS (`autres_impots`, 637800), hors de BK
  et BT ; le banc de charge `outils/charge/` → « LA RÉGULARISATION ET LES PARAMÈTRES DES COTISATIONS EN PRODUCTION (LIGNE 27) ».
- **Reste à faire, conçu** : le bilan, l'inventaire, la liasse, les stocks, l'IS et l'affectation (hors BNC, derrière les préparées 13
  à 18 : modules ET écrans écrits derrière leurs drapeaux baissés, INV6 faisant lire l'inventaire au bilan, à la Vue d'ensemble, à la
  révision, à Clôture et au dossier permanent sous `INVENTAIRE_EXPORTE` (`lib/inventaireDesControles.ts`), LIA6, LIA8 et AFF4 de
  même ; l'onglet Inventaire seul ne propose rien avant INV-Q12 ; INV8 : les trois migrations de l'inventaire, INV2, INV3 et INV4, ses
  drapeaux et la constante de l'assistant dans un même commit, puis l'assistant redéployé ; du bilan, lire la forme juridique du
  dossier, déjà posée par l'identité légale, et confronter l'ouverture née d'une balance reprise, plus tard) → « LES ÉCRITURES
  D'INVENTAIRE : LA CONCEPTION » ; les exercices décalés (`lib/exercices.ts` : un BNC en trésorerie reste civil) → « LES EXERCICES
  DÉCALÉS : LA CONCEPTION (LIGNE 42) » ; en engagement (où l'écart de change et les frais bancaires d'un règlement s'écrivent déjà à
  part, `lib/ecartsDeReglement.ts`, `lib/rolesDuChange.ts`, que la trésorerie ne lit pas), les auxiliaires des à-nouveaux,
  l'affectation d'une société, la TVA des livraisons de biens → « LE CHANGE ET LES FRAIS BANCAIRES À PART, EN ENGAGEMENT (LIGNE 31) » ;
  la révision (un solde « à revoir » rouvre un cycle conclu « anomalie » ; R6, la révision qui retient la validation, attend un premier
  exercice réel révisé ; une citation de fichier, `fichier_id`, refusée jusqu'à R8 ; puis R9) → « LA RÉVISION DES COMPTES : LA
  CONCEPTION » ; la dotation d'un véhicule au barème hors de CH, qui ne se fait pas sans la base et attend la 2035 de 2025 → « LE LOT
  L2, POINTS 6 ET 7 » ; le plan comptable, PC8 et PC9 sur décision → « LE PLAN COMPTABLE PERSONNALISABLE : LA CONCEPTION » ; le
  contre-calcul par l'expert-comptable de quatre dossiers de référence REMIS (2035, CA3, amortissements, bilan 2033-A), restant ses
  chiffres, l'analyse des écarts, puis ses chiffres en cas de référence → « LES DOSSIERS DE RÉFÉRENCE », le contre-calcul indépendant
  `outils/fec/contreCalcul2035.mjs` ; la proposition de catégorie, à éprouver par un premier clic réel.

### Banque, relevé, caisse

- **Plusieurs comptes bancaires, un 512 chacun d'emblée** (`comptes_bancaires`) : l'import par compte (aucun compte par défaut dès deux
  ; dédoublonnage, recouvrement et suite des soldes par compte ; un OFX confronté à la fin de son identifiant de compte), les mois
  manquants et la validation par compte (`lib/importParCompte.ts`, `lib/releveParCompte.ts`) ; la jambe de banque au 512 du compte du
  mouvement (`lib/banqueDuMouvement.ts`, `banques` paramètre obligatoire ; une banque inconnue ne se juge ni ne s'écrit ; les comptes
  se relisent avec le relevé, `useBanquesDuDossier().relireLesComptes`) ; « Retirer ce compte » offert là seulement où la base
  l'accepte ; le 512 propre refusé depuis une année validée, dit figé avant « Créer le compte » → « PLUSIEURS COMPTES BANCAIRES D'UN
  DOSSIER : LA CONCEPTION ». Le solde d'ouverture d'un compte ajouté : le solde initial du relevé contrôlé qui commence au jour de
  `ouvert_le`, au 512 de ce jour, face à l'exploitant (`lib/soldeDOuvertureDUnCompteAjoute.ts`, `compte_bancaire_ajoute_id`, la
  septième source du brouillon ; la sorte `solde-d-ouverture` du FEC ; `soldes-d-ouverture-a-reprendre`) → « 24/12/2026 — BANQUE-NEUF,
  LOT 3 ».
- **La couverture d'un mois relue à la lecture** (`lib/couvertureRelue.ts`) : la somme des mouvements confrontée au contrôle ; la
  convention du solde gardée avec le contrôle, sinon lue à ses seuls voisins, jamais au vote du compte ni à la somme ; à l'import, le
  fichier la prouve, sinon l'enchaînement avec le relevé précédent (écrite alors dans `convention_du_solde`), sinon la question, rien
  de rétroactif ; un relevé qui ne tient plus se dit (`lib/relevesQuiNeTiennentPlus.ts`) et retient la validation s'il a son remède ;
  le remède (`lib/remedeDuReleve.ts`) retire un mouvement entré deux fois, offert seulement s'il rapproche l'écart de zéro ou si les
  mouvements désignés l'annulent exactement, « lié » jugé au moins comme la base (ventilations et règlements groupés relus), une
  proposition du client déjà écartée ne le retenant plus (la confirmation dit que ses traces quittent le journal de l'espace client) →
  « REL-BQ1 : LA COUVERTURE D'UN MOIS RELUE ».
- **Le retrait d'un import de relevé** (`retirer_import_de_releve`, au cabinet seul, `lib/retraitDUnImport.ts`) : le contrôle et les
  mouvements de son compte qui portent son nom de fichier, ou un import sans contrôle (`lignes_bancaires.created_at`), d'un geste,
  refusé sur un relevé changé depuis sa lecture, de la connexion bancaire ou d'un exercice validé, un mouvement lié (le jugement de la
  62, `garder_suppression_d_un_mouvement_lie`, recopié en base et redit par le module : qui change l'un change les trois), une
  précision ou une pièce proposée qui attend (une proposition écartée part avec lui), un autre relevé qui ne tiendrait plus ; tracé ;
  le refus d'un nom de fichier pris sous un autre compte dit ce retrait, « aucun mouvement ne reste » sur des mouvements lus en entier
  seulement → « 25/12/2026 — IMPORT-COMPTE-Q1 (A) : LE RETRAIT D'UN IMPORT DE RELEVÉ ».
- **« Ma simulation » et la projection de l'Estimation attendent le relevé** (`lib/projectionAttendLeReleve.ts`) : muettes, en
  trésorerie, tant qu'un mois écoulé n'est pas couvert, chaque compte depuis SON premier relevé contrôlé ; sans aucun relevé, calculées
  et dites ; annualisées jusqu'au dernier jour couvert, jamais au-delà du jour même (`projectionAnnuelle`, la date en dernier paramètre
  obligatoire) ; « Ma simulation » d'un client « Banque » se tait sur une lecture partielle, jamais 0, et reçoit les ventes facturées
  d'un dossier basculé → « SIM-COUV-Q2 », « « MA SIMULATION » REÇOIT SES VENTES FACTURÉES ».
- **L'alerte de hausse et de baisse du chiffre d'affaires** (ligne 29.6) : le trimestre clos, le cumul et les douze mois contre la
  même période un an plus tôt, au seuil de hausse ou de baisse du dossier (`regler_seuil_du_chiffre_d_affaires`) ; des mots neutres,
  jamais un conseil ; muette sur une lecture partielle, un mois absent ou non couvert jusqu'à sa fin (`moisRecusDuReleve`),
  le mois d'ouverture d'un compte attendu depuis `ouvert_le`, celui de sa clôture jusqu'à `clos_le`, un mouvement hors de ces bornes
  les élargissant (`joursAttendusDuMois` ; « Mon année » compte le mois d'ouverture en partie, « depuis le … »), un crédit à traiter ;
  aucune branche client ; un avis de la Vue d'ensemble hors des anomalies et de la validation, au tableau de bord dix dossiers calculés
  au plus → « L'ALERTE DU CHIFFRE D'AFFAIRES EN PRODUCTION ».
- **Le mode de règlement d'un mouvement** (`poser_modes_de_reglement` seule, sur un clic ; la proposition jamais écrite) : le FEC le
  porte au lieu de « Banque » → « EXP58-Q1 EN PRODUCTION ». **Le bouton d'import** dit ce qui part (« Importer N lignes »).
- **Restent** : la connexion bancaire (le prestataire définitif ; le chemin du client, conçu, P8 et P9 : seul le titulaire donne
  l'accord, le serveur importe ; RGPD.md §8.8) ; la ligne 26.6, (e), les vingt-deux champs et Test Compta Demat ; l'opération
  découverte après coup, conçue, son cas en engagement (B9) restant à l'expert-comptable → « L'OPÉRATION DÉCOUVERTE APRÈS COUP ».

### Santé : assurance maladie

- **Les paiements de l'assurance maladie (NOEMIE)** (les chiffres seuls ; `docs/conceptions/53-…`) : seul l'export CSV se lit, par un
  réglage des colonnes (`lib/paiementsAssuranceMaladie.ts`), le fichier brut 576/580 ARRÊTÉ (le cahier public n'en cède aucun droit) ;
  le fichier lu dans le navigateur de qui importe (le praticien sous « Banque », ou le cabinet), des agrégats par journée comptable,
  organisme et part, aucune colonne de texte ni numéro de facture ou de lot en base ; le paiement justifie le crédit, il ne compte dans
  aucun moteur ; rien d'associé sans clic ; un crédit associé n'est le candidat d'aucune vente, et sa fiche propose au clic la
  catégorie habituelle des autres crédits associés, écrite par « Affecter » seul (`lib/categorieHabituelleAssuranceMaladie.ts`) ; un
  état rangé ou écarté ENTIER (`lib/etatDesPaiementsAssuranceMaladie.ts`, pur, sans appelant jusqu'à NOE7 : total imprimé confronté,
  aide en `forfait`, indu en régularisation, versement sans facture d'une complémentaire écarté) ; l'écran
  (`components/PaiementsAssuranceMaladie.tsx`, section de l'onglet Banque et de « Ma banque » : en-têtes et genres des colonnes seuls,
  réglage vide, agrégats avant le clic) offert sur un code NAF de santé (`lib/sectionAssuranceMaladie.ts`) ou dès qu'un import est lu ;
  cinq contrôles en attention (`lib/controlesAssuranceMaladie.ts`, à la date du CRÉDIT, le SNIR jamais comparé) ; la piste d'audit cite
  le paiement associé, son export refusé sur des associations lues en partie, le FEC inchangé ; restent NOE7 (attend la forme de
  l'export et de l'état), les essais de NOE8, le PDF des paiements (son gabarit attend une page), un premier import réel → « NOE3, NOE5
  ET BOR3 EN PRODUCTION ».
- **Le facturé** (BOR, `docs/conceptions/59-…`) : le reste dû par organisme et par part, jamais par lot ; le bordereau lu en agrégats
  (`lib/bordereauDeTeletransmission.ts`, tout doute refusé ; `lib/factureAssuranceMaladie.ts` ; des modules purs et sans sortie, ni
  réseau, ni journal, ni stockage, ni horloge, `paiementsAssuranceMaladieSansSortie.test.ts` ; une ligne de bordereau et le
  destinataire du règlement jamais rendus), le numéro d'un lot jamais gardé (son empreinte HMAC sous une clé qu'aucun rôle de l'API ne
  lit) ; le dû contre le payé derrière `DU_CONTRE_PAYE_PREVU` ; restent, de BOR7, les essais du facturé
  (`facturesAssuranceMaladie.sql`, le bloc FM de `rls.sql`) rejoués en production → « BOR3 : LE FACTURÉ À L'ASSURANCE MALADIE, EN
  BASE ». **Un bordereau se refuse** au dépôt, à la réception et à la lecture, avant le stockage (`porteLaFormeDUnBordereau`,
  `sansBordereau`, `lib/lectureAuDepot.ts`, 422 `bordereau`) ; ceux déjà déposés se cherchent d'un clic (`lib/bordereauxDeposes.ts`) ;
  « Mes pièces » porte la consigne en une ligne sous la zone de dépôt, sur les seuls dossiers de santé de la société affichée
  (`lib/consigneDuBordereau.ts`, `refusDUnBordereauAuClient`) ;
  reste un premier bordereau réel reçu par e-mail → « BOR6 : LE REFUS D'UN BORDEREAU DE TÉLÉTRANSMISSION AU DÉPÔT ».
- **Aucun nom de patient ne sort** : ni du pack (`lib/tiersDuPack.ts`), ni vers le modèle (« Proposer une catégorie » hors des pièces
  « autre » en santé), ni au FEC ni dans un refus (sous Comptabilité), sauf une exception décidée : un débit vers un patient classé
  hors des classes 7 et 41 garde le libellé de la banque, qui peut le nommer au FEC, à la piste et aux exports, l'expert-comptable
  corrigeant le classement (RGPD.md, `debitVersUnPatientHorsDesClasses7Et41.test.ts`) ; ne pas réenquêter → « 25/12/2026 — LES
  RÉPONSES DU CABINET SUR LES DONNÉES DE PATIENTS ». **Le document qui porte un numéro de sécurité sociale** (préparé, la 71) :
  `lib/numeroDeSecuriteSociale.ts` (le NIR et sa clé, copié) ; levé, un 422 après Textract et avant le modèle, rien gardé ; les
  documents déjà déposés cherchés d'un clic (`lib/numerosDeSecuriteSocialeDeposes.ts`), dits par leur date de dépôt seule ; le numéro
  du praticien sur ses propres avis refusé comme tout autre : il le masque, le cabinet saisit l'échéancier à la main → « 24/12/2026 —
  PATIENT-DOC-Q1 (A) ».

### Facturation, e-mails, espace client, cabinet

- **La facture** : ses refus et ses mentions figées sont sous Facturation électronique, plus bas ; la facture déjà payée à son
  émission (une case de qui valide, figée, jamais sur un avoir ni une finale d'acompte ; le cadre B2, S2 ou M2 ; ni encaissement ni
  statut écrit ; `lib/dejaPayeesSansEncaissement.ts`) est en base, ses drapeaux baissés → « 10/12/2026 — MANQ2-Q1 : LA FACTURE DÉJÀ
  PAYÉE, CONÇUE ET PRÉPARÉE (44) ». Dit avant le clic, jamais refusé : le mandat de facturation absent de toute lettre en vigueur
  (`lib/mandatDeFacturation.ts`), la note due à un particulier (`lib/noteAuParticulier.ts`), une facture ou un avoir daté de plus
  de sept jours avant le jour, ou d'une année antérieure (`lib/dateDEmissionPassee.ts`).
- **Les e-mails** : l'adresse de réponse d'un dossier (un champ des paramètres de facturation, lu par `send-email` pour une facture, un
  devis et une relance de facture, 503 si la lecture échoue ; la relance de pièces garde l'adresse du compte) → « LA 52 EN PRODUCTION
  (323) » ; chaque e-mail réservé à `envois_du_jour` avant de partir, le client sous trente, une issue inconnue dite « (issue
  inconnue) » ; `pages_du_jour`, 10 000 pages par dossier et par jour de Paris, `extract-piece` refusant en 400 une lecture sous la clé
  secrète qui ne nomme pas le dossier ; au déploiement, TOUJOURS `receive-email` avant `extract-piece` (l'inverse stocke la photo d'un
  bordereau) → « LA 51 ET LA 53 EN PRODUCTION (321, 322) ».
- **La facture électronique** (ligne 28.5) : (a) à (c) en ligne, à éprouver sur la plateforme réelle d'un client et le bac à sable de
  Super PDP ; (d) « Encaissée » : d1 à d4 et d7 en ligne, d5 (le message CDAR) en module seul, ses quatre choix et MDT-95 tranchés par
  le premier essai réel, le matricule d'une plateforme une colonne de la connexion ; restent d6 (les fonctions qui écriront
  `transmissions_encaissements`, l'effet du 601) et le premier relevé réel ; (e) l'e-reporting, e1 à e6 en ligne, e6b et e7a préparées,
  e7c, e8 et e9 restent, après le MVP → « L'E-REPORTING : LA CONCEPTION ». La réception, dossier par dossier
  (`lib/receptionDesDossiers.ts`), due pour tout statut → « FE-013 : « FACTURE ÉLECTRONIQUE : OÙ EN SONT VOS DOSSIERS » » ; une facture
  d'achat reçue hors de la plateforme, sur le seul signal d'un fournisseur établi en France (`lib/facturesRecuesHorsPlateforme.ts`). La
  télédéclaration de la TVA, par un partenaire EDI : Teledec choisi, qui veut voir l'application avant d'ouvrir son API, ASPOne.fr
  l'autre voie ; rien n'est écrit.
- **Une vente entrée deux fois ; la facture validée, source de sa vente** (ligne 28.6 ; reste VF9d, le pont dans l'assistant, après le
  MVP ; seul « Démonstration » a basculé) : la bascule par dossier, par le chef seul, sans effet rétroactif, irréversible dès la
  première facture source, un accès « Ventes » en retenant la baisse, la garde la datant (`ventes_par_les_factures_depuis`) ; la
  frontière des encaissements tenue en base, jugée sur le MOUVEMENT ; `valider_exercice` refuse un mouvement réservé, un virement ou un
  prélèvement sans mouvement, une vente facturée pas écrite à jour, l'instantané validé comptant ses encaissements (la version 1 se
  relit « — », jamais 0) ; la validation fige la désignation de l'exemplaire, et une telle facture ne reçoit plus qu'une première
  désignation, d'une pièce que rien ne marque ; ni une insertion directe (la restauration exceptée) ni un rattachement ne citent un
  mouvement classé par ses encaissements, ni, sur un mouvement classé et figé, le super-administrateur ; le virement mixte se classe
  avec l'exemplaire unique et validé de la facture d'avant, s'écrit sans sa part et date l'exemplaire (`partsEncaissees`), la
  désignation se refusant sous lui et le registre ne citant plus sa facture d'avant ; le journal des désignations au cabinet seul →
  « LA FACTURE VALIDÉE, SOURCE DE SA VENTE : LA CONCEPTION ».
- **L'espace client, logiciel de gestion du client** (décision du 09/10/2026 ; P0 à P10 ; restent P8, la connexion bancaire du client,
  et A4B3-Q6) : la trace des droits d'un accès (qui a ouvert, coché, décoché ou retiré, attesté sous la session du cabinet) ; la
  mention du mandataire ; les devis et l'acompte (l'émetteur posé du dossier, aucun IBAN imprimé, une acceptation après la validité sur
  une confirmation explicite, aucun modèle par métier ; un devis refusé ou expiré gardé trois ans, puis proposé à l'effacement, jamais
  effacé seul ; les devis de soins hors de l'application ; l'acompte, la prop `acompte` obligatoire, jamais tout le devis ni une TVA
  négative, refusé pour un devis de biens ou mixte et pour un versement à venir, en base comme à l'écran ; la CA3 date l'acompte de
  biens à son encaissement ; le CII : l'acompte en 386, la finale en 380 sous le cadre 4 et un seul BG-3, l'avoir d'un acompte en
  503) ; les factures reprises et la numérotation qui continue ; « Mon échéancier » (les dates à tout accès, les montants sous
  « Banque » : le versé, sinon l'appelé), l'état du dossier, les relances d'une facture en retard (pénalités montrées, jamais
  facturées), les situations publiées (`situation_publiee_en_cours` au cabinet et à l'accès « Comptes » seuls), « Mon analyse » (avec
  « Ventes » ou « Banque », un chiffre muet sur une lecture partielle, chaque évènement sous la case de son domaine, « par ton
  cabinet » là seulement où la base garde l'origine), le journal de l'espace client reconstitué des colonnes d'auteur, jamais un nom
  (`lib/journalDeLEspaceClient.ts`), « Ma trésorerie à 90 jours » (sous « Banque ») et la prévision publiée (le mois de raccord au
  prorata des jours), le rapprochement proposé par l'encaissement ; la parité (« Achats », « Notes de frais », « Documents » ; les
  documents et demandes du cabinet gardés 10 ans après la fin de la mission ; la note de frais dit à qui est son justificatif, rien
  refusé) → « L'ESPACE CLIENT DEVIENT LE LOGICIEL DE GESTION DU CLIENT : LA CONCEPTION ».
- **Les options par cabinet** (hors MVP) : le socle et huit modules que le super-administrateur ouvre seul (`options_des_cabinets`),
  refusés à l'écran et dans les Edge Functions (le bloc OPTION DU CABINET, après l'appelant, avant toute dépense : 403 fermé, 503
  illisible) ; en base, la seule frontière de la tenue (sans elle, `frontiere_de_la_tenue` refuse en P0001 la validation, la
  publication d'une situation et l'écriture libre) ; un cabinet neuf n'a que le socle ; l'obligation de facture électronique est du
  socle ; illisible = le socle seul (`lib/optionsDuCabinetLecture.ts`) ; dans un dossier, les modules de SON cabinet ; le
  super-administrateur hors d'un dossier et un écran rendu seul par son test (`src/test/ecrans.ts`) voient tout ouvert ; un module se
  déclare dans `lib/modulesDuCabinet.ts` (`modulesDeclares.test.ts`) ; une section sous `estOuvert` (`sectionsDesModules.test.ts`) ; un
  module fermé dit par `components/AvisDuModuleFerme.tsx` seul, jamais d'une lecture ratée ; aucune lecture de `cabinets` d'un connecté
  ne demande `*` ni un plafond, lu par `plafonds_de_l_assistant()` seule ; `cabinets_update` ouvrant au chef sa ligne entière, une garde
  (`garder_plafonds_de_l_assistant`) lui refuse en 42501 de changer les plafonds (`limite_ia_*`), au super-administrateur seul : un
  réglage réservé à l'éditeur ne se range jamais dans `cabinets` sans sa garde → « LES OPTIONS PAR CABINET : LA CONCEPTION ».
- **Le cabinet facture ses honoraires** (ligne 47 ; le dossier du cabinet, les lettres de mission figées, « À facturer ») : un jour de
  forfait se facture une fois pour toute la chaîne des versions, en base ; qui suit le seul dossier d'un client lit ses missions sans
  leurs honoraires (`missions_du_client`) ; la fiche d'un client liée à son dossier ne garde aucune identité à elle
  (`fiche_liee_au_dossier_du_client`) ; le dossier du cabinet se restaure avec ses honoraires AVANT d'être désigné de nouveau, ses deux
  gardes exceptant le super-administrateur → « HR-Q1 EN PRODUCTION (267) » ; l'acceptation en ligne fermée par la base jusqu'à LM-Q10 ;
  la lettre signée après sa date d'effet et le dossier sans lettre en vigueur, dits, jamais refusés (`lib/contratAvantLaMission.ts`) →
  « LA SÉANCE DE COLLAGE DU 12/11/2026 ».
- **Le départ d'un client** (`depart_du_client`) : les paquets d'archive, la conservation dix ans posée et levée par le chef, la
  suppression d'un dossier conservé gardée ; un dossier conservé se dit sur chaque onglet par l'avis de la coque, jamais d'une
  lecture ratée, retient la validation (`dossier-conserve`, aux mots de la base) et ne reçoit ni pièce, ni écriture, ni accès client
  → « LE DOSSIER CONSERVÉ DIT DANS LA COQUE » ; le manifeste du paquet nomme la documentation jointe par son SHA-256, le commit de
  l'application et sa copie datée (`docs/documentation-des-traitements/`, `copiesDeLaDocumentation.test.ts`, un seul document de 600
  lignes au plus) → « INAL5 : LE DÉPART D'UN CLIENT, LES PAQUETS TÉLÉCHARGÉS ET LA CONSERVATION DIX ANS ». **La copie des fichiers**
  sur un support du cabinet : un seul ZIP en flux (`lib/zipEnFlux.ts`), attestée au seul manifeste rechargé, qui porte la nature et
  l'identifiant de la ligne de chaque fichier, un manifeste d'hier restant attestable → « LA COPIE DES FICHIERS REPRISE : UN SEUL ZIP
  EN FLUX ».
- **La première année tenue d'un dossier** (`dossiers.premiere_annee_tenue`) : nulle, tout se réclame comme hier ; dite, l'exercice
  d'avant ne se réclame plus nulle part → « NEUF3-Q3 EN PRODUCTION (284) ». **Le membre d'équipe d'essai**, que trois essais de
  production supposent (`outils/membre-d-essai/` : `creer.sql` à coller, `verifier.sql`, `retirer.sql`, sans mot de passe, banni,
  affecté à `test` seul) → « ESSAIS-Q1 : LE MEMBRE D'ÉQUIPE D'ESSAI ».
- **Restent** : le premier essai réel du mot de passe oublié (iPhone, et le lien de l'onglet Accès) et le modèle d'e-mail en français
  au tableau de bord ; la désactivation des clés historiques de Supabase, un clic du cabinet ; les éléments d'un e-mail qui ne sont pas
  des pièces jointes, relevés à CHAQUE reprise pendant un mois au premier client réel (le journal ne vit qu'un jour), une table des
  comptes sans nom seulement s'il faut plus de recul, « autre disposition » non nul normalisé dans une étape à part, une liste fermée
  d'extensions seulement si le cabinet la choisit (S229-Q3, S229-Q4, S227-Q5) → « UNE PIÈCE JOINTE ÉCARTÉE À LA RÉCEPTION PAR E-MAIL SE
  DIT AU CABINET ». Défauts connus des Edge Functions : aucun (`DEFAUTS_CONNUS` vide, tenu au nombre près).

### Exports

- **Le FEC** (MVP-D5) : les vingt-deux champs d'un BNC en trésorerie, préalables à toute validation d'un exercice en trésorerie, et les
  montants en devise — quatre valeurs lues, jamais devinées, jamais un nom de patient, NatOp la nature et le libellé imprimé de la
  ligne de la 2035 (`posteDuFormulaire`), les postes de la 2035 dans les listes fermées ; `lib/champsBncDuFec.ts` ; IdClient le code
  opaque de la fiche du client, sinon le SIREN d'une entreprise, sinon le numéro de la facture ; le libellé d'une vente nomme une
  entreprise, sinon le numéro de la facture (`lib/libellesDesVentes.ts`), une pièce de vente « Recette » et sa date, son 411 au compte
  « Clients divers », ce qui est déjà au brouillon gardant son libellé sans que rien le signale ; le libellé d'un mouvement du relevé
  ne nomme jamais qui a payé (`lib/libellesDuReleve.ts` : « Relevé du … — F… », « Crédit du relevé du … », « Débit du relevé du … »
  quand il rend ou défait l'argent d'un client, une ligne en classe 7 ou 41 ; tout autre débit garde le libellé de la banque ; un achat
  sans fournisseur lu, « Pièce du … ») ; la piste d'audit suit la même règle, tait le tiers d'une pièce de vente et le client d'une
  facture qui n'est pas une entreprise, et dit du justificatif la date de dépôt et l'empreinte, jamais le nom du fichier ; quatorze
  questions pour l'expert-comptable (FEC22-E1 à E14) → « LE FEC D'UN BNC EN TRÉSORERIE : LES VINGT-DEUX CHAMPS, LA CONCEPTION ».
- **L'export vers un logiciel comptable** (le FEC et ses pièces en ZIP pour pivot ; `lib/profilsDExport.ts`) : ACD, le texte délimité,
  et Quadra et le TRA derrière leurs drapeaux baissés, leurs réglages non gardés (`logiciels_d_export()` ne connaît qu'`acd` : les
  garder est une migration, EXP3-Q4) ; deux de nos journaux sous un même code n'écrivent qu'un libellé, celui du premier, dit avant le
  clic ; aucun réglage préchoisi, « à saisir » tant qu'il manque, jamais un défaut (`lib/reglagesDExport.ts`) ; d'un exercice validé,
  un caractère hors de l'encodage se remplace (la lettre sans son accent, sinon « ? », un point de code pour un, « œ » compris, pour les
  trois profils, `remplacerHorsDe`), nommé avant le clic sur les seules lignes qui partent dans le fichier du profil
  (`lignesQuiPartent`), le FEC intact ; non validé, l'export se refuse et dit le remède (`remedeDuCaractereHorsDeLEncodage`) ; par
  période (`lib/exportParPeriode.ts`) : « Exercice entier » d'emblée, à l'octet ; un mois, un trimestre ou des bornes DANS l'exercice
  tranchent le fichier de l'exercice (les numéros d'ACD ceux de l'exercice, une écriture jamais coupée, l'équilibre au centime, le ZIP
  des pièces de la période, les mois non couverts en attention) ; le journal des exports ne note que les fichiers ACD, après leur
  téléchargement, par le cabinet du dossier seul (`noter_export_vers_un_logiciel`) : « déjà exportée le … par … », « une écriture de
  cette période a changé depuis » (une empreinte de la période), des attentions, jamais un refus ; le texte délimité, ses préréglages
  sourcés « à éprouver », aucun inventé, rien mémorisé, ses journaux pris aux réglages d'ACD ; restent l'essai chez l'expert-comptable
  et EXP-Q2 à Q5 → « EXP1 : L'EXPORT VERS UN LOGICIEL COMPTABLE, PROFIL ACD ».

### La répétition générale des migrations préparées

Les préparées s'appliquent seules et en chaîne (la double authentification en dernier), leurs essais justes, `rls.sql` sans faute,
chaque retour rend la signature d'avant (EXD2 garde `btree_gist`) ; toute garde de suppression a sa ligne au contrôle 141 de
`validationExercice.sql` ; toute préparée qui remplace une fonction vérifie l'empreinte du corps qu'elle remplace
(`remplacementsDesPreparees.test.ts`) et un retour qui remplace une fonction celle du corps que sa migration a posé
(`retoursQuiRemplacentUneFonction.test.ts`) → « LA RÉPÉTITION DES MIGRATIONS PRÉPARÉES REFAITE À 284 ». Rejouée à 352 le 01/01/2027 :
les vingt justes seules et en chaîne, e7a refuse, les onze blocs à coller à jour. Le bloc à coller d'une préparée qui en suppose une autre
prend une version POSTÉRIEURE à celle du bloc de celle-ci (`rejouer.py` rebâtit l'export dans l'ordre des versions) → « 01/01/2027 — LA
RÉPÉTITION DES PRÉPARÉES À 352 ». Sous le mode automatique de
la session, son garde-fou peut refuser `apply_migration` malgré l'accord : ne rien contourner, le cabinet colle ou quitte ce mode le
temps de l'appel → « 28/12/2026 — LES 119 ET 122 EN PRODUCTION (339, 340) ».
La veille sous le 15/01 ne joue ni 12o ni ce qui l'attend (12s, 12u, 12j de janvier) : le RÉSUMÉ de la répétition compte ses constats
depuis le 01/01/2027 ; `second-compte` et `tout-le-parcours` se rejouent sous le 20/01 → « 01/01/2027 — LA VEILLE REJOUÉE À 352, PASSES
1 À 5 ».

## Feuille de route — page Notion à tenir à jour

La feuille de route vit dans Notion, pas ici : « jd-precompta — état des lieux et route vers le cabinet autonome »
(https://app.notion.com/p/3df6a715e8ad81148546d58c449c593a), base inline « Feuille de route — du premier commit au
cabinet autonome », triée par `Ordre` : le livré (phase 0), puis le restant dans l'ordre de ses dépendances (phases 1 à
7).

- **Chantier terminé** : `État = Fait`, `Effort = Fait`, `Phase = 0 — Livré`, et `Quand / ce qui bloque` complété (la
  date, ce que le travail a changé, coûté ou révélé). Les autres lignes gardent leur `Ordre`.
- **Une ligne dit l'état et ce qui reste, en résumé** ; le récit va dans HISTORIQUE.md, jamais dans la ligne (décision
  du cabinet du 18/10/2026, qui a fait résumer les longues lignes, leurs étapes restantes intactes).
- **La case « MVP »** (28/10/2026) : cochée sur ce qui compte pour le premier dossier réel ; l'encadré « Le MVP » de la
  page de tête dit quelle partie de chaque ligne, et suit chaque changement de la case.
- **Un chantier apparu en route reçoit sa ligne** (souvent un défaut trouvé en passant), avec sa case « Hors BNC ».
- **Trois barres d'avancement en tête de page**, recomptées dans la même édition que la ligne, par une requête sur la
  base (`GROUP BY "Phase", "État"`), jamais de tête : la part des lignes à `État = Fait` parmi celles qui ne sont pas en
  phase « 7 — Hors d'atteinte » ; puis la même sans les lignes `"Hors BNC" = '__YES__'` (celles qui ne servent qu'aux
  dossiers BIC / IS — la case porte la décision, pas la phase). Dix cases, une 🟩 par dizaine faite, arrondie au plus
  proche. Une ligne vaut une ligne : la barre compte des chantiers, pas du temps, et la phrase sous elle le dit. Une
  troisième barre, « Le MVP » (décision du cabinet du 08/11/2026), compte de même les seules lignes cochées « MVP » hors
  de la phase 7, recomptée dans la même édition.
- **Installation sur site : en attente** (décision du cabinet du 25/09/2026, sous-page « Rester migrable vers une
  installation sur site ») : ne pas ouvrir ce chantier en passant (pas de module OCR ou LLM commun, pas de file
  d'attente, pas de SMTP). Seule exception admise : une fonction redéployée pour une AUTRE raison peut passer son
  domaine, son modèle ou sa région en variable d'environnement.

## Problèmes connus importants

### Advisors Supabase — ne pas repartir en chasse à chaque audit → « Les advisors de sécurité Supabase »

- `auth_leaked_password_protection` : levé le 12/11/2026 — l'organisation `dloewvpmposfbvdwtqfz` au plan Pro, le cabinet
  a activé au tableau de bord le refus des mots de passe divulgués et la longueur minimale à 10 (l'advisor ne le signale
  plus).
- `anon_/authenticated_security_definer_function_executable` : vérifiés bénins par impersonation. Chaque fonction
  `SECURITY DEFINER` qui écrit contrôle l'accès avant toute lecture ; `garder_*`, `prochain_numero_facture` et
  `attribuer_numero_facture` ne sont exécutées par aucun rôle ; une lecture ne rend que ce que son essai vérifie. À
  revérifier : qu'une NOUVELLE fonction `SECURITY DEFINER` n'écrive pas sans contrôle interne.
- `rls_enabled_no_policy` sur `super_admins`, `superpdp_credentials`, `facture_numerotation`, `devis_numerotation`,
  `connexions_bancaires`, `connexions_plateformes`, `originaux_liberes`, `contacts_numerotation`, `consommations_de_l_assistant`, `cles_des_lots_teletransmission`, `lots_teletransmission_importes`, `lectures_directes_d_extract_piece`, `receptions_reservees`, `envois_du_jour`, `pages_du_jour` : volontaire. `function_search_path_mutable` sur `retour_declencheur` : bénin (`immutable`,
  ne nomme aucun objet).

### Base de données et schéma

- **Un export de schéma n'est pas un schéma** : des objets créés hors migration vivent dans `socle/`, que `socle.py` et
  `inventaire.py` comparent au catalogue ; l'export se REJOUE dans une base vide depuis le 07/11/2026
  (`supabase/schema/reprise/rejouer.py`, le socle intercalé objet par objet, PLAN_DE_REPRISE.md §4) et redonne la
  production, `signature.sql` égal sur ses neuf familles ; un écart créé hors migration (`pieces.uploaded_by` nullable)
  vit dans `reprise/ecarts_hors_export.sql` ; à rejouer après chaque lot de migrations ; les onze catégories communes de la
  production (identifiants, comptes, postes) dans `reprise/categories_communes.sql`, posé en dernier, sinon une restauration
  les double (REPBASE-Q1) ; la restauration se refuse avant toute écriture devant une commune absente sous son identifiant
  dont le code est déjà là, ou sur une lecture des communes partielle (`lib/categoriesCommunesALaRestauration.ts`, REVUE-Q1 (A))
  → « UN EXPORT DE SCHÉMA N'EST PAS UN SCHÉMA », « L'EXPORT REJOUÉ DANS UNE BASE VIDE »,
  « REPBASE-Q1 : LES CATÉGORIES COMMUNES DANS UNE BASE REBÂTIE ».
- **Une colonne GÉNÉRÉE ne se restaure pas, elle se recalcule** (`COLONNES_GENEREES`, `planReinsertion`) ; une empreinte
  qu'une GARDE vérifie reste une colonne ordinaire → « UNE COLONNE GÉNÉRÉE NE SE RESTAURE PAS, ELLE SE RECALCULE ».
- **La sauvegarde a deux formats** (`VERSION_SAUVEGARDE`) : 1, les lignes ; 2, plus les logos des factures (`fichiers`,
  chacun vérifié par son empreinte) ; un format 1 se restaure toujours, un plus récent se refuse à la LECTURE → « LE
  LOGO DES FACTURES DANS LA SAUVEGARDE ».
- **Deux défauts d'intégrité établis le 19/12/2026, corrigés** : la pièce que seule une écriture libre validée cite n'était pas
  figée (le cabinet en changeait le fichier ; P3-INTEG (A), la 63, 335, 25/12/2026 : son fichier et son identité figés, elle reste
  hors de l'empreinte de l'exercice, P3-INTEG (B) non tranchée) ; un `created_at` fourni à l'insertion gardé tel quel (P4-DATE) : la
  64 (334, 24/12/2026) le pose par la base sur `pieces`, `documents_divers` et `piece_commentaires`, l'insertion du
  super-administrateur (la restauration) exceptée → « ONZIÈME VAGUE », « 25/12/2026 — TROIS MIGRATIONS EN PRODUCTION (335 À 337) ».
- **Ce qui doit être tout ou rien vit dans une fonction SQL** (`SECURITY DEFINER`, accès vérifié, colonnes énumérées).
  Le TypeScript testé n'est pas réécrit en SQL, sauf quand la base doit VÉRIFIER une écriture : même calcul, en entiers,
  confronté à une table relevée en base.
- **Un index unique PARTIEL ne peut pas être visé par un upsert** : contraintes TOTALES, `nulls not distinct` quand deux
  NULL doivent se heurter → « Un index unique PARTIEL ».
- **`ON DELETE SET NULL`** : adjugé relation par relation, les liens qui mentiraient gardés par un contrôle ; une
  restauration qui sacrifierait un lien le dit (`LienPerdu.effacable`) → « LA FAMILLE `ON DELETE SET NULL` EST CLOSE ».
- **`dossier_id` NULLABLE** sur `categories` et `natures_immobilisation` : une ligne à `dossier_id` nul est COMMUNE À
  TOUS LES CABINETS, écrite par le super-administrateur seul (sinon écartée SANS LEVER) ; jamais `WHERE dossier_id = ?`
  seul (`lib/categoriesCommunes.ts`) ; le compte d'une catégorie, du dossier ou commune, est de classe 6 ou 7, la base refuse tout autre
  (`lib/categoriesDuDossier.ts` le redit) → « CINQ DÉFAUTS RELEVÉS EN CONCEVANT LE PLAN COMPTABLE PERSONNALISABLE ».
- **`id` n'est pas la clé primaire partout** (`CLES_PRIMAIRES`) ; une table auto-référencée se restaure en deux passes
  ou par vagues ; le plan Pro (depuis le 12/11/2026) sauvegarde la base chaque jour, jamais les fichiers du stockage.
- **Une table préparée et non appliquée se déclare au plan de sauvegarde derrière son drapeau** (`*_PREVU(E)S`,
  `auPlanAujourdHui`) : la lire avant sa migration ferait échouer toute sauvegarde → « LES DEVIS, EN BASE ».
- **Un type de `types.ts` décrit la table**, NOT NULL compris — et les déclencheurs comptent (`dossiers` remplit
  `cabinet_id` et `code_email` s'ils sont nuls) ; les quatre colonnes de `cotisations_declarees` posées par la
  régularisation y restent facultatives : une lecture par liste de colonnes distingue l'absente de la nulle
  (`lueAvecSaDescription`).
- **Un drapeau qui attend une migration se bascule d'abord en SIMULATION** (le fichier posé dans l'export, le drapeau
  levé, la suite ENTIÈRE). Une réplique se monte en UTF8 ; un ordre de texte qu'une fonction ou un essai doit tenir
  s'écrit `collate "C"` → « LA BANQUE DU CLIENT EN BASE ». Depuis le 06/11/2026, en PostgreSQL 17 et en ICU `en-US`,
  comme la production (PG 16 ignore MAINTAIN ; en libc, l'ordre des index diffère) → « LA RÉPLIQUE MÈRE EN POSTGRESQL
  17 ». La réplique mère, hors du dépôt, reste ARRÊTÉE et ne se supprime JAMAIS, même pour libérer le disque : on la
  copie (`cp -a`) → « LA RÉPLIQUE MÈRE REMONTÉE DEPUIS LE CATALOGUE ».

### Lectures et écritures Supabase

- **Une mise à jour lit la ligne qu'elle a écrite** (`.select('id').maybeSingle()` : aucune ligne = « changé depuis, ou refusé »,
  jamais un succès) et, quand une lecture a rempli ce qui part, retient la version lue en filtres (`lib/versionLue.ts`) ; gardé par
  `misesAJourAvecLeurVersion.test.ts`, exceptions comptées ; une suppression lit la ligne retirée (`AUCUNE_LIGNE_RETIREE`), un upsert qui écrase
  est compté (VERS-Q3, le scanner seul : ceux des formulaires attendent VERS-Q1) → « LES MISES À JOUR DU NAVIGATEUR LISENT LEUR LIGNE », « COURSES-Q1, COURSES-Q2, VERS-Q2 ».
  La version d'une ligne (`updated_at`) est tenue par la base sur cinq tables (`lib/versionTenueParLaBase.ts`) ; la fiche d'une pièce,
  Banque, les informations du dossier, les gestes d'un champ sur `dossiers` et `vehicules`, les repères de l'Estimation et le
  prévisionnel la retiennent, la version rendue gardée (`LIGNE_ECRITE_ET_SA_VERSION`) → « RETVERS-Q1 ».
- **Une écriture est vérifiée**, jamais supposée réussie : `{ error }` lu et DIT (`ecrituresVerifiees.test.ts`,
  `edgeFunctionsEcritures.test.ts`) ; un `return` seul en fin de ligne JETTE l'écriture qui suit → « LES ÉCRITURES DU
  NAVIGATEUR LISENT LEUR ERREUR ».
- **Un lot d'insertion nomme l'UNION des clés de ses lignes** (NULL dans ce qu'une ligne omet) : la restauration
  n'envoie que des lots de même forme (`lotsDEcriture`) → « UN LOT D'INSERTION NE MÊLE PLUS DES LIGNES DE FORMES
  DIFFÉRENTES ».
- **Deux clés étrangères entre deux tables : l'embarquement nomme la sienne** (`factures_emises!facture_lignes_facture_id_fkey!inner(…)`,
  `embarquementsNommes.test.ts`) ; sinon PostgREST refuse, et les faux clients des tests ne le voient pas → « LES LIGNES
  D'UNE FACTURE EMBARQUENT LEUR FACTURE PAR UNE RELATION NOMMÉE ».
- **Qui prend `data` prend `error`** ; un échec tombe du côté FERMÉ. **Le vide est une AFFIRMATION** : il ne se dit que
  d'une liste lue en entier et revenue ; avant, « Chargement… », et ce qui s'en calcule attend ; une clé qui change
  repart en chargement (`ecransAvantLecture.test.tsx`, `clientRetenu.ts`) → « AUCUN ÉCRAN N'AFFIRME LE VIDE AVANT
  D'AVOIR LU ».
- **Une lecture partielle — ou pas encore revenue — se SIGNALE et ne COMMANDE aucune écriture**
  (`BandeauLecturePartielle`) ; le second garde d'`ecransAvantLecture.test.tsx` tente chaque geste sans réponse revenue
  → « ET UNE LECTURE PARTIELLE COMMANDAIT ENCORE DES ÉCRITURES », « UNE ÉCRITURE COMMANDÉE PAR UNE LISTE PAS ENCORE
  REVENUE ». **Lecture → formulaire → écriture de tous les champs** : une lecture ratée n'offre AUCUN formulaire → « ET
  LA MÊME LECTURE SERT À REMPLIR UN FORMULAIRE ».
- **PostgREST plafonne les lignes rendues sans le dire** : toute collection passe par `lireTout` (`count: 'exact'`, tri
  TOTAL terminé par la clé primaire ; `lecturesPaginees.test.ts`, `lecturesSignalees.test.ts`) → « Et la TABLE se pagine
  aussi ». **Une lecture que deux écrans comptent s'écrit une fois** ; un compte ne se dit que de listes TOUTES lues en
  entier. **Une liste plafonnée dit qu'elle l'est** (`tronque`).
  Une liste changée entre deux tranches (compte ou `id` revenu) se relit une fois, puis se dit partielle → « 01/01/2027 — LES
  CORRECTIONS DE LA RELECTURE, SECONDE PARTIE ».
- **Stockage** : tout retrait par `retirerFichiers` (journalise, ne lève jamais) ; `list()` se pagine ; la suppression
  d'un dossier rend un bilan ; celle d'un cabinet retire son logo PUBLIC, la ligne d'abord, les
  fichiers de son seul préfixe ensuite (ligne 22.61) → « LA QUESTION QUI DÉCIDE N'A JAMAIS ÉTÉ POSÉE DU STOCKAGE »,
  « DELETE-CABINET RETIRE LE LOGO DU CABINET ».
- **Les bornes des seaux** (`lib/bornesStockage.ts`) : tout dépôt passe par un `preparer…` : le type décidé par
  l'application (jamais `file.type`) et la taille jugés AVANT l'envoi, un Blob RÉÉTIQUETÉ ; pièces PDF, JPEG, PNG, CSV,
  20 Mio (au dépôt du praticien, un relevé OFX ou QIF aussi, reconnu à son extension et à son contenu, en texte brut, rangé en relevé bancaire
  sans lecture : `preparerDepotDuPraticien` ; l'import du cabinet inchangé ; `receive-email` par la même règle, les blocs `formatOfxQif` et `releveOfxQif` copiés, `releveOfxQifALaReceptionCopie.test.ts` → « PRAT-OFX-Q1, MAIL-REPONSE-Q2, PAGES-Q3 ET SORTIE151-Q1 », « PRATOFX-Q2 ») ; packs ZIP, XLSX, 50 Mio ; logos PNG, JPEG, WebP, 500 Kio, jamais de SVG ; `ventes` 20 Mio, PNG, JPEG,
  PDF, texte brut et CSV, un logo de facture restant PNG ou JPEG, 500 Kio ; une photo HEIC, même nommée « .jpg », se refuse sur ses octets, convertie en JPEG dans le navigateur avant le dépôt (`lib/conversionHeic.ts`, une seule conversion par libheif à la fois, `FILE_DE_LIBHEIF` ; libheif-js 1.23.5 épinglé, ses mentions sous `public/licences/`, `licencesDesComposants.test.ts` ; libheif sous 50 Mio et l'aire lue, la voie native ramenée à 4 096 px et 16 777 216 px, un refus de dimensions dit `CONVERSION_TROP_GRANDE` ; la page « Licences des composants » du menu du compte, `pages/LicencesDesComposants.tsx`, et les archives que le cabinet garde, `docs/licences-des-composants.md`) → « DIXIÈME VAGUE », « ONZIÈME VAGUE » ; les mêmes en base (`bornesStockage.test.ts`, `depotsDansLesSeaux.test.ts`) → « LES BORNES DES SEAUX DU STOCKAGE ».
- **L'import en lot réessaie ses seuls fichiers en erreur rejouables** (`lib/rejeuDuLot.ts`) : jamais un refus
  définitif, un doublon, un refus rendu par la base ni une ligne dont le fichier est resté ; les empreintes relues d'abord → « IMPORTLOT-REJEU-Q1 (A) ».
- **Une pièce jointe écartée se dit** : un `upsert` qui ne fait rien sur la clé (l'empreinte des identifiants Resend),
  jamais le nom, l'expéditeur ni l'objet ; raisons format, poids, `depot` (toute autre perte), `vide`, `bordereau` (BOR6) ; « vue » par
  `marquer_pieces_jointes_vues` seule, l'insertion de restauration au super-administrateur ; le journal compte, ne
  recopie rien ; l'adresse de collecte ne se compose que dans `lib/adresseCollecte.ts` → « UNE PIÈCE JOINTE ÉCARTÉE À LA
  RÉCEPTION PAR E-MAIL SE DIT AU CABINET ». Le code d'un dossier NEUF (`generate_code_email`, au socle) translittère une liste
  fermée de lettres accentuées, coupe sa base à 48 caractères, « dossier » si elle est vide ; aucun code existant ne change → « 04/12/2026 — ACCES1 ET CODEMAIL EN PRODUCTION (292, 293) ».
- **Une suppression se confirme, et la confirmation NOMME ce qu'on perd** → « UNE SUPPRESSION SE CONFIRME ». En lot, la
  ligne d'abord, le fichier seulement si la base a RENDU la ligne (`.select('id').maybeSingle()`), le bilan dit
  (`lib/bilanSuppression.ts`).
- **Un fichier s'ouvre par `lib/apercu.ts` seulement** (pas de `noopener`, retour de `window.open` lu ; l'onglet s'ouvre VIDE dans le geste, avant toute attente, `opener` coupé, puis reçoit l'adresse — Safari iOS bloque une fenêtre ouverte après une attente ; un appelant qui attend d'abord réserve l'onglet, `reserverUnOnglet`, `ouvrirApercuDans`, `fermerLOnglet` → « SIXIÈME VAGUE » ; un fichier qui ne s'affiche pas, un pack, se télécharge dans l'onglet courant par `telechargerDuStockage` ; chaque appelant sous un verrou testé AVANT l'onglet réservé, `ouvrirJustificatif` sous un verrou par chemin) → « UN BOUTON QUI
  OUVRE UN FICHIER ».
- **Un fichier se télécharge par `lib/telechargement.ts` seulement** (l'adresse libérée après une minute, Safari iOS ; `telechargementsDifferes.test.ts`) ; un état CSV
  qu'un tableur ouvre passe `lib/csvPourTableur.ts` (CWE-1236), le FEC, ACD, le texte délimité et la fiche client restant à l'octet → « DIX AGENTS EN PARALLÈLE, SUITE ».

### Edge Functions : déploiement, clés, copies

- **Les versions déployées** de chaque fonction et le commit de chacune se lisent dans HISTORIQUE.md (la dernière entrée de
  redéploiement → « 28/12/2026 — NEUF EDGE FUNCTIONS REDÉPLOYÉES » ; `agent-comptable` seul redéployé depuis, le 29/12, v82 →
  « 29/12/2026 — PATIENTSQL-Q7 : LA PRÉPARÉE 218 ») et par `list_edge_functions`, jamais ici.
- **`verify_jwt`** : `deploy_edge_function` le REMET à `true` si on l'omet ; toujours la valeur de
  `supabase/config.toml` (`configFonctions.test.ts`) ; `receive-email` à `false` → « ET DÉPLOYER PAR L'OUTIL MCP REMET
  `verify_jwt` ».
- **Un déploiement se vérifie** : la copie déployée comparée au dépôt AVANT d'écraser, puis `allerretour.py` ; l'outil
  décode les `\uXXXX` → « Déployer une Edge Function via l'outil MCP décode les échappements » ; les bordures `─`
  répétées d'abord par `bordures.py`, le texte ENVOYÉ relu dans le journal → « LES BORDURES SE RECOPIENT ». Les fonctions
  ne se recopient plus (de 10 à 300 Ko ; la recopie de l'assistant est refusée ou coupée) : une ligne IMPORTE leur fichier du
  dépôt public à un commit écrit en entier, `allerretour.py` compare le fichier de ce commit au dépôt, et revenir en
  arrière ne change que le commit → « L'ASSISTANT SE DÉPLOIE PAR UNE LIGNE QUI IMPORTE LE DÉPÔT ». **Un commit n'est pas un
  déploiement, un déploiement n'est pas une autorisation** ; `bright-task` (410, hors du dépôt) : à supprimer quand un outil le
  permettra, ne pas réenquêter → « UN DÉPLOIEMENT N'EST PAS UN COMMIT NON PLUS ».
- **Clés de Supabase** : les historiques sont quittées ; le bloc `cleSupabase` lit les nouvelles ; une fonction appelée
  sans session passe à `verify_jwt = false` avec son propre contrôle → « LES CLÉS HISTORIQUES DE SUPABASE SONT
  QUITTÉES ». **`extract-piece`** : un compte RATTACHÉ ou la clé secrète en `apikey`, avant le corps ; l'inscription
  publique est fermée → « ET LA FONCTION DE LECTURE ÉTAIT OUVERTE ».
- **`evaluer-extraction` facture seulement dans sa fenêtre datée** (`ESSAI_OUVERT_JUSQU_A`) : commiter APRÈS la
  fermeture (`categorisationIaCopie.test.ts`) → « LE HARNAIS DE MESURE ÉTAIT UNE PORTE PUBLIQUE ». **Un corps mal
  formé** se refuse en 400 français avant toute dépense ; un journal ne recopie pas la réponse illisible d'un modèle.
- **Le mur d'une fonction est à 150 s** (`extractPieceBudget.test.ts`) ; Textract se pagine (`NextToken`) ;
  `tsconfig.edge.json` ne garantit que le CODE MORT.
- **Copies gardées** (un garde par bloc, dont `historiqueDuClient`, seule barrière entre le fil du navigateur et le
  modèle) → « ET LE SEUL INVARIANT DE SÉCURITÉ DU DÉPÔT ». **Chaque Edge Function s'appelle en HTTP dans la suite** : sa
  vraie source devant un monde factice (`fonctionsEdge.ts`, `contratsFonctions.ts` : aucune dépense avant un refus, ni
  secret ni valeur de pièce au journal) ; `DEFAUTS_CONNUS` au nombre près → « LES EDGE FUNCTIONS S'APPELLENT EN HTTP ».

### Scanners de source : la doctrine

- **Une liste d'inclusion tenue à la main ne contient que ce à quoi on a pensé** : un scanner part de TOUT ; une forme
  non reconnue est une faute ; une exception porte sa raison ET un nombre ; un plancher distingue « zéro faute »
  d'« aveugle ».
- **Lire l'EXPRESSION, jamais la ligne** ; un corps s'arrête au `.from(` suivant. Chaque scanner est éprouvé par un
  défaut PLANTÉ et par mutation. Le scanner voit qu'on CALCULE, le compilateur (`noUnusedLocals`) qu'on LIT, le test
  d'écran que ça ATTEINT l'opérateur.
- `npx tsc --noEmit` ne vérifie rien ici : `npx tsc -b`. `cmd | tail && echo OK` ment : lire `${PIPESTATUS[0]}`. Une
  phrase qui annonce un test nomme son fichier, et le test existe → « UNE PHRASE QUI ANNONÇAIT SON PROPRE TEST ».
- **La relecture adverse du 26/12/2026** (cent périmètres, chaque constat relu par un vérificateur) : sept groupes corrigés le 26/12, soixante-sept défauts de plus le 28/12, les deux derniers le 01/01/2027 : plus aucun ne reste (`docs/relectures/2026-12-26-defauts-confirmes-restants.md`) → « 26/12/2026 — CENT RELECTEURS ADVERSES ».
- **Les relectures adverses du 01/01/2027** (six campagnes, 256 périmètres, 182 constats confirmés par leur vérificateur, aucun bloquant) : chaque constat corrigé dans la journée (son identifiant dans le message du commit) ou porté en fiche sur la page des arbitrages → « 01/01/2027 — SIX RELECTURES ADVERSES ».
- **Chercher toutes les copies avant de corriger la première** (`depot.ts`, `importFichiers.ts`, Edge Functions
  comprises) : chercher la VALEUR. **Le nom `notes` est réservé** (`notesInternesEcritures.test.ts`).

### Dates et fuseaux

- **Calendrier civil** (`lib/format.ts`) ; un `created_at` est un INSTANT ; jamais `toISOString().slice(0, 10)` sur
  « maintenant » (`datesUtc.test.ts`) ; côté Edge Functions, le jour de Paris par `Intl` → « ET CETTE RÈGLE-LÀ N'ÉTAIT
  GARDÉE PAR RIEN ».
- **Un test ne tire jamais l'année, le mois ni le jour de l'horloge de la machine** (`horlogeDeLaMachineDansLesTests.test.ts`, 24/12/2026 : tous les tests de `src/` et les fabriques de `src/test/`) ; le jour de Paris par `anneeEtMoisEcoules`/`aujourdHuiAParis`, une date fixe, ou une exception comptée → « L'HORLOGE DE LA MACHINE DANS LES TESTS, GARDÉE PAR UN SCANNER ».
- **Un essai de la base tire ses dates du jour de Paris, jamais d'une année en dur** : il ne compare l'horloge à une année ou à une
  date en dur que pour une borne basse, et une année de référence se joue décalée sur l'année qui précède le jour à Paris
  (`annee_de_l_essai`, `essaisALHorlogeDuJour.test.ts`) → « 01/01/2027 — CINQ ESSAIS SE JOUENT À TOUTE DATE : L'ANNÉE DE L'ESSAI ».
- **`formatDate` discrimine sur la FORME** ; jamais `new Date(v).toLocale…String` sur une valeur
  (`datesAffichees.test.ts`) → « UNE DATE CIVILE N'A PAS DE FUSEAU ». **« Maintenant » ne se lit jamais au chargement
  d'un module** (`maintenantFige.test.ts`) → « LU AU CHARGEMENT D'UN MODULE EST FIGÉ ».
- **Un montant d'un formulaire fiscal s'arrondit par `lib/arrondiFiscal.ts` seul** (la valeur absolue à l'euro le plus proche, 0,50 pour 1, puis le signe ;
  2035, 2035-E, 2035-SD et 2033 ; 2035-ARRONDI-Q2 (A), BOI-IR-LIQ-20-20-40, § 50) → « QUATRE RÉPONSES ÉCRITES : L'ARRONDI DE LA 2035 ».
- **Un écran resté ouvert relit le jour de Paris** (`lib/jourDeParis.ts`, 19/12/2026) : `useJourDeParis` au retour sur l'onglet et à minuit, `useDateDuJourProposee` pour une date proposée, qui suit le jour tant que la saisie ne l'a pas changée, jamais après (facture, avoir, CA3, devis, balance reprise jusqu'au fichier choisi) → « HUITIÈME VAGUE ».
- **L'exercice proposé à l'ouverture d'un dossier** (JANV-Q1 à Q3, `lib/exerciceOuvertParDefaut.ts`, `exerciceEncoreReclame`) : le précédent tant qu'il n'est ni clôturé ni validé, une seule règle pour l'ouverture, la tuile « Relevés » et la carte des paramètres de Cotisations sous « Toutes » ; le premier défaut atteint est gardé (`AnneeContext`), il ne saute pas après une clôture. PREMIERE-ANNEE-JANV-Q1 (B), `PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE` levé le 25/12/2026 : en janvier, « Nouveau dossier » propose l'année précédente. Chez le client, pièces et appels de l'année ne se réclament ni ne se comptent avant la fin de son premier mois (JANV-Q4, `piecesEtAppelsReclames`), la Vue d'ensemble et le tableau de bord aussi (JANV-Q5, Q9), l'accueil et « Mes pièces » relisant le jour (`useJourDeParis`, JANV-Q10) ; la carte « état du dossier » dit en janvier qu'aucun mois n'est fini, sans pastille d'alerte ; le jour s'écrit « 1er » (`jourEnLettresAParis`) et la variation de trésorerie nomme son mois (`variationDuDernierMois`) → « ONZIÈME VAGUE » ; un cabinet sans dossier voit « Premiers pas », au chef seul (`lib/premiersPasDuCabinet.ts`), la première année tenue dit ce qu'elle réclame, en janvier l'exercice qui vient de finir (`lib/phraseDeLaPremiereAnnee.ts`, PREMIERE-ANNEE-JANV-Q1 (B)) → « HUITIÈME VAGUE ».
- **Annualiser** : diviser par les mois RÉELLEMENT écoulés, refuser sous un mois → « ET LE MÊME ÉCRAN DIVISAIT PAR LE
  NUMÉRO DU MOIS ». **Au 1er janvier on réclame encore l'exercice précédent tant qu'il n'est pas CLÔTURÉ** (ni validé, dans la
  Vue d'ensemble, VUE-Q1 ; le tableau de bord aussi, sous un badge à part, VUE-Q2) → « ET AU 1ER
  JANVIER, LES TROIS ÉCRANS ».
- **`parseDate`** relit sur le calendrier civil ; `toIsoDate` garantit quatre chiffres et refuse le futur → « Le dernier
  recours de `parseDate` ». **Le calendrier fiscal** (`lib/echeancesFiscales.ts`) se lit À PARIS, sur les onze jours
  fériés, la CFE reportée au premier jour ouvré, les options de son prélèvement au calendrier du cabinet seul
  (`echeancesDesOptionsDeLaCfe`) ; les acomptes et le solde de l'IS (`CALENDRIER_IS_EXPORTE`, baissé) gardent leur date légale, le jour
  non ouvré dit, aucun texte ne les reportant ; la taxe sur les salaires (2502-SD, 15 janvier) au cabinet seul, hors de « Mon
  échéancier » (`echeancesDeLEmployeur`, ECHTS-Q1), tue d'un dossier en franchise ou redevable, et l'attention
  `taxe-sur-les-salaires-a-examiner` d'un exonéré qui verse des salaires (`lib/taxeSurLesSalaires.ts`, aucun calcul) ; la CA3 d'un dossier redevable, au mois, par `echeancesTva` du client réutilisée (`lib/ca3AuCalendrierDuCabinet.ts`) → « COMPARAISON N° 5 », « LA TAXE SUR LES SALAIRES À EXAMINER », « LA CA3 AU CALENDRIER DU CABINET ». **Un test de date choisit son fuseau** ;
  `vi.useFakeTimers({ toFake: ['Date'] })` seulement ; jamais l'heure de la machine pour un millésime (douze cas corrigés le 24/12/2026).

### Écrans : verrous, courses, signaux

- **Le focus perdu après un geste se rend** (`lib/focusApresGeste.ts`) dans les fiches d'un mouvement et d'une pièce
  et la caisse — le message `data-focus-apres-geste`, sinon le titre ; le banc en fait une faute là (`GESTES_AU_FOCUS_RENDU`).
  Le bouton d'un point ouvre Banque sur le filtre que sa phrase nomme (`lib/filtreDeBanqueDemande.ts`).
  Une fenêtre (`role="dialog"`, `aria-modal`, son titre `fenetre-…`) porte `useFocusDeLaFenetre` : toutes, avec trois paramètres sans défaut — `fermer` (la fonction de son « Annuler »), `enCours`, `saisieModifiee` (ce qu'on perd, déclaré, nul sinon) —, ou `CarteDeFenetre` pour une fenêtre écrite dans sa page : Tab tourne dedans, Échap ferme, jamais sous une écriture, après une question si une saisie a changé (`lib/clavierDesFenetres.ts`, `focusDesFenetres.test.tsx`) → « LES FENÊTRES DU CABINET EN DIALOGUES », « FEN-Q1 : ÉCHAP ET TAB ».
- **Ce que le navigateur écrit sur sa lecture se relit juste avant** (`lib/relectureAvantDEcrire.ts`) : « Générer », « Régénérer » et l'import d'un relevé n'écrivent rien si le brouillon ou le relevé a changé depuis la lecture ; rien en base n'empêche le doublon, la fenêtre de deux clics simultanés reste (COURSES2-Q1, Q2 ouvertes) → « LES COURSES D'UN DOSSIER : CE QUE LE NAVIGATEUR ÉCRIT SUR SA LECTURE ».
- **Un verrou d'exécution est un `useRef`**, posé AVANT le `try`, relâché dans un `finally` (après la relecture), sous
  un nom à lui ; deux clics dans le MÊME `act` (`verrousExecution.test.ts`) ; toute fonction d'écran qui écrit passe un
  verrou ou une enveloppe (`sousVerrou`, `agir`) (`verrousEcritures.test.ts`) → « Un verrou d'exécution est un
  `useRef` », « LES GESTIONNAIRES D'ÉCRITURE SANS VERROU ».
- **Une lecture plus lente écrit en dernier** : le drapeau d'annulation se pose avant la première écriture → « UNE
  LECTURE PLUS LENTE ÉCRIT EN DERNIER » ; une fonction de lecture qu'un effet appelle prend un numéro (`useDerniereLecture`,
  `lib/derniereLecture.ts`), `if (!courante()) return` après chaque attente, une relecture d'après un geste comprise, `setX(await …)` compris (`coursesDeLecture.test.ts`, COURSES-Q1) → « LES COURSES DE
  LECTURE DES ÉCRANS ». `AuthContext` ne pose plus la réponse de `getSession` après un événement (COURSES-Q2), ne relit les rôles qu'au changement d'IDENTIFIANT → « UN RETOUR
  SUR L'ONGLET RECHARGEAIT ». Banque : un seul verrou de rapprochement (`ecritureEnCours`) → « LE VOLET A OUVERT UNE
  COURSE ».
- **Une recherche filtre l'affichage, jamais un total ni un export** (`recherchesEtTotaux.test.ts`). Un état qui porte
  un sous-ensemble le dit dans son nom → « Un nom qui ment sur son filtre ». Un point de Checklist vérifie que sa cible
  peut MONTRER ce qu'il compte → « Un rapprochement qui hésite dit un symptôme ».
- **Un calcul refait pour chaque mouvement du relevé se mesure** sur un relevé fictif de 3 000 mouvements libres : ce
  qui parcourt le relevé ne se joue qu'après les signaux bon marché, qui ne font que filtrer → « LES CANDIDATS DU
  RELEVÉ ». Un groupe se complète en place (`push`), jamais `[...(m.get(k) ?? []), x]` → « CHARGE-Q2 ».
- **Un écran de saisie ne choisit pas l'exercice** à la place du cabinet (la balance reprise PROPOSE la première année tenue, sinon
  l'année en cours, `exerciceProposeALaReprise`) ; un champ devenu sans objet est remis à zéro
  dans la même écriture. **Un lot parallèle réserve l'empreinte** dans un `Set` avant toute attente, partagé par TOUS
  les lots de l'écran (`ClientUpload`, un `useRef`), libérée à la fin du dépôt, réussi ou non (`lib/depot.ts`) → « LE
  MÊME FICHIER DÉPOSÉ DEUX FOIS ENTRE DEUX LOTS ».
- **Un constructeur de requête n'est pas une promesse** : un module l'ATTEND, et une requête qui lève tombe du côté
  signalé. Les points de la Vue d'ensemble se calculent dans `lib/pointsDeLaChecklist.ts` et se lisent par
  `lib/checklistLecture.ts`, un point écrit `{ id: '…', …, severite: '…' }` (lu comme texte par deux tests) → « L'ÉCRAN
  DE LA RÉVISION ».

- **La tuile « Anomalies » de la Vue d'ensemble** compte les préalables bloquants de l'exercice affiché, la Vue d'ensemble montant le
  crochet de Clôture et ses lectures partagées (`lib/tuileDesAnomalies.ts` ; « … » avant leur retour, « — » sur une lecture partielle,
  sous « Toutes » jamais « bloque ») → « 22/12/2026 — VUE-SEV-Q2 (A) ». La bulle de l'assistant s'efface pendant le défilement
  (`lib/bulleAuDefilement.ts`) ; « Mes derniers envois » d'un accès « Dossier » dit « les dernières pièces de ton dossier » ; la part non
  déductible s'ouvre sur « — choisir — » (`jugerLaPart`) → « 20/12/2026 — SEPT RÉPONSES DU CABINET ÉCRITES ». Les années d'un dossier se
  relisent au changement d'onglet et après un geste (`useRelectureDesAnnees`).

### Comptabilité

- **Aucun nom de patient au FEC ni dans un refus** (sauf le débit classé hors des classes 7 et 41, sous Santé) : le tiers d'une
  pièce « autre » d'un dossier de santé est tu (EcritureLib ; CompAuxLib en engagement ; piste, ACD, Quadra, TRA, délimité ;
  `lib/tiersDesPiecesEnSante.ts`, `pieceAuxEcritures`, `tiersDesPiecesEnSanteAppelants.test.ts`), un achat gardant le sien ; un
  exercice validé garde son FEC figé, une ligne déjà au brouillon son libellé jusqu'à « Régénérer », ce libellé d'hier dit et offert à
  « Régénérer » (`lib/libellesARegenererEnSante.ts`) ; en base, les deux refus du virement groupé (`regler_pieces_par_mouvement`,
  redits par `lib/reglementGroupe.ts`) ne nomment pas le tiers d'une pièce, et les refus de la base nomment une pièce par sa date et
  son TTC, jamais son fichier (`lib/pieceSansNomDeFichier.ts`), une facture reprise par sa date et son montant, jamais son numéro
  (`lib/factureRepriseSansSonNumero.ts`), un contact sans son nom → « PATIENT-FEC-Q1 : LE TIERS D'UNE PIÈCE « AUTRE » EN SANTÉ ».
- **Trois portes vers l'écriture** : `categorie_id`, `compte_comptable`, `poste_2035`, à diagnostiquer ensemble ; une
  valeur par défaut connue s'applique d'elle-même.
- **Chaque mouvement du relevé s'écrit par une fonction SQL qui VÉRIFIE l'écriture composée par l'application**, d'un
  seul tenant ; elle ne supprime, ne juge et ne vérifie que les lignes PROPRES au mouvement, jamais celles d'une facture
  ou d'un encaissement (`lignesPropresAuMouvement.test.ts`) ; ses refus dits avant le clic, dans le même ordre ; les
  règles PROPOSENT, le clic écrit ; un mouvement dont le justificatif est peut-être au dossier n'entre jamais dans un
  lot ; un mouvement classé par ses encaissements de factures, ou réservé à eux (G2), ne reçoit aucun autre classement :
  sa fiche le dit et n'offre que ses gestes à lui (le classer par ses encaissements ou ses contre-passations, retirer ce
  classement, lui rattacher un encaissement ou une contre-passation, contre-passer sur un débit un encaissement
  déclaré ; `lib/mouvementsDesVentes.ts`), aucun lot ne le prend (`horsDesLots`, un paramètre obligatoire de chaque
  plan) et il se compte à part ; un mouvement libre qu'une vente facturée attend peut-être (`candidatsDuMouvement`) n'entre dans
  aucun lot non plus, et le lot des règles le dit « à rapprocher » ; l'exemplaire d'une facture source (G4) n'est la paire, le
  candidat ni le justificatif d'aucun mouvement, et une pièce de vente que G3 refuserait ne se valide dans aucun lot
  (`lib/lotsDeLaJumelleInversee.ts`, paramètres obligatoires) → « LES RÈGLES D'AFFECTATION PROPOSENT ».
- **Ce que la base tient du relevé** : un mouvement rapproché, classé ou cité ne change plus de date ni de montant ; un mouvement lié
  ne se supprime qu'avec son dossier (`mouvementLieNeSeSupprimePas.test.ts`, le jugement recopié) ; le type d'une pièce rapprochée ou
  payée par la caisse ne change pas (23514 pour tout auteur, sous les mots de l'écran, `lib/typeDUnePieceReglee.ts`), la course fermée
  côté relevé par un verrou partagé de la pièce ; une échéance rapprochée sans son écriture au centime retient la validation ; les
  montants d'un refus passent au format de l'écran (`messageErreur`, `lib/montantsDesRefus.ts`) → « 20/12/2026 — TROIS MIGRATIONS EN
  PRODUCTION (330 À 332) ET DEUX FONCTIONS REDÉPLOYÉES ».
- **Une cotisation payée depuis le compte PERSONNEL** est un apport (PCG art. 1211-10), face au compte du dirigeant, à
  la date saisie, jamais proposée ; un mouvement OU le compte personnel, jamais les deux → « UNE ÉCHÉANCE PAYÉE DEPUIS
  LE COMPTE PERSONNEL S'ÉCRIT ». Les écritures d'inventaire suivent la même règle → « LES DOTATIONS AUX AMORTISSEMENTS
  S'ÉCRIVENT » ; la 2035 se calcule depuis les sources et se compare aux écritures → « LA 2035 SE COMPARE AUX
  ÉCRITURES ».
- **En trésorerie, « Générer » n'écrit pas une pièce validée qu'aucun paiement ne règle** (`attendSonPaiement`) : dite sous le
  bouton et dans le bilan du geste, retenue à la validation (`pieces-en-attente-de-paiement`), dite par la concordance
  (`piece_sans_paiement`), écrite entière à la génération qui suit son paiement ; ni la note de frais face à l'exploitant, ni la
  pièce citée d'une reprise, ni une pièce payée en partie, ni l'engagement. Un rapprochement annulé et « Régénérer » retirent
  l'écriture d'une pièce que plus aucun paiement ne règle (jugée par son type d'abord, `ecritureRedateeSansPaiement` : seule la note
  de frais de l'exploitant est redatée), dit avant le clic, compté en attention. « Générer », « Régénérer » et l'import d'un relevé
  relisent juste avant d'écrire (plus bas, Écrans) → « DEMO2-Q4 (A) : « GÉNÉRER » N'ÉCRIT PLUS UNE PIÈCE QU'AUCUN PAIEMENT NE RÈGLE ».
- **En trésorerie, la note de frais de l'exploitant ne justifie aucun mouvement** (`lib/noteDeFraisEnTresorerie.ts`) : ni
  proposée, ni au choix, ni dans un lot, refusée au rapprochement ; son remboursement se propose en virement personnel et
  retient le lot dans les 92 jours qui suivent la note, 7 avant, et un ancien rapprochement se dit en attention
  (`notes-de-frais-rapprochees`) → « NDF-Q1 : LE REMBOURSEMENT D'UNE NOTE ». Une note de B7 approuvée ou remboursée : la section du
  cabinet dit le type de son justificatif (l'exploitant en « Note de frais », un salarié en « Achat », compté à son remboursement),
  proposé d'après la case « Achats » pour une note saisie pour soi, et signale une pièce rangée autrement, sans rien écrire
  (`lib/notesDeFraisEnComptabilite.ts`), aussi en attention de la Vue d'ensemble et des préalables
  (`justificatifs-de-notes-a-ranger`), la correction dans la fiche de la pièce → « L3 : LA NOTE DU DIRIGEANT AU COMPTE DE
  L'EXPLOITANT ».
- **Une charge que la 2035 ne déduit pas, reconnue à ses mots, se dit en attention** : amendes (BNC-048), assurance-vie
  (`lib/assurancesVieEnCharge.ts`), impôt personnel (`lib/impotsPersonnelsEnCharge.ts`, jamais « DGFIP » seul ni les salaires)
  → « BNC-066 ». **Un compte de charge ou de produit alimente une seule ligne de la 2035 par exercice** : sinon une
  attention (`comptes-sur-plusieurs-postes`, `lib/unCompteUnPoste.ts`, écritures libres comprises, lues en entier) → « L1 : LA NOTE
  DE FRAIS REMBOURSÉE EN VIREMENT PERSONNEL, ET UN COMPTE POUR UN SEUL POSTE ». Les indemnités journalières rangées en gains divers
  (`indemnites-journalieres-en-gains-divers` ; la catégorie commune « Indemnités journalières »), à vérifier
  (`indemnites-journalieres-a-verifier`), et des terrains amortis (`terrains-amortis`) : des attentions, sans chiffre changé
  → « MIC-015, NOT-075 ET AMT-003 ».
- **La caisse d'un BNC** (ligne 26.6, MVP-D2) : `lib/caisse.ts` juge les saisies, une caisse bornée par son ouverture ;
  un dossier tient une caisse dès que sa reprise ou son relevé la portent, un dossier basculé aussi dès que les espèces
  d'une facture source y entrent, et la fenêtre des encaissements juge la caisse avant le clic ; l'écran n'offre
  pas d'espèces sur un crédit, et la garde des encaissements le refuse (`especes_sans_mouvement`) ; une pièce se règle
  par la caisse — `PaiementDePiece` est une union, le relevé ou la caisse, quatrième paramètre obligatoire de
  `paiementsDesPieces`, la contrepartie au compte de la caisse du plan ; la fiche d'une pièce dit « Payée en espèces » à
  part de « Rapprochée », `caisse-a-reprendre` compte la contrepartie d'un paiement, une caisse lue en partie retient
  « Associer » ; la pièce à valider qu'un paiement cite retient la validation (le filet
  `validation_des_paiements_par_la_caisse`), un paiement qui laisserait la pièce à quelques centimes se refuse,
  une pièce payée ne part d'aucune sélection, et la fiche d'un mouvement ne classe pas sur la caisse un mouvement
  d'avant l'ouverture ; une pièce que le relevé règle ne se paie pas par la caisse, en base (23514 ; une pièce validée au-delà de
  son reste, 22023) et dans « Mes pièces » sous « Achats » et « Dossier » (`lib/especesSurUnePieceRegleeParLeReleve.ts`, lecture
  ratée côté fermé), « Régler par la caisse » non offert dans sa fiche (`regleeParLeReleve`) ; l'assistant lit ces paiements et met
  une ligne de caisse au modèle sous son genre, sa date et son montant, jamais un libellé ; le droit « Caisse » d'un accès et « Ma
  caisse » suivent les règles de l'espace client ; la caisse se prouve à la révision (plus bas) → « LA CAISSE : LE PAIEMENT D'UNE
  PIÈCE PAR LA CAISSE, DANS LES MOTEURS (C9A, LIGNE 26.6) ».
- **La pièce payée par un second compte au 512 propre s'écrit** : la garde des lignes de pièce admet le compte de
  `compte_de_banque_du_mouvement` du mouvement cité (`banquePropreDesPieces.sql`) ; `lib/refusDeLaBanquePropre.ts` reste, sa phrase
  vraie de nouveau si son retour se joue ; `pieces-a-valider` compte aussi la pièce à valider qu'un mouvement de l'exercice paie,
  quelle que soit sa date, à l'écran seul (`valider_exercice` appelée directement l'accepte encore) → « 25/12/2026 — LA PIÈCE PAYÉE PAR UN SECOND COMPTE AU 512 PROPRE NE S'ÉCRIVAIT PAS ».
- **La validation retient le mouvement rapproché d'une pièce sans sa ligne de banque** (un filet différé en base, qui écarte la pièce
  d'un bien repris ; son retour, à coller, avant celui de la garde de la banque propre) ; les autres préalables d'écritures périmées
  restent à l'écran seul ; un bien repris dont la pièce est rapprochée d'un mouvement d'après l'ouverture se dit
  (`biens-repris-payes-apres-l-ouverture`, `lib/biensReprisPayesApresLOuverture.ts`) ; en engagement, une pièce validée de l'exercice
  dont la catégorie est sans compte retient la validation (`comptes-manquants-retenus`, écran seul) → « 25/12/2026 — LES PRÉALABLES DE
  LA VALIDATION QUE LA BASE NE TIENT PAS ».
- **Le paiement de la dette reprise d'un bien repris** : d'un geste de la fiche du mouvement, le débit du compte du rôle
  `fournisseurs_immobilisations` et le crédit du 512, jusqu'à la dette de la balance reprise à ce compte ; la validation est retenue
  sans lui, ou quand le payé au 31 décembre sort de cette dette (une balance redéposée après le paiement) : `…-retenus`,
  `paiements-hors-de-la-dette-reprise` ; au FEC en BQ, « Opération de bilan » ; l'assistant ne le lit pas ; son retour, à coller,
  avant celui du filet qui précède, qui refuse tant qu'il est en base. Un bien repris après la validation (en base, derrière
  `BIEN_REPRIS_APRES_LA_VALIDATION_PREVU` baissé) : les cumuls en écart dits (`cumuls-apres-la-validation-en-ecart`) → « 25/12/2026 —
  BIENREPRIS-Q1 (C) ET VALID-RAPP-Q4 (A) ».
- **Une facture et son acompte, en base** : la clé de la reprise d'un acompte se vérifie à la fin de la transaction (un dossier qui
  porte un acompte et sa finale se supprime) ; un verrou par dossier à la validation d'une facture ; la demande lue sous verrou à la
  réponse du client → « 28/12/2026 — LES 119 ET 122 EN PRODUCTION (339, 340) ».
- **Les échéances proposées d'un avis se choisissent ligne par ligne** (`lib/selectionDesEcheancesProposees.ts`) : toutes cochées
  d'emblée, la ligne égale au centime à la somme des autres décochée et dite, celle d'un exercice validé décochée et grisée ; le
  bouton dit ce qui part ; le sort et les remplacements jugés sur la seule sélection → « UNE CASE PAR ÉCHÉANCE PROPOSÉE D'UN AVIS DE
  COTISATION ».
- **Une échéance de cotisation se modifie, se réunit et se retire** (`lib/gestesDesEcheances.ts`) : la mise à jour retient la version
  lue ; rapprochée, le rapprochement reste et son écriture se réécrit dans le geste ; « Réunir » porte la gardée à la somme PUIS retire
  l'autre, tout ou rien en base, sa retirée hors de toute autre réunion ; « Retirer » sur la version lue, en base
  (`lib/retraitDUneEcheanceEnBase.ts`) ; « Écrire », « Modifier », « Retirer » et « Réunir » relisent d'abord le rapprochement de
  l'échéance et ne partent que s'il est celui qu'ils ont lu ; une échéance datée d'un exercice validé qu'un rapprochement ferait ou
  déferait changer d'exercice de compte se dit, jamais refusée, sur sa ligne et dans la fiche du mouvement avant « Associer » ou
  « Annuler le rapprochement » (`avisDuChangementDExercice` sur `exercicesDesEcheances`) ; un mouvement classé par une catégorie au
  poste « Cotisations sociales personnelles », que plus rien ne propose, retient la validation (`cotisations-classees-par-categorie`)
  → « LES COTISATIONS : RÉUNIR, MODIFIER, ET LE PRÉLÈVEMENT CLASSÉ PAR UNE CATÉGORIE (COT-Q1 À Q3) ».
- **La sortie d'un bien du registre** (conception 63 ; `SortieDUnBien`) : la 2035 la reçoit en dernier paramètre obligatoire
  (`sorties` : CH à la veille, CB ou CK) ; l'exonération de l'art. 151 septies gardée avec la sortie, en CL dont CQ et en DE, de plein
  droit, la case cochée d'emblée au taux proposé, une exonération non retenue en attention (`exonerations-non-retenues`) ; pour un
  dossier repris, les recettes (AD) des deux années d'avant la première année tenue se saisissent pour ce seul calcul (la préparée 68 :
  au cabinet seul, une 2035 validée l'emportant, gelées avec les exercices qui les lisent ; son drapeau ouvre la section de l'onglet
  Immobilisations, la lecture et le plan de sauvegarde) ; `sorties-a-reprendre` retient la validation ; 657, 757 et 462 de l'ANC 2022-06, le complément de dotation dans l'écriture de la
  sortie (`lib/ecrituresDeLaSortie.ts`, rôles aux rangs 700 à 720) : plan, FEC, piste, état, bouton ; une sortie pas à jour retient la
  validation (`sorties-a-ecrire`, et le filet en base) ; `dotationsDuRegistre` et la concordance (`sortiesDeLaConcordance`, compte par
  compte, le 657 et le 757 d'une sortie à jour dits à part, jamais compensés d'un bien à l'autre) lisent les sorties en dernier
  paramètre obligatoire ; un bien sorti ne se modifie ni ne se retire, à l'écran et en base ; en trésorerie, le prix encaissé au relevé,
  au compte des produits des cessions sans poste, est un classement à lui, ni recette ni exclusion, accepté en entier jusqu'au total des
  prix des cessions de l'exercice, retenu en entier au-delà (`lib/prixDeCessionEncaisse.ts` ; CONC-SORTIE-Q2 à Q4 ouvertes) → « LA SORTIE
  D'UNE IMMOBILISATION ».
- **Un bien acquis avant l'ouverture s'inscrit sans pièce** (« Ajouter un bien repris », `bienReprisSansPiece`) : aucune acquisition
  écrite, ses dotations si, et `immobilisationSansJustificatif` prend l'ouverture ; les candidates ne sont que des achats, hors des
  postes qui ne rangent jamais un bien (`achatsAImmobiliser`) ; la reprise se confronte au registre, compte par compte, en attention ;
  sous le barème, la catégorie « Carburant / déplacements » se dit (`carburant-sous-bareme`) ; le cumul repris d'un bien : l'ancien
  tableau au 31/12 de la reprise, le plan continué depuis lui → « LES IMMOBILISATIONS ET LE VÉHICULE : LE BIEN REPRIS, LA REPRISE
  CONFRONTÉE AU REGISTRE, LE CARBURANT SOUS LE BARÈME (IMMO-Q1, IMMO-Q2, VEH-Q1) ».
- **Le seuil du micro-BNC retranche les débours et les rétrocessions**, comptés comme AB et AC (`lib/deboursEtRetrocessions.ts`) ; le
  micro-BNC et la date du relevé se disent dans la Vue d'ensemble (`lib/regimeSpecialBnc.ts`, l'année du début sur 365 jours ;
  `lib/toleranceDuReleve.ts`, CGI art. 99) → « BNC-136 ET BNC-138 ».
- **La validation confronte la banque au relevé** : sans balance reprise, un premier relevé parti d'un solde la bloque
  (`ouverture-sans-reprise`) ; un 512 qui diffère du relevé du 31/12 avertit (`banque-au-releve`, `lib/releveAuTrenteEtUn.ts`, la
  règle de la preuve de la Révision), et retient quand un relevé contrôlé cohérent finit le 31/12 sur chaque compte
  (`banque-au-releve-retenue`, règle d'écran ; ni un relevé suivant qui dit un autre solde du 31, ni l'écart que des mouvements à
  traiter expliquent ; son remède nomme le retrait, sinon « Ne pas comptabiliser », `lib/motsDuGesteIgnorer.ts`, et dit l'autre cause
  de l'écart) ; un relevé de l'exercice qui ne tient plus retient s'il a son remède, sinon avertit
  (`releves-qui-ne-tiennent-plus-retenus`, `…-sans-geste`) ; Clôture rappelle le relevé de janvier suivant et dit les mouvements non
  classés d'un exercice, sous « Toutes » aussi sans 2035 (`lib/mouvementsNonClassesDeLExercice.ts`) ; le mois en double avertit ; un
  compte au 512 propre dès le 1er janvier suivant : ce que son éclatement refuserait retient (`ouverture-suivante-retenue`,
  `refusDeLOuvertureSuivante`, et le filet en base) ; la fiche des comptes avertit avant le clic, jamais ne refuse, d'un compte ouvert
  dans le dernier exercice validé et au 512 propre au lendemain : son solde de ce 31/12 n'est dans aucun compte
  (`avertissementDuSoldeHorsDesComptes`) → « LA VALIDATION : LA BANQUE CONFRONTÉE AU RELEVÉ, LE FEC DIT AVANT LE CLIC, LE RELEVÉ
  SUIVANT, LE MOIS EN DOUBLE EN AVERTISSEMENT (MVPD7-Q2 À Q5) ».
- **Le 512 du principal partagé au 31 décembre retient la validation** : un second compte non clos s'y écrit ? Chaque solde se lit au
  relevé et leur somme fait le 512 reporté (`banque-partagee-retenue` ; le filet différé en base) → « SECU4-Q2 ET MCBR2-Q2 ».
- **Un chèque passé au relevé du 1er au 15 janvier se dit** : en trésorerie, il compte à sa date de remise, l'application à celle du
  relevé ; `cheques-du-passage-d-annee`, une attention sous l'exercice précédent non validé, le mode posé d'abord, sinon le libellé
  (`lib/chequesDuPassageDAnnee.ts`) → « LES CHÈQUES DU PASSAGE D'ANNÉE ».
- **Le blanchissage à domicile s'évalue et se trace** : pièces × semaines × tarif du blanchisseur (`lib/blanchissageADomicile.ts`) ;
  l'évaluation ne fait que remplir l'écriture libre (charge sous BM, apport de l'exploitant, la trace pour motif, jamais au FEC), sans
  table ; l'option des 2 % d'un médecin de secteur 1 se dit avant le clic (`lib/blanchissageEtOptionDes2Pourcent.ts`, BLANCH-Q2 (A) ;
  BLANCH-Q3 ouverte) ; le poste à confirmer (BLANCH-Q1) → « LE BLANCHISSAGE À DOMICILE ÉVALUÉ ET TRACÉ ».
- **La franchise en base au-delà des seuils de l'art. 293 B se dit en attention** (`lib/seuilsDeLaFranchise.ts` ; 2027 aux seuils de
  2026, la recodification à droit constant ; l'année du début, les seuils ajustés aux jours d'activité ; le seuil majoré passé, le jour
  et les recettes encaissées depuis, jamais la TVA due ; les crédits associés à l'assurance maladie et les pièces qu'ils paient hors du
  cumul, des soins exonérés, `lib/soinsRemboursesDeLaFranchise.ts`). Par nature de recette (`lib/franchiseParNature.ts`) : la case
  « profession à seuils propres » d'un dossier et la nature `exoneree` ou `activite_propre` d'une catégorie, deux tables au cabinet
  seul ; les exonérées hors du cumul (art. 293 D, I), les seuils du I bis par colonne, la franchise cessant au premier plafond passé
  (BOI-TVA-DECLA-40-20, § 20, § 60), 2025 non jugée ; la lecture (`lib/naturesDeRecetteLecture.ts`), l'écran (la case dans l'onglet TVA,
  `SeuilsPropresDeLaFranchise.tsx` ; la nature sous la carte des catégories, `NaturesDeRecette.tsx`, une catégorie de recette seule,
  « activité propre » avec la case), le point de la Vue d'ensemble (`lib/franchiseParNatureLecture.ts`) ; la réserve des recettes sans
  catégorie dite (`RESERVE_DES_RECETTES_SANS_CATEGORIE`). La nature « taxable » d'une recette d'un exonéré, offerte dans un dossier
  exonéré seul, règle d'écran : le seuil passé, la TVA due sur les seules recettes taxables, les soins restant exonérés ; les seuils
  généraux de l'art. 293 B, I, la case « seuils propres » non lue, dit ; ventes facturées et écritures libres hors du cumul, dit → « LE
  DÉPASSEMENT DES SEUILS DE LA FRANCHISE EN BASE ».
- **L'autoliquidation d'un service acheté hors de France et la TVA exclue du droit à déduction se disent en attention** :
  `autoliquidation-hors-de-france` (`lib/autoliquidationHorsDeFrance.ts`, un dossier exonéré ou en franchise, la fiche hors de France,
  la TVA au taux normal supposé, dit comme une hypothèse, rien écrit) ; `tva-exclue-du-droit-a-deduction`
  (`lib/tvaExclueDuDroitADeduction.ts`, un redevable, la catégorie ou les mots, la liste gardée telle quelle — ni marque de commerce, ni
  « péage », ni « parking », TVACMP3-Q1 (A) —, la CA3 inchangée) → « TVACMP-Q2 (B) ET TVACMP-Q3 (B) ».
- **Le modèle comptable** se règle tant que le brouillon est vide → « LA COMPTABILITÉ D'ENGAGEMENT » ; le lettrage se
  DÉDUIT du rapprochement → « LE LETTRAGE SE DÉDUIT DU RAPPROCHEMENT ». **Ouverture** : une balance reprise contrôlée, équilibrée au
  centime en centimes entiers, sans tolérance, devient les à-nouveaux, une fois ; ensuite seulement après validation du précédent
  (`soldes_reportes`) → « LA VALIDATION D'UN EXERCICE ÉCRIT L'OUVERTURE » ; la reprise propose le plan du dossier et range ses à-nouveaux
  sur lui (`lib/planDepuisLaBalance.ts`) : tout compte égal à un compte de rôle « à des zéros près » prend le numéro du rôle, tout
  512… va à la banque du plan, que l'ouverture éclatée répartit, le rôle `personnel` lu à part (`rolesHorsDeLaLecture`,
  `lib/aNouveaux.ts`) → « UNE BALANCE REPRISE DEVIENT LES À-NOUVEAUX », « PC6 EN PRODUCTION (294) ».
- **Un contrôle qui part d'un côté d'une relation ne voit pas l'autre** → « Un contrôle qui part d'un côté d'une
  relation ».
- **Le bilan se lit depuis les soldes** (`lib/bilan.ts`, rubriques du 2033-A-SD) : aucune compensation (le sens jugé
  compte par compte et tiers par tiers), un compte non nommé est « à classer » ; la colonne N−1 est le MÊME bilan
  calculé sur N−1, jamais l'ouverture relue ; l'ouverture se confronte à la clôture précédente (`lib/ouvertureConfrontee.ts`), et un
  écart retient la validation de N (`ouverture-en-ecart`, le même calcul sur les entrées de l'onglet Bilan ; sans confrontation, rien
  ne se retient), et la Checklist le dit aussi, en erreur, pour l'exercice qui suit le dernier validé → « LE BILAN SE LIT DANS LES
  RUBRIQUES DU 2033-A ».
- **La révision** (ligne 41) : décisions par solde, conclusions par cycle, seuil et explications, dossier permanent —
  immuables, qui se REMPLACENT ou se RETIRENT, écrites par leurs fonctions seules sous le verrou de la validation puis
  de la révision ; l'état se DÉDUIT, jamais stocké ; une preuve est PROPOSÉE et dit ce qu'elle n'établit pas ; plusieurs
  relevés au 31 décembre ne s'additionnent jamais ; le seuil est MOTIVÉ par le cabinet, aucune variation n'est dite
  « normale » ; le dossier permanent n'appartient à aucun exercice ; une source citée ne se supprime plus
  (`garder_source_citee`, dit avant le clic) ; l'onglet ne montre rien sur une lecture partielle ; le compte de la caisse du plan se
  prouve par la caisse tenue dans l'application, rejouée au 31 décembre (`fluxDeLaCaisse`, `lib/caisseDesPreuves.ts`), qui ne vaut pas
  un comptage et le dit ; lue en partie, rien ne se propose ; absente, « aucune » → « LE MODULE DE LA RÉVISION ».
- **Le plan comptable se cite dans la numérotation de ses ARTICLES au 1er janvier 2026** (l'art. 941-10 est devenu
  l'art. 1211-10) ; ses COMPTES de l'exploitant n'ont pas changé : le 108 « Compte de l'exploitant » reste au plan de 2026, son
  solde viré au 101 « Capital » en fin d'exercice (art. 1211-10), ce que le report fait à l'ouverture suivante
  (`reportDesSoldes.ts`) ; une migration appliquée garde l'ancien numéro d'article ; le dirigeant non associé se range au 467 ou au
  468, la racine 468 au catalogue à côté de la 467, son défaut 467000 (`lib/dirigeantAu468.ts`, `dirigeant_au_468`) → « LE PLAN
  COMPTABLE A CHANGÉ DE NUMÉROTATION ». **Le plan d'un dossier** : un rôle sans ligne prend le défaut du catalogue
  (`roles_comptables`), dont les six de la vente facturée, au nom du plan comptable général dans `LIBELLES_COMPTES` ; écrit par
  `regler_plan_du_dossier` seule, la restauration exceptée ; catalogue hors sauvegarde (`PARENTS_HORS_PLAN_VOULUS`) ; la base et
  l'application le lisent — plan absent ou incomplet, aucun onglet ne se monte —, jamais un compte de rôle en dur
  (`comptesEnDur.test.ts`, `compositionsAuPlan.test.ts`) ; l'assistant le lit par `plan_du_dossier`, au jeton de l'appelant, et une
  garde de copie qui compose des comptes se joue sous deux plans → « L'APPLICATION LIT LE PLAN ». Un compte saisi dont les trois
  premiers chiffres ne sont pas au PCG (261 racines de l'art. 1121-1, XY0 admis) s'avertit, jamais ne se refuse
  (`lib/compteAuPlanGeneral.ts`) → « LPF-014 » ; la base refuse dans le brouillon un compte hors de `^[1-8][0-9]{2}` (la contrainte au
  socle de `ecritures_brouillon`), la restauration le refuse d'avance → « PCG3-Q4 (A) ».
- **Montant retenu** : HT pour un assujetti, TTC pour un exonéré (`lib/montantRetenu.ts`) → « HT OU TTC ». **La 2035
  compte une pièce à la date de son PAIEMENT** (`paiementsDesPieces`, entrées obligatoires : le relevé, les parts des
  virements groupés, et celles des virements mixtes, lues avec les ventes facturées), le total payé étant la somme
  SIGNÉE de ses paiements (`paiementNet` : un rejet défait le paiement) ; le rejet se rapproche de la pièce dont un paiement
  a son montant opposé, puis la reprise, la fiche disant l'effet sur la 2035, aucun lot ne le prenant (`rejetAccepte`,
  `lib/rejetDuPaiement.ts`) → « LA 2035 COMPTE UNE PIÈCE À LA DATE DE SON PAIEMENT ». **La CA3** : exigibilité à l'encaissement ou au paiement, arrondi fiscal par ligne, aucune somme négative
  sur un taux ; le crédit reporté et le remboursement positifs ; une déclaration enregistrée écrit sa liquidation → « LA TVA SE
  LIQUIDE ».
- **Le moteur de la 2035** : une ligne par poste ET par nature, un poste négatif reste négatif, une case n'appartient
  pas à la ligne en face (BH, BJ, BM groupent), AB et AC n'acceptent qu'une dépense, comptée en positif ;
  amortissements en CH ; la CSG-CRDS entière au 108 en trésorerie, 6,8
  points en BV ; le cadre 8 sans l'abattement de 26 % → « Le cadre 8 du 2035-B ». **L'annexe 2035-E** se tire des cases
  à l'euro, rien rempli à la place du cabinet → « L'ANNEXE 2035-E SE TIRE DE LA 2035 DÉPOSÉE ». PDF :
  `Intl.NumberFormat('fr-FR')` casse pdf-lib ; pdf.js vide son tampon (`slice(0)`).
- **Le véhicule de tourisme aux frais réels** (rangs 03 et 04) : `lib/plafondDuVehicule.ts`, pur — le plafond de l'art. 39, 4 (CO2,
  WLTP), la dotation hors du plafond puis la part personnelle, le loyer ; `vehicules_au_reel` (un bien du registre ou une location, par
  année ; aucune branche client ; l'année validée ou au barème refusée, et le refus inverse sur `vehicules` ; les loyers de l'année au
  montant que leurs pièces retiennent en charge, TTC pour une voiture particulière, `montantDesLoyers` ; l'auteur et les dates tenus par
  la garde) ; l'écran (`VehiculesAuReel.tsx`, sous la carte Véhicules) ; la 2035 en dernier paramètre des deux formes (ajouté à CC, tu dès
  qu'un véhicule est refusé ou à saisir) ; Clôture, la revue et la Vue d'ensemble (`vehicules-au-reel-a-reprendre` retient la
  validation ; illisible, pas de 2035, dite), qui ne passent aux moteurs que les lignes et les sorties, le registre étant le leur ; une
  pièce de location qui porte une part se dit en attention (`loyers-de-vehicules-avec-une-part`) → « 65 : LE VÉHICULE AUX FRAIS RÉELS,
  LE PLAFOND ET LA PART PROFESSIONNELLE ».
- **La part professionnelle d'un bien du registre à usage mixte** (conception 71 ; préparée, la 65 puis la 73) : tant que le drapeau
  est baissé, la 2035 déduit encore sa dotation entière (`bienMixteDuRegistre.test.ts`) ; une ligne par bien et par année, une fraction
  exacte ; la part personnelle de la dotation en CC, CH entière, rien d'écrit ; la sortie reprend la part de chaque année et son écran
  dit la quote-part et les déduits année par année (`lib/partProfessionnelleDesBiens.ts`, la 2035 à dix-neuf paramètres, les absences
  comptées par `partProfessionnelleDesBiensAppelants.test.ts`) ; la lecture (`lib/partProfessionnelleDesBiensLecture.ts`), la section
  sous le registre (`PartsProfessionnellesDesBiens.tsx`, `lib/partProfessionnelleDesBiensVue.ts`, `CHOIX_DU_CABINET_SUR_LES_PARTS`),
  Clôture, la revue et la Vue d'ensemble, le préalable `parts-des-biens-a-reprendre`, la carte de CC (« à ne pas ressaisir ») ; la 65
  refuse des deux côtés une part d'une année qui suit la sortie ; la 73 refuse une date d'acquisition changée qui laisserait une part
  d'une année d'avant elle, sous le verrou de la 65, la fiche d'un bien le disant avant le clic (`lib/acquisitionAvantLesPartsDesBiens.ts`)
  → « MIXTE3 ».
- **Barème kilométrique** saisi par millésime, à TROIS endroits → « Le barème kilométrique est saisi » ; les kilomètres d'une année sans
  barème au dernier millésime publié, dit (`notes_de_frais.millesime_du_bareme`, le formulaire et le détail de la note), le barème repris
  dit (`BAREMES_A_CONFIRMER`). **Cotisations Urssaf** testées contre le moteur de l'Urssaf ; une année sans ses taux se tait et le dit,
  jamais ceux de l'année d'avant (le PASS 2027 saisi, ses taux manquants, `docs/valeurs-a-guetter.md`) → « L'ESTIMATION DES COTISATIONS
  URSSAF ».
  **Dotations** : le cumul s'arrondit, pas l'annuité ; le compte d'amortissement est 28 + le compte du bien sans son 2 ni ses zéros de
  fin, à six chiffres, un sixième chiffre significatif gardé (218311 → 2818311 ; `amortissements.test.ts`).
- **FEC** : article A47 A-1, jamais exécuté dans Test Compta Demat → « LE FEC SUIT L'ARTICLE A47 A-1 ». **La piste
  d'audit se PRODUIT** ; un CSV porte un BOM UTF-8 et passe par `champCsv` → « Une piste d'audit se PRODUIT ».
- **L'équilibre d'une écriture se juge au centime, en centimes entiers** (`soldeEnCentimes`, comme la Balance et le FEC, la copie de
  l'assistant comprise) ; la tolérance de deux centimes ne compare plus qu'une écriture à sa pièce ; le remède nomme la correction de
  la pièce, hors taxe, TVA ou TTC (`remedeDuDesequilibre`) → « BAL-Q1 ET BALQ1-Q1 ».
- **Rapprochement** : valider automatiquement demande TROIS signaux ; un lot n'écrit que ce qui n'a qu'un candidat dans
  les DEUX sens ; la banque fait foi sous `min(2 %, 5 €)` ; un mouvement n'a qu'un lien
  (`lignes_bancaires_un_seul_rapprochement`) ; le signal du justificatif possible se prépare une fois pour le relevé
  (`signalDuJustificatifPossible`, gardé contre l'oracle naïf par `rapprochementContreEpreuve.test.ts`) ; une pièce et une échéance
  candidates du même mouvement le laissent hors du lot, l'échéance cherchée à sept jours, rapprochée à cinq seulement → « LA BANQUE FAIT
  FOI, MAIS SOUS UN SEUIL ». « Associer » relit la pièce sous sa version lue (`updated_at`) avant d'écrire et refuse une pièce changée
  depuis, puis relit (`lib/versionDeLaPieceAssociee.ts`) ; « Tout rapprocher » écarte la pièce changée, « N sur M », le règlement
  groupé ne part pas, la pièce relâchée redatée à la date et au type relus en base au moment d'écrire (`rendreAuxDatesDeFacture`) ;
  rien en base → « 22/12/2026 — VERROU57-Q4 ET Q3 ». **Un exercice validé se fige** par DÉCLENCHEURS, frontière au 31 décembre, deux
  sorties seulement (suppression du dossier, restauration) ; une échéance de cotisation se fige à la date qui la compte ; préalables
  dits avant le clic (`prealablesValidation.ts`), chaque refus de `valider_exercice` et des déclencheurs de ses tables rangé dans
  `refusDeLaValidation.test.ts`, qui part de l'export → « UN EXERCICE VALIDÉ SE FIGE EN BASE » ; son empreinte en forme 2 scelle aussi les pièces citées et la 2035, et le stockage garde le fichier
  d'une pièce figée (`fichier_fige`) et celui d'une pièce qu'une écriture libre cite → « INAL1 ET INAL2 : LA PIÈCE FIGÉE DANS LE
  STOCKAGE ET L'EMPREINTE EN FORME 2 (PRÉPARÉES, PAS APPLIQUÉES) » ; la
  numérotation n'appelle plus les deux gardes par ligne là où elles ne refusent rien (deux jumeaux sous WHEN ; `jd.validation_exercice`
  ne se pose qu'après le verrou exclusif de la validation) → « LA VALIDATION D'UN GROS EXERCICE : LES GARDES ALLÉGÉES ».
  **Cinq chantiers préparés remplacent `valider_exercice`** (les gardes allégées, INV3, LIA5, AFF3, EXD3) : chacun part du corps EN
  PRODUCTION le jour de son collage et reprend les filets des précédents, jamais d'une copie d'avant ; de même, une colonne de source
  neuve du brouillon (INV2, LIA2, demain AFF2) laisse intacte la contrainte « sans autre source » d'hier et pose, si l'autre colonne
  est déjà là, une contrainte par PAIRE au même nom des deux côtés (`ecritures_brouillon_inventaire_hors_des_stocks`…), sa garde de
  tête acceptant les colonnes neuves des autres. INV3 scelle l'inventaire dans l'empreinte en forme 2 sans changer le texte d'un
  exercice qui n'en porte pas (sa garde de fin le rejoue sur toute la base : à garder à chaque reprise du corps), et confronte une
  régularisation reprise d'une balance au solde repris → « INV3-Q1 ET INV3-Q2 : L'EMPREINTE SCELLE L'INVENTAIRE, LA RÉGULARISATION REPRISE ».

### Import, OCR, classification

- **Montants et dates bancaires** : `csv.ts` seul ; le contrôle de solde est CONSERVÉ → « Un relevé ne contient pas que
  des opérations ». **L'import d'un relevé par fichier** (`lib/importReleve.ts`) : l'aperçu et l'import passent par la
  même interprétation, montrée signée avant le clic ; un montant illisible s'écarte et se compte, jamais zéro ; le
  dédoublonnage compte par multiplicité ; un solde se reconnaît à sa forme ; un recouvrement se confirme, et une opération qui
  partirait dans les jours d'un relevé contrôlé qui tient encore aussi (`lib/importDansUnMoisCouvert.ts`) ; l'OFX et le QIF se lisent au
  contenu, sans réglage de colonnes, par le même aval (`lib/releveOfxQif.ts`), et ce qui n'est pas sûr se refuse (plusieurs comptes,
  une carte, une autre devise, un ordre jour/mois non prouvé) ; un CSV aussi, sous un second en-tête ou une « Devise » autre que
  l'euro, et son en-tête nommé fait foi pour le libellé et la date comptable, éprouvé contre les exports des banques
  (`importReleveBanques.test.ts`) ; la colonne du solde courant tire le contrôle seulement prouvée sur tout le fichier, sinon se tait et
  le dit ; les soldes de période de la Caisse d'Épargne datés par son préambule ; une date que l'en-tête dit « UTC » ramenée au jour de
  Paris ; l'UTF-16 lu par sa marque, un nul refusé ; une dernière ligne sans décimales d'un fichier sans fin de ligne ni contrôle, dite ;
  une opération d'un PDF datée après le jour de Paris s'écarte et se compte ; un solde de clôture daté après le jour de l'import ramené à
  ce jour, OFX compris → « L'IMPORT D'UN RELEVÉ PAR FICHIER ÉPROUVÉ CONTRE LES EXPORTS RÉELS DES BANQUES ».
  Le montant d'un relevé PDF ne commence pas après le « / », le « - » ou le « . » d'une date, ni son signe après une lettre ou un
  chiffre, « − » est un moins (`lib/relevePdf.ts`, nl-19#1 ; « PRLV 042 123,45 » au cabinet, RELEVEPDF-AMBIGU-Q1) ; un PDF qui ne
  s'ouvre pas se dit par une phrase fixe (`lib/pdfText.ts`, nl-16#1) → « 01/01/2027 — NL-19#1 ET NL-16#1 : LE MONTANT D'UN RELEVÉ PDF
  ET SES REFUS ».
- **Le contrôle d'un OFX** : par l'enchaînement avec le relevé précédent, sinon par le solde saisi (`lib/controleDeLOfxParLEnchainement.ts`) ;
  les opérations du jour de jonction, que le relevé précédent clos le soir compte déjà, ne s'importent pas, dit dans l'aperçu ; un solde
  saisi qui ne boucle pas retient l'import, « Je n'ai pas ce solde » restant offert ; l'aperçu dit le jour qu'un OFX laisse ouvert puis
  les jours qu'aucun relevé contrôlé ne couvre (`lib/jourLaisseOuvertDeLOfx.ts`) ; le contrôle s'arrête à la
  veille d'un jour que `DTSERVER` ne prouve pas clos (`clotureDuControle`, `ofxAuTrenteEtUn.test.ts`) — un OFX d'un mois passé
  téléchargé plus tard porte le solde du jour du téléchargement et s'importe donc sans contrôle (le jour J, § 4.4) → « OFX-COUV-Q1 ET REL-BQ1-Q10
  LEVÉS ».
- **Les jumeaux d'un mois importé sous deux formats** : probables seulement si le fichier concorde avec le relevé contrôlé qui couvre le
  jour, décochés et listés, recochables ligne par ligne, les possibles cochés avec leur raison ; le remède du relevé et les jumeaux
  partagent `lib/libellesDesJumeaux.ts`, un jumeau importé avant ne prouvant qu'au fichier daté comme le relevé (`dateCommeLeReleve`)
  → « 20/12/2026 — JUMEAUX-Q1 (A) : LES JUMEAUX À L'IMPORT OUVERTS ».
- **La date de valeur** : `lignes_bancaires.date_valeur` nullable, à 92 jours au plus de la date d'opération, figée avec le mouvement ;
  gardée à l'import (en-tête ou choix du cabinet, DTAVAIL d'un OFX), écartée et comptée, hors du dédoublonnage ; aucun moteur ne la lit
  avant L4 (le dernier, après le MVP, des lots L1 à L4 des réponses de l'expert-comptable du 17/11/2026,
  `docs/conceptions/58-reponses-de-l-expert-comptable.md`) → « EXP58-Q4 : LA DATE DE VALEUR GARDÉE À L'IMPORT », « LES RÉPONSES DE
  L'EXPERT-COMPTABLE : L'ANALYSE D'IMPACT ».
- **Une règle « Toujours ignorer »** retient le sens du mouvement qui l'a créée (nulle : les deux sens, toute règle d'avant), et
  `rapprocher_cotisation` refuse un mouvement ignoré ; « Ignorer » et « Toujours ignorer » n'écrivent que sur un mouvement encore à
  traiter EN BASE, et disent ce qu'ils n'ont pas écrit ; une règle « Toujours ignorer » dit la part des justificatifs en face → « LE SENS
  DES RÈGLES « TOUJOURS IGNORER » EN PRODUCTION (REGLES-Q1) ». **Classification** : le bordereau d'abord, le sens par `orientationDe` → « Le sens d'une pièce est décidé par la
  classification ».
- **Une même dépense entrée deux fois se dit** (`lib/doublonsProbables.ts`) : deux dépenses de même montant retenu, à sept jours au plus,
  d'une même `cleFournisseur` (un fournisseur non lu se rapproche de tout), l'une au moins non réglée — en attention dans
  Justificatifs, les fiches, la Vue d'ensemble, Clôture et avant la validation, jamais bloquant. Une date déduite plafonne la confiance à
  « moyenne » aux quatre chemins du dépôt (`lib/dateDeduite.ts`, copié dans `receive-email`, sans trace gardée), comme une pièce qui
  n'imprime que son TTC ; « Valider la sélection » compte ce qui part et nomme avant le clic ce qu'elle écarte ou ce qui mérite un
  regard, une pièce sans catégorie comprise, par la règle du point de la Vue d'ensemble (`sansCategorieQuiCompte`,
  `lib/validationDeLaSelection.ts`) → « LES PIÈCES : LE DOUBLON PROBABLE, LA DATE DÉDUITE, LA VALIDATION EN LOT QUI DIT TOUT (PIECES-Q1,
  PIECES-Q2, D7) ».
- **La classification d'un document lu** vit dans `lib/classificationDuDocument.ts`, copiée dans `extract-piece` après le titre
  (`classificationDuDocumentCopie.test.ts` ; seuil `OCCURRENCES_D_UN_RELEVE`) → « PATIENT-Q3 ET GARD-Q2 ».
- **Une facture se reconnaît à son titre** (`lib/titreDeFacture.ts`, copié dans `extract-piece`) : une des dix premières lignes qui
  commence par « FACTURE » ou « NOTE D'HONORAIRES », avec un montant, l'emporte sur les mots croisés plus loin, après le bordereau et le
  nom d'un compte bancaire ; Documents dit « Facture probable » par la même règle. Une lecture ratée se dit au dépôt, la pièce non lue
  passe en tête de « À valider », et la relecture groupée n'écrit de montants que sur elle, ses conditions jugées en base
  (`lib/lectureDesPieces.ts`) ; un PDF de plus de 10 Mo se dit avant l'envoi ; « Mes pièces » lit trois fichiers à la fois
  (`lib/reservoir.ts`) et l'appel au modèle s'abandonne à 30 s ; Justificatifs lit en parallèle, le dernier chargement seul écrit, une
  fiche ne relit que son groupe (`relireLesPieces`) → « LES PIÈCES : LE CLASSEMENT DES FACTURES, LA LECTURE RATÉE DITE, LE DÉPÔT PAR
  PETITS LOTS, LES RECHARGEMENTS (PIECES-Q3 À Q5, D8) ».
- **Un fournisseur se reconnaît à une clé d'identité** (`cleFournisseur`), mot à mot, jamais par sous-chaîne.
  **« Textract sait le lire » n'est pas « l'application accepte ce fichier »** (`textractPeutLire`) ; une relecture OCR
  ne relit que ce qui manque ; la TVA non lue d'une pièce alignée se tire de l'écart du document.
- **Le texte OCR vit dans `piece_textes_ocr`** (doublons par `texte_md5`), et suit le fichier remplacé ; une date déduite est dite « à
  vérifier ». Un ZIP écrase sans rien dire (`nomUnique`) ; un livrable incomplet le dit.

### Facturation électronique

- **La racine du mandataire (G1.45)** : deux séries par dossier, choisie selon QUI valide : le cabinet numérote en M<année>-, ses
  avoirs en MA<année>-, le client dans sa série, et la série de l'ancien logiciel continue ; deux séries ne produisent jamais un même
  numéro (`modeles_se_recouvrent`).
- **Pièges EN 16931 / Super PDP** : TVA sur chaque ligne, unité `C62`, n° de TVA du vendeur, `is_valid=false` sur des
  avertissements, SIRET = l'entreprise authentifiée → « Pièges EN16931/Super PDP ». **Le statut de TVA du dossier**
  décide de la mention et du motif → « LE STATUT DE TVA DU DOSSIER ». En franchise ou exonéré, le numéro de TVA tient à
  une case (`numero_tva_attribue`) ; sans elle, ses factures sans TVA ne partent pas (G1.47).
- **Une réduction de prix se nomme comme telle** : une ligne de montant négatif que sa désignation ne nomme pas remise, rabais,
  ristourne, escompte ou réduction, ou à un taux qu'aucune ligne positive ne porte, se dit sous les lignes, jamais refusée
  (`lib/remisesDeLaFacture.ts`) → « FAC-037 ET FAC-060 ».
- **La remise d'une ligne** (conception 68) : un montant et son motif, le net portant la TVA (EN 16931, BG-27), figés à la
  validation (`lib/remiseParLigne.ts`, `remises_des_lignes`) ; le formulaire, l'avoir au prorata, l'aperçu et le PDF, les lectures par
  `lectureAvecSaRemise` et `montantsNetsDuDocument`, le CII (BG-27, BT-131 net, bloc `remiseParLigne` copié dans les trois fonctions,
  `send-email` comprise : relance et e-mail au net) ; reste RL7 → « 09/12/2026 — RL2, RL3 ET RL5 ».
- **Le générateur CII** refuse avant le clic → « LA FACTURE ÉLECTRONIQUE S'ÉCRIT EN CII ». Une facture figée lui donne ses seules
  valeurs figées — TVA, unité et référence des lignes, bon de commande, RIB (BG-16 sous le moyen préféré, le code 1 sans moyen),
  conditions de paiement de `conditionsFigees`, celles du papier, le nom du vendeur (BT-27) par `nomDeLEmetteur`, copié à côté du
  générateur — et une facture d'avant s'écrit à l'octet près comme hier → « LA FACTURE ÉLECTRONIQUE LIT CE QUE LA FACTURE A FIGÉ
  (A7C, LIGNE 28.55) ».
- **Une facture validée est figée en base** ; la numérotation par `enregistrer_facture` seule → « UNE FACTURE VALIDÉE SE FIGE EN
  BASE ». À la validation, en base : l'en-tête d'une facture ou d'un avoir égal à ses lignes au centime, aucune ligne taxée en
  franchise ou exonéré ; une date à venir ou d'avant la plus récente de sa série refusée ; une FACTURE au TTC négatif, pour tout
  auteur (`refusDuTotalNegatif` la retient avant le clic) ; au client « Ventes » seul, une date d'avant la plus récente validée du
  dossier, toutes séries (`lib/signeEtChronologieALaValidation.ts`) ; des mentions sans la mention de TVA au caractère près ; au seul accès « Ventes », un
  statut de TVA à préciser ou un exonéré sans article ; la date d'émission exigée ; une facture à une entreprise ou à un organisme
  public sans l'adresse du client, puis une ligne à 0 % d'un redevable sans article hors d'un régime d'e7a, par un déclencheur qui suit
  la garde ; le HT d'une ligne se compte sur ses décimaux exacts des deux côtés (`calculerLigne`, `centimes_ligne_facture`). Les refus
  de date se disent avant le clic, au jour de Paris, celui de la date proposée et de l'aperçu de transmission → « LA FACTURE : LA
  MIGRATION EN PRODUCTION (FACTURE-Q1) ».
- **Une facture à une entreprise ou à un organisme public ne se valide pas sans date d'échéance** : refus d'ÉCRAN, pour tout auteur
  (C. com., art. L441-9 ; `refusSansEcheance`). **Dit, jamais refusé** : une échéance à plus de soixante jours d'un assujetti
  (art. L441-10, I ; `lib/echeanceDeLaFacture.ts`) ; une facture datée après son opération, et un brouillon dont l'opération est
  réalisée (CGI, art. 289, I-3 ; `lib/delaiDeFacturation.ts`) → « FAC-061 ».
- **À sa validation, la facture fige** son statut et son numéro de TVA, l'identité légale, les paramètres, le RIB confirmé, le logo et
  le mandataire, et ses lignes leur provenance : des VALEURS lues en base, jamais un texte de l'appelant ; l'émetteur d'une facture
  validée par un accès « Ventes » est celui du dossier ; aucun texte libre que la facture imprime ne porte un IBAN valide ; sans
  dénomination, un accès « Ventes » ne valide pas ; l'aperçu d'une facture figée n'imprime que ses colonnes, le logo vérifié à son
  empreinte figée, une facture d'avant comme hier ; le formulaire et l'avoir disent leurs refus avant le clic et nomment ce qui se
  fige (`lib/mentionsFigeesVue.ts`) ; rien sous le nom d'un entrepreneur individuel ; la mention légale proposée ne garde que la TVA
  quand le dossier a ses paramètres, et toujours pour un particulier ; l'avoir d'un particulier sans la phrase des pénalités
  (`mentionDeLAvoirProposee`) ; celle que le cabinet valide porte la mention de son mandat, que la confirmation nomme → « LA FACTURE
  FIGE SES MENTIONS, EN BASE ».
- **Les factures reprises d'un ancien logiciel** : ce que reçoit la pièce citée d'une facture reprise est gardé à la fin de la
  transaction, sur les trois sources du reçu, et refuse ce que la citation refuserait, aussi quand une ligne qui défaisait ce reçu (un
  rejet, une part négative) cesse de le défaire ; la pièce d'un mouvement ou d'une part de virement groupé est de son dossier ; le
  plancher du registre d'une facture reprise se juge à l'écart d'alignement près ; le client ne paie pas en espèces l'original d'une
  facture reprise, « Mes pièces » le disant avant le clic ; une reprise retient la trésorerie → « A8Q5Q3Q2-Q2 : LA GARDE DES
  RÈGLEMENTS ».
- **Le dépôt** : une seule transmission ACTIVE par facture, RÉSERVÉE avant l'envoi ; une issue inconnue n'est jamais
  réessayée, elle s'abandonne après un quart d'heure (`DELAI_AVANT_ABANDON_MS`) → « LA FACTURE ÉLECTRONIQUE SE DÉPOSE » ; celle d'un
  dossier non géré se dit introuvable, sans verrou → « ODA-Q1 EN PRODUCTION (277) ». Une facture rejetée ou refusée ne repart pas : un
  avoir interne, non transmis ; chez Super PDP, 213 et 501 rejettent, 202 et la suite acceptent, un rejet l'emporte → « LES ÉCRANS DE
  LA FACTURE ÉLECTRONIQUE ». L'e-mail d'une facture qu'une plateforme a reçue dit que la facture électronique seule fait foi.
- **Les encaissements** : un REGISTRE, jamais déduit d'un rapprochement, par `enregistrer_encaissement` seule (plafonds
  sous verrou, montants NETS, le TTC par taux refait en base) ; déclaré, il se CONTRE-PASSE (motif obligatoire, datée du
  décaissement) ; jamais déclaré, celui d'une facture source aussi, en citant le débit qui l'a défait, et la paire ne se
  déclare pas (`paireNonDeclaree` → « L'IMPAYÉ D'UN ENCAISSEMENT JAMAIS DÉCLARÉ ») ; aucune écriture directe hors de la
  restauration (`encaissementsEcritures.test.ts`) → « LES ENCAISSEMENTS D'UNE FACTURE ÉMISE ». **Sa fenêtre** juge par
  les fonctions de la vente, identiques à celles d'hier pour une facture qui n'est pas source ; le client ne lit pas les
  exercices validés (`ANNEES_ILLISIBLES`, jamais une liste vide) → « LA FENÊTRE DES ENCAISSEMENTS JUGE UNE FACTURE
  SOURCE ». **Sa déclaration** : sur la plateforme qui a accepté la facture, une seule ACTIVE → « LA DÉCLARATION HORS
  APPLICATION ». **Son message** (`lib/cdarEncaissee.ts`, CDAR D22B) : MDT-74 `false` ; un montant par `centimesExacts`,
  jamais `decimal` ; ce que l'annexe ne dit pas est un paramètre sans défaut → « LE MESSAGE DU STATUT « ENCAISSÉE » ».
- **Le cycle de vie des factures émises** : relevé sur un clic, lu sans jamais deviner (`lib/cdarRecu.ts`), rattaché par
  l'identité de G1.42 (SIREN figé à la validation) — ce qui ne se rattache pas se dit et ne se garde pas ; un 210 ou un
  213 vaut refus ; le 601 se dit, son effet appartient à d6 → « LE CYCLE DE VIE DES FACTURES ÉMISES ». Libellés de la
  DGFiP (`superpdpStatuts.test.ts`).
- **L'e-reporting** : les achats hors de France pour tout assujetti, à partir des factures du 1er septembre 2027, la
  fréquence PROPOSÉE, aucune transmission à blanc → « L'E-REPORTING : L'OBLIGATION DITE JUSTE ». La fiche d'un achat
  hors de France est SAISIE, versionnée (ni la France, ni Monaco, ni l'outre-mer) → « LA FICHE D'UN ACHAT HORS DE
  FRANCE, EN BASE ». Le contenu se calcule (`lib/ereporting.ts`), jamais « rien à déclarer » sur une lecture partielle
  → « LE CONTENU DES DÉCLARATIONS D'E-REPORTING ». Le régime est une donnée confirmée et datée ; une période se juge
  sous celui de son premier jour, refusée à cheval sur deux (montrée sans geste), montrée sans geste → « LE RÉGIME D'E-REPORTING CONFIRMÉ ET LA PIÈCE
  ÉCARTÉE, EN BASE ». La déclaration hors application garde le contenu figé et son empreinte ; une rectificative remplace la période
  ENTIÈRE ; une pièce source d'une déclaration active ne se supprime plus → « LA DÉCLARATION D'E-REPORTING HORS
  APPLICATION, EN BASE ». Le fichier FRR se tire du contenu FIGÉ, ses choix incertains en paramètres sans défaut
  (`ChoixFrr`) ; un encaissement retiré après la déclaration rend la période « à rectifier » → « LE FICHIER D'UNE DÉCLARATION
  D'E-REPORTING ».
- **Réception par la plateforme du client** : le point de reprise ne recule jamais → « LA RÉCEPTION PAR LA PLATEFORME DU
  CLIENT ». **La pièce jumelle** : une facture émise ne compte nulle part, sa vente entre par la pièce qui revient,
  marquée, jamais refusée ; le lien se DÉDUIT, jamais d'un montant, d'une date ni d'un nom → « UNE VENTE PEUT ENTRER
  DEUX FOIS ». Le pont juge par RÉGIME (`RegimeDuPont`, la bascule et les sources en paramètres obligatoires) : une
  facture source compte sa vente elle-même, et seule une pièce validée qui n'est pas son exemplaire la double ; dans un
  dossier basculé, la pièce qu'il rattache sans désignation est « à désigner » → « LE PONT, SES MARQUES ET LA CHECKLIST
  DEVANT LA JUMELLE INVERSÉE ».
- **L'exemplaire d'une facture** (`pieces.facture_id`) : la jumelle ou le PDF, DÉSIGNÉ par le cabinet seul
  (`designer_exemplaire_facture`, `defaire_exemplaire_facture`), sur une facture VALIDÉE du même dossier et une pièce de
  VENTE, figé avec la pièce ; la garde refuse toute autre écriture, sauf la restauration ; la quatrième preuve du pont,
  dite la première, sans faire taire les autres ; l'exemplaire d'une facture SOURCE ne compte plus, celui d'une autre compte comme
  hier ; à l'écran, la fiche d'une pièce de vente seule, côté cabinet, sur des factures lues en entier, chaque confirmation disant ce
  que le geste change à ce qui se compte ; une pièce validée d'un dossier basculé ne se défait plus, elle se remplace d'un seul geste
  (la section « Ce que cette pièce est ») → « L'EXEMPLAIRE D'UNE FACTURE, EN BASE ».
- **La source de la vente** : le réglage d'un dossier, irréversible dès sa première facture source ; la source fixée à la validation,
  puis figée ; un mouvement qui justifie un encaissement d'une facture source est RÉSERVÉ (G2) et ne se classe que par ses
  encaissements, par le cabinet seul (G1) ; les colonnes des écritures, que seule la fonction de VF4b remplit ;
  `encaissementsFactures.ts` et `sourceDeLaVente.ts` redisent leurs refus → « LA SOURCE DE LA VENTE, EN BASE ». Les moteurs la lisent
  par `lib/ventesFacturees.ts`, une SECONDE forme (la CA3 n'y lit pas les événements de la 2035), en paramètre obligatoire : la TVA
  d'un paiement partiel au cumul, l'exigibilité selon le régime figé sur la facture → « LES VENTES FACTURÉES, EN MODULE ». La 2035, la
  CA3, la situation et l'estimation la lisent ; la concordance la rapproche des écritures de son encaissement, sur le compte que la
  composition écrit (`compteDuProduit`), et une période qui en porte ne s'enregistre que quand leurs écritures sont à jour
  (`refusDesVentesFacturees`), jamais sur une exigibilité écartée ; les frais d'un mouvement d'encaissements entrent tels que la
  composition les écrit, sous le poste de « Frais bancaires », dans la 2035 comme dans la situation intermédiaire ; l'estimation la
  reçoit en total hors taxe par mois, ou « non comptées », un état que l'appelant choisit et que son écran dit → « LA 2035 LIT LES
  VENTES FACTURÉES ».
- **Les écritures d'une vente facturée** se composent dans `lib/ecrituresVentesFacturees.ts`, pur, en centimes, la TVA du module
  jamais recalculée, chaque écriture liée à sa source ; elles ne s'écrivent que par `ecrire_vente_facturee`, qui les recompose en
  entiers et les compare en multiensemble, et ne se retirent que par `retirer_ecriture_vente_facturee` (la garde G5) ; le compte d'une
  compensation sans mouvement est une colonne de l'encaissement, choisie par le cabinet seul (`choisir_compte_contrepartie`), que le
  client « Ventes » lit ; un mouvement libéré qui porte encore des lignes d'un encaissement se classe, ces lignes intactes → « LES
  ÉCRITURES D'UNE VENTE FACTURÉE, EN BASE ». Elles se passent depuis la section « Ventes facturées » de l'onglet Écritures, côté
  cabinet, pour un dossier basculé : l'état de chaque source (à écrire, à jour, à réécrire, à retirer, validée, ne s'écrit pas) dans
  `lib/ecrituresVentesFactureesEcran.ts`, sur des lectures faites en entier dans la même relecture que le brouillon ; ces lignes ne
  sont pas des ruptures de la piste d'audit (`ligneDUneVenteFacturee`) → « L'ONGLET ÉCRITURES ÉCRIT LES VENTES FACTURÉES ». Le FEC,
  la piste et le lettrage les lisent : chaque ligne retrouve son écriture composée par sa SOURCE et sa DATE, jamais par un montant ni
  un libellé, et seulement si les lignes de la source à cette date SONT cette écriture (`rattachementDesVentes`,
  `lib/ventesFactureesDesExports.ts`), dont elle prend le journal, la pièce et l'auxiliaire du 411 ; une ligne qui ne se rattache plus
  reste hors du FEC, et le badge le dit ; un dossier basculé dont les ventes ne sont pas lues en entier n'exporte rien ; la piste cite
  la facture et l'empreinte de son exemplaire ou du CII transmis, le registre, le relevé ; le 411 se lettre par facture ; la validation
  les numérote, son FEC celui d'avant → « LE FEC, LA PISTE D'AUDIT ET LE LETTRAGE LISENT LES VENTES FACTURÉES ». **Connexion
  bancaire** : 90 jours sans nouvel accord → « LA CONNEXION BANCAIRE RÉCUPÈRE ».
- **Les ventes du client** : les essais exigent un client d'essai SANS « Ventes » → « LES VENTES DU CLIENT, EN BASE ».
  **Les devis** : leurs refus, que `devis.ts` redit, se confrontent au texte exporté (`devis.test.ts`) et se rejouent
  par `devis.sql`. **Articles, contacts, paramètres** : une ligne, un client de facture gardent leur COPIE ; rien ne se supprime (un
  contact s'efface) → « LES ARTICLES, EN BASE ». Un prix
  unitaire ne s'arrondit pas en silence (six décimales) → « UN ARTICLE DANS LA FACTURE ». Un contact : ni téléphone ni
  date de naissance ; la règle des soins ne range ni un non-assujetti sans SIREN ni un client établi hors de France ;
  l'import est tout ou rien, chaque ligne par `enregistrer_contact` elle-même → « L'IMPORT D'UN FICHIER DE CLIENTS, EN
  BASE ».
- **L'adresse de réception** est DÉCLARÉE et versionnée ; `etat_facture_electronique` ne rend JAMAIS une adresse de
  service, un identifiant ni un secret → « L'ADRESSE DE RÉCEPTION ET L'ÉTAT DE LA FACTURE ÉLECTRONIQUE, EN BASE ». **Le
  dernier changement du RIB** : jamais le RIB ni l'heure ; le dernier dans l'ordre de la CHAÎNE, jamais des instants ;
  `dossiers_au_rib_a_confirmer` l'APPELLE pour chaque dossier → « LE DERNIER CHANGEMENT DU RIB, EN BASE ».
- **Le logo des factures** : seau PRIVÉ `ventes`, PNG ou JPEG (pas de SVG, qui porte du script) ; aucune mise à jour ;
  un logo qu'aucune version ne désigne reste jusqu'à la suppression du dossier ; les suppressions se jouent sur une
  réplique → « LE LOGO DES FACTURES ET SON SEAU, EN BASE ». La restauration juge chaque fichier AVANT d'écrire, le
  redépose APRÈS les lignes sans écraser, et ne s'arrête jamais → « LE LOGO DES FACTURES DANS LA SAUVEGARDE ».

## Tests

Vitest, posés à côté de leur module ; `tsc -b` les type-vérifie avec le reste.

- **Deux projets** (`vitest.config.ts`) : « logique » (`src/**/*.test.ts`, node) et « écrans » (`src/**/*.test.tsx`,
  jsdom, Testing Library ; `src/test/ecrans.ts` démonte). Un test d'écran garde ce qu'aucun calcul pur ne voit (un
  verrou, un câblage, un bouton, un total) ; tous les onglets et écrans client ont le leur → « La couverture Vitest
  s'arrête à `src/lib` ».
- **Deux `fireEvent.click` de suite ne sont pas un double clic** : les deux dans le MÊME `act`. Un élément qui paraît
  après chargement se cherche HORS de l'`act`.
- **Ce qu'un effet consigne se lit sous `waitFor`** quand le rendu vient de lectures finies hors d'un `act` → « UN TEST
  LISAIT SES RENDUS AVANT LEUR EFFET ».
- **Un faux client APPLIQUE les filtres** qui décident de ce que l'écran voit (`src/test/filtresPostgrest.ts`, qui lève
  sur une forme inconnue), annonce un `count`, et se charge DANS la fabrique de `vi.mock`. Les jeux d'essai sont typés
  `Partial<T> => T`, sans `as`.
- **Un drapeau d'export levé garde son état d'avant éprouvé tant que son code existe** : forcé par `vi.mock`, ou ses
  deux états joués par un accesseur (`get DRAPEAU()`) ; une constante calculée au chargement d'un module se teste par sa
  fonction, état par état.
- **Un module qui redit une fonction SQL** a son test à côté (`<module>.test.ts`), qui le confronte au texte exporté et
  rejoue son essai (`supabase/essais/`) ; une copie d'Edge Function est gardée par un `…Copie.test.ts` (ou
  `copiesFacturation.test.ts`) ; une table au plan derrière son drapeau, par `sauvegarde<Table>.test.ts`.
- **Un module de calcul n'importe jamais `supabase.ts`** (il lève sans variables d'environnement) ; un module couplé se
  teste en simulant le client ; vérifier sans `.env`.
- **Un calcul lourd se paie dans un `beforeAll`, jamais en relevant le délai d'un test** : les gardes de copie compilent
  leurs blocs en UN programme par fichier (`src/test/compilationSeparee.ts`) → « LES GARDES DE COPIE COMPILAIENT DANS
  CHAQUE TEST ».
- **Un test de plus de 2 000 ms est à risque** : la machine d'Actions est plus lente (la mise en ligne du 25/12/2026 a échoué sur un test à 5 168 ms) ; le rapport des durées par test : en-tête de `vitest.config.ts` → « LES TESTS LENTS CHERCHÉS AVANT QU'ILS NE CASSENT LA MISE EN LIGNE ». **Après une fusion, la session vérifie que `deploy.yml` a fini vert**, pas seulement la fusion.
- **Le fuseau est porté par les scripts npm** (`fuseau.test.ts`) ; `test:fuseaux` rejoue Paris, UTC, New York et
  Auckland, `test:deux-fuseaux` Paris et UTC ; `tests.yml` tourne sur chaque demande de fusion en deux fuseaux, plus sur un push, et
  le lundi sur `main` en quatre (décision du cabinet du 16/12/2026) ; un lancement dépassé d'une demande de fusion se coupe
  (`concurrency`) et chaque job a sa durée maximale (`fluxDesActions.test.ts`) : à chaque reprise, la session relit le dernier contrôle de la
  semaine et dit un rouge au cabinet → « LES TESTS EN LIGNE : UNE FOIS PAR COMMIT, DEUX FUSEAUX, LES QUATRE CHAQUE SEMAINE ».
- **Une mutation qui ne mord pas accuse d'abord la mutation, puis le jeu d'essai** ; une suite rouge AVANT la mutation
  fait passer toute mutation pour tuée. Une dérive plantée DANS la fermeture d'un « doit lever » a un contrôle d'ancre
  souple (`expect.soft`) ou une `echoue` qui exige l'assertion de la comparaison : sinon une ancre disparue passe pour la
  dérive attrapée (`derivesPlanteesDansLesFermetures.test.ts`) → « LA RELECTURE ADVERSE DE PLUSIEURS COMPTES BANCAIRES ».
- **Une fonction testée qui a une valeur par défaut mérite son propre test** : le chemin par défaut est l'angle mort.
- **Une modification non commitée se copie HORS du dépôt avant tout harnais qui manipule git** (`git checkout` la
  réécrit, et la suite reste verte, plus courte).

## Commandes utiles

```bash
npm install         # installation des dépendances
npm run dev          # serveur de dev local (Vite)
npm run build        # tsc -b && vite build — build de prod
npm run preview      # sert le build de prod en local
npm run lint         # oxlint
npm test             # Vitest
npm run test:watch   # Vitest en continu
npm run test:fuseaux # la suite sous 4 fuseaux (test:deux-fuseaux : Paris et UTC)
npx tsc -p tsconfig.edge.json   # type-vérifie les Edge Functions (seul le CODE MORT y est garanti vert)
```

Déploiement du front : automatique sur push vers `main`. Edge Functions et migrations : exclusivement par les outils MCP
Supabase (`deploy_edge_function`, `apply_migration`, `execute_sql`, `query_logs`) ; la CLI Supabase n'est pas utilisée,
et `supabase/config.toml` ne porte que `verify_jwt`.

## Règles importantes pour les futures modifications

- **Délégation aux sous-agents** (`.claude/agents/`, demande du cabinet du 08/10/2026) : la session choisit d'elle-même
  le sous-agent adapté — `architecte` (Opus 5.5) pour tout ce qui touche la structure, la base, la sécurité ou la
  logique métier ; `dev` (Opus 5.5) pour les fonctionnalités ; `retouches` (Sonnet 5.5) pour le cosmétique. En cas de
  doute, l'`architecte`. Demande du cabinet du 11/10/2026 : quatre ou cinq agents au plus en même temps, chacun sur le
  modèle le plus économe qui suffit — `dev` en Sonnet (paramètre `model`) pour un écran dont la logique est déjà en
  module et qui ne touche ni aux droits ni aux calculs, un agent Haiku ou un script pour une exécution mécanique.
  Décision du cabinet du 18/10/2026 : chaque agent tourne à l'effort que sa tâche demande, ni plus ni moins — la session
  passe `effort` à chaque appel : faible pour une exécution mécanique (recopier dans Notion depuis des fichiers, la
  barrière, le banc), moyen pour les retouches et l'intégration de documents, élevé pour les fonctionnalités, les
  conceptions et les relectures, maximal pour la base (migrations, fonctions SQL, RLS, gardes), la sécurité et un défaut
  subtil. Elle dit au cabinet, en une ligne, quel agent elle utilise, et garde l'orchestration : commits, demandes de
  fusion, fusion, déploiements, Notion ; un agent d'exécution mécanique ne rend que les chiffres.
- **L'organisation du travail** (décision du cabinet du 04/11/2026, sur une mesure de la session : les agents font 92 %
  des appels et relisent en moyenne 390 000 jetons à chacun ; le code, les tests et le SQL de l'application ne sont
  qu'environ 30 % du texte écrit) : une mission d'agent est courte et ciblée — un objectif, les fichiers à lire nommés,
  HISTORIQUE.md cherché par `grep`, jamais lu en entier, les sorties de tests réduites, une soixantaine d'étapes au
  plus ; la vérification est proportionnée — toute la rigueur (réplique, essais rejoués, mutations, banc du leurre) pour
  la base, la sécurité et les calculs fiscaux, les tests seuls pour un écran, sans programme de vérification jetable ;
  un lot par thème plutôt qu'un par question, son récit dans HISTORIQUE.md en dix à quinze lignes, la ligne Notion en
  une phrase → « L'ORGANISATION DU TRAVAIL : MOINS D'À-CÔTÉS, PLUS DE CODE ».
- Avant toute modification de schéma ou de policy RLS, inspecter l'état réel en base (`list_tables`, `execute_sql`) —
  jamais se fier à ce document ou à une session précédente.
- Toute nouvelle table métier d'un dossier suit la convention `admin_du_dossier(dossier_id)`, porte `to authenticated`,
  et est vérifiée par impersonation réelle avant d'être crue.
- Après toute migration touchant une policy, rejouer `supabase/essais/rls.sql` (invariants à 0 en faute **et** toutes
  ses mutations qui mordent) ; la CI n'a pas accès à la base.
- Toute Edge Function reste auto-porteuse ; lit les clés de Supabase par le bloc `cleSupabase` (jamais
  `SUPABASE_ANON_KEY` ni `SUPABASE_SERVICE_ROLE_KEY`) ; une nouvelle clé ne voyage que dans `apikey`, donc une fonction
  appelée sans session d'utilisateur passe à `verify_jwt = false` avec son propre contrôle avant toute dépense.
- Tout déploiement d'Edge Function passe `verify_jwt` EXPLICITEMENT, à la valeur de `supabase/config.toml` (vérifiée
  contre `list_edge_functions`) ; une nouvelle fonction y reçoit sa section avant son premier déploiement. Tout
  `invoke()` passe par `extraireErreurFonction()`, tout `{ error }` par `messageErreur()`.
- **Les normes AFNOR XP Z12-012 et XP Z12-013 ne s'utilisent pas** : leur éditeur interdit, en page de garde, leur
  exploitation par une IA (décision du cabinet du 07/10/2026). Ce qu'on attend d'une plateforme agréée ou d'une facture
  électronique se tire des sources publiques (Légifrance, spécifications de la DGFiP et annexes, artefacts EN 16931 de
  la Commission, documentations des plateformes, RFC), et le code cite la sienne. Une bibliothèque tierce se lit pour
  des noms de champs, jamais pour en copier le code.
- **Ce que le cabinet doit coller ou recopier se donne DANS la conversation**, en bloc de code prêt à coller : il suit
  la session sur iPhone, qui n'ouvre pas les fichiers qu'elle lui envoie. Le bloc va dans le message qui CLÔT le tour :
  écrit entre deux outils, il ne lui parvient pas (21/10/2026). Un fichier peut accompagner le texte, jamais le
  remplacer.
- **Les questions au cabinet ont leur page** : l'artefact privé « Arbitrages du cabinet », une fiche par question avec
  sa recommandation, ses réponses dans la collection `reponses`. À chaque reprise, la session relit cette collection EN
  ENTIER (outil ArtifactData, `list` ; une requête sur des identifiants n'en rend rien) et consigne ce qui a été
  tranché ; une question nouvelle y entre, une question tranchée ailleurs en sort. Son adresse n'entre pas au dépôt
  (public) : `Artifact list` la retrouve par son titre.
- **Quand `apply_migration` attend une confirmation qui n'arrive pas** (un texte qui contient une suppression, même dans
  le corps d'une fonction), on ne contourne pas le détecteur — ni texte réécrit, ni `execute_sql`. Le cabinet colle la
  migration dans l'éditeur SQL de Supabase, dans une transaction, avec la ligne d'historique que l'outil aurait posée
  (`supabase_migrations.schema_migrations` : version, nom, texte) ; puis la session vérifie l'empreinte de l'historique
  (fins de ligne `\r\n` ramenées à `\n`) et rejoue les trois contrôles de l'export.
- **Les outils MCP décodent les échappements `\uXXXX` de leurs paramètres**, `apply_migration` et `execute_sql` compris
  (l'outil d'écriture de fichiers aussi) : un texte SQL qui doit arriver tel quel écrit la barre oblique inverse de
  chaque échappement sous sa forme échappée, `\u005c`, suivie de « u » et des quatre chiffres ; l'empreinte que rend la
  base (la ligne d'historique, la ligne TEXTE d'un essai) le vérifie → « L'ADRESSE DE RÉCEPTION ET L'ÉTAT DE LA FACTURE
  ÉLECTRONIQUE, EN BASE ».
- Tout nouvel onglet de dossier rejoint `TABS_VALIDES` (`DossierDetail.tsx`), `GROUPES_PARCOURS`
  (`lib/ongletsDossier.ts`) et `ICONES_PARCOURS` (`components/icons.tsx`, fermée sur `DossierTab` : sans son icône, il
  ne compile pas) ; `DossierParcours.test.tsx` déroule chaque groupe et ouvre chaque écran.
- Facturation électronique : relire les pièges déjà rencontrés avant de les redécouvrir ; les journaux de production
  font foi en cas de rejet.
- Avant d'élargir le périmètre d'une fonctionnalité en cours de cadrage, le confirmer avec le cabinet. Un advisor au
  rouge n'est pas forcément une action : vérifier d'abord s'il est verrouillé par le plan ou volontaire.
- **Deux sessions ne poussent jamais sur la même branche.** Une session qui travaille depuis une autre machine prend sa
  propre branche.
- **Un agent ne lance jamais `npm install` ni `npm ci`** dans un worktree aux `node_modules` faits de liens (19/12/2026 : les
  dépendances partagées vidées en partie, réparées par une installation en place) → « ONZIÈME VAGUE ».
- **Les valeurs annuelles à guetter** (MILL2027-Q1) : à chaque reprise, la session relit `docs/valeurs-a-guetter.md` (gardé par
  `valeursAGuetter.test.ts`) et dit au cabinet ce qui est paru et pas encore saisi ; elle ne saisit rien d'elle-même → « ONZIÈME VAGUE ». Relu le 01/01/2027 :
  les lois de finances et de financement pour 2027 promulguées, leur texte pas lu (sites fermés jusqu'au 04/01) ; le taux de la BCE
  (2,90 %) et le SMIC (12,51 €) parus, pas saisis (BCE2027S1-Q1, SMIC2027-Q1) → « 01/01/2027 — LES VALEURS À GUETTER ».
- **Un agent n'utilise jamais `git stash`** (12/12/2026) : la pile est commune à tous les worktrees, et deux agents y ont
  croisé leurs fichiers ; un worktree neuf par mission.
- **Rien n'attend sur le disque seul** : avant toute attente (une réponse du cabinet, un collage), la session pousse sur
  SA branche ce qui n'est pas commité, même inachevé — le conteneur est repris après une inactivité, et le 19/10/2026
  il a emporté le code de VF2 → « LA SOURCE DE LA VENTE, EN BASE ».
- **`main` reste linéaire** (`git rev-list --count --merges origin/main` = 0) et **protégée** : rien n'y arrive sans une
  demande de fusion, fusionnée en « Rebase and merge » quand `verifier` est vert. **C'est la session qui fusionne**
  (décision du cabinet du 25/09/2026) : elle pousse sur SA branche, ouvre la demande quand la barrière LOCALE passe
  (`tsc -b`, lint, `npm test -- --changed origin/main --passWithNoTests` ; depuis le 04/11/2026, la suite sous deux
  fuseaux et le build ne tournent qu'en ligne), la fusionne quand `verifier`, la barrière complète, est vert sur la
  tête, sans conflit ni fil de revue ouvert, en passant `expectedHeadSha` ; jamais squash ni commit de fusion. Puis elle
  vérifie la mise en ligne, tient la feuille de route Notion, dit au cabinet ce qui est parti, et réaligne sa branche
  sur `origin/main` (égalité des arbres, `--force-with-lease`). Une fusion refusée se dit ; jamais de contournement. Une
  branche qui a fusionné `main` en elle ne se pousse pas telle quelle : on rejoue ses commits à la suite de `main` et
  l'égalité des arbres se contrôle avant de pousser. GitHub refuse un « Rebase and merge » de plus de cent commits : la demande de
  fusion s'ouvre avant quatre-vingt-dix.
- **La Routine quotidienne `trig_011WworgC5Yw9whbjhNq8WA5` est DÉSACTIVÉE** (25/09/2026, décision du cabinet) : elle
  poussait sur `main` pendant qu'une session travaillait sur sa branche. La réactiver est une décision du cabinet, qui
  dira qui écrit sur `main`.
- Avant de supprimer une table jugée morte, réunir les six preuves : 0 ligne, 0 clé étrangère entrante, 0 vue
  dépendante, 0 déclencheur, 0 fonction qui la nomme (`pg_proc.prosrc`), 0 référence dans le code (front **et** Edge
  Functions) — et distinguer « vide » (rien ne l'a exercée) de « morte » (contournée alors que sa fonctionnalité a
  tourné).
- **Ce fichier reste court** : une entrée nouvelle tient en quelques lignes et renvoie à son récit dans HISTORIQUE.md.
