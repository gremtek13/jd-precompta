import type { ModeComptable } from './types'
import type { PlanComptable } from './planComptable'

// LES CYCLES DE LA RÉVISION (ligne 41, étape R2 ; conception du 09/10/2026, HISTORIQUE.md, « LA RÉVISION DES COMPTES :
// LA CONCEPTION », § 2.1, 2.2 et 4.2). Un module PUR : il range ; il ne lit rien et ne décide rien.
//
// On révise par COMPTE pour les soldes de bilan et par CYCLE pour le travail et la revue (§ 3.2). Ce module dit à quel
// cycle appartient un compte, quels cycles un dossier a, et dans quel cycle se rangent les contrôles que l'application
// fait déjà — la Checklist et les préalables de la validation : l'écran de la révision (étape R3) ne les refait pas, il
// les montre dans le cycle qu'ils concernent (§ 4.2).
//
// LE RANGEMENT EST TOTAL SUR LES CLASSES 1 À 7, PAR PRÉFIXE : tout compte a un cycle, et un sous-compte que le cabinet
// ouvrirait tombe dans le cycle de son compte (ligne 43, le plan comptable personnalisable). Un compte hors de ces classes
// n'en a pas : la validation le refuse déjà (`report-hors-classes`). `revisionCycles.test.ts` éprouve la totalité sur
// tout compte de un à six chiffres, sur ceux que lib/comptes.ts nomme et sur ceux des catégories et des natures relevés
// en base.

// LES ONZE CYCLES, dans l'ordre de l'écran. Leurs codes sont ceux de la conception (§ 3.3), que l'étape R4 écrira dans
// la contrainte de `revision_conclusions.cycle` : les changer ici seulement ferait refuser une conclusion par la base.
export const CYCLES_DE_REVISION = [
  'tresorerie', 'recettes', 'depenses', 'immobilisations', 'emprunts', 'social', 'tva', 'capitaux', 'tiers', 'stocks',
  'ensemble',
] as const
export type CycleRevision = (typeof CYCLES_DE_REVISION)[number]

export interface DescriptionDuCycle {
  libelle: string
  // Pour quels dossiers le cycle existe, en une phrase (§ 2.1, colonne « Dossiers »).
  dossiers: string
  // Pourquoi la révision n'y couvre pas encore tout, quand c'est le cas (§ 2.1 et § 5.4) : le cycle s'affiche, ses
  // soldes se décident en citant des pièces, mais l'application n'en tient pas le détail.
  nonCouvert: string | null
}

export const DESCRIPTION_DES_CYCLES: Readonly<Record<CycleRevision, DescriptionDuCycle>> = {
  tresorerie: { libelle: 'Trésorerie', dossiers: 'Tous les dossiers.', nonCouvert: null },
  recettes: { libelle: 'Recettes', dossiers: 'Tous les dossiers.', nonCouvert: null },
  depenses: { libelle: 'Dépenses', dossiers: 'Tous les dossiers.', nonCouvert: null },
  immobilisations: {
    libelle: 'Immobilisations et amortissements',
    dossiers: 'Un dossier dont le registre des immobilisations n’est pas vide, ou qui porte un compte de ce cycle.',
    nonCouvert: null,
  },
  emprunts: { libelle: 'Emprunts', dossiers: 'Un dossier qui a un emprunt, ou qui porte un compte de ce cycle.', nonCouvert: null },
  social: { libelle: 'Social', dossiers: 'Tous les dossiers.', nonCouvert: null },
  tva: { libelle: 'TVA', dossiers: 'Un dossier redevable, ou qui porte un compte de ce cycle.', nonCouvert: null },
  capitaux: { libelle: 'Exploitant et capitaux', dossiers: 'Tous les dossiers.', nonCouvert: null },
  tiers: {
    libelle: 'Tiers',
    dossiers: 'Un dossier tenu en engagement, ou qui porte un compte de ce cycle.',
    nonCouvert: 'La justification par compte auxiliaire et le dénouement des comptes de tiers ne sont pas encore tenus : '
      + 'un solde de ce cycle se justifie en citant ses pièces.',
  },
  stocks: {
    libelle: 'Stocks',
    dossiers: 'Un dossier qui porte un compte de ce cycle.',
    nonCouvert: 'Les stocks ne sont pas tenus dans l’application : un solde de ce cycle se justifie en citant ses pièces.',
  },
  ensemble: { libelle: 'Ensemble', dossiers: 'Tous les dossiers.', nonCouvert: null },
}

