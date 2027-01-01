# Plan de reprise — jd-precompta

À lire le jour où quelque chose a disparu. Ce document dit ce qui existe pour repartir, ce qui
n'existe pas, dans quel ordre s'y prendre, et comment savoir qu'on a réussi.

Il est dans le dépôt Git, et pas dans Notion ni dans l'application, pour une raison simple : un plan
de reprise hébergé sur ce dont il faut se passer n'est pas un plan de reprise.

---

## 1. Le fait qui commande tout le reste

**Le projet Supabase est au plan Pro depuis le 12/11/2026** (vérifié ce jour par `get_organization`
sur `dloewvpmposfbvdwtqfz` : `plan: pro`). Jusque-là, au plan `free`, aucune sauvegarde automatique
n'existait (constat du 18/09/2026).

Ce que le plan Pro apporte, et ce qu'il n'apporte pas :

- **La base est sauvegardée chaque jour par l'hébergeur**, gardée sept jours, restaurable depuis le
  tableau de bord (Database, Backups). C'est la sauvegarde qui ne dépend de personne. La restauration
  à un instant donné (PITR) reste une option payante à part, non prise.
- **Les fichiers du stockage n'y sont pas** : la sauvegarde de l'hébergeur porte les tables, pas les
  pièces, les packs ni les logos rangés dans les seaux. Les fichiers se gardent par la copie des fichiers
  sur un support du cabinet (INAL6), la seule qui les porte TOUS ; le pack d'un dossier n'en porte qu'une
  partie (les pièces validées et datées de sa période).
- **La sauvegarde produite par l'application garde son rôle** : elle restaure UN dossier, à un autre
  instant que la sauvegarde quotidienne, et elle porte les logos des factures. Tenir un rythme écrit :
  une par dossier après chaque séance de saisie, et au moins une par mois.
- Le même passage ouvre `auth_leaked_password_protection` (voir CLAUDE.md) : le cabinet a activé le
  refus des mots de passe divulgués le 12/11/2026 (Authentication, au tableau de bord), et relevé la
  longueur minimale à 10 le même jour. Un projet remonté ailleurs reprend ces deux réglages.

---

## 2. Ce qui est sauvegardé, et par quoi

Trois choses différentes, trois mécanismes différents. Aucun ne couvre les autres.

| Ce qu'il faut | Où c'est | Comment on le récupère |
|---|---|---|
| **Les lignes** (dossiers, pièces, mouvements, écritures, factures, catégories, rapprochements), **et le logo des factures** (depuis l'étape A5c2b) | Base Postgres ; le logo, dans le seau `ventes` | Onglet **Informations** d'un dossier → « Télécharger la sauvegarde ». Un fichier JSON par dossier, qui porte aussi, en base64, le fichier de chaque logo des factures qu'une version des paramètres désigne (format 2). |
| **Les fichiers** (justificatifs, documents, packs, logos des factures) | Supabase Storage — 5 seaux : `pieces` (privé), `packs` (privé), `cabinet-logos` (public), `ventes` (privé, le logo des factures d'un dossier, depuis l'étape A5c1, et l'original d'une facture reprise), `documents-cabinet` (privé, les documents que le cabinet met à disposition, depuis le 03/12/2026). 148 fichiers, 23 Mo au 18/09/2026 | La copie des fichiers sur un support du cabinet (tableau de bord, INAL6) : un ZIP de tous les dossiers, chaque pièce de tout statut et de tout exercice, sa version lisible, chaque document divers, chaque original repris et chaque document que le cabinet met à disposition (seau `documents-cabinet`), relus à leur SHA-256, et un manifeste qui dit les écarts et les manquants ; elle ne compte qu'au manifeste rechargé. Le pack (onglet Packs ; la zone dangereuse n'en construit plus depuis SAUV-Q1, elle renvoie à la sauvegarde et à cette copie) n'en porte qu'une partie : les pièces VALIDÉES et datées, ni celles à valider, ni les sans-date, ni les documents divers (relecture adverse du 27/11/2026). L'export global d'un cabinet de l'écran super-admin est retiré (EXPCAB-Q1 (B)) : la copie des fichiers le remplace. Le logo des factures, par la sauvegarde du dossier (ligne au-dessus). |
| **Le code** (application, Edge Functions, schéma des migrations) | Dépôt Git GitHub | `git clone`. |

**Une sauvegarde de lignes sans les fichiers rend un dossier où chaque pièce pointe un justificatif
absent. Un pack sans les lignes rend un tas de PDF sans comptabilité.** Il faut les deux, faits le
même jour.

### Le fichier de sauvegarde est une donnée sensible

Il contient, en clair, le texte OCR intégral des pièces (`piece_textes_ocr`), qui sur les dossiers de
santé porte des noms de patients, des dates de naissance et des numéros de sécurité sociale. Et depuis
l'étape A5c2b (17/10/2026), le logo des factures du dossier — pour un entrepreneur individuel, une image
qui peut porter son nom, sa signature ou son visage.

