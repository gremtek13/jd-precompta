# La démonstration de janvier 2027 : vingt-cinq minutes devant un cabinet d'expertise comptable

**Pour qui** : le cabinet, qui reçoit en janvier 2027 un autre cabinet d'expertise comptable et veut lui montrer quelque chose
de réel. **Ce qu'on montre** : l'application en ligne (l'adresse que donne `src/lib/identiteDuProduit.ts`), sur le dossier
« Démonstration » collé par `demonstration.sql` — rien d'autre. Le parcours de vingt-cinq minutes vient d'abord (un tableau) ;
les sections 0 à 6 donnent le détail de chaque étape (où cliquer, ce qu'on voit, les chiffres, la phrase à dire) ; puis ce que
le jeu de données ne montre pas encore, ce qui est préparé mais pas ouvert, et les questions qu'un expert-comptable posera.

Le dossier « Démonstration » (un praticien de santé **fictif**, BNC en trésorerie, exonéré de TVA, ventes par les factures),
écrit en production par `demonstration.sql` (README.md, « Le script à coller »). L'ordre suit l'offre du 17/11/2026 :
précomptabilité, plateforme agréée, assurance maladie, envoi vers le logiciel de l'expert-comptable ; puis l'espace du
praticien sur téléphone. Les fichiers de la partie « en direct » sont dans `fichiers/` : les avoir sur l'ordinateur de la
démonstration (une clé, ou téléchargés depuis le dépôt).

À dire d'emblée : **tout est fictif** — les fournisseurs sont inventés, aucun patient n'est nommé ; les soins ne sont que des
agrégats par journée. Les pièces de 2025 et 2026 n'ont pas de fichier (le script n'écrit que la base) : leur fiche dit
« Aperçu indisponible. », sous un nom fictif qui dit ce qu'elles sont (« facture-hygiene-plus-2026-08-02.pdf », DEMO2-Q1) ;
les six pièces de décembre, elles, se déposent sous les yeux de l'interlocuteur. Justificatifs offre donc « Relire les
documents (N) » pour ces pièces sans texte lu : **ne pas le cliquer** — sans fichier, il n'en relirait aucune (« Impossible de
récupérer le fichier existant. », rien n'est envoyé à la lecture) ; le bouton ne disparaît pas, car le faire taire
demanderait d'écrire un texte lu qu'aucun fichier n'a donné (04/12/2026). Les fichiers « santé » (l'export des paiements, les
bordereaux) sont fictifs de même ; `src/lib/fichiersSanteDeLaDemonstration.test.ts` les fait lire par les modules des écrans.

## La veille de la démonstration