// LE RANGEMENT D'UN COMPTE, par le plus long préfixe connu (§ 2.1). Les exceptions d'abord, plus longues que la règle
// de leur classe :
//   - les comptes des intérêts et de l'assurance d'un emprunt (661100 et 616800 sous le plan par défaut), vont avec
//     l'emprunt (le 164) ;
//   - ceux des arrondis de la CA3 (658000 et 758000 sous le plan par défaut ; lib/liquidationTva.ts), vont à la TVA. Ces
//     quatre-là sont les comptes de leur RÔLE dans le plan du dossier (ligne 43, étape PC3 ; conception, § 2.4) : sous un
//     plan réglé, le compte par défaut retomberait dans sa classe. Un compte ne dit pas QUI l'a
//     écrit : la catégorie commune qui écrit au 758000 (relevé en base le 09/10/2026) y va aussi. Seule la revue
//     analytique (étape R5) lit les comptes de résultat ; elle séparera l'arrondi par sa SOURCE — l'écriture de
//     liquidation porte sa déclaration —, pas par son compte ;
//   - 404, la dette d'un bien immobilisé, va au registre ; 467, le compte du dirigeant en engagement, à l'exploitant ;
//   - 64, les charges de personnel et les cotisations personnelles de l'exploitant (646), au social, avec 42 et 43 : la
//     conception y range le personnel « plus tard, phase 5 », et un rangement total ne peut pas attendre ;
//   - 681, 675 et 775 — dotations, valeur des éléments cédés, produits des cessions — au registre ;
//   - 603 et 713, les variations de stocks, aux stocks.
// Puis les comptes à deux chiffres des classes 1 et 4, puis la classe. Les classes 6 et 7 vont aux dépenses et aux
// recettes, 68 et 69 compris hors 681 : le tableau de la conception ne les nomme pas, et un rangement total ne laisse
// aucun compte sans cycle.
// Une `Map`, pas un objet : on y cherche une tranche de n'importe quel compte, et un objet répondrait aussi de ce qu'il
// hérite.
const CYCLE_PAR_PREFIXE_HORS_PLAN: ReadonlyMap<string, CycleRevision> = new Map(Object.entries<CycleRevision>({
  '404': 'immobilisations', '467': 'capitaux', '681': 'immobilisations', '675': 'immobilisations',
  '775': 'immobilisations', '603': 'stocks', '713': 'stocks',
  '16': 'emprunts', '17': 'emprunts',
  '40': 'tiers', '41': 'tiers', '42': 'social', '43': 'social', '44': 'tva', '45': 'capitaux', '46': 'tiers',
  '47': 'tiers', '48': 'tiers', '49': 'tiers', '64': 'social',
  '1': 'capitaux', '2': 'immobilisations', '3': 'stocks', '4': 'tiers', '5': 'tresorerie', '6': 'depenses',
  '7': 'recettes',
}))

// Les quatre exceptions que le plan du dossier nomme, avant celles qui ne tiennent qu'au PCG : un compte de rôle a six
// chiffres (`FORME_COMPTE_DE_ROLE`), le plus long des préfixes, et il est cherché le premier, comme hier.
// Calculés une fois par plan : la révision range chaque compte de bilan, la revue chaque écriture de l'exercice.
const PREFIXES_PAR_PLAN = new WeakMap<PlanComptable, { prefixes: ReadonlyMap<string, CycleRevision>; longueurs: number[] }>()
function cycleParPrefixe(plan: PlanComptable): { prefixes: ReadonlyMap<string, CycleRevision>; longueurs: number[] } {
  const connu = PREFIXES_PAR_PLAN.get(plan)
  if (connu) return connu
  const prefixes = new Map<string, CycleRevision>([
    [plan.interets_emprunt, 'emprunts'], [plan.assurance_emprunt, 'emprunts'],
    [plan.arrondi_charge, 'tva'], [plan.arrondi_produit, 'tva'],
    ...CYCLE_PAR_PREFIXE_HORS_PLAN,
  ])
  const longueurs = [...new Set([...prefixes.keys()].map((p) => p.length))].sort((a, b) => b - a)
  const calcule = { prefixes, longueurs }
  PREFIXES_PAR_PLAN.set(plan, calcule)
  return calcule
}

/** Le cycle d'un compte, nul hors des classes 1 à 7, sous le plan du dossier (sans valeur par défaut). */
export function cycleDuCompte(compte: string, plan: PlanComptable): CycleRevision | null {
  const { prefixes, longueurs } = cycleParPrefixe(plan)
  // Le plus long préfixe d'abord. Un compte plus court qu'un préfixe s'y tranche tout entier, et n'y trouve que lui-même,
  // comme à sa propre longueur ; hors des classes 1 à 7, aucun préfixe ne se trouve.
  for (const longueur of longueurs) {
    const cycle = prefixes.get(compte.slice(0, longueur))
    if (cycle !== undefined) return cycle
  }
  return null
}

// LES CYCLES D'UN DOSSIER (§ 2.1, colonne « Dossiers »), dans l'ordre de l'écran. Un cycle existe quand le dossier le
// demande — un registre, un emprunt, la TVA d'un redevable, l'engagement —, QUAND L'EXERCICE PORTE UN COMPTE DE BILAN
// QUI S'Y RANGE — un solde ne doit jamais se trouver dans une carte que l'écran ne montre pas —, OU QUAND UN CONTRÔLE
// EXISTANT S'Y RANGE ET A QUELQUE CHOSE À DIRE : « statut de TVA à préciser » concerne justement un dossier que rien ne
// dit redevable, et la facture du véhicule de société, un registre encore vide. Les comptes de RÉSULTAT n'ouvrent rien :
// la révision par compte ne porte que sur les soldes de bilan (§ 3.2), et le 758000 d'une catégorie ouvrirait sinon une
// carte TVA vide sur un dossier non redevable. Les stocks n'existent que par leurs comptes.
export interface DossierPourLesCycles {
  mode: ModeComptable
  assujettiTva: boolean
  nbBiens: number
  nbEmprunts: number
  // Les comptes de bilan que l'exercice porte : ceux de ses soldes, et ceux de ses décisions.
  comptesDeBilan: readonly string[]
  // Les cycles des contrôles qui ont quelque chose à dire (`controlesParCycle`).
  cyclesDesControles: readonly CycleRevision[]
  // Le plan du dossier, qui range ses comptes de rôle (`cycleDuCompte`).
  plan: PlanComptable
}

