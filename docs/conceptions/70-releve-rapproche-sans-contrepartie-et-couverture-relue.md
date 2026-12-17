# 70 — Le mouvement rapproché sans contrepartie, et la couverture du relevé relue à la lecture

Deux réponses du cabinet du 14/12/2026, toutes deux (A) : BANQUE-SANSCONTRE-Q1 (une attention de la Vue d'ensemble) et
REL-BQ1 (un contrôle de couverture refait à chaque lecture). Aucune migration. Le module du § 1 est écrit
(`src/lib/rapprochesSansContrepartie.ts`, son test à côté) ; il n'est branché nulle part.

## 1. BANQUE-SANSCONTRE-Q1 : les mouvements rapprochés sans contrepartie

**Le défaut.** « Tout rapprocher » (`rapprocherTout`, `BanqueTab.tsx`) écrit une pièce en deux temps : la mise à jour du
mouvement (`statut = 'rapprochee'`, `piece_id`), puis sa contrepartie au brouillon (`ligneContrepartieBanque` en
trésorerie, le règlement de lib/engagement.ts en engagement). Une coupure entre les deux laisse le mouvement rapproché
sans elle ; le message renvoie à « Régénérer », puis plus rien. Une échéance de cotisation (`rapprocher_cotisation`) et
une affectation passent par une fonction SQL d'un seul tenant : elles n'ont pas ce trou.

**Ce qui le voit aujourd'hui.** En engagement, ou pour une pièce déjà écrite sans sa banque, `piecesDesynchronisees`
(lib/ecritures.ts) la dit « à régénérer (pièce modifiée depuis) », en erreur, sous un libellé qui ne dit pas la cause. En
trésorerie, une pièce qu'aucun paiement ne réglait n'avait AUCUNE écriture (DEMO2-Q4) : « pas encore générée », elle ne
se dit nulle part ; seule la concordance de la 2035 le montre à la clôture.

**La règle** (module pur, écrit) : un mouvement « rapproché » d'une pièce attend au brouillon une ligne de CETTE pièce
qui cite CE mouvement (`ligne_bancaire_id`) — les deux modèles la posent. Ne se jugent pas : une pièce non validée, absente
du jeu, l'exemplaire d'une facture source, une pièce que l'appelant dit retenue (la génération n'en écrit rien et le dit :
part personnelle, banque inconnue, note de l'exploitant que le relevé ne justifie pas), un mouvement figé par la
validation (frontière comprise). L'appelant se tait sur une lecture partielle du relevé, des pièces ou du brouillon.

**Le branchement, à faire** : un point `rapproches-sans-contrepartie` de `lib/pointsDeLaChecklist.ts`, en attention,
« mouvement[s] rapproché[s] dont l’écriture de banque manque — « Régénérer » (Écritures) la pose », cible `ecritures`,
`exercice` par les dates des mouvements, le détail par le filtre de Banque. La Révision le reprend par la même lecture.
Rien ne s'écrit ; le remède reste « Régénérer ». Tests : le point compté sur un relevé fictif, muet en lecture partielle.

## 2. REL-BQ1 : un mois « couvert » se revérifie à la lecture

**Le défaut.** « Mon année » (lib/analyseDeMaBanque.ts, `intervallesCouverts`) tient pour couvert ce qu'un contrôle dit
`coherent`, jugé une fois, à l'import. Un mouvement retiré ou ajouté ensuite laisse le mois « couvert » alors que ses
totaux ne tombent plus juste.

**La règle proposée.** À la lecture, un contrôle cohérent ne couvre sa période que si la somme, en centimes entiers, des
mouvements de SON compte datés de `periode_debut` à `periode_fin` (bornes comprises) égale encore son
`somme_mouvements`. Sinon il est traité comme non cohérent : ses mois passent « non couverts » (ou « en partie », si un
autre relevé en couvre un morceau), jamais 0. Un mouvement ajouté à la main dans la période, ou retiré, rompt l'égalité :
c'est voulu, les totaux du mois ne sont plus ceux du relevé.

**Deux relevés qui se recouvrent.** Le dédoublonnage de l'import garde un mouvement commun sous le nom du PREMIER
fichier : la somme par période les compte une fois chacun, et deux relevés fidèles qui se recouvrent restent couverts.
Un seul cas dirait « non couvert » à tort : le premier relevé arrêté avant une opération de son dernier jour, que le
second porte (la convention déjà décrite dans lib/suiteDesReleves.ts). Le tolérer demande de lire le nom du fichier des
mouvements (`source_fichier`), que le client ne lit pas aujourd'hui : question Q1.

**Ce que cela touche.** La lecture de « Ma banque » et de « Mon année » demande en plus `somme_mouvements` (la ligne
du contrôle, déjà ouverte au client « Banque » par `controles_releves_bancaires_lecture_banque` : aucune policy élargie).
Le module reçoit les mouvements par compte, qu'il a déjà. Aucune migration. `moisRecusDuReleve` (l'alerte du chiffre
d'affaires, COTISR-Q2) suit la même règle de « Mon année » : la même fonction, sans changement d'appelant hors de la
lecture. `couverture_du_releve` (SQL, « Ma simulation ») ne la suit pas sans migration : question Q2.

**Risques.** Des mois aujourd'hui « couverts » deviendront « non couverts » : c'est l'effet voulu (fiche, coût de (A)).
Un relevé importé avant que `somme_mouvements` soit fiable (aucun cas connu : la colonne est NOT NULL depuis l'origine,
20260918070228) se jugerait comme les autres. Retour arrière : retirer l'appel, sans donnée touchée.

## 3. Questions au cabinet

Rendues en JSON par l'agent avec son rapport (BANQUE-SANSCONTRE2-Q1, REL-BQ1-Q1, REL-BQ1-Q2).

## 4. Les réponses du 17/12/2026 et la préparée n° 55

REL-BQ1-Q1 à Q5 tranchées (A). Une correction du § 2 : `couverture_du_releve` ne sert pas « Ma simulation » mais le
« reste à envoyer » du praticien (l'accueil et « Mes pièces », `ClientHome.tsx`, `ClientUpload.tsx`), qu'elle sert à tout
accès qui porte « Dossier ».

- **La préparée n° 55** (`convention_du_solde_et_couverture_relue`, par l'outil, son retour collé) : la colonne
  `controles_releves_bancaires.convention_du_solde` (« matin », « veille_au_soir » ou nulle) et `couverture_du_releve`
  remplacée — les mois d'hier, moins ceux d'un jour qu'un relevé qui ne tient plus couvrait seul sur son compte, la
  convention gardée sinon celle du chaînage, la règle du module. Elle ne rend jamais un mois de plus qu'hier ; relus en
  lecture seule le 17/12/2026, les relevés cohérents de la production tiennent tous, et elle n'y retirerait rien.
- **L'import** (Q3) : un fichier cohérent dont les opérations du premier jour font une somme non nulle prouve « le matin » ;
  sinon la question, sans réponse d'emblée, retient l'import ; « Je ne sais pas » garde nulle (`conventionALImport`).
- **Le relevé qui ne tient plus** (Q4) : une carte de l'onglet Banque et l'attention `releves-qui-ne-tiennent-plus`, jamais
  un préalable de la validation (`lib/relevesQuiNeTiennentPlus.ts`) ; l'import de réparation reste à concevoir.
- **Le drapeau** (Q5) : `COUVERTURE_RELUE_PREVUE` se lève dans le commit qui range la migration dans l'export.
- **Ouvertes** : REL-BQ1-Q6, la question posée même quand le chaînage du relevé précédent dit déjà la convention (43 des 44
  relevés cohérents de la production n'ont aucune opération à leur premier jour) ; REL-BQ1-Q7, un geste pour dire la
  convention des contrôles d'avant (nulle, déduite du chaînage à la lecture).
