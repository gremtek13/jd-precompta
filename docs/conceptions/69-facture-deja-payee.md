# 69 — La facture déjà payée à son émission (MANQ2-Q1 (A))

Réponse du cabinet MANQ2-Q1 (A) : « une case cochée par celui qui valide, figée avec la facture ». Lot du 10/12/2026 : cette
conception, le module pur (`src/lib/factureDejaPayee.ts`, ses tests), la migration n° 44, préparée ce jour-là, collée par le
cabinet le 14/12/2026 après la 45 (317 ; `supabase/schema/20261212090200_facture_deja_payee.sql`, son retour, son essai
`supabase/essais/factureDejaPayee.sql`),
l'écran (le formulaire, l'aperçu, la copie en PDF) et la facture électronique (le bloc `factureCii` copié dans `superpdp-emit` et
`plateforme-agreee`), le tout derrière `FACTURE_DEJA_PAYEE_PREVUE` BAISSÉ et, dans les deux fonctions,
`FACTURE_DEJA_PAYEE_EN_BASE` à `false` (que `copiesFacturation.test.ts` lie au drapeau). Baissé : l'écran, l'en-tête envoyé et
la facture électronique d'hier, à l'octet (FactureFormModalDejaPayee, FactureApercuDejaPayee, pdfFactureFigee, factureCii).

Lot du 13/12/2026 : les cinq réponses du cabinet du 12/12/2026 (§ 5) — le montant payé et le net à payer dans le générateur et
ses deux copies, l'exemple `figee-deja-payee` jugé par les instruments officiels, la phrase et la confirmation de la case,
l'attention de la Vue d'ensemble et des préalables (`src/lib/dejaPayeesSansEncaissement.ts`, sa lecture à part) —, toujours
derrière les mêmes drapeaux baissés. Aucune réponse ne touche la base : la n° 44 ne change pas d'une ligne.

## 1. Les sources lues

- **DGFiP, spécifications externes de la facturation électronique, v3.2** (archive du 30/04/2026, SHA-256 `cd8f6e81…`, lue
  hors du dépôt) : l'annexe 1 (v1.2) porte en **BT-23** le « Type de processus métier (cadre de facturation) »
  (`/rsm:CrossIndustryInvoice/rsm:ExchangedDocumentContext/ram:BusinessProcessSpecifiedDocumentContextParameter/ram:ID`) ;
  la **règle G1.02** de l'annexe 7 (v1.9) en donne les valeurs : B1, S1, M1 (la facture déposée), **B2 « Dépôt d'une facture
  de bien déjà payée », S2 « … de prestation de service déjà payée », M2 « … double déjà payée »**, B4, S4, M4 (« facture
  définitive (après acompte) »), S5, S6, B7, S7. G1.02 est la seule règle de l'annexe qui nomme B2, S2 ou M2 ; aucune ne les
  refuse avec le type 386 (la facture d'acompte) ; G1.60 refuse B4, S4 et M4 avec 386, 500 et 503.
- **Le dossier général v3.2, § 3.6.4** : le statut 212 « Encaissée » est obligatoire pour une prestation de services dont la
  TVA est exigible à l'encaissement (CGI, art. 269, 2-c, et 290 A) ; rien n'en dispense une facture B2, S2 ou M2. Les § 3.7.4
  et 3.7.6 (données de paiement, note 119 : les prestations de services seules, hors autoliquidation et option pour les débits).
- **EN 16931-1** : BT-113 « Paid amount » (la somme déjà payée), BT-115 « Amount due for payment », et **BR-CO-16** :
  BT-115 = BT-112 − BT-113 + BT-114 ; **BR-CO-25** n'exige l'échéance (BT-9) ou les conditions de paiement (BT-20) que d'un
  net à payer positif. Aucune source publique de la DGFiP ne dit ce que valent BT-113 et BT-115 sous B2, S2, M2 ; la
  documentation de Chorus Pro renvoie aux normes AFNOR, qui ne se lisent pas (décision du cabinet du 07/10/2026).
- **Les instruments officiels de la Commission** (artefacts EN 16931 `validation-1.3.16`, commit `b6c9e06a…`, Saxon-HE
  9.9.1-8, hors du dépôt ; `outils/facturation/valider.mjs`) : l'exemple `figee-deja-payee` (S2, BT-112 = 540,00, BT-113 =
  540,00, BT-115 = 0,00) passe le schéma CII D16B et les règles EN 16931 sans erreur ni avertissement (`valides.json`, avec les
  seize autres). Muté le 13/12/2026, hors du dépôt : BT-115 laissé au TTC, ou BT-113 à 500,00, lèvent BR-CO-16 ; BT-113 écrit
  après BT-115 est refusé par le schéma (`TradeSettlementHeaderMonetarySummationType` ordonne BT-112, BT-113, BT-115).

