import { anneeDe, dernierJourDuMois, moisDe } from './format'
import { AUCUNE_PIECE_CITEE, rattachementsQuiComptent, type PiecesCitees } from './facturesSources'
import type { PartDuReleve } from './partsDuReleve'
import { montantRetenu } from './montantRetenu'
import { partDansLaPeriode, rattachements, type PaiementsDesPieces } from './rattachement'
import { moisEcoulesDeLAnnee } from './situationIntermediaire'
import type { CotisationComptee } from './cotisationRapprochee'
import { categorieDesFraisBancaires, type EcrituresDesVentesDeLa2035, type FraisSansPoste } from './declaration2035'
import { fraisDesMouvements } from './ecrituresVentesFacturees'
import type { PlanComptable } from './planComptable'
import { centimesDesRecettesDeCaisse, type RecettesDeCaissePourLEstimation } from './recettesDeCaisse'
import type { Categorie, ModeComptable, Piece } from './types'
import { exemplaireDUneFactureSource, recettesFactureesParMois, type VentesFacturees } from './ventesFacturees'
import type { EcrituresLibresDesExports } from './ecrituresLibresDesExports'
import { depensesCompteesSous, recettesComptees } from './ecrituresLibresDeLa2035'
import { estUnPosteGeneriqueDeBK } from './cases2035'
import { partageDansLesMoteurs, type PartsPersonnelles } from './partsPersonnellesDesMoteurs'

// Calculs partagés entre l'Estimation cabinet (EstimationTab, un dossier à la fois) et la Simulation
// côté client (ClientSimulation, lecture seule) — mêmes chiffres, un seul endroit à faire évoluer si
// la règle de projection change un jour.

// `assujettiTva` décide du montant de chaque pièce — TVA comprise pour un dossier exonéré, hors
// taxes pour un assujetti — comme dans la 2035 dont ces repères sont l'estimation (voir
// lib/montantRetenu.ts). Sans valeur par défaut, pour la même raison qu'elle.
//
// `paiements` DATE chaque pièce comme la 2035 : une recette compte l'année de son ENCAISSEMENT quand le
// rapprochement la connaît — ou la part d'un virement groupé qui la règle (`paiementsDesPieces`) —, sa
// date de facture à défaut (lib/rattachement.ts). Sans valeur par défaut non plus : une liste vide
// ferait tout compter à la date de facture.
//
// `mode`, le modèle comptable du dossier : en ENGAGEMENT, une pièce compte à la date de sa facture,
// et le paiement ne date rien. Obligatoire comme les deux autres, dans chaque calcul de ce module.
function montantDansLaPeriode(
  pieces: Piece[], paiements: PaiementsDesPieces, debut: string, fin: string, assujettiTva: boolean,
  mode: ModeComptable, recettesFacturees: RecettesFacturees,
): number {
  return pieces.reduce((sum, p) => {
    // L'EXEMPLAIRE D'UNE FACTURE SOURCE NE COMPTE PLUS (lib/ventesFacturees.ts, § 8 de la conception) : c'est sa facture qui
    // compte la vente, dans les recettes facturées. « Non comptées », l'appelant ne sait pas quelle pièce est un exemplaire
    // — la session d'un client ne lit pas les factures — et la pièce compte comme hier : la vente l'est alors une fois, par
    // elle, et la facture pas du tout.
    if (recettesFacturees.etat === 'comptees' && exemplaireDUneFactureSource(p, recettesFacturees)) return sum
    // LA PIÈCE CITÉE PAR UNE FACTURE REPRISE (A8c4 ; lib/facturesSources.ts) : en trésorerie, ses seuls paiements — le
    // registre de sa facture reprise compte le reste, dans les recettes facturées.
    const citees = recettesFacturees.etat === 'comptees' ? recettesFacturees.piecesCitees : AUCUNE_PIECE_CITEE
    const part = partDansLaPeriode(
      rattachementsQuiComptent(p, rattachements(p, paiements.get(p.id) ?? [], mode), citees, mode), debut, fin,
    )
    return part === 0 ? sum : sum + (montantRetenu(p, assujettiTva) ?? 0) * part
  }, 0)
}

