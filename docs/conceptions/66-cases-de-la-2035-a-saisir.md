# 66 — Les cases de la 2035 « à saisir » : l'état des lieux, puis CD, CM, CG et BE

Conçu le 04/12/2026. Écrits : les codes CD, CG, BE et CM dans `CodeSaisie2035` (`src/lib/saisies2035.ts`), derrière
`CASES_SCM_ET_ETABLISSEMENT_PREVUES` BAISSÉ ; une levée dans `valeursDesCases` (`src/lib/cases2035.ts`) sur toute saisie d'une case
sans code ; une phrase de la carte de Clôture (`src/pages/dossier/SaisiesDuCabinet2035Card.tsx`, elle-même derrière
`SAISIES_2035_EXPORTEES`, baissé, qui ne change pas) ; le test `src/lib/casesScmEtEtablissement.test.ts` ; la migration PRÉPARÉE
`supabase/preparees/20261204235500_cases_scm_et_etablissement.sql`, son retour et son essai `supabase/essais/casesScmEtEtablissement.sql`
(ligne 29 de `outils/preparees/tableau.json`, avant 20 dans la chaîne). Rien n'est appliqué, rien n'est à l'écran. Ce qui se lit
avant : CLAUDE.md, « La 2035 : les cases « dont » et les saisies du cabinet » ; la conception 63 (la sortie d'une immobilisation, qui
calcule CB et CK) ; la conception 55 (la 2035-SD).

Complété le 04/12/2026 (§ 9) : des quinze cases que l'application ne connaissait pas, AK, CV ou AT, et DA se DÉDUISENT de ce
qu'elle tient déjà et s'impriment sur le PDF (`src/lib/casesDeduites2035.ts`, `src/lib/gabaritCadre1.ts`, un sixième paramètre de
`remplir2035`), derrière `CASES_DEDUITES_PREVUES`, LEVÉ ; sans migration ; les onze autres disent pourquoi elles restent vides.

## 0. En dix lignes

- Les pages 2035-A et 2035-B du modèle 2026 portent **74 codes de case** : 37 calculés, 16 saisissables (la table `saisies_2035`, en
  production depuis le 07/11/2026), 6 dits « saisie du cabinet » sans code de saisie, 15 que l'application ne connaissait pas (§ 1) :
  4 s'en déduisent depuis le 04/12/2026 (AK, CV ou AT, DA, § 9), 11 restent vides, chacune avec sa raison.
- Des six : **CB et CK sont calculées** par la sortie d'une immobilisation (conception 63, derrière `SORTIE_D_IMMOBILISATION_PREVUE`)
  et ne s'ouvrent pas à la saisie — une saisie s'ajouterait au calcul et la plus-value compterait deux fois (CASES66-Q2, § 4).
- **CD et CM** (la quote-part du bénéfice ou du déficit d'une société civile de moyens, le chiffre de sa 2036-SD), **CG** (la part de
  l'année des frais d'établissement étalés) et **BE** (un « dont » de CH) deviennent saisissables, derrière leur drapeau (§ 2).
- La base : la liste fermée `saisies_2035_code` élargie de 16 à 20 codes, rien ne se perd ; le mot `drop` retiendra l'outil : à
  coller (§ 5, CASES66-Q1).
- Drapeau baissé, la 2035, son PDF et le FEC sont ceux d'hier, prouvé ; levé, chaque case entre à son total une fois (§ 3, § 6).
- Cinq questions au cabinet (§ 7), dont la fiche de la migration.

## 1. L'état des lieux

Relevé le 04/12/2026 : les codes imprimés sur les pages 1 et 2 de `public/formulaires/2035-sd-2026.pdf` (lus par pdf.js),
confrontés à `CASES_2035` (`cases2035.ts`, 47 cases et les douze « dont » de CL), à `CodeSaisie2035` et à la contrainte
`saisies_2035_code` en production (`supabase/schema/20261107172059_saisies_2035.sql`).

