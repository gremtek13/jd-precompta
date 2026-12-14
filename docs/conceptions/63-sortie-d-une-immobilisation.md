# 63 — La sortie d'une immobilisation et sa plus ou moins-value (BNC en trésorerie)

Conçu le 04/12/2026. Écrits : le module pur `src/lib/sortieDImmobilisation.ts` (et son test), le drapeau et les mots de la garde
`src/lib/sortieDImmobilisationEnBase.ts`, la migration PRÉPARÉE `supabase/preparees/20261204220000_sorties_d_immobilisations.sql`
(retour, essai `supabase/essais/sortiesDImmobilisations.sql`, ligne 26 de `outils/preparees/tableau.json`). Rien n'est appliqué,
rien n'est à l'écran, rien n'est branché dans la 2035. Ce qui se lit avant : CLAUDE.md, « Comptabilité » (dotations, le cumul
repris EXP58-Q5, « Un exercice validé se fige ») ; `docs/conceptions/55-formulaire-2035-sd.md` (le cadre II, laissé vide,
2035SD-E2).

## 0. En dix lignes

- Un bien sort du registre par une **cession**, une **mise au rebut** ou une **reprise dans le patrimoine privé** (retrait). Le
  résultat est le prix (ou la valeur vénale) moins la **valeur nette comptable** — prix de revient moins amortissements
  **pratiqués**, sans limitation —, sa part professionnelle seule pour un bien mixte.
- **Court ou long terme** : un bien détenu depuis moins de deux ans, tout à court terme ; sinon la plus-value à court terme à
  hauteur des amortissements **déduits**, le reste à long terme ; une moins-value d'un bien amortissable, toujours à court terme.
- Les termes se compensent par année : la plus-value nette à court terme en **CB** (ligne 35 de la 2035-B), la moins-value nette
  en **CK** (ligne 42) ; la plus-value nette à long terme en page 1 de la 2035-SD (12,8 %). Le détail, bien par bien, au **cadre
  II** de la 2035-SD (colonnes 1 à 6).
- L'exonération de l'**article 151 septies** (cinq ans d'activité, recettes ≤ 90 000 €, partielle jusqu'à 126 000 €) se
  **calcule et se propose**, jamais ne s'applique : c'est un choix du déclarant (CL dont CQ, page 1).
- Le module, en centimes entiers, retrouve au centime les exemples chiffrés du BOFiP (§ 3). La base : une **table** à part, une
  sortie par bien, figée par la validation de l'exercice de sa date (§ 5). Dix questions au cabinet (§ 7), une recommandation chacune.

## 1. La règle et ses sources

| Point | Source publique |
| --- | --- |
| Les plus-values d'un BNC suivent les art. 39 duodecies à 39 quindecies | CGI art. 93 quater, I ; BOI-BNC-BASE-30-30-10 (04/07/2018), § 1 |
| Le transfert dans le patrimoine privé est une réalisation | BOI-BNC-BASE-30-10, § 90 |
| Valeur nette = prix de revient − amortissements comptabilisés ; la valeur vénale tient lieu de prix d'un retrait ; la part professionnelle seule d'un bien mixte | notice 2035-NOT-SD 2026, C, « Tableau de détermination des plus-values et moins-values » |
| Véhicule plafonné : les amortissements linéaires qui auraient pu être pratiqués sur le prix entier ; à court terme à hauteur des seuls déduits | BOI-BNC-BASE-30-20 (02/11/2016), § 80 à 110 (exemple chiffré § 90, bien mixte § 100, moins-value § 110) |
| Court terme à hauteur des amortissements DÉDUITS (tous ceux qui ont affecté le bénéfice) ; moins-value d'un amortissable toujours à court terme ; tableau de synthèse | BOI-BNC-BASE-30-30-10, § 20 à 70 |
| Compensation, étalement sur trois ans, imputation | même BOI, § 80 à 130 ; long terme à 12,8 %, moins-value à long terme sur dix ans, § 140 à 160 |
| Barème kilométrique : il tient compte de l'amortissement normal ; le registre donne les annuités nécessaires au calcul de la plus-value | BOI-BNC-BASE-40-60-40-20 (21/08/2019), § 530 et § 180 |
| 151 septies pour un BNC : totale ≤ 90 000 €, partielle < 126 000 € au taux (126 000 − R) / 36 000 ; cinq ans à la clôture ; moyenne des recettes HT encaissées des deux années civiles précédentes ; sur le net de chaque terme | CGI art. 151 septies (version au 16/02/2025, LEGIARTI000048833550) ; BOI-BIC-PVMV-40-10-10-20 (31/03/2021), § 150 et § 500 ; BOI-BIC-PVMV-40-10-10-30 (23/07/2025), § 1, § 70 et l'exemple § 130 |
| Les cases | 2035-B 2026 : CB (l. 35), CK (l. 42), CL (l. 43) dont CQ ; 2035-SD 2026 : cadre II (p. 4), page 1 cadre 2 (six cases du long terme et des exonérations) ; la ligne 6 de la 2035-A exclut le prix de cession (notice, même édition) |

