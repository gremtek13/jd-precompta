# 68 — La remise par ligne d'une facture (MANQ2-Q3 (A))

Réponse du cabinet MANQ2-Q3 (A) : « une colonne de remise sur les lignes d'une facture, figée à la validation et transmise dans
la facture électronique (une migration) ». Lot du 08/12/2026 : cette conception, puis RL1 — le module pur
(`src/lib/remiseParLigne.ts`, ses tests, sa batterie jugée par la base) et la migration PRÉPARÉE n° 42
(`supabase/preparees/20261208120000_remises_des_lignes.sql`, son retour, son essai), derrière `REMISES_DES_LIGNES_PREVUES`
BAISSÉ. Le 09/12/2026, RL2 à RL5 branchés derrière le même drapeau, baissé (§ 8), le reste dû d'une relance et l'e-mail d'une
facture compris (RL5 bis). Le 10/12/2026, la 42 en production (311, collée, rangée sous
`supabase/schema/20261210100000_remises_des_lignes.sql`) et le drapeau levé ; restent de RL6 le redéploiement des trois fonctions, et RL7.

## 0. Ce qui existe aujourd'hui

- Une ligne de facture porte une quantité, un prix unitaire hors taxes et un taux (`facture_lignes`) ; son HT est
  `round(quantité × prix × 100)` centimes, sa TVA `round(HT × taux × 0,01)`, le demi éloigné de zéro, sur les décimaux exacts,
  deux fois : `calculerLigne` (`lib/montantsFacture.ts`, bloc copié dans trois Edge Functions) et `centimes_ligne_facture` (en
  base depuis le 02/11/2026), confrontés par une batterie de dix mille lignes (`montantsFactureBatterie.test.ts`).
- Une réduction s'écrit aujourd'hui en LIGNE de montant négatif (prix négatif). FAC-037 et FAC-060 (04/12/2026,
  `lib/remisesDeLaFacture.ts`) disent, sans refuser, une ligne négative que sa désignation ne nomme pas comme une réduction, ou
  à un taux qu'aucune ligne positive ne porte. La facture électronique la transmet en quantité négative au prix positif
  (`montantsDuDocument` de `lib/factureCii.ts`, la règle de `centimes_ligne_facture`).
- Ce qui manque : la remise attachée à SA ligne (« 10 % sur la prestation 2 »), imprimée sous elle, transmise comme remise de
  ligne de la norme (BG-27) et non comme une ligne de plus, figée avec la facture.

## 1. Les sources lues (le 08/12/2026)

- **CGI, ann. II, art. 242 nonies A, I-9°** : la facture porte « les rabais, remises, ristournes ou escomptes acquis et
  chiffrables lors de l'opération et directement liés à cette opération » ; I-8°, le prix unitaire hors taxes et le taux.
  Lu dans BOI-TVA-DECLA-30-20-20-20-20220119 (§ 60, qui cite les deux alinéas) ; § 260 : un rabais consenti APRÈS la facture
  passe par une note d'avoir qui cite la facture et dit « le montant hors taxes du rabais consenti ainsi que le montant de la
  TVA correspondante ».
- **CGI, art. 267, II** : les remises, rabais, ristournes et autres réductions de prix consenties directement aux clients ne
  sont pas comprises dans la base d'imposition — la TVA se calcule sur le HT APRÈS la remise.
- **C. com., art. L441-9, I** : la facture mentionne « toute réduction de prix acquise à la date de la vente ou de la prestation
  de services et directement liée à cette opération de vente ou de prestation de services, à l'exclusion des escomptes non
  prévus sur la facture ».
