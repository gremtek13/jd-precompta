# 67 — Les déductions propres au médecin conventionné de secteur I : les 2 %, le groupe III et les 3 %

Référentiel, BNC-108 à BNC-115, SAN-002 à SAN-020, NOT-124 à NOT-126, NOT-142. Lot du 04/12/2026 : la conception et le module
pur (`src/lib/deductionsDuMedecinConventionne.ts`, son test). RIEN n'est branché : ni le moteur de la 2035, ni un écran, ni la
base (§ 6).

## 0. Ce qui manque aujourd'hui

Les trois cases existent dans la table `saisies_2035` (en production depuis le 07/11/2026) et dans `lib/saisies2035.ts` : DF,
DG et DH, « dont » de CL (ligne 43 de la 2035-B, « Divers à déduire »), DG et DH rendues au revenu brut social
(`DONT_DE_CL_RENDUS_AU_REVENU_BRUT_SOCIAL`). Mais leur écran est baissé (`SAISIES_2035_EXPORTEES`), et rien ne calcule ce qu'on
y porterait ni ne vérifie les conditions : le secteur, le régime, l'option des 2 % et ses frais en charges, le dépôt dans le
délai.

## 1. Les sources lues (le 04/12/2026)

- **BOI-BNC-SECT-40**, « BNC - Régimes sectoriels - Médecins conventionnés », version en vigueur du 28/08/2024
  (bofip.impots.gouv.fr/doctrine/pgp/5962-PGP), lue mot à mot, page téléchargée : § 1 (secteur I, DE et DP), § 10, § 20 (seuls
  « les médecins omnipraticiens ou généralistes, spécialistes médicaux, chirurgiens, spécialistes chirurgicaux et
  électro-radiologistes qualifiés conventionnés »), § 30 (secteur II : « Le système des groupes de frais n'est pas applicable,
  de même que la déduction forfaitaire de 2 % »), § 90 à 110 (déclaration contrôlée, secteur I seul), § 120 (les sept frais
  couverts, les petits déplacements dans l'agglomération hors véhicule professionnel et le stationnement ; « un abattement de
  2 % calculé sur le montant des recettes brutes, y compris les honoraires de dépassement auxquels ces médecins ont droit (DE
  ou DP) » ; plus-values exclues), RES n° 2011/20 (FP) du 05/07/2011, § 130 (« exclusifs l'un de l'autre », option « a priori,
  au 1er janvier de l'année », « l'inscription des frais correspondants à un poste de charges vaut renoncement à l'option » ;
  adhérents ou non d'une association agréée), § 140 (l'adhérent inscrit ces frais au compte de l'exploitant), § 150 (société
  de personnes composée exclusivement de médecins de secteur I), § 160 (« la déduction du groupe III (BOI-BAREME-000025). De
  plus, ils sont autorisés à opérer, sur la même assiette, une déduction complémentaire de 3 % » ; « Elles n'ont pas le
  caractère de déductions pour frais professionnels » ; remarques 1 et 2), § 180 (la déclaration de l'article 97 souscrite
  « dans le délai légal » ; un simple retard remet le régime en cause, même régularisé), § 200 (biologistes : hors actes cotés
  B), § 210 (anatomo-cyto-pathologistes : hors actes cotés B ou P), § 220 (cabinet de groupe : la part de chaque associé).
- **BOI-BAREME-000025**, « Médecins conventionnés du groupe III - Barème de la déduction opérée », version en vigueur du
  05/08/2015, lu mot à mot : quatre barèmes (« Omnipraticiens », « Spécialistes médicaux », « Chirurgiens et spécialistes
  médicaux » [sic], « Electro-radiologistes qualifiés »), neuf tranches chacun, de 770 € à 3 050 €, sur le « Total des recettes
  provenant d'honoraires conventionnels ». Recopiés dans le module et, une seconde fois, dans le test.