Il ne contient PAS le `client_secret` OAuth Super PDP (`superpdp_credentials`), la connexion
bancaire (`connexions_bancaires`) ni la connexion à la plateforme agréée du client
(`connexions_plateformes`, depuis le 07/10/2026), contrairement à ce que ce paragraphe affirmait jusqu'au
30/09/2026 : la sauvegarde se lit avec la session du navigateur, et ces trois tables n'ont AUCUNE policy —
seules leurs Edge Functions les atteignent. Elles en sortent donc vides, et c'est voulu (voir le §3).
Sont dans le même cas, relevés le 28/11/2026 dans l'export : les compteurs de numérotation (`facture_numerotation`,
`devis_numerotation`, `contacts_numerotation`), le registre des lots de télétransmission et la clé de leurs empreintes
(`lots_teletransmission_importes`, `cles_des_lots_teletransmission`). Le manifeste de chaque sauvegarde le dit (« hors
périmètre », `src/lib/restaurationInterrompue.ts`), et l'écran de la restauration aussi. Ce qui est au CABINET et non au
dossier n'y est pas non plus (§4, étape 4), dont la désignation du dossier du cabinet (`cabinets.dossier_du_cabinet`).
Ni les deux compteurs du jour des Edge Functions, en base depuis le 14/12/2026 (321 et 322) : `envois_du_jour` (les e-mails
envoyés par dossier et par jour de Paris, MAIL-PLAFOND-Q1) et `pages_du_jour` (les pages lues pour la réception par e-mail,
EXTRACT-PAGES-Q1), écrits par `send-email` et `extract-piece` seules, sous la clé du service, hors de l'export d'un dossier. Un
dossier restauré repart sans eux : le jour de sa restauration, un accès client peut encore envoyer jusqu'à trente e-mails, et la
réception lire jusqu'à 10 000 pages, comme si rien n'était parti ce jour-là ; le lendemain, tout est comme avant. Rien à refaire
à la main. De même, hors de l'export et sans rien à refaire, les deux journaux de la lecture et de la réception (en base depuis le
03/12/2026, EDGE-Q1 et EDGE-Q2) : `lectures_directes_d_extract_piece` (un compteur par compte et par jour de Paris, 500 lectures
au plus) et `receptions_reservees` (l'empreinte des identifiants d'une pièce jointe reçue, pour qu'un rejeu ne dépose rien deux fois).

Il se range comme on rangerait un dossier papier de ces mêmes clients. Jamais dans un dépôt Git,
jamais en pièce jointe d'un courriel ordinaire, jamais sur un service de partage grand public.

---

## 3. Ce qui n'est PAS sauvegardé, et qu'il faudra refaire à la main

C'est la partie du plan qu'on découvre d'habitude en pleine reprise. Elle est ici pour qu'on la
découvre avant.

1. **Les comptes utilisateurs** (`auth.users` — 2 comptes au 18/09/2026). Ni lus, ni restaurés.
   Ce n'est pas un oubli : ils appartiennent à Supabase Auth, pas au schéma applicatif. Mais quatre
   colonnes du schéma les exigent en NOT NULL — `cabinet_admins.user_id`,
   `dossier_assignations.user_id`, `memberships.user_id`, `packs.generated_by` — et **aucune ne se
   contourne en écrivant NULL**. Il faut donc recréer les comptes AVEC LEURS IDENTIFIANTS D'ORIGINE
   (les UUID), sinon la restauration s'arrête sur les accès clients, les affectations d'équipe et
   l'historique des packs. Le manifeste de chaque sauvegarde liste les UUID attendus.

   **Les dix autres colonnes qui visent `auth.users` arrêtent AUSSI la restauration** (docs-plan-de-reprise#2, relecture du
   01/01/2027, établi sur une copie de réplique : 23503 `pieces_uploaded_by_fkey`) : elles acceptent NULL, mais gardent leur
   clé étrangère, et la restauration réinsère leur valeur telle quelle — `pieces.uploaded_by`, `piece_commentaires.auteur_id`,
   `emails_envoyes.envoye_par`, `agent_conversations.created_by`, `emprunts.created_by`, `comptes_courants_associes.created_by`,
   `mouvements_cca.created_by`, `supplements.created_by`, `previsionnels_bancaires.updated_by` (et `super_admins.user_id`, hors
   de la sauvegarde d'un dossier). `on delete set null` n'agit qu'à la suppression d'un compte, jamais à une insertion qui en
   cite un absent. Les « facultatifs » du manifeste (`comptes.facultatifs`, par exemple le déposant d'un accès client retiré
   depuis) se recréent donc avec leur UUID comme les « obligatoires », avant l'étape 5 : les cartes de la sauvegarde et de la
   restauration les comptent ensemble (`comptesDitsPourLaRestauration`). Rien ne met à nul l'auteur d'un compte absent — ce
   serait perdre un lien sans le dire.

   **Et pas en recopiant leurs lignes** (relevé le 11/10/2026) : `auth.users.confirmed_at` est une colonne GÉNÉRÉE
   (`least(email_confirmed_at, phone_confirmed_at)`, lue au catalogue de la production), et Postgres refuse toute
   insertion qui lui donne une valeur autre que DEFAULT — NULL compris — en 428C9, avant d'écrire une ligne : un
   `insert … select *` depuis une copie d'`auth.users`, ou une ligne recopiée telle quelle, s'arrête là. Une recopie par
   SQL omet la colonne de sa liste, et la base la recalcule ; l'API d'administration (`auth.admin.createUser`) ne l'écrit
   pas, et prend l'`id` d'origine selon le client installé (`AdminUserAttributes.id`, `@supabase/auth-js` 2.112.4) — à
   éprouver avec le reste (§6). C'est le piège que la restauration avait avec `piece_textes_ocr.texte_md5` (§6).
2. **La ligne du cabinet** (`cabinets`). Une sauvegarde est par dossier ; elle suppose son cabinet
   déjà présent. Le manifeste donne son identifiant, et la restauration refuse de commencer s'il
   manque. Et le catalogue des rôles comptables (`roles_comptables`, ligne 43) : une sauvegarde de dossier
   ne le porte pas — la migration `plan_comptable_des_dossiers` le pose dans toute base, donc le rejeu
   du schéma ; la restauration lit dans la base d'arrivée chaque rôle que le plan du dossier désigne,
   et refuse de commencer s'il en manque un.
3. **Les secrets de fonctions** — à reposer à la main dans les secrets du projet, et listés un par
   un au bas de cette section (« Les variables d'environnement, une par une »). Ce point tenait en
   une ligne jusqu'au 25/09/2026 — « `RESEND_API_KEY`, les identifiants Bedrock » — et en oubliait
   quatre, dont `AWS_TEXTRACT_BUCKET`, sans lequel aucun PDF ne se lit.
4. **Le domaine d'envoi et de réception** `precompta.jdarnis.fr` chez Resend (vérification DNS),
   **et le webhook de réception.** Celui-ci appelle `https://<projet>.supabase.co/functions/v1/receive-email`
   (un seul webhook, sur `email.received`, vérifié le 21/09/2026) : un projet recréé change cette
   adresse, il faut donc le repointer. Et le secret de signature appartient au WEBHOOK, pas au
   compte : un webhook recréé en porte un nouveau, à reposer dans `RESEND_WEBHOOK_SECRET` — sans quoi
   chaque e-mail entrant est refusé en 401 (« Signature invalide ») et les pièces envoyées par les
   clients n'arrivent plus dans l'application.
5. **Rien sur le schéma — cette ligne était la faiblesse principale de ce plan. Elle est fermée pour le
   CONTENU, pas encore pour la PROCÉDURE** (voir la fin de ce point et le §4, étape 2).
   Les migrations du projet (82 au 04/10/2026) sont exportées dans `supabase/schema/`, une par
   fichier, telles que la base les a enregistrées, et vérifiées par empreinte agrégée. Elles restent
   un EXPORT : la source de vérité est la base, les migrations continuent de s'appliquer par l'outil
   MCP, et l'export peut donc dériver. `supabase/schema/README.md` donne la requête qui le vérifie en une
   ligne — à rejouer avant de compter dessus, et après toute nouvelle migration.

   **ET ELLE N'ÉTAIT FERMÉE QU'AUX DEUX TIERS, jusqu'au 22/09/2026.** Les migrations ne portent que
   **30 `create table` pour 41 tables** : douze tables ont été créées hors `apply_migration` et
   n'existaient donc dans aucun fichier — dont `lignes_bancaires`, la plus grosse table du projet,
   et `ecritures_brouillon`, le cœur comptable. Ce plan promettait un schéma reconstructible en
   s'appuyant sur une empreinte qui compare les FICHIERS aux MIGRATIONS, jamais les migrations au
   SCHÉMA. Le trou est comblé par `supabase/schema/socle/1_tables_sans_migration.sql` (instantané
   généré depuis `pg_catalog`, éprouvé par `supabase/essais/socle.py`), et gardé à chaque build par
   `src/lib/sauvegardeTables.test.ts`.

   **ET UN SECOND TROU, trouvé le 29/09/2026** : six colonnes et cinq objets ajoutés hors migration à
   des tables que les migrations CRÉENT — `categories.compte_comptable` et `poste_2035`,
   `pieces.storage_hash`, `dossiers.assujetti_tva`, l'adresse de collecte par e-mail. Comblé par
   `socle/2_objets_sans_migration.sql`, et trouvé par `supabase/essais/inventaire.py`, qui compare nom
   par nom tout le catalogue à ce que l'export reconstruit. **Ce qui reste ouvert : aucune procédure
   ne rejoue cet export, et celle qu'écrivait le §4 échoue** — voir son étape 2.
6. **Les réglages d'authentification** du tableau de bord Supabase : aucun fichier de ce dépôt ne
   les porte. Les comptes sont créés avec leur mot de passe par `create-cabinet`,
   `create-team-member` et `create-client-access` ; mais depuis le 09/10/2026 l'application envoie
   un lien par e-mail — « Mot de passe oublié », sur l'écran de connexion —, et ce lien ne marche
   qu'avec ces réglages :
   - Authentication → URL Configuration : Site URL `https://compta.jdarnis.fr`, et
     `https://compta.jdarnis.fr/**` parmi les adresses de redirection (l'application demande le
     retour sur `https://compta.jdarnis.fr/`) ;
   - Authentication → Emails → SMTP Settings : `smtp.resend.com`, port 465, utilisateur `resend`,
     expéditeur `no-reply@precompta.jdarnis.fr` (nom « JD Precompta »), et pour mot de passe une clé
     d'API de Resend à part, limitée à l'envoi — jamais celle de `send-email`, et elle ne se relit
     pas : on en recrée une ;
   - Authentication → Rate Limits : 30 e-mails par heure, la valeur que pose un SMTP personnalisé ;
   - Sign In / Providers → Email : longueur minimale des mots de passe à 10 (la règle de l'écran et
     des trois fonctions), durée du lien à 3 600 secondes (le modèle l'annonce) ;
   - même page, les sortes de caractères exigées des mots de passe : minuscules, majuscules, chiffres
     et symboles (posées par le cabinet le 10/10/2026). Les quatre écrans qui posent un mot de passe
     (l'onglet Accès, l'équipe, un nouveau cabinet, le nouveau mot de passe) en portent un REFLET —
     `lib/recuperationMotDePasse.ts`, `REGLE_DU_MOT_DE_PASSE` —, qu'ils disent sous le champ et
     appliquent avant tout appel ; la réponse du service reste celle qui fait foi, et les trois
     fonctions qui créent des comptes disent son refus en français. Un réglage changé ici se reporte
     là, et inversement : sinon l'écran refuse ce que le service accepterait, ou le service refuse —
     en le disant — ce que l'écran a laissé partir ;
   - Emails → Templates → « Reset Password », en français :

     ```
     Objet : Choisir un nouveau mot de passe — JD Precompta

     <h2>Choisir un nouveau mot de passe</h2>
     <p>Bonjour,</p>
     <p>Une demande de nouveau mot de passe a été faite pour le compte {{ .Email }} sur JD Precompta.</p>
     <p><a href="{{ .ConfirmationURL }}">Choisir un nouveau mot de passe</a></p>
     <p>Ce lien ne sert qu'une fois et expire au bout d'une heure. Si vous n'êtes pas à l'origine de cette demande,
     ignorez ce message : votre mot de passe actuel reste valable.</p>
     ```

   Ce modèle n'est consigné nulle part ailleurs que dans ce plan : qu'il soit posé tel quel au tableau de bord se vérifie
   à la main (CLAUDE.md, « Mot de passe oublié », le note encore à faire au 28/11/2026).

   **L'inscription publique est à FERMER** (Authentication → Sign In / Providers, « Allow new users
   to sign up ») : aucun écran ne s'en sert — les trois fonctions ci-dessus passent par
   `auth.admin.createUser`, que ce réglage n'affecte pas —, et un projet neuf la laisse ouverte, ce
   qui donne une vraie session à qui détient la clé publique et une adresse jetable. Rien ne se lit
   alors dans les données (la RLS exige un rattachement, voir `rls.sql`, invariant 2), et
   `extract-piece` exige elle aussi un compte rattaché ; mais c'est une porte que rien d'autre ne
   ferme. **Sur le projet actuel, elle était encore ouverte le 26/09/2026** (lu sur
   `/auth/v1/settings`, `disable_signup: false`) — **fermée par le cabinet le 10/10/2026** (`disable_signup: true`, relu
   sur `/auth/v1/settings` ; HISTORIQUE.md) : un projet recréé la rouvre, ce point vaut donc à chaque reprise. Et depuis le
   SMTP de Resend (09/10/2026), elle laisse aussi n'importe qui faire partir des e-mails de
   confirmation depuis `no-reply@precompta.jdarnis.fr`, vers n'importe quelle adresse, jusqu'à 30 par
   heure.
7. **Les identifiants Super PDP, les connexions bancaires et les connexions aux plateformes agréées des
   dossiers.** Leurs tables (`superpdp_credentials`, `connexions_bancaires`, `connexions_plateformes`)
   n'ont aucune policy : la sauvegarde, lue avec la session du navigateur, en rend zéro ligne — 2
   identifiants Super PDP en base au 30/09/2026, et aucune policy qui laisse le navigateur les lire. Un
   dossier restauré a donc perdu les trois : le `client_secret` Super PDP se ressaisit (« Facturation
   électronique — Super PDP », onglet Justificatifs), la banque se reconnecte (onglet Banque) — ce
   que seul le titulaire du compte peut faire, son consentement étant de toute façon lié à la session
   perdue —, et l'identifiant et le secret que l'entreprise a ouverts au cabinet sur sa plateforme agréée
   se ressaisissent (onglet Justificatifs), ou se redemandent à l'entreprise. Les mouvements et les
   factures déjà importés, eux, sont dans la sauvegarde : l'identifiant externe d'un mouvement et le flux
   d'une facture (`flux_hote`, `flux_id`) dédoublonnent ce que la nouvelle connexion récupère une seconde
   fois. Seul le point d'où repart la recherche des factures est perdu : la première recherche repart du
   début, et ne réimporte rien de ce qui est déjà là.

   **Et, depuis le 20/11/2026 (BOR3), le registre des lots de télétransmission et la clé de leurs empreintes**
   (`lots_teletransmission_importes`, `cles_des_lots_teletransmission`) : aucune policy, la sauvegarde les lit vides, et
   c'est voulu — une empreinte d'un numéro de lot se renverserait avec sa clé (RGPD.md §8.7). Un import du facturé à
   l'assurance maladie restauré ne reconnaît donc plus ses lots : la base refuse tout lot créé dans sa période tant qu'il
   n'est pas retiré (« Un lot de l'envoi, créé le …, tombe dans la période d'un import sans registre de ses lots … », les
   mots de `message_de_l_import_apres_la_purge`, en base depuis le 30/11/2026, qui disent aussi le cas d'un import purgé de
   ses empreintes), puis ses bordereaux se réimportent. Les paiements NOEMIE, eux, sont des agrégats sans registre : ils reviennent avec le dossier.

   **Et, depuis le 29/11/2026 (RGPD5-Q1 et Q2, migration `purges_de_minimisation`), ce que les purges de minimisation ont
   retiré** : une sauvegarde téléchargée AVANT une purge porte encore les conversations de l'assistant qu'elle a retirées, et
   les rend à la restauration ; la purge se refait alors d'un clic (l'onglet Informations). Les empreintes des lots, hors de la
   sauvegarde, ne reviennent jamais. Depuis le 30/11/2026 (VERS-Q1), `dossiers.updated_at` et `emprunts.updated_at` sont dans
   chaque sauvegarde ; celle d'avant ne les porte pas, et la restauration leur donne l'instant où elle écrit — une colonne née
   après la sauvegarde n'est pas un écart.
8. **L'application enregistrée chez Enable Banking** (connexion bancaire, bac à sable au 30/09/2026) :
   sa clé publique et son adresse de retour, `https://compta.jdarnis.fr/retour-banque.html`, vivent dans
   le panneau de contrôle d'Enable Banking, pas dans ce dépôt. Un projet Supabase recréé ne change rien
   là-bas — il suffit de reposer la clé privée (`ENABLE_BANKING_CLE_PRIVEE`, ci-dessous). Un SITE
   déplacé, lui, change l'adresse de retour : elle se redéclare chez Enable Banking, dans `URL_RETOUR`
   (`banque-connexion`) et dans `public/` — trois endroits qu'un test confronte entre eux
   (`banqueConnexion.test.ts`), sauf le premier. Oubliée, la fonction refuse la connexion en le disant
   (« L'adresse de retour … n'est pas déclarée ») plutôt que de renvoyer le titulaire sur une page 404.
9. **Le compteur de numérotation des factures** (`facture_numerotation`). Sa table n'a aucune policy :
   la sauvegarde en rend zéro ligne, et un dossier restauré n'a plus de compteur. **Il n'est pas à
   recréer** : depuis le 07/10/2026 (migration `factures_validees_figees`), la numérotation reprend du
   plus haut numéro déjà émis de chaque série et de chaque année, donc la première facture validée dans
   le dossier restauré prend le numéro qui suit les factures restaurées. Avant, elle prenait le numéro 1
   de l'année, déjà émis, et chaque validation était refusée jusqu'à ce qu'on répare le compteur à la
   main. Les factures validées, elles, se restaurent par une porte et une seule : le super-administrateur,
   dans un dossier qui n'a jamais validé de facture — la première validation la referme. Restaurer se
   fait donc dans un dossier recréé, jamais par-dessus un dossier qui facture encore. Les compteurs des devis
   (`devis_numerotation`) et des codes des fiches clients (`contacts_numerotation`, depuis le 25/11/2026) suivent la même
   règle : la numérotation reprend du plus haut numéro ou du plus haut code restauré (`src/lib/restaurationInterrompue.ts`).
10. **La désignation du dossier du cabinet** (`cabinets.dossier_du_cabinet`, ligne 47) : elle est à la ligne du cabinet,
   qu'aucune sauvegarde de dossier ne porte (point 2), et un dossier restauré n'est jamais désigné. Or les gardes de
   `honoraires_factures` et de `honoraires_deposes` l'exigeaient pour tout auteur, la restauration comprise. Depuis le
   29/11/2026, `supabase/schema/20261129101029_honoraires_restaures_avant_la_designation.sql` (267, par l'outil ; HR-Q1,
   relecture du 28/11/2026) ouvre ces deux gardes au seul super-administrateur : le dossier du cabinet se restaure entier,
   PUIS se désigne de nouveau (super-administrateur). Si cette migration est défaite (son retour, dans
   `supabase/preparees/retour/`), baisser d'abord `HONORAIRES_RESTAURES_AVANT_LA_DESIGNATION_PREVUS`
   (`src/lib/honorairesALaRestauration.ts`) : la restauration REFUSE alors de commencer une sauvegarde qui porte des liens
   ou des dépôts d'honoraires, et le dossier du cabinet se restaure sans eux.
11. **Les réglages du tableau de bord pour la double authentification** (premier temps, 06/11/2026) : l'application
   inscrit et vérifie une application d'authentification par `supabase.auth.mfa` (facteur TOTP,
   `src/lib/doubleAuthentificationAppels.ts`) ; les facteurs vivent dans `auth.mfa_factors`, hors du schéma de
   l'application, et ne reviennent avec aucune sauvegarde : sur un projet recréé, chaque compte qui en avait un se
   réinscrit depuis « Sécurité du compte ». Que l'authentification multifacteur TOTP soit activée au tableau de bord
   (Authentication → Multi-Factor) se vérifie à la main ; aucun fichier du dépôt ne le porte.

