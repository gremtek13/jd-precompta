# Les valeurs à guetter : ce que l'application attend de 2027 (et des années suivantes)

**La règle (MILL2027-Q1, décision du cabinet du 19/12/2026 : « la session, à chaque reprise, sur une liste datée »).** À chaque
reprise, la session relit cette liste, regarde ce qui est paru depuis la dernière relecture, et dit au cabinet, en une ligne par
valeur, ce qui est PARU et PAS ENCORE SAISI. Elle ne saisit rien d'elle-même : une valeur se saisit dans un lot à part, avec sa source
citée dans le code et le test du module mis à jour. Une valeur saisie change son état ci-dessous, et la date de relecture avance.
Les années suivantes suivent la même règle : une valeur qui change chaque année se guette pour l'année N + 1 dès l'automne de N.

**Dernière relecture : 01/01/2027** (sur le dépôt du jour ; les fichiers et constantes nommés sont gardés par
`src/lib/valeursAGuetter.test.ts`, qui refuse un fichier disparu ou une constante renommée).

**Relevé du 01/01/2027, rien saisi** (le détail, source par source : `docs/valeurs-parues-au-01-01-2027.md`). Les lois de finances
et de financement de la sécurité sociale pour 2027 sont promulguées — n° 2026-1330 et n° 2026-1331 du 30/12/2026, JO du 31/12/2026
(entrées 22 et 24) — ; leur texte n'est pas lu. Le décret n° 2026-1179 du 15/12/2026 porterait le taux des indemnités journalières des
libéraux de 0,30 % à 0,40 % au 01/01/2027 (entrée 2), lu sur une copie non officielle seulement. Parus : le SMIC horaire à 12,51 €
(entrée 3) et le taux de la BCE à 2,90 % au 1er janvier (entrée 11). Légifrance, impots.gouv.fr, le BOFiP et urssaf.fr étaient fermés
ce jour, jusqu'au 04/01/2027 : ce qui en dépend est à relire à partir de cette date.

Une règle commune à tout l'inventaire : **aucune valeur ne s'emprunte à l'année d'avant en silence.** Une année absente fait taire
l'application (un avis qui ne se dit pas), ou la fait refuser le calcul en le disant, ou — deux exceptions seulement, dites à l'écran —
fait employer la dernière valeur connue sous un avertissement. Chaque entrée dit laquelle des trois, d'après le code.

Lecture d'une entrée : **Quoi** ; **Où** (le fichier et la constante ; une ligne par endroit quand la valeur est saisie à plusieurs) ;
**Sans elle** ; **Source** ; **Parution** ; **État au 19/12/2026**.

## Les valeurs qui changent chaque année

### 1. Le plafond annuel de la sécurité sociale (PASS)

- **Quoi :** le plafond de l'année, qui borne les tranches des cotisations et les plafonds de l'art. 154 bis, II du CGI.
- **Où :** `src/lib/voletSocialPamc.ts` — `PLAFONDS_SECURITE_SOCIALE`
- **Sans elle :** l'estimation des cotisations se refuse (« Le plafond de la sécurité sociale … n'est pas encore saisi ») ;
  l'attention des cotisations facultatives au-delà de l'art. 154 bis se tait (`src/lib/plafondDesFacultatives.ts`).
- **Source :** l'arrêté annuel portant fixation du plafond de la sécurité sociale (Journal officiel) ; repris par service-public.
- **Parution :** l'arrêté de 2027 est du 18/11/2026 (JO du 28/11/2026) ; pour les années suivantes, à vérifier.
- **État au 19/12/2026 :** **2027 saisi** (48 900 €).

### 2. Les taux des cotisations de l'Urssaf (maladie, indemnités journalières, allocations familiales, CSG-CRDS, CURPS, formation)