- **Notice 2035-NOT-SD 2026**, renvois (21) et (26), et **2035-B-SD 2026**, ligne 43 : lus par le référentiel (NOT-124 à
  NOT-126, NOT-142) et par `lib/saisies2035.ts` ; DF les 2 %, DG les 3 %, DH le groupe III ; le revenu brut social rajoute DG et
  DH, pas DF. Non relus mot à mot dans ce lot.
- **Projet de loi de finances pour 2026** : l'amendement n° I-635, adopté en première lecture le 27/10/2025, réservait le
  groupe III et les 3 % aux médecins des zones d'intervention prioritaire et d'action complémentaire (presse spécialisée, non
  officielle). Le **texte considéré comme adopté n° 218 du 27/01/2026** (Assemblée nationale, « petite loi », 49.3), téléchargé
  et cherché en entier, ne contient ni « médecin », ni « L. 1434 », ni « déduction complémentaire ». **La loi promulguée n'a pas
  été lue sur Légifrance** (MEDS1-Q1).

Non lus : le CGI sur Légifrance (art. 93, 97, 102 ter — cités par le BOFiP) ; la convention nationale des médecins ; la
notice 2035 de 2027.

## 2. La règle

| Case | Déduction | Assiette | Montant | Conditions propres |
|---|---|---|---|---|
| DF | frais de représentation, réception, prospection, cadeaux, recherche, blanchissage, petits déplacements | recettes brutes, DE et DP compris, plus-values exclues | 2 % | option pour l'année entière ; aucun de ces frais en charges |
| DH | groupe III | honoraires conventionnels | barème | — |
| DG | complémentaire | la même que DH | 3 % | — |

Conditions communes : secteur I, déclaration contrôlée, 2035 souscrite dans le délai légal, l'une des catégories du § 20. Le
groupe III et les 3 % ne sont pas des frais : ils reviennent au revenu brut social (DG, DH) ; les 2 % non (DF).

