import { mouvementsAffectes, type MouvementBancaire } from './affectationBanque'
import { caseDuPoste, posteRattache } from './cases2035'
import { SEUIL_FRANCHISE_TAXE_SUR_LES_SALAIRES, type EcheanceFiscale } from './echeancesFiscales'
import { formatMoney } from './format'
import { montantRetenu } from './montantRetenu'
import { centimesParDateSelon, type PaiementsDesPieces } from './rattachement'
import type { Categorie, ModeComptable, Piece, StatutTva, VentilationBancaire } from './types'
import { partsDesVentilations } from './ventilationBanque'

// LA TAXE SUR LES SALAIRES D'UN DOSSIER EXONÉRÉ DE TVA QUI VERSE DES SALAIRES (référentiel TS-001, TS-002, TS-003 ;
// docs/referentiel/comparaison-5-obligations-declaratives.txt, rang 01, la suite du 04/12/2026 : l'échéance du 15 janvier
// était au calendrier du cabinet, rien ne reliait des salaires payés à un dossier qui la doit).
//
// LA RÈGLE (sources lues le 04/12/2026) :
//   [F22576]  service-public.gouv.fr Entreprendre, « Taxe sur les salaires » (vérifié le 01/01/2026, cité par le référentiel) :
//             redevable, l'employeur qui n'est pas soumis à la TVA, ou ne l'a pas été sur 90 % au moins de son chiffre
//             d'affaires de l'année précédente (TS-001) — un praticien de santé exonéré qui emploie un salarié (TS-002) ; la taxe
//             n'est pas due si son montant annuel est inférieur à 1 200 €.
//   [TS1020]  BOI-TPS-TS-10-10-20 (version en vigueur depuis le 21/02/2024), § 180 : sont exonérées « les rémunérations versées
//             par les employeurs dont le chiffre d'affaires réalisé au cours de l'année civile précédant le versement de ces
//             rémunérations n'excède pas les limites définies aux I, III et IV de l'article 293 B du CGI » ; « ce chiffre
//             d'affaires doit s'apprécier au regard de l'ensemble des recettes et autres produits, y compris ceux qui n'entrent
//             pas dans le champ d'application de la TVA » (TS-003). Un dossier EXONÉRÉ sous ces limites en est donc dispensé
//             aussi : le statut seul ne prouve pas la taxe due, d'où « à examiner », jamais « due ».
//
// CE QUE LE MODULE FAIT. Un dossier dont le statut de TVA (lib/statutTva.ts) est « exonéré » — ni la franchise (dispensée par
// TS-003, son chiffre d'affaires étant par définition sous les limites), ni redevable, ni à préciser — et dont l'année porte des
// dépenses rangées aux postes de la 2035 des salaires nets (ligne 9, BB) ou des charges sociales sur salaires (ligne 10, BC) :
// « taxe sur les salaires à examiner », avec les montants lus. AUCUN CALCUL DE LA TAXE : le barème n'est pas lu, il n'est pas
// écrit ; le seuil de 1 200 € et la limite du § 180 se disent en mots seulement.
//
// LA LECTURE est celle de la 2035 en trésorerie, par les mêmes fonctions : un mouvement AFFECTÉ à une catégorie (son
// `montantPoste`, à la date du mouvement), une part de VENTILATION (de même), une pièce VALIDÉE qui compte, sous sa catégorie,
// pour la part VERSÉE dans l'année (`centimesParDateSelon`, les paiements seuls, la règle de la DAS2 : la taxe porte sur les
// rémunérations versées). Le poste d'une catégorie va à sa case par le rattachement de la 2035 (`posteRattache`, `caseDuPoste`).
// Ni les écritures libres de l'expert-comptable, ni une opération de caisse sans pièce : un salaire ne s'y range pas d'ordinaire,
// et ce module ne les lit pas (TS-Q2 au cabinet). Rien en engagement (TS-Q1) ; muet sur toute lecture partielle (`motifDeLecture`).

