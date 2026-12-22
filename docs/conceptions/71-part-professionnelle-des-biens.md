# 71 — La part professionnelle d'un bien du registre à usage mixte, année par année

Décision du cabinet du 19/12/2026, MIXTE-Q1 (A) : « une part professionnelle par bien et par année, réintégrée en CC (migration
préparée) ». Lot du 20/12/2026 : cette conception, le module pur (`src/lib/partProfessionnelleDesBiens.ts`, son test), la préparée 65
`parts_professionnelles_des_biens` (§ 5), pas appliquée, et le branchement dans la 2035 et dans la sortie d'un bien, derrière
`PART_PROFESSIONNELLE_DES_BIENS_PREVUE` BAISSÉ. Le numéro 70 étant pris (le relevé rapproché sans contrepartie), celle-ci prend le 71.

## 0. En dix lignes

- Le défaut (`src/lib/bienMixteDuRegistre.test.ts`) : le registre ne tient aucune part professionnelle. Un ordinateur de 3 000 €
  amorti sur trois ans, aux deux tiers professionnel, porte 1 000 € en CH et rien en CC : 333,33 € déduits de trop chaque année.
  Seul `vehicules_au_reel` (305) réintègre une part personnelle, et pour les seuls véhicules.
- La règle : CH garde la dotation ENTIÈRE (elle redit les écritures et la colonne 7 du tableau I) ; la part personnelle de la dotation
  de l'année va en CC ; la sortie du bien compte ses amortissements déduits année par année, à la part de chaque année.
- Une ligne par bien et par année, une fraction exacte (n/d), au cabinet seul, figée avec son exercice ; un bien suivi aux frais réels
  comme véhicule ne la porte pas (la base refuse des deux côtés).
- Rien ne s'écrit : la réintégration est extra-comptable, comme celle du véhicule (conception 65, § 5). Le FEC, les écritures, la
  concordance et la balance ne changent pas.

## 1. Les sources lues (le 19 et le 20/12/2026)

- **BOI-BNC-BASE-10-20** (05/04/2017), § 90, § 110 et § 120 : « les biens à usage mixte constituent des éléments non affectés par
  nature » ; le praticien peut « volontairement » les inscrire au registre des immobilisations, inscription qui leur confère le
  caractère d'élément d'actif ; § 340 (le tableau) : inscrits, leurs charges et leurs plus-values suivent les règles des éléments
  affectés par nature.
- **BOI-BNC-BASE-40-10** (§ 240, règle BNC-045 du référentiel) : une dépense à caractère mixte se ventile, seule la part
  d'utilisation professionnelle est une charge.
- **Notice 2035-NOT-SD 2026**, renvoi (17) de la ligne 36, case CC « Divers à réintégrer » (règle NOT-111 du référentiel) : la
  quote-part personnelle des dépenses dont la déduction est demandée, « détaillée dans une note annexe » ; la dotation entre en CH
  (ligne 28), sa part personnelle se réintègre donc en CC, comme l'usage privé d'un véhicule (conception 65, § 1 et § 5).
- **BOI-BNC-BASE-30-20** (02/11/2016), § 10 : « En cas de cession d'un élément à usage mixte, il y a lieu de prendre en considération
  la plus-value correspondant à l'usage professionnel qui a été fait de l'élément en cause » ; § 100 (l'exemple aux deux tiers,
  2 833,33 € × 2/3 = 1 888,88 €) et § 110 (la moins-value, de même). Aucun paragraphe ne traite d'un usage qui VARIE d'une année à
  l'autre.
- **BOI-BIC-PVMV-10-20-30-20** (09/01/2013) : en BIC, un bien dont l'usage a varié voit sa plus-value répartie au prorata des
  durées d'utilisation. C'est une analogie, pas la doctrine des BNC : elle n'est citée qu'à l'option (C) de MIXTE2-Q3.
- **La conception 63** (§ 1) : la plus-value à court terme d'un bien détenu depuis deux ans au moins vaut, au plus, les amortissements
  DÉDUITS pour l'assiette de l'impôt.

## 2. Les règles retenues

