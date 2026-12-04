# 62 — Les refus de la base et le registre du cabinet (VOUV-Q1)

Conçu le 04/12/2026, sans code d'application, sans migration, rien écrit en base. Le test qui fige l'état est
`src/lib/registreDesRefusDeLaBase.test.ts`. Ce qui se lit avant : CLAUDE.md, « Conventions de développement » (« Le cabinet se
vouvoie, le client se tutoie », NEUF-Q4 (A)), « Une préparée qui remplace une fonction vérifie l'empreinte du corps qu'elle
remplace » (REPET-Q2, `remplacementsDesPreparees.test.ts`), « Cinq chantiers préparés remplacent `valider_exercice` » ;
HISTORIQUE.md → `grep -n "LIB-Q" HISTORIQUE.md` (les renommages) et « LES ÉCRANS DU CABINET VOUVOIENT ».

## 0. En dix lignes

- Les écrans et les Edge Functions vouvoient le cabinet, gardés par `registreDuCabinet.test.ts` et
  `registreDesEdgeFunctions.test.ts`. Restent les **refus de la base**, que seule une migration change.
- État lu dans l'export `supabase/schema/` : **494 fonctions vivantes** de `public` (une par nom ET nombre de paramètres),
  **81 refus qui tutoient** dans **33 fonctions**, dont 10 + 1 écrits par deux fonctions d'AIDE (`texte_caisse_negative`,
  `refus_de_la_prevision`) que les `raise exception '%'` appellent.
- **16 de ces 81 ne sont lus que par un accès client** (la branche `v_origine = 'client'`, `client_du_dossier` sans
  `admin_du_dossier`) : leur tutoiement est la règle (NEUF-Q4 (A)), ils ne se reprennent pas. Il en reste **65 à reprendre**,
  dans **30 fonctions** — 33 refus que le cabinet seul lit (vouvoiement), 32 que le cabinet et le client lisent (sans pronom).
- À part, **13 libellés que l'écran a renommés** (LIB-Q2 « virement personnel » → « mouvement personnel », LIB-Q6
  « Ignorer » → « Ne pas comptabiliser ») dans 11 fonctions ; 7 recoupent les tutoiements, 4 fonctions s'y ajoutent : une
  migration du registre remplacerait donc **34 fonctions** en tout. « (BNC, 2035) » (LIB-Q3) n'existe plus dans aucun refus.
- Ce qu'un lecteur peut réellement lire **brut** : voir § 3. L'écran ne montre jamais le texte de la base là où un module de
  `src/lib` le redit avant le clic ; il le montre quand ce module ne connaît pas le cas (une course, un état que l'écran n'a pas
  lu) et pour les cinq refus que rien ne redit.
- **Recommandation** (§ 6) : une seule migration, APRÈS le collage de `case_dossier_de_l_acces`, en dehors de
  `valider_exercice`, engendrée par substitution de littéraux sur le corps de PRODUCTION et prouvée corps par corps ; en attendant,
  le test refuse tout refus neuf qui tutoie.

## 1. Comment c'est relevé

`registreDesRefusDeLaBase.test.ts` part de **toutes** les dernières définitions de l'export : chaque fonction de `public` par son
nom et son nombre de paramètres (`changer_droits_acces` a plusieurs définitions vivantes, de trois à huit paramètres : « la dernière
définition par nom » rendrait le simple enrobage à trois paramètres et raterait le refus de la vraie), un `drop function` retirant
la sienne. Dans chaque corps, hors commentaires, il lit TOUT littéral de plus de trois mots — un `raise exception`, mais aussi
le texte qu'une fonction d'aide rend —, applique la détection de `registreDesEdgeFunctions.test.ts` (pronoms `tu/toi/ton/ta/tes/te/t'`,
impératifs connus, impératif en tête de proposition, verbe suivi de `-le`, `-la`, `-lui`…) et range chaque littéral sous une exception
NOMMÉE (fonction, extrait, raison) avec son nombre exact : 75 exceptions de tutoiement (81 littéraux) et 13 de libellé renommé. Un
refus neuf qui tutoie est une faute ; une exception qui ne s'applique plus (la migration l'a reprise) est une faute aussi : elle se
retire. Défauts plantés : un impératif, un pronom, un impératif suivi de `-la`, un texte d'une fonction d'aide, un libellé renommé,
une exception devenue sans objet, un nombre qui change, la surcharge et le `drop function`.

Faux positif levé : « … le taux dentiste, saisis et lus » (`enregistrer_parametres_des_cotisations`) est un participe, pas un
impératif (`saisis` n'est lu comme impératif que suivi de « d'abord »).

Limites admises : la liste des impératifs est CONNUE, pas déduite ; un texte construit en morceaux n'est lu que morceau par
morceau ; un texte qu'une table rend (un `message`, un `libelle`) n'est pas un littéral de fonction ; les migrations PRÉPARÉES
(`supabase/preparees/`) ne sont pas lues — l'une, `exercices_du_dossier` (`changer_date_de_cloture`, « Relis-les. »), tutoie déjà
(§ 5). Les deux textes `raise exception` sans message (`using errcode` seul) ne sont pas des refus lisibles.

## 2. Le tableau — refus qui tutoient (une ligne par texte, 70 lignes, 81 occurrences)

