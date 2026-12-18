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
- **Le drapeau** (Q5) : `COUVERTURE_RELUE_PREVUE` se lève dans le commit qui range la migration dans l'export. Appliquée
  par l'outil le 18/12/2026 (326, `20261218152118`), sur l'accord du cabinet (REL-BQ1-migration (A)), après la restauration
  rejouée sur une copie de la réplique (la colonne sauvegardée et restaurée : `restauration.sql` porte désormais son contrôle)
  et Q6 tranchée ; le drapeau levé dans le commit qui la range. Les lecteurs gardent leur état baissé éprouvé par leurs
  accesseurs, premier geste d'un retour.
- **Ouvertes le 17/12/2026, tranchées (A) le même jour** (§ 5) : REL-BQ1-Q6, la question posée même quand le chaînage du
  relevé précédent dit déjà la convention (43 des 44 relevés cohérents de la production n'ont aucune opération à leur premier
  jour) ; REL-BQ1-Q7, un geste pour dire la convention des contrôles d'avant (nulle, déduite du chaînage à la lecture).

## 5. REL-BQ1-Q6 et Q7 (A), le 17/12/2026 : l'enchaînement prouve, et ce qui se garde

**Q6 (A)** — « Ne demander que si ni le fichier ni l'enchaînement des relevés ne le prouvent ; sinon garder ce que dit
l'enchaînement. » `conventionALImport` reçoit, en troisième paramètre obligatoire, les relevés déjà contrôlés du compte de
l'import, lus en entier, et le nom du fichier (`null` : non lus, rien ne s'enchaîne, la question se pose). Dans l'ordre :

1. **le fichier** (inchangé) : une opération datée du premier jour, au total non nul, dans un relevé qui boucle — le matin ;
   il passe avant l'enchaînement, sa preuve étant une conséquence du contrôle (un précédent arrêté avant une opération de son
   dernier jour se lirait « la veille au soir » à tort) ;
2. **l'enchaînement avec le relevé précédent** : le précédent que la lecture lui donnera (parmi les relevés du compte rangés
   avant lui par début, fin, identifiant, celui qui va le plus loin ; `avecLeurPrecedent`, désormais la seule fonction qui le
   tire, pour la lecture comme pour l'import), jugé par la règle du chaînage (`jonction`) — clos la veille du premier jour sur
   le solde d'ouverture : le matin ; clos le jour même sur ce solde : la veille au soir. Le contrôle qui porte le nom du
   fichier est celui que l'import remplace : il ne s'enchaîne pas à lui-même. Un relevé de la même période déjà importé sous
   un autre nom peut changer le précédent selon l'identifiant que la base donnera : le fichier se range avant puis après lui,
   et la preuve tient si ces précédents ne disent qu'une convention ;
3. **sinon la question** : le premier relevé d'un compte, un relevé qui ne s'enchaîne à rien (un trou, un précédent clos sur
   un autre solde, « pas la veille au soir »), des relevés non lus ou un solde non lu. Ce que disent le relevé SUIVANT ou le
   reste du compte (la même banque datant ses relevés de la même façon) reste une présomption, que la lecture applique à une
   convention nulle, jamais une preuve : la fiche de Q6 dit que la question ne reste « que pour le premier relevé d'un compte,
   ou un relevé qui ne s'enchaîne à rien ».

