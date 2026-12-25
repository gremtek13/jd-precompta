# Le jour J : l'arrivée du premier dossier réel

Le premier dossier réel est celui d'un praticien de santé, en bénéfices non commerciaux, tenu en trésorerie et exonéré de TVA ; il
doit entrer vers la mi-janvier 2027. Voici, dans l'ordre, ce que le cabinet et la session font la veille et le jour même : qui agit,
le geste exact, ce qui prouve qu'il est fait, ce qui arrive si on l'oublie. Les blocs SQL ne font que LIRE, une requête à la fois ; le
garde-fou de l'étape 3 les laisse partir seuls (rejoué le 24/12/2026 sur chacun d'eux). Tout geste qui écrit en base est du cabinet,
ou attend son accord. **État relevé en production le 24/12/2026** (lectures seules ; la répétition à blanc de ce document, le même jour, sur une copie de
réplique à 334 ; les migrations relues le 25/12/2026, à 337), **dépôt relu le 25/12/2026**, **rejoué en base le 25/12/2026** (une copie de réplique à 334, sous une horloge du 15/01/2027 :
`node outils/repetition/lancer.mjs --jour-j <base> --avec-les-passes`, à rejouer la veille sur une copie neuve) : à relire la veille, chaque chiffre
ci-dessous se reprend par son bloc. « À vérifier » marque ce qui n'a pas pu être établi.
La veille, toutes les passes en base d'un coup, chacune sur une copie neuve de la réplique et sous l'horloge du jour :
`outils/repetition/veille.sh <réplique arrêtée> --horloge=AAAA-MM-JJ` (mode d'emploi en tête), qui rend le tableau « passe | horloge | verdicts | code » ;
seize passes depuis le 25/12/2026, l'assurance maladie et le bien repris toujours sous le 10/02/2027 (elles valident 2026), l'e-reporting sous le 05/11/2027.

## 0. L'état de la production au 24/12/2026

- **Migrations : 337** (25/12/2026), la dernière `20261225111411` : la n° 63 `piece_citee_par_une_ecriture_libre_figee` (335,
  collée par le cabinet, sous `20261220140000`, rangée avant la 64 dans l'ordre des versions), la n° 76 `banque_propre_des_pieces`
  (336) et la n° 75 `rapprochements_des_pieces_a_la_validation` (337), par l'outil, le 25/12/2026 ; avant elles la n° 64
  `date_de_depot_tenue_par_la_base` (334) et la n° 57 `verrou_de_la_piece_reglee` (333), collées par le cabinet le 24/12/2026 ; avant
  elles la n° 61 `mouvement_ecrit_garde_sa_date`
  (330), la n° 60 `bareme_du_dernier_millesime_publie` (331) et la n° 62 `mouvement_lie_ne_se_supprime_pas` (332), collées le
  20/12/2026 ; toutes rangées dans `supabase/schema/`, les trois contrôles de l'export rendus.
- **Edge Functions** (versions lues par `list_edge_functions`) : `agent-comptable` v79, `extract-piece` v60, `receive-email` v39,
  `send-email` v24, `create-client-access` v25, `create-team-member` v17, `plateforme-agreee` v23, `superpdp-emit` v25,
  `superpdp-sync` v17, `superpdp-credentials` v9, `delete-cabinet` v9, `create-cabinet` v11, `proposer-categorie` v7,
  `banque-connexion` v7, `taux-change-bce` v7, `evaluer-extraction` v12 ; `bright-task` (hors du dépôt, à supprimer quand un outil le
  permettra). `agent-comptable` (v79) redéployée le 20/12/2026 au commit `3bb83223`, `receive-email` (v39) le 24/12/2026 au commit
  `72b1ab79` (étape 1.2). D'après le dépôt, ses copies ne diffèrent des fonctions déployées que derrière des constantes baissées :
  `send-email` (66), `extract-piece` (67, et la 71 avec PATIENT-DOC-Q1), `agent-comptable` (69), `receive-email` (71, 72),
  `plateforme-agreee` (72), `proposer-categorie` (PATIENT-CAT-Q1) ; chacune se redéploie avec sa préparée ou son drapeau — à
  confirmer par `allerretour.py` avant d'y toucher.
- **Les clés historiques** (anon, service_role) : toujours actives le 24/12/2026 (`get_publishable_keys` : la clé `anon` legacy,
  `disabled: false`) ; rien du dépôt ne les lit (§ 6, point 7).
- **Six dossiers, tous fictifs** : `test` (`001c7ed7`) ; « DARNIS » (`ac538d93`), que vingt-trois essais citent ; « 2023 »
  (`6f4f7ac3`) ; « deltasoins 10 » (`fa9d4123`), sans accès ni citation ; « Dossier fictif de démonstration » (`de305000…0001`, le
  fichier de sauvegarde de `src/test/dossierDeDemonstration.ts` restauré le 16/11/2026) ; « Démonstration » (`de300000…3025`, collé
  le 16/12/2026 ; gardé tant que le cabinet présente l'application, DEMO-SORT-Q1). Aucun n'est désigné dossier du cabinet. `de305000`
  se supprime avec « deltasoins 10 » le jour J (DEMO305-Q1 (A)). Les pièces de « Démonstration » (47) et de `de305000` (35) n'ont aucun
  fichier au stockage, par construction : toute copie des fichiers du cabinet les compte manquantes (§ 2, § 7).
- **Le compte client d'essai** (`797fe440`) a un accès sur quatre dossiers : `test`, `ac538d93`, `6f4f7ac3` et `de305000`. Un second
  compte client (`83dfdfdd`, l'« autre compte » de trois essais) a un accès sur `test`.
- **Le membre d'équipe d'essai** (`3e3b0000…0001`, rôle « comptable », affecté à `test` seul) existe ; l'équipe compte deux membres,
  lui compris. **Aucun membre n'a d'application d'authentification vérifiée.**
- **Aucune copie des fichiers n'a jamais été attestée** (`copies_des_fichiers` vide).

## 1. La veille : ce qui doit être fermé avant que les données arrivent

- **1.1 Les migrations préparées.** En production : la n° 63 (335, collée), la n° 76 (336) et la n° 75 (337), par l'outil, le
  25/12/2026 ; avant elles la n° 57 (333) et la n° 64 (334), collées le 24/12/2026, et les n° 61, 60 et 62 (330 à 332). Restent, dans
  l'ordre de la chaîne (`outils/preparees/tableau.json` : 12 à 18, 29, 65, 73, 66, 67, 68, 69, 70, 71, 72, 74, 101, 119, 122, 128, 131, 140, 141, 20 ; e7a à part),
  chacune avec ses gestes :
  - **65** `part_professionnelle_des_biens` (MIXTE-migration (A)) : la session, par l'outil, le jour où
    `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` se lève (l'écran de MIXTE3 est écrit) ; **73** `acquisition_avant_les_parts_des_biens`
    (MIXTE5-Q1 (A)) juste après elle, par l'outil ;
  - **66** (MAILREPONSEQ2-migration (A)) : la migration, puis `ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE` levé et `send-email` redéployée ;
    **67** (PAGESQ3-migration (A)) : la migration, puis `extract-piece` redéployée ; **68** (SORTIE151Q1-migration (A)) : la migration,
    puis `RECETTES_D_AVANT_LA_REPRISE_PREVUES` levé ;
  - **69** (BANQUE-NEUF-Q1 (A), le solde d'ouverture d'un compte ajouté) : d'abord `agent-comptable` redéployée, `SOLDE_D_OUVERTURE_PREVU`
    BAISSÉ (la v79 échouerait sur la seconde clé) ; puis le cabinet colle la 69 (elle supprime) ; puis le drapeau levé des deux côtés dans
    le commit qui la range, et `agent-comptable` redéployée de nouveau. BANQUENEUF-Q1 à Q5 ouvertes ;
  - **70** `verrou_de_l_ouverture_eclatee` (la course de l'ouverture éclatée) : le cabinet la colle (le corps retire) ;
  - **71** (PATIENT-DOC-Q1 (A), la raison `numero_de_securite_sociale`) : le cabinet la colle ; puis la constante de `receive-email`
    levée et `receive-email` redéployée ; puis `REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE` et sa jumelle d'`extract-piece` levés dans un
    même commit, `extract-piece` redéployée ;
  - **72** `empreinte_unique_au_dossier` (COURSES-BASE-Q1) : les trois constantes `EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE` levées
    (l'application, `receive-email`, `plateforme-agreee`), `receive-email` PUIS `plateforme-agreee` redéployées, et seulement ensuite la
    migration, par l'outil ;
  - **74** `caisse_hors_des_pieces_reglees_par_le_releve` (COURSES2-Q1, fiche CAISSE74-migration) : par l'outil, puis
    `CAISSE_HORS_DES_PIECES_REGLEES_EN_BASE` levé dans le commit qui la range ;
  - **101** `regles_du_cabinet_avec_lui` (REGLESCAB) : les règles apprises pour tout le cabinet partent avec lui (la clé de
    `tiers_categories_cabinet` sur son cabinet, en cascade) ; le cabinet la colle (elle retire la clé pour la reposer), sur son accord ;
  - **119** `reprise_d_acompte_differee` : la reprise d'un acompte ne retient plus la suppression de son dossier (clé différée) ;
    par l'outil, sans drapeau ;
  - **122** `courses_de_la_chronologie_et_des_demandes` : la chronologie des ventes et la réponse à une demande se verrouillent
    (F4, D2) ; par l'outil, sans drapeau ;
  - **128** `retrait_d_un_import_de_releve` (IMPORT-COMPTE-Q1 (A)) : « Retirer cet import », le contrôle d'un relevé et ses
    mouvements libres d'un geste ; le cabinet la colle (`delete from`) ; `RETRAIT_D_UN_IMPORT_PREVU` baissé jusque-là ;
  - **131** `paiement_de_la_dette_reprise` (BIENREPRIS-Q1 (C)) : le paiement de la dette reprise d'un bien repris s'écrit d'un
    geste de la fiche du mouvement, et la validation le retient sans lui ; le cabinet la colle ; `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU`
    baissé jusque-là ; son retour se joue avant celui de la 75 ;
  - **140** `refus_sans_tiers` (PATIENT-SQL-Q1 (A)) : les deux refus du virement groupé ne nomment plus le tiers ; le cabinet la colle ;
    `REFUS_SANS_TIERS_EN_BASE` baissé jusque-là ;
  - **141** `refus_sans_nom_de_fichier` (PATIENTSQL-Q2, question posée au cabinet) : quatorze refus de six fonctions ne nomment plus le
    fichier d'une pièce ; par l'outil ; `REFUS_SANS_NOM_DE_FICHIER_EN_BASE` baissé jusque-là, la 140 posée avant.
  Aucune des préparées de cette liste n'est appliquée au 25/12/2026.
  À chaque déploiement qui touche les deux, **toujours `receive-email` avant `extract-piece`**. Preuve : le bloc A rend 337 plus le
  nombre de migrations appliquées, puis les trois contrôles de l'export. Si on l'oublie : rien ne casse — sans la 69, un compte
  ouvert en cours d'année n'a pas son solde d'ouverture écrit ; sans la 72, deux onglets qui déposent le même fichier au même instant
  font deux pièces (la 76, la seule qui cassait un dossier — celui d'un praticien à deux comptes dont le second a son 512 propre —,
  est en base depuis le 25/12/2026). Toute migration posée après l'étape 3 coûte un bouton par essai rejoué : tout se pose avant. Ne
  concernent pas ce dossier : la n° 29 (étape 4.6 seulement), la n° 20 (double authentification exigée en base, après le MVP,
  SEC2-Q1), les préparées des sociétés (12 à 18) et e7a.
- **1.2 `receive-email` et `agent-comptable` redéployées : FAIT** (`agent-comptable` v79 le 20/12/2026 au commit `3bb83223` ;
  `receive-email` v39 le 24/12/2026 au commit `72b1ab79`, PRATOFX-Q2 (A) : un relevé OFX ou QIF reçu par e-mail rangé en relevé
  bancaire). Les redéploiements qui restent suivent leurs préparées (1.1). Preuve : `list_edge_functions` rend ces versions.
- **1.3 L'accès d'essai retiré du dossier `test`** (RLSPREM-Q1 (A)). Le cabinet, onglet Accès de `test`, retire l'accès du compte
  client d'essai ; puis la session rejoue `supabase/essais/rls.sql` en production. Preuve : le bloc B rend 0 (il rend 1 le 24/12),
  puis `rls.sql` sans faute et toutes ses mutations qui mordent. Si on l'oublie : six contrôles des droits restent faux pour cette
  seule raison quand un vrai praticien entre. À faire avant l'étape 3.
- **1.4 Le compte du chef en double authentification.** Menu du compte, « Sécurité du compte ». Le membre d'équipe d'essai, sans mot
  de passe et banni, n'en a pas besoin : le bloc C le met à part. Preuve : le bloc C rend `avec_code` égal à `membres` (0 sur 1 le
  24/12). Si on l'oublie : un mot de passe volé suffit à lire un dossier réel.

```sql
-- A. Les migrations en production (337 le 25/12/2026, la dernière 20261225111411).
select count(*) as migrations, max(version) as derniere from supabase_migrations.schema_migrations;
-- B. L'accès du compte client d'essai au dossier test (attendu : 0).
select count(*) as acces_d_essai_a_test from memberships
where user_id = '797fe440-df8d-4b8e-828b-d148927bfd60' and dossier_id = '001c7ed7-c23b-4590-901e-693489f8af24';
-- C. Les membres réels du cabinet, et ceux qui ont une application d'authentification vérifiée.
select count(*) as membres,
  count(*) filter (where exists (select 1 from auth.mfa_factors f where f.user_id = c.user_id and f.status = 'verified')) as avec_code
from cabinet_admins c where c.user_id <> '3e3b0000-0000-4000-8000-000000000001';
```

- **1.5 Les drapeaux baissés qui touchent ce dossier** ne bloquent pas l'entrée des données. Chacun, et ce qui le lève :
  - `SAISIES_2035_EXPORTEES` (CC, CL, DE et le reste de DB) : la 2035 de 2025 déposée (2035S3-Q3) ; `CASES_SCM_ET_ETABLISSEMENT_PREVUES`
    (CD, CM, CG, BE) : la même, puis la migration n° 29 (CASES66-migration (B)) — étape 4.6 ;
  - **levés le 20/12/2026** : `CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU` (OFX-COUV-Q1 (A), OFXV-Q1 (A), OFXV-Q3 (B)) et
    `REMEDE_DU_RELEVE_PREVU` (retirer un mouvement entré deux fois ; REL-BQ1-Q10 (A), REMEDE-Q2 (A)) ;
    `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU` reste **baissé** : VALID-RELEVE-Q2 (A) préparée derrière lui (seul retient le relevé
    dont la carte offre un retrait ; les impasses avertissent ; `useClotureDuDossier.ts` lit déjà les citations) — le jour du oui ne
    lève que la constante. Baissé, l'attention et la carte de Banque restent, et l'écart du 512 au 31/12 retient toujours (VALID-BANQUE-Q1) ;
  - **levés le 25/12/2026, sans migration** : les données de patient — `TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU`
    (PATIENT-FEC-Q1 (A) : le tiers d'une pièce « autre » d'un dossier de santé tu au FEC, à la piste et aux exports),
    `PACK_SANS_NOM_DE_PATIENT_PREVU` (PATIENT-PACK-Q1 (A)), `REFUS_DES_PIECES_AUTRES_EN_SANTE` et sa jumelle de `proposer-categorie`
    (PATIENT-CAT-Q1 (A) ; `proposer-categorie` à redéployer) ;
  - **préparés, baissés** : `REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE` (PATIENT-DOC-Q1 (A), avec la 71 ; PATIENT-DOC-Q2 (D)) ; la simulation —
    `PROJECTION_ATTEND_LE_RELEVE_PREVUE` (SIM-COUV-Q1 (A) : « Ma simulation » et l'Estimation se taisent tant qu'un mois écoulé n'est
    pas reçu) ; l'OFX — `JOUR_LAISSE_OUVERT_DIT_PREVU` (OFXJOUR-Q1 (B) : l'aperçu dit le jour qu'un OFX laisse ouvert) ; janvier —
    `PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE` (PREMIERE-ANNEE-JANV-Q1 (B) : « Nouveau dossier » propose en janvier l'année
    précédente ; pour ce dossier, 2025 se saisit de toute façon, 4.1). Chacun se lève sur l'accord du cabinet, par un commit de la session ;
  - **levés** (le dépôt, 20/12/2026) : `JUMEAUX_A_L_IMPORT_PREVUS` (JUMEAUX-Q1 (A) : le même mois importé sous deux formats ne
    s'importe plus en double) et `CONVERSION_HEIC_PREVUE` (HEIC-Q2 : la photo HEIC se convertit en JPEG dans le navigateur) ; un essai
    sur un vrai iPhone reste à faire (étape 5) ;
  - PRAT-OFX-Q1 (A) : **fait** sans migration (le praticien dépose un OFX ou un QIF dans « Mes pièces », rangé en relevé ; par e-mail
    depuis `receive-email` v39) ; MAIL-REPONSE-Q2 (C) (`ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE`), PAGES-Q3 (B)
    (`PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE`) et SORTIE151-Q1 (A) (`RECETTES_D_AVANT_LA_REPRISE_PREVUES`) : baissés, préparées 66 à 68
    décidées (1.1) ; `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` (un bien du registre à usage mixte, MIXTE-Q1 : sans elle, la 2035 déduit
    sa dotation entière) : baissé jusqu'à la 65 ; `SOLDE_D_OUVERTURE_PREVU` (un compte bancaire ajouté) : baissé jusqu'à la 69 ;
    `EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE` : baissé jusqu'à la 72 ;
  - `DU_CONTRE_PAYE_PREVU` (ce que l'assurance maladie doit) : DU-Q1, après un premier import réel des deux côtés ;
  - `BAREME_DU_DERNIER_MILLESIME_PREVU`, `COTISATIONS_A_LA_VALIDATION_PREVUES` et `BANQUE_AU_RELEVE_BLOQUANTE_PREVUE` sont levés.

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
  champ propose 2027 (`PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE` baissé) : le corriger à la main. Informations : le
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
  par le solde d'ouverture saisi (OFX-COUV-Q1 (A)), et sans l'un ni l'autre ne couvre aucun mois. Le même mois sous deux formats est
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

1. Accorder les gestes de 1.1, dans l'ordre de la chaîne : la session applique par l'outil les 65 et 73, 66, 67, 68, la 72 (après la 69, la 70 et la 71),
   la 74, les 119, 122 et 141, et redéploie les fonctions qui les suivent ; le cabinet colle la 69 (après `agent-comptable`
   redéployée), la 70 et la 71 (toutes trois avant la 72), puis les 101, 128, 131 et 140 ; trancher
   BANQUENEUF-Q1 à Q5. Fait : les n° 57 et 64 collées (333, 334), la n° 63 collée et les n° 76 et 75 appliquées par l'outil (335 à
   337, le 25/12/2026), `receive-email` v39 et `agent-comptable` v79 (1.2).
2. Accorder, ou non, la levée des drapeaux préparés du 24/12/2026 (1.5) et VALID-RELEVE-Q2.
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
24/12 ; elle comptera les fichiers absents de « Démonstration » tant qu'il reste, § 2). Les deux fichiers portent le texte lu des pièces : sur un support du cabinet, chiffré. Si on l'oublie : un fichier perdu ne se
retrouve nulle part.

## 8. Le premier mois : ce que la session surveille

À chaque reprise : les pièces jointes écartées (bloc H) et le journal de `receive-email`, qui ne vit qu'un jour, pour décider des
éléments d'un e-mail qui ne sont pas des pièces jointes (ligne 22.7) ; les journaux des Edge Functions ; les valeurs de 2027 à guetter
(`docs/valeurs-a-guetter.md`, MILL2027-Q1 : le barème kilométrique, le PASS, les cotisations…, rien saisi sans sa source). Chaque
lundi, le contrôle des tests sous quatre fuseaux : un rouge se dit au cabinet.

```sql
-- G. La dernière copie des fichiers attestée.
select faite_le, nb_dossiers, nb_fichiers, nb_ecarts, nb_manquants from copies_des_fichiers order by faite_le desc limit 1;
-- H. Les pièces jointes écartées du dossier réel sur sept jours, par raison.
select raison, count(*) from pieces_jointes_ecartees
where dossier_id = '<identifiant du dossier réel>' and recue_le > now() - interval '7 days' group by raison;
```

## 9. Ce qui attend encore une décision ou une écriture, et touche ce dossier

- **Décisions du cabinet** : BNPPRO-DATE-Q1 (attendre de connaître la banque du praticien) ; DU-Q1 (après un premier import des
  paiements de l'assurance maladie) ; 2035S3-Q3 et la migration n° 29 (la 2035 de 2025 déposée) ; BANQUENEUF-Q1 à Q5 (la 69).
  Tranchées depuis le 20/12/2026 : CC2035-Q1 et COT-DEBUT-Q2 (A) ; DEMO-SORT-Q1 (« Démonstration » gardé tant que le cabinet présente
  l'application). HEIC-Q2 est levée dans le dépôt, son essai d'iPhone reste à faire.
- **À appliquer** (1.1), chacune avec ses gestes : décidées, les n° 65 puis 73, 66, 67, 68 et 69 ; préparées le 24/12/2026, leur
  accord à demander au cabinet, les n° 70, 71 et 72 ; préparées le 25/12/2026, leur accord à demander de même, les n° 74, 101 (elle supprime en cascade), 119, 122, 128, 131 (son drapeau levé dans le même pas), 140 et 141 (la 76 et la 75, décisives pour un praticien à
  deux comptes au 512 propre, 4.1, sont en base depuis le 25/12/2026) ;
  `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU` est levé depuis le 25/12/2026 (VALID-RELEVE-Q2 (A)) ; les drapeaux du 24/12 (1.5), leur levée. Levés le
  20/12/2026 : OFX-COUV-Q1, OFXV-Q1, OFXV-Q3, REL-BQ1-Q10, REMEDE-Q2 ; PRAT-OFX-Q1 fait, PRATOFX-Q2 déployé (v39).
- Pour un médecin de secteur I, MEDS4 attend la loi de finances pour 2026 promulguée.