/** Les cases de la 2035 qui portent des salaires versés. */
export const CASES_DES_SALAIRES = ['BB', 'BC'] as const
type CaseDesSalaires = typeof CASES_DES_SALAIRES[number]

export type PieceDesSalaires = Pick<Piece, 'id' | 'statut' | 'type_piece' | 'categorie_id' | 'date_piece' | 'created_at'
  | 'montant_ht' | 'montant_tva' | 'montant_ttc'>

export interface EntreesTaxeSurLesSalaires {
  statut: StatutTva | null
  mode: ModeComptable
  /** L'année des salaires examinés (`anneeDesSalairesAExaminer`). */
  annee: number
  lignes: readonly MouvementBancaire[]
  ventilations: readonly VentilationBancaire[]
  categories: readonly Categorie[]
  /** Les pièces validées QUI COMPTENT (l'exemplaire d'une facture source écarté par l'appelant). */
  pieces: readonly PieceDesSalaires[]
  paiements: PaiementsDesPieces
  /** Nul : tout est lu en entier ; sinon le motif, et le module se tait. Sans valeur par défaut. */
  motifDeLecture: string | null
}

export type EtatTaxeSurLesSalaires =
  | { etat: 'sans_objet'; raison: 'statut' | 'engagement' }
  | { etat: 'illisible'; motif: string }
  | { etat: 'aucun_salaire'; annee: number }
  | {
    etat: 'a_examiner'; annee: number
    salairesNetsCentimes: number
    chargesSocialesCentimes: number
    // Combien de mouvements, parts et pièces les portent, et combien de pièces payées dans l'année sans montant lu.
    elements: number
    sansMontant: number
  }

/** L'année des salaires dont la 2502-SD est la prochaine à déposer : celle d'avant jusqu'au 15 janvier compris, l'année en cours
 *  ensuite (BOI-TPS-TS-40-20200624, § 280 ; `echeancesDeLEmployeur`). `aujourdHui` : AAAA-MM-JJ, à Paris. */
export function anneeDesSalairesAExaminer(aujourdHui: string): number {
  const annee = Number(aujourdHui.slice(0, 4))
  return aujourdHui <= `${annee}-01-15` ? annee - 1 : annee
}

/** La case de la 2035 des salaires où une catégorie de dépense range sa charge, ou rien. */
function caseDesSalaires(categorie: Pick<Categorie, 'poste_2035'> | undefined): CaseDesSalaires | null {
  const poste = categorie?.poste_2035
  if (!poste || posteRattache(poste, 'depense') === null) return null
  const code = caseDuPoste(poste)?.code
  return (CASES_DES_SALAIRES as readonly string[]).includes(code ?? '') ? code as CaseDesSalaires : null
}