- **EN 16931-1 et ses artefacts de validation** (CEN/TC 434, version 1.3.16, commit `b6c9e06a59812fb1a83585da40923b3678a649ad`,
  téléchargés hors du dépôt) : BG-27 « INVOICE LINE ALLOWANCES » — BT-136 le montant (obligatoire), BT-137 la base et BT-138 le
  pourcentage (facultatifs), BT-139 le motif en texte, BT-140 le code du motif (UNCL 5189 : 41, 42, 60, 62 à 68, 70, 71, 88,
  95, 100, 102 à 105) ; BT-131, le montant net de la ligne, quantité × prix net, moins les remises de ligne, plus les charges
  de ligne ; BT-146 à BT-148, le prix net, la remise SUR LE PRIX et le prix brut (un autre mécanisme, § 3). Règles : BR-41 (une
  remise de ligne a son montant), BR-42 et BR-CO-23 (un motif, un code ou les deux), BR-CO-07 (code et texte disent la même
  raison ; sa liaison CII est `true()`, non vérifiée), BR-DEC-24 et BR-DEC-25 (deux décimales au plus pour BT-136 et BT-137),
  BR-24 (chaque ligne a son net), BR-27 (le prix net n'est pas négatif), BR-CO-10 (la somme des nets fait BT-106), BR-S-08 et
  BR-E-08 (la base d'un taux est la somme des NETS de ses lignes). Syntaxe CII D16B :
  `ram:IncludedSupplyChainTradeLineItem/ram:SpecifiedLineTradeSettlement/ram:SpecifiedTradeAllowanceCharge`, avec
  `ram:ChargeIndicator/udt:Indicator` à `false`, `ram:ActualAmount`, `ram:ReasonCode`, `ram:Reason`, entre
  `ram:BillingSpecifiedPeriod` et `ram:SpecifiedTradeSettlementLineMonetarySummation` (l'ordre du schéma).
- Les normes AFNOR XP Z12-012, Z12-013 et Z12-014 ne sont PAS lues (décision du cabinet du 07/10/2026).

## 2. Ce qui est sûr

1. La remise se chiffre et s'imprime sur la facture, rattachée à l'opération (I-9° ; L441-9) ; la TVA porte sur le HT remisé
   (art. 267, II).
2. La norme la transmet en remise de ligne (BG-27), son montant en BT-136, positif, en deux décimales au plus ; le net de la
   ligne (BT-131) est le brut moins la remise ; la base de chaque taux, la somme des nets.
3. Une remise consentie APRÈS la facture n'est pas une remise de ligne : elle passe par un avoir (BOI § 260) — ce que
   l'application fait déjà.
4. Une facture validée est figée (la base, `garder_lignes_facture_validee`, fige TOUTES les colonnes de ses lignes) : une
   colonne neuve de `facture_lignes` est figée d'elle-même, sans garde de plus.

## 3. Le choix : un montant en centimes et un motif, sur la ligne

**La forme retenue** : deux colonnes nullables de `facture_lignes`, `remise_centimes bigint` (strictement positif, dans le SENS
DU DOCUMENT : il réduit le HT de la ligne tel que la facture ou l'avoir l'imprime) et `remise_motif text` (un à cent
caractères, sans blanc au bout), nulles ensemble ou posées ensemble. Le HT net de la ligne vaut le HT brut moins la remise ; sa
TVA, `round(net × taux × 0,01)`. Une ligne sans remise se calcule EXACTEMENT comme hier : même fonction, mêmes centimes, même
facture électronique à l'octet.

**Écartés, et pourquoi** :
- *un pourcentage en base* (BT-138) : le montant s'en déduirait par un arrondi de plus, à recopier à l'identique dans
  l'application, la base et la facture électronique, et BT-136 resterait obligatoire ; le montant EST ce que la facture
  imprime et transmet. Le pourcentage reste une aide de saisie : l'écran calcule le montant, le montre avant le clic, et
  n'envoie que lui (RL-Q1) ;
- *la remise sur le prix* (BT-147, prix brut et prix net) : elle remise l'UNITÉ, à six décimales et plus, et ne dit pas la
  remise de l'opération que demande I-9° ; un prix net arrondi ferait d'une remise de 10 % sur 3 × 33,33 € une autre somme
  que 10 % de la ligne ;
- *une ligne négative de plus* (l'état d'hier) : elle reste admise et dite par FAC-037/060 (RL-Q6), mais ne s'attache à
  aucune ligne, et un taux mal choisi la rend fausse ;
- *une table à part* (plusieurs remises par ligne, comme BG-27 le permet) : aucun usage du cabinet ne le demande ; une remise
  par ligne, un motif ; plusieurs se cumulent en une, le motif les nomme ;
- *un code UNCL 5189 obligatoire* : la liste est faite pour l'échange inter-entreprises (« Bonus for works ahead of schedule »,
  « Due to military status »…) ; un praticien écrit son motif. Le texte suffit à BR-42 ; un code pourra s'ajouter en colonne
  facultative sans rien casser (RL-Q2).

**Le signe** : la remise est positive dans le sens du document, comme BT-136. Une facture stocke ses lignes en quantités
positives, un avoir en quantités négatives (`avoirQuiPart`) : dans les deux, le brut « dans le sens du document » (celui de
`centimes_ligne_facture`, l'avoir relu en positif) est positif, et la remise s'en retranche. Une remise ne se porte que sur
une ligne dont ce brut est POSITIF (jamais sur une ligne de réduction ni une ligne à zéro), et ne dépasse pas ce brut : le net
va de zéro (la ligne offerte) au brut. Dans le sens enregistré, le HT d'une ligne d'avoir remisée vaut −(brut − remise).

## 4. La base (préparée n° 42, `remises_des_lignes`)

- **Les colonnes et leurs contraintes** : `facture_lignes_remise_positive` (> 0), `facture_lignes_remise_et_son_motif` (posés
  ensemble), `facture_lignes_remise_motif_forme` (1 à 100 caractères, sans blanc au bout — la règle de la référence).
- **`centimes_ligne_remisee(quantité, prix, taux, avoir, remise)`**, immuable : le calcul de `centimes_ligne_facture`, puis la
  remise retranchée et la TVA refaite sur le net ; sans remise, la réponse de `centimes_ligne_facture` elle-même.
- **`montants_par_taux_facture` remplacée** : chaque ligne par `centimes_ligne_remisee`. Elle nourrit
  `montants_par_taux_du_document` (inchangée : une facture reprise garde son calcul, ses lignes n'ont pas de remise), et par
  elle `calcul_vente_facturee`, `citer_piece_de_facture_reprise`, `ecritures_attendues_de_la_periode`,
  `enregistrer_encaissement`, `garder_plancher_d_une_piece_citee`, `garder_recu_d_une_piece_citee` et `reprise_de_la_facture` :
  les plafonds d'encaissement, les écritures d'une vente facturée, la CA3 tirée des ventes et la recomposition comptent le NET
  sans autre changement.
- **`garder_montants_a_la_validation` remplacée** : l'en-tête se compare à la somme des lignes remisées (FACT2-Q1) ; le refus du
  taux (FACT2-Q2) et ses mots inchangés.
- **`enregistrer_facture` remplacée** : (a) la forme de `remise_centimes` (un entier JSON de 1 à 9 × 10¹⁵) et de
  `remise_motif` (une chaîne, posés ensemble) jugée avec l'unité, la référence et la nature (A7), avant toute écriture, sous le
  numéro de la ligne ; (b) les deux colonnes insérées avec la ligne ; (c) le motif lu par le refus d'un IBAN (A7-Q3), après la
  référence de la ligne ; (d) le brouillon d'un acompte, dont les lignes ne se retouchent pas, compare aussi la remise. Le reste
  à l'identique, refus et ordre compris.
- **La garde `garder_remises_des_lignes`** (`facture_lignes_remises`, BEFORE INSERT OR UPDATE, `security definer`, que personne
  n'exécute ; la porte `_acces_avant_les_gardes` est déjà sur la table) : pour TOUT auteur, une remise ne se porte ni sur une
  ligne qui reprend un acompte, ni sur une facture d'acompte, une facture tirée d'un devis ou leurs avoirs (RL-Q3), ni sur une
  facture reprise de l'ancien logiciel ; et seulement sur une ligne au brut positif, dont elle ne dépasse pas le brut. Son nom la
  range après les gardes du gel (`facture_lignes_figees…`) et de l'acompte : une ligne figée se dit figée d'abord. Elle ne se
  déclenche que sur une ligne qui porte une remise (`when`), et rejuge une ligne remisée qui change. Ce qu'elle lit de la facture
  ne change pas sous la ligne — le type et la facture d'origine (`garder_factures_validees`), la marque d'acompte
  (`garder_marque_d_acompte`), le statut de reprise (`garder_factures_reprises`) ; le lien d'un devis ne s'insère que par la
  restauration (`devis_factures_restauration`) — : aucune relecture à la validation n'y ajouterait rien.
- **Ce qui ne change pas** : `centimes_ligne_facture`, `montants_par_taux_du_document`, les fonctions du devis et de l'acompte
  (`enregistrer_devis`, `facturer_devis`, `facturer_acompte_devis`, `acompte_refus_de_la_finale_laissee`), `importer_factures`,
  `facturer_honoraires` : aucune de leurs lignes ne porte de remise. Aucune policy, aucun droit ouvert : la lecture du client
  « Ventes » (`facture_lignes_lecture_ventes`) voit les deux colonnes comme les autres.
- **La garde de tête** : déjà en base, refus ; sinon l'empreinte des trois corps remplacés (`a5e2f40e…`, `848fa225…`,
  `acd8f135…`) et de ceux qu'elle suppose (`centimes_ligne_facture`, `montants_par_taux_du_document`, la porte, le gel des
  lignes, la garde des reprises), les déclencheurs du gel et de la porte.
- **À coller** : le corps d'`enregistrer_facture` porte le mot qui retire (le remplacement de ses lignes) — l'outil la retient.
- **Le retour** : il rend les trois corps d'hier et retire la garde, la fonction et les deux colonnes — À COLLER, et seulement
  si aucune ligne ne porte de remise (sa garde de tête le refuse sinon, éprouvé) : retirer une colonne remplie perdrait la remise
  d'une facture figée. Sa garde de tête vérifie aussi l'empreinte des cinq corps de la 42, sa fin celle des trois corps rendus.

## 5. L'ordre de collage avec les autres préparées

- Aucune préparée ne cite ce que la 42 crée, et la 42 ne suppose aucune préparée (« après » vide, `tableau.json`).
- **e7a** (`facture_internationale`, préparée, « refusée » depuis REPET-Q1) remplace aussi `enregistrer_facture` : elle se
  reprendra sur le corps EN PRODUCTION le jour de son collage — celui de la 42 si la 42 passe avant (sa garde de tête le
  refuse sinon, `remplacementsDesPreparees.test.ts`).
- Les chantiers qui remplacent `valider_exercice` (INV3, LIA5, AFF3, EXD3) ne touchent aucune des fonctions de la 42.

## 6. Les autres domaines (ce que chaque lot branchera)

| Domaine | Effet de la remise | Lot |
|---|---|---|
| Calcul d'une ligne (`calculerLigne`, `calculerTotaux`) | le net et sa TVA par `centimesDeLaLigneRemisee` ; sans remise, à l'identique | RL1 (module), RL3 |
| Formulaire (`FactureFormModal`) | une colonne « Remise » : montant ou pourcentage (aide), motif obligatoire ; refus dits avant le clic, aux mots de la base | RL3 |
| Avoir (`FactureAvoirModal`, `avoirQuiPart`) | la ligne créditée en entier reprend sa remise ; en partie, la remise se saisit (RL-Q4) | RL3 |
| Aperçu, impression, PDF figé (`FactureApercu`, `pdfFactureFigee`) | sous la ligne : « Remise — motif : − x € », le net en colonne HT (RL-Q5) | RL3 |
| Facture électronique (`factureCii`, ses copies dans `superpdp-emit`, `plateforme-agreee`, `send-email`) | BG-27 par ligne remisée, BT-131 le net ; validée par l'outil officiel, une ligne sans remise à l'octet | RL4 |
| Devis, acompte, facture finale | refusé par la base jusqu'à RL7 | RL7 |
| Ventes facturées, écritures, CA3, e-reporting, recomposition (`ventesFacturees`, `ecrituresVentesFactureesLecture`, `ereportingLecture`) | le net par la base (`montants_par_taux_facture`) ; les lectures TypeScript qui recalculent les lignes passent par le module | RL5 |
| Relances, analyse du client, encaissements à l'écran (`relances`, `analyseClient`, `EncaissementsFactureModal`) | l'en-tête (déjà net) ; une relecture par ligne passe par le module | RL5 |
| Import des factures reprises | aucune remise : le HT importé est déjà net (RL-Q7) | — |
| Sauvegarde, restauration (`sauvegarde.ts`, `restauration.sql`, `types.ts`) | les deux colonnes lues avec la ligne (`*`), facultatives dans le type, une sauvegarde d'avant se restaure | RL2 |
| Mise en production | la 42 collée, son essai et `rls.sql` rejoués, le drapeau levé dans le même commit que RL2 à RL4 | RL6 |

Une facture SANS remise ne change en rien : mêmes centimes, même en-tête, même PDF, même facture électronique, mêmes
écritures — prouvé par la batterie (§ 7) et, à RL4, par l'empreinte des exemples fictifs.

## 7. Ce qui est écrit et prouvé (RL1)

- `src/lib/remiseParLigne.ts` : `REMISES_DES_LIGNES_PREVUES` (baissé), `centimesDeLaLigneRemisee` (la jumelle de
  `centimes_ligne_remisee`), `montantsEnregistres` (le HT et la TVA d'une ligne dans le sens enregistré, celui de l'en-tête),
  `totauxRemises` (l'en-tête que `garder_montants_a_la_validation` attend), `refusDeLaRemise` (les refus de la base, dans son
  ordre et sous ses mots), sans appelant.
- La batterie (`src/test/batterieDesRemises.ts`) : des milliers de lignes de factures et d'avoirs, sans remise et remisées
  — jusqu'au brut entier, au centime, aux TVA où l'arrondi décide —, jugées par `centimes_ligne_remisee` sur une copie de
  réplique munie de la 42 (`supabase/essais/batterieDesRemises.mjs`) ; `remiseParLigneBatterie.test.ts` fige l'empreinte de la
  base et exige que le module la rende, et que toute ligne sans remise rende la réponse de `centimes_ligne_facture`.
- La 42, son retour, son essai (`supabase/essais/remisesDesLignes.sql`) et sa ligne au tableau du banc
  (`outils/preparees/tableau.json`) : rejoués sur une copie de réplique égale à la production (307) — la 42 s'applique et une
  seconde fois se refuse ; l'essai rend 62 verdicts justes (49, et 13 mutations qui mordent), ne laisse rien, et sans elle ne dit
  que son contrôle « EN ATTENTE » ; la batterie, 10 000 lignes, aucun écart ; le banc des préparées, seule puis en chaîne
  (quatorze préparées), « JUSTE », `rls.sql` sans faute, chaque retour rendant la signature d'avant ; le banc du leurre,
  `remisesDesLignes` et `factures` « SÛR » ; `restauration.sql`, la 42 appliquée et une ligne remisée semée sur `test` par
  `enregistrer_facture`, « IDENTIQUE » (128 tables, 23 lignes) : le plan d'aujourd'hui restaure déjà les deux colonnes. Le récit
  dans HISTORIQUE.md, « 08/12/2026 — RL1 : LA REMISE PAR LIGNE, LE MODULE ET LA PRÉPARÉE 42 ».

## 8. Les lots

- **RL1** (fait le 08/12/2026) : § 7.
- **RL2** (fait le 09/12/2026) : les types (`FactureLigne.remise_centimes`, `remise_motif`, facultatifs), les lectures qui listent leurs colonnes, la
  sauvegarde et `restauration.sql`, derrière le drapeau. La sauvegarde lit la ligne par `*` et RL1 l'a vue restaurer une ligne
  remisée à l'identique : rien n'y change ; chaque lecture de lignes ne nomme la colonne que le drapeau levé, et une ligne rendue
  sans elle rend la lecture incomplète (`lectureAvecSaRemise`).
- **RL3** (fait le 09/12/2026) : le formulaire, l'avoir, l'aperçu et le PDF figé ; `calculerTotaux` remplacé par `totauxRemises` là où une ligne peut
  porter une remise ; les refus dits avant le clic. Le formulaire n'offre la colonne ni sur un acompte ni sur une finale — une
  facture tirée d'un devis sans acompte en est une, par son lien de `devis_factures` au rôle « finale » — et le dit, aux mots de la
  base (`REMISE_HORS_DE_LA_CHAINE_D_UN_DEVIS`, RL5 bis). Le motif d'une
  remise se juge comme un texte imprimé (aucun IBAN, au rang 3 de la ligne, comme la préparée).
- **RL4** (fait le 09/12/2026) : la facture électronique (BG-27, BT-131) dans le bloc copié et ses trois copies, validée par les instruments
  officiels (`outils/facturation/valider.mjs`), les Edge Functions redéployées après la levée.
- **RL5** (fait le 09/12/2026) : les lectures TypeScript qui recalculent une ligne (ventes facturées,
  e-reporting, écritures, analyse, encaissements à l'écran), par `montantsNetsDuDocument` (`montantsDuDocument` lui-même sans
  remise). RL5 bis : le reste dû d'une relance (`resteDuDeLaFacture`, copié dans `send-email`) et le HT par ligne de l'e-mail
  d'une facture comptent le net par le bloc `remiseParLigne` copié, sous `REMISES_DES_LIGNES_EN_BASE` baissé (les colonnes de
  remise jamais lues) ; le jugement du CII avant le clic (`TransmissionFactureModal`) lit la remise, le drapeau levé.
- **RL6** : la mise en production (le collage, l'essai, `rls.sql`, les trois contrôles de l'export, le drapeau levé).
  Fait le 10/12/2026 sauf le redéploiement : la 42 collée par le cabinet (311, `20261210100000_remises_des_lignes`, RL-migration (A), md5
  `3c1e5895…` égal à la ligne d'historique), son fichier rangé dans `supabase/schema/`, `REMISES_DES_LIGNES_PREVUES` et
  `REMISES_DES_LIGNES_EN_BASE` des trois fonctions levés, la dérive et l'inventaire de l'export égaux à la production. Reste :
  `send-email`, `superpdp-emit` et `plateforme-agreee` redéployées avec leur constante levée (la session principale, après la fusion).
- **RL7** (après le MVP) : la remise sur un devis, reprise par son acompte et sa facture finale.

## 9. Les questions au cabinet

Tranchées par le cabinet le 08/12/2026, toutes à la recommandation (A) : le montant seul se garde, le pourcentage n'est qu'une
aide (Q1) ; le motif en texte libre, obligatoire (Q2) ; aucune remise sur un devis pour l'instant (Q3) ; l'avoir reprend la
remise entière, au prorata montré et modifiable s'il crédite en partie (Q4) ; une ligne « Remise » imprimée sous la ligne (Q5) ;
les lignes négatives restent admises, avec leur avertissement (Q6) ; aucune remise à l'import des factures reprises (Q7).

- **RL-Q1 — Montant ou pourcentage ?** Contexte : la norme exige le montant (BT-136) ; le pourcentage (BT-138) est facultatif.
  (A) Le montant en centimes, seul gardé ; le pourcentage, une aide de saisie dont l'écran montre le montant avant le clic.
  (B) Garder aussi le pourcentage saisi, pour l'imprimer et le transmettre (BT-137, BT-138). (C) Le pourcentage seul.
  Recommandation : (A) — aucun arrondi caché ; (B) s'ajoute plus tard sans rien changer.
- **RL-Q2 — Le motif : texte libre ou liste fermée ?** (A) Texte libre obligatoire (BT-139), aucun code. (B) Texte libre et un
  code UNCL 5189 facultatif. (C) Une liste fermée de codes. Recommandation : (A).
- **RL-Q3 — La remise sur un devis, son acompte et sa facture finale ?** (A) Refusée par la base jusqu'à RL7, après le MVP.
  (B) Tout de suite. Recommandation : (A) — l'acompte se calcule du devis, et la finale le reprend ligne à ligne : la remise
  doit naître sur le devis.
- **RL-Q4 — L'avoir d'une ligne remisée ?** (A) Créditée en entier, la ligne reprend sa remise ; en partie, l'écran propose la
  remise au prorata de la quantité, arrondie au centime et MONTRÉE, modifiable. (B) La remise toujours ressaisie. (C) Jamais de
  remise sur un avoir. Recommandation : (A).
- **RL-Q5 — L'impression** : (A) sous la ligne, « Remise (motif) : − x € », la colonne HT portant le net. (B) Deux colonnes
  « Remise » et « Net HT ». Recommandation : (A), qui tient sur un téléphone.
- **RL-Q6 — Les lignes négatives d'hier ?** (A) Toujours admises, dites par FAC-037/060 (une remise de fin de facture, sans
  ligne à laquelle s'attacher). (B) Refusées dès la levée. Recommandation : (A).
- **RL-Q7 — L'import des factures reprises ?** (A) Aucune remise : le HT de l'ancien logiciel est déjà net. (B) Lire une
  colonne de remise du fichier. Recommandation : (A).