## 2. Ce que la case change, et ce qu'elle n'écrit pas

- **La facture électronique** : BT-23 = B2, S2 ou M2 selon la nature (`cadreDUneFactureDejaPayee`), au lieu de B1, S1, M1 ;
  le montant déjà payé (BT-113, `ram:TotalPrepaidAmount`) égal au TTC et le net à payer (BT-115) à zéro (MANQ2Q1-Q1 (B)) ;
  rien d'autre — le XML d'une facture non cochée est celui d'hier, et celui d'une facture cochée n'en diffère que par ces trois
  éléments (`factureCii.test.ts`, qui le dérive du XML d'hier ; l'exemple `figee-deja-payee`), dans `src/lib/factureCii.ts` et
  ses deux copies (`copiesFacturation.test.ts`). Le générateur garde son refus d'une facture sans échéance (MANQ2Q1-Q4 (A)).
- **La phrase sous la case** le dit avant le clic : le cadre, le montant payé égal au TTC et le net à payer à zéro, aucun
  encaissement écrit, l'échéance saisie comme sur toute facture, au jour du paiement ; la confirmation de la validation redit le
  cadre et le net à payer à zéro.
- **L'aperçu et la copie en PDF** impriment « Facture déjà payée. » sous les totaux (MANQ2Q1-Q3).
- **Elle n'écrit ni encaissement, ni statut, ni écriture.** Le paiement d'une facture déjà payée s'enregistre au registre des
  encaissements comme celui de toute autre (`enregistrer_encaissement`) : c'est lui qui fait la 2035 en trésorerie, la TVA
  exigible d'une prestation de services, « À encaisser », les relances et le statut 212 que la plateforme transmet. Une case
  qui inventerait un encaissement en aurait inventé la date, le moyen et le montant.
- **Une facture cochée que le registre ne solde pas** (MANQ2Q1-Q5 (A)) se dit — une attention de la Vue d'ensemble
  (`factures-deja-payees-sans-encaissement`, au cycle des recettes de la Révision) et un avertissement des préalables de la
  validation, jamais un refus, menant à l'onglet Factures. Le jugement est celui de la pastille « À encaisser » de l'onglet
  (ses avoirs validés déduits), sur sa lecture même (`lireLesVentesDuDossier`, une fois par la Révision, qui la partage) :
  « À encaisser » ou « Encaissée en partie » se dit, « Encaissée » se tait. Muette sur une lecture partielle, et sur une facture
  datée du dernier exercice validé ou d'avant (le paiement, qui précède l'émission, en est daté aussi) ; le drapeau baissé, sans
  un appel. Une facture datée d'après se dit dans tout exercice ouvert : payée le 28 décembre, émise le 5 janvier, son paiement
  est de l'exercice qu'on valide.

## 3. Qui la coche, où elle s'offre

