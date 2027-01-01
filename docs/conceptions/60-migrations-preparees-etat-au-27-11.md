# Les migrations préparées : leur état au 03/12/2026, la production à 284

**Cinq en production le 03/12/2026, par l'outil, sur l'accord du cabinet (285 à 289)** : B1 (5), B2 (6), B4 (7), B7 (8),
LM6 (9), une à la fois, chacune rangée dans l'export sous sa version, ses drapeaux levés ; restent au tableau les onze
autres (10 à 20) et e7a. → HISTORIQUE.md, « 03/12/2026 — CINQ MIGRATIONS EN PRODUCTION (285 À 289) : B1, B2, B4, B7, LM6 ».

**B3b en production le 04/12/2026, collée par le cabinet (290)**, sous `20261203180000` (`95eb3083` sans le saut final, 8 904
octets) : rangée dans l'export, ses deux drapeaux levés, `send-email` à redéployer par la session ; restent au tableau les dix
autres (11 à 20) et e7a. → HISTORIQUE.md, « 04/12/2026 — B3B EN PRODUCTION (290) ».

**INAL5 en production le 04/12/2026, collée par le cabinet (291)**, sous `20261203180500` (`e6d4b7d9` sans le saut final) :
rangée dans l'export, `DEPART_DU_CLIENT_PREVU` levé ; restent au tableau les neuf autres (12 à 20) et e7a. → HISTORIQUE.md,
« 04/12/2026 — INAL5 EN PRODUCTION (291) ».

**CODEMAIL en production le 04/12/2026, par l'outil (292)**, sous `20261204111313` (`c669b9d4`, la ligne d'historique avec son
saut final, l'empreinte du fichier) : préparée le même jour, rangée dans l'export, le socle re-rendu, aucun drapeau ; retirée du
tableau (21). → HISTORIQUE.md, « 04/12/2026 — ACCES1 ET CODEMAIL EN PRODUCTION (292, 293) ».

**ACCES1 en production le 04/12/2026, par l'outil (293)**, sous `20261204112757` (`1bc96737`, la ligne d'historique, l'empreinte du
fichier) : la policy d'insertion d'un accès au seul super-administrateur ; rangée dans l'export, retirée du tableau (22) ; restent
les neuf de la chaîne (12 à 20) et e7a. `droitsAcces.sql`, que sa répétition n'avait pu jouer (son second accès manquait à la
copie), suit désormais les deux états. → HISTORIQUE.md, même entrée.