// LES VENTES FACTURÉES (ligne 28.6, chantier EC-Q3, étape VF3b3 ; lib/ventesFacturees.ts). Une facture validée SOURCE de sa
// vente compte elle-même — ses encaissements en trésorerie, la facture et ses avoirs à leur date d'émission en engagement
// (EC3-Q12) — et la pièce désignée comme son exemplaire ne compte plus.
//
// L'estimation les reçoit sous la forme que « Ma simulation » d'un client « Banque » recevra de la base à l'étape VF8
// (EC3-Q11) : UN TOTAL HORS TAXE PAR MOIS, sans détail — pour que le cabinet et le client fassent le même calcul, celui de ce
// module. Ou l'état « non comptées », que l'appelant CHOISIT et que son écran DIT : ce n'est pas une valeur par défaut. La
// simulation du client le passe jusqu'à VF8 (sa session ne lit pas les factures) ; l'Estimation du cabinet, jamais.
//
// LA PRÉCISION D'UN MOIS. « À date », la projection compte le mois du jour en entier. En trésorerie, c'est exact : la base ne
// laisse dater aucun encaissement dans l'avenir (`enregistrer_encaissement`, le jour à Paris). En engagement, une facture
// datée plus tard dans le mois compterait déjà : la base ne refuse pas une date d'émission à venir.
export type RecettesFacturees =
  | {
      etat: 'comptees'
      /** « AAAA-MM » → centimes hors taxes (`recettesFactureesParMois`). */
      parMois: ReadonlyMap<string, number>
      /** Les factures et avoirs sources : la pièce désignée comme l'exemplaire de l'un d'eux ne compte plus. */
      sources: ReadonlySet<string>
      /**
       * Les pièces citées par une facture reprise, lien actif (A8c4) : en trésorerie, leurs seuls paiements comptent. La
       * simulation du client ne lit pas les liens : elle les reçoit de la base (A8Q5-Q2, `avecLesPiecesCitees`, le drapeau
       * `REPRISES_AU_CLIENT_PREVUES` levé) ; baissé, `AUCUNE_PIECE_CITEE`, comme hier.
       */
      piecesCitees: PiecesCitees
    }
  | { etat: 'non_comptees' }

/** L'état « non comptées » : l'appelant ne compte pas les ventes facturées, et son écran le dit. */
export const RECETTES_FACTUREES_NON_COMPTEES: RecettesFacturees = { etat: 'non_comptees' }

/**
 * Ce que « Ma simulation » dit qu'elle ne compte pas, jusqu'à VF8 (EC3-Q11). Juste : elle compte les pièces de vente du client
 * — l'exemplaire d'une facture compris, faute de savoir laquelle est source — et les recettes que le cabinet a classées sur
 * son relevé ; une facture validée dans l'application n'y entre pas comme telle. Au tutoiement de l'espace client.
 */
export const SIMULATION_SANS_VENTES_FACTUREES = 'Cette simulation ne compte pas encore les factures validées dans '
  + 'l’application : seulement tes pièces de vente et les recettes que ton cabinet a classées sur ton relevé.'

/**
 * La simulation le dit-elle ? Quand le dossier a basculé (`dossiers.ventes_par_les_factures`, que la session du client lit
 * avec le reste de son dossier) — ou quand elle n'a pas pu le lire : on ne tait pas une réserve qu'on ne sait pas écarter.
 * Avant la bascule, aucune facture n'est source : la simulation compte tout ce qui se compte, et se tait.
 */
export function simulationDitNePasCompterLesVentesFacturees(ventesParLesFactures: boolean | null | undefined): boolean {
  return ventesParLesFactures !== false
}

/** Les recettes facturées du dossier, telles que le cabinet les compte, dans le modèle comptable du dossier. */
export function recettesFactureesDuDossier(ventes: VentesFacturees, mode: ModeComptable): RecettesFacturees {
  return { etat: 'comptees', parMois: recettesFactureesParMois(ventes, mode), sources: ventes.sources, piecesCitees: ventes.piecesCitees }
}