## 2. Ce qui est sûr

- Le calcul du résultat, le partage court / long terme, la compensation annuelle, les cases CB et CK : le module retrouve au centime
  les § 90, 100 et 110 de BOI-BNC-BASE-30-20 et le § 130 de BOI-BIC-PVMV-40-10-10-30 (§ 3).
- Les amortissements **pratiqués** se calculent par le moteur du registre (`amortissementCumuleCentimes`, 30/360, le cumul
  arrondi), jusqu'à la **veille** de la sortie, et depuis le cumul repris (EXP58-Q5) pour un bien de la reprise.
- Le registre ne tient que des biens **amortissables** : aucune moins-value à long terme ne peut y naître.
- La plus-value n'est pas une recette (ligne 6 exclue) : le crédit du prix au relevé ne se classe pas en recette.

## 3. Les cas chiffrés du test (`sortieDImmobilisation.test.ts`)

- § 90 : véhicule de 30 000 €, mis en service en décembre N, cédé 18 000 € le 1/6/N+3, cinq ans, base plafonnée à 9 900 € :
  pratiqués 14 833,33 €, valeur nette 15 166,67 €, plus-value 2 833,33 €, déduits 4 895 € → tout à court terme (moins de la
  limite). Le test pose la mise en service au 11/12 pour retrouver les vingt jours que le BOFiP compte.
- § 100 : le même aux 2/3 professionnels : 1 888,89 € (le BOFiP imprime 1 888,88, tronqué ; le calcul exact arrondit au plus proche).
- § 130 : 40 000 € de plus-value, recettes de 120 000 € : taux 1/6, exonération 6 666,67 € (le BOFiP imprime 6 668, taux arrondi
  à 16,67 %) ; le module garde la fraction exacte.
