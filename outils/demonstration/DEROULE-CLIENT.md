# L'espace du praticien au téléphone — déroulé (dix gestes)

**La veille** (la suite de la section 0 de DEROULE.md) : ouvrir l'accès client de démonstration, dans l'onglet « Accès client » du
dossier « Démonstration » (une adresse fictive que le cabinet contrôle), avec les cases « Dossier » (d'abord : un accès neuf naît
sans elle, « Banque » et « Achats » la supposent, et sans elle « Mes pièces » ne montre que ce que le praticien a lui-même déposé),
« Banque », « Ventes », « Documents », « Achats », « Notes de frais » et « Caisse » (le dossier est exonéré : la case s'y coche) ; puis,
dans « Recettes en espèces saisies par le client », sous la liste des accès, choisir la nature **« Ventes / prestations »** (706000,
celle des recettes en espèces que le cabinet a saisies ; « Honoraires » est une charge, 622600, que la base refuse) — sans elle,
« Ma caisse » dit au praticien « Ton cabinet n'a pas fixé la nature de tes recettes en espèces » et n'offre pas sa saisie
(DEMOCLI-Q1 (A), réponse du cabinet du 07/12/2026 ; le script ne crée toujours ni compte ni accès). Se connecter une fois sur le
téléphone, avant la séance, et ouvrir « Mes achats » : à la première visite, chaque facture d'achat se dit « Nouvelle », celles de
2025 comprises ; la visite les marque vues.

Sur le téléphone, connecté avec cet accès. Joué par `outils/captures/demonstrationClient.mjs` à 390 px (et à 1 280 px, sur
l'ordinateur), au 14/01/2027, **après** les imports du cabinet que la séance fait avant le téléphone (DEROULE.md 1.4 et 2.3, l'étape 14
du tableau) — `--sans-le-cabinet` le joue sur le seul script. Les chiffres ci-dessous sont ceux d'après ces imports ; entre
parenthèses, ce qu'on lit si le téléphone passe avant.
Phrase de fond : « Le client voit sa banque, ses ventes et ce que vous lui demandez ; il ne voit ni vos catégories ni vos comptes. »

1. **Accueil** : le solde du dernier relevé contrôlé, 30 558,82 € au 31/12/2026 (29 488,06 € au 30/11/2026), et sa courbe ;
   « Ce qu'il reste à envoyer » ne réclame plus rien (« Relevés bancaires 2027 : aucun mois encore terminé cette année »), décembre étant
   couvert (avant : « Relevés bancaires 2026 : mois manquants : décembre »). Les factures et documents, les appels de cotisation de 2027 n'y
   sont pas réclamés avant la fin de janvier (JANV-Q4) : « Mes pièces » le dit de même, et l'accueil montre « Relevés 2027 — rien à envoyer encore ».
2. **Mes pièces** : « Prendre une photo » d'un ticket — il arrive « à valider » chez vous ; l'adresse e-mail du dossier, à copier.
3. **Ma banque › Mon année** : en janvier, l'écran garde 2027 et dit « Rien encore en 2027 » : toucher « Voir 2026 » (CLI6-Q1 (B)) —
   « Toute l'année 2026 est couverte par des relevés contrôlés » : entrées 64 262,41 €, sorties 56 721,12 €, différence 7 541,29 €
   (avant : onze mois, décembre « non couvert »). Le cumul ne se compare pas à 2025, et l'écran le dit : juin 2025 est venu par un
   OFX importé sans contrôle, avant que l'enchaînement ne contrôle un OFX (20/12/2026, sans effet sur un import d'avant) ; c'est
   la règle, pas un défaut.
4. **Comparer les années** : décocher 2027, cocher 2025 — deux courbes, 2026 sur douze mois, 2025 coupée en juin (« courbe coupée :
   mois non couvert »).
5. **Paiements de l'assurance maladie** (bas de « Ma banque ») : trois imports, dont celui de décembre fait en séance (3 paiements,
   4 331,90 €, aucun rejet), des agrégats, aucun patient ; puis « Facturé à l'assurance maladie » : les deux lots de décembre
   (4 263,84 € pour la CPAM, 68,06 € pour la mutuelle). Avant 2.3 : deux imports, et aucun bordereau.
6. **Mes ventes › Factures** : M2026-0040 « En retard — 84 j » ; « Aperçu » de M2026-0048, la facture à l'entreprise : sous l'identité de l'émetteur,
   « Facture établie par <cabinet> au nom et pour le compte de <nom légal> » (le mandat du cabinet, imprimé sur la facture).
7. **Devis**, puis **Règlements** : le devis D2026-0001 facturé en M2026-0048 ; les encaissements, rien ne s'y écrit. Les filtres sont repliés sous
   « Filtrer les règlements — aucun filtre posé », les totaux sous « Totaux — 9 078,52 € encaissés » : les déplier d'un toucher.
8. **Ma caisse** : 2026, novembre — la recette en espèces du 26, la caisse à 974,63 €, « saisie par ton cabinet » ; sous elle, « Saisir
   dans ta caisse », la saisie du praticien (ne rien enregistrer).
9. **Mon échéancier** : « Cotisations sociales : échéance prévisionnelle » du 5 février 2027 (≈ 255,00 €, montant lu avec « Banque » ; « pas encore un appel »), la 2035 du 19 mai, la CFE.
10. **Mon analyse** : sous « Tes indicateurs », « Du 1er au 14 janvier 2027 : 0,00 € (du 1er au 14 janvier 2026 : 297,50 €, −100 %) » —
   le jeu de données n'a aucune facture de 2027 : le dire, ne pas s'y arrêter ; puis « Voir 2026 » sous « Tes ventes en détail »
   (5 548,32 € facturés en 2026) ; **Ma trésorerie à 90 jours** (le solde du 31/12/2026, les deux factures à l'entreprise, l'échéance
   prévisionnelle ; « Ce qui n'est pas compté » nomme la facture en retard et les factures d'achat sans échéance, dont le ticket
   en double et la pièce encore à valider) ; puis le bouton « Plus d'options » de la barre du haut : documents, demandes, notes de
   frais (section 5 de DEROULE.md, en direct). Ne pas ouvrir « Ma simulation » en janvier : elle attend la fin du mois, et ses
   « Repères annuels » disent qu'aucune année passée n'est enregistrée (le banc, lui, l'ouvre pour mesurer l'écran). « Mes
   comptes » ne s'ouvre qu'avec la case « Comptes », et reste vide tant qu'aucune situation n'est publiée.