- **Celui qui valide** — le cabinet, ou le client qui porte la case « Ventes » —, par `enregistrer_facture` seule, sous la clé
  `deja_payee` (vrai ou faux ; absente, un brouillon garde la sienne et une facture neuve la prend fausse : le formulaire d'hier
  ne l'envoie pas). La garde du gel (`garder_factures_validees`) la fige avec la facture validée, sans garde de plus.
- **Une facture**, jamais un **avoir** : refusé par la fonction, et par la contrainte `factures_emises_deja_payee_d_une_facture`
  pour toute écriture directe ; l'avoir d'une facture déjà payée ne la recopie pas.
- **La facture d'acompte** la porte (le type 386 avec S2 : un acompte payé à son émission, MANQ2Q1-Q2).
- **La facture finale qui reprend un acompte** ne la porte pas : elle part sous B4, S4 ou M4, et aucun cadre ne dit à la fois
  « après acompte » et « déjà payée » (G1.02). Refus de la fonction à chaque enregistrement ; l'écran ne l'offre pas.
- `facturer_devis`, `facturer_acompte_devis`, `facturer_honoraires` et `importer_factures` créent leurs factures sans elle.
- La sauvegarde la porte sans rien changer (la colonne suit sa table) ; une sauvegarde d'avant la restaure fausse.

## 4. La levée, et le retour

La n° 44 se COLLE (le corps d'`enregistrer_facture` porte le mot qui retire les lignes d'un brouillon), APRÈS la n° 45
(`date_d_emission_exigee`, DATEEM, 12/12/2026), dont elle reprend le corps d'`enregistrer_facture` (md5 `96f33f30…`) : la 45
remplace la même fonction, et un texte de migration ne pose qu'un corps ; tant que la 45 n'est pas en base, sa garde de tête
refuse en le disant. e7a, qui remplace aussi `enregistrer_facture`, se reprendra sur son corps si elle passe après. Dans
l'ordre : la 45, puis la migration (sa garde de tête vérifie les deux corps qu'elle remplace ou suppose, md5 `96f33f30…` et
`d79a5f95…`, et refuse celui de production d'avant la 45, `07cc68ea…`), les trois contrôles de l'export et l'essai ; son
retour rend le corps que la 45 pose, et précède celui de la 45 ; puis, dans un même commit, le fichier rangé dans l'export,
le drapeau et les deux constantes levés ; les deux fonctions redéployées à ce commit AVANT la mise en ligne de l'écran (sinon une facture cochée partirait sous
S1 sans le dire). Une fonction redéployée avant la migration lirait une colonne absente : jamais dans cet ordre.

**L'essai sur le bac à sable de Super PDP précède la levée** (MANQ2Q1-Q1 (B)) : le drapeau ne se lève en production qu'une
facture cochée acceptée par la plateforme, sous S2, BT-113 au TTC et BT-115 à zéro. La session ne peut pas le faire
(l'environnement n'atteint pas `api.superpdp.tech`). Proposé (MANQ2Q1-Q6) : la 45 puis la 44 collées ; les deux fonctions
redéployées depuis un commit de BRANCHE où le drapeau et les deux constantes sont levés, l'écran de production (publié de `main`)
restant baissé — sans effet sur les autres factures, qui ne portent pas la case et partent comme hier ; la case posée par le
cabinet, dans l'éditeur SQL, sur un BROUILLON d'un dossier d'essai relié au bac à sable (une mise à jour de cette seule ligne,
par son identifiant), validé par l'écran (la clé absente, le brouillon garde la sienne) puis émis ; le statut relevé et le
journal (`query_logs`) lus. Acceptée : le commit fusionné, l'écran levé. Rejetée ou avertie : les fonctions redéployées au
commit de `main`, et MANQ2Q1-Q1 rouverte.

**Fait le 14/12/2026** : la 45 puis la 44 collées par le cabinet (316, 317), le fichier rangé dans l'export, les trois contrôles
égaux au dépôt, l'essai juste sur une copie de la réplique portée à 317. Le drapeau et les deux constantes restent BAISSÉS : la
colonne est en base, fausse pour toute facture ; aucun écran ne l'offre ni ne la coche, aucune fonction ne la transmet, jusqu'à
l'essai du bac à sable (MANQ2Q1-Q6, ouverte).

