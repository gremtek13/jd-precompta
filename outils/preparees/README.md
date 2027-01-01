# Le banc des migrations préparées

La répétition de `supabase/preparees/` sur une **copie** de réplique, jamais en production (REPET5-Q1 (A) ; la méthode :
`docs/conceptions/60-migrations-preparees-etat-au-27-11.md`, « La répétition refaite à 284 »). Aucune donnée, aucun
identifiant : la réplique les porte, le banc ne les lit qu'à travers les essais.

- `tableau.json` — la seule source : l'ordre de la chaîne, les dépendances (« apres »), les essais et le statut de chaque
  préparée (« a_repeter », ou « refusee » sous les mots de sa garde, e7a). `src/lib/bancDesPreparees.test.ts` vérifie qu'il
  nomme chaque fichier de `supabase/preparees/` (hors de `retour/`) et son retour. Une préparée neuve y entre avec son essai.
- `banc.py` — trois passes. **seules** : chacune sur une base neuve (`create database … template mere owner proprietaire`),
  après ses seules dépendances ; appliquée sous une ligne d'historique ; une seconde application refusée ; ses essais et
  les « communs » justes (`factures`, `validationExercice` et `liquidationTva` en une transaction, `psql -1`) ; `rls.sql`
  entier juste ; son retour (sous sa ligne d'historique ; celui de C7 en deux temps, coupé à `-- ══ SECOND TEMPS`) rend la
  signature étendue d'avant elle ; elle se réapplique. **chaine** : toutes, dans l'ordre du tableau, puis `rls.sql`, leurs
  essais et les communs, les trois contrôles de la base, et les retours à rebours jusqu'à la signature de départ.
  **rebours** (06/12/2026) : chaque dépendance déclarée (A dans « apres » de B), sur une base neuve — A, B et ce que B
  suppose en base, le retour de A se refuse par sa garde de tête (P0001), puis les retours à rebours jusqu'à celui de A
  rendent la signature d'avant A ; `src/lib/retoursDesPreparees.test.ts` exige cette garde du texte seul, et que « apres »
  dise exactement les dépendances qu'il relève. Elle joue aussi (01/01/2027) chaque migration M de l'export qu'une préparée B
  suppose, son retour resté sous `supabase/preparees/retour/` (« suppose_en_production » de B : 322 sous la 67, 249 sous la
  71) : B en base, le retour de M se refuse par sa garde de tête (P0001) ; les retours de B et de ce qu'elle suppose, puis
  celui de M, passent ; M réappliquée rend la signature de départ.
  **tous** (25/12/2026) : chaque essai de `supabase/essais/` (248), sur une
  base neuve copiée de l'état de la passe, trois à la fois (`--travailleurs`, 1 à 3) — d'abord la base telle que la réplique
  porte la production (« avant »), puis la chaîne entière appliquée (« apres ») —, chacun sous son semis et dans sa
  transaction, `rls.sql` sous son juge ; chaque essai juste, en faute ou impossible (« ESSAI_IMPOSSIBLE »), confronté au
  nombre près à la liste fermée « tous » du tableau (verdict attendu et raison) : un essai pas juste hors de la liste, ou une
  exception qui ne tombe plus comme elle le dit, met la passe en faute ; ce qui tombe avant et pas après est à cause d'une
  préparée absente, ce qui tombe des deux côtés l'est de toute façon. Environ quatre minutes. **tout** : les quatre.
- Les « communs » (depuis la répétition à 284) : `validationExercice` et les quatre balayages du catalogue —
  `fonctionsDuDossierParDAutres`, `citationsEntreDossiers`, `droitsHorsRls`, `objetsDAilleurs` — qui jugent d'eux-mêmes
  tout objet qu'une préparée crée, là où ses propres essais ne regardent que ce qu'ils nomment.
- Les « semis » (14/12/2026) : un essai qui suppose ce que la réplique ne sème pas — le second accès du client d'essai,
  que la production porte et la réplique non (`droitsAcces`) — se joue sur une copie de la base de la passe, munie de son
  semis (`outils/leurre/semis/second_acces.sql`, celui de la famille du banc du leurre), puis jetée : les essais qui
  suivent trouvent la base telle que la réplique la porte. Sans emploi depuis le 15/12/2026 : la 48, seule à nommer
  `droitsAcces`, est rangée dans l'export (324) ; le tableau n'a plus rien semé jusqu'au 25/12/2026.
- Les « communs de la chaîne » (25/12/2026) : quinze essais que le banc ne jouait sur aucune base — douze faute du jeu que la
  production porte (les dix du jeu de départ, `droitsAcces`, `notesInternes`), chacun sous le semis de sa famille du banc du
  leurre (« semis », le même que `regles.json`), `cabinetNeuf` (le cabinet d'avant), `connexionBancaire` (une transaction),
  et `saisies2035`, que la 29 touchait sans le nommer — se jouent une fois, dans la passe « chaine », après toutes les
  préparées. Un essai qu'une préparée nomme reçoit son semis aussi dans la passe « seules ».
- Le semis de `restauration.sql` (25/12/2026) : l'essai veut un dossier basculé et semé par les fonctions, que le semis de la
  réplique ne porte pas. Sa copie reçoit « Démonstration », collée comme en production (l'adresse du chef du cabinet de
  `test`, les constantes du banc du leurre, `outils/leurre/banc.py`), puis `outils/leurre/semis/restauration/complement.sql` (ce que
  « Démonstration » ne porte pas, et le réglage `essai.restauration_dossier` de la base, que l'essai lit avant de prendre
  `test`) : 128 tables IDENTIQUES, ses vingt contrôles justes. Ce collage précède la chaîne, comme la production l'a reçu ;
  la phase « apres » de la passe « tous » colle en plus « Démonstration » sur une copie de l'état APRÈS toute la chaîne
  (`demonstration_apres_la_chaine`, 25/12/2026 : le geste d'un cabinet qui la recollerait), un refus mettant la phase en faute.
- Le verdict d'une ligne (`verdict`, `ligne_en_faute`) : un champ qui commence par « EN FAUTE » est une faute, sauf sur la
  ligne d'une mutation (« …|EN FAUTE (membre)|EN FAUTE|la mutation mord »), où c'est l'attendu ; une ligne sans « | »
  qui finit par « : t » ou « : f » porte son verdict ; « le contrôle mord », « la mutation mord » ne sont pas des fautes ; une
  ligne qui commence par « ECART| », « ARRET| » ou « EN FAUTE| » (le verdict de `restauration.sql`) en est une.
  Jusqu'à 284, « seau|EN FAUTE : taille … » et « 4 … : f » passaient pour justes.
- `signature_etendue.sql` — au-delà des neuf familles de `signature.sql` : le stockage, auth, les réglages des rôles, les
  extensions, les commentaires, les données de public et de storage.
- `talon_auth_mfa.sql` — ce que C7 suppose de GoTrue et de PostgREST, que la réplique n'a pas (posé avant C7, seule ou en
  chaîne).

```bash
cp -a <réplique> <copie> && rm -f <copie>/postmaster.pid
python3 -I outils/preparees/banc.py --grappe <copie> --port <port> --sorties <dossier> seules   # ou chaine, rebours, tous, tout, [no …]
rm -rf <copie>
```

En root (le banc passe par `runuser -u postgres`) ou sous `postgres` ; PostgreSQL 17 (`--bin`). Il démarre la grappe s'il la
trouve arrêtée et l'arrête à la fin ; il ne crée et ne supprime que des bases `banc_prep_*` ; il refuse une grappe nommée
`replique_*` (une réplique mère se copie d'abord) et le port 5432. Les essais tournent sous le super-utilisateur, comme ceux
qui l'exigent (`validationExercice`, `rls`). Il rend 0 si tout est juste, 1 sur une faute, 2 s'il ne peut pas conclure ; le
détail dans `<sorties>/journal.jsonl`, chaque sortie d'essai à côté.