| État | Cases | Nombre | Ce qui la remplit |
| --- | --- | --- | --- |
| Calculée de la comptabilité | 2035-A : AA AB AC AE AF ; BA BB BC BD JY BS BV BF BW BG BH BJ BT BZ BU BK BY BM BN BP — 2035-B : CH | 26 | les postes des catégories (`declaration2035.ts`), les échéances de Cotisations (BT), le registre (CH) |
| Total calculé | AD AG BR CA CE CF CN CP CR DC DD | 11 | `valeursDesCases` |
| Saisie possible (`CodeSaisie2035`) | CC CL ; les douze « dont » de CL (CS CT AW CO CU CQ DF DG CI CJ AX DH) ; DE DB | 16 | `saisies_2035` ; l'écran derrière `SAISIES_2035_EXPORTEES` ; DB aussi des indemnités journalières (2035S2) |
| « Saisie du cabinet » sans code | CB CK | 2 | la sortie d'une immobilisation, derrière son drapeau ; jamais saisies (CASES66-Q2) |
| « Saisie du cabinet » sans code : ce lot | CD CG BE CM | 4 | `saisies_2035`, derrière `CASES_SCM_ET_ETABLISSEMENT_PREVUES` et la préparée 29 |
| Déduite de ce que l'application tient (§ 9) | 2035-A : AK CV AT DA | 4 | le mode de la 2035, le statut de TVA, le registre (`casesDeduites2035.ts`), derrière `CASES_DEDUITES_PREVUES`, levé |
| Jamais remplie (§ 9 dit pourquoi) | 2035-A : AJ AL AV AS CW AP AR — 2035-B : CX CY CZ AU | 11 | rien |

Total : 74 (39 codes en page 1, 35 en page 2). Après la levée : 20 saisissables, 2 sans code. CV et AT sont deux réponses
exclusives d'une même question : un PDF en coche une au plus.

Les quinze que l'application ne connaissait pas, avec le libellé imprimé à côté (les pistes du 04/12/2026 au matin ; ce qui en est
fait, case par case, au § 9) :

| Cases | Libellé du modèle 2026 | D'où elles pourraient venir |
| --- | --- | --- |
| AJ | la durée de l'exercice, « pour … mois » | l'exercice (douze mois pour un BNC civil, EXD1) |
| AK, AL | « Résultat déterminé d'après les règles recettes-dépenses » ou « créances-dettes » | le modèle comptable du dossier |
| AV, AS | « si exercice en société », « Nombre d'associés » | rien pour un praticien seul |
| CV, CW, AT | « Comptabilité tenue : Hors taxe » ou « Taxe incluse » ; « Non assujetti à la TVA » | le statut de TVA et le montant retenu (`statutTva.ts`, `montantRetenu.ts`) |
| AP, AR | « Nombre de salariés », « Salaires nets perçus » | des données que l'application ne tient pas |
| DA | « Montant des immobilisations (report du total … de la col. 4 du tableau I de la déclaration n° 2035) » | le registre, que le tableau I de la 2035-SD imprime déjà |
| CX, CY, CZ | la TVA afférente aux recettes brutes, aux achats, dont aux honoraires rétrocédés (cadre 5) | les pièces d'un assujetti, à concevoir |
| AU | « Recettes provenant d'activités exonérées à titre permanent » (cadre 6, CET ; NOT-133) | une donnée du dossier |