// Les recettes facturées des mois de `debut` à `fin` (des dates civiles), bornes comprises, en euros.
function recettesFactureesDesMois(recettesFacturees: RecettesFacturees, debut: string, fin: string): number {
  if (recettesFacturees.etat === 'non_comptees') return 0
  const premier = debut.slice(0, 7)
  const dernier = fin.slice(0, 7)
  let centimes = 0
  for (const [mois, c] of recettesFacturees.parMois) if (mois >= premier && mois <= dernier) centimes += c
  return centimes / 100
}

// LES ENCAISSEMENTS SANS JUSTIFICATIF (lib/affectationBanque.ts) : un virement de l'Assurance maladie
// affecté à une catégorie de recettes. Pour un infirmier c'est l'essentiel du chiffre d'affaires — il ne
// dépose pas ses bordereaux —, et l'estimation ne comptait que les justificatifs de recette. À la date
// du mouvement, comme la 2035 ; toute catégorie de recettes, comme une pièce de vente compte quelle que
// soit sa catégorie.
function recettesAffecteesDansLaPeriode(parts: readonly PartDuReleve[], debut: string, fin: string): number {
  return parts.reduce(
    (sum, p) => (p.nature === 'recette' && p.ligne.date >= debut && p.ligne.date <= fin ? sum + p.montantPoste : sum),
    0,
  )
}

// Les recettes de caisse d'une période, en euros (lib/recettesDeCaisse.ts). Une caisse absente ou non comptée y ajoute un zéro
// exact : x + 0 vaut x pour tout flottant, et le chiffre d'hier ne bouge pas d'un caractère.
function recettesDeCaisseDeLaPeriode(caisse: RecettesDeCaissePourLEstimation, debut: string, fin: string): number {
  return centimesDesRecettesDeCaisse(caisse, debut, fin) / 100
}

// Les recettes que les écritures libres de l'expert comptent dans la 2035 d'une période, en euros (EL4 ;
// lib/ecrituresLibresDeLa2035.ts). Absentes, un zéro exact : le chiffre d'hier ne bouge pas d'un caractère.
function recettesLibresDeLaPeriode(ecrituresLibres: EcrituresLibresDesExports, debut: string, fin: string): number {
  return recettesComptees(ecrituresLibres, debut, fin) / 100
}

// Les cotisations comptent comme dans la 2035 (`cotisationsComptees`, lib/cotisationRapprochee.ts) : à la
// date et au montant du mouvement qui les paie, sinon à leur échéance. Sans valeur par défaut, comme les
// paiements.
function cotisationsDeLaPeriode(cotisations: readonly CotisationComptee[], debut: string, fin: string): number {
  return cotisations
    .filter((c) => c.date >= debut && c.date <= fin)
    .reduce((sum, c) => sum + c.montant, 0)
}

// LES COTISATIONS D'UNE ÉCRITURE LIBRE (EL4-Q1, réponse du cabinet du 22/11/2026, contre la recommandation) : une ligne de
// classe 6 que l'expert compte sous le poste des échéances de l'onglet Cotisations (`estLePosteDesCotisations`, la clé du
// rattachement, BK de la 2035) s'ajoute, signée, à sa date — l'extourne au sens inverse à la sienne —, aux cotisations que
// l'estimation compte. Une ligne hors de la 2035 n'y entre pas, une ligne sous un autre poste non plus. En euros.
// REL2035-Q2 (A), 28/11/2026 : les DEUX postes génériques de BK (`estUnPosteGeneriqueDeBK`) — « Cotisations sociales
// personnelles » et « Charges sociales personnelles », le libellé imprimé de la ligne 25 — y entrent de même ; BT, lui, ne
// lit toujours que l'onglet Cotisations.
//
// OÙ CELA S'ARRÊTE : à la SOMME de la période — les cotisations de l'année, celles « à date » et leur projection, donc le
// repère enregistré et sa comparaison. Rien de ce qui se déduit de l'échéancier par organisme, année payée ou nature (la
// régularisation, lib/regularisationDesCotisations.ts ; l'estimation Urssaf du volet social) ne le reçoit : une écriture libre
// ne dit aucun organisme, et en inventer un serait une donnée que personne n'a saisie. Le total qui les mêle le DIT
// (`cotisDontEcrituresLibres`, rendu seulement quand il n'est pas nul). Absentes, un zéro exact : le chiffre d'hier.
function cotisationsLibresDeLaPeriode(ecrituresLibres: EcrituresLibresDesExports, debut: string, fin: string): number {
  return depensesCompteesSous(ecrituresLibres, debut, fin, estUnPosteGeneriqueDeBK) / 100
}