**Ce qui n'existe plus** : la condition de non-cumul du groupe III et des 3 % avec l'absence de majoration de 25 % (donc avec
l'adhésion à une association agréée) est « sans objet » depuis les revenus de 2023 (§ 160, remarque 1), écartée pour les années
non prescrites (remarque 2, CEDH 07/12/2023). Les 2 % valent « qu'ils soient ou non adhérents » (§ 130). **Aucune condition
liée à la première année d'adhésion** ne figure dans les textes lus : rien n'est codé à ce titre.

## 3. Hypothèses

- **H1** Le secteur I seul (§ 30, § 100) ; un médecin de secteur I avec droit à dépassement (code C2 de la 2035-A) y est.
- **H2** La déclaration contrôlée seule (§ 90 à 110) ; au micro-BNC, rien.
- **H3** Le dépôt en trois états : dans le délai, hors délai (tout est perdu, § 180), pas encore déposée (tout se calcule, un
  avertissement le dit).
- **H4** Les quatre catégories du barème ; biologistes et anatomo-cyto-pathologistes (assiettes propres, § 200 et 210), cabinet
  de groupe et société (§ 150, § 220) hors du module.
- **H5** Une borne commune à deux tranches (« compris entre 9 100 € et 12 150 € », puis « entre 12 150 € et 15 200 € ») appartient
  à la tranche qu'elle ferme (MEDS1-Q5).
- **H6** Les 2 % et les 3 % au centime le plus proche, la moitié vers le haut ; l'arrondi à l'euro est celui de la 2035.
- **H7** Années jugées : 2023 à 2026 ; 2026 avec un avertissement (MEDS1-Q1) ; avant 2023, la condition de non-cumul et la
  majoration sortent du module ; après 2026, rien n'est lu.
- **H8** L'option des 2 % est une donnée déclarée ; son caractère « a priori » ne se vérifie pas ; seul le renoncement par
  l'inscription en charges se juge (un centime suffit).
- **H9** Le barème n'a pas de plancher : sur des honoraires conventionnels inférieurs à 770 €, il rend plus qu'eux, et le module
  le dit (MEDS1-Q7).
- **H10** Les deux assiettes sont DONNÉES par l'appelant : le module ne les tire d'aucune ligne (MEDS1-Q2, Q3).

## 4. Ce qui est codé

`deductionsDuMedecinConventionne(entree)` rend `{ ok: false, refus }` sur une entrée absente ou hors de son domaine (tous les
manques dits ensemble), sinon DF, DG et DH, chacune `{ retenue: true, centimes }` ou `{ retenue: false, raison }` (la raison
cite son paragraphe), et les avertissements. `deductionDuGroupeIII(categorie, centimes)` et `pourcentArrondi` sont exportés.
Le test (37 cas) confronte les quatre barèmes, recopiés une seconde fois, à chaque borne et un centime au-delà ; seize
mutations tuées (HISTORIQUE.md, 04/12/2026).

## 5. Ce qui est refusé

Le secteur II, le non conventionné, le micro-BNC, la 2035 hors délai, l'exercice en société (une raison par déduction) ; une
catégorie hors des quatre (biologiste…), une année hors de 2023 à 2026, un montant négatif, décimal ou absent (refus de tout).

## 6. Les étapes de branchement restantes

1. **MEDS2, la base** — PRÉPARÉE le 04/12/2026, pas appliquée (la préparée 31, `deductions_du_medecin`, sur la recommandation (A)
   de MEDS1-Q8 que le cabinet n'a pas tranchée ; § 8) : une ligne par dossier et exercice, le cabinet seul. Restent, le jour du
   collage, le plan de sauvegarde (son bloc dans `supabase/essais/restauration.sql`) et la lecture, le drapeau
   `DEDUCTIONS_DU_MEDECIN_PREVUES` levé avec eux. Le plan de sauvegarde, la lecture et l'écran sont écrits derrière ce drapeau
   baissé (§ 9, 04/12/2026) : le jour du collage, lever le drapeau suffit.
2. **MEDS3, les frais couverts** (MEDS1-Q9) : une marque « couvert par les 2 % » sur les catégories du dossier ; en option, une
   écriture sous elle est une attention de la Vue d'ensemble et des préalables (la règle du § 130) ; l'adhérent les range au
   compte de l'exploitant (§ 140).
   - **La base** : la préparée 36 (`categories_couvertes_par_les_2_pourcent`, 07/12/2026), le cabinet seul, une catégorie du dossier
     seulement ; en production depuis le 08/12/2026 (304, par l'outil, COUV-migration (A)), `CATEGORIES_COUVERTES_PREVUES` levé.
   - **L'écran, derrière ce drapeau (07/12/2026, sans migration)** : la lecture (`lib/categoriesCouvertesLecture.ts` : les catégories
     du dossier et les communes, les marques, en entier ; les pièces hors des ventes et les débits du relevé de l'exercice classés
     sous une catégorie, à part) ; la liste au bas de la section des déductions du médecin (Clôture, `CategoriesCouvertes.tsx`) :
     une case par catégorie de dépense (compte de la classe 6), une commune dite sous le refus de la garde (`refusDeLaPose`), sans
     case ; poser (une insertion, ni auteur ni date) et retirer (une suppression qui lit sa ligne), confirmés, sous verrou, aucun
     geste sur une lecture partielle. L'attention du renoncement (§ 130, `attentionDuRenoncement`, lib/categoriesCouvertesVue.ts) :
     l'option des 2 % choisie pour l'année ET des dépenses DATÉES de l'année classées sous une catégorie marquée — une attention de
     la section seulement, pas de la Vue d'ensemble ni des préalables, et la date de la pièce, pas celle de son paiement : la somme
     des frais couverts inscrits en charges, qui ferait tomber DF, reste à MEDS4. Le plan de sauvegarde (`auPlanDesCategoriesCouvertes`,
     juste avant `documents_divers`) et son bloc conditionnel dans `restauration.sql`, confrontés par `sauvegardeCategoriesCouvertes.test.ts`
     et `restaurationEssai.test.ts`. Le jour du collage, lever le drapeau suffit ; le bloc de `restauration.sql` se rejoue alors sur
     une réplique qui porte la table.
   - **MEDS2-Q1 (A), à l'écran (07/12/2026)** : la lecture de la section lit aussi le volet social du dossier (`volet_social_pamc`, en
     entier ; illisible, la proposition se tait et le dit, sans retenir de geste) ; la saisie PROPOSE le secteur (la profession
     `medecin_secteur_1` ou `_2`) et les honoraires conventionnels DSAV − DSAW (MEDS1-Q3 (A)) par « Reprendre du volet social », qui
     remplit le formulaire sans rien écrire ; une valeur gardée qui s'en écarte se dit en attention, jamais un refus
     (`lib/deductionsDuVoletSocial.ts`). Rien de deviné : une autre profession ne propose rien, des dépassements non dits ne
     proposent pas d'honoraires.
3. **MEDS4, la 2035** : DF, DG, DH proposés dans la carte « Saisies du cabinet » (Clôture), écrits au clic par
   `enregistrer_saisies_2035`, jamais seuls ; CL au moins égal à leur somme (la règle `cases-dont-incoherentes`) ; le revenu brut
   social les lit déjà par `DONT_DE_CL_RENDUS_AU_REVENU_BRUT_SOCIAL` (DG, DH) ; le moteur de la 2035 (`lib/declaration2035*`,
   `lib/cases2035.ts`) les reçoit par les saisies, sans autre changement. Attend aussi `SAISIES_2035_EXPORTEES`.
4. **MEDS5, l'estimation des cotisations** : DF + DG + DH baissent le résultat fiscal ; DF seul baisse l'assiette sociale (DG et
   DH y reviennent, renvoi 26). L'estimation lit le revenu brut social de la 2035 : elle le reçoit sans changement de calcul,
   mais son écran doit dire que les 2 % y sont et pas les deux autres.
5. **MEDS6, l'assistant** : la copie du module dans `agent-comptable` (bornes `── DÉBUT/FIN`, garde de copie), après MEDS4.

## 7. Questions au cabinet

- **MEDS1-Q1 — 2026.** L'amendement I-635 (groupe III et 3 % réservés aux zones sous-dotées) est absent du texte n° 218 du
  27/01/2026 ; la loi promulguée n'est pas lue. (A) la session lit la loi de finances pour 2026 sur Légifrance avant MEDS4,
  l'avertissement reste jusque-là ; (B) la doctrine en vigueur au 04/12/2026 suffit, l'avertissement se retire.
  **Recommandation : (A).**
- **MEDS1-Q2 — L'assiette des 2 %, « recettes brutes ».** (A) AA − AB + AE + AF de la 2035-A, rétrocessions (AC) non déduites
  (« brutes » ; le RES 2011/20 compte « les gains divers perçus dans le cadre de l'activité ») ; (B) AG, le total net des
  rétrocessions ; (C) AA seule. **Recommandation : (A)**, lecture d'un mot, pas d'un texte qui tranche.
- **MEDS1-Q3 — L'assiette du groupe III et des 3 %.** (A) le total des honoraires conventionnels du relevé SNIR, saisi par le
  cabinet, dépassements DE et DP exclus (lecture a contrario du § 120, qui les nomme pour les 2 % seulement) ; (B) le même,
  dépassements compris ; (C) calculé des paiements de l'assurance maladie importés (NOE) — écarté : ils omettent la part payée
  par le patient et les complémentaires. **Recommandation : (A)**, la plus prudente.
- **MEDS1-Q4 — La troisième catégorie du barème**, imprimée « Chirurgiens et spécialistes médicaux » alors que la deuxième est
  « Spécialistes médicaux ». (A) la lire « chirurgiens et spécialistes chirurgicaux » (les mots du § 20), la catégorie choisie
  par le cabinet par dossier ; (B) ne pas offrir cette catégorie tant que la page n'est pas corrigée. **Recommandation : (A).**
- **MEDS1-Q5 — Une borne commune** (12 150 € exactement). (A) la tranche qu'elle ferme ; (B) la suivante.
  **Recommandation : (A)**, comme « n'excédant pas » et « supérieur à » aux deux bouts.
- **MEDS1-Q6 — Le cabinet de groupe et la société.** (A) hors du MVP, refusés avec leur raison ; (B) le calcul par associé sur
  sa part des recettes. **Recommandation : (A).**
- **MEDS1-Q7 — Un barème sans plancher.** (A) l'appliquer tel quel, l'avertissement le dit ; (B) le plafonner aux honoraires
  conventionnels. **Recommandation : (A)**, le texte ne plafonne pas.
- **MEDS1-Q8 — Où garder les données.** (A) une table neuve par dossier et exercice (MEDS2), le calcul proposé au clic dans les
  saisies de la 2035 ; (B) aucune migration : le cabinet saisit DF, DG, DH à la main dans `saisies_2035`, le module ne sert qu'à
  une attention d'écart. **Recommandation : (A)** ; (B) laisse les conditions sans trace.
- **MEDS1-Q9 — Les frais couverts.** (A) une marque par catégorie du dossier, posée par le cabinet (MEDS3) ; (B) un montant
  déclaré chaque année. **Recommandation : (A)**, le renoncement se lit alors dans les écritures elles-mêmes.

## 8. MEDS2 : la table, préparée (04/12/2026)

`supabase/preparees/20261207154518_deductions_du_medecin.sql` (la préparée 31, par l'outil : aucune suppression), son retour à
coller, son essai `supabase/essais/deductionsDuMedecin.sql` ; `lib/deductionsDuMedecinEnBase.ts` (le drapeau baissé, les refus de
la garde mot pour mot, les contraintes) confronté à la migration, à l'essai et au module de calcul.

- **Ce qu'elle garde** : les entrées déclarées du module, chacune nulle tant qu'elle n'est pas dite (le module dit alors « … manque »,
  jamais un défaut) — `secteur`, `categorie`, `option_2_pourcent`, `honoraires_conventionnels_centimes` (en centimes entiers, à la
  borne de `saisies_2035`, où DG et DH iront), `depot_de_la_2035` — et `option_2_pourcent_saisie_le`, la date de chaque changement
  de l'option, tenue par la base sans la juger (H8 ; à la pose, une date dite est gardée, pour la restauration).
- **Ce qu'elle ne garde pas** : le régime (la 2035 est la déclaration contrôlée), le mode d'exercice (MEDS2-Q2), les frais
  couverts (MEDS3), les recettes brutes (la 2035-A, MEDS1-Q2).
- **Ses contraintes** redisent les refus de forme du module : les trois listes fermées, un montant entier positif ou nul, une année
  de 2023 à 2100 (l'option d'une année que le module ne juge pas encore se dit a priori ; le calcul la refuse sous ses mots). Ce
  que le module écarte (le secteur II, le non conventionné, la 2035 hors délai) se garde : le calcul en dit la raison.
- **Sa policy** : le cabinet du dossier (`admin_du_dossier`), aucune branche client. Une lecture du client « Banque » ne se
  justifierait qu'avec MEDS5 (« Ma simulation ») et passerait par une fonction présentée au cabinet.
- **Sa garde** : la ligne d'une année validée ou figée ne se pose, ne change ni ne se retire, pour tout auteur, la suppression du
  dossier exceptée (la restauration passe : `exercices_valides` se restaure en dernier) ; une ligne ne change ni de dossier ni
  d'année. La porte d'accès en clair, la restrictive `deux_facteurs` sous condition.
- **Restent** : le plan de sauvegarde et la lecture (ci-dessus), MEDS3 à MEDS6, l'essai et `rls.sql` rejoués en production après
  l'application.

- **MEDS2-Q1 — Le volet social en dit déjà une partie.** Depuis 2025, `volet_social_pamc` garde la profession
  (`medecin_secteur_1`, `medecin_secteur_2`), les honoraires conventionnés (DSAV) et leurs dépassements (DSAW) : le secteur et
  DSAV − DSAW (MEDS1-Q3 (A)) redisent deux colonnes de la table. (A) garder les deux colonnes : elles couvrent 2023, 2024 et le non
  conventionné, et se figent avec la 2035, quand aucune garde de validation ne fige le volet social (d'après l'export) ; MEDS4 les
  propose du volet social quand il est dit, un écart y est une attention, jamais un refus ; (B) les retirer avant le collage et lire
  le volet social : une seule source, mais rien avant 2025 et aucune trace figée. **Recommandation : (A).**
- **MEDS2-Q2 — Le mode d'exercice.** (A) MEDS4 le tire de `dossiers.forme_juridique` : « 1000 » (entrepreneur individuel),
  individuel ; toute autre catégorie (une société, une société créée de fait ou en participation), hors du calcul ; nulle,
  « … manque » ; (B) une colonne de la table, dite chaque année. **Recommandation : (A)** : une donnée que le cabinet écrit déjà,
  jamais deux fois.
- **MEDS2-Q3 — Le dépôt de la 2035**, connu après la validation, qui précède le dépôt. (A) toute la ligne figée par la validation :
  le dépôt dit alors (le plus souvent « pas encore déposée ») est celui de la 2035 validée, et le calcul avertit (§ 180) ; (B) le
  dépôt seul modifiable après la validation, pour en garder le constat. **Recommandation : (A)**, comme `saisies_2035` : (B)
  rouvrirait une ligne figée et ferait refuser au module des cases que la 2035 validée garde ; le constat du dépôt relèverait
  d'un registre des déclarations déposées, à concevoir.
- **MEDS2-Q4 — Les traces dites à la pose.** La date de l'option, `cree_par` et `cree_le` prennent à la pose la valeur que
  l'appelant donne (la restauration les redonne ; la préparée 28 fait de même pour `cree_par` et `cree_le`), et ces deux-là se
  réécrivent à une mise à jour : l'écran ne les enverra pas, mais un appel direct d'un membre du cabinet peut antidater une
  première pose de l'option. (A) les laisser ainsi ; (B) la base les impose à la pose et les garde à la mise à jour, pour tout
  auteur sauf le super-administrateur (la restauration), comme les autres valeurs qu'elle atteste — un chef de cabinet
  super-administrateur garde ce pouvoir —, avant le collage (la garde, une empreinte de plus, l'essai joué par un membre de
  l'équipe qui ne l'est pas), avec la 28. **Recommandation : (B)** : la trace qui justifie la table (MEDS1-Q8) ne se donne pas.

## 9. L'écran et le plan de sauvegarde, derrière le drapeau baissé (04/12/2026)

Le lot du modèle de VEH2 (conception 65), sans migration, tout sous `DEDUCTIONS_DU_MEDECIN_PREVUES` baissé : l'application
d'aujourd'hui ne change pas (la section ne se monte ni ne lit, la table n'est nulle part au plan effectif). Ses questions sont
numérotées MEDS3-Qn ; elles ne touchent pas l'étape MEDS3 du § 6 (les frais couverts).

- **Le plan de sauvegarde** (`lib/sauvegarde.ts`, `auPlanDesDeductionsDuMedecin`, dans `auPlanAujourdHui`) : sa relation (le
  dossier, en cascade), son rang juste avant `volet_social_pamc` (une ancre qu'aucun bloc de l'essai ne déplace ; avant les exercices
  validés, dont le gel la refuserait), son chemin direct. Son bloc conditionnel dans `supabase/essais/restauration.sql`, confronté
  par `restaurationEssai.test.ts` (les blocs des sorties, du journal des exports et des véhicules gardés) ;
  `sauvegardeDeductionsDuMedecin.test.ts` confronte le plan prévu aux clés de la préparée.
- **La lecture** (`lib/deductionsDuMedecinLecture.ts`) : jamais de rejet, `absentes` drapeau baissé, sans appel ; levé, les lignes du
  dossier et, du dossier, `code_naf` et `forme_juridique`, lues en entier par `lireTout` sous des colonnes nommées ; une forme que la
  base n'écrit pas, deux lignes d'une année, un dossier introuvable : illisible, aucun geste.
- **La vue** (`lib/deductionsDuMedecinVue.ts`, pure) : la forme d'une ligne et ses colonnes (confrontées à la préparée) ; la section
  offerte sur un code NAF de médecin (86.21Z, 86.22A à 86.22C) ou dès qu'une ligne est lue, un code absent ou illisible dit en une
  phrase, une autre activité tue (MEDS3-Q1) ; chaque contrainte et chaque refus de la garde dit avant le clic, mot pour mot ; ce qui
  part : les cinq champs déclarés, plus le dossier et l'année à la pose, jamais la date de l'option, `cree_par` ni `cree_le` ; le
  calcul : DG et DH en montant, DF sur ses seules conditions, son montant tu (MEDS3-Q2) ; le mode d'exercice tiré de la forme
  juridique (`exerciceDeLaForme`) ; le régime, la déclaration contrôlée.
- **L'écran** (`pages/dossier/DeductionsDuMedecin.tsx`, monté par l'onglet Clôture pour chaque exercice, après la carte des saisies
  du cabinet, MEDS3-Q3) : dire, modifier (la version lue retenue, `modifiee_le`), retirer, sous le verrou `deductionsEnCours` ; une
  année figée le dit et n'offre rien ; la date du choix de l'option, tenue par la base, montrée sans jugement (MEDS3-Q4). Rien
  n'entre dans la 2035 (MEDS4).
- **Où le code dépend des questions de MEDS2**, chacune suivie à sa recommandation : Q1 (A), le secteur et les honoraires saisis ici,
  rien de proposé du volet social (ce sera MEDS4) ; Q2 (A), `exerciceDeLaForme` seule (« 1000 » individuel, une autre catégorie
  hors du calcul, nulle « … manque ») ; Q3 (A), `gesteRetenu` et `retraitRetenu` figent toute la ligne, le dépôt compris ; Q4 (B),
  rien à l'écran, qui n'envoie déjà aucune trace — c'est la garde de la préparée 31 qui changerait avant le collage.
- **Restent avant de lever le drapeau** : MEDS2-Q4 tranchée (la préparée 31 reprise si (B)), son collage, puis, dans le commit qui
  lève le drapeau, l'essai de restauration rejoué sur une réplique qui porte la table et `rls.sql` rejoué.

- **MEDS3-Q1 — Sur quels dossiers la section s'offre.** (A) un code NAF de médecin (86.21Z, 86.22A à 86.22C) ou une ligne déjà
  lue ; un code absent ou illisible dit en une phrase ; (B) tout dossier ; (C) toute la division 86 (la règle de la section de
  l'assurance maladie), dentiste et paramédical compris. **Recommandation : (A)** : le § 20 de BOI-BNC-SECT-40 ne vise que les
  médecins.
- **MEDS3-Q2 — Le montant de DF dans la section.** (A) DF jugé sur ses conditions, son montant tu jusqu'à MEDS4 (la 2035 le
  calcule) et MEDS3 (les frais couverts lus) ; (B) le calculer ici sur AA − AB + AE + AF de la 2035 de Clôture, sans les frais
  couverts. **Recommandation : (A)** : (B) montrerait un montant que l'inscription d'un frais en charges annule (§ 130).
- **MEDS3-Q3 — Où.** (A) l'onglet Clôture, par exercice, près des saisies de la 2035 où MEDS4 proposera DF, DG, DH ; (B) l'onglet
  Cotisations, près des paramètres du médecin. **Recommandation : (A).**
- **MEDS3-Q4 — Une option dite après le 1er janvier.** (A) la date tenue par la base se montre, rien n'est jugé (H8) ; (B) une
  attention quand elle tombe après janvier de l'année. **Recommandation : (A)** : l'application date la saisie, pas le choix du
  médecin.
