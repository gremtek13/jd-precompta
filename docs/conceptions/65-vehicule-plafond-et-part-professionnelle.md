# 65 — Le véhicule de tourisme d'un BNC aux frais réels : le plafond de l'amortissement, le loyer, la part professionnelle

Référentiel de comparaison, rangs 03 et 04 (BNC-070 à BNC-073, BNC-102). Lot du 04/12/2026 : la conception et le module pur
(`src/lib/plafondDuVehicule.ts`, son test) ; puis, le même jour, la préparée 28 `vehicules_au_reel` (§ 7), pas appliquée.

## 0. Ce qui manque aujourd'hui

- **Rang 04** : la dotation d'une voiture particulière entre ENTIÈRE en CH ; rien ne réintègre la fraction afférente au prix
  au-delà du plafond de l'article 39, 4 du CGI.
- **Rang 03** : seul le barème kilométrique fonctionne (`lib/forfaitKilometrique.ts`, cadre 7). Aux frais réels, aucune part
  professionnelle annuelle ne se pose ni sur les frais (carburant, entretien, assurance), ni sur la dotation, ni sur un loyer
  (LLD, crédit-bail), dont la part non déductible n'est pas réintégrée.

## 1. Les sources lues (le 04/12/2026)

- **CGI, art. 39, 4** (Légifrance, version en vigueur depuis le 21/02/2026, loi n° 2026-103 du 19/02/2026) : 1° la base de
  18 300 €, portée à 30 000 € ou 20 300 €, ramenée à 9 900 €, a) pour les véhicules immatriculés selon la méthode WLTP
  (art. L. 421-6 du CIBS), b) pour les autres ; 2° les loyers, hors des locations de trois mois au plus non renouvelables.
  Lu par l'outil de lecture de pages, qui rend un résumé : les seuils ont été confrontés au texte de la notice ci-dessous.
- **Notice 2035-NOT-SD 2026** (impots.gouv.fr, `2035-sd_5385.pdf`), renvoi (17) de CC, lu mot à mot : le tableau des
  plafonds par année d'acquisition, « les véhicules relevant du nouveau dispositif d'immatriculation, qui s'entendent de
  ceux dont la première immatriculation intervient à compter du 1er mars 2020 », et, dans la même case, l'avantage en nature
  de l'usage personnel (amortissement, assurance, entretien, carburant).
- **BOI-BIC-AMT-20-40-50** (18/12/2019), § 10 à § 310 : exclusions (§ 20, § 50 : hors des voitures particulières, taxis,
  ambulances, auto-écoles, loueurs), batteries et équipements GPL facturés à part (§ 35), première mise en circulation après
  le 1er juin 2004 (§ 110), fraction non déductible = annuité × (prix TTC − plafond) / prix TTC (§ 120), exemples § 150,
  § 160, § 300, § 310 ; § 180 : une limite qui suit s'applique à la fraction résiduelle.
- **BOI-BNC-BASE-40-60-40-20** (21/08/2019), § 40, § 70, § 210 : les loyers d'un BNC, la ventilation d'un usage mixte, la
  réintégration sur la ligne « Divers » au prorata du temps de disposition, « un mois en cours étant compté pour un mois entier ».
- **BOI-BNC-BASE-30-20** (02/11/2016), § 80 à § 110 : la plus-value d'un véhicule plafonné, l'amortissement linéaire sur le prix
  entier, l'exemple § 90 au centime, la part professionnelle appliquée ensuite (§ 100).
- Le BOFiP n'est pas à jour du WLTP (2019) : les seuils WLTP viennent du CGI et de la notice 2026, concordants.

## 2. Les plafonds retenus (une table par période, dans le module)

| Période | 30 000 € | 20 300 € | 18 300 € | 9 900 € |
|---|---|---|---|---|
| WLTP (1re immatriculation depuis le 01/03/2020), acquis avant 2021 | < 20 g | 20 à < 50 g | 50 à 165 g | > 165 g |
| WLTP, acquis depuis le 01/01/2021 | < 20 g | 20 à < 50 g | 50 à 160 g | > 160 g |
| Ancienne norme, acquis en 2017 / 2018 / 2019 / 2020 / depuis 2021 | < 20 g | 20 à < 60 g | 60 g au seuil | > 155 / 150 / 140 / 135 / 130 g |