/** Les cotisations d'une période et, quand elle n'est pas nulle, la part qu'y portent les écritures libres de l'expert. */
function cotisationsEtLeurPartLibre(
  cotisations: readonly CotisationComptee[], ecrituresLibres: EcrituresLibresDesExports, debut: string, fin: string,
): { cotis: number; cotisDontEcrituresLibres?: number } {
  const libres = cotisationsLibresDeLaPeriode(ecrituresLibres, debut, fin)
  const cotis = cotisationsDeLaPeriode(cotisations, debut, fin) + libres
  return libres === 0 ? { cotis } : { cotis, cotisDontEcrituresLibres: libres }
}

export function totauxPourAnnee(
  pieces: Piece[], cotisations: readonly CotisationComptee[], annee: number, assujettiTva: boolean,
  paiements: PaiementsDesPieces, mode: ModeComptable,
  // Sans valeur par défaut, comme les paiements : voir `recettesAffecteesDansLaPeriode`.
  partsDuReleve: readonly PartDuReleve[],
  // Sans valeur par défaut non plus : voir `RecettesFacturees`.
  recettesFacturees: RecettesFacturees,
  // LES RECETTES DE CAISSE (étape C3a ; lib/recettesDeCaisse.ts), à leur date, pour ce qu'elles ajoutent à leur poste, comme
  // dans la 2035. Sans valeur par défaut : absente, le drapeau baissé ; « non comptées », ce que la simulation d'un client
  // passe et dit.
  recettesDeCaisse: RecettesDeCaissePourLEstimation,
  // Les écritures libres de l'expert-comptable (EL4) : leurs recettes comptées, et leurs cotisations depuis EL4-Q1 (voir
  // `cotisationsLibresDeLaPeriode`). Sans valeur par défaut depuis EL8 (22/11/2026),
  // comme les autres sources : une absence se DIT (`ECRITURES_LIBRES_ABSENTES`).
  ecrituresLibres: EcrituresLibresDesExports,
) {
  const debut = `${annee}-01-01`
  const fin = `${annee}-12-31`
  return {
    ca: chiffreDAffairesDeLaPeriode(pieces, paiements, debut, fin, assujettiTva, mode, partsDuReleve, recettesFacturees, recettesDeCaisse,
      ecrituresLibres),
    ...cotisationsEtLeurPartLibre(cotisations, ecrituresLibres, debut, fin),
  }
}

/**
 * LE CHIFFRE D'AFFAIRES D'UNE PÉRIODE, en euros : les pièces de vente à la date de leur encaissement, les recettes affectées
 * du relevé, les ventes facturées et les recettes de caisse — LE calcul de l'estimation (`totauxPourAnnee`, `projectionAnnuelle`),
 * sorti d'eux pour qu'un autre écran compte comme eux sans le recopier : l'alerte du chiffre d'affaires d'un trimestre, de son
 * cumul et de ses douze mois (lib/hausseDuChiffreDAffaires.ts, docs/conceptions/52-alerte-hausse-du-chiffre-d-affaires.md). Les
 * quatre termes s'ajoutent dans l'ordre d'hier : un flottant ne bouge pas d'un caractère. Les ventes facturées se comptent au mois près
 * (`recettesFactureesDesMois`) : une période qui ne commence pas un 1er et ne finit pas un dernier du mois les compte en entier.
 * Sans valeur par défaut, comme ses deux appelants.
 */
