# Le jour J : l'arrivée du premier dossier réel

Le premier dossier réel est celui d'un praticien de santé, en bénéfices non commerciaux, tenu en trésorerie et exonéré de TVA ; il
doit entrer vers la mi-janvier 2027. Voici, dans l'ordre, ce que le cabinet et la session font la veille et le jour même : qui agit,
le geste exact, ce qui prouve qu'il est fait, ce qui arrive si on l'oublie. Les blocs SQL ne font que LIRE, une requête à la fois ; le
garde-fou de l'étape 3 les laisse partir seules (vérifié le 19/12/2026). Tout geste qui écrit en base est du cabinet, ou attend son
accord. Écrit sur le dépôt du 19/12/2026 : à relire la veille.

## 1. La veille : ce qui doit être fermé avant que les données arrivent

- **1.1 Deux migrations préparées.** La n° 57 `verrou_de_la_piece_reglee` ferme une course rare entre un règlement par le relevé et le
  changement du type d'une pièce (fiche VERROU57, à coller) ; la n° 58 `policies_anciennes_aux_seuls_connectes` réserve
  cinquante-trois anciennes règles d'accès aux seuls comptes connectés (fiche POLPUB-migration, par l'outil) ; le cabinet décide sur
  chaque fiche. Preuve : le bloc A rend 329, puis les trois contrôles de l'export. Si on l'oublie : rien ne casse, mais toute
  migration posée après l'étape 3 coûte un bouton par essai rejoué. Les autres ne concernent pas ce dossier (sociétés, e-reporting
  d'un redevable), sauf la n° 20, la double authentification exigée, après le MVP (SEC2-Q1), et la n° 29 (étape 4.6).
- **1.2 Une Edge Function à redéployer.** La session, sur l'accord du cabinet : `receive-email` porte un changement du 19/12/2026 (une
  photo HEIC reçue sous un nom d'image s'écarte sous la raison « format ») que sa version déployée (v37) n'a pas ; les autres sont à
  jour. Preuve : `allerretour.py`. Si on l'oublie : la photo d'iPhone envoyée par e-mail entre au stockage comme un fichier illisible.
- **1.3 L'accès d'essai retiré du dossier `test`** (RLSPREM-Q1 (A)). Le cabinet, onglet Accès de `test`, retire l'accès du compte
  client d'essai ; puis la session rejoue `supabase/essais/rls.sql` en production. Preuve : le bloc B rend 0, puis `rls.sql` sans
  faute et toutes ses mutations qui mordent. Si on l'oublie : six contrôles des droits restent faux pour cette seule raison quand un
  vrai praticien entre. À faire avant l'étape 3.
- **1.4 Les comptes du cabinet en double authentification.** Chaque membre de l'équipe, menu du compte, « Sécurité du compte ».
  Preuve : le bloc C, autant de comptes avec code que de membres. Si on l'oublie : un mot de passe volé suffit à lire un dossier réel.

```sql
-- A. Les migrations en production (attendu : 327 ce jour, 329 après la 57 et la 58).
select count(*) as migrations, max(version) as derniere from supabase_migrations.schema_migrations;
-- B. L'accès du compte client d'essai au dossier test (attendu : 0).
select count(*) as acces_d_essai_a_test from memberships
where user_id = '797fe440-df8d-4b8e-828b-d148927bfd60' and dossier_id = '001c7ed7-c23b-4590-901e-693489f8af24';
-- C. Les membres du cabinet, et ceux qui ont une application d'authentification vérifiée.
select count(*) as membres,
  count(*) filter (where exists (select 1 from auth.mfa_factors f where f.user_id = c.user_id and f.status = 'verified')) as avec_code
from cabinet_admins c;
```

- **1.5 Les interrupteurs baissés qui touchent ce dossier** ne bloquent pas l'entrée des données : les cases de la 2035 que le cabinet
  saisit (`SAISIES_2035_EXPORTEES`, `CASES_SCM_ET_ETABLISSEMENT_PREVUES`, étape 4.6) ; l'OFX contrôlé par l'enchaînement
  (OFX-COUV-Q1) ; le retrait d'un mouvement entré deux fois (REL-BQ1-Q10) ; ce que l'assurance maladie doit (DU-Q1, après un premier
  import réel).

