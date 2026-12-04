import { tableauDesImmobilisations, totauxDesLignes } from './declaration2035SD'
import type { Immobilisation, ModeComptable, StatutTva } from './types'

// LES CASES DU CADRE 1 DE LA 2035-A QUI SE DÉDUISENT DE CE QUE L'APPLICATION TIENT DÉJÀ (docs/conceptions/66-cases-de-la-
// 2035-a-saisir.md, § 9 ; 04/12/2026). Module pur, sans pdf.js ni pdf-lib : gabaritCadre1.ts dit où l'écrire, remplir2035.ts
// l'écrit. Des quinze cases que l'application ne connaissait pas, trois se déduisent AVEC CERTITUDE, et rien d'autre :
//
//   - AK, « Résultat déterminé d'après les règles « recettes-dépenses » » (NOT-063) : la 2035 n'est produite que pour un
//     dossier tenu en trésorerie (Clôture, `modeComptable === 'engagement'` : « la 2035 n'est pas préparée ici »), et son
//     moteur compte les recettes encaissées et les dépenses payées (CGI art. 93, 1 ; `declaration2035.ts`). AL (créances-
//     dettes, l'option de l'art. 93 A) n'est jamais cochée : l'application ne la calcule pas.
//   - CV, « Comptabilité tenue : Hors taxe », ou AT, « Non assujetti à la TVA » (NOT-064) : la tenue que les montants du PDF
//     suivent EUX-MÊMES (`montantRetenu` : le HT pour un assujetti, BOI-BNC-BASE-20-10-30 § 60, le TTC sinon). CV pour un
//     dossier redevable (statut `redevable`, `assujetti_tva` vrai) ; AT pour la franchise en base (statut `franchise`,
//     `assujetti_tva` faux), que la notice range expressément sous AT (« AT se coche aussi par le bénéficiaire de la franchise
//     en base de l'article 293 B du CGI »). Un dossier EXONÉRÉ (art. 261 à 261 E) n'est coché nulle part : il est dans le champ
//     de la TVA sans en être redevable, et ni la notice ni le référentiel ne disent s'il coche AT (CASESD-Q1). Un statut à
//     préciser, ou un statut et un `assujetti_tva` qui se contrediraient, ne cochent rien. CW (taxe incluse) jamais :
//     l'application ne tient jamais un assujetti TTC.
//   - DA, « Montant des immobilisations (report du total des bases amortissables hors TVA déductible de la col. 4 du tableau I
//     de la déclaration n° 2035) » (NOT-066) : un REPORT, celui du total de la colonne 4 que la 2035-SD de l'application
//     imprime (`tableauDesImmobilisations`, puis `totauxDesLignes` — les mêmes fonctions, jamais une seconde règle). Nul, rien
//     ne s'écrit (une case vide vaut zéro).
//
// RIEN N'EST REMPLI À LA PLACE DU CABINET : une case sans source certaine reste vide, et la conception dit pourquoi (§ 9). Le PDF
// d'un exercice VALIDÉ (Clôture sur l'instantané, le paquet d'archive) ne reçoit pas ce cadre : l'instantané ne le scelle pas,
// et le papier reste celui qui a été validé (null à `remplir2035`).

// LEVÉ le 04/12/2026 : sans cadre (null) ou sans case déduite, le PDF est celui d'avant à l'octet près, et chaque case remplie
// est relue sur le vrai formulaire (remplir2035.test.ts, casesDeduites2035.test.ts, gabaritCadre1.test.ts).
export const CASES_DEDUITES_PREVUES = true

/** La tenue de la comptabilité au regard de la TVA que la 2035 suit : CV ou AT. */
export type ComptabiliteTenue = 'hors_taxe' | 'non_assujetti'

export interface Cadre1ARemplir {
  /** AK coché : le résultat déterminé d'après les règles « recettes-dépenses ». */
  recettesDepenses: boolean
  /** CV (hors taxe) ou AT (non assujetti), ou aucune case. */
  comptabiliteTenue: ComptabiliteTenue | null
  /** DA, à l'euro : le total de la colonne 4 du tableau I ; null, non déduit (le registre n'est pas passé). */
  montantDesImmobilisations: number | null
}

/** Aucune case déduite : le PDF est celui d'avant. */
export const CADRE_1_SANS_CASE: Cadre1ARemplir = { recettesDepenses: false, comptabiliteTenue: null, montantDesImmobilisations: null }

export interface EntreeDuCadre1 {
  annee: number
  mode: ModeComptable
  statutTva: StatutTva | null
  /** `dossiers.assujetti_tva` : ce que les montants du PDF ont suivi (`montantRetenu`). */
  assujettiTva: boolean
  /** Le registre lu EN ENTIER (le refus de Clôture), ou null : DA n'est pas déduite. */
  immobilisations: readonly Immobilisation[] | null
}

/** La tenue que les montants suivent, ou null quand elle n'est pas certaine. */
export function comptabiliteTenue(statutTva: StatutTva | null, assujettiTva: boolean): ComptabiliteTenue | null {
  if (statutTva === 'redevable' && assujettiTva) return 'hors_taxe'
  if (statutTva === 'franchise' && !assujettiTva) return 'non_assujetti'
  return null
}

/** DA : le total de la colonne 4 du tableau I de la 2035-SD de l'exercice, à l'euro. */
export function montantDesImmobilisations(annee: number, immobilisations: readonly Immobilisation[]): number {
  // La colonne 4 ne dépend ni des cases de la 2035-B (CH ne sert qu'à la colonne 7), ni de la ligne (B), ni de la TVA
  // (colonnes 2 et 3) : le même tableau que la 2035-SD, dont seul le total de la colonne 4 est lu.
  const tableau = tableauDesImmobilisations({
    annee, formulaire: new Map(), immobilisations, assujettiTva: false, vehiculesSousLeBareme: 0,
  })
  return totauxDesLignes(tableau.lignes).base
}

export function cadre1Deduit(e: EntreeDuCadre1): Cadre1ARemplir {
  // En engagement, aucune 2035 : rien ne se déduit (et Clôture n'appelle pas ce module).
  if (e.mode !== 'tresorerie') return CADRE_1_SANS_CASE
  return {
    recettesDepenses: true,
    comptabiliteTenue: comptabiliteTenue(e.statutTva, e.assujettiTva),
    montantDesImmobilisations: e.immobilisations === null ? null : montantDesImmobilisations(e.annee, e.immobilisations),
  }
}

/** Ce que Clôture passe à `remplir2035` : null drapeau baissé (le PDF d'avant), sinon les cases déduites. */
export function cadre1DuPdf(drapeau: boolean, e: EntreeDuCadre1): Cadre1ARemplir | null {
  return drapeau ? cadre1Deduit(e) : null
}

/** Les cases à cocher d'un cadre, dans l'ordre du formulaire. */
export function casesACocher(c: Cadre1ARemplir): string[] {
  return [
    ...(c.recettesDepenses ? ['AK'] : []),
    ...(c.comptabiliteTenue === 'hors_taxe' ? ['CV'] : c.comptabiliteTenue === 'non_assujetti' ? ['AT'] : []),
  ]
}
