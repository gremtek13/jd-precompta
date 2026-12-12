import { tableauDesImmobilisations, totauxDesLignes } from './declaration2035SD'
import type { SortiesDuRegistre } from './sortieDImmobilisation'
import type { Immobilisation, ModeComptable, ProfessionLiberale, StatutTva } from './types'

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
// S'Y AJOUTENT (comparaison n° 8, 04/12/2026, plus bas) le code du praticien médical et AJ, lus au clic par Clôture : C3 seul se pose,
// le reste se dit « à saisir ».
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
  /** Le code du praticien médical (NOT-061) : posé, « à saisir » en rouge, ou rien (`codeDuPraticien`). */
  codeDuPraticien: CodeDuPraticien | 'a_saisir' | null
  /** AJ, le nombre de mois d'une période plus courte que l'année (NOT-060) : « à saisir » en rouge, ou rien. */
  dureeDeLaPeriode: 'a_saisir' | null
}

/** Aucune case déduite : le PDF est celui d'avant. */
export const CADRE_1_SANS_CASE: Cadre1ARemplir = {
  recettesDepenses: false, comptabiliteTenue: null, montantDesImmobilisations: null, codeDuPraticien: null, dureeDeLaPeriode: null,
}

// ─── LE PRATICIEN ET LA PÉRIODE (comparaison n° 8 : NOT-061, NOT-060 ; 04/12/2026) ───
//
// LE CODE DU PRATICIEN MÉDICAL. Notice 2035-NOT-SD 2026 (impots.gouv.fr, /sites/default/files/formulaires/2035-sd/2026/
// 2035-sd_5385.pdf, page 6, « Cadre 1 », renvoi (1) « nature de l'activité ») : « Pour les omnipraticiens et les spécialistes
// médicaux et chirurgicaux, indiquer, en outre, la situation au regard de la convention nationale : – C1 (conventionnés du
// secteur 1 sans droit à dépassement) – C2 (conventionnés du secteur 1 avec droit de dépassement), – C3 conventionnés du secteur
// 2 avec honoraires libres), – C0 (omnipraticiens et les spécialistes médicaux et chirurgicaux non conventionnés). » Le modèle
// 2026 de la 2035-A-SD lui donne sa case : « Code activité pour les praticiens médicaux », deux cellules à droite du libellé.
// Ce que la profession du volet social (`volet_social_pamc.profession`, par exercice, onglet Cotisations) en dit :
//   - `medecin_secteur_2` → C3 : le secteur 2 est celui des honoraires différents ; il n'existe qu'au sein de la convention (le
//     non-conventionné est hors de la convention, et hors des praticiens et auxiliaires médicaux conventionnés que la profession
//     du volet social désigne : `ProfessionPamc`).
//   - `medecin_secteur_1` → « à saisir » : le secteur 1 se partage entre C1 et C2, le droit permanent à dépassement (DP, que
//     BOI-BNC-SECT-40 § 1 nomme parmi les exceptions à l'interdiction de dépasser), que l'application ne tient nulle part — les
//     dépassements saisis (DSAW) ne le disent pas : un médecin de secteur 1 sans DP pratique aussi des dépassements exceptionnels
//     (DE). Deviner C1 mentirait pour un titulaire du DP.
//   - toute autre profession (sage-femme, chirurgien-dentiste, auxiliaire médical, CIPAV) : aucun code, la notice le réserve aux
//     omnipraticiens et aux spécialistes médicaux et chirurgicaux ; aucune profession saisie : rien (rien ne dit un médecin).
//   - C0, jamais : un médecin non conventionné n'a pas de profession dans le volet social.
export type CodeDuPraticien = 'C1' | 'C2' | 'C3' | 'C0'

export function codeDuPraticien(profession: ProfessionLiberale | null): CodeDuPraticien | 'a_saisir' | null {
  if (profession === 'medecin_secteur_2') return 'C3'
  if (profession === 'medecin_secteur_1') return 'a_saisir'
  return null
}