export function cyclesDuDossier(d: DossierPourLesCycles): CycleRevision[] {
  const portes = new Set([...d.comptesDeBilan.map((compte) => cycleDuCompte(compte, d.plan)), ...d.cyclesDesControles])
  return CYCLES_DE_REVISION.filter((cycle) => {
    if (portes.has(cycle)) return true
    switch (cycle) {
      case 'immobilisations': return d.nbBiens > 0
      case 'emprunts': return d.nbEmprunts > 0
      case 'tva': return d.assujettiTva
      case 'tiers': return d.mode === 'engagement'
      case 'stocks': return false
      default: return true
    }
  })
}

// ── Les contrôles existants, rangés par cycle ─────────────────────────────────────────────────────────────────────

// LE CYCLE DE CHAQUE CONTRÔLE QUE L'APPLICATION FAIT DÉJÀ : les points de la Checklist (pages/dossier/ChecklistTab.tsx,
// ses points à traiter et ses documents attendus) et les préalables de la validation (lib/prealablesValidation.ts),
// par leur identifiant. `revisionCycles.test.ts` lit les deux sources et refuse un identifiant qui ne figure ni ici ni
// dans `CONTROLES_HORS_CYCLE` — la discipline de `POINTS_DE_LA_CHECKLIST_ECARTES` : un contrôle ajouté demain doit dire
// de quel cycle il est —, et un identifiant d'ici qui n'existe plus.
//
// Un contrôle va au cycle où le cabinet le lit en révisant (§ 2.2) : ce que le relevé affirme à la trésorerie, ce qu'une
// pièce porte aux dépenses — les recettes n'ont de pièces propres que leurs ventes —, l'ordre des exercices, la
// numérotation et la concordance à l'ensemble. Deux écarts au § 2.2, tirés du code :
//   - « montant-suspect » (une pièce validée dont le montant n'est nulle part au relevé) : le § 2.2 le cite sous les
//     recettes, mais `piecesMontantIntrouvableEnBanque` lit TOUTES les pièces validées, dépenses comprises, ses deux
//     causes sont un relevé incomplet ou un montant faux, et la Checklist l'envoie à la banque : trésorerie ;
//   - « piste-rompue » réunit sous un seul nombre l'écriture sans justificatif et l'écriture de banque sans mouvement,
//     dont le § 2.2 range la seconde à la trésorerie : il reste à l'ensemble, avec la piste d'audit.
// Un seul cas dépend du modèle du dossier : « sans contrepartie » est en trésorerie une écriture qui attend son
// mouvement, en engagement une facture sans règlement, une créance ou une dette.
export const CYCLE_DES_CONTROLES: Readonly<Record<string, CycleRevision | Readonly<Record<ModeComptable, CycleRevision>>>> = {
  // La trésorerie : le relevé, ses mouvements et ce qu'ils écrivent.
  'releve-incoherent': 'tresorerie',
  // RELEVE-Q1 : deux relevés qui ne se suivent pas — le solde de clôture de l'un n'est pas l'ouverture du suivant.
  'releves-en-rupture': 'tresorerie',
  // REL-BQ1-Q4 (A) : un relevé contrôlé dont un mouvement de sa période a changé depuis son import.
  'releves-qui-ne-tiennent-plus': 'tresorerie',
  // Et le même relevé, retenu à la validation de son exercice (VALID-RELEVE-Q1, derrière son drapeau baissé).
  'releves-qui-ne-tiennent-plus-retenus': 'tresorerie',
  // Et celui que rien ne répare d'ici, dit en avertissement (VALID-RELEVE-Q2 (A), préparée sous le même drapeau baissé).
  'releves-qui-ne-tiennent-plus-sans-geste': 'tresorerie',
  'releves-inconnus': 'tresorerie',
  // Le compte de banque confronté au relevé du 31 décembre, et la banque d'un dossier ouvert sans balance reprise alors que
  // son premier relevé part d'un solde (MVPD7-Q2) : ce que le relevé affirme, face au 512.
  'banque-au-releve': 'tresorerie',
  // Et le même écart, retenu quand le relevé contrôlé qui finit le 31 décembre le prouve (VALID-BANQUE-Q1, levé le 19/12/2026).
  'banque-au-releve-retenue': 'tresorerie',
  'ouverture-sans-reprise': 'tresorerie',
  // L'ouverture de la banque éclatée entre les comptes bancaires (MCB5, sixième partie) : la trésorerie de chaque compte.
  'ouverture-a-eclater': 'tresorerie',
  // Le solde d'ouverture d'un compte bancaire ajouté (BANQUE-NEUF-Q1 (A), conception 72) : la banque de ce compte, face à son relevé.
  'soldes-d-ouverture-a-reprendre': 'tresorerie',
  // Et celle de l'exercice suivant, que la validation figerait sans remède (MCBR-Q2 (A)) : le relevé du 31 décembre de chaque compte.
  'ouverture-suivante-retenue': 'tresorerie',
  // Et le 512 du principal partagé au 31 décembre avec un second compte (MCBR2-Q2 (A)) : les relevés de ce jour, face à ce 512.
  'banque-partagee-retenue': 'tresorerie',
  'mouvements-a-traiter': 'tresorerie',
  'lignes-non-rapprochees': 'tresorerie',
  // La note de frais de l'exploitant rapprochée de son remboursement, en trésorerie (conception 58, § 2.1) : un mouvement à reclasser.
  'notes-de-frais-rapprochees': 'tresorerie',
  // Le justificatif d'une note de frais rangé sous un autre type que celui de la note (L3-Q3 (A)) : une dépense à reprendre.
  'justificatifs-de-notes-a-ranger': 'depenses',
  // Un mouvement du relevé que des encaissements de factures réservent, à classer (étape VF5f) : ce que le relevé porte.
  'mouvements-reserves': 'tresorerie',
  'mouvements-ignores': 'tresorerie',
  // Les chèques du relevé passés dans les premiers jours de janvier (BNC-027, BNC-136) : ce que le relevé date, face au 31 décembre.
  'cheques-du-passage-d-annee': 'tresorerie',
  // Un mouvement du relevé au montant peu courant pour le dossier (OEC9Q2-Q1 (A)).
  'montants-inhabituels': 'tresorerie',
  // Une amende classée en charge (BNC-048) : un classement de charge à revoir, au cycle des dépenses.
  'amendes-en-charge': 'depenses',
  // L'indemnité journalière comptée en recette, peut-être celle d'une affection de longue durée (NOT-075) : le cycle des recettes.
  'indemnites-journalieres-a-verifier': 'recettes',
  // Une indemnité journalière probable rangée en gains divers, hors de DB (IJ-GAINS-Q1 (A)) : le cycle des recettes.
  'indemnites-journalieres-en-gains-divers': 'recettes',
  // Un terrain que le registre amortit (AMT-003).
  'terrains-amortis': 'immobilisations',
  // Une durée d'amortissement écartée de plus de 20 % de celle de sa nature (AMT-009, IMMO5-Q1).
  'durees-ecartees-de-leur-nature': 'immobilisations',
  // Une assurance-vie classée en charge (BNC-066) : un classement de charge à revoir, au cycle des dépenses.
  'assurances-vie-en-charge': 'depenses',
  'assurances-vie-a-confirmer': 'depenses',
  'impots-personnels-en-charge': 'depenses',
  // Une pièce de location qui porte une part dans une année au véhicule loué aux frais réels (VEHLOC-Q1 (B)) : au cycle des dépenses.
  'loyers-de-vehicules-avec-une-part': 'depenses',
  // Un achat rangé en petit outillage au-delà de 500 € HT (BNC-064) : un bien à inscrire au registre, au cycle des immobilisations.
  'petit-outillage-au-dela-du-seuil': 'immobilisations',
  // Un bien mis en service avant son acquisition, un bien inscrit pour 500 € ou moins (comparaison n° 4) : le registre relu.
  'mise-en-service-avant-l-acquisition': 'immobilisations',
  'bien-inscrit-sous-le-seuil': 'immobilisations',
  // La taxe sur les salaires d'un dossier exonéré de TVA qui verse des salaires (TS-001 à TS-003) : les salaires, au cycle social.
  'taxe-sur-les-salaires-a-examiner': 'social',
  // Un exercice écrit et non validé au-delà du délai de clôture (comparaison n° 7, PCG-104) : la tenue de l'ensemble.
  'exercices-a-clore': 'ensemble',
  'rapproches-sans-objet': 'tresorerie',
  // Un mouvement rapproché dont l'écriture de banque manque au brouillon (BANQUE-SANSCONTRE-Q1 (A)) : ce que le relevé porte.
  'rapproches-sans-contrepartie': 'tresorerie',
  // Un mouvement rapproché de la facture d'un bien repris, payé après l'ouverture : rien ne s'en écrit au 512 (relecture de la 75).
  'biens-repris-payes-apres-l-ouverture': 'tresorerie',
  // Et le même, retenu quand le geste qui écrit le paiement de sa dette reprise s'offre (BIENREPRIS-Q1 (C), drapeau baissé).
  'biens-repris-payes-apres-l-ouverture-retenus': 'tresorerie',
  // Et ce que les mouvements ont payé de la dette reprise, hors de celle que la balance reprise porte (la borne rejugée de la 131).
  'paiements-hors-de-la-dette-reprise': 'tresorerie',
  'ventilations-incoherentes': 'tresorerie',
  'reglements-groupes-incoherents': 'tresorerie',
  'affectes-perimes': 'tresorerie',
  'ventiles-perimes': 'tresorerie',
  'comptes-de-bilan-perimes': 'tresorerie',
  'montant-suspect': 'tresorerie',
  'sans-contrepartie': { tresorerie: 'tresorerie', engagement: 'tiers' },
  // La caisse (ligne 26.6, étape C3b) : le compte 53 est de la trésorerie, et ce qui l'écrit — une opération dont l'écriture
  // ne suit plus, une caisse négative, un versement d'espèces rangé en recette qui en compte les espèces deux fois.
  'caisse-a-reprendre': 'tresorerie',
  'caisse-negative': 'tresorerie',
  // La caisse d'un dossier redevable de la TVA : le logiciel de caisse certifié ou attesté (ERP-001, 04/12/2026).
  'caisse-d-un-dossier-redevable': 'tresorerie',
  'versements-especes-en-recette': 'tresorerie',
  // Le mouvement d'avant l'ouverture classé sur la caisse (étape C9b) : le 53 compté deux fois.
  'caisse-mouvements-avant-ouverture': 'tresorerie',
  // Le paiement par la caisse que sa pièce contredit depuis — un type ou un montant changé (la relecture du 01/11/2026) : ce
  // que le 53 paie, et son écriture qui ne s'équilibrerait plus.
  'caisse-paiements-a-retirer': 'tresorerie',
  // Les relevés attendus de chaque exercice (« Relevés bancaires AAAA »).
  banque: 'tresorerie',
  // Les recettes : les ventes que l'application émet, et le taux d'une recette du relevé.
  'recettes-affectees-assujetti': 'recettes',
  'ventes-en-double': 'recettes',
  'jumelles-incoherentes': 'recettes',
  // La pièce de vente à désigner exemplaire de sa facture, et la vente déclarée hors des factures dont le montant est celui
  // d'une facture source (étape VF6e) : ce qui relie une recette à la facture qui la compte.
  'exemplaires-a-designer': 'recettes',
  'ventes-hors-factures-a-verifier': 'recettes',
  // Un encaissement de facture qui attend son mouvement (étape VF5f) : le registre des ventes, que le relevé confirme.
  'encaissements-sans-mouvement': 'recettes',
  // Les paiements de l'assurance maladie (NOE6) : ce que le paiement importé justifie et contrôle des crédits de la recette.
  'assurance-maladie-credits-sans-paiement': 'recettes',
  'assurance-maladie-credits-hors-des-imports': 'recettes',
  'assurance-maladie-paiements-sans-credit': 'recettes',
  'assurance-maladie-associations-a-revoir': 'recettes',
  'assurance-maladie-exercices-en-ecart': 'recettes',
  // Les préalables de la validation d'un dossier basculé (étape VF7c) : un chèque, une carte ou un effet en cours au 511, et
  // une vente facturée qui n'est pas écrite à jour — le registre des ventes et ce qu'il écrit.
  'encaissements-en-cours': 'recettes',
  'ventes-facturees-a-ecrire': 'recettes',
  // Une recette en espèces dont le jour a changé depuis sa saisie (CAISSE-Q2) : ce que la recette compte, face aux espèces des
  // factures de son jour.
  'recettes-de-caisse-a-revoir': 'recettes',
  // La pièce de vente citée pour original par une facture reprise (étape A8c4) : son reste est réglé par le registre de sa
  // facture, ce qui relie une recette à la facture qui la compte.
  'reglee-par-sa-facture-reprise': 'recettes',
  // La facture dite déjà payée à son émission sans son paiement au registre des encaissements (MANQ2Q1-Q5 (A)) : le registre des
  // ventes, comme l'encaissement qui attend son mouvement.
  'factures-deja-payees-sans-encaissement': 'recettes',
  // Les dépenses : les pièces, leurs écritures, leurs postes.
  'pieces-a-valider': 'depenses',
  // La pièce à valider qu'un paiement par la caisse cite (la relecture du 01/11/2026) : une pièce, comme celles d'au-dessus.
  'pieces-a-valider-payees-par-la-caisse': 'depenses',
  'pieces-sans-date': 'depenses',
  'date-impossible': 'depenses',
  'sans-categorie': 'depenses',
  'comptes-manquants': 'depenses',
  // VALID-RAPP-Q4 (A) : en engagement, la pièce validée de l'exercice dont la catégorie est sans compte, retenue.
  'comptes-manquants-retenus': 'depenses',
  'postes-manquants': 'depenses',
  // Un compte de charge ou de produit sur plusieurs lignes de la 2035 (conception 58, § 1.3) : le poste des catégories, comme
  // celui qui manque.
  'comptes-sur-plusieurs-postes': 'depenses',
  'sans-tva': 'depenses',
  'tva-impossible': 'depenses',
  'devise-non-convertie': 'depenses',
  'confiance-basse': 'depenses',
  // Un PDF reçu par e-mail sans lecture automatique (RECEP2-Q1b (A)) : une pièce à valider, comme celle d'au-dessus.
  'pdf-non-lus-recus-par-email': 'depenses',
  'mois-en-double': 'depenses',
  'doublon-texte': 'depenses',
  // Le même achat entré deux fois, probablement (D1 de la relecture du 04/11/2026) : la Vue d'ensemble et la validation.
  'doublons-probables': 'depenses',
  // La pièce validée sans empreinte de fichier (INAL12-Q2) : la Vue d'ensemble et la validation, en attention.
  'pieces-sans-empreinte': 'depenses',
  'doublons-inconnus': 'depenses',
  'ecritures-a-generer': 'depenses',
  // La pièce validée qu'aucun paiement ne règle, que « Générer » n'écrit pas en trésorerie (DEMO2-Q4) : la validation.
  'pieces-en-attente-de-paiement': 'depenses',
  desynchronisees: 'depenses',
  'ecritures-sans-objet': 'depenses',
  'pieces-payees-en-partie': 'depenses',
  // La pièce dont le paiement a été rejeté sans être repris (2035-REJET-Q1) : la Vue d'ensemble, en attention.
  'paiements-rejetes-non-repris': 'depenses',
  'pieces-payees-en-trop': 'depenses',
  'frais-vehicule-en-double': 'depenses',
  // Le carburant sous le barème kilométrique (VEH-Q1).
  'carburant-sous-bareme': 'depenses',
  // Les factures d'achat reçues hors de la plateforme agréée (FE-007).
  'achats-recus-hors-de-la-plateforme': 'depenses',
  'forfaits-a-ecrire': 'depenses',
  // Le barème kilométrique de l'exercice repris de l'année d'avant, pas encore publié (an-bareme-km#1) : le cadre 7, comme au-dessus.
  'bareme-kilometrique-a-confirmer': 'depenses',
  'postes-sans-case': 'depenses',
  'cases-negatives': 'depenses',
  'cases-dont-incoherentes': 'depenses',
  tickets: 'depenses',
  vacances: 'depenses',
  // Les pièces attendues de chaque exercice (« Factures / pièces AAAA »).
  factures: 'depenses',
  // Le registre des immobilisations, et la facture du véhicule de société.
  'immos-sans-justificatif': 'immobilisations',
  'dotations-a-ecrire': 'immobilisations',
  // La sortie d'un bien dont l'écriture n'est pas à jour (conception 63, SORTIE4) : le registre, et ce qu'il écrit à sa sortie.
  'sorties-a-ecrire': 'immobilisations',
  // Une sortie que la 2035 ne sait pas calculer, ou dont l'exonération gardée n'est plus proposée (conception 63, § 10).
  'sorties-a-reprendre': 'immobilisations',
  // L'exonération de l'article 151 septies proposée mais qu'aucune sortie ne retient (SORTIE2Q1-Q2 (A)).
  'exonerations-non-retenues': 'immobilisations',
  // Le prix d'une cession encaissé au relevé, rangé à part ou au-delà des prix des cessions de l'exercice (CONC-SORTIE-Q1 (A)).
  'prix-de-cession-encaisses': 'immobilisations',
  'prix-de-cession-au-dela': 'immobilisations',
  'vehicule-amorti-sous-bareme': 'immobilisations',
  // Un véhicule aux frais réels refusé ou à saisir (conception 65) : le plafond de l'art. 39, 4 de la dotation d'un bien du registre.
  'vehicules-au-reel-a-reprendre': 'immobilisations',
  // Une part professionnelle d'un bien mixte que la 2035 refuse (conception 71) : CC ne reçoit plus rien des biens mixtes.
  'parts-des-biens-a-reprendre': 'immobilisations',
  // La balance reprise confrontée au registre (IMMO-Q1).
  'amortissements-repris-en-ecart': 'immobilisations',
  'amortissements-repris-sous-un-autre-numero': 'immobilisations',
  // Le cumul d'un bien oublié à la reprise, inscrit après la validation, confronté au compte 28 (BIENREPRIS4-Q1 (A)).
  'cumuls-apres-la-validation-en-ecart': 'immobilisations',
  vehicule: 'immobilisations',
  // Les emprunts.
  'echeances-emprunt-perimees': 'emprunts',
  'echeances-emprunt-non-rapprochees': 'emprunts',
  // Le social, et les appels attendus de chaque exercice (« Appels de cotisation AAAA »).
  'cotisations-sans-ecriture': 'social',
  'cotisations-rapprochement-refuse': 'social',
  'cotisations-classees-par-categorie': 'social',
  // Les cotisations facultatives au-delà des plafonds de l'art. 154 bis, II (MADELIN-Q2 (A)) : la ligne 25, ses « dont » BZ et BU.
  'cotisations-facultatives-au-dela-du-plafond': 'social',
  'csg-non-saisie': 'social',
  'paiements-personnels-a-reprendre': 'social',
  'previsionnelles-sans-paiement': 'social',
  // La CFP restée en BK, aucune part « autres impôts » saisie (comparaison n° 6 du référentiel, 04/12/2026).
  'formation-professionnelle-non-saisie': 'social',
  cotisations: 'social',
  // La TVA.
  'statut-tva': 'tva',
  'liquidations-tva-perimees': 'tva',
  'paiements-tva-perimes': 'tva',
  'periodes-tva-non-declarees': 'tva',
  // Une pièce d'un dossier redevable dont la TVA est peut-être exclue du droit à déduction (TVACMP-Q3 (B), 09/12/2026).
  'tva-exclue-du-droit-a-deduction': 'tva',
  // L'exploitant et les capitaux.
  'virements-sans-ecriture': 'capitaux',
  // Les tiers.
  'lettrages-qui-ne-tiennent-plus': 'tiers',
  // L'ensemble : l'ordre des exercices, la numérotation, l'ouverture qui suivra, la 2035, la piste d'audit, et les
  // informations du dossier.
  'exercice-hors-bornes': 'ensemble',
  'exercice-en-cours': 'ensemble',
  'deja-valide': 'ensemble',
  ordre: 'ensemble',
  'avant-ouverture': 'ensemble',
  'ouverture-d-abord': 'ensemble',
  'ecritures-anterieures': 'ensemble',
  'exercice-anterieur-d-abord': 'ensemble',
  'ecritures-orphelines': 'ensemble',
  'ecritures-desequilibrees': 'ensemble',
  desequilibrees: 'ensemble',
  numerotation: 'ensemble',
  // Les quatre champs du FEC d'un BNC en trésorerie (lot FEC22c2) : la numérotation que la validation fige, comme celle d'hier.
  'ecritures-a-repartir': 'ensemble',
  'champs-bnc': 'ensemble',
  // L'inventaire de l'exercice (ligne 35, INV3 ; lib/inventaireDeLaValidation.ts) : la numérotation de ses écritures, sa
  // déclaration, ses régularisations à jour, l'extourne de celles de l'exercice précédent, les provisions reprises ventilées —
  // la clôture de l'exercice entier ; leurs comptes (486, 487, 408, 418, 15, 491) se révisent dans leurs cycles (INV6).
  'inventaire-mal-numerote': 'ensemble',
  'inventaire-non-declare': 'ensemble',
  'inventaire-a-recomposer': 'ensemble',
  'extourne-manquante': 'ensemble',
  'provisions-a-ventiler': 'ensemble',
  // Les régularisations reprises d'une balance (INV3-Q2 (A)) : l'ouverture du premier exercice, l'enchaînement des exercices.
  'reprise-a-recomposer': 'ensemble',
  'reprise-hors-de-l-ouverture': 'ensemble',
  'reprise-non-extournee': 'ensemble',
  // Les mêmes, vus avant la validation pour tout exercice que rien ne fige (INV6, la Vue d'ensemble).
  'inventaire-a-declarer': 'ensemble',
  'regularisations-a-recomposer': 'ensemble',
  'extournes-a-reprendre': 'ensemble',
  'report-hors-classes': 'ensemble',
  'report-desequilibre': 'ensemble',
  // L'ouverture de l'exercice qui ne reprend pas la clôture du précédent (O33-Q1) : l'enchaînement des exercices.
  'ouverture-en-ecart': 'ensemble',
  concordance: 'ensemble',
  // Les écarts déclarés par l'expert-comptable (EL4, EL-Q6 (A)) : la concordance de l'ensemble, comme elle.
  'ecritures-libres-hors-2035': 'ensemble',
  'exclusions-2035': 'ensemble',
  'piste-rompue': 'ensemble',
  informations: 'ensemble',
}