### Les variables d'environnement, une par une

Tirées du CODE, et gardées par `src/lib/variablesEnvironnement.test.ts` : une variable lue par une
Edge Function ou par l'application web et absente d'ici fait échouer la suite, comme une ligne d'ici
que plus rien ne lit, ou une colonne « Lue par » qui ne dit plus vrai.

Ce que ce test ne peut PAS dire : quelles valeurs sont réellement posées dans le projet. Elles vivent
dans le tableau de bord (Edge Functions → Secrets), qu'aucun outil de ce dépôt ne lit. Les NOMS sont
gardés ; la présence des VALEURS se vérifie à la main, au moment de la reprise.

<!-- DÉBUT DE L'INVENTAIRE — tenu par src/lib/variablesEnvironnement.test.ts -->

**À poser à la main**, dans les secrets du projet :

| Variable | Lue par | Ce qu'il faut savoir |
|---|---|---|
| `AWS_ACCESS_KEY_ID` | `agent-comptable`, `evaluer-extraction`, `extract-piece`, `proposer-categorie` | Identifiant de l'utilisateur IAM `jd-precompta-textract`. Les quatre fonctions partagent les MÊMES identifiants : sa policy doit donc autoriser Textract, S3 et Bedrock, ce dernier dans deux régions (celle de `AWS_REGION`, et `eu-west-1` pour l'assistant). La liste exacte des actions : `src/lib/edgeFunctionsIam.test.ts`. |
| `AWS_SECRET_ACCESS_KEY` | `agent-comptable`, `evaluer-extraction`, `extract-piece`, `proposer-categorie` | Le secret qui va avec. |
| `AWS_SESSION_TOKEN` | `agent-comptable` | À laisser vide. Il ne sert qu'à des identifiants temporaires, et seul l'assistant le transmet : avec de tels identifiants, l'assistant marcherait et la lecture des pièces échouerait. Ceux d'un utilisateur IAM sont permanents. |
| `AWS_REGION` | `evaluer-extraction`, `extract-piece`, `proposer-categorie` | Région de la lecture (Textract), de la citation des champs et de la proposition de catégorie (Bedrock) : `eu-central-1`, mesuré le 21/09/2026. Absente, le code retombe sur la même ; une région hors de l'UE serait un transfert (RGPD.md §8.1). L'assistant ne la lit pas : sa région est écrite dans son code. |
| `AWS_TEXTRACT_BUCKET` | `extract-piece` | Seau S3 où un PDF séjourne le temps de sa lecture, dans la région de `AWS_REGION`. Sans lui, les images se lisent et **aucun PDF** — c'est-à-dire la plupart des dépôts. |
| `ENABLE_BANKING_CLE_PRIVEE` | `banque-connexion` | La clé privée RSA de l'application enregistrée chez Enable Banking : le contenu ENTIER du fichier `.pem` téléchargé à l'enregistrement, de « -----BEGIN » à « -----END … KEY----- ». Elle ne se retrouve nulle part ailleurs — perdue, il faut enregistrer une nouvelle application, et reconnecter les banques. Absente, la connexion bancaire le dit et rien d'autre ne change. |
| `ENABLE_BANKING_APPLICATION_ID` | `banque-connexion` | L'identifiant de cette application. À laisser vide pour l'application du bac à sable, écrite dans le code ; à poser avec la clé d'une application de production — un jeton signé par une clé et présenté sous l'identifiant d'une autre est refusé. |
| `RESEND_API_KEY` | `receive-email`, `send-email` | Clé d'API Resend. Absente, plus aucun e-mail ne part, et aucun n'est accepté à l'arrivée. |
| `RESEND_WEBHOOK_SECRET` | `receive-email` | Secret de signature du webhook de réception (`whsec_…`) — il change quand le webhook est recréé, voir le point 4. |