- Et : le partage court / long terme d'un bien détenu cinq ans ; moins de deux ans ; le rebut ; le bien entièrement amorti ; le
  barème ; le cumul repris (déduits dits, ou refus) ; les refus ; la compensation et le tri du cadre II ; l'exonération totale,
  partielle, et ses silences (début d'activité ou recettes non dits).

## 4. Les hypothèses (à confirmer, § 7)

- **H1** — le jour de la sortie n'est pas amorti : la dotation court jusqu'à la veille (le BOFiP compte cinq mois pour une cession
  au 1er juin).
- **H2** — les colonnes 1 à 4 du cadre II portent le bien entier ; la quote-part ne s'applique qu'au résultat (colonnes 5 et 6).
- **H3** — une année sous le barème kilométrique, l'amortissement **normal** est réputé déduit en entier (× la quote-part) : le
  barème l'a couvert (§ 530).
- **H4** — un cumul repris sans limitation ni usage privé ni barème compte comme déduit ; sinon le cabinet dit la part déduite,
  et sans elle le module refuse.
- **H5** — les deux ans se comptent de date à date ; un 29 février plus deux ans donne le 1er mars.
- **H6** — les cinq ans de 151 septies se comptent au 31 décembre de l'année de la sortie, depuis le **début d'activité** de
  l'onglet Cotisations (`parametres_des_cotisations`).
- **H7** — les recettes de 151 septies sont la case **AD** (ligne 4) des deux 2035 précédentes, telles que validées.

## 5. La base (préparée, pas appliquée)

- **Une table, pas des colonnes** : `garder_bien_valide` fige la ligne entière d'un bien qui porte une écriture validée ; un bien
  acquis il y a trois ans ne recevrait jamais sa date de cession. `sorties_d_immobilisations` : une par bien (unicité totale), la
  nature, la date, le prix, la quote-part (fraction), la base admise d'un véhicule, les années sous le barème, la part déduite d'un
  cumul repris ; aucun défaut, la plus-value ne s'y range pas (elle se calcule).
- Policy `for all to authenticated` sur `admin_du_dossier` (aucune branche client) ; la garde `security definer`, que nul rôle de
  session n'exécute : sous le verrou partagé de la validation, une sortie au plus tard à la frontière ne se pose, ne change ni ne se
  retire (la cascade du bien comprise ; celle du dossier passe) ; le bien est du dossier ; ni dossier ni bien ne changent ; la sortie
  suit l'acquisition et le cumul repris ; les bornes de la part déduite et des années de barème ; `modifiee_le` tenue par la base.
- La porte `_acces_avant_les_gardes` en clair, la restrictive `deux_facteurs` sous condition. Retour : un `drop table` et un
  `drop function`, refusés tant qu'une sortie existe — **destructif, à coller sur l'accord du cabinet**.
- Éprouvée sur une copie de réplique à 293 : l'essai (25 étapes) juste, quinze mutations de la migration toutes tuées ; le banc des
  préparées juste seule et en chaîne (rls.sql, validationExercice — son contrôle 141 attend la garde —, les balayages, le retour
  rend la signature) ; le banc du leurre SÛR sur une base munie de la migration.

## 6. Ce que les lots suivants auront à faire

**L'écran (SORTIE2)**, sous `SORTIE_D_IMMOBILISATION_PREVUE`, levé le jour du collage :
- dans `ImmobilisationsTab`, « Sortir du registre » sur un bien : nature, date, prix, quote-part, base admise, années sous le barème,
  part déduite d'un cumul repris (demandée seulement quand le module la refuse sans elle) ; les refus du module (`refusDeLaSortie`)
  et de la garde (`REFUS_DE_LA_GARDE_DES_SORTIES`) dits avant le clic ; la confirmation nomme le bien et le résultat ;
- la ligne du bien sorti : sa date, son résultat, « Corriger » et « Retirer la sortie » tant que l'exercice n'est pas validé ;
- l'exonération proposée (le taux, le montant, pourquoi), un choix du cabinet, gardé — une colonne de plus ou la table des
  saisies de la 2035 (Q8) ;
- le plan de sauvegarde (`auPlanAujourdHui` derrière le drapeau ; la table restaurée AVANT `exercices_valides`, sinon sa garde
  refuse), un `sauvegardeSortiesDImmobilisations.test.ts`, son bloc dans `rls.sql`, la sauvegarde d'un dossier et la restauration.

**Le branchement (SORTIE3)** :
- la dotation de l'année de sortie arrêtée à la veille (CH, `dotationsDuRegistre`, l'écriture de dotation, l'assistant) ; aucune
  dotation les années suivantes ;
- la 2035-B : la plus-value nette à court terme en CB, la moins-value nette en CK, l'exonération choisie en CL dont CQ ;
- la 2035-SD : le cadre II (une ligne par sortie, le total, le report en CB ou CK) et la page 1 (long terme à 12,8 %, l'exonération
  151 septies), les plus et moins-values exclues du prélèvement à la source ;
- le prix de cession hors des recettes : le crédit du relevé classé au compte de cession, jamais en ligne 1 ;
- les écritures de la sortie au FEC (le bien et ses amortissements soldés, 675 / 775 ou leurs équivalents du plan), un rôle de plus
  au plan si le cabinet le veut (Q9) ;
- le tableau I de la 2035-SD et le registre imprimé (le bien sorti, sa date) ;
- l'empreinte de la validation (la forme 2 scelle la sortie) et un préalable : une sortie dont le module refuse le calcul retient
  la validation ;
- une garde sur `immobilisations` : une acquisition déplacée après la sortie, ou un cumul repris posé après elle, se refuse.

## 7. Les questions au cabinet

Chacune a sa recommandation ; le module suit la recommandation en attendant.

- **SORTIE-Q1 — Le jour de la sortie est-il amorti ?** Le BOFiP (§ 90) compte cinq mois pour une cession au 1er juin. (A) non,
  la veille seulement (recommandée, le module) ; (B) oui, le jour compris.
- **SORTIE-Q2 — Le cadre II d'un bien mixte** : colonnes 1 à 4 du bien entier, la quote-part sur le résultat seul (A, recommandée,
  ce que fait le § 100) ; ou toutes les colonnes à la part professionnelle (B).
- **SORTIE-Q3 — « Déduits » ou « pratiqués » ?** La loi et le BOFiP disent « déduits » pour le partage court / long terme ; la
  notice dit « à hauteur des amortissements pratiqués ». (A) déduits (recommandée, le module) ; (B) pratiqués.
- **SORTIE-Q4 — Le barème** : les années sous le barème, l'amortissement normal réputé déduit (A, recommandée, § 530) ; ou rien
  de déduit ces années (B).