- **Quoi :** les taux et prises en charge de l'estimation des cotisations d'un praticien.
- **Où :** `src/lib/voletSocialPamc.ts` — `ANNEES_DES_TAUX_DE_L_URSSAF`, la seule garde d'année des taux : **tous les taux du
  module sont sans année**, ses constantes (les deux lignes qui suivent) comme ceux que le calcul écrit lui-même (la CSG-CRDS,
  l'abattement) ; ajouter 2027 à cette liste vaut confirmation de chacun, qui sinon se calculerait en silence au taux de 2026.
- **Où :** `src/lib/voletSocialPamc.ts` — `MALADIE`, `MALADIE_AU_DELA_DE_TROIS_PLAFONDS`, `MALADIE_RESTE_AU_PRATICIEN`, `CONTRIBUTION_ADDITIONNELLE`, `ALLOCATIONS_FAMILIALES`, `PRISE_EN_CHARGE_ALLOCATIONS_SECTEUR_1`, `TAUX_CURPS`, les constantes des taux, **sans année**
- **Où :** `src/lib/voletSocialPamc.ts` — `INDEMNITES_JOURNALIERES`, le taux des indemnités journalières (art. D. 621-3), **sans
  année** : la saisie de 2027 doit en faire un taux par année (décret n° 2026-1179, 0,40 % à vérifier sur Légifrance), sinon 2027,
  une fois dans `ANNEES_DES_TAUX_DE_L_URSSAF`, se calculerait en silence à 0,30 %.
- **Où :** `src/lib/voletSocialPamcReference.ts` (les cas de référence tirés du moteur de l'Urssaf, à rejouer : `outils/cotisations/oracle.mjs`)
- **Sans elle :** l'estimation de l'année se refuse, en le disant : elle n'emprunte pas les taux de l'année d'avant.
- **Source :** la loi de financement de la sécurité sociale de l'année, et le moteur public de l'Urssaf (modele-ti), que le module
  reproduit à l'euro.
- **Parution :** à vérifier.
- **État au 19/12/2026 :** **2027 manquant.**

### 3. Les barèmes des caisses de retraite des libéraux (CARMF, CARPIMKO, CARCDSF, CIPAV) et le SMIC horaire

- **Quoi :** les forfaits, taux et seuils du complémentaire, de l'invalidité-décès et des prestations complémentaires de vieillesse.
- **Où :** `src/lib/retraiteDesLiberaux.ts` — `BAREMES_RETRAITE`
- **Où :** `src/lib/retraiteDesLiberauxReference.ts` (les cas de référence)
- **Sans elle :** l'estimation de la retraite se refuse (« Les barèmes des caisses de retraite … ne sont pas encore saisis »).
- **Source :** les publications de chaque caisse (carmf.fr, carcdsf.fr, la CARPIMKO, la CIPAV) et le moteur public de l'Urssaf ; le SMIC
  horaire, le décret annuel de revalorisation.
- **Parution :** à vérifier (la lettre de la CARMF citée pour 2026 est de janvier 2026).
- **État au 19/12/2026 :** **2027 manquant.**

### 4. Les montants des repas (part non déductible)

- **Quoi :** la valeur forfaitaire du repas pris au domicile et la limite du repas, qui font la part personnelle d'une note de repas.
- **Où :** `src/lib/partNonDeductible.ts` — `MONTANTS_DES_REPAS`
- **Sans elle :** la part d'un repas de l'année se refuse (« jamais avec ceux d'une autre année ») ; la base ne porte pas ces montants,
  elle garde ceux qui ont été appliqués.
- **Source :** BOFiP, BOI-BNC-BASE-40-60-60, § 130 et § 170.
- **Parution :** le commentaire du module dit le texte mis à jour en février ; à vérifier chaque année.
- **État au 19/12/2026 :** **2027 manquant.**

### 5. Le barème kilométrique (saisi à trois endroits)

- **Quoi :** le barème des frais kilométriques, qui fait le forfait du cadre 7 de la 2035 et l'indemnité d'une note de frais.
- **Où :** `src/lib/baremeKilometrique.ts` — `BAREMES`, `BAREMES_A_CONFIRMER`
- **Où :** `supabase/functions/agent-comptable/index.ts` — `BAREMES_KM`, `BAREMES_A_CONFIRMER` (sa copie : la consigne dit le millésime repris)
- **Où :** `supabase/schema/20261003212500_bareme_kilometrique.sql` — `bareme_kilometrique` (la fonction de la base ; une nouvelle année
  y entre par une migration)
- **Où :** `src/lib/notesDeFrais.ts` — `BAREME_DU_DERNIER_MILLESIME_PREVU` (KM2027-Q1 ; la n° 60, en production depuis le 20/12/2026 :
  `supabase/schema/20261220130000_bareme_du_dernier_millesime_publie.sql`)
- **Sans elle :** le forfait du cadre 7 ne se calcule pas (aucun emprunt). Pour une note de frais, depuis le 20/12/2026 (la n° 60 en
  production, le drapeau levé), la note datée après le dernier millésime prend ce dernier, en le disant (KM2027-Q1). Le barème des revenus 2026 est celui de 2025, non revalorisé, sur la confirmation du
  cabinet : la carte Véhicules le dit (`avisDuBaremeAConfirmer`).
- **Source :** impots.gouv.fr, le barème kilométrique applicable aux revenus de l'année.
- **Parution :** le barème des revenus 2026 est attendu au printemps 2027 (`BAREMES_A_CONFIRMER`) ; celui des revenus 2027, au printemps
  2028, par la même règle.
- **État au 19/12/2026 :** **2026 à confronter à sa publication** (il sert la 2035 du premier dossier réel, déposée en mai 2027) ;
  **2027 manquant.** Les trois endroits changent dans le même lot, et `baremeKilometrique.test.ts` les confronte.

### 6. Le formulaire 2035 (liasse des annexes 2035-A à 2035-G, dont l'annexe 2035-E)

- **Quoi :** le PDF vierge du millésime qui déclare l'exercice (les revenus de N se déclarent sur le millésime N + 1), et la géométrie
  de ses cases.
- **Où :** `src/lib/modeles2035.ts` — `MODELES_2035`
- **Où :** `src/lib/gabarit2035E.ts` (la page de l'annexe 2035-E dans le même fichier) — `LIBELLE_ANNEE`
- **Où :** `public/formulaires/2035-sd-2026.pdf` (le seul millésime livré ; un millésime neuf s'AJOUTE à côté, jamais à sa place)
- **Sans elle :** la 2035 s'imprime sur le dernier millésime livré, sous un avertissement dit à l'écran avant le clic et écrit sur le PDF
  (2035S-Q5 (B)) — les cases ont pu bouger.
- **Source :** impots.gouv.fr, formulaire n° 2035-SD (cerfa 15945) et sa notice 2035-NOT-SD.
- **Parution :** à vérifier.
- **État au 19/12/2026 :** **millésime 2027 (« revenus 2026 ») manquant** — c'est celui de la 2035 du premier dossier réel.

### 7. La déclaration principale n° 2035-SD

- **Quoi :** le PDF vierge de la déclaration elle-même (quatre pages), servi par l'application, vérifié à son empreinte.
- **Où :** `src/lib/modeles2035SD.ts` — `MODELES_2035_SD`
- **Où :** `public/formulaires/2035-sd-declaration-2026.pdf`
- **Sans elle :** comme la liasse : le dernier millésime livré, sous un avertissement.
- **Source :** impots.gouv.fr, formulaire n° 2035-SD (cerfa 11176) et sa notice.
- **Parution :** à vérifier.
- **État au 19/12/2026 :** **millésime 2027 manquant.**

### 8. La liasse 2033 (hors BNC)

- **Quoi :** le PDF vierge de la liasse d'une société ou d'un BIC au régime simplifié.
- **Où :** `src/lib/modeles2033.ts` — `MODELES_2033`
- **Sans elle :** le même patron que la 2035 (le dernier livré, sous un avertissement) ; rien n'est offert à l'écran aujourd'hui
  (`LIASSE_EXPORTEE` baissé).
- **Source :** impots.gouv.fr, formulaire n° 2033-SD.
- **Parution :** à vérifier.
- **État au 19/12/2026 :** **millésime 2027 manquant** ; sans effet pour le premier dossier réel.

### 9. Le seuil de la date du relevé au livre-journal (CGI, art. 99)

- **Quoi :** le seuil de recettes sous lequel un praticien peut dater ses écritures à la date du relevé.
- **Où :** `src/lib/toleranceDuReleve.ts` — `SEUILS_DE_LA_DATE_DU_RELEVE`
- **Sans elle :** l'avis de la Vue d'ensemble se tait (« une année absente : rien ne se dit »).
- **Source :** BOFiP, BOI-BAREME-000036, § 10 (le seuil du 2° de l'art. L. 162-4 du code des impositions sur les biens et services).
- **Parution :** à vérifier.
- **État au 19/12/2026 :** **2027 manquant** (la page lue ne donnait rien au-delà de 2026, TOLREL-Q1).

### 10. Le seuil et la date de la DAS2

- **Quoi :** le seuil par bénéficiaire des honoraires et rétrocessions à déclarer, et la date limite, par année de versements.
- **Où :** `src/lib/etatDas2.ts` — `MILLESIMES_DAS2`
- **Sans elle :** l'état préparatoire le dit et ne classe rien ; la date limite se calcule (le deuxième jour ouvré après le 1er mai).
- **Source :** BOFiP, BOI-BIC-DECLA-30-70-20, § 140 et § 400 ; formulaire DAS2-T-SD.
- **Parution :** à vérifier (le millésime 2026 est repris du même texte, « à revoir à la parution du formulaire »).
- **État au 19/12/2026 :** 2026 saisi, à confronter au formulaire ; **2027 manquant** (utile au début de 2028).

### 11. Le taux de la BCE pour les pénalités de retard

- **Quoi :** le taux des opérations principales de refinancement en vigueur au 1er janvier et au 1er juillet (C. com., art. L441-10).
- **Où :** `src/lib/relances.ts` — `TAUX_REFINANCEMENT_BCE`
- **Sans elle :** les pénalités d'une facture en retard ne se calculent pas sur le semestre manquant (`taux_manquant`), et l'écran le dit.
- **Source :** Banque centrale européenne, « Key ECB interest rates »,
  https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html (l'adresse que cite le module).
- **Parution :** le taux d'un semestre se lit le jour où il commence : 2027-S1 à partir du 1er janvier 2027, 2027-S2 à partir du
  1er juillet 2027.
- **État au 19/12/2026 :** **2027-S1 et 2027-S2 manquants** (pas encore en vigueur).
  Relevé le 20/12/2026 sur la page de la BCE : 2,90 % à compter du 23/12/2026 ; à relire et à saisir le 1er janvier 2027,
  s'il vaut encore ce jour-là.

### 12. Les déductions du médecin conventionné de secteur I (groupe III, 2 %, 3 %)

- **Quoi :** le barème du groupe III et les années que le module sait juger.
- **Où :** `src/lib/deductionsDuMedecinConventionne.ts` — `BAREME_DU_GROUPE_III`, `DERNIERE_ANNEE_JUGEE`, `ANNEES_A_CONFIRMER`
- **Sans elle :** une année après `DERNIERE_ANNEE_JUGEE` se refuse (« l'année … n'est pas jugée ») ; une année à confirmer se dit sous
  un avertissement.
- **Source :** BOFiP, BOI-BAREME-000025 et BOI-BNC-SECT-40 ; la loi de finances de l'année, sur Légifrance (MEDS1-Q1).
- **Parution :** à vérifier.
- **État au 19/12/2026 :** 2026 à confirmer (la loi de finances pour 2026 promulguée n'a pas été lue) ; **2027 manquant.**

### 22. La loi de financement de la sécurité sociale pour 2027 (LFSS)

- **Quoi :** les taux et règles sociales que la loi fixe pour 2027 : cotisations d'un praticien, CSG-CRDS, prises en charge. Rien n'est
  saisi d'avance.
- **Où :** `src/lib/voletSocialPamc.ts` — `ANNEES_DES_TAUX_DE_L_URSSAF`, `TAUX_CURPS`
- **Où :** `src/lib/voletSocialPamc.ts` — `INDEMNITES_JOURNALIERES`, le taux des indemnités journalières (art. D. 621-3), **sans
  année** : la saisie de 2027 doit en faire un taux par année (décret n° 2026-1179, 0,40 % à vérifier sur Légifrance), sinon 2027,
  une fois dans `ANNEES_DES_TAUX_DE_L_URSSAF`, se calculerait en silence à 0,30 %.
- **Où :** `src/lib/declaration2035.ts` — `TAUX_CSG_DEDUCTIBLE`, `TAUX_CSG_CRDS_TOTAL`
- **Sans elle :** l'estimation de 2027 se refuse en le disant (entrée 2) ; les taux de la CSG portés à la 2035 ne changeraient pas, sans
  que rien ne le dise (entrée 19).
- **Source :** Légifrance, la loi de financement de la sécurité sociale pour 2027 telle que promulguée, et la décision du Conseil
  constitutionnel qui la précède ; puis le moteur public de l'Urssaf pour les taux.
- **Parution :** promulguée (loi n° 2026-1331 du 30/12/2026, JO du 31/12/2026 ; décision n° 2026-918 DC du 30/12/2026).
- **État au 01/01/2027 :** **promulguée, texte non lu** (Légifrance fermé jusqu'au 04/01/2027) : à lire avant de saisir quoi que ce
  soit des entrées 2, 3 et 19 (`docs/valeurs-parues-au-01-01-2027.md`, n° 22 ; entrée 24).

### 23. Les dates limites de dépôt de 2027 (2035, 2042, DSFU et DSI)

- **Quoi :** les dates limites de la 2035 (revenus 2026), de la déclaration de revenus du praticien (2042) et des déclarations sociales
  des indépendants (DSFU, DSI).
- **Où :** `src/lib/echeancesFiscales.ts` — `echeancesFiscales`, `DELAI_TELEDECLARATION_JOURS`
- **Sans elle :** la date de la 2035 se calcule (le deuxième jour ouvré après le 1er mai, plus quinze jours en ligne) ; une date que
  la DGFiP fixerait autrement ne se verrait pas. **Le code ne porte aucune date de 2042, de DSFU ni de DSI** : elles ne s'affichent
  nulle part, et rien n'est à saisir tant que le cabinet ne les demande pas à l'écran.
- **Source :** impots.gouv.fr, le calendrier fiscal de la campagne de déclaration des revenus 2027 et la notice 2035-NOT-SD ; pour les
  déclarations sociales, les sites officiels qui les publient (à vérifier lequel publie chacune).
- **Parution :** à vérifier (la 2035 de 2027 est attendue en mai 2027, déposée par l'expert-comptable).
- **État au 20/12/2026 :** **à confronter au calendrier publié** ; aucune date de 2027 pour la 2042, la DSFU et la DSI n'est lue.

## Les valeurs qui ne changent qu'avec une loi (pas de millésime, à relire à chaque loi de finances)

### 13. Le seuil du micro-BNC

- **Quoi :** le seuil du régime déclaratif spécial, actualisé tous les trois ans.
- **Où :** `src/lib/regimeSpecialBnc.ts` — `SEUILS_DU_REGIME_SPECIAL_BNC`
- **Sans elle :** l'avis de la Vue d'ensemble se tait.
- **Source :** CGI, art. 102 ter et 50-0 ; BOFiP, BOI-BAREME-000044, § 50 ; service-public, fiche F32105.
- **Parution :** la prochaine actualisation vaut pour 2029 ; à vérifier.
- **État au 19/12/2026 :** **2027 saisi** (83 600 €, de 2026 à 2028).

### 14. Les seuils de la franchise en base de TVA

- **Quoi :** les seuils de l'art. 293 B, I (services et ensemble des opérations, base et majoré).
- **Où :** `src/lib/seuilsDeLaFranchise.ts` — `SEUILS_DE_LA_FRANCHISE`
- **Sans elle :** l'attention de la Vue d'ensemble ne juge pas l'année.
- **Source :** CGI, art. 293 B, et sa recodification dans le code des impositions sur les biens et services (BOFiP,
  BOI-RES-TVA-000253-20261007, § 3.1 : à droit constant).
- **Parution :** à relire à la loi de finances pour 2027.
- **État au 19/12/2026 :** **2027 saisi** (les seuils de 2026, la recodification à droit constant).

### 15. Les plafonds du I bis (professions à seuils propres)

- **Quoi :** les plafonds par nature de recette (activité propre, autres).
- **Où :** `src/lib/franchiseParNature.ts` — `SEUILS_DU_I_BIS`
- **Sans elle :** l'année ne se juge pas.
- **Source :** BOFiP, BOI-TVA-DECLA-40-20, § 20 et § 60 ; BOI-RES-TVA-000253-20261007, § 3.1.
- **Parution :** à relire à la loi de finances pour 2027.
- **État au 19/12/2026 :** **2027 saisi** (les plafonds de 2026).

### 16. Les plafonds des cotisations facultatives (art. 154 bis, II)

- **Quoi :** les plafonds retraite, prévoyance et perte d'emploi, calculés sur le PASS (entrée 1).
- **Où :** `src/lib/plafondDesFacultatives.ts` — `BASE_DES_TAUX` (les fractions du calcul ; le PASS vient de `PLAFONDS_SECURITE_SOCIALE`)
- **Sans elle :** l'attention se tait quand le PASS de l'année manque.
- **Source :** CGI, art. 154 bis, II.
- **Parution :** les fractions ne changent qu'avec la loi ; le PASS chaque année.
- **État au 19/12/2026 :** le PASS 2027 saisi : rien à faire.

### 17. Le plafond de déduction d'un véhicule de tourisme (art. 39, 4)

- **Quoi :** les seuils de CO2 au-delà desquels le plafond tombe à 9 900 €.
- **Où :** `src/lib/plafondDuVehicule.ts` — `SEUILS_9900_ANCIENNE_NORME`, `SEUILS_9900_WLTP`
- **Sans elle :** la dernière ligne de chaque table vaut « à compter de » : une loi qui la changerait ne se verrait pas.
- **Source :** CGI, art. 39, 4 ; BOFiP, BOI-BIC-AMT-20-40-50 ; notice 2035-NOT-SD, renvoi 17.
- **Parution :** à relire à chaque loi de finances.
- **État au 19/12/2026 :** rien à saisir ; à relire à la loi de finances pour 2027.

### 18. Les seuils de l'annexe 2035-E et de la CVAE

- **Quoi :** le chiffre d'affaires au-delà duquel l'annexe est due, et celui sous lequel la CVAE est nulle.
- **Où :** `src/lib/declaration2035E.ts` — `SEUIL_ANNEXE_2035E`, `SEUIL_CVAE_A_PAYER`
- **Sans elle :** pas de millésime : une loi qui changerait ces seuils ne se verrait pas.
- **Source :** CGI, art. 1586 ter ; BOFiP, BOI-CVAE-LIQ-10, § 60 (le barème de 2025 à 2029) ; notice 2035-NOT-SD.
- **Parution :** à relire à chaque loi de finances.
- **État au 19/12/2026 :** rien à saisir.

### 19. Les taux de la CSG-CRDS portés à la 2035

- **Quoi :** la part déductible de la CSG (portée en BV) et le taux total.
- **Où :** `src/lib/declaration2035.ts` — `TAUX_CSG_DEDUCTIBLE`, `TAUX_CSG_CRDS_TOTAL`
- **Sans elle :** pas de millésime : une loi de financement qui les changerait ne se verrait pas.
- **Source :** la loi de financement de la sécurité sociale ; la notice 2035-NOT-SD.
- **Parution :** à relire à chaque loi de financement.
- **État au 19/12/2026 :** rien à saisir ; à relire à la loi de financement pour 2027.

### 20. Le barème de l'impôt sur les sociétés (hors BNC)

- **Quoi :** le taux normal, le taux réduit et ses plafonds (art. 219).
- **Où :** `src/lib/impotSurLesSocietes.ts` — `BAREME_ARTICLE_219`, `PREMIERE_CLOTURE_A_CONFIRMER`
- **Sans elle :** un exercice clos le 31/12/2026 ou après emploie le barème d'aujourd'hui, et le rendu le dit « à confirmer par la loi
  de finances pour 2027 » ; rien n'est offert à l'écran aujourd'hui (`CALENDRIER_IS_EXPORTE` baissé).
- **Source :** CGI, art. 219 ; BOFiP, BOI-IS-LIQ-20-10.
- **Parution :** la loi de finances pour 2027.
- **État au 19/12/2026 :** **à confirmer.**

### 21. Le calendrier fiscal et les jours fériés

- **Quoi :** les dates de la 2035, de la CFE, de la CVAE ; les jours fériés qui les reportent.
- **Où :** `src/lib/echeancesFiscales.ts` — `DELAI_TELEDECLARATION_JOURS`, `SEUIL_ACOMPTE_CFE`, `SEUIL_ACOMPTES_CVAE`
- **Sans elle :** rien ne se saisit par année : les dates se CALCULENT (Pâques, les onze jours fériés, le deuxième jour ouvré après le
  1er mai, plus quinze jours en ligne). Une date que la DGFiP fixerait autrement pour une année ne se verrait pas.
- **Source :** code du travail, art. L. 3133-1 ; BOFiP, BOI-CVAE-DECLA-10 et -20 ; la brochure Impôts locaux de la DGFiP de l'année.
- **Parution :** le calendrier fiscal de l'année, à confronter dès sa publication (à vérifier quand).
- **État au 19/12/2026 :** 2027 calculé ; **la date limite de la 2035 de 2027 à confronter au calendrier publié.**

### 24. Les lois de finances et de financement de la sécurité sociale de l'année

- **Quoi :** le texte promulgué de chacune, lu sur Légifrance : ce qu'il change aux entrées 2, 3, 12 à 20 décide de ce qui se saisit.
- **Où :** `src/lib/voletSocialPamc.ts` — `ANNEES_DES_TAUX_DE_L_URSSAF` (la loi de financement, avec `src/lib/declaration2035.ts`)
- **Où :** `src/lib/declaration2035.ts` — `TAUX_CSG_DEDUCTIBLE`, `TAUX_CSG_CRDS_TOTAL` (la loi de financement, entrée 19)
- **Où :** `src/lib/deductionsDuMedecinConventionne.ts` — `DERNIERE_ANNEE_JUGEE` (la loi de finances, entrée 12)
- **Où :** `src/lib/impotSurLesSocietes.ts` — `PREMIERE_CLOTURE_A_CONFIRMER` (la loi de finances, entrée 20)
- **Sans elle :** rien ne se calcule d'elle ; les entrées qu'elle commande restent « à relire », jamais confirmées par défaut.
- **Source :** Légifrance, le Journal officiel ; les décisions du Conseil constitutionnel ; les dossiers législatifs du Sénat.
- **Parution :** fin décembre de l'année d'avant, ou plus tard (celle de finances pour 2026 est du 19/02/2026).
- **État au 01/01/2027 :** **promulguées** (n° 2026-1330 et n° 2026-1331 du 30/12/2026, JO du 31/12/2026 ; décisions n° 2026-919 DC
  et n° 2026-918 DC du 30/12/2026) ; **texte non lu** (Légifrance fermé jusqu'au 04/01/2027) : à relire avant toute saisie des
  entrées 2, 3, 12 à 20 (`docs/valeurs-parues-au-01-01-2027.md`, n° 22 et 22 bis).

## Ce qui ne se guette pas

- Le taux de change de la BCE : lu sur un clic, au jour de l'opération (`taux-change-bce`), jamais gardé comme une table annuelle.
- Les Edge Functions ne recopient qu'une seule de ces valeurs : le barème kilométrique (`agent-comptable`, entrée 5). Aucune n'a sa
  copie du PASS, des taux de l'Urssaf, des montants des repas, des seuils ni du taux de la BCE (relevé par recherche le 19/12/2026).