Hors des tableaux, refusés avec leurs mots, jamais un défaut : un véhicule acquis avant 2017 (la notice seule en donne un
tableau, sans les conditions de date de l'ancien texte), mis en circulation avant le 2 juin 2004, au CO2 ou à la norme non
dits, ou dont la norme contredit la date de première immatriculation.

## 3. Le calcul

- **La dotation** reste celle du registre, entière en CH (le tableau I de la 2035 porte la base non plafonnée). Sa part admise
  se calcule sur le CUMUL : `cumul × plafond / prix`, au centime, le demi-centime vers le non déductible ; la fraction hors du
  plafond de l'année est l'écart des cumuls non admis. Sur la vie du bien, elle fait exactement le prix moins le plafond.
- **L'ordre** : le plafond d'abord, puis la part professionnelle sur la fraction admise (H2). Le total non déductible ne dépend
  pas de l'ordre — dotation × (1 − part × plafond / prix) — ; seul son partage entre « hors du plafond » et « usage
  personnel » en dépend.
- **La part professionnelle** : une fraction EXACTE de l'année (kilomètres professionnels sur kilomètres totaux, ou un
  pourcentage entier), jamais un décimal ; la part déductible arrondie vers le bas, le personnel prend le demi-centime.
- **L'année de sortie** amortit jusqu'à la veille (H1 de la conception 63).
- **Le loyer** : la part annuelle non déductible est celle que le bailleur communique (BOI-BIC-AMT-20-40-50, § 280) ; à défaut,
  l'annuité du bailleur × (prix TTC − plafond) / prix TTC, plus la TVA du loyer, un seul arrondi ; puis les mois de disposition
  de l'année sur douze, un mois commencé comptant pour un mois. Sur le reste des loyers, la part professionnelle.
- **Les frais réels** (carburant, entretien, assurance, réparations) : la part professionnelle de l'année, le reste réintégré.

## 4. Les exemples du BOFiP retrouvés (le test)