- **R1 — La part** : une fraction exacte par bien et par année, `0 < n ≤ d ≤ 1 000 000`, la borne de `vehicules_au_reel` et de la
  sortie (`refusDeLaFraction`). Elle porte les centièmes (n/100), les millièmes (n/1000) et les deux tiers (2/3) sans arrondi. Une
  année sans ligne est une année toute professionnelle (le comportement d'hier) ; `n = d` se saisit (« toute professionnelle cette
  année », dite plutôt que supposée, MIXTE2-Q5).
- **R2 — Le partage et l'arrondi** : la dotation de l'année telle que la case CH la porte (`dotationDeLExerciceAvecSortie`, la
  différence de deux cumuls arrondis : « le cumul s'arrondit, pas l'annuité » reste vrai de la dotation, qui ne change pas) se
  partage en `déductible = dotation × n / d` au centime le plus proche, la moitié exacte vers le bas, et `part personnelle =
  dotation − déductible`. C'est `partsSelonLaFraction`, la règle du véhicule (conception 65, H3 : la part professionnelle se prend
  sur l'annuité admise) : on ne déduit jamais un demi-centime que la règle ne donne pas. La part se prend sur l'ANNUITÉ, pas sur le
  cumul : la fraction change d'une année à l'autre, un cumul de parts n'aurait pas de sens, et la somme des parts personnelles est
  exactement ce que les 2035 ont réintégré.
- **R3 — Extra-comptable** : la part personnelle va en CC seulement, rien ne s'écrit. Comme le véhicule (conception 65, § 5), et à
  la différence de la part non déductible d'une pièce (PARTND, conception 64), qui passe au compte de l'exploitant parce qu'un
  PAIEMENT est sorti du compte professionnel pour un usage personnel : une dotation n'est pas un flux, elle n'a pas de contrepartie à
  porter au 108. La dotation reste entière au 681 et au 28… du bien, au FEC, dans les écritures, la balance, le tableau I et la
  concordance (CH redit les écritures). CC se détaille dans la note annexe (NOT-111) : le module rend le détail bien par bien.
- **R4 — L'exclusion du véhicule** : un bien qu'une ligne de `vehicules_au_reel` suit, une année quelconque, ne porte pas de part ici
  (sa part y est déjà, avec le plafond de l'art. 39, 4) ; la base refuse des deux côtés, sous un même verrou par bien ; la 2035 refuse
  aussi une ligne d'un bien que les véhicules lus portent (défensif : les deux lectures arrivent ensemble).
- **R5 — Le gel** : la ligne d'un exercice validé ne s'insère, ne change ni ne se retire plus (la 2035 validée la porte en CC). Une
  année avant l'acquisition se refuse. Une année qui suit l'année de la sortie n'a pas de dotation : sa part se refuse, et une sortie
  datée d'une année qui précède une part aussi — la base refuse des deux côtés, sous le verrou du bien (MIXTE3-Q2 (A), tranchée le
  21/12/2026, écrite dans la 65 le 22/12/2026) ; l'année même de la sortie garde sa part (la dotation y court jusqu'à la veille).
- **R6 — La sortie** : ses amortissements déduits se comptent année par année ; une année qui porte une ligne y prend le déductible
  de R2 (exactement ce que la 2035 de cette année a déduit) ; une année sans ligne garde la règle d'hier, la quote-part de la sortie
  (MIXTE2-Q2 (A)). Le résultat du bien reste multiplié par la quote-part que la sortie garde (MIXTE2-Q3 (A)). Une ligne qui dit un
  usage mixte d'une année couverte par un cumul repris, sans la part déduite de ce cumul dite, refuse la sortie (le refus d'hier d'un
  cumul repris mixte : l'ancien tableau seul la connaît).
- **R7 — La situation intermédiaire et l'estimation** : elles ne reçoivent aujourd'hui aucune réintégration de CC, pas même celle du
  véhicule ; ce lot n'y touche pas (MIXTE2-Q4).
- **R8 — Le client** : aucune branche, aucun texte libre ; la part est une donnée du cabinet.

## 3. L'exemple du défaut, retrouvé

