# 64 — La part non déductible d'une pièce de dépense (PARTND)

Conception du 04/12/2026, sur la comparaison au référentiel (`docs/referentiel/comparaison-1-bnc.txt`, rangs 01 et 02 de
« À PRODUIRE D'ABORD » : BNC-087 et BNC-088, les repas ; BNC-045, la dépense mixte). Le module et la migration sont écrits ;
la migration est **préparée, pas appliquée** ; rien n'est branché dans les moteurs ni à l'écran (§ 8).

## 1. Ce qui manque aujourd'hui

- **Les repas** (BNC-087, BNC-088) : une note de restaurant d'un praticien qui déjeune sur son lieu d'exercice entre ENTIÈRE dans
  la 2035. Or seuls les frais supplémentaires se déduisent : la valeur du repas pris au domicile, et ce qui passe la limite d'un
  repas normal, sont des dépenses personnelles.
- **La dépense mixte** (BNC-045) : un loyer d'un local au domicile, un téléphone, un abonnement à internet entrent entiers.
  L'application ne sait ventiler qu'un MOUVEMENT du relevé SANS pièce (`ventilations_bancaires`, `lib/ventilationBanque.ts`,
  → « UN MOUVEMENT SE VENTILE SUR PLUSIEURS COMPTES ») ; aucune part ne se pose sur une pièce, payée par la banque, la caisse ou
  par l'exploitant (note de frais).

## 2. Les sources lues

| Texte | Version lue | Ce qu'on en tire |
|---|---|---|
| BOI-BNC-BASE-40-60-60 (frais de repas) | 20250219, 20260218, et la version en vigueur 20260722 (bofip.impots.gouv.fr, 4628-PGP) | § 10 : le repas d'affaires est hors de la règle ; § 40 à § 110 : les conditions (distance, justificatif) ; § 120 et § 130 : la valeur du repas au domicile, dépense personnelle ; § 140 à § 160 : la dépense excessive, sauf circonstances exceptionnelles ; § 170 : le déductible est la différence, et ses deux exemples chiffrés |
| BOI-BNC-BASE-40-10 (dépenses déductibles, généralités) | 20260722 (4658-PGP) | § 240 : la dépense mixte ne se déduit que pour sa part professionnelle ; l'exemple du Conseil d'État, 173/441 de la surface |
| BOI-BNC-BASE-40-60 (dépenses, cas particuliers) | 20190123 (4626-PGP) | le cadre de l'article 93, 1 du CGI : une dépense nécessitée par l'exercice de la profession |
| BOI-TVA-DED-20-10-10 (coefficient d'assujettissement) | 20120912 (1643-PGP) | § 1 et § 10 ; CGI, ann. II, art. 206, II : la TVA d'un bien ou d'un service ne se déduit qu'à proportion de son usage pour des opérations taxables — l'usage privé y compte pour zéro |

Les permaliens se tirent de l'API ouverte du BOFiP (`data.economie.gouv.fr`, jeu `bofip-vigueur`). **Aucune page
d'impots.gouv.fr ni de service-public.fr n'a été lue** : les montants viennent des versions DATÉES du BOFiP, la doctrine
publiée elle-même ; `docs/referentiel/regles-comptables-france.txt` (BNC-088) donne les mêmes pour 2026.

## 3. Les montants par millésime (toutes taxes comprises)

| Millésime | Valeur du repas au domicile (§ 130) | Limite du repas normal (§ 170) | Source |
|---|---|---|---|
| 2025 | 5,45 € | 21,10 € | BOI-BNC-BASE-40-60-60-20250219 |
| 2026 | 5,50 € | 21,40 € | BOI-BNC-BASE-40-60-60-20260218, repris par 20260722 |

Les exemples du § 170 : un repas de 25 € donne 15,90 € déductibles en 2026 (21,40 − 5,50) et 15,65 € en 2025 (21,10 − 5,45).
Les montants vivent à UN endroit, `MONTANTS_DES_REPAS` de `src/lib/partNonDeductible.ts`, figé par son test : jamais en base,
dans l'assistant ni dans un écran (le barème kilométrique en a eu trois copies → « LE BARÈME KILOMÉTRIQUE EST SAISI »). Le
BOFiP les revalorise en février ; ajouter 2027 est un acte explicite, une ligne et son test. Un millésime absent se refuse,
jamais l'année d'avant.

## 4. Ce qui est sûr, et les hypothèses

Sûr (les textes) : le déductible d'un repas est `max(0, min(dépense, limite) − valeur du domicile)` ; la part personnelle en
est le reste ; un repas sans justificatif ne se déduit pas du tout (§ 110) ; la part professionnelle seule d'une dépense mixte
se déduit ; la TVA de l'usage privé ne se déduit pas.

Hypothèses, chacune une fiche (§ 9) quand elle engage le cabinet :

- **H1** — Le millésime est l'année du repas, lue à la date de la pièce ; la base le vérifie (PARTND-Q1).
- **H2** — Une note de N repas se calcule au total : N valeurs du domicile et N limites ; exact quand les repas ont un prix
  comparable ; sinon, une pièce par repas (PARTND-Q1).
- **H3** — Les circonstances exceptionnelles du § 150 ne sont pas tenues : l'excédent sur la limite est personnel (PARTND-Q2).
- **H4** — La part personnelle est TTC et sort entière, TVA comprise, vers le compte de l'exploitant (§ 6).
- **H5** — La TVA déductible d'un repas d'un assujetti est la part déductible de la TVA de la note, à proportion ; aucun texte
  propre aux repas de l'exploitant n'a été trouvé (PARTND-Q3).
- **H6** — La fraction d'une dépense mixte se pose pièce par pièce, rien ne la reprend d'une pièce à l'autre (PARTND-Q4).
- **H7** — L'arrondi : la part déductible au centime LE PLUS PROCHE, un demi-centime exact laissé à la part personnelle (on ne
  déduit jamais un demi-centime que la règle ne donne pas), la part personnelle le reste ; le sens se rend et se dit.
- **H8** — Un avoir de repas ne porte pas de part (une note de repas a un montant positif) ; l'avoir d'une dépense mixte se
  partage comme elle, signé.

## 5. Le choix : deux colonnes de trace sur la pièce

**Retenu : des colonnes de la pièce** (`part_personnelle_raison`, `part_personnelle_centimes`, la trace du calcul, l'auteur et
la date), écrites par trois fonctions seules (`poser_part_des_repas`, `poser_part_d_usage_mixte`, `retirer_part_personnelle`),
sous une contrainte de LIGNE qui recalcule la part. Pourquoi :

- le figement est gratuit : `garder_piece_validee` compare la LIGNE ENTIÈRE dès qu'une écriture validée cite la pièce ;
- la cohérence avec le TTC est une contrainte de ligne (une table à part demanderait une garde de chaque côté) ;
- la sauvegarde et la restauration portent les colonnes avec la ligne ; chaque moteur, qui reçoit déjà la pièce, reçoit sa
  part sans lecture de plus ni paramètre obligatoire nouveau ;
- l'empreinte de forme 2 ne hache d'une pièce que son fichier : rien ne change aux sceaux ;
- le précédent : `facture_id` et `date_echeance`, écrites par leurs fonctions, gardées par un réglage local.

**Écartées** : une table `parts_des_pieces` (une garde de chaque côté, un paramètre obligatoire de plus à chaque moteur, une
entrée au plan de sauvegarde, rien de gagné : une pièce n'a qu'une part) ; la ventilation d'un mouvement étendue à la pièce
(elle vit sur un mouvement SANS pièce, exclusive du rapprochement, aveugle à la caisse, à la note de frais et à la TVA ; une
même pièce payée en trois fois aurait trois ventilations à tenir d'accord).

**Le véhicule et le blanchissage**, hors du lot : le véhicule ne réutiliserait pas la colonne — son usage professionnel est
annuel et par véhicule, mieux tenu sur le véhicule que sur chaque pièce de carburant ; le blanchissage non plus — c'est une
évaluation AJOUTÉE (des frais sans pièce), pas une part retirée d'une pièce.

## 6. La comptabilité, la TVA, la 2035, le FEC

- **L'écriture** : la part personnelle est un PRÉLÈVEMENT de l'exploitant, au débit de son compte (108000 en trésorerie, le
  rôle `exploitant` du plan, `compteDuDirigeant`) — la règle du virement personnel (→ « UN VIREMENT PERSONNEL S'ÉCRIT SUR LE
  COMPTE DU DIRIGEANT ») et celle de la ventilation, dont l'exemple du téléphone à 70 % met les 30 % au même compte
  (→ « UN MOUVEMENT SE VENTILE SUR PLUSIEURS COMPTES ») : une pièce payée par la banque s'écrit charge (déductible) + 108
  (personnelle) au débit, banque au crédit. Une note de frais de l'exploitant, déjà face à son compte, voit sa part
  personnelle se compenser sur le même compte : seule la part déductible reste en charge.
- **La TVA d'un assujetti** : la TVA déductible est la part professionnelle de la TVA, au centime le plus proche (H5, H7) ;
  la TVA de la part personnelle part avec elle au 108 (`partageDeLaPiece` : charge + TVA déductible + part personnelle = TTC
  au centime ; une pièce dont HT + TVA ≠ TTC se refuse). La CA3 déduit la TVA réduite.
- **La 2035** : la part personnelle n'est une charge d'aucune ligne ; le poste de la pièce reçoit la part déductible
  (`montantRetenu` moins la part : HT pour un assujetti, TTC sinon). En trésorerie, une pièce payée en plusieurs fois répartit
  sa part déductible sur les dates de paiement, à la proportion de chaque paiement (`centimesParDateSelon`).
- **Le FEC** : la ligne au 108 est une ligne de l'écriture de la pièce ; sa NatOp suit celle d'un virement personnel (hors de
  la 2035) ; la pièce et sa référence restent celles de la pièce.

## 7. Ce qui est écrit et prouvé

- **Le module** `src/lib/partNonDeductible.ts` (pur, centimes entiers, `bigint` pour les produits) : `partDesRepas`,
  `partDUsageMixte`, `fractionDuPourcentage`, `partAuCentime`, `partageDeLaPiece`, `phraseDeLArrondi`, `MONTANTS_DES_REPAS`.
  Son test confronte les exemples du BOFiP, l'arrondi, les refus, et le texte de la migration et de son essai (les refus mot
  pour mot, les bornes 1 000 repas et 10 000 de dénominateur, les formules, les cas posés en base) ; quatorze mutations, toutes
  tuées.
- **La migration préparée** `supabase/preparees/20261204230000_part_personnelle_des_pieces.sql` : garde de tête (seconde
  application refusée ; les empreintes de `admin_du_dossier`, `is_super_admin`, `garder_piece_validee`) ; neuf colonnes
  nulles ; la contrainte `pieces_part_personnelle` ; la garde `garder_part_personnelle` (security invoker, comme
  `garder_exemplaire_facture` : aucune porte à poser, aucune table neuve donc aucune restrictive) ; les trois fonctions
  (security invoker, au cabinet, jamais à `anon`), qui refusent une pièce qu'une écriture validée cite et une pièce au registre
  des immobilisations. Son retour est destructif (§ 9, PARTND-migration).
- **L'essai** `supabase/essais/partPersonnelleDesPieces.sql`, au banc (`outils/preparees/banc.py`, entrée 27, avant le 20) sur
  une copie de réplique à 294 : 30 sur 30, les essais communs et `rls.sql` sans faute, la seconde application refusée, le
  retour qui rend la signature, la réapplication.

## 8. Ce qui reste (le branchement, derrière `PART_NON_DEDUCTIBLE_PREVUE` BAISSÉ)

1. La mise en production de la préparée (PARTND-migration), puis `types.ts`.
2. Le moteur de la 2035 (`declaration2035.ts`) : la part déductible au poste, répartie par date de paiement ; l'estimation et
   la situation par le même calcul ; la CA3 (la TVA déductible de `partageDeLaPiece`).
3. (Fait le 04/12/2026, le FEC et la piste d'audit compris : ci-dessous.) Les écritures (`ecritures.ts`) : la ligne au 108 par date de paiement, reconnue par `estContrepartieDirigeant` et
   `analyserEcritures` comme la contrepartie d'une note de frais ; la concordance de la 2035 et des écritures ; le FEC et la
   piste d'audit (la part citée, sa raison, sa trace).
4. L'écran : un champ dans la fiche d'une pièce de dépense (`FichePiece.tsx`) — la raison, le nombre de repas ou la fraction,
   la part calculée avant le clic, l'arrondi dit, « Retirer » ; refusé et dit pour une pièce figée ou immobilisée.
5. (Fait le 04/12/2026 : ci-dessous.) L'assistant : lire la part sur la pièce (jamais les montants des repas).
6. Une pièce qui porte une part ne devrait pas entrer au registre des immobilisations : la fonction refuse aujourd'hui de poser
   une part sur un bien, pas d'immobiliser une pièce qui en porte une — une garde à ajouter, ou un refus de l'écran. (L'écran
   le refuse avant le clic depuis le 07/12/2026 ; la garde en base, la préparée n° 40 `registre_sans_part_personnelle`, le
   08/12/2026, PARTNDR-Q1 (A), qui ferme aussi la course de la pose sous le verrou de la pièce ; en production depuis le
   09/12/2026, 308.)
7. La sauvegarde : les colonnes partent avec la ligne ; la restauration passe par le super-administrateur, la contrainte
   juge la part ; à éprouver par `restauration.sql` au branchement.

### Le point 2, fait le 04/12/2026 : la part dans les moteurs (derrière `PART_NON_DEDUCTIBLE_PREVUE`, baissé)

- `lib/partsPersonnellesDesMoteurs.ts` : `PartsPersonnelles` (absentes, ou lues par pièce), `partsPersonnellesSelon` (nulles,
  le drapeau levé, quand une pièce n'a pas la colonne : l'appelant ne calcule pas et le dit), `partageDansLesMoteurs`
  (`partageDeLaPiece` sur `montantRetenu` et `tvaVentilee`, les montants mêmes de l'écriture).
- La 2035 : la charge déductible seule au poste de la pièce. **L'arrondi, sur le cumul** : la part se partage une fois sur la
  pièce entière (H7), puis la charge déductible se répartit par date de paiement par `centimesParDateSelon` (chaque date
  arrondie au centime, la dernière prend le reste) : le cumul des exercices d'une pièce fait sa charge déductible au centime.
  La part personnelle dans aucune case ; ce que l'écriture d'hier porte en plus, par exercice
  (`exclusions.partsPersonnellesHorsDeLa2035`) ; une part qui ne se partage pas : la pièce ne compte pas et se dit
  (`exclusions.partsNonPartagees`). Les deux listes n'existent que les parts lues. Deux formes d'appel : avec les parts
  (l'application, gardée par `partsPersonnellesAppelants.test.ts`, la revue analytique en exception comptée), et la 2035 d'hier
  aux parts absentes, que gardent deux fichiers de test d'un autre lot (`cases2035.test.ts`, `sortieDImmobilisationVue.test.ts`).
- La situation intermédiaire et les repères de l'estimation : la même charge ; la situation dit `partsNonPartagees`, les
  repères ne comptent pas la pièce.
- La CA3 : la TVA de la part professionnelle seule (H5, qu'aucun texte trouvé ne tranche pour un repas) ; une part qui ne se
  partage pas écarte la pièce (`part_personnelle_non_partagee`).
- La concordance, tant que l'écriture porte la pièce entière (le point 3 n'est pas fait) : un écart DÉCLARÉ, nommé
  (`part_personnelle_hors_2035`), hors des écarts et à part des écritures libres (`effetDesPartsPersonnelles`,
  `effetDesEcartsDeclares` restreinte à elles) ; une part qui ne se partage pas, un écart `part_personnelle_non_partagee`.
- Restent avant la levée : les points 1, 3 à 7 ; la revue analytique ; dire `partsNonPartagees` à l'écran et l'effet des parts
  avant la validation ; retirer la forme d'hier de la 2035 (neuf appels des deux fichiers de test) ; PARTNDM-Q1 à Q4.

### Le point 3, fait le 04/12/2026 : les écritures (derrière `PART_NON_DEDUCTIBLE_PREVUE`, baissé)

- L'écriture d'une pièce qui porte une part (« Générer », « Régénérer », la trésorerie comme le relevé et la caisse) : la charge
  déductible seule au compte de charge, la TVA de la part professionnelle seule au 44566, la part personnelle, TVA comprise, au
  compte `exploitant` du plan du dossier (108000 par défaut, jamais en dur) ; par date de paiement, chaque date arrondie par
  `centimesParDateSelon` sur la charge, puis charge + TVA, puis la pièce entière : chaque date reste équilibrée au centime, la
  banque inchangée, et le cumul de la charge fait celui de la 2035. Une note de frais de l'exploitant : ses lignes au 108 se
  compensent par date (une seule ligne nette face à la part).
- Les parts sont un paramètre OBLIGATOIRE de `lignesPourPiece`, `ecrituresAGenerer`, `analyserEcritures`, et de
  `lignesChargeProduitPourPiece` (sa forme d'hier à six paramètres gardée pour `declaration2035.test.ts`, d'un autre lot) ;
  `partsPersonnellesAppelants.test.ts` les exige dans l'application. Parts absentes, ou lues sans part sur la pièce : l'écriture
  d'hier à l'octet, prouvé sur six formes de paiement (`partsPersonnellesDesEcritures.test.ts`).
- Retenue, rien d'écrit et nommée sous « Générer » (`generation.partsRetenues`, `refusDeLaPartPersonnelle`) : une part qui ne se
  partage pas, et toute part d'un dossier en engagement (PARTNDE3-Q1). Parts illisibles (drapeau levé, colonne absente) : ni
  génération ni régénération dans l'onglet Écritures, le préalable de désynchronisation non calculé et dit, la Vue d'ensemble muette.
- La concordance : l'écriture à jour concorde d'elle-même ; celle d'hier (la pièce entière au compte de charge, l'écart égal à la
  part) devient l'écart `part_personnelle_a_regenerer`, qui retient la validation et renvoie à « Écritures ». L'écart déclaré
  `part_personnelle_hors_2035` et `effetDesPartsPersonnelles` sont retirés.
- Aucune fonction SQL ne recompose l'écriture d'une pièce (le navigateur l'insère) : aucune migration. Mais `valider_exercice`,
  sous les champs du FEC d'un BNC (`CHAMPS_BNC_EXPORTES`, baissé), exige une même NatOp pour toutes les lignes d'une écriture et
  refuse un poste de la 2035 sur un compte ni de charge ni de produit : la ligne au 108 portera la NatOp de l'écriture, sans
  poste (PARTNDE3-Q2), à trancher avec le lot du FEC.
- Restent : (le FEC et la piste d'audit, faits : ci-dessous) ; la
  composition en engagement ; la copie de l'assistant (`supabase/functions/agent-comptable` : `lignesChargeProduitPourPiece`,
  `lignesTresoreriePourPiece`, `compenseesParDate`, `refusDeLaPartPersonnelle`, `tresorerieDesynchronisee`, `attenduDeLaPiece`,
  `analyserEcritures`, `lignesPourPiece`, et la lecture des parts — faite, ci-dessous) ; les points 1, 4, 6 et 7 ; PARTNDE3-Q1 à Q3.

### Le point 3, suite, fait le 04/12/2026 : le FEC et la piste d'audit (derrière le même drapeau)

- PARTNDE3-Q2 (A), sans migration : la ligne au compte `exploitant` d'une pièce reste dans l'écriture de la pièce, sous sa
  NatOp (« Dépense »), sans poste de la 2035. Éprouvé contre la copie de la règle de `valider_exercice` (`refusDesChampsBnc` :
  aucun refus, ni `natop`, ni `poste_hors_resultat`) et contre `defautsDeNumerotation` (aucun déséquilibre). La base n'y oppose rien.
- Le défaut réel était l'ordre : `rangerParReglement` et `scinderParMode` donnent à la dernière ligne partagée le reste de chaque
  règlement, et rangeaient les comptes dans l'ordre alphabétique (108000 avant 6…). Le rang d'une ligne partagée est désormais :
  la charge (0), la part au compte `exploitant` (1, reconnue dans le brouillon : ni la cible, ni la contrepartie d'une note de
  frais), la TVA (2). Sans part, aucune ligne de rang 1 : l'ordre d'hier. La signature du FEC ne change pas (il ne recalcule
  aucun montant) ; `fecFictif.test.ts`, `fecAuPlan.test.ts` et le FEC fictif d'`outils/fec` inchangés.
- Exemple (repas de 25 € payé par la banque, part de 9,10 €) : 108000 débit 9,10 « Dépense » sans poste ; 625700 débit 15,90
  « Dépense — Frais de réception, de représentation et de congrès » ; 512000 crédit 25,00 « Dépense » ; ModeRglt « Banque ».
- La piste d'audit : `pisteAudit` prend les parts en paramètre OBLIGATOIRE (`partsPersonnellesAppelants.test.ts` l'exige) ;
  chaque ligne d'une pièce qui porte une part cite la raison (liste fermée), le nombre de repas et les deux montants, ou la
  fraction, puis la part et le total — jamais un texte libre ; une colonne « Part personnelle » n'apparaît au CSV que si une
  ligne en porte, la piste d'hier à l'octet sinon. Parts illisibles : l'export de la piste se refuse dans l'onglet Écritures.
- Reste ouverte PARTNDF-Q1 (ci-dessous).

### Le point 5, fait le 04/12/2026 : l'assistant (derrière sa constante jumelle, baissée)

- `supabase/functions/agent-comptable/index.ts`, bloc `PARTS PERSONNELLES` : `PART_NON_DEDUCTIBLE_PREVUE` (la jumelle de
  `lib/partNonDeductible.ts`), `PartsPersonnelles`, `partsPersonnellesSelon`, `partAuCentime`, `partageDeLaPiece`,
  `partageDansLesMoteurs`, `refusDeLaPartPersonnelle` et `compenseesParDate`. Les copies de
  `lignesChargeProduitPourPiece` (la forme de `lignesChargeProduitPartagees`), `lignesTresoreriePourPiece`, `lignesPourPiece`,
  `attenduDeLaPiece`, `tresorerieDesynchronisee` et `analyserEcritures` prennent les parts sans défaut. L'assistant ne copie aucun
  moteur de la 2035 : rien d'autre ne lit les parts.
- La lecture : `lireLesPartsDuDossier`, au jeton de l'appelant, les pièces validées du dossier (`id, dossier_id,
  part_personnelle_centimes`), dans `points_a_traiter`. Baissée, aucune requête, les parts absentes : le jugement d'hier à l'octet.
  Levée et illisible (lue en partie, une ligne d'un autre dossier, une valeur qui n'est pas un entier, une pièce validée non relue,
  la colonne absente) : l'outil rend une erreur et renvoie à la Vue d'ensemble et à l'onglet Écritures, comme l'application se tait.
- Ce que le modèle recevra (`lister_pieces`), décidé, PAS BRANCHÉ : `part_personnelle` vaut `null`, `"illisible"`, ou
  `{ raison, montant, nombre_de_repas }` / `{ raison, montant, part_professionnelle: "n/d" }` — la raison de la liste fermée de la
  contrainte, le montant en euros, des entiers ; jamais un texte libre, ni la valeur du repas au domicile ni la limite, ni l'auteur
  ni la date. Pourquoi pas branché : la sélection de `lister_pieces` doit rester un texte ou le choix entre deux (les scanners de
  VF9C-Q1 et FEC22c2), et le drapeau baissé ne peut pas y ajouter un troisième état ; une vue écrite sans appelant serait du code
  mort que `tsconfig.edge.json` refuse. Au lot de la levée, les colonnes entrent dans les deux textes (PARTNDIA-Q2), et le garde
  rougit d'ici là si la constante se lève seule. La consigne du système dit ce qu'est une pièce partagée et son écriture, levée seulement.
- Garde : `agentComptablePartsPersonnelles.test.ts` (la constante égale au drapeau ; le bloc fonction par fonction ; treize cas —
  repas exonéré ou assujetti, usage mixte, deux exercices, deux règlements d'une date, avoir, sans paiement, note de frais de
  l'exploitant non remboursée ou en partie, refus, part trop grande, pièce sans part — comparés à src/lib, parts lues et absentes,
  trésorerie et engagement, trois brouillons chacun ; `lister_pieces` sans colonne de la part ; la lecture sur un faux client ;
  six dérives plantées).
  `src/test/copieAuPlan.ts` complète les parts absentes des gardes d'hier.
- Restent avant la levée : la préparée appliquée, `types.ts`, la part branchée dans `lister_pieces` (PARTNDIA-Q2), les deux
  constantes levées dans un même commit, l'assistant redéployé par la session et `allerretour.py` ; PARTNDIA-Q1 à Q3.

## 9. Les questions au cabinet

**PARTND-Q1 — L'année des montants et la note de plusieurs repas.** Contexte : les montants changent chaque année ; une note
mensuelle d'un restaurant est datée du mois suivant ou porte plusieurs repas. Options : (A) l'année de la date de la pièce, N
repas au total (H1, H2) ; (B) l'année et le nombre saisis librement ; (C) une pièce par repas. Recommandation : (A) — la base
vérifie l'année, la note de décembre datée de janvier se re-date ou se pose en deux pièces.

**PARTND-Q2 — Les circonstances exceptionnelles (§ 150).** Contexte : au-delà de la limite, la part reste déductible sur
circonstances justifiées. Options : (A) ne pas les tenir, l'excédent est personnel (H3) ; (B) une variante « sans limite »,
motivée par le cabinet, qui ne retranche que la valeur du domicile. Recommandation : (A) au MVP ; (B) seulement sur un cas
réel.

**PARTND-Q3 — La TVA d'une note de repas d'un assujetti.** Contexte : aucun texte TVA propre au repas de l'exploitant n'a été
trouvé. Options : (A) la TVA déductible à proportion de la part déductible (H5) ; (B) aucune TVA déductible sur une note de
repas. Recommandation : (A), à faire confirmer par la lecture du cabinet ; rare en BNC de santé (exonéré).

**PARTND-Q4 — La fraction d'une dépense mixte d'une pièce à l'autre.** Contexte : le loyer ou le téléphone reviennent chaque
mois à la même fraction. Options : (A) posée pièce par pièce (H6) ; (B) proposée d'après la dernière pièce du même fournisseur,
écrite au clic seul. Recommandation : (A) dans ce lot, (B) au branchement de l'écran — une proposition, jamais une écriture
automatique.

**PARTND-Q5 — Ce que le client lit.** Contexte : la policy `pieces_select` lui ouvre ses pièces, donc ces colonnes (des
nombres, ni texte ni nom) ; « Mes pièces » n'en montre rien. Options : (A) laisser ainsi, comme les montants (une règle
d'écran) ; (B) une vue sans ces colonnes. Recommandation : (A).

**PARTND-migration — Appliquer la préparée.** Contexte : elle ajoute neuf colonnes nulles, une contrainte, une garde et trois
fonctions ; elle ne supprime rien et passe par `apply_migration` ; une pièce d'hier se lit comme hier. Son RETOUR détruit les
neuf colonnes, la contrainte, la garde et les fonctions, et se refuse tant qu'une pièce porte une part : à coller seulement sur
l'accord du cabinet. Options : (A) l'appliquer avec le branchement, drapeau baissé puis levé ; (B) l'appliquer seule, avant.
Recommandation : (A) — rien ne la lit avant le branchement, et un essai rejoué en production la dira EN ATTENTE jusque-là.

**PARTNDE3-Q1 — La part d'une pièce dans un dossier en engagement.** Contexte : en engagement, la pièce s'écrit en deux temps
(la facture au 401, puis le règlement) ; le point 3 ne compose que la trésorerie. Options : (A) retenir la pièce, rien d'écrit,
dit sous « Générer », jusqu'à ce que la composition de la facture sache porter la part (fait) ; (B) écrire la part au 108 dans
l'écriture de la facture, sans attendre ; (C) refuser de poser une part dans un dossier en engagement. Recommandation : (A) — le
MVP est un BNC en trésorerie, et (B) se conçoit avec le lot de l'engagement.

**PARTNDE3-Q2 — La nature d'opération de la ligne au 108 dans le FEC.** Contexte : la conception lui donnait celle d'un virement
personnel ; `valider_exercice` (FEC22c2) exige une même NatOp pour toutes les lignes d'une écriture et refuse un poste de la
2035 sur un compte ni de charge ni de produit. Options : (A) la NatOp de l'écriture, sans poste ; (B) la ligne au 108 en
écriture à part (sa propre pièce, sa NatOp de prélèvement) ; (C) une migration qui relâche la règle. Recommandation : (A), sans
migration, à poser avec le lot du FEC et la piste d'audit.

**PARTNDE3-Q3 — Une note de frais de l'exploitant qui porte une part.** Contexte : sa contrepartie est déjà au 108 ; la part
s'y ajouterait en seconde ligne. Options : (A) une ligne nette au 108 par date, qui fait l'écriture d'hier moins la part (fait) ;
(B) deux lignes au 108, la contrepartie et la part. Recommandation : (A) — l'exploitant ne s'est remboursé que la part
professionnelle, et une ligne nette ne double pas un même compte dans l'écriture.

**PARTNDF-Q1 — La note de frais à part personnelle remboursée par la banque à sa propre date.** Contexte : depuis NDF-Q1, une
note de frais de l'exploitant ne justifie plus aucun mouvement, mais un ancien rapprochement peut subsister (l'attention
`notes-de-frais-rapprochees`). Ses lignes au 108 se compensent par date (PARTNDE3-Q3) : la ligne nette d'une date de
remboursement n'est plus une contrepartie reconnaissable, le FEC la range entière avec le règlement et l'écriture paraît
déséquilibrée (`desequilibre`, que la validation refuse : visible, jamais muet). Options : (A) la génération retient une telle
pièce, nommée sous « Générer », le cabinet défaisant l'ancien rapprochement ; (B) compenser par règlement et apprendre au FEC à
ranger une ligne au 108 par ses montants ; (C) laisser ainsi. Recommandation : (A) — le cas n'existe que d'un rapprochement
qu'on ne fait plus, et (B) ajoute une règle au FEC pour lui seul.

**PARTNDIA-Q1 — Le barème appliqué à un repas, au modèle.** Contexte : la forme décidée pour `lister_pieces` passe au modèle la raison, la part en euros
et le nombre de repas, jamais la valeur du repas au domicile ni la limite retenues (colonnes `repas_valeur_domicile_centimes`,
`repas_limite_centimes`). Sans elles, l'assistant ne peut pas refaire le calcul devant le cabinet. Options : (A) ne pas les passer —
il renvoie à la fiche de la pièce, qui dit le calcul ; (B) les passer, des nombres seulement ; (C) passer aussi qui a posé la part et
quand. Recommandation : (A) — les montants vivent à un seul endroit, et une explication du modèle n'est pas une preuve.

**PARTNDIA-Q2 — Comment la part entre dans `lister_pieces`.** Contexte : l'outil lit la pièce par le client du service, après le
contrôle d'accès fait à l'entrée, sans son identifiant, et sa sélection doit rester un texte ou le choix entre deux (les scanners de
VF9C-Q1 et FEC22c2). Options : (A) au lot de la levée, les cinq colonnes de la part écrites dans les deux textes de la sélection
(la condition reste la bascule des ventes), chaque pièce passée par la vue décidée — le drapeau baissé n'y a plus d'état, il n'en
a plus besoin ; (B) une seconde lecture au jeton de l'appelant, ce qui demande l'identifiant de la pièce, donc de le donner au
modèle ; (C) apprendre aux deux scanners un troisième texte. Recommandation : (A) — la même ligne, le même contrôle, aucune donnée
de plus, aucune règle de scanner élargie.

**PARTNDIA-Q3 — La pièce que sa part retient, dite par l'assistant.** Contexte : une part qui ne se partage pas, ou toute part en
engagement, retient la pièce : l'application la nomme sous « Générer » (`partsRetenues`), l'analyse ne la juge pas ; l'assistant,
comme l'analyse, n'en dit rien. Options : (A) une clé de `points_a_traiter`, levée, qui compte ces pièces et nomme les six
premières par leur date et leur montant ; (B) rien, le cabinet les voyant dans l'onglet Écritures. Recommandation : (A) — une
pièce qui ne s'écrit pas ne doit pas passer pour « rien à signaler ».
