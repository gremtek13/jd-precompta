# Le jour J : l'arrivée du premier dossier réel

Le premier dossier réel est celui d'un praticien de santé, en bénéfices non commerciaux, tenu en trésorerie et exonéré de TVA ; il
doit entrer vers la mi-janvier 2027. Voici, dans l'ordre, ce que le cabinet et la session font la veille et le jour même : qui agit,
le geste exact, ce qui prouve qu'il est fait, ce qui arrive si on l'oublie. Les blocs SQL ne font que LIRE, une requête à la fois ; le
garde-fou de l'étape 3 les laisse partir seuls (rejoué le 24/12/2026 sur chacun d'eux). Tout geste qui écrit en base est du cabinet,
ou attend son accord. **État relevé en production le 01/01/2027** (lectures seules : les migrations, les versions des Edge Functions,
les blocs B, C et D ; le reste relevé le 24/12/2026), **dépôt relu le 01/01/2027** (les préparées, leur chaîne, les drapeaux et les
fonctions à redéployer relevés dans `outils/preparees/tableau.json`, `src/lib` et `supabase/functions`), **rejoué en base le
25/12/2026** (une copie de réplique à 334, sous une horloge du 15/01/2027 :
`node outils/repetition/lancer.mjs --jour-j <base> --avec-les-passes`, à rejouer la veille sur une copie neuve) : à relire la veille, chaque chiffre
ci-dessous se reprend par son bloc. « À vérifier » marque ce qui n'a pas pu être établi.
La veille, toutes les passes en base d'un coup, chacune sur une copie neuve de la réplique et sous l'horloge du jour :
`outils/repetition/veille.sh <réplique arrêtée> --horloge=AAAA-MM-JJ` (mode d'emploi en tête), qui rend le tableau « passe | horloge | verdicts | code » ;
seize passes depuis le 25/12/2026, l'assurance maladie et le bien repris toujours sous le 10/02/2027 (elles valident 2026), l'e-reporting sous le 05/11/2027.

## 0. L'état de la production au 01/01/2027

- **Migrations : 352** (relu le 01/01/2027), la plus haute version `20261229133925` (la n° 205, 346). Le 29/12/2026 : la n° 140
  `refus_sans_tiers` (343) et la n° 131 `paiement_de_la_dette_reprise` (344), collées ; la n° 141 `refus_sans_nom_de_fichier` (345)
  et la n° 205 `refus_sans_numero_de_reprise` (346), par l'outil ; puis, collées, la n° 142 (347), la n° 128 (348), la n° 69 (349,
  sous `20261224200000`), la n° 192 (350), la n° 216 (351) et la n° 215 (352, sous `20261228215000`) ; avant elles, du 20 au
  28/12/2026, les n° 60 à 64, 57, 74 à 76, 119, 122, 191 et 204 (330 à 342). Toutes rangées dans `supabase/schema/`, les trois
  contrôles de l'export rendus.
