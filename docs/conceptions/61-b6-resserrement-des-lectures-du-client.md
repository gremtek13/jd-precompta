# 61 — B6 : le resserrement des lectures du client

Conçu le 04/12/2026, sans code, sans migration. Ce qui le motive : la relecture adverse de 285 à 291 (HISTORIQUE.md,
« 04/12/2026 — RELECTURE ADVERSE DE 285 À 291 ») — tout accès client d'un dossier, même réduit à la seule case « Notes de
frais » (la case d'un SALARIÉ, B7), lit en base toutes les pièces, leur texte lu et leurs fichiers, les documents
administratifs, les cotisations et les repères annuels. L'onglet Accès le dit (`CE_QUE_LIT_TOUT_ACCES`,
`TABLES_LUES_PAR_TOUT_ACCES`, `src/lib/droitsAcces.ts`), l'essai `supabase/essais/lecturesDeToutAcces.sql` le constate.

Ce qui se lit avant : CLAUDE.md, « Un resserrement vient en dernier », « Les droits sont en base », « Les écrans de l'espace
client — règles communes » ; HISTORIQUE.md → « L'ESPACE CLIENT, LOGICIEL DE GESTION DU CLIENT : LE PREMIER GROUPE, LA
PARITÉ, ET AU-DELÀ » (§ B.1, « Le resserrement des pièces (étape B6) », et MEG2-Q2, tranchée comme recommandé : « un accès sans
la case [Achats] ne lit plus que SES dépôts ») ; « LA BANQUE DU CLIENT : LE RESSERREMENT APPLIQUÉ » (le patron P7).

## 0. En dix lignes

1. Le mot `membre` de `client_du_dossier` et les sous-requêtes `exists (… memberships m … m.user_id = auth.uid())` ouvrent
   aujourd'hui à TOUT accès dix-sept policies de lecture sur dix-sept tables, celle du seau `pieces`, huit d'écriture (§ 1),
   et cinq fonctions `security definer`.