// CE QUI N'EST PAS UN CONTRÔLE D'UN CYCLE, avec sa raison.
export const CONTROLES_HORS_CYCLE: Readonly<Record<string, string>> = {
  'lecture-partielle': 'l’état de la lecture du dossier, pas un contrôle : l’écran de la révision le dit par son propre '
    + 'bandeau, et n’offre alors aucun geste',
  // INAL5 : le dossier conservé retient la validation (la garde de la 291), sans rien dire d'un compte.
  'dossier-conserve': 'l’état du dossier (conservé dix ans après le départ du client), pas le contrôle d’un compte : '
    + 'l’avis de la coque et les préalables de Clôture le disent',
  // Le paramétrage d'un dossier neuf (relecture du 12/12/2026, `pointsDuParametrageDUnDossierNeuf`) : la Vue d'ensemble seule le dit.
  'debut-d-activite-non-dit': 'un réglage du dossier (le début d’activité de l’onglet Cotisations), pas le contrôle d’un compte : '
    + 'la Vue d’ensemble seule le dit, dans « Paramétrage à compléter »',
  'premiere-annee-tenue-non-dite': 'un réglage du dossier (la première année tenue, onglet Informations), pas le contrôle d’un '
    + 'compte : la Vue d’ensemble seule le dit, dans « Paramétrage à compléter »',
  'aucun-compte-bancaire': 'un réglage du dossier (ses comptes bancaires, onglet Informations), pas le contrôle d’un compte : la '
    + 'Vue d’ensemble seule le dit, dans « Paramétrage à compléter » ; le premier relevé importé crée le compte principal',
  // BOR6T-Q2 (A) : la Vue d'ensemble seule le cherche, d'un clic ; la révision ne le fait pas et n'en compte jamais.
  'bordereaux-deposes': 'la présence au dossier d’un document qui n’a pas à y être (un bordereau de télétransmission), pas le '
    + 'contrôle d’un compte : la recherche se fait d’un clic dans la Vue d’ensemble, jamais dans la révision',
  // PATIENT-DOC-Q1 (A) : comme les bordereaux, la Vue d'ensemble seule le cherche, d'un clic, le drapeau levé.
  'numeros-de-securite-sociale-deposes': 'la présence au dossier d’un document qui n’a pas à y être (il porte un numéro de sécurité '
    + 'sociale), pas le contrôle d’un compte : la recherche se fait d’un clic dans la Vue d’ensemble, jamais dans la révision',
  // TVA-179 à TVA-182 : la Vue d'ensemble seule lit les recettes d'un dossier en franchise pour les confronter aux seuils.
  'franchise-en-base-depassee': 'le statut de TVA du dossier face aux seuils de la franchise en base, pas le contrôle d’un '
    + 'compte : la Vue d’ensemble seule le juge, sur les recettes de l’onglet Estimation ; le statut se change dans l’onglet TVA',
  // TVACMP-Q1 (A) : la Vue d'ensemble seule lit les recettes des catégories « taxable » d'un dossier exonéré (la préparée 43).
  'franchise-des-recettes-taxables-depassee': 'les recettes taxables d’un dossier exonéré face aux seuils de la franchise en base, '
    + 'pas le contrôle d’un compte : la Vue d’ensemble seule les juge, sur les recettes de l’onglet Estimation et la nature de '
    + 'leurs catégories',
  // TVACMP-Q2 (B) : la Vue d'ensemble seule lit les fiches des achats hors de France d'un dossier exonéré ou en franchise.
  'autoliquidation-hors-de-france': 'une déclaration que le dossier doit (la TVA d’un service acheté hors de France, autoliquidée), '
    + 'pas le contrôle d’un compte : la Vue d’ensemble seule lit les fiches des achats hors de France, et rien ne s’écrit',
  // PATIENT-FEC-Q2 (A) : la Vue d'ensemble seule le dit (la révision ne tient pas la règle du tiers, et lui passe nul).
  'libelles-a-regenerer-en-sante': 'le libellé d’écritures qu’une règle d’aujourd’hui écrirait autrement (le tiers d’une pièce « autre » '
    + 'd’un dossier de santé), pas le contrôle d’un compte : la Vue d’ensemble seule le dit, et « Régénérer » (Écritures) le récrit',
  // L'état préparatoire de la DAS2 (lib/etatDas2.ts) : un rappel déclaratif sur l'année d'avant, jamais un solde à revoir.
  'das2-a-deposer': 'un rappel de déclaration (la DAS2 de l’année d’avant), pas le contrôle d’un compte : l’état '
    + 'préparatoire est dans l’onglet Clôture',
}