**Fournies par Supabase**, rien à poser : `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS`,
`SUPABASE_SECRET_KEYS`. Les deux dernières sont des objets JSON « nom → clé » : les fonctions se
servent de la clé nommée `default`. Elles n'existent que si le projet a ses clés publishable et
secrète — Settings → API Keys, onglet « Publishable and secret API keys », bouton « Create new API
keys » s'il apparaît. Un projet sans elles fait lever chaque fonction, en nommant la variable
absente ; la question « cles » d'`evaluer-extraction` le vérifie sans rien facturer. Les clés
historiques (anon, service_role) ne servent plus depuis le 30/09/2026 : elles cessent de fonctionner à
la fin de 2026.

**Côté application web** : `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. Elles vivent dans
`.env.production`, suivi par Git — la clé publishable (`sb_publishable_…`) n'est pas un secret, c'est
la RLS qui protège ; l'application refuse de démarrer sur une autre forme de clé. Le build les ÉCRIT
dans l'application : un projet recréé change les deux, et une application qui n'a pas été reconstruite
continue de parler à l'ancien (§4, étape 9).

<!-- FIN DE L'INVENTAIRE -->

Ni `deploy.yml` ni `tests.yml` ne lisent de secret ; `deployer-fonction.yml`, préparé pour un dépôt privé et lancé à la main seulement, lit `SUPABASE_ACCESS_TOKEN` (docs/passage-en-prive.md).

---

## 4. L'ordre de reprise

Chaque étape suppose la précédente. Les sauter, c'est buter sur une erreur de clé étrangère
incompréhensible trois étapes plus loin.

1. **Le projet Supabase** — recréer, région `eu-west-1` (RGPD). Les appels à AWS ne suivent pas
   cette région : elle est écrite dans le code de l'assistant et lue dans `AWS_REGION` pour le reste
   (inventaire du §3).
2. **Le schéma — répété le 07/11/2026 dans une grappe PostgreSQL 17 neuve, et égal à la production**
   (HISTORIQUE.md, « L'EXPORT REJOUÉ DANS UNE BASE VIDE »). Tout est dans `supabase/schema/` : les migrations, une par
   fichier (leur nombre n'est pas écrit ici, il vieillit à chaque collage : la dérive du README du schéma compare le
   nombre et les empreintes des fichiers à la base, et une migration appliquée mais pas encore rangée dans l'export se
   range avant de compter sur lui), le socle (`socle/`), et `reprise/` : les fondations d'une grappe
   nue (`0_fondations_supabase.sql`, ce qu'un projet Supabase porte déjà, au minimum, ses approximations dites en tête),
   une doublure de pg_net (`pg_net/`), les objets d'hier (`objets_d_hier.sql`), l'écart hors export
   (`ecarts_hors_export.sql`), les catégories communes de la production (`categories_communes.sql`, une donnée, depuis le
   01/12/2026) et le script qui joue le tout, `reprise/rejouer.py`. Ni « les migrations, puis le socle »
   ni l'inverse ne passent : le socle est un INSTANTANÉ d'aujourd'hui, qui porte ce que des migrations ajoutent ensuite.
   Le script intercale le socle objet par objet — ce qu'une migration crée lui est laissé, le reste se pose dès qu'il le
   peut, un objet qu'une migration supprime avant de le recréer se pose juste avant elle (ses sept règles en tête du
   fichier) — et rejoue chaque migration dans l'ordre de sa version, avec sa ligne d'historique dans la même
   transaction, comme `apply_migration` : sept migrations y cherchent une version précédente.

   **La répétition, pas à pas** (une grappe NEUVE, jamais la réplique mère ; PostgreSQL refuse root : dans ce conteneur,
   chaque commande serveur passe sous `unshare -U --map-user=1000 --map-group=1000`) :
   ```
   B=/usr/lib/postgresql/17/bin
   $B/initdb -D <grappe> -E UTF8 --locale-provider=icu --icu-locale=en-US --locale=en_US.UTF-8 -A trust -U postgres
   $B/pg_ctl -D <grappe> -o "-p <port> -k /tmp/<socket> -c listen_addresses=''" -l <grappe>.log -w start
   python3 -I supabase/schema/reprise/rejouer.py --psql $B/psql --hote /tmp/<socket> --port <port> \
       --super postgres --base rejouee --journal <dossier> --doublure-pg-net
   ```
   Il rend « 177 migrations rejouées, 102 objets du socle intercalés, 6 forme(s) provisoire(s), 0 reprise(s) » en une
   vingtaine de secondes ; `<dossier>/journal.txt` dit chaque étape, `<dossier>/plan.json` l'ordre suivi. Puis la
   preuve, contre la production (`execute_sql` en lecture) ou la réplique mère : `supabase/essais/signature.sql` (neuf
   familles), `inventaire.sql`, `socle.sql` et la dérive du README du schéma. Mesuré le 07/11/2026 : neuf familles sur
   neuf, inventaire 2 440 objets `062299d0…`, socle 81 instructions `3a79a158…`, dérive 177 lignes `8bfc4f4e…`, et le
   relevé complet des droits (MAINTAIN, colonnes, défauts, schéma public) égal à celui de la mère. Rejoué le 26/11/2026 :
   « 254 migrations rejouées, 102 objets du socle intercalés, 6 forme(s) provisoire(s), 0 reprise(s) » ; neuf familles sur
   neuf contre une copie de réplique portée à 254, dérive 254 `8727d024…`, socle 84 `e54200f4…`, inventaire 3 518
   `a6475fb0…`. Rejoué le 27/11/2026, MCB5g rangée (son socle régénéré) : « 259 migrations rejouées, 102 objets du socle
   intercalés, 6 forme(s) provisoire(s), 0 reprise(s) » ; neuf familles sur neuf contre une copie portée à 259, dérive 259
   `a540bcd9…`, socle 85 `585debf7…`, inventaire 3 542 `58b4a599…`. Rejoué le même soir, SECU4-Q1 et MCBR-Q2 rangées (260,
   261) : « 261 migrations rejouées, 102 objets du socle intercalés, 6 forme(s) provisoire(s), 0 reprise(s) » en dix-sept
   secondes ; neuf familles sur neuf contre une copie portée à 261, dérive 261 `84978ecb…`, socle 85 `585debf7…`, inventaire
   3 548 `c69af6cf…`. Rejoué le 28/11/2026, NOE4R-Q1, SECU4-Q2 et MCBR2-Q2 rangées (262 à 264) : « 264 migrations rejouées,
   102 objets du socle intercalés, 6 forme(s) provisoire(s), 0 reprise(s) » en une minute ; neuf familles sur neuf contre une
   copie portée à 264, dérive 264 `0db830a0…`, socle 85 `585debf7…`, inventaire 3 554 `0ef6c24b…`. Rejoué le 06/12/2026 :
   à 296 (B6a rangée), « 296 migrations rejouées, 101 objets du socle intercalés, 6 forme(s) provisoire(s), 0 reprise(s) » ;
   puis B6c rangée (297, `lectures_du_client_resserrees`, son bloc d'objets d'hier : huit policies du socle sous leur forme
   d'avant), « 297 migrations rejouées, 98 objets du socle intercalés, 8 forme(s) provisoire(s), 0 reprise(s) » —
   `sous_dossiers_select` et `tiers_categories_select` reçoivent désormais la forme provisoire devant `multi_cabinet_rls` —,
   neuf familles sur neuf contre une copie portée à 297, socle 86 `4936b53e…`, inventaire 4 024 `96dbae4b…`.

   **Les pièges.**
   - **pg_net** n'existe pas dans une grappe nue, et `20260918111836` l'installe : `--doublure-pg-net` copie
     `reprise/pg_net/` dans le répertoire des extensions le temps du rejeu (il faut l'écrire : root), puis l'en retire.
   - **La garde de tête de `droits_hors_rls`** (la 177e) exige l'état relevé le 06/11/2026 : chaque table de public
     donne à `anon` et `authenticated` TRUNCATE, REFERENCES, TRIGGER et MAINTAIN, de la main du propriétaire, et le
     défaut du propriétaire dans public les donne aussi. Les fondations posent ces défauts (ceux d'un projet Supabase
     d'avant la migration), et le script les vérifie AVANT la première migration. Un projet dont les défauts diffèrent
     (Supabase peut changer ceux d'un projet neuf) est refusé à la fin, sans rien appliquer : « L'état relevé le
     06/11/2026 n'est plus celui de la base : 680 droit(s) manquent » (mesuré sur une copie sans ces droits). La
     procédure : avant la première migration, `alter default privileges in schema public grant all on tables to anon,
     authenticated, service_role` (et de même `on sequences`, `execute on functions`), sous le propriétaire. Si l'on ne
     s'en aperçoit qu'à la fin : sous le propriétaire, dans une transaction, `grant truncate, references, trigger,
     maintain on all tables in schema public to anon, authenticated;` puis `alter default privileges in schema public
     grant truncate, references, trigger, maintain on tables to anon, authenticated;`, et la migration se rejoue
     INCHANGÉE, avec sa ligne d'historique : ses gardes de fin vérifient tout (mesuré : elle passe, `signature.sql` et
     les droits égaux à la mère). Jamais son texte retouché, jamais sa ligne d'historique posée sans elle.
   - **L'écart hors export** : `pieces.uploaded_by`, NOT NULL dans sa migration, nullable en production (levé hors
     migration). Sans `ecarts_hors_export.sql`, la base rebâtie refuse une pièce sans déposant.
   - **Les catégories communes** (REPBASE-Q1, 01/12/2026) : la migration de départ en insère neuf sous des identifiants
     tirés au hasard, sans compte ni poste ; la production en a onze (« Gains divers » et, collée le 29/12/2026, « Indemnités journalières » en
     plus), comptes et postes posés hors migration. Or l'étape 5 réinsère une ligne partagée dont la CLÉ manque : sans `categories_communes.sql`, chaque
     dossier restauré ajouterait ses catégories communes en double (la contrainte `(dossier_id, code)` ne heurte pas deux
     NULL). Le fichier, posé en dernier par `rejouer.py` (règle 7), donne aux neuf de la graine l'identifiant, le libellé,
     l'ordre, le compte et le poste relevés en production le 01/12/2026, insère les deux qui manquent (« Gains divers », « Indemnités journalières », relue en production le 29/12/2026), et
     vérifie les onze ; il est
     idempotent, ne supprime rien, ne touche pas une catégorie qui porte déjà son identifiant de production (la production
     elle-même n'en est pas changée), et refuse sans rien écrire une base où une catégorie de la liste est déjà en double
     ou citée sous l'identifiant qui changerait. Les gardes restent armées : le propriétaire ne subit pas la RLS, et chaque
     compte est en classe 6 ou 7. Une catégorie commune ajoutée ou changée en production après le 01/12/2026 se reporte
     dans le fichier et dans `categoriesCommunesDeReprise.test.ts` ; une réplique bâtie avant ce fichier (`replique_276`)
     ne le porte pas : une réplique mère future le joue, et `outils/repetition/` le joue lui-même.
   - **Six formes provisoires et deux objets d'hier** : des objets qu'une migration supprimait, absents de tout fichier.
     Les premiers (cinq policies d'avant `multi_cabinet_rls`, une contrainte d'avant
     `affectation_des_mouvements_bancaires`) ne sont lus de personne ; les seconds — la note de `documents_divers` que
     `notes_internes_du_cabinet` recopie, la clé unique d'hier que la garde de `sens_des_regles_ignorees` exige — sont
     tirés du socle d'avant leur suppression.
   - **L'historique** se rejoue au texte des fichiers : la dérive est égale ; les textes BRUTS ne le sont pas (les
     migrations collées par le cabinet portent `\r\n` en production) — sans effet sur le schéma.

   **Ce qui ne se rejoue pas** : les comptes `auth.users` (étape 3, leurs UUID d'origine : quatorze clés les visent, dont
   quatre NOT NULL, et toutes arrêtent la restauration d'un compte absent, §3.1) et le reste du schéma `auth` de Supabase ; les secrets (étape 7) ; les Edge Functions (étape 8) ; les
   fichiers du stockage (étape 6 : les seaux, eux, se recréent par leurs migrations) ; les déclencheurs d'événement de
   Supabase.

   **Sur un projet Supabase neuf : NON répété.** `rejouer.py` crée et supprime des bases et pose des fondations qu'un
   projet porte déjà : il ne s'y adresse pas. La voie, à éprouver d'abord sur une branche Supabase (plan Pro) : le même
   ordre — `plan.json` le donne, migration par migration et objet par objet —, chaque migration par `apply_migration`,
   les objets du socle, d'hier et provisoires, l'écart et les catégories communes par l'éditeur SQL, sous `postgres`,
   les catégories communes AVANT toute restauration d'un dossier (étape 5) ; avant la première, les
   droits par défaut vérifiés (ci-dessus). Les essais d'après (`rls.sql`, `restauration.sql`) demandent un semis, qui
   n'est pas dans le dépôt : la répétition a versé celui de la réplique mère.
3. **Les comptes utilisateurs**, avec leurs UUID d'origine (§3.1).
4. **Le cabinet** — la ligne `cabinets`, et sa charte graphique. Ce qui est au cabinet et non à un
   dossier n'est dans AUCUNE sauvegarde de l'application (relecture adverse du 27/11/2026), seulement
   dans celle de l'hébergeur : les modules ouverts (`options_des_cabinets` — un cabinet recréé n'a que
   le socle, et sans la tenue il ne valide aucun exercice : les rouvrir par l'écran « Modules des
   cabinets » du super-administrateur AVANT de reprendre le travail ; la restauration d'un dossier, elle,
   passe), l'équipe (`cabinet_admins`, recréée par l'écran de l'équipe), les règles apprises du cabinet
   (`tiers_categories_cabinet`, perdues : elles se réapprennent), le modèle de plan (aucun export ne le porte plus, EXPCAB-Q1 (B) : il se règle de nouveau sur la carte du modèle du cabinet), l'historique des copies des fichiers (`copies_des_fichiers`), et le journal de consommation
   de l'assistant (`consommations_de_l_assistant`, ASSIST-Q1, en base depuis le 29/11/2026) : il repart vide, et le
   plafond du mois en cours ne compte que ce qui suit. Et, d'un dossier, la date de ses sauvegardes téléchargées
   (`sauvegardes_telechargees`, SAUVQ1-Q1, en base depuis le 29/11/2026) : aucune sauvegarde ne porte sa propre trace, et un
   dossier restauré repart sans elle — la confirmation d'une suppression le dit, ce qui pousse à en refaire une.
5. **Les dossiers, un par un** — écran super-admin → « Restaurer une sauvegarde ». L'écran lit le
   fichier, vérifie son empreinte, montre ce qu'il contient, et refuse tout ce qu'il ne peut pas
   faire honnêtement : un fichier abîmé, un dossier déjà présent, un cabinet absent, un lien
   pointant une ligne manquante.
6. **Les fichiers** — reverser le contenu de la DERNIÈRE COPIE DES FICHIERS ATTESTÉE (INAL6 : son manifeste rechargé,
   `copies_des_fichiers.rangee_le` posé) : elle seule porte toutes les pièces, de tout statut, les documents divers, tous
   les originaux repris et les documents du cabinet ; un pack ne porte que les pièces validées et datées de sa période, et
   les originaux de sa période seulement. **Chaque fichier va dans le seau de sa nature**, que dit la cinquième colonne du
   manifeste, au chemin que garde la ligne restaurée dont la sixième colonne donne l'identifiant (SAUV2-Q1, 03/12/2026 ;
   `src/lib/copieDesFichiers.ts`, `SeauCopie`) :

   | Nature (5e colonne) | Nom dans le ZIP, sous le dossier | Seau | Chemin : la ligne citée (6e colonne) | Type sous lequel le reverser |
   |---|---|---|---|---|
   | `piece` | la pièce, sous un nom lisible | `pieces` | `pieces.storage_path` | `application/pdf`, `image/jpeg`, `image/png`, `text/csv`, ou `text/plain` pour tout autre texte (un XML reçu d'une plateforme, un relevé OFX ou QIF) |
   | `version_lisible` | la pièce, suivie de `-lisible` | `pieces` | `pieces.lisible_path` | `application/pdf` |
   | `document` | `documents/<jour>-<id>.<ext>` | `pieces` | `documents_divers.storage_path` | comme une pièce |
   | `original_repris` | `factures_reprises/<empreinte>.<ext>` | `ventes` | `fichier_chemin` de la ligne citée : `imports_factures.id` ou `factures_importees.facture_id` (`<dossier>/imports/<lot>/<empreinte>.<ext>`) | `.pdf` en `application/pdf`, `.csv` en `text/csv`, `.xml` en `text/plain` — jamais un type XML |
   | `document_du_cabinet` | `documents_du_cabinet/<id>.<ext>` | `documents-cabinet` | `documents_cabinet.chemin` (`<dossier>/<document>/<empreinte>.<ext>`) | `application/pdf`, `image/jpeg` ou `image/png` |

   Le ZIP ne nomme jamais un fichier par son chemin de stockage (il porterait le nom déposé) : c'est l'identifiant de la
   sixième colonne, sans rapprocher d'empreinte ni recalculer de nom, qui retrouve la ligne restaurée, donc le chemin ; un
   fichier « vérifié » du manifeste a pour SHA-256 l'empreinte que cette ligne garde (`pieces.storage_hash`,
   `documents_divers.storage_hash`, `fichier_sha256` d'un original repris, `documents_cabinet.sha256`). Un manifeste
   d'avant le 03/12/2026, à quatre colonnes, se rapproche par l'empreinte, la version lisible d'une pièce, sans empreinte
   en base, par le nom de sa pièce suivi de `-lisible`. Ni les documents du cabinet ni les originaux repris ne sont
   redéposés par l'étape 5 (la sauvegarde ne porte que leurs lignes) : sans ce reversement, les lignes de `documents_cabinet`
   désignent un fichier absent, et le client ne peut plus ouvrir ses documents. Une pièce déposée après la copie n'est dans aucun ZIP : elle se redemande
   au client. Depuis la migration `bornes_du_stockage` (ligne
   22.6), rejouée à l'étape 2, chaque seau n'admet qu'une liste de types et une taille : `pieces` (les types de sa ligne
   ci-dessus, 20 Mio), `ventes` (PNG, JPEG, PDF, texte brut et CSV, 20 Mio), `documents-cabinet` (PDF, JPEG ou PNG, 20 Mio). Un
   fichier redéposé par le tableau de bord y part sous le type que lui donne le système qui le dépose : un CSV de Windows
   (`application/vnd.ms-excel`) ou l'original XML d'une facture (`text/xml`) y serait refusé, et rien n'y montre un choix du
   type (à vérifier le jour venu). **Reverser donc par l'API du stockage, qui fixe le type**, pour les trois seaux : le client
   `@supabase/supabase-js` du dépôt (storage-js 2.112.4), sous la clé secrète (jamais au dépôt ni au navigateur),
   `storage.from(<seau>).upload(<chemin de la ligne>, <octets>, { contentType: <type>, upsert: false })`, les octets passés en
   `Uint8Array` : pour un `Blob`, ce client ignore `contentType` et envoie le type du Blob (`src/lib/bornesStockage.ts`), qui
   se construit alors sous ce type (`new Blob([octets], { type })`). Le type est celui que l'application lui avait donné
   (dernière colonne du tableau ci-dessus) : un original repris en `application/pdf`, `text/csv` ou, pour un `.xml`,
   `text/plain`, jamais sous un type XML (`application/xml`, `text/xml`) — servi sous un type XML, un original peut porter du
   script, comme un SVG ; un document du cabinet en PDF, JPEG ou PNG. Aucune borne ne se lève, pour aucun seau : levées, elles
   laisseraient entrer un fichier sous le type imposé, et rejouées, elles ne rejugent pas un fichier déjà déposé. Ce
   reversement n'a pas de script au dépôt : l'écrire et l'essayer sur une réplique, et dire ce qu'il fait d'un fichier que le
   seau refuse encore sous son type (plus grand que sa borne), restent à vérifier le jour venu. **Le logo des factures** (seau `ventes`, étape A5c1) n'est dans aucun pack ;
   depuis l'étape A5c2b, la sauvegarde (format 2) porte le fichier de chaque logo qu'une version des paramètres de
   facturation désigne, et **l'étape 5 le redépose elle-même** : après toutes les lignes, au CHEMIN que la version
   désigne (`<dossier>/logos/<empreinte>.png` ou `.jpg`), son EMPREINTE SHA-256 vérifiée avant le dépôt, sans jamais
   écraser un fichier ; le bilan de la restauration dit chaque logo — redéposé, déjà là, non redéposé et pourquoi,
   absent de la sauvegarde —, et la vérification compte celui qui n'est pas revenu (`fichier_absent`). Rien à lever :
   le seau `ventes` est borné comme le logo, et le super-administrateur y dépose (`gere_les_ventes`). Un logo que la
   restauration n'a pas remis — une sauvegarde au format 1, qui n'en porte aucun ; un logo que la sauvegarde n'avait
   pas pu lire, nommé dans son manifeste (`logos.manquants`) ; un dépôt refusé — se redépose depuis l'application :
   vue « Paramètres » de l'onglet Factures, choisir le fichier que le client ou le cabinet a gardé, « Redéposer le
   fichier » (offert seulement quand le seau ne rend plus ce fichier, et pour ce fichier-là : son empreinte dit si
   c'est le bon). Sans lui, les versions désignent un fichier absent (la base l'admet : un logo inchangé ne se rejuge
   pas), et une version nouvelle peut en poser un autre.
   **L'original d'une facture reprise** de l'ancien logiciel (seau `ventes`, `<dossier>/imports/<lot>/<empreinte>.pdf`,
   `.xml` ou `.csv`, étape A8d2, migration `originaux_des_imports` en production depuis le 11/11/2026) : la sauvegarde porte les
   lignes qui le citent (chemin et empreinte), jamais le fichier, et son manifeste le dit ; le pack d'une période le
   porte sous `Factures_reprises/<lot>/<fichier>`. La restauration ne le redépose PAS : le reverser depuis la copie des fichiers, qui les porte tous (tableau ci-dessus,
   nature `original_repris`), au `fichier_chemin` de la ligne citée, son empreinte SHA-256 comparée à celle que la ligne
   garde ; le pack d'une période n'en est qu'un repli, pour les seuls originaux de sa période.
   **La caisse d'un dossier** (`operations_caisse`, ligne 26.6, étape C2 ; au plan de sauvegarde depuis le 30/10/2026,
   ses migrations appliquées et son drapeau `CAISSE_EXPORTEE` levé) : des montants, des dates et des natures, sans
   identité ni texte libre — le détail, recette par recette, reste au brouillard du praticien. L'étape 5 la remet avec
   le reste du dossier, juste avant le brouillon qui la cite, ses opérations par VAGUES (une opération remplacée avant
   celle qui la remplace), retirées et remplacées comprises. La caisse jamais négative se juge en base à la fin de
   CHAQUE transaction, donc de chaque lot de la restauration, qui passe par des états partiels (un versement d'espèces
   réinséré avant les recettes qui le couvrent) : la base ne rejuge pas une ligne RÉINSÉRÉE — par le
   super-administrateur, dans un dossier sans exercice validé, et datée d'avant la transaction —, et c'est l'instant de
   création que la sauvegarde porte (`cree_le`, `created_at`, recopiés avec chaque ligne) qui ouvre cette porte. Ne
   jamais retirer ces colonnes d'une sauvegarde avant de la restaurer, ni restaurer dans une base dont l'horloge retarde
   sur celle qui l'a écrite : la caisse serait jugée lot par lot, et la restauration s'arrêterait au milieu.
   `exercices_valides`, qui referme la porte, vient toujours en dernier.
7. **Les secrets, le domaine d'envoi et le webhook de réception** (§3.3, §3.4 et l'inventaire des
   variables en fin de §3).
8. **Les Edge Functions** — redéployer depuis `supabase/functions/` via l'outil MCP, chacune avec
   le `verify_jwt` que porte `supabase/config.toml`. L'outil met `true` quand on omet ce paramètre,
   et `receive-email` refuserait alors tous les e-mails entrants à la passerelle, sans un log.
   Les seize fonctions ne se recopient plus : chacune se déploie par une seule ligne qui importe son fichier du dépôt
   public à un commit de `main` écrit en entier (CLAUDE.md, « Un déploiement se vérifie » ; les trois dernières,
   `create-cabinet`, `create-team-member` et `evaluer-extraction`, depuis le 15 et le 25/12/2026), et
   `supabase/essais/allerretour.py` compare le fichier de ce commit à celui du dépôt. La recopie ne vaut plus que pour
   un dépôt devenu privé (`docs/passage-en-prive.md`).
   Cette voie suppose GitHub joignable par l'hébergeur au moment du déploiement, et le dépôt public : s'il ne l'était
   plus, chaque fonction se recopierait (l'assistant en plusieurs fichiers). `verify_jwt` vaut `false` pour onze
   fonctions et `true` pour cinq (`banque-connexion`, `plateforme-agreee`, `proposer-categorie`, `superpdp-emit`,
   `taux-change-bce`), tel que `supabase/config.toml` le porte au 28/11/2026.
9. **L'application web** — remplacer dans `.env.production` l'URL et la clé publishable du nouveau
   projet, puis pousser sur `main` : c'est le build qui les écrit dans l'application (inventaire du
   §3). Tant que ce n'est pas fait, l'application en ligne parle à l'ancien projet — ou à rien.

---

## 5. Comment savoir qu'on a réussi

La restauration ne se croit pas sur parole : elle **relit** le dossier par le chemin d'export et le
compare à la sauvegarde (`verifierRestauration`). L'écran affiche le verdict. Un compteur d'écriture
ne mesurerait que ce que le code croit avoir fait.

Cinq écarts sont signalés nommément :

- `ligne_absente` — une ligne de la sauvegarde n'est pas arrivée ;
- `ligne_en_trop` — la base en contient une que la sauvegarde n'avait pas (restauration rejouée, base
  pas vide) ; une catégorie ou une nature COMMUNE à tous les cabinets créée depuis la sauvegarde ne l'est
  pas (depuis le 27/11/2026) ;
- `lien_non_repose` — le cas que le compte de lignes ne peut PAS voir : toutes les factures sont là,
  et l'avoir ne désigne plus la facture qu'il annule ;
- `valeur_changee` (depuis le 27/11/2026) — la ligne est là, mais une de ses colonnes ne redit pas la
  sauvegarde (`<identifiant> · <colonne>`) : la base l'a changée à la réinsertion (un déclencheur qui pose
  l'auteur ou l'instant de l'appelant, une valeur par défaut). Ne se comparent pas : les colonnes que la base
  calcule, le lien de la seconde passe, une ligne partagée du cabinet que la base d'arrivée portait déjà, et
  une colonne née après la sauvegarde ;
- `fichier_absent` (depuis l'étape A5c2b) — un logo des factures que la sauvegarde portait ne se relit
  pas dans le seau `ventes`, à son chemin et de son empreinte ; le bilan de la restauration dit pourquoi.

Puis, dans l'application : ouvrir la Banque du dossier et vérifier que les mouvements rapprochés le
sont encore. C'est le contrôle humain le plus rentable, parce que le rapprochement est justement ce
qu'une restauration ratée défait sans bruit.

---

## 6. Éprouver le plan sans attendre le sinistre

Un plan de reprise jamais exécuté est une intention. Deux niveaux de répétition existent :

- **À chaque exécution de la suite de tests** : l'ordre de toutes les tables (58 au 18/09/2026 ; chaque table de l'export
  depuis, `sauvegardeTables.test.ts`), la carte des chemins d'accès,
  les liens perdus, la double passe, les vagues et le refus d'une sauvegarde incomplète sont rejoués par
  `npm test` (voir `src/lib/sauvegarde.test.ts`, `sauvegardeDonnees.test.ts`,
  `sauvegardeFichier.test.ts`) ; `restaurationEssai.test.ts` garde que l'essai ci-dessous recopie ce
  plan-là, et non un plus ancien.
- **Contre Postgres, à la demande** : `supabase/essais/restauration.sql` fabrique un schéma jetable
  portant les VRAIES contraintes du projet, y restaure un dossier, compare le résultat à la source par
  empreinte de contenu, puis se supprime. Il se joue sur une réplique locale du schéma (il crée et
  supprime un schéma, ce que l'outil d'exécution de la production soumet à une confirmation qui
  n'arrive pas). Passages : le 18/09/2026 en production, 35 tables restaurées, 35 identiques, 0 écart ;
  le 09/10/2026 sur la réplique, un dossier semé (dont une chaîne de décisions de la révision),
  53 tables restaurées, 53 identiques, 0 écart.

Le 10/10/2026 (ligne 28.5, étape e2), les fiches « hors de France » d'une pièce et leur ventilation sont entrées au
plan — 61 tables : la liste du premier point en compte désormais autant. Sur la réplique de l'étape, le dossier semé
par les fonctions de la base (une chaîne de trois versions d'une fiche, deux fiches retirées) : 56 tables restaurées,
56 identiques, 0 écart, les versions en trois vagues ; et, gardes comprises, la réinsertion par la porte de la
restauration passe par vagues et se refuse en une seule instruction à rebours.

Le 10/10/2026 (ligne 43, étape PC1), le catalogue des rôles comptables (référentiel, prérequis de la base d'arrivée) et
le plan d'un dossier (juste après son dossier) sont entrés à l'ordre — 61 tables avant e2, 63 avec elle. Sur la réplique
de l'étape, le dossier `test` semé des 26 rôles décalés puis de deux écritures : 57 tables restaurées, 57 identiques,
0 écart ; un rôle inconnu de la base d'arrivée est refusé par la clé.

Le même jour (espace client, étape P7, migration `banque_du_client` appliquée en production), les propositions de
justificatif et les précisions sur un mouvement sont entrées au plan — 65 tables avec celles de PC1. Sur la réplique de l'étape (sans PC1), le dossier
du client semé par les fonctions de la base (deux propositions, dont une retirée, et deux précisions) : 58 tables
restaurées, 58 identiques, 0 écart ; une proposition ou une précision réinsérée avant les mouvements arrête l'essai sur
sa clé.

Le même jour (espace client, étape P2, les deux migrations des ventes appliquées), aucune table n'entre au plan : deux
colonnes, `factures_emises.valide_par` et `transmissions_factures.cree_par` — le compte qui a validé une facture, celui
qui a réservé une transmission —, sans clé vers les comptes, comme `encaissements_factures.cree_par` : une restauration
dans une base dont les comptes ont disparu les garde, et seule la trace de l'auteur ne désigne plus personne (elles ne
sont pas parmi les prérequis du §3, 1). Sur une copie de la réplique égale à la production à 116 migrations, la facture
validée et la transmission du dossier `test` portant les deux colonnes : 62 tables restaurées, 62 identiques, 0 écart.

Le 11/10/2026 (ligne 28.5, étape e5a, migration `regimes_ereporting_et_pieces_ecartees`, appliquée AVANT la fusion du
correctif qui les met au plan : sans elle, toute sauvegarde échouerait sur deux tables absentes), le régime d'e-reporting
confirmé d'un dossier, avec son histoire, et les pièces écartées de l'e-reporting entrent au plan, avant
`exercices_valides`. Leurs auteurs (`cree_par`, `retire_par`) n'ont pas de clé vers les comptes : ils
ne sont pas parmi les prérequis du §3, 1. Sur la réplique de l'étape, le dossier `test` semé par les fonctions de la base
(trois régimes, dont un retiré puis confirmé de nouveau le même jour ; quatre écarts, dont un repris puis posé de
nouveau) : 64 tables restaurées, 64 identiques, 0 écart ; un écart ou un régime réinsérés avant leur dossier arrêtent
l'essai sur leur clé.

Le même jour (ligne 41, étape R5, migration `revue_analytique`, appliquée elle aussi avant la fusion), le seuil de
signification de chaque exercice et les explications de ses variations entrent au plan, après les cycles de la révision,
leurs deux chaînes par vagues (`remplace_id`) ; leurs auteurs n'ont pas de clé vers les comptes non plus. Les deux
étapes réunies : 72 tables au plan, 75 avec les devis. Sur une réplique égale à la production à 118 migrations, le
dossier `test` semé par les fonctions de la base des lignes des deux étapes (quatre seuils, cinq explications, trois
régimes, quatre écarts) : 66 tables restaurées, 66 identiques, 0 écart ; un seuil ou un écart réinsérés avant leur
dossier arrêtent l'essai sur leur clé.

Le 11/10/2026 (ligne 28.5, étape e5b1, migration `declarations_ereporting`, appliquée AVANT la fusion du correctif qui
les met au plan : sans elle, toute sauvegarde échouerait sur deux tables absentes), les déclarations d'e-reporting faites
hors de l'application et leurs sources entrent au plan, après le régime et l'écart et avant `exercices_valides` — 74
tables, 77 avec les devis —, les déclarations par vagues (`remplace_id` : une rectificative après la déclaration
qu'elle remplace, déjà « remplacée »). Leur auteur (`cree_par`) n'a pas de clé vers les comptes : il n'est pas parmi les
prérequis du §3, 1. Une source désigne une fiche, une facture ou un encaissement SANS clé : l'histoire d'une déclaration
remplacée survit à sa pièce, et sa source restaurée ne désigne alors plus rien — ce n'est pas un lien perdu. La garde
d'une déclaration RECALCULE l'empreinte du contenu reçu : un contenu produit par l'application traverse la sauvegarde à
l'identique ; un contenu forgé hors d'elle, dont un nombre ne se relit pas tel quel (« 1.50 »), se refuserait à la
restauration, nommément. Sur la réplique de l'étape, le dossier `test` semé par les fonctions de la base (les achats de
septembre 2027, l'initiale remplacée par une rectificative, et ceux d'octobre) : 68 tables restaurées, 68 identiques,
0 écart ; une déclaration réinsérée avant son régime, ou une source avant sa déclaration, arrête l'essai sur sa clé ; et
la réinsertion par la porte du super-administrateur, gardes comprises, du contenu relu en JSON : lignes identiques.

Le 11/10/2026 (défaut relevé à l'étape e5b1, corrigé le même jour), une colonne GÉNÉRÉE ne se restaure plus, elle se
recalcule. `piece_textes_ocr.texte_md5`, l'empreinte du texte lu, est calculée par la base, qui refuse toute insertion
qui la nomme (428C9, même NULL) : jusque-là, la restauration d'un dossier qui avait un texte lu s'arrêtait sur cette
table, une cinquantaine de tables déjà écrites — à vider à la main avant de recommencer. La sauvegarde la lit toujours ;
la restauration la retire de chaque ligne envoyée (`COLONNES_GENEREES`, `src/lib/sauvegarde.ts`), et la base la
recalcule du texte restauré. Une sauvegarde téléchargée avant le correctif, qui la porte, se restaure donc telle quelle.
L'essai de restauration ne voyait pas le défaut (ses tables d'essai n'avaient pas la génération) : elles l'ont, et il
rejoue le retrait. Sur une réplique égale à la production à 119 migrations, le dossier `test` semé de trois textes lus :
68 tables restaurées, 68 identiques, 0 écart, les trois empreintes recalculées égales à la source ; sans le retrait,
l'essai s'arrête sur `piece_textes_ocr`, en 428C9.

Le 11/10/2026 (ligne 41, étape R7, migration `dossier_permanent`, appliquée le 12/10/2026, AVANT la fusion du correctif
qui la met au plan : sans elle, toute sauvegarde échouerait sur une table absente), le dossier permanent de la révision
entre au plan, après les déclarations d'e-reporting et avant `exercices_valides` — 75 tables, 78 avec les devis —, ses
versions par vagues (`remplace_id` : une version après celle qu'elle remplace). Ses auteurs (`auteur`, `retire_par`)
n'ont pas de clé vers les comptes : ils ne sont pas parmi les prérequis du §3, 1. Une entrée cite au plus une pièce ou
un document du dossier SANS clé : sa garde exige la source dans le dossier à l'insertion — elle est plus haut dans
l'ordre —, et une source absente de la sauvegarde est un lien perdu que rien ne permet d'effacer (`LIENS_GARDES`). Une
entrée retirée se réinsère telle qu'elle a été retirée. Sur la réplique de l'étape, le dossier `test` semé par les
fonctions de la base (une lettre de mission en trois versions, un bail et un contrat qui citent une pièce, des statuts
qui citent un document puis retirés, une description) : 69 tables restaurées, 69 identiques, 0 écart ; une entrée
réinsérée avant son dossier arrête l'essai sur sa clé ; et la réinsertion par la porte du super-administrateur, gardes
comprises, des lignes relues en JSON sur un dossier jetable : lignes identiques ; la suite d'abord, ou l'entrée avant la
pièce qu'elle cite, la garde refuse.

Le 13/10/2026 (ligne 22.7, migration `pieces_jointes_ecartees`, appliquée le même jour AVANT la fusion du correctif qui
la met au plan : sans elle, toute sauvegarde échouerait sur une table absente), les pièces jointes que la réception par
e-mail a écartées entrent au plan, après le dossier permanent et avant `exercices_valides` — 76 tables, 79 avec les
devis —, sans vague. L'auteur d'une marque « vue » (`vue_par`) n'a pas de clé vers les comptes : il n'est pas parmi les
prérequis du §3, 1. Une ligne déjà vue se réinsère telle qu'elle a été vue, par la porte du super-administrateur (la
seule policy d'insertion de la table) ; la garde ne regarde que la mise à jour. Sur la réplique de l'étape, le dossier
`test` portant deux pièces jointes écartées, dont une marquée vue par la fonction : 70 tables restaurées, 70 identiques,
0 écart ; la table réinsérée avant son dossier arrête l'essai sur sa clé.

Le 17/10/2026 (espace client, étape A5c2b), la sauvegarde porte le logo des factures : le fichier de chaque logo qu'une
version des paramètres désigne, relu dans le seau `ventes` et vérifié, en base64 à la fin du fichier (format 2) ; la
restauration le redépose après les lignes et le dit au bilan, et la vérification compte `fichier_absent`. Aucune table
n'entre au plan. Rejoué par `npm test`, contre le SDK installé du stockage devant un seau factice
(`src/test/stockageFactice.ts`) : l'aller-retour (deux logos portés, redéposés, relus identiques), le fichier déjà là de
la même empreinte, un autre fichier sous le même nom, un dépôt refusé, des octets abîmés jamais déposés, un fichier d'un
autre dossier jamais déposé, une sauvegarde au format 1 restaurée sans fichier (`sauvegardeDonnees.test.ts`,
`sauvegardeLogos.test.ts`, `sauvegardeFichier.test.ts`). `supabase/essais/restauration.sql` ne joue pas le stockage : il
n'est pas une table, et ce script recopie des lignes.

Ce que ces deux répétitions ne couvrent pas, et qu'il faut donc éprouver à la main au moins une fois :
recréer des comptes utilisateurs avec leurs UUID d'origine, et reverser les fichiers dans le stockage — les pièces à la
main ; le logo des factures, la restauration le redépose elle-même, mais seulement éprouvée contre un seau factice : son
premier dépôt réel, par le super-administrateur, reste à faire.

---

## 7. Ce que ce plan ne promet pas

- **Aucun objectif de temps de reprise.** Rien n'est automatisé de bout en bout : c'est une suite de
  gestes manuels, et leur durée dépend de qui les fait.
- **Aucune garantie sur l'intervalle de perte.** Pour les LIGNES, il vaut au plus un jour depuis le plan Pro (la
  sauvegarde quotidienne de l'hébergeur, gardée sept jours, §1), et le temps écoulé depuis la dernière sauvegarde
  téléchargée pour un dossier à restaurer seul ; pour les FICHIERS, le temps écoulé depuis la dernière copie des fichiers
  (INAL6), qui dépend d'un clic humain.
- **Rien sur les policies RLS.** L'essai de restauration tourne en service role : il prouve que les
  données reviennent, pas qu'elles sont protégées une fois revenues. À vérifier séparément, par
  impersonation réelle, comme le veut la convention du projet.