« Lecteurs » : `cabinet` (la fonction ne se joue qu'avec `admin_du_dossier` : relevé, cotisations, 2035, publications, droits),
`client` (la branche ne tourne que pour un accès client : la ligne se garde telle quelle), `les deux` (le cabinet ou le client
« Caisse » / « Ventes » peut la lever : un pronom de 2e personne se trompe d'un des deux). « Redit par » : les modules de `src/lib`
(et `ClientDemandes.tsx`) qui portent la phrase de la base dans une chaîne de leur code (hors commentaire) — `caisse.ts` en
fait des `gabarit` que `caisse.test.ts` confronte à l'export, les autres la redisent avant le clic —, « — » quand aucun ne la
redit. **`REECRITURES_CLIENT` (`espaceVentes.ts`) ne réécrit aucune de ces phrases** : ses clés sont celles des modules (la phrase de
`statutTva.ts` « son statut de TVA est à changer »), pas celles de la base (« change son statut de TVA »).

| Fonction(s) | Migration (dernière définition) | Message | Lecteurs | Redit par | Forme proposée |
|---|---|---|---|---|---|
| `affecter_mouvement_bancaire` | `jambe_de_banque_par_compte` | Ce mouvement est rapproché d'une pièce ou d'une échéance, ou classé en virement personnel : annule d'abord ce classement. | cabinet | `affectationBanque.ts`, `compteDeBilan.ts`, `cotisationRapprochee.ts`, `echeanceEmprunt.ts`, `liquidationTva.ts`, `reglementGroupe.ts`, `ventilationBanque.ts` | Ce mouvement est rapproché d'une pièce ou d'une échéance, ou classé en virement personnel : annulez d'abord ce classement. |
| `affecter_mouvement_bancaire` | `jambe_de_banque_par_compte` | Sur un dossier assujetti à la TVA, une recette porte son taux : choisis-le, ou « exonérée ». | cabinet | `affectationBanque.ts`, `caisse.ts`, `reglesAffectation.ts` | Sur un dossier assujetti à la TVA, une recette porte son taux : choisissez-le, ou « exonérée ». |
| `changer_droits_acces` | `trois_cases_de_l_acces` | Aucun droit à changer : précise « Ventes », « Banque », « Caisse », « Comptes », « Achats », « Notes de frais » ou « Documents ». | cabinet | `caseDossier.ts` | Aucun droit à changer : précisez « Ventes », « Banque », « Caisse », « Comptes », « Achats », « Notes de frais » ou « Documents ». |
| `classer_virement_personnel` | `jambe_de_banque_par_compte` | Ce mouvement est rapproché d'une pièce ou d'une échéance, ou affecté à une catégorie : annule d'abord ce classement. | cabinet | `cotisationRapprochee.ts`, `echeanceEmprunt.ts` | Ce mouvement est rapproché d'une pièce ou d'une échéance, ou affecté à une catégorie : annulez d'abord ce classement. |
| `ecrire_mouvement_compte_bilan`, `rapprocher_declaration_tva` | `jambe_de_banque_par_compte` | Ce mouvement est rapproché d'une pièce, d'une cotisation ou d'un emprunt, affecté à une catégorie, ventilé sur plusieurs comptes ou classé en virement personnel : annule d'abord ce classement. | cabinet | `affectationBanque.ts`, `compteDeBilan.ts`, `cotisationRapprochee.ts`, `echeanceEmprunt.ts`, `liquidationTva.ts`, `reglementGroupe.ts`, `ventilationBanque.ts`, `virementPersonnel.ts` | Ce mouvement est rapproché d'une pièce, d'une cotisation ou d'un emprunt, affecté à une catégorie, ventilé sur plusieurs comptes ou classé en virement personnel : annulez d'abord ce classement. |
| `ecrire_mouvement_compte_bilan`, `rapprocher_cotisation`, `rapprocher_declaration_tva` | `jambe_de_banque_par_compte`, `autres_impots_des_cotisations` | Ce mouvement règle plusieurs pièces : annule d'abord ce règlement groupé. | cabinet | `reglementGroupe.ts` | Ce mouvement règle plusieurs pièces : annulez d'abord ce règlement groupé. |
| `enregistrer_operation_caisse` | `caisse_du_client` | Des espèces d'une facture de ce jour ont été enregistrées depuis ta lecture : relis ta caisse. | client | `caisse.ts` | aucune : le tutoiement est la règle du client |
| `enregistrer_operation_caisse` | `caisse_du_client` | Des espèces d'une facture que ta lecture comptait ne sont pas dans la caisse de ce jour : relis ta caisse. | client | `caisse.ts` | aucune : le tutoiement est la règle du client |
| `enregistrer_operation_caisse` | `caisse_du_client` | L'encaissement de la facture % que ta lecture comptait n'est pas dans la caisse de ce jour : relis la caisse. | les deux | `caisse.ts` | … que la lecture comptait … : la caisse est à relire. |
| `enregistrer_operation_caisse` | `caisse_du_client` | La nature de tes recettes en espèces est celle que ton cabinet a fixée pour ton dossier : ta saisie n'en choisit pas. | client | `caisse.ts` | aucune : le tutoiement est la règle du client |
| `enregistrer_operation_caisse` | `caisse_du_client` | La nature que ton cabinet a fixée pour tes recettes en espèces n'est plus une catégorie de produit de ton dossier : demande-lui de la corriger. | client | `caisse.ts` | aucune : le tutoiement est la règle du client |
| `enregistrer_operation_caisse` | `caisse_du_client` | Le paiement d'une pièce que ta lecture comptait n'est pas un paiement en espèces d'une pièce de vente de ce jour : relis la caisse. | les deux | `caisse.ts` | … que la lecture comptait … : la caisse est à relire. |
| `enregistrer_operation_caisse` | `caisse_du_client` | Sur un dossier assujetti à la TVA, une recette porte son taux : choisis-le, ou « exonérée ». | les deux | `affectationBanque.ts`, `caisse.ts`, `reglesAffectation.ts` | Sur un dossier assujetti à la TVA, le taux d'une recette est à choisir, ou « exonérée ». |
| `enregistrer_operation_caisse` | `caisse_du_client` | Ton cabinet n'a pas fixé la nature de tes recettes en espèces : demande-lui de la poser. | client | `caisse.ts` | aucune : le tutoiement est la règle du client |
| `enregistrer_operation_caisse` | `caisse_du_client` | Un encaissement en espèces de la facture % du même jour a été enregistré depuis ta lecture : relis la caisse. | les deux | `caisse.ts` | … depuis la lecture de la caisse : la caisse est à relire. |
| `enregistrer_operation_caisse` | `caisse_du_client` | Un encaissement que ta lecture comptait n'est pas un encaissement de ce dossier : relis la caisse. | les deux | `caisse.ts` | … que la lecture comptait … : la caisse est à relire. |
| `enregistrer_operation_caisse` | `caisse_du_client` | Un paiement en espèces d'une pièce de vente du même jour a été enregistré depuis ta lecture : relis la caisse. | les deux | `caisse.ts` | … depuis la lecture de la caisse : la caisse est à relire. |
| `enregistrer_operation_caisse` | `caisse_du_client` | Une saisie depuis ton espace n'envoie pas d'écriture : la base compose la sienne. | client | `caisse.ts` | aucune : le tutoiement est la règle du client |
| `enregistrer_paiement_personnel_cotisation` | `autres_impots_des_cotisations` | Cette échéance est déjà payée depuis le compte personnel, le % : retire d'abord ce paiement. | cabinet | `cotisationPersonnelle.ts` | Cette échéance est déjà payée depuis le compte personnel, le % : retirez d'abord ce paiement. |
| `enregistrer_parametres_des_cotisations` | `exoneration_en_zone_prioritaire` | L'exonération de 2025 en zone d'intervention prioritaire ne vaut qu'en cumul emploi-retraite intégral : dis d'abord le cumul, ou retire l'exonération. | cabinet | `parametresDesCotisations.ts` | L'exonération de 2025 en zone d'intervention prioritaire ne vaut qu'en cumul emploi-retraite intégral : dites d'abord le cumul, ou retirez l'exonération. |
| `enregistrer_parametres_des_cotisations` | `exoneration_en_zone_prioritaire` | Les paramètres des cotisations de l'exercice % ont changé depuis leur lecture : relis-les avant de les enregistrer. | cabinet | `reglagesDExport.ts` | Les paramètres des cotisations de l'exercice % ont changé depuis leur lecture : relisez-les avant de les enregistrer. |
| `enregistrer_reglages_d_export` | `reglages_d_export` | Les réglages d’export de ce dossier ont changé depuis leur lecture : relis-les avant de les enregistrer. | cabinet | `reglagesDExport.ts` | Les réglages d’export de ce dossier ont changé depuis leur lecture : relisez-les avant de les enregistrer. |
| `enregistrer_saisies_2035` | `saisies_2035` | La case % de l'exercice % a changé depuis sa lecture : relis les saisies avant de les enregistrer. | cabinet | — | La case % de l'exercice % a changé depuis sa lecture : relisez les saisies avant de les enregistrer. |
| `enregistrer_saisies_2035e` | `saisies_2035e` | Les saisies de l'annexe 2035-E de l'exercice % ont changé depuis leur lecture : relis-les avant de les enregistrer. | cabinet | `reglagesDExport.ts` | Les saisies de l'annexe 2035-E de l'exercice % ont changé depuis leur lecture : relisez-les avant de les enregistrer. |
| `garder_ecriture_de_caisse` | `paiement_par_la_caisse` | Cette pièce est payée par la caisse : retire d'abord son paiement. Elle ne se supprime pas pour autant — l'opération de caisse, même retirée, la cite pour la piste d'audit : si elle n'est pas une pièce de ce dossier, change ensuite son type en « autre ». | les deux | `paiementParLaCaisse.ts` | Cette pièce est payée par la caisse : son paiement. Elle ne se supprime pas pour autant — l'opération de caisse, même retirée, la cite pour la piste d'audit : si elle n'est pas une pièce de ce dossier, change ensuite son type en « autre » sont à retirer d'abord. |
| `garder_ecriture_de_caisse` | `paiement_par_la_caisse` | L'écriture d'une opération de caisse ne se modifie pas : retire l'opération, puis saisis-la de nouveau. | les deux | — | … : l'opération est à retirer, puis à saisir de nouveau. |
| `garder_ecriture_paiement_personnel` | `paiement_personnel_des_cotisations` | L'écriture d'un paiement depuis le compte personnel ne se modifie pas : retire le paiement, puis déclare-le de nouveau. | cabinet | — | L'écriture d'un paiement depuis le compte personnel ne se modifie pas : retirez le paiement, puis déclarez-le de nouveau. |
| `garder_especes_du_client_hors_des_reprises` | `especes_du_client_hors_des_reprises` | Le paiement en espèces de cette pièce ne se saisit pas depuis ton espace : ton cabinet l'enregistre. | client | `especesDuClientHorsDesReprises.ts` | aucune : le tutoiement est la règle du client |
| `garder_montants_a_la_validation` | `montants_et_taux_a_la_validation` | Un dossier en franchise en base ne facture pas de TVA : une ligne à % la rendrait due (art. 283, 3 du CGI). S’il a dépassé les seuils de la franchise, il est redevable : change son statut de TVA. | les deux | — | … il est redevable : son statut de TVA est à changer (les mots que `statutTva.ts` dit déjà avant le clic). |
| `garder_signe_et_chronologie_a_la_validation` | `signe_et_chronologie_a_la_validation` | Le total TTC de cette facture est négatif : une facture ne peut pas valoir un montant à rendre. Pour défaire tout ou partie d’une facture déjà validée, établis un avoir qui la cite ; sinon, corrige les lignes. | les deux | `validationDeLaFacture.ts` | … un avoir qui la cite est à établir ; sinon, les lignes sont à corriger. |
| `garder_statut_tva_de_la_caisse` | `caisse_du_client` | Un accès de ce dossier porte la case « Caisse », qui suppose un dossier exonéré de TVA ou en franchise en base : décoche-la d'abord. | cabinet | `droitsAcces.ts` | Un accès de ce dossier porte la case « Caisse », qui suppose un dossier exonéré de TVA ou en franchise en base : décochez-la d'abord. |
| `lettrer_pieces` | `la_base_lit_le_plan_1` | Une des pièces est déjà lettrée à la main avec d'autres : défais d'abord ce lettrage. | cabinet | `lettrage.ts` | Une des pièces est déjà lettrée à la main avec d'autres : défaites d'abord ce lettrage. |
| `publier_prevision` | `previsions_publiees` | Une prévision est déjà publiée pour ce dossier : remplace-la. | cabinet | `previsionsPubliees.ts` | Une prévision est déjà publiée pour ce dossier : remplacez-la. |
| `publier_situation` | `situations_publiees` | Une situation est déjà publiée à cette date : remplace-la. | cabinet | `situationsPubliees.ts` | Une situation est déjà publiée à cette date : remplacez-la. |
| `qui_ecrit_la_caisse` | `caisse_du_client` | La saisie des espèces depuis ton espace suppose un dossier exonéré de TVA ou en franchise en base : ton cabinet tient ta caisse. | client | `caisse.ts` | aucune : le tutoiement est la règle du client |
| `rapprocher_cotisation` | `autres_impots_des_cotisations` | Ce mouvement est ignoré : remets-le d'abord à traiter. | cabinet | `sensDesReglesIgnorees.ts` | Ce mouvement est ignoré : remettez-le d'abord à traiter. |
| `rapprocher_cotisation` | `autres_impots_des_cotisations` | Ce mouvement est rapproché d'une pièce ou d'un emprunt, affecté à une catégorie, ventilé sur plusieurs comptes ou classé en virement personnel : annule d'abord ce classement. | cabinet | `affectationBanque.ts`, `compteDeBilan.ts`, `cotisationRapprochee.ts`, `echeanceEmprunt.ts`, `liquidationTva.ts`, `reglementGroupe.ts`, `ventilationBanque.ts` | Ce mouvement est rapproché d'une pièce ou d'un emprunt, affecté à une catégorie, ventilé sur plusieurs comptes ou classé en virement personnel : annulez d'abord ce classement. |
| `rapprocher_declaration_tva` | `jambe_de_banque_par_compte` | Ce mouvement est écrit sur le compte %, un compte de bilan : annule d'abord ce classement. | cabinet | — | Ce mouvement est écrit sur le compte %, un compte de bilan : annulez d'abord ce classement. |
| `rapprocher_echeance_emprunt` | `jambe_de_banque_par_compte` | Ce mouvement est rapproché d'une pièce ou d'une cotisation, affecté à une catégorie ou classé en virement personnel : annule d'abord ce classement. | cabinet | `affectationBanque.ts`, `compteDeBilan.ts`, `cotisationRapprochee.ts`, `echeanceEmprunt.ts`, `liquidationTva.ts`, `reglementGroupe.ts`, `ventilationBanque.ts` | Ce mouvement est rapproché d'une pièce ou d'une cotisation, affecté à une catégorie ou classé en virement personnel : annulez d'abord ce classement. |
| `refus_de_la_prevision` | `previsions_publiees` | Une prévision se publie le jour où elle est établie : recalcule-la. | cabinet | `previsionsPubliees.ts` | Une prévision se publie le jour où elle est établie : recalculez-la. |
| `regler_piece_par_la_caisse` | `paiement_par_la_caisse` | Ce paiement laisserait % € % sur cette pièce : sous l'écart où une pièce se dit réglée, son écriture ne s'équilibrerait pas. Le montant exact qui la règle est % de % € — ou corrige d'abord le montant de la pièce. | les deux | `paiementParLaCaisse.ts` | … — ou le montant de la pièce est à corriger d'abord. |
| `regler_piece_par_la_caisse` | `paiement_par_la_caisse` | Ce paiement ne règle pas exactement cette pièce : à quelques centimes près, son écriture ne s'équilibrerait pas. Vérifie le montant de tes espèces, ou demande à ton cabinet. | les deux | `paiementParLaCaisse.ts` | … : le montant des espèces est à vérifier, ou à faire corriger par le cabinet. |
| `regler_piece_par_la_caisse` | `paiement_par_la_caisse` | Cette pièce est l'exemplaire de la facture %, qui compte sa vente : enregistre l'encaissement en espèces de la facture. | les deux | `paiementParLaCaisse.ts` | … : l'encaissement en espèces est à enregistrer sur la facture. |
| `regler_piece_par_la_caisse` | `paiement_par_la_caisse` | Cette pièce n'est pas une pièce de ce dossier : relis ses pièces. | les deux | `banqueClient.ts`, `paiementParLaCaisse.ts` | … : les pièces sont à relire. |
| `regler_piece_par_la_caisse` | `paiement_par_la_caisse` | Les paiements de cette pièce par la caisse dépasseraient son montant : relis ses paiements. | les deux | `paiementParLaCaisse.ts` | … : ses paiements sont à relire. |
| `regler_piece_par_la_caisse` | `paiement_par_la_caisse` | Une note de frais est payée de ta poche ; payée par la caisse, c'est un achat : change d'abord son type. | les deux | `paiementParLaCaisse.ts` | Une note de frais est payée de la poche de l'exploitant ; … : son type est à changer d'abord. |
| `regler_pieces_par_mouvement` | `lignes_propres_au_mouvement` | Ce mouvement est rapproché d'une pièce, d'une cotisation ou d'un emprunt, affecté à une catégorie, ventilé ou classé en virement personnel : annule d'abord ce classement. | cabinet | `affectationBanque.ts`, `compteDeBilan.ts`, `cotisationRapprochee.ts`, `echeanceEmprunt.ts`, `liquidationTva.ts`, `reglementGroupe.ts`, `ventilationBanque.ts`, `virementPersonnel.ts` | Ce mouvement est rapproché d'une pièce, d'une cotisation ou d'un emprunt, affecté à une catégorie, ventilé ou classé en virement personnel : annulez d'abord ce classement. |
| `regler_pieces_par_mouvement` | `lignes_propres_au_mouvement` | La même pièce figure deux fois : réunis ses parts en une. | cabinet | `reglementGroupe.ts` | La même pièce figure deux fois : réunissez ses parts en une. |
| `regler_pieces_par_mouvement` | `lignes_propres_au_mouvement` | La pièce « % » n'a pas de montant lu : saisis-le avant de la régler avec d'autres. | cabinet | `reglementGroupe.ts` | La pièce « % » n'a pas de montant lu : saisissez-le avant de la régler avec d'autres. |
| `regler_seuil_du_chiffre_d_affaires` | `auteur_de_chaque_seuil` | Le seuil de baisse a changé depuis sa lecture : relis-le avant de l'enregistrer. | cabinet | `hausseDuChiffreDAffaires.ts` | Le seuil de baisse a changé depuis sa lecture : relisez-le avant de l'enregistrer. |
| `regler_seuil_du_chiffre_d_affaires` | `auteur_de_chaque_seuil` | Le seuil de hausse a changé depuis sa lecture : relis-le avant de l'enregistrer. | cabinet | `hausseDuChiffreDAffaires.ts` | Le seuil de hausse a changé depuis sa lecture : relisez-le avant de l'enregistrer. |
| `remplacer_operation_caisse`, `remplacer_paiement_par_la_caisse`, `retirer_operation_caisse` | `caisse_retrait_et_versement`, `correction_du_paiement_par_la_caisse` | Cette opération a été retirée ou remplacée depuis ta lecture : relis ta caisse. | les deux | `caisse.ts` | … depuis la lecture de la caisse : la caisse est à relire. |
| `remplacer_operation_caisse`, `remplacer_paiement_par_la_caisse`, `retirer_operation_caisse` | `caisse_retrait_et_versement`, `correction_du_paiement_par_la_caisse` | Cette opération a été saisie depuis un autre accès à ce dossier : demande à ton cabinet de la corriger. | client | `caisse.ts` | aucune : le tutoiement est la règle du client |
| `remplacer_operation_caisse`, `remplacer_paiement_par_la_caisse`, `retirer_operation_caisse` | `caisse_retrait_et_versement`, `correction_du_paiement_par_la_caisse` | Cette opération a été saisie par ton cabinet : demande-lui de la corriger. | client | `caisse.ts` | aucune : le tutoiement est la règle du client |
| `remplacer_operation_caisse`, `remplacer_paiement_par_la_caisse`, `retirer_operation_caisse` | `caisse_retrait_et_versement`, `correction_du_paiement_par_la_caisse` | Cette opération n'est pas dans la caisse de ce dossier : relis ta caisse. | les deux | `caisse.ts` | … : la caisse est à relire. |
| `repondre_a_la_demande` | `documents_et_demandes` | Ce fichier n'est pas un dépôt que tu as fait pour cette demande. | client | `documentsEtDemandes.ts` | aucune : le tutoiement est la règle du client |
| `repondre_a_la_demande` | `documents_et_demandes` | Cette demande est close : ton cabinet n'attend plus de réponse. | client | `ClientDemandes.tsx`, `documentsEtDemandes.ts` | aucune : le tutoiement est la règle du client |
| `texte_caisse_negative` | `caisse` | Ce paiement de %s € rendrait la caisse négative le %s (%s €) : saisis d'abord les recettes en espèces qui le précèdent ; si tu as payé de ta poche, ce n'est pas la caisse : c'est une note de frais. | les deux | `caisse.ts` | Ce paiement de %s € rendrait la caisse négative le %s (%s €) : les recettes en espèces qui le précèdent ; ce qui est payé de la poche de l'exploitant n'est pas la caisse : c'est une note de frais sont à saisir d'abord. |
| `texte_caisse_negative` | `caisse` | Ce prélèvement de %s € rendrait la caisse négative le %s (%s €) : saisis d'abord les recettes en espèces qui le précèdent. | les deux | `caisse.ts` | Ce prélèvement de %s € rendrait la caisse négative le %s (%s €) : les recettes en espèces qui le précèdent sont à saisir d'abord. |
| `texte_caisse_negative` | `caisse` | Ce versement de %s € rendrait la caisse négative le %s (%s €) : saisis d'abord les recettes en espèces qui le précèdent. | les deux | `caisse.ts` | Ce versement de %s € rendrait la caisse négative le %s (%s €) : les recettes en espèces qui le précèdent sont à saisir d'abord. |
| `texte_caisse_negative` | `caisse` | Ces espèces rendues, %s €, rendraient la caisse négative le %s (%s €) : saisis d'abord les recettes en espèces qui les précèdent. | les deux | `caisse.ts` | Ces espèces rendues, %s €, rendraient la caisse négative le %s (%s €) : les recettes en espèces qui les précèdent sont à saisir d'abord. |
| `texte_caisse_negative` | `caisse` | La caisse serait négative le %s (%s €) : saisis d'abord les recettes en espèces qui précèdent ce jour. | les deux | `caisse.ts` | La caisse serait négative le %s (%s €) : les recettes en espèces qui précèdent ce jour sont à saisir d'abord. |
| `texte_caisse_negative` | `caisse` | Retirer ce paiement de %s € rendrait la caisse négative le %s (%s €) : retire d'abord les sorties d'espèces qui le suivent. | les deux | `caisse.ts` | Retirer ce paiement de %s € rendrait la caisse négative le %s (%s €) : les sorties d'espèces qui le suivent sont à retirer d'abord. |
| `texte_caisse_negative` | `caisse` | Retirer ce retrait d'espèces de %s € pour la caisse rendrait la caisse négative le %s (%s €) : retire d'abord les sorties d'espèces qui le suivent. | les deux | `caisse.ts` | Retirer ce retrait d'espèces de %s € pour la caisse rendrait la caisse négative le %s (%s €) : les sorties d'espèces qui le suivent sont à retirer d'abord. |
| `texte_caisse_negative` | `caisse` | Retirer cet apport de %s € rendrait la caisse négative le %s (%s €) : retire d'abord les sorties d'espèces qui le suivent. | les deux | `caisse.ts` | Retirer cet apport de %s € rendrait la caisse négative le %s (%s €) : les sorties d'espèces qui le suivent sont à retirer d'abord. |
| `texte_caisse_negative` | `caisse` | Retirer cette recette de %s € rendrait la caisse négative le %s (%s €) : retire d'abord les sorties d'espèces qui la suivent. | les deux | `caisse.ts` | Retirer cette recette de %s € rendrait la caisse négative le %s (%s €) : les sorties d'espèces qui la suivent sont à retirer d'abord. |
| `texte_caisse_negative` | `caisse` | Retirer l'ouverture de la caisse, %s €, la rendrait négative le %s (%s €) : retire d'abord les sorties d'espèces qui la suivent. | les deux | `caisse.ts` | Retirer l'ouverture de la caisse, %s €, la rendrait négative le %s (%s €) : les sorties d'espèces qui la suivent sont à retirer d'abord. |
| `ventiler_mouvement_bancaire` | `jambe_de_banque_par_compte` | Ce mouvement est rapproché d'une pièce, d'une cotisation ou d'un emprunt, affecté à une catégorie ou classé en virement personnel : annule d'abord ce classement. | cabinet | `affectationBanque.ts`, `compteDeBilan.ts`, `cotisationRapprochee.ts`, `echeanceEmprunt.ts`, `liquidationTva.ts`, `reglementGroupe.ts`, `ventilationBanque.ts`, `virementPersonnel.ts` | Ce mouvement est rapproché d'une pièce, d'une cotisation ou d'un emprunt, affecté à une catégorie ou classé en virement personnel : annulez d'abord ce classement. |
| `ventiler_mouvement_bancaire` | `jambe_de_banque_par_compte` | Deux parts vont à la même catégorie, ou au compte du dirigeant : réunis-les en une. | cabinet | `ventilationBanque.ts` | Deux parts vont à la même catégorie, ou au compte du dirigeant : réunissez-les en une. |
| `ventiler_mouvement_bancaire` | `jambe_de_banque_par_compte` | Sur un dossier assujetti à la TVA, la part « % » est une recette : choisis son taux, ou « exonérée ». | cabinet | `ventilationBanque.ts` | Sur un dossier assujetti à la TVA, la part « % » est une recette : choisissez son taux, ou « exonérée ». |

Notes de lecture :

- Les deux fonctions d'aide : `texte_caisse_negative` (dix phrases, que `caisse.ts` redit sous le nom de la fonction) et
  `refus_de_la_prevision` (que `previsionsPubliees.ts` redit). Leurs refus se lèvent par `raise exception '%'`, que seul un relevé
  des littéraux (et non des `raise exception 'texte'`) voit.
- `garder_ecriture_de_caisse`, `garder_ecriture_paiement_personnel`, `garder_montants_a_la_validation`,
  `garder_signe_et_chronologie_a_la_validation` sont des déclencheurs : leur message est celui que l'écran lit quand l'écriture
  est refusée, sans la fonction d'aide d'un module.
- « Les deux » pour `garder_montants_a_la_validation` et `garder_signe_et_chronologie_a_la_validation` : le client « Ventes »
  valide ses propres factures (FACT2) ; « change son statut de TVA » est un geste que le client n'a pas, `statutTva.ts` le dit
  avant le clic en le réécrivant (« ton cabinet doit changer son statut de TVA »), la base non.

## 3. Ce qu'un lecteur peut lire brut

Brut = le texte de la base, sans le passage d'un module de `src/lib`.

1. **Aucun module ne le redit** (cinq refus) : `enregistrer_saisies_2035` (« relis les saisies »), `garder_ecriture_paiement_personnel`
   (« retire le paiement, puis déclare-le »), `garder_ecriture_de_caisse` (« retire l'opération, puis saisis-la »),
   `garder_montants_a_la_validation` (« change son statut de TVA ») et `rapprocher_declaration_tva` (« un compte de bilan :
   annule d'abord ce classement »). Le cabinet les lit tels quels ; `garder_ecriture_de_caisse` et `garder_montants_a_la_validation`
   atteignent aussi le client.
2. **Un module les redit, la base les redit aussi** : sur une course (un état que l'écran n'avait pas lu : « a changé depuis sa
   lecture », « déjà publiée »), ou un chemin que le module ne connaît pas, c'est le texte de la base que `messageErreur` rend.
   C'est le cas des 60 autres occurrences tutoyantes que le cabinet ou les deux lisent : la reprise doit donc changer la base ET le
   module en même temps, sans quoi le test qui les confronte (`caisse.test.ts`, `reglementGroupe.test.ts`, `ventilationBanque.test.ts`,
   `virementPersonnel.test.ts`, `lettrage.test.ts`, `echeanceEmprunt.test.ts`…) passe au rouge — c'est son rôle.
3. **Que le client lit** (16) : tutoyés à raison.

## 4. Libellés renommés à l'écran

Le test les compte à part (`RENOMMES`) : un refus neuf qui dirait « virement personnel », « Ignorer »/« ignoré » ou « (BNC, 2035) »
est une faute. LIB-Q2 a laissé les phrases de `src/lib` qui redisent un refus de la base telles quelles « la base les écrit ainsi (une
migration les changerait) » : c'est cette migration.

| Fonction(s) | Migration | Message | Libellé de l'écran |
|---|---|---|---|
| `retirer_virement_personnel` | `lignes_propres_au_mouvement` | Ce mouvement n'est pas classé en virement personnel. | « Mouvement personnel » (LIB-Q2) |
| `rapprocher_echeance_emprunt` | `jambe_de_banque_par_compte` | Ce mouvement est rapproché d'une pièce ou d'une cotisation, affecté à une catégorie ou classé en virement personnel : annule d'abord ce classement. | « Mouvement personnel » (LIB-Q2) |
| `ventiler_mouvement_bancaire` | `jambe_de_banque_par_compte` | Ce mouvement est rapproché d'une pièce, d'une cotisation ou d'un emprunt, affecté à une catégorie ou classé en virement personnel : annule d'abord ce classement. | « Mouvement personnel » (LIB-Q2) |
| `regler_pieces_par_mouvement` | `lignes_propres_au_mouvement` | Ce mouvement est rapproché d'une pièce, d'une cotisation ou d'un emprunt, affecté à une catégorie, ventilé ou classé en virement personnel : annule d'abord ce classement. | « Mouvement personnel » (LIB-Q2) |
| `affecter_mouvement_bancaire` | `jambe_de_banque_par_compte` | Ce mouvement est rapproché d'une pièce ou d'une échéance, ou classé en virement personnel : annule d'abord ce classement. | « Mouvement personnel » (LIB-Q2) |
| `rapprocher_cotisation` | `autres_impots_des_cotisations` | Ce mouvement est rapproché d'une pièce ou d'un emprunt, affecté à une catégorie, ventilé sur plusieurs comptes ou classé en virement personnel : annule d'abord ce classement. | « Mouvement personnel » (LIB-Q2) |
| `rapprocher_cotisation` | `autres_impots_des_cotisations` | Ce mouvement est ignoré : remets-le d'abord à traiter. | « Ne pas comptabiliser » (LIB-Q6) |
| `valider_exercice` | `codes_des_clients` | Des mouvements bancaires antérieurs à l'ouverture du dossier restent à traiter : les ignorer avant la validation. | « Ne pas comptabiliser » (LIB-Q6) |
| `refus_compte_de_bilan` | `le_468_sur_le_releve` | Les apports et les prélèvements du dirigeant passent par « Virement personnel », qui les écrit sur son compte (%s). | « Mouvement personnel » (LIB-Q2) |
| `refus_compte_de_bilan` | `le_468_sur_le_releve` | En comptabilité de trésorerie, un salaire, une cotisation ou un impôt payés sont des charges : range le paiement dans une catégorie. L'impôt sur le revenu de l'exploitant est un virement personnel. | « Mouvement personnel » (LIB-Q2) |
| `ecrire_mouvement_compte_bilan`, `rapprocher_declaration_tva` | `jambe_de_banque_par_compte` | Ce mouvement est rapproché d'une pièce, d'une cotisation ou d'un emprunt, affecté à une catégorie, ventilé sur plusieurs comptes ou classé en virement personnel : annule d'abord ce classement. | « Mouvement personnel » (LIB-Q2) |
| `associer_paiements_assurance_maladie` | `association_paiements_assurance_maladie` | Un mouvement écarté ou classé en virement personnel ne justifie pas un paiement de l'assurance maladie. | « Mouvement personnel » (LIB-Q2) |

`refus_compte_de_bilan` dit « Virement personnel » (la forme d'un bouton), les autres « virement personnel » (le classement) : le
nouveau mot est « mouvement personnel » aux écrans, « Prélèvement » ou « Apport de l'exploitant » selon le signe.
`valider_exercice` (« les ignorer avant la validation ») est le seul de ces refus sans pronom ni tutoiement : renommer son mot seul
n'en vaut pas le risque (§ 6).

## 5. Ce que coûterait une migration unique

- **34 fonctions remplacées** : 30 pour un refus qui tutoie, `retirer_virement_personnel`, `refus_compte_de_bilan`,
  `associer_paiements_assurance_maladie` et `valider_exercice` pour un libellé renommé seul. Pas une seule table, une seule
  policy, un seul droit ne bouge. Aucune destruction : des `create or replace function` (jamais de `drop`), donc `apply_migration`.
- **Empreinte de corps** : chaque fonction remplacée se reprend du corps EN PRODUCTION le jour du collage (REPET-Q2) ; la migration
  vérifie l'empreinte du corps qu'elle remplace (`remplacementsDesPreparees.test.ts`) et ne doit changer que les littéraux. 34
  corps à lire en production, 34 empreintes à garder en tête, dont `enregistrer_operation_caisse` (plus de 300 lignes) et `valider_exercice` : une recopie à la main est le risque
  principal. Voie sûre : engendrer la migration par substitution des seuls littéraux dans le corps de production, puis comparer
  corps remplacé et corps de production, hors littéraux, par un test (un défaut planté : un caractère changé hors littéral).
- **Préparées du tableau** (`outils/preparees/tableau.json`) qui remplacent les mêmes fonctions : `case_dossier_de_l_acces`
  (`changer_droits_acces`, « précise », avec sa case « Dossier ») et `validation_de_l_inventaire` (`valider_exercice`, avec quatre
  autres chantiers qui la remplacent aussi : les gardes allégées, INV3, LIA5, AFF3, EXD3). Les deux autres qui touchent ces mots :
  `exercices_du_dossier` (`changer_date_de_cloture`, « Relis-les. », une fonction NEUVE qui tutoie et que le test ne lit pas) et
  les quinze `retour/` qui restaurent un corps d'avant et rendraient l'ancien texte (`caisse_du_client`, `paiement_par_la_caisse`,
  `trois_cases_de_l_acces`, `sens_des_regles_ignorees`, `codes_des_clients`…) : un retour de l'une des anciennes migrations rend
  l'ancien texte ; ce ne sont pas des états que l'on rejoue, mais elles se relisent au collage.
- **Essais SQL qui citent ces messages** (`grep -rln` sur le texte, `supabase/essais/`) : **32 fichiers** — `affectation`,
  `associationPaiementsAssuranceMaladie`, `caisse`, `caisseSuppression`, `caseDossier`, `compteBilan`, `cotisationPersonnelle`,
  `cotisationRapprochee`, `documentsCabinet`, `droitsAcces`, `echeanceEmprunt`, `especesDuClientHorsDesReprises`,
  `hausseDuChiffreDAffaires`, `lettrageManuel`, `liquidationTva`, `montantsEtTauxALaValidation`, `parametresDesCotisations`,
  `pieceDUnPaiementDansSonDossier`, `previsionsPubliees`, `reglagesDExport`, `reglementGroupe`, `reglesAffectation`, `rls`,
  `saisies2035`, `saisies2035e`, `sensDesReglesIgnorees`, `signeEtChronologieALaValidation`, `situationsPubliees`,
  `troisCasesDeLAcces`, `validationExercice`, `ventilation`, `virementPersonnel` (`rls.sql` se rejoue ENTIER, empreinte comparée à sa
  copie : le changer se refait à l'identique dans la copie transmise ; `outils/leurre/banc.py` se rejoue après).
- **Code et tests** : 31 modules de `src/` portent ces phrases dans des chaînes (24 de `src/lib` qui les redisent avant le clic,
  dont `caisse.ts`, `reglementGroupe.ts`, `ventilationBanque.ts`, `virementPersonnel.ts`, `cotisationRapprochee.ts`, `lettrage.ts`,
  `echeanceEmprunt.ts`, `affectationBanque.ts`, `compteDeBilan.ts`, `liquidationTva.ts`, `paiementParLaCaisse.ts`,
  `sensDesReglesIgnorees.ts`, `situationsPubliees.ts`, `previsionsPubliees.ts`, `validationDeLaFacture.ts`, `caseDossier.ts`…, et
  `pages/ClientDemandes.tsx`), 31 fichiers de tests qui les confrontent à l'export, et deux fichiers de `outils/captures/` (le faux
  Supabase du banc). Le même lot change la base, ces modules et leurs tests : le premier qui diverge est rouge.
- **Après la migration** : les trois contrôles de l'export (dérive, socle, inventaire), `rls.sql` rejoué, les essais ci-dessus,
  `allerretour.py` si une Edge Function est touchée (aucune ne l'est). Retour arrière : la migration inverse (les corps d'avant) —
  les mêmes 34 fonctions.

## 6. Recommandation d'ordre

1. **Ne rien changer aujourd'hui.** Le test fige les 81 + 13 : un refus neuf qui tutoie est déjà une faute, l'exposition ne grandit pas.
2. **Une migration unique**, comme le cabinet l'a posé (VOUV-Q1), mais **après** les préparées qui remplacent les mêmes fonctions :
   d'abord `case_dossier_de_l_acces` (ou l'amender : « précisez »), puis le registre, qui part du corps de production de
   `changer_droits_acces`.
3. **Laisser `valider_exercice` hors de la migration** : cinq chantiers préparés la remplacent, son seul mot concerné (« les ignorer
   avant la validation ») n'est pas un tutoiement, et le texte renommé s'y glissera quand l'un de ces chantiers sera collé. Le test
   garde cette exception nommée (elle se retire d'elle-même, ou se laisse comptée).
4. **Les 16 refus du client ne bougent pas** ; la migration ne remplace donc que 33 fonctions si `valider_exercice` reste dehors,
   et `enregistrer_operation_caisse`, `retirer_operation_caisse`, `remplacer_operation_caisse`, `remplacer_paiement_par_la_caisse`
   gardent leurs branches client.
5. **Forme** : le cabinet seul, le vouvoiement (« annulez d'abord ce classement ») ; les deux, une forme sans pronom (« la caisse est à
   relire », « le taux est à choisir » : le style des refus déjà écrits, « est à choisir », « est à renseigner »). Jamais « votre
   cabinet » ni « ton cabinet » dans un refus que le cabinet lit.
6. **Preuve** : migration engendrée par substitution, corps comparés hors littéraux, `registreDesRefusDeLaBase.test.ts` dont les
   exceptions « à reprendre » tombent toutes (les 65 s'effacent, les 16 « client seul » restent), les essais ci-dessus rejoués, et le
   banc de la répétition des migrations préparées (`outils/preparees/banc.py`) refait avec elle en tête de la chaîne.
7. **Étendre le test aux préparées** (`supabase/preparees/`, hors `retour/`) avant leur collage : `changer_date_de_cloture`
   tutoie aujourd'hui, et un refus neuf d'une préparée est invisible tant qu'il n'est pas dans l'export.

## 7. Ce qui attend le cabinet

- VOUV-Q1 : la migration unique, plus tard, dans l'ordre du § 6 ; `valider_exercice` laissée dehors (point 3).
- Les 16 refus « client seul » restent tutoyés : à confirmer (ils sont tous levés par une branche client — le client y lit l'adresse
  de « ton cabinet »).
