# 69 — La facture déjà payée à son émission (MANQ2-Q1 (A))

Réponse du cabinet MANQ2-Q1 (A) : « une case cochée par celui qui valide, figée avec la facture ». Lot du 10/12/2026 : cette
conception, le module pur (`src/lib/factureDejaPayee.ts`, ses tests), la migration PRÉPARÉE n° 44
(`supabase/preparees/20261210180000_facture_deja_payee.sql`, son retour, son essai `supabase/essais/factureDejaPayee.sql`),
l'écran (le formulaire, l'aperçu, la copie en PDF) et la facture électronique (le bloc `factureCii` copié dans `superpdp-emit` et
`plateforme-agreee`), le tout derrière `FACTURE_DEJA_PAYEE_PREVUE` BAISSÉ et, dans les deux fonctions,
`FACTURE_DEJA_PAYEE_EN_BASE` à `false` (que `copiesFacturation.test.ts` lie au drapeau). Baissé : l'écran, l'en-tête envoyé et
la facture électronique d'hier, à l'octet (FactureFormModalDejaPayee, FactureApercuDejaPayee, pdfFactureFigee, factureCii).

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
  BT-115 = BT-112 − BT-113 + BT-114. Aucune source publique de la DGFiP ne dit ce que valent BT-113 et BT-115 sous B2, S2, M2 ;
  la documentation de Chorus Pro renvoie aux normes AFNOR, qui ne se lisent pas (décision du cabinet du 07/10/2026).

## 2. Ce que la case change, et ce qu'elle n'écrit pas

- **La facture électronique** : BT-23 = B2, S2 ou M2 selon la nature (`cadreDUneFactureDejaPayee`), au lieu de B1, S1, M1 ;
  rien d'autre (le XML d'une facture non cochée est celui d'hier, et celui d'une facture cochée n'en diffère que par BT-23,
  `factureCii.test.ts`). BT-113 et BT-115 restent ceux d'hier tant que MANQ2Q1-Q1 n'est pas tranchée.
- **L'aperçu et la copie en PDF** impriment « Facture déjà payée. » sous les totaux (MANQ2Q1-Q3).
- **Elle n'écrit ni encaissement, ni statut, ni écriture.** Le paiement d'une facture déjà payée s'enregistre au registre des
  encaissements comme celui de toute autre (`enregistrer_encaissement`) : c'est lui qui fait la 2035 en trésorerie, la TVA
  exigible d'une prestation de services, « À encaisser », les relances et le statut 212 que la plateforme transmet. Une case
  qui inventerait un encaissement en aurait inventé la date, le moyen et le montant.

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

Le retour RETIRE la colonne et sa contrainte : il se colle sur l'accord du cabinet, le drapeau et les constantes baissés et
redéployés d'abord, et sa garde de tête le refuse dès qu'une facture porte la case (la retirer l'effacerait).

## 5. Les questions au cabinet

- **MANQ2Q1-Q1 — Le montant payé et le net à payer d'une facture déjà payée.** (A) Ceux d'hier : BT-113 absent, BT-115 = le
  TTC. (B) BT-113 = le TTC et BT-115 = 0, comme EN 16931 les définit (BR-CO-16). Recommandation : **(B)**, éprouvée d'abord sur
  le bac à sable de Super PDP ; aucune source publique de la DGFiP ne le tranche, et un acheteur dont le logiciel lit BT-115
  pourrait payer deux fois une facture que le cadre dit payée. Le drapeau ne se lève pas avant la réponse.
- **MANQ2Q1-Q2 — La facture d'acompte.** (A) La case s'offre comme sur toute facture, jamais déduite de la date du versement
  (BT-9). (B) Cochée d'elle-même quand le versement précède la facture. Recommandation : **(A)** — rien ne se coche seul.
- **MANQ2Q1-Q3 — La mention imprimée.** (A) « Facture déjà payée. » sous les totaux de l'aperçu et du PDF. (B) Rien
  d'imprimé. Recommandation : **(A)** — la copie papier ne contredit pas la facture électronique.
- **MANQ2Q1-Q4 — L'échéance.** (A) La règle d'hier : une facture à une entreprise exige sa date d'échéance (C. com.,
  art. L441-9), que le cabinet pose au jour du paiement. (B) La date d'émission proposée, la case cochée. Recommandation :
  **(A)**.
- **MANQ2Q1-Q5 — Une facture déjà payée sans encaissement au registre.** Validée, elle reste « À encaisser », relançable, sans
  statut 212. (A) Une attention de la Vue d'ensemble et des préalables, sans rien refuser (un lot plus tard, sans migration).
  (B) Rien. Recommandation : **(A)**.