Ordinateur de 3 000 €, acquis le 01/01/2025, trois ans, 2/3 chaque année : CH 1 000 € et CC 333,33 € en 2025, en 2026 et en 2027
(1 000 × 2/3 = 666,666…, déductible 666,67 €, part personnelle 333,33 €). Cédé 3 000 € le 01/01/2027 : 2 000 € pratiqués, valeur
nette 1 000 €, résultat du bien 2 000 €, ×2/3 = 1 333,33 € ; déduits 666,67 + 666,67 = 1 333,34 € (les deux 2035), d'où un court
terme de 1 333,33 €. Le test du module le rejoue, le drapeau levé en simulation ; baissé, tout reste à l'octet.

## 4. Le module (`src/lib/partProfessionnelleDesBiens.ts`)

Pur : ni la base, ni le réseau, ni l'horloge. `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` (baissé) ; les refus de la garde mot pour mot
(`REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES`, confrontés à la préparée) ; `PartsProfessionnellesDesBiens` (`absentes` | `lues`),
`PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES` ; `partageDeLaDotation` (R2) ; `reintegrationsDesBiensMixtesPourLa2035(annee, parts,
immobilisations, sorties, vehiculesAuReel)`, le détail par bien, le total et les refus (le bien hors du registre, le bien aussi
véhicule au réel, deux lignes d'une année) ; `reintegrationDesBiensMixtesDeCC` (zéro dès un refus : un report partiel serait
plausible et faux, la règle des véhicules) ; `partsDesAnneesDuBien` (ce que la sortie lit).

La sortie (`src/lib/sortieDImmobilisation.ts`) : `sortieDUnBien` inchangé ; `sortieDUnBienAvecSesParts(s, partsDesAnnees)` (R6) ;
`plusEtMoinsValuesPourLa2035` reçoit les parts en dernier paramètre OBLIGATOIRE (`PartsDesAnneesDesBiens`, un type structurel que
le module des parts satisfait, sans import en retour).

## 5. La base : la préparée 65 (`20261220100000_part_professionnelle_des_biens.sql`, préparée le 20/12/2026, pas appliquée)

- **La table** `parts_professionnelles_des_biens` : `id`, `dossier_id` (le dossier, en cascade), `immobilisation_id` (NOT NULL, le bien,
  en cascade), `annee` (2000 à 2100), `part_pro_numerateur` et `part_pro_denominateur` (R1), `cree_par`, `cree_le`, `modifiee_le` ;
  unique (bien, année) ; un index (dossier, année). Aucun texte.
- **L'accès** : une policy `for all to authenticated` sur `admin_du_dossier(dossier_id)`, aucune branche client ; la restrictive
  `deux_facteurs` posée sous condition (le cas nommé de `creationsDansLesBlocs.test.ts`) ; la porte `_acces_avant_les_gardes` posée EN
  CLAIR ; les droits de la table neuve sans TRUNCATE, TRIGGER, REFERENCES ni MAINTAIN (le défaut de `postgres` depuis 07/11/2026,
  vérifié par la garde de fin).
