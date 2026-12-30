# CLAUDE.md — jd-precompta

Documentation durable du projet : son état et les règles qui le gouvernent, à tenir à jour au fil des évolutions.

**Ce fichier est rechargé en entier à chaque reprise de la mémoire de travail, des dizaines de fois par jour : chaque
ligne s'y paie autant de fois.** Il a été réduit deux fois à la demande du cabinet : le 08/10/2026 (863 000 caractères,
dont 81 % de récits de débogage, environ 475 000 tokens par reprise), puis le 18/10/2026 (228 000 caractères, 107 000
tokens par reprise). Les textes d'avant sont dans **HISTORIQUE.md**, que rien ne charge automatiquement — le second sous
l'entrée « CLAUDE.MD RÉDUIT UNE SECONDE FOIS : LE TEXTE D'AVANT », et les trois entrées condensées le 06/11/2026 sous
l'entrée « CLAUDE.MD CONDENSÉ : TROIS ENTRÉES D'AVANT », puis les passages condensés le 24/12/2026 sous « 24/12/2026 — CLAUDE.MD CONDENSÉ : LES PASSAGES D'AVANT ».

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
à la 2035 de l'exercice 2026, avec la facturation et le relevé importé par fichier ; l'application prête à recevoir ses
données vers la mi-décembre 2026 (sinon la mi-janvier 2027), la 2035 déposée en mai 2027 par l'expert-comptable, qui
importe le FEC (MVP-D5). La répétition générale rejoue son année 2025 réelle, dans le même dossier (MVP-D7), comparée à
la 2035 déposée (MVP-D6) : ses données entrent vers le 20 novembre, leurs préalables avant. Le praticien valide ses
factures (MVP-D1) ; la caisse entre (MVP-D2), terminée le 04/11/2026 de C1 à C13 — la base, les moteurs, le FEC, les
écrans du cabinet et du praticien, l'assistant —, ses règles sous « La caisse d'un BNC » (Comptabilité, plus bas) → « LA
CAISSE D'UN DOSSIER BNC : LA CONCEPTION », « LA CAISSE : LA SAISIE DU PRATICIEN ET LA PIÈCE RÉGLÉE PAR LA CAISSE », « LA
CAISSE EN PRODUCTION : LES DEUX MIGRATIONS ET LE DRAPEAU LEVÉ », « LA CAISSE ET LE FEC D'UN BNC EN PRODUCTION : LES
QUATRE MIGRATIONS DU 02/11/2026 » ; le plan Pro de Supabase sauvegarde la base chaque jour depuis le 12/11/2026 (MVP-D3,
le geste du cabinet fait ; les fichiers du stockage n'y sont pas : le pack et la copie des fichiers les portent). La case « MVP » de la feuille de route marque les lignes qui y comptent, souvent pour une partie,
et rien d'autre ne passe avant elles → « LE MVP : UN PREMIER DOSSIER BNC RÉEL, VERS LA MI-DÉCEMBRE 2026 ».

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
  session se resserrent alors (décision du cabinet du 18/10/2026). Ce jour avance vers le 20 novembre (MVP-D6) ; les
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
  client garde le nom avec le logo seul (`lib/nomDeLaCoque.ts`, NEUF3-Q4 (A)) → « NEUF3-Q2, Q4 ET Q5 ».
- **Le bouton « Retour »** (`lib/historiqueNavigation.ts`, 16/11/2026) : la coque note les emplacements VISITÉS depuis son
  montage, sous la clé du routeur ; « Retour » fait `navigate(-n)` vers l'entrée d'avant au chemin différent, jamais
  `history.length`, jamais vers `/retour-banque` ; absent quand rien ne précède. Barre du haut du téléphone, tête du
  panneau central sur ordinateur ; il ne consulte pas la garde du panneau → « LE BOUTON « RETOUR » DE LA COQUE, DANS LES
  DEUX ESPACES ».
- **Le panneau de droite** (`components/PanneauDroit.tsx`) : rendu par PORTAIL, un seul contenu désigné par son nom ;
  `fermer()` ne ferme que s'il occupe encore le volet ; vide, l'emplacement n'existe pas (`:empty`). Sous 1 280 px il se
  superpose ; sur mobile, carte flottante. **Garde de sortie** (`useGardePanneau`) : `ouvrir()` et `fermer()` la
  consultent avant qu'un AUTRE contenu prenne la place ; quitter l'onglet par la barre latérale n'est PAS couvert
  (`HashRouter` n'a pas de bloqueur).
- **Volets redimensionnables** (`lib/largeurVolets.ts`) : le panneau central garde 560 px ; une largeur n'est retenue
  qu'après un vrai glissé ; la poignée de droite vit AVANT l'emplacement (sinon `:empty` mentirait).
- **La fiche d'une pièce** (`FichePiece.tsx`) suit la liste AFFICHÉE, est clée par pièce ; une réponse pour une pièce
  quittée ne déplace rien ; « Remplacer la part » s'ouvre sur le genre et les valeurs de la part en place (`saisieDeLaPartEnPlace`), la clé de la section de la part est à elle (`FichePiece.factureRecue.test.tsx`) → « LA FICHE D'UNE PIÈCE : LA CLÉ DE LA PART GARDÉE, « REMPLACER LA PART » SUR SON GENRE ». **Le rapprochement d'un mouvement** (`FicheMouvement.tsx`) justifie la pièce proposée par les
  signaux mesurés et dit ce que la banque ne confirme pas ; à égalité, aucune proposée ; l'onglet retient l'IDENTIFIANT
  et relit la ligne ; le choix à la main ne part qu'au clic sur « Associer ».
- **La fiche d'un document** (`FicheDocument.tsx`, onglet Documents administratifs, 16/11/2026) : le clic sur une ligne
  l'ouvre dans le volet, au lieu du fichier ; elle suit la liste affichée, est clée par document, n'offre que les gestes
  de la ligne, plus le choix du sous-dossier (DOCF-Q1, la fiche seule, parmi les sous-dossiers du dossier lus en entier),
  chacun la fonction de l'onglet, et se ferme quand son document part. L'aperçu d'un fichier, commun aux
  deux fiches : `components/ApercuDuFichier.tsx` → « LA FICHE D'UN DOCUMENT DANS LE PANNEAU DE DROITE ». Le sous-dossier
  d'un document ou d'une pièce tenu dans son dossier, en base : en production depuis le 27/11/2026 (257, par l'outil ;
  `sous_dossier_dans_son_dossier`, DOCF-Q1-B, `SOUS_DOSSIER_DANS_SON_DOSSIER_PREVU` levé) → « DOCF-Q1-B : LE SOUS-DOSSIER TENU DANS SON DOSSIER, EN BASE ».
- **Les onglets d'un dossier se chargent à leur première visite** (`lazy`, 07/12/2026) : la limite et le `Suspense` entourent les seuls
  onglets, les gardes de la page restent hors du morceau ; l'onglet de l'adresse part avec la page, par la route (`pages/dossier/chargeursDesOnglets.ts`, seule table des imports) ; un test qui monte la page les charge d'avance (`src/test/ongletsDuDossier.ts`) ; les pages d'`App.tsx` de même (`pages/chargeursDesPages.ts`), celle de l'adresse demandée dès le rôle lu ; la coque n'importe d'un gros module que des feuilles sans import (`lib/*Drapeau.ts`, `lib/droitsAccesParDossier.ts`), le morceau d'entrée à 181 Ko gzip au lieu de 417 (`coqueSansModuleLourd.test.ts`) ; l'accueil du client de même, ses ventes en morceau paresseux (`accueilSansModuleLourd.test.ts`, suivi des imports `src/test/importsStatiques.ts`) → « ONZIÈME VAGUE »
  → « LES ONGLETS D'UN DOSSIER CHARGÉS À LEUR PREMIÈRE VISITE ».
- **Une page ne se remonte pas d'un dossier à l'autre** (`DossierDetail` reste monté) : sous `AnneeProvider key={id}`,
  ou clé par dossier, ou gardant ce qu'il lit AVEC l'identifiant lu. Côté client, `<Outlet key>` dans la coque → « LA
  BARRE LATÉRALE A ROUVERT UNE COURSE ».
- **Hébergement** : GitHub Pages, publié par `deploy.yml` à chaque push sur `main` (Node 22, `npm test` puis
  `npm ci && npm run build`) ; domaine `compta.jdarnis.fr` (`public/CNAME`, d'où `base: '/'`).
  Le dépôt est PUBLIC ; son passage en privé est préparé, pas fait (16/12/2026) : `docs/passage-en-prive.md` (Pages payant, les minutes
  de test comptées, `deployer-fonction.yml` à la place de la ligne d'import) → « LE PASSAGE DU DÉPÔT EN PRIVÉ, PRÉPARÉ ».
- **Backend Supabase** : projet `jd-precompta`, id `mztayrhfgtsfjqighlue`, eu-west-1 — distinct de `jd-factu`.
- **Migrations** : uniquement par l'outil MCP `apply_migration`, jamais par `execute_sql`. Consulter l'état réel
  (`list_tables`, `execute_sql`) plutôt que supposer. `supabase/schema/` porte un EXPORT, pas la source de vérité. Après
  toute migration : y ajouter son fichier et rejouer les trois contrôles de `supabase/schema/README.md` (dérive, socle,
  inventaire).
- **Edge Functions** (`supabase/functions/`, Deno, déployées par MCP `deploy_edge_function`) :
  - `agent-comptable` — assistant IA (Bedrock), v79 depuis le 20/12/2026, au commit `3bb83223`, plafond de coût mensuel par cabinet, compté sur un
    journal que la fonction écrit seule, après chaque appel au modèle (ASSIST-Q1 (A), `consommations_de_l_assistant` en production depuis le 29/11/2026,
    sans policy ni droit d'API ; `CONSOMMATION_TENUE_PAR_LA_FONCTION` levée, jumelle de `lib/consommationDeLAssistant.ts`), l'appel qui ne rend pas
    son décompte à sa borne supérieure, une tentative par appel (ASSIST1-Q1 (A), confirmé par ASSIST1Q1-Q1 et Q2), aucun appel engagé après 120 s de question, 504 (ASSIST1Q1-Q3 (A), déployé le 29/11/2026, v69), le plafond relu avant chaque appel de plus, 402 ou 503 (ASSIST2-Q1 (A), déployé le 02/12/2026, v71) → « ASSIST-Q1 : LE JOURNAL DE CONSOMMATION », « ASSIST-Q1 EN PRODUCTION » ; aucun
    nom de cabinet (`cabinetEnDur.test.ts`), la TVA selon `lib/statutTva.ts` (`agentComptableConsigne.test.ts`) ; devant
    un dossier basculé, une garde provisoire (VF9a), que VF9c a levée — elle ne ferme plus qu'une source des ventes
    illisible → « VF9A, LA GARDE PROVISOIRE DE L'ASSISTANT DEVANT UN DOSSIER BASCULÉ », « VF9C, LES POINTS ET LES OUTILS
    DE L'ASSISTANT » ; une pièce de vente, de tout dossier, sans son client — ni tiers, ni fichier, ni libellé —, par le
    seul passage du bloc PIÈCES DE VENTE (VF9C-Q1) → « VF9C-Q1, AUCUN CLIENT D'UNE PIÈCE DE VENTE AU MODÈLE » ; par le
    même passage, la ligne d'un crédit du relevé sous la date et le montant du mouvement, jamais qui a payé, et une
    ligne rattachée à rien sans libellé ; un débit garde le sien (VF9CQ1), sauf celui qui rend ou défait l'argent d'un
    client, nommé de même (VF9CQ1B) → « VF9CQ1, NI LE LIBELLÉ D'UN CRÉDIT NI CELUI D'UNE ÉCRITURE RATTACHÉE À RIEN AU
    MODÈLE », « VF9CQ1B, LE DÉBIT QUI REND OU DÉFAIT L'ARGENT D'UN CLIENT, SOUS SA DATE ET SON MONTANT » ; dans un dossier de
    santé (la règle de la section, copiée : `sectionAssuranceMaladieCopie.test.ts`), une pièce « autre » sans tiers ni fichier,
    et la ligne d'une pièce sur un crédit sous le mouvement (PATIENT-Q3 (A), déployé le 02/12/2026, v71) → « PATIENT-Q3 ET GARD-Q2 » ; la recherche
    par tiers de `lister_pieces`, en santé parmi les achats et notes de frais seuls, dite au modèle, partout littérale (« * » refusé ;
    SECU5-Q1 (B), déployé le 03/12/2026, v72) → « SECU5-Q1 (B) » ; sa copie des cotisations jugée comme la n° 59, au centime, sur les seules lignes propres au mouvement (`agentComptableCotisation.test.ts`), déployée (v79).
  - `create-cabinet`, `delete-cabinet` (super-admin) ; `create-team-member`, `create-client-access` ; les trois retirent le compte
    qu'elles viennent de CRÉER, jamais un compte repris, quand l'écriture qui suit est refusée (EDGE-Q3 (A), déployées le 02/12/2026 au commit `bb4100e8`).
  - `extract-piece` — OCR (Textract) puis citation des champs ; réservée à un compte RATTACHÉ et à `receive-email` (clé
    secrète en `apikey`) ; le corps lu sous la borne de la lecture (10 Mio, 413), jamais en entier avant elle ; préparé, un plafond
    par compte et par jour de Paris (500, 429 `plafond`, 503 sans compteur, avant Textract ; EDGE-Q1 (A),
    `PLAFOND_DES_LECTURES_DIRECTES_EN_BASE` levé avec la migration, en production depuis le 03/12/2026, 282 ; déployée le 03/12/2026, v56, au commit `d38022de`) → « 02/12/2026 — EDGE-Q1, EDGE-Q2 ET PATIENT-Q2 ». L'échéancier d'un avis lit ses dates à venir (`dateDuCalendrier`, 25/12/2026, `edgeEcheancierDUnAvis.test.ts` ; déployée le 26/12/2026, v61, au commit `2e8b410c`) → « 25/12/2026 ». Il ne propose ni total, ni solde, ni date limite, ni date d'édition : le libellé lu sur la ligne de la date, le reste à payer de l'Urssaf nul ou négatif tu, deux années d'en-tête ou un mois qui recule tus, ni zéro ni doublon ; CARMF et CARCDSF en date numérique ou en « € » tues, à vérifier sur le premier avis réel (`edgeFormesDesAvisDeCotisation.test.ts`) → « LES FORMES DES AVIS DE COTISATIONS LUES PAR EXTRACT-PIECE ».
  - `receive-email` (webhook Resend, par dossier ; au-delà de `PLAFOND_DES_LECTURES_PAR_JOUR` (100) pièces jointes lues par
    dossier et par jour de Paris, ou sur un compte illisible, la pièce jointe se dépose sans lecture, RECEP-Q1 ; le fichier
    déposé ne se retire que sur un refus rendu par la base, le retrait vérifié, ce qui reste compté, DEPOT-EDGE-Q1,
    déployée le 01/12/2026, v31, avec `plateforme-agreee`, v17, au commit `19a73d70` ; préparée, chaque pièce jointe réservée en base
    avant son téléchargement, un rejeu rendant 200 sans rien refaire, un dépôt échoué repris après quatre minutes, EDGE-Q2 (A),
    `RECEPTIONS_RESERVEES_EN_BASE` levé avec la même migration, 282 ; déployée le 03/12/2026, v34, au même commit ; v38 le 20/12/2026, au commit `3bb83223` : l'écart d'une photo HEIC, chaque lecture sous un délai et une borne, un échec passager rendu 503 pour que Resend rejoue, consigné au-delà de 22 h, `npm:resend@6.50.0` épinglé, puis la dernière tentative consignée, 401 et 403 de Resend passagers, un fichier sans réponse retiré → « DIXIÈME VAGUE », « ONZIÈME VAGUE » ; v39 depuis le 24/12/2026, au commit `72b1ab79` : un relevé OFX ou QIF reçu rangé en relevé bancaire, sans lecture, PRATOFX-Q2 (A)) ; `send-email` (facture : le cabinet et le client « Ventes », trente
    e-mails par dossier et par jour de Paris pour un client ; relance de pièces : le cabinet seul ; relance d'une
    facture en retard : le cabinet et le client « Ventes » (MEG3-Q3), dans le même plafond) ; l'e-mail d'une facture qu'une plateforme a reçue (transmission « déposée » ou
    « acceptée ») dit que la facture électronique seule fait foi, toute autre à l'octet comme hier (FE-023, déployée le 05/12/2026, v18,
    au commit `105b7b10`) → « FE-023 » ; une facture figée et sa
    relance nomment la dénomination figée (`lib/nomDeLEmetteur.ts`, copié, FACT-Q2), l'e-mail d'un avoir cite sa facture,
    lue en base (FACT-Q3) → « FACT-Q1 À Q3 ET DEUX DURCISSEMENTS DES EDGE FUNCTIONS ».
  - `superpdp-credentials`, `superpdp-sync`, `superpdp-emit` — Super PDP ; le client « Ventes » relie et transmet, la
    réception reste au cabinet ; un identifiant de la liste qui n'est pas un entier exact s'écarte et se compte.
  - `proposer-categorie` (sur un clic, rien d'écrit ; une pièce de vente refusée en 422 avant toute dépense, le bouton absent de sa
    fiche, PATIENT-Q1 (A), déployée le 02/12/2026, v6) ; `evaluer-extraction` (harnais de MESURE, facturé dans une fenêtre
    datée seulement) ; `taux-change-bce`, réservée à un compte RATTACHÉ comme `extract-piece` (son bloc APPELANT
    recopié, ligne 23.4) → « TAUX-CHANGE-BCE CONTRÔLE SON APPELANT (LIGNE 23.4) ».
  - `banque-connexion` (Enable Banking, bac à sable) et `plateforme-agreee` (la plateforme du CLIENT : rend les
    factures, dépose, relève les statuts) RENDENT, l'écran importe ; le secret d'une connexion ne revient jamais au
    navigateur, ni ne part vers une adresse changée sans être ressaisi. `recevoir_achat` ne retire ses fichiers que sur un
    refus rendu par la base, le retrait vérifié (bloc `retraitDuDepot`, copié de `lib/retraitDuDepot.ts`, DEPOT-EDGE-Q1,
    déployée le 01/12/2026, v17) ; `plateforme-agreee` (v18) et `superpdp-emit` (v20) redéployées le 02/12/2026 au commit `0f861387` (FE2) ; le 04/12/2026, onze fonctions redéployées au commit `3206ef96` pour leurs textes vouvoyés (`agent-comptable` v73, `extract-piece` v57, `send-email` v17, `plateforme-agreee` v19, `superpdp-emit` v21, `superpdp-sync` v14, `banque-connexion` v6, `create-client-access` v23, `create-cabinet` v10, `create-team-member` v15, `delete-cabinet` v7) → « DEPOT-EDGE-Q1 : LES EDGE FUNCTIONS NE RETIRENT QUE SUR UN REFUS RENDU ».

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
                  validée, ouverte, sauvegardée et restaurée, par l'OFX enchaîné et les jumeaux (12o ; refuse une base `postgres`) → « LA RÉPÉTITION D'UNE ANNÉE, EN BASE ».
                  `lancer.mjs` : `--second-compte` (12p, 12q) et `--deux-comptes` (redevable, engagement, assistant) pour un second compte au 512 propre, `--bien-repris-et-deux-comptes` (le bien repris d'un praticien et deux comptes au 512 partagé dès 2025, jusqu'à la validation de 2026 ; `--parcours=B4` le retrait d'un import de la 128 dans une année), `--lever=NOM` (un drapeau baissé de src/lib/ levé le temps d'une passe),
                  `--tout-le-parcours` (12s, les gestes du cabinet), `--praticien` (les écrans du client sous ses accès), `--espace-client` (chaque case avec et sans elle, deux sociétés d’un même client), `--imports` (l'import d'un relevé, cas par cas), `--facturation` (l'écran contre la base, geste par geste), `--revision` (écritures libres et révision), `--assurance-maladie` (paiements NOEMIE, associations, facturé, contrôles, restauration), `--deux-facteurs` (le second temps de la double authentification sur une copie), `--fonctions` (la vraie
                  source des Edge Functions, prestataires simulés) : à rejouer avant une migration qui touche le relevé, les droits du client ou une fonction.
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
  en fiches (`table-empilable`, `data-libelle`) vit dans `.tableau-adaptable` (`tableauxFormulaires.test.ts` ; Clôture et Véhicules, repliés le 20/12/2026, Clôture achevée le 24/12/2026 hors du récapitulatif d'une 2035 validée, compté au nombre près) ; le
  téléphone ne comprime jamais un tableau ; un nom de fichier porte `.nom-fichier`, une adresse électronique `.courriel`
  → « UN MOT NE SE COUPE PLUS AU MILIEU », « L'ADRESSE D'UN CLIENT NE SE COUPE PLUS AU MILIEU D'UN MOT ».
- **Les gestes secondaires d'une ligne vont sous un menu « … »** (`components/MenuDeLigne.tsx`, 04/12/2026 ; les factures émises) : aucun geste
  retiré, un geste refusé y reste, désactivé, avec sa raison ; un test le prend par `src/test/menuDeLigne.ts`, le banc par son aide.
- **Un tableau de liste se trie par un clic sur l'en-tête** (`lib/triDesTableaux.ts`, `EnTeteTriable`, `SelecteurDeTri` pour
  le tableau replié, `useTriDuTableau` remis à l'origine au changement de dossier, 16/11/2026) : un type déclaré par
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
- **Un nombre saisi se lit par `lib/saisieDecimale.ts` seul** (`components/ChampNombre.tsx`, 18/12/2026) : jamais `type="number"`, `parseFloat` ni `Number(` sur la valeur d'un champ (`saisiesNumeriques.test.ts`, exceptions comptées) — un navigateur à l'interface anglaise rendait « 45,90 » en 4590 ; virgule ou point, espaces en milliers, une saisie ambiguë refusée et dite, une valeur réaffichée à la virgule (`nombreEnSaisie`) → « TROISIÈME VAGUE : LA SAISIE DÉCIMALE ».
- **Français partout** ; un commentaire dit le POURQUOI. **Le cabinet se vouvoie, le client se tutoie** (NEUF-Q4 (A), `registreDuCabinet.test.ts` :
  aucun pronom « tu » hors des fichiers exceptés et comptés ; il ne voit pas les impératifs ; `registreDesEdgeFunctions.test.ts` garde de même `supabase/functions/*/index.ts`, pronoms et impératifs connus, chaque exception nommée par fonction et extrait avec son nombre, les « À CORRIGER » en attente ; les refus de la base qui tutoient, une seule migration plus tard, après B6a, VOUV-Q1 et Q2 (A)) → « LES ÉCRANS DU CABINET VOUVOIENT ». **Mutations optimistes** quand c'est simple et sûr ; annuler et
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
- **Toute table neuve qui porte une garde `security definer` porte aussi la porte `_acces_avant_les_gardes`** (en base depuis le
  15/11/2026, GARDES-Q1 : posée directement, ou sous condition que sa fonction existe), éprouvée par l'étape 32 de `accesAvantLesGardes.sql`
  et, pour les préparées, par `porteDevantLesGardes.test.ts` → « LA PORTE COUVRE LES GARDES DES MIGRATIONS PRÉPARÉES ».
  **Posée EN CLAIR, jamais dans un bloc `do`** (22/11/2026), que `inventaire.py` ne lit pas : la garde de tête exige sa fonction ;
  `creationsDansLesBlocs.test.ts` refuse toute création dans un bloc, hors de cas nommés et comptés ; l'inventaire compte la
  restrictive de `deux_facteurs_exiges` (sa boucle, ses poses sous condition, son retrait) comme la base, et `socle.sql` la rend
  `as restrictive` (DF-INV-Q1 (A), 23/11/2026) → « LES PORTES POSÉES EN CLAIR DANS LES PRÉPARÉES », « DF-INV-Q1 ».
- **Un prédicat de policy ne doit JAMAIS pouvoir être vrai sans session** : sans `to`, une policy vise `public`, donc
  `anon` ; toute nouvelle porte `to authenticated`, et plus aucune ne vise `public` depuis la 58 (328) → « Une policy sans clause `to` s'applique à `public` ».
- **Les policies se REJOUENT** (`rls.sql`) : quatre profils, boucle sur `pg_class`, écritures annulées par
  sous-transaction, refus exigé en 42501, des mutations qui doivent virer au rouge ; un bloc dont la migration manque se
  dit EN ATTENTE ; le fichier se rejoue ENTIER, son empreinte comparée à la copie transmise ; ce qui contourne la RLS se
  rejoue aussi, et un refus plpgsql (P0001) exige sa RAISON → « CE QUI CONTOURNE LA RLS ».
- **La clé d'un fichier déposé ne porte pas son nom** (PATIENT-Q2 (A), 02/12/2026) : `<dossier>/[documents/]<horodatage>-<32 hex>.<ext>`
  par `lib/cleDuFichier.ts` seule (copiée dans `receive-email`, `cleDuFichierCopie.test.ts`) ; le nom reste dans la ligne, l'écran, le
  pack et le ZIP ; les anciennes clés restent lues.
- **Stockage** : le premier segment du chemin EST le dossier (`(storage.foldername(name))[1]::uuid`) — un chemin
  non-UUID fait lever le cast pour tout le monde ; le seau `ventes` juge d'abord la FORME du chemin dans un `case`. Une
  suppression de fichier ne se teste pas en SQL : gardée par une lecture du catalogue (RGPD.md §8.6). La base ne
  vérifie pas encore que le chemin d'une LIGNE (`pieces.storage_path`, `documents_divers.storage_path`) commence par
  son dossier, et le client en insère (CFCS-Q1) : tout lecteur qui télécharge ou retire avec les droits du cabinet le
  vérifie lui-même (`lib/cheminDuDossier.ts`, dans `ouvrirApercu` et `retirerFichiers` ; ni barre oblique inversée, ni `%`,
  ni segment `.`/`..`), gardé par le scanner `cheminsDuStockage.test.ts` ; la contrainte en base est en production depuis
  le 17/11/2026 (238, `chemin_dans_son_dossier`, par l'outil) → « LE CHEMIN D'UNE LIGNE VÉRIFIÉ PAR CHAQUE
  LECTEUR DU CABINET », « CFCS-Q1 : LE CHEMIN D'UN FICHIER DANS SON DOSSIER, EN BASE ». Le dépôt du client dit le fichier resté ;
  le retrait de son orphelin (DEPOT-CLIENT-Q1 (A), `orphelin_du_depot_du_client`) en production depuis le 01/12/2026 (276,
  collée) → « DEPOT-CLIENT-Q1 », « DEPOT-CLIENT-Q1 EN PRODUCTION (276) ». Le dépôt du cabinet suit la même règle
  (import, « Ajouter des documents », réception par la plateforme, honoraires : retrait sur un refus rendu seulement, vérifié, dit ;
  `fichierLaisseAuCabinet`, DEPOT-CABINET-Q1 (A)) → « VALSEL-Q1 ET DEPOT-CABINET-Q1 ».
- **Une table que le CLIENT écrit** liste ses droits un par un (`piece_commentaires`) ; une parole datée ne se réécrit
  pas (aucune policy `UPDATE`).
- **Ni une pièce ni un document ne change de dossier, pour tout auteur** (SECU4-Q2 (B), en production depuis le 28/11/2026, 263, par
  l'outil) : une garde qui ne lit rien, la DERNIÈRE des BEFORE de sa table, après celles qui disent ce qui cite la pièce → « SECU4-Q2 ET
  MCBR2-Q2 », « TROIS MIGRATIONS EN PRODUCTION (262 À 264) ».
- **Ce qu'une ligne cite est de son dossier** (CATDOS-Q1 (B), `citations_dans_leur_dossier`, en production depuis le 03/12/2026, 280, par l'outil) : la
  catégorie, la nature d'un bien, l'échéance de cotisation, la déclaration de TVA, commune ou du dossier ; le cité ne change pas de dossier.
  Toute clé étrangère entre deux tables d'un dossier est balayée par `citationsEntreDossiers.sql` (réplique seule, depuis le catalogue) ;
  onze couples de plus et cinq cités fermés par `citations_entre_dossiers` (CATDOS2-Q1, en production depuis le 03/12/2026, 281) → « CATDOS2-Q1 (A) », « CINQ MIGRATIONS EN PRODUCTION (278 À 282) ».
- **Edge Functions auto-porteuses** : aucun import de `src/` ; une logique partagée est COPIÉE entre des bornes
  `── DÉBUT/FIN …`, gardée par un test qui l'extrait, la transpile et l'exécute contre `src/lib`, jamais l'une contre
  l'autre → « Une Edge Function auto-portée duplique du code ».
- **Erreurs** : `invoke()` lève avant de lire le corps — toujours `extraireErreurFonction(error, repli)` ; une erreur
  Postgrest est un OBJET NU : `messageErreur(erreur, repli)` ; `erreursSupabase.test.ts` interdit `instanceof Error`
  hors de `invokeErreur.ts` (plus aucun depuis le 12/12/2026) ; un refus sans phrase de la fonction se dit par statut, en français impersonnel, jamais l'anglais du client (`erreursDesFonctions.test.ts`) ; côté Edge Functions on ne lève que des `new …` → « ET LE MÊME DÉFAUT VIVAIT SUR L'AUTRE
  PORTE ».
- **Une réponse perdue n'est pas un échec** (lot 4, 12/12/2026) : `messageErreur` remplace à la source le message du moteur
  (« Failed to fetch », « Load failed ») ; un geste d'écriture coupé dit ce qui est PEUT-ÊTRE fait (`gesteDuCabinetCoupe`,
  `echecDuGeste`, `lib/gesteDuClientCoupe.ts`, `lib/venteCoupee.ts`), l'écran se relit avant de relâcher son verrou, un lot
  s'arrête à la coupure et dit « N sur M », et un geste qui créerait un doublon que la base ne retire plus (facture, avoir,
  modèle, lettre) est retenu tant que sa fenêtre reste ouverte ; une suppression coupée, la liste relue EN ENTIER la tranche
  (`lib/suppressionCoupee.ts`) ; un envoi au stockage coupé rend `envoi_sans_reponse` ; côté Edge Functions, ni message de la
  base, d'AWS, du modèle ou d'un prestataire à l'écran ni au journal : le code ou le statut seul, chaque appel sortant sous un
  délai et une borne de lecture → « LOT 4 : LES RELECTURES ADVERSES ÉCRAN PAR ÉCRAN ET FONCTION PAR FONCTION ».
  Tenu par un scanner depuis le 25/12/2026 (`messagesDesErreursDesFonctions.test.ts`, toutes les fonctions, exceptions comptées ; `lib/citationDeLErreur.ts`
  copié : le code, le statut ou le nom) et par le harnais HTTP (`textesDesPannes`) ; un refus définitif connu de la base se rend en 409 sous une phrase de la
  fonction, reconnu au code ET à sa raison confrontée à l'export (`lib/refusDeLaReservation.ts`) ; onze fonctions redéployées le 25/12/2026 au commit `2e8b410c`, par leur ligne d'import (`agent-comptable` v80, `evaluer-extraction` v13, `plateforme-agreee` v24, `proposer-categorie` v8, `send-email` v25, `superpdp-credentials` v10, `superpdp-emit` v26, `superpdp-sync` v18, `create-cabinet` v12, `create-client-access` v26, `create-team-member` v18 ; ERREURS-deploiement (A)) → « 25/12/2026 — ONZE EDGE FUNCTIONS REDÉPLOYÉES », les
  règles du validateur de Super PDP gardées à l'écran (VALIDATEUR-Q1 ouverte) → « 25/12/2026 ».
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
  copie dérivée sans durée légale propre (seul levier de minimisation) ; aucune pièce n'atteint ses 10 ans avant 2033.
- **Pas d'hébergement HDS** (24/09/2026, RGPD.md §8.7) : un praticien ne dépose pas ses bordereaux de télétransmission
  (secret médical), le relevé SNIR justifie les recettes ; un import NOEMIE ou BOR ne garde que des agrégats et des empreintes,
  le fichier lu dans le navigateur — du praticien, ou du cabinet sur place ou remis de la main à la main, jamais par e-mail : une
  transmission que le praticien décide sous son secret (BOR3-RGPD (B), 19/11/2026) ; § 8.7 accepté tel quel, NOE3, NOE5 et BOR3 à
  coller sans seuil de factures, le doute sur un total à une seule facture écrit (BOR3RGPD-Q1 (C)), le support remis laissé au
  jugement du cabinet (BOR3RGPD-Q2 (B)), le 20/11/2026, contre la recommandation. Décision du cabinet : la condition tient à la consigne aux
  clients ; ne pas réenquêter (le refus d'un bordereau au dépôt et à la réception, BOR6, la tient depuis).
- **Où partent les données** : `edgeFunctionsRegions.test.ts` (toute région AWS dans l'UE ; `AWS_REGION` relu par
  `evaluer-extraction` avec `limite: 0`). **Les droits chez AWS** : `edgeFunctionsIam.test.ts` (la policy vit chez AWS).
  **Qui voit quoi** : `rls.sql` (tables et stockage, pas la suppression d'un fichier) ; `edgeFunctionsHttp.test.ts` (les
  Edge Functions en HTTP).
- **Les droits d'une table que la RLS ne garde pas** (TRUNCATE, TRIGGER, REFERENCES, et MAINTAIN de PostgreSQL 17,
  qu'`information_schema` tait : lire `aclexplode`) : `anon` et `authenticated` n'ont plus, sur les tables de public et
  dans le défaut de `postgres`, que SELECT, INSERT, UPDATE et DELETE — migration `droits_hors_rls`, en production depuis
  le 07/11/2026 (DHR-Q1 (A), collée : le mot `truncate` retient l'outil) ; une table neuve naît ainsi. Le bloc HR de
  `rls.sql` le juge (une régression y est EN FAUTE), `droitsHorsRls.sql` (réplique) tente chaque geste ; LOCK reste ouvert
  par UPDATE et DELETE ; le défaut de `supabase_admin` et le schéma `net` sont hors de portée → « LES DROITS QUE LA RLS NE
  GARDE PAS », « LES DROITS QUE LA RLS NE GARDE PAS, EN PRODUCTION ».
- **Aucun seau n'ouvre la mise à jour d'un objet, et une mise à jour relit la cible comme l'insertion** (relecture du
  13/11/2026) : `stockage_sans_mise_a_jour` (collée) et `texte_ocr_coherent_a_la_mise_a_jour` (par l'outil), en production depuis le
  15/11/2026 ; trois scanners gardent la règle, sans exception
  (`stockageSansMiseAJour.test.ts`, `policiesDeMiseAJour.test.ts`, `deuxFacteursDesTablesNeuves.test.ts` : toute préparée
  qui crée une table pose la restrictive `deux_facteurs` sous condition) ; un essai qui compte des policies met cette
  restrictive à part (`essaisHorsLaRestrictive.test.ts`) → « SECU3-Q1 ET SECU3-Q2 », « DES ESSAIS DE LA BASE REMIS AU SCHÉMA ».
- **Le seau public des logos ne se liste que par son cabinet** (NEUF-Q1 (A), `logos_des_cabinets_sans_listage`, en production
  depuis le 03/12/2026, 283, collée) : une lecture `to authenticated` au cabinet du logo, la forme du chemin jugée avant `admin_du_cabinet` ; l'image
  reste servie par l'adresse publique, seule lecture de l'application (`logosDesCabinetsSansListage.test.ts`) ; son retour avant celui de
  SECU3-Q1 → « 02/12/2026 — NEUF-Q1 (A) : LE SEAU DES LOGOS NE SE LISTE PLUS (PRÉPARÉE, PAS APPLIQUÉE) », « NEUF-Q1 EN PRODUCTION (283) ».
- RLS activée sur toutes les tables. **Les accès clients sont restreints** (dépôt de pièces, pas de montants,
  catégories, packs ni autres onglets) — ne jamais les élargir sans décision explicite. **Trois domaines font
  exception** (décision du cabinet du 09/10/2026, « remplacer MEG ») : les devis, les factures et leur facture
  électronique, la vue de la banque — pour un accès qui en porte le DROIT, tenu en base, jamais par l'écran seul ; le
  client y écrit par les fonctions du cabinet, et une policy qui lui ouvre une lecture se présente au cabinet avant
  d'être appliquée.
- **Sans la case « Dossier », un accès client ne lit en base que ses propres dépôts** (B6c, `lectures_du_client_resserrees`, 297, par
  l'outil le 06/12/2026, B6C-migration (A) ; `LECTURES_DU_CLIENT_RESSERREES` levé) : ses pièces (`uploaded_by`), leurs fichiers
  (`fichier_de_ses_depots`), leur texte lu et leurs précisions, ses documents (`deposant`), plus les années clôturées, la coque et ce que
  ses autres cases ouvrent ; son dépôt exige son auteur et un fichier neuf de lui (`fichier_neuf_de_l_appelant`) ; le reste du dossier et
  quatre fonctions sous « Dossier », la règle de `lit_le_dossier` dépliée dans les policies ; l'onglet Accès le dit (`CE_QUE_LIT_TOUT_ACCES`,
  `ceQueDitLaCaseDossier`, confrontées à l'export par `droitsAcces.test.ts`). B6a (296) : la case, que « Banque », « Caisse » et « Achats »
  supposent ; `send-email` ne relance une demande que vers un accès « Dossier » (B6C-Q3 (A)), qui recommande la double authentification
  (B6B-Q2 (A)) ; le retour de B6c, un élargissement, se colle → « B6C RANGÉE (297) : LA RÉPÉTITION, LE COMMIT D'APRÈS », « B6C RELUE »,
  « B6A EN PRODUCTION (296) », « B6 : LE RESSERREMENT DES LECTURES DU CLIENT, CONÇU ».
- **Un accès client ne s'ouvre que par `create-client-access`** (sous la clé du service) ou par la restauration : l'insertion directe dans
  `memberships` est au seul super-administrateur, `to authenticated` (ACCES1, `acces_ouverts_par_la_fonction_seule`, en production depuis le
  04/12/2026, 293, par l'outil) ; un chef ou un membre qui l'essaie voit 42501 → « 04/12/2026 — ACCES1 ET CODEMAIL EN PRODUCTION (292, 293) ».
- **Les droits sont en base** : `memberships.droit_ventes`, `droit_banque` et `droit_caisse`, faux par défaut, changés
  par `changer_droits_acces` seule, à quatre paramètres (un droit nul y est inchangé ; « Caisse » sur un dossier exonéré
  ou en franchise seulement, `garder_droit_caisse` ; l'onglet TVA dit ce refus avant le clic, `avisDuStatutSousLaCase`,
  C11-Q1, et l'onglet Accès ne coche pas « Caisse » en engagement, l'écran plus strict que la base, C11-Q2) — une
  insertion les pose aussi, celle du service ou du super-administrateur seuls depuis ACCES1 ; « Ventes » ne se porte que sur un dossier
  basculé (`garder_droit_ventes`, VF8f, en base depuis le 27/10/2026 : 23514 pour tout auteur, l'insertion du
  super-administrateur exceptée — la restauration) → « « VENTES » NE SE PORTE QUE SUR UN DOSSIER BASCULÉ » ; prédicats
  `client_du_dossier`, `gere_les_ventes`, `gere_la_banque`, `droits_sur_le_dossier`. « Banque » ouvre la banque du
  client ; « Ventes » ses ventes et leurs gestes (un mouvement désigné demande aussi « Banque », le débit qu'une
  contre-passation cite compris → « LA CONTRE-PASSATION NE CITE UN MOUVEMENT QU'AVEC « BANQUE » »), articles, adresse de
  réception, clients, paramètres (un RIB qu'il pose n'est que PROPOSÉ jusqu'à `confirmer_rib`, le cabinet seul) et le
  seau `ventes` (lire, déposer ; jamais modifier ni supprimer) ; « Banque » seul n'apprend du RIB que
  `dernier_changement_de_rib`, jamais le RIB ; l'identité légale, le client ne l'écrit jamais. L'onglet Accès dit ce que
  la base ouvre à la SESSION du client (`ceQueDisentLesCases`, confronté à l'export) → « LES DROITS D'UN ACCÈS CLIENT,
  TENUS EN BASE ». **Un texte libre que le cabinet saisit dans une table qu'un droit du client ouvre le dit dans son
  libellé** (`LIBELLE_*` de `lib/droitsAcces.ts`).
- **Un resserrement vient en dernier** : ce qui s'ajoute, puis la bascule de l'application, puis le resserrement — une
  lecture que la RLS refuse rend ZÉRO ligne sans erreur, et un écran d'avant croirait le relevé vide → « LA BANQUE DU
  CLIENT : LE RESSERREMENT APPLIQUÉ ».
- **Aujourd'hui la restriction est une règle d'ÉCRAN** : la base laisse déjà le client lire les montants de ses pièces
  et les catégories ; un texte du cabinet seul ne se range jamais dans une table que le client lit → « L'ESPACE CLIENT
  DEVIENT LE LOGICIEL DE GESTION DU CLIENT : LA CONCEPTION ». **Les notes internes** vivent dans `notes_internes`
  (aucune branche client) ; les anciennes colonnes `notes` n'existent plus (P0, collée le 06/11/2026) → « LES NOTES
  INTERNES DU CABINET, HORS DE PORTÉE DU CLIENT », « LES ANCIENNES COLONNES DES NOTES SUPPRIMÉES EN PRODUCTION ».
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
  part ; « par le client » au cabinet seul, sur des accès lus en entier, jamais deviné ; les mots du client passent
  `MOTS_DU_CABINET` (aucun onglet, tutoiement), ses refus `REECRITURES_CLIENT` ; `MOTS_REECRITS_CLIENT` passe les phrases entières AVANT les mots à mot (« SIREN_SIRET », « contre-passe », « annulé par une contre-passation »), un mot ne se réécrit pas dans une forme d'adresse ni dans la question d'une fenêtre (`pourLEspace`) → « RELECTURE DU LOT 53 : TROIS RESTES DE VOC-Q1 DANS LES MOTS DU CLIENT ». Écran par écran :
  - Téléphone du client : la barre du bas porte quatre entrées, le reste au menu « … » et en tuiles (MOB-Q1 (A), `lib/barreDuBasDuClient.ts`) ; « À encaisser » sur toute facture validée, avoirs déduits (ENC-Q1 (A)) ; la CVAE hors de l'échéancier d'un dossier en trésorerie (CVAE-Q1 (A)) ; plus de « J'ai payé » quand les déclarations couvrent le TTC (ACHREG-Q1 (B)), ni sur une facture que le relevé règle (ACHREG-Q2 (B), un oui par facture à l'accès « Achats » et « Dossier », `achats_regles_par_le_releve` en production depuis le 08/12/2026, 303, par l'outil, `ACHATS_REGLES_PAR_LE_RELEVE_PREVUS` levé) → « CINQ RÉPONSES D'ÉCRAN DE L'ESPACE CLIENT », « TROIS MIGRATIONS EN PRODUCTION (302 À 304) ».
  - « Mes ventes › Factures » sous `mesVentesOuvertes`, la case de la société AFFICHÉE relue ; sans « Banque », rien de
    la banque → « « MES VENTES › FACTURES » ». « Tes plateformes » : ni réception ni secret → « LES CONNEXIONS DU CLIENT
    ET LES TUILES DE SON ACCUEIL ». « Par le client » côté cabinet (`lib/auteursVentes.ts`) → « « PAR LE CLIENT » CÔTÉ
    CABINET ».
  - « Ma caisse » sous `maCaisseOuverte` : la caisse rejouée sur ce que le client lit, confrontée au total et au solde
    de la base, sinon aucun geste (le solde gardé, sous une phrase qui le dit, RACLI-Q2), la caisse au soir de la veille du mois dite (`soldeDeLaVeilleDuMois`) ; aucune catégorie, aucun compte, aucun nom → « LA CAISSE : « MA CAISSE », L'ÉCRAN DU
    PRATICIEN (C12A, LIGNE 26.6) ». Le paiement d'une pièce, dans « Mes pièces » : le sens tiré de la pièce, jamais son
    montant ; ce que le client ne lit pas jugé par la base seule → « LA CAISSE : LE PAIEMENT D'UNE PIÈCE DEPUIS « MES
    PIÈCES » (C12B, LIGNE 26.6) », « LA CAISSE : LA RELECTURE DE C11, C12A ET C12B, ET SES CORRECTIONS (LIGNE 26.6) ».
    « Corriger » un paiement d'un seul geste, cabinet et client (`remplacer_paiement_par_la_caisse`, C12B-Q1) : en
    production depuis le 04/11/2026, `CORRECTION_DU_PAIEMENT_EXPORTEE` levé, son retour un `drop function` ; les mots
    qui disent comment reprendre un paiement vivent dans `motsDuRemedeSelon`, jamais en dur → « LA CAISSE : CORRIGER UN
    PAIEMENT EN ESPÈCES D'UN SEUL GESTE (C12B-Q1) (PRÉPARÉE, PAS APPLIQUÉE) », « LA CAISSE : LA CORRECTION D'UN PAIEMENT
    EN PRODUCTION (C12B-Q1) ». La saisie d'un mois (C12A-Q1) : tout ou rien par `enregistrer_operations_de_caisse`,
    jugée par `jugerLaSaisieDUnMois` sur la caisse rejouée, une recette portant l'ensemble de son jour, sans catégorie,
    taux ni écriture → « LA CAISSE : LA CASE « CAISSE » DITE DANS L'ONGLET TVA, REFUSÉE EN ENGAGEMENT, ET LE MOIS DU
    PRATICIEN (C11-Q1, C11-Q2, C12A-Q1) ».
  - « Ma banque » sous `maBanqueOuverte` : l'état DÉDUIT, le solde LU au dernier relevé contrôlé, jamais calculé ; ni
    catégorie ni écriture → « « MA BANQUE » : L'ÉCRAN DU CLIENT « BANQUE » » ; avec « Ventes », le registre lu APRÈS la
    case dit le mouvement classé ou réservé par ses encaissements, lu en partie il tait les mouvements libres → « « MA
    BANQUE » DIT LES ENCAISSEMENTS DE SES FACTURES ». L'accueil en montre le solde et sa courbe, un point par relevé
    contrôlé, sous « Banque » (`lib/soldeDeLAccueil.ts`, 16/11/2026) : muet sur une lecture partielle, jamais 0.
    « Mon année » (`lib/analyseDeMaBanque.ts`, 16/11/2026) : entrées, sorties et différence, mois par mois et par année, et
    le cumul à date contre la même période de l'année d'avant, et « Mon analyse » compte le mois en cours jusqu'au jour même contre le même jour de l'an d'avant, jamais le mois entier (`chiffreDAffairesFacture`) → « CLI6 : QUATRE DÉFAUTS DE L'ESPACE DU PRATICIEN, AU TÉLÉPHONE » ; un mois ne se compte que couvert par un relevé contrôlé
    cohérent, sinon « non couvert », jamais 0 ; plusieurs comptes, un à la fois, jamais leur total → « « MON ANNÉE » DANS
    « MA BANQUE » ». « Comparer les années », sous « Mon année » : une courbe par année cochée (l'année en cours et la
    précédente d'emblée), entrées, sorties ou différence (`courbesDesAnnees`) ; un mois non couvert sans point (la courbe
    se coupe), un mois en partie en point creux ; chaque année une nuance de la charte ET un trait → « « COMPARER LES
    ANNÉES » DANS « MON ANNÉE » ». Côté cabinet, la pièce proposée en tête de la fiche ; écarter par
    `retirer_proposition` seule → « « MA BANQUE » CÔTÉ CABINET ».
  - « Règlements » : rien ne s'écrit d'ici ; totaux et CSV sur les lignes FILTRÉES → « « MES VENTES › RÈGLEMENTS » » ; chez le client seul, filtres et totaux se replient (`<details class="filtres-repliables">`, `titreDesFiltres`) → « RET11 : LES TOTAUX DES RÈGLEMENTS REPLIÉS CHEZ LE CLIENT, ET DEUX FORMES DE « CONTRE-PASSE » FERMÉES ».
    « Articles » : un prix infidèle est « illisible », jamais arrondi → « LA LISTE DES ARTICLES, À L'ÉCRAN ».
  - L'adresse de réception : sans SIRET lisible, aucun geste ; « Vérifier sur l'annuaire » est un LIEN → « L'ADRESSE DE
    RÉCEPTION, À L'ÉCRAN ». L'encart « Facture électronique » : jamais « active » d'une valeur non lue ; aucune fenêtre
    dans la grille → « L'ENCART « FACTURE ÉLECTRONIQUE », À L'ÉCRAN ».
  - « Clients » : un effacé ne s'affiche jamais ; dans une facture, le choix remplit le client ENTIER et l'échéance AU
    CHOIX, la règle des soins se DIT et ne refuse rien → « UN CLIENT DANS LA FACTURE ». L'import : le fichier ne part
    nulle part, son encodage dit ; tout ou rien, « ne se défait pas » → « IMPORTER DES CLIENTS, À L'ÉCRAN ». L'export :
    une copie FIDÈLE que l'import relit → « EXPORTER LA FICHE D'UN CLIENT ».
  - « Paramètres » : la validation d'une facture les fige depuis le 29/10/2026, le RIB CONFIRMÉ seul, et l'aperçu les
    imprime depuis A7b → « LA FACTURE FIGE SES MENTIONS, À L'ÉCRAN — ESPACE CLIENT, A7B » ; un RIB proposé retouché par
    le cabinet est confirmé d'emblée, dit avant le clic (`CONSEIL_VERIFICATION_RIB`) → « LES PARAMÈTRES DE FACTURATION,
    À L'ÉCRAN ». « Identité du dossier » : relue après écriture ; un entrepreneur individuel a son capital REMIS À NUL ;
    une colonne absente n'est pas nulle → « L'IDENTITÉ LÉGALE DU DOSSIER, À L'ÉCRAN ».
  - L'avis d'un changement de RIB : un RIB proposé reste chez le cabinet tant qu'il est le dernier changement, le reste
    trente jours ; illisible, une ligne discrète, jamais le silence → « L'AVIS D'UN CHANGEMENT DE RIB, À L'ÉCRAN ». Les
    RIB à confirmer, en tête du tableau de bord, hors de la grille → « LES RIB À CONFIRMER, SUR LE TABLEAU DE BORD ». Le
    logo : son empreinte recalculée AVANT toute image → « LE LOGO DES FACTURES, À L'ÉCRAN ».
  - « Mes pièces » et la photo de l'accueil disent sous le dépôt « un fichier par pièce », une facture de plusieurs pages en un
    seul PDF (`lib/consigneDesPages.ts`, DEPOT-PAGES-Q1) → « ONZIÈME VAGUE ».
  - « Mes pièces » et « Mes derniers envois » ouvrent le fichier d'un envoi, et lui seul : chemin jugé contre son dossier
    avant le stockage (`lib/ouvertureDeMesPieces.ts`), `ouvrirApercu` sous verrou, échec dit d'après la `cause`
    d'`ApercuRefuse` → « LE CLIENT OUVRE LE FICHIER DE SES ENVOIS ».
  - Les pièces jointes écartées, dites au client : jour, raison et poids sur 90 jours, jamais l'identifiant → « LE
    CLIENT VOIT UNE PIÈCE JOINTE ÉCARTÉE DANS « MES PIÈCES » ».
- **Secrets** côté Supabase, jamais au bundle ni dans un journal ; les tables de connexions n'ont aucune policy ; la clé
  SECRÈTE n'entre ni au dépôt (public) ni au navigateur (`clesSupabase.test.ts`).
- **Mot de passe oublié** (`lib/recuperationMotDePasse.ts`) : flux IMPLICITE, gardé (le PKCE lierait le lien à son
  navigateur) ; `redirectTo` toujours passé, `https://compta.jdarnis.fr/`, sans « # » (`ADRESSE_DE_RETOUR`) ; `main.tsx`
  lit l'adresse AVANT le premier rendu ; le message de la demande est NEUTRE ; un code d'erreur ne s'affiche que s'il en
  a la forme. Le même lien part de l'onglet Accès, sur un clic confirmé, jamais sur une liste d'accès partielle → « MOT
  DE PASSE OUBLIÉ ».
- **La double authentification** (C7, premier temps, 06/11/2026) : une application d'authentification s'inscrit dans
  « Sécurité du compte » (`/securite`, monté dans les deux espaces), et un compte qui en a une vérifiée donne son code à
  la connexion (`CodeDeConnexion`) ; le second temps, préparé le 07/11/2026 derrière ses drapeaux, s'applique en DERNIER
  (`deux_facteurs_exiges` : l'exigence compte par compte, une policy RESTRICTIVE `deux_facteurs` sur chaque table et sur
  le stockage, la pré-requête de PostgREST pour les fonctions `security definer`, le bloc DEUX FACTEURS de quatorze Edge
  Functions ; SEC2-Q1 à Q3) ; une fois appliquée, toute table neuve porte la policy `deux_facteurs` (le bloc DF de
  `rls.sql`) → « LA DOUBLE AUTHENTIFICATION, PREMIER TEMPS », « LA DOUBLE AUTHENTIFICATION, SECOND TEMPS : EXIGÉE EN
  BASE ».
- **Créer un accès ne touche jamais au mot de passe d'un compte existant** (décision du cabinet du 10/10/2026) :
  `compte: "cree"` ou `"existant"` ; d'un compte d'ailleurs, le 409 dit qu'il existe, rien de plus, et l'onglet Accès le
  rattache après une confirmation qui nomme l'adresse (le marqueur, puis le booléen `true` seul), jamais un membre d'un
  cabinet ni un super-administrateur (23-Q2), la fenêtre disant que son mot de passe a pu être choisi ailleurs et envoyant
  le lien « Mot de passe oublié » dans le même geste, la case cochée d'emblée, un échec qui ne défait rien (ACCES-Q1) ; l'équipe n'accueille pas un compte client d'un autre cabinet, sous une
  phrase qui ne le dit pas (23Q2-Q2) ; une lecture qui dit un compte connu lit son erreur (500, rien d'écrit) → « LA
  CRÉATION D'UN ACCÈS NE CHANGE PLUS LE MOT DE PASSE D'UN COMPTE EXISTANT », « UN COMPTE QUE LE CABINET NE CONNAÎT PAS
  SE RATTACHE APRÈS UNE CONFIRMATION », « L'ÉQUIPE N'ACCUEILLE PAS LE CLIENT D'UN AUTRE CABINET ».
- **La règle des mots de passe est celle du tableau de bord** (une minuscule, une majuscule, un chiffre, un symbole ;
  dix caractères, soixante-douze OCTETS au plus : le maximum de bcrypt, que les trois fonctions refusent en 400 français
  avant tout appel) : les quatre écrans en portent un REFLET (`REGLE_DU_MOT_DE_PASSE`), appliqué avant tout appel, et un
  réglage changé se reporte là et dans PLAN_DE_REPRISE.md ; le refus du service se lit au CODE, jamais au statut ni au
  message (`refusDuService`) → « UN MOT DE PASSE REFUSÉ SE DISAIT « UN COMPTE EXISTE DÉJÀ » », « UN MOT DE PASSE DE PLUS
  DE 72 OCTETS SE REFUSE AVANT L'APPEL ».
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
  par dossier, un 512 chacun (MCB1 à MCB7, l'ouverture éclatée en production le 27/11/2026).
- **Comptabilité et déclarations** : chaque mouvement du relevé s'écrit (ligne 26.6) ; inventaire ; validation d'un
  exercice ; engagement, étape 1 ; lettrage ; TVA liquidée ; report des soldes ; 2035, volet social et estimation
  Urssaf, CA3, FEC et piste d'audit, à-nouveaux, 2035-E et calendrier CFE-CVAE.
- **Facturation** : factures, avoirs, e-mail ; statut de TVA, CII, facture figée ; transmission et réception (plateforme
  du client, Super PDP) ; encaissements et leur déclaration ; cycle de vie ; vente entrée deux fois, l'exemplaire
  d'une facture, la source de la vente en base ; e-reporting e1 à e6.
- **Bilan**, **révision**, **plan comptable** lu par la base et l'application ; financement ; immobilisations,
  cotisations, Clôture, Estimation, Balance, Virements ; assistant IA.
- **Exports** : « FEC et sa description » (onglet Écritures, LPF-021 : le FEC, la description de son organisation tirée
  du fichier et la documentation des traitements, en ZIP, `lib/fecAvecSaDescription.ts`) ; pack, sauvegarde et restauration (l'export d'un cabinet retiré le 14/12/2026 au profit de la copie des fichiers, EXPCAB-Q1 (B)) — **une sauvegarde n'est pas un pack** : le pack
  porte les fichiers, la sauvegarde les lignes qui les relient, et les logos des factures (PLAN_DE_REPRISE.md §4, point
  6). Avant une suppression, la zone dangereuse renvoie à la sauvegarde et à la copie des fichiers attestée, sans pack,
  la confirmation disant la dernière copie attestée, ses écarts et manquants (SAUV-Q1, `lib/avantLaSuppression.ts`).
- **La restauration, éprouvée de bout en bout le 09/11/2026** (MVP-D3) : arrêtée après la création du dossier, elle se
  retire sur confirmation, le stockage intact (RESTAU-Q2) ; la sauvegarde dit les connexions, les identifiants Super PDP
  et les compteurs qu'elle ne porte pas (RESTAU-Q3) ; les commentaires se restaurent et une règle du cabinet part avec sa
  catégorie, en production (RESTAU-Q1, Q4) → « RESTAU-Q2 ET RESTAU-Q3 : LA RESTAURATION INTERROMPUE ET CE QUE LA SAUVEGARDE
  NE PORTE PAS », « RESTAU-Q1 ET RESTAU-Q4 EN PRODUCTION ».

## Fonctionnalités actuellement en cours

- **Les déductions du médecin conventionné de secteur I** (conception 67) : les 2 % (DF), le groupe III (DH) et les 3 % (DG) en module pur
  (`lib/deductionsDuMedecinConventionne.ts`). `deductions_du_medecin` en production depuis le 07/12/2026 (300, par l'outil, MEDS2-migration (A)) :
  le cabinet seul, figée avec son exercice, l'auteur et les dates tenus par la base sauf à l'insertion du super-administrateur (la restauration,
  MEDS2-Q4 (B)) ; `DEDUCTIONS_DU_MEDECIN_PREVUES` levé : le plan de sauvegarde, la lecture, la section de Clôture d'un médecin
  (`DeductionsDuMedecin.tsx` ; DG et DH calculés, DF sans montant). Aucun moteur ne les compte : MEDS4 attend la loi de finances pour 2026
  promulguée, lue (MEDS1-Q1 (A)), l'avertissement de 2026 restant jusque-là ; la proposition depuis le volet social écrite (MEDS2-Q1 (A), `lib/deductionsDuVoletSocial.ts`, rien en base) ; la marque
  « couvert par les 2 % » (MEDS1-Q9 (A), `categories_couvertes_par_les_2_pourcent`, une table à part au cabinet seul, en production depuis le 08/12/2026, 304, par l'outil, COUV-migration (A), `CATEGORIES_COUVERTES_PREVUES` levé : son écran, sa lecture et le plan de sauvegarde, `CategoriesCouvertes.tsx`, COUV-Q1, COUV2-Q1 → « MEDS3 : LES CATÉGORIES COUVERTES PAR LES 2 % », « MEDS3 À L'ÉCRAN ET MEDS2-Q1 (A) », « TROIS MIGRATIONS EN PRODUCTION (302 À 304) »), MEDS2-Q4 (B) dans la préparée 28 → « MEDS1 », « LES DONNÉES DES DÉDUCTIONS DU MÉDECIN, EN BASE
  (PRÉPARÉE 31) », « LES DÉDUCTIONS DU MÉDECIN À L'ÉCRAN », « MEDS2 EN PRODUCTION (300) ».
- **Proposition de catégorie** : à éprouver par un premier clic réel du cabinet.
- **La part non déductible d'une pièce** (PARTND, MVP, conception 64) : en production depuis le 07/12/2026 (299, `part_personnelle_des_pieces`, par l'outil ; PARTND-migration (A)), `PART_NON_DEDUCTIBLE_PREVUE` et sa jumelle de l'assistant levés (l'assistant redéployé le 07/12/2026, v75), les écritures d'abord (PARTNDM-Q2 (A)) : les repas (BOI-BNC-BASE-40-60-60, § 170) et l'usage mixte (BOI-BNC-BASE-40-10, § 240), en centimes, les montants des repas à UN endroit (`lib/partNonDeductible.ts`, `MONTANTS_DES_REPAS`), posés par trois fonctions seules, lus par la 2035, la situation, les repères, la CA3, la concordance, la revue analytique, les écritures (la part au compte `exploitant`), le FEC et la piste d'audit ; une part qui ne se partage pas retient la validation (`exclusions-2035`, PARTNDM-Q1) et se dit sous l'estimation (PARTNDM-Q4 (B)) ; l'assistant la reçoit par `lister_pieces` (PARTNDIA-Q2), jamais le barème (Q1), et compte les pièces qu'elle retient (Q3) ; une pièce qui la porte ne s'inscrit pas au registre (l'écran, `lib/registreSansPartPersonnelle.ts`) ; une pièce d'un jeu d'essai porte `part_personnelle_centimes: null`, comme la base la rend (absente, les moteurs se taisent) ; une note de l'exploitant à part personnelle qu'un ancien rapprochement fait payer par le relevé est retenue à la génération et à « Régénérer », nommée avec son remède (`refusDeLaNoteRembourseeAvecSaPart`, PARTNDF-Q1 (A)) ; la garde du registre en base, en production depuis le 09/12/2026 (308, `registre_sans_part_personnelle`, par l'outil, PARTNDR-Q1 (A) : deux déclencheurs, la course de 299 fermée sous le verrou de la pièce ; `REGISTRE_SANS_PART_EN_BASE_PREVU` levé, la restauration refusant d'avance un bien qui cite une pièce à part) → « 04/12/2026 — PARTND : LA PART NON DÉDUCTIBLE D'UNE PIÈCE », « PARTND EN PRODUCTION (299) », « 08/12/2026 — PARTNDR », « DEUX MIGRATIONS EN PRODUCTION (308, 309) ».
- **En production les 14 et 15/12/2026, drapeaux levés** : la n° 45 `date_d_emission_exigee` (316 : une facture ne se valide
  pas sans sa date d'émission) et la n° 44 `facture_deja_payee` (317, collées ; ses drapeaux baissés jusqu'à l'essai sur le
  bac à sable de Super PDP, MANQ2Q1-Q6) → « LA 45 ET LA 44 EN PRODUCTION (316, 317) » ; la n° 47
  `version_lue_des_articles_et_des_contacts` (320, VERSART-Q1 (A) : la base refuse un article ou un client changé depuis sa
  lecture ; l'écran donne `version_lue` et relit sur le refus) → « LA 47 EN PRODUCTION (320) » ; la n° 49
  `numero_de_la_facture_tu_au_client` (318, CAISSE-NUM) et la n° 50 `remede_de_la_sortie_reportee` (319, SORTIE-MSG) → « LA
  49 ET LA 50 EN PRODUCTION (318, 319) » ; la n° 48 `acces_client_retires_a_l_entree_dans_l_equipe` (324, ACCEQ-Q1 (A),
  renverse 23Q2Q2-Q1 : l'entrée d'un compte dans une équipe retire ses accès client, dit dans la confirmation) → « LA 48 EN
  PRODUCTION (324) ».
- **En production le 14/12/2026 (321, 322, par l'outil)** : la n° 51 `envois_reserves_et_issue_inconnue` (MAIL-PLAFOND-Q1, MAIL-ISSUE-Q1 : chaque
  e-mail de `send-email` réservé au compteur du jour `envois_du_jour` avant de partir, le client sous trente, une issue inconnue notée au
  journal) et la n° 53 `pages_lues_a_la_reception` (EXTRACT-PAGES-Q1, EXTRACTPAGES-Q2 (A) : `pages_du_jour`, 10 000 pages par dossier et par
  jour de Paris ; `receive-email` nomme le dossier, `extract-piece` refuse en 400 une lecture sous la clé secrète qui ne le nomme pas) ;
  `ENVOIS_RESERVES_EN_BASE` et `PAGES_LUES_A_LA_RECEPTION_EN_BASE` levés avec leurs jumelles, les compteurs hors de la sauvegarde d'un
  dossier ; au déploiement, TOUJOURS `receive-email` avant `extract-piece` (l'inverse stocke la photo d'un bordereau) → « LA 51 ET LA 53 EN PRODUCTION (321, 322) ».
  Préparée le 20/12/2026, la n° 67 `pages_rendues_au_refus_d_emblee` (PAGES-Q3 (B), contre la recommandation) : une lecture que Textract refuse à
  l'appel qui l'ouvre (BadDocument, UnsupportedDocument, DocumentTooLarge) rend sa réservation, sous 10 000 pages rendues par dossier et par jour de
  Paris, tout le reste gardant son pire ; `PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE` baissée avec sa jumelle (PAGESQ3-Q1 ouverte) → « PRAT-OFX-Q1, MAIL-REPONSE-Q2, PAGES-Q3 ET SORTIE151-Q1 ».
- **L'adresse de réponse des e-mails d'un dossier** (MAIL-EXPED, la n° 52 `adresse_de_reponse`, en production depuis le 14/12/2026, 323, par
  l'outil) : un dixième champ des paramètres de facturation, que le cabinet et le client « Ventes » saisissent ; `send-email` la lit
  (`adresse_de_reponse_du_dossier`, au service seul) pour une facture, un devis et la relance d'une facture, 503 si la lecture échoue, la
  relance de pièces gardant l'adresse du compte qui l'envoie ; `ADRESSE_DE_REPONSE_PREVUE` et `ADRESSE_DE_REPONSE_EN_BASE` levés
  → « LA 52 EN PRODUCTION (323) ». Préparée le 20/12/2026, la n° 66 `adresse_de_reponse_confirmee` (MAIL-REPONSE-Q2 (C)) : l'adresse posée par
  un client n'est que proposée, et ne vaut que pour les envois du compte qui l'a posée, jusqu'à `confirmer_adresse_de_reponse` par le cabinet ;
  `ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE` et `ADRESSE_DE_REPONSE_CONFIRMEE_EN_BASE` baissés (MAIL-REPONSE-Q3 ouverte) → « PRAT-OFX-Q1, MAIL-REPONSE-Q2, PAGES-Q3 ET SORTIE151-Q1 ».
- **Le compte d'une équipe ne reçoit pas d'accès client, en base** (ACCEQ, la n° 46 `acces_client_hors_de_l_equipe`, en production depuis
  le 14/12/2026, 315, par l'outil, ACCEQ-migration (A)) : 23514 pour tout auteur, la restauration exceptée ; `ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU`
  levé ; `create-client-access` déployée le 14/12/2026 (v24, ACCES2-deploiement (A)) ; ACCEQ-Q1 (A), l'entrée dans l'équipe retire les accès
  client, la n° 48 (324) → « ACCEQ EN PRODUCTION (315) ».
- **La répétition générale des migrations préparées** (refaite à 284 le 03/12/2026, puis le tableau en production par lots,
  285 à 332) : les préparées s'appliquent seules et en chaîne (la double authentification en dernier), leurs essais justes,
  `rls.sql` sans faute, chaque retour rend la signature d'avant (EXD2 garde `btree_gist`) ; au tableau, treize de la chaîne
  et e7a (refuse, REPET-Q1 ; son candidat hors du dépôt s'applique encore) ; toute garde de suppression a sa ligne au
  contrôle 141 de `validationExercice.sql` ; tableau et ordre de collage : `docs/conceptions/60-…` → « LA RÉPÉTITION DES
  MIGRATIONS PRÉPARÉES REFAITE À 284 », « CINQ MIGRATIONS EN PRODUCTION (285 À 289) ».
- **En production le 03/12/2026 (278 à 282, par l'outil, sur l'accord du cabinet)** : `montants_et_taux_a_la_validation` (FACT2-Q1 et Q2 :
  l'en-tête d'une facture ou d'un avoir égal à ses lignes au centime, aucune ligne taxée en franchise ou exonéré), `signe_et_chronologie_a_la_validation`
  (FACT2-Q3 et Q4, `SIGNE_ET_CHRONOLOGIE_PREVUE` levé), `citations_dans_leur_dossier` et `citations_entre_dossiers` (CATDOS-Q1, CATDOS2-Q1),
  `lectures_directes_et_receptions_reservees` (EDGE-Q1 et Q2 : deux journaux que `extract-piece` et `receive-email` écrivent seules sous la clé du
  service, sans policy ni droit d'API, hors sauvegarde ; les deux constantes et leurs jumeaux levés, `lib/lecturesDirectesEtReceptions.ts`)
  → « CINQ MIGRATIONS EN PRODUCTION (278 À 282) », « 02/12/2026 — EDGE-Q1, EDGE-Q2 ET PATIENT-Q2 ».
- **La première année tenue d'un dossier** (NEUF3-Q3 (A)) : `dossiers.premiere_annee_tenue`, en production depuis le 03/12/2026 (284, par l'outil,
  NEUF3Q3-migration (A)), `PREMIERE_ANNEE_TENUE_PREVUE` levé : nulle, tout se réclame comme hier ; dite (carte de l'onglet Informations, posée à la création),
  l'exercice d'avant elle ne se réclame plus à la Vue d'ensemble, au tableau de bord, ni à l'accueil du client et « Mes pièces » (NEUF3Q3-Q1 (A)) ; retour : baisser
  le drapeau, puis un `drop column` que le cabinet colle → « NEUF3-Q3 (A) : LA PREMIÈRE ANNÉE TENUE D'UN DOSSIER (PRÉPARÉE, PAS APPLIQUÉE) », « NEUF3-Q3 EN PRODUCTION (284) ».
- **En production du 29/11 au 01/12/2026, drapeaux levés** : `version_tenue_par_la_base` (VERS-Q1 (A), 271 : `updated_at`
  tenue par la base sur cinq tables, `lib/versionTenueParLaBase.ts` ; la fiche d'une pièce, Banque, les informations du
  dossier et les gestes d'un champ sur `dossiers` et `vehicules` la retiennent, la version rendue gardée,
  `LIGNE_ECRITE_ET_SA_VERSION`, VERS-Q2 ; étendue aux repères de l'Estimation et au prévisionnel, RETVERS-Q1 (A), 273) → «
  RETVERS-Q1 », « RETVERS-Q1 EN PRODUCTION (273) » ; `sauvegardes_telechargees` (SAUVQ1-Q1 (A), 269,
  `lib/sauvegardesTelechargees.ts` : la carte de la sauvegarde atteste chaque téléchargement restaurable et complet, la
  confirmation d'une suppression rappelle la dernière gardée, la table hors de la sauvegarde d'un dossier) ;
  `purges_de_minimisation` (RGPD5-Q1 et Q2 (A), 270, `lib/purgesDeMinimisation.ts`, deux sections de l'onglet Informations,
  `pages/dossier/PurgesDeMinimisation.tsx`, les empreintes sous la règle de la section de l'assurance maladie ou dès qu'un
  import du facturé est lu, PURGE-Q1 (A)) ; `message_de_l_import_apres_la_purge` (RGPD5Q1-Q1 (A), 272 : le refus d'un lot
  sous un import sans registre dit la restauration et la purge ; le retrait d'un import purgé reste ouvert, RGPD5Q1Q1-Q1 (A))
  ; RGPD5-Q3 à Q5 et PIECE-Q2 au §5 de RGPD.md ; PIECE-Q1 (A), `receive-email` garde le texte lu → « VERS-Q1, SAUVQ1-Q1,
  RGPD5 ET PIECE-Q1 », « RGPD5Q1-Q1 : LE MESSAGE DE L'IMPORT DU FACTURÉ », « RGPD5, VERS-Q1 ET RGPD5Q1-Q1 EN PRODUCTION (270
  À 272) ».
- **En production le 15/11/2026, neuf migrations (218 → 227), drapeaux levés** : le 468 sur le relevé (PC4Q2-Q1), une reprise
  retient la trésorerie (A8B-Q3), le registre d'une facture reprise (A8Q5Q3-Q2), l'auteur d'une connexion de plateforme
  (B4RS-Q1), le cumul et la dispense d'un médecin (RET-Q2), la classe d'une catégorie commune (PC7Q2-Q1), SECU3-Q1 et Q2, la
  porte devant les gardes (GARDES-Q1) → « NEUF MIGRATIONS EN PRODUCTION » ; puis 228, `arrivee_et_depart_des_acces` (P1T-Q2 :
  la trace nomme l'accès ouvert ou retiré même sans case) → « P1T-Q2 EN PRODUCTION ». Sans migration, derrière les drapeaux
  des achats et des notes de frais : B8-Q1, B4RS-Q2, B4R-Q1 → « B4R-Q1, B4RS-Q2 ET B8-Q1 ».
- **En production les 17 et 18/11/2026 (238, 239), par l'outil** : `chemin_dans_son_dossier` (CFCS-Q1) et
  `cabinet_d_un_dossier_par_le_super_administrateur` (RATT-Q1 : dans la RLS, le cabinet d'un dossier ne change que par le
  super-administrateur, 42501) → « CFCS-Q1 ET RATT-Q1 EN PRODUCTION ».
- **En production le 16/11/2026 (229)** : `reglements_de_la_piece_citee` (A8Q5Q3Q2-Q2), par l'outil, `REGLEMENTS_DE_LA_PIECE_CITEE_PREVUS`
  levé → « A8Q5Q3Q2-Q2 EN PRODUCTION, ET QUINZE RÉPONSES DU CABINET ».
- **Préparées le 15/11/2026, par l'outil, derrière leurs drapeaux baissés** (la première appliquée le 16/11, la deuxième le 17/11) : la garde de ce que reçoit la pièce citée
  d'une facture reprise, différée à la fin de la transaction sur les trois sources du reçu, qui refuse ce que la citation
  refuserait, aussi quand une ligne qui défaisait ce reçu (un rejet, une part négative) cesse de le défaire — corrigée par
  la relecture adverse du jour → « LA RELECTURE ADVERSE DE CINQ MIGRATIONS PRÉPARÉES » (`reglements_de_la_piece_citee`, A8Q5Q3Q2-Q2, `REGLEMENTS_DE_LA_PIECE_CITEE_PREVUS`) ; l'exonération de
  retraite 2025 d'un médecin en cumul en zone d'intervention prioritaire, une case de 2025 seulement, avec le cumul
  (`exoneration_en_zone_prioritaire`, RET2-Q2, en production depuis le 17/11/2026 (236), `EXONERATION_EN_ZONE_PRIORITAIRE_PREVUE`
  levé ; RET2Q2-Q1 (A)) ; la
  prévision de trésorerie publiée au client « Banque » (`previsions_publiees`, C8-Q2, en production depuis le 18/11/2026
  (241, par l'outil), `PREVISIONS_PUBLIEES_PREVUES` levé ; le mois de raccord au prorata des jours, C8Q2-Q3 (B)
  → « C8Q2-Q3 : LE MOIS DE RACCORD AU PRORATA, LA PRÉVISION PUBLIÉE PRÊTE », « C8-Q2 EN PRODUCTION ») ; le 512 propre refusé depuis une année validée, en base (`compte_propre_hors_des_exercices_valides`,
  MCB6Q2-Q1, en production depuis le 27/11/2026 (256, par l'outil, REPET2-Q1 (A)), avant MCB5g) ; INV3Q2-Q1 (A) dans INV2, INV3 et INV4 ; le retour d'INAL1 récrit (INAL1R-Q1). Toute préparée qui remplace
  une fonction vérifie l'empreinte du corps qu'elle remplace (`remplacementsDesPreparees.test.ts`, REPET-Q2 : la garde
  d'INV3 le faisait déjà) → « A8Q5Q3Q2-Q2 : LA GARDE DES RÈGLEMENTS », « RET2-Q2 : L'EXONÉRATION DE 2025 », chercher
  « C8-Q2 », « REPET-Q2 » au 15/11/2026.
- **En production le 16/11/2026 au soir (231 à 234), par l'outil, drapeaux levés** : la pièce d'un mouvement ou d'une part de
  virement groupé tenue dans son dossier (`piece_d_un_paiement_dans_son_dossier`, A8Q5-Q4) ; le plancher du registre d'une
  facture reprise à l'écart d'alignement près (`plancher_a_l_ecart_d_alignement`, A8Q5Q3Q2-Q3) ; le client ne paie plus en
  espèces l'original d'une facture reprise, « Mes pièces » le disant avant le clic (`especes_du_client_hors_des_reprises`,
  A8Q5Q3Q2Q2-Q1) ; qui a ouvert un accès client, attesté sous la session du cabinet (`auteur_des_ouvertures_d_acces`,
  P1TQ2-Q1 ; `create-client-access` v22, `OUVERTURES_ATTESTEES_EN_BASE` levée). L'onglet Accès nomme aussi, sans migration,
  le compte qui a coché, décoché ou retiré (P1TQ2Q1-Q1 (A)) : l'adresse lue de `cabinet_admins` sous la session de qui
  regarde, sinon « Le cabinet » → « QUATRE MIGRATIONS EN PRODUCTION (231 À 234) », « A8Q5-Q4, A8Q5Q3Q2-Q3 ET A8Q5Q3Q2Q2-Q1 :
  TROIS MIGRATIONS PRÉPARÉES », « P1TQ2-Q1 : QUI A OUVERT UN ACCÈS CLIENT, ATTESTÉ PAR LE CABINET ». `outils/membre-d-essai/`
  : le membre d'équipe d'essai que trois essais de production supposent (ESSAIS-Q1), `creer.sql` à coller par le cabinet,
  `verifier.sql`, `retirer.sql` ; sans mot de passe, banni, affecté à `test` seul → « ESSAIS-Q1 : LE MEMBRE D'ÉQUIPE D'ESSAI
  ».
- **L'alerte de hausse et de baisse du chiffre d'affaires** (ligne 29.6, MVP ; CA-Q1 à Q5 tranchées le 16/11/2026) : en
  production depuis le 16/11/2026 (230 ; `hausse_du_chiffre_d_affaires`, par l'outil ; `HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE`
  levé, les noms gardant « hausse ») — le chiffre de l'estimation (`chiffreDAffairesDeLaPeriode`), le trimestre clos, le
  cumul et les douze mois qui finissent avec le trimestre contre la même période un an plus tôt, l'une ou l'autre comparaison
  au seuil de hausse ou au seuil de baisse du dossier, réglés chacun à part (`regler_seuil_du_chiffre_d_affaires`), en
  entiers ; des mots neutres, jamais un conseil ; muette sur une lecture partielle, un mois absent du relevé, un crédit à
  traiter ; aucune branche client ; la carte des seuils (Informations), un avis de la Vue d'ensemble hors des anomalies et
  de la validation, une ligne du tableau de bord (au plus dix dossiers calculés) ; CA3-Q1 (A), rien ne change ; CA2-Q1 (B), l'auteur
  et la date de chaque seuil, en production depuis le 17/11/2026 (235, `auteur_de_chaque_seuil`, `AUTEUR_DE_CHAQUE_SEUIL_PREVU`
  levé), et l'auteur d'une marque « vue avec le client » par la même règle (CA2Q1-Q1 (A)) → « CA2-Q1 :
  L'AUTEUR DE CHAQUE SEUIL », « CA2-Q1 ET RET2-Q2 EN PRODUCTION », « L'ALERTE
  DE HAUSSE DU CHIFFRE D'AFFAIRES (MVP) », « L'ALERTE DU CHIFFRE D'AFFAIRES REPRISE », « L'ALERTE DU CHIFFRE D'AFFAIRES EN
  PRODUCTION ».
  Un mois n'y est reçu que couvert jusqu'à sa fin par un relevé contrôlé cohérent, sur chaque compte qui l'attend (la règle de
  « Mon année », `moisRecusDuReleve`, COTISR-Q2 (A), 02/12/2026) ; le mois de l'ouverture saisie d'un compte n'est attendu que de `ouvert_le`, celui de sa clôture que jusqu'à `clos_le`, un mouvement hors de ces bornes les élargissant (`joursAttendusDuMois`), « Mon année » comptant le mois d'ouverture en partie (« depuis le … ») → « 25/12/2026 — LE MOIS D'OUVERTURE OU DE CLÔTURE D'UN COMPTE, REÇU SUR SES SEULS JOURS » → « COTISR-Q2 ET COTISR-Q1 ».
- **Le bouton d'import d'un relevé dit ce qui part** (« Importer N lignes » d'après le même décompte que la phrase, « Aucune ligne à importer » grisé sinon ; `BanqueTab.test.tsx`).
- **Le seuil du micro-BNC** (BNC-138, 04/12/2026) : un avis de la Vue d'ensemble, hors des anomalies, sans branche client (`lib/regimeSpecialBnc.ts`, une table des seuils par
  millésime) : N-1, sinon N-2, sous le seuil, « relèverait du micro-BNC », les deux au-dessus, de la déclaration contrôlée ; muet en partie, sur une année non couverte, en engagement → « FE-007 ET BNC-138 ».
- **Une amende probable classée en charge** (BNC-048, 04/12/2026) : une attention de la Vue d'ensemble (`amendes-en-charge`, `lib/amendesEnCharge.ts`) :
  « ANTAI », « amende », « contravention » au relevé ou sur la pièce, sous une catégorie de classe 6 ; le forfait post-stationnement compté avec elles (MANQUE3-Q1 (B)) ; une assurance-vie probable signalée à part, `assurances-vie-a-confirmer` (ASSVIE-Q1 (B)) → « BNC-048 ».
- **Un achat rangé en petit outillage au-delà de 500 € HT** (BNC-064, 04/12/2026) : une attention (`petit-outillage-au-dela-du-seuil`, `lib/petitOutillageAuDelaDuSeuil.ts`) ; la comparaison n° 4 des immobilisations → « LA COMPARAISON N° 4 ».
- **Le registre relu** (comparaison n° 4, 04/12/2026) : une mise en service avant l'acquisition et un bien inscrit pour 500 € ou moins, deux attentions (`lib/miseEnServiceAvantLAcquisition.ts`, `lib/bienInscritSousLeSeuil.ts`) → « LE REGISTRE RELU ».
- **En production le 18/12/2026 (327, par l'outil)** : la n° 56 `convention_du_solde_aux_seuls_voisins` (REL-BQ1-Q9 (A) et sa fiche migration : la convention d'un relevé sans convention gardée lue à ses seuls voisins, jamais au vote du compte ; `CONVENTION_AUX_SEULS_VOISINS_PREVUE` levé) → « LA 56 EN PRODUCTION (327) ». **En production depuis le 24/12/2026 (333, collée)** : la n° 57 `verrou_de_la_piece_reglee` (VERROU57-migration (A) : la course du type d'une pièce réglée, 325, fermée côté relevé par un verrou partagé de la pièce) → « 24/12/2026 — LA 57 EN PRODUCTION (333) ». **En production le 19/12/2026 (328, par l'outil)** : la n° 58 `policies_anciennes_aux_seuls_connectes` (POLPUB-Q1 (A) : les cinquante-trois policies d'avant la règle `to authenticated`, prédicats inchangés ; le socle régénéré ; son retour, un élargissement, avant ceux de trois migrations du stockage). **En production le 19/12/2026 (329, par l'outil)** : la n° 59 `cotisations_a_la_validation` (VALID-COTIS-Q1, VALIDCOTIS-migration (A) : une échéance rapprochée sans son écriture au centime retient la validation, en base ; `COTISATIONS_A_LA_VALIDATION_PREVUES` levé) → « LA 59 EN PRODUCTION (329) ». **En production depuis le 20/12/2026 (330, 331, 332, collées)** : la n° 61 `mouvement_ecrit_garde_sa_date` (MOUV-DATE-Q1 : un mouvement rapproché, classé ou cité ne change plus de date ni de montant), la n° 60 `bareme_du_dernier_millesime_publie` (KM2027-Q1 : les kilomètres d'une année sans barème au dernier millésime, dit, `notes_de_frais.millesime_du_bareme`, `BAREME_DU_DERNIER_MILLESIME_PREVU` levé : le formulaire et le détail de la note disent le millésime) et la n° 62 `mouvement_lie_ne_se_supprime_pas` (MOUV-SUPPR-Q1 : un mouvement lié ne se supprime qu'avec son dossier, le jugement de la 61 recopié, `mouvementLieNeSeSupprimePas.test.ts`) → « 20/12/2026 — TROIS MIGRATIONS EN PRODUCTION (330 À 332) ET DEUX FONCTIONS REDÉPLOYÉES ». **En production depuis le 24/12/2026 (334, collée)** : la n° 64 `date_de_depot_tenue_par_la_base` (P4-DATE (A), DATEDEPOT-migration (A) : `created_at` de `pieces`, `documents_divers` et `piece_commentaires` posé par la base, la restauration exceptée) → « 24/12/2026 — LA 64 EN PRODUCTION (334) ET RECEIVE-EMAIL V39 ». **En production depuis le 25/12/2026 (335, collée)** : la n° 63 `piece_citee_par_une_ecriture_libre_figee` (P3-INTEG (A), PIECECITEE-migration (A) : la pièce qu'une écriture libre figée cite garde son fichier et son identité, 23514 pour tout auteur ; rangée sous `20261220140000`, avant la 64 dans l'ordre des versions, ce qui ne change rien) ; son essai de réplique seul → « 25/12/2026 — TROIS MIGRATIONS EN PRODUCTION (335 À 337) », « 20/12/2026 — LES PRÉPARÉES 63 ET 64 ET LES DERNIERS COMMITS DE LA BRANCHE », « HUITIÈME VAGUE », « NEUVIÈME VAGUE », « DIXIÈME VAGUE », « ONZIÈME VAGUE ». Un retour qui remplace une fonction vérifie l'empreinte du corps que sa migration a posé (`retoursQuiRemplacentUneFonction.test.ts`). Le contre-calcul indépendant de la 2035 : `outils/fec/contreCalcul2035.mjs` (`contreCalcul2035.test.ts`, CC2035-Q1 ouverte ; il reçoit `piecesHorsDeLa2035`). Les montants d'un refus de la base passent au format de l'écran par `messageErreur` et `lib/montantsDesRefus.ts`. Les années d'un dossier se relisent au changement d'onglet et après un geste (`useRelectureDesAnnees`) → « DEUX VAGUES D'AGENTS ». Clôture dit les mouvements non classés d'un exercice, sous « Toutes » aussi quand il n'a aucune 2035 (`lib/mouvementsNonClassesDeLExercice.ts`, CLOT-VIDE-Q1 (A)) ; le début d'activité et l'ACRE, dans Cotisations comme dans la Vue d'ensemble, restent sous la tenue (COT-DEBUT-Q1 (A), COT-DEBUT-Q2 ouverte) → « CINQUIÈME VAGUE ».
- **Le 19/12/2026** : une photo HEIC sous un nom d'image se refuse sur ses octets, au dépôt (remède « Prendre une photo ») et à la réception (`format`, `receive-email` à redéployer) ; le PASS 2027 (48 900 €) saisi, l'estimation Urssaf de 2027 muette sans ses taux, le barème kilométrique repris dit (`BAREMES_A_CONFIRMER`) ; l'écart de la banque au relevé du 31/12 bloquant derrière `BANQUE_AU_RELEVE_BLOQUANTE_PREVUE` (VALID-BANQUE-Q1) ; le contre-calcul écarte une charge face à un tiers seul, non payée ; la veille et le jour J : `docs/jour-j-premier-dossier-reel.md` → « NEUVIÈME VAGUE ».
- **Levés le 20/12/2026, sans migration** : l'OFX contrôlé par l'enchaînement, sinon par le solde saisi (OFX-COUV-Q1 (A), OFXJOUR-Q1 (B), `CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU`, `lib/controleDeLOfxParLEnchainement.ts`) — les opérations du jour de jonction, que le relevé précédent clos le soir compte déjà, ne s'importent pas, dit dans l'aperçu (OFXV-Q1 (A)) ; un solde saisi qui ne boucle pas retient l'import, « Je n'ai pas ce solde » restant offert (OFXV-Q3 (B)) ;
  le retrait d'un mouvement entré deux fois, dans la carte « Un relevé ne tient plus » (REL-BQ1-Q10 (A), `REMEDE_DU_RELEVE_PREVU`, `lib/remedeDuReleve.ts`), offert seulement si le retrait rapproche l'écart de zéro, ou si les mouvements désignés ensemble l'annulent exactement (REMEDE-Q2 (A)), l'écran jugeant « lié » au moins comme la préparée 62 (ventilations et règlements groupés relus) → « TROISIÈME VAGUE », « OFX-COUV-Q1 ET REL-BQ1-Q10 LEVÉS » ; une proposition du client déjà écartée ne le retient plus (REMEDE-PROP-Q1 (A), `REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU` levé le 28/12/2026), la confirmation disant que ses traces quittent le journal de l'espace client (REMEDEPROP-Q2 (A)) → « REMEDE-PROP-Q1 ET COMPTEPROPRE-Q1 », « 28/12/2026 — LE LOT DES RÉPONSES DU 27 ET DU 28 ».
- **La couverture d'un mois relue à la lecture** (REL-BQ1 (A), `lib/couvertureRelue.ts`) : en production depuis le 18/12/2026 (326, la n° 55 `convention_du_solde_et_couverture_relue`, par l'outil, REL-BQ1-migration (A), son retour collé), `COUVERTURE_RELUE_PREVUE` levé : la somme des mouvements confrontée au contrôle, la convention du solde (`controles_releves_bancaires.convention_du_solde`) gardée avec le contrôle, sinon lue au chaînage, jamais à la somme ; à l'import, le fichier la prouve, sinon l'enchaînement avec le relevé précédent, écrite alors dans la colonne, sinon la question (REL-BQ1-Q3, Q6 (A)) ; rien de rétroactif sur les contrôles d'avant (Q7 (A)) ; `couverture_du_releve` retire les mois d'un relevé qui ne tient plus ; la carte « Un relevé ne tient plus depuis son import » et l'attention `releves-qui-ne-tiennent-plus`, jamais un préalable (`lib/relevesQuiNeTiennentPlus.ts`, REL-BQ1-Q4 (A)) → « REL-BQ1 : LA COUVERTURE D'UN MOIS RELUE », « LA PRÉPARÉE 55 : LA CONVENTION DU SOLDE », « REL-BQ1-Q6 (A) ET LA 55 EN PRODUCTION (326) ».
- **Un mouvement rapproché dont l'écriture de banque manque** (BANQUE-SANSCONTRE-Q1 (A), 17/12/2026) : une attention (`rapproches-sans-contrepartie`, `lib/rapprochesSansContrepartie.ts`), un seul signal par pièce (les « à régénérer » écartées, SANSCONTRE2-Q1 (A)), muette sur une lecture partielle → « BANQUE-SANSCONTRE-Q1 (A) ».
- **Le pack sans nom de patient** (PATIENT-PACK-Q1 (A), `PACK_SANS_NOM_DE_PATIENT_PREVU` levé le 25/12/2026) : le tiers que le FEC tait (une vente, une « autre » en santé) devient « Recette » ou « Pièce » dans le nom de l'archive et les feuilles, le nom déposé remplacé hors de l'archive par le nom bâti (`lib/tiersDuPack.ts`) ; « Proposer une catégorie » hors des pièces « autre » en santé (PATIENT-CAT-Q1 (A), `REFUS_DES_PIECES_AUTRES_EN_SANTE` levée le 25/12/2026 dans `proposer-categorie` et `lib/propositionDeCategorieOfferte.ts`) : 422 avant toute dépense, le bouton absent, `proposer-categorie` déployée le 26/12/2026 (v9, au commit `ed9785ee`) ; le débit vers un patient, la règle de RGPD.md (PATIENT-DEBIT-Q1 (A)) → « PATIENT-PACK-Q1 (A) ET PATIENT-CAT-Q1 (A) », « 25/12/2026 — LES RÉPONSES DU CABINET SUR LES DONNÉES DE PATIENTS ».
- **Le document qui porte un numéro de sécurité sociale** (PATIENT-DOC-Q1 (A), 24/12/2026) : préparé, drapeaux baissés — `lib/numeroDeSecuriteSociale.ts` (le NIR de la DSN et sa clé, copié dans extract-piece) ; levé, un 422 `numero_de_securite_sociale` après Textract et avant le modèle, rien gardé ; receive-email l'écarte sous la raison de la n° 71 `pieces_jointes_ecartees_numero_de_securite_sociale` (à coller) ; ordre : la 71, receive-email, puis le drapeau et extract-piece ensemble → « 24/12/2026 — PATIENT-DOC-Q1 (A) ». Les documents déjà déposés se cherchent d'un clic dans la Vue d'ensemble, derrière le même drapeau (`lib/numerosDeSecuriteSocialeDeposes.ts`, la lecture commune `chercherParLeTexte`, l'attention `numeros-de-securite-sociale-deposes`, la date de dépôt seule) ; le numéro du praticien sur ses propres avis tout refusé : il le masque, le cabinet saisit l'échéancier à la main, dit derrière le même drapeau (PATIENT-DOC-Q2 (D)) → « 24/12/2026 — PATIENT-DOC-Q1 (A), SUITE ».
- **Préparée le 24/12/2026, pas appliquée** : la n° 72 `empreinte_unique_au_dossier` (COURSES-BASE-Q1 (A), EMPREINTE-migration) — un même fichier ne fait qu'une pièce, ou qu'un document, par dossier : deux contraintes uniques totales (dossier_id, storage_hash), `nulls distinct`, par l'outil ; `EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE` baissé (`lib/empreinteUniqueAuDossier.ts`, jumelle dans `plateforme-agreee`) ; `receive-email` reprise : un 23505 au NOM de l'une des deux contraintes, jamais au code seul, y est le doublon connu (le fichier retiré, rien de consigné, la réservation achevée ; bloc copié, `empreinteUniqueAuDossierCopie.test.ts`, sa jumelle baissée) ; le jour du oui, les trois constantes dans un commit, `receive-email` puis `plateforme-agreee` déployées AVANT la 72 → « 24/12/2026 — COURSES-BASE-Q1 : L'EMPREINTE UNIQUE AU DOSSIER », « `RECEIVE-EMAIL` REPRISE DEVANT LA PRÉPARÉE 72 ».
- **Levés le 25/12/2026** : SIM-COUV-Q1 (A), `PROJECTION_ATTEND_LE_RELEVE_PREVUE` — « Ma simulation » et la projection de l'Estimation se taisent, en trésorerie, tant qu'un mois écoulé n'est pas couvert (`lib/projectionAttendLeReleve.ts`, la règle de « Mon année »), à partir du premier relevé contrôlé du dossier seulement — sans aucun, elles se calculent et le disent ; OFXJOUR-Q1 (B), `JOUR_LAISSE_OUVERT_DIT_PREVU` — l'aperçu de l'onglet Banque dit le jour qu'un OFX laisse ouvert puis les jours qu'aucun relevé contrôlé ne couvre (`lib/jourLaisseOuvertDeLOfx.ts`) → « SIM-COUV-Q1 (A) ET OFXJOUR-Q1 (B) ». Un second compte sans relevé contrôlé les tait toute l'année (établi le 25/12/2026) : chaque compte attendu depuis SON premier relevé contrôlé, ceux qui n'en ont aucun nommés (SIM-COUV-Q2 (A), `PROJECTION_ATTEND_PAR_COMPTE_PREVUE` levé le 28/12/2026) ; elles comptent et annualisent jusqu'au dernier jour couvert par un relevé contrôlé, dit sous le chiffre, jamais au-delà du jour même (SIM-MOIS-Q1 (A), `projectionAnnuelle`, la date en dernier paramètre obligatoire) → « SIM-COUV-Q2 », « 28/12/2026 — LE LOT DES RÉPONSES DU 27 ET DU 28 ».
- **Préparée le 24/12/2026, pas appliquée** : la n° 70 `verrou_de_l_ouverture_eclatee` (VERROUOUV-migration) — deux clics concurrents écrivaient l'éclatement de l'ouverture deux fois ; un verrou exclusif par dossier, à coller ; essai à deux sessions, réplique seule → « 24/12/2026 — LE VERROU DE L'OUVERTURE ÉCLATÉE ».
- **En production depuis le 29/12/2026 (348, collée)** : la n° 128 `retrait_d_un_import_de_releve` (IMPORT-COMPTE-Q1 (A)) — `retirer_import_de_releve`, au cabinet seul, retire d'un geste le contrôle d'un relevé et les mouvements de son compte qui portent son nom de fichier, refusée (23514, aux mots que l'écran redit) sur un relevé changé depuis sa lecture, de la connexion bancaire ou d'un exercice validé, un mouvement lié (le jugement de la 62), une précision ou une pièce proposée qui attend (une proposition écartée part avec lui), un autre relevé qui ne tiendrait plus ; la trace `retraits_d_imports_de_releve` ; `RETRAIT_D_UN_IMPORT_PREVU` levé le 29/12/2026 sur la réponse du cabinet (`lib/retraitDUnImport.ts`, la carte « Retirer cet import » de l'onglet Banque, la sauvegarde), le refus d'un nom pris sous un autre compte disant le retrait (baissé, « renommez le fichier » ; « aucun mouvement ne reste », sur des mouvements lus en entier seulement) → « 25/12/2026 — IMPORT-COMPTE-Q1 (A) : LE RETRAIT D'UN IMPORT DE RELEVÉ », « 29/12/2026 — NEUF MIGRATIONS EN PRODUCTION (343 À 351) ET LA CATÉGORIE DES INDEMNITÉS JOURNALIÈRES ».
- **Le solde d'ouverture d'un compte bancaire ajouté** (BANQUE-NEUF-Q1 (A), conception 72, 22/12/2026) : au jour de `ouvert_le`, le solde initial du relevé contrôlé
  qui commence ce jour, au 512 de ce jour, face à l'exploitant ; `lib/soldeDOuvertureDUnCompteAjoute.ts`, la n° 69 (`compte_bancaire_ajoute_id`, la septième
  source du brouillon, qui verrouille la ligne du compte), en production depuis le 29/12/2026 (349, collée, sous `20261224200000`), `SOLDE_D_OUVERTURE_PREVU` levé le même jour sur la réponse du cabinet, avec lequel le lot 3 écrit (`lib/soldeDOuvertureLecture.ts`, le geste de la carte « Comptes bancaires », le préalable `soldes-d-ouverture-a-reprendre`, la sorte `solde-d-ouverture` du FEC, `lib/soldeDOuvertureDesExports.ts`) et la copie de l'assistant derrière sa jumelle, levée, l'assistant à redéployer ; la piste cite la période et le solde initial du relevé lus en base, l'empreinte de son fichier dite non gardée (BANQUENEUF3-Q1 (A), BANQUENEUF4-Q1 ouverte) ; restent BANQUENEUF-Q1 à Q5 → « 24/12/2026 — BANQUE-NEUF, LOT 3 », « 24/12/2026 — BANQUE-NEUF : LA COPIE DE L'ASSISTANT ».
- **Le montant inhabituel d'un mouvement du relevé** (OEC9Q2-Q1 (A), 08/12/2026) : une attention (`montants-inhabituels`, `lib/montantsInhabituels.ts`) au-delà de dix fois la médiane des mouvements du même sens de l'exercice, dès trente de ce sens, en centimes entiers ; muette sur un relevé lu en partie et un exercice validé ; OEC9Q2Q1-Q1 au cabinet → « SORTIE2Q1-Q2, OEC9Q2-Q1 ET COTIS6Q1-Q1 ».
- **Une durée d'amortissement écartée de sa nature** (IMMO5-Q1 (A), 07/12/2026) : une attention (`durees-ecartees-de-leur-nature`, `lib/dureeEcarteeDeSaNature.ts`) au-delà de 20 % d'écart avec la durée de la nature, dans les deux sens, en centièmes entiers ; la nature est la seule référence, pas un barème (BOI-BIC-AMT-10-40-10, § 20, § 30, § 40) → « IMMO5-Q1 ».
- **La CFP restée en BK** (SOC-043, PAMC-023, 04/12/2026) : une attention (`formation-professionnelle-non-saisie`, `lib/formationProfessionnelleNonSaisie.ts`) quand l'échéance de novembre de l'Urssaf est là sans part « autres impôts » ; la comparaison n° 6 des cotisations → « LA COMPARAISON N° 6 ».
- **Ce que l'estimation des cotisations ne fait pas, dit** (CAIS-011, PAMC-010, 04/12/2026) : la CARMF ne régularise ni le complémentaire ni l'ASV, appelés sur N−2 (`PHRASE_DE_LA_CARMF`) ; l'aide de l'OPTAM d'un médecin de secteur 2, non estimée (`lib/aideOptamNonEstimee.ts`) ; les options du prélèvement de la CFE au calendrier du cabinet seul (CFE-056, `echeancesDesOptionsDeLaCfe`) → « CAIS-011, PAMC-010 ET CFE-056 ».
- **Le délai de clôture d'un exercice** (PCG-104, 04/12/2026) : une attention (`exercices-a-clore`, `lib/delaiDeCloture.ts`) pour un exercice écrit et non validé, dès le 1er octobre de l'exercice suivant ou le délai passé (PCG, art. 1031-4) ; la comparaison n° 7 de la tenue et du FEC → « LA COMPARAISON N° 7 ».
- **Le contrat écrit avant la mission** (OEC-037, OEC-031, 04/12/2026) : la lettre signée après sa date d'effet et les dossiers sans lettre en vigueur, dits sur l'écran des lettres de mission, jamais refusés (`lib/contratAvantLaMission.ts`, ordonnance n° 45-2138, art. 24) ; la facture que le cabinet valide au nom du client dit, sans refuser, qu'aucune lettre en vigueur à sa date ne porte le mandat de facturation (`lib/mandatDeFacturation.ts`, OEC-033, FAC-091) ; la comparaison n° 9 de l'Ordre et de la mission → « LA COMPARAISON N° 9 », « OEC-033 ET FAC-091 ».
- **Une facture d'achat reçue hors de la plateforme** (FE-007, 04/12/2026) : cherchée d'un clic dans la Vue d'ensemble (`lib/facturesRecuesHorsPlateforme.ts`), une attention sur le seul signal
  lu d'un fournisseur établi en France (TVA FR à sa clé, SIREN ou SIRET nommé), jamais celui du dossier ; une PME peut encore envoyer un PDF jusqu'au 01/09/2027, dit → « FE-007 ET BNC-138 ».
- **La caisse d'un redevable et la note d'un particulier** (ERP-001, FAC-096, 04/12/2026) : une attention `caisse-d-un-dossier-redevable` (`lib/caisseDUnRedevable.ts`, le logiciel de caisse certifié ou attesté dit) ; dans le formulaire d'une facture, des services à un particulier de 25 € TTC ou plus disent la note due (`lib/noteAuParticulier.ts`, un avis) → « ERP-001 ET FAC-096 ».
- **La déclaration principale n° 2035-SD** (17/11/2026, cerfa 11176*28 ; `2035-sd-2026.pdf` n'est que la liasse des annexes) :
  l'identité, la ligne 1 (CP ou CR) et le tableau I tiré du registre, sa colonne 7 redisant CH ; le reste vide ou « à saisir »
  (`lib/gabarit2035SD.ts`, `FORMULAIRE_2035_SD_OFFERT` levé ; 2035SD-Q1 à Q3 tranchées (A), E1 à E4 ; « Nom et Prénom » la dénomination imprimée, sinon le nom du dossier, 2035SD-Q4 (A)) → « LA DÉCLARATION PRINCIPALE N° 2035-SD » ; le cadre de l'expert-comptable, l'ECF (page 2) et le prélèvement à la source (page 1) vides et dits en rouge (04/12/2026, 2035P1-Q1, Q2) → « LES PAGES 1 ET 2 DE LA 2035-SD DITES ».
  Le 04/12/2026 (notice 2035-NOT-SD 2026, cadre 1) : le code du praticien médical, C3 pour le secteur 2, « à saisir » pour le secteur 1 (C1 ou C2,
  NOT061-Q1) ; l'année d'un début, AJ « à saisir » et la période de la 2035-SD du début au 31 décembre, sous une mention → « NOT-061, NOT-060, NOT-014 ET NOT-002 ».
  Le 17/11/2026 : la date de début d'activité de Cotisations ; la ligne (B), le total B du cadre 7 que la carte Véhicules
  dit (CADRE7-Q2) ; la ligne 23 cochée et portant le total A (CADRE7-Q4) → « LE CADRE 7 ET LA 2035-SD : LES RÉPONSES DU CABINET ».
- **L'état préparatoire de la DAS2** (04/12/2026, sans migration, `lib/etatDas2.ts`, `ETAT_DAS2_OFFERT` levé ; les amendes de l'art. 1736, I-1 et 1738, 2 chiffrées par `lib/sanctionsDeLaDas2.ts` seul, dites sous condition, jamais devinées : première infraction, obligation électronique, régularisation sur attestation → « GRP-054, GRP-055 ET GRP-056 : LES AMENDES DE LA DAS2 DITES ET CHIFFRÉES », « RELECTURE DE TROIS CALCULS DU JOUR ») : section de Clôture et attention `das2-a-deposer` ; AC et honoraires payés dans l'année, TTC, par
  `cleFournisseur`, le seuil et la date limite dans une table par millésime sourcée ; identité « à saisir » ; les pièces à valider dites à part, jamais comptées (DAS2-Q5 (B)) ; les redevances de collaboration hors de l'état, aucune source publique ne les y mettant (DAS2-Q2 (B), sa condition non remplie, DAS2Q2-Q1) → « L'ÉTAT PRÉPARATOIRE DE LA DAS2 », « DAS2-Q2 ET DAS2-Q5 ».
- **L'import NOEMIE et les paiements de l'assurance maladie** (demande et décision du cabinet du 16/11/2026 : les chiffres
  seuls, aucune donnée de patient ; au MVP, en entier, NOE-Q5) : conçus
  (`docs/conceptions/53-import-noemie-et-remboursements.md`, les réponses au §10) — le fichier lu dans le navigateur de celui
  qui importe (le praticien sous « Banque », ou le cabinet, NOE-Q1), des agrégats par journée comptable, organisme et part,
  aucune colonne de texte en base, ni numéro de facture ou de lot ; le paiement justifie et contrôle le crédit du relevé, il
  ne compte dans aucun moteur ; rien d'associé sans clic. NOE1-NOE2 en module (`lib/paiementsAssuranceMaladie.ts`, sans
  sortie : `paiementsAssuranceMaladieSansSortie.test.ts`) : l'export CSV par un réglage des colonnes ; le fichier brut
  576/580 ARRÊTÉ (le cahier public n'en cède aucun droit, NOE2-Q1). **NOE3, NOE5 et BOR3 en production depuis le 20/11/2026
  (246 à 248, collées), `PAIEMENTS_ASSURANCE_MALADIE_PREVUS` et `ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES` levés (les écrans
  NOE4 et NOE5b ouverts), le facturé au plan de sauvegarde seul (`FACTURES_ASSURANCE_MALADIE_EN_BASE` et
  `FACTURES_ASSURANCE_MALADIE_PREVUES` levés, l'écran BOR4 ouvert) ; l'écran des modules dit avant le clic le refus de fermer
  « Paiements de l'assurance maladie » qu'un paiement associé retient ; restent BOR7, NOE7 (attend la forme de l'export et de
  l'état, NOE7-Q1), de NOE8 les essais et `rls.sql` rejoués en production, le gabarit du PDF des paiements (attend une page,
  BOR6-Q2), un premier import réel** → « NOE3, NOE5 ET BOR3 EN PRODUCTION ». Le rangement de l'état des paiements
  (`lib/etatDesPaiementsAssuranceMaladie.ts`, pur, sans appelant) : un état par journée et par organisme, rangé ou écarté
  ENTIER (total imprimé confronté ; aide en `forfait`, indu en régularisation ; versement sans facture d'une complémentaire
  écarté), sa sortie admise par `refusDeLImport` → « LE RANGEMENT DE L'ÉTAT DES PAIEMENTS ». En production : la période d'un
  import sur ses seuls paiements insérés, les rejets ceux du fichier (262, NOE4R-Q1 (A)) ; le remplacement d'une journée non
  associée et sa trace `remplacements_assurance_maladie` (266, NOE4R-Q2 (B)) ; l'identique d'une année validée passé (275,
  NOEAM-Q1 (A)) → « NOE4R-Q1 ET NOE4R-Q2 », « NOE4R-Q2 EN PRODUCTION (266) », « NOEAM-Q1 », « LM7RR-Q1 ET NOEAM-Q1 EN
  PRODUCTION (274, 275) ». NOE4, l'écran (`components/PaiementsAssuranceMaladie.tsx`, section de l'onglet Banque et de « Ma
  banque » : en-têtes et genres seuls, réglage vide, agrégats avant le clic ; offerte, avec l'association de NOE5b, sur un
  code NAF de la division 86 ou de la liste fermée (47.73Z, 47.74Z, 47.78A, 49.32Z ; NOE4Q1-Q1 (B)) et, gestes compris, dès
  qu'un import du dossier est lu, quel que soit le code (NOE4Q1-Q2 (A)) ; l'onglet Informations dit pourquoi au cabinet,
  `lib/sectionAssuranceMaladie.ts`, NOE4-Q1 (C)) ; l'association au relevé, NOE5 puis NOE5b (la fiche d'un crédit, la section
  NOEMIE et son lot, un crédit associé hors des candidats d'une vente, `lib/associationsAssuranceMaladieVue.ts` ; la fiche
  d'un crédit associé propose la catégorie la plus fréquente des autres crédits associés, au clic, écrite par « Affecter »
  seul, `lib/categorieHabituelleAssuranceMaladie.ts`, NOE5B-Q1 (B)) → « NOE5 : L'ASSOCIATION DES PAIEMENTS DE L'ASSURANCE
  MALADIE AUX CRÉDITS DU RELEVÉ », « NOE5B : L'ÉCRAN DE L'ASSOCIATION », « L'IMPORT DES RETOURS NOEMIE ET LE RAPPROCHEMENT
  DES PAIEMENTS DE L'ASSURANCE MALADIE : LA CONCEPTION », « NOE1 ET NOE3 : LA LECTURE DES PAIEMENTS DE L'ASSURANCE MALADIE ET
  LEUR TABLE », « NOE4 : L'ÉCRAN D'IMPORT DES PAIEMENTS DE L'ASSURANCE MALADIE ». Le facturé (BOR,
  `docs/conceptions/59-facture-a-l-assurance-maladie-bordereaux.md`) : Télévitale ne documente que des PDF et nomme «
  bordereau » deux états (le facturé par lot, le payé par journée comptable) ; le reste dû se lit, par organisme et par part,
  jamais par lot → « BOR : CE QUI EST FACTURÉ À L'ASSURANCE MALADIE ». BOR1 (`lib/bordereauDeTeletransmission.ts`, pur :
  l'en-tête du lot et ses quatre totaux, chaque ligne comptée et additionnée, jamais rendue ; tout doute refusé) → « BOR0 ET
  BOR1 » ; le destinataire du règlement accepté, jamais rendu ; les régimes de l'ANS (`lib/regimesAssuranceMaladie.ts`, sinon
  « à choisir ») ; l'outil local `outils/bordereau/lire.mjs` ; le numéro du lot dans un registre à part → « BOR : LES
  RÉPONSES DU CABINET, LES RÉGIMES, L'OUTIL LOCAL » ; BOR2 (`lib/factureAssuranceMaladie.ts`, pur et sans sortie : les
  bordereaux lus en agrégats, jamais le numéro du lot, aucune empreinte ici) → « BOR2 : LE FACTURÉ EN AGRÉGATS » ; BOR3
  (`factures_assurance_maladie`, quatre tables sans texte, le numéro d'un lot jamais gardé — son empreinte HMAC sous une clé
  du dossier qu'aucun rôle de l'API ne lit, hors de la sauvegarde) → « BOR3 : LE FACTURÉ À L'ASSURANCE MALADIE, EN BASE » ;
  BOR4, l'écran (`components/FactureAssuranceMaladie.tsx`, même règle et même module ; un lot de l'envoi au même jour,
  organisme, part et montant qu'un lot des totaux lus en entier se dit « probablement déjà importé », une attention, la base
  tranchant, `lib/lotsProbablementDejaImportes.ts`, SANTE-Q1 (A)) → « BOR4 : L'ÉCRAN D'IMPORT DU FACTURÉ », « SANTE-Q1 » ;
  BOR5, le dû contre le payé, estimé, par organisme (`lib/duContrePaye.ts`, pur ; sous `DU_CONTRE_PAYE_PREVU` baissé jusqu'à
  un premier import réel, DUR-Q1 (A) ; pour le client « Banque », dans « Ma banque », DU-Q3 ; le payé des sept premiers jours
  du compte ne s'impute à aucun lot et se dit à part, DUCP-Q1 (A)) → « BOR5 : CE QUE L'ASSURANCE MALADIE DOIT », « DUCP-Q1 »
  ; NOE6 (`lib/controlesAssuranceMaladie.ts`, pur, sans migration, `CONTROLES_ASSURANCE_MALADIE_PREVUS` levé le 24/11/2026) :
  cinq attentions de la Vue d'ensemble et de la Révision, jamais préalables, sous la règle de la section et le module ; le
  contrôle de l'exercice à la date du CRÉDIT ; le SNIR jamais comparé (NOE-E1) ; la piste d'audit cite le paiement associé
  (lue en partie, l'export se refuse), le FEC inchangé → « NOE6 : LES CONTRÔLES DES PAIEMENTS DE L'ASSURANCE MALADIE », «
  NOE6 RELU ET SON DRAPEAU LEVÉ » ; BOR6 (`REFUS_DES_BORDEREAUX_PREVU` levé) : un PDF qui a la forme d'un bordereau
  (`porteLaFormeDUnBordereau`) se refuse dans les quatre préparateurs d'un fichier choisi (`sansBordereau`,
  `refusDesBordereauxAuDepot.test.ts`), à `receive-email` avant tout dépôt (`lib/texteDUnPdf.ts`, copié ; raison `bordereau`
  en production, 249 ; `BORDEREAUX_ECARTES_A_LA_RECEPTION` levée ; reste un premier bordereau réel reçu par e-mail) et, photo
  ou PDF numérisé, à `extract-piece` sur sa lecture (422 `bordereau`), le dépôt du navigateur et `receive-email` lisant AVANT
  le stockage (`lib/lectureAuDepot.ts`) ; la fiche d'une pièce et Cotisations aussi (`lireAvantLeStockage`) ; les bordereaux
  déjà déposés cherchés d'un clic dans la Vue d'ensemble (`lib/bordereauxDeposes.ts`) ; « Mes pièces » porte la consigne en
  une ligne sous la zone de dépôt, sur les seuls dossiers de santé de la société affichée (`lib/consigneDuBordereau.ts`,
  `refusDUnBordereauAuClient`) → « BOR6 : LE REFUS D'UN BORDEREAU DE TÉLÉTRANSMISSION AU DÉPÔT », « BOR6, SECONDE PARTIE », «
  BOR6R », « BOR6, TROISIÈME PARTIE », « BOR6T-Q1 ET BOR6T-Q2 », « BOR6TQ1-Q1, FACT-Q4 ET MCBR2-Q1 ».
- **Les réponses de l'expert-comptable du 17/11/2026**, analysées sans code (`docs/conceptions/58-…`) : huit changements, lots L1
  à L4, EXP58-Q1 à Q5 → « LES RÉPONSES DE L'EXPERT-COMPTABLE : L'ANALYSE D'IMPACT ». L2, points 6 et 7 (la CFP et la CURPS en
  BS, la dotation du véhicule au barème hors de CH) : rien sans la base, le module avec sa migration (EXP58-Q6 à Q9, § 12)
  → « LE LOT L2, POINTS 6 ET 7 ». Le point 6 en production depuis le 19/11/2026 (243, collée ; `autres_impots_des_cotisations` :
  la part d'une échéance, le rôle `autres_impots` au 637800, trois fonctions), `AUTRES_IMPOTS_DES_COTISATIONS_PREVUS` levé (l'assistant
  redéployé le 20/11/2026, v62) : la CFP et la CURPS en BS, hors de BK et de BT, le résultat inchangé, DD baissant d'autant (dit sous l'estimation, REL2035-Q1 (A)) → « EXP58-Q6 ET
  EXP58-Q7 : LA PART « AUTRES IMPÔTS » D'UNE ÉCHÉANCE », « EXP58-Q6 EN PRODUCTION ».
- **Le mode de règlement d'un mouvement** (EXP58-Q1 (B)) : en production depuis le 18/11/2026 (240, par l'outil), `MODE_DE_REGLEMENT_PREVU` levé — `lignes_bancaires.mode_reglement` (sept ModeRglt), posé par `poser_modes_de_reglement`
  seule sur un clic, la proposition du libellé jamais écrite ; le FEC remplace « Banque » par lui → « EXP58-Q1 : LE MODE DE RÈGLEMENT D'UN MOUVEMENT, EN BASE », « EXP58-Q1 EN PRODUCTION ».
- **L'export vers un logiciel comptable** (EXP1, 17/11/2026, `EXPORT_VERS_UN_LOGICIEL_OFFERT` levé le soir même sur la demande du cabinet) : le FEC de l'onglet Écritures
  remis en forme par un profil (`lib/profilsDExport.ts`, ACD : Windows-1252, comptes à la longueur choisie, numéro continu, journaux
  saisis), les justificatifs en ZIP sous leur PieceRef, sans rien changer au FEC ; deux de nos journaux sous un même code n'y écrivent qu'un libellé,
  celui du premier du fichier, dit avant le clic (`phraseDesJournauxReunis`, EXPACD-Q1 (A)) ; d'un exercice validé, un
  caractère hors de Windows-1252 se remplace (la lettre sans accent, sinon « ? »), nommé avant le clic, pour les trois profils, le FEC
  intact (`remplacerHorsDeWindows1252`, EXPACD-Q2 (A)), la liste ne nommant que les lignes qui partent dans le fichier du profil
  (`lignesQuiPartent`, REVUE-Q2 (A)) ; restent l'essai chez l'expert-comptable et EXP-Q2 à Q5
  → « EXP1 : L'EXPORT VERS UN LOGICIEL COMPTABLE, PROFIL ACD ». Les réglages d'un dossier pour un logiciel (EXP-Q4 (A), 24/11/2026) :
  la longueur des comptes, la forme des tiers, le code de chacun des cinq journaux, « à saisir » tant qu'ils manquent, jamais un défaut,
  en base (`reglages_d_export`, en production depuis le 25/11/2026 (252, par l'outil) ; `lib/reglagesDExport.ts`, `REGLAGES_D_EXPORT_PREVUS`
  levé) → « EXP-Q4 : LES RÉGLAGES DE L'EXPORT GARDÉS PAR DOSSIER », « TROIS MIGRATIONS EN PRODUCTION (251 À 253) ». EXP3 (26/11/2026) :
  l'ASCII de Cegid Quadra (`lib/profilQuadra.ts`, chaque zone de l'enregistrement `M` citant la fiche publique KB0014530), derrière
  `PROFIL_QUADRA_OFFERT` BAISSÉ jusqu'à un essai réel ; la pièce du compte personnel en « Perso du JJ/MM/AAAA » (EXPR-Q1 (A)) ; l'encodage, la fin d'enregistrement, la longueur et les journaux à saisir, aucun
  préchoisi ; réglages non gardés (la base ne connaît qu'`acd`, EXP3-Q4) → « EXP3 : LE PROFIL CEGID QUADRA ». EXP4 (27/11/2026) : le TRA
  (`lib/profilTra.ts`, la description Cegid v11 publiée par MyUnisoft), même règle, derrière `PROFIL_TRA_OFFERT` BAISSÉ → « EXP4 : LE PROFIL TRA ». D'un exercice validé, leur ASCII strict reçoit le texte
  remplacé par la même règle (`remplacerHorsDe`, une lettre sans son accent, sinon « ? », un point de code pour un, « œ » compris),
  nommé avant le clic ; non validé, le refus dit le remède possible (`remedeDuCaractereHorsDeLEncodage`, EXPACD2-Q1 (A)).
  Par période (EXP-Q3 (A), 04/12/2026, `lib/exportParPeriode.ts`, `EXPORT_PAR_PERIODE_OFFERT` levé) : « Exercice entier » d'emblée, à l'octet ; un mois, un trimestre ou des bornes DANS l'exercice tranchent le fichier de l'exercice
  (numéros d'ACD ceux de l'exercice, écriture jamais coupée, équilibre au centime, ZIP des pièces de la période, mois non couverts en attention) → « EXP-Q3 (A) : L'EXPORT ».
  EXP5 (04/12/2026, `lib/profilDelimite.ts`, `PROFIL_DELIMITE_OFFERT` levé) : le même FEC en texte délimité, chaque réglage et la liste ordonnée des colonnes « à choisir », jamais un défaut, les journaux
  des réglages d'ACD ; deux préréglages sourcés « à éprouver » (MyUnisoft, Tiime), aucun inventé ; rien mémorisé ; EXP5-Q1 et Q2 → « EXP5 : LE TEXTE DÉLIMITÉ PARAMÉTRABLE ».
  Le journal des exports, en production depuis le 07/12/2026 (298, par l'outil, EXPJ-migration (A) ; `exports_vers_un_logiciel`, `lib/journalDesExports.ts`, `JOURNAL_DES_EXPORTS_PREVU` levé, la table au plan de sauvegarde) : chaque fichier ACD parti noté par `noter_export_vers_un_logiciel` après le téléchargement, par le cabinet du dossier seul ; « déjà exportée le … par … » et « une écriture de cette période a changé depuis » (une empreinte de la période, EXPPER-Q3 (A)), des attentions → « EXP-Q3 : LE JOURNAL DES EXPORTS », « LE JOURNAL DES EXPORTS EN PRODUCTION (298) ».
- **L'écriture libre de l'expert-comptable** (`docs/conceptions/54-ecriture-libre-de-l-expert-comptable.md`, EL-Q1 à Q12
  tranchées le 17/11/2026) : une OD source du brouillon ; en trésorerie, chaque ligne de résultat sous un poste de la 2035 ou
  « hors de la 2035 », une charge ou un produit rattaché hors de la 2035 seulement (`rattacheeComptee`, EXP58-Q3 (A)) ; tout
  compte du cabinet qui suit le dossier l'écrit (EL-Q1, `admin_du_dossier`, l'auteur posé par la base) ; un dégel du dernier
  exercice validé par le chef, conçu, pas codé, après le MVP (EL-Q10 (B), EL10-Q1 à Q7, lot EL9). En production : EL2 depuis
  le 23/11/2026 (250, collée ; `ecritures_libres`, `ECRITURES_LIBRES_PREVUES` levé ; les quatre sources neuves sœurs la
  tolèrent, `stocks.test.ts`) et la contre-passation d'une écriture figée depuis le 25/11/2026 (EL7, 251, `contre_passe_id`,
  `contre_passer_ecriture_libre`, `CONTRE_PASSATION_DES_ECRITURES_LIBRES_PREVUE` levé ; l'état nomme l'écriture contre-passée
  d'après le lien, RA253-Q1 (A) ; la case qu'elle rendrait négative dans la 2035 se dit avant le clic, jamais refusée,
  `lib/caseNegativeDeLaContrePassation.ts`, REPBASE2-Q1 (A)). Les modules : EL1 (`lib/ecritureLibre.ts`) ; EL5, la lecture
  (`lib/ecrituresLibresLecture.ts`, nulle = aucun calcul) passée à chaque moteur (`ecrituresLibresAppelants.test.ts`) et la
  section de l'onglet Écritures ; « Ma simulation » ne les compte pas et le dit (EL5-Q1) ; le libellé d'un compte saisi dit
  qu'il part au FEC (ELRA-Q2 (A)) ; la pièce citée choisie parmi toutes les pièces du dossier lues en entier, « à valider »
  comprises (ELQ8-Q1 (B)), la suppression d'une pièce citée dite avant le clic (`lib/pieceCiteeParUneEcritureLibre.ts`,
  ELQ8Q1-Q1 (A), ELQ8Q1-Q2 (A)), son fichier ne se remplaçant plus à l'écran (`remplacementDuFichierRetenu`, RA253-Q3 (A)) ;
  la pièce citée est une pièce du dossier de l'écriture pour tout auteur et ne change plus de dossier, en base (SECU4-Q1,
  260) ; EL6 : le détail de la Balance et du Bilan marque « écriture libre n° EL… » (`lib/ecrituresLibresDuDetail.ts`),
  l'assistant les nomme par leur numéro (`lister_ecritures_libres`, au jeton de l'appelant, jamais libellé, motif ni
  `compte_lib`) ; EL8 : la table au plan de sauvegarde, dans `restauration.sql` et `rls.sql` (LI), la porte posée en clair ;
  EL3 : la sorte `libre` du FEC (OD, « EL<année>-<numéro> », sans règlement, NatOp le poste saisi), la piste d'audit et
  `absenceFec`, l'état en CSV et PDF, retenu sur des pièces lues en partie (`lib/ecrituresLibresDesExports.ts`,
  `lib/etatDesEcrituresLibres.ts`, ELRA-Q1 (A)) ; EL4 (`lib/ecrituresLibresDeLa2035.ts`) : la 2035, la situation et
  l'estimation comptent chaque ligne sous un poste, à sa date, signée, l'extourne inverse, par un dernier paramètre
  OBLIGATOIRE ; les cotisations de l'estimation aussi, sous les deux postes génériques de BK (REL2035-Q2 (A) ; EL4-Q1, contre
  la recommandation : la somme de la période, jamais l'échéancier par organisme ni la régularisation ;
  `cotisDontEcrituresLibres`) ; une ligne hors de la 2035, un écart déclaré (`ecartsDeclares`), dit en attention à la
  validation ; la CA3 aveugle (`ecrituresLibresHorsDeLaCa3.test.ts`) → « L'ÉCRITURE LIBRE DE L'EXPERT-COMPTABLE : LA
  CONCEPTION », « EL1 ET EL2 : L'ÉCRITURE LIBRE, LE MODULE ET LA MIGRATION », « EL5 : LA LECTURE DES ÉCRITURES LIBRES », «
  EL3 : L'ÉCRITURE LIBRE DANS LE FEC », « EL4 : L'ÉCRITURE LIBRE DANS LA 2035 », « EL4-Q1 : LES COTISATIONS DE L'ESTIMATION
  », « EL7 : LA CONTRE-PASSATION D'UNE ÉCRITURE LIBRE VALIDÉE », « RA253-Q3, ELQ8Q1-Q2 ET L3-Q3 », « SECU4-Q1 ET MCBR-Q2 EN
  PRODUCTION (260, 261) ».
- **Les options par cabinet** (demande du 17/11/2026, `docs/conceptions/56-options-par-cabinet.md`, hors MVP) : le socle (la
  précomptabilité) et huit modules que le super-administrateur ouvre seul (`options_des_cabinets`), refusés à l'écran et dans
  les Edge Functions, en base la seule frontière de la tenue (le cabinet non inscrit) ; OPT1 à OPT7, OPT-Q1 à Q7 → « LES
  OPTIONS PAR CABINET : LA CONCEPTION ». En production : OPT1 (244, 19/11/2026 : un cabinet neuf n'a que le socle, les
  existants tout ouvert ; la garde des plafonds de l'assistant, OPT-Q7 ; OPT1-Q1 et Q2 (A), OPT1-Q3 (B)) ;
  `plafonds_hors_du_client` (245, 20/11/2026, OPT1Q3-Q1 (A) : aucune lecture de `cabinets` d'un connecté ne demande plus `*`
  ni un plafond, `lecturesDesCabinets.test.ts` sans exception ; `plafonds_de_l_assistant()` à toute l'équipe du cabinet et au
  super-administrateur, l'écran des cabinets disant « Illisibles » sans « Plafond IA » ce qu'elle ne rend pas) ; OPT6 (255,
  27/11/2026, `frontiere_de_la_tenue`, OPT6-Q1 et Q2 (A) : sans la tenue, la base refuse (P0001) la validation, la
  publication d'une situation et l'écriture libre, par des déclencheurs AFTER ROW ; une section d'un module ne se monte que
  sous `estOuvert`, `MODULE_DE_LA_SECTION`, `sectionsDesModules.test.ts`). OPT2 en module (`lib/modulesDuCabinet.ts`, le
  scanner `modulesDeclares.test.ts` part de tout) ; OPT3 branché (`context/ModulesOuverts.tsx`,
  `OptionsDuCabinetContext.tsx`, `lib/optionsDuCabinetLecture.ts` : illisible = le socle seul ; le super-administrateur sans
  cabinet, hors d'un dossier, tout ouvert ; dans un dossier, les modules de SON cabinet, `context/ModulesDuDossier.tsx`,
  OPT3-Q1 (A) ; l'obligation de facture électronique au socle, OPT3-Q2 (A) ; un écran rendu seul par son test voit tout
  ouvert, `src/test/ecrans.ts`) ; OPT4, l'écran du super-administrateur (`pages/OptionsDesCabinets.tsx`,
  `lib/optionsDuCabinetVue.ts` : huit cases par cabinet lues en entier, les refus de la base dits avant le clic, la
  confirmation qui nomme ; OPT4-Q1 et Q2 (A)) ; OPT5, le bloc OPTION DU CABINET des huit fonctions (403 module fermé, 503
  illisible, après l'appelant). Un onglet ou une section fermés par leur module le disent par
  `components/AvisDuModuleFerme.tsx` seul — le module nommé, « seul l'éditeur de l'application l'ouvre », jamais « fermé »
  d'une lecture ratée (`lib/moduleFerme.ts`) — ; le chef lit ses huit modules dans « Apparence du cabinet », en lecture seule
  (`ModulesDeVotreCabinet`, NEUF-Q2 (A)) → « OPT1 ET OPT2 : LES OPTIONS PAR CABINET », « OPT3 : LES MODULES BRANCHÉS DANS LES
  ÉCRANS », « OPT4 : L'ÉCRAN DES MODULES DES CABINETS », « OPT1-Q3 : LES PLAFONDS DE L'ASSISTANT HORS DE LA LECTURE DU CLIENT
  », « OPT5 : LES EDGE FUNCTIONS REFUSENT », « OPT6 : LA FRONTIÈRE DE LA TENUE, EN BASE », « NEUF-Q2 ».
- **Les exports vers les logiciels comptables** (17/11/2026), recherchés (ACD, Quadra et TRA écrits depuis, plus haut) (`docs/conceptions/57-exports-vers-les-logiciels-comptables.md`) :
  le FEC avec ses pièces en ZIP est le pivot (ACD d'abord), puis l'ASCII Quadra et le TRA ; EXP-Q1 à Q8, EXP-E1 à E7 → « LES
  EXPORTS VERS LES LOGICIELS COMPTABLES : LA RECHERCHE ».
- **Le cabinet facture ses honoraires** (ligne 47, MVP depuis LM-Q9) : en production depuis le 12/11/2026, leurs drapeaux
  levés — LM1, le dossier du cabinet (`dossier_du_cabinet`, `DOSSIER_DU_CABINET_PREVU`) ; LM4, les lettres de mission et
  leurs versions figées (`lettres_de_mission`, `LETTRES_DE_MISSION_PREVUES` ; l'acceptation en ligne prévue et fermée par la
  base jusqu'à LM-Q10) ; LM7, « À facturer » (`honoraires_factures`, `HONORAIRES_FACTURES_PREVUS`) ; LM8, le dépôt de la
  facture validée chez le client (`depot_des_honoraires`, `DEPOT_DES_HONORAIRES_PREVU`) ; LM3, la fiche d'un client liée à
  son dossier, sans identité à elle (`fiche_liee_au_dossier_du_client`, `FICHES_LIEES_PREVUES`) ; LM5-Q2, les missions d'un client lues sans ses honoraires par qui suit son dossier
  (`missions_du_client`, `MISSIONS_DU_CLIENT_PREVUES`) → « LA SÉANCE DE COLLAGE DU 12/11/2026 » ; LM6, les lettres au client et R7 déduite, en production depuis le 03/12/2026 (289, `lettres_du_client`, son drapeau levé) → « LM6 : LES LETTRES DE MISSION DANS L'ESPACE CLIENT (LIGNE 47) », « LM1 : LE DOSSIER DU CABINET, EN BASE », « LM4 : LES LETTRES
  DE MISSION ET LEURS VERSIONS FIGÉES, EN BASE », « LM8 : LA FACTURE D'HONORAIRES DÉPOSÉE CHEZ LE CLIENT, EN BASE », « LM3 : LA
  FICHE DE FACTURATION D'UN CLIENT DU CABINET, LIÉE À SON DOSSIER ». Le dossier du cabinet se restaure avec ses honoraires
  avant d'être désigné de nouveau : les deux gardes ouvertes au seul super-administrateur, en production depuis le 29/11/2026
  (267, par l'outil ; `honoraires_restaures_avant_la_designation`, HR-Q1, `HONORAIRES_RESTAURES_AVANT_LA_DESIGNATION_PREVUS`
  levé) → « HR-Q1 EN PRODUCTION (267) ».
  Un jour de forfait se facture une fois pour toute la chaîne des versions, quelle que soit sa périodicité (LM7R-Q1 (A)) : l'écran le
  tient, la garde aussi, en production depuis le 29/11/2026 (268, par l'outil ; `un_jour_de_forfait_pour_toute_la_chaine`,
  `UN_JOUR_POUR_TOUTE_LA_CHAINE_EN_BASE` levé) ; les jours facturés après la fin d'une lettre se disent dans « À facturer » (LM7R-Q2 (A))
  → « LM7R-Q1 ET LM7R-Q2 », « LM7R-Q1 ET SAUVQ1-Q1 EN PRODUCTION (268, 269) » ; l'avenant qui déclare ce que ses forfaits
  continuent, en production depuis le 01/12/2026 (274, par l'outil), `CONTINUATION_DES_FORFAITS_PREVUE` levé
  (`continuation_des_forfaits`, LM7RR-Q1 (A)) → « LM7RR-Q1 », « LM7RR-Q1 ET NOEAM-Q1 EN PRODUCTION (274, 275) ».
- **Le départ d'un client** (ligne 44, INAL5, INAL-Q6) : `depart_du_client` en production depuis le 04/12/2026 (291, collée) —
  les paquets d'archive téléchargés, la conservation dix ans posée et levée par le chef, la suppression gardée ;
  `DEPART_DU_CLIENT_PREVU` levé ; un dossier conservé se dit sur chaque onglet (l'avis de la coque, jamais d'une lecture ratée) et
  retient la validation (`dossier-conserve`, aux mots de la base) → « LE DOSSIER CONSERVÉ DIT DANS LA COQUE » ; le paquet d'archive porte aussi la piste d'audit et le PDF de la 2035 (INAL3c, 12/11/2026), et son manifeste nomme la documentation jointe par son SHA-256, dans une section ajoutée (LPF-030, 04/12/2026), où entrent le commit de l'application injecté à la construction (`lib/versionDeLApplication.ts`, DOCV-Q1 (A)) et la copie datée de la documentation, une par version dans `docs/documentation-des-traitements/`, gardée par `copiesDeLaDocumentation.test.ts` (DOCV-Q2 (A)), un seul document de 600 lignes au plus (DOCTRAIT-Q1) → « LPF-030 ET CCOM-037 » ; INAL6 (ligne 20.65), la
  copie des fichiers des dossiers sur un support du cabinet, en production depuis le 12/11/2026 (`copies_des_fichiers`,
  `COPIE_DES_FICHIERS_PREVUE` levé : la carte du tableau de bord) : un seul ZIP écrit en flux (`lib/zipEnFlux.ts`, CFC-Q1),
  faite au seul manifeste rechargé (`attester_copie_des_fichiers`, CFC-Q2), chaque fichier y portant sa nature et l'identifiant de sa ligne (SAUV2-Q1 (A), l'ancien manifeste toujours attestable) → « LA COPIE DES FICHIERS EN PRODUCTION (INAL6) »,
  « LA COPIE DES FICHIERS REPRISE : UN SEUL ZIP EN FLUX », « INAL5 : LE DÉPART D'UN CLIENT, LES PAQUETS TÉLÉCHARGÉS ET LA CONSERVATION DIX ANS », « INAL3C : LA PISTE
  D'AUDIT ET LE PDF DE LA 2035 DANS LE PAQUET D'ARCHIVE », « LA COPIE DES FICHIERS SUR UN SUPPORT DU CABINET ».
- **Contre-calcul par l'expert-comptable** (ligne 23.3) : quatre dossiers de référence remis (2035, CA3, amortissements,
  bilan 2033-A) ; restent ses chiffres, l'analyse des écarts, puis ses chiffres en cas de référence → « LES DOSSIERS DE
  RÉFÉRENCE ».
- **La 2035 : les cases « dont » et les saisies du cabinet** (01/11/2026, MVP) : 2035S1, S2 et S6 faits sur la réponse (A)
  de 2035S-Q2 à Q5, confirmée par le cabinet le 02/11/2026 pour Q2 à Q4 — BY, BW, BZ et BU d'un poste qui
  les nomme (une seconde case AJOUTÉE, jamais retirée de la porteuse), BT des seules échéances de l'onglet Cotisations (les
  régimes obligatoires, l'écran le dit), DB des indemnités journalières ; une case « dont » plus forte que sa porteuse
  retient la validation (`cases-dont-incoherentes`, 03/11/2026), BZ + BU au-delà des plafonds de l'art. 154 bis, II s'y disent en attention (MADELIN-Q2 (A), `lib/plafondDesFacultatives.ts`) ; l'appel définitif du même mois remplace, au clic, la
  prévisionnelle qu'aucun paiement ne
  date, et une autre se dit en attention (`lib/previsionnelles.ts`) ; l'organisme de l'avis se dit avant de créer, seule une échéance
  du même organisme se confirme ou se remplace, une sans organisme à la date retient la proposition (COTISR-Q3 (A)) ; un modèle par millésime, le dernier livré sans le sien
  (`lib/modeles2035.ts`) — 2035S-Q5, contre la recommandation : imprimé sur le dernier millésime, l'avertissement dit à l'écran et sur le PDF ; les quatre postes neufs sont entrés le 01/11/2026 dans les listes fermées du FEC (ci-dessous).
  CC, CL et ses « dont », DE et le reste de DB (2035S3 à S5) : la table `saisies_2035` en production depuis le
  07/11/2026, au plan de sauvegarde (`SAISIES_2035_EN_BASE`), l'écran derrière `SAISIES_2035_EXPORTEES` baissé
  jusqu'à la 2035 déposée (2035S3-Q3) → « LA 2035 : LES SAISIES DU CABINET (2035S3 À S5) (PRÉPARÉE, PAS APPLIQUÉE) »,
  « LES SAISIES DE LA 2035 EN PRODUCTION (2035S3-Q3) » ; 2035S-Q1, regarder d'abord la 2035 déposée, à la répétition
  générale → « LES TROIS POINTS PLAUSIBLES DE LA RELECTURE DE LA 2035 : ÉTABLIS, ET LA CONCEPTION DE LEUR CORRECTION »,
  « LA 2035 : LES CASES « DONT », LA PRÉVISIONNELLE REMPLACÉE ET LE PDF D'UN MILLÉSIME (2035S1, S2 ET S6) »,
  « 2035S-Q5 : LE PDF D'UN MILLÉSIME ABSENT S'IMPRIME AVEC UN AVERTISSEMENT ».
  CD, CM, CG et BE (conception 66) : saisissables derrière `CASES_SCM_ET_ETABLISSEMENT_PREVUES` baissé et la préparée 29
  (`cases_scm_et_etablissement`, à coller) ; CB et CK, calculées par la sortie, ne se saisissent pas (CASES66-Q1 à Q5) → « CASES66 ».
  AK, CV (redevable) ou AT (franchise) et DA (le total de la colonne 4 du tableau I) se déduisent et s'impriment (`casesDeduites2035.ts`,
  `gabaritCadre1.ts`, `CASES_DEDUITES_PREVUES` levé ; jamais sur un instantané validé) ; les onze autres restent vides, CASESD-Q1 à Q3 → « CASESD ».
- **Déclarations TNS** (ligne 27) : les médecins de secteur 1 et 2 estimés depuis le 07/11/2026, contre l'oracle ; un praticien
  ne doit rien à la CARMF, la CARPIMKO ou la CARCDSF l'année du début qui précède son affiliation (début d'octobre à
  décembre ; RET2-Q3 et RET2Q3-Q1, 16/11/2026 ; la CIPAV hors de la règle) → « RET2-Q3 : L'ANNÉE DU DÉBUT QUI PRÉCÈDE
  L'AFFILIATION À LA CARMF NE LUI DOIT RIEN », « RET2Q3-Q1 : LA CARPIMKO ET LA CARCDSF » ; le
  début d'activité, l'ACRE et le taux dentiste en production depuis le 07/11/2026 (`parametres_des_cotisations`, deux
  tables hors de `dossiers`, que le client lit ; l'estimation les reçoit en entrée obligatoire, sans début d'activité
  elle se tait ; `PARAMETRES_DES_COTISATIONS_EXPORTES` levé ; TNS-Q1, TNS-Q4) → « LES PARAMÈTRES DES COTISATIONS : LE
  DÉBUT D'ACTIVITÉ, L'ACRE ET LE TAUX DENTISTE » ; la retraite des quatre caisses estimée (ligne 27.1), la CIPAV en
  production depuis le 11/11/2026 (`professions_cipav`, `PROFESSIONS_CIPAV_PREVUES` levé) → « LA CIPAV DANS L'ESTIMATION
  DES COTISATIONS », « LE JOUR J DU 11/11/2026 » ; restent hors de l'estimation — revenus de remplacement,
  exonérations, outre-mer (une entrée en base chacun, que le moteur couvre sauf les DROM) ; la régularisation en
  production depuis le 07/11/2026 (`regularisation_des_cotisations` : l'organisme, l'année payée et la nature d'une
  échéance, et la part d'un prélèvement mixte qui régularise l'année d'avant, signée (TNS-Q2-B (B)) ;
  `lib/regularisationDesCotisations.ts`, muet sur ce qu'il ne sait pas ; `REGULARISATION_DES_COTISATIONS_EXPORTEE`
  levé ; TNS-Q2) ; DSCS proposée depuis la ligne 4 de la 2035-A, à confirmer sur une première déclaration réelle ; un
  banc de charge d'une année fictive (`outils/charge/`) mesure les calculs avant les données réelles → « LES
  COTISATIONS : CE QUE LE MOTEUR DE L'URSSAF PERMET D'ESTIMER EN PLUS (LIGNE 27) », « LA RÉGULARISATION DES
  COTISATIONS (LIGNE 27, TNS-Q2) », « LE BANC DE CHARGE D'UNE ANNÉE », « LA RÉGULARISATION ET LES PARAMÈTRES DES
  COTISATIONS EN PRODUCTION (LIGNE 27) ».
- **CFE et CVAE** (ligne 48) : la saisie par exercice de l'annexe (EM, EN, EK, ER, EU, EV, AH, BK ; nul « à saisir »)
  en production depuis le 12/11/2026 (`saisies_2035e`, `SAISIES_2035E_PREVUES` levé), son écran depuis le 13/11/2026
  (`SAISIES_2035E_EXPORTEES` levé, 48S-Q2) : le PDF porte « à saisir » en rouge dans la case d'une ligne non dite et des
  totaux qui en dépendent, à côté de la case AH, dans celle de BK ; le cadre coché se remplit (la croix en AH, AJ, BK, la période sur l'année civile, une mention
  pour une activité d'une partie de l'année ; 48S-Q3, 15/11/2026) ; l'écran compte les lignes avant le clic et retient le PDF d'une annexe due tant que la saisie n'est pas lue en
  entier ; les dates d'activité jugées à la main (48-Q6) ; restent le millésime 2027, le plafonnement de la CET (plus tard,
  48-Q9) → « L'ANNEXE 2035-E SE TIRE DE LA 2035 DÉPOSÉE », « LA SAISIE DE L'ANNEXE 2035-E PAR EXERCICE, EN BASE », « LE PDF
  DE L'ANNEXE 2035-E DIT « À SAISIR » ».
- **Télédéclaration de la TVA** (ligne 28) : étape 2, la transmission par un partenaire EDI — Teledec choisi, qui veut
  voir l'application fonctionner avant d'ouvrir son API ; ASPOne.fr l'autre voie. Rien n'est écrit.
- **Comptabilité d'engagement** (ligne 31) : le change et les frais bancaires à part, en production depuis le 12/11/2026
  (`ecarts_de_reglement`, `ECARTS_DE_REGLEMENT_PREVUS` levé, l'assistant redéployé le même soir, v59 ; CHG-Q1 à Q3) → « LE CHANGE ET LES FRAIS BANCAIRES
  À PART, EN ENGAGEMENT (LIGNE 31) » ; restent les auxiliaires des
  à-nouveaux et des soldes reportés, l'affectation du résultat d'une société, la TVA des livraisons de biens, la liasse
  (2033 ou 2050), les exercices décalés — conçus le 12/11/2026 (`docs/conceptions/42-exercices-decales.md`, EXD-Q1 à
  Q8 ; EXD1, `lib/exercices.ts`, en module : un BNC en trésorerie reste civil ; EXD2, la migration
  `exercices_du_dossier`, préparée, à coller avec EXD3) → « LES EXERCICES DÉCALÉS : LA CONCEPTION (LIGNE 42) »,
  « EXD2 : LES EXERCICES DU DOSSIER, EN BASE ».
- **FEC** (lignes 26.5 et 26.6, étape (e) ; MVP-D5) : les vingt-deux champs d'un BNC en trésorerie et les montants en devise
  — quatre valeurs lues, jamais devinées, jamais un nom de patient, NatOp sous le libellé imprimé de la ligne de la 2035
  (`posteDuFormulaire`, FEC22F-Q2) ; six lots, FEC22a à FEC22f, dont une migration (FEC22b, `champs_bnc_du_fec`, en
  production depuis le 02/11/2026), préalable à toute validation d'un exercice en trésorerie ; décisions du cabinet du
  31/10/2026 : Q1 selon le logiciel de l'expert-comptable (FEC22-E2), ModeRglt « Banque » pour le relevé, NatOp la nature et
  le poste de la 2035 (« Dépense — Achats »), IdClient le SIREN d'une entreprise, sinon le numéro de la facture, Q5 et Q6 à
  la recommandation ; quatorze questions pour l'expert-comptable (FEC22-E1 à E14), à son rendez-vous. FEC22a en module
  (`lib/champsBncDuFec.ts`) ; FEC22c1, le fichier à vingt-deux colonnes, et FEC22c2 (la demande de validation porte les cinq
  clés, une ligne de charge et une de TVA par règlement d'une même date, le FEC d'un exercice validé relu des colonnes
  figées), `CHAMPS_BNC_EXPORTES` LEVÉ le 04/12/2026 (`vides` : FEC22-Q1 (C), FEC22-E2 « oui » du 17/11/2026), avec
  `ECRITURE_PAR_REGLEMENT` de l'assistant (FEC22c3) → « FEC22 : LE DRAPEAU DES QUATRE CHAMPS LEVÉ » ; les quatre postes neufs
  de la 2035 (2035S1) sont entrés dans les listes fermées et dans la copie du filet, leur NatOp portant la nature et le poste
  ; FEC22C2-Q1 (figer ce choix avec l'exercice validé) : non. FEC22-Q7 : le libellé d'une vente porte le nom d'une entreprise
  (le prédicat d'IdClient), sinon le numéro de la facture, une pièce de vente « Recette » et sa date, son 411 au compte «
  Clients divers » ; la règle dans `lib/libellesDesVentes.ts`, que garde un relevé de toute la source ; ce qui est déjà au
  brouillon garde son libellé, et rien ne le signale (FEC22Q7-Q1). EXP58-Q2 (A) : IdClient le code de la fiche du client (C
  et cinq chiffres posés par la base, `codes_des_clients`, en production depuis le 25/11/2026, 253,
  `CODES_DES_CLIENTS_PREVUS` levé), sans fiche la règle d'hier → « EXP58-Q2 : UN CODE OPAQUE PAR FICHE CLIENT », « TROIS
  MIGRATIONS EN PRODUCTION (251 À 253) », « FEC22F : LE FEC FICTIF DE L'ÉPREUVE DU FICHIER » (`outils/fec/`,
  `fecFictif.test.ts`, FEC22F-Q1), « FEC22-Q7 : LE NOM DU CLIENT HORS DES LIBELLÉS D'UNE VENTE », « LE FEC D'UN BNC EN
  TRÉSORERIE : LES VINGT-DEUX CHAMPS, LA CONCEPTION », « HUIT RÉPONSES DU CABINET : C6-Q1, FEC22-Q1 À Q6 ET FEC22-E », « LA
  CAISSE ET LE FEC D'UN BNC EN PRODUCTION : LES QUATRE MIGRATIONS DU 02/11/2026 », « VINGT ET UNE RÉPONSES DU CABINET (PAGE
  DES ARBITRAGES, RELUE LE 02/11/2026) ».
- **Ligne 26.6** : reste (e), les vingt-deux champs et Test Compta Demat ; l'opération découverte après coup, conçue
  (B9, l'engagement, reste à l'expert-comptable). Aucun exercice d'un dossier d'essai n'est validé en base (2025 de « Démonstration » l'est, depuis le 16/12/2026) → « L'OPÉRATION DÉCOUVERTE
  APRÈS COUP ». Un dossier tient plusieurs comptes bancaires depuis le 27/11/2026 — un 512 par compte d'emblée (MCB-Q1 à Q8,
  11/11/2026), huit lots ; MCB1, la base (`comptes_bancaires`, `compte_bancaire_id`), en production depuis le 12/11/2026 avec
  MCB2, MCB4 et MCB5 (les dix fonctions), la table au plan de sauvegarde (`COMPTES_BANCAIRES_EN_BASE`) ; MCB5g, l'ouverture
  éclatée (258, collée) et son filet à la validation (259, par l'outil), en production le 27/11/2026, `COMPTES_BANCAIRES_PREVUS`
  levé (les écrans, la sauvegarde et la copie de l'assistant, redéployé le 27/11/2026, v64, au commit `3081f222`) → « MCB5G EN PRODUCTION (258, 259) », « LA SÉANCE DE
  COLLAGE DU 12/11/2026 » ; MCB2, l'import par compte
  (`lib/importParCompte.ts` : aucun compte par défaut dès deux, dédoublonnage, recouvrement et suite des soldes par compte,
  un OFX confronté à la fin de son identifiant, une seconde migration), derrière le même drapeau ; MCB3, le rapprochement
  par compte et le virement entre comptes ; MCB4, la suite des soldes, le 31 décembre par 512, les mois manquants et la
  validation par compte (`lib/releveParCompte.ts`), `couverture_du_releve` par compte ; MCB5 (première partie), la jambe
  de banque au 512 du compte du mouvement : les dix fonctions du relevé (`jambe_de_banque_par_compte`), la
  composition par `lib/banqueDuMouvement.ts` dans la fiche Banque, puis (seconde partie) dans Écritures, Virements,
  Cotisations, le lot des règles et les sept détecteurs (`banques`, paramètre obligatoire ; une banque inconnue ne se juge pas, ni ne s'écrit, sous la banque du rôle comme par compte ; les comptes se relisent avec le relevé, `useBanquesDuDossier().relireLesComptes`, 27/11/2026) ; MCB6, la carte « Comptes bancaires » (Informations) et la
  preuve du relevé par compte ; MCB6-Q1 et Q2 (« Retirer ce compte », une suppression directe que l'écran n'offre que là où la base l'accepte ; le 512
  propre refusé depuis une année validée, par l'écran et, depuis le 27/11/2026 (256), par la base, MCB6Q2-Q1), relus et finis le 13/11/2026
  (`lib/ficheDesComptesBancaires.ts`) → « MCB6-Q1 ET MCB6-Q2 : RETIRER UN COMPTE » ; le 512 propre dit figé avant « Créer le compte » (COMPTEPROPRE-Q1 (A), `AVIS_DU_512_PROPRE_A_LA_CREATION_PREVU` levé le 28/12/2026) ; MCB7, « Ma banque » compte par compte (`lib/banqueClientParCompte.ts`, sans nouvelle fonction)
  → « « MA BANQUE » ET « MA SIMULATION » POUR PLUSIEURS COMPTES BANCAIRES (MCB7) », « LA JAMBE DE BANQUE PAR COMPTE BANCAIRE : LES DIX FONCTIONS DU RELEVÉ (MCB5) », « PLUSIEURS COMPTES
  BANCAIRES D'UN DOSSIER : LA CONCEPTION », « PLUSIEURS COMPTES BANCAIRES D'UN DOSSIER : D'EMBLÉE, LES LOTS, ET LA BASE
  (MCB1) ». L'écriture d'un mouvement que ses encaissements classent porte un libellé composé (« Relevé du
  JJ/MM/AAAA — F… », `libelleDUnMouvementDesVentes`), jamais celui de la banque, qui nomme qui a payé ; un mouvement
  classé hors des ventes facturées porte « Crédit du relevé du JJ/MM/AAAA », ou « Débit du relevé du JJ/MM/AAAA » quand
  il rend ou défait l'argent d'un client (une ligne en classe 7 ou 41, la définition de VF9CQ1B), tout autre débit
  gardant le libellé de la banque (`lib/libellesDuReleve.ts`, JJ1-Q1, le 07/11/2026) ; la piste d'audit suit la même
  règle pour le libellé de la banque, tait le tiers d'une pièce de vente et le client d'une facture qui n'est pas une
  entreprise, et sa colonne du justificatif dit la date de dépôt et l'empreinte, jamais le nom du fichier (JJ1Q1-Q1
  et JJ1Q1-Q2 : le libellé d'une écriture d'achat sans fournisseur lu dit « Pièce du JJ/MM/AAAA ») → « JJ1 : LE NOM
  D'UN PATIENT NE PASSE PLUS AU FEC PAR LE LIBELLÉ DU RELEVÉ », « JJ1-Q1 : LE LIBELLÉ DE LA BANQUE HORS DES
  ÉCRITURES DU RELEVÉ ».
- **Connexion bancaire** (ligne 24) : le prestataire définitif et son contrat ; le chemin du CLIENT, conçu (seul le
  titulaire donne l'accord ; le serveur importe ; étapes P8 et P9) ; la récupération automatique ou au clic (RGPD.md
  §8.8).
- **Clés historiques de Supabase** : reste leur désactivation dans le tableau de bord, un clic du cabinet ;
  `taux-change-bce` n'en dépend plus depuis qu'elle contrôle son appelant (ligne 23.4, déployée le 12/11/2026, v6).
- **Les pièces jointes écartées** (ligne 22.7) : reste, sur les comptes réels, la décision sur les éléments de l'e-mail
  qui ne sont pas des pièces jointes — au premier client réel, la session les relève à chaque reprise pendant un mois
  (le journal ne vit qu'un jour), une table des comptes sans nom seulement s'il faut plus de recul (S229-Q3) ; « autre
  disposition » non nul, le filtre des pièces jointes se normalise dans une étape à part (S229-Q4) ; une liste fermée
  d'extensions seulement si ces fichiers font du bruit et si le cabinet la choisit (S227-Q5) → « UNE PIÈCE JOINTE
  ÉCARTÉE À LA RÉCEPTION PAR E-MAIL SE DIT AU CABINET ».
- **Mot de passe oublié** : le premier essai réel du cabinet (iPhone), et celui du lien envoyé depuis l'onglet Accès ; au
  tableau de bord, le modèle d'e-mail en français (la longueur minimale à 10, posée par le cabinet le 12/11/2026). Un compte
  dont le dernier accès au cabinet a été retiré se rattache de nouveau après une confirmation (23-Q2, 23Q2-Q1, 23Q2-Q2,
  23Q2Q2-Q2, confirmées le 26/10/2026) ; le client d'un dossier du cabinet n'entre dans l'équipe qu'après une confirmation
  qui nomme l'adresse, le rôle et l'espace client perdu (23Q2Q2-Q1, `create-team-member` déployée le 27/10/2026, v13 ;
  23Q2Q2Q1-Q1) ; l'équipe ne se modifie que par son rôle (23Q2Q2-Q3, `equipe_par_son_role`) → « UN COMPTE QUE LE CABINET NE
  CONNAÎT PAS SE RATTACHE APRÈS UNE CONFIRMATION », « L'ÉQUIPE N'ACCUEILLE PAS LE CLIENT D'UN AUTRE CABINET », « LE CLIENT
  D'UN DOSSIER DU CABINET N'ENTRE DANS L'ÉQUIPE QU'APRÈS UNE CONFIRMATION », « L'ÉQUIPE NE CHANGE QUE PAR SON RÔLE », « LES
  DEUX MIGRATIONS DE 23Q2Q2-Q3 ET VF8F EN PRODUCTION ».
- **Facturation électronique** (ligne 28.5) : (a) à (c) en ligne, la réception et le dépôt à éprouver sur la plateforme
  réelle d'un client ; (d) « Encaissée » : d1 à d4 en ligne ; d5, le message CDAR, en module (ses quatre choix et MDT-95
  tranchés par le premier essai réel ; le matricule d'une plateforme, une colonne de la connexion) ; d6 reste (les Edge
  Functions qui écriront `transmissions_encaissements`, l'effet du 601) ; d7 en ligne, le premier relevé réel reste à
  faire ; l'essai réel sur le bac à sable de Super PDP. (e) l'e-reporting, onze étapes (le point 15 en hypothèse ;
  E6-Q8 : l'identifiant tiré au téléchargement, donné ensuite à la base, une migration) ; e6b (le bouton qui télécharge
  le fichier, tiré du contenu figé) et e5b2 (un encaissement retiré après la déclaration rend la période « à
  rectifier ») faits le 06/11/2026 derrière `IDENTIFIANT_DU_FICHIER_EXPORTE`, la migration de l'identifiant préparée, à
  coller (E6Q8-Q1) → « LE FICHIER D'UNE DÉCLARATION D'E-REPORTING, À L'ÉCRAN » ; e7a, la facture à un client établi hors
  de France, préparée le 07/11/2026 en base et en module (`facture_internationale` : le pays, le numéro de TVA et le
  régime de l'opération figés, quinze refus à la validation aux mots de `lib/factureInternationale.ts`, une facture sans
  eux validée comme hier ; à coller ; `FACTURE_INTERNATIONALE_EXPORTEE` baissé ; E7A-Q1 à Q4) → « LA FACTURE À UN CLIENT
  ÉTABLI HORS DE FRANCE, EN BASE » ; e7b, l'écran, fait le 10/11/2026 derrière le même drapeau
  (`lib/factureInternationaleVue.ts`) → « LA FACTURE À UN CLIENT ÉTABLI HORS DE FRANCE, À L'ÉCRAN » ; restent e7c (le CII
  et l'e-reporting) ; e8 : les recettes sans
  facture vendues à des particuliers — e7 et e8 se construiront après le MVP, 28.5e-Q1 ; e9 : `fluxEreporting` recopié
  dans `plateforme-agreee`) → « L'E-REPORTING : LA CONCEPTION », « LE FICHIER D'UNE DÉCLARATION D'E-REPORTING », « UNE
  RÉPONSE DU CABINET : 28.5E-Q8 ».
- **La réception, dossier par dossier** (FE-013, 04/12/2026, sans migration) : la carte du tableau de bord « Facture électronique : où en sont vos dossiers » (`components/ReceptionDesDossiers.tsx`, `lib/receptionDesDossiers.ts`, `RECEPTION_DES_DOSSIERS_OFFERTE` levé), l'état de l'encart lu dossier par dossier, dix à la fois puis « Calculer les suivants », le décompte tu sur un dossier non lu ;
  aucun « non concerné » (la réception est due pour tout statut, RECEP-NC-Q1 (A)) → « FE-013 : « FACTURE ÉLECTRONIQUE : OÙ EN SONT VOS DOSSIERS » ».
- **Défauts connus des Edge Functions** (0 depuis le 29/11/2026 : `plafondTenuParLeNavigateur`, le seul du 27/11/2026, tombé avec ASSIST-Q1 en production ; `DEFAUTS_CONNUS` vide, le décompte tenu au nombre
  près) : `taux-change-bce` contrôle son appelant comme `extract-piece`, déployée le 12/11/2026 (v6, par une ligne d'import ; 401 sans session) (ligne 23.4)
  → « TAUX-CHANGE-BCE CONTRÔLE SON APPELANT (LIGNE 23.4) » ; `receive-email` ne journalise plus que des comptes, ni
  objet, ni expéditeur, ni adresse, ni code de collecte (le contrat exige zéro recopie) → « RECEIVE-EMAIL NE JOURNALISE
  PLUS QUE DES COMPTES ».
- **Une vente entrée deux fois ; la facture validée, source de sa vente** (ligne 28.6 ; EC-Q3 a la sienne, la 28.65) :
  CONÇUE le 18/10/2026, LIVRÉE de VF1 à VF9c entre le 18 et le 28/10/2026, toutes ses questions tranchées à la
  recommandation ; aucun dossier d'essai n'a basculé (« Démonstration » l'est, collé le 16/12/2026) ; reste VF9d (le pont dans l'assistant) après le MVP, et EC3-Q9 (la
  facture reprise) va à A8. Les règles qui ne sont pas ailleurs dans ce fichier :
  - la bascule se fait par dossier, par le chef du cabinet seul, sans effet rétroactif, irréversible dès la première
    facture source ; un accès « Ventes » en retient la baisse ; la garde date la bascule
    (`ventes_par_les_factures_depuis`) ; la carte « Source des ventes » de l'onglet Informations la dit et l'offre
    (`BASCULE_OFFERTE`, levé) → « LE RÉGLAGE DES VENTES, GARDÉ », « LA BASCULE DES VENTES, À L'ÉCRAN » ;
  - la frontière des encaissements d'une facture source se tient en base pour tout chemin, et le rattachement la juge
    sur le MOUVEMENT (le chèque du 31 décembre se rattache au crédit de janvier) → « LA FRONTIÈRE DES ENCAISSEMENTS, EN
    BASE » ;
  - `valider_exercice` refuse un mouvement réservé, un virement ou un prélèvement sans mouvement, une vente facturée pas
    écrite à jour (recomposée d'un bloc), et les préalables le disent avant le clic aux mots de la base ; l'instantané
    validé (version 2) compte les encaissements d'une ligne de la 2035, la version 1 se relit « — », jamais 0 → « LA
    VALIDATION REFUSE LES MANQUES DES VENTES FACTURÉES », « L'INSTANTANÉ VALIDÉ COMPTE SES ENCAISSEMENTS » ;
  - la validation de l'exercice d'une facture source fige la désignation de son exemplaire, et une telle facture ne
    reçoit plus qu'une première désignation, d'une pièce que rien ne marque → « LE GEL DES DÉSIGNATIONS » ;
  - ni une insertion directe (la restauration exceptée) ni un rattachement ne citent un mouvement classé par ses
    encaissements ; sur un mouvement classé et figé, le super-administrateur non plus → « L'INSERTION DIRECTE D'UN
    ENCAISSEMENT SUR UN MOUVEMENT CLASSÉ PAR SES ENCAISSEMENTS », « LA CONTRE-PASSATION SANS MOUVEMENT SUR UN MOUVEMENT
    FIGÉ » ;
  - le virement mixte — un crédit qui paie une facture source et une facture d'avant la bascule — se classe par ses
    encaissements avec l'exemplaire unique et validé de celle-ci, s'écrit sans sa part et date l'exemplaire
    (`partsEncaissees`) ; la désignation se refuse sous lui (VF5H-Q1), et le registre ne cite plus la facture d'avant
    d'un virement mixte classé → « LE VIREMENT MIXTE — CHANTIER EC-Q3 », « LES REFUS DU REGISTRE POUR LA FACTURE D'AVANT
    D'UN VIREMENT MIXTE » ;
  - la déclaration d'une vente hors des factures, `factures_du_pont`, G3, G4 et le journal des désignations (au cabinet
    seul) sont en base ; « Ma simulation » d'un client « Banque » (muette sur une lecture partielle, RACLI-Q1 ; SIM-COUV-Q1 (A)) reçoit les ventes facturées d'un dossier basculé
    → « LA JUMELLE INVERSÉE, EN BASE », « « MA SIMULATION » REÇOIT SES VENTES FACTURÉES ».
  Le récit, étape par étape : « LA FACTURE VALIDÉE, SOURCE DE SA VENTE : LA CONCEPTION », puis les entrées de VF1 à VF9
  dans HISTORIQUE.md (chercher « VF5 », « VF6 »…), et les mises en production → « LES CINQ MIGRATIONS DE VF5H2, VF7 ET
  VF8A EN PRODUCTION », « LES TROIS MIGRATIONS DE VF8E-Q1, VF8E ET VF5H2Q1-Q2 EN PRODUCTION », « LES DEUX MIGRATIONS DE
  23Q2Q2-Q3 ET VF8F EN PRODUCTION ».
- **Bac à sable Super PDP** : l'essai réel de l'émission avec le cabinet.
- **Révision des comptes** (ligne 41, neuf étapes R1 à R9) : R1 à R5 et R7 en ligne ; un solde « à revoir » rouvre un cycle conclu « anomalie » (REVCYC-Q1 (A)) ; l'onglet Révision montre les
  préalables de la validation en lecture seule (« Avant de valider l'exercice », 26/11/2026), par la lecture même de Clôture,
  sortie dans `pages/dossier/useClotureDuDossier.ts` (`lib/prealablesDeLaRevision.ts`) → « LES PRÉALABLES DE LA VALIDATION
  DANS L'ONGLET RÉVISION » ; R6 (Q1 : la révision retient la validation) attend un premier exercice réel révisé ;
  puis R8 (une citation de fichier, `fichier_id`, refusée jusque-là) et R9 → « LA RÉVISION DES COMPTES : LA
  CONCEPTION ».
- **L'espace client, logiciel de gestion du client** (décision du cabinet du 09/10/2026 : devis, factures et facture
  électronique, vue de la banque ; onze étapes P0 à P10) → « L'ESPACE CLIENT DEVIENT LE LOGICIEL DE GESTION DU CLIENT :
  LA CONCEPTION ». Restent :
  - P1-trace en production (07/11/2026, `TRACE_DES_DROITS_PREVUE` levé) : qui a changé les droits d'un accès, et quand, à
    l'écran depuis le 10/11/2026 ; l'adresse d'un accès retiré (P1T-E2, `ADRESSES_DES_ACCES_RETIRES_PREVUES` levé) → « P1T-E2
    : L'ADRESSE D'UN ACCÈS RETIRÉ » ;
  - P4, la mention du mandataire, imprimée sous l'identité de l'émetteur et nommée à la confirmation (06/11/2026) → « LE
    MANDAT DE FACTURATION IMPRIMÉ ET NOMMÉ À LA CONFIRMATION (P4, LIGNE 51.5) » ;
  - P8 : la connexion bancaire du client, reste ;
  - P5, les devis, en production depuis le 05/11/2026 avec l'acompte (06/11/2026, `acomptes_des_devis`, collée), drapeaux
    levés : la vue « Devis » des deux espaces, la réponse, la facture tirée, l'aperçu, l'impression, l'envoi par e-mail
    (`send-email`), la case « Ventes » qui les nomme ; l'émetteur posé du dossier et aucun IBAN imprimé (A7) ; un mois de
    validité proposé, modifiable ; aucun modèle par métier ; une acceptation après la validité sur une confirmation explicite
    ; un devis refusé ou expiré gardé trois ans, puis proposé à l'effacement, jamais effacé seul ; les devis de soins hors de
    l'application. L'acompte (P5b) — une facture d'acompte, puis une finale qui le reprend, la prop `acompte` obligatoire —
    ne couvre jamais tout le devis ni ne laisse de TVA négative (P5B-Q5) ; celui d'un devis de biens ou mixte se refuse, en
    base comme à l'écran (P5B3-Q1), un versement à venir aussi (P5B2-Q1) ; la CA3 date l'acompte de biens à son encaissement
    ; le CII porte l'acompte en 386, la finale en 380 sous le cadre 4 et un seul BG-3, l'avoir d'un acompte en 503 → « LES
    DEVIS, EN BASE », « L'ACOMPTE D'UN DEVIS : LA CONCEPTION (P5B) ».
  - La suite, en trois parties (« au minimum faire comme le logiciel du client, et aller plus loin ») : le premier
    groupe, A1 à A11 ; la parité, B1 à B9 (achats, notes de frais, analyse, documents du cabinet, trois cases neuves
    « Achats », « Notes de frais », « Documents », le resserrement des pièces) ; « aller plus loin », C1 à C8
    (l'échéancier, l'état du dossier, les situations publiées). Toutes les questions sont tranchées, MEG2-Q10 (combien de temps garder
    les documents du cabinet et ses demandes) par « 10 ans après la fin de la mission » → « L'ESPACE CLIENT, LOGICIEL DE GESTION
    DU CLIENT : LE PREMIER GROUPE, LA PARITÉ, ET AU-DELÀ ».
  - « Aller plus loin », en production, drapeaux levés : C1, « Mon échéancier » (à tout accès client, les montants sous «
    Banque » : le versé, sinon l'appelé, MONECH-Q1, sans migration) ; C2, l'état du dossier (07/11/2026,
    `phase_des_exercices`, C2-Q1 à Q4) ; C5, les relances d'une facture en retard (pénalités calculées et montrées, jamais
    facturées ; `send-email` v11, C5-Q1 à Q3) ; C4a et C4b, les situations publiées et la case « Comptes »
    (`changer_droits_acces` ; C4A-Q1 et Q2, C4B-Q1 : « Publier au client » sous la situation intermédiaire, « Mes comptes »
    côté client ; `situation_publiee_en_cours` ne répond qu'au cabinet et à l'accès « Comptes » du dossier) ; C3, la facture
    électronique et l'e-reporting en un coup d'œil (C3-Q1 à Q4) ; C7, son premier temps (Contraintes de sécurité) → « « MON
    ÉCHÉANCIER » : L'ÉCHÉANCIER FISCAL ET SOCIAL DU CLIENT », « L'ÉTAT DU DOSSIER CHEZ LE CABINET, MONTRÉ AU CLIENT », «
    RELANCER SES CLIENTS (C5) », « LES SITUATIONS PUBLIÉES, EN BASE (C4A) », « LES SITUATIONS PUBLIÉES, À L'ÉCRAN », « C2 ET
    C3 EN PRODUCTION », « P1-TRACE, C4A, C5 ET DEVC EN PRODUCTION (LIGNE 51.5) ». Sans migration : B9a, « Mon analyse »
    (`/mon-analyse`, avec « Ventes » ou « Banque » ; un chiffre muet sur une lecture partielle, jamais 0 ; B9A-Q1) ; B9b, le
    journal de l'espace client reconstitué des colonnes d'auteur, jamais un nom (`lib/journalDeLEspaceClient.ts`), et la
    carte « ce qui a bougé » du cabinet (B9B-Q1 et Q2) ; B9c, sa section dans « Mon analyse », chaque évènement sous la case
    de son domaine, « par ton cabinet » là seulement où la base garde l'origine (B9C-Q1 et Q2) ; C8, « Ma trésorerie à 90
    jours », sous « Banque », une tuile de l'accueil sur téléphone (C8-Q1) ; C6, le rapprochement proposé par l'encaissement
    (la carte d'un mouvement réservé dit « proposé par le client le … » ; l'exemplaire de la facture proposé en tête,
    `rapprochementProposeParLEncaissement`, associé au clic du cabinet, C6R-Q1 et Q2) → « « MON ANALYSE » : LES INDICATEURS
    ET LES ÉTATS DU CLIENT (B9A) », « « ESPACE CLIENT : CE QUI A BOUGÉ » », « « MON ANALYSE » : CE QUI A BOUGÉ, CÔTÉ CLIENT
    (B9C) », « « MA TRÉSORERIE À 90 JOURS » (C8), DERRIÈRE SON DRAPEAU », « LE RAPPROCHEMENT PROPOSÉ PAR L'ENCAISSEMENT (C6,
    LIGNE 51.5) ». En production le 03/12/2026 (285 à 288, drapeaux levés) : B1, `trois_cases_de_l_acces` (`droit_achats`,
    `droit_frais`, `droit_documents`, `changer_droits_acces` à huit paramètres) ; B2, `documents_et_demandes` (cinq tables,
    le seau `documents-cabinet`) et ses écrans (B3a : « Mes documents » et « Mes demandes » ; B3b, la relance par e-mail,
    290, `send-email` v16, plafond commun aux relances, B3BR-Q1) ; B4, `achats_du_client` (la réception par « Achats » dans
    `plateforme-agreee`, la pièce écrite par le serveur, B4R) et « Mes achats » (B5) ; B7, `notes_de_frais` (le rôle
    `personnel` au 421000, B7-Q1 à Q4 ; le refus d'une note libère son justificatif, 295, NDFREF-Q1 (A)) et ses écrans (B8) ;
    la note dit si son justificatif est une facture au nom de l'entreprise ou un ticket au nom du bénéficiaire, et le cabinet
    en lit une attention, rien refusé (MANQ2-Q2 (A), FE-109, 309, `justificatif_au_nom_de`) → « B2 : LES DOCUMENTS ET LES
    DEMANDES DU CABINET, EN BASE », « B4R : LA RÉCEPTION PAR L'ACCÈS « ACHATS » », « B5 : LES ACHATS DU CLIENT, À L'ÉCRAN »,
    « NDFREF EN PRODUCTION (295) », « B7 : LES NOTES DE FRAIS, EN BASE », « CINQ MIGRATIONS EN PRODUCTION (285 À 289) », «
    08/12/2026 — MANQ2-Q2 (A) », « TROIS CASES DE PLUS : « ACHATS », « NOTES DE FRAIS », « DOCUMENTS » (B1, LIGNE 51.5) ».
  - Du premier groupe, faits : A1 à A6 ; A7, la facture fige ses mentions, en base depuis le 29/10/2026 (A7-Q1 à Q3, A7Q-Q1 :
    l'émetteur d'une facture validée par un accès « Ventes » est celui du dossier ; aucun texte libre que la facture imprime
    ne porte un IBAN valide ; sans dénomination, un accès « Ventes » ne valide pas ; `mentions_figees`,
    `iban_hors_des_parametres`) et à l'écran depuis le 30/10/2026 (A7b : le formulaire et l'avoir disent leurs refus avant le
    clic et nomment ce qui se fige, l'aperçu n'imprime que ce qui est figé, `lib/mentionsFigeesVue.ts` ; A7B-Q1 et Q2 : rien
    sous le nom d'un entrepreneur individuel, la mention légale proposée ne garde que la TVA quand le dossier a ses
    paramètres et toujours pour un particulier, FACT-Q1, l'avoir d'un particulier sans la phrase des pénalités,
    `mentionDeLAvoirProposee`, FACT-Q4 ; A7B-Q3, le bon de commande d'une entreprise offert sur la facture seule,
    `DocumentDeVente`) → « LE BON DE COMMANDE D'UNE ENTREPRISE, OFFERT DANS LA FACTURE », « LA FACTURE FIGE SES MENTIONS, EN
    BASE », « LA FACTURE FIGE SES MENTIONS, À L'ÉCRAN — ESPACE CLIENT, A7B (LIGNE 51.5) », « LA FACTURE FIGE SES MENTIONS :
    L'ÉMETTEUR DU DOSSIER ET L'IBAN HORS DES TEXTES LIBRES », « LES DEUX MIGRATIONS D'A7 EN PRODUCTION » ; la liste des
    clients sans activité depuis trois ans et le devis qui cite son contact (07/11/2026, `DEVIS_CITENT_UN_CONTACT` levé ;
    DEVC-Q1) ; A8, les factures reprises, et A9, la numérotation (MEG1-Q5 : deux séries par dossier, celle du client et celle
    du mandataire, choisie selon qui valide, et la série de l'ancien logiciel qui continue ; A8-Q1 à Q6), en production du 10
    au 12/11/2026, drapeaux levés : leur base (A8a, A9a, A8b, A8-Q5), la carte de la numérotation (A9b), l'encaissement d'une
    reprise par le client « Ventes » (A8C-Q1, `reprises_au_client`) et ses pièces citées dans « Ma simulation » (A8Q5-Q2),
    l'écran d'import (A8d2b) et les originaux dans le seau des ventes (A8d2a, `originaux_des_imports`, A8D2B-Q3), l'original
    retenu par son import (A8D2A-Q1, `originaux_retenus_par_leur_import`) ; reste, du groupe, A4B3-Q6 (la ligne d'en-tête et
    les noms des colonnes du fichier de l'ancien logiciel, ouverte) et la suite → « A8D2A : LES ORIGINAUX DES FACTURES
    REPRISES DANS LE SEAU DES VENTES, EN BASE », « A8D2B : L'ÉCRAN D'IMPORT DES FACTURES REPRISES », « LE JOUR J DU
    11/11/2026 », « A8C-Q1 ET A8Q5-Q2 : LES FACTURES REPRISES, AU CLIENT (PRÉPARÉE, PAS APPLIQUÉE) », « A8 ET A9, LES
    FACTURES REPRISES ET LA NUMÉROTATION QUI CONTINUE », « LE JOUR J DU 10/11/2026 : SEPT MIGRATIONS EN PRODUCTION (INAL1,
    INAL2, PC4, A8A, A9A, A8B, A8-Q5) ».
- **Les écritures de la sortie d'un bien** (SORTIE3 à SORTIE9) : en production depuis le 10/12/2026 (312, `ecritures_des_sorties`, collée ; 313, `sorties_a_la_validation`, et 314, `biens_sortis_figes`, par l'outil), `ECRITURES_DES_SORTIES_PREVUES` levé dans l'application et sa copie de l'assistant : plan, FEC, piste, état, bouton ; une sortie pas à jour retient la validation (`sorties-a-ecrire`, et le filet en base) ; `dotationsDuRegistre` lit les sorties en dernier paramètre obligatoire ; un bien sorti ne se modifie ni ne se retire, à l'écran et en base ; la concordance lit les sorties en dernier paramètre obligatoire (`sortiesDeLaConcordance`), compte par compte, le 657 et le 757 d'une sortie à jour dits à part, jamais compensés d'un bien à l'autre ; l'assistant redéployé le 10/12/2026 (v76) → « LE BRANCHEMENT DES ÉCRITURES DE LA SORTIE D'UNE IMMOBILISATION », « LA SORTIE D'UNE IMMOBILISATION DEVANT LA VALIDATION, EN BASE (SORTIE8, SORTIE9) », « 10/12/2026 — TROIS MIGRATIONS EN PRODUCTION (312 À 314) », « 10/12/2026 — LA CONCORDANCE LIT LES SORTIES ».
- **Bilan** (ligne 33) : restent l'affectation du résultat d'une société, la forme juridique du dossier (posée par A5b2,
  que le bilan lira : 33-Q6), l'impôt sur les sociétés, l'inventaire (35), les stocks (36), puis la liasse 2033 (37) ;
  sur l'ouverture, confronter une balance reprise (O33-Q2, plus tard) → « LE BILAN SE LIT DANS LES RUBRIQUES DU
  2033-A », « L'OUVERTURE CONFRONTÉE AU BILAN QUI LA PRÉCÈDE », « UN ÉCART D'OUVERTURE RETIENT LA VALIDATION ». Conçus
  le 12/11/2026, hors BNC, chacun avec ses questions : l'inventaire (`docs/conceptions/35-inventaire.md`, INV1 en module,
  `lib/inventaire.ts`), la liasse, les stocks et l'IS (`37-liasse-2033.md` ; LIA1, LIA3 en module, LIA6 le PDF 2033-SD
  derrière `LIASSE_EXPORTEE` baissé, LIA8 les acomptes et le solde de l'IS au calendrier derrière `CALENDRIER_IS_EXPORTE`
  baissé, la date légale gardée faute de texte qui la reporte, LIA8-Q1), l'affectation et l'approbation (`45-affectation-et-approbation.md`, AFF1 en module,
  `lib/affectationDuResultat.ts`) ; rien n'est offert à l'écran (INV6, LIA6, LIA8, AFF4 écrits derrière leurs drapeaux baissés), et deux migrations sont préparées, à coller dans n'importe
  quel ordre (INV2 `operations_d_inventaire`, LIA2 `stocks_de_cloture` ; MCB5g, en production, leur laisse sa paire) ; INV3-Q1 et INV3-Q2 (A) dans INV2 et
  INV3 le 13/11/2026 : l'empreinte en forme 2 scelle l'inventaire sans changer le texte d'un exercice qui n'en porte pas
  (la garde de fin le rejoue), la régularisation reprise d'une balance confrontée au solde repris (INV3Q2-Q1 posée) ;
  INV6, fini le 13/11/2026 derrière `INVENTAIRE_EXPORTE` baissé (`lib/inventaireDesControles.ts` : le bilan, la Vue
  d'ensemble, la révision, la carte de la Clôture et les contrats du dossier permanent lisent la déclaration de
  l'inventaire ; l'onglet ne propose rien tant qu'INV-Q12 n'est pas tranchée ; INV6-Q1) ; INV7 le 14/11/2026, l'assistant lit
  l'inventaire derrière la même constante baissée, jamais l'objet saisi (INV7-Q1) ; reste INV8, la mise en production (les
  trois migrations, les drapeaux et la constante dans un même commit, puis l'assistant redéployé)
  → « INV7 » → « INV6 : L'INVENTAIRE DANS LE BILAN, LA VUE D'ENSEMBLE ET LA RÉVISION »,
  « LES ÉCRITURES D'INVENTAIRE : LA CONCEPTION », « INV2 ET LIA2 : DEUX MIGRATIONS QUI SE COLLENT DANS LES DEUX
  ORDRES (LIGNES 35 ET 36) », « INV3-Q1 ET INV3-Q2 : L'EMPREINTE SCELLE L'INVENTAIRE, LA RÉGULARISATION REPRISE »,
  « LA LIASSE 2033, LES STOCKS ET L'IMPÔT SUR LES SOCIÉTÉS : LA CONCEPTION », « L'AFFECTATION DU RÉSULTAT ET
  L'APPROBATION DES COMPTES : LA CONCEPTION ».
- **Plan comptable personnalisable** (ligne 43, étapes PC1 à PC9) : PC1, PC2 et PC3a en ligne, NEUTRES (le plan de
  chaque dossier est vide) ; le reste de PC3 le 06/11/2026 — la banque, le report et les tiers du bilan, la révision, le
  libellé et le préfixe de chaque rôle (§ 3.9), le lettrage, l'auxiliaire du FEC et le sens des comptes de tiers, le FEC
  du plan par défaut identique à l'octet (`fecAuPlan.test.ts`) ; PC3b le 07/11/2026, l'assistant lit le plan du dossier
  (`plan_du_dossier` au jeton de l'appelant ; `comptesEnDur.test.ts` : plus aucun emploi hors du catalogue ; les gardes
  de copie sous deux plans) → « L'ASSISTANT LIT LE PLAN DU DOSSIER (LIGNE 43, PC3B) » ; PC4, en production depuis le
  10/11/2026 : `regler_plan_du_dossier` règle le plan entier et déplace le dirigeant avec son rôle (PC3-Q1), les deux
  contraintes devenues des contrôles contre le plan → « PC4 : RÉGLER LE PLAN D'UN DOSSIER, EN BASE (PRÉPARÉE, PAS
  APPLIQUÉE) » ; le dirigeant non associé au 467 ou au 468 (PC4-Q2, `dirigeant_au_468`, en production depuis le 11/11/2026,
  `DIRIGEANT_AU_468_PREVU` levé) ; PC6, la reprise qui propose le plan et range ses à-nouveaux sur lui
  (`plan_depuis_la_balance` ; tout 512… va à la banque du plan, MCB5g l'éclate), en production depuis le 04/12/2026 (294, collée,
  le corps en CRLF), `PLAN_DEPUIS_LA_BALANCE_PREVU` levé : la carte de la balance en deux temps, le personnel de B7 lu à part
  (`rolesHorsDeLaLecture`), le troisième temps de PC7 avec lui → « PC6 EN PRODUCTION (294) », « PC6 : LA REPRISE PROPOSE LE PLAN (PRÉPARÉE, PAS APPLIQUÉE) », « PC6 : L'ÉCRAN DE
  LA REPRISE QUI PROPOSE LE PLAN (DERRIÈRE SON DRAPEAU) », « PC6 RELUE AVANT SA SÉANCE », « PC6 : LE DRAPEAU LEVÉ, LA MIGRATION À COLLER » ; PC5, le modèle du cabinet, en production depuis le 12/11/2026
  (`modele_de_plan_du_cabinet`, `MODELE_DU_CABINET_PREVU` levé : sa carte, « Nouveau dossier » et le bouton d'un dossier
  existant) → « PC5 : LE MODÈLE DE PLAN DU CABINET (PRÉPARÉ, PAS APPLIQUÉ) », « PC5B : APPLIQUER LE
  MODÈLE DU CABINET À UN DOSSIER, À L'ÉCRAN (LIGNE 43) » ; PC7 en production depuis le 12/11/2026 (`categories_du_dossier`, la garde de la table ; l'écran sous
  `CATEGORIES_DU_DOSSIER_PREVUES` levé, le troisième temps de la balance attendant aussi PC6) → « PC7 : LES CATÉGORIES DU DOSSIER, DONT CELLES DE SA
  BALANCE » ; le compte d'une catégorie du dossier hors des classes 6 et 7 refusé en base depuis le 13/11/2026
  (`classes_des_categories`, PC7-Q2, `CLASSES_DES_CATEGORIES_PREVUES` levé ; celui d'une commune depuis le 15/11/2026, PC7Q2-Q1, `CLASSES_DES_CATEGORIES_COMMUNES_PREVUES` levé)
  → « PC7-Q2 EN PRODUCTION » ; puis PC8 et PC9, sur décision → « LE PLAN COMPTABLE PERSONNALISABLE : LA CONCEPTION », « L'APPLICATION LIT LE
  PLAN ».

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
  hors de l'empreinte de l'exercice, P3-INTEG (B) non tranchée) ; un `created_at` fourni à l'insertion gardé tel quel (P4-DATE), la
  64 (334, 24/12/2026) → « ONZIÈME VAGUE », « 25/12/2026 — TROIS MIGRATIONS EN PRODUCTION (335 À 337) ».
- **Ce qui doit être tout ou rien vit dans une fonction SQL** (`SECURITY DEFINER`, accès vérifié, colonnes énumérées).
  Le TypeScript testé n'est pas réécrit en SQL, sauf quand la base doit VÉRIFIER une écriture : même calcul, en entiers,
  confronté à une table relevée en base.
- **Un index unique PARTIEL ne peut pas être visé par un upsert** : contraintes TOTALES, `nulls not distinct` quand deux
  NULL doivent se heurter → « Un index unique PARTIEL ».
- **`ON DELETE SET NULL`** : adjugé relation par relation, les liens qui mentiraient gardés par un contrôle ; une
  restauration qui sacrifierait un lien le dit (`LienPerdu.effacable`) → « LA FAMILLE `ON DELETE SET NULL` EST CLOSE ».
- **`dossier_id` NULLABLE** sur `categories` et `natures_immobilisation` : une ligne à `dossier_id` nul est COMMUNE À
  TOUS LES CABINETS, écrite par le super-administrateur seul (sinon écartée SANS LEVER) ; jamais `WHERE dossier_id = ?`
  seul (`lib/categoriesCommunes.ts`) → « CINQ DÉFAUTS RELEVÉS EN CONCEVANT LE PLAN COMPTABLE PERSONNALISABLE ».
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
- **Une réponse perdue n'est pas un échec** (lots 4 à 6, 12 et 13/12/2026) : « Failed to fetch » ou « Load failed » après un geste qui écrit se dit
  « peut-être fait » (`gesteDuCabinetCoupe`, `lib/gesteDuClientCoupe.ts`), l'écran relit AVANT de relâcher son verrou et la liste relue en entier
  tranche (`lib/creationCoupee.ts`, `suppressionCoupee`, `importCoupe`, `passationCoupee`) ; un lot s'arrête à la coupure et dit « N sur M » ; le motif
  d'une lecture `lireTout` refusée ne porte que le code de l'erreur, jamais le message de la base → « LOT 4 », « LOT 5 », « LOT 6 » (12 et 13/12/2026).
- **PostgREST plafonne les lignes rendues sans le dire** : toute collection passe par `lireTout` (`count: 'exact'`, tri
  TOTAL terminé par la clé primaire ; `lecturesPaginees.test.ts`, `lecturesSignalees.test.ts`) → « Et la TABLE se pagine
  aussi ». **Une lecture que deux écrans comptent s'écrit une fois** ; un compte ne se dit que de listes TOUTES lues en
  entier. **Une liste plafonnée dit qu'elle l'est** (`tronque`).
- **Stockage** : tout retrait par `retirerFichiers` (journalise, ne lève jamais) ; `list()` se pagine ; la suppression
  d'un dossier rend un bilan ; celle d'un cabinet retire son logo PUBLIC depuis le 04/11/2026, la ligne d'abord, les
  fichiers de son seul préfixe ensuite (ligne 22.61) → « LA QUESTION QUI DÉCIDE N'A JAMAIS ÉTÉ POSÉE DU STOCKAGE »,
  « DELETE-CABINET RETIRE LE LOGO DU CABINET ».
- **Les bornes des seaux** (`lib/bornesStockage.ts`) : tout dépôt passe par un `preparer…` : le type décidé par
  l'application (jamais `file.type`) et la taille jugés AVANT l'envoi, un Blob RÉÉTIQUETÉ ; pièces PDF, JPEG, PNG, CSV,
  20 Mio (au dépôt du praticien, un relevé OFX ou QIF aussi, reconnu à son extension et à son contenu, en texte brut, rangé en relevé bancaire
  sans lecture : `preparerDepotDuPraticien`, PRAT-OFX-Q1 (A) ; l'import du cabinet inchangé ; `receive-email` par la même règle (PRATOFX-Q2 (A), les blocs `formatOfxQif` et `releveOfxQif` copiés, `releveOfxQifALaReceptionCopie.test.ts`), déployée le 24/12/2026, v39, au commit `72b1ab79` → « PRAT-OFX-Q1, MAIL-REPONSE-Q2, PAGES-Q3 ET SORTIE151-Q1 », « PRATOFX-Q2 ») ; packs ZIP, XLSX, 50 Mio ; logos PNG, JPEG, WebP, 500 Kio, jamais de SVG ; `ventes` 20 Mio, PNG, JPEG,
  PDF, texte brut et CSV depuis le 11/11/2026 (A8d2a), un logo de facture restant PNG ou JPEG, 500 Kio ; une photo HEIC, même nommée « .jpg », se refuse sur ses octets, convertie en JPEG dans le navigateur avant le dépôt, `CONVERSION_HEIC_PREVUE` levé le 19/12/2026 (HEIC-Q2, `lib/conversionHeic.ts` ; HEIC-Q1, libheif-js 1.23.5 épinglé, ses mentions sous `public/licences/`, `licencesDesComposants.test.ts` ; libheif sous 50 Mio et l'aire lue, la voie native ramenée à 4 096 px et 16 777 216 px, un refus de dimensions dit `CONVERSION_TROP_GRANDE` ; la page « Licences des composants » du menu du compte, `pages/LicencesDesComposants.tsx` (HEIC-Q4), et les archives que le cabinet garde, `docs/licences-des-composants.md` (LICENCE-Q1 (A))) → « DIXIÈME VAGUE », « ONZIÈME VAGUE » ; les mêmes en base (`bornesStockage.test.ts`, `depotsDansLesSeaux.test.ts`) → « LES BORNES DES SEAUX DU STOCKAGE ».
- **Le type d'une pièce rapprochée ou payée par la caisse ne change pas** : règle d'écran (`lib/typeDUnePieceReglee.ts`, PIECE-TYPE-Q1 (A)) ; la garde
  en base, en production depuis le 17/12/2026 (325, par l'outil, `type_d_une_piece_reglee`, PIECETYPE-migration (A) : 23514 pour tout auteur, sous
  les mots de l'écran) → « PIECETYPEQ1-Q1 (A) », « LA 54 EN PRODUCTION (325) ».
- **L'import en lot réessaie ses seuls fichiers en erreur rejouables** (IMPORTLOT-REJEU-Q1 (A), `lib/rejeuDuLot.ts`) : jamais un refus
  définitif, un doublon, un refus rendu par la base ni une ligne dont le fichier est resté ; les empreintes relues d'abord → « IMPORTLOT-REJEU-Q1 (A) ».
- **Une pièce jointe écartée se dit** : un `upsert` qui ne fait rien sur la clé (l'empreinte des identifiants Resend),
  jamais le nom, l'expéditeur ni l'objet ; raisons format, poids, `depot` (toute autre perte), `vide`, `bordereau` (BOR6) ; « vue » par
  `marquer_pieces_jointes_vues` seule, l'insertion de restauration au super-administrateur ; le journal compte, ne
  recopie rien ; l'adresse de collecte ne se compose que dans `lib/adresseCollecte.ts` → « UNE PIÈCE JOINTE ÉCARTÉE À LA
  RÉCEPTION PAR E-MAIL SE DIT AU CABINET ». Le code d'un dossier NEUF (`generate_code_email`, au socle) translittère une liste
  fermée de lettres accentuées, coupe sa base à 48 caractères, « dossier » si elle est vide ; aucun code existant ne change
  (CODEMAIL, en production depuis le 04/12/2026, 292, par l'outil) → « 04/12/2026 — ACCES1 ET CODEMAIL EN PRODUCTION (292, 293) ».
- **Une suppression se confirme, et la confirmation NOMME ce qu'on perd** → « UNE SUPPRESSION SE CONFIRME ». En lot, la
  ligne d'abord, le fichier seulement si la base a RENDU la ligne (`.select('id').maybeSingle()`), le bilan dit
  (`lib/bilanSuppression.ts`).
- **Un fichier s'ouvre par `lib/apercu.ts` seulement** (pas de `noopener`, retour de `window.open` lu ; depuis le 18/12/2026 l'onglet s'ouvre VIDE dans le geste, avant toute attente, `opener` coupé, puis reçoit l'adresse — Safari iOS bloque une fenêtre ouverte après une attente ; un appelant qui attend d'abord réserve l'onglet, `reserverUnOnglet`, `ouvrirApercuDans`, `fermerLOnglet` → « SIXIÈME VAGUE » ; un fichier qui ne s'affiche pas, un pack, se télécharge dans l'onglet courant par `telechargerDuStockage` ; chaque appelant sous un verrou testé AVANT l'onglet réservé, `ouvrirJustificatif` sous un verrou par chemin) → « UN BOUTON QUI
  OUVRE UN FICHIER ».
- **Un fichier se télécharge par `lib/telechargement.ts` seulement** (l'adresse libérée après une minute, Safari iOS ; `telechargementsDifferes.test.ts`) ; un état CSV
  qu'un tableur ouvre passe `lib/csvPourTableur.ts` (CWE-1236), le FEC, ACD, le texte délimité et la fiche client restant à l'octet → « DIX AGENTS EN PARALLÈLE, SUITE ».

### Edge Functions : déploiement, clés, copies

- **Quatorze fonctions redéployées le 13/12/2026 au commit `d4fe1ab4`** (toutes sauf `create-client-access`, v23, qui attend l'accord du cabinet, et
  `evaluer-extraction`) : `agent-comptable` v77, `extract-piece` v58, `receive-email` v35, `send-email` v21, `plateforme-agreee` v21, `superpdp-emit` v23,
  `superpdp-sync` v16, `superpdp-credentials` v9, `proposer-categorie` v7, `banque-connexion` v7, `taux-change-bce` v7, `create-cabinet` v11,
  `create-team-member` v16, `delete-cabinet` v8 → « QUATORZE EDGE FUNCTIONS REDÉPLOYÉES » ; puis, le même jour, au commit `637db720` : `superpdp-emit` v24,
  `plateforme-agreee` v22 (la facture déjà payée, constantes baissées). Le 14/12/2026, au commit `561c7dca` : `agent-comptable` v78,
  `receive-email` v36, `send-email` v22, `superpdp-emit` v25, `extract-piece` v59, `superpdp-sync` v17, `create-client-access` v25,
  `delete-cabinet` v9, `plateforme-agreee` v23 → « TROISIÈME LOT : LES PRÉPARÉES 48 À 53 » ; puis, au commit `63b222e5`, dans cet ordre : `receive-email` v37, `extract-piece` v60, `send-email` v23 (les constantes de 321 et 322 levées) ; puis `send-email` v24 au commit `f438f72f` (l'adresse de réponse, 323) ; le 15/12/2026, `create-team-member` v17 au commit `caa58e1d` (la phrase du 409, 324), par sa ligne d'import ; le 20/12/2026, `receive-email` v38 puis `agent-comptable` v79 au commit `3bb83223` ; le 24/12/2026, `receive-email` v39 au commit `72b1ab79` (PRATOFX-Q2 (A)), par sa ligne d'import ; le 26/12/2026, `proposer-categorie` v9 et `delete-cabinet` v10 au commit `ed9785ee`, `extract-piece` v61 au commit `2e8b410c` → « 26/12/2026 — TROIS EDGE FUNCTIONS REDÉPLOYÉES » ; le 28/12/2026, neuf fonctions au commit `ef90c6ae` (le lot des réponses du 27 et du 28) → « 28/12/2026 — NEUF EDGE FUNCTIONS REDÉPLOYÉES ».
- **`verify_jwt`** : `deploy_edge_function` le REMET à `true` si on l'omet ; toujours la valeur de
  `supabase/config.toml` (`configFonctions.test.ts`) ; `receive-email` à `false` → « ET DÉPLOYER PAR L'OUTIL MCP REMET
  `verify_jwt` ».
- **Un déploiement se vérifie** : la copie déployée comparée au dépôt AVANT d'écraser, puis `allerretour.py` ; l'outil
  décode les `\uXXXX` → « Déployer une Edge Function via l'outil MCP décode les échappements » ; les bordures `─`
  répétées d'abord par `bordures.py`, le texte ENVOYÉ relu dans le journal → « LES BORDURES SE RECOPIENT ».
  `agent-comptable`, `extract-piece`, depuis le 02/11/2026 `send-email`, `plateforme-agreee` et `superpdp-emit`, depuis
  le 04/11/2026 `receive-email` et `delete-cabinet`, depuis le 11/11/2026 `create-client-access`, depuis le 12/11/2026 `taux-change-bce`, depuis le 20/11/2026 `banque-connexion`, `proposer-categorie`, `superpdp-credentials` et `superpdp-sync` ne se recopient plus (de 10 à 300 Ko ; la recopie de l'assistant
  est refusée ou coupée, celle des autres coûtait le fichier entier à chaque fois) : une ligne IMPORTE leur fichier du
  dépôt public à un commit écrit en entier, `allerretour.py` compare le fichier de ce commit au dépôt, et revenir en
  arrière ne change que le commit → « L'ASSISTANT SE DÉPLOIE PAR UNE LIGNE QUI IMPORTE LE DÉPÔT », « L'ASSISTANT ET EXTRACT-PIECE REDÉPLOYÉS
  (V51), CELLE-CI PAR UNE LIGNE QUI IMPORTE LE DÉPÔT », « LA FACTURE : LA MIGRATION EN PRODUCTION (FACTURE-Q1) ». **Un
  commit n'est pas un déploiement, un déploiement n'est pas une autorisation** ; `bright-task` (410, hors du dépôt) : à
  supprimer quand un outil le permettra, ne pas réenquêter → « UN DÉPLOIEMENT N'EST PAS UN COMMIT NON PLUS ».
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
- **La relecture adverse du 26/12/2026** (cent périmètres, chaque constat relu par un vérificateur) : sept groupes corrigés le 26/12, soixante-sept défauts de plus le 28/12, 2 restent (une mesure à faire, une migration neuve), listés dans `docs/relectures/2026-12-26-defauts-confirmes-restants.md` (une ligne corrigée s'en retire) → « 26/12/2026 — CENT RELECTEURS ADVERSES ».
- **Chercher toutes les copies avant de corriger la première** (`depot.ts`, `importFichiers.ts`, Edge Functions
  comprises) : chercher la VALEUR. **Le nom `notes` est réservé** (`notesInternesEcritures.test.ts`).

### Dates et fuseaux

- **Calendrier civil** (`lib/format.ts`) ; un `created_at` est un INSTANT ; jamais `toISOString().slice(0, 10)` sur
  « maintenant » (`datesUtc.test.ts`) ; côté Edge Functions, le jour de Paris par `Intl` → « ET CETTE RÈGLE-LÀ N'ÉTAIT
  GARDÉE PAR RIEN ».
- **Un test ne tire jamais l'année, le mois ni le jour de l'horloge de la machine** (`horlogeDeLaMachineDansLesTests.test.ts`, 24/12/2026 : tous les tests de `src/` et les fabriques de `src/test/`) ; le jour de Paris par `anneeEtMoisEcoules`/`aujourdHuiAParis`, une date fixe, ou une exception comptée → « L'HORLOGE DE LA MACHINE DANS LES TESTS, GARDÉE PAR UN SCANNER ».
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
  fériés, la CFE reportée au premier jour ouvré ; la taxe sur les salaires (2502-SD, 15 janvier) au cabinet seul, hors de « Mon
  échéancier » (`echeancesDeLEmployeur`, ECHTS-Q1), tue d'un dossier en franchise ou redevable, et l'attention
  `taxe-sur-les-salaires-a-examiner` d'un exonéré qui verse des salaires (`lib/taxeSurLesSalaires.ts`, aucun calcul) ; la CA3 d'un dossier redevable, au mois, par `echeancesTva` du client réutilisée (`lib/ca3AuCalendrierDuCabinet.ts`) → « COMPARAISON N° 5 », « LA TAXE SUR LES SALAIRES À EXAMINER », « LA CA3 AU CALENDRIER DU CABINET ». **Un test de date choisit son fuseau** ;
  `vi.useFakeTimers({ toFake: ['Date'] })` seulement ; jamais l'heure de la machine pour un millésime (douze cas corrigés le 24/12/2026).

### Écrans : verrous, courses, signaux

- **Le focus perdu après un geste se rend** (GESTES-Q1, `lib/focusApresGeste.ts`) dans les fiches d'un mouvement et d'une pièce
  et la caisse — le message `data-focus-apres-geste`, sinon le titre ; le banc en fait une faute là (`GESTES_AU_FOCUS_RENDU`).
  Le bouton d'un point ouvre Banque sur le filtre que sa phrase nomme (VUE-Q3, `lib/filtreDeBanqueDemande.ts`).
  Une fenêtre (`role="dialog"`, `aria-modal`, son titre `fenetre-…`) porte `useFocusDeLaFenetre` : toutes, avec trois paramètres sans défaut — `fermer` (la fonction de son « Annuler »), `enCours`, `saisieModifiee` (ce qu'on perd, déclaré, nul sinon) —, ou `CarteDeFenetre` pour une fenêtre écrite dans sa page : Tab tourne dedans, Échap ferme, jamais sous une écriture, après une question si une saisie a changé (FEN-Q1 (A), `lib/clavierDesFenetres.ts`, `focusDesFenetres.test.tsx`) → « LES FENÊTRES DU CABINET EN DIALOGUES », « FEN-Q1 : ÉCHAP ET TAB ».
- **Ce que le navigateur écrit sur sa lecture se relit juste avant** (`lib/relectureAvantDEcrire.ts`, 24/12/2026) : « Générer », « Régénérer » et l'import d'un relevé n'écrivent rien si le brouillon ou le relevé a changé depuis la lecture ; rien en base n'empêche le doublon, la fenêtre de deux clics simultanés reste (COURSES2-Q1, Q2 ouvertes) → « LES COURSES D'UN DOSSIER : CE QUE LE NAVIGATEUR ÉCRIT SUR SA LECTURE ».
- **Un verrou d'exécution est un `useRef`**, posé AVANT le `try`, relâché dans un `finally` (après la relecture), sous
  un nom à lui ; deux clics dans le MÊME `act` (`verrousExecution.test.ts`) ; toute fonction d'écran qui écrit passe un
  verrou ou une enveloppe (`sousVerrou`, `agir`) (`verrousEcritures.test.ts`) → « Un verrou d'exécution est un
  `useRef` », « LES GESTIONNAIRES D'ÉCRITURE SANS VERROU ».
- **Une lecture plus lente écrit en dernier** : le drapeau d'annulation se pose avant la première écriture → « UNE
  LECTURE PLUS LENTE ÉCRIT EN DERNIER » ; une fonction de lecture qu'un effet appelle prend un numéro (`useDerniereLecture`,
  `lib/derniereLecture.ts`), `if (!courante()) return` après chaque attente, une relecture d'après un geste comprise (`coursesDeLecture.test.ts`, COURSES-Q1) → « LES COURSES DE
  LECTURE DES ÉCRANS ». `AuthContext` ne pose plus la réponse de `getSession` après un événement (COURSES-Q2), ne relit les rôles qu'au changement d'IDENTIFIANT → « UN RETOUR
  SUR L'ONGLET RECHARGEAIT ». Banque : un seul verrou de rapprochement (`ecritureEnCours`) → « LE VOLET A OUVERT UNE
  COURSE ».
- **Une recherche filtre l'affichage, jamais un total ni un export** (`recherchesEtTotaux.test.ts`). Un état qui porte
  un sous-ensemble le dit dans son nom → « Un nom qui ment sur son filtre ». Un point de Checklist vérifie que sa cible
  peut MONTRER ce qu'il compte → « Un rapprochement qui hésite dit un symptôme ».
- **Un calcul refait pour chaque mouvement du relevé se mesure** sur un relevé fictif de 3 000 mouvements libres : ce
  qui parcourt le relevé ne se joue qu'après les signaux bon marché, qui ne font que filtrer → « LES CANDIDATS DU
  RELEVÉ ». Un groupe se complète en place (`push`), jamais `[...(m.get(k) ?? []), x]` → « CHARGE-Q2 ».
- **Un écran de saisie ne choisit pas l'exercice** à la place du cabinet ; un champ devenu sans objet est remis à zéro
  dans la même écriture. **Un lot parallèle réserve l'empreinte** dans un `Set` avant toute attente, partagé par TOUS
  les lots de l'écran (`ClientUpload`, un `useRef`), libérée à la fin du dépôt, réussi ou non (`lib/depot.ts`) → « LE
  MÊME FICHIER DÉPOSÉ DEUX FOIS ENTRE DEUX LOTS ».
- **Un constructeur de requête n'est pas une promesse** : un module l'ATTEND, et une requête qui lève tombe du côté
  signalé. Les points de la Vue d'ensemble se calculent dans `lib/pointsDeLaChecklist.ts` et se lisent par
  `lib/checklistLecture.ts`, un point écrit `{ id: '…', …, severite: '…' }` (lu comme texte par deux tests) → « L'ÉCRAN
  DE LA RÉVISION ».

- **Sept réponses du cabinet du 20/12/2026, écrites** : la bulle de l'assistant s'efface pendant le défilement (`lib/bulleAuDefilement.ts`, ASSIST-BULLE-Q1 (B)) ; la balance reprise propose la première année tenue (`exerciceProposeALaReprise`, BAL-EXERCICE-Q1 (A)) ; « Mes derniers envois » d'un accès « Dossier » dit « les dernières pièces de ton dossier » (DEMO-ENVOIS-Q1 (B)) ; « Régler par la caisse » ne s'offre plus sur une pièce que le relevé règle (`regleeParLeReleve`, FICHE-CAISSE-Q1 (A)) ; la part non déductible s'ouvre sur « — choisir — » (`jugerLaPart`, PND-RAISON-Q1 (A)) ; le crédit reporté et le remboursement de la CA3 positifs (TVA-SIGNE-Q1 (A)) ; les amortissements à réintégrer d'un véhicule sous `ChampNombre` (VEH-AMORT-Q1 (A), plus aucun analyseur de module) ; VUE-SEV-Q1 (A) écrite sur VUE-SEV-Q2 (A) : la Vue d'ensemble monte le crochet de Clôture, ses lectures partagées, et la tuile « Anomalies » compte les préalables bloquants de l'exercice affiché (`lib/tuileDesAnomalies.ts` ; « … » avant leur retour, « — » sur une lecture partielle, sous « Toutes » jamais « bloque ») → « 20/12/2026 — SEPT RÉPONSES DU CABINET ÉCRITES », « 22/12/2026 — VUE-SEV-Q2 (A) ».

### Comptabilité

- **Le tiers d'une pièce « autre » d'un dossier de santé part au FEC** (EcritureLib ; CompAuxLib en engagement ; piste, ACD, Quadra, TRA, délimité) — établi (`tiersDesPiecesEnSante.test.ts`) ; tu depuis le 25/12/2026 (PATIENT-FEC-Q1 (A), `TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU` levé, `lib/tiersDesPiecesEnSante.ts`, `pieceAuxEcritures`, les quatre écrans branchés, `tiersDesPiecesEnSanteAppelants.test.ts`), sans migration ; un exercice validé garde son FEC figé, une ligne déjà au brouillon son libellé jusqu'à « Régénérer » ; un achat garde son tiers → « PATIENT-FEC-Q1 : LE TIERS D'UNE PIÈCE « AUTRE » EN SANTÉ ».
  Ce libellé d'hier se dit et s'offre à « Régénérer » (PATIENT-FEC-Q2 (A), `lib/libellesARegenererEnSante.ts`, levé le 28/12/2026). En production depuis le 29/12/2026, drapeaux levés : les deux refus du virement
  groupé sans tiers (PATIENT-SQL-Q1, la n° 140 `refus_sans_tiers`, 343, collée, `REFUS_SANS_TIERS_EN_BASE`) → « 25/12/2026 — PATIENT-FEC-Q2 ET PATIENT-SQL-Q1, PRÉPARÉS » ;
  les quatorze refus de six fonctions qui nomment le fichier d'une pièce, sa date et son TTC à la place (PATIENTSQL-Q2, la n° 141 `refus_sans_nom_de_fichier`, 345, par l'outil, `REFUS_SANS_NOM_DE_FICHIER_EN_BASE`, `lib/pieceSansNomDeFichier.ts`), et la facture reprise nommée par sa date et son montant (la n° 205, 346, ci-dessous) → « 25/12/2026 — PATIENTSQL-Q2 : LA PRÉPARÉE 141 », « 29/12/2026 — NEUF MIGRATIONS EN PRODUCTION (343 À 351) ET LA CATÉGORIE DES INDEMNITÉS JOURNALIÈRES ».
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
  plan) et il se compte à part ; un mouvement libre qu'une vente facturée attend peut-être (ses candidats,
  `candidatsDuMouvement`) n'entre dans aucun lot non plus, et le lot des règles le dit « à rapprocher » ; l'exemplaire d'une
  facture source (G4) n'est la paire, le candidat ni le justificatif d'aucun mouvement, et une pièce de vente que G3
  refuserait ne se valide dans aucun lot (`lib/lotsDeLaJumelleInversee.ts`, paramètres obligatoires) → « LES RÈGLES
  D'AFFECTATION PROPOSENT », « UN VIREMENT PERSONNEL S'ÉCRIT », « UNE ÉCHÉANCE D'EMPRUNT S'ÉCRIT », « UN MOUVEMENT SE
  VENTILE », « UN VIREMENT RÈGLE PLUSIEURS PIÈCES », « UNE RECETTE DU RELEVÉ D'UN DOSSIER ASSUJETTI », « UNE ÉCHÉANCE DE
  COTISATION RAPPROCHÉE », « UN MOUVEMENT DU RELEVÉ S'ÉCRIT SUR UN COMPTE DE BILAN », « LES FONCTIONS DU RELEVÉ NE
  TOUCHENT QUE LES LIGNES PROPRES AU MOUVEMENT », « LE RELEVÉ RECONNAÎT LES MOUVEMENTS DES VENTES FACTURÉES », « LES
  LOTS DU RELEVÉ ÉCARTENT LES MOUVEMENTS DES VENTES FACTURÉES », « LA FICHE D'UN CRÉDIT CLASSE, RETIRE ET RATTACHE LES
  ENCAISSEMENTS D'UNE FACTURE », « LA FICHE D'UN DÉBIT : L'IMPAYÉ ET LA SOMME RENDUE », « LES CANDIDATS DU RELEVÉ », « LES
  LOTS ET LE RELEVÉ ÉCARTENT L'EXEMPLAIRE D'UNE FACTURE SOURCE ».
- **Une cotisation payée depuis le compte PERSONNEL** est un apport (PCG art. 1211-10), face au compte du dirigeant, à
  la date saisie, jamais proposée ; un mouvement OU le compte personnel, jamais les deux → « UNE ÉCHÉANCE PAYÉE DEPUIS
  LE COMPTE PERSONNEL S'ÉCRIT ». Les écritures d'inventaire suivent la même règle → « LES DOTATIONS AUX AMORTISSEMENTS
  S'ÉCRIVENT », « L'ACQUISITION D'UN BIEN S'ÉCRIT », « LE FORFAIT KILOMÉTRIQUE S'ÉCRIT », « UNE NOTE DE FRAIS EN
  TRÉSORERIE » ; la 2035 se calcule depuis les sources et se compare aux écritures → « LA 2035 SE COMPARE AUX
  ÉCRITURES ».
- **En trésorerie, « Générer » n'écrit pas une pièce validée qu'aucun paiement ne règle** (`attendSonPaiement`, DEMO2-Q4 (A)) :
  dite sous le bouton et dans le bilan du geste, retenue à la validation (`pieces-en-attente-de-paiement`), dite par la
  concordance (`piece_sans_paiement`), écrite entière à la génération qui suit son paiement ; ni la note de frais face à
  l'exploitant, ni la pièce citée d'une reprise, ni une pièce payée en partie, ni l'engagement → « DEMO2-Q4 (A) : « GÉNÉRER »
  N'ÉCRIT PLUS UNE PIÈCE QU'AUCUN PAIEMENT NE RÈGLE ». Un rapprochement annulé et « Régénérer » retirent l'écriture d'une pièce que plus
  aucun paiement ne règle (jugée par son type d'abord, `ecritureRedateeSansPaiement` : seule la note de frais de l'exploitant est redatée), dit avant le clic, et la Vue d'ensemble les compte en attention (GEN-Q3, GEN-Q4 (A)) → « GEN-Q3 (A) ET GEN-Q4 (A) ».
- **En trésorerie, la note de frais de l'exploitant ne justifie aucun mouvement** (`lib/noteDeFraisEnTresorerie.ts`) : ni
  proposée, ni au choix, ni dans un lot, refusée au rapprochement ; son remboursement se propose en virement personnel et
  retient le lot dans les 92 jours qui suivent la note, 7 avant (NDF-Q1 (A), → « NDF-Q1 : LE REMBOURSEMENT D'UNE NOTE »), et un
  ancien rapprochement se dit en attention (`notes-de-frais-rapprochees`). Une note de B7 approuvée ou remboursée : la section
  du cabinet dit le type de son justificatif (l'exploitant en « Note de frais », un salarié en « Achat », compté à son
  remboursement), proposé d'après la case « Achats » pour une note saisie pour soi, et signale une pièce rangée autrement, sans
  rien écrire (`lib/notesDeFraisEnComptabilite.ts`, lot L3 ; L3-Q1 à Q3 tranchées (A) le 27/11/2026 : une pièce rangée autrement est
  aussi une attention de la Vue d'ensemble et des préalables, `justificatifs-de-notes-a-ranger`, par le même calcul, la correction
  dans la fiche de la pièce) → « L3 : LA NOTE DU DIRIGEANT AU COMPTE DE L'EXPLOITANT », « RA253-Q3, ELQ8Q1-Q2 ET L3-Q3 ». **Une charge que la 2035 ne déduit pas, reconnue à ses mots, se dit en attention** (amendes, BNC-048 ; assurance-vie, BNC-066, `lib/assurancesVieEnCharge.ts`, ASSVIE-Q1 ; impôt personnel, NOT-084, `lib/impotsPersonnelsEnCharge.ts`, jamais « DGFIP » seul ni les salaires, IMPPERS-Q1) → « BNC-066 », « NOT-084 » (comparaison n° 8).
  **Un compte de charge ou de produit alimente une
  seule ligne de la 2035 par exercice** : sinon une attention (`comptes-sur-plusieurs-postes`, `lib/unCompteUnPoste.ts`, écritures libres comprises, lues en entier, REL2035-Q3 (A)) → « L1 :
  LA NOTE DE FRAIS REMBOURSÉE EN VIREMENT PERSONNEL, ET UN COMPTE POUR UN SEUL POSTE ».
- **La caisse d'un BNC** (ligne 26.6, MVP-D2) : `lib/caisse.ts` juge les saisies, une caisse bornée par son ouverture ;
  un dossier tient une caisse dès que sa reprise ou son relevé la portent, un dossier basculé aussi dès que les espèces
  d'une facture source y entrent (C6-Q1), et la fenêtre des encaissements juge la caisse avant le clic ; l'écran n'offre
  pas d'espèces sur un crédit, et la garde des encaissements le refuse (`especes_sans_mouvement`) ; une pièce se règle
  par la caisse (C8) — `PaiementDePiece` est une union, le relevé ou la caisse, quatrième paramètre obligatoire de
  `paiementsDesPieces`, la contrepartie au compte de la caisse du plan ; la fiche d'une pièce dit « Payée en espèces » à
  part de « Rapprochée », `caisse-a-reprendre` compte la contrepartie d'un paiement, une caisse lue en partie retient
  « Associer » ; la pièce à valider qu'un paiement cite retient la validation (le filet
  `validation_des_paiements_par_la_caisse`), un paiement qui laisserait la pièce à quelques centimes se refuse (C9-Q1),
  une pièce payée ne part d'aucune sélection, et la fiche d'un mouvement ne classe pas sur la caisse un mouvement
  d'avant l'ouverture ; l'assistant lit ces paiements sans drapeau (C13) et met une ligne de caisse au modèle sous son
  genre, sa date et son montant, jamais un libellé (C5) ; le droit « Caisse » d'un accès (C10, C11) et « Ma caisse »
  (C12a, C12b) suivent les règles de l'espace client → « LA CAISSE : LE PAIEMENT D'UNE PIÈCE PAR LA CAISSE, DANS LES
  MOTEURS (C9A, LIGNE 26.6) », « LA CAISSE : LA RELECTURE DE C8 ET C9, ET SES CORRECTIONS », « LA CAISSE : LE
  RESSERREMENT (C6, LIGNE 26.6) », « LA CAISSE : LE DROIT « CAISSE » À L'ÉCRAN DU CABINET (C11, LIGNE 26.6) ».
- **La pièce payée par un second compte au 512 propre s'écrit** (VALID-RAPP-Q3, établi le 25/12/2026) : la garde des lignes de pièce (PC4) refusait sa ligne de banque, « Générer » retenu pour tout le dossier ; la n° 76 `banque_propre_des_pieces`, en production depuis le 25/12/2026 (336, par l'outil), admet le compte de `compte_de_banque_du_mouvement` du mouvement cité (`banquePropreDesPieces.sql`) ; `lib/refusDeLaBanquePropre.ts` reste, sa phrase vraie de nouveau si son retour se joue (son sort au cabinet). `pieces-a-valider` compte aussi la pièce à valider qu'un mouvement de l'exercice paie, quelle que soit sa date (VALID-RAPP-Q2, écran seul) → « 25/12/2026 — LA PIÈCE PAYÉE PAR UN SECOND COMPTE AU 512 PROPRE NE S'ÉCRIVAIT PAS », « 25/12/2026 — TROIS MIGRATIONS EN PRODUCTION (335 À 337) ».
- **La validation retient le mouvement rapproché d'une pièce sans sa ligne de banque** (VALID-RAPP-Q1, 25/12/2026) : la n° 75 `rapprochements_des_pieces_a_la_validation`, un filet différé à part, en production depuis le 25/12/2026 (337, par l'outil, après la 76 ; son retour, à coller, avant celui de la 76) ; elle écarte la pièce d'un bien repris ; les autres préalables d'écritures périmées restent à l'écran seul ; un bien repris dont la pièce est rapprochée d'un mouvement d'après l'ouverture se dit en avertissement (`biens-repris-payes-apres-l-ouverture`, `lib/biensReprisPayesApresLOuverture.ts`, BIENREPRIS-Q1 (C) ci-dessous) ; en engagement, une pièce validée de l'exercice dont la catégorie est sans compte retient la validation (`comptes-manquants-retenus`, VALID-RAPP-Q4 (A), écran seul) → « 25/12/2026 — LES PRÉALABLES DE LA VALIDATION QUE LA BASE NE TIENT PAS ».
- **Le paiement de la dette reprise d'un bien repris** (BIENREPRIS-Q1 (C)) : la n° 131 `paiement_de_la_dette_reprise`, en production depuis le 29/12/2026 (344, collée ; elle reprend le filet de la 75 sur son corps de production, a8eb3128… ; son retour, à coller, avant celui de la 75, qui refuse tant qu'elle est en base) écrit, d'un geste de la fiche du mouvement, le débit du compte du rôle `fournisseurs_immobilisations` et le crédit du 512, jusqu'à la dette de la balance reprise à ce compte, et retient la validation sans lui, ou quand le payé au 31 décembre sort de cette dette (une balance redéposée après le paiement) ; `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU` levé : le geste, les préalables devenus bloquants (`…-retenus`, `paiements-hors-de-la-dette-reprise`) et le FEC (BQ, « Opération de bilan ») ; l'assistant ne le lit pas → « 25/12/2026 — BIENREPRIS-Q1 (C) ET VALID-RAPP-Q4 (A) », « 25/12/2026 — RELECTURE ADVERSE DE LA 131 », « 29/12/2026 — NEUF MIGRATIONS EN PRODUCTION (343 À 351) ET LA CATÉGORIE DES INDEMNITÉS JOURNALIÈRES ».
- **Le lot du 28/12/2026, sur les réponses du cabinet des 27 et 28/12** (rien appliqué ni déployé par lui) : le tarif de l'assistant au profil européen (3,30 $ et 16,50 $ par million, ASSIST-TARIF-Q1 (A), liste de prix publique d'AWS) ; à la réception, une panne passagère de la lecture ou du compteur ne dépose rien et l'e-mail se rejoue (RECEP-PASSAGER-Q1 (A)) ; une pièce qui n'imprime que son TTC en confiance « moyenne » (TTCSEUL-Q1 (A)) ; « Relancée le … (issue inconnue) » (MAIL-ISSUE-Q2 (A)) ; un solde de clôture daté après le jour de l'import ramené à ce jour, OFX compris (IMPORT-FUTUR-Q2 et Q3 (A)) ; une facture ou un avoir daté de plus de sept jours avant le jour, ou d'une année antérieure, dit sans refus (FACT-ANTIDATE-Q1 (B), Q2 (A), `lib/dateDEmissionPassee.ts`) ; la période d'e-reporting à cheval sur un changement de régime montrée sans geste (EREP-COUV-Q1 (A)) ; l'attention `indemnites-journalieres-en-gains-divers` (IJ-GAINS-Q1 (A) ; la catégorie commune « Indemnités journalières » collée le 29/12/2026, IJ-GAINS-Q2 (A)) ; la CARMF estimée sans attendre la case de la dispense (CARMF-DISPENSE-Q1, Q2 (A)) ; la TVA non lue d'une pièce alignée tirée de l'écart du document (ALIGN-HT-Q1 (A)) ; une règle « Toujours ignorer » dit la part des justificatifs en face (REGLEIGNORE-Q2 (A)) ; le texte lu suit le fichier remplacé (PIECE-TEXTE-Q1 (A)). En production depuis le 29/12/2026 (collées) : la 128 étendue à l'import sans contrôle (IMPORT-COMPTE-Q2 (A), reprise par lot, RETRAITIMPORT-Q6 (A), 348), la 142 `bien_repris_apres_la_validation` (BIENREPRIS2-Q1 (B), 347, `BIEN_REPRIS_APRES_LA_VALIDATION_PREVU` encore baissé, l'écriture d'une sortie, la concordance et la jumelle de l'assistant prêtes derrière lui), la 192 `reunion_des_echeances_de_cotisation` (COURSES3-Q1 (A), 350, `REUNION_DES_ECHEANCES_EN_BASE_PREVUE` levé). Neuf fonctions redéployées le 28/12/2026 au commit `ef90c6ae`, par leur ligne d'import, `receive-email` (v40) avant `extract-piece` (v62), puis `agent-comptable` v81, `taux-change-bce` v8, `plateforme-agreee` v25, `create-client-access` v27, `create-team-member` v19, `send-email` v26, `evaluer-extraction` v14 → « 28/12/2026 — LE LOT DES RÉPONSES DU 27 ET DU 28 ». La suite du même jour : la 128 par lot relue en adversaire, sans défaut (un import sans contrôle désigné par `lignes_bancaires.created_at`) ; la 205 `refus_sans_numero_de_reprise` (APRÈS la 141, `REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE`, `lib/factureRepriseSansSonNumero.ts`), en production depuis le 29/12/2026 (346, par l'outil), son drapeau levé ; l'attention `cumuls-apres-la-validation-en-ecart` (BIENREPRIS4-Q1 (A), derrière le drapeau de la 142) ; la 69 répétée à 340, son bloc sous la version 20261224200000 → « 28/12/2026 — LA SUITE DU LOT ». La 191 `empreinte_du_fichier_d_un_releve` (BANQUENEUF4-Q1 (A)) et la 204 `refus_sans_nom_de_contact` en production depuis le 28/12/2026 (341, 342, par l'outil), drapeaux levés (`EMPREINTE_DU_RELEVE_PREVUE`, `REFUS_SANS_NOM_DE_CONTACT_EN_BASE`) → « 28/12/2026 — LES 191 ET 204 EN PRODUCTION (341, 342) ». Les réponses du 28/12 au soir : la 215 `retrait_d_une_echeance_de_cotisation` (COURSES3-Q2 (A), « Retirer » sur la version lue, en production depuis le 29/12/2026, 352, collée, `RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU` levé, `lib/retraitDUneEcheanceEnBase.ts`) et la 216 `refus_sans_numero_des_reprises` (PATIENTSQL-Q5 (A), onze refus, en production depuis le 29/12/2026, 351, collée, `REFUS_SANS_NUMERO_DES_REPRISES_EN_BASE` levé) ; `receive-email` ne dépose plus sans lecture une pièce jointe que le temps restant ne permet pas de lire (RECEP-BUDGET-Q1 (A), à redéployer) ; les dix relectures `setX(await …)` sous leur numéro (COURSES-SETAWAIT-Q1 (A)) ; un dossier conservé ne reçoit ni pièce, ni écriture, ni accès client, la base faisant foi (INAL5R-Q2 (A)) → « 28/12/2026 — LES RÉPONSES DU SOIR ». Le 29/12/2026 : `agent-comptable` redéployé (v82, au commit `46ff5cc3`, la jumelle du solde d'ouverture levée) ; préparées, à coller dans cet ordre, la 217 `refus_sans_numero_des_avoirs_de_reprise` (PATIENTSQL-Q6 (A), accord donné, `REFUS_SANS_NUMERO_DES_AVOIRS_DE_REPRISE_EN_BASE` baissé) puis la 218 `refus_sans_numero_au_plafond_d_un_avoir` (PATIENTSQL-Q7 (A), le plafond d'un avoir nomme une reprise par sa date et son TTC, `REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE` baissé) ; les autres refus qui citent ce numéro relevés (PATIENTSQL-Q8 ouverte) → « 29/12/2026 — PATIENTSQL-Q7 : LA PRÉPARÉE 218 ».
- **Une pièce que le relevé règle ne se paie pas par la caisse** (COURSES2-Q1, 25/12/2026) : « Mes pièces » le tait sous « Achats » et « Dossier » (`lib/especesSurUnePieceRegleeParLeReleve.ts`, lecture ratée côté fermé) ; la n° 74 `caisse_hors_des_pieces_reglees_par_le_releve` le refuse en base (23514 ; une pièce validée au-delà de son reste, 22023), en production depuis le 27/12/2026 (338, par l'outil, CAISSE74-migration), `CAISSE_HORS_DES_PIECES_REGLEES_EN_BASE` levé ; les courses de deux sessions établies par `coursesADeuxSessions.sql` → « LA CAISSE NE RÈGLE PLUS UNE PIÈCE QUE LE RELEVÉ RÈGLE DÉJÀ », « 27/12/2026 — LA 74 EN PRODUCTION (338) ».
- **En production le 28/12/2026 (339, 340, par l'outil)** : la n° 119 `reprise_d_acompte_differee` (REPRISEACOMPTE-migration (A) : la clé de la reprise d'un acompte vérifiée à la fin de la transaction, un dossier qui porte un acompte et sa finale se supprime) et la n° 122 `courses_de_la_chronologie_et_des_demandes` (COURSES122-migration (A) : un verrou par dossier à la validation d'une facture, la demande lue sous verrou à la réponse du client) ; sans drapeau. Sous le mode automatique de la session, son garde-fou peut refuser `apply_migration` malgré l'accord : ne rien contourner, le cabinet colle ou quitte ce mode le temps de l'appel → « 28/12/2026 — LES 119 ET 122 EN PRODUCTION (339, 340) ».
- **Les échéances proposées d'un avis se choisissent ligne par ligne** (`lib/selectionDesEcheancesProposees.ts`, 25/12/2026) : toutes cochées d'emblée, la ligne égale au centime à la somme des autres décochée et dite, celle d'un exercice validé décochée et grisée ; le bouton dit ce qui part ; le sort et les remplacements jugés sur la seule sélection → « UNE CASE PAR ÉCHÉANCE PROPOSÉE D'UN AVIS DE COTISATION ».
- **Une échéance de cotisation se modifie et se réunit** (`lib/gestesDesEcheances.ts`, COT-Q1 et Q3, confirmées le
  04/11/2026) : la mise à jour retient la version lue ; rapprochée, le rapprochement reste et son écriture se réécrit
  dans le geste ; « Réunir » porte la gardée à la somme PUIS retire l'autre, un échec entre les deux se dit
  « inachevée », sa retirée hors de toute autre réunion ; « Écrire », « Modifier », « Retirer » et « Réunir » relisent d'abord le
  rapprochement de l'échéance et ne partent que s'il est celui qu'ils ont lu (`rapprocher_cotisation` le rétablirait). Une échéance
  datée d'un exercice validé qu'un rapprochement ferait ou déferait changer d'exercice de compte se dit, jamais refusée, sur sa ligne
  et dans la fiche du mouvement avant « Associer » ou « Annuler le rapprochement » (`avisDuChangementDExercice` sur
  `exercicesDesEcheances`, COTISR-Q1 (B)) → « COTISR-Q1 DANS LA FICHE D'UN MOUVEMENT ». Un mouvement
  classé par une catégorie au poste « Cotisations sociales personnelles », que plus rien ne
  propose, retient la validation (`cotisations-classees-par-categorie`, COT-Q2) ; une échéance datée d'un exercice validé qu'un
  rapprochement fait ou défait changerait d'exercice de compte le dit sur sa ligne, sans refus (`avisDuChangementDExercice`,
  COTISR-Q1 (B)) → « LES COTISATIONS : RÉUNIR, MODIFIER, ET LE PRÉLÈVEMENT CLASSÉ PAR UNE CATÉGORIE (COT-Q1 À Q3) ».
- **La sortie d'un bien du registre** (conception 63) : module, table, écran (`SortieDUnBien`) et 2035 (`sorties`, dernier paramètre obligatoire :
  CH à la veille, CB ou CK), en production depuis le 07/12/2026 (301, la n° 26) et ses écritures depuis le 10/12/2026 (312 à 314),
  `SORTIE_D_IMMOBILISATION_PREVUE` et `ECRITURES_DES_SORTIES_PREVUES` levés ; SORTIE-Q1 à Q10 tranchées ; l'exonération de l'art. 151 septies
  gardée avec la sortie, en CL dont CQ et en DE, de plein droit, la case cochée d'emblée au taux proposé, une exonération non retenue en attention
  (`exonerations-non-retenues`, SORTIE2-Q1 (B), SORTIE2Q1-Q2 (A)) ; `sorties-a-reprendre` retient la validation ; 657, 757 et 462 de l'ANC 2022-06,
  le complément de dotation dans l'écriture de la sortie (`lib/ecrituresDeLaSortie.ts`), rôles aux rangs 700 à 720 ; en trésorerie, le prix encaissé au relevé, au compte des produits des cessions sans poste, est un classement à lui, ni recette ni exclusion, accepté en entier jusqu'au total des prix des cessions de l'exercice, retenu en entier au-delà (`lib/prixDeCessionEncaisse.ts`, CONC-SORTIE-Q1 (A), 13/12/2026 ; Q2 à Q4 ouvertes) → « LA SORTIE D'UNE IMMOBILISATION »,
  « LES ÉCRITURES DE LA SORTIE D'UNE IMMOBILISATION », « SORTIE2Q1-Q2, OEC9Q2-Q1 ET COTIS6Q1-Q1 », « 10/12/2026 — TROIS MIGRATIONS EN PRODUCTION (312 À 314) », « CONC-SORTIE-Q1 (A) ».
  Pour un dossier repris, les recettes (case AD) des deux années d'avant la première année tenue se saisissent pour ce seul calcul (SORTIE151-Q1 (A),
  la n° 68 `recettes_d_avant_la_reprise`, préparée : au cabinet seul, une 2035 validée l'emportant, gelées avec les exercices qui les lisent ;
  `RECETTES_D_AVANT_LA_REPRISE_PREVUES` baissé : la section de l'onglet Immobilisations, la lecture, le plan de sauvegarde) → « PRAT-OFX-Q1, MAIL-REPONSE-Q2, PAGES-Q3 ET SORTIE151-Q1 ».
- **Un bien acquis avant l'ouverture s'inscrit sans pièce** (« Ajouter un bien repris », `bienReprisSansPiece`, IMMO-Q2,
  confirmée le 04/11/2026) : aucune acquisition écrite, ses dotations si, et `immobilisationSansJustificatif` prend
  l'ouverture ; les candidates ne sont que des achats, hors des postes qui ne rangent jamais un bien
  (`achatsAImmobiliser`) ; la reprise se confronte au registre, compte par compte, en attention (IMMO-Q1) ; sous le
  barème, la catégorie « Carburant / déplacements » se dit (`carburant-sous-bareme`, VEH-Q1) → « LES IMMOBILISATIONS ET
  LE VÉHICULE : LE BIEN REPRIS, LA REPRISE CONFRONTÉE AU REGISTRE, LE CARBURANT SOUS LE BARÈME (IMMO-Q1, IMMO-Q2,
  VEH-Q1) ». **Le cumul repris d'un bien** (EXP58-Q5, en production depuis le 19/11/2026 (242, collée), `CUMUL_REPRIS_PREVU` levé dans l'application et l'assistant) :
  l'ancien tableau au 31/12 de la reprise, le plan continué depuis lui → « EXP58-Q5 : LE CUMUL REPRIS D'UN BIEN », « EXP58-Q5 EN PRODUCTION ».
- **Le seuil du micro-BNC retranche les débours et les rétrocessions**, comptés comme AB et AC (`lib/deboursEtRetrocessions.ts`, MIC-015) ; deux
  attentions sans chiffre changé : `indemnites-journalieres-a-verifier` (NOT-075) et `terrains-amortis` (AMT-003) → « MIC-015, NOT-075 ET AMT-003 ».
- **La validation confronte la banque au relevé** (MVPD7-Q2 à Q5, confirmées le 04/11/2026) : sans balance reprise, un
  premier relevé parti d'un solde la bloque (`ouverture-sans-reprise`) ; un 512 qui diffère du relevé du 31/12 avertit
  (`banque-au-releve`, `lib/releveAuTrenteEtUn.ts`, la règle de la preuve de la Révision), et retient quand un relevé contrôlé cohérent finit le 31/12 sur chaque compte (`banque-au-releve-retenue`, VALID-BANQUE-Q1, règle d'écran, `BANQUE_AU_RELEVE_BLOQUANTE_PREVUE` levé le 19/12/2026 ; ni un relevé suivant qui dit un autre solde du 31, ni l'écart que des mouvements à traiter expliquent ; son remède nomme le retrait sous `REMEDE_DU_RELEVE_PREVU` seul, sinon « Ne pas comptabiliser », `lib/motsDuGesteIgnorer.ts`, et dit l'autre cause de l'écart) → « NEUVIÈME VAGUE » ; un relevé de l'exercice qui ne tient plus retient (`releves-qui-ne-tiennent-plus-retenus`, VALID-RELEVE-Q1), derrière `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU`, levé le 25/12/2026 sur VALID-RELEVE-Q2 (A) (`lib/relevesRetenusParLeRemede.ts` : seul retient le relevé dont la carte offre un retrait, les autres en avertissement `releves-qui-ne-tiennent-plus-sans-geste` ; `useClotureDuDossier.ts` lit les citations drapeau levé seul, `citationsDuRemede` obligatoire) → « VALID-RELEVE-Q2 (A) : LA LECTURE DES CITATIONS BRANCHÉE » → « 24/12/2026 — VALID-RELEVE-Q1 PAS LEVÉE : POURQUOI » ; la carte et la confirmation
  disaient l'exercice figé sans les quatre champs, le drapeau baissé (levé le 04/12/2026 : plus rien à dire, 2025 de la démonstration reste à 18) ; Clôture rappelle le relevé de janvier suivant ;
  le mois en double avertit → « LA VALIDATION : LA BANQUE CONFRONTÉE AU RELEVÉ, LE FEC DIT AVANT LE CLIC, LE RELEVÉ
  SUIVANT, LE MOIS EN DOUBLE EN AVERTISSEMENT (MVPD7-Q2 À Q5) ». Sauf MCBR-Q2 (A) : un compte au 512 propre dès le 1er janvier suivant,
  ce que son éclatement refuserait retient (`ouverture-suivante-retenue`, `refusDeLOuvertureSuivante` ; le filet différé en base,
  `ouverture_suivante_a_la_validation`, en production depuis le 27/11/2026, 261) → « MCBR-Q2 », « SECU4-Q1 ET MCBR-Q2 EN PRODUCTION (260, 261) ».
  La fiche des comptes avertit avant le clic, jamais ne refuse, d'un compte ouvert dans le dernier exercice validé et au 512 propre au lendemain : son solde de ce 31/12 n'est dans aucun compte (`avertissementDuSoldeHorsDesComptes`, MCBR2-Q1 (A)).
- **Un chèque passé au relevé du 1er au 15 janvier se dit** (BNC-027, BNC-136) : en trésorerie, il compte à sa date de remise, l'application
  à celle du relevé ; `cheques-du-passage-d-annee`, une attention de la Vue d'ensemble, sous l'exercice précédent non validé, le mode posé
  d'abord, sinon le libellé (`lib/chequesDuPassageDAnnee.ts`) → « LES CHÈQUES DU PASSAGE D'ANNÉE ».
- **Le blanchissage à domicile s'évalue et se trace** (BNC-067) : pièces × semaines × tarif du blanchisseur (`lib/blanchissageADomicile.ts`) ;
  l'évaluation ne fait que remplir l'écriture libre (charge sous BM, apport de l'exploitant, la trace pour motif, jamais au FEC), sans
  table ; le poste à confirmer (BLANCH-Q1) → « LE BLANCHISSAGE À DOMICILE ÉVALUÉ ET TRACÉ ».
- **La franchise en base au-delà des seuils de l'art. 293 B se dit en attention** (`lib/seuilsDeLaFranchise.ts` ; 2027 aux seuils de 2026, la recodification à droit constant ; l'année du début, les seuils ajustés aux jours d'activité, TVA-187 ; le seuil majoré passé, le jour et les recettes encaissées depuis, jamais la TVA due, TVA-181 ; les crédits associés à l'assurance maladie et les pièces qu'ils paient hors du cumul, des soins exonérés, TVA-186 en partie, `lib/soinsRemboursesDeLaFranchise.ts`) → « LE DÉPASSEMENT DES SEUILS DE LA FRANCHISE EN BASE », « TVA-180 ET TVA-187 », « TVA-181 ET TVA-182 », « TVA-186, EN PARTIE ».
  Par nature de recette (TVA4-Q1 (A), TVA3-Q1 (A)) : la 39 `natures_de_recette_et_seuils_propres` en production depuis le 08/12/2026 (307, par l'outil, TVA4Q1-migration (B) ; la case « profession à seuils propres » d'un dossier et la nature `exoneree` ou `activite_propre` d'une catégorie, deux tables au cabinet seul), `lib/franchiseParNature.ts`, `NATURES_ET_SEUILS_PROPRES_PREVUS` levé : les exonérées hors du cumul (art. 293 D, I), les seuils du I bis par colonne, la franchise cessant au premier plafond passé (BOI-TVA-DECLA-40-20, § 20, § 60), 2025 non jugée ; sous le même drapeau, la lecture (`lib/naturesDeRecetteLecture.ts`), le plan de sauvegarde (`restauration.sql` compris), l'écran (la case dans l'onglet TVA, `SeuilsPropresDeLaFranchise.tsx` ; la nature sous la carte des catégories, `NaturesDeRecette.tsx`, une catégorie de recette seule, « activité propre » avec la case) et le point de la Vue d'ensemble (`lib/franchiseParNatureLecture.ts` ; baissé, celui d'hier à l'octet) ; TVA4Q1-migration (B), appliquée et levée dans la même séance ; TVA4Q1-Q1 à Q4 (A), la réserve des recettes sans catégorie dite (`RESERVE_DES_RECETTES_SANS_CATEGORIE`) → « TVA4-Q1 ET TVA3-Q1 : LES NATURES DE RECETTE ET LES SEUILS PROPRES ».
  La nature « taxable » d'une recette d'un exonéré (TVACMP-Q1 (A)) : la 43 `nature_taxable_des_recettes` en production depuis le 10/12/2026 (310, collée, TVACMPQ1-migration (A)), `NATURE_TAXABLE_PREVUE` levé : offerte dans un dossier exonéré seul, règle d'écran ; le seuil passé, la TVA due sur les seules recettes taxables, les soins restant exonérés ; les seuils généraux de l'art. 293 B, I, la case « seuils propres » non lue, dit ; ventes facturées et écritures libres hors du cumul, dit (TVACMPQ1-Q1 à Q4 (A)) → « TVACMP-Q1 (A) : LA NATURE « TAXABLE » D'UNE RECETTE (PRÉPARÉE 43) », « 10/12/2026 — DEUX MIGRATIONS EN PRODUCTION (310, 311) ».
- **L'autoliquidation d'un service acheté hors de France et la TVA exclue du droit à déduction se disent en attention** (TVACMP-Q2 (B), Q3 (B)) : `autoliquidation-hors-de-france` (`lib/autoliquidationHorsDeFrance.ts`, un dossier exonéré ou en franchise, la fiche hors de France, la TVA au taux normal supposé, dit comme une hypothèse, TVACMP2-Q1 (A), rien écrit) ; `tva-exclue-du-droit-a-deduction` (`lib/tvaExclueDuDroitADeduction.ts`, un redevable, la catégorie ou les mots, la liste gardée telle quelle, TVACMP3-Q1 (A), la CA3 inchangée) → « TVACMP-Q2 (B) ET TVACMP-Q3 (B) ».
- **Le modèle comptable** se règle tant que le brouillon est vide → « LA COMPTABILITÉ D'ENGAGEMENT » ; le lettrage se
  DÉDUIT du rapprochement → « LE LETTRAGE SE DÉDUIT DU RAPPROCHEMENT ». **Ouverture** : une balance reprise contrôlée, équilibrée au centime en centimes entiers, sans tolérance (BAL-REPRISE-CENTIME (A)),
  devient les à-nouveaux, une fois ; ensuite seulement après validation du précédent (`soldes_reportes`) → « LA
  VALIDATION D'UN EXERCICE ÉCRIT L'OUVERTURE » ; la reprise ne range que la banque, le 44566 et le 44571, et le dit
  (`compteQueLApplicationEcrit`) → « UNE BALANCE REPRISE DEVIENT LES À-NOUVEAUX ».
- **Un contrôle qui part d'un côté d'une relation ne voit pas l'autre** → « Un contrôle qui part d'un côté d'une
  relation ».
- **Le 512 du principal partagé au 31 décembre retient la validation** (MCBR2-Q2 (A)) : un second compte non clos s'y écrit ? Chaque
  solde se lit au relevé et leur somme fait le 512 reporté (`banque-partagee-retenue` ; le filet différé en base,
  `banque_partagee_a_la_validation`, en production depuis le 28/11/2026, 264) → « SECU4-Q2 ET MCBR2-Q2 », « TROIS MIGRATIONS EN PRODUCTION
  (262 À 264) ».
- **Le bilan se lit depuis les soldes** (`lib/bilan.ts`, rubriques du 2033-A-SD) : aucune compensation (le sens jugé
  compte par compte et tiers par tiers), un compte non nommé est « à classer » ; la colonne N−1 est le MÊME bilan
  calculé sur N−1, jamais l'ouverture relue ; l'ouverture se confronte à la clôture précédente
  (`lib/ouvertureConfrontee.ts`), et un écart retient la validation de N (O33-Q1 : `ouverture-en-ecart`, le même
  calcul sur les entrées de l'onglet Bilan ; sans confrontation, rien ne se retient), et la Checklist le dit aussi, en
  erreur, pour l'exercice qui suit le dernier validé (O33-Q3) → « LE BILAN SE LIT DANS LES RUBRIQUES DU 2033-A »,
  « L'OUVERTURE CONFRONTÉE AU BILAN QUI LA PRÉCÈDE », « UN ÉCART D'OUVERTURE RETIENT LA VALIDATION », « L'ÉCART
  D'OUVERTURE SE DIT DANS LA CHECKLIST ».
- **La révision** (ligne 41) : décisions par solde, conclusions par cycle, seuil et explications, dossier permanent —
  immuables, qui se REMPLACENT ou se RETIRENT, écrites par leurs fonctions seules sous le verrou de la validation puis
  de la révision ; l'état se DÉDUIT, jamais stocké ; une preuve est PROPOSÉE et dit ce qu'elle n'établit pas ; plusieurs
  relevés au 31 décembre ne s'additionnent jamais ; le seuil est MOTIVÉ par le cabinet, aucune variation n'est dite
  « normale » ; le dossier permanent n'appartient à aucun exercice ; une source citée ne se supprime plus
  (`garder_source_citee`, dit avant le clic) ; l'onglet ne montre rien sur une lecture partielle → « LE MODULE DE LA
  RÉVISION », « L'ÉCRAN DE LA RÉVISION ». Le compte de la caisse du plan se prouve par la caisse tenue dans l'application,
  rejouée au 31 décembre (`fluxDeLaCaisse`), qui ne vaut pas un comptage et le dit ; lue en partie, rien ne se propose ;
  absente, « aucune » d'hier (preuve `caisse`, `lib/caisseDesPreuves.ts`, REV-CAISSE-Q1 (A), sans migration) → « 20/12/2026 — REV-CAISSE-Q1 ET VERROU57-Q2 ».
- **Le plan comptable se cite dans la numérotation de ses ARTICLES au 1er janvier 2026** (l'art. 941-10 est devenu
  l'art. 1211-10) ; ses COMPTES de l'exploitant n'ont pas changé : le 108 « Compte de l'exploitant » reste au plan de 2026, son
  solde viré au 101 « Capital » en fin d'exercice (art. 1211-10), ce que le report fait à l'ouverture suivante
  (`reportDesSoldes.ts`) ; une migration appliquée garde l'ancien numéro d'article ; le 468 se traitera comme le 467 (Q12) → « LE PLAN COMPTABLE A CHANGÉ DE NUMÉROTATION ». **Le
  plan d'un dossier** : un rôle sans ligne prend le défaut du catalogue (`roles_comptables`), trente-deux rôles depuis
  VF4a, dont les six de la vente facturée, au nom du plan comptable général dans `LIBELLES_COMPTES` (le 706000 et le
  627000 depuis VF4c2, VF4A-Q1 ; les quatre autres depuis VF4c3, VF4C2-Q1) ; écrit par `regler_plan_du_dossier` seule depuis PC4 (10/11/2026), la restauration exceptée ;
  catalogue hors sauvegarde (`PARENTS_HORS_PLAN_VOULUS`) ; la base et l'application le lisent — plan absent ou
  incomplet, aucun onglet ne se monte —, jamais un compte de rôle en dur (`comptesEnDur.test.ts`,
  `compositionsAuPlan.test.ts`) → « L'APPLICATION LIT LE PLAN ».
  Un compte saisi dont les trois premiers chiffres ne sont pas au PCG (261 racines de l'art. 1121-1, XY0 admis) s'avertit, jamais ne se refuse (`lib/compteAuPlanGeneral.ts`) → « LPF-014 ». `compte_au_plan_general` (PCG3-Q4 (A), en production depuis le 08/12/2026, 302, par l'outil) : la base refuse dans le brouillon un compte hors de `^[1-8][0-9]{2}` (la contrainte au socle de `ecritures_brouillon`), la restauration le refuse d'avance (`COMPTE_AU_PLAN_GENERAL_EN_BASE_PREVU` levé) → « PCG3-Q4 (A) », « TROIS MIGRATIONS EN PRODUCTION (302 À 304) ».
- **Montant retenu** : HT pour un assujetti, TTC pour un exonéré (`lib/montantRetenu.ts`) → « HT OU TTC ». **La 2035
  compte une pièce à la date de son PAIEMENT** (`paiementsDesPieces`, entrées obligatoires : le relevé, les parts des
  virements groupés, et celles des virements mixtes, lues avec les ventes facturées), le total payé étant la somme
  SIGNÉE de ses paiements (`paiementNet` : un rejet défait le paiement) ; le rejet se rapproche de la pièce dont un paiement
  a son montant opposé, puis la reprise, la fiche disant l'effet sur la 2035, aucun lot ne le prenant (`rejetAccepte`,
  `lib/rejetDuPaiement.ts`) → « LA 2035 COMPTE UNE PIÈCE À LA DATE DE SON PAIEMENT », « LE VIREMENT MIXTE — CHANTIER
  EC-Q3 », « LA 2035 D'UN BNC EXONÉRÉ : TROIS DÉFAUTS DE LA RELECTURE CORRIGÉS », « REJET-Q1 : LE PRÉLÈVEMENT REJETÉ PUIS
  REPRIS, RAPPROCHÉ DE SA PIÈCE ». **La CA3** : exigibilité à l'encaissement ou au
  paiement, arrondi fiscal par ligne, aucune somme négative sur un taux ; une déclaration enregistrée écrit sa
  liquidation → « LA TVA SE LIQUIDE ».
- **Le moteur de la 2035** : une ligne par poste ET par nature, un poste négatif reste négatif, une case n'appartient
  pas à la ligne en face (BH, BJ, BM groupent), AB et AC n'acceptent qu'une dépense, comptée en positif ;
  amortissements en CH ; la CSG-CRDS entière au 108 en trésorerie, 6,8
  points en BV ; le cadre 8 sans l'abattement de 26 % → « Le cadre 8 du 2035-B ». **L'annexe 2035-E** se tire des cases
  à l'euro, rien rempli à la place du cabinet → « L'ANNEXE 2035-E SE TIRE DE LA 2035 DÉPOSÉE ». PDF :
  `Intl.NumberFormat('fr-FR')` casse pdf-lib ; pdf.js vide son tampon (`slice(0)`).
- **Le véhicule de tourisme aux frais réels** (rangs 03 et 04) : `lib/plafondDuVehicule.ts`, pur — le plafond
  de l'art. 39, 4 (CO2, WLTP), la dotation hors du plafond puis la part personnelle, le loyer → « 65 : LE VÉHICULE AUX FRAIS RÉELS, LE PLAFOND ET LA PART PROFESSIONNELLE ».
  `vehicules_au_reel` (préparée 28 : un bien du registre ou une location, par année ; aucune branche client ; l'année validée
  ou au barème refusée ; les loyers de l'année au montant que leurs pièces retiennent en charge, TTC pour une voiture particulière,
  `montantDesLoyers`, VEHLOC-Q1 (B), VEHLOC2-Q1 (B) ; l'auteur et les dates tenus par la garde, MEDS2-Q4 (B)) et la 35
  `bareme_hors_des_vehicules_au_reel` (le refus inverse sur `vehicules`, VEHPLAF-Q7 (A)) en production depuis le 08/12/2026 (305 et
  306, par l'outil, VEHPLAF7-migration (A)), `VEHICULES_AU_REEL_PREVUS` levé : l'écran (`VehiculesAuReel.tsx`, sous la carte
  Véhicules), sa lecture et le plan de sauvegarde ; la 2035, dernier paramètre des deux formes (ajouté à CC, tu dès qu'un véhicule
  est refusé ou à saisir) ; Clôture, la revue et la Vue d'ensemble (`vehicules-au-reel-a-reprendre` retient la validation ; illisible,
  pas de 2035, dite), qui ne passent aux moteurs que les lignes et les sorties, le registre étant le leur (VEHREG) ; une pièce de
  location qui porte une part se dit en attention (`loyers-de-vehicules-avec-une-part`) → « VEH1 », « VEH2 », « VEH2035 », « VEHCLO »,
  « VEHLOC-Q1 », « DEDMED ET VEHLOC », « VEHLOC2-Q1 (B), VEHREG ET LA LEVÉE DU VÉHICULE AUX FRAIS RÉELS ».
- **La part professionnelle d'un bien du registre à usage mixte** (MIXTE-Q1 (A), conception 71, 20/12/2026 ; tant que le drapeau est baissé, la 2035 déduit encore sa dotation entière, `bienMixteDuRegistre.test.ts` → « DIXIÈME VAGUE ») : une ligne par bien et par
  année, une fraction exacte ; la part personnelle de la dotation en CC, CH entière, rien d'écrit ; la sortie reprend la part de chaque
  année (`lib/partProfessionnelleDesBiens.ts`, la 2035 à dix-neuf paramètres, `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` baissé, les
  absences comptées par `partProfessionnelleDesBiensAppelants.test.ts`, aucune ne reste depuis MIXTE4, l'écran de la sortie branché) ; MIXTE3 écrit derrière le
  drapeau (20/12/2026) : la lecture (`lib/partProfessionnelleDesBiensLecture.ts`), la section sous le registre (`PartsProfessionnellesDesBiens.tsx`,
  `lib/partProfessionnelleDesBiensVue.ts`, MIXTE2-Q1 à Q5 tranchées (A) le 21/12/2026, `CHOIX_DU_CABINET_SUR_LES_PARTS`), Clôture, la revue
  et la Vue d'ensemble, le préalable `parts-des-biens-a-reprendre`, la carte de CC (« à ne pas ressaisir ») ; MIXTE5 : la 65 refuse des deux
  côtés une part d'une année qui suit la sortie (MIXTE3-Q2 (A)), l'écran de la sortie dit la quote-part et les déduits année par année
  (MIXTE3-Q1 (A)) ; la 65 à appliquer le jour du drapeau levé, simulé vert (MIXTE-migration (A)) ; MIXTE5-Q1 (A) : la préparée 73 `acquisition_avant_les_parts_des_biens` (après la 65, par l'outil, son retour collé, fiche MIXTE5-migration) refuse une date d'acquisition changée qui laisserait une part d'une année d'avant elle, sous le verrou de la 65, dont elle reprend la garde ; la fiche d'un bien le dit avant le clic (`lib/acquisitionAvantLesPartsDesBiens.ts`) → « MIXTE3 », « MIXTE5 », « MIXTE5-Q1 (A) : LA DATE D'ACQUISITION ».
- **Barème kilométrique** saisi par millésime, à TROIS endroits → « Le barème kilométrique est saisi ». **Cotisations
  Urssaf** testées contre le moteur de l'Urssaf → « L'ESTIMATION DES COTISATIONS URSSAF ». **Dotations** : le cumul
  s'arrondit, pas l'annuité ; le compte d'amortissement est 28 + le compte du bien sans son 2 ni ses zéros de fin, à six
  chiffres, un sixième chiffre significatif gardé (218311 → 2818311 ; `amortissements.test.ts`).
- **FEC** : article A47 A-1, jamais exécuté dans Test Compta Demat → « LE FEC SUIT L'ARTICLE A47 A-1 ». **La piste
  d'audit se PRODUIT** ; un CSV porte un BOM UTF-8 et passe par `champCsv` → « Une piste d'audit se PRODUIT ».
- **Le micro-BNC et la date du relevé se disent dans la Vue d'ensemble** (`lib/regimeSpecialBnc.ts`, l'année du début sur 365 jours ; `lib/toleranceDuReleve.ts`, CGI art. 99) → « BNC-136 ET BNC-138 ».
- **L'équilibre d'une écriture se juge au centime, en centimes entiers** (`soldeEnCentimes`, comme la Balance et le FEC ;
  BAL-Q1 (A), la copie de l'assistant comprise) ; la tolérance de deux centimes ne compare plus qu'une écriture à sa pièce. Le
  remède nomme la correction de la pièce, hors taxe, TVA ou TTC (`remedeDuDesequilibre`, BALQ1-Q1 (A)) → « BAL-Q1 ET BALQ1-Q1 ».
- **Rapprochement** : valider automatiquement demande TROIS signaux ; un lot n'écrit que ce qui n'a qu'un candidat dans
  les DEUX sens ; la banque fait foi sous `min(2 %, 5 €)` ; un mouvement n'a qu'un lien
  (`lignes_bancaires_un_seul_rapprochement`) ; le signal du justificatif possible se prépare une fois pour le relevé (`signalDuJustificatifPossible`, gardé contre l'oracle naïf par `rapprochementContreEpreuve.test.ts`) ; une pièce et une échéance candidates du même mouvement le laissent hors du lot (RAPP-Q1), l'échéance cherchée à sept jours, rapprochée à cinq seulement (RAPP3-Q1 (A)) → « LA BANQUE FAIT FOI, MAIS SOUS UN SEUIL ». « Associer » relit la pièce sous sa version lue (`updated_at`) avant
  d'écrire et refuse une pièce changée depuis, puis relit (`lib/versionDeLaPieceAssociee.ts`, VERROU57-Q2 (A)) ; « Tout rapprocher » écarte
  la pièce changée, « N sur M », le règlement groupé ne part pas (VERROU57-Q4 (A) ; la pièce relâchée redatée à la date et au type relus en base au moment d'écrire, `rendreAuxDatesDeFacture`, REGLGROUPE-Q1 (A)) ; rien en base (VERROU57-Q3 (B)) → « 22/12/2026 — VERROU57-Q4 ET Q3 ». **Un exercice validé se
  fige** par DÉCLENCHEURS, frontière au 31 décembre, deux sorties seulement (suppression du dossier, restauration) ; une
  échéance de cotisation se fige à la date qui la compte ; préalables dits avant le clic (`prealablesValidation.ts`), chaque
  refus de `valider_exercice` et des déclencheurs de ses tables rangé dans `refusDeLaValidation.test.ts`, qui part de l'export
  → « UN EXERCICE VALIDÉ SE FIGE EN BASE », « LES REFUS DE LA VALIDATION CONFRONTÉS AUX PRÉALABLES DE L'ÉCRAN » ; depuis le 10/11/2026, son empreinte en forme 2 scelle aussi les pièces
  citées et la 2035, et le stockage garde le fichier d'une pièce figée (`fichier_fige`) → « INAL1 ET INAL2 : LA PIÈCE
  FIGÉE DANS LE STOCKAGE ET L'EMPREINTE EN FORME 2 (PRÉPARÉES, PAS APPLIQUÉES) », et depuis le 26/11/2026 (254) celui d'une
  pièce qu'une écriture libre cite → « RA253 : LE FICHIER D'UNE PIÈCE CITÉE EN PRODUCTION (254) » ; la numérotation n'appelle plus les
  deux gardes par ligne là où elles ne refusent rien (deux jumeaux sous WHEN, en production depuis le 12/11/2026 ; `jd.validation_exercice` ne se
  pose qu'après le verrou exclusif de la validation) → « LA VALIDATION D'UN GROS EXERCICE : LES GARDES ALLÉGÉES ».
  **Cinq chantiers préparés remplacent `valider_exercice`** (les gardes allégées, INV3, LIA5, AFF3, EXD3) : chacun part
  du corps EN PRODUCTION le jour de son collage et reprend les filets des précédents, jamais d'une copie d'avant (INV3, reprise
  le 25/11/2026 sur celui de `codes_des_clients`, md5 65df5e35…, EXP58Q2-Q3 (A), et le 26/11/2026 sa `fichier_fige` sur
  celui de 254, md5 5e7016c0…) ; de
  même, une colonne de source neuve du brouillon (MCB5g, en production depuis le 27/11/2026, INV2, LIA2, demain AFF2) laisse intacte la contrainte « sans
  autre source » d'hier et pose, si l'autre colonne est déjà là, une contrainte par PAIRE au même nom des deux côtés
  (`ecritures_brouillon_inventaire_hors_des_stocks`…), sa garde de tête acceptant les colonnes neuves des autres.

### Import, OCR, classification

- **Montants et dates bancaires** : `csv.ts` seul ; le contrôle de solde est CONSERVÉ → « Un relevé ne contient pas que
  des opérations ». **L'import d'un relevé par fichier** (`lib/importReleve.ts`) : l'aperçu et l'import passent par la
  même interprétation, montrée signée avant le clic ; un montant illisible s'écarte et se compte, jamais zéro ; le
  dédoublonnage compte par multiplicité ; un solde se reconnaît à sa forme ; un recouvrement se confirme, et une opération qui partirait dans les jours d'un relevé contrôlé qui tient encore aussi (`lib/importDansUnMoisCouvert.ts`, IMPORT-TARDIF-Q1 (A), 25/12/2026) ; l'OFX et le
  QIF se lisent au contenu, sans réglage de colonnes, par le même aval (`lib/releveOfxQif.ts`), et ce qui n'est pas sûr
  se refuse (plusieurs comptes, une carte, une autre devise, un ordre jour/mois non prouvé) ; un CSV aussi, sous un second
  en-tête ou une « Devise » autre que l'euro, et son en-tête nommé fait foi pour le libellé et la date comptable (BANQ-Q1), éprouvé
  contre les exports des banques (`importReleveBanques.test.ts`) ; la colonne du solde courant tire le contrôle seulement prouvée sur
  tout le fichier, sinon se tait et le dit (IMPORT-Q1) ; les soldes de période de la Caisse d'Épargne datés par son préambule (BANQ-Q2) ;
  une date que l'en-tête dit « UTC » ramenée au jour de Paris (BANQ-Q3) ; l'UTF-16 lu par sa marque, un nul refusé (IMPREL-Q1) ; une dernière ligne
  sans décimales d'un fichier sans fin de ligne ni contrôle, dite (IMPREL-Q2) ; une opération d'un PDF datée après le jour de Paris s'écarte et se compte (IMPORT-FUTUR-PDF (A)) ; les jumeaux d'un mois importé sous deux formats, probables seulement si le fichier concorde avec le relevé contrôlé qui couvre le jour, décochés et listés, recochables ligne par ligne, les possibles cochés avec leur raison (`JUMEAUX_A_L_IMPORT_PREVUS`, levé le 20/12/2026 sur JUMEAUX-Q1 (A)) ; préparé, drapeau baissé : l'OFX contrôlé arrêté à la veille d'un jour que `DTSERVER` ne prouve pas clos (`clotureDuControle`, `ofxAuTrenteEtUn.test.ts`) ; le remède du relevé et les jumeaux partagent `lib/libellesDesJumeaux.ts`, un jumeau importé avant ne prouvant qu'au fichier daté comme le relevé (`dateCommeLeReleve`), répétés en base et au banc → « DIXIÈME VAGUE », « ONZIÈME VAGUE », « 20/12/2026 — JUMEAUX-Q1 (A) : LES JUMEAUX À L'IMPORT OUVERTS », « L'IMPORT D'UN RELEVÉ : LE SOLDE COURANT », « L'IMPORT D'UN RELEVÉ PAR
  FICHIER, CORRIGÉ AVANT L'ANNÉE 2025 DU PRATICIEN », « LE RELEVÉ IMPORTÉ EN OFX OU EN QIF (LIGNE 26.6, MVP) », « L'IMPORT D'UN
  RELEVÉ PAR FICHIER ÉPROUVÉ CONTRE LES EXPORTS RÉELS DES BANQUES ». **La date de valeur**
  (EXP58-Q4, en production depuis le 17/11/2026 (237), `DATE_DE_VALEUR_PREVUE` levé) : `lignes_bancaires.date_valeur` nullable, à 92 jours au plus
  de la date d'opération, figée avec le mouvement ; gardée à l'import (en-tête ou choix du cabinet, DTAVAIL d'un OFX), écartée et
  comptée, hors du dédoublonnage ; aucun moteur ne la lit avant L4 → « EXP58-Q4 : LA DATE DE VALEUR GARDÉE À L'IMPORT », « EXP58-Q4 EN PRODUCTION ». **Une
  règle « Toujours ignorer »** retient le sens du mouvement qui l'a créée (nulle : les deux sens, toute règle d'avant),
  et `rapprocher_cotisation` refuse un mouvement ignoré (REGLES-Q1, en production depuis le 03/11/2026,
  `SENS_DES_REGLES_IGNOREES_EXPORTE` levé) ; « Ignorer » et « Toujours ignorer » n'écrivent que sur un mouvement encore
  à traiter EN BASE, et disent ce qu'ils n'ont pas écrit → « LE SENS DES RÈGLES « TOUJOURS IGNORER » ET LA COTISATION
  D'UN MOUVEMENT IGNORÉ, EN BASE (REGLES-Q1) (PRÉPARÉE, PAS APPLIQUÉE) », « LE SENS DES RÈGLES « TOUJOURS IGNORER » EN
  PRODUCTION (REGLES-Q1) », « « IGNORER » ET « TOUJOURS IGNORER » NE VISENT QU'UN MOUVEMENT ENCORE À TRAITER ».
  **Classification** : le bordereau d'abord, le sens par `orientationDe` → « Le sens d'une pièce est décidé par la
  classification ».
- **Une même dépense entrée deux fois se dit** (`lib/doublonsProbables.ts`, PIECES-Q2, confirmée le 04/11/2026) : deux
  dépenses de même montant retenu, à sept jours au plus, d'une même `cleFournisseur` (un fournisseur non lu se rapproche
  de tout), l'une au moins non réglée — en attention dans Justificatifs, les fiches, la Vue d'ensemble, Clôture et
  avant la validation, jamais bloquant. Une date déduite plafonne la confiance à « moyenne » aux quatre chemins du dépôt
  (`lib/dateDeduite.ts`, copié dans `receive-email`, PIECES-Q1 (A), sans trace gardée) ; « Valider la sélection » compte ce qui part et nomme avant
  le clic ce qu'elle écarte ou ce qui mérite un regard, une pièce sans catégorie comprise, par la règle du point de la Vue
  d'ensemble (`sansCategorieQuiCompte`, VALSEL-Q1 (A)) (`lib/validationDeLaSelection.ts`) → « RELECTURE : UNE ANNÉE DE
  PIÈCES, DU DÉPÔT À LA 2035 (MVP-D6) », « LES PIÈCES : LE DOUBLON PROBABLE, LA DATE DÉDUITE, LA VALIDATION EN LOT QUI
  DIT TOUT (PIECES-Q1, PIECES-Q2, D7) ».
- **La classification d'un document lu** vit dans `lib/classificationDuDocument.ts`, copiée dans `extract-piece` après le titre
  (GARD-Q2 (A), `classificationDuDocumentCopie.test.ts` ; seuil `OCCURRENCES_D_UN_RELEVE`) → « PATIENT-Q3 ET GARD-Q2 ».
- **Une facture se reconnaît à son titre** (`lib/titreDeFacture.ts`, copié dans `extract-piece`, PIECES-Q3) : une des
  dix premières lignes qui commence par « FACTURE » ou « NOTE D'HONORAIRES », avec un montant, l'emporte sur les mots
  croisés plus loin, après le bordereau et le nom d'un compte bancaire ; Documents dit « Facture probable » par la même
  règle. Une lecture ratée se dit au dépôt, la pièce non lue passe en tête de « À valider », et la relecture groupée
  n'écrit de montants que sur elle, ses conditions jugées en base (`lib/lectureDesPieces.ts`, PIECES-Q5) ; un PDF de
  plus de 10 Mo se dit avant l'envoi ; « Mes pièces » lit trois fichiers à la fois (`lib/reservoir.ts`, PIECES-Q4) et
  l'appel au modèle s'abandonne à 30 s ; Justificatifs lit en parallèle, le dernier chargement seul écrit, une fiche ne
  relit que son groupe (`relireLesPieces`) → « LES PIÈCES : LE CLASSEMENT DES FACTURES, LA LECTURE RATÉE DITE, LE DÉPÔT
  PAR PETITS LOTS, LES RECHARGEMENTS (PIECES-Q3 À Q5, D8) ».
- **Un fournisseur se reconnaît à une clé d'identité** (`cleFournisseur`), mot à mot, jamais par sous-chaîne.
  **« Textract sait le lire » n'est pas « l'application accepte ce fichier »** (`textractPeutLire`) ; une relecture OCR
  ne relit que ce qui manque.
- **Le texte OCR vit dans `piece_textes_ocr`** (doublons par `texte_md5`) ; une date déduite est dite « à vérifier ». Un
  ZIP écrase sans rien dire (`nomUnique`) ; un livrable incomplet le dit.

### Facturation électronique

- **La racine du mandataire (G1.45)** : deux séries par dossier, choisie selon QUI valide (MEG1-Q5), en base depuis le
  10/11/2026 (A9a) : le cabinet numérote en M<année>-, ses avoirs en MA<année>-, le client dans sa série ; deux séries
  ne produisent jamais un même numéro (`modeles_se_recouvrent`).
- **Pièges EN 16931 / Super PDP** : TVA sur chaque ligne, unité `C62`, n° de TVA du vendeur, `is_valid=false` sur des
  avertissements, SIRET = l'entreprise authentifiée → « Pièges EN16931/Super PDP ». **Le statut de TVA du dossier**
  décide de la mention et du motif → « LE STATUT DE TVA DU DOSSIER ». En franchise ou exonéré, le numéro de TVA tient à
  une case (`numero_tva_attribue`) ; sans elle, ses factures sans TVA ne partent pas (G1.47).
- **Une réduction de prix se nomme comme telle** (FAC-037, FAC-060) : une ligne de montant négatif d'une facture que sa désignation ne
  nomme pas remise, rabais, ristourne, escompte ou réduction, ou à un taux qu'aucune ligne positive ne porte, se dit sous les lignes,
  jamais refusée (`lib/remisesDeLaFacture.ts`) → « FAC-037 ET FAC-060 ».
- **La remise d'une ligne** (MANQ2-Q3 (A), conception 68) : un montant et son motif, le net portant la TVA (EN 16931, BG-27), figés à la validation ; RL1 en
  module (`lib/remiseParLigne.ts`) et la 42 (`remises_des_lignes`), en production depuis le 10/12/2026 (311, collée, RL-migration (A)), `REMISES_DES_LIGNES_PREVUES` et `REMISES_DES_LIGNES_EN_BASE` levés ; RL-Q1 à Q7 tranchées (A) ; RL2 à RL5 branchés (le formulaire, l'avoir au prorata,
  l'aperçu et le PDF, les lectures par `lectureAvecSaRemise` et `montantsNetsDuDocument`, le CII : BG-27, BT-131 net, bloc `remiseParLigne` copié, `REMISES_DES_LIGNES_EN_BASE` des trois fonctions, `send-email` comprise : relance et e-mail au net, RL5 bis) ; les trois fonctions redéployées le 10/12/2026 au commit `33967d06` (`send-email` v20, `superpdp-emit` v22, `plateforme-agreee` v20) ; reste RL7 → « 08/12/2026 — RL1 », « 09/12/2026 — RL2, RL3 ET RL5 », « 09/12/2026 — RL4 », « RL5 BIS ».
- **La facture déjà payée à son émission** (MANQ2-Q1 (A), conception 69) : une case de qui valide, figée avec la facture, jamais sur un avoir ni sur une finale qui reprend un acompte ; le cadre B2, S2 ou M2 (BT-23, G1.02) ; ni encaissement ni statut écrit (le registre seul) ; la 44 (`facture_deja_payee`) en production depuis le 14/12/2026 (317, collée),
  `FACTURE_DEJA_PAYEE_PREVUE` et `FACTURE_DEJA_PAYEE_EN_BASE` des deux fonctions qui transmettent baissés ; MANQ2Q1-Q1 à Q5 tranchées le 12/12/2026 et écrites derrière les drapeaux (BT-113 au TTC et BT-115 à 0 après un essai sur le bac à sable de Super PDP, Q1 (B) ; l'attention `factures-deja-payees-sans-encaissement`, `lib/dejaPayeesSansEncaissement.ts`, Q5 (A)), Q6 et Q7 ouvertes → « 10/12/2026 — MANQ2-Q1 : LA FACTURE DÉJÀ PAYÉE, CONÇUE ET PRÉPARÉE (44) ».
- **Le générateur CII** refuse avant le clic → « LA FACTURE ÉLECTRONIQUE S'ÉCRIT EN CII ». Depuis A7c (06/11/2026),
  une facture figée lui donne ses seules valeurs figées — TVA, unité et référence des lignes, bon de commande, RIB
  (BG-16 sous le moyen préféré, le code 1 sans moyen), conditions de paiement de `conditionsFigees`, celles du papier, le nom du vendeur (BT-27) par
  `nomDeLEmetteur`, copié à côté du générateur (FACT-Q5) —
  et une facture d'avant s'écrit à l'octet près comme hier → « LA FACTURE ÉLECTRONIQUE LIT CE QUE LA FACTURE A FIGÉ
  (A7C, LIGNE 28.55) ». **Une facture validée est
  figée en base** ; la numérotation par `enregistrer_facture` seule → « UNE FACTURE VALIDÉE SE FIGE EN BASE ». Une facture au TTC
  négatif se retient avant le clic (`refusDuTotalNegatif`, FACT2-Q3 (A)) ; en base, avec la date d'avant la plus récente validée du
  dossier, toutes séries, au client « Ventes » seul (FACT2-Q4 (A)) : `signe_et_chronologie_a_la_validation`, en production depuis le 03/12/2026 (279), son écran sous
  `SIGNE_ET_CHRONOLOGIE_PREVUE` levé (`lib/signeEtChronologieALaValidation.ts`) → « FACT3 : LE TOTAL ET LA CHRONOLOGIE ». Une facture à une entreprise ou à un organisme public ne se valide pas sans date d'échéance, règle d'ÉCRAN pour tout auteur (C. com., art. L441-9 ;
  `refusSansEcheance`), et une échéance à plus de soixante jours d'un assujetti se dit, jamais refusée (art. L441-10, I ; `lib/echeanceDeLaFacture.ts`, FAC-061) → « FAC-061 ». Une facture datée après son opération, et un brouillon dont l'opération est réalisée, le disent, jamais refusés (CGI, art. 289, I-3 ; `lib/delaiDeFacturation.ts`, FAC-014) → « FAC-014 ET FAC-007 ». Depuis
  le 02/11/2026, la garde refuse une date à venir ou d'avant la plus récente de sa série (dites avant le clic depuis le
  06/11/2026, au jour de Paris, celui de la date proposée et de l'aperçu de transmission), des mentions sans la
  mention de TVA au caractère près, et, au seul accès « Ventes », un statut de TVA à préciser ou un exonéré sans
  article ; le HT d'une ligne se compte sur ses décimaux exacts des deux côtés (`calculerLigne`,
  `centimes_ligne_facture`), confrontés par une batterie → « LA FACTURE : LA MIGRATION EN PRODUCTION (FACTURE-Q1) »,
  « LA FACTURE : LES DEUX REFUS DE DATE DITS AVANT LE CLIC (LIGNE 51.5) » ; une facture à une entreprise ou à un
  organisme public sans l'adresse du client, puis une ligne à 0 % d'un redevable sans article hors d'un régime d'e7a, se
  refusent, par un déclencheur qui suit la garde, en production depuis le 08/11/2026, et le formulaire le dit avant le
  clic (JJ-Q4 et A7C-Q1, `ADRESSE_DU_CLIENT_EXIGEE` levé) → « JJ-Q4 : UNE FACTURE À UNE ENTREPRISE SANS ADRESSE NE SE
  VALIDE PAS, ET LA LIGNE À 0 % D'UN REDEVABLE (A7C-Q1) », « JJ-Q4 ET A7C-Q1 EN PRODUCTION ». À sa
  validation, elle fige son statut et son numéro de TVA, l'identité légale, les paramètres, le RIB confirmé, le logo et
  le mandataire, et ses lignes leur provenance (A7a, en base depuis le 29/10/2026) ; l'aperçu d'une facture figée
  n'imprime que ses colonnes, le logo vérifié à son empreinte figée, une facture d'avant comme hier (A7b), et celle que
  le cabinet valide, la mention de son mandat, que la confirmation nomme (P4) → « LA FACTURE FIGE SES MENTIONS, EN
  BASE », « LA FACTURE FIGE SES MENTIONS, À L'ÉCRAN — ESPACE CLIENT, A7B (LIGNE 51.5) », « LE MANDAT DE FACTURATION
  IMPRIMÉ ET NOMMÉ À LA CONFIRMATION (P4, LIGNE 51.5) ».
- **Le dépôt** : une seule transmission ACTIVE par facture, RÉSERVÉE avant l'envoi ; une issue inconnue n'est jamais
  réessayée, elle s'abandonne après un quart d'heure (`DELAI_AVANT_ABANDON_MS`) → « LA FACTURE ÉLECTRONIQUE SE DÉPOSE » ;
  celle d'un dossier non géré se dit introuvable, sans verrou (ODA-Q1 (A), en production depuis le 01/12/2026, 277, par
  l'outil) → « ODA-Q1 EN PRODUCTION (277) ». Une facture rejetée
  ou refusée ne repart pas : un avoir interne, non transmis ; chez Super PDP, 213 et 501 rejettent, 202 et la suite
  acceptent, un rejet l'emporte → « LES ÉCRANS DE LA FACTURE ÉLECTRONIQUE ».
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
  sous celui de son premier jour, refusée à cheval sur deux → « LE RÉGIME D'E-REPORTING CONFIRMÉ ET LA PIÈCE ÉCARTÉE, EN
  BASE ». La déclaration hors application garde le contenu figé et son empreinte ; une rectificative remplace la période
  ENTIÈRE ; une pièce source d'une déclaration active ne se supprime plus → « LA DÉCLARATION D'E-REPORTING HORS
  APPLICATION, EN BASE ». Le fichier FRR se tire du contenu FIGÉ, ses choix incertains en paramètres sans défaut
  (`ChoixFrr`) → « LE FICHIER D'UNE DÉCLARATION D'E-REPORTING ».
- **Réception par la plateforme du client** : le point de reprise ne recule jamais → « LA RÉCEPTION PAR LA PLATEFORME DU
  CLIENT ». **La pièce jumelle** : une facture émise ne compte nulle part, sa vente entre par la pièce qui revient,
  marquée, jamais refusée ; le lien se DÉDUIT, jamais d'un montant, d'une date ni d'un nom → « UNE VENTE PEUT ENTRER
  DEUX FOIS ». Le pont juge par RÉGIME (`RegimeDuPont`, la bascule et les sources en paramètres obligatoires) : une
  facture source compte sa vente elle-même, et seule une pièce validée qui n'est pas son exemplaire la double ; dans un
  dossier basculé, la pièce qu'il rattache sans désignation est « à désigner » → « LE PONT, SES MARQUES ET LA CHECKLIST
  DEVANT LA JUMELLE INVERSÉE ». **L'exemplaire d'une facture** (`pieces.facture_id`) : la jumelle ou le PDF, DÉSIGNÉ par le cabinet seul
  (`designer_exemplaire_facture`, `defaire_exemplaire_facture`), sur une facture VALIDÉE du même dossier et une pièce de
  VENTE, figé avec la pièce ; la garde refuse toute autre écriture, sauf la restauration ; la quatrième preuve du pont,
  dite la première, sans faire taire les autres ; l'exemplaire d'une facture SOURCE ne compte plus (VF3b), celui d'une
  autre compte comme hier ; à l'écran, la fiche d'une pièce de vente seule, côté cabinet, sur des factures lues en
  entier, et chaque confirmation dit ce que le geste change à ce qui se compte ; depuis VF6c, la section « Ce que cette
  pièce est » : une pièce validée d'un dossier basculé ne se défait plus, elle se remplace d'un seul geste (VF6-Q1) →
  « L'EXEMPLAIRE D'UNE FACTURE, EN BASE », « L'EXEMPLAIRE D'UNE FACTURE, À L'ÉCRAN ». **La source de la
  vente** : le réglage d'un dossier, irréversible dès sa première facture source ; la source fixée à la validation, puis
  figée ; un mouvement qui justifie un encaissement d'une facture source est RÉSERVÉ (G2) et ne se classe que par ses
  encaissements, par le cabinet seul (G1) ; les colonnes des écritures, que seule la fonction de VF4b remplit ;
  `encaissementsFactures.ts` et `sourceDeLaVente.ts` redisent leurs refus → « LA SOURCE DE LA VENTE, EN BASE ». Les
  moteurs la lisent par `lib/ventesFacturees.ts`, une SECONDE forme (la CA3 n'y lit pas les événements de la 2035), en
  paramètre obligatoire : la TVA d'un paiement partiel au cumul, l'exigibilité selon le régime figé sur la facture →
  « LES VENTES FACTURÉES, EN MODULE ». La 2035 la lit depuis VF3b1, la CA3 depuis VF3b2, la situation et l'estimation
  depuis VF3b3 ; depuis VF4c3, la concordance la rapproche des écritures de son encaissement, sur le compte que la
  composition écrit (`compteDuProduit`), et une période qui en porte ne s'enregistre que quand leurs écritures sont à
  jour (`refusDesVentesFacturees`), jamais sur une exigibilité écartée ; les frais d'un mouvement d'encaissements y
  entrent tels que la composition les écrit, sous le poste de « Frais bancaires » (VF4C3-Q1), dans la 2035 comme dans la
  situation intermédiaire (ligne 28.65). L'estimation la reçoit en total hors taxe par mois, ou « non comptées », un
  état que l'appelant choisit et que son écran dit (« Ma simulation », jusqu'à VF8e) → « LA 2035 LIT LES VENTES
  FACTURÉES », « LA CA3 LIT LES VENTES FACTURÉES », « LA SITUATION, L'ESTIMATION ET LA SIMULATION LISENT LES VENTES
  FACTURÉES », « LA 2035 ET LA CA3 LISENT LES ÉCRITURES D'UNE VENTE FACTURÉE », « LA 2035 COMPTE LES FRAIS D'UN
  MOUVEMENT D'ENCAISSEMENTS », « LA SITUATION INTERMÉDIAIRE COMPTE LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS ». Ses
  écritures se composent dans `lib/ecrituresVentesFacturees.ts`, pur, en centimes, la TVA du module jamais recalculée,
  chaque écriture liée à sa source → « LES ÉCRITURES D'UNE VENTE FACTURÉE, EN MODULE ». Elles ne s'écrivent que par
  `ecrire_vente_facturee`, qui
  les recompose en entiers et les compare en multiensemble, et ne se retirent que par `retirer_ecriture_vente_facturee`
  (la garde G5) ; le compte d'une compensation sans mouvement est une colonne de l'encaissement, choisie par le cabinet
  seul (`choisir_compte_contrepartie`), que le client « Ventes » lit ; un mouvement libéré qui porte encore des lignes
  d'un encaissement se classe, ces lignes intactes : les fonctions du relevé n'en touchent que les lignes propres →
  « LES ÉCRITURES D'UNE VENTE FACTURÉE, EN BASE », « LES FONCTIONS DU RELEVÉ NE TOUCHENT QUE LES LIGNES PROPRES AU
  MOUVEMENT ». Elles se passent depuis la section « Ventes facturées » de l'onglet Écritures, côté cabinet, pour un
  dossier basculé : l'état de chaque source (à écrire, à jour, à réécrire, à retirer, validée, ne s'écrit pas) se
  calcule dans `lib/ecrituresVentesFactureesEcran.ts`, sur des lectures faites en entier dans la même relecture que le
  brouillon ; ces lignes ne sont pas des ruptures de la piste d'audit, dans l'onglet comme dans la Checklist
  (`ligneDUneVenteFacturee`) → « L'ONGLET ÉCRITURES ÉCRIT LES VENTES FACTURÉES ». Le FEC, la piste d'audit et le
  lettrage les lisent depuis VF4c2 : chaque ligne retrouve son écriture composée par sa SOURCE et sa DATE, jamais par un
  montant ni un libellé, et seulement si les lignes de la source à cette date SONT cette écriture
  (`rattachementDesVentes`, `lib/ventesFactureesDesExports.ts`), dont elle prend le journal, la pièce et l'auxiliaire du
  411 ; une ligne qui ne se rattache plus reste hors du FEC, et le badge le dit ; un dossier basculé dont les ventes ne
  sont pas lues en entier n'exporte rien ; la piste d'audit cite la facture et l'empreinte de son exemplaire ou du CII
  transmis, le registre, le relevé ; le 411 se lettre par facture ; la validation les numérote (VF7c), son FEC celui
  d'avant → « LE FEC, LA PISTE D'AUDIT ET LE LETTRAGE LISENT LES VENTES FACTURÉES ». **Connexion bancaire** : 90
  jours sans nouvel accord → « LA CONNEXION BANCAIRE RÉCUPÈRE ».
- **Les ventes du client** : les essais exigent un client d'essai SANS « Ventes » → « LES VENTES DU CLIENT, EN BASE ».
  **Les devis** : leurs refus, que `devis.ts` redit, se confrontent au texte exporté (`devis.test.ts`) et se rejouent
  par `devis.sql`. **Articles, contacts, paramètres** : une ligne, un client de facture gardent leur COPIE ; rien ne se supprime (un contact
  s'efface) → « LES ARTICLES, EN BASE », « LES CONTACTS, EN BASE », « LES PARAMÈTRES DE FACTURATION, EN BASE ». Un prix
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
  le lundi sur `main` en quatre (décision du cabinet du 16/12/2026) : à chaque reprise, la session relit le dernier contrôle de la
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
  `valeursAGuetter.test.ts`) et dit au cabinet ce qui est paru et pas encore saisi ; elle ne saisit rien d'elle-même → « ONZIÈME VAGUE ».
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