- **SORTIE-Q5 — Le cumul repris** : réputé déduit sauf si le cabinet dit une part (A, recommandée) ; ou toujours dit (B).
- **SORTIE-Q6 — Les recettes de 151 septies** : la case AD des deux 2035 précédentes validées (A, recommandée) ; ou saisies par le
  cabinet (B), pour un dossier repris sans ses 2035.
- **SORTIE-Q7 — Les cinq ans** : au 31 décembre de l'année de sortie, depuis le début d'activité de Cotisations (A, recommandée,
  § 150) ; ou saisis (B).
- **SORTIE-Q8 — Où garder le choix de l'exonération ?** Une colonne de la sortie (A) ; ou `saisies_2035` (B, recommandée : c'est
  une case de la déclaration, CQ, figée avec elle).
- **SORTIE-Q9 — Les écritures de la sortie** : au FEC dès la sortie, sous des rôles neufs (A, recommandée) ; ou hors du FEC, la
  2035 seule (B).
- **SORTIE-Q10 — L'étalement sur trois ans d'une plus-value nette à court terme** (option, § 80 à 130) : plus tard, dit à l'écran
  comme non traité (A, recommandée) ; ou dès SORTIE3 (B).

## 8. Les écritures de la sortie (SORTIE-Q9 (A)) : la migration n° 30, préparée

**Écrite le 04/12/2026 (SORTIE3), préparée, pas appliquée** : la migration n° 30 (`supabase/preparees/20261205000000_ecritures_des_sorties.sql`,
son retour, l'essai `supabase/essais/ecrituresDesSorties.sql`) et `src/lib/ecrituresDeLaSortie.ts` (pur, en centimes entiers, derrière
`ECRITURES_DES_SORTIES_PREVUES` baissé ; rien à l'écran). Ce qui change par rapport au plan qui suit :
- **les comptes** : le règlement ANC n° 2022-06 (exercices ouverts depuis le 1er janvier 2025) porte ces cessions au 657 (valeur comptable),
  au 757 (produit) et au 462 (créance) — commentaire de la classe 2 du PCG, recueil de l'ANC au 1er janvier 2025, p. 530 ; les 675 et 775
  « à vérifier » ne servent plus. Trois rôles neufs du catalogue : `valeur_des_immobilisations_cedees` (657000), `produits_des_cessions`
  (757000), `creances_sur_cessions` (462000), aux rangs 700, 710 et 720 du catalogue (360 à 380, d'abord choisis, sont à INV2 : le banc
  en chaîne a trouvé le heurt), réglables au plan comme les autres (SORTIE3-Q2) ;
- **la dotation de l'année de sortie** entre DANS l'écriture de la sortie, datée du jour de la sortie : du 1er janvier (ou de la mise en
  service) à la veille, le compte des dotations au débit, le 28… du bien au crédit ; la dotation du 31 décembre de cette année et des
  suivantes ne s'écrit plus (`ecrire_dotation_amortissement` remplacée, son corps vérifié à l'empreinte : refusée avec des lignes, une liste
  vide retire ; `dotationAEcrireAvecSortie`) (SORTIE3-Q1) ;
- **le prix** : en engagement, 462 au débit, 757 au crédit ; en trésorerie, rien dans la sortie — il entre par le crédit du relevé classé au
  757 (SORTIE3-Q3) ; un retrait, la valeur vénale au 757 face au compte de l'exploitant, dans les deux modes ; aucune ligne nulle ;
- **la base** : `ecritures_brouillon.sortie_id` (en cascade : retirer la sortie retire son écriture proposée ; validée, la garde du gel
  refuse), « sans autre source », les paires avec l'écriture libre et l'ouverture, et, présentes, l'inventaire, les stocks et l'affectation ;
  une garde `security definer`, après `_acces_avant_les_gardes`, refuse une ligne qui cite la sortie d'un autre dossier ;
  `ecrire_sortie_d_immobilisation` contrôle l'accès d'abord, prend le verrou partagé de la validation, recompose l'écriture en centimes
  entiers et la compare en multiensemble ;
- **l'ordre de collage** : après SORTIE1 (n° 26) et APRÈS INV2, LIA2 et AFF2, dont la garde de tête refuse toute clé étrangère du brouillon
  qu'elle ne nomme pas — ou les amender d'abord (`sortie_id` dans leur liste et leur paire) ;
- **reste au branchement**, le jour du collage, avec le drapeau : la lecture des trois rôles au plan, le journal et la numérotation des lignes
  `sortie_id` au FEC et dans la piste d'audit, la demande de validation, la sauvegarde (la colonne neuve), la garde des immobilisations (un
  bien sorti ne se modifie plus), le bouton « Écrire la sortie », l'assistant.

