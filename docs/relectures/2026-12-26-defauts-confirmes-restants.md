# Relecture adverse du 26/12/2026 : les défauts confirmés qui restent à corriger

Cent relecteurs ont lu cent périmètres de l'application ; chaque constat a été relu par un vérificateur chargé de le
réfuter. Personne ne les a exécutés : chaque correction commence par le test qui reproduit le défaut. Les sept
premiers groupes sont corrigés (HISTORIQUE.md, « 26/12/2026 — CENT RELECTEURS ADVERSES ») ; ceux-ci attendent le
signal du cabinet. Les numéros de ligne valent pour le commit `a5780e95b`. Une ligne corrigée se retire d'ici.

## Relevé : couverture, 31 décembre, OFX

- **couverture-relue#1** (important) — `src/lib/releveAuTrenteEtUn.ts:66` — Le solde au 31 décembre retrouve les mouvements d'un relevé par son nom de fichier, alors que le dédoublonnage les range sous le nom du PREMIER fichier : deux relevés fidèles qui se recouvrent se disent « mouvement retiré ou ajouté », et le relevé à cheval ne donne plus de solde
  Correction proposée : Dans relevesAuTrenteEtUn, juger `intact` et la correction sur les mouvements du compte datés de la période du contrôle, sous sa convention (conventionsDesSoldes, la règle de couvertureRelue), au lieu de filtrer par `source_fichier`. Les lignes reçues sont déjà celles d'un seul compte (releveParCompte, part.lignes). Le solde corrigé devient le solde initial plus les mouvements du compte datés de la période et au plus…
- **import-releve-ofx#1** (important) — `src/lib/controleDeLOfxParLEnchainement.ts:131` — Un OFX téléchargé le jour de son solde, avec un DTEND au lendemain (fin exclusive, comme le veut la spécification), est tenu pour clos ce jour-là : le défaut du « 31 au soir » revient
  Correction proposée : Dans clotureDuControle, ne plus faire dépendre la clôture de l'égalité avec DTEND. Le jour du solde n'est tenu pour clos que si `ofx.serveur !== null && ofx.serveur > cloture.date` ; sinon le contrôle s'arrête à la veille, comme aujourd'hui pour DTASOF = DTEND. Concrètement, la l. 131 devient `if (ofx.serveur !== null && ofx.serveur > cloture.date) return { … jourNonClos: null }`. Il faut aussi revoir le commentaire…
- **couverture-relue#2** (mineur) — `src/lib/releveAuTrenteEtUn.ts:71` — Un relevé qui commence le 1er janvier sous la convention « la veille au soir » se lit comme le solde du 31 décembre, alors que son solde d'ouverture est celui du soir du 1er janvier
  Correction proposée : Dans relevesAuTrenteEtUn, sous la convention `veille_au_soir` d'un relevé ouvert le 1er janvier (gardée, sinon lue par conventionsDesSoldes sur les contrôles du compte), ne pas en tirer `solde_initial`. Soit l'écarter des candidats, soit retrancher de son solde initial les mouvements du compte datés du 1er janvier.
- **import-par-compte#1** (mineur) — `src/lib/importDansUnMoisCouvert.ts:40` — L'avis IMPORT-TARDIF écarte le relevé du même nom même quand l'import n'écrit aucun contrôle : l'ancien contrôle cesse de tenir sans un mot
  Correction proposée : Passer à `relevesControlesAtteints` le nom du fichier seulement quand l'import écrira un contrôle (`controle ? sourceFileName : null`), aux quatre appels de `avisDansUnReleveControle`.

## Relevé : remède, rapprochement, règles, jumeaux

- **remede-releve#1** (important) — `src/lib/remedeDuReleve.ts:377` — Une opération réelle, présente une seule fois en base, se retire d'un geste par la preuve « importé après » quand deux relevés contrôlés qui se recouvrent la datent différemment
  Correction proposée : Dans mouvementsEnTrop, quand `autreReleve` n'est pas nul et qu'il a été importé après, ne pas offrir le retrait si l'autre relevé ne tiendrait plus sans ce mouvement. Il faut pour cela recalculer, sur les lignes lues, l'écart de l'autre relevé (somme de ses mouvements en base moins celle de son fichier). Si cet écart est nul avant et deviendrait non nul après le retrait, le retrait se refuse en disant que le…