export function taxeSurLesSalaires(e: EntreesTaxeSurLesSalaires): EtatTaxeSurLesSalaires {
  if (e.statut !== 'exonere') return { etat: 'sans_objet', raison: 'statut' }
  if (e.mode !== 'tresorerie') return { etat: 'sans_objet', raison: 'engagement' }
  if (e.motifDeLecture !== null) return { etat: 'illisible', motif: e.motifDeLecture }
  const deLAnnee = (date: string | null) => date !== null && date.startsWith(`${e.annee}-`)
  const centimes: Record<CaseDesSalaires, number> = { BB: 0, BC: 0 }
  let elements = 0
  let sansMontant = 0
  // Un dossier exonéré ne récupère pas la TVA : les parts se lisent au TTC, comme la 2035 les lit.
  const parts = [
    ...mouvementsAffectes(e.lignes, e.categories, false),
    ...partsDesVentilations(e.lignes, e.ventilations, e.categories, false),
  ]
  for (const p of parts) {
    if (p.nature !== 'depense' || !deLAnnee(p.ligne.date)) continue
    const code = caseDesSalaires(p.categorie)
    if (code === null) continue
    centimes[code] += Math.round(p.montantPoste * 100)
    elements++
  }
  const parId = new Map(e.categories.map((c) => [c.id, c]))
  for (const piece of e.pieces) {
    if (piece.statut !== 'validee' || piece.type_piece === 'vente') continue
    const code = caseDesSalaires(piece.categorie_id ? parId.get(piece.categorie_id) : undefined)
    if (code === null) continue
    const paiements = e.paiements.get(piece.id) ?? []
    const montant = montantRetenu(piece, false)
    if (montant === null) {
      if (paiements.some((x) => deLAnnee(x.date))) sansMontant++
      continue
    }
    const versees = centimesParDateSelon(piece, montant, paiements, true)
      .filter((x) => deLAnnee(x.date))
      .reduce((s, x) => s + x.centimes - x.centimesSansDate, 0)
    if (versees === 0) continue
    centimes[code] += versees
    elements++
  }
  if (centimes.BB + centimes.BC <= 0 && sansMontant === 0) return { etat: 'aucun_salaire', annee: e.annee }
  return {
    etat: 'a_examiner', annee: e.annee, salairesNetsCentimes: centimes.BB, chargesSocialesCentimes: centimes.BC, elements, sansMontant,
  }
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, sans nombre : le dossier entier est concerné ou ne l'est pas. */
export const LIBELLE_TAXE_SUR_LES_SALAIRES =
  'taxe sur les salaires à examiner — des salaires versés par un dossier exonéré de TVA'

/** 1 quand l'état est « à examiner », 0 sinon. */
export function nombreDeTaxeSurLesSalaires(etat: EtatTaxeSurLesSalaires): number {
  return etat.etat === 'a_examiner' ? 1 : 0
}

/** La ligne sous le libellé : les montants lus, la règle, les deux dispenses en mots, l'échéance — jamais un montant de taxe. */
export function detailDeLaTaxeSurLesSalaires(etat: EtatTaxeSurLesSalaires): string | undefined {
  if (etat.etat !== 'a_examiner') return undefined
  const sans = etat.sansMontant === 0 ? ''
    : ` (et ${etat.sansMontant === 1 ? 'une pièce payée' : `${etat.sansMontant} pièces payées`} dans l’année sans montant lu)`
  return `En ${etat.annee}, ${formatMoney(etat.salairesNetsCentimes / 100)} de salaires nets (ligne 9, BB) et `
    + `${formatMoney(etat.chargesSocialesCentimes / 100)} de charges sociales sur salaires (ligne 10, BC), lus comme la 2035${sans}. `
    + 'Un employeur qui n’est pas soumis à la TVA doit la taxe sur les salaires (service-public.gouv.fr, F22576). Il en est '
    + 'dispensé si son chiffre d’affaires de l’année précédente, toutes recettes comprises, n’excède pas les limites de la '
    + `franchise en base (BOI-TPS-TS-10-10-20, § 180), et elle n’est pas due si son montant annuel est inférieur à `
    + `${formatMoney(SEUIL_FRANCHISE_TAXE_SUR_LES_SALAIRES)}. L’application ne la calcule pas : à examiner par le cabinet, `
    + `la déclaration n° 2502-SD des salaires de ${etat.annee} étant due le 15 janvier ${etat.annee + 1}.`
}

// ── Le calendrier du cabinet ───────────────────────────────────────────────────────────────────────────────────────────

/** Les échéances de l'employeur (`echeancesDeLEmployeur`) qu'un dossier doit voir : aucune pour un dossier en franchise
 *  (dispensé, TS-003) ou redevable de la TVA quand le statut est LU ; à préciser (`null`) ou exonéré, toutes, comme hier. */
export function echeancesDeLEmployeurSelonLeStatut(echeances: readonly EcheanceFiscale[], statut: StatutTva | null): EcheanceFiscale[] {
  return statut === 'franchise' || statut === 'redevable' ? [] : [...echeances]
}