// AJ, « pour … mois » (NOT-060) : la notice 2035-NOT-SD 2026 ne dit rien de la case, et rien ne dit comment compter un mois
// commencé. L'année d'un début d'activité postérieur au 1er janvier (le début de l'onglet Cotisations, `debuts_d_activite`), la
// période est plus courte que l'année : AJ est due, et l'application ne la remplit pas — « à saisir » en rouge (CASESD-Q2 reste
// ouverte pour un début au premier d'un mois). Une cessation n'est tenue nulle part : rien ne la signale ici. Hors d'une telle
// année, AJ reste vide : l'année civile entière (NOT-014).
export function dureeDeLaPeriode(annee: number, debutActivite: string | null): 'a_saisir' | null {
  return debutDansLAnnee(annee, debutActivite) ? 'a_saisir' : null
}

/** Le début d'activité tombe dans l'année, après le 1er janvier : la première période est plus courte que l'année (CES-038). */
export function debutDansLAnnee(annee: number, debutActivite: string | null): boolean {
  if (debutActivite === null || !/^\d{4}-\d{2}-\d{2}$/.test(debutActivite)) return false
  return debutActivite > `${annee}-01-01` && debutActivite <= `${annee}-12-31`
}

/** Ce que Clôture lit au clic pour le cadre 1 : la profession du volet social de l'exercice et le début d'activité. */
export interface PraticienDuCadre1 {
  profession: ProfessionLiberale | null
  debutActivite: string | null
}

/** Le cadre déduit, complété du code du praticien et de AJ. Un cadre null (drapeau baissé, exercice validé) reste null. */
export function cadre1AvecLePraticien(cadre: Cadre1ARemplir | null, annee: number, p: PraticienDuCadre1): Cadre1ARemplir | null {
  if (cadre === null || !cadre.recettesDepenses) return cadre
  return { ...cadre, codeDuPraticien: codeDuPraticien(p.profession), dureeDeLaPeriode: dureeDeLaPeriode(annee, p.debutActivite) }
}

export interface EntreeDuCadre1 {
  annee: number
  mode: ModeComptable
  statutTva: StatutTva | null
  /** `dossiers.assujetti_tva` : ce que les montants du PDF ont suivi (`montantRetenu`). */
  assujettiTva: boolean
  /** Le registre lu EN ENTIER (le refus de Clôture), ou null : DA n'est pas déduite. */
  immobilisations: readonly Immobilisation[] | null
  /** Les sorties du registre que la 2035 a reçues, ou leur absence : un bien sorti avant l'exercice n'est plus au tableau I. */
  sorties: SortiesDuRegistre
}

/** La tenue que les montants suivent, ou null quand elle n'est pas certaine. */
export function comptabiliteTenue(statutTva: StatutTva | null, assujettiTva: boolean): ComptabiliteTenue | null {
  if (statutTva === 'redevable' && assujettiTva) return 'hors_taxe'
  if (statutTva === 'franchise' && !assujettiTva) return 'non_assujetti'
  return null
}

/** DA : le total de la colonne 4 du tableau I de la 2035-SD de l'exercice, à l'euro. */
export function montantDesImmobilisations(annee: number, immobilisations: readonly Immobilisation[], sorties: SortiesDuRegistre): number {
  // La colonne 4 ne dépend ni des cases de la 2035-B (CH ne sert qu'à la colonne 7), ni de la ligne (B), ni de la TVA
  // (colonnes 2 et 3) : le même tableau que la 2035-SD, dont seul le total de la colonne 4 est lu.
  const tableau = tableauDesImmobilisations({
    annee, formulaire: new Map(), immobilisations, assujettiTva: false, vehiculesSousLeBareme: 0, sorties,
  })
  return totauxDesLignes(tableau.lignes).base
}

export function cadre1Deduit(e: EntreeDuCadre1): Cadre1ARemplir {
  // En engagement, aucune 2035 : rien ne se déduit (et Clôture n'appelle pas ce module).
  if (e.mode !== 'tresorerie') return CADRE_1_SANS_CASE
  return {
    recettesDepenses: true,
    comptabiliteTenue: comptabiliteTenue(e.statutTva, e.assujettiTva),
    montantDesImmobilisations: e.immobilisations === null ? null : montantDesImmobilisations(e.annee, e.immobilisations, e.sorties),
    // Lus au clic seulement (`cadre1AvecLePraticien`) : la profession et le début d'activité ne sont pas lus par Clôture.
    codeDuPraticien: null,
    dureeDeLaPeriode: null,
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