- **La garde** `garder_parts_professionnelles_des_biens` (`security definer`, d'aucun rôle exécutable), avant insertion, mise à jour et
  suppression : le verrou partagé de la validation ; l'exercice figé refuse ; ni le dossier ni le bien ne changent ; le bien est au
  registre du dossier (la citation tenue dans son dossier) et l'année n'est pas avant son acquisition ; un bien que `vehicules_au_reel`
  suit se refuse (R4), sous le verrou `parts_des_biens_et_vehicules_au_reel` du bien ; l'auteur et les dates tenus par la garde, sauf à
  l'insertion du super-administrateur (la restauration, MEDS2-Q4 (B)).
- **La garde inverse** `garder_vehicules_au_reel_hors_des_parts_des_biens`, sur `vehicules_au_reel` (avant insertion et mise à jour,
  après sa garde par l'ordre des noms) : un bien qui porte une part ici ne se suit pas aux frais réels comme véhicule ; même verrou.
  La porte de `vehicules_au_reel` (305) est exigée par la garde de tête.
- **La seconde garde inverse** `garder_sorties_d_immobilisations_hors_des_parts_des_biens`, sur `sorties_d_immobilisations` (avant
  insertion et mise à jour, après `sorties_d_immobilisations_garde` par l'ordre des noms ; MIXTE3-Q2 (A), 22/12/2026) : une sortie ne
  se date pas d'une année qui précède une part du bien, la première année en cause nommée ; même verrou. Du côté de la part, la garde
  des parts refuse une année qui suit l'année de la sortie, la date de la sortie dite. La porte de `sorties_d_immobilisations` (301)
  est exigée par la garde de tête.
- **La garde de tête** : la table absente, les tables et colonnes citées présentes, les trois portes, l'empreinte des fonctions appelées
  (`admin_du_dossier`, `cle_validation`, `frontiere_validation`, `exercice_fige`, `retour_declencheur`, `acces_avant_les_gardes`,
  `is_super_admin`, `garder_vehicules_au_reel`, `garder_sorties_d_immobilisations`) et aucun conflit déjà là ; **la garde de fin** relit
  ce qui est posé (policies, gardes, porte en tête, droits).
- **Le retour** (`retour/20261220100100_retour_part_professionnelle_des_biens.sql`) : un `drop` de la table et des trois fonctions,
  refusé tant qu'une ligne existe — destructif, il se colle sur l'accord du cabinet ; le retour de la n° 26 (les sorties) se refuse tant
  que la 65 est en base.
- **L'essai** `supabase/essais/partProfessionnelleDesBiens.sql` (EN ATTENTE sans la table) : le chef écrit, change et retire ; le client
  et un membre non assigné ne lisent ni n'écrivent rien ; les bornes ; un bien d'un autre dossier ; l'année avant l'acquisition ; le
  dossier et le bien qui ne changent pas ; les deux côtés du véhicule ; les deux côtés de la sortie et leur verrou (rangs 41 à 50) ;
  l'exercice figé ; l'auteur tenu ; rien n'est resté. `sortiesDImmobilisations.sql` compte la seconde garde inverse au catalogue de sa
  table quand elle est posée.
- **Qui voit quoi** : le bloc PB de `rls.sql` (EN ATTENTE sans la table) — le chef pose et lit la part, un membre assigné la lit et la
  change, le client du dossier, un membre non assigné et l'anonyme n'en lisent ni n'en écrivent rien, le catalogue et les deux gardes ;
  deux mutations (la policy élargie au client, la policy fermée).
- **La sauvegarde** : la table au plan derrière le drapeau (`sauvegarde.ts`, `restauration.sql`), restaurée après les sorties et avant
  `vehicules_au_reel` ; sa garde au contrôle 141 de `validationExercice.sql`.

## 6. Le branchement, le drapeau baissé

- **La 2035** : une première forme de `calculerDeclaration2035` à dix-neuf paramètres, les parts en DERNIER, OBLIGATOIRES (une absence
  se dit, `PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES`) ; les formes à dix-sept et dix-huit restent la 2035 d'hier. La déclaration porte
  `reintegrationsDesBiensMixtes` quand les parts sont lues ; `valeursDesCases` l'ajoute à CC comme les véhicules. Les sorties de la 2035
  lisent les mêmes parts. `partProfessionnelleDesBiensAppelants.test.ts` part de toute la source : chaque appel de l'application passe
  les dix-neuf, et chaque `plusEtMoinsValuesPourLa2035` ses quatre ; les appelants qui passent l'absence sont des exceptions comptées
  (Clôture deux fois, la revue analytique, la validation des sorties deux fois, l'écran de la sortie deux fois : l'exercice avec la
  saisie et son propre jugement, `sortieDUnBien`, qui ne prend pas les parts), et le drapeau ne se lève pas tant qu'il en reste. Les
  scanners des véhicules, des sorties, de la part des pièces et des écritures libres lisent la forme à dix-neuf (le dix-huitième, le
  dix-septième, le seizième argument, et dix-neuf arguments).
- Un dernier argument qui n'a pas la forme des parts (des véhicules passés deux fois) lève, comme celui des véhicules.
- Baissé, la 2035 est celle d'hier à l'octet : aucune clé de plus, CC inchangée (les tests de la 2035, des sorties et des véhicules ;
  `partProfessionnelleDesBiens.test.ts` confronte les trois formes, clé par clé et case par case).

## 7. Ce que les lots suivants auront à faire (MIXTE3 et après)

- **L'écran** : une section sous le registre (onglet Immobilisations), par bien, les années de l'acquisition à la sortie ; la part en
  pourcentage ou en fraction, l'année d'avant proposée, jamais posée seule ; ce qui part en CC dit avant le clic, CH inchangée ; une
  année figée sans geste ; un bien suivi comme véhicule renvoie à la carte Véhicules ; la lecture par `lireTout`, muette sur une
  lecture partielle.
- **Clôture et la revue** passent les parts lues ; un préalable `parts-des-biens-a-reprendre` retient la validation sur un refus (CC
  tue) ; la carte de CC dit la part des biens mixtes à ne pas ressaisir (comme `VehiculesDeLaCaseCC`) ; la note annexe.
- **La validation des sorties** et **l'écran de la sortie** passent les parts lues (MIXTE4) ; l'écran dit avant le clic la quote-part
  et son calcul (MIXTE3-Q1 (A), 22/12/2026) : les amortissements déduits année par année, chacune à sa part ou à la quote-part de la
  sortie, la quote-part du résultat (celle de la sortie, MIXTE2-Q3 (A), jamais tirée des parts) et les parts lues, un avis quand la
  sortie est à l'usage entier sous des parts mixtes ; il refuse avant le clic une sortie datée d'une année qui précède une part.
- **L'assistant** : rien à recopier aujourd'hui — il écrit les dotations entières, que les parts ne changent pas (R3), et ne calcule
  pas CC (pas même la réintégration des véhicules) ; le jour où il dira la 2035, il lira les parts comme elle.
- **Le drapeau** ne se lève qu'avec le préalable `parts-des-biens-a-reprendre` (une part refusée tait CC entière : sans lui, une 2035
  validée déduirait la part personnelle d'un bien sans rien dire) et la carte de CC.
- **La mise en production** : la préparée par l'outil (aucune suppression), ses fichiers dans l'export, le drapeau levé dans le même
  commit que les branchements, les exceptions du scanner à zéro.
- Hors de ce lot : la sortie d'un véhicule aux frais réels compte encore ses déduits à la seule quote-part de la sortie.

## 8. Les questions au cabinet

Toutes tranchées (A) par le cabinet le 21/12/2026, à la recommandation (MIXTE2-Q4 pour plus tard) ; MIXTE3-Q1 (A), la quote-part et
son calcul dits avant le clic, et MIXTE3-Q2 (A), le refus en base d'une part d'une année qui suit la sortie, le même jour ; et
MIXTE-migration (A) : la 65 s'applique le jour où l'écran est prêt, le drapeau levé dans le même commit.

- **MIXTE2-Q1 — L'exclusion du véhicule, par bien ou par année ?** (A, retenue) par bien : un bien suivi aux frais réels comme
  véhicule une année ne porte de part ici aucune année, une seule source de vérité ; (B) par année : plus souple (un bien qui change
  de nature), mais deux registres de parts pour un même bien.
- **MIXTE2-Q2 — Une année sans ligne d'un bien dont la sortie est mixte** : (A, retenue) la quote-part de la sortie, la règle
  d'hier ; (B) l'année toute professionnelle (la dotation entière déduite, ce que la 2035 a fait) ; (C) la sortie refusée tant que
  chaque année n'a pas sa ligne.
- **MIXTE2-Q3 — La quote-part du résultat d'un bien dont l'usage a varié** : (A, retenue) celle que la sortie garde, saisie par le
  cabinet (BOI-BNC-BASE-30-20, § 10 : « l'usage professionnel qui a été fait de l'élément ») ; (B) la part de l'année de la sortie ;
  (C) une moyenne pondérée par les dotations, par analogie avec le prorata des durées d'utilisation des BIC (BOI-BIC-PVMV-10-20-30-20).
- **MIXTE2-Q4 — La situation intermédiaire et l'estimation** : (A, retenue) un lot commun plus tard, qui y porte les
  réintégrations de CC des véhicules et des biens mixtes ensemble ; (B) les biens mixtes dès MIXTE3, sans les véhicules.
- **MIXTE2-Q5 — Une année toute professionnelle se dit-elle ?** (A, retenue) une ligne `n = d` est admise et l'écran la propose
  pour clore une suite d'années mixtes ; (B) refusée (l'absence de ligne suffit).