**NDFREF (23) et B6a (24) au tableau**, préparées le 04/12/2026, sans « Après » : la chaîne joue 12 à 19, 23, 24, puis 20 ;
restent au tableau ces onze et e7a. B6a reprouvée à 293 (CODEMAIL et ACCES1 en production) : ses gardes de tête tiennent,
aucune empreinte à reprendre ; `seules 24` juste ; la chaîne juste — `fonctionsDuDossierParDAutres` 568 appels, 0 en faute (la
faute d'EXD2 levée par REPET6-Q1), `rls.sql` 364 · 1 761 · 0 · 232 sur 232 au bout, 342 · 1 530 · 0 · 207 sur 207 et 7 EN
ATTENTE après les retours, la signature, le socle (85) et l'inventaire (4 014) du départ rendus —, une fois corrigé
`refusLibereLeJustificatif.sql` (23), qui insérait un accès « Achats » sans « Dossier ». → HISTORIQUE.md, « 04/12/2026 — B6A :
LA CASE « DOSSIER », PRÉPARÉE ».

**PC6 en production le 04/12/2026, collée par le cabinet (294)**, sous `20261204190000` (`6b6ed989` sans le saut final, la ligne
d'historique une seule instruction, égale au fichier ramenée en LF) : rangée dans l'export, son retour dans `preparees/retour/` ;
le corps d'`enregistrer_a_nouveaux` posé en CRLF (`d8a35aae` brut, `4ba4d3f5` sans les retours chariot, celui du fichier), que la
garde du retour lit sans eux. Retirée du tableau (19) : la chaîne joue 12 à 18, 23, 24, puis 20 ; restent ces dix et e7a.
→ HISTORIQUE.md, « 04/12/2026 — PC6 EN PRODUCTION (294) ».

**B6c (25) au tableau**, préparée le 04/12/2026, « Après » 24 (B6a), jouée dans la chaîne après 24 et avant 20 (la double
authentification en dernier) : vingt et une policies récrites en place, deux fonctions neuves, quatre récrites ; l'outil
l'applique, son retour (deux `drop function`) se colle. Ses gardes de tête lues en production à 294 : les vingt et une policies,
les six fonctions qui ne viennent pas de B6a et les trois index sont ceux qu'elle attend. `seules 25` juste ; la chaîne d'alors (12
à 19, 23, 24, 25, 20) juste — `fonctionsDuDossierParDAutres` 568 appels, 0 en faute, `rls.sql` 368 · 1 801 · 0 · 239 sur 239 au
bout, 343 · 1 531 · 0 · 207 sur 207 et 8 EN ATTENTE après les retours, la signature, le socle (85) et l'inventaire (4 014) du
départ rendus. → HISTORIQUE.md, « 04/12/2026 — B6C : LE RESSERREMENT DES LECTURES DU CLIENT, PRÉPARÉ ». **Relue le même jour**
(relecture adverse) : une ligne du client ne désigne plus qu'un fichier neuf qu'il a déposé (`fichier_neuf_de_l_appelant`, la
seconde fonction neuve ; conception 61, § 7.5) ; quatre essais de plus à ses essais (`accesAvantLesGardes`,
`cheminsDansLeurDossier`, `citationsDansLeurDossier`, `sousDossierDansSonDossier`, que le dépôt du client sans son fichier mettait
en faute) ; `seules 25` juste de nouveau, `rls.sql` 346 · 1 573 · 0 · 216 sur 216 et 7 EN ATTENTE ; la chaîne (12 à 18, 23, 24,
25, 20) juste, `rls.sql` 368 · 1 804 · 0 · 241 sur 241 au bout, la signature, le socle (85) et l'inventaire (4 014) du départ
rendus après les retours ; le banc du leurre SÛR. → HISTORIQUE.md, « 04/12/2026 — B6C RELUE ».

**NDFREF en production le 04/12/2026, par l'outil (295)**, sous `20261204203955` (`da819253`, la ligne d'historique égale au
fichier) : rangée dans l'export, son retour dans `preparees/retour/` ; retirée du tableau (23) : la chaîne joue 12 à 18, 24 à 32,
puis 20. Aucune préparée restante ne remplace `garder_note_de_frais` ni `refuser_note_de_frais`. → HISTORIQUE.md, « 04/12/2026 —
NDFREF EN PRODUCTION (295) ».

**Les retours se jouent à rebours, relevés du texte (06/12/2026).** Le corps d'une fonction ne laisse aucune dépendance au
catalogue : le retour d'INV2 (13) passait sous INV4 (16) ou INV3 (17), emportait la colonne et le déclencheur qu'INV4 pose sur sa
table, et laissait leurs fonctions lever à leur premier appel — sous INV3, toute validation (42P01, rejoué).
`src/test/retoursDesPreparees.ts` relève de toutes les préparées du tableau ce que chacune crée et ce que les définitions
persistantes des autres en citent (corps de fonction, expression de policy, pose sur sa table) ; `src/lib/retoursDesPreparees.test.ts`
exige que la garde de tête du retour de A se refuse tant que B est en base (chaque fonction de B nommée, ou le catalogue lu, la
forme de B6a) et que « Après » dise exactement ces dépendances. Huit relevées : 13←16, 13←17, 16←17 (l'exception, comptée : INV3 ne lit
INV4 que sous condition et reste juste après son retour), 24←25 (le catalogue), 26←30, 26←33, 26←34, 30←33. Le retour de 13
nomme désormais les quinze fonctions d'INV4 et d'INV3 (`8a23f09f` · 5 486, `285ca2f3` · 3 304 avant). La passe « rebours » du
banc joue chaque dépendance déclarée : sept sur sept justes (le retour de A refusé en P0001, puis les retours à rebours rendant
la signature d'avant A), le retour d'hier de 13 en faute ; `seules 13` et la chaîne 13, 16, 17 justes. → HISTORIQUE.md,
« 06/12/2026 — LES RETOURS DES PRÉPARÉES SE JOUENT À REBOURS ».

**B6a, à coller par le cabinet (296)**, sous `20261205180000` (`0b42ccfb`, l'empreinte du fichier, à laquelle la ligne
d'historique se compare ramenée en LF) : son texte porte un `drop constraint`, que l'outil retient. Le commit qui la range dans l'export — son retour
dans `preparees/retour/`, le socle re-rendu (`documents_divers.deposant` et son index), `CASE_DOSSIER_PREVUE` levé — ne se
fusionne qu'APRÈS le collage ; une fois fusionné, elle est retirée du tableau (24), la chaîne joue 12 à 18, 25 à 34, puis 20, et
B6c (25) n'a plus d'« Après » ; restent dix-huit et e7a. Répétée le 06/12/2026 sur une copie de réplique à 295 : le bloc passe
en une transaction sous le propriétaire de la copie (l'éditeur SQL joue sous `postgres`), sans erreur, chaque accès d'hier
gardant la case vraie, aucune trace neuve ; un second collage se refuse. À 296 : dérive `e16a9e73`, socle 86 `f999c128`,
inventaire 4 022 `e909108e` ; `caseDossier.sql` 79 sur 79, `droitsAcces.sql` 115 sur 115 (son second accès semé avant le
bloc, comme en production ; le semis du banc du leurre le pose désormais ainsi), le banc du leurre SÛR sur les deux,
`rls.sql` 343 · 1 531 · 0 · 207 sur 207 et 8 EN ATTENTE ; les
dix-huit seules justes (B6c : 100 sur 100), e7a refusée comme attendu ; la chaîne juste, `rls.sql` 368 · 1 840 · 0 · 241 sur 241
au bout, 343 · 1 531 · 0 · 207 sur 207 et 8 EN ATTENTE après les retours, le socle (86) et l'inventaire (4 022) du départ rendus.
→ HISTORIQUE.md, « 06/12/2026 — B6A PRÊTE À COLLER : LE BLOC RÉPÉTÉ, LE COMMIT D'APRÈS PRÉPARÉ ».

**B6c, par l'outil (297)**, sous la version de sa ligne d'historique (répétée sous `20261206191106`, provisoire ; `b03f407e`,
l'empreinte du fichier, inchangé) — B6a en production (296) et `CASE_DOSSIER_PREVUE` levé, la seconde partie de B6b en ligne
derrière `LECTURES_DU_CLIENT_RESSERREES`, qui se lève dans le commit qui la range. Retirée du tableau (25) : la chaîne joue 12 à
18, 26 à 34, puis 20 ; restent dix-sept et e7a. Répétée le 06/12/2026 sur une copie de `copie_a_293` portée à 296 : sa garde de
tête passe, exactement à 296 (et en production : les huit corps et les vingt et une signatures qu'elle attend, lus le même jour),
un second passage se refuse ; à 297, socle 86 `4936b53e` (dix policies du socle re-rendues), inventaire 4 024 `96dbae4b` ; ses
vingt-neuf essais et les cinq communs justes avant comme après elle (`lecturesDuClientResserrees.sql` 1 sur 1, EN ATTENTE, puis
100 sur 100), `droitsAcces.sql` 115 sur 115, `rls.sql` 343 · 1 531 · 0 · 207 sur 207 et 8 EN ATTENTE, puis 346 · 1 573 · 0 · 216
sur 216 et 7 ; sur la prémisse de la production (RLSPREM-Q1), les mêmes six fautes avant et après. Son retour, sur une autre copie,
rend la signature de 296. → HISTORIQUE.md, « 06/12/2026 — B6C RANGÉE (297) : LA RÉPÉTITION, LE COMMIT D'APRÈS ».

## La répétition refaite à 284 (03/12/2026)

Rien en production : des lectures du catalogue de la production seulement, pour les empreintes. Une copie de `replique_282` portée
à 284 par les deux fichiers de l'export qui la suivent, chacun sous sa ligne d'historique (`replique_284`, arrêtée) : ses trois
contrôles égaux aux fichiers — dérive 284 `df80db6a…`, socle 85 `5e5d02c4…`, inventaire 3 707 `5a2f4735…` —, les neuf familles de
`signature.sql` et les quatorze policies du stockage égales à la production ; `rls.sql` 313 · 1 421 · 0 · 190 sur 190 · 13 EN
ATTENTE. Les sept migrations entrées depuis la répétition à 277 (278 à 284) ne créent que des fonctions neuves : aucune ne remplace
ni n'épingle un corps que l'une des seize remplace, et en production chaque corps remplacé porte encore l'empreinte que sa garde
attend — B1 : `changer_droits_acces` sous ses trois formes (`01b57bc1…`, `ada1fd5a…`, `e44cb2f4…`), `client_du_dossier`
(`083478a5…`), `droits_sur_le_dossier` (`73f1ea4c…`), `tracer_les_droits` (`808b209e…`) ; INV3 : `valider_exercice` (`65df5e35…`),
`empreinte_exercice_forme_2` (`a62b0761…`), `fichier_fige` (`5e7016c0…`) ; PC6 : `enregistrer_a_nouveaux` (`6bc763db…`). **Aucune
préparée n'est reprise.** e7a refuse toujours : sa garde attend l'`enregistrer_facture` d'`acomptes_des_devis` (`6dc9348c…`), la
production porte celui de LM1 (`a5e2f40e…`) — REPET-Q1 (B), rebasée à son collage.

**Les communs.** `validationExercice`, et depuis cette répétition les quatre balayages du catalogue — `fonctionsDuDossierParDAutres`
(toute fonction `security definer` d'un dossier ouverte à `authenticated` refuse en 42501 à qui ne le suit pas, six prédicats
indistincts exceptés), `citationsEntreDossiers`, `droitsHorsRls`, `objetsDAilleurs` — joués après chaque préparée, seule et en
chaîne (`outils/preparees/tableau.json`, « communs ») : ils jugent d'eux-mêmes tout objet neuf, là où l'essai d'une préparée ne
regarde que ce qu'il nomme.

**Seules**, après leurs seules dépendances déclarées : chacune s'applique, une seconde application se refuse, son retour rend la
signature étendue d'avant elle et la laisse se réappliquer.

| Ordre | Préparée | Ses essais, seule sur 284 | `validationExercice` | Les balayages : `fonctionsDuDossierParDAutres` · `citationsEntreDossiers` · `droitsHorsRls` · `objetsDAilleurs` | `rls.sql` avec elle (lignes · vérifications · en faute · mutations, EN ATTENTE) | Retour |
| --- | --- | --- | --- | --- | --- | --- |
| 5 | B1 | `troisCasesDeLAcces` 16/16 | 250/250 | 119 fonctions, 0 en faute · 136/136 · 20/20 · 934 sondes, 0 en faute | 316 · 1 424 · 0 · 192 sur 192, 12 | signature d'avant |
| 6 | B2 | `documentsCabinet` 81/81 ; `documentsCabinetSuppression` 17/17 ; `bornesStockage` 7/7 | 250/250 | 121 fonctions, 0 en faute · 145/145 · 20/20 · 968 sondes, 0 en faute | 320 · 1 468 · 0 · 196 sur 196, 11 | signature d'avant |
| 7 | B4 | `achatsClient` 63/63 | 250/250 | 120 fonctions, 0 en faute · 138/138 · 20/20 · 948 sondes, 0 en faute | 320 · 1 444 · 0 · 196 sur 196, 11 | signature d'avant |
| 8 | B7 | `notesDeFrais` 84/84 | 250/250 | 120 fonctions, 0 en faute · 137/137 · 20/20 · 942 sondes, 0 en faute | 319 · 1 435 · 0 · 195 sur 195, 11 | signature d'avant |
| 9 | LM6 | `lettresDuClient` 25/25 | 250/250 | 120 fonctions, 0 en faute · 136/136 · 20/20 · 936 sondes, 0 en faute | 323 · 1 431 · 0 · 195 sur 195, 11 | signature d'avant |
| 10 | B3b | `relanceDesDemandesParEmail` 20/20, 4 sur 4 | 250/250 | 121 fonctions, 0 en faute · 145/145 · 20/20 · 968 sondes, 0 en faute | 320 · 1 468 · 0 · 196 sur 196, 11 | signature d'avant |
| 11 | INAL5 | `departDuClient` 49/49 ; `accesAvantLesGardes` 24/24 ; `frontiereDesEncaissements` 13/13 | 250/250 | 122 fonctions, 0 en faute · 136/136 · 20/20 · 952 sondes, 0 en faute | 321 · 1 445 · 0 · 192 sur 192, 12 | signature d'avant |
| 12 | e6b | `identifiantDuFichierEreporting` 18/18 | 250/250 | 119 fonctions, 0 en faute · 136/136 · 20/20 · 934 sondes, 0 en faute | 313 · 1 421 · 0 · 190 sur 190, 13 | signature d'avant |
| 13 | INV2 | `operationsDInventaire` 92/92, 14 sur 14 ; `accesAvantLesGardes` 24/24 | 250/250 | 120 fonctions, 0 en faute · 139/139 · 20/20 · 942 sondes, 0 en faute | 316 · 1 432 · 0 · 193 sur 193, 12 | signature d'avant |
| 14 | LIA2 | `stocks` 31/31, 5 sur 5 ; `accesAvantLesGardes` 24/24 | 250/250 | 121 fonctions, 0 en faute · 139/139 · 20/20 · 944 sondes, 0 en faute | 316 · 1 432 · 0 · 193 sur 193, 12 | signature d'avant |
| 15 | AFF2 | `affectationDuResultat` 58/58, 13 sur 13 ; `accesAvantLesGardes` 24/24 | 250/250 | 121 fonctions, 0 en faute · 139/139 · 20/20 · 950 sondes, 0 en faute | 316 · 1 440 · 0 · 193 sur 193, 12 | signature d'avant |
| 16 | INV4 | `provisions` 74/74, 8 sur 8 ; `accesAvantLesGardes` 24/24 | 250/250 | 123 fonctions, 0 en faute · 143/143 · 20/20 · 954 sondes, 0 en faute | 319 · 1 443 · 0 · 196 sur 196, 11 | signature d'avant |
| 17 | INV3 | `validationDeLInventaire` 71/71, 25 sur 25 (2 EN ATTENTE) ; `accesAvantLesGardes` 24/24 | 250/250 | 121 fonctions, 0 en faute · 139/139 · 20/20 · 954 sondes, 0 en faute | 319 · 1 443 · 0 · 196 sur 196, 11 | signature d'avant |
| 18 | EXD2 | `exercicesDuDossier` 63/63 ; `accesAvantLesGardes` 24/24 | 250/250 | 123 fonctions, **8 en faute** (REPET6-Q1) · 136/136 · 20/20 · 948 sondes, 0 en faute | 316 · 1 432 · 0 · 193 sur 193, 12 | signature d'avant, `btree_gist` gardé (voulu) |
| 19 | PC6 | `planDepuisLaBalance` 26/26 | 250/250 | 119 fonctions, 0 en faute · 136/136 · 20/20 · 934 sondes, 0 en faute | 313 · 1 421 · 0 · 190 sur 190, 13 | signature d'avant |
| 20 | C7 | `deuxFacteurs` 43/43, 15 sur 15 | 250/250 | 119 fonctions, 0 en faute · 136/136 · 20/20 · 934 sondes, 0 en faute | 317 · 1 561 · 0 · 197 sur 197, 12 | signature d'avant |
| — | e7a | REFUSE : sa garde attend l'`enregistrer_facture` d'`acomptes_des_devis` (`6dc9348c…`), la production porte celui de LM1 (`a5e2f40e…`) | — | — | — | — |

Seules, toutes justes sauf EXD2 (18), sur la seule faute du balayage des fonctions ; à 284 sans préparée, il juge 119
fonctions, 476 appels, 452 refusés, 24 indistincts, 0 en faute, et `objetsDAilleurs` 934 sondes.

**En chaîne**, 5 à 19 puis 20, chacune sous une ligne d'historique qui suit 284 : 300 migrations ; **dérive** 300
`bbb0aef142ba0cc78d96cc623d6cff51`, **socle** 100 `726242d533d3038712a11f1cdc667204` (régénéré du catalogue comme au collage : la
ligne du brouillon récrite en place, quinze instructions ajoutées — un index de 13, de 14 et de 15, douze restrictives de 20 sur les
tables du socle ; le même qu'à 277), **inventaire** 4 458 `e40c898ccf1bd3b2d4fe1df6684229e9`, chacun égal à l'export simulé (le
dépôt, chaque préparée sous la version de sa ligne, le socle régénéré) ; `rls.sql` 364 · 1 761 · 0 · 232 sur 232, aucune EN
ATTENTE ; les essais des seize justes, aux chiffres de seules (INV3 77/77 et 26 sur 26, INV4 là), `validationExercice` 250/250,
`citationsEntreDossiers` 161/161, `droitsHorsRls` 20/20, `objetsDAilleurs` 1 082 sondes et 0 en faute ;
`fonctionsDuDossierParDAutres` 140 fonctions, 560 appels, 528 refusés, 24 indistincts, **8 en faute** (ci-dessous). Les retours, à
rebours, chacun sous sa ligne : 284 rendue (socle 85, inventaire 3 707, `rls.sql` 313 · 1 421 · 0 · 190 sur 190 · 13 EN ATTENTE, la
signature étendue d'avant, `btree_gist` excepté). Le banc rend 1, sur cette seule faute.

**Tous les jeux d'essais** (197), joués sur 284 puis au bout de la chaîne et comparés jeu par jeu : 164 identiques ; 19 lèvent leur
attente sur des verdicts justes (les essais des préparées) ; les treize que la passe d'ensemble ne pouvait pas jouer (douze
supposent le jeu de la production, `connexionBancaire` une transaction), joués avec le semis de leur famille
(`outils/leurre/semis/`, la règle de `outils/leurre/regles.json`) et en une transaction : justes des deux côtés et identiques, hors
de `droitsAcces`, qui compte huit formes conformes au lieu de sept (celle que B1 ajoute à `changer_droits_acces`) ;
`restauration.sql` IDENTIQUE (111 tables à 284, 128 au bout). Un seul écart réel : `fonctionsDuDossierParDAutres`.

**Ce que la répétition a trouvé : les deux lectures d'EXD2 rendent le vide là où toute fonction d'un dossier refuse
(REPET6-Q1, tranchée (A) le 04/12/2026 : elles refusent désormais en 42501, la préparée corrigée dans son fichier).** `bornes_de_l_exercice(dossier, millésime)` et `exercice_de_la_date(dossier, date)`, `security definer` et ouvertes à
`authenticated`, filtrent par `admin_du_dossier` : à qui ne suit pas le dossier, elles rendent le vide sans erreur — le même que
pour un dossier qui n'existe pas, rien n'est appris —, quand `fonctionsDuDossierParDAutres` exige de toute fonction d'un dossier,
hors de six prédicats nommés, le refus en 42501 : 8 en faute, les deux fonctions sous les quatre profils (le chef d'un autre
cabinet, le client d'un autre dossier, le membre que rien n'affecte, le compte rattaché à rien), seule comme au bout de la chaîne.
`exercicesDuDossier` (63/63) ne pouvait pas le voir : il vérifie ce vide comme une règle (ses contrôles 90 et 91), le choix de la
préparation (12/11/2026, « rien pour un dossier que l'appelant ne suit pas »), antérieur à l'essai qui pose la règle (02/12/2026,
le contrôle de la sécurité à 277), que la répétition à 277 ne jouait pas. Deux conséquences. Un écran qui les lirait prendrait ce
vide pour « aucun exercice » (le vide est une affirmation). Et EXD3, qui doit tirer `frontiere_validation` de
`bornes_de_l_exercice` (conception 42, § 3.5), ne le pourra pas sous une session qui n'est pas du cabinet — le client qui dépose
une pièce : la frontière y serait nulle et les gardes du gel muettes, quelle que soit la réponse.
- **(A), recommandée** : les deux lectures refusent en 42501, comme toute fonction d'un dossier ; EXD3 lit par deux jumelles
  internes, sans filtre et sans droit des rôles de l'API, que seules `frontiere_validation` et les gardes appellent. Coût, au
  moment d'écrire EXD3 : les deux corps d'EXD2 et leur retour, les contrôles 90 et 91 d'`exercicesDuDossier.sql`, le bloc EX de
  `rls.sql`, `cabinetNeuf.sql` (lignes 275 et 276), `exercicesDuDossier.test.ts`.
- **(B)** : garder le vide, et les admettre parmi les indistinctes de `fonctionsDuDossierParDAutres`, sous leur raison, comptées ;
  EXD3 aurait besoin des jumelles quand même.

EXD2 est hors de REPET-Q3 (B) et attend EXD3 : la séance de collage n'en dépend pas.

**Ce que le banc a corrigé** (`outils/preparees/banc.py`). Deux formes de verdict qu'il ne lisait pas : un champ qui commence par
« EN FAUTE » (« seau|EN FAUTE : taille … » de `bornesStockage`, « fonction|qui|EN FAUTE|… » de `fonctionsDuDossierParDAutres`), et
une ligne sans « | » qui finit par « : t » ou « : f » (« 4 la fonction d'hier retirée : t », `identifiantDuFichierEreporting`) —
une faute ainsi écrite serait passée pour juste ; aucune ne l'était, relu sur toutes les sorties gardées et éprouvé par des lignes
plantées. La ligne d'une mutation qui mord (« …|EN FAUTE (membre)|EN FAUTE|la mutation mord », « …|1 en faute (12)|la mutation
mord ») reste l'attendu, jamais une faute. Sous « tout », la dérive d'une chaîne dépendait des seules jouées avant elle (le
compteur des versions : « 300 fc02ec5b… » contre « 300 bbb0aef1… ») ; une chaîne repart désormais de 2999010100000N, comme l'export
simulé. Le résumé dit le bilan des balayages. Ses « communs » reçoivent les quatre balayages.

### L'ordre de collage à 284

| Ordre | Préparée | Mode | Après | Drapeau(x) à lever (dans le commit qui range le fichier, sauf dit) | Retenue par |
| --- | --- | --- | --- | --- | --- |
| 5 | B1, `trois_cases_de_l_acces` | par l'outil | — | `TROIS_CASES_EXPORTEES` | **en production le 03/12/2026 (285)** |
| 6 | B2, `documents_et_demandes` | par l'outil | 5 | `DOCUMENTS_ET_DEMANDES_PREVUS` | **en production le 03/12/2026 (286)** |
| 7 | B4, `achats_du_client` | par l'outil | 5 | `ACHATS_DU_CLIENT_PREVUS` | **en production le 03/12/2026 (287)** |
| 8 | B7, `notes_de_frais` | par l'outil | 5 | `NOTES_DE_FRAIS_PREVUES` | **en production le 03/12/2026 (288)** |
| 9 | LM6, `lettres_du_client` | par l'outil | 5 | `DRAPEAU_DES_LETTRES_DU_CLIENT` (`prevues`) | **en production le 03/12/2026 (289)** |
| 10 | B3b, `relance_des_demandes_par_email` | à coller | 5 et 6 | `RELANCE_DES_DEMANDES_PAR_EMAIL_PREVUE` ; `RELANCES_DE_DEMANDES_EN_BASE` (`send-email`, redéployée) | **en production le 04/12/2026 (290)** |
| 11 | INAL5, `depart_du_client` | à coller | — | `DEPART_DU_CLIENT_PREVU` | **en production le 04/12/2026 (291)** |
| 12 | e6b, `identifiant_du_fichier_ereporting` | à coller | — | `IDENTIFIANT_DU_FICHIER_EXPORTE` | E6Q8-Q1 (avec le bouton de téléchargement), puis l'accord |
| 13 | INV2, `operations_d_inventaire` (hors BNC) | à coller | — | `INVENTAIRE_PREVU`, `INVENTAIRE_EXPORTE` (l'application et `agent-comptable`) | INV8 : 13, 16 et 17 ensemble |
| 14 | LIA2, `stocks_de_cloture` (hors BNC) | à coller | — | `STOCKS_PREVUS` | l'accord |
| 15 | AFF2, `affectation_du_resultat` (hors BNC) | à coller | — | `AFFECTATION_PREVUE`, `AFFECTATION_EXPORTEE` | l'accord |
| 16 | INV4, `provisions` (hors BNC) | à coller | 13 | `INVENTAIRE_PREVU` | INV8 |
| 17 | INV3, `validation_de_l_inventaire` (hors BNC) | par l'outil | 13 | `INVENTAIRE_PREVU`, `INVENTAIRE_EXPORTE` | INV8 ; avant tout autre remplaçant de `valider_exercice` |
| 18 | EXD2, `exercices_du_dossier` | par l'outil | — | `EXERCICES_DECALES_PREVUS` | EXD3 (à écrire), EXD-Q1 à Q8 (REPET6-Q1 (A) faite) ; hors de REPET-Q3 |
| 19 | PC6, `plan_depuis_la_balance` | à coller | la levée de son drapeau et le déploiement | `PLAN_DEPUIS_LA_BALANCE_PREVU`, levé et déployé AVANT le collage | **en production le 04/12/2026 (294)** |
| 20 | C7, `deux_facteurs_exiges` | à coller ; retour en deux temps, APRÈS les deux drapeaux baissés et l'application et les fonctions remises en ligne | en dernier | sauf dit : le fichier et `DEUX_FACTEURS_EXIGES_EN_BASE` (quatorze Edge Functions, redéployées) d'abord, PUIS `DEUX_FACTEURS_EXIGES_EXPORTE` dans un second commit | SEC2-Q1 : après le MVP |
| — | e7a, `facture_internationale` | à coller | — | `FACTURE_INTERNATIONALE_EXPORTEE` | REPET-Q1 (B) : rebasée à son collage, après le MVP |

1. **La séance de collage** (REPET-Q3 (B)) : 5 à 17 (5 à 9 faites le 03/12/2026, 285 à 289 ; 10 et 11 le 04/12/2026, 290 et 291), dans l'ordre du tableau, chacune quand ce qui la retient est levé — B1 (5)
   d'abord, qui retient 6 à 10 ; 10 après 6, `send-email` déployée avec sa constante levée ; 13, 16 et 17 ensemble (INV8) ; 11, 14
   et 15 sur l'accord ; 12 avec E6Q8-Q1. Après chacune : son fichier rangé dans `supabase/schema/` sous sa version, ses drapeaux
   levés dans le même commit, sa ligne retirée du tableau, les trois contrôles de l'export, ses essais et `rls.sql` rejoués.
2. **18 et 19 hors de la séance** : EXD2 avec EXD3 (REPET6-Q1 tranchée (A) et faite le 04/12/2026) ; PC6 après la levée de son drapeau et le déploiement.
3. **20 en dernier**, après le MVP (SEC2-Q1). Ses drapeaux après elle : `DEUX_FACTEURS_EXIGES_EN_BASE` et les quatorze Edge Functions
   redéployées d'abord, PUIS `DEUX_FACTEURS_EXIGES_EXPORTE`, qui seul offre de poser une exigence. Son retour, à l'inverse : les deux
   drapeaux baissés dans un même commit, l'application et les quatorze fonctions remises en ligne, PUIS le premier temps, puis le
   second — levés, l'écran et les fonctions appellent `ma_double_authentification` et `deux_facteurs_satisfaits`, que le second temps
   supprime : toute session sans code et chaque fonction tomberaient du côté fermé (prep-20#1, 01/01/2027 ; l'en-tête du retour).
4. **e7a** rebasée à son collage (REPET-Q1 (B)), après le MVP.

**Au collage**, le socle se régénère avec 13, 14 et 15 (la ligne du brouillon récrite, un index chacune) et avec 20 (douze
restrictives sur les tables du socle) : 85 → 100, `726242d5…` au bout de la chaîne ; sans ces régénérations, l'inventaire des
fichiers ne rejoint pas celui de la base. Aucune autre ne le touche. La version des lignes d'historique ne change ni le socle ni
l'inventaire, seulement la dérive.

## La répétition refaite à 277 (02/12/2026)

Rien en production, aucun outil de la base. Une copie de `replique_277` (la production du 01/12/2026), ses trois contrôles égaux aux
fichiers — dérive 277 `cfbac72a…`, socle 85 `5e5d02c4…`, inventaire 3 642 `fde6e373…` — et `rls.sql` 308 · 1 397 · 0 · 184 sur 184 ·
13 EN ATTENTE ; chaque passe sur une base tirée d'elle (`create database … template`), la double authentification après le talon de
la réplique. Les treize migrations entrées en production depuis la répétition à 264 (265 à 277) ne touchent aucun corps qu'une des
seize préparées du tableau remplace ou épingle : aucune garde de tête ne refuse, aucune n'est à refaire.

**Seules**, après leurs seules dépendances déclarées (la colonne « Après ») : chacune s'applique, une seconde application se refuse
(sa garde de tête ; e6b, qui n'en a pas, par sa colonne déjà là ; PC6 par l'empreinte du corps qu'elle vient de poser), son retour
rend la signature étendue d'avant elle (les neuf familles de `signature.sql`, les policies et fonctions du stockage, les seaux, les
colonnes d'auth, les réglages des rôles, les extensions, les commentaires, les données de public et de storage) et la laisse se
réappliquer ; `validationExercice` 250/250 avec chacune.

| Ordre | Préparée | Son essai, seule sur 277 | `rls.sql` avec elle (lignes · vérifications · en faute · mutations, EN ATTENTE) | Retour |
| --- | --- | --- | --- | --- |
| 5 | B1 | `troisCasesDeLAcces` 16/16 | 311 · 1 400 · 0 · 186 sur 186, 12 | signature d'avant |
| 6 | B2 | `documentsCabinet` 81/81 ; `documentsCabinetSuppression` 17/17 ; `bornesStockage` 7/7 | 315 · 1 444 · 0 · 190 sur 190, 11 | idem |
| 7 | B4 | `achatsClient` 63/63 | 315 · 1 420 · 0 · 190 sur 190, 11 | idem |
| 8 | B7 | `notesDeFrais` 84/84 | 314 · 1 411 · 0 · 189 sur 189, 11 | idem |
| 9 | LM6 (amendée) | `lettresDuClient` 25/25 | 318 · 1 407 · 0 · 189 sur 189, 11 | idem |
| 10 | B3b | `relanceDesDemandesParEmail` 20/20, 4 sur 4 | 315 · 1 444 · 0 · 190 sur 190, 11 | idem |
| 11 | INAL5 | `departDuClient` 49/49, 4 sur 4 ; `accesAvantLesGardes` 24/24 ; `frontiereDesEncaissements` 13/13 | 316 · 1 421 · 0 · 186 sur 186, 12 | idem |
| 12 | e6b | `identifiantDuFichierEreporting` 18/18 | 308 · 1 397 · 0 · 184 sur 184, 13 | idem |
| 13 | INV2 | `operationsDInventaire` 92/92, 14 sur 14 ; `accesAvantLesGardes` 24/24 | 311 · 1 408 · 0 · 187 sur 187, 12 | idem |
| 14 | LIA2 | `stocks` 31/31, 5 sur 5 ; `accesAvantLesGardes` 24/24 | 311 · 1 408 · 0 · 187 sur 187, 12 | idem |
| 15 | AFF2 | `affectationDuResultat` 58/58, 13 sur 13 ; `accesAvantLesGardes` 24/24 | 311 · 1 416 · 0 · 187 sur 187, 12 | idem |
| 16 | INV4 | `provisions` 74/74, 8 sur 8 ; `accesAvantLesGardes` 24/24 | 314 · 1 419 · 0 · 190 sur 190, 11 | idem |
| 17 | INV3 | `validationDeLInventaire` 71/71 (2 EN ATTENTE : 16), 25 sur 25 ; `accesAvantLesGardes` 24/24 | 314 · 1 419 · 0 · 190 sur 190, 11 | idem |
| 18 | EXD2 | `exercicesDuDossier` 63/63 ; `accesAvantLesGardes` 24/24 | 311 · 1 408 · 0 · 187 sur 187, 12 | idem, `btree_gist` gardé (voulu) |
| 19 | PC6 | `planDepuisLaBalance` 26/26 | 308 · 1 397 · 0 · 184 sur 184, 13 | idem |
| 20 | C7 | `deuxFacteurs` 42 vérifications, 0 en faute, 15 sur 15 | 312 · 1 535 · 0 · 191 sur 191, 12 | idem (en deux temps) |
| — | e7a | REFUSE : sa garde attend `enregistrer_facture` d'`acomptes_des_devis` (`6dc9348c…`), la production porte celui de LM1 (`a5e2f40e…`) | — | — |

**En chaîne**, dans l'ordre du tableau (5 à 19, puis 20), chaque préparée sous une ligne d'historique qui suit 277 : 293 migrations ;
**dérive** 293 `468e3e811a6080b21bd4cce1b5369b1e`, **socle** 100 `726242d533d3038712a11f1cdc667204` (régénéré du catalogue comme au
collage : la ligne du brouillon remplacée, les index de 13, 14 et 15, les restrictives de 20 sur les tables du socle ; `3ccceb27…` à 264,
avant que 273 donne `updated_at` à `references_annuelles` et `references_postes_annuels`), **inventaire** 4 391
`4664474644214161043d2c79a7366811`, chacun égal à l'export simulé (le dépôt, chaque préparée sous sa version, le socle régénéré) ;
`rls.sql` 359 · 1 735 · 0 · 226 sur 226, aucune EN ATTENTE ; les essais des seize justes, aux mêmes chiffres que seules, INV3 rendant
77/77 et 26 sur 26 (INV4 là), `validationExercice` 250/250. Les retours, à rebours, chacun sous sa ligne d'historique : 277 rendue
(`rls.sql` 308 · 1 397 · 0 · 184 sur 184 · 13 EN ATTENTE, socle 85 `5e5d02c4…`, inventaire 3 642 `fde6e373…`, la signature étendue
d'avant, `btree_gist` excepté). Joués sans leur ligne d'historique, le bloc DF de `rls.sql` croit encore la double authentification en
base et appelle `deux_facteurs_satisfaits()` retirée : une erreur du banc, que le collage réel (le retour et sa ligne) n'a pas.

**e7a** : le fichier du dépôt refuse toujours (REPET-Q1 (B), rebasée à son collage, après le MVP). Le candidat du 14/11/2026, hors du
dépôt, s'applique encore sur 277 (sa garde vise le corps de LM1, inchangé depuis le 12/11/2026, et `garder_factures_validees`
`d79a5f95…`) : `factureInternationale` juste, `factures` 145/145, `rls.sql` inchangé, son retour rendant la signature de 277. Récit :
HISTORIQUE.md, « 02/12/2026 — LA RÉPÉTITION DES MIGRATIONS PRÉPARÉES REFAITE À 277 ».

## L'état au 28/11/2026, la production à 264

**Le 28/11/2026 au soir, trois sont en production**, par l'outil, sur l'accord du cabinet (REPET3-Q1, REPET4-Q1,
NOE4R-migrations, SECU4Q2-migration et MCBR2Q2-migration, toutes (A)), texte du fichier inchangé, et sorties du tableau (les
lignes 19 ter, 19 ter a et 19 ter b), rangées dans `supabase/schema/` sous leur version : **262**,
`periode_des_imports_assurance_maladie` (`20261128112518`, `7cc09cb0…`, 13 797 caractères) ; **263**,
`ni_piece_ni_document_ne_change_de_dossier` (`20261128112611`, `4718f04c…`, 12 688) ; **264**, `banque_partagee_a_la_validation`
(`20261128112707`, `ab1d3ebb…`, 13 509). Sur une copie de `replique_227` portée à 264 par l'export, les 18 préparées qui restent
s'appliquent encore seules (ci-dessous), e7a refuse toujours. Le récit : HISTORIQUE.md, « TROIS MIGRATIONS EN PRODUCTION (262 À
264) ».

**Le 28/11/2026**, les trois préparées écrites pendant la répétition à 261 — `ni_piece_ni_document_ne_change_de_dossier`
(SECU4-Q2), `banque_partagee_a_la_validation` (MCBR2-Q2) et `consommations_de_l_assistant` (ASSIST-Q1) — ont été jouées seules
sur 261, ensemble dans leurs six ordres, puis en chaîne avec les 18 (avant elles, après elles, et dans l'ordre de collage
recommandé ci-dessous) : les 21 s'appliquent, une seule faute trouvée, dans un essai, corrigée (le contrôle 141 de
`validationExercice.sql`, ci-dessous). Le tableau les range sous « 19 ter a » à « 19 ter c ». Le récit : HISTORIQUE.md,
« 28/11/2026 — LES TROIS PRÉPARÉES D'APRÈS LA RÉPÉTITION, RÉPÉTÉES SEULES ET EN CHAÎNE ». Rien n'a été appliqué en
production.

La répétition générale des migrations préparées, refaite le 27/11/2026 au soir avec les quatre nées le même jour :
`piece_d_une_ecriture_libre_dans_son_dossier` (SECU4-Q1), `ouverture_suivante_a_la_validation` (MCBR-Q2),
`periode_des_imports_assurance_maladie` (NOE4R-Q1) et `remplacement_des_journees_assurance_maladie` (NOE4R-Q2) — les deux
dernières n'avaient jamais été jouées au bout de la chaîne des autres. Jouée d'abord sur la production à 259, les 20 et e7a ;
pendant ce temps, deux sont passées en production par l'outil, texte du fichier inchangé : **260**,
`piece_d_une_ecriture_libre_dans_son_dossier` (version `20261127213748`, `d64d3aa0…`, 13 604 caractères), et **261**,
`ouverture_suivante_a_la_validation` (`20261127214813`, `30ebb2cd…`, 10 667 caractères), leurs fichiers rangés dans
`supabase/schema/` par ailleurs. Rejouée alors sur 261 : les 18 qui restent, et e7a. Le récit : HISTORIQUE.md, « 27/11/2026 —
LA RÉPÉTITION DES MIGRATIONS PRÉPARÉES REFAITE À 261, AVEC LES QUATRE DU JOUR » ; celle du matin : « LA RÉPÉTITION DES
MIGRATIONS PRÉPARÉES REFAITE À 254, PUIS À 255 ». La répétition n'a rien appliqué en production.

## La production à 264 : les trois contrôles

Une copie de `replique_227` portée à 264 par les 37 fichiers de l'export qui suivent 227, chacun avec sa ligne d'historique, et
l'export rejoué dans une base vide (`rejouer.py` : 264 migrations, 102 objets du socle, 0 reprise ; ses neuf familles de
`signature.sql` égales à la copie) : **dérive** 264 `0db830a08324a6d067ef6fba51b38d37`, **inventaire** 3 554
`0ef6c24bb9ea15748de555fff2646526` (six objets de plus qu'à 261 : la garde et les deux déclencheurs de 263 ; la fonction, le
déclencheur de contrainte et sa contrainte de 264 ; 262 ne remplace qu'un corps), **socle** 85 `585debf740c5f74f4e2669a0d4ebcc9c`
(inchangé), égaux aux fichiers ; `signature.sql` change sur quatre familles (contraintes 1 054 `228317a7…`, déclencheurs 223
`0d5608cc…`, fonctions 431 `cce9c9b2…`, droits des fonctions 431 `f3cd1c91…`), et les trois retours, à rebours, rendent celle de
261. Sur la copie : `rls.sql` 297 · 1 359 · 0 · 178 sur 178, 15 EN ATTENTE, comme à 261 (aucune des trois n'y a de bloc) ;
`restauration.sql` IDENTIQUE, 110 tables ; les 220 jeux d'essais rendent ceux de 261, hors des attentes levées sur des verdicts
justes (`periodeDesImportsAssuranceMaladie` 11/11, `niPieceNiDocumentNeChangeDeDossier` 16/16, `banquePartageeALaValidation`
17/17 et 8 mutations sur 8 sous les deux rôles) et des chemins que les trois changent, justes aussi (`paiementsAssuranceMaladie`
24 et 72, `ouvertureSuivanteALaValidation` OS-C2, les contrôles 4c, 2c, 2g, 2h et 3g des essais d'hier que SECU4-Q2 retourne).

## La production à 261 : les trois contrôles

Une copie de `replique_227` portée à 259 par les 32 fichiers de `supabase/schema/` qui suivent 227, chacun avec sa ligne
d'historique (dérive 259 `a540bcd9…`, inventaire 3 542 `58b4a599…`, socle 85 `585debf7…`, égaux aux fichiers), puis à 261 par
les deux fichiers sous leur version de production. Contre l'export à 261 (celui du dépôt et les deux fichiers rangés sous ces
versions) :

- **dérive** : 261 migrations, `84978ecbcc00e808a9953b09ce3c5dad`, égale — celle de la production si ses deux lignes
  d'historique portent le texte des fichiers (au saut de ligne final près, que la règle de la dérive écarte) ;
- **socle** : 85 instructions, `585debf740c5f74f4e2669a0d4ebcc9c`, inchangé (aucune des deux ne touche une table du socle) ;
- **inventaire** : 3 548 objets, `c69af6cf57de4a878285b732538d99f2`, égal (six de plus qu'à 259 : les deux déclencheurs et la
  garde de SECU4-Q1 ; le déclencheur de contrainte, sa contrainte et sa fonction pour MCBR-Q2).

Sur 261 : `rls.sql` 296 lignes, 1 358 vérifications, 0 en faute, 178 mutations sur 178, 14 blocs EN ATTENTE (ceux des seize et de
NOE4R-Q2) ; les 214 jeux d'essais rendent les verdicts de 259, hors des essais des deux migrations, dont l'attente se lève sur des
verdicts justes (`pieceDUneEcritureLibreDansSonDossier` 12/12, `ouvertureSuivanteALaValidation` 13/13 et 5 mutations sur 5) ;
`restauration.sql` IDENTIQUE, 110 tables.

Le 28/11/2026, sur une copie neuve de `replique_227` portée à 261 par les 34 fichiers de l'export qui suivent 227, chacun avec sa
ligne d'historique : les trois contrôles égaux aux fichiers (dérive 261 `84978ecb…`, socle 85 `585debf7…`, inventaire 3 548
`c69af6cf…`) ; `rls.sql` 297 · 1 359 · 0 · 178 sur 178, 15 EN ATTENTE (le bloc CO d'ASSIST-Q1, entré dans `rls.sql` après la
répétition d'hier, s'ajoute aux quatorze) ; 220 jeux d'essais (six de plus qu'hier : ceux des trois préparées, leurs essais de
réplique sous les deux rôles), `restauration.sql` IDENTIQUE, 110 tables.

## La méthode

Chaque passe sur une base tirée de la copie (`create database … template`), une seule grappe : la double authentification
reçoit d'abord le talon de la réplique (`auth.mfa_factors`, `auth.sessions`, le rôle `authenticator`), et sa pré-requête, qui
vit dans la grappe, se pose ou se remet à zéro selon la base que l'on juge.

- **Seule** : après ses seules dépendances déclarées ; elle s'applique ; une seconde application se refuse (sa garde de tête) ;
  son essai, puis ceux des tables partagées (`validationExercice`, `ouvertureEclatee`, `paiementsAssuranceMaladie`,
  `ecrituresLibres`, `comptesBancaires`) ; `rls.sql` entier ; son retour, puis la signature étendue (les neuf familles de
  `signature.sql`, le stockage, auth, les rôles, les commentaires, les données), égale à celle d'avant elle.
- **En chaîne** : toutes, dans un ordre ; `rls.sql` entier ; les essais des préparées et des tables partagées ; puis tous les jeux
  d'essais de `supabase/essais/` (214 le 27/11, 220 le 28/11 ; ceux de réplique seulement sous les deux rôles, chaque famille
  avec son semis), comparés jeu par jeu ; les trois contrôles de l'export contre les fichiers SIMULÉS rangés (l'export à 261,
  chaque préparée sous la version de sa ligne d'historique, le socle régénéré du catalogue comme au collage) ; les retours à
  rebours.
- **Mode** : ce que dit l'en-tête — « à coller » quand le texte porte un retrait (`drop`, `delete from`, `truncate`), même dans
  un corps de fonction ou un commentaire ; « par l'outil » sinon, à coller si l'outil la retient quand même. Tous les retours
  se collent. Le md5 et la longueur sont ceux du texte sans son saut de ligne final : ceux de la ligne d'historique.

## Le tableau

| Ordre | Préparée | md5 · caractères | Ce qu'elle remplace, ce qu'elle pose | Mode | Après | Drapeau(x) | Retenue par | Seule, sur 261 (s'applique aussi sur 264) | En chaîne (d1) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 5 | `20261107140000_trois_cases_de_l_acces` (B1) — **en production le 03/12/2026 (285)**, sous `20261203154947` | `d5edd62c` · 22 148 | remplace `changer_droits_acces`, `client_du_dossier`, `droits_sur_le_dossier`, `tracer_les_droits` (les cases « Achats », « Notes de frais », « Documents ») | par l'outil | — (P1-trace, C4a en production) | `TROIS_CASES_EXPORTEES` | **B1-Q1**, sans réponse | 16/16 | 16/16 |
| 6 | `20261111234000_documents_et_demandes` (B2) — **en production le 03/12/2026 (286)**, sous `20261203155725` | `89e1cdb7` · 56 317 | pose cinq tables et le seau `documents-cabinet` | par l'outil | 5 | `DOCUMENTS_ET_DEMANDES_PREVUS` | B1-Q1 (par 5), puis l'accord | 81/81 ; sa suppression 17/17 | idem |
| 7 | `20261111237000_achats_du_client` (B4) — **en production le 03/12/2026 (287)**, sous `20261203160231` | `bfd305ba` · 30 160 | pose `paiements_declares`, `pieces_vues` | par l'outil | 5 | `ACHATS_DU_CLIENT_PREVUS` | B1-Q1 (par 5), puis l'accord | 63/63 | 63/63 |
| 8 | `20261111238000_notes_de_frais` (B7) — **en production le 03/12/2026 (288)**, sous `20261203160830` | `f43786e1` · 47 187 | pose `notes_de_frais`, le rôle `personnel` au 421000 | par l'outil | 5 | `NOTES_DE_FRAIS_PREVUES` | B1-Q1 (par 5) | 84/84 | 84/84 |
| 9 | `20261112100000_lettres_du_client` (LM6 ; amendée le 30/11/2026 : ses honoraires sans la clé `continue`, LM7RR-Q1) — **en production le 03/12/2026 (289)**, sous `20261203161241` | `da3e84de` · 11 142 (`74d40992` · 10 621 avant) | les lettres de mission au client (l'acceptation en ligne reste fermée, LM-Q10) | par l'outil | 5 (LM1, LM4 en production) | `DRAPEAU_DES_LETTRES_DU_CLIENT` | B1-Q1 (par 5) | 24/24 | 24/24 |
| 10 | `20261111239000_relance_des_demandes_par_email` (B3b) — **en production le 04/12/2026 (290)**, collée, sous `20261203180000` | `95eb3083` · 8 732 | remplace la contrainte `emails_envoyes_type_check` | à coller | 5 et 6 | `RELANCE_DES_DEMANDES_PAR_EMAIL_PREVUE` ; `RELANCES_DE_DEMANDES_EN_BASE` (`send-email`) | B1-Q1 (par 6) ; puis `send-email` déployée | 20/20, 4 mutations sur 4 | idem |
| 11 | `20261111191000_depart_du_client` (INAL5) — **en production le 04/12/2026 (291)**, collée, sous `20261203180500` | `e6d4b7d9` · 25 213 | pose `conservations_des_dossiers`, `paquets_d_archive_telecharges` | à coller (son en-tête) | — | `DEPART_DU_CLIENT_PREVU` | l'accord (INAL-Q6 tranchée) | 49/49, 4 sur 4 | idem |
| 12 | `20261106130000_identifiant_du_fichier_ereporting` (e6b) | `461a0458` · 22 714 | retire et recrée `declarer_ereporting_hors_application` | à coller | — | `IDENTIFIANT_DU_FICHIER_EXPORTE` | E6Q8-Q1 : avec le bouton de téléchargement | 18/18 | 18/18 |
| 13 | `20261112190000_operations_d_inventaire` (INV2, hors BNC ; amendée le 04/12/2026 : son refus en trésorerie sans « (BNC, 2035) », LIB-Q3) | `913ab834` · 57 249 (`175bfd47` · 57 153 avant) | pose `operations_inventaire`, une colonne du brouillon et ses paires | à coller | — | `INVENTAIRE_PREVU`, `INVENTAIRE_EXPORTE` | INV8 : 13, 16 et 17 avec les drapeaux, puis l'assistant | 92/92, 14 sur 14 | idem |
| 14 | `20261112200000_stocks_de_cloture` (LIA2, hors BNC) | `936ac32c` · 38 376 | pose `stocks_de_cloture`, une colonne du brouillon et ses paires | à coller | — | `STOCKS_PREVUS` | l'accord (LIA-Q2, Q3 à leur recommandation) | 31/31, 5 sur 5 | idem |
| 15 | `20261112233000_affectation_du_resultat` (AFF2, hors BNC) | `813e441e` · 73 704 | pose `affectations_du_resultat`, `lignes_d_affectation`, une colonne du brouillon et ses paires | à coller | — | `AFFECTATION_PREVUE`, `AFFECTATION_EXPORTEE` | l'accord | 58/58, 13 sur 13 | idem |
| 16 | `20261112230000_provisions` (INV4, hors BNC ; amendée le 04/12/2026 : son refus en trésorerie et les empreintes d'INV2 qu'elle vérifie, LIB-Q3) | `f91f92e7` · 53 255 (`22ff51e4` · 53 111 avant) | pose `provisions` | à coller | 13 | `INVENTAIRE_PREVU` | INV8 | 74/74, 8 sur 8 | idem |
| 17 | `20261112235000_validation_de_l_inventaire` (INV3, hors BNC ; amendée le 04/12/2026 : son refus en trésorerie, les empreintes d'INV2 et celle de `declarer_inventaire` à sa garde de fin, LIB-Q3) | `fad6f6b3` · 105 183 (`39e5c3f5` · 105 135 avant) | remplace `valider_exercice` (65df5e35…), `empreinte_exercice_forme_2`, `fichier_fige` (5e7016c0…) ; pose `inventaires_declares` | par l'outil | 13 ; avant tout autre remplaçant de `valider_exercice` (le filet de 261 ne le remplace pas) | `INVENTAIRE_PREVU`, `INVENTAIRE_EXPORTE` | INV8 | 71/71 (2 EN ATTENTE : 16), 25 sur 25 | 77/77, 26 sur 26 |
| 18 | `20261112210000_exercices_du_dossier` (EXD2) | `44335c3f` · 33 421 | pose `exercices` et l'extension `btree_gist` | par l'outil (aucun retrait ; l'en-tête ne le dit pas) | — | `EXERCICES_DECALES_PREVUS` | EXD3 (à écrire), EXD-Q1 à Q8 ; REPET6-Q1 (A) tranchée, ses deux lectures refusent en 42501 (04/12/2026) ; hors de REPET-Q3 | 70/70 ; son retour garde `btree_gist` (voulu) | 63/63 |
| 19 | `20261111241000_plan_depuis_la_balance` (PC6) — **en production le 04/12/2026 (294)**, collée, sous `20261204190000` | `6b6ed989` · 11 765 | remplace `enregistrer_a_nouveaux` | à coller | la levée de son drapeau et le déploiement | `PLAN_DEPUIS_LA_BALANCE_PREVU` | hors de REPET-Q3 | 26/26 | 26/26 |
| 19 ter c | **en production le 29/11/2026 (265)**, `20261129063258_consommations_de_l_assistant` (ASSIST-Q1, préparée sous 20261127232000) | `92731bb6` · 19 605 | pose `consommations_de_l_assistant` (sous RLS, sans policy permissive, aucun droit aux rôles de l'API), sa garde, `consommation_de_l_assistant(p_depuis)` ; la restrictive `deux_facteurs` quand 20 est déjà là | par l'outil | — ; avant ou après 20 (la restrictive posée par la boucle de 20, ou par elle) | `CONSOMMATION_TENUE_PAR_LA_FONCTION` (l'application et `agent-comptable`, levés dans le commit qui range le fichier ; la fonction déployée avant la fusion) | l'accord, avec le déploiement de `agent-comptable` ; ASSIST1-Q1 à Q3 ne changent pas son texte | 8/8 ; sa suppression 4/4 ; `validationExercice` 250/250 avec la ligne du contrôle 141 (249/250 sans) | 8/8 et 4/4 dans a, b et m |
| 19 quater | **en production le 29/11/2026 (266, collée)**, `20261128220000_remplacement_des_journees_assurance_maladie` (NOE4R-Q2, préparée sous 20261127215500) | `d578b16a` · 31 775 | pose `remplacements_assurance_maladie` (la trace), `remplacer_journees_assurance_maladie` ; épingle cinq fonctions à leur empreinte, dont celle de 19 ter | à coller (un `delete` dans le corps de sa fonction) | 19 ter (en production, 262 ; refusée sans elle) ; avant ou après 20 | `REMPLACEMENT_DES_JOURNEES_PREVU` | NOE4RQ2-Q1 à Q4 ; la lecture du client « Banque » présentée au cabinet | 35/35 ; sa suppression 7/7 | idem |
| 20 | `20261107160000_deux_facteurs_exiges` (C7) | `42141f44` · 33 327 | pose `exigences_deux_facteurs`, `retraits_deux_facteurs`, une restrictive `deux_facteurs` par table et sur le stockage, la pré-requête de PostgREST | à coller ; retour en deux temps, après les deux drapeaux baissés (l'en-tête du retour, L'ORDRE) | en dernier | `DEUX_FACTEURS_EXIGES_EN_BASE` (quatorze Edge Functions, redéployées) d'abord, puis `DEUX_FACTEURS_EXIGES_EXPORTE` | SEC2-Q1 : après le MVP | 42/42, 15 sur 15 | idem |
| — | `20261107120000_facture_internationale` (e7a) | `9ba1c647` · 82 246 | remplace `enregistrer_facture`, `garder_factures_validees` | à coller | — | `FACTURE_INTERNATIONALE_EXPORTEE` | **REPET-Q1 (B)** : rebasée à son collage, après le MVP | REFUSE (sa garde vise le corps d'`enregistrer_facture` d'`acomptes_des_devis`) | hors de la chaîne |

Seules, sur 261 (et déjà sur 259, les quatre du jour comprises), les 18 s'appliquent, une seconde application se refuse pour
chacune, leurs essais et ceux des tables partagées sont justes, `rls.sql` sans faute avec chacune, et chaque retour rend la
signature étendue d'avant elle (EXD2 garde `btree_gist`, voulu). NOE4R-Q2 se refuse sans NOE4R-Q1 (« appliquer d'abord
periode_des_imports_assurance_maladie »), et le retour de NOE4R-Q1 se refuse tant que NOE4R-Q2 est en base. Le candidat d'e7a du
14/11/2026 (hors du dépôt) vise encore le corps de la production : sur 261 et au bout de la chaîne d1, il s'applique, son essai
rend 44/44 et 12 mutations sur 12, seize essais des factures sont inchangés, son retour rend la signature d'avant.

Le 28/11/2026, les trois de 19 ter a à 19 ter c, seules sur 261 : chacune s'applique, une seconde application se refuse (« … déjà
en base »), son essai et ceux des tables partagées (`validationExercice`, `ouvertureEclatee`, `ouvertureSuivanteALaValidation`,
`paiementsAssuranceMaladie`, `ecrituresLibres`, `comptesBancaires`) sont justes, `rls.sql` sans faute (297 · 1 359 · 0 · 178 avec
19 ter a ou 19 ter b, qui n'y ont pas de bloc ; 300 · 1 370 · 0 · 180 avec 19 ter c, son bloc CO jugé), les 220 jeux d'essais
rendent ceux de 261 hors des attentes que leurs propres essais lèvent sur des verdicts justes (1, 2 et 3 jeux), et chaque retour
rend la signature étendue d'avant elle, `rls.sql` revenu à 297 · 1 359 · 0 · 178. Seule exception, corrigée : `validationExercice`
249/250 avec 19 ter c (ci-dessous). Ensemble, dans leurs six ordres : la même base au bout (signature étendue égale, données
comprises), `rls.sql` 300 · 1 370 · 0 · 180, leurs essais justes, leurs retours à rebours rendent 261.

## Ce que la répétition a trouvé, et corrigé

**Le 28/11/2026, le même défaut une seconde fois : le contrôle 141 n'attendait pas la garde du journal de consommation de
l'assistant.** Avec 19 ter c seule sur 261, `validationExercice.sql` rendait 249/250 : 85 gardes BEFORE … DELETE observées, 84
attendues — `consommations_de_l_assistant_garde`, préparée le même soir que le relevé de `gardesDeSuppressionAttendues.test.ts`,
sur une autre branche : le relevé était donc rouge (deux tests) une fois les deux réunies. Corrigé dans l'essai, seul, sous un
commit à part : la ligne comptée quand la table existe, sous la forme OBSERVÉE sur la réplique, `dossier` — la table a un
dossier, et la lecture que le contrôle reconnaît est celle de la mise à nul du dossier retiré ; la cascade d'un dossier qu'on
supprime passe bien (sa clé `on delete set null` en fait une mise à jour que la garde admet ; seule la cascade du cabinet
retire une ligne, admise aussi :
`consommationsDeLAssistantSuppression.sql`, étape 1) ; la table entre aussi dans le raccourci du contrôle. `validationExercice`
250/250 à 261 (84), avec 19 ter c (85), avec elle et 19 ter, 19 quater (86), et au bout de chaque chaîne ; SÛR au banc du leurre à
261 et avec 19 ter c. Gardé par `consommationDeLAssistant.test.ts` (la ligne, le raccourci, la forme de la garde) et par le relevé,
qui compte 110 gardes le 28/11/2026, dont 24 des préparées. Aucune des trois préparées n'a dérivé : aucune garde de tête qui
refuse à tort, aucun heurt de nom ni de rang, leurs empreintes inchangées.

**Un essai joué en production aurait viré au rouge au collage de NOE4R-Q2.** Le contrôle 141 de `validationExercice.sql` (« tout
déclencheur qui garde une suppression laisse passer la cascade d'un dossier qu'on supprime ») compare les gardes BEFORE … DELETE
de la base à une liste tenue à la main : la garde de la trace, `remplacements_assurance_maladie_garde`, de la forme « dossier »
(la cascade passe), n'y était pas — 85 gardes observées contre 84 attendues avec NOE4R-Q2 seule sur 259, 107 contre 106 au bout
de la chaîne. Ni la préparation de NOE4R-Q2 ni la répétition du matin ne rejouaient cet essai après elle. Corrigé dans l'essai
(une ligne comptée quand la table existe ; rien ne change sans elle) : 250/250 sur 259 et sur 261, avec NOE4R-Q1 et Q2, et au
bout de chaque chaîne ; SÛR au banc du leurre, sur 259, sur 261 et au bout de la chaîne. Gardé par
`remplacementDesJourneesAssuranceMaladie.test.ts` (la ligne et la forme de la garde), et par un relevé qui part de TOUT,
`gardesDeSuppressionAttendues.test.ts` : chaque déclencheur BEFORE … DELETE que l'export (migrations et socle) et les préparées
laissent en place — 109 le 27/11/2026, dont 23 des préparées — paraît dans l'essai sous la forme que le contrôle observe, hors
des deux gardes de la caisse que sa requête écarte ; des défauts plantés le prouvent ; il nomme la table de la trace et se range
donc parmi les lecteurs permis de `paiementsAssuranceMaladieSansSortie.test.ts`, sous sa raison. Aucune préparée n'a dérivé :
aucune garde de tête qui refuse à tort, aucun heurt de nom, aucune empreinte périmée (hors e7a, connue).

## Les ordres joués

Sur 261 (les 18 qui restent) :

| Chaîne | L'ordre | Migrations | `rls.sql` : lignes · vérifications · en faute · mutations | Essais (214 jeux) | Contrôles simulés : dérive · socle · inventaire |
| --- | --- | --- | --- | --- | --- |
| d1 | celui du tableau : 5 à 19, 19 ter, 19 quater, puis 20 | 279 | 350 · 1 708 · 0 · 222 sur 222, aucune EN ATTENTE | 180 identiques à 259 et 25 attentes levées sur des verdicts justes ; les essais de 13 à 16 et de 20 justes au lieu d'attendre leur migration | 279 `12842da3…` égale · 100 `3ccceb27…` égal · 4 329 `739a62bd…` égal |
| d2 | 19 ter et 19 quater d'abord, puis 5 à 19, puis 20 | 279 | 350 · 1 708 · 0 · 222 sur 222 | les 214 identiques à d1 | 279 `d6ee63aa…` égale · 100 · 4 329 |
| d3 | d1 sans NOE4R-Q2 (NOE4R-Q1 seule), puis NOE4R-Q2 au bout, après 20 | 278, puis 279 | 347 · 1 693 · 0 · 220 sur 220, RJ EN ATTENTE ; avec Q2 : 350 · 1 708 · 0 · 222 | identiques à d2 hors des deux essais de NOE4R-Q2, EN ATTENTE ; avec Q2 au bout : 35/35, 7/7, le contrôle 141 juste | 278 `51a8e273…` égale · 100 · 4 294 `432e1f23…` égal |
| d4 | la double authentification d'abord, puis 19 ter, 19 quater, puis 5 à 19 | 279 | 350 · 1 708 · 0 · 222 sur 222 | les 214 identiques à d2 | 279 `c290ecd1…` égale · 100 · 4 329 |
| n2 | 19 ter et 19 quater seules (la production à 263 de demain) | 263 | 299 · 1 372 · 0 · 180 sur 180, 13 EN ATTENTE (les seize) | 210 identiques à 261, 4 attentes levées | 263 `eff47f57…` égale · 85 `585debf7…` inchangé · 3 582 `ac470e3b…` égal |

Au bout de d1, d2, d4, et de d3 une fois NOE4R-Q2 posée, la base est la même : signature étendue égale, aux données de
`storage.buckets` près (la date de création du seau `documents-cabinet`). `restauration.sql` IDENTIQUE partout (110 tables à 261,
111 en n2, 127 en d3, 128 au bout des chaînes). Les retours, à rebours, rendent 261 sur chaque chaîne (`btree_gist` excepté) ;
`rls.sql` y revient à 296 · 1 358 · 0 · 178. Le banc du leurre : les neuf essais de la famille « apres » (B1, B2, B3b, B4, B7,
e6b, SECU4-Q1, NOE4R-Q1 et Q2) SÛRS sur la chaîne d1 entière ; `validationExercice` SÛR sur 261 et sur la chaîne.

Sur 259, avant les deux mises en production, les mêmes cinq ordres avec les 20 (SECU4-Q1 et MCBR-Q2 à leur place du tableau
d'alors, puis d'abord, puis seules avec NOE4R-Q1 et Q2) avaient rendu la même chose : 279 migrations, `rls.sql` 350 · 1 708 · 0 ·
222, les mêmes bases au bout, les mêmes contrôles (socle 100 `3ccceb27…`, inventaire 4 329 `739a62bd…`), et le seul défaut
ci-dessus ; MCBR-Q2 avant comme après INV3.

Sur 261, le 28/11/2026 (les 21 : les 18 et les trois d'après la répétition ; les versions des lignes d'historique suivent 261 dans
l'ordre de la chaîne, d'où des dérives propres à chaque ordre ; les deux essais qui se jouent sous les deux rôles comptent deux jeux) :

| Chaîne | L'ordre | Migrations | `rls.sql` : lignes · vérifications · en faute · mutations | Essais (220 jeux) | Contrôles simulés : dérive · socle · inventaire |
| --- | --- | --- | --- | --- | --- |
| d1 | celui d'hier, sans les trois : 5 à 19, 19 ter, 19 quater, puis 20 | 279 | 351 · 1 709 · 0 · 222 sur 222, 1 EN ATTENTE (le bloc CO) | 189 identiques à 261, 22 attentes levées sur des verdicts justes, les essais de 13 à 16 et de 20 justes au lieu de s'arrêter faute de leur migration | 279 égale · 100 `3ccceb27…` égal · 4 329 `739a62bd…` égal — ceux d'hier |
| a | les trois d'abord (19 ter a, b, c), puis d1 | 282 | 354 · 1 721 · 0 · 224 sur 224, aucune EN ATTENTE | 214 identiques à d1, 6 attentes levées (les essais des trois) | 282 égale · 100 `3ccceb27…` égal · 4 354 `fa931de8…` égal |
| b | d1, puis les trois, après 20 | 282 | 354 · 1 721 · 0 · 224 sur 224 | les 220 identiques à a | 282 égale · 100 · 4 354 `fa931de8…` |
| m | l'ordre du tableau, celui du collage recommandé : 19 ter, 19 ter a à c, 19 quater, 5 à 19, puis 20 | 282 | 354 · 1 721 · 0 · 224 sur 224 | les 220 identiques à a | 282 égale · 100 · 4 354 `fa931de8…` |
| n3 | 19 ter et les trois seules (la production à 265) | 265 | 300 · 1 370 · 0 · 180 sur 180, 14 EN ATTENTE (les seize) | 213 identiques à 261, 7 attentes levées | 265 égale · 85 `585debf7…` inchangé · 3 572 `6224d8e7…` égal |
| n4 | n3, puis 19 quater (266) | 266 | 303 · 1 384 · 0 · 182 sur 182, 13 EN ATTENTE | 210 identiques à 261, 10 attentes levées | 266 égale · 85 inchangé · 3 606 `2a7f6b1a…` égal |

Au bout de a, b et m, la base est la même : signature étendue égale, aux données de `storage.buckets` près (la date de création du
seau `documents-cabinet`) ; la restrictive `deux_facteurs` de `consommations_de_l_assistant` est la même, que la boucle de 20 l'ait
posée (a, m) ou la préparée elle-même (b). Le filet de MCBR2-Q2 juge comme seul, que 17 remplace `valider_exercice` avant lui (b)
ou après (a, m) : `banquePartageeALaValidation` 17/17 et 8 sur 8, `validationDeLInventaire` 77/77 et 26 sur 26, les filets de 258,
259 et 261 justes (`ouvertureEclatee` 41/41, `ouvertureSuivanteALaValidation` 13/13 et 5 sur 5). La règle de SECU4-Q2 reste la
dernière des gardes BEFORE de `pieces` et de `documents_divers` avec celles de 7, 8, 11 et 17 (`niPieceNiDocumentNeChangeDeDossier`
16/16), et les essais de ces quatre préparées gardent leurs mots (aucun ne déplace une pièce que rien ne cite). `restauration.sql`
IDENTIQUE partout (110 tables à 261 et en n3, 111 en n4, 128 au bout de d1, a, b et m : la table du journal est du cabinet, hors
de la sauvegarde d'un dossier). Les retours, à rebours, rendent 261 sur chaque chaîne (`btree_gist` excepté, voulu), `rls.sql` y
revient à 297 · 1 359 · 0 · 178 ; en n3 et n4, la signature d'avant entière. Le banc du leurre : `validationExercice`,
`niPieceNiDocumentNeChangeDeDossier` et `consommationsDeLAssistant` SÛRS au bout de m et de n3 (et `periodeDesImportsAssuranceMaladie`
en n3), `validationExercice` SÛR à 261 et avec 19 ter c seule.

## L'ordre de collage recommandé (la production à 264)

L'ordre d'aujourd'hui : « L'ordre de collage à 284 », en tête. Celui-ci, du 28/11/2026, reste pour son récit.

Le 28/11/2026, sur une copie de `replique_227` portée à 264 par l'export, chacune des 18 qui restent SEULE, après ses seules
dépendances déclarées (la colonne « Après ») : elle s'applique, et une seconde application se refuse — par sa garde de tête, ou
pour e6b, qui n'en a pas, par sa colonne déjà là ; 20 après le talon de la réplique (`auth.mfa_factors`, `auth.sessions`,
`authenticator`), ses 123 restrictives posées ; e7a refuse (REPET-Q1 (B)) ; et `honoraires_restaures_avant_la_designation`
(HR-Q1, préparée le 28/11/2026, hors du tableau : elle ne remplace que les deux gardes de LM7 et LM8) s'applique aussi ; elle
est en production depuis le 29/11/2026 (267, par l'outil, HR-Q1-migration (A)), rangée dans l'export sous sa version. 19 quater
seule sur 264 (sa garde exige le corps que 262 a posé, `a7ebd230…`) : son essai 35/35, sa suppression 7/7, `validationExercice`
250/250, `paiementsAssuranceMaladie` 66/66 et `periodeDesImportsAssuranceMaladie` 11/11.

1. **`consommations_de_l_assistant`** (19 ter c), par l'outil, avant 19 quater et les seize (REPET4-Q1 (A)), avec son commit —
   le fichier rangé dans l'export sous sa version, `CONSOMMATION_TENUE_PAR_LA_FONCTION` levé dans l'application et dans
   `agent-comptable` — et la fonction déployée depuis ce commit avant sa fusion. Après elle (265) : socle 85 `585debf7…` inchangé,
   inventaire 3 572 `6224d8e7…` (dix-huit objets de plus) ; à rejouer en production : `consommationsDeLAssistant` (8/8),
   `validationExercice` (250/250, la ligne du contrôle 141 comptée) et `rls.sql` (le bloc CO) ;
   `consommationsDeLAssistantSuppression` sur une réplique seulement.
2. **`remplacement_des_journees_assurance_maladie`** (19 quater) — collée par le cabinet le 29/11/2026 sous `20261128220000` (266),
   le fichier rangé dans l'export, `REMPLACEMENT_DES_JOURNEES_PREVU` levé ; la dérive de l'export `e9c37210…` sur 266 fichiers. Prévue : à coller, quand NOE4RQ2-Q1 à Q4 sont tranchées, avec dans le
   même commit `REMPLACEMENT_DES_JOURNEES_PREVU` levé et la trace au plan de sauvegarde ; avant ou après 20 (sa restrictive se pose
   sous condition, d3), avant ou après 19 ter c. Après elle seule (265) : socle 85, inventaire 3 588 `f52ea8bf…` ; après 19 ter c
   et elle (266) : 3 606 `2a7f6b1a…` ; `validationExercice` 250/250 grâce aux lignes du contrôle 141.
3. **Puis les seize**, dans l'ordre du tableau, chacune quand ce qui la retient est levé : B1 (5) d'abord, qui retient 6 à 10 ;
   13, 16 et 17 ensemble (INV8) ; 18 et 19 hors de REPET-Q3. **20 en dernier**, après le MVP (SEC2-Q1).
4. **e7a** rebasée à son collage (REPET-Q1 (B)), après le MVP.

**Les six préparées du 02/12/2026** entrent au tableau (`outils/preparees/tableau.json`), sans « Après » sauf 23 (après 22), statut
« à répéter » ; l'ordre de la chaîne devient 5 à 19, 21, 22, 23, 25, 24, 26, puis 20 :

| Ordre | Préparée | Fichier |
| --- | --- | --- |
| 21 | FACT2 | `20261202100000_montants_et_taux_a_la_validation` |
| 22 | CATDOS | `20261202120000_citations_dans_leur_dossier` |
| 23 | CATDOS2 | `20261202140000_citations_entre_dossiers` (après 22) |
| 25 | EDGE | `20261202150000_lectures_directes_et_receptions_reservees` |
| 24 | FACT3 | `20261202160000_signe_et_chronologie_a_la_validation` |
| 26 | NEUF1 | `logos_des_cabinets_sans_listage` — EN PRODUCTION depuis le 03/12/2026 (283, collée) |

**Le 03/12/2026**, sur l'accord du cabinet, 21, 24, 22, 23 et 25 sont en production par l'outil (278 à 282 : `20261203072427`,
`20261203072507`, `20261203072733`, `20261203072917`, `20261203073025`), rangées dans `supabase/schema/` et sorties du tableau ; l'ordre de la
chaîne redevient 5 à 19, 26, puis 20. NEUF1 (26) est collée le même jour (283), puis `premiere_annee_tenue` (NEUF3-Q3, ligne 21 le temps
d'une journée) appliquée par l'outil (284) : toutes deux sorties du tableau, la chaîne redevient 5 à 19, puis 20 (« La répétition refaite à
284 », en tête).

Ce qu'était l'ordre à 261 : 19 ter d'abord (262), puis les trois de 19 ter a à c (dont 263 et 264), puis 19 quater — les deux
premiers pas sont faits ; 19 ter a avant 6 et 7 aussi (la réponse à une demande, le paiement déclaré et la pièce vue ne
vérifient le dossier de leur pièce qu'à leur insertion : sans la règle, la pièce changerait encore de dossier — sondé au bout de
d1 ; au bout de m, le refus de 19 ter a, 23514), désormais acquis.

**Au collage**, le socle se régénère au collage de 13, 14 et 15 (la ligne du brouillon, et un index chacune) et de 20 (douze
restrictives sur les tables du socle) : 85 → 100 au bout de la chaîne, `3ccceb27…` — une instruction remplacée
(`create table public.ecritures_brouillon`), seize neuves ; sans lui, l'inventaire des fichiers compte 24 objets de moins que la
base (4 305 contre 4 329 sans les trois, 4 330 contre 4 354 avec elles). Ni 19 ter, ni 19 quater, ni les trois de 19 ter a à c ne le
touchent. L'inventaire ne nomme que des objets : la version des lignes d'historique n'y change rien.

## Ce qui reste retenu par une question

- **B1-Q1**, « Oui, après C4a » (l'accord relayé le 03/12/2026) : B1, B2, B4, B7 et LM6 en production le même jour (285 à 289) ;
  B3b (10) collée par le cabinet le 04/12/2026 (290).
- **REPET6-Q1**, tranchée (A) le 04/12/2026, « refuser comme toute fonction d'un dossier » : les deux lectures d'EXD2 refusent en
  42501 (`seules 18` : `exercicesDuDossier` 70/70, `fonctionsDuDossierParDAutres` 524 appels, 0 en faute, 131 fonctions) ; 18 reste
  retenue par EXD3.
- **REPET-Q1 (B)** : e7a se rebase à son collage, après le MVP.
- **NOE4RQ2-Q1 à Q4** (19 quater) ; **SEC2-Q1** (20, après le MVP) ; **INV8** (13, 16, 17) ; **E6Q8-Q1** (12) ; **EXD-Q1 à Q8** et
  EXD3 (18) ; l'accord pour 11, 14 et 15 ; 18 et 19 hors de REPET-Q3 (B).
- **19 quater** : collée par le cabinet le 29/11/2026 (266), le fichier rangé dans l'export, `REMPLACEMENT_DES_JOURNEES_PREVU` levé ;
  restent les essais et `rls.sql` rejoués en production.
- **19 ter c** : accordée le 28/11/2026 (ASSISTQ1-migration (A)), appliquée par l'outil le 29/11/2026, le fichier rangé dans l'export, les
  deux drapeaux levés, `agent-comptable` redéployée (ASSIST1-Q1 à Q3 n'ont pas changé son texte).
- **`honoraires_restaures_avant_la_designation`** (HR-Q1, hors du tableau) : accordée le 29/11/2026 (HR-Q1-migration (A)),
  appliquée par l'outil le même jour (267), le fichier rangé dans l'export, `HONORAIRES_RESTAURES_AVANT_LA_DESIGNATION_PREVUS` levé ;
  restent `honorairesRestaures` et `depotDesHonoraires` rejoués sur une réplique portée à 267.
- **`un_jour_de_forfait_pour_toute_la_chaine`** (LM7R-Q1, hors du tableau) et **`sauvegardes_telechargees`** (SAUVQ1-Q1, ci-dessous) :
  accordées le 29/11/2026 (LM7RQ1-migration et SAUVQ1-migration (A)), appliquées par l'outil le même jour (268 sous `20261129140202`,
  269 sous `20261129140356`), les fichiers rangés dans l'export sous leur version, textes inchangés,
  `UN_JOUR_POUR_TOUTE_LA_CHAINE_EN_BASE` et `SAUVEGARDES_TELECHARGEES_PREVUES` levés ; restent `honorairesDeLaChaine` et
  `sauvegardesTelechargees` rejoués sur une réplique portée à 269.
- **`purges_de_minimisation`** (RGPD5-Q1 et Q2) et **`version_tenue_par_la_base`** (VERS-Q1), ci-dessous : la première collée par le
  cabinet le 29/11/2026 (270, sous `20261129160000`), la seconde appliquée par l'outil le 30/11/2026 (271, sous `20261130082310`),
  les fichiers rangés dans l'export sous leur version, textes inchangés ; `PURGES_DE_MINIMISATION_PREVUES` levé avec l'écran des deux
  purges (l'onglet Informations), `VERSION_TENUE_PAR_LA_BASE_PREVUE` levé (`updated_at` aux types de `dossiers` et d'`emprunts`) ;
  puis **`message_de_l_import_apres_la_purge`** (RGPD5Q1-Q1), appliquée par l'outil le 30/11/2026 (272, sous `20261130090136`,
  RGPD5Q1-migration (A)), rangée de même, `MESSAGE_DE_L_IMPORT_APRES_LA_PURGE_EN_BASE` levé ; restent `purgesDeMinimisationSuppression`,
  `facturesAssuranceMaladie` et `versionTenueParLaBase` rejoués sur une réplique portée à 272.
- Tranchées le 28/11/2026, toutes (A) : **REPET3-Q1** (19 ter maintenant), **REPET4-Q1** (les trois de 19 ter a à c après 19 ter,
  avant 19 quater et les seize), **NOE4R-migrations**, **SECU4Q2-migration** et **MCBR2Q2-migration** — 19 ter, 19 ter a et
  19 ter b en production le soir même (262 à 264).

## Les répétitions d'avant (27/11/2026)

**Le matin, à 254 puis à 255** (OPT6, `frontiere_de_la_tenue`, appliquée en production pendant la répétition) : 21 des 22 d'alors
s'appliquaient seules et en chaîne (275 migrations ; `rls.sql` 346 · 1 692 · 0 · 220 sur 220), e7a refusait ; trois essais repris
(`sousDossierDansSonDossier`, et EL-F1, CP-F2 qui ignoraient les déclencheurs d'OPT6). Puis, sur l'accord du cabinet
(REPET2-Q1 (A)), les quatre premières lignes d'alors sont passées en production et sorties du tableau :
`compte_propre_hors_des_exercices_valides` (256), `sous_dossier_dans_son_dossier` (257), puis MCB5g, `ouverture_eclatee_par_compte`
(258, collée) et `ouverture_eclatee_a_la_validation` (259). **Le soir**, quatre préparées de plus, chacune éprouvée seule sur 259 —
SECU4-Q1 (la relecture adverse de sécurité des migrations 218 à 259), MCBR-Q2, NOE4R-Q1 et NOE4R-Q2 — puis la répétition
ci-dessus, pendant laquelle SECU4-Q1 (260) et MCBR-Q2 (261) sont passées en production.

## Les trois préparées d'après la répétition (27/11/2026 au soir)

Écrites pendant la répétition à 261 et jouées seules ce soir-là, elles sont entrées au tableau le 28/11/2026 (19 ter a à c), après
leur répétition seules, ensemble et en chaîne (ci-dessus). Leur récit : HISTORIQUE.md, « 27/11/2026 — SECU4-Q2 ET MCBR2-Q2 » et
« 27/11/2026 — ASSIST-Q1 : LE JOURNAL DE CONSOMMATION DE L'ASSISTANT (PRÉPARÉE, PAS APPLIQUÉE) » ; celui de leur répétition :
« 28/11/2026 — LES TROIS PRÉPARÉES D'APRÈS LA RÉPÉTITION, RÉPÉTÉES SEULES ET EN CHAÎNE ».

## Ajout du 29/11/2026 : trois préparées de plus (VERS-Q1, SAUVQ1-Q1, RGPD5-Q1 et Q2)

Éprouvées sur une copie de `replique_227` portée à la production du jour (267, HR-Q1 comprise), chacune seule, puis les trois en
chaîne ; chacune refuse une seconde application, son retour la défait et la laisse se réappliquer, son essai rend « EN ATTENTE »
sans elle. Aucune ne dépend d'une autre préparée ni n'en remplace une fonction : elles se collent dans n'importe quel ordre.

| Préparée | Décision | md5 (sans saut final) | Octets | Voie | Inventaire après elle seule | Essai (réplique) |
|---|---|---|---|---|---|---|
| `20261129123000_version_tenue_par_la_base` — **en production le 30/11/2026 (271)**, sous `20261130082310` | VERS-Q1 (A) | `b3c4eabd2924a6337acd0daadc0f02ba` | 10662 | outil | 3 614 `29d809a3…` | `versionTenueParLaBase.sql`, 13 verdicts |
| `20261129121000_sauvegardes_telechargees` — **en production le 29/11/2026 (269)**, sous `20261129140356` | SAUVQ1-Q1 (A) | `2f9b22bbde303a75c3537141ee16c456` | 11108 | outil | 3 618 `014cb3b5…` | `sauvegardesTelechargees.sql`, 15 verdicts |
| `20261129122000_purges_de_minimisation` — **en production le 29/11/2026 (270)**, sous `20261129160000` | RGPD5-Q1, Q2 (A) | `dca9826d0857e6785a1fd757e5b3aeef` | 14489 | à coller (`delete`) | 3 612 `840e2ecc…` | `purgesDeMinimisationSuppression.sql`, 16 verdicts |

Les trois en chaîne (l'ordre n'y change rien : aucune ne retire un objet) : 3 632 objets, `e7629a93f11374d741d29c0d77294ffa` (départ : 3 606, `2a7f6b1a…`).
Leurs retours : `retour/20261129123100_…`, `…121100_…`, `…122100_…` (les deux premiers retirent des colonnes ou une table : à coller,
avec l'accord du cabinet). L'ordre de collage proposé : `version_tenue_par_la_base`, puis `sauvegardes_telechargees` (l'outil), puis
`purges_de_minimisation` (collée) ; chaque drapeau se lève dans le commit qui range son fichier dans l'export.

## Ajout du 29/11/2026 (soir) : RGPD5Q1-Q1, le message de l'import du facturé après la purge

Éprouvée sur une copie de `replique_227` portée à 269 (l'export, puis `un_jour_de_forfait_pour_toute_la_chaine` et
`sauvegardes_telechargees`) : seule, puis avant et après `purges_de_minimisation` ; elle refuse une seconde application, son retour
rend le corps de BOR3 et son commentaire (la signature de 269) et la laisse se réappliquer. Elle ne remplace que le texte d'un refus de
`importer_factures_assurance_maladie`, que la purge n'appelle ni ne vérifie : elle se colle dans l'un ou l'autre ordre avec elle, de
préférence dans la même séance (son message nomme la purge). Récit : HISTORIQUE.md, « 29/11/2026 — RGPD5Q1-Q1 : LE MESSAGE DE L'IMPORT
DU FACTURÉ APRÈS LA PURGE DES EMPREINTES ».

| Préparée | Décision | md5 (sans saut final) | Octets | Voie | Inventaire après elle seule | Essai (réplique) |
|---|---|---|---|---|---|---|
| `20261129124000_message_de_l_import_apres_la_purge` — **en production le 30/11/2026 (272)**, sous `20261130090136` | RGPD5Q1-Q1 (A) | `c9e690fb83de121b101c30236cc0729c` | 13562 | outil | 3 618 `014cb3b5…` (inchangé) | `facturesAssuranceMaladie.sql` 72 ; `purgesDeMinimisationSuppression.sql` 19, avec la purge |

Son retour : `retour/20261129124100_…` (par l'outil : une fonction se remplace).

## Ajout du 30/11/2026 : RETVERS-Q1, la version tenue des repères de l'Estimation et du prévisionnel

Éprouvée sur une copie de `replique_272` (la production du jour, 272) : elle s'applique seule, refuse une seconde application, son
retour la défait (dérive, socle et inventaire de 272 rendus) et la laisse se réappliquer ; son essai rend « EN ATTENTE » sans elle.
Elle exige `tenir_la_version()` de VERS-Q1 (271), au corps de l'export. Aucune autre préparée ne nomme ses trois tables (relevé au
texte) ; elle n'a pas été répétée en chaîne avec elles. Récit : HISTORIQUE.md, « 30/11/2026 — RETVERS-Q1 : LA VERSION TENUE DES
REPÈRES ET DU PRÉVISIONNEL (PRÉPARÉE, PAS APPLIQUÉE) ».

| Préparée | Décision | md5 (sans saut final) | Octets | Voie | Inventaire après elle seule | Essai (réplique) |
|---|---|---|---|---|---|---|
| `20261130150000_version_tenue_des_reperes_et_du_previsionnel` — **en production le 30/11/2026 (273)**, sous `20261130191628` | RETVERS-Q1 (A) | `8bb5915cde18677d51a72434e9d0afa8` | 13316 | outil | 3 637 `c1ce4a1c…` | `versionDesReperes.sql`, 14 verdicts |

Son retour : `retour/20261130150100_…` (il retire deux colonnes : à coller, avec l'accord du cabinet). Au rangement, le socle se
régénère : `references_annuelles` et `references_postes_annuels` y prennent `updated_at` (85 instructions, `5e5d02c4…`).
En production le 30/11/2026 (273, par l'outil, RETVERS-migration (A)), texte inchangé, rangée dans `supabase/schema/` sous
`20261130191628`, `VERSION_DES_REPERES_PREVUE` levé ; dérive 273 `7adb0d2a…`, socle 85 `5e5d02c4…`, inventaire 3 637 `c1ce4a1c…`,
égaux sur une copie de la réplique portée à 273 (`replique_273`, gardée) et au rejeu de l'export dans une grappe neuve. Le reste
du tableau : 19 préparées.
## Ajout du 30/11/2026 : LM7RR-Q1, l'avenant dit ce que chacun de ses forfaits continue

Tranchée (A) sur la recommandation, en autonomie, à la demande du cabinet du 30/11/2026. Éprouvée sur une copie de `replique_272`
(la production du jour, ses trois contrôles égaux aux fichiers : dérive 272 `ffea50a5…`, socle 85 `585debf7…`, inventaire 3 632
`e7629a93…`) : elle s'applique, une seconde application se refuse, son essai `honorairesDeLaChaine.sql` rend 50/50 (12/12, la seconde
partie EN ATTENTE, sans elle) et treize mutations sur treize mordent ; `rls.sql` 303 lignes · 1 392 vérifications · 0 en faute · 182
mutations sur 182 · 13 EN ATTENTE, avec et sans elle ; `restauration.sql` IDENTIQUE, 111 tables ; des 181 autres jeux d'essais (ces
deux-là, la signature, l'inventaire et le socle à part), 180 rendent la même sortie avec et sans elle, `honorairesDeLaChaine` son attente levée ; une batterie tirée d'une graine fixe
(1 186 versions au hasard, branches comprises, 15 748 paires de forfaits) : la relation du module égale à celle de la base sur chaque
paire. Avec B1 et LM6 (amendée) : `lettresDuClient.sql` 25/25 (la clé ne sort pas ; LM6 d'avant la laisse sortir, le contrôle 25
mord). Son retour rend la signature de 272 (`signature.sql`, ses neuf familles) et la laisse se réappliquer ; il se refuse tant qu'une lettre
déclare une continuation. Elle remplace la garde des liens au corps de 268 (`55c6c5f7…`) et la forme des honoraires au corps de LM4
(`01934c5a…`), toutes deux vérifiées en tête : elle se colle après 268, dans n'importe quel ordre avec les autres préparées (aucune
ne touche ces deux corps), avant ou après LM6.

| Préparée | Décision | md5 (sans saut final) | Caractères | Voie | Inventaire après elle seule | Essai (réplique) |
|---|---|---|---|---|---|---|
| `20261130170000_continuation_des_forfaits` — **en production le 01/12/2026 (274)**, sous `20261201074947` | LM7RR-Q1 (A) ; LM7RR-migration (A), le 01/12/2026 | `9e694ba1cc9902829c51c822e8a83d28` | 25 325 | outil | 3 635 `1a42bc56c8b128bbb727e5edf90e4f29` (trois objets de plus : `forfaits_relies`, `garder_continuation_des_forfaits`, son déclencheur) | `honorairesDeLaChaine.sql` 50 ; `honorairesRestaures.sql` 14 ; `lettresDuClient.sql` 25, avec B1 et LM6 |

Son retour : `retour/20261130150100_…` (`3ca0d8a7a5c0e74d38f5f10f573b6cca`, à coller : il retire le déclencheur et deux fonctions).
`CONTINUATION_DES_FORFAITS_PREVUE` se lève dans le commit qui range son fichier dans l'export ; la dérive dépendra de sa version
d'application (sous `20261130150000`, simulée : 273 `54d66dc3…`).
En production le 01/12/2026 (274, par l'outil, LM7RR-migration (A)), texte inchangé, rangée dans `supabase/schema/` sous
`20261201074947`, `CONTINUATION_DES_FORFAITS_PREVUE` levé ; dérive 274 `56a7d195…`, socle 85 `5e5d02c4…` (inchangé), inventaire
3 640 `98e0feea…` (les trois objets de plus), égaux sur une copie de `replique_273` portée à 274 (`replique_274`, gardée) et au
rejeu de l'export dans une grappe neuve ; `honorairesDeLaChaine.sql` 50/50, `honorairesFactures.sql` 75/75, `honorairesRestaures.sql`
14/14, `lettresDeMission.sql` 62/62, `rls.sql` 303 · 1 392 · 0 · 182 sur 182 · 13 EN ATTENTE, `restauration.sql` IDENTIQUE. LM6
(amendée) s'applique encore, après B1, sur 274 (ses gardes de tête acceptées, la base portant les corps de 274 : `346c5b3d…`,
`c6b85fdf…`). Le reste du tableau : 18 préparées.
## Ajout du 30/11/2026 : NOEAM-Q1, l'identique d'une année validée passé

NOEAM-Q1 (A), sur la recommandation, en autonomie (le cabinet l'a demandé le 30/11/2026) ; à appliquer sur son accord (la fiche
« NOEAM-migration »). Elle remplace les deux fonctions qui jugent l'exercice validé, `importer_paiements_assurance_maladie` (262,
`a7ebd230…`) et `remplacer_journees_assurance_maladie` (266, `cb3ec980…`), par leurs corps de production au seul filtre près :
l'exercice validé ne se juge plus que sur les paiements que la base ne passe pas (absents, ou à d'autres chiffres) ; un paiement
déjà en base aux mêmes chiffres est passé, quelle que soit son année. Aucune autre préparée ne remplace ces deux fonctions ni n'en
vérifie le corps : elle se colle seule, avant ou après les seize du tableau ; son retour se joue avant ceux de NOE4R-Q2 et de
NOE4R-Q1 (leurs gardes exigent les corps qu'il rend). Éprouvée sur une copie de `replique_272` : seule, seconde application
refusée, retour (la signature d'avant rendue, commentaires compris), réapplication ; ses deux essais justes avant (la règle
d'hier) et après (la nouvelle), seize mutations sur seize qui mordent ; `rls.sql` 485 · 1 392 · 0 · 182 sur 182, 13 EN ATTENTE,
inchangé ; `restauration.sql` IDENTIQUE (111 tables, 20 lignes) ; banc du leurre SÛR sur les deux états. Récit : HISTORIQUE.md,
« 30/11/2026 — NOEAM-Q1 : L'IDENTIQUE D'UNE ANNÉE VALIDÉE PASSÉ (PRÉPARÉE, PAS APPLIQUÉE) ».

| Préparée | Décision | md5 (sans saut final) | Octets | Voie | Inventaire après elle seule | Essai (réplique) |
|---|---|---|---|---|---|---|
| `20261130160000_paiements_identiques_dans_un_exercice_valide` — **en production le 01/12/2026 (275)**, collée, sous sa version | NOEAM-Q1 (A) ; NOEAM-migration (A), le 01/12/2026 | `0836d0bde9905de5475678a775b82122` | 28630 | à coller (le `delete` du remplacement, d'hier) | 3 632 `e7629a93…` (inchangé) ; dérive 273 `0827d7f6…` | `periodeDesImportsAssuranceMaladie.sql` 22 ; `remplacementDesJourneesAssuranceMaladie.sql` 43 |

Son retour : `retour/20261130160100_…` (à coller : il rend le corps du remplacement, et son `delete`).
Collée par le cabinet le 01/12/2026 (275, NOEAM-migration (A)), APRÈS `continuation_des_forfaits` (274) mais sous sa version de
préparation, antérieure : texte inchangé, rangée dans `supabase/schema/` sous `20261130160000` ; ses deux corps en production
`d47f7690…` (import) et `b6a2f01c…` (remplacement). Dérive 275 `055fd4cb…`, socle 85 `5e5d02c4…`, inventaire 3 640 `98e0feea…`
(inchangés par elle), égaux sur une copie portée à 275 dans l'ordre de la production (`replique_275`, gardée) et au rejeu de l'export
(ordre des versions) dans une grappe neuve, `signature.sql` égal ; `periodeDesImportsAssuranceMaladie.sql` 22/22,
`remplacementDesJourneesAssuranceMaladie.sql` 43/43, `paiementsAssuranceMaladie.sql` 66/66, `rls.sql` et `restauration.sql` inchangés.
Le reste du tableau : 17 préparées.
## Ajout du 01/12/2026 : DEPOT-CLIENT-Q1, le client retire son orphelin

DEPOT-CLIENT-Q1 (A), tranchée par le cabinet le 01/12/2026 ; à appliquer sur son accord (la fiche « DEPOT-CLIENT-migration ») : elle
ÉLARGIT un droit du client. Elle pose une fonction `security definer` (`fichier_designe` : une ligne de pièce ou de document désigne-t-elle
ce chemin ? nul à qui ne lit pas le dossier) et une policy permissive de suppression sur le seau `pieces`
(`pieces_storage_orphelin_du_deposant` : la forme exacte du chemin du dépôt du client, son propriétaire `owner_id`, un membre du
dossier, créé depuis moins d'un quart d'heure, qu'aucune ligne ne désigne) ; aucune table, aucune autre fonction ni policy touchée.
Elle ne remplace aucun corps ; elle épingle `admin_du_dossier` et `is_super_admin` (qu'aucune préparée ne remplace) et la surface de
suppression du seau d'INAL1 (`pieces_storage_delete` seule) : elle se colle seule, dans n'importe quel ordre avec les seize du tableau,
la restrictive de 20 la couvrant posée avant ou après. Éprouvée sur une copie de `replique_273` (dérive 273 `7adb0d2a…`, socle 85
`5e5d02c4…`, inventaire 3 637 `c1ce4a1c…`, égaux aux fichiers) : elle s'applique, une seconde application se refuse ; son essai rend
29 contrôles justes et 8 mutations sur 8 (sans elle, sa ligne 0 rejoue le défaut : zéro ligne retirée, aucune erreur) ; `rls.sql`
492 · 1 397 · 0 en faute · 184 mutations sur 184 · 13 EN ATTENTE (486 · 1 393 · 0 · 182 · 14 sans elle, le bloc OD attendant) ;
`restauration.sql` IDENTIQUE (111 tables, 20 lignes) ; des 188 jeux d'essais, 183 rendent la même sortie avec et sans elle (les valeurs
tirées au hasard ramenées), `parametresFacturation` à l'heure près, et quatre changent comme attendu (son essai, `rls.sql`,
`signature.sql` : une fonction de plus, l'inventaire : deux objets de plus) ; banc du leurre : `rls` SÛR. Son retour rend la signature et
l'inventaire de 273 et la laisse se réappliquer. Récit : HISTORIQUE.md, « 01/12/2026 — DEPOT-CLIENT-Q1 : LE CLIENT RETIRE SON ORPHELIN
(PRÉPARÉE, PAS APPLIQUÉE) ».

| Préparée | Décision | md5 (sans saut final) | Caractères | Voie | Inventaire après elle seule | Essai (réplique) |
|---|---|---|---|---|---|---|
| `20261201143000_orphelin_du_depot_du_client` — **en production le 01/12/2026 (276)**, collée, sous sa version | DEPOT-CLIENT-Q1 (A) ; DEPOT-CLIENT-migration (A), le 01/12/2026 | `46c486527eadd227f74d7e836e22f338` | 21 732 | à coller (`for delete`) | 3 639 `fb92ae67…` (deux objets de plus : `fichier_designe`, la policy) ; dérive 274 `67d9e1a7…` sous sa version | `depotOrphelinDuClient.sql` 37 (29 contrôles, 8 mutations) |

Son retour : `retour/20261201143100_…` (`1cf5bb51c42a833bc692618ef4be8582`, à coller : il retire la policy et la fonction). Aucun
drapeau : l'écran du client (`lib/depot.ts`) lit déjà ce que le stockage a retiré et dit le fichier resté, avec ou sans elle.
Collée par le cabinet le 01/12/2026 (276, DEPOT-CLIENT-migration (A)) sous sa version `20261201143000` : texte inchangé, rangée dans
`supabase/schema/` ; le corps de `fichier_designe` en production `37dd5e62…`, la policy posée. Dérive 276 `9f9e1a4b…`, socle 85
`5e5d02c4…` (inchangé), inventaire 3 642 `fde6e373…` (3 640 + la fonction et la policy), égaux sur une copie de `replique_275`
portée à 276 (`replique_276`, gardée) ; `signature.sql` (fonctions 446, une de plus ; les huit autres familles inchangées),
`depotOrphelinDuClient.sql` 29 justes et 8 mutations sur 8 (en une transaction, `-1`), `rls.sql` 308 · 1 397 · 0 · 184 sur 184 ·
13 EN ATTENTE (le bloc OD jugé), `restauration.sql` IDENTIQUE. Reste l'essai manuel du retrait par l'API (RGPD.md §8.6). Le reste du
tableau : 18 préparées.
## Ajout du 01/12/2026 : ODA-Q1, une transmission d'ailleurs se dit introuvable

ODA-Q1 (A), sur la recommandation, en autonomie (le cabinet l'a demandé le 30/11/2026) ; à appliquer sur son accord (la fiche
« ODA-migration »). Elle remplace `abandonner_transmission` au corps de `ventes_du_client` (`ef3d14ae…`, vérifié en tête) par le
même corps, à la seule recherche près : la transmission se cherche sous le droit (`gere_les_ventes`, sur son dossier), et le refus
d'accès qui suivait tombe ; une transmission d'un dossier que l'appelant ne gère pas répond comme un identifiant inexistant
(« Transmission introuvable. », P0002) et ne se verrouille pas. Aucune autre préparée ne remplace cette fonction ni n'en vérifie le
corps : elle s'applique seule, avant ou après les dix-sept du tableau. Éprouvée sur une copie de `replique_275` : seule, seconde
application refusée, corps muté d'un caractère refusé, retour (la signature de 275 rendue), réapplication ; `objetsDAilleurs.sql`
sans faute connue (103 prouvés), `abandonTransmission.sql` 13/13 et `ventesClient.sql` 90/90 dans les deux états, `rls.sql` 303 ·
1 392 · 0 · 182 sur 182 · 13 EN ATTENTE inchangé, banc du leurre SÛR, l'épreuve des deux sessions (P0002 sans attendre, contre
55P03 au bout du `lock_timeout` avant elle). Récit : HISTORIQUE.md, « 01/12/2026 — ODA-Q1 : UNE TRANSMISSION D'AILLEURS SE DIT
INTROUVABLE (PRÉPARÉE, PAS APPLIQUÉE) ».

| Préparée | Décision | md5 (sans saut final) | Caractères | Voie | Inventaire après elle seule | Essai (réplique) |
|---|---|---|---|---|---|---|
| `20261201110000_transmission_d_ailleurs_introuvable` — **en production le 01/12/2026 (277)**, par l'outil, sous la version `20261201152235` | ODA-Q1 (A) ; ODA-migration (A), le 01/12/2026 | `b68e3c43ab1dbbac76e4e1cbf4b93f9b` | 10 612 | outil | 3 640 `98e0feea…` (inchangé) ; dérive simulée 276 `01c09c2a…` | `objetsDAilleurs.sql` 147 couples, 0 faute connue ; `abandonTransmission.sql` 13 ; `ventesClient.sql` 90 |

Son retour : `retour/20261201110100_…` (`af56726b7029109ee5e7541d559eb797`, par l'outil : il rend le corps et le commentaire de
production). Aucun drapeau. Le reste du tableau : 18 préparées.
Appliquée par l'outil le 01/12/2026 (277, ODA-migration (A)) sous la version `20261201152235` : texte inchangé, rangée dans
`supabase/schema/` ; l'empreinte de l'historique `b68e3c43…` (fins de ligne ramenées), le corps d'`abandonner_transmission` en
production `490a58e2…`. Dérive 277 `cfbac72a…`, socle 85 `5e5d02c4…` et inventaire 3 642 `fde6e373…` (tous deux inchangés : un corps
remplacé), égaux sur une copie de `replique_276` portée à 277 (`replique_277`, gardée) ; `objetsDAilleurs.sql` 147 couples, 0 en faute,
0 faute connue, 103 prouvés ; `abandonTransmission.sql` 13/13 ; `ventesClient.sql` 90 verdicts, 0 en faute. Son retour reste dans
`supabase/preparees/retour/`. Le reste du tableau : 17 préparées.

## Ajout du 01/01/2027 : la 101, son drapeau levé dans le commit qui la range (prep-101#1)

La 101 (`regles_du_cabinet_avec_lui`, REGLESCAB, à coller sur l'accord du cabinet) fait partir en cascade avec un cabinet ses règles
apprises « pour tout le cabinet ». La confirmation de « Supprimer ce cabinet » (`SuperAdminPage`, `phraseDesReglesDuCabinet`) les dit
selon `REGLES_PARTENT_AVEC_LE_CABINET_EN_BASE` : baissé, « … le retiennent encore en base : … la suppression est refusée » ; levé,
« Partent aussi avec lui, sans retour : … ». Rien ne forçait sa levée : la 101 collée, le drapeau baissé, la confirmation annonçait un
refus pendant que la suppression passait et emportait les règles. L'ordre, le jour de la 101 :

1. **Avant le collage**, le commit se prépare sur la branche de la session, trois changements ensemble : le fichier rangé dans
   `supabase/schema/` sous la version de sa ligne d'historique, texte inchangé ; dans `src/lib/sauvegarde.ts`, la relation
   `tiers_categories_cabinet → cabinets` en `aLaSuppression: 'cascade'` (`sauvegardeRelations.test.ts` la confronte à l'export) ;
   `REGLES_PARTENT_AVEC_LE_CABINET_EN_BASE` levé (`suppressionDuCabinet.test.ts` l'égale à `migrationRangee('regles_du_cabinet_avec_lui')`).
   L'un sans les autres, la suite tombe.
2. **Le collage** : le cabinet colle la 101 dans une transaction, avec sa ligne d'historique ; la session vérifie l'empreinte de
   l'historique et rejoue les trois contrôles de l'export.
3. **Sitôt le collage vérifié**, le commit se pousse et se fusionne, et la session vérifie la mise en ligne ; aucun cabinet ne se
   supprime entre le collage et cette mise en ligne (le super-administrateur seul le peut).

Ni avant — levé sur une base qui ne la porte pas, la confirmation dirait « partent avec lui » d'un cabinet que la base refuse (le 409
de `delete-cabinet` nomme alors les règles, rien ne se perd), et le test le refuse —, ni après. `SuperAdminPage.test.tsx` joue les deux
états de la confirmation ; `outils/preparees/tableau.json` nomme le drapeau sous `drapeaux_au_rangement` de la 101, que
`bancDesPreparees.test.ts` lie à son test. `delete-cabinet` n'a rien à changer : il ne lit les règles qu'après un refus (23503).