Le retour RETIRE la colonne et sa contrainte : il se colle sur l'accord du cabinet, le drapeau et les constantes baissés et
redéployés d'abord, et sa garde de tête le refuse dès qu'une facture porte la case (la retirer l'effacerait).

## 5. Les questions au cabinet

Les cinq premières, tranchées par le cabinet le 12/12/2026 (ses réponses mot pour mot), écrites le 13/12/2026 :

- **MANQ2Q1-Q1 — Le montant payé et le net à payer d'une facture déjà payée.** (A) Ceux d'hier : BT-113 absent, BT-115 = le
  TTC. (B) BT-113 = le TTC et BT-115 = 0, comme EN 16931 les définit (BR-CO-16). Recommandation : (B), éprouvée d'abord sur le
  bac à sable de Super PDP. **Réponse : « (B) Montant payé = le TTC, net à payer = 0, après un essai sur le bac à sable de
  Super PDP ».** Écrite dans le générateur et ses deux copies (§ 2) ; le drapeau reste baissé jusqu'à l'essai (§ 4).
- **MANQ2Q1-Q2 — La facture d'acompte.** (A) La case s'offre comme sur toute facture, jamais déduite de la date du versement
  (BT-9). (B) Cochée d'elle-même quand le versement précède la facture. Recommandation : (A). **Réponse : « (A) La case s'offre
  comme sur toute facture, jamais cochée d'elle-même ».** Déjà écrite au lot du 10/12/2026 (`caseDejaPayeeOfferte`, la case
  lue de la facture, jamais posée par l'écran).
- **MANQ2Q1-Q3 — La mention imprimée.** (A) « Facture déjà payée. » sous les totaux de l'aperçu et du PDF. (B) Rien
  d'imprimé. Recommandation : (A). **Réponse : « (A) Imprimer « Facture déjà payée. » sous les totaux ».** Déjà écrite
  (`MENTION_DE_LA_FACTURE_DEJA_PAYEE`, l'aperçu et le PDF).
- **MANQ2Q1-Q4 — L'échéance.** (A) La règle d'hier : une facture à une entreprise exige sa date d'échéance (C. com.,
  art. L441-9), que le cabinet pose au jour du paiement. (B) La date d'émission proposée, la case cochée. Recommandation :
  (A). **Réponse : « (A) La règle d'aujourd'hui : la date se saisit, au jour du paiement ».** Aucune règle ne change ; la phrase
  sous la case le dit.
- **MANQ2Q1-Q5 — Une facture déjà payée sans encaissement au registre.** Validée, elle reste « À encaisser », relançable, sans
  statut 212. (A) Une attention de la Vue d'ensemble et des préalables, sans rien refuser. (B) Rien. Recommandation : (A).
  **Réponse : « (A) Une attention dans la Vue d'ensemble et avant la validation, sans rien refuser ».** Écrite (§ 2), sans
  migration.

Ouvertes le 13/12/2026 :

- **MANQ2Q1-Q6 — Le chemin de l'essai sur le bac à sable.** (A) Le chemin du § 4 : les fonctions redéployées depuis une
  branche où drapeau et constantes sont levés, l'écran de production baissé, la case posée par l'éditeur SQL sur un brouillon
  d'un dossier d'essai. (B) Tout lever en production et faire l'essai le jour même, tout rebaisser sur un refus.
  Recommandation : **(A)** — aucune facture réelle ne peut partir cochée avant que la plateforme ait accepté la forme.
- **MANQ2Q1-Q7 — La relance d'une facture dite déjà payée.** Sans son paiement au registre, elle se relance comme toute
  facture, et l'e-mail dit qu'elle « n'a pas encore été entièrement réglée », contre la mention qu'elle imprime. (A) La fenêtre
  de la relance le dit avant le clic, sans rien refuser. (B) Rien de plus que l'attention. Recommandation : **(A)**, un lot
  d'écran sans migration.