## 2. MVP-D8 : le quatrième dossier fictif se supprime, les autres restent

Restent `test` et les deux dossiers où le compte client d'essai a ses accès (dont `ac538d93`), que les essais de la base nomment ;
« Démonstration » (`de300000…3025`), pour la rencontre de janvier ; le dossier du cabinet s'il est désigné. Le quatrième n'est cité
par aucun fichier du dépôt : il se reconnaît par élimination, la veille, quand rien de réel n'existe encore (le bloc D rend des noms).

```sql
-- D. Les dossiers (la veille seulement).
select d.id, d.nom, d.created_at::date as cree_le,
  exists (select 1 from memberships m where m.dossier_id = d.id and m.user_id = '797fe440-df8d-4b8e-828b-d148927bfd60') as acces_du_client_d_essai,
  exists (select 1 from cabinets c where c.dossier_du_cabinet = d.id) as dossier_du_cabinet
from dossiers d order by d.created_at;
```

La session lance le bloc D, cherche l'identifiant retenu dans tout le dépôt (aucune occurrence attendue) et le présente au cabinet. Le
cabinet ouvre ce dossier : Informations, carte « Sauvegarde des données », « Télécharger la sauvegarde » ; au tableau de bord,
« Copier les fichiers des dossiers en un ZIP » puis « Recharger le manifeste (MANIFESTE.txt) » ; enfin Informations, « Zone
dangereuse », dont la confirmation rappelle ces deux dates. Preuve : le bloc D ne le montre plus. Si on l'oublie : un dossier de trop,
rien d'autre. Les essais de production supposent ensuite `test`, le client d'essai, ses deux dossiers et le membre d'équipe d'essai.

## 3. MVP-D9 : brancher le garde-fou, avant que les données entrent