- **Edge Functions** (versions lues par `list_edge_functions` le 01/01/2027) : `agent-comptable` v82, `extract-piece` v62,
  `receive-email` v40, `send-email` v26, `create-client-access` v27, `create-team-member` v19, `plateforme-agreee` v25,
  `superpdp-emit` v26, `superpdp-sync` v18, `superpdp-credentials` v10, `delete-cabinet` v10, `create-cabinet` v12,
  `proposer-categorie` v9, `banque-connexion` v7, `taux-change-bce` v8, `evaluer-extraction` v14 ; `bright-task` (hors du dépôt, à
  supprimer quand un outil le permettra). Les seize se déploient par leur ligne d'import. `agent-comptable` (v82) redéployée le
  29/12/2026 au commit `46ff5cc3` ; neuf autres, dont `receive-email` (v40) et `extract-piece` (v62), le 28/12/2026 au commit
  `ef90c6ae`. **Une copie du dépôt diffère de sa fonction déployée SANS constante qui la cache** : `receive-email`, dont la garde
  RECEP-BUDGET-Q1 (A) (commit `0b5cad19`, après son déploiement : une pièce jointe que le temps restant ne permet plus de lire ne
  se dépose plus sans lecture, l'e-mail se rejoue) n'est pas en production — étape 1.2. Les autres écarts sont derrière des
  constantes baissées : `send-email` (66), `extract-piece` (67 ; 71 avec PATIENT-DOC-Q1), `receive-email` (71, 72),
  `plateforme-agreee` (72 ; la facture déjà payée, MANQ2Q1-Q6), `superpdp-emit` (la facture déjà payée), `agent-comptable` (la 142,
  BIENREPRIS2 ; l'inventaire), et le bloc DEUX FACTEURS de quatorze fonctions (la 20) ; chacune se redéploie avec sa préparée ou
  son drapeau — à confirmer par `allerretour.py` avant d'y toucher.
- **Les clés historiques** (anon, service_role) : toujours actives le 24/12/2026 (`get_publishable_keys` : la clé `anon` legacy,
  `disabled: false`) ; rien du dépôt ne les lit (§ 6, point 6).
- **Six dossiers, tous fictifs** (relu le 01/01/2027) : `test` (`001c7ed7`) ; « DARNIS » (`ac538d93`), que vingt-trois essais citent ; « 2023 »
  (`6f4f7ac3`) ; « deltasoins 10 » (`fa9d4123`), sans accès ni citation ; « Dossier fictif de démonstration » (`de305000…0001`, le
  fichier de sauvegarde de `src/test/dossierDeDemonstration.ts` restauré le 16/11/2026) ; « Démonstration » (`de300000…3025`, collé
  le 16/12/2026 ; gardé tant que le cabinet présente l'application, DEMO-SORT-Q1). Aucun n'est désigné dossier du cabinet. `de305000`
  se supprime avec « deltasoins 10 » le jour J (DEMO305-Q1 (A)). Les pièces de « Démonstration » (47) et de `de305000` (35) n'ont aucun
  fichier au stockage, par construction : toute copie des fichiers du cabinet les compte manquantes (§ 2, § 7).
- **Le compte client d'essai** (`797fe440`) a un accès sur quatre dossiers : `test`, `ac538d93`, `6f4f7ac3` et `de305000` (relu le
  01/01/2027). Un second compte client (`83dfdfdd`, l'« autre compte » de trois essais) a un accès sur `test`.
- **Le membre d'équipe d'essai** (`3e3b0000…0001`, rôle « comptable », affecté à `test` seul) existe ; l'équipe compte deux membres,
  lui compris. **Aucun membre n'a d'application d'authentification vérifiée** (bloc C : 0 sur 1, le 01/01/2027).
- **Aucune copie des fichiers n'a jamais été faite, ni attestée** (`copies_des_fichiers` vide le 01/01/2027).

## 1. La veille : ce qui doit être fermé avant que les données arrivent

- **1.1 Les migrations préparées.** En production : les 352 du § 0, la dernière collée le 29/12/2026 (la n° 215). Restent, dans
  l'ordre de la chaîne (`outils/preparees/tableau.json` : 12 à 18, 29, 65, 73, 66, 67, 68, 70, 71, 72, 101, 217, 218, 20 ; e7a à part),
  chacune avec ses gestes :
  - **65** `part_professionnelle_des_biens` (MIXTE-migration (A)) : la session, par l'outil, le jour où
    `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` se lève (l'écran de MIXTE3 est écrit) ; **73** `acquisition_avant_les_parts_des_biens`
    (MIXTE5-Q1 (A)) juste après elle, par l'outil ;
  - **66** (MAILREPONSEQ2-migration (A)) : la migration, puis `ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE` et sa jumelle de `send-email`
    levés et `send-email` redéployée ; **67** (PAGESQ3-migration (A)) : la migration, puis `PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE` et
    sa jumelle d'`extract-piece` levés, `extract-piece` redéployée ; **68** (SORTIE151Q1-migration (A)) : la migration,
    puis `RECETTES_D_AVANT_LA_REPRISE_PREVUES` levé ;
  - **70** `verrou_de_l_ouverture_eclatee` (la course de l'ouverture éclatée) : le cabinet la colle (le corps retire) ;
  - **71** (PATIENT-DOC-Q1 (A), la raison `numero_de_securite_sociale`) : le cabinet la colle ; puis la constante de `receive-email`
    (`NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION`) levée et `receive-email` redéployée ; puis `REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE`
    et sa jumelle d'`extract-piece` levés dans un même commit, `extract-piece` redéployée ;
  - **72** `empreinte_unique_au_dossier` (COURSES-BASE-Q1) : les trois constantes `EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE` levées
    (l'application, `receive-email`, `plateforme-agreee`), `receive-email` PUIS `plateforme-agreee` redéployées, et seulement ensuite la
    migration, par l'outil ;
  - **101** `regles_du_cabinet_avec_lui` (REGLESCAB) : les règles apprises pour tout le cabinet partent avec lui (la clé de
    `tiers_categories_cabinet` sur son cabinet, en cascade) ; le cabinet la colle (elle retire la clé pour la reposer), sur son accord ;
    `REGLES_PARTENT_AVEC_LE_CABINET_EN_BASE` se lève dans le commit même qui range son fichier, préparé avant le collage, poussé sitôt
    le collage vérifié, aucun cabinet supprimé entre les deux (docs/conceptions/60-…, « Ajout du 01/01/2027 ») ;
  - **217** `refus_sans_numero_des_avoirs_de_reprise` (PATIENTSQL-Q6 (A), accord donné, remise au cabinet le 29/12/2026) : le cabinet
    la colle (le corps porte un mot de suppression), puis `REFUS_SANS_NUMERO_DES_AVOIRS_DE_REPRISE_EN_BASE` levé ;
  - **218** `refus_sans_numero_au_plafond_d_un_avoir` (PATIENTSQL-Q7 (A)) : le cabinet la colle, APRÈS la 217 (sa garde de tête la
    refuse sans elle), puis `REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE` levé. La 217 et la 218 retirent des refus de la base le
    numéro d'une facture reprise, qui peut porter le nom d'un patient et que le journal de la base garde ;
  Aucune des préparées de cette liste n'est appliquée au 01/01/2027.
  À chaque déploiement qui touche les deux, **toujours `receive-email` avant `extract-piece`**. Preuve : le bloc A rend 352 plus le
  nombre de migrations appliquées, puis les trois contrôles de l'export. Si on l'oublie : rien ne casse — sans la 72, deux onglets qui
  déposent le même fichier au même instant font deux pièces ; sans la 217 et la 218, un refus de la base peut citer le numéro d'une
  facture reprise. Toute migration posée après l'étape 3 coûte un bouton par essai rejoué : tout se pose avant. Ne concernent pas ce
  dossier : la n° 29 (étape 4.6 seulement), la n° 20 (double authentification exigée en base, après le MVP, SEC2-Q1), les préparées
  des sociétés (12 à 18) et e7a (elle remplace `enregistrer_facture`, comme la 217 et la 218 : la seconde collée se reprendra sur la
  première).
- **1.2 `receive-email` à redéployer : À FAIRE, avant que le dossier réel reçoive un e-mail.** La garde RECEP-BUDGET-Q1 (A) est au
  dépôt (commit `0b5cad19`, sur `main`), pas en production (v40, au commit `ef90c6ae`, d'avant elle) : en production, une pièce
  jointe que le temps restant ne permet plus de lire se dépose encore SANS lecture, et la photo d'un bordereau, que seule la lecture
  refuse, entre au stockage. La session la redéploie par sa ligne d'import, à un commit de `main` qui porte la garde (`46ff5cc3` ou
  plus récent), `verify_jwt` à `false` (`supabase/config.toml`), sur l'accord du cabinet ; toujours avant `extract-piece` si les deux
  partent. Preuve : `list_edge_functions` rend `receive-email` v41 ou plus, puis `allerretour.py` égal. `agent-comptable` est à jour
  (v82 le 29/12/2026, au commit `46ff5cc3`) ; les autres redéploiements suivent leurs préparées (1.1).
- **1.3 L'accès d'essai retiré du dossier `test`** (RLSPREM-Q1 (A)). Le cabinet, onglet Accès de `test`, retire l'accès du compte
  client d'essai ; puis la session rejoue `supabase/essais/rls.sql` en production. Preuve : le bloc B rend 0 (il rend 1 le 01/01/2027),
  puis `rls.sql` sans faute et toutes ses mutations qui mordent. Si on l'oublie : six contrôles des droits restent faux pour cette
  seule raison quand un vrai praticien entre. À faire avant l'étape 3.
- **1.4 Le compte du chef en double authentification.** Menu du compte, « Sécurité du compte ». Le membre d'équipe d'essai, sans mot
  de passe et banni, n'en a pas besoin : le bloc C le met à part. Preuve : le bloc C rend `avec_code` égal à `membres` (0 sur 1 le
  01/01/2027). Si on l'oublie : un mot de passe volé suffit à lire un dossier réel.

```sql
-- A. Les migrations en production (352 le 01/01/2027, la plus haute version 20261229133925).
select count(*) as migrations, max(version) as derniere from supabase_migrations.schema_migrations;
-- B. L'accès du compte client d'essai au dossier test (attendu : 0).
select count(*) as acces_d_essai_a_test from memberships
where user_id = '797fe440-df8d-4b8e-828b-d148927bfd60' and dossier_id = '001c7ed7-c23b-4590-901e-693489f8af24';
-- C. Les membres réels du cabinet, et ceux qui ont une application d'authentification vérifiée.
select count(*) as membres,
  count(*) filter (where exists (select 1 from auth.mfa_factors f where f.user_id = c.user_id and f.status = 'verified')) as avec_code
from cabinet_admins c where c.user_id <> '3e3b0000-0000-4000-8000-000000000001';
```

- **1.5 Les drapeaux** (relevés dans `src/lib` et `supabase/functions` le 01/01/2027). Les baissés ne bloquent pas l'entrée des
  données. **Baissés**, et ce qui les lève :
  - `SAISIES_2035_EXPORTEES` (CC, CL, DE et le reste de DB) : la 2035 de 2025 déposée (2035S3-Q3) ; `CASES_SCM_ET_ETABLISSEMENT_PREVUES`
    (CD, CM, CG, BE) : la même, puis la migration n° 29 (CASES66-migration (B)) — étape 4.6 ;
  - ceux des préparées de 1.1 : `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` (la 65 ; un bien du registre à usage mixte, MIXTE-Q1 : sans
    elle, la 2035 déduit sa dotation entière), `ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE` (la 66, MAIL-REPONSE-Q2 (C)),
    `PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE` (la 67, PAGES-Q3 (B)), `RECETTES_D_AVANT_LA_REPRISE_PREVUES` (la 68, SORTIE151-Q1 (A)),
    `REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE` (la 71, PATIENT-DOC-Q1 (A) ; PATIENT-DOC-Q2 (D)), `EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE`
    (la 72), `REGLES_PARTENT_AVEC_LE_CABINET_EN_BASE` (la 101), `REFUS_SANS_NUMERO_DES_AVOIRS_DE_REPRISE_EN_BASE` (la 217) et
    `REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE` (la 218) ;
  - `BIEN_REPRIS_APRES_LA_VALIDATION_PREVU` : la 142 est en base (347), le drapeau se lève sur l'accord du cabinet
    (BIENREPRIS2-migration (A)), avec sa jumelle de l'assistant et l'assistant redéployé ; baissé, l'écran refuse un bien acquis dans
    un exercice figé, comme hier ;
  - `DU_CONTRE_PAYE_PREVU` (ce que l'assurance maladie doit) : DU-Q1, après un premier import réel des deux côtés ;
  - hors de ce dossier : `FACTURE_DEJA_PAYEE_PREVUE` (l'essai sur le bac à sable de Super PDP, MANQ2Q1-Q6), les sociétés
    (`INVENTAIRE_PREVU`, `STOCKS_PREVUS`, `AFFECTATION_PREVUE`, `LIASSE_EXPORTEE`, `EXERCICES_DECALES_PREVUS`…), l'e-reporting
    (`IDENTIFIANT_DU_FICHIER_EXPORTE`, `FACTURE_INTERNATIONALE_EXPORTEE`), `PROFIL_QUADRA_OFFERT` et `PROFIL_TRA_OFFERT`,
    `ACCEPTATION_EN_LIGNE_OUVERTE`, `DEUX_FACTEURS_EXIGES_EXPORTE` (la 20).
  **Levés** :
  - le 25/12/2026 : `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU` (VALID-RELEVE-Q2 (A)) — un relevé de l'exercice qui ne tient plus
    RETIENT la validation quand sa carte de Banque offre un retrait, et n'avertit que dans l'impasse
    (`releves-qui-ne-tiennent-plus-sans-geste`) ; l'écart du 512 au 31/12 retient aussi (VALID-BANQUE-Q1) ;
    `PROJECTION_ATTEND_LE_RELEVE_PREVUE` (SIM-COUV-Q1 (A) : « Ma simulation » et l'Estimation se taisent tant qu'un mois écoulé n'est pas
    reçu), et le 28/12/2026 `PROJECTION_ATTEND_PAR_COMPTE_PREVUE` (SIM-COUV-Q2 (A)) ; `JOUR_LAISSE_OUVERT_DIT_PREVU` (OFXJOUR-Q1 (B) :
    l'aperçu dit le jour qu'un OFX laisse ouvert) ; `PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE` (PREMIERE-ANNEE-JANV-Q1 (B) : en
    janvier, « Nouveau dossier » propose l'année précédente, 4.1) ; les données de patient — `TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU`
    (PATIENT-FEC-Q1 (A)), `PACK_SANS_NOM_DE_PATIENT_PREVU` (PATIENT-PACK-Q1 (A)), `REFUS_DES_PIECES_AUTRES_EN_SANTE` et sa jumelle de
    `proposer-categorie` (PATIENT-CAT-Q1 (A), `proposer-categorie` v9 déployée le 26/12/2026) ;
  - le 20/12/2026 : `CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU` (OFX-COUV-Q1 (A), OFXV-Q1 (A), OFXV-Q3 (B)), `REMEDE_DU_RELEVE_PREVU`
    (REL-BQ1-Q10 (A), REMEDE-Q2 (A)), `JUMEAUX_A_L_IMPORT_PREVUS` (JUMEAUX-Q1 (A)), `CONVERSION_HEIC_PREVUE` (HEIC-Q2 ; l'essai sur un
    vrai iPhone reste à faire, § 5) ;
  - le 29/12/2026, avec leurs migrations : `SOLDE_D_OUVERTURE_PREVU` (la 69, un compte bancaire ajouté, et sa jumelle de l'assistant,
    v82), `RETRAIT_D_UN_IMPORT_PREVU` (la 128), `RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU` (la 215), et ceux des 131, 140, 141, 192, 205 et
    216 ; plus tôt `BAREME_DU_DERNIER_MILLESIME_PREVU`, `COTISATIONS_A_LA_VALIDATION_PREVUES`, `BANQUE_AU_RELEVE_BLOQUANTE_PREVUE` ;
  - PRAT-OFX-Q1 (A) : **fait** sans migration (le praticien dépose un OFX ou un QIF dans « Mes pièces », rangé en relevé ; par e-mail
    depuis `receive-email` v39).

## 2. MVP-D8 : le dossier fictif en trop se supprime, les autres restent

MVP-D8 (A) garde `test` et les deux dossiers où le compte client d'essai avait ses accès (`ac538d93` et `6f4f7ac3`), que les essais de
la base supposent ; « Démonstration » (`de300000…3025`) reste pour la rencontre de janvier. Se suppriment ce jour-là :
**« deltasoins 10 » (`fa9d4123`)** (aucun accès, aucune occurrence dans le dépôt) et **« Dossier fictif de démonstration »
(`de305000…0001`)**, restauré le 16/11/2026 (DEMO305-Q1 (A)). La veille, la session relance le bloc D et cherche les identifiants
dans tout le dépôt avant de présenter la liste au cabinet.

```sql
-- D. Les dossiers (la veille seulement, quand rien de réel n'existe encore).
select d.id, d.nom, d.created_at::date as cree_le,
  exists (select 1 from memberships m where m.dossier_id = d.id and m.user_id = '797fe440-df8d-4b8e-828b-d148927bfd60') as acces_du_client_d_essai,
  exists (select 1 from cabinets c where c.dossier_du_cabinet = d.id) as dossier_du_cabinet
from dossiers d order by d.created_at;
```

Pour chacun des deux dossiers, le cabinet : Informations, carte « Sauvegarde des données », « Télécharger la sauvegarde » ; au tableau
de bord, « Copier les fichiers des dossiers en un ZIP » puis « Recharger le manifeste (MANIFESTE.txt) » ; enfin Informations, « Zone
dangereuse », dont la confirmation rappelle ces deux dates. La copie est celle du cabinet entier : elle comptera 82 fichiers
manquants (47 de « Démonstration », 35 de `de305000`), attendus — elle s'atteste quand même, et aucune copie ne sera « complète »
tant que « Démonstration » reste ; la confirmation le dit (rejoué le 24/12/2026). Preuve : le bloc D ne le montre plus. Si on l'oublie : un dossier de trop,
rien d'autre. Les essais de production supposent ensuite `test`, le client d'essai, ses dossiers et le membre d'équipe d'essai.

## 3. MVP-D9 : brancher le garde-fou, avant que les données entrent

Accordé (MVPD9-Q1 (A)), à brancher le jour où le premier dossier réel arrive (MVPD9-Q2 (B)), pas avant. `outils/gardefou/README.md`
décrit le programme, le bloc à poser dans `.claude/settings.json` (une liste « ask », huit lectures ajoutées à « allow », le hook) et
les dix-neuf lignes retirées de « allow » ; `execute_sql` n'entre pas dans « ask ». Le branchement est un commit de la session
principale sur l'accord du cabinet (le chemin `.claude/` fait paraître le bouton). Ensuite la session ne migre, ne déploie ni n'écrit
plus seule en base. Preuve, l'épreuve du README avec le cabinet, la session relancée : `select 1` part seule ;
`select set_config('jd.epreuve', 'oui', true)` fait paraître le bouton ; `apply_migration` avec `select 1` fait paraître le bouton, que
le cabinet REFUSE ; la dérive et l'inventaire partent seuls. Un bouton qui ne paraît pas se dit : le resserrement n'est pas en place.
Vérifier aussi qu'aucune clé secrète de la base n'est dans l'environnement de la session. Retour : retirer le hook et « ask », remettre
les lignes retirées.

## 4. Le dossier réel, dans l'ordre (le cabinet, sauf mention)

- **4.1 Le dossier.** Liste des dossiers, « Nouveau dossier » : nom, SIRET, contact, et « Première année tenue » à **2025** — l'année
  2025 se saisit dans ce même dossier, se compare à la 2035 déposée, puis se valide, ce qui ouvre 2026 (MVP-D7) ; en janvier 2027 le
  champ propose 2026 (`PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE` levé : l'année précédente en janvier) : le corriger à la main. Informations : le
  code NAF (saisi, ou lu de SIRENE sur un clic), l'identité légale. Onglet TVA, carte « Statut de TVA » : exonéré, « art. 261, 4, 1°
  du CGI » (soins des professions médicales et paramédicales). Le modèle comptable reste en trésorerie. Informations, carte « Comptes
  bancaires » : un compte par compte professionnel, leur nombre vérifié avec le praticien (MVP-BANQUES-Q1) ; dès deux comptes,
  l'import ne devine pas. Le dossier naît sans compte (le bloc E rend 0) : avec un seul compte, la base crée le principal au premier
  mouvement importé ; un compte créé par la carte demande sa **date d'ouverture** (la fiche la refuse sans elle : elle borne les
  dates de ses mouvements et dit depuis quand son relevé est attendu). **Deux comptes ou plus** : un second compte ne tient son 512
  propre (512100…) que **depuis le 1er janvier 2026** au plus tôt (MCB-Q7 ; la fiche refuse 2025 et propose 2026) — en 2025 il
  s'écrit au 512 du principal, et la validation de 2025 se refuse tant que le solde au 31/12/2025 de CHAQUE compte n'est pas lu sur
  son relevé et que leur somme ne fait pas ce 512 (`banque-partagee-retenue`, MCBR2-Q2, en base depuis 264) : les deux relevés de
  2025 s'importent jusqu'au 31 décembre. Dès 2026, les pièces payées par ce second compte s'écrivent depuis la 76, en base depuis le
  25/12/2026 (336). Le 512 propre se fixe **à la création du second compte**, avant tout import : dès un mouvement ou un relevé, sa
  date ne change plus (refusée à l'écran et en base, 23514). Deux comptes dès 2025 et un bien repris (cumul au 31/12/2024, sortie
  en 2026) rejoués de la reprise à la validation de 2026 le 25/12/2026 (`lancer.mjs --bien-repris-et-deux-comptes`, réplique). Cotisations : la date de début d'activité et la caisse, sans quoi l'estimation se tait. Carte « Source des
  ventes » : ne basculer que si le praticien facturera depuis son espace, irréversible dès la première facture. Preuve : le bloc E.
- **4.2 L'accès du praticien.** Onglet Accès, « Donner un accès client », son adresse (l'accès naît sans aucune case ; chacune se
  coche ensuite, un geste par case, rejoué le 25/12/2026 par la vraie source de `create-client-access` puis `changer_droits_acces`). Cases proposées : « Dossier » (sans elle, il ne
  lit que ses propres dépôts), « Banque » (« Ma banque », l'import de ses paiements de l'assurance maladie), « Documents », « Caisse »
  s'il encaisse des espèces (permis à un exonéré) ; « Comptes », « Achats », « Notes de frais » selon son usage ; « Ventes » seulement
  après la bascule. Lui recommander la double authentification. Preuve : le bloc F.

```sql
-- E. Le dossier réel, sans nom ni montant (attendu : 2025, exonere, cgi_261_4_1, tresorerie, son code NAF, au moins 1 compte).
select premiere_annee_tenue, statut_tva, article_exoneration, mode_comptable, code_naf,
  (select count(*) from comptes_bancaires b where b.dossier_id = d.id) as comptes_bancaires
from dossiers d where d.id = '<identifiant du dossier réel>';
-- F. Les cases de son accès.
select droit_dossier, droit_banque, droit_caisse, droit_ventes, droit_achats, droit_frais, droit_documents, droit_comptes
from memberships where dossier_id = '<identifiant du dossier réel>';
```

- **4.3 La consigne au praticien** (RGPD.md, § 8.7), de vive voix et par écrit : ne jamais déposer ni envoyer par e-mail un bordereau
  de télétransmission, ni la photo d'un document qui nomme un patient ; le relevé SNIR justifie ses recettes ; ses fichiers NOEMIE et
  ses bordereaux se lisent dans un navigateur (le sien, ou celui du cabinet sur place), jamais par e-mail. L'application refuse un
  bordereau qu'elle reconnaît, la consigne couvre le reste. Si on l'oublie : des données de santé entrent chez un hébergeur non
  certifié pour elles.
- **4.4 Le relevé.** Onglet Banque, « Importer un relevé bancaire », compte par compte : de préférence un CSV qui porte le solde, ou
  le PDF du relevé, qui prouvent la couverture de chaque mois ; un OFX se contrôle par l'enchaînement avec le relevé précédent, sinon
  par le solde d'ouverture saisi (OFX-COUV-Q1 (A)), et sans l'un ni l'autre ne couvre aucun mois. **Un OFX d'un mois passé, téléchargé
  plus tard, ne se contrôle d'ordinaire PAS** : son solde comptable (LEDGERBAL, DTASOF) est presque toujours celui du jour du
  téléchargement, daté après la fin de sa liste (DTEND), et l'import le prend alors sans contrôle, sans rien demander
  (`ouvertureDeLOfx`, la branche « après la fin de sa liste d'opérations ») ; aucun de ses jours ne compte comme couvert, et le
  suivant n'a rien à quoi s'enchaîner. Douze OFX mensuels de 2026 téléchargés le 15/01/2027 laissent ainsi toute l'année non
  couverte : « Mon année » dit chaque mois « non couvert », l'alerte du chiffre d'affaires reste en attente, aucun relevé contrôlé ne
  prouve le 512 au 31/12/2026 (la validation n'en fait qu'un avertissement) — rien n'est perdu, l'aperçu le dit avant le clic, et
  « Retirer cet import » défait un import sans contrôle (la 128, IMPORT-COMPTE-Q2 (A)). **Les deux années, dans l'ordre où le
  cabinet les saisit, compte par compte.** **2025 d'abord** (la répétition, § 4.1) tombe dans le même piège : ses relevés aussi se
  téléchargent en janvier 2027. Douze OFX mensuels de 2025, ou un OFX de la seule année 2025, ne se contrôlent pas ; aucun solde au
  31/12/2025 ne se lit alors sur un relevé. Avec un seul compte, la validation de 2025 n'en fait qu'un avertissement
  (`banque-au-releve`) ; avec deux comptes, elle se retient — `ouverture-suivante-retenue` quand le second compte prend son 512
  propre au 01/01/2026, `banque-partagee-retenue` sinon — et 2026 ne s'ouvre pas. Sans aucun relevé contrôlé, la validation ne voit
  pas non plus d'où part la banque (`ouverture-sans-reprise` se tait) : la balance reprise du § 4.5 reste due si le compte ne partait
  pas de zéro. Ce que contrôle chaque forme, pour 2025 : le CSV qui porte les soldes, ou le PDF de chaque relevé, contrôlent chaque
  mois, le 31/12/2025 compris ; les OFX mensuels, rien ; UN SEUL OFX du 01/01/2025 jusqu'au jour même du téléchargement se contrôle
  jusqu'à la veille de ce jour, sur le solde d'ouverture que l'import demande alors (aucun relevé précédent ne le donne : le solde du
  matin du 01/01/2025, lu sur le dernier relevé de 2024) — ce seul contrôle couvre 2025 ET 2026 jusqu'à cette veille, et dit le solde
  du compte au 31/12/2025 ; ses mouvements de 2026 entrent avec lui et attendent, comme tout 2026, la validation de 2025, et aucun
  autre relevé de ce compte ne s'importe ensuite sur la même période (les jumeaux, ci-dessous). Une banque peut borner l'historique
  qu'un OFX porte : à vérifier avec le praticien, l'aperçu tranche. **2026 ensuite**, pour un compte dont 2025
  s'est couverte par le CSV ou le PDF : le CSV, le PDF, ou UN SEUL OFX qui va du 01/01/2026 jusqu'au jour même du téléchargement —
  son solde est alors celui du dernier jour de la liste, qui n'est pas clos : le contrôle s'arrête à la veille, l'aperçu dit le jour
  laissé ouvert (OFXJOUR-Q1 (B)), et le solde d'ouverture du 01/01/2026 se tire du relevé contrôlé de la répétition qui finit le
  31/12/2025, sinon se saisit (l'avoir sous la main : le premier relevé de 2026 ou le dernier de 2025). **Avant le jour J, le
  cabinet envoie au praticien** : « Pour 2025 et 2026, j'ai besoin des relevés de chacun de tes comptes professionnels, sous l'une
  de ces formes : le fichier CSV de ta banque qui porte les soldes, ou le PDF de chaque relevé mensuel, ou un seul fichier OFX qui
  va du 1er janvier 2025 jusqu'au jour où tu le télécharges. N'envoie pas d'OFX mois par mois : téléchargés aujourd'hui, ils ne
  permettent pas de contrôler les soldes. Une seule forme par compte, et garde sous la main le solde de chaque compte au
  31 décembre 2024 (ton dernier relevé de 2024). » Le même mois ne s'importe pas ensuite sous un autre format (les jumeaux, ci-dessous). Une banque qui
  date le solde de la fin de la période (un relevé d'avril téléchargé en mai, au solde du 30 avril) reste contrôlée : à vérifier
  sur le premier fichier du praticien, l'aperçu tranche. Le même mois sous deux formats est
  reconnu à l'import (JUMEAUX-Q1 (A)) : un seul format par mois reste la règle. Le praticien peut déposer son OFX ou son QIF dans
  « Mes pièces » ou l'envoyer par e-mail (PRAT-OFX-Q1, PRATOFX-Q2) : le cabinet l'importe depuis l'onglet Banque.
  **BNPPRO-DATE-Q1** (l'export de la BNP professionnelle porte deux dates sans en-tête, l'application prend la première) : à
  trancher dès qu'on connaît la banque du praticien ; si c'est la BNP, avant le premier import.
- **4.5 L'ouverture de 2025.** Si le premier relevé part d'un solde non nul : Informations, carte « Balance d'un autre logiciel » (la
  banque, la caisse, les biens et leurs amortissements, l'emprunt, au 1er janvier 2025), sinon la validation de 2025 se refuse
  (`ouverture-sans-reprise`) ; un bien acquis avant 2025, par « Ajouter un bien repris » (Immobilisations).
- **4.6 La 2035 de 2025.** Si la 2035 de 2025 déposée porte CC, CL, DE, CD, CM, CG ou BE, les drapeaux de 1.5 et la migration n° 29 se
  décident (2035S3-Q3, CASES66-migration (B)).
- **4.7 La session**, ensuite : l'« État des données » de CLAUDE.md et le § 4 de RGPD.md, qui disent encore la base fictive, mis à
  jour. Toute lecture sur ce dossier ne rend que des comptes, jamais un nom ni un montant.

## 5. Les essais réels jamais faits, avant ou ce jour-là

Aucun n'a encore eu lieu en production :
- un vrai e-mail avec une pièce jointe vers l'adresse de collecte d'un dossier d'essai, après 1.2 (la pièce arrive « à valider ») ;
- une photo HEIC prise sur iPhone (le cabinet) : déposée dans « Mes pièces » (convertie en JPEG dans le navigateur, HEIC-Q2), puis
  envoyée par e-mail, après 1.2 (écartée sous « format », dite dans « Mes pièces ») ;
- le lien « Mot de passe oublié » sur iPhone, depuis l'écran de connexion puis depuis l'onglet Accès ;
- un relevé réel de la banque du praticien, dans le format qu'il obtient (les exports déjà éprouvés : `importReleveBanques.test.ts`) ;
- la proposition de catégorie, un premier clic réel sur une pièce d'achat ;
- un premier import réel des paiements de l'assurance maladie (NOEMIE), qui ouvre DU-Q1.

## 6. Les gestes que seul le cabinet fait, dans l'ordre

1. Accorder les gestes de 1.1, dans l'ordre de la chaîne : la session applique par l'outil les 65 et 73, 66, 67, 68, la 72 (après la 70 et la 71),
   et redéploie les fonctions qui les suivent ; le cabinet colle la 70 et la 71 (avant la 72), puis la 101, puis la 217 et la 218 (la 218 après la 217) ; trancher
   BANQUENEUF-Q1 à Q5. Fait : les n° 57 et 64 collées (333, 334), la n° 63 collée et les n° 76 et 75 appliquées par l'outil (335 à
   337, le 25/12/2026), la n° 74 appliquée par l'outil (338, le 27/12/2026, son drapeau levé), les n° 119 et 122 appliquées par l'outil (339 et 340, le 28/12/2026, sans drapeau), les n° 191 et 204 par l'outil (341, 342, le 28/12/2026), les n° 140 et 131 collées et les n° 141 et 205 par l'outil (343 à 346, le 29/12/2026, leurs drapeaux levés), les n° 142, 128, 69, 192, 216 et 215 collées (347 à 352, le même jour), `agent-comptable` v82 (1.2).
2. Accorder le redéploiement de `receive-email` (1.2, RECEP-BUDGET-Q1 (A)) : avant tout e-mail réel, donc avant le point 10.
3. Onglet Accès de `test` : retirer l'accès du compte client d'essai (1.3).
4. Menu du compte, « Sécurité du compte » : inscrire son application d'authentification (1.4).
5. Le sort des dossiers d'essai : sauvegarde, copie des fichiers attestée, « Zone dangereuse » pour `fa9d4123` et `de305000` (§ 2).
6. Tableau de bord de Supabase, **Settings > API Keys** (la documentation de Supabase : les clés historiques restent valides jusqu'à
   leur désactivation là) : désactiver les clés historiques (anon et service_role) ; la clé `anon` est encore active le 24/12/2026 ;
   rien de l'application ni des Edge Functions ne les lit plus.
7. Tableau de bord de Supabase, authentification, modèles d'e-mail : le modèle « mot de passe oublié » en français (resté à faire
   d'après CLAUDE.md, à vérifier).
8. Obtenir de Resend l'accord de sous-traitance et sa durée de conservation des messages, avant que des e-mails réels y passent
   (RGPD.md, § 8.2).
9. Accorder le branchement du garde-fou et faire l'épreuve (§ 3), une fois les migrations posées.
10. Créer le dossier, l'accès, donner la consigne (§ 4).
11. Garder chez soi les archives des sources de `docs/licences-des-composants.md` (LICENCE-Q1 (A) : huit fichiers, hors dépôt) ; la
    relecture par un juriste vient plus tard.
12. Essayer une vraie photo HEIC depuis un iPhone (§ 5).
13. Faire une première copie des fichiers attestée (§ 7) ; aucune ne l'a jamais été.

## 7. Les sauvegardes

La base est sauvegardée chaque jour par l'hébergeur (plan Pro, sept jours) ; les fichiers du stockage n'y sont pas
(PLAN_DE_REPRISE.md, § 1). Écrit : une sauvegarde du dossier après chaque séance de saisie, au moins une par mois. Proposé (rien n'est
écrit) : la copie des fichiers attestée chaque semaine le premier mois, puis chaque mois — aucune ne l'a jamais été (bloc G vide le
01/01/2027 ; elle comptera les fichiers absents de « Démonstration » tant qu'il reste, § 2). Les deux fichiers portent le texte lu des pièces : sur un support du cabinet, chiffré. Si on l'oublie : un fichier perdu ne se
retrouve nulle part.

## 8. Le premier mois : ce que la session surveille

À chaque reprise : les pièces jointes écartées (bloc H) et le journal de `receive-email`, qui ne vit qu'un jour, pour décider des
éléments d'un e-mail qui ne sont pas des pièces jointes (ligne 22.7) ; les journaux des Edge Functions ; les valeurs de 2027 à guetter
(`docs/valeurs-a-guetter.md`, MILL2027-Q1 : le barème kilométrique, le PASS, les cotisations…, rien saisi sans sa source). Chaque
lundi, le contrôle des tests sous quatre fuseaux : un rouge se dit au cabinet.

```sql
-- G. La dernière copie des fichiers attestée : son manifeste rechargé (rangee_le posé par attester_copie_des_fichiers seule).
-- Une copie faite sans manifeste rechargé n'est pas attestée, et ce bloc ne la rend pas.
select faite_le, rangee_le, nb_dossiers, nb_fichiers, nb_ecarts, nb_manquants from copies_des_fichiers
where rangee_le is not null order by faite_le desc limit 1;
-- H. Les pièces jointes écartées du dossier réel sur sept jours, par raison.
select raison, count(*) from pieces_jointes_ecartees
where dossier_id = '<identifiant du dossier réel>' and recue_le > now() - interval '7 days' group by raison;
```

## 9. Ce qui attend encore une décision ou une écriture, et touche ce dossier

- **À redéployer** : `receive-email` (1.2, RECEP-BUDGET-Q1 (A)), avant tout e-mail réel.
- **Décisions du cabinet** : BNPPRO-DATE-Q1 (attendre de connaître la banque du praticien) ; DU-Q1 (après un premier import des
  paiements de l'assurance maladie) ; 2035S3-Q3 et la migration n° 29 (la 2035 de 2025 déposée) ; BANQUENEUF-Q1 à Q5 (la 69).
  Tranchées depuis le 20/12/2026 : CC2035-Q1 et COT-DEBUT-Q2 (A) ; DEMO-SORT-Q1 (« Démonstration » gardé tant que le cabinet présente
  l'application). HEIC-Q2 est levée dans le dépôt, son essai d'iPhone reste à faire.
- **À appliquer** (1.1), chacune avec ses gestes : décidées, les n° 65 puis 73, 66, 67 et 68, la 217 puis la 218 (accord donné,
  à coller) ; préparées le 24/12/2026, leur accord à demander au cabinet, les n° 70, 71 et 72 ; préparée le 25/12/2026, son accord à
  demander de même, la n° 101 (elle supprime en cascade). En production depuis le 29/12/2026 : les 69, 128, 131, 140 à 142, 192, 205,
  215 et 216 (343 à 352) ; la 76 et la 75, décisives pour un praticien à deux comptes au 512 propre (4.1), depuis le 25/12/2026.
  À lever sur l'accord du cabinet, sans migration : `BIEN_REPRIS_APRES_LA_VALIDATION_PREVU` (la 142 en base). Levés le 25/12/2026 :
  `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU`, `PROJECTION_ATTEND_LE_RELEVE_PREVUE`, `JOUR_LAISSE_OUVERT_DIT_PREVU`,
  `PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE` (1.5) ; le 20/12/2026 : OFX-COUV-Q1, OFXV-Q1, OFXV-Q3, REL-BQ1-Q10, REMEDE-Q2 ;
  PRAT-OFX-Q1 fait, PRATOFX-Q2 déployé (v39).
- Pour un médecin de secteur I, MEDS4 attend la loi de finances pour 2026 promulguée.