// Les documents attendus d'un exercice portent son année dans leur identifiant (`banque-2025`) : on range la famille.
const FAMILLE_ANNUELLE = /^([a-z]+)-\d{4}$/

/** Le cycle d'un contrôle de la Checklist ou d'un préalable de la validation ; nul pour un contrôle hors cycle ou inconnu. */
export function cycleDuControle(id: string, mode: ModeComptable): CycleRevision | null {
  const annuelle = FAMILLE_ANNUELLE.exec(id)
  // `Object.hasOwn` : un identifiant comme `constructor` ne doit pas trouver ce que tout objet hérite.
  const cle = Object.hasOwn(CYCLE_DES_CONTROLES, id) ? id : annuelle && Object.hasOwn(CYCLE_DES_CONTROLES, annuelle[1]) ? annuelle[1] : null
  if (cle === null) return null
  const rangement = CYCLE_DES_CONTROLES[cle]
  return typeof rangement === 'string' ? rangement : rangement[mode]
}

export interface ControlesRanges<C> {
  // Chaque cycle et ses contrôles, dans l'ordre où ils viennent.
  parCycle: Map<CycleRevision, C[]>
  // Les contrôles qu'aucun cycle ne porte, par décision (`CONTROLES_HORS_CYCLE`).
  horsCycle: C[]
  // Les contrôles que ce module ne connaît pas. Jamais tus : l'écran les montre à part. `revisionCycles.test.ts`
  // garantit qu'aucun contrôle de la Checklist ni des préalables n'y tombe aujourd'hui.
  inconnus: C[]
}

/** Des contrôles rangés par cycle, dans l'ordre où ils viennent ; rien ne se perd en route. */
export function controlesParCycle<C extends { id: string }>(controles: readonly C[], mode: ModeComptable): ControlesRanges<C> {
  const rangement: ControlesRanges<C> = { parCycle: new Map(), horsCycle: [], inconnus: [] }
  for (const c of controles) {
    const cycle = cycleDuControle(c.id, mode)
    if (cycle !== null) rangement.parCycle.set(cycle, [...(rangement.parCycle.get(cycle) ?? []), c])
    else if (Object.hasOwn(CONTROLES_HORS_CYCLE, c.id)) rangement.horsCycle.push(c)
    else rangement.inconnus.push(c)
  }
  return rangement
}