Hors de la table : le cadre 7 (véhicules) n'a pas de code (`gabaritCadre7` le remplit) ; la 2035-E (page 3, 26 codes) a sa propre
saisie (`saisies_2035e`, ligne 48) ; les 2035-F et G n'ont pas de code (sociétés) ; la 2035-SD n'a aucun code (`gabarit2035SD.ts`,
conception 55 : l'identité, le début d'activité, la ligne 1 et le tableau I remplis ; le reste « à saisir » ou vide, 2035SD-E1 à E4 ;
le tableau II est la sortie, conception 63 ; le tableau III, les associés d'une société). Le MVP n'en dépend pas : la 2035 se dépose
par l'expert-comptable depuis le FEC (MVP-D5), notre PDF est un contrôle.

La confrontation aux 163 règles NOT du référentiel (`docs/referentiel/regles-comptables-france-6-bnc-complement.txt`) :

| Rubrique | Règles | Cases | Dans l'application |
| --- | --- | --- | --- |
| 2035-A cadre 1 | 7 | AJ AK AL AV AS CV CW AT AP AR DA | AK, CV ou AT, DA déduites (§ 9) ; les sept autres jamais remplies |
| 2035-A recettes, dépenses | 11 + 31 | AA à BR et leurs « dont » | calculées |
| 2035-B résultat | 23 | CA à CR, BE, les « dont » de CL | calculées ; CC, CL et leurs « dont » saisissables ; CB, CK la sortie (NOT-110, NOT-123, NOT-048) ; CD, CM (NOT-117, NOT-118), CG (NOT-120), BE (NOT-121, NOT-122) : ce lot |
| 2035-B cadres 5 et 6 | 2 | CX CY CZ AU | jamais remplies |
| 2035-B cadre 7, cadre 8 | 3 + 7 | — ; DE DB DC DD | `gabaritCadre7` ; DE, DB saisissables, DC, DD calculées |
| 2035-SD page 1 et suite ; tableaux I, II, III | 15 + 5 ; 12, 10, 7 | sans code | conception 55 ; le registre ; la sortie ; les sociétés (NOT-030, la quote-part des salaires d'une SCM : CASES66-Q5) |
| 2035-E ; 2035-F et G | 12 ; 3 | page 3 ; sans code | `saisies_2035e` ; les sociétés |
| Généralités, créances acquises | 10 + 5 | — | hors de la table |

## 2. Les quatre cases : la règle, ce qui se saisit, l'effet

Sources lues le 04/12/2026 : la notice 2035-NOT-SD 2026 (renvois (18) à (20)) ; le référentiel, pour les règles NOT, GRP, FRA et CES
et leurs propres renvois au BOFiP — le BOFiP lui-même n'a pas pu être lu d'ici (404 sur chaque forme d'adresse essayée).

- **CD (ligne 37) et CM (ligne 44)** : la part du bénéfice, ou du déficit, de la société civile de moyens qui revient au praticien
  selon ses droits, identique à celle de la 2036-SD de la société (renvoi (18) ; NOT-117 ; GRP-011, qui cite BOI-BNC-SECT-70-20
  § 210 et 220 et l'art. 93, 5 du CGI). Les frais remboursés à la société n'y entrent pas : ils se ventilent selon leur nature aux
  lignes 8 à 32 (même renvoi ; NOT-118 ; GRP-013) — un mouvement du relevé se ventile déjà. Se saisit : un montant positif ou nul,
  au centime, sans note annexe, CM sans signe. Effet : CD entre dans CE (lignes 34 à 37), CM dans CN (lignes 39 à 44) ; CP ou CR et
  le revenu brut social (DD ou DC, renvoi (26) : CE − CN + …) suivent. Les deux à la fois restent possibles (deux sociétés).
- **CG (ligne 40)** : sur demande expresse formulée l'année de leur paiement, les frais d'établissement se déduisent par parts égales
  sur cinq ans au plus (renvoi (19) ; NOT-120 ; FRA-056 et BNC-051, BOI-BNC-BASE-40-30 ; les dépenses d'avant le début d'activité en
  sont, CES-039 ; la commission d'un intermédiaire pour une clientèle aussi, FRA-057). Sans demande, ils se déduisent l'année du
  paiement, aux lignes de leur nature. Se saisit : la part de l'année ; l'application ne calcule pas l'étalement. Effet : CG entre
  dans CN ; CP et DD baissent d'autant. Le risque : la même dépense deux fois, rangée en dépense l'année du paiement ET étalée — la
  phrase de la case le dit, rien ne le contrôle (CASES66-Q3).
- **BE (ligne 41)** : dans la dotation CH, l'amortissement des seuls éléments incorporels d'un fonds acquis du 1er janvier 2022 au
  31 décembre 2025 (renvoi (20) ; NOT-121 ; CGI art. 39, 1-2°, al. 3, cité par la notice) ; non déductible pour un fonds venu d'une
  entreprise liée et acquis à compter du 18 juillet 2022 (NOT-122). Se saisit : la part de CH. Effet : aucun total ne change (une
  case « dont », comme BT ou BY) ; BE plus fort que CH retient la validation (`cases-dont-incoherentes`, la règle du 03/11/2026).
  Sur le modèle 2026, BE a sa rangée dans la colonne des montants, sous CH et au-dessus de CK (relevé : CH à y 603,6, BE à 590,8,
  CK à 578,1), et non une colonne intérieure comme les « dont » de CL.

## 3. Les chiffres (`casesScmEtEtablissement.test.ts`, drapeau levé par sa fonction)

Le dossier : 80 000 € de recettes ; 21 000 € de dépenses, dont les 12 000 € de charges de la société civile de moyens ventilées par
nature (loyer 7 000, chauffage 2 000, fournitures de bureau 3 000) et 9 000 de charges sociales personnelles ; 2 000 de dotation.

| Saisie | CE | CN | CP | CR | DD |
| --- | --- | --- | --- | --- | --- |
| aucune (et drapeau baissé) | 59 000 | 2 000 | 57 000 | 0 | 66 000 |
| CD 300 (la part du bénéfice de la société) | 59 300 | 2 000 | 57 300 | 0 | 66 300 |
| CM 300 | 59 000 | 2 300 | 56 700 | 0 | 65 700 |
| CM 60 000 | 59 000 | 62 000 | 0 | 3 000 | — |
| CG 1 000 | 59 000 | 3 000 | 56 000 | 0 | 65 000 |
| BE 400 | 59 000 | 2 000 | 57 000 | 0 | 66 000 |
| BE 2 500 (plus que CH) | | | | | retenue : `cases-dont-incoherentes` |
| CD 300, CG 1 000, BE 400, CM 200 | 59 300 | 3 200 | 56 100 | 0 | 65 100 |

## 4. CB et CK : la règle proposée (CASES66-Q2)

CB (ligne 35) et CK (ligne 42) reçoivent `plusEtMoinsValues.report2035B` de la sortie d'une immobilisation (`declaration2035.ts`,
SORTIE3). Une saisie s'y ajouterait. Proposé : **jamais saisies**. L'étalement d'une plus-value à court terme, la seule retouche que
la notice prévoit, passe par CL (les deux tiers différés) puis CC (un tiers par an) — NOT-048, NOT-116, NOT-129 —, déjà
saisissables ; la plus-value d'une société civile de moyens se déclare chez l'associé, hors de la 2035 (GRP-010, qui cite
BOI-BNC-SECT-70-20 II-A-3). Écrit : `valeursDesCases` lève sur la saisie d'une case « saisie du cabinet » dont le code n'est pas
saisissable — CB et CK aujourd'hui. Avant la levée du drapeau de la sortie, une cession ne se déclare pas par l'application.

## 5. La base (préparée, pas appliquée)

| Fichier | md5 | Octets |
| --- | --- | --- |
| `supabase/preparees/20261204235500_cases_scm_et_etablissement.sql` | `82a1877df40b0a8e98b0bdd4f584ec5a` | 4 963 |
| `supabase/preparees/retour/20261204235600_retour_cases_scm_et_etablissement.sql` | `f627c75c8f599cbdf90b0fd35b28f64c` | 2 455 |
| `supabase/essais/casesScmEtEtablissement.sql` | `1b13163408b57f890ac05dd314b615cd` | 8 747 |

- **Ce qu'elle fait** : sa garde refuse une table absente, une contrainte déjà élargie (« … est déjà en base : elle ne s'applique pas
  deux fois ») ou différente de celle qu'elle remplace ; puis une seule instruction, `alter table public.saisies_2035 drop constraint
  saisies_2035_code, add constraint saisies_2035_code check (code in (…20 codes, dans l'ordre du formulaire…))`, et le commentaire de
  la table. Les lignes existantes passent (l'ancienne liste est incluse) ; aucune donnée ne bouge. Les deux autres contraintes qui
  nomment des codes ne changent pas : la note annexe reste à CC et CL, la borne de 2025 à DE et DB. Ni fonction, ni policy, ni
  table : `enregistrer_saisies_2035` et `garder_saisie_2035_validee` ne lisent aucune liste.
- **Le retour** : sous verrou, il exige la contrainte élargie et refuse s'il existe une ligne CD, CG, BE ou CM (il ne supprime
  rien) ; puis il rend l'ancienne contrainte et l'ancien commentaire, au caractère près. Une ligne d'un exercice validé est figée
  (`garder_saisie_2035_validee`, 23514) : après une validation qui porte l'un des quatre codes, le retour n'est plus possible.
- **La preuve** (04/12/2026, une copie de `copie_a_293`, PostgreSQL 17.12, la 294 `plan_depuis_la_balance` appliquée d'abord) :
  l'essai avant la migration, « 0. EN ATTENTE » ; la migration ; l'essai, 13 étapes sur 13 (la liste au texte près, les deux autres
  contraintes, le commentaire ; les quatre cases d'un coup par `enregistrer_saisies_2035`, relues ; une note annexe sur CD refusée ;
  CB et CK refusées ; le client d'essai sans le dossier refusé ; 2025 validé figé, 2026 ouvert) ; `saisies2035.sql` juste, sauf
  l'étape 1b, attendue (l'empreinte des contraintes passe de `8 5f02bdbddf6bc97e874d1bad9ed08c50` à
  `8 f8e15c779a7af92d7417e0c7720a1b01`) ; la seconde application refusée ; le retour, puis `signature.sql` égale à celle d'avant ; le
  refus du retour sous une ligne CD, annulé, la signature toujours égale. La copie est supprimée. Les six scanners des préparées
  sont verts (`bancDesPreparees`, `porteDevantLesGardes`, `deuxFacteursDesTablesNeuves`, `creationsDansLesBlocs`,
  `registreDesRefusDesPreparees`, `remplacementsDesPreparees`).
- **Au collage** : le cabinet colle, dans une transaction, avec la ligne d'historique ; puis la session pose le fichier dans
  `supabase/schema/`, met à jour l'étape 1b de `saisies2035.sql` (et rejoue le banc du leurre, l'essai ayant changé), rejoue les
  trois contrôles de l'export, lève le drapeau, et fait lire au test de `saisies2035.test.ts` la contrainte de la dernière migration.

## 6. L'application, derrière le drapeau

- `saisies2035.ts` : `CodeSaisie2035` a vingt codes ; `casesSaisies2035(drapeau)` rend la liste du drapeau, dans l'ordre du
  formulaire ; `CASES_SAISIES_2035` (la carte, la lecture, l'enregistrement) suit le drapeau ; `CODES_SAISISSABLES_2035` (les vingt)
  dit à `valeursDesCases` ce qui peut se saisir. Drapeau baissé, `lireSaisie2035` refuse les quatre : une ligne qui n'existe pas
  encore en base (la contrainte) ne serait pas crue, la lecture se dirait incomplète.
- Le PDF : rien ne change dans `gabarit2035.ts` — le plan place chaque montant à l'ancre de son code ; CD, CG et CM dans la colonne
  de CH, BE sur sa rangée (le test). Le FEC : aucune saisie n'écrit d'écriture, comme CC et CL ; les modules du FEC n'importent ni
  `saisies2035` ni `valeursDesCases` (le test).
- Drapeau baissé : la liste est celle de la contrainte en production, dans son ordre ; les quatre sont refusées à la lecture ; la
  2035 du dossier du § 3 est celle d'hier au centime. Levé en simulation (04/12/2026, sur les cinq fichiers de test touchés) : trois
  échecs, ceux attendus (les deux assertions « la liste est celle de la contrainte en production » et le refus des quatre à la
  lecture), les 124 autres verts. La suite entière n'a pas tourné drapeau levé.
- À la levée : `docs/referentiel/comparaison-1-bnc.txt` (BNC-118, BNC-051 : « ne se saisissent pas ») se met à jour.

## 7. Les questions au cabinet

**CASES66-Q1 — La migration `cases_scm_et_etablissement` (fiche de migration).** Elle élargit la liste fermée des codes de
`saisies_2035` de 16 à 20 (CD, CG, BE, CM), en remplaçant la contrainte dans une seule instruction. **Elle ne détruit rien** : aucune
ligne, aucune colonne, aucune policy ; mais le texte porte `drop constraint`, que le détecteur de l'outil retient : elle se colle
dans l'éditeur SQL, dans une transaction, avec sa ligne d'historique (le bloc prêt à coller vient de la session). Retour : possible
tant qu'aucune ligne des quatre codes n'existe, impossible après la validation d'un exercice qui en porte. (A) coller maintenant ;
(B) coller si la 2035 de 2025 déposée du praticien du MVP porte CD, CM, CG ou BE (2035S-Q1 l'examine déjà), sinon avec la levée de
`SAISIES_2035_EXPORTEES` ; (C) attendre cette levée dans tous les cas. **Recommandé : (B)** — la répétition ne se compare à la 2035
déposée que si ses cases existent ; sinon, un collage de plus n'apporte rien avant l'écran.

**CASES66-Q2 — CB et CK : calculées seulement ?** (A) jamais saisies, la sortie seule (§ 4) ; (B) une saisie exclusive les années
sans sortie enregistrée — deux sources pour une case, une plus-value doublée ou perdue le jour où une sortie se saisit ; (C) une
saisie « complément » nommée, ajoutée au calcul — la double comptée que la levée de `valeursDesCases` ferme. **Recommandé : (A)**, déjà
écrit ; (C) seulement si un cas réel la demande.

**CASES66-Q3 — CG : les frais étalés hors des dépenses de l'année.** (A) CG reste une saisie de la part de l'année ; l'année du
paiement, le cabinet garde la dépense hors des lignes 8 à 32 — le paiement écrit sur un compte de bilan qu'il choisit (« UN
MOUVEMENT DU RELEVÉ S'ÉCRIT SUR UN COMPTE DE BILAN »), ou la dépense réintégrée en CC avec sa note annexe — ; rien ne le contrôle ;
(B) un registre des frais étalés (le paiement, la première année, cinq ans au plus) qui calcule CG et retient la validation quand la
même pièce est aussi une dépense : exact, une migration de plus, pour un cas rare (NOT-120). **Recommandé : (A)**, (B) au premier
cas réel.

**CASES66-Q4 — BE : saisie, ou tirée du registre ? et depuis quand ?** (A) une saisie, sans borne d'année : le registre ne sait ni
qu'un bien est un élément incorporel d'un fonds acquis de 2022 à 2025, ni l'exclusion d'une entreprise liée ; BE ne change aucun
total et ne dépasse pas CH ; (B) une marque sur le bien (sa nature, sa date d'acquisition dans la fenêtre) et BE la somme de leurs
dotations de l'année : exact, une migration sur le registre. Une borne `annee >= 2022` (comme DE et DB depuis 2025) n'est pas posée :
le premier millésime qui porte BE n'est pas vérifié, et les dossiers tenus commencent en 2025. **Recommandé : (A)**, (B) au premier
dossier qui a un tel fonds.

**CASES66-Q5 — Le reste de la société civile de moyens.** Hors de ce lot : la quote-part des salaires de la société sur la 2035-SD
(NOT-030, le total de la colonne 2 du tableau V de sa 2036-SD) ; la ventilation par nature des frais remboursés selon la 2036
(NOT-118 ; le relevé ventile déjà un mouvement, la répartition n'est connue qu'en fin d'année) ; la 2036 elle-même, que l'application
ne produit pas (BNC-118). **Recommandé : rien avant un premier dossier réel associé d'une société** ; la phrase de CD dit déjà que
les frais vont par nature.

## 8. Les risques, ce qui reste, ce qui n'est pas vérifié

- Données : aucune touchée ; la migration n'élargit qu'une liste. Écrans : rien de visible (deux drapeaux baissés) ; levés, quatre
  champs de plus dans la carte. Edge Functions : aucune ne lit `saisies_2035` (l'assistant inchangé). Copies gardées : aucune.
- La sauvegarde porte déjà la table : une sauvegarde qui a des lignes CD… se refuserait dans une base rebâtie sans la migration ;
  l'export la porte dès le collage.
- Les contrôles qui manquent : la double déduction de CG (Q3) ; BE ne se juge que contre CH ; CD et CM ne s'excluent pas.
- Reste : le collage (Q1), puis la levée ; `docs/conceptions/60-…` (l'ordre de collage) à compléter par la session ; les onze cases
  encore vides (§ 9), une ligne de la feuille de route à proposer.
- Pas vérifié : le BOFiP (inaccessible d'ici) ; le premier millésime qui porte BE ; la suite entière drapeau levé ; le banc du leurre
  pour le nouvel essai ; `rls.sql` (aucune policy touchée) ; le banc des captures (l'écran derrière deux drapeaux).

## 9. Les quinze cases inconnues : ce qui se déduit (04/12/2026)

La question posée : lesquelles se DÉDUISENT avec certitude de ce que la base tient déjà, sans migration et sans rien demander au
cabinet ? Sources : le référentiel (NOT-060 à NOT-066 pour le cadre 1, NOT-132 et NOT-133 pour les cadres 5 et 6) et les libellés
imprimés du modèle 2026 (`public/formulaires/2035-sd-2026.pdf`, relus par pdf.js) ; la notice elle-même n'a pas été relue d'ici.
Une case sans source certaine reste vide : un doute ne se coche pas.

| Case | Libellé et règle | Source dans l'application | Décision |
| --- | --- | --- | --- |
| AK | « Résultat déterminé d'après les règles « recettes-dépenses » » (NOT-063) | la 2035 n'est produite qu'en trésorerie (Clôture), par un moteur qui compte les recettes encaissées et les dépenses payées (art. 93, 1) | **cochée**, toujours, dès que l'application produit la 2035 |
| AL | « … d'après les règles « créances-dettes » » (option de l'art. 93 A) | l'application ne calcule pas une 2035 en créances acquises (un dossier en engagement n'en a pas) | jamais cochée : elle mentirait |
| CV | « Comptabilité tenue : Hors taxe » (NOT-064) | `statut_tva = 'redevable'` et `assujetti_tva` vrai : chaque montant du PDF est le HT (`montantRetenu`, BOI-BNC-BASE-20-10-30 § 60) | **cochée** |
| CW | « Taxe incluse » | l'application ne tient jamais un assujetti TTC | jamais cochée |
| AT | « Non assujetti à la TVA » ; la notice : « AT se coche aussi par le bénéficiaire de la franchise en base de l'article 293 B » (NOT-064) | `statut_tva = 'franchise'` et `assujetti_tva` faux | **cochée** pour la franchise ; **pas** pour un exonéré (CASESD-Q1) ni un statut à préciser |
| DA | « Montant des immobilisations (report du total des bases amortissables hors TVA déductible de la col. 4 du tableau I) » (NOT-066) | le total de la colonne 4 que la 2035-SD de l'application imprime (`tableauDesImmobilisations`, `totauxDesLignes`), du même registre lu en entier | **remplie** (nulle, rien ne s'écrit) |
| AJ | la durée de la période, « pour … mois », quand elle diffère de l'année civile (NOT-060) | vide est la bonne réponse pour une année entière ; une année de début se lirait au début d'activité (`parametres_des_cotisations`), mais la cessation n'est tenue nulle part et la règle d'un mois commencé n'est pas dans le référentiel | vide (CASESD-Q2) |
| AV, AS | « si exercice en société », « Nombre d'associés » (NOT-062) | vide est la bonne réponse pour un entrepreneur individuel ; le nombre d'associés d'une société n'est tenu nulle part | vide : une saisie (ou une colonne) le jour d'un premier dossier de société |
| AP | « Nombre de salariés » (NOT-065 ; décompte au prorata du temps, NOT-027) | aucune donnée ; l'effectif de la 2035-E (`saisies_2035e`) est celui de la CVAE et ne se saisit que pour un mono-établissement : une autre définition | vide : une saisie par exercice (une migration de `saisies_2035`, comme CASES66-Q1) |
| AR | « Salaires nets perçus » par le déclarant (NOT-065) | aucune donnée (des revenus hors du dossier) | vide : une saisie par exercice |
| CX | la TVA afférente aux recettes brutes (cadre 5, NOT-132) | la TVA collectée des CA3 existe, mais ni le référentiel ni la notice relue ne disent si le cadre se sert en comptabilité hors taxe, ni sur quelle base (exigible, encaissée) | vide (CASESD-Q3) |
| CY, CZ | la TVA afférente aux achats autres qu'immobilisations ; dont celle des honoraires rétrocédés | la TVA déductible des pièces ; les rétrocessions n'ont pas de marque à elles | vide (CASESD-Q3) |
| AU | les recettes d'activités exonérées de CET à titre permanent (cadre 6, NOT-133 ; CGI art. 1460, 2° à 7°) | aucune donnée : le code NAF ne dit pas l'exonération | vide : une case du dossier, avec sa saisie |

**Le PDF.** `gabaritCadre1.ts` place chaque case d'après le formulaire lui-même : le premier filet vertical à droite du code ferme
sa cellule, le deuxième ferme la case ; une croix au centre d'une case à cocher de 8 à 30 points (AK 308,7 → 328,5 ; CV 188,8 →
209,6 ; AT 493,2 → 513,9), DA à droite de sa cellule de montant (328,5 → 389,8), à l'euro, par `formaterMontant` (jamais
`Intl.NumberFormat`). Un code absent ou imprimé deux fois, une case d'une autre largeur : rien ne s'écrit et le code s'ajoute aux
« cases non placées » que Clôture dit. Un exercice VALIDÉ (Clôture sur l'instantané, le paquet d'archive) ne reçoit pas le cadre :
l'instantané ne le scelle pas, et le papier reste celui qui a été validé. Le FEC, la 2035-SD et les totaux ne changent pas.

**Les preuves** (`casesDeduites2035.test.ts`, `gabaritCadre1.test.ts`, `remplir2035Cadre1.test.ts`, une ligne de
`ClotureTab.test.tsx`) : sans cadre, ou sans case déduite, le PDF est celui d'avant à l'octet près (haché relevé sur le code d'avant,
`86156891…`, et celui de l'annexe, `56913207…`, inchangé) ; relu par pdf.js, un dossier redevable porte deux croix (AK, CV) et
« 12 345 » en DA aux cotes relevées, un dossier en franchise deux croix (AK, AT) ; DA d'un registre de deux biens (4 800,50 et
1 499,49) vaut 6 300, comme la colonne 4 de la 2035-SD, le bien acquis le 1er janvier suivant n'en est pas ; Clôture passe au PDF le
statut du dossier et le total du registre (12 000 + 1 500,40 → 13 500). Drapeau baissé, `cadre1DuPdf` rend null. Neuf mutations
tuées (l'exonéré sous AT, CV sans `assujetti_tva`, DA sur la colonne 6, le drapeau ignoré, CW pour CV, la case sans borne, un code
en double accepté, le montant collé au filet, le statut non transmis par Clôture), puis restaurées.

**Les risques.** Le statut de TVA est celui d'aujourd'hui : un dossier passé de la franchise au régime réel coche la case de son
statut actuel pour une année d'avant — mais les montants de cette 2035 suivent déjà ce même statut, et la case dit comment ils sont
tenus. DA suit le registre comme le tableau I : ni l'un ni l'autre ne retirent un bien cédé (conception 63, derrière son drapeau).
Retour arrière : baisser `CASES_DEDUITES_PREVUES` ; rien en base.

**Les questions au cabinet.**

**CASESD-Q1 — Un dossier exonéré (art. 261, 4, 1°) coche-t-il AT ?** Il est dans le champ de la TVA sans en être redevable ; la
notice ne range expressément sous AT que la franchise. (A) cocher AT pour tout dossier exonéré ; (B) le laisser vide, comme
aujourd'hui ; (C) regarder la 2035 de 2025 déposée du praticien du MVP (2035S-Q1, à la répétition) et suivre ce qu'elle porte.
**Recommandé : (C)**, puis (A) si elle porte AT — c'est le cas du premier dossier réel.

**CASESD-Q2 — AJ, l'année du début d'activité.** (A) vide, comme aujourd'hui ; (B) le nombre de mois depuis le début d'activité
(`parametres_des_cotisations`) quand il tombe un premier du mois et que le cabinet confirme qu'il n'y a pas de cessation la même
année ; (C) une saisie par exercice. **Recommandé : (A)** jusqu'à un premier dossier qui commence en cours d'année.

**CASESD-Q3 — Le cadre 5 (CX, CY, CZ).** (A) vide ; (B) la TVA collectée et la TVA déductible des CA3 de l'année, après une
recherche qui dise si le cadre se sert en comptabilité hors taxe et sur quelle base. **Recommandé : (A)** : aucun dossier du MVP
n'est redevable.