**Ce qui se garde : la convention prouvée par l'enchaînement s'ÉCRIT dans la colonne**, comme celle du fichier
(`conventionAGarder` la rend pour l'une comme pour l'autre). Laissée nulle, la lecture la redéduirait à chaque fois du relevé
précédent : retiré, ou remplacé par un fichier qui ne s'enchaîne plus (un export arrêté avant la fin du mois), il emporterait
avec lui la convention d'un relevé que rien n'a changé, devenu « convention inconnue » — qui ne couvre plus rien dans « Mon
année », alors que la base (`couverture_du_releve`, qui ne relit pas un relevé de convention inconnue) le compterait encore.
Écrite, elle reste ce que deux soldes imprimés ont prouvé le jour de l'import : un fait du fichier, pas de son voisin. Un
précédent remplacé par une version qui contredirait la preuve (clos le jour même au lieu de la veille, sur le même solde)
supposerait un premier jour sans mouvement net : les deux lectures y donnent la même somme, et la gardée n'y est pas fausse.
Une convention gardée ne vote pas pour ses voisins : l'écrire ne change rien à leur lecture. Le commentaire que la préparée
n° 55 pose sur la colonne ne nomme que le fichier et le cabinet (« prouvée par le fichier […] ou dite par le cabinet à
l'import ») : il ne se complète pas sans changer le texte présenté au cabinet, et reste tel jusqu'à une migration qui touche
cette table.

**Q7 (A)** — « Non : l'enchaînement suffit, et un nouvel import la pose. » Rien à écrire : aucun geste pour dire la convention
d'un contrôle d'avant, aucune donnée posée par la migration ; un contrôle d'avant reste nul et se lit au chaînage, et
réimporter son fichier pose sa convention (prouvée par le fichier, par l'enchaînement, ou dite).

## 6. REL-BQ1-Q9, le 18/12/2026 : le vote du compte, et la préparée n° 56

**Le défaut.** Une convention nulle (un contrôle d'avant la n° 55, que Q7 (A) laisse nul) se lit au chaînage du précédent, sinon
à celui des suivants (les relevés dont il est le précédent), sinon à « l'accord de tous les chaînages du compte ». Ce dernier
recours n'est pas local : un relevé importé n'importe où sur le compte, des années plus tard, y ajoute son chaînage — ce que le
§ 5 refuse à un voisin (« la convention d'un relevé que rien n'a changé »). Établi sur le module (`conventionAuxSeulsVoisins.test.ts`)
et sur une copie de la réplique à 326 (l'essai de la n° 56, étapes 1 à 4), dans les deux sens :

- **un chaînage contraire ôte une convention** : 2025 chaîné au matin, mars clos d'un autre solde que février et sans suivant,
  daté par le seul compte ; un import de 2026, au matin puis la veille au soir, et mars devient « convention inconnue ». Le module
  ne le relit plus : « Mon année » ne compte plus mars, `moisRecusDuReleve` le retire de l'alerte du chiffre d'affaires (et de
  l'avis du micro-BNC, de l'export par période), et l'attention se tait (elle ne dit que les mouvements changés). La base, qui
  ne relit pas une convention inconnue, ne retire rien : les deux divergent. Sur les relevés de « Démonstration » rejoués par le
  module (23 sur 23 tiennent), deux relevés ajoutés en 2027 font de même passer le second import de mars 2025 au matin à une
  convention inconnue (24 sur 25) ;
- **un premier chaînage en impose une** : deux relevés de 2025 qu'aucun voisin ne datait, le premier jour de l'un portant une
  opération ; l'import de 2026 (au matin, puis la veille au soir) fait voter le compte « la veille au soir », et ce relevé « ne
  tient plus (−100,00 €) » : l'attention le dit à tort, et la base retire janvier 2025 du « reste à envoyer » — le praticien se
  voit réclamer un relevé de l'an passé pour un import de cette année.

La validation n'est pas touchée : elle ne lit pas la couverture relue. Le module et la base décident la même convention ; leurs
conséquences diffèrent par la règle de la n° 55 (la base ne rend jamais un mois de plus qu'hier, elle ne relit pas un relevé
de convention inconnue). Le vote du compte est ÉCRIT (le module, le texte de la n° 55, l'historique du 17/12/2026) : le corriger
change une règle tranchée, d'où la question.

**REL-BQ1-Q9 (posée au cabinet).** (A), recommandée : une convention nulle ne se lit qu'au chaînage de ses seuls voisins, le
précédent, sinon les suivants, jamais au vote du reste du compte ; un import ne change plus que ses voisins. Le prix : un relevé
que seul le compte datait ne couvre plus rien dans « Mon année » jusqu'à son prochain import (Q6 la prouve et la garde), et la
base n'y perd aucun mois. Relevé en production le 18/12/2026, en lecture seule : sur 45 contrôles datés (tous nuls), un seul
dépend du vote — le second import de mars 2025 de « Démonstration » (`releve-2025-03-bis.csv`), son précédent étant son jumeau
de même période ; le jumeau couvre mars en entier : aucun mois ne change. (B) : garder le vote (la règle de la n° 55).

**La préparée n° 56** (`convention_du_solde_aux_seuls_voisins`, par l'outil, son retour aussi) : `couverture_du_releve`
remplacée, le corps de la n° 55 moins la CTE `du_compte`, sa jointure et ses deux `coalesce` ; même signature, mêmes droits.
Le module tombe le même recours sous `CONVENTION_AUX_SEULS_VOISINS_PREVUE` (`lib/conventionAuxSeulsVoisins.ts`), baissé jusqu'au
commit qui la range ; `conventionDuSoldeAuxSeulsVoisins.test.ts` confronte les deux textes. Au banc (copie de la réplique à 326) :
seule, puis dans la chaîne avant C7 ; son essai juste sous elle, en faute (étapes 4 et 6) sous le corps de la n° 55, « EN
ATTENTE » sans elle ; l'essai de la n° 55 accepte les deux corps.

**Appliquée le 18/12/2026** (REL-BQ1-Q9 (A), REL-BQ1-Q9-migration (A)) : par l'outil, sous la ligne d'historique
`20261218202731` (327), le texte inchangé à l'octet ; le fichier rangé dans l'export, `CONVENTION_AUX_SEULS_VOISINS_PREVUE` levé
dans le commit qui le range, l'état d'avant (le vote du compte) joué encore par l'accesseur des tests (`couvertureRelue`,
`conventionAuxSeulsVoisins`, `derouleDeLaDemonstration`). Dans « Démonstration », des deux contrôles de mars 2025, celui que son
identifiant range second ne couvre plus rien ; son jumeau couvre le mois, et « Mon année » ne change pas. Son retour (par
l'outil) se joue avant celui de la n° 55 : la garde de celui-ci se refuse tant que la fonction n'a pas retrouvé le corps de la 55.

**Juin 2025 de « Démonstration »** : la base le dit couvert, « Mon année » non couvert ; aucun n'a tort. Juin est venu par un
fichier OFX, qui ne porte qu'un solde et ne se contrôle pas. La base répond « un relevé de ce mois est-il arrivé ? » (la règle
d'hier pour un mois sans relevé contrôlé, que la n° 55 garde : sinon chaque mois importé sans soldes se réclamerait de nouveau) ;
« Mon année » répond « le total de ce mois est-il prouvé ? » (un mois ne se compte que couvert par un relevé contrôlé qui tient).
Le déroulé le montre comme la règle (DEROULE.md, « C'est la règle à montrer, pas un défaut »). La n° 56 ne le change pas : la
convention n'y est pour rien. Le fermer serait contrôler un OFX par l'enchaînement de son solde de clôture avec le relevé
précédent — une autre conception, que rien ne demande aujourd'hui.