export function chiffreDAffairesDeLaPeriode(
  pieces: Piece[], paiements: PaiementsDesPieces, debut: string, fin: string, assujettiTva: boolean, mode: ModeComptable,
  partsDuReleve: readonly PartDuReleve[], recettesFacturees: RecettesFacturees, recettesDeCaisse: RecettesDeCaissePourLEstimation,
  // Depuis EL4, un cinquième terme : les recettes que les écritures libres de l'expert comptent dans la 2035 (une ligne de
  // classe 7 sous un poste, à sa date, signée ; conception 54, § 5.3). Obligatoire : trois appels. Absentes, un zéro exact.
  ecrituresLibres: EcrituresLibresDesExports,
): number {
  return montantDansLaPeriode(pieces, paiements, debut, fin, assujettiTva, mode, recettesFacturees)
    + recettesAffecteesDansLaPeriode(partsDuReleve, debut, fin)
    + recettesFactureesDesMois(recettesFacturees, debut, fin)
    + recettesDeCaisseDeLaPeriode(recettesDeCaisse, debut, fin)
    + recettesLibresDeLaPeriode(ecrituresLibres, debut, fin)
}

export interface ProjectionAnnuelle {
  annee: number
  /** Mois écoulés depuis le 1er janvier, en 30/360 — le diviseur des ratios bancaires ; jusqu'au dernier jour couvert quand la
   *  projection en a un (`couvertJusquAu`, SIM-MOIS-Q1 (A)). */
  moisEcoules: number
  /** Recettes du 1er janvier à aujourd'hui inclus, à la date de leur encaissement (lib/rattachement.ts). */
  ca: number
  /**
   * Échéances du 1er janvier à aujourd'hui inclus, à la date de leur paiement quand le relevé le connaît : « appelées à date »,
   * jamais une à venir ; plus les lignes des écritures libres comptées sous le poste des cotisations (EL4-Q1).
   */
  cotis: number
  /**
   * La part de `cotis` que portent les écritures libres de l'expert sous le poste des cotisations (EL4-Q1), présente seulement
   * quand elle n'est pas nulle : l'écran la dit, puisque ce total n'est plus seulement « appelé ».
   */
  cotisDontEcrituresLibres?: number
  /** Null sous un mois d'observation : ramener quelques jours à douze mois n'est pas une projection. */
  caProjete: number | null
  cotisationsProjetees: number | null
  /**
   * SIM-MOIS-Q1 (A) : le dernier jour couvert par un relevé contrôlé jusqu'auquel la projection a compté et annualisé, tel que
   * l'appelant l'a passé (au plus le jour même) ; nul sans borne — la projection d'hier, jusqu'au jour même. Avant le 1er janvier,
   * rien de l'année n'est couvert : les montants « à date » sont ceux d'hier, et rien ne se projette.
   */
  couvertJusquAu: string | null
}

/**
 * La projection de l'année en cours : ce qui est déjà là, ramené à douze mois. Une règle simple, et
 * elle le dit — pas de saisonnalité, pas de régularisation URSSAF.
 *
 * ELLE VIVAIT EN DOUBLE, DANS LES DEUX ÉCRANS, ET PORTAIT TROIS DÉFAUTS :
 *  - L'ANNÉE et le COMPTE DE MOIS ne venaient pas du même instant : l'année était figée au
 *    chargement du module, le mois relu à chaque rendu. Onglet laissé ouvert au passage d'une année,
 *    « Projection 2026 » multipliait l'année 2026 ENTIÈRE par douze. C'est le défaut de `ClientHome`
 *    (voir CLAUDE.md) ; ici l'année et les mois sortent d'UNE date, par construction.
 *  - « À DATE » COMPTAIT L'AVENIR : un échéancier de cotisation se crée d'avance pour toute l'année,
 *    donc « cotisations appelées à date » portait les échéances de décembre dès janvier — puis la
 *    projection multipliait encore ce total annuel, soit quatre fois l'année en mars. Seul ce qui est
 *    échu entre dans le « à date », et donc dans ce qu'on ramène à douze mois.
 *  - LE DIVISEUR était le NUMÉRO du mois, exact le dernier jour du mois seulement : le 1er février
 *    il comptait deux mois pour un. C'est le défaut corrigé sur la CAF des ratios bancaires, et la
 *    même règle s'applique ici (`moisEcoulesDeLAnnee`, 30/360), plancher d'un mois compris.
 */