À cocher la veille, avant de détailler la section 0 (qui reste le mode d'emploi de la préparation) :

- [ ] **Confirmez ou retirez les RIB proposés qui attendent.** Sans cela, le tableau de bord du cabinet s'ouvre sur un bandeau
  ambre (« … RIB proposé qui attend votre confirmation ») avant tout le reste ; « Confirmer le RIB » se trouve dans les
  paramètres de facturation du dossier concerné.
- [ ] **Faites une copie complète des fichiers des dossiers** (la carte « Copie des fichiers sur un support du cabinet » du tableau
  de bord). Sans copie, le tableau de bord ouvre sur le bandeau « Aucune copie complète des fichiers des dossiers n'a encore été
  faite sur un support du cabinet. »
- [ ] **Sachez que le tableau de bord compte aussi les autres dossiers fictifs du cabinet** : la carte « Facture électronique : où
  en sont vos dossiers » (6.1) et les tuiles « À examiner » et « À jour » ne se limitent pas à « Démonstration ». Ne chiffrez pas ces
  tuiles à voix haute comme celles du dossier, ou ne les montrez pas.
- [ ] **Sachez que la 2035-SD de 2026 ne porte aucun avertissement sur le tableau des immobilisations** (Clôture, exercice 2026,
  avant « Remplir le formulaire officiel » ; rien en rouge au bas de la page 3 du PDF pour lui). Le tableau I lit les sorties du
  registre : la « Table fictive reprise » mise au rebut le 15/10/2026 y reste en 2026, sa colonne 7 arrêtée à la veille de la
  sortie (687 €, de 686,67 €), à côté de « Appareil fictif » (616 €) ; le total, 1 303 €, redit la case CH de la 2035-B (686,67 € +
  616,33 €). La case DA (le total de la colonne 4, les bases : 4 352 € + 3 082 € = 7 434 €) ne change pas en 2026 ; en 2027 la table
  quitte le tableau et DA tombe à 3 082 €. Dire : « le tableau des immobilisations sait qu'un bien est sorti en cours d'année ; sa
  dernière colonne s'arrête à la veille de la sortie, comme la case CH ». Seul l'avertissement du millésime (6.6) reste affiché.
- [ ] **Vérifiez que la Vue d'ensemble n'a pas de cadre « Paramétrage à compléter ».** Depuis le 12/12/2026, elle y réclame
  « Première année tenue non dite » d'un dossier qui ne la dit pas, ce qui est le cas du dossier collé avant cette date. Le
  script la pose depuis (2025, son dernier geste) ; sur un dossier collé avant : onglet « Informations du dossier », carte
  « Première année tenue », « Dire la première année tenue », taper `2025`, « Enregistrer ». Rien d'autre ne change.
- [ ] **Vérifiez que Banque (exercice 2026) ne montre pas la carte « Un relevé ne tient plus depuis son import ».** Depuis le
  18/12/2026 (326), un relevé contrôlé dont un mouvement a été ajouté ou retiré depuis son import cesse de couvrir ses mois, et la
  carte le dit. Le dossier tel que le script l'écrit n'en a aucun (relu le 18/12/2026 sur une réplique à 326, et rejoué au banc) ;
  si elle paraît, un mouvement d'un mois contrôlé a changé depuis le collage (une répétition, un retrait) : supprimer le dossier
  et le recoller (section 0).
- [ ] **Ouvrez une fois chaque écran du déroulé** avant le rendez-vous (les onglets d'un dossier se chargent à leur première
  visite : un écran jamais ouvert met un instant à paraître), dans l'ordre du tableau ci-dessous, en 2026 puis en 2025 pour la
  Clôture et le FEC, sans cliquer ce que le déroulé dit de ne pas cliquer.

## Le parcours de vingt-cinq minutes (l'ordre de la séance de janvier 2027)

En janvier 2027, chaque onglet d'un dossier s'ouvre d'emblée sur **2026**, l'exercice que le cabinet clôt encore (ni clôturé ni validé : JANV-Q1, 19/12/2026) : rien à choisir pour les écrans de 2026 ; choisir **2025** là où la colonne « Exercice » l'indique (Clôture, FEC), la section 0 le redit.
La dernière colonne dit ce que CE dossier montre vraiment : **oui** (les données du script le font paraître), **en direct**
(le geste se joue pendant la séance, sur un fichier de `fichiers/` ou une saisie), **vide** (l'écran s'ouvre, mais le jeu de
données n'a rien à y mettre : le dire, ou passer).

| # | Temps | Où cliquer (exercice) | Ce qu'on voit | La phrase à dire | Ce dossier le montre ? |
|---|---|---|---|---|---|
| 1 | 1 min | Accueil du cabinet : la liste des dossiers, puis la carte « Facture électronique : où en sont vos dossiers » (6.1) | Chaque dossier rangé selon sa réception (plateforme, adresse) ; « Démonstration » n'a ni l'une ni l'autre | « D'un coup d'œil, lesquels de vos clients peuvent recevoir leurs factures électroniques. » | **oui** |
| 2 | 1 min | Dossier « Démonstration » → Vue d'ensemble (2026) (1.2) | Les tuiles, « Travail à effectuer » (le doublon probable, les dotations, la pièce qui attend son paiement, les mouvements non rapprochés), « Documents attendus » | « L'application ne valide rien seule ; elle dit ce qui manque. » | **oui** |
| 3 | 1 min 30 | Banque (2026) : le débit de Pharmadémo, « Associer cette pièce » (1.3) | La pièce proposée et ses trois signaux | « La proposition se justifie, le clic écrit. » | **oui** |
| 4 | 1 min 30 | Banque → « Importer un relevé bancaire » → `releve-2026-12.csv` (1.4) | L'aperçu signé, les deux lignes de solde écartées, le solde contrôlé | « Le relevé se contrôle par son solde ; seul un écart se dirait. » | **en direct** |
| 5 | 2 min | Justificatifs (2026) → « + Ajouter des documents » → les six PDF ; « Valider la sélection » ; retour à Banque, les associer (1.5) | La lecture cite fournisseur, date et montants ; la validation dit ce qui part | « Le document est lu ; le cabinet valide. » | **en direct** |
| 6 | 2 min | Banque → « Paiements de l'assurance maladie » → `paiements-assurance-maladie-2026-12.csv` ; les crédits CPAM associés ; « Facturé à l'assurance maladie » → `bordereaux-teletransmission-2026-12.pdf` (2.3) | Des agrégats par journée, aucun patient ; le facturé égal au versé | « Des bordereaux, l'application ne garde que les totaux. » | **en direct** |
| 7 | 1 min | Factures émises (2026) : la facture en retard, « Relancer » sans l'envoyer (2.1) ; l'encart « Facture électronique » de la Vue d'ensemble (2.2) | Une facture figée, sa relance ; « À compléter » pour la réception | « Une facture validée ne se modifie plus : un avoir, puis une nouvelle. » | **oui** |
| 8 | 1 min 30 | Écritures (2026) : « Générer les écritures manquantes », puis la Balance (1.7) | Ce qui s'écrit, et ce qui attend son paiement, dit sous le bouton | « Une pièce ne s'écrit qu'une fois payée, en trésorerie. » | **oui** (après 3 et 5) |
| 9 | 2 min | Écritures (2026) → « Écritures de l'expert-comptable » → « Nouvelle écriture libre » ou « Évaluer le blanchissage à domicile » (6.5) | Une OD saisie sous un poste de la 2035, ses refus dits avant le clic ; le blanchissage évalué et tracé | « Ce que les pièces ne portent pas, vous l'écrivez ici, et cela part au FEC. » | **en direct** (aucune écriture libre dans le script) |
| 10 | 2 min | Clôture (2025) : validé, clôturé, la 2035 et son PDF, l'estimation des cotisations ; plus bas, l'état de la DAS2 (3.1, 6.3) | La 2035 relue telle que validée ; la DAS2 « rien à déclarer » | « L'exercice validé est figé en base, son empreinte se vérifie. » | **oui** (la DAS2 **vide** : aucun honoraire versé) |
| 11 | 2 min 30 | Écritures (2025) : « Exporter FEC 2025 (validé) » ; l'export vers un logiciel comptable, ACD ou texte délimité, l'exercice ou une période (3.2, 6.4) | Un FEC à vingt-deux colonnes ; le même FEC remis en forme | « Votre logiciel importe ce fichier ; rien ne change au FEC. » | **oui** (les justificatifs du ZIP : **non**, voir 6.4) |
| 12 | 1 min 30 | Révision (2026), puis Clôture (2026) : « Avant de valider », l'estimation des cotisations, le PDF de la 2035 en cours (3.3, 6.6, 6.7) | Les cycles et leurs preuves proposées ; les préalables ; AK et DA déduites sur le PDF | « On sait toujours ce qui retient la validation. » | **oui** |
| 13 | 1 min | Documents administratifs : publier la 2035 de 2025, ouvrir une demande (5.1) | Le document publié, la demande ouverte | « Ce que vous demandez au client se suit ici, pas par e-mail. » | **en direct** |
| 14 | 3 min | Le téléphone, accès client de démonstration : accueil, « Ma banque › Mon année », « Mes documents », « Mes demandes », une note de frais (4, 5.2, 5.3) | L'espace du praticien, tutoyé, sans catégorie ni compte | « Le client voit sa banque et ses ventes ; il ne voit pas votre travail. » | **oui** et **en direct** |
| 15 | 30 s | Justificatifs (cabinet) : la note de frais reçue, « Approuver » (5.4) | La note soumise depuis le téléphone | « La note de l'exploitant ne justifie aucun mouvement. » | **en direct** |

Total : environ vingt-cinq minutes ; le reste se garde pour les questions (« Ce qu'un expert-comptable demandera », en fin
de page). Des attentions neuves de la Vue d'ensemble, ce dossier montre l'amende, l'assurance-vie et, en janvier 2027, la DAS2
à déposer dès l'étape 2, et les chèques du passage d'année après l'import du relevé de janvier (à partir du 05/01/2027, 6.2) ; la franchise en base dépassée
**ne paraît pas** (le praticien est exonéré) : la montrer seulement en la nommant (6.2).

**S'il ne reste que dix minutes** : les étapes 2, 3, 4, 5, 6, 10, 11, 12, 14 et 15, dans cet ordre.

## 0. Avant la séance (cinq minutes, la veille)

- Se connecter comme chef du cabinet ; ouvrir le dossier « Démonstration » ; vérifier que la Vue d'ensemble s'affiche.
- Si la séance a lieu **après le 31 décembre 2026** (janvier 2027, comme prévu) :
  - chaque onglet qui a un exercice s'ouvre d'emblée sur **2026** (Banque, Justificatifs, Caisse, Écritures, Balance, Clôture), tant
    que 2026 n'est ni clôturé ni validé (JANV-Q1, rejoué au banc les 12 et 20/01/2027) : rien à choisir ; choisir **2025** pour la
    Clôture validée et le FEC. Du côté du praticien, « Ma banque › Mon année » s'ouvre sur 2027, vide : « Voir 2026 » ;
  - l'alerte du chiffre d'affaires porte sur le 4ᵉ trimestre : avant l'import, « se jugera quand le relevé de décembre 2026 sera
    importé et contrôlé en entier » ; après, « … quand ses encaissements de novembre 2026 à décembre 2026 seront traités », puis,
    les crédits de l'assurance maladie affectés en recette (2.3), « … quand ses encaissements de décembre 2026 seront traités »
    — elle attend que TOUS les crédits du trimestre soient classés, ce que la séance ne fait pas. La montrer « en attente », et
    dire pourquoi : elle ne compare jamais un trimestre dont un encaissement manque (voir 2.4).
- Un accès client de démonstration pour la partie téléphone (onglet « Accès client », une adresse fictive que le cabinet
  contrôle, cases « Dossier », « Banque », « Ventes », « Documents », « Achats » et « Notes de frais ») : à créer la veille, pas
  pendant la séance. « Dossier » d'abord (B6, 06/12/2026) : un accès neuf naît sans elle, « Banque » et « Achats » la supposent
  (l'onglet le dit avant le clic), et sans elle le praticien ne lit que ses propres dépôts, pas les pièces du dossier.
  « Documents », « Achats » et « Notes de frais » ouvrent les écrans de la section 5 (en production depuis le 03/12/2026). Cocher
  aussi « Caisse » (le dossier est exonéré : la case s'y coche), puis, dans « Recettes en espèces saisies par le client », sous la
  liste des accès, choisir la nature « Ventes / prestations » (706000, celle des recettes en espèces saisies par le cabinet ;
  « Honoraires », 622600, est une charge, que la base refuse) : sans « Caisse », « Ma caisse » ne se monte pas, et sans la nature
  des recettes, elle dit au praticien que son cabinet ne l'a pas fixée et n'offre pas sa saisie (DEMOCLI-Q1 (A), 07/12/2026). Aucun accès client n'est encore ouvert sur
  le dossier collé en production (relu le 17/12/2026) : tout est à créer la veille. Le parcours du téléphone, geste par geste,
  est dans `DEROULE-CLIENT.md`.
- Pour la section 5 : un PDF à publier au praticien — le plus simple, celui de la 2035 de 2025, téléchargé de la Clôture
  (exercice 2025) ; il est fictif comme le reste.
- Pour l'étape 11 (3.2, 6.4) : décider avec qui l'on reçoit s'il faut saisir les réglages ACD en séance (un bon moment) ou la
  veille. Si le logiciel du visiteur est connu et n'est pas ACD, préparer le profil « Texte délimité paramétrable » (6.4).
- Pour l'étape 9 (6.5) : l'écriture libre s'écrit pour de bon dans le dossier. Prévoir laquelle (par exemple une charge de
  2026 au 31/12, sous un poste de la 2035) ; « Retirer » la défait tant qu'elle n'est pas figée.
- Le tableau de bord du cabinet montre aussi les VRAIS dossiers du cabinet (la carte de 6.1 les range tous) : si l'on ne veut
  pas les montrer, s'en tenir au dossier « Démonstration » et ouvrir la carte de 6.1 en dernier, ou pas du tout.
- **Après une RÉPÉTITION, supprimer le dossier et recoller le script** (DEMO5-Q2 (A)) : la partie en direct ne se rejoue pas
  sur un dossier où elle a déjà été jouée. L'assurance maladie ne se réimporte pas deux fois : le même fichier de paiements est
  refusé (« Ces paiements sont déjà tous importés : rien de neuf. »), et son import, dont les paiements sont associés aux
  crédits, n'offre plus « Retirer » ; un bordereau déjà importé est refusé (« … a déjà été importé le … : un lot ne s'importe
  pas deux fois. »). Le reste ne se rejoue pas non plus : le relevé de décembre réimporté n'ajoute rien — l'aperçu le dit avant
  le clic (« Ce relevé semble déjà importé (mêmes date, libellé et montant). ») et le bouton, grisé, dit « Aucune ligne à
  importer » (relecture du 12/12/2026, banc du 19/12/2026) —, les six PDF sont des doublons, le débit de Pharmadémo est déjà associé et son écriture générée.
  Supprimer : connecté comme **super-administrateur**, « Informations du dossier », carte « Zone dangereuse », « Supprimer ce
  dossier définitivement », taper `Démonstration`. Depuis le 04/12/2026 (291, le départ d'un client), la base refuse au chef du
  cabinet la suppression d'un dossier dont un exercice validé n'a pas son paquet d'archive téléchargé ; celui de 2025 ne se
  télécharge pas ici (aucune pièce n'a de fichier : le paquet refuse un original illisible). Le super-administrateur seul le
  retire — d'où l'intérêt de coller le script pour le cabinet dont le chef est aussi le super-administrateur. Puis recoller `demonstration.sql` (README.md, « Le script à coller ») et
  recréer l'accès client de démonstration, que la suppression emporte : son adresse, déjà un compte, se rattache après une
  confirmation qui la nomme ; l'accès recréé est neuf, donc sans « Dossier » : recocher les six cases, « Dossier » d'abord.

## 1. Précomptabilité (sept minutes)

1. **Tableau de bord du cabinet** (accueil) : le dossier « Démonstration » parmi les dossiers ; dire « chaque dossier montre ce
   qui l'attend ». S'il y a la ligne de l'alerte du chiffre d'affaires, la montrer d'un mot (on y revient en 2.4).
2. **Vue d'ensemble** du dossier : la ligne de l'alerte (en attente du relevé de décembre), les tuiles (deux pièces à valider,
   la trésorerie du brouillon, 23 anomalies), puis « Travail à effectuer » — le doublon probable (deux pièces de Hygiène Plus
   Démo du 02/08/2026, 217,86 €), les dotations aux amortissements de 2026 à écrire — une seule, celle de « Appareil fictif » : la
   « Table fictive reprise », mise au rebut le 15/10/2026, porte la sienne dans l'écriture de sa sortie (6.8) —, la pièce de Pharmadémo validée qu'aucun
   paiement ne règle encore (« Rapprocher son paiement » : c'est le débit de l'étape 3), les trois lignes bancaires non
   rapprochées, et les trois attentions des données ajoutées (DEMO3, 6.2 : la DAS2 des versements de 2026, l'amende, les onze
   versements à l'assurance-vie, qui font 13 des 23 anomalies), les trois crédits d'un montant peu courant (plus de dix fois la
   médiane des crédits de 2026 : ceux du 12/02, du 18/05 et du 18/11/2026, des virements de la CPAM ; un
   repère, rien de plus, OEC9Q2-Q1, entré le 08/12/2026), enfin la contribution à la formation professionnelle restée
   probablement en BK (les deux échéances de l'Urssaf de novembre 2026, et celle de décembre, sans part « autres impôts » : à saisir dans Cotisations,
   SOC-043) — et « Documents attendus » : en janvier 2027, « Relevés bancaires 2026 » (le relevé de décembre manquant ; il
   disparaît après l'étape 4), « Relevés bancaires 2027 » (« Aucun mois encore révolu cette année » : ni pièces ni appels de 2027
   ne se réclament avant la fin de janvier, JANV-Q5, rejoué au banc les 05 et 20/01/2027) et « Informations complémentaires du client »
   (la fiche des véhicules, tickets restaurant et chèques vacances, que le script ne remplit pas). Le cadre « Paramétrage à
   compléter » est vide (voir « La veille »). La facture en retard ne s'y dit PAS : elle se
   montre en 2.1. Dire : « l'application ne valide rien seule ; elle dit ce qui manque ».
3. **Banque** (exercice 2026 ; janvier à novembre importés, un relevé par mois contrôlé par son solde) : ouvrir le débit
   « CB PHARMADEMO 15 » du 21/11. La fiche **propose** d'emblée la pièce de Pharmadémo sous « Pièce proposée », avec ses trois
   signaux (même montant, un jour d'écart, le fournisseur retrouvé dans le libellé) ; « Contre-passer l'encaissement d'une
   facture » (le geste de tout débit d'un dossier aux ventes facturées) vient en dessous, avant le choix à la main
   (DEMO2-Q6 (A)) : le passer. Cliquer **« Associer cette pièce »**, au pied du panneau, toujours visible (l'« Associer » de
   la fiche est celui du choix à la main). Dire : « la proposition se justifie, le clic écrit ».
4. **Importer le relevé de décembre en direct** : Banque → carte « Importer un relevé bancaire » → `fichiers/releve-2026-12.csv`
   (le CSV, pas l'OFX : depuis le 20/12/2026 un OFX se contrôle, par l'enchaînement avec le relevé précédent, mais seulement
   jusqu'aux jours que sa réponse prouve clos ; `releve-2026-12.ofx` porte son solde au 31/12/2026 et une réponse de la banque du
   même jour (DTSERVER, DTASOF et DTEND au 20261231), si bien que son contrôle s'arrête au 30/12 et que l'aperçu dit le 31 laissé
   ouvert — décembre ne serait couvert que « jusqu'au 30/12/2026 » dans « Mon année » du praticien (section 4), l'année ne s'y
   dirait pas couverte en entier, et le 512
   du 31/12 n'aurait pas de relevé contrôlé en face ; le CSV porte ses deux soldes, du 01/12 et du 31/12) ; l'aperçu (« Ce que l'import lira ») montre les mouvements signés et les deux
   lignes « Prises pour des soldes, non importées » (01/12/2026, 29 488,06 € ; 31/12/2026, 30 558,82 €) : le contrôle du
   solde ne dit RIEN quand le relevé boucle et se raccorde à novembre — seul un écart se dirait, avant le clic ; « Importer 17 lignes » : « 17 lignes importées,
   2 lignes de solde écartées ». Depuis le 18/12/2026 (326), l'import garde avec le contrôle la date du solde d'ouverture (le matin
   ou la veille au soir) ; il ne la demande que si ni le fichier ni l'enchaînement avec le relevé précédent ne la prouvent. Ici,
   novembre se termine sur 29 488,06 € la veille : rien n'est demandé, et l'import garde « le matin du 01/12/2026 » (rejoué au
   banc le 18/12/2026, sur une réplique à 326). Si la question paraissait (« Le solde d'ouverture de ce relevé, au … : celui du
   matin, ou celui du soir ? »), c'est qu'un relevé du compte manque ou a été retiré : ne pas importer en séance.
5. **Justificatifs** → « + Ajouter des documents » → les six PDF `fichiers/facture-*.pdf` : la lecture (OCR) cite le
   fournisseur, la date et les montants ; les pièces arrivent « à valider », toutes les six **sans catégorie** : le script n'a
   posé aucune règle par fournisseur, et l'historique des pièces n'en propose pas. Avant de valider, « Catégoriser par
   fournisseur (6) » (barre de Justificatifs, exercice 2026) : six lignes « À choisir », la phrase de tête le dit ; choisir
   « Achats fournisseurs » pour chacune (la catégorie des pièces de ces fournisseurs en 2025 et 2026), puis « Catégoriser
   6 pièces ». Le geste devient une règle pour les prochains imports — une règle du dossier, et, la catégorie étant commune,
   aussi une règle du cabinet, que la suppression du dossier n'emporte pas. Puis, filtre « À valider », cocher les six pièces
   de décembre et « Valider la sélection (6) » : la phrase dit ce qui part, et ne nomme plus de pièce sans catégorie (rejoué au
   banc le 18/12/2026). Revenir à Banque : les six débits de
   décembre « CB MEDIFOURNI FICTIF »… proposent chacun sa pièce — **les associer tous** : une pièce validée ne s'écrit qu'une
   fois payée ; non associée, elle attend son paiement, et l'étape 7 le dit (DEMO2-Q4 (A)). Puis le prélèvement « PRLV URSSAF »
   du 07/12/2026 : sa fiche propose l'échéance de l'Urssaf du 05/12/2026 (l'acompte de décembre, saisi dans Cotisations comme
   les onze autres), « Associer cette échéance » ; sans ce geste, la Clôture de 2026 la compterait à son échéance et le dirait
   (rejoué au banc le 19/12/2026). Ne pas cliquer « Relire les
   documents (N) » de la barre de Justificatifs : les pièces écrites par le script n'ont pas de fichier, la relecture n'y
   trouverait rien à lire.
6. **Justificatifs** : les deux pièces à valider de 2026 — dont le doublon probable, que le filtre « Doublons probables »
   montre — et la **Caisse** (exercice 2026 : le solde de fin d'année, les recettes en espèces, les versements en banque).
7. **Écritures** (exercice 2026) : la section « Ventes facturées » vient d'abord, avec les seules sources dont l'écriture est
   de 2026 (DEMO2-Q7 (A)) : une phrase compte celles des autres exercices sans les montrer — en 2025, les sources validées se
   replient sous « Montrer les 46 sources validées » ; ce qui reste à écrire, à réécrire ou à retirer se montre toujours. Ses
   47 encaissements de 2026 — dont celui de M2025-0046, la facture du 03/12/2025 réglée par virement le 09/01/2026 (2.1) —,
   « à jour », se replient de même sous « Montrer les 47 sources à jour » (DEMO3-Q1 (A)) : le
   brouillon suit de près, et un clic les montre au besoin. « Générer les écritures manquantes (N) » ne compte et n'écrit que
   les pièces validées **payées** qui n'ont pas d'écriture : la pièce de Pharmadémo, associée en 3, seule (« (1) ») tant que
   les six de décembre ne sont pas validées et associées ; avec elles, validées et associées en 5 (« (7) »). Une pièce validée
   qu'aucun paiement ne règle ne s'écrit pas — sa charge seule ne s'équilibrerait pas — et le bouton ne la compte pas : l'onglet
   le dit sous le bouton (« 6 pièces validées attendent leur paiement : rien ne s’écrit pour elles. Leur écriture viendra à la
   génération qui suivra leur paiement, rapproché dans Banque ou réglé par la caisse. »), et le bilan du geste aussi, après ce
   qui s'est écrit ; l'association faite en Banque, « Générer » les écrit, équilibrées (DEMO2-Q4 (A)). Puis la « Balance des
   comptes » (exercice 2026).

## 2. Facturation, plateforme agréée, assurance maladie (six minutes)

1. **Factures émises** : la série M2026-…, une facture validée et figée ; la facture **en retard** (M2026-0040, échue le
   22/10/2026) et le geste de relance — « … » au bout de sa ligne, puis « Relancer », comme « Avoir » (l'e-mail ne part que sur un clic ; ne pas l'envoyer pendant la séance, l'adresse
   d'un « Particulier » fictif n'existe pas). Dire : « une facture validée ne se modifie plus : un avoir, puis une nouvelle ».
   Si l'interlocuteur demande ce que devient une facture de fin d'année : **M2025-0046** (03/12/2025, 107,70 €), restée due au
   31/12/2025, est réglée par le crédit « VIR SEPA RECU /MOTIF FACTURE M2025-0046 » du 09/01/2026 (Banque, exercice 2026, janvier) — en
   trésorerie, une recette de 2026 ; 2025, validé, n'en change pas.
   **Une entreprise cliente** (DEMO3) : « Clients », la fiche « Atelier Bois Imaginaire SARL » (une entreprise établie en France,
   SIREN fictif 111 111 118, son code client C00001 posé par la base, soixante jours de délai) ; « Devis » : **D2026-0001** du
   05/10/2026 (480,00 €), accepté le 12/10/2026, d'où la facture **M2026-0048** du 30/11/2026, à cette entreprise, adresse et
   échéance du 29/01/2027 comprises (non encore payée, pas en retard le jour de la séance) ; son aperçu nomme l'émetteur sous son
   identité fictive (« Camille Démonstration EI », 12 rue des Exemples, 99999 Ville-Fictive, son SIRET), la mention du mandat du
   cabinet dessous, et l'indemnité forfaitaire de 40 € une seule fois, dans la mention légale (DEMO10) ; **à montrer** : sous l'identité de l'émetteur, la ligne
   « Facture établie par <cabinet> au nom et pour le compte de <nom légal> », le mandat de facturation imprimé sur une facture que le cabinet
   valide, que la confirmation nomme avant le clic (P4) ; **D2026-0002** du 26/11/2026
   (720,00 €, valable jusqu'au 31/01/2027), en attente de réponse. Dire : « le devis accepté devient la facture d'un clic ; ses
   mentions sont celles d'une facture entre professionnels ». **Une ligne remisée** (6.8) : **M2026-0049** du 30/11/2026, à la
   même entreprise, hors de tout devis — 4 séances à 60,00 €, une remise de 24,00 € et son motif, « Remise de fidélité, 10 % »,
   sur la ligne ; le total est le net, **216,00 €** ; échue le 29/01/2027, ni payée ni en retard le jour de la séance. Dans le FEC de 2026, la facture d'une entreprise porte en IdClient
   le code de sa fiche (EXP58-Q2), quand elle sera encaissée.
2. **Plateforme agréée** : dans la **Vue d'ensemble** (pas dans « Informations du dossier »), l'encart « Facture
   électronique » : « À compléter : 2 points » — sous « Ce qui manque » : « Aucune plateforme de réception reliée (plateforme agréée ou Super PDP). » et
   « Aucune adresse de réception déclarée. » — et son bouton « Régler dans Justificatifs », qui mène à l'onglet où « Plateforme du client » et « Adresse de réception » se règlent ; dire ce qui est prêt (le CII, le dépôt sur la plateforme du client, la réception,
   le cycle de vie) et ce qui ne se montre pas en direct (voir plus bas : aucune plateforme réelle n'est reliée à ce
   dossier).
3. **L'assurance maladie** : Banque → section « Paiements de l'assurance maladie » → « Importer un fichier de paiements » →
   `fichiers/paiements-assurance-maladie-2026-12.csv` ; cocher la part obligatoire puis la part complémentaire et régler leurs
   colonnes (journée : « Journée comptable » ; part obligatoire : montant « Part obligatoire », régime « Régime », caisse
   « Caisse », statut « Statut » ; part complémentaire : montant « Part complémentaire », statut « Statut ») ; l'écran montre
   les agrégats AVANT le clic (trois : deux journées de la part obligatoire, une de la complémentaire, 4 331,90 € au total) —
   aucun nom, aucun numéro de facture ; « Importer 3 paiements », puis « Confirmer l'import ». Ouvrir le crédit « VIR CPAM 751
   261116 » du 18/11 : la fiche propose le paiement de sa journée (même montant au centime, deux jours après, la référence du
   virement) ; « Associer », puis l'affecter en recette comme tout crédit. Faire de même pour **« VIR CPAM 751 261204 »** du
   07/12 (huit factures, 2 017,37 €) et **« VIR CPAM 751 261210 »** du 14/12 (la part obligatoire du 10/12, cinq factures,
   2 246,47 €). La part complémentaire du 10/12 arrive à part, comme dans la réalité du tiers payant : le crédit **« VIR
   MUTUELLE FICTIVE TIERS PAYANT » du 14/12 (68,06 €)** se propose aussi (même montant, quatre jours après ; « organisme non
   dit », la référence ne porte pas la journée) — l'associer (DEMO2-Q5 (A)). Les trois paiements importés sont alors associés.
   **Puis le facturé** (DEMO5) : toujours dans Banque, section « Facturé à l'assurance maladie » → « Importer des bordereaux de
   télétransmission » → `fichiers/bordereaux-teletransmission-2026-12.pdf` (deux bordereaux **fictifs**, un par page : « PATIENT
   FICTIF 01 »…, des numéros d'assuré faits de zéros, une caisse « CPAM - DEMONSTRATION FICTIVE »). Le PDF est lu dans le
   navigateur ; l'aperçu dit « 2 lots créés du 01/12/2026 au 07/12/2026, portant en tout environ 13 factures » : part obligatoire
   4 263,84 €, part complémentaire 68,06 €, **4 331,90 € facturés** — trois lignes (deux lots de la caisse 751, une part complémentaire
   « organisme non dit » ; sous le tableau, une phrase dit pourquoi ses lignes additionnent plus de factures que les lots), aucune ligne de facture, aucun nom, aucun numéro de lot. Dire : « de chaque bordereau, l'application ne
   garde que l'en-tête du lot et ses totaux ; elle compte les lignes et vérifie que leurs sommes tombent au centime, puis les
   oublie — la colonne de l'assuré aussi, elle ne sert qu'à vérifier » ; puis : « ces deux lots sont ceux que les paiements de
   décembre ont réglés : le facturé, 4 331,90 €, est ce qui a été versé ». « Importer 2 lots », puis « Confirmer l'import » (la
   confirmation dit que les numéros de lot ne partent que pour une empreinte, aucun n'est écrit). Si l'interlocuteur le demande :
   le même PDF déposé dans Justificatifs est **refusé** avant tout envoi — un bordereau porte des données de patients, il ne
   s'archive pas comme une pièce (BOR6) ; ne pas le faire si le temps manque. « Ce que l'assurance maladie doit » (le facturé
   contre le payé) ne se montre PAS : son écran attend un premier import réel du facturé (`DU_CONTRE_PAYE_PREVU` baissé,
   DU-Q1).
4. **L'alerte du chiffre d'affaires** (Vue d'ensemble, la ligne en tête) : en janvier, elle reste « en attente » (voir 0) ; la
   lire et dire qu'elle ne compare jamais un trimestre dont un encaissement manque. Une séance tenue AVANT le 31 décembre juge
   le 3ᵉ trimestre : le trimestre seul se compare (−2,0 %, aucun seuil de 5 % atteint) ; le cumul depuis le 1ᵉʳ janvier et
   les douze mois glissants ne se comparent pas — les mois reçus sont ceux des relevés CONTRÔLÉS (COTISR-Q2), et l'année 2025
   tirée de la répétition a son juin importé par un OFX sans contrôle : le script l'a composé avant le 20/12/2026, quand un OFX
   ne se contrôlait pas encore par l'enchaînement, et cette règle ne revient pas sur un import d'avant elle (mars, importé deux
   fois, est contrôlé ; le second import n'ajoute rien) ; le relevé d'octobre à décembre 2024 manque aussi aux douze mois. Aucun seuil
   n'étant atteint, la Vue d'ensemble n'en dit rien, ni phrase ni « Vue avec le client », et le tableau de bord non plus
   (`ceQueDitLaVue`, DEMO8 : l'alerte ne se montre qu'un seuil atteint) ; montrer alors la carte des seuils (Informations) et
   dire que les mots seraient neutres, jamais un conseil (DEMO2-Q2). Le « +19,1 % » d'hier ne se voit plus (DEMO4-Q2, tranchée : rien à changer).

## 3. L'envoi vers le logiciel de l'expert-comptable (quatre minutes)

1. **Clôture**, exercice **2025** : validé (« 2035 validée le … : elle est relue telle qu'elle a été validée ») ; la 2035 de
   2025 (recettes AA 58 850,05 €, résultat CP 27 794,12 €), son PDF ; la **Balance** de 2025 redit le 706000 au centime. Dire :
   « l'exercice validé est figé en base, son empreinte se vérifie ». 2025 est aussi **clôturé** (DEMO2-Q9 (A) ; son étiquette
   dit « exercice validé », DEMO9-Q2 (A)) : le script a joué le geste de l'écran, et la Clôture n'offre plus « 🔒 Clôturer l'exercice »,
   irréversible, mais « ↻ Effacer les textes lus devenus inutiles » (la purge du texte lu des pièces de vente validées depuis la clôture : il n'y
   en a aucune) — inutile de le cliquer. Dire : « valider fige les comptes ; clôturer met fin aux réclamations et purge ce qui
   n'a plus à être gardé ». Plus bas, l'estimation des cotisations de **2025** se lit aussi (le script a posé le volet social
   de 2025, hors de l'empreinte de l'exercice validé) : assiette 27 063 € (revenu brut social 36 571 €), **3 063 €** à la
   charge du praticien, la CARPIMKO **6 519 €**, et la régularisation (« À payer en 2026 », 123 €, les acomptes de 2025 ayant
   été de 245 € par mois ; la carte ajoute que l'Urssaf a déjà appelé ces 123 €, le 20/11/2026, et que son avis l'emporte).
2. **Écritures**, exercice 2025 : télécharger le **FEC** (« Exporter FEC 2025 (validé) » ; 485 lignes, 223 écritures ; le fichier se nomme `123456782FEC20251231.txt` :
   le nom légal commence par le SIREN, ici celui, **fictif**, des jeux d'essai de l'application — à dire si l'on regarde le
   nom). Il a **vingt-deux colonnes** : les dix-huit de tout FEC, plus les quatre que l'article A47 A-1 (VIII, 7°) demande
   à un BNC en trésorerie — la date et le mode du règlement (DateRglt, ModeRglt : « Virement », « Banque », « Espèces »,
   « Compte personnel »), la nature de l'opération (NatOp : « Recette », ou « Dépense — » suivi de la ligne de la 2035, par
   exemple « Dépense — Achats ») et l'identification du client (IdClient : le numéro de la facture, la clientèle étant faite
   de particuliers) ; une dotation ou les à-nouveaux, qui ne sont pas des règlements, les laissent vides. Ils ont été figés
   avec l'exercice à sa validation : le fichier se relit tel quel, sans rien recalculer. Puis l'**export vers un logiciel
   comptable**, profil ACD (le FEC remis en forme, Windows-1252, et les justificatifs en ZIP sous leur référence). Les réglages
   du dossier pour ce logiciel sont **à saisir** — aucun n'est préchoisi : la longueur des comptes, le code de chacun des cinq
   journaux, la forme des tiers — puis « Enregistrer ces réglages » ; les saisir avant la séance (ce que l'expert-comptable
   attend, ne pas deviner) ou les demander à l'interlocuteur, c'est un bon moment de la démonstration. Dire :
   « l'expert-comptable importe ce fichier ; rien ne change au FEC ».
3. **Clôture**, exercice **2026** : en tête, au-dessus de la 2035, deux avis — « Échéances d’emprunt non rapprochées (1) » (le
   prélèvement du prêt du 15/12/2026, que la séance ne classe pas) et, depuis le 18/12/2026 (CLOT-VIDE-Q1), « 8 mouvements du
   relevé de 2026 ne sont pas encore classés : ils ne sont pas dans cette 2035. » (après les gestes de la séance : les sept
   mouvements de décembre qu'elle ne classe pas — loyer, échéance du prêt, deux virements d'honoraires, le virement au
   compte personnel, les frais de tenue de compte, le versement d'espèces — et les frais bancaires de novembre ; « Voir les
   mouvements non rapprochés » mène à Banque). Le dire d'emblée : la 2035 de 2026 et l'estimation qui en découle sont celles d'un
   exercice en cours, pas encore celles du dépôt. Puis la carte « Avant de valider » : les préalables, dits avant le clic — les
   mouvements à traiter (ceux de décembre compris), les deux pièces à valider, les six PDF déposés s'ils sont encore sans date, les pièces validées qui
   attendent encore leur paiement (DEMO2-Q4), les écarts entre la
   2035 et les écritures, les dotations à écrire. La sortie de la table (6.8) ne fait plus d'écart : la concordance lit les sorties du
   registre (10/12/2026) et la carte « Concordance avec les écritures » la dit à part, « Mise au rebut — Table fictive reprise
   (15/10/2026) : -328,83 € » — la valeur nette passée au 657000, dont la 2035 ne compte que la dotation arrêtée à la veille, le résultat du
   bien allant en CK. Reste un écart, voulu : la dotation de « Appareil fictif » (616,33 €, « sans écriture », les dotations de 2026
   n'étant pas écrites) ; la pièce Pharmadémo du 20/11/2026 (197,62 €) en faisait un second tant qu'elle attendait son paiement,
   que les étapes 3 et 8 ont associé et écrit (rejoué au banc le 17/12/2026) ; puis « À lire avant de valider » (le doublon, le 512 contre le relevé du
   31/12, l'échéance d'emprunt de décembre). Dire : « on sait toujours ce qui retient ». Plus bas, **l'estimation des
   cotisations de 2026** (DEMO2-Q3 (A) : le script a posé le début d'activité, le 01/03/2019, et le volet social, auxiliaire
   médical) : « Cotisations Urssaf estimées sur les revenus 2026 », assiette 32 223 € (revenu brut social 43 545 € moins
   l'abattement de 26 %), **3 877 €** à la charge du praticien, puis la retraite de la **CARPIMKO**, **7 507 €** (chiffres du
   banc au 12/01/2027, après les gestes en direct de la séance : le relevé de décembre importé, les six pièces de décembre
   validées et associées, l'acompte de l'Urssaf de décembre rapproché, les crédits de l'assurance maladie affectés en recette ;
   AA à 64 412,95 €, rejoué le 19/12/2026 ; sans ces gestes, sur l'année tenue au 30 novembre : assiette 27 623 €, revenu brut
   social 37 329 €, 3 127 €, CARPIMKO 6 617 €). La « Régularisation estimée de 2026 » : 3 877 € moins les douze acomptes
   appelés (3 060 €), **817 €** à payer en 2027. La ligne « Contribution de 3,25 % » (204 €) vient de ce que les
   honoraires conventionnés saisis sont 90 % des recettes : le dire, ou ne pas s'y arrêter (DEMO4-Q1, tranchée : rien à changer). Dire : « une
   estimation, comme le simulateur de l'Urssaf ; seul l'avis de l'organisme chiffre ».

## 4. L'espace du praticien, sur téléphone (trois minutes)

Se connecter sur le téléphone avec l'accès client de démonstration (créé la veille) :

1. L'accueil : le solde du compte et sa courbe (« Banque »), les tuiles. Le solde est celui du dernier relevé que le cabinet
   a CONTRÔLÉ : le relevé de décembre importé en 1.4 s'y voit donc aussi (même base) — 30 558,82 € au 31/12/2026, et « Ce qu'il
   reste à envoyer » ne réclame plus décembre (ni, avant la fin de janvier, les factures et les appels de cotisation de 2027, JANV-Q4).
2. **Mes pièces** : déposer une photo de ticket (une pièce arrive « à valider » chez le cabinet).
3. **Ma banque** → « Mon année » : en janvier, elle s'ouvre sur 2027, qu'aucun relevé ne couvre ; choisir **2026** dans
   « Année » (ou toucher « Voir 2026 ») : après l'import de décembre (1.4), « Toute l'année 2026 est couverte par des relevés
   contrôlés », entrées, sorties et différence mois par mois. Le cumul à date ne se compare PAS à 2025, et l'écran le dit
   (« Pas de comparaison avec 2025 : ton relevé n'y est pas couvert sans interruption… ») : juin 2025 est venu par un fichier OFX,
   importé par le script sans contrôle, avant que l'enchaînement ne contrôle un OFX (20/12/2026 ; la règle ne revient pas sur un
   import d'avant elle), et un mois ne se compte que couvert par un relevé dont le solde a été contrôlé — sinon un mouvement
   pourrait manquer sans que rien ne le dise. C'est la règle à montrer, pas un défaut : ne rien promettre d'autre. Puis
   « Comparer les années » : 2027 et 2026 sont cochées d'emblée (l'année en cours et la précédente) ; décocher 2027 et cocher
   2025 : les deux courbes, celle de 2025 coupée en juin (la légende « courbe coupée : mois non couvert »). Plus bas, « Paiements
   de l'assurance maladie » et « Facturé à l'assurance maladie » montrent les imports de décembre faits en 2.3. Le reste de
   l'espace du praticien (« Ma caisse », « Mon analyse », « Ma trésorerie à 90 jours »), geste par geste et chiffre par chiffre :
   `DEROULE-CLIENT.md`.
4. **Mes ventes › Factures** : la facture en retard, vue par le praticien ; **Mon échéancier** : l'appel Urssaf de février 2027
   saisi d'avance — l'écran le dit « Cotisations sociales : échéance prévisionnelle », « pas encore un appel » ; avec la case « Banque »,
   le montant saisi s'y lit (≈ 255,00 €, MONECH-Q1), sans elle aucun montant —, la 2035 de mai.

## 5. Les écrans ouverts depuis le 03/12/2026 (trois minutes)

Documents et demandes du cabinet, achats du client, notes de frais (migrations 285 à 288). Rien de cela n'est écrit par le
script : ces écrans se jouent en direct, sur l'accès client de démonstration et ses cases « Documents », « Achats » et « Notes de
frais ». Un document se publie avec son fichier (le script n'en dépose aucun) ; une note de frais ou un achat déclaré payé ne
s'écrit que sous le compte du praticien.

1. **Documents administratifs** (cabinet) : « Documents mis à disposition » → le titre, la nature « La 2035 », le fichier, puis « Publier le document » : le PDF de la 2035 de 2025
   (préparé la veille, voir 0) ; puis « Demandes au client » : ouvrir une demande (par exemple « Relevé de décembre », un
   fichier attendu, sans échéance ou une échéance à venir). « Ouvrir la demande ». Ne pas cliquer « Relancer par e-mail » : un e-mail partirait (« Relancer à l'écran » n'en envoie
   aucun).
2. **Sur le téléphone, « Mes documents »** : le PDF publié, ouvert d'un geste ; **« Mes demandes »** : la demande, et la
   réponse du praticien (une photo, ou un mot) ; côté cabinet, la demande dit la réponse, puis « Clore » (le motif de clôture choisi à côté).
3. **« Mes notes de frais »** : une note simple (un repas : la date, le motif, le TTC ; pas de kilomètres, qui demandent le
   barème et le véhicule), puis la soumettre. Sur le téléphone, ne pas cliquer « Approuver » : la note s'approuve au cabinet,
   à l'étape 4 (la case « Achats » laisse aussi le praticien approuver sa propre note : la règle de la migration 288, que le
   cabinet a gardée, NDFAUTO-Q1 (A)).
4. **Justificatifs** (cabinet), section « Notes de frais du client » : la note soumise, « Approuver » ; dire qu'en trésorerie
   la note de l'exploitant ne justifie aucun mouvement — son remboursement se classe en virement personnel. Approuvée, la note
   porte le badge ambre « Justificatif à ranger » et la phrase « Son justificatif est rangé en « Achat » : à reprendre dans sa
   fiche, en « Note de frais ». » : c'est attendu, la photo déposée par le praticien est arrivée comme une pièce d'achat. Dire
   que l'application signale le rangement sans rien changer seule ; le geste (la fiche de la pièce, « Type » : « Note de
   frais ») peut se faire devant l'interlocuteur, ou se taire (rejoué au banc le 18/12/2026).
5. **« Mes achats »** (téléphone), si le temps le permet : les factures d'achat du dossier et leur échéance ; « J'ai payé » est
   une proposition au cabinet, rien ne s'écrit en comptabilité. Leurs fichiers manquent comme côté cabinet (« Aperçu
   indisponible. »).

Ce qui ne se montre pas : **« Mes lettres de mission »** s'ouvre (case « Documents ») mais reste vide. Une lettre vit dans le
dossier du cabinet lui-même (ses honoraires, ligne 47), pas dans celui du client : la montrer demanderait d'écrire dans le vrai
dossier du cabinet une lettre fictive pour ce dossier, que la suppression de la démonstration n'emporterait pas.

## 6. Ce qui est neuf depuis décembre (cinq minutes, dans le parcours)

Chaque écran ci-dessous est ouvert dans l'application (son drapeau levé, vérifié le 04/12/2026). Pour chacun : ce que CE dossier
en montre réellement.

1. **« Facture électronique : où en sont vos dossiers »** (accueil du cabinet, une carte du tableau de bord ;
   `RECEPTION_DES_DOSSIERS_OFFERTE` levé). Dix dossiers calculés à l'ouverture, « Calculer les suivants » pour les autres,
   « Exporter la liste (CSV) ». Chaque dossier est rangé : rien, adresse déclarée et plateforme à relier, plateforme reliée et
   adresse à déclarer, illisible, prêt. Une ligne mène à Justificatifs (où se règlent plateforme et adresse) ou à la Vue
   d'ensemble. **Ce dossier** : « Démonstration » paraît sans plateforme ni adresse — c'est vrai, et c'est l'encart de 2.2.
   Dire : « la réception est due pour tous vos clients ; cette carte dit lesquels sont prêts ». Attention : la carte range
   aussi les autres dossiers du cabinet (section 0). Les dix calculés à l'ouverture sont les dix premiers de la liste des
   dossiers, rangée par nom : si « Démonstration » n'en est pas (« Le décompte ne se dit pas : 1 dossier pas encore calculé »),
   cliquer « Calculer les suivants » avant de la montrer — le banc, qui ne range pas la liste, le fait (DEMO11).
2. **Les attentions neuves de la Vue d'ensemble.** Cinq points sont venus s'ajouter, chacun une attention, jamais un
   préalable à la validation, et aucun ne nomme un libellé de banque, un tiers ni un fichier :
   - « … versés l'an dernier au-delà du seuil de la DAS2 » (bouton « Voir l'état préparatoire », vers Clôture) ;
   - les chèques du relevé passés du 1er au 15 janvier, qui comptent dans l'exercice précédent s'ils datent de décembre ;
   - une amende probable classée en charge (« ANTAI », « amende », « contravention ») ;
   - un versement probable à une assurance-vie classé en charge ;
   - la franchise en base dépassée (pour un dossier en franchise seulement ; bouton « Revoir le statut de TVA »).

   **Ce dossier en fait paraître quatre** (DEMO3, 04/12/2026 ; aucune ne nomme un libellé, un tiers ni un fichier) :
   - dès la Vue d'ensemble de 1.2 : l'amende (« PRLV ANTAI AMENDE » du 14/04/2026, 135 €, classée sous « Autre »), les onze
     versements à une assurance-vie fictive (« PRLV ASS VIE FICTIVE », 100 € le 15 de chaque mois, ou le jour ouvré qui suit, de janvier à novembre, classés
     sous « Assurance »), leur bouton menant à Banque, et la DAS2 des versements de 2026 à déposer (« Ergonome Conseil
     Imaginaire (3 000,00 €) », au plus tard le 04/05/2027, « Voir l'état préparatoire »). Dire : « l'amende n'est pas déductible,
     l'assurance-vie non plus ; l'application le signale, elle ne reclasse rien, et rien ne bloque » ;
   - **à partir du 05/01/2027 seulement**, après l'import de `fichiers/releve-2027-01.csv` dans Banque (du 01/01 au 12/01/2027 ;
     ses deux opérations sont datées du 05/01/2027, et avant ce jour l'import les écarte, « date à venir », et le relevé ne boucle
     plus : **une séance tenue avant le 05/01/2027 saute ce point** ; du 05 au 11/01, le solde du 12/01, 29 977,64 €, est ramené au
     jour de l'import, l'aperçu le dit, et le relevé boucle encore ; raccordé au solde du 31/12/2026,
     30 558,82 € : importer d'abord le relevé de décembre, étape 1.4 ; dans l'autre ordre, rien ne précède janvier depuis le
     30/11/2026 et l'import demande « Le solde d'ouverture de ce relevé, au 01/01/2027 : celui du matin, ou celui du soir ? » —
     la réponse serait « Le matin du 01/01/2027 », mais décembre manquerait), la remise de chèques du 05/01/2027 (« REMISE CHEQUES N
     12 », 240 €), qui compte en 2026 si les chèques datent de décembre — 2026 n'étant pas validé : « 1 chèque passé au relevé
     entre le 1er et le 15 janvier — reçu ou émis en décembre, il compte dans l’exercice précédent », dans « Travail à effectuer »
     de la Vue d'ensemble, son détail disant « 05/01/2027, reçu, 240,00 € (exercice 2026 s’il date de décembre) » (le banc le
     joue depuis DEMO11).

   La franchise en base dépassée ne paraît pas : le praticien est exonéré, pas en franchise.
3. **L'état préparatoire de la DAS2** (Clôture, sous la 2035 ; `ETAT_DAS2_OFFERT` levé). Clôture, exercice **2026** : la section
   « Honoraires versés (DAS2) — état préparatoire des versements de 2026 », le seuil du millésime (2 400 €) ; **à déclarer**,
   « Ergonome Conseil Imaginaire », 3 000,00 € (trois notes d'honoraires de 1 200, 900 et 900 €, payées par virement les 09/03,
   08/06 et 07/09/2026, sous la catégorie « Honoraires ») ; **pour mémoire**, « Formation Gestes Fictive », 450,00 € (sous le
   seuil). Sous l'en-tête : « 1 bénéficiaire à déclarer, pour 3 000,00 €. Total versé en 2026 sous ces deux catégories, tous
   bénéficiaires confondus (pour mémoire et sans bénéficiaire lu compris) : 3 450,00 €. » — la somme à déclarer d'abord, le total
   de l'année pour ce qu'il est (DEMO10). **À montrer** : sous le tableau, la phrase des amendes — « Faute de déclaration, l'amende est égale à 50 % des sommes non déclarées (CGI, art. 1736, I-1 ;
   BOI-BIC-DECLA-30-70-20, § 420) : 1 500,00 € sur les 3 000,00 € à déclarer ci-dessus. », ses deux exceptions (première infraction réparée à temps ;
   régularisation sur attestation des bénéficiaires, second alinéa du I-1), puis 15 € par bénéficiaire pour une déclaration non électronique
   (CGI, art. 1738, 2) : 15,00 € pour 1 bénéficiaire ; la même amende, en une ligne, dans l'attention de la Vue d'ensemble (« … l'état préparatoire
   en dit les conditions »). Exercice 2025 : l'état s'ouvre **vide**, la bonne réponse pour cette année-là. Dire : « les versements sont comptés à
   la date de leur paiement, en TTC, par bénéficiaire ; l'export CSV porte l'état entier ; la profession, l'adresse et le SIRET du
   bénéficiaire restent à saisir ».
4. **L'export vers un logiciel comptable, par période et en texte délimité** (Écritures ; `EXPORT_PAR_PERIODE_OFFERT` et
   `PROFIL_DELIMITE_OFFERT` levés). En plus de l'exercice entier : un mois, un trimestre ou des bornes dans l'exercice (une
   écriture n'est jamais coupée, une période déséquilibrée se refuse), et un quatrième profil, « Texte délimité paramétrable »,
   pour un logiciel qui n'est pas ACD : séparateur, encodage, date, décimale, colonnes ordonnées — aucun réglage par défaut —,
   avec un aperçu de cinq lignes avant le clic ; deux préréglages, MyUnisoft et Tiime Expert, marqués « à éprouver » (aucun
   import réel encore fait chez eux). **Ce dossier** : 2025 s'exporte (validé) et 2026 aussi ; mais le ZIP des justificatifs
   dit que les pièces de 2025 et 2026 « n'y sont pas » — elles n'ont pas de fichier (DEMO-Q1). Montrer le fichier d'écritures,
   décocher les justificatifs, ou exporter le mois de décembre 2026 **après** l'étape 5 : les six PDF déposés en direct, eux,
   ont leur fichier. Dire : « le même FEC, remis en forme ; rien n'est recalculé ».
5. **L'écriture libre de l'expert-comptable** (Écritures, section « Écritures de l'expert-comptable » ;
   `ECRITURES_LIBRES_PREVUES` levé). « Nouvelle écriture libre » : une OD, chaque ligne de résultat sous un poste de la 2035 ou
   « hors de la 2035 », ses refus dits avant le clic ; elle part au FEC (journal OD, pièce « EL<année>-<numéro> »), dans la 2035, la Balance et
   l'état des écritures libres (CSV, PDF) ; une écriture figée par la validation ne se corrige que par contre-passation.
   « Évaluer le blanchissage à domicile » : pièces par semaine × semaines × prix d'une pièce, la source du tarif exigée, la
   trace du calcul gardée pour motif ; il remplit le formulaire de l'écriture libre (daté du 31/12, la charge au débit sous
   « Autres frais divers de gestion », l'apport de l'exploitant au 108000 au crédit, la trace pour motif), que le cabinet relit et
   passe : le compte de la charge reste à saisir (par exemple 628800 ; l'application ne le propose que si une seule catégorie du
   dossier est rangée sous cette ligne, ce qui n'est pas le cas ici), puis « Passer l'écriture » — « EL2026-0001 ». Pour la
   séance : source « Blanchisserie du quartier, tarif relevé le 05/01/2027 », « Blouses », 5 pièces par semaine, 46 semaines,
   1,50 € la pièce : 345,00 €.
   **Ce dossier** : la section est **vide** (le script n'en écrit aucune) ; tout se joue **en direct**, sur 2026. Dire : « ce
   que les pièces ne portent pas, vous l'écrivez ici, sous le poste de la 2035 que vous choisissez ».
6. **La 2035 : les cases déduites du cadre 1** (Clôture ; `CASES_DEDUITES_PREVUES` levé). Le PDF coche AK (« recettes-dépenses »)
   et porte DA (le report du total de la colonne 4 du tableau I) ; CV ou AT ne se cochent que pour un dossier redevable ou en
   franchise. **Ce dossier** : sur le PDF de **2026** (non validé), AK et DA ; ni CV ni AT, le praticien étant exonéré (ce que
   le formulaire ne range pas sous AT, CASESD-Q1). La 2035-SD porte le nom (« Camille Démonstration EI ») et l'« Adresse du
   déclarant » sur une ligne (« 12 rue des Exemples, 99999 Ville-Fictive », DEMO10). Le millésime qui déclarera 2026 n'est pas encore livré : le PDF s'imprime sur
   le dernier modèle, et l'avertissement le dit à l'écran et sur le papier. Le PDF de **2025**, validé, se remplit tel que
   l'instantané l'a scellé, **sans** le cadre 1. Le dire si l'interlocuteur compare les deux.
7. **La Révision** (onglet Révision, exercice 2026). « Révision des soldes de bilan au 31/12/2026 », un cycle par section, la
   preuve proposée de chaque solde (le 512 contre le relevé du 31/12 : après l'étape 4, décembre est là), les décisions qui se
   remplacent mais ne se réécrivent pas, et « Avant de valider l'exercice 2026 », la lecture même de Clôture. **Ce dossier** :
   aucun solde n'est encore revu ni aucun cycle conclu (le script n'en écrit pas) ; montrer l'état, puis une décision prise en
   direct sur un solde, si le temps le permet. Dire : « une preuve est proposée ; elle dit ce qu'elle n'établit pas ».

8. **Trois fonctions du 07 au 10/12/2026, dans ce dossier** (DEMO-1210G, le script régénéré le 10/12/2026 ; en 2026 seulement,
   2025 validé n'en change pas).
   - **La remise d'une ligne de facture** (311 ; Factures émises, 2026) : **M2026-0049** (2.1), sa ligne « Séances de
     masso-kinésithérapie sur site, complément de novembre 2026 », 4 × 60,00 €, **remise 24,00 €**, motif « Remise de fidélité,
     10 % », figés à la validation ; l'aperçu imprime la quantité et le prix unitaire, la remise, son motif et le net, le total **216,00 €**. Dire : « la
     remise se porte sur la ligne, avec sa raison ; la facture et sa version électronique portent le net ».
   - **La part non déductible d'une pièce** (299 ; Justificatifs, 2026, la fiche de la facture d'**Énergie Imaginaire** du
     06/02/2026, 378,80 €, payée au relevé) : « Dépense à usage mixte », **75 %** professionnels : **284,10 €** déductibles,
     **94,70 €** personnels. Son écriture (Écritures, 2026) : 606100 au débit pour 284,10 €, **108000** (l'exploitant) pour
     94,70 €, la banque au crédit pour 378,80 € ; la 2035 de 2026 (Clôture) déduit 94,70 € de moins en BA. Dire : « la part
     personnelle ne sort pas du relevé ; elle ne se déduit pas ».
   - **La sortie d'une immobilisation** (301, 312 à 314 ; Immobilisations, 2026) : la « **Table fictive reprise** » (acquise le
     01/03/2022, 4 352,14 €) **mise au rebut le 15/10/2026**, sans prix ; son écriture **à jour** — le complément de dotation
     jusqu'à la veille (681100, **686,67 €**), l'amortissement repris (281540, 4 023,31 €), la valeur nette au **657000**
     (**328,83 €**), le bien soldé (215400, 4 352,14 €). La 2035 de 2026 : CH arrêtée à la veille (**1 303 €** au lieu de
     1 487 €), la moins-value à court terme reportée en **CK** (**328,83 €**) ; « Avant de valider » ne retient aucune sortie.
     La 2035 de 2026 en change : CH, CK et la part de BA font baisser le revenu brut social de 50 € (l'estimation de 3.3). Dire :
     « la sortie arrête la dotation à la veille et dit sa moins-value ; l'écriture se compose, la base la vérifie ».

## Ce qui N'EST PAS montrable aujourd'hui, et ce qui le débloquerait

| Ce qui manque | Pourquoi | Ce qui le débloquerait |
|---|---|---|
| L'aperçu des pièces de 2025 et 2026, et leur relecture (« Relire les documents ») | Le script n'écrit que la base ; le stockage ne se remplit que par un dépôt | Rien de prévu : DEMO-Q1 (A), elles restent sans fichier, ce qui se dit en séance ; le bouton de la relecture ne se clique pas |
| Un dépôt ou une réception réels sur une plateforme agréée | Aucune plateforme réelle n'a encore été appelée ; Super PDP en bac à sable, l'essai réel attend le cabinet | L'essai réel sur le bac à sable de Super PDP, puis la plateforme d'un client |
| La connexion bancaire automatique | Enable Banking en bac à sable ; prestataire définitif sur devis | Le contrat du prestataire (ligne 24) |
| La télédéclaration de la TVA | Partenaire EDI non branché (Teledec attend de voir l'application) | L'API du partenaire (ligne 28) |
| Le profil Cegid Quadra et le TRA de l'export | Drapeaux `PROFIL_QUADRA_OFFERT` et `PROFIL_TRA_OFFERT` baissés | Un essai d'import réel chez l'expert-comptable |
| Les saisies de la 2035 (CC, CL, DE…) à l'écran | `SAISIES_2035_EXPORTEES` baissé jusqu'à la 2035 déposée | La 2035 de 2025 déposée (2035S3-Q3) |
| L'import du facturé sur un bordereau RÉEL (le fictif de `fichiers/` se montre, 2.3) | Le gabarit attend un premier bordereau réel | Un premier import réel (BOR6, BOR7) |
| « Ce que l'assurance maladie doit » (le facturé contre le payé) | `DU_CONTRE_PAYE_PREVU` baissé | Un premier import réel du facturé (DU-Q1) |
| L'export NOEMIE brut (576/580) | Arrêté : le cahier public n'en cède aucun droit (NOE2-Q1) | Une source dont les conditions permettent l'exploitation |
| L'inventaire, la liasse 2033, l'impôt sur les sociétés | Hors BNC ; migrations préparées, drapeaux baissés | INV8 (mise en production), LIA… |
| La facture à un client établi hors de France | `FACTURE_INTERNATIONALE_EXPORTEE` baissé, migration e7a préparée | Le collage d'e7a |
| Les exercices décalés | EXD2 préparée, à coller avec EXD3 | Le collage d'EXD2 et EXD3 |
| Le départ d'un client (paquets d'archive, conservation dix ans), sur ce dossier | En production depuis le 04/12/2026, mais le paquet d'archive de 2025 refuse les originaux absents | Rien de prévu : un dossier dont les pièces ont leur fichier |
| Une lettre de mission vue par le praticien | Elle vit dans le dossier du cabinet, pas dans celui de la démonstration (5) | Une lettre fictive écrite dans le vrai dossier du cabinet : écarté |
| La double authentification EXIGÉE | Second temps préparé, pas appliqué | Le collage de `deux_facteurs_exiges` |
| L'assistant IA | Montrable, mais chaque question se paie et part vers Bedrock | Le montrer seulement si le cabinet le veut (une question au plus) |

## Bientôt, préparé : ne pas l'annoncer comme fait

Ces chantiers sont écrits (module, écran ou migration) mais **leur drapeau est baissé** ou leur migration n'est pas en
production (relevé le 04/12/2026 dans `src/lib`, relu le 01/01/2027 : tous encore baissés) : rien ne se montre à l'écran. En parler au futur, jamais au présent.

| Ce qui vient | Où il attend |
|---|---|
| Les déductions du médecin conventionné de secteur I (2 %, groupe III, 3 %) | La saisie dans Clôture (un médecin), levée ; dans la 2035 (MEDS4), après la loi de finances pour 2026 lue (MEDS1-Q1 (A)) |
| Les cases de la SCM et de l'établissement (CD, CG, BE, CM) saisies par le cabinet | `CASES_SCM_ET_ETABLISSEMENT_PREVUES` baissé |
| Les autres saisies de la 2035 (CC, CL, DE…) à l'écran | `SAISIES_2035_EXPORTEES` baissé (2035S3-Q3) |
| Les profils Cegid Quadra et TRA de l'export | `PROFIL_QUADRA_OFFERT`, `PROFIL_TRA_OFFERT` baissés, jusqu'à un import réel |
| « Ce que l'assurance maladie doit » (le facturé contre le payé) | `DU_CONTRE_PAYE_PREVU` baissé (DU-Q1) |
| L'inventaire, la liasse 2033, l'impôt sur les sociétés, les exercices décalés (hors BNC) | `INVENTAIRE_EXPORTE`, `LIASSE_EXPORTEE`, `EXERCICES_DECALES_PREVUS` baissés |
| La facture à un client établi hors de France | `FACTURE_INTERNATIONALE_EXPORTEE` baissé (e7a) |
| La double authentification EXIGÉE (le premier temps, facultatif, est en ligne) | `deux_facteurs_exiges` préparée, appliquée en dernier |

## En ligne, mais absent de ce dossier

Relevé le 10/12/2026 (la base à 314 migrations, le script régénéré) : ces fonctions sont en production, leur drapeau levé, et
le script n'en porte aucune trace. Elles ne se montrent qu'en direct, par un geste fait en séance. La remise d'une ligne, la part
non déductible et la sortie d'un bien, d'abord ici, sont entrées dans le dossier le même jour (6.8).

| Ce qui est en ligne | Comment le montrer |
|---|---|
| Le véhicule aux frais réels (305, 306) | pas sur ce dossier : il est au barème kilométrique, que la base refuse de mêler au réel |
| Les déductions du médecin et les catégories couvertes par les 2 % (300, 304) | pas sur ce dossier : le praticien est kinésithérapeute |
| Le journal des exports (298) | un export ACD fait en séance, puis un second : « déjà exportée le … » |
| La nature « taxable » d'une recette et les seuils propres (307, 310) | sans effet ici ; la carte des catégories d'un dossier exonéré |

## Ce que le jeu de données ne montre pas encore

Ce que le parcours ne fait pas paraître **sur ce dossier**, et la donnée fictive qui le ferait paraître. Entrés le 04/12/2026
(DEMO3, `script.mts` régénéré) : les honoraires de la DAS2, l'amende, l'assurance-vie, le relevé de janvier 2027 et ses chèques
(6.2, 6.3), l'entreprise cliente, ses deux devis et la facture tirée (2.1) ; le 10/12/2026 (DEMO-1210G), la facture remisée,
la part non déductible d'une pièce et la sortie d'un bien (6.8). Ce qui reste ci-dessous est une proposition :
l'ajouter, c'est régénérer le script (sa preuve, son empreinte, et les chiffres que `src/lib/derouleDeLaDemonstration.test.ts`
confronte à ce texte), puis un nouveau collage du cabinet — à décider.

| Ce qui ne paraît pas | La donnée fictive à ajouter à `script.mts` |
|---|---|
| La franchise en base dépassée | Impossible ici : le praticien est exonéré. Il faudrait un second dossier fictif, en franchise, aux recettes de 2026 au-delà du seuil majoré des services |
| L'avis du régime déclaratif spécial (micro-BNC) | Les années N-1 et N-2 couvertes en entier par des relevés contrôlés : juin 2025 importé en CSV plutôt qu'en OFX (il changerait aussi « Mon année » du praticien, 4.3, et l'alerte, 2.4). À peser : l'avis dirait que ce praticien « relèverait du micro-BNC » |
| Une écriture libre déjà passée (la section de 6.5 et l'état des écritures libres) | Une écriture libre de 2026 au 31/12 — par exemple le blanchissage à domicile évalué, sa trace pour motif. Facultatif : la saisie en direct montre mieux |
| Une révision commencée (6.7) | Des décisions sur quelques soldes de 2025 et un cycle conclu, par les fonctions de la révision |
| « Mes comptes » (situation publiée) et « Ma trésorerie à 90 jours » côté praticien | Rien à ajouter au script : la situation se publie en direct (« Publier au client »), sur un accès client de démonstration qui porte la case « Comptes » |
| Les justificatifs dans le ZIP de l'export (6.4) | Rien de prévu : les pièces du script restent sans fichier (DEMO-Q1 (A)) ; les six PDF de décembre, déposés en direct, s'y retrouvent |

## Ce qu'un expert-comptable demandera

1. **« Votre FEC passe-t-il Test Compta Demat ? »** — Il suit l'article A47 A-1 du LPF ; pour un BNC en trésorerie, il porte
   les vingt-deux champs (les dix-huit de tout FEC, plus DateRglt, ModeRglt, NatOp, IdClient), figés à la validation de
   l'exercice (CLAUDE.md, « FEC » et « Comptabilité »). Il n'a **jamais été exécuté** dans Test Compta Demat (CLAUDE.md : « FEC :
   article A47 A-1, jamais exécuté dans Test Compta Demat ») ; le contrôleur du dépôt (`outils/fec/controleur.mjs`) le juge sans
   faute. Le dire tel quel, et proposer de l'y passer ensemble.
2. **« Comment j'importe ça dans mon logiciel de production ? »** — Le FEC de l'onglet Écritures, tel quel, ou remis en forme :
   ACD (Windows-1252, comptes à la longueur choisie, journaux saisis), ou le texte délimité paramétrable, réglé colonne par
   colonne, avec deux préréglages à éprouver (MyUnisoft, Tiime Expert) ; l'exercice ou une période ; les justificatifs en ZIP sous
   leur PieceRef. Quadra et TRA sont écrits mais fermés jusqu'à un import réel. Rien n'est recalculé (CLAUDE.md, « L'export
   vers un logiciel comptable »). Ni Sage, ni EBP, ni Pennylane : faute d’une description publique de leur format, rien d’inventé.
3. **« Qui signe la 2035 ? »** — Pas l'application. Elle prépare la 2035 et ses annexes depuis les sources et les compare aux
   écritures, l'imprime sur le cerfa (PDF), avec la 2035-SD ; elle ne télédéclare pas. L'expert-comptable la dépose, en important
   le FEC (CLAUDE.md, « Le MVP » : « la 2035 déposée en mai 2027 par l'expert-comptable, qui importe le FEC »). Tenir la
   comptabilité d'autrui est réservé aux experts-comptables inscrits à l'Ordre : l'application est leur logiciel (CLAUDE.md,
   « Objectif et périmètre »).
4. **« Et la facture électronique ? »** — Chaque client relie SA plateforme agréée ; l'application reçoit ses factures, dépose
   les siennes (CII, EN 16931), relève le cycle de vie, et Super PDP est une plateforme partenaire. Honnêtement : **aucune
   plateforme réelle n'a encore été appelée**, Super PDP est en bac à sable (CLAUDE.md, « Services externes »). La carte du
   tableau de bord dit quels dossiers sont prêts à recevoir (6.1).
5. **« Les données de santé ? Vous êtes HDS ? »** — Non, et ce n'est pas requis sous une condition écrite : aucune donnée de
   patient n'entre dans les tables ; l'import NOEMIE et les bordereaux ne gardent que des agrégats par journée, organisme et
   part, et des empreintes, le fichier étant lu dans le navigateur ; un bordereau déposé comme pièce est refusé avant tout envoi
   (RGPD.md, § 8.7 ; CLAUDE.md, « Contraintes de sécurité et RGPD »). La condition tient à la consigne donnée aux clients.
6. **« Où sont hébergées les données ? »** — Dans l'Union européenne : la base et les fichiers en Irlande (Supabase,
   `eu-west-1`), la lecture des pièces et l'assistant chez AWS en Union européenne ; aucun transfert hors UE (RGPD.md, § 3). La
   base est sauvegardée chaque jour ; les fichiers, par le pack et la copie des fichiers (CLAUDE.md, « Objectif »). À dire aussi :
   un contrat de sous-traitance éditeur/cabinet est **à écrire** avant l'arrivée d'un second cabinet (RGPD.md, § 8.4).
7. **« Mon client voit-il mes écritures ? »** — Non. L'accès client est restreint en base, case par case (« Banque »,
   « Ventes », « Caisse », « Achats », « Notes de frais », « Documents », « Comptes ») ; il ne voit ni catégories, ni comptes,
   ni écritures, ni notes internes (CLAUDE.md, « Contraintes de sécurité et RGPD »).
8. **« Et si je veux corriger un exercice validé ? »** — Il est figé en base, son empreinte se vérifie ; une écriture libre figée
   se contre-passe dans l'exercice ouvert ; une facture validée ne se modifie pas : un avoir, puis une nouvelle (CLAUDE.md,
   « Comptabilité » et « Conventions »).

## Le déroulé joué à l'écran (02/12/2026, rejoué le 18/12/2026)

`outils/captures/demonstration.mjs` joue ce déroulé dans un vrai navigateur, sur le banc de capture, contre les lignes du dossier
telles que `demonstration.sql` les écrit (le levier `banc-demonstration` du faux Supabase, servi par
`outils/demonstration/versLeBanc.mjs` depuis une réplique où le script est collé), la date figée au 14/01/2027 : 43 étapes (25 au
02/12/2026), des parties 1 à 6, chacune vérifiée (l'attente de l'étape, les écritures parties, les messages bruts, les débordements) à 1 440,
1 280, 1 024 et 390 px ; la 2035 validée confrontée à la Balance, le FEC de 2025 compté (485 lignes, 223 écritures). Depuis
le 02/12/2026 au soir (DEMO2-Q1, Q3, Q5, Q9) : les quatre crédits de l'assurance maladie associés un à un, mutuelle comprise ;
2025 dit clôturé, sans « Clôturer l'exercice » ; l'estimation de 2026 attendue dans la Clôture. Depuis DEMO5 : l'import des bordereaux
fictifs, son aperçu à 4 331,90 € (0 faute à 1 440, 1 024 et 390 px). Rejoué en entier le 17/12/2026 sur le code du jour,
aux quatre largeurs, avec six étapes de plus : la demande ouverte au client (5.1), le blanchissage évalué puis passé en écriture
libre (6.5), la Révision de 2026 (6.7), la remise de M2026-0049, la part non déductible d'Énergie Imaginaire et la sortie de la
table (6.8) ; la mention du mandat sur l'aperçu de M2026-0048 (2.1) et la concordance de 3.3 confrontées au texte ;
`demonstrationClient.mjs` joue `DEROULE-CLIENT.md` au téléphone. Depuis le 17/12/2026 (47 étapes) : le PDF de la 2035 de 2026 (le
formulaire, son avertissement de millésime à l'écran et sur le papier), la publication de la 2035 de 2025 (le fichier déposé au seau, son
lecteur nommé à la confirmation), puis le passage d'un espace à l'autre — le document et la demande lus par le praticien, le document
ouvert, l'ouverture dite au cabinet (« Ouvert par ») ; le faux vit dans la mémoire de sa page, et le script porte d'une page à l'autre
les seules lignes qu'une base partagée montrerait. Depuis le 17/12/2026 au soir (52 étapes ; `demonstrationClient.mjs` inchangé) : la réponse du praticien à
la demande (5.3 : le fichier déposé dans « Mes pièces », joint à la réponse, que la demande dit ensuite au cabinet) et la note de
frais (5.4 : saisie sur le téléphone avec un de ses dépôts en justificatif, enregistrée, soumise, puis approuvée au cabinet, dans
Justificatifs) ; le faux en imite l'effet seul (`repondre_a_la_demande`, `enregistrer_note_de_frais`, `soumettre_note_de_frais`,
`approuver_note_de_frais`), jamais un refus de la base. Depuis le 18/12/2026 (54 étapes, sur une réplique à 326, 0 faute à 1 440 et
1 280 px) : la date du solde d'ouverture gardée à l'import de décembre et de janvier sans question, aucune carte « Un relevé ne tient
plus depuis son import » ; les six pièces de décembre catégorisées par fournisseur, validées en lot et associées à leurs débits (1.5),
d'où « Générer les écritures manquantes (7) » en 1.7 ; les crédits de l'assurance maladie affectés en recette après leur association
(2.3), d'où l'alerte « en attente » de décembre seul (2.4) et l'estimation de 2026 de 3.3. Le banc ne joue pas : la lecture des six PDF par Textract (sa lecture est
fictive, à leur empreinte), la clôture de la demande (« Clore », 5.3), le refus ni le remboursement d'une note, ni l'ouverture réelle du PDF
par un lecteur (l'aperçu est une image du banc) ; le PDF de la réponse y est une pièce fictive, non le relevé de décembre.
Le 18/12/2026, `demonstrationClient.mjs` rejoué en entier (22 étapes à 390 px, 21 à 1 280 px avec `--cases=caisse,comptes` ; 21 et
20 sous les seules cases de la veille, « Mes comptes » en moins ; 0 faute, sur une réplique à 326) : il
joue d'abord, dans une page du cabinet, l'import du relevé de décembre (1.4) et ceux de l'assurance maladie (2.3), puis porte leurs
lignes à la page du praticien, comme la base partagée de la séance (`--sans-le-cabinet` : le seul script) ; le banc fixe aussi la
nature des recettes en espèces que la veille pose. Les deux graphiques de « Mon année » ne s'étirent plus au-delà de 600 px sur
l'ordinateur (leurs lettres y passaient à près de 28 px).
Rejoués le 18/12/2026 au soir sur le code de la cinquième vague (les champs de nombre par `ChampNombre`, la couverture d'un mois
relue, la Clôture qui dit les mouvements non classés, le début d'activité dans Cotisations), sur les lignes de la réplique à 326 :
`demonstration.mjs` à 1 440 px, 56 étapes (les 54 du déroulé, plus 7.0 et 7.1, le quotidien du cabinet hors du déroulé), 0 faute
une fois l'attente de 7.0 remise à la virgule (le montant d'une fiche se réaffiche « 378,80 ») ; `demonstrationClient.mjs` à 390
et 1 280 px, 0 faute. Deux textes neufs entrés au déroulé : les deux avis en tête de la Clôture de 2026 (3.3) et le
« Justificatif à ranger » de la note approuvée (5.4).
Rejoués le 19/12/2026 sur le jeu rendu vraisemblable (DEMO-VRAI : cotisations au niveau estimé, CFE, assurance, cotisation
ordinale, téléphone et logiciel, quittances, capital repris au 101000 ; README.md), sur une réplique à 327 : `demonstration.mjs` à
1 440 px, 56 étapes, 0 faute ; `demonstrationClient.mjs` à 390 px, 21 étapes, 0 faute. Les deux chiffres de 3.1 et 3.2 que le banc
recopiait (le résultat CP, les lignes et écritures du FEC) se lisent désormais ici. Rejoués le même jour après la seconde
relecture (l'acompte de l'Urssaf de décembre saisi, que 1.5 associe à son prélèvement ; les libellés de la CFE et des virements
des patients ; les frais de tenue de compte fixes) : 56 étapes à 1 440 px et 21 à 390 px, 0 faute.
Rejoués le 19/12/2026 au soir sur `main` (les changements d'écran du jour : l'exercice d'emblée, JANV-Q1, le jour de Paris, JANV-Q4), aux 12
et 20/01/2027 : `demonstration.mjs` à 1 440 px, 56 étapes, 0 faute (5.3 attendait « Factures et documents 20xx » dans « Mes pièces »,
que le client ne se voit plus réclamer en janvier : le banc attend « Mes dépôts » ; il vérifie aussi que Banque s'ouvre d'emblée sur 2026
dès le 1er janvier) ; `demonstrationClient.mjs` à 390 px, 21 étapes, 0 faute (il vérifie « Ce qu'il reste à envoyer » en janvier). Le
déroulé n'est pas jouable avant le 29/12/2026 : le relevé de décembre porte des opérations datées jusqu'au 29/12, que l'import écarte
(« date à venir ») avant cette date, et le relevé ne boucle plus ; pour la même raison, le relevé de janvier (6.2) ne s'importe qu'à
partir du 05/01/2027.