**Branché le 04/12/2026 (SORTIE3, SORTIE4), le drapeau baissé** : la lecture des rôles, le FEC et la piste d'audit, le bouton ; la colonne
au graphe de sauvegarde (`auGrapheDesEcrituresDesSorties`, en cascade, les sorties restaurées avant le brouillon) ; la demande de validation
(`lib/sortiesDeLaValidation.ts`, le préalable `sorties-a-ecrire` : une sortie de l'exercice à écrire, à réécrire, à retirer ou refusée
retient la validation ; les cinq clés et le FEC validé suivent sans rien de propre). **Restent avant de lever le drapeau** :
- ~~`dotationsDuRegistre` doit lire les sorties~~ **fait (SORTIE5, 04/12/2026)** : dernier paramètre obligatoire, aucune dotation du
  31/12 l'année de la sortie ni après, les sorties passées la n° 30 en base, `SORTIES_ABSENTES` avant ; restent à brancher la Vue
  d'ensemble (`pointsDeLaChecklist`) et la preuve de la Révision (`revisionPreuves`, dont le cumul au 31/12 ignore aussi la sortie),
  exceptions comptées de `dotationsDuRegistreAppelants.test.ts`, et la copie de l'assistant ;
- ~~le filet en base~~ **préparé le 05/12/2026 (SORTIE8, la n° 33, `sorties_a_la_validation`, après les n° 26 et 30)** : un déclencheur
  de contrainte DIFFÉRÉ sur `exercices_valides` (le patron des 261 et 264, plutôt qu'un appel dans `valider_exercice`, qu'aucun des cinq
  chantiers qui le remplacent n'a alors à reprendre), muet sous le rôle de l'API (la restauration) ; pour chaque sortie hors des
  exercices validés, datée de l'exercice ou d'avant (ou reportée après lui, son écriture y étant encore datée), il recompose l'écriture
  au texte même d'`ecrire_sortie_d_immobilisation` et la compare en multiensemble (compte, sens, centimes) et à la date — le libellé
  reste à l'écran (SORTIE4-Q3) — ; douze refus en 23514 (comme 261 et 264), chacun dit par `sorties-a-ecrire`, qui juge les mêmes
  sorties (`refusDeLaValidation.test.ts` les range d'avance) ; l'essai `sortiesALaValidation.sql` ;
- ~~la garde des immobilisations~~ **préparée le 05/12/2026 (SORTIE9, la n° 34, `biens_sortis_figes`, après la n° 26)**, en deux
  déclencheurs : (a) un bien sorti dans un exercice validé ne change ni ne se retire plus, pour tout auteur (`garder_bien_valide` ne
  le figeait pas quand sa seule écriture validée est sa sortie) ; (b) tant qu'une sortie existe, la valeur, les dates, la durée, la
  nature et le cumul repris du bien ne changent pas, ni le bien ne se retire — retirer d'abord la sortie (SORTIE5-Q3 (A), retirable
  seule) ; la cascade du dossier et l'insertion passent ; l'écran le disait déjà (`refusDuBienSorti`) ; l'essai `biensSortisFiges.sql`,
  ses deux gardes au contrôle 141 ;
- l'assistant ; SORTIE4-Q1 à Q3.

**SORTIE2-Q1 (B)** (07/12/2026, qui remplace SORTIE-Q8 (B)) : l'exonération retenue se garde avec la sortie, deux colonnes de la n° 26 (`exoneration_numerateur`, `exoneration_denominateur`, les deux ou aucune, au plus le tout) ; la même pour toutes les sorties d'un exercice (sinon chacune se refuse dans la 2035, et l'écran le dit avant le clic) ; la 2035 en déduit la part à court terme en CL dont CQ (CQ entre au tableau des cases avec la sortie, sans l'écran des saisies) et la rend au revenu brut social par DE, à partir des revenus 2025 ; la part à long terme se calcule, la page 1 de la 2035-SD ne s'imprime pas encore.

**L'ordre de mise en production** (05/12/2026) : la n° 26, par l'outil ; la n° 30, collée (ses deux fonctions retirent des lignes,
`delete`), avant ou après INV2, LIA2 et AFF2 — amendées le 07/12/2026 : leur garde de tête n'exige plus l'absence de `sortie_id`, et chacune pose la paire envers elle quand la n° 30 la précède, au nom et au texte que la n° 30 pose sinon ; la n° 30 reçoit la garde des sources de ses sœurs (une clé étrangère du brouillon qu'elle ne nomme pas la refuse), et les quatre retours nomment chaque paire, que `stocks.test.ts` relève (le banc : les deux ordres de la chaîne justes, `rls.sql` sans faute, le retour rendant la signature) ; la n° 33 et la n° 34, par l'outil (aucune instruction de retrait) ; les fichiers rangés dans l'export, les deux drapeaux
(`SORTIE_D_IMMOBILISATION_PREVUE`, `ECRITURES_DES_SORTIES_PREVUES`) levés dans un même commit — `refusDeLaValidation.test.ts` bascule
alors seul ; l'assistant redéployé, une fois sa copie des dotations branchée sur les sorties (faite le 07/12/2026, derrière la
jumelle `ECRITURES_DES_SORTIES_PREVUES`, levée dans le commit qui range les quatre fichiers : l'assistant ne se redéploie qu'après
l'application, au commit fusionné).

**Repris le 06/12/2026 (cinq défauts de la relecture)** : le retour de la n° 26 se refuse tant qu'une fonction des n° 30, 33 ou 34
est en base, celui de la n° 30 tant que celle de la n° 33 y est (`sortiesALaValidation.test.ts` balaie chaque retour contre les
préparées qui s'appuient sur la sienne) ; une ligne du brouillon qui cite une sortie ne se pose, ne change ni ne se retire que par
`ecrire_sortie_d_immobilisation` (le réglage `jd.ecriture_sortie`, propre à la sortie écrite), la cascade de la sortie ou du dossier
et le super-administrateur (la restauration) exceptés — `garder_lignes_de_la_sortie`, l'essai `lignesDesSorties.sql` ; la garde
de la n° 26 et l'écran refusent la sortie d'un bien sans nature (mêmes mots) ; le filet ne conseille plus de réécrire une sortie
reportée ni de corriger un bien sorti sans retirer d'abord la sortie ; `etatDeLaSortieEcrite.ts` compare en centimes exacts.


Fait au 04/12/2026, derrière `SORTIE_D_IMMOBILISATION_PREVUE` baissé (SORTIE2 et SORTIE3, sans toucher à `supabase/`) : la lecture
(`lib/sortiesDImmobilisationsLecture.ts`), le plan de sauvegarde (la table après `immobilisations`, avant `exercices_valides`),
l'écran (`pages/dossier/SortieDUnBien.tsx`, règles et mots dans `lib/sortieDImmobilisationVue.ts`), la 2035 (dernier paramètre
`sorties`, obligatoire : CH arrêtée à la veille, CB ou CK ; `sortiesDImmobilisationsAppelants.test.ts`). Les écritures demandent une
migration de plus, conçue ici :

- **Deux rôles neufs** au catalogue (`roles_comptables`), au plan de chaque dossier par défaut : la valeur comptable des éléments
  d'actif cédés (675 dans le plan général) et le produit des cessions (775) ; en engagement, la créance sur cession (462). Leur
  numérotation est à vérifier dans le règlement ANC n° 2022-06 (exercices ouverts depuis le 1er janvier 2025) avant d'écrire la
  migration : rien n'en a été lu ici.
- **L'écriture de la sortie**, datée du jour de sortie, journal des opérations diverses : au débit le cumul des amortissements
  pratiqués jusqu'à la veille (le 28… du bien, `compteAmortissement`) et la valeur nette au 675 ; au crédit la valeur d'origine au
  compte du bien. Le prix : en trésorerie, le crédit du relevé se classe au 775 (jamais en ligne 1 de la 2035) ; un retrait, la
  valeur vénale au 775 face au compte de l'exploitant ; en engagement, 462 / 775 puis le règlement solde le 462. Un bien mixte :
  l'écriture porte le bien entier, la quote-part ne joue que dans la 2035 (SORTIE-Q2 (A)).
- **`ecrire_dotation_amortissement` remplacée** : elle refait aujourd'hui la dotation de l'année ENTIÈRE et refuse toute autre ;
  la nouvelle lit la sortie du bien dans la même transaction et arrête la dernière à la veille, aucune après. Elle part du corps
  en production le jour du collage, son empreinte vérifiée (`remplacementsDesPreparees.test.ts`).
- **Une colonne de source neuve du brouillon**, `sortie_id` (cascade depuis la sortie), écrite par une fonction `security definer`
  qui recompose l'écriture en entiers et la compare en multiensemble (le modèle de `ecrire_vente_facturee`) ; la contrainte « sans
  autre source » d'hier intacte, une contrainte par paire avec chaque colonne déjà là ; la relation au plan de sauvegarde.
- **Une garde sur `immobilisations`** : l'acquisition déplacée après la sortie, la valeur ou la durée changées, le cumul repris
  posé après elle, refusés ; et l'empreinte de la validation (forme 2) scelle la sortie.
- **La concordance** : par sortie, le résultat (prix − valeur nette, le bien entier) contre 775 − 675 ; le partage court / long
  terme et la quote-part restent à la 2035 seule.

**Ce qui reste faux sans elle, le drapeau levé** (l'écran le dit, `PHRASE_DES_ECRITURES`) : le bien et ses amortissements restent
à l'actif de la balance, du bilan et du FEC ; la dotation de l'année s'écrit entière au brouillon, la 2035 l'arrête à la veille, et
la concordance montre l'écart sur la ligne des dotations ; le prix encaissé se classe à la main hors des recettes, sinon il compte
deux fois (en AA et en CB). Ne lever le drapeau qu'avec cette migration, ou en acceptant ces écarts par une décision du cabinet.

Restent aussi, sans migration : le préalable `sorties-a-reprendre` (une sortie que le module refuse tait CB et CK ; elle devra
retenir la validation) ; le cadre II imprimé sur la 2035-SD (`lib/gabarit2035SD.ts` : les lignes sont calculées,
`plusEtMoinsValues.cadreII`, pas placées) ; la revue analytique, la situation intermédiaire, l'estimation, `dotationsDuRegistre`
et l'assistant, qui ne lisent pas les sorties (la revue est l'exception comptée qui retient la levée) ; le bloc de `rls.sql` et de
`restauration.sql`, à rejouer sur une réplique.

## 9. Le prix de cession encaissé au relevé : un classement à lui (CONC-SORTIE-Q1 (A), 13/12/2026)

**La décision du cabinet (12/12/2026)** : « (A) Un classement à lui : « prix de cession encaissé », ni recette ni exclusion, accepté
jusqu'au total des prix des cessions de l'exercice ». En trésorerie, l'écriture de la sortie ne porte pas le prix (SORTIE3-Q3) : il
entre par le crédit du relevé classé au 757 sous une catégorie sans poste. La 2035 le laisse hors de AA (2035-A, ligne 6 : le prix de
cession est exclu des recettes), la plus ou moins-value le porte en CB ou CK ; mais ce chemin retenait la validation deux fois,
`exclusions-2035` (`mouvementsSansPoste`) et la concordance (`prix_de_cession_encaisse`).

**Sans migration.** Rien en base ne juge le poste d'une catégorie : `valider_exercice` (dernier corps, `codes_des_clients`) ne lit ni la
2035 ni les postes, et aucune fonction ne lit le 757 hors des deux migrations de la sortie (`ecritures_des_sorties`,
`sorties_a_la_validation`). La retenue d'aujourd'hui est tout entière dans les moteurs, qui lisent déjà les sorties en dernier
paramètre obligatoire : le classement s'y calcule (`lib/prixDeCessionEncaisse.ts`, pur, en centimes entiers).

**La règle.** Une part du prix est une part du relevé de l'exercice SANS poste, de nature recette, au compte du rôle
`produits_des_cessions` du plan (757000 par défaut), jamais celle d'une échéance d'emprunt ; son montant est ce que l'écriture du
mouvement porte au 757 (`montantPoste`, hors taxe sur un dossier assujetti). La limite est la somme des prix des cessions ET des mises
au rebut datées de l'exercice (un rebut peut se vendre), jamais d'un retrait dans le patrimoine privé : sa valeur vénale est dans
l'écriture de la sortie, face à l'exploitant, et un crédit au 757 la doublerait. Le classement d'un exercice existe quand cette limite
est positive et qu'une part au moins s'y rapporte ; sinon rien ne change, au caractère près. **Tout ou rien, sur le net** : les parts
sont acceptées ensemble si leur somme signée (un rejet la diminue) tient entre zéro et la limite ; sinon aucune, et elles gardent la
retenue d'aujourd'hui sous une phrase qui dit de combien. Le cabinet l'a confirmé le 14/12/2026 (CONC-SORTIE-Q4 (A)) : quand le
net dépasse la limite, tout le classement de l'exercice reste retenu jusqu'à la correction du registre ou du classement, l'écran
chiffrant l'excédent.

**Le prix encaissé dans un autre exercice que la sortie (CONC-SORTIE-Q2 (A), 14/12/2026).** Le prix d'une cession de décembre
encaissé en janvier, ou un acompte reçu avant la cession : la plus-value se détermine à la cession (CGI, art. 93 quater, I), donc
l'encaissement n'est une recette dans aucun des deux exercices. Il est accepté dans l'exercice de l'ENCAISSEMENT, jusqu'au reste non
encaissé des prix de l'exercice de la sortie. La limite d'un exercice devient ses propres prix, plus le reste des prix des autres
exercices, leurs encaissements nets positifs retirés (`resteDesAutresExercicesCentimes`, `limiteCentimes`) : les prix d'un exercice
servent d'abord à ses propres encaissements — un exercice accepté hier l'est encore, sa limite ne baisse jamais sous ses propres
prix —, et un exercice au net négatif ne libère rien. Tout ou rien de même : un acompte de 4 000 € et un solde de 8 000 € pour un prix
de 10 000 € laissent 2 000 € de trop qui n'appartiennent à aucun des deux, et les deux exercices restent retenus. Sans prix d'aucun
autre exercice, la limite est celle d'hier et chaque phrase aussi, au caractère près.

**Où elle vit.** La 2035 porte le classement (`prixDeCessionEncaisses`, absent sans lui) et retire les parts acceptées de
`mouvementsSansPoste` ; ses cases ne bougent pas. La concordance dit à part chaque mouvement dont l'écriture porte exactement le prix
accepté (`prixDitsAPart`, `effetDesPrixDitsAPart`, la carte le redit sous les sorties) ; une écriture qui dit autre chose reste un écart
de son motif ; au-delà, `prix_de_cession_au_dela`, qui chiffre l'excédent ; sans aucun prix de l'exercice, `prix_de_cession_encaisse`,
qui le dit. Les préalables : `prix-de-cession-encaisses`, un avertissement chiffré ; au-delà, le détail de `exclusions-2035`. La Vue
d'ensemble (en trésorerie, sur des sorties et des ventilations lues en entier) : la même attention, une erreur au-delà, et
« catégorie sans poste 2035 » ne réclame plus de poste pour un mouvement couvert — « Compléter le poste » le compterait deux fois.
Clôture nomme l'excédent dans « Mouvements affectés absents du récapitulatif ». L'assistant n'a pas de copie de ces moteurs : rien à
redéployer.

**Écartées.** Une migration (un poste « prix de cession », une nature de catégorie) : la base ne juge rien de cela, et un poste
ajouterait une ligne qu'aucune case ne porte. L'acceptation des premiers crédits jusqu'au total : un excédent ne se rattache à aucun
mouvement en propre, et un prix encaissé deux fois puis rejeté (+1 200, +1 200, −1 200) en retiendrait un à tort — la validation n'est
retenue que d'un bloc, une correction lève tout (CONC-SORTIE-Q4 (A), confirmé le 14/12/2026).

**Toutes les sources additionnées (CONC-SORTIE-Q3 (A), réponse du cabinet du 14/12/2026).** Même classement, même limite : une
recette de caisse au compte des prix sans poste (au hors taxe que la 2035 lui donnerait, `htCentimes`) et la part d'une pièce de vente
dont la catégorie est à ce compte sans poste, comptée à la date de son paiement (`piecesDuPrixDeCession`, par `centimesParDateSelon`,
le calcul même de la 2035 ; la part sans date n'en est pas), s'additionnent au relevé, dans l'exercice et pour les autres exercices.
Acceptées, la 2035 ne les met ni en recette ni dans `sansPoste` ni dans `recettesDeCaisseSansPoste` ; la concordance les dit à part
(`prixDitsAPart`, `type` et `id` : mouvement, caisse ou pièce) ; au-delà, l'écart se corrige dans la Caisse ou la fiche de la pièce. La
Vue d'ensemble les additionne sur une caisse lue en entier et des paiements par la caisse connus, et ne réclame pas de poste pour une
pièce ou une recette couverte ; Clôture nomme l'excédent sous les pièces et les recettes de caisse absentes du récapitulatif. Les
phrases disent « encaissement » dès que la caisse ou une pièce porte le prix ; sur le relevé seul, celles d'hier, au caractère près.

**Ce qui reste** : en engagement, la 2035 n'est pas produite et la Vue d'ensemble ne classe rien, mais Clôture calcule le classement sur sa 2035 d'affichage
(un crédit au 757 y double le 757 de l'écriture de la sortie : il n'est plus listé parmi les mouvements absents du récapitulatif) ; un
sous-compte du 757 (757100) n'est pas le compte du rôle et reste retenu.