- § 150 : 1 340 € par an, cinq ans. § 160, véhicule 1 (26 000 €, 18 300 €) : 1 604,17 / 1 925 / 1 925 / 1 925 / 320,83, soit
  à l'euro 1 604 / 1 925 / 1 925 / 1 925 / 321 ; véhicule 2 (35 000 €, 9 900 €) : à l'euro 5 229 / 6 275 / 6 275 / 6 275 /
  1 046 ; les déductions admises 3 812,50 / 4 575 … et 2 062,50 / 2 475 … (le BOFiP les arrondit à l'euro).
- BOI-BNC-BASE-30-20, § 90, au centime : 110,00 / 1 980,00 / 1 980,00 / 825,00, total 4 895,00, cumul 14 833,33.
- § 300 : 2 340 € par an, 1 365 € pour une location prise le 1er juin. § 310 : **6 525,00 €** contre 6 524 au BOFiP, qui
  arrondit à l'euro en chemin (5 437 puis × 1,2) ; le module n'arrondit qu'une fois (H5).

## 5. La 2035

- **CC** (ligne 36 « Divers à réintégrer », renvoi 17) reçoit : la fraction de la dotation hors du plafond ; la part
  personnelle de la dotation admise ; la part non déductible du loyer et la part personnelle des loyers ; la part personnelle
  des frais réels qui ne serait pas déjà écartée pièce par pièce (§ 6). CH garde la dotation entière.
- La plus-value (conception 63, § 4) : l'amortissement linéaire sur le prix entier ; la sortie retient la base admise que
  `baseAdmise` rend (le plafond quand le prix le passe, sinon rien) dans sa colonne `base_deductible`.

## 6. Où tenir la part professionnelle

- **Les frais d'une pièce** : la colonne de la « part non déductible » d'une pièce (préparée 27, conception 64, raison
  « usage mixte » si elle la garde) les tient déjà ; aucune seconde colonne. L'écran proposera la fraction de l'année du
  véhicule à chaque pièce de frais, sans l'écrire seul.
- **La dotation et le loyer** n'ont pas de pièce qui les porte chaque année : une table par véhicule et par année (§ 7).
- Un véhicule au barème la même année n'a ni frais réels, ni dotation déduite (`amortissementsSousLeBareme`) : la table
  refusera une année au barème, et le barème une année au réel.

## 7. Le stockage : la préparée 28 (`vehicules_au_reel`, préparée le 04/12/2026, pas appliquée)

Une table neuve `vehicules_au_reel`, une ligne par véhicule et par année : `dossier_id`, `annee`, `immobilisation_id`
(nullable, le bien du registre, du même dossier) ou un véhicule loué, `libelle`, `genre`, `norme_co2`, `co2`,
`premiere_mise_en_circulation`, `part_pro_numerateur` et `part_pro_denominateur` (0 < n ≤ d ≤ 1 000 000), le loyer non
déductible annuel communiqué et les dates de location ; la policy `admin_du_dossier`, aucune branche client ; une garde
`security definer` sous le verrou partagé de la validation (`frontiere_validation`, les mots d'`exercice_fige`) ; la porte
`_acces_avant_les_gardes` en clair ; la restrictive `deux_facteurs` sous condition ; au plan de sauvegarde derrière son drapeau.

Préparée le 04/12/2026 (`supabase/preparees/20261204232800_vehicules_au_reel.sql`, son retour, l'essai
`supabase/essais/vehiculesAuReel.sql`, `src/lib/vehiculesAuReelEnBase.ts` : `VEHICULES_AU_REEL_PREVUS` baissé, les sept refus de
la garde mot pour mot). Ce qu'elle tranche :

- **Le libellé** : un bien du registre se désigne par son immobilisation (libellé, date d'acquisition, prix jamais recopiés) ; un
  véhicule loué n'a pas de bien, et porte un libellé court, obligatoire, 80 caractères au plus, sur une ligne, rogné (la règle
  d'`ecritures_libres` et de `stocks_de_cloture`) ; jamais au FEC ni au client. Une location par libellé et par année.
- **Le loyer** : la part ANNUELLE non déductible communiquée (VEHPLAF-Q5 (A)), nulle tant qu'elle n'est pas dite (la 2035 dira
  « à saisir »), interdite hors du plafond ; les dates de location touchent l'année.
- **Les contraintes de ligne** refusent ce que le module refuse comme MAL DIT (la fraction et ses bornes, le CO2 de 0 à 999 avec
  sa norme, la norme contre la première immatriculation au 1er mars 2020, une location qui finit avant de commencer) ; ce qu'il
  refuse comme HORS DES TABLEAUX (avant 2017, avant le 2 juin 2004 : VEHPLAF-Q4, ouverte) et ce qui n'est pas dit restent
  possibles : la ligne garde la part professionnelle, le calcul refuse sous ses mots.
- **La garde** : l'année validée ou figée (`frontiere_validation`, `exercice_fige`, le verrou partagé) ; le bien du dossier, acquis
  au plus tard dans l'année ; ni dossier ni bien qui change ; l'année au barème refusée — une ligne du cadre 7 (`vehicules`) de
  l'année qui porte des kilomètres, pour tout véhicule (la règle de `amortissementsSousLeBareme`) ; `modifiee_le` tenue.

Écartés : des colonnes sur `immobilisations` (la garde d'un bien validé refuserait de dire le CO2 d'un véhicule d'une année
validée, et l'empreinte en forme 2 scelle la ligne) ; la table `vehicules` du barème (ses kilomètres ont le sens du barème).

## 8. Ce qui reste

1. ~~La préparée 28~~ : préparée et prouvée le 04/12/2026 sur une copie de réplique à 294 (le banc « seules 28 » juste, le
   leurre, vingt-deux mutations) ; reste son application, sur l'accord du cabinet (VEHPLAF-migration). Le plan de sauvegarde est
   prêt derrière le drapeau (`auPlanDesVehiculesAuReel`, après `sorties_d_immobilisations`, avant `lignes_bancaires`), et
   `restauration.sql` porte son bloc conditionnel, rejoué le 04/12/2026 sur une copie à 294 + 28 (IDENTIQUE, deux lignes restaurées). Le refus inverse — une ligne du cadre 7 posée APRÈS une ligne au réel de la même année — reste à la garde du
   barème (un lot à part, qui touche `vehicules`) ; d'ici là, le branchement dans la 2035 le dira.
2. ~~Le branchement dans la 2035~~ : fait le 04/12/2026 (`lib/vehiculesAuReelDeLa2035.ts`, le dernier paramètre de
   `calculerDeclaration2035`, absent partout) ; VEH2035-Q1 à Q3. ~~Le passage de la lecture aux moteurs et la phrase de l'écran~~ :
   faits le 04/12/2026 derrière le drapeau (`lib/vehiculesAuReelDesMoteurs.ts`) — Clôture et la revue analytique passent la lecture
   (illisible : pas de 2035, et le motif dit), le scanner n'a plus d'exception ; le préalable bloquant et le point de la Vue d'ensemble
   `vehicules-au-reel-a-reprendre` (un véhicule refusé ou à saisir, par le calcul de la 2035) ; sous la 2035 de l'exercice (sous CC
   dans la carte des saisies quand elle sera offerte), le montant ajouté à CC et son détail, « ne pas le ressaisir » (VEH2035-Q3 (A)).
   Reste avant la levée : l'application de la préparée 28 et VEHCLO-Q1 (la part personnelle des loyers, « à saisir » sans champ).
3. ~~L'écran~~ : fait le 04/12/2026 derrière `VEHICULES_AU_REEL_PREVUS` baissé — la section « Véhicules aux frais réels » de la
   carte Véhicules (`pages/dossier/VehiculesAuReel.tsx`), la lecture (`lib/vehiculesAuReelLecture.ts`) et la vue pure
   (`lib/vehiculesAuReelVue.ts` : chaque refus de la garde et chacune des treize contraintes dits avant le clic, aux mots de la
   base ; le plafond, la part, la dotation non déductible, le loyer de l'année, « hors des tableaux » dit). Poser, modifier (la
   version `modifiee_le` retenue), retirer, pour l'exercice partagé ; une année figée, au barème ou au cadre 7 non lu en entier
   n'offre rien. Questions VEHECR-Q1 à Q3 (§ 10).
4. La sortie : `base_deductible` tirée de `baseAdmise`.

## 9. Hypothèses

- H1 — un véhicule du registre est amorti au prix TTC (TVA non récupérable sur une voiture particulière).
- H2 — le plafond d'abord, puis la part professionnelle (VEHPLAF-Q1).
- H3 — les arrondis sur le cumul, au centime (VEHPLAF-Q2).
- H4 — hors des tableaux, aucun calcul (VEHPLAF-Q4).
- H5 — un seul arrondi pour la part du loyer.
- H6 — la date d'acquisition d'un véhicule loué est celle du bailleur.
- H7 — le moteur compte le jour de mise en service (21 jours en décembre pour une acquisition du 10 ; le BOFiP § 90 en
  compte 20) : la convention du moteur, inchangée (VEHPLAF-Q6).
- H8 — une batterie ou un équipement GPL facturés à part est un bien à part, hors du plafond (§ 35).
- H9 — les loyers d'une location se tiennent au montant que leurs pièces retiennent en charge (VEHLOC2-Q1 (B), 08/12/2026) : TTC
  pour une voiture particulière (CGI, ann. II, art. 206, IV-2-6° et 10°) ; hors du plafond, hors taxe quand le dossier est
  redevable et déduit leur TVA, TTC sinon (BOI-TVA-DED-30-30-20, § 35 et § 36). La base ne le sait pas sûrement : le champ le
  dit selon le genre, aucune colonne de plus, `partsDuLoyer` ne convertit rien (`montantDesLoyers`).

## 10. Questions au cabinet

- **VEHPLAF-Q1** — l'ordre : (A) le plafond, puis la part professionnelle (recommandée) ; (B) l'inverse.
- **VEHPLAF-Q2** — l'arrondi : (A) au centime sur le cumul (recommandée) ; (B) à l'euro par année, comme le BOFiP.
- **VEHPLAF-Q3** — la part personnelle des frais : (A) par la part non déductible de chaque pièce (préparée 27, recommandée) ;
  (B) en CC, une fois par an, sur les frais du véhicule.
- **VEHPLAF-Q4** — un véhicule acquis avant 2017 ou mis en circulation avant juin 2004 : (A) refusé, dit à la main
  (recommandée) ; (B) les anciens tableaux codés.
- **VEHPLAF-Q5** — le loyer : (A) la part communiquée par le bailleur, saisie, le calcul proposé à défaut (recommandée) ;
  (B) toujours calculée.
- **VEHPLAF-Q6** — le jour de mise en service compté : (A) la convention du moteur, inchangée (recommandée) ; (B) l'écart du
  BOFiP suivi.
- **VEHPLAF-migration** — la préparée 28 `vehicules_au_reel` (§ 7) : à écrire au prochain lot, puis à appliquer après
  l'accord du cabinet.
- **VEHECR-Q1** — les biens offerts au choix : (A) tout le registre, la garde jugeant le dossier et la date (fait,
  recommandée : le registre ne dit pas qu'un bien est un véhicule) ; (B) les seuls biens d'un compte 2182.
- **VEHECR-Q2** — la part professionnelle : (A) deux nombres, kilomètres ou pour cent, la fraction exacte gardée (fait,
  recommandée) ; (B) un pourcentage seul.
- **VEHECR-Q3** — la place : (A) sous la carte Véhicules de l'onglet Informations, à côté du barème qu'elle exclut (fait,
  recommandée) ; (B) dans l'onglet Immobilisations, sous le bien.