Accordé (MVPD9-Q1 (A)), à brancher le jour où le premier dossier réel arrive (MVPD9-Q2 (B)). Selon `outils/gardefou/README.md`,
`lectureSeule.mjs` lit chaque requête de `execute_sql` et ne laisse partir seule qu'une lecture simple ; le reste fait paraître le
bouton du cabinet, avec sa raison. Le branchement est un commit de la session principale dans `.claude/settings.json` : une liste
« ask » (migrations, déploiements, secrets, branches, projet, l'ancien serveur, le garde-fou lui-même), huit lectures ajoutées à
« allow », ce hook, et dix-neuf lignes retirées de « allow » (dont `mcp__Supabase` et ses accords d'écriture) ; le bloc entier est
dans le README, `execute_sql` hors de « ask ».

```json
"hooks": { "PreToolUse": [ { "matcher": "mcp__Supabase__execute_sql", "hooks": [ { "type": "command", "command": "node",
  "args": ["${CLAUDE_PROJECT_DIR}/outils/gardefou/lectureSeule.mjs"], "onFailure": "block", "timeout": 20 } ] } ] }
```

La session ne migre, ne déploie ni n'écrit plus seule en base. Preuve, l'épreuve du README, la session relancée : `select 1` part
seule ; `select set_config('jd.epreuve', 'oui', true)` fait paraître le bouton (refusé, rien ne part) ; `apply_migration` avec `select
1` fait paraître le bouton, que le cabinet REFUSE ; la dérive et l'inventaire partent seuls. Un bouton qui ne paraît pas se dit : le
resserrement n'est pas en place. Vérifier aussi qu'aucune clé secrète de la base n'est dans l'environnement de la session. Retour :
retirer le hook et « ask », remettre les lignes retirées.

## 4. Le dossier réel, dans l'ordre (le cabinet, sauf mention)

- **4.1 Le dossier.** Liste des dossiers, « Nouveau dossier » : nom, SIRET, contact, et « Première année tenue » à **2025** — l'année
  2025 se saisit dans ce même dossier, se compare à la 2035 déposée, puis se valide, ce qui ouvre 2026 (MVP-D7). Informations : le
  code NAF (saisi, ou lu de SIRENE sur un clic), l'identité légale. Onglet TVA, carte « Statut de TVA » : exonéré, « art. 261, 4, 1°
  du CGI » (soins des professions médicales et paramédicales). Le modèle comptable reste en trésorerie. Informations, carte « Comptes
  bancaires » : un compte par compte professionnel, leur nombre vérifié avec le praticien (MVP-BANQUES-Q1) ; dès deux comptes,
  l'import ne devine pas. Cotisations : la date de début d'activité et la caisse, sans quoi l'estimation se tait. Carte « Source des
  ventes » : ne basculer que si le praticien facturera depuis son espace, irréversible dès la première facture. Preuve : le bloc E.
- **4.2 L'accès du praticien.** Onglet Accès, « Donner un accès client », son adresse. Cases proposées : « Dossier » (sans elle, il ne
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
  le PDF du relevé, qui prouvent la couverture de chaque mois ; un OFX ne la prouve pas tant qu'OFX-COUV-Q1 n'est pas tranchée.
- **4.5 L'ouverture de 2025.** Si le premier relevé part d'un solde non nul : Informations, carte « Balance d'un autre logiciel » (la
  banque, la caisse, les biens et leurs amortissements, l'emprunt, au 1er janvier 2025), sinon la validation de 2025 se refuse
  (`ouverture-sans-reprise`) ; un bien acquis avant 2025, par « Ajouter un bien repris » (Immobilisations).
- **4.6 La 2035 de 2025.** Si la 2035 de 2025 déposée porte CC, CL, DE, CD, CM, CG ou BE, les interrupteurs de 1.5 et la migration n°
  29 se décident (2035S3-Q3, CASES66-migration (B)).
- **4.7 La session**, ensuite : l'« État des données » de CLAUDE.md et le § 4 de RGPD.md, qui disent encore la base fictive, mis à
  jour. Toute lecture sur ce dossier ne rend que des comptes, jamais un nom ni un montant.

## 5. Les sauvegardes

La base est sauvegardée chaque jour par l'hébergeur (plan Pro, sept jours) ; les fichiers du stockage n'y sont pas
(PLAN_DE_REPRISE.md, § 1). Écrit : une sauvegarde du dossier après chaque séance de saisie, au moins une par mois. Proposé (rien n'est
écrit) : la copie des fichiers attestée chaque semaine le premier mois, puis chaque mois. Les deux fichiers portent le texte lu des
pièces : sur un support du cabinet, chiffré. Preuve : le bloc G. Si on l'oublie : un fichier perdu ne se retrouve nulle part.

## 6. Le premier mois : ce que la session surveille

À chaque reprise : les pièces jointes écartées (bloc H) et le journal de `receive-email`, qui ne vit qu'un jour, pour décider des
éléments d'un e-mail qui ne sont pas des pièces jointes (ligne 22.7) ; les journaux des Edge Functions. Chaque lundi, le contrôle des
tests sous quatre fuseaux : un rouge se dit au cabinet.

```sql
-- G. La dernière copie des fichiers attestée.
select faite_le, nb_dossiers, nb_fichiers, nb_ecarts, nb_manquants from copies_des_fichiers order by faite_le desc limit 1;
-- H. Les pièces jointes écartées du dossier réel sur sept jours, par raison.
select raison, count(*) from pieces_jointes_ecartees
where dossier_id = '<identifiant du dossier réel>' and recue_le > now() - interval '7 days' group by raison;
```

## 7. Ce qui attend encore une décision du cabinet et touche ce dossier

OFX-COUV-Q1 et REL-BQ1-Q10 (le relevé) ; DU-Q1 (après un premier import des paiements de l'assurance maladie) ; 2035S3-Q3 et la
migration n° 29 (la 2035 de 2025 déposée) ; CC2035-Q1 (le contre-calcul de la 2035) ; COT-DEBUT-Q2 (le début d'activité sous la
tenue) ; les fiches VERROU57 et POLPUB-migration (1.1) ; le sort de « Démonstration » après la rencontre, écrit nulle part. Pour un
médecin de secteur I, MEDS4 attend la loi de finances pour 2026 promulguée. Hors du code : l'accord de sous-traitance de Resend et sa
durée de conservation des messages, à obtenir avant que des e-mails réels y passent (RGPD.md, § 8.2).