export function projectionAnnuelle(
  recettes: Piece[], cotisations: readonly CotisationComptee[], dateDuJour: string, assujettiTva: boolean,
  paiements: PaiementsDesPieces, mode: ModeComptable,
  partsDuReleve: readonly PartDuReleve[],
  recettesFacturees: RecettesFacturees,
  recettesDeCaisse: RecettesDeCaissePourLEstimation,
  // Les écritures libres de l'expert-comptable (EL4), sans valeur par défaut, comme dans `totauxPourAnnee`.
  ecrituresLibres: EcrituresLibresDesExports,
  // SIM-MOIS-Q1 (A), tranchée par le cabinet le 27/12/2026 : en trésorerie, le dernier jour couvert par un relevé contrôlé
  // (`dernierJourCouvertDeLaProjection`, lib/projectionAttendLeReleve.ts), jusqu'auquel la projection compte et annualise ; nul,
  // jusqu'au jour même, comme hier (en engagement, sans relevé contrôlé, la règle du relevé baissée). Sans valeur par défaut :
  // l'oublier referait le faux bas du mois en cours que son relevé n'a pas encore apporté.
  couvertJusquAu: string | null,
): ProjectionAnnuelle {
  const annee = anneeDe(dateDuJour)
  const debut = `${annee}-01-01`
  // Rien de l'année n'est encore couvert (janvier, son relevé pas encore là) : les montants « à date » d'hier, et rien ne se
  // projette — quelques jours ramenés à douze mois n'en sont pas une, et le mois en cours manque.
  const avantLAnnee = couvertJusquAu !== null && couvertJusquAu < debut
  // Du 1er janvier au dernier jour couvert, au plus aujourd'hui : la borne fait un « à date », pour les recettes (à leur
  // encaissement) comme pour les échéances. La même règle de montant que le calcul des repères. Les recettes facturées, au mois
  // près : celui de la borne compte en entier (voir `RecettesFacturees`).
  const bornee = couvertJusquAu !== null && !avantLAnnee && couvertJusquAu < dateDuJour
  const fin = bornee ? couvertJusquAu : dateDuJour
  const ca = chiffreDAffairesDeLaPeriode(recettes, paiements, debut, fin, assujettiTva, mode, partsDuReleve,
    recettesFacturees, recettesDeCaisse, ecrituresLibres)
  const { cotis, ...dont } = cotisationsEtLeurPartLibre(cotisations, ecrituresLibres, debut, fin)
  // Une borne au dernier jour d'un mois (le relevé du mois suivant pas encore là) couvre ce mois en entier : des mois pleins, le
  // numéro du mois. En 30/360, le 28 février valait 58/30 mois, et la projection surestimait de 3,4 % tout le mois de mars
  // (diff-16#1). `moisEcoulesDeLAnnee` et sa convention restent celles de ses autres appelants, et du jour même.
  const moisEcoules = avantLAnnee ? 0
    : bornee && fin === dernierJourDuMois(fin) ? moisDe(fin) : moisEcoulesDeLAnnee(fin)
  const annualiser = (montant: number) => (moisEcoules >= 1 ? (montant * 12) / moisEcoules : null)
  return {
    annee, moisEcoules, ca, cotis, ...dont, caProjete: annualiser(ca), cotisationsProjetees: annualiser(cotis),
    couvertJusquAu: couvertJusquAu === null ? null : avantLAnnee ? couvertJusquAu : fin,
  }
}