2. La cible : une **neuvième case, « Dossier »** — la lecture du dossier entier, celle d'aujourd'hui. Sans elle, un accès ne
   lit que **ses propres dépôts** (la pièce dont il est l'auteur, son texte lu, son fichier, son fil de précisions, le
   document qu'il a déposé) et ce que ses autres cases ouvrent déjà (§ 2).
3. « Banque », « Caisse » et « Achats » exigent « Dossier » (leurs écrans lisent toutes les pièces) ; « Ventes », « Comptes »,
   « Documents » et « Notes de frais » s'en passent. Le salarié de B7 : « Notes de frais » seule.
4. Les cinq accès d'aujourd'hui reçoivent « Dossier » dans la migration : rien ne change pour personne le jour où elle passe.
5. Trois lots, dans l'ordre de la règle : B6a ajoute (la case, l'auteur d'un document, une fonction de doublon), B6b bascule
   les écrans (une lecture refusée rend ZÉRO ligne sans erreur : six écrans croiraient le vide, § 3.2), B6c resserre.
6. MEG2-Q2 est amendée sur un point, dit au cabinet (B6-Q2) : un accès « Banque » ou « Caisse » sans « Achats » lit les
   pièces d'achat — leurs écrans les lisent déjà, et le relevé en montre les montants.

## 1. L'inventaire : ce que tout accès ouvre aujourd'hui

Tiré de l'export (`supabase/schema/`, la dernière définition de chaque policy, socle compris), confronté le 04/12/2026 au
catalogue de la production (`pg_policy`, en lecture : les mêmes soixante-deux policies qui nomment `memberships` ou
`client_du_dossier`). « Tout accès » = la branche `exists (select 1 from memberships m where m.dossier_id = … and m.user_id =
auth.uid())`, ou `client_du_dossier(dossier_id, 'membre')`, sans case.

### 1.1 En lecture

| Table ou seau | Policy (fichier de sa dernière définition) | Écrans du client qui s'en servent |
|---|---|---|
| `pieces` | `pieces_select` (20260907164915_multi_cabinet_rls, `to public`) | Accueil et « Mes pièces » (`ClientHome`, `ClientUpload` : toutes les pièces, `*`, pour « ce qu'il reste à envoyer » et « Mes derniers envois ») ; « Ma banque » (`ClientBanque`, toutes) ; « Ma simulation » (ventes validées) ; « Ma caisse » (`caisseClientLecture`) ; « Ma trésorerie » et « Mes achats » (achats) ; « Mes notes de frais » et « Mes demandes » (déjà filtrées `uploaded_by = moi`) ; « Mon analyse » (`journalDeLEspaceClientLecture`, `piece_deposee`) ; `ApercuDuFichier` ; le doublon au dépôt (`lib/extraction.ts`, `storage_hash`) |
| `piece_textes_ocr` | `piece_textes_ocr_select` (20260916191420, `to public`) | le doublon du texte au dépôt (`lib/doublonsTexte.ts`, `texte_md5` du dossier entier) |
| `piece_commentaires` | `piece_commentaires_select` (20260916185713, `to public`) | le fil de précisions de « Mes pièces » (`lib/commentaires.ts`, tout le dossier) |
| `documents_divers` | « membres peuvent lire leurs documents » (socle, `to public`) | Accueil et « Mes pièces » (tous) ; « Mes demandes » (`documentsEtDemandesLecture`, tous, pour joindre un dépôt) |
| `cotisations_declarees` | « membres peuvent lire leurs cotisations » (socle, `to public`) | Accueil, « Mes pièces », « Mon échéancier » (montants montrés sous « Banque » seulement : règle d'ÉCRAN), « Ma simulation » |
| `references_annuelles` | « membres peuvent lire leurs references annuelles » (socle) | « Ma simulation » (sous « Banque ») |
| `references_postes_annuels` | « membres peuvent lire leurs references postes » (socle) | « Ma simulation » |
| `informations_dossier` | « membres peuvent lire leurs informations » (socle) | « Mes informations » (`ClientInformations`, ouverte à tout accès) |
| `tiers_categories` | `tiers_categories_select` (socle) — les FOURNISSEURS du dossier et leur catégorie | aucun écran du client |
| `categories` | `categories_select` (20260919051942) ; les communes restent à tout connecté | « Ma simulation », « Ma caisse » |
| `sous_dossiers` | `sous_dossiers_select` (socle) | aucun écran du client |
| `exercices_clotures` | « membres lisent les exercices clotures de leur dossier » (20260922072149) | `lireAnneesCloturees` (Accueil, « Mes pièces ») |
| `demandes_cabinet`, `demandes_reponses`, `relances_demandes` | `…_lecture_membre` (20261203155725) | « Mes demandes » (ouverte à tout accès, MEG2-Q9) |
| `dossiers`, `cabinets` | `dossiers_select`, `cabinets_select` | la coque (nom, charte), partout |
| seau `pieces` | `pieces_storage_select` (20260908131238) : tout objet sous le dossier | l'aperçu d'un fichier (`lib/apercu.ts`, `ouvrirApercu`) |

Cinq fonctions `security definer` jugent sur `client_du_dossier(…, 'membre')` : `honoraires_deposes_au_dossier`
(20261112141335 : les factures d'honoraires déposées, « Mes pièces »), `pieces_jointes_ecartees_du_client` (20261013174021),
`couverture_du_releve` (20261112140829 : les mois couverts du relevé, Accueil et « Mes pièces »), `phase_des_exercices`
(20261107145111, l'état du dossier), `modules_ouverts_du_dossier` (20261119140325) ; et `repondre_a_la_demande`
(20261203155725), qui ne cite déjà qu'une pièce de l'appelant (`p.uploaded_by = auth.uid()`).

### 1.2 En écriture

| Table ou seau | Policy | Ce que tout accès y fait |
|---|---|---|
| `pieces` | `pieces_insert` (20261007104340) | déposer une pièce « à valider », `source = 'upload'`, auteur **nul ou lui-même** |
| `piece_textes_ocr` | `piece_textes_ocr_insert` (20260918091330) | poser le texte lu d'une pièce OU d'un document **du dossier**, de qui que ce soit |
| `piece_commentaires` | `piece_commentaires_insert` (20260916185713) | écrire sur le fil de toute pièce ou de tout document du dossier |
| `documents_divers` | « membres peuvent deposer des documents » (socle) | déposer un document, **sans colonne d'auteur** |
| `informations_dossier` | « … deposer leurs informations », « … modifier leurs informations » (socle) | écrire véhicule, jours travaillés, titres-restaurant du dossier |
| seau `pieces` | `pieces_storage_insert` ; `pieces_storage_orphelin_du_deposant` (20261201143000 : son orphelin, `owner_id`, quinze minutes) | déposer sous le dossier ; retirer son propre orphelin |

### 1.3 L'auteur, en base

`pieces.uploaded_by` existe (nullable, `reprise/ecarts_hors_export.sql`) ; en production le 04/12/2026 : 69 pièces déposées
avec auteur, 35 sans (dépôts anciens), 2 reçues par e-mail et 6 par Super PDP sans auteur (`receive-email` ne garde pas
l'expéditeur). `documents_divers` n'a pas d'auteur. Le seau a `owner_id`.

## 2. La cible

### 2.1 La règle retenue : une neuvième case, « Dossier »

« **Dossier** — tout le dossier en lecture : les pièces de chacun, leurs fichiers et leur texte lu, le fil des précisions,
les documents administratifs, les cotisations, les repères annuels, les informations du dossier. » C'est la lecture
d'aujourd'hui, nommée. Sans elle : ses propres dépôts, et ce que ses autres cases ouvrent par leurs policies à elles.

| Lecture | « Dossier » | sans « Dossier » |
|---|---|---|
| `pieces` | toutes | `uploaded_by = auth.uid()` |
| `piece_textes_ocr`, `piece_commentaires` | toutes | celles d'une pièce ou d'un document qu'il a déposés |
| `documents_divers` | tous | `deposant = auth.uid()` (colonne neuve, § 3.1) |
| seau `pieces` | tout le dossier | le fichier (`storage_path`, `lisible_path`) d'une ligne qu'il lit — B6-Q6 |
| `cotisations_declarees`, `references_*`, `informations_dossier`, `tiers_categories`, `categories` du dossier, `sous_dossiers`, `demandes_*` | oui | non |
| `dossiers`, `cabinets`, `exercices_clotures`, `modules_ouverts_du_dossier` | oui | oui (la coque ; B6-Q7) |

**Les gardes de la case** (sur le patron de `garder_droit_caisse`) : « Banque », « Caisse » et « Achats » exigent « Dossier »
(23514, pour tout auteur, l'insertion de restauration exceptée) — `ClientBanque` propose un justificatif parmi toutes les
pièces, « Ma caisse » paie une pièce du dossier, « Ma trésorerie » et « Mes achats » lisent les achats. « Ventes », « Comptes »,
« Documents », « Notes de frais » s'en passent : leurs écrans ne lisent aucune des tables du § 1.1 hors de leurs dépôts.

### 2.2 Les deux profils à tenir

- **Le salarié** (« Notes de frais » seule) : « Mes pièces » réduite au dépôt et à SES dépôts (avec leur fil), « Mes notes de
  frais ». Il ne lit ni les pièces du dirigeant, ni le texte lu, ni les fichiers, ni les cotisations, ni les repères. Une note
  qu'il saisit ne cite déjà que sa pièce (`notes_de_frais`, 20261203160830 : `v_piece.uploaded_by is distinct from auth.uid()`).
- **Le dirigeant** : « Dossier » cochée, et ce qu'il a d'autre ; rien ne change pour lui.

### 2.3 Les options écartées

- **(B) MEG2-Q2 à la lettre** : une branche de `pieces` par case (achats sous « Achats », pièces citées du relevé sous
  « Banque », pièces payées en espèces sous « Caisse », ventes validées sous « Banque »…). Six branches à joindre, autant de
  façons de croire le vide ; et « Ma banque » lit TOUTES les pièces pour proposer un justificatif. Écartée : plus de surface
  pour rien, le relevé montrant déjà les montants.
- **(C) une portée « complet / ses dépôts »** hors des cases : la même chose qu'une case, sans la trace des droits, sans
  `changer_droits_acces`, sans les phrases de l'onglet Accès. Écartée.
- **(D) « Notes de frais seule » vaut restreint** : une règle implicite ; l'accès sans aucune case est aujourd'hui le
  dirigeant qui dépose. Écartée.

## 3. Les lots, dans l'ordre « ajouter, basculer, resserrer »

### 3.1 B6a — ajouter (une migration, par l'outil si le détecteur la laisse passer)

- `memberships.droit_dossier boolean not null default false` (la convention : rien ne s'ouvre sans un geste) ;
  `update … set droit_dossier = true where not droit_dossier` pour les accès existants (B6-Q8).
- `client_du_dossier` : le mot `'dossier'` ; `droits_sur_le_dossier` : la clé `dossier` (`admin_du_dossier or …`), au
  caractère près le corps de `trois_cases_de_l_acces` plus une ligne, l'empreinte du corps remplacé vérifiée
  (`remplacementsDesPreparees.test.ts`).
- `changer_droits_acces` à neuf paramètres ; les formes à trois, quatre, cinq et huit l'appellent ; la contrainte
  `trace_des_droits_droit` admet `'dossier'` (un `drop constraint` puis `add` : le détecteur peut retenir l'outil, le cabinet
  colle alors) ; la liste du déclencheur `memberships_trace_des_droits`.
- La garde `garder_droit_dossier` (§ 2.1) ; la porte `_acces_avant_les_gardes` posée en clair (GARDES-Q1).
- `documents_divers.deposant uuid default auth.uid()` (nul pour l'historique et ce que dépose une Edge Function), et un index
  `(dossier_id, deposant)`.
- `doublon_au_depot(p_dossier_id uuid, p_empreinte_fichier text, p_empreinte_texte text) returns boolean` (`security definer`,
  accès vérifié avant toute lecture, rend un booléen et rien d'autre) — le doublon que le salarié ne verra plus en lisant.
- Aucune policy de lecture ne change : la branche « membre » couvre encore tout.

### 3.2 B6b — basculer les écrans (sans migration, sous `CASE_DOSSIER_PREVUE` puis levé)

Ce qui croirait le vide si B6c passait avant, et ce que chaque écran fait sans « Dossier » (la case lue à la base par
`droits_sur_le_dossier`, jamais devinée ; illisible : le côté fermé, aucun geste) :

1. **Accueil** (`ClientHome`) et **« Mes pièces »** (`ClientUpload`) : « ce qu'il reste à envoyer » réclamerait chaque relevé
   et chaque avis de cotisation (`pointsAEnvoyer` sur des listes vides) ; ni ce bloc, ni la couverture, ni les honoraires
   déposés, ni les pièces jointes écartées ; « Tes dépôts » seuls, sous une phrase qui le dit.
2. **« Mon échéancier »** : les cotisations vides se liraient « aucune échéance » : la route se ferme sans « Dossier » (B6-Q4).
3. **« Mes informations »** : un formulaire vide offert, dont l'écriture serait refusée : la route se ferme.
4. **« Mes demandes »** : fermée sans « Dossier » (B6-Q4) ; avec, la liste des documents à joindre reste la sienne.
5. **« Mon analyse »** (ouverte par « Ventes » seule) : le journal (`piece_deposee`) ne compterait que ses dépôts : la source
   se tait et le dit.
6. **Le dépôt** (`lib/extraction.ts`, `lib/doublonsTexte.ts`) : le doublon passe par `doublon_au_depot`, pour tout accès client.
7. **L'aperçu** (`ouvrirApercu`) : rien à changer — il n'ouvre que le fichier d'une ligne lue.

Côté cabinet : la case « Dossier » dans l'onglet Accès (`lib/droitsAcces.ts` : sa définition, `ceQueDisentLesCases`, la phrase
qui remplace `CE_QUE_LIT_TOUT_ACCES` — « sans la case, ses propres dépôts seulement » —, le refus de « Banque », « Caisse »,
« Achats » sans elle dit avant le clic) ; `droitsAcces.test.ts` confronte la phrase aux policies de l'export, état par état.
`useDroitsAffiches`, `AuthContext` : la clé `dossier`, faux sur une lecture ratée.

### 3.3 B6c — resserrer (une migration présentée au cabinet ; collée, ses `drop policy` retenant l'outil)

Chaque policy du § 1.1 et du § 1.2 récrite `to authenticated`, la branche « membre » remplacée par `client_du_dossier(dossier_id,
'dossier')` ou par la branche de l'auteur :

- `pieces_select` : `admin_du_dossier(dossier_id) or client_du_dossier(dossier_id, 'dossier') or (uploaded_by = (select
  auth.uid()) and client_du_dossier(dossier_id, 'membre'))`. `pieces_insert` : l'auteur **exigé** (`uploaded_by = auth.uid()`,
  plus de nul ; `lib/depot.ts` passe aujourd'hui `?? null`, corrigé en B6b).
- `piece_textes_ocr_select` et `_insert`, `piece_commentaires_select` et `_insert` : la pièce ou le document cité lu par
  l'appelant (`exists` sur `pieces`/`documents_divers` sous la même règle).
- `documents_divers` : lecture « Dossier » ou `deposant = auth.uid()` ; dépôt du client avec `deposant = auth.uid()` exigé.
- `cotisations_declarees`, `references_annuelles`, `references_postes_annuels`, `informations_dossier` (trois), `tiers_categories`,
  `sous_dossiers`, `categories_select` (la branche du dossier), `demandes_*_lecture_membre` (selon B6-Q4) : « Dossier ».
- `pieces_storage_select` : « Dossier », ou une fonction `fichier_de_ses_depots(name)` (`security definer`, sur le patron de
  `fichier_fige`) qui cherche une ligne de l'appelant par `storage_path` ou `lisible_path` ; un index sur `pieces(storage_path)`
  et `documents_divers(storage_path)`.
- Les fonctions : `honoraires_deposes_au_dossier`, `pieces_jointes_ecartees_du_client`, `couverture_du_releve` passent à
  « Dossier » ; `phase_des_exercices` et `modules_ouverts_du_dossier` restent à tout accès. À relire aussi, sans changement
  attendu : `pieces_citees_de_la_simulation` et `reprise_de_la_facture` (20261111204440, sous « Ventes » : elles rendent des
  pièces citées à un accès qui peut n'avoir pas « Dossier » — B6-Q2), les fonctions de la caisse et des achats (gardées par
  leur case, qui exige désormais « Dossier »).

### 3.4 Les essais

- `lecturesDeToutAcces.sql` : les étapes CONSTAT 1 et 2 se reprennent (sans « Dossier » : 0 pièce du chef, 0 texte, 0 document,
  0 cotisation, 0 repère) ; trois étapes neuves — un accès « Dossier » lit tout ; sans elle, il lit sa pièce, son texte, son fil,
  son document, son fichier ; il ne lit pas le fichier du chef par son chemin.
- `rls.sql`, un bloc **LD** (« La lecture du dossier entier, B6 ») sur le patron de 3bis/4bis de P7 : chaque table du § 3.3 sous
  trois profils (accès sans « Dossier », avec, cabinet), refus d'écriture en 42501, et des mutations qui virent au rouge (la
  branche de l'auteur ôtée, `deposant` ignoré, la garde de la case retirée) ; EN ATTENTE tant que B6c manque.
- La garde : un essai `caseDossier.sql` (« Banque » sans « Dossier » refusée en 23514 pour tout auteur ; la restauration passe).
- `traceDesDroits.sql`, `accesOuvertsParLaFonctionSeule.sql` (ACCES1), le TC de `rls.sql` : la neuvième case.
- Les trois contrôles de l'export après chaque migration ; le banc des préparées (`outils/preparees/banc.py`).

## 4. Ce qui ne change pas, les risques, le retour

**Ne change pas** : la lecture du cabinet ; ce que lisent « Ventes », « Banque », « Caisse », « Comptes », « Achats », « Documents »
et « Notes de frais » par leurs policies propres ; le dépôt (seau et ligne) ; le retrait de son orphelin ; la coque
(`dossiers`, `cabinets`) ; les Edge Functions (`receive-email`, `plateforme-agreee` écrivent sous la clé du service).

**Risques.**
- Une pièce sans auteur (e-mail, plateforme, les 35 dépôts anciens) n'est lue que sous « Dossier » : le salarié qui envoie son
  justificatif par e-mail ne le voit pas et ne peut le citer dans sa note (B6-Q5).
- Un écran oublié en B6b croit le vide : l'inventaire des lecteurs (§ 1.1) se refait au moment de B6b par un scanner qui part
  de chaque `from('…')` des écrans du client, jamais de cette liste.
- `pieces_select` se juge par ligne : `client_du_dossier` est `stable`, une sous-requête indexée par `(dossier_id, user_id)` ;
  à mesurer sur le banc de charge (3 000 pièces) avant B6c.
- La neuvième case touche la trace, `changer_droits_acces` et l'onglet Accès : le même chantier que B1, les mêmes copies.

**Retour.** B6c : recréer les policies d'hier (un élargissement : l'accord du cabinet). B6b : baisser `CASE_DOSSIER_PREVUE`.
B6a : un `drop column` sur `memberships.droit_dossier` et `documents_divers.deposant`, `changer_droits_acces` rendu à huit, la
contrainte de la trace rendue — destructif, collé par le cabinet, et seulement après B6c défait.

## 5. Les questions au cabinet

- **B6-Q1** (posée le 04/12/2026) — Faire B6 avant d'ouvrir un accès à un salarié ? *Recommandation : oui ; jusque-là, aucun
  accès « Notes de frais » à un salarié.*
- **B6-Q2** — La règle : une case « Dossier » (la lecture d'aujourd'hui, nommée), exigée par « Banque », « Caisse » et
  « Achats », sans laquelle un accès ne lit que ses dépôts. Elle amende MEG2-Q2 : un accès « Banque » sans « Achats » lit les
  pièces d'achat. *Recommandation : (A) oui.* (B) MEG2-Q2 à la lettre, une branche par case ; (C) une portée hors des cases.
- **B6-Q3** — Un accès neuf naît sans « Dossier » (la convention des cases), l'onglet Accès demandant aussitôt « le dirigeant
  (tout le dossier) ou un salarié (ses dépôts) ? », sans choix d'office. *Recommandation : oui.* L'autre voie : née cochée.
- **B6-Q4** — Sans « Dossier », « Mon échéancier », « Mes informations » et « Mes demandes » se ferment ; « Documents »,
  « Comptes » et « Ventes » restent possibles. *Recommandation : oui (les demandes du cabinet s'adressent à l'entreprise).*
- **B6-Q5** — Une pièce sans auteur (e-mail, plateforme, dépôts anciens) reste lue sous « Dossier » seule ; aucun expéditeur
  n'est gardé pour la rendre à son auteur (RGPD.md, `receive-email`). *Recommandation : oui, la consigne au salarié étant de
  déposer dans l'application.*
- **B6-Q6** — Le fichier d'une pièce, sans « Dossier » : lu par sa LIGNE (il suit la pièce, un fichier remplacé par le cabinet
  compris) plutôt que par `owner_id` du stockage. *Recommandation : par la ligne.*
- **B6-Q7** — `dossiers`, `cabinets`, `exercices_clotures` restent lus par tout accès (la coque) ; l'examen des colonnes de
  `dossiers` (adresse de collecte, statut de TVA, réglages) se fait plus tard, à part. *Recommandation : oui.*
- **B6-Q8** — Les accès existants (cinq, fictifs) reçoivent « Dossier » dans la migration. *Recommandation : oui.*

## 6. Les réponses du cabinet (04/12/2026)

Toutes à la recommandation, (A) :

- **B6-Q1 (A)** — B6 se fait avant tout accès ouvert à un salarié ; jusque-là, les accès ne vont qu'au dirigeant.
- **B6-Q2 (A)** — Une neuvième case, « Dossier », exigée par « Banque », « Caisse » et « Achats » ; sans elle, un accès ne lit
  que ses propres dépôts (MEG2-Q2 amendée : « Banque » sans « Achats » lit les pièces d'achat).
- **B6-Q3 (A)** — Un accès neuf naît sans « Dossier » ; l'onglet Accès demande à la création « le dirigeant ou un salarié ? »,
  sans choix d'office.
- **B6-Q4 (A)** — Sans « Dossier », « Mon échéancier », « Mes informations » et « Mes demandes » se ferment ; « Ventes »,
  « Comptes » et « Documents » restent possibles.
- **B6-Q5 (A)** — Une pièce sans auteur (e-mail, plateforme, dépôts anciens) n'est lue que sous « Dossier ».
- **B6-Q6 (A)** — Le fichier d'une pièce se lit, sans « Dossier », par sa ligne.
- **B6-Q7 (A)** — `dossiers`, `cabinets` et `exercices_clotures` restent lus par tout accès.
- **B6-Q8 (A)** — Les accès existants reçoivent « Dossier » dans la migration.

### 6.1 Ce que B6a a précisé en se préparant (`supabase/preparees/20261204164000_case_dossier_de_l_acces.sql`)

- **La case vraie sur l'existant, sans mise à jour** : la colonne s'ajoute `not null default true` (Postgres donne la valeur
  aux lignes présentes sans les réécrire), puis son défaut passe à `false`. Aucun déclencheur ne part, donc aucune ligne de
  trace : la case nomme ce qui était, personne ne l'a cochée. Le `update` du § 3.1 aurait écrit une ligne de trace par accès,
  sous un auteur nul.
- **La garde juge ce qui ARRIVE** (le patron de `garder_droit_caisse`) : une des trois cases cochée sur un accès sans
  « Dossier », « Dossier » décochée sous l'une d'elles, un accès inséré ainsi ; 23514 pour tout auteur, l'insertion du
  super-administrateur exceptée (la restauration). Après l'écriture : la RLS juge avant elle, et `memberships` porte déjà la
  porte `_acces_avant_les_gardes` — rien à poser.
- **Le prédicat de B6c s'appelle `lit_le_dossier(dossier_id)`** (`admin_du_dossier` ou la case), posé sans lecteur.
- **`doublon_au_depot` reçoit le TEXTE lu, pas son empreinte** : la base la refait par l'expression même de
  `piece_textes_ocr.texte_md5` (vérifiée par la garde de tête), qu'un navigateur ne saurait refaire au caractère près (pas de
  MD5 dans WebCrypto, et le `trim` de Postgres n'est pas celui de JavaScript) ; un texte sans caractère visible ne se compare à
  rien ; l'empreinte du fichier, si elle est donnée, est un SHA-256 en hexadécimal minuscule.
- **`documents_divers.deposant`** : sans clé étrangère (le patron de `trace_des_droits.auteur_id`), nul pour l'historique.
- **Le texte porte un `drop constraint`** (la contrainte de la trace, reposée aussitôt avec « dossier ») : le cabinet la colle.
- **Reprouvée à 293** (04/12/2026, CODEMAIL et ACCES1 en production) : les gardes de tête tiennent, la préparée et son retour
  n'ont pas changé. Depuis ACCES1, l'insertion directe d'un accès par un compte qui n'est pas super-administrateur se refuse
  par la RLS (42501) avant la garde, et aucune policy n'ouvre la mise à jour d'un accès : la garde juge dès lors les écritures
  de `changer_droits_acces` et celles sous la clé du service (l'insertion de `create-client-access` ne porte aucune case) ;
  l'insertion du super-administrateur passe (la restauration).

### 6.2 Ce qui attend B6b et B6c (relevé en préparant B6a)

- **B6b** : la restauration d'une sauvegarde d'avant B6a pose la case vraie et `deposant` nul (sinon ses accès « Banque »
  reviennent sans « Dossier ») ; `AuthContext` et l'onglet Accès lisent et écrivent la case (la forme à neuf, « le dirigeant
  ou un salarié ? » à la création) ; la vue de la trace connaît le mot `dossier` ; `lib/depot.ts` passe l'auteur sans `?? null` ;
  le dépôt appelle `doublon_au_depot` (l'empreinte du fichier, comme aujourd'hui `fichierDejaPresent`). Le collage de B6a et la
  levée de `CASE_DOSSIER_PREVUE` se font le même jour : entre les deux, l'onglet Accès ne sait pas cocher « Dossier », et un accès
  créé dans l'intervalle ne reçoit pas « Banque » (23514).
- **B6c** : la policy de dépôt du client dans `documents_divers` exige `deposant = auth.uid()` (aujourd'hui, un membre pourrait
  y écrire le compte d'un autre) ; les policies du § 3.3 lisent `lit_le_dossier` (préparée, sa règle dépliée : § 7.2) ; le bloc
  LD de `rls.sql`.

### 6.3 Une question nouvelle

- **B6A-Q1** — Le module de la case « Dossier » (conception 56, § 1.3 : une case ne s'offre que si son module est ouvert).
  *Recommandation : (A) le socle*, comme « Mes pièces » et « Caisse » : la case nomme la lecture que tout accès a aujourd'hui ;
  sous l'espace client, un cabinet qui n'a que le socle verrait ses accès traités à l'écran comme « sans Dossier » (ses seuls
  dépôts) quand la base les lirait encore, l'option n'étant pas une frontière de confidentialité (§ 3.1). (B) l'espace client.
  Déclarée au socle d'ici là (`MODULE_DES_CASES_PREPAREES`), sans effet tant qu'aucun écran ne lit la case.

### 6.4 B6b, première partie : les écrans du cabinet, la lecture, la restauration et le dépôt (04/12/2026)

Tout derrière `CASE_DOSSIER_PREVUE` baissé (`lib/caseDossier.ts`), qui se lève le jour du collage de B6a ; baissé, rien ne
change (`caseDossierEcrans.test.ts`), levé, prouvé par paramètre ou par `vi.mock` (`AccesTab.caseDossier.test.tsx`,
`depotCaseDossier.test.ts`).

- **L'onglet Accès** : la colonne lue, la case « Dossier » en dernier, la forme à neuf de `changer_droits_acces` ; la garde
  redite avant le clic sur l'accès lu (`refusDeLaCaseDossierDansLAcces`) ; la phrase `ceQueDitLaCaseDossier`, À CÔTÉ de
  `CE_QUE_LIT_TOUT_ACCES`, qui reste vraie tant que B6c n'est pas collée et ne se remplace qu'avec lui.
- **La création** (B6-Q3 (A)) : « Pour qui est cet accès ? », sans réponse d'office ; le dirigeant reçoit la case par
  `changer_droits_acces` sitôt l'accès relu (retrouvé seul à son adresse dans la liste lue en entier, `accesCreeDansLaListe`) ;
  un échec se dit, l'accès reste sans elle. « Un salarié » est dit et grisé tant que les lectures ne sont pas resserrées
  (`LECTURES_DU_CLIENT_RESSERREES`, faux ; B6-Q1 (A)) : un salarié créé avant B6c lirait le dossier entier (B6B-Q1).
- **La lecture** : `AuthContext` lit `droit_dossier`, `Domaine` porte `dossier`, `droitsMasques` la masque ; la clé passe de
  `MODULE_DES_CASES_PREPAREES` à `MODULE_DE_LA_CASE` au lever (`modulesDesCasesSelon`), au socle (B6A-Q1 pas tranchée) ; la
  vue de la trace connaît le mot.
- **La restauration** : `contenuALaRestauration` applique `ligneDAvantLaCaseDossier` au plan de réinsertion et à sa
  vérification ; la sauvegarde porte les colonnes d'elle-même.
- **Le dépôt du client** (`lib/depot.ts`, sa seule copie : les dépôts du cabinet lisent tout le dossier) : le doublon par
  `doublon_au_depot` (l'empreinte seule, comme hier ; le texte lu n'est pas comparé au dépôt), un rendu illisible jamais
  « pas de doublon » ; l'auteur exigé avant tout envoi, passé sans `?? null`.
- **Reste de B6b** (§ 3.2, points 1 à 5) : les écrans du client sans « Dossier » (« Tes dépôts » seuls, les routes fermées,
  la source de « Mon analyse » tue), sur `caseDossierDuRendu` ; à concevoir avec B6c, qui seul les rend vrais (B6B-Q3).

### 6.5 Les questions de B6b

- **B6B-Q1** — Offrir « Un salarié » à la création avant B6c ? *Recommandation : (A) non*, grisé avec sa raison : la base lui
  ouvrirait le dossier entier, case ou non (B6-Q1 (A)). (B) l'offrir avec un avertissement ; (C) le lever avec B6c seulement,
  dans la même mise en production.
- **B6B-Q2** — « Dossier » dans la recommandation de la double authentification (`CASES_QUI_RECOMMANDENT`) ? *Recommandation :
  (A) oui, au lever de B6c* : c'est alors elle qui ouvre les pièces des autres et leurs fichiers ; avant, tout accès les lit.
  (B) dès le lever de `CASE_DOSSIER_PREVUE` ; (C) jamais (« Banque » et « Achats », qui la supposent, recommandent déjà).
- **B6B-Q3** — Les écrans du client sans « Dossier » (§ 3.2, points 1 à 5) : *Recommandation : (A) la seconde partie de B6b,
  préparée avec B6c* et levée dans la même mise en production, puisqu'avant B6c ils diraient « tes dépôts seuls » d'un client
  qui lit tout. (B) les écrire dès maintenant derrière `CASE_DOSSIER_PREVUE` ; (C) derrière un drapeau à eux.

### 6.6 B6b, seconde partie : les écrans du client devant le resserrement (04/12/2026)

Tout derrière `LECTURES_DU_CLIENT_RESSERREES` (`lib/caseDossier.ts`, faux ; l'onglet Accès l'importe au lieu de sa copie locale),
qui ne se lève qu'APRÈS `CASE_DOSSIER_PREVUE`, dans le commit qui suit le collage de B6c (B6B-Q3 (A)). Baissé, aucun écran ne
change et AUCUN appel ne part en plus (la case n'est pas relue) : chaque test d'écran joue les deux états par un accesseur.
Levé, la case « Dossier » est RELUE à la base par `droits_sur_le_dossier` (`lib/lecturesDuClientLecture.ts`, `porteeDuRendu` :
`dossier`, `ses_depots`, `illisible`, ce dernier du côté fermé, jamais « le dossier entier ») ; la règle et les mots dans
`lib/lecturesDuClient.ts`, pur.

**L'inventaire, écran par écran, contre la liste de B6c (§ 7.1).**

| Écran du client | Ce qu'il lit que B6c ferme sans « Dossier » | Levé, sans la case |
|---|---|---|
| « Mes informations » | `informations_dossier` (lu et écrit) | route fermée, la phrase `PHRASE_DE_LA_ROUTE_FERMEE` (`SousLaLectureDuDossier`) |
| « Mes demandes » | `demandes_cabinet`, `demandes_reponses`, `repondre_a_la_demande` | route fermée |
| « Mon échéancier » | `cotisations_declarees`, `references_*` | route fermée |
| Accueil (`ClientHome`) | pièces et documents des autres, cotisations, couverture du relevé, pièces jointes écartées | « Tes dépôts » seuls (`uploaded_by`, `deposant`), sous `PHRASE_DE_TES_DEPOTS` ; ni « ce qu'il reste à envoyer », ni relevés, ni cotisations, ni échéances ; aucune tuile des trois routes ; le dépôt reste offert |
| « Mes pièces » (`ClientUpload`) | les mêmes, plus les honoraires déposés et les clôtures | « Tes dépôts » seuls ; ni pièces jointes écartées, ni honoraires déposés, ni adresse de collecte (B6B2-Q1) ; le fil des précisions inchangé (après B6c, ses seules pièces : celles affichées) |
| Barre du bas, barre latérale (`Layout`) | — | aucune entrée vers les trois routes (la case lue par `AuthContext`) ; le menu « … » n'en porte aucune |
| « Mon analyse » | `pieces`, `piece_commentaires` (le journal) | les sources `piece_deposee` et `precision_piece` passent sous la case `dossier` (`journalDeLEspaceClient.ts`) : tues, et dites (« des pièces du dossier »), jamais 0 ; case illisible : `droits_illisibles` |

Inchangés, relus un par un : « Mes ventes », « Mes comptes », « Mes documents », les lettres de mission, « Mes notes de frais »
(ses pièces à lui), la carte de l'état du dossier (`phase_des_exercices`), l'avis d'un changement de RIB, l'aperçu d'un fichier ;
« Ma banque », « Ma caisse », « Mes achats », « Ma trésorerie », « Ma simulation » supposent « Dossier » (la garde 23514 de B6a) ;
le dépôt (première partie, `doublon_au_depot`).

**Pas fait, sur instruction** : la relance par e-mail d'une demande vers un accès sans « Dossier » (B6C-Q3) ; « Un salarié »
reste grisé tant que le drapeau est baissé (B6B-Q1), et s'offre au lever ; la recommandation de la double authentification
inchangée (B6B-Q2) ; aucun masquage de « Banque », « Caisse », « Achats » dans `useDroitsAffiches` (la base les refuse déjà
sans « Dossier »).

**Questions.**

- **B6B2-Q1** — L'adresse de collecte par e-mail montrée à un accès sans « Dossier » ? Ce qu'il envoie par là n'a pas d'auteur
  (B6-Q5) : il ne le reverrait jamais dans « Tes dépôts ». *Recommandation : (A) la taire* (fait, derrière le drapeau), la phrase
  de « Tes dépôts » disant que l'e-mail reste chez le cabinet. (B) la montrer avec une mise en garde ; (C) poser l'auteur des
  dépôts par e-mail (une migration et `receive-email`).
- **B6B2-Q2** — Les entrées de navigation suivent la case lue à la connexion (`AuthContext`), les routes la case relue : une case
  ôtée en cours de session laisse l'entrée jusqu'au rechargement, la route la refusant. *Recommandation : (A) s'en tenir là* ;
  (B) relire la case à chaque changement de société dans la coque (un appel de plus par navigation).

## 7. B6c préparée (04/12/2026)

`supabase/preparees/20261204200000_lectures_du_client_resserrees.sql`, n° 25 du tableau des préparées (« Après » 24), son retour
`supabase/preparees/retour/20261204200100_…` ; l'essai `supabase/essais/lecturesDuClientResserrees.sql` et le bloc **LD** de
`rls.sql`. Rien n'est appliqué ; aucun écran ni module (la seconde partie de B6b et la phrase de l'onglet Accès viennent avec
elle, B6B-Q3).

### 7.1 Ce qu'elle fait

Vingt et une policies récrites **en place** (`alter policy`, sous leur nom d'hier), toutes `to authenticated`, deux fonctions
neuves et quatre fonctions récrites — le § 3.3, avec ce que la préparation et sa relecture adverse (§ 7.5) ont précisé :

- **`pieces`** : le dossier entier pour le cabinet ou un accès « Dossier » ; sinon la pièce dont l'accès est l'auteur, l'accès
  au dossier toujours exigé. Le dépôt du client exige l'auteur (`uploaded_by = auth.uid()`) et un fichier neuf de l'appelant
  (`fichier_neuf_de_l_appelant(storage_path)`, § 7.5), le reste du dépôt d'hier inchangé.
- **`piece_textes_ocr`, `piece_commentaires`** : de même, par la pièce ou le document cité, en lecture comme en écriture.
- **`documents_divers`** : « Dossier », ou le document que l'accès a déposé ; le dépôt du client exige `deposant = auth.uid()`
  (le défaut que B6a a posé) et, comme une pièce, un fichier neuf de l'appelant.
- **« Dossier » seul** : `cotisations_declarees`, `references_annuelles`, `references_postes_annuels`, `informations_dossier`
  (lire, déposer, modifier), `demandes_cabinet`, `demandes_reponses`, `relances_demandes` ; **le dossier entier** :
  `tiers_categories`, `sous_dossiers`, la branche du dossier de `categories` (les communes restent à tout connecté).
- **Le seau `pieces`** : le dossier entier ; sinon le fichier d'une ligne de l'appelant, par `fichier_de_ses_depots(name)`
  (neuve, `security definer`, sur le patron de `fichier_designe` : la pièce par `storage_path` ou `lisible_path`, le document
  par `storage_path`, B6-Q6 (A) — jamais par `owner_id`) ; et son propre fichier qu'aucune ligne ne désigne encore, le quart
  d'heure de son dépôt (la fenêtre de `pieces_storage_orphelin_du_deposant`, que la suppression de l'API relit, B6C-Q2).
- **Quatre fonctions à « Dossier »**, leur corps d'hier au mot près : `couverture_du_releve`,
  `pieces_jointes_ecartees_du_client`, `honoraires_deposes_au_dossier`, et `repondre_a_la_demande` (B6C-Q1).
- Les commentaires de `lit_le_dossier` (sa règle dépliée, § 7.2) et de `fichier_designe`.

Le texte n'a ni `drop`, ni `delete`, ni `truncate` : l'outil l'applique (le § 3.3 prévoyait des `drop policy` retenant
l'outil ; `alter policy` garde les noms, que d'autres essais et l'export citent). Le retour rend les vingt et une policies,
les quatre fonctions et les commentaires d'hier au mot près, puis retire les deux fonctions neuves (`drop function`) : un
élargissement, collé par le cabinet.

### 7.2 La règle de `lit_le_dossier` dépliée (B6C-Q4)

Le § 6.2 voulait que les policies lisent `lit_le_dossier`. Mesuré sur la copie (3 000 pièces, leur texte lu et leurs fichiers
dans un dossier jetable ; une lecture entière, le minimum de neuf passages ; deux tours, sur une machine chargée) :

| lecture entière | hier | B6c, `lit_le_dossier` appelé | B6c, sa règle dépliée |
|---|---|---|---|
| le cabinet (pièces, textes lus, fichiers) | 137 à 218 ms | 478 à 686 ms | 124 à 169 ms |
| un accès « Dossier » (de même) | 140 à 196 ms | 750 à 1 178 ms | 165 à 223 ms |
| sans « Dossier » : ses 1 500 pièces (hier les 3 000) | 146 à 186 ms | 967 à 1 177 ms | 200 à 210 ms |
| sans « Dossier » : leurs textes lus | 143 à 225 ms | 1 614 à 1 617 ms | 338 à 372 ms |
| sans « Dossier » : le listage du seau | 158 à 238 ms | 1 184 à 1 806 ms | 607 à 660 ms |

Chaque appel d'une fonction `security definer` se paie à chaque ligne ; `lit_le_dossier` en ajoutait un. Dépliée —
`admin_du_dossier(…) or client_du_dossier(…, 'dossier')`, le texte même du § 3.3 —, le cabinet et un accès « Dossier » lisent
comme hier. Un accès sans « Dossier » paie ses propres conditions (l'auteur, et pour un texte lu la pièce relue sous sa
policy), et un listage du seau un appel de `fichier_de_ses_depots` par fichier ; aucun écran du client ne liste le seau (les
trois `list()` de `src/` sont du cabinet). Le prix : la règle est recopiée dans neuf policies ; la garde de tête vérifie le
corps de `lit_le_dossier`, la garde de fin refuse qu'une policy l'appelle, son commentaire dit que la changer, c'est changer
ces policies, et l'essai lie les deux (étapes 38 à 44, mutations M36 et M37).

### 7.3 Les preuves (copie en PostgreSQL 17 de `replique_mere17`, à 293)

Celles de la préparation, avant sa relecture adverse ; les chiffres d'après elle sont au § 7.5.

- L'essai : 86 lignes, 83 vrais, 0 faux sous B6c ; trente-sept mutations qui mordent (chaque policy, `client_du_dossier`, les
  conditions de `fichier_de_ses_depots` et de la fenêtre, chaque fonction, la relecture d'un dépôt accepté, `lit_le_dossier`
  changé sans les policies) ; EN ATTENTE sans elle, sous B6a seule comme à 293.
- `rls.sql` : sous B6c, 346 · 1 570 · 0 · 214 sur 214, 7 EN ATTENTE, le bloc LD juste ; sous B6a seule et à 293 (de même
  après les retours de la chaîne), 343 · 1 531 · 0 · 207 sur 207, 8 EN ATTENTE, LD compris.
- Quinze essais remis aux trois états (293, B6a, B6c) : `cabinetNeuf`, `caseDossier`, `couvertureDuReleveParCompte`,
  `depotDesHonoraires`, `depotOrphelinDuClient`, `documentsCabinet`, `documentsCabinetSuppression`, `exemplairesDesFactures`,
  `identiteFacturesRecues`, `lecturesDeToutAcces`, `piecesHorsDeFrance`, `piecesJointesEcartees`, `receptionPlateforme`,
  `relanceDesDemandesParEmail`, `restaurationEtSuppressionDUnDossier` — un accès d'essai porte « Dossier » quand la base l'a, un
  dépôt du client son auteur, et ce que B6c ferme s'attend fermé.
- Le banc du leurre : les treize de ces essais joués en production (`rls.sql` compris), SÛRS sous B6c et à 293.
- Le banc des préparées : `seules 25` JUSTE — appliquée sous `proprietaire`, la seconde application refusée, ses vingt-cinq
  essais et les communs justes, le retour rendant la signature étendue de B6a seule, réappliquée ; la chaîne (12 à 19, 23, 24,
  25, 20) JUSTE — `rls.sql` 368 · 1 801 · 0 · 239 sur 239 au bout, `fonctionsDuDossierParDAutres` 568 appels, 0 en faute,
  les retours rendant la signature, le socle (85) et l'inventaire (4 014) du départ.

### 7.4 Les questions

- **B6C-Q1** — `repondre_a_la_demande` à « Dossier ». *Recommandation : (A) oui* : sans « Dossier », les demandes ne se lisent
  plus (B6-Q4 (A)), « Mes demandes » se ferme ; répondre à ce qu'on ne lit pas n'a pas d'objet. (B) la laisser à tout accès.
- **B6C-Q2** — La lecture du seau rend à un accès sans « Dossier » son propre fichier qu'aucune ligne ne désigne, le quart
  d'heure de son dépôt. *Recommandation : (A) la garder* : la suppression de l'API du stockage relit l'objet sous cette policy ;
  sans elle, un salarié ne retirerait plus son orphelin (DEPOT-CLIENT-Q1), et une insertion qui relit sa ligne serait refusée.
  Elle n'ouvre que ce qu'il vient de déposer et qu'aucune ligne ne cite. (B) la retirer, et accepter ses orphelins.
- **B6C-Q3** — La relance d'une demande par e-mail (`send-email`, B3b) part vers l'accès que le cabinet choisit, et nomme l'objet
  et l'échéance « que l'accès lit déjà dans « Mes demandes » » : sous B6c, un accès sans « Dossier » ne les lit plus.
  *Recommandation : (A) la relance refusée vers un accès sans « Dossier »*, par `send-email` (la case lue avec l'accès) et par
  l'écran, qui ne l'offre pas ; à faire avec la seconde partie de B6b, avant B6c. (B) l'envoyer sans l'objet ; (C) rien.
- **B6C-Q4** — La règle de `lit_le_dossier` dépliée dans neuf policies (§ 7.2). *Recommandation : (A) dépliée*, au prix de la
  recopie, que la garde de tête, la garde de fin, le commentaire et l'essai tiennent. (B) appelée : une seule règle, trois à
  six fois plus lent pour le cabinet et un accès « Dossier ».
- **B6C-Q5** (relecture adverse, § 7.5) — Le fichier neuf exigé aussi d'un accès « Dossier ». Sans « Dossier », l'exiger est la
  décision B6-Q6 (A) elle-même : sans lui, une ligne forgée rendait le fichier d'autrui. Un accès « Dossier » lit déjà tout le
  dossier : pour lui, l'exigence ne ferme que la ligne posée sur le fichier d'autrui ou sur un fichier déjà désigné — qu'aucun
  écran ne pose (`src/lib/depot.ts` désigne toujours le fichier qu'il vient de déposer), mais dont le retrait par le cabinet
  emporterait le fichier de l'autre ligne. *Recommandation : (A) pour tout accès client*, comme préparé (l'étape 51 et M43 de
  l'essai le gardent). (B) pour le seul accès sans « Dossier » : `client_du_dossier(dossier_id, 'dossier') or
  fichier_neuf_de_l_appelant(storage_path)` dans les deux dépôts, le risque du retrait laissé à la ligne d'un dirigeant.
- **B6C-Q6** (relecture adverse, § 7.5) — Deux dépôts concurrents d'un même client sur son même fichier neuf. Rien ne les
  sérialise : deux transactions passent toutes deux (éprouvé sur la copie), deux lignes à lui sur son fichier ; dans une même
  instruction ou une même transaction, la seconde se refuse (la porte voit la première). Il n'en lit rien de plus (`owner_id`,
  que l'API du stockage pose, ne court pas) ; le seul effet : le retrait de l'une par le cabinet, comme un doublon,
  emporterait le fichier de l'autre, hors d'une année validée (`fichier_fige`). Aucun écran ne le fait (`src/lib/depot.ts`
  tire un chemin neuf à chaque dépôt). *Recommandation : (A) laisser, dit dans RISQUES* : un abus sans lecture de plus, plus
  étroit qu'aujourd'hui, où le dépôt du client ne juge aucun fichier. (B) sérialiser : `fichier_neuf_de_l_appelant` en
  plpgsql volatile, qui prend `pg_advisory_xact_lock(hashtextextended('fichier_neuf:' || chemin, 0))` avant de chercher ;
  la seconde transaction attend la première, puis la voit (un verrou par dépôt du client ; l'essai, `rls.sql` et la garde de
  fin, qui la disent `stable`, repris). (C) l'unicité du fichier désigné, pour tout auteur, en base (deux tables : un registre
  ou une garde sous verrou), après un relevé de la production : la policy du cabinet accepte une seconde ligne sur un fichier
  déjà désigné (l'attaque A3h de la copie).

### 7.5 La relecture adverse (04/12/2026) : une ligne du client ne désigne qu'un fichier neuf de lui

**Le défaut, prouvé** sur une copie de la réplique à 293 (PostgreSQL 17), B6a puis B6c telle que préparée : le dépôt du client
exigeait l'auteur, jamais le fichier, et `fichier_de_ses_depots` rend au client le fichier que désigne une de ses lignes. Un accès
sans « Dossier » a posé, à son nom, une pièce sur le fichier de la pièce du chef, un document sur celui d'un document du chef, un
document sur le fichier d'une pièce sans auteur (que B6-Q5 (A) réserve à « Dossier ») et une pièce sur un orphelin du chef : les
quatre acceptées, le seau lui rendait les sept fichiers du dossier au lieu de ses trois. Le resserrement se contournait d'une
écriture ; et une ligne forgée, d'un accès « Dossier » aussi, désignait un fichier que son retrait par le cabinet pouvait emporter.

**La correction** : `fichier_neuf_de_l_appelant(chemin)`, neuve (`security definer`, `stable`, son chemin, aux connectés seuls),
vraie quand le fichier est dans le seau `pieces`, déposé par l'appelant (`owner_id`, que l'API du stockage pose : 137 objets sur
146 en production le 01/12/2026, les autres sous la clé du service, → « DEPOT-CLIENT-Q1 EN PRODUCTION (276) »), et qu'aucune ligne
ne désigne encore (une pièce par `storage_path` ou `lisible_path`, un document par `storage_path` ; les trois index en base). Le
dépôt du client d'une pièce et d'un document l'exige, « Dossier » ou non (B6C-Q5, § 7.4) ; le cabinet dépose comme hier. Le fichier d'abord, la
ligne ensuite : l'ordre de `src/lib/depot.ts`, par où déposent « Mes pièces », l'accueil et « Ma banque », qui tire un chemin neuf
à chaque dépôt (les Edge Functions écrivent sous la clé du service). `owner_id` ne juge que le DÉPÔT : la lecture reste par la
ligne (B6-Q6 (A)), un fichier remplacé par le cabinet suit sa pièce. Écartées : lire par `owner_id` (contre B6-Q6 (A)) ; une
garde `before insert` (la même règle, un objet de plus, quand la policy juge déjà le dépôt du client) ; ne refuser que le fichier
d'autrui (une seconde ligne sur son fichier déjà désigné garderait le risque du retrait).

**Les essais** : celui de B6c, étapes 45 à 54 et mutations M38 à M44 (100 lignes, toutes vraies) ; `rls.sql`, trois refus de plus
en LD3, M-LD8 et M-LD9, LD4 qui juge la seconde fonction, M-LD3 et M-LD6 qui n'ôtent plus que ce qu'ils nomment ; douze essais
dont le client posait une ligne sans son fichier le posent d'abord, à son nom (`caseDossier`, `lecturesDeToutAcces`,
`documentsCabinet`, `documentsCabinetSuppression`, `exemplairesDesFactures`, `identiteFacturesRecues`, `receptionPlateforme`,
`achatsClient` ; puis `accesAvantLesGardes`, `cheminsDansLeurDossier`, `citationsDansLeurDossier`, `sousDossierDansSonDossier`,
trouvés en rejouant les deux cents essais, chacun sur une copie fraîche, sous B6c d'avant et corrigée, et ajoutés à ses essais
dans `tableau.json`), comme le bloc NF de `rls.sql` ; `cabinetNeuf` connaît la fonction ; l'empreinte des policies de `pieces`
sous B6c (`exemplairesDesFactures`, étape 156 ; `identiteFacturesRecues`, étape 36) devient `4 3bc7b07c…`. Joués à 293, sous B6a,
sous B6c d'avant (en faute là seulement où elle diffère) et corrigée ; des deux cents, aucun autre ne change de verdict entre B6c
d'avant et corrigée (dix-neuf ne se jouent pas sur la copie, faute de leur jeu de départ ou de leur préparée, dans les deux
états, et aucun n'y dépose comme le client).

**Les preuves** : `seules 25` juste — ses vingt-neuf essais et les cinq communs, la seconde application refusée, le retour rendant
la signature étendue de B6a seule, réappliquée ; `rls.sql` 346 · 1 573 · 0 · 216 sur 216 et 7 EN ATTENTE sous B6c, 343 · 1 531 · 0 ·
207 sur 207 et 8 EN ATTENTE sous B6a seule et à 293 ; la chaîne (12 à 18, 23, 24, 25, 20) juste, `rls.sql` 368 · 1 804 · 0 · 241
sur 241 au bout, 343 · 1 531 · 0 · 207 sur 207 et 8 EN ATTENTE après les retours, qui rendent la signature, le socle et
l'inventaire du départ ; le banc du leurre, les onze essais joués en production que la relecture change (`rls.sql`,
`accesAvantLesGardes` et `sousDossierDansSonDossier` compris), SÛRS à 293 et sous B6c corrigée.

**Cherché, rien trouvé** : un chemin détourné rendu à `fichier_de_ses_depots` (`..`, joker, majuscules, autre dossier, vide, nul :
faux) ; l'orphelin frais d'un autre client du même dossier (non lu) ; un texte lu ou une précision sur la pièce du chef ou pour un
document du chef ; une ligne au nom d'un autre ; une version lisible forgée (exigée nulle) ; une mise à jour du client (aucune
policy ne l'ouvre) ; une fonction `security definer` qui écrive une ligne au nom du client ; une lecture ou un dépôt du cabinet,
d'un membre assigné ou d'un accès « Dossier » refusés ; un `with check` plus large que son `using` ; un index manquant (le
seau se cherche par `name_prefix_search` : ses index `(bucket_id, name)` sont en `collate "C"`, que l'égalité sur la colonne
n'emprunte pas ; sur 60 000 objets, un parcours d'index, une ligne lue).

**Ce qui reste** : deux transactions concurrentes du même client sur son même fichier neuf passent toutes deux — éprouvé sur
la copie (deux sessions, la première validée après la seconde : deux pièces sur le fichier) ; dans une même instruction ou une
même transaction, la seconde se refuse, la porte voyant la première ; deux lignes à lui sur son fichier, sans rien lire de plus, et
`depot.ts` n'en pose qu'une par fichier (B6C-Q6, § 7.4) ; les lignes posées avant B6c ne se rejugent pas (une ligne du client sur
le fichier d'un autre ne se distingue pas d'un fichier remplacé par le cabinet ; la production ne porte que des données fictives) ;
quatre recherches par index de plus à chaque dépôt du client.