- **remede-releve#2** (important) — `src/lib/remedeDuReleveLecture.ts:52` — Les citations du remède et de la validation partent en une seule requête `in` sans tranche : au-delà d'une centaine de mouvements, la lecture échoue pour toujours, aucun retrait ne s'offre et la validation reste retenue
  Correction proposée : Dans lireLesCitations, découper `ids` en tranches de 100, comme `TRANCHE` de retraitDUnImportLecture.ts, et lancer les sept lectures pour chaque tranche. Réunir les ensembles et additionner `justificatifsEcartes`. Rendre nul dès qu'une tranche est incomplète ou lève. lireLesCitationsDuRetrait peut alors appeler la fonction directement, sans son propre découpage.
- **rapprochement-moteur#2** (mineur, en partie corrigé le 28/12/2026 : un HT égal au TTC suit le TTC aligné) — `src/lib/alignementBanque.ts:142` — La TVA non lue, un HT qui diffère du TTC reste celui du document ; à une TVA de moins de 2 % (2,1 %), il peut dépasser le TTC aligné
  Correction proposée : à trancher (ALIGN-HT-Q1) : tirer la TVA de l'écart entre le TTC et le HT du document, ou ne pas aligner la pièce.
- **jumeaux-import#1** (mineur) — `src/lib/jumeauxALImport.ts:190` — Le choix du cabinet sur un jumeau se retourne quand le compte du relevé change (ou que la nature du jumeau change) après qu'il a coché ou décoché une case
  Correction proposée : Vider `jumeauxChanges` au changement de `compteImport`, par exemple dans le onChange du sélecteur (ligne 4316) ou par un effet sur l'identifiant du compte importé.

## Sauvegarde, restauration, suppression d'un dossier