export function ecartPct(valeurN: number, valeurN1: number | null): string {
  if (!valeurN1) return '—'
  return `${valeurN >= valeurN1 ? '+' : ''}${(((valeurN - valeurN1) / valeurN1) * 100).toFixed(0)} %`
}

/**
 * Le détail par poste des CHARGES d'un exercice, pour la carte « Détail par poste (autres charges) ».
 *
 * DEUX ÉCRIVAINS, DEUX CONVENTIONS DE SIGNE, DANS LA MÊME COLONNE. Ce calcul vivait dans
 * `EstimationTab` et multipliait chaque dépense par −1 : le bouton « Calculer le détail par poste »
 * écrivait donc des montants NÉGATIFS dans `references_postes_annuels`, pendant que le formulaire
 * juste au-dessus y écrit ce que le cabinet tape — un loyer se saisit « 12000 », pas « −12000 ».
 * Les deux lignes s'affichent dans le MÊME tableau, l'une à 12 000,00 € et l'autre à −8 450,00 €,
 * sans que rien n'explique la différence.
 *
 * La convention du projet est pourtant écrite ailleurs : `cases2035.ts` dit « `montant` reste
 * positif, le signe est porté par la nature », et `totauxPourAnnee` juste au-dessus rend un `ca` et
 * des `cotis` positifs. C'est donc le calcul qui rentre dans le rang, pas la saisie.
 *
 * ET LES RECETTES N'ONT RIEN À FAIRE ICI, ce que le commentaire d'origine disait déjà sans que le
 * code le fasse : « ici on ne veut que les postes de charge issus des catégories ». Une pièce de
 * vente dont la catégorie porte un poste 2035 entrait dans une carte intitulée « autres charges »,
 * indiscernable d'une charge une fois écrite. Le chiffre d'affaires a son propre champ, dans
 * `references_annuelles`.
 *
 * Le montant est accumulé TEL QUEL — pas en valeur absolue : un avoir sur une charge la diminue,
 * exactement comme dans `declaration2035`, dont ce regroupement reprend la logique (catégorie →
 * poste, pièces immobilisées exclues pour ne pas compter une dépense capitalisée comme une charge
 * courante en plus).
 */
export function chargesParPostePourAnnee(
  piecesValidees: Piece[],
  // Entières, `code` et `dossier_id` compris : la catégorie « Frais bancaires » du dossier s'y choisit
  // (`categorieDesFraisBancaires`).
  categories: readonly Categorie[],
  immobilisationPieceIds: ReadonlySet<string>,
  annee: number,
  assujettiTva: boolean,
  // Comme la 2035 : une dépense compte l'année de son PAIEMENT (lib/rattachement.ts) — de sa facture,
  // en engagement.
  paiements: PaiementsDesPieces,
  mode: ModeComptable,
  // Les dépenses payées sans justificatif — les frais bancaires, les intérêts et l'assurance d'une
  // échéance d'emprunt — à la date du mouvement, dans leur poste (lib/partsDuReleve.ts).
  partsDuReleve: readonly PartDuReleve[],
  // Le plan du dossier et les écritures de ses ventes facturées (étape VF8g) : les frais d'un mouvement d'encaissements,
  // voir `fraisDEncaissementsDeLAnnee`. Sans valeur par défaut, comme dans la 2035 et la situation : un appelant qui les
  // oublierait enregistrerait le repère d'un dossier basculé sans ses frais bancaires ; l'absence de bascule se DIT
  // (`sans_bascule`).
  plan: Pick<PlanComptable, 'services_bancaires'>,
  ecrituresDesVentes: EcrituresDesVentesDeLa2035,
  // La part personnelle des pièces (conception 64, § 8, point 2) : la charge déductible seule, comme la 2035. Sans valeur par
  // défaut : une absence se DIT (`PARTS_PERSONNELLES_ABSENTES`). Une pièce dont la part ne se partage pas ne compte pas : la
  // 2035 de Clôture la dit (`partsNonPartagees`), le repère d'un poste n'a pas de liste à lui.
  partsPersonnelles: PartsPersonnelles,
): Map<string, number> {
  const totaux = new Map<string, number>()
  for (const p of piecesValidees) {
    if (p.type_piece === 'vente') continue
    if (immobilisationPieceIds.has(p.id)) continue
    const part = partDansLaPeriode(rattachements(p, paiements.get(p.id) ?? [], mode), `${annee}-01-01`, `${annee}-12-31`)
    if (part === 0) continue
    const poste = categories.find((c) => c.id === p.categorie_id)?.poste_2035
    if (!poste) continue
    const partage = partageDansLesMoteurs(p, partsPersonnelles, assujettiTva)
    if (partage.etat === 'refusee') continue
    const montant = partage.etat === 'partagee' ? partage.chargeCentimes / 100 : montantRetenu(p, assujettiTva) ?? 0
    totaux.set(poste, (totaux.get(poste) ?? 0) + montant * part)
  }
  for (const part of partsDuReleve) {
    if (part.nature !== 'depense' || anneeDe(part.ligne.date) !== annee || !part.poste) continue
    totaux.set(part.poste, (totaux.get(part.poste) ?? 0) + part.montantPoste)
  }
  const frais = fraisDEncaissementsDeLAnnee(categories, annee, plan, ecrituresDesVentes)
  if (frais.poste !== null && frais.centimes !== 0) totaux.set(frais.poste, (totaux.get(frais.poste) ?? 0) + frais.centimes / 100)
  return totaux
}

// LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS (ligne 28.65, chantier EC-Q3, étape VF8g ; la règle de la 2035, VF4C3-Q1, et de la
// situation intermédiaire) : quand la banque crédite un peu moins que les encaissements de factures sources qu'un mouvement
// règle, l'écriture du mouvement porte la différence au compte des services bancaires — une charge de l'exercice du
// MOUVEMENT. Les MÊMES fonctions que la 2035 et la situation, jamais une règle recopiée : `fraisDesMouvements` lit la sortie
// de la composition, rien n'est recalculé ; `categorieDesFraisBancaires` choisit la catégorie (celle du dossier, sinon la
// commune), dont le poste reçoit la charge, POSITIVE comme le reste de ce détail. Sans catégorie ou sans poste : sur aucune
// ligne, et dit (`fraisSansPosteDeLAnnee`), jamais un poste deviné. En centimes entiers jusqu'au poste. Sans bascule, rien.
function fraisDEncaissementsDeLAnnee(
  categories: readonly Categorie[], annee: number, plan: Pick<PlanComptable, 'services_bancaires'>,
  ecrituresDesVentes: EcrituresDesVentesDeLa2035,
): { poste: string | null; centimes: number; sansPoste: FraisSansPoste[] } {
  if (ecrituresDesVentes.etat !== 'composees') return { poste: null, centimes: 0, sansPoste: [] }
  const composition = ecrituresDesVentes.composition
  const categorie = categorieDesFraisBancaires(categories, composition.dossierId)
  const poste = categorie?.poste_2035 || null
  let centimes = 0
  const sansPoste: FraisSansPoste[] = []
  for (const frais of fraisDesMouvements(composition, plan)) {
    if (anneeDe(frais.date) !== annee) continue
    if (poste === null) sansPoste.push({ frais, categorie })
    else centimes += frais.centimes
  }
  return { poste, centimes, sansPoste }
}

/**
 * Les frais d'un mouvement d'encaissements de l'exercice que le détail par poste ne range sur aucune ligne — la catégorie
 * « Frais bancaires » du dossier sans poste 2035, ou aucune catégorie de ce code —, pour que l'écran le DISE avant le clic.
 */
export function fraisSansPosteDeLAnnee(
  categories: readonly Categorie[], annee: number, plan: Pick<PlanComptable, 'services_bancaires'>,
  ecrituresDesVentes: EcrituresDesVentesDeLa2035,
): FraisSansPoste[] {
  return fraisDEncaissementsDeLAnnee(categories, annee, plan, ecrituresDesVentes).sansPoste
}