- **suppression-dossier#1** (important) — `src/lib/suppressionDossier.ts:260` — Une suppression de dossier que la base refuse ou coupe APRÈS que le stockage a été vidé se dit comme un simple échec à réessayer, sans dire que les fichiers sont déjà partis ; un réessai après une réponse perdue dit « rien n'a été supprimé »
  Correction proposée : Dans supprimerDossierDefinitivement, quand le DELETE rend `error` et que le premier passage a retiré au moins un fichier (somme des `retires` de `premiers` > 0, ou un `inventaireIncomplet`), lever une Error qui garde messageErreur(error) suivie de la phrase « Ses fichiers ont pu être retirés du stockage avant ce refus : vérifiez ses pièces avant tout autre geste. » (la suite de DOSSIER_NON_RETIRE, mise en constante…
- **restauration#1** (important) — `src/lib/sauvegardeDonnees.ts:467` — Une erreur de passerelle sur la création du dossier n'est pas reconnue comme une réponse perdue : ni relecture ni retrait proposés
  Correction proposée : Dans `ecrireParLots`, juger `estUneCoupureDuReseau(error)` sur l'erreur d'origine avant de l'envelopper. Porter ce verdict jusqu'au catch, par `cause` (puis `estUneCoupureDuReseau(erreur) || estUneCoupureDuReseau(erreur.cause)`) ou par une classe d'erreur marquée.
- **sauvegarde#1** (mineur) — `src/lib/sauvegardeDonnees.ts:116` — Le manifeste de chaque sauvegarde dit encore que les fichiers des pièces et des documents sont « couverts par l'export de pack », ce qui est faux
  Correction proposée : Récrire HORS_PERIMETRE[0] : les fichiers (pièces de tout statut, versions lisibles, documents divers, originaux repris) restent dans le stockage. Ils se mettent à l'abri par la copie des fichiers du tableau de bord ; un pack n'en porte que les pièces validées et datées. Compléter ORIGINAUX_HORS_PERIMETRE en nommant aussi la copie des fichiers. Une sauvegarde déjà téléchargée garde l'ancienne phrase : la correction…
- **restauration#2** (mineur) — `src/pages/RestaurationCard.tsx:69` — Deux fichiers choisis l'un après l'autre : la lecture la plus lente écrit en dernier, et la carte propose de restaurer le premier
  Correction proposée : Ajouter un `useRef` compteur incrémenté à chaque `choisirFichier`, et après l'attente faire `if (numero !== dernierChoix.current) return` avant `setSauvegarde` comme avant `setErreur`. Variante : griser le champ pendant la lecture.
- **restauration#3** (mineur) — `src/lib/sauvegardeDonnees.ts:651` — La confirmation du retrait d'un dossier partiel sous-compte ce que la tentative a écrit, y compris les lignes communes qui restent
  Correction proposée : Tenir les compteurs dans la boucle de `ecrireParLots`, en rendant le nombre de lignes écrites et, pour chaque lot réussi, celui des lignes communes qu'il contenait. Ou bien passer un rappel `apresLot(lot)` qui met à jour `resultat.lignesParTable[table]` et `partageesEcrites` lot par lot.
- **suppression-dossier#2** (mineur) — `src/lib/avantLaSuppression.ts:89` — La confirmation dit « les fichiers de ce dossier n'ont aucune copie hors de l'application » alors qu'une copie attestée (incomplète) existe, dès que la dernière copie commencée n'est pas encore attestée
  Correction proposée : Ajouter dans lireLesCopiesDuCabinet une troisième lecture, `derniereAttestee` (`.not('rangee_le', 'is', null)`, sans condition de complétude, triée par faite_le décroissant puis id, limit 1). Dans rappelDeLaCopieAvantLaSuppression, quand derniereComplete est nul, citer derniereAttestee (même phrase qu'à la l. 85) au lieu de `derniere`. Ne garder « aucune copie hors de l'application » que lorsque derniereAttestee est…

## Clôture, validation, Vue d'ensemble

- **cloture-tab#1** (important) — `src/pages/dossier/useClotureDuDossier.ts:836` — Quand la lecture des à-nouveaux échoue, chaque bien repris est dit « justificatif supprimé », avec le conseil de le retirer du registre
  Correction proposée : Dans le crochet, laisser amortissementsSansJustificatif vide tant que la lecture des à-nouveaux n'est pas complète : un drapeau `ouvertureIncomplete` tiré de lectureOuverture.complete. Variante : dans ClotureTab, ne monter la carte que si `ecrituresIncompletes === null`, et dire sinon que la vérification attend la lecture de la reprise.
- **immobilisations#1** (mineur) — `src/pages/dossier/ImmobilisationsTab.tsx:546` — Quand la lecture de l'ouverture échoue, un bien repris sans pièce passe pour un « justificatif supprimé », et « Retirer » reste offert avec une confirmation fausse
  Correction proposée : Retenir l'ouverture « non lue » quand `!lectureOuverture.complete`. Dans ce cas, ne poser ni « Justificatif supprimé » ni « Bien repris, sans pièce » sur un bien sans pièce. Dans retirer, taire la nature du bien (« sa nature n'a pas pu être lue ») comme le fait déjà la phrase des dotations.
- **cloture-tab#2** (mineur) — `src/pages/dossier/ClotureTab.tsx:1595` — Les pièces à valider lues en partie sont comptées à l'écran comme si elles étaient lues en entier (DAS2, doublons probables)
  Correction proposée : Rendre du crochet un drapeau de lecture complète des pièces à valider, ou le motif de lectureAValider. Puis passer `null` à piecesAValiderSousLaDas2 quand elle est partielle, et ne pas dire de doublon probable sur une pile partielle (ou le signaler).
- **cloture-tab#3** (mineur) — `src/pages/dossier/useClotureDuDossier.ts:195` — La relecture des saisies de la 2035-E ne prend pas de numéro : sous « Toutes », une relecture plus lente efface la saisie qu'une autre carte vient d'enregistrer
  Correction proposée : Faire passer relireLesSaisies2035E (et l'effet de montage) par un useDerniereLecture, comme relireLesSaisies : `const courante = commencer…(); const l = await lire…; if (!courante()) return; setSaisies2035ELues(l)`. Étendre attendPuisEcrit à la forme `setX(await f())`.
- **validation-carte#1** (mineur) — `src/pages/dossier/useClotureDuDossier.ts:334` — Le message d'un refus ou d'une coupure reste affiché au-dessus de l'exercice validé ensuite
  Correction proposée : Dans useClotureDuDossier.ts, remettre clotureMessage à null au début de apresValidation (apresRefus le repose ensuite) et à chaque changement d'anneeFilter.
- **concordance#1** (mineur) — `src/lib/concordance2035.ts:1085` — « Où agir » envoie à l'onglet Écritures une pièce payée en partie et sans date, alors que régénérer ne corrige rien
  Correction proposée : Dans ouAgir, avant le switch : `if (e.motif === 'piece_sans_date') return 'Justificatifs — fiche de la pièce'`. On peut réserver ce renvoi au cas où la pièce porte un paiement, et garder « Écritures » pour une pièce sans aucun paiement.
- **checklist-1#1** (mineur) — `src/lib/pointsDeLaChecklist.ts:1012` — « montant-suspect » (erreur) ne se tait pas quand les ventes facturées sont lues en partie, alors que ses voisins se taisent pour cette raison précise
  Correction proposée : Ajouter `|| ventesFacturees?.etat === 'incomplete'` à la condition de `montantSuspect` (l. 1012). Ajouter de même `|| ventesFacturees?.etat === 'incomplete'` à la garde de `enAttenteDePaiement` (l. 708).
- **checklist-1#2** (mineur) — `src/lib/pointsDeLaChecklist.ts:889` — « pieces-sans-empreinte » : une pièce validée sans date est tue dès qu'un exercice est validé, alors que son détail est fait pour la nommer
  Correction proposée : Écrire `!(p.date_piece && estFigee(p.date_piece, frontiere))`.

## Dépôt et espace client

- **import-lot-cabinet#1** (important) — `src/pages/dossier/AjouterDocumentsModal.tsx:352` — Le bouton « ✕ Retirer » reste offert pendant l'import : le fichier retiré part quand même, et les statuts glissent d'une ligne
  Correction proposée : Ne rendre le ✕ que hors import : `{f.statut === 'attente' && !running && (…)}` à la ligne 352, comme la zone de dépôt.
- **import-lot-cabinet#2** (mineur) — `src/pages/dossier/AjouterDocumentsModal.tsx:384` — « Importer N fichiers » compte tout le lot, y compris les fichiers déjà importés, et non ceux qui partent
  Correction proposée : Ligne 384 : `Importer {accorder(fichiers.filter((f) => f.statut === 'attente').length, 'fichier')}`.
- **depot-praticien#1** (mineur) — `src/lib/depot.ts:141` — Un fichier jumeau est annoncé « déjà déposé » alors que son original en vol échoue ensuite : rien n'est au dossier
  Correction proposée : Rendre `{ statut: 'doublon', enVol: true }` pour un jumeau en vol, et le dire « même fichier que … dans ce lot : envoyé une seule fois », sans affirmer qu'il est déposé.
- **depot-praticien#2** (mineur (incertain : à mesurer avant de corriger)) — `src/lib/conversionHeic.ts:203` — Trois conversions HEIC par libheif en parallèle sur un appareil tactile : la borne mémoire d'une photo est triplée
  Correction proposée : Si la mesure le confirme, sérialiser la voie libheif : une file d'une place propre à `decoderParLibheif`, ou un réservoir d'une conversion.
- **ma-simulation#2** (mineur) — `src/lib/tresorerieClient.ts:448` — « Ma trésorerie à 90 jours » avec deux comptes dont les relevés ne s'arrêtent pas au même jour : l'écran affirme « ni dans ton solde » pour un encaissement, une cotisation prélevée ou un achat payé qui y est pourtant
  Correction proposée : Plus petite correction : quand depart.datesDifferentes est vrai, faire dire aux trois phrases « peut-être déjà dans ton solde (un de tes comptes a un relevé plus récent) » au lieu de « ni dans ton solde ». Correction complète : lire compte_bancaire_id dans COLONNES_DU_RELEVE et juger chaque mouvement contre la date du solde de SON compte.
- **coque#1** (mineur) — `src/components/BarreDossiers.tsx:200` — La barre latérale dit « Aucun dossier ne correspond » alors que le dossier ouvert correspond à la recherche
  Correction proposée : À la l. 200, ajouter la condition `!(ouvert && correspondALaRecherche([ouvert.nom], recherche))` ; autre option : écrire « Aucun autre dossier ne correspond à « … » » quand un dossier est ouvert.
- **coque#2** (mineur) — `src/lib/historiqueNavigation.ts:155` — Après un changement de société, le nom du bouton « Retour » désigne un écran que la nouvelle société n'ouvre pas
  Correction proposée : Dans Layout, ne nommer un écran du client que si son chemin est parmi les routes ouvertes pour la société affichée, sinon « Retour » ; ou repartir de HISTORIQUE_VIDE quand `dossierActifId` change côté client.
- **mes-pieces-liste#1** (mineur) — `src/lib/piecesJointesEcarteesClient.ts:188` — La carte des pièces jointes écartées renvoie à « Ma banque » sans condition, sur le même écran où la consigne du bordereau ne la nomme qu'au client qui la voit
  Correction proposée : Donner à `ceQueTuPeuxFaire` un paramètre `renvoi: boolean`, sans valeur par défaut. PiecesJointesEcarteesClient le reçoit de ClientUpload (`renvoiDuBordereau`). Sans renvoi, la phrase dit « remets-le à ton cabinet de la main à la main, ou demande-lui d'ouvrir « Ma banque » », comme LIGNE_DU_BORDEREAU_SANS_MA_BANQUE.
- **ma-banque#1** (mineur) — `src/pages/ClientBanque.tsx:320` — « Relire ma banque » sans verrou ni garde de course : une lecture plus lente écrase la plus récente, et le scanner COURSES-Q1 ne voit pas cette forme
  Correction proposée : Passer `relire` par `useDerniereLecture` (`if (!courante()) return` avant `setLecture`). Faire compter par le scanner un setter dont un argument contient l'attente.
- **ma-caisse#1** (mineur) — `src/pages/PaiementParMaCaisse.tsx:187` — Une correction déjà ouverte reste offerte et part sur une pièce devenue « réglée par le relevé » (ou devenue l'original d'une facture reprise)
  Correction proposée : Ne monter le formulaire de correction (ligne 187) et ne laisser partir `corriger()` que si `especesRefusees === null`, ou fermer la correction (`setCorrection(null)`) dès que `especesRefusees` devient non nul.
- **preparees-72-74#1** (mineur) — `supabase/preparees/20261225100000_caisse_hors_des_pieces_reglees_par_le_releve.sql:222` — Le refus 8 bis de la préparée 74 sur l'avoir d'achat n'est pas dit avant le clic dans « Mes pièces »
  Correction proposée : La plus petite : nommer l'avoir d'achat dans la limite écrite de src/lib/especesSurUnePieceRegleeParLeReleve.ts et dans la fiche CAISSE74-migration, à côté des pièces de vente. Ajouter une étape « avoir d'achat rapproché » à supabase/essais/caisseHorsDesPiecesRegleesParLeReleve.sql. Faire juger les avoirs par la lecture de l'écran demanderait de récrire `achats_regles_par_le_releve` : une migration, à présenter au…

## Caisse, Estimation, assurance maladie

- **caisse-tab#1** (mineur) — `src/pages/dossier/CaisseTab.tsx:123` — L'onglet Caisse marque « vues » toutes les saisies du client, même celles d'un exercice qu'il n'affiche pas
  Correction proposée : Ne retenir que les opérations du client que l'onglet montre : celles datées de l'exercice affiché (toutes sous « Toutes ») et les retirées, que la section repliée montre. Les unir aux identifiants déjà retenus (`lireLesOperationsVues`) au lieu d'écraser la clé.
- **caisse-tab#2** (mineur) — `src/pages/dossier/CaisseTab.tsx:308` — Après un geste dont la relecture revient partielle, l'écran ne dit plus ce qui est peut-être fait
  Correction proposée : Rendre le `message` au-dessus du BandeauLecturePartielle dans le retour anticipé de CaisseTab, et au-dessus du texte d'erreur dans l'état `incomplete` de ReglementParLaCaisse.
- **estimation-tab#1** (mineur) — `src/lib/projectionAttendLeReleve.ts:109` — Le remède de la projection suspendue renvoie à une carte qui n'apparaît pas quand le relevé du mois a été importé sans contrôle
  Correction proposée : Compléter `phraseDeLAttenteAuCabinet` par une troisième cause : un relevé importé sans son solde, ou sans contrôle, ne couvre aucun jour ; il faut le réimporter avec son solde, ou importer un relevé PDF ou OFX contrôlé. Revoir de même `phraseDeLAttenteAuClient`.
- **estimation-tab#2** (mineur) — `src/pages/dossier/EstimationTab.tsx:429` — Le repère calculé d'une année grave un chiffre d'affaires trop bas quand un mois de cette année n'est pas couvert par le relevé
  Correction proposée : En trésorerie, sous le bouton et avant le clic, nommer les mois de l'année à calculer que `moisRecusDuDossier.recu` ne reçoit pas, à partir du premier relevé contrôlé. C'est un avertissement, pas un refus.
- **estimation-tab#3** (mineur) — `src/pages/dossier/VoletSocialCard.tsx:373` — Le volet social dit « Un montant ne peut pas être négatif » pour toute saisie refusée, même quand le refus a une autre cause
  Correction proposée : Remplacer le texte de la ligne 373 par une phrase neutre, par exemple « Un montant saisi n'est pas lisible : voyez le champ signalé. ». Ou bien rendre, depuis `montant()`, la raison du premier champ refusé.
- **noemie-associations#1** (mineur) — `src/lib/controlesAssuranceMaladie.ts:250` — Le paiement dont le crédit est écarté, en virement personnel ou retenu par les ventes est dit « qu'aucun crédit du relevé ne verse — un virement manquant, ou un relevé incomplet »
  Correction proposée : Dans controlesDeLAssuranceMaladie, écarter de `paiementsSansCredit` le paiement qu'un mouvement 'hors' du rapprochement verse peut-être : raison ecarte, personnel ou ventes, dans la fenêtre `journee..journee+JOURS_APRES_LA_JOURNEE`, de même montant ou au libellé de l'assurance maladie. Le test se fait sur `r.parMouvement`, par la même règle que `verseDansUnExerciceValide`. Mieux, le dire dans un détail à part : « un…
- **noemie-ecran#1** (mineur) — `src/components/PaiementsAssuranceMaladie.tsx:106` — Sur un dossier que les seuls imports rendent éligible, une relecture qui échoue après un geste coupé retire la section, et avec elle le message « peut-être fait »
  Correction proposée : Dans `SectionSelonLaRegle` (ou dans `Section` par le crochet), retenir par un useRef, pour le dossier courant, qu'une lecture a prouvé un import ('au-moins-un'). Garder alors l'offre tant qu'une lecture lue EN ENTIER ne rend pas 'aucun'. Une relecture en échec ou partielle ne démonte plus une section déjà montée.
- **noemie-lecture#1** (mineur) — `src/lib/paiementsAssuranceMaladie.ts:463` — Une colonne de statut partagée entre les deux parts compte un rejet, ou une part en attente, pour une part qui n'a aucun montant
  Correction proposée : Lire `cellule(cellules, c.montant)` avant de compter une part en attente ou rejetée. Si la cellule est vide, faire `sansMontant++` et `continue`, comme dans la branche « payée ». Un rejet à 0 € écrit reste compté.

## Exports, honoraires, accès, informations

- **export-logiciel#1** (mineur) — `src/pages/dossier/ExportVersUnLogiciel.tsx:364` — « Avec les justificatifs » coché avant que l'export soit possible : le poids n'est jamais mesuré, et l'écran dit « poids en cours de mesure » pour toujours
  Correction proposée : Ne rendre la case que sous `aExporter.ok && justificatifs !== null`, ou la décocher (`mesureDemandee.current++`, `setPoids('a_mesurer')`, `setAvecJustificatifs(false)`) quand `justificatifs` change. Écrire pour 'a_mesurer' une phrase autre que « en cours de mesure ». Faire de même dans le composant du texte délimité.
- **export-logiciel#2** (mineur) — `src/lib/profilsDExport.ts:282` — Le refus « comptes confondus » tutoie le cabinet (« renumérote l'un d'eux ») au milieu d'une phrase qui le vouvoie
  Correction proposée : Remplacer « renumérote l’un d’eux » par « renumérotez l’un d’eux ».
- **export-logiciel#3** (mineur) — `src/pages/dossier/ExportVersUnLogiciel.tsx:495` — Export d'une période d'un exercice validé : les caractères remplacés se nomment et se comptent sur tout l'exercice, pas sur les lignes du fichier de la période
  Correction proposée : Passer à `remplacerHorsDe` un prédicat qui reçoit aussi la ligne, ou filtrer les remplacements sur `aExporter.numeros` quand `deLaPeriode` : n'y garder que les écritures de la tranche, et recompter `fois` sur ces seules lignes.
- **honoraires#1** (mineur) — `src/lib/depotDesHonorairesVue.ts:69` — Un dossier client supprimé est dit « pas ouvert à ce compte », même au chef du cabinet
  Correction proposée : Pour un dossier absent de la liste, passer `dossierClientOuvert: null` quand le compte est chef du cabinet, puisqu'il lit tous les dossiers du cabinet et que l'absence vaut disparition, et rendre 'dossierClientDisparu'. Sinon, garder 'dossierClientFerme'. Dire aussi « le dossier du client n'existe plus » dans `motsDeLEtat` quand le dossier est absent.
- **packs-copie#1** (mineur) — `src/lib/copieDesFichiersLecture.ts:235` — La copie arrêtée par la borne des 65 535 fichiers se dit arrêtée par la taille
  Correction proposée : Dans copieDesFichiersLecture.ts, tester d'abord `zip.nombreDeFichiers + 1 > FICHIERS_AU_PLUS` et lever un PlafondAtteint qui dit « la copie passerait 65 535 fichiers, le plus grand nombre qu'un ZIP sans ZIP64 porte ». Ne dire la taille que dans l'autre cas. Ou bien faire rendre à `depasserait` la borne passée.
- **packs-copie#2** (mineur) — `src/components/CopieDesFichiers.tsx:130` — Sur le disque, les bornes du ZIP (4 Gio, 65 535 fichiers) ne se jugent pas avant le clic, alors que la mesure les connaît
  Correction proposée : Calculer `trop` contre la sortie qui servira : PLAFOND_DU_ZIP sur le disque, PLAFOND_EN_MEMOIRE sinon. Le calculer aussi, dans les deux cas, contre `mesuree.preparation.fichiers + 1 > FICHIERS_AU_PLUS` (le manifeste compte). Dire dans la phrase de la mesure la borne passée.
- **acces-tab#1** (mineur) — `src/lib/droitsAcces.ts:270` — « Donner un accès client » promet à tout accès qu'il « tient à jour ses informations », alors que la base réserve ces informations à la case « Dossier »
  Correction proposée : Rattacher « tient à jour ses informations » à la case « Dossier » dans les deux fonctions, par exemple « …répond à vos précisions ; avec la case « Dossier », il lit tout le dossier et tient à jour ses informations… ». La phrase d'un module tout ouvert ne reste alors plus « celle d'hier au caractère près » : ajuster son test.
- **acces-tab#2** (mineur) — `src/lib/droitsAcces.ts:1175` — La fenêtre « Cocher « Caisse » » tutoie le cabinet quand la nature des recettes ne se lit pas
  Correction proposée : Écrire « vérifiez-la sous la liste des accès, une fois la page rechargée. » Recompter ensuite l'exception de droitsAcces.ts dans registreDuCabinet.test.ts, si « vérifie » y était compté.
- **informations-dossier#1** (mineur) — `src/pages/dossier/PremiereAnneeTenueCard.tsx:133` — La carte « Première année tenue » se contredit en édition : « l'exercice en cours se réclame toujours » à côté de « Rien ne sera réclamé … de 2026 »
  Correction proposée : Réécrire le paragraphe d'édition (ligne 133), par exemple : « Un exercice antérieur n'est plus réclamé à la Vue d'ensemble ni au tableau de bord, l'exercice en cours compris s'il la précède. » Corriger de même le commentaire de la ligne 18.
- **informations-dossier#2** (mineur) — `src/pages/dossier/InformationsTab.tsx:323` — Après un refus « rien n'a été enregistré » de l'identité, un second « Enregistrer » écrase sans un mot ce qui a changé ailleurs
  Correction proposée : Après le refus sans ligne, dire que le dossier a pu changer depuis sa lecture (comme PremiereAnneeTenueCard). Puis, une fois la relecture revenue, réaligner sur la ligne relue les champs que le cabinet n'a pas retouchés, ou retenir l'enregistrement tant que la saisie n'a pas été confrontée à la ligne relue.

## Edge Functions et classification

- **extract-piece-1#1** (mineur) — `supabase/functions/extract-piece/index.ts:2012` — Les appels à Textract, à S3 et aux deux compteurs n'ont pas de délai par appel : un appel qui ne répond pas mène la requête jusqu'au mur de 150 s, sans réponse
  Correction proposée : Passer à chaque `send` un `abortSignal` armé sur `finLecture - Date.now()`, ou construire les clients avec un requestTimeout. Traduire l'abandon par l'ErreurDeLaLecture « Lecture automatique trop longue » qui existe déjà. Borner de même les rpc des compteurs.
## Laissés hors des corrections

Onze constats changent ce que l'application décide : ils sont sur la page des arbitrages du cabinet, sous « Relecture
adverse du 26/12/2026 » (CARMF-DISPENSE-Q1, IMPORT-FUTUR-Q2, SIM-MOIS-Q1, IJ-GAINS-Q1, RAPP4-Q1, RECEP-PASSAGER-Q1,
PIECE-TEXTE-Q1, MAIL-ISSUE-Q2, TTCSEUL-Q1, REGLEIGNORE-Q2, ASSIST-TARIF-Q1).
