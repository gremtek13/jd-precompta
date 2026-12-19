import { planPourJuger, type BanquesDuDossier } from './banqueDuMouvement'
import { ecritureConforme, ecrituresSansPieceParMouvement, type LigneEcritureMouvement, type MouvementBancaire } from './affectationBanque'
import { libellerLEcritureDuReleve } from './libellesDuReleve'
import { compteDesAutresImpots, partAutresImpots } from './autresImpotsDesCotisations'
import { refusEcritSurUnCompteDeBilan, refusPaieUneDeclarationTva } from './classementsDuMouvement'
import { euroCommeLaBase, remplirModele } from './encaissementsFactures'
import { formatDate, formatMoney } from './format'
import type { PlanComptable } from './planComptable'
import { REFUS_REGLE_EN_GROUPE } from './reglementGroupe'
import { REFUS_MOUVEMENT_IGNORE, SENS_DES_REGLES_IGNOREES_EXPORTE } from './sensDesReglesIgnorees'
import type { CotisationDeclaree, EcritureBrouillon, ModeComptable } from './types'
import { estFigee } from './validationExercice'

// UNE ÉCHÉANCE DE COTISATION RAPPROCHÉE D'UN MOUVEMENT S'ÉCRIT (ligne 26.6 de la feuille de route,
// étape b).
//
// Le rapprochement ne posait que le lien : ni écriture au brouillon ni ligne au FEC, et le compte 512 de
// l'application ne retrouvait pas le prélèvement de l'Urssaf. La 2035 comptait la cotisation, à son
// échéance ; le FEC, rien.
//
// CE QUI S'ÉCRIT, à la date et dans le sens du mouvement : la cotisation au 646000 (cotisations sociales
// personnelles de l'exploitant), face à la banque. En TRÉSORERIE (BNC), la CSG-CRDS de l'échéance, quand
// elle est saisie, passe ENTIÈRE au 108000 (compte de l'exploitant) : c'est ce que fait l'expert-comptable
// du cabinet sur une 2035 déposée (CLAUDE.md, 22/09/2026) — la part déductible est réintroduite en BV hors
// comptabilité, la part non déductible n'apparaît nulle part. C'est aussi ce que fait déjà le moteur de la
// 2035 (`partCsgNonDeductible`), si bien que l'écriture et la déclaration disent la même chose. En
// ENGAGEMENT (BIC, IS), tout va au 646000 : la cotisation est une charge de l'entreprise, et la part non
// déductible d'un exploitant se réintègre sur la liasse, que l'application ne produit pas.
//
// UN PRÉLÈVEMENT PAIE UNE ÉCHÉANCE POSITIVE (un appel), UN ENCAISSEMENT REÇOIT UNE ÉCHÉANCE NÉGATIVE (un
// remboursement) — `sensCotisationCoherent`. L'écriture suit le sens du mouvement : un remboursement
// crédite le 646000, et le 108000 de sa CSG-CRDS.
//
// L'écriture est composée ICI (testée) ; la fonction SQL `rapprocher_cotisation` la VÉRIFIE ligne à ligne
// contre le mouvement, l'échéance et le modèle du dossier, puis l'écrit AVEC le rapprochement, dans une
// transaction (voir supabase/essais/cotisationRapprochee.sql).

const centimes = (n: number) => Math.round(n * 100)
const auCentime = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6

// VALID-COTIS-Q1 (la n° 59, `cotisations_a_la_validation`, en production depuis le 19/12/2026, 329, par l'outil,
// VALIDCOTIS-migration (A)) : la base retient la validation d'un exercice dont une échéance rapprochée n'a pas son écriture, et la
// juge sur les seules lignes PROPRES au mouvement (ni pièce, ni facture, ni encaissement : celles que `rapprocher_cotisation`
// remplace), au centime EXACT. LEVÉ (la migration rangée dans l'export, dans le même commit), l'écran juge comme elle
// (`cotisationsAEcrire`) : le préalable qu'il dit avant le clic est le refus qu'elle rendrait. BAISSÉ — l'état d'avant, que les
// tests jouent encore par les fonctions `…Selon` —, l'écran d'hier, à deux centimes près, toute ligne sans pièce comptée ; c'est
// aussi le premier geste d'un retour : le drapeau rebaissé et l'application en ligne, puis le retour collé
// (supabase/preparees/retour/20261219150100_retour_cotisations_a_la_validation.sql). src/lib/cotisationsALaValidation.test.ts le
// confronte à son rangement.
export const COTISATIONS_A_LA_VALIDATION_PREVUES: boolean = true

/** Le montant d'une échéance : le versement saisi, sinon l'appel. Son SIGNE dit ce qu'elle est. */
export function montantDeLEcheance(c: Pick<CotisationDeclaree, 'montant_verse' | 'montant_appele'>): number {
  return c.montant_verse ?? c.montant_appele
}

// La CSG-CRDS que l'écriture porte au 108000, en valeur absolue : celle de l'échéance en trésorerie, quand
// elle est saisie ; rien en engagement.
export function csgDeLEcriture(c: Pick<CotisationDeclaree, 'montant_csg_crds'>, mode: ModeComptable): number {
  return mode === 'tresorerie' && c.montant_csg_crds != null ? Math.abs(c.montant_csg_crds) : 0
}

// LA PART « AUTRES IMPÔTS » QUE L'ÉCRITURE PORTE au compte du rôle `autres_impots` (EXP58-Q6, EXP58-Q7 ;
// lib/autresImpotsDesCotisations.ts) : la contribution à la formation professionnelle et la CURPS que l'Urssaf appelle avec
// les cotisations, en valeur absolue, quand elle est saisie — EN TRÉSORERIE COMME EN ENGAGEMENT : ce n'est pas une part de
// l'exploitant (la CSG-CRDS ne passe à son compte qu'en trésorerie, une règle de la 2035), c'est une charge d'impôt, que le
// plan comptable range en classe 63 dans les deux modes. Rien tant que le drapeau de sa migration est baissé : l'écriture
// d'hier.
export function autresImpotsDeLEcriture(c: Pick<CotisationDeclaree, 'montant_autres_impots'>): number {
  return partAutresImpots(c) ?? 0
}

// Les refus que la part ajoute à ceux de la CSG-CRDS, dans l'ordre de la base (`rapprocher_cotisation`,
// `enregistrer_paiement_personnel_cotisation`, migration `autres_impots_des_cotisations`) : une part qui n'est pas au centime ;
// une part qui dépasse ce qu'elle partage — seule quand l'écriture ne sépare pas de CSG-CRDS, avec elle sinon.
export const REFUS_PART_PAS_AU_CENTIME = 'La part « autres impôts » de cette échéance n’est pas au centime.'

function refusDuPartage(csg: number, impots: number, total: number): string | null {
  if (centimes(csg) + centimes(impots) <= centimes(total)) return null
  return csg === 0
    ? `La part « autres impôts » de cette échéance (${formatMoney(impots)}) dépasse le mouvement (${formatMoney(total)}).`
    : `La CSG-CRDS et la part « autres impôts » de cette échéance (${formatMoney(csg + impots)}) dépassent le mouvement (${formatMoney(total)}).`
}

export const REFUS_COTISATION_CLASSEE =
  'Ce mouvement est rapproché d’une pièce ou d’un emprunt, affecté à une catégorie, ventilé sur plusieurs comptes ou classé en virement personnel : annule d’abord ce classement.'

// Pourquoi ce mouvement ne peut pas être rapproché de cette échéance, dit AVANT d'écrire. La base refait
// les mêmes refus, dans le même ordre (`rapprocher_cotisation`) — plus deux que l'écran ne peut pas dire
// d'ici : l'échéance déjà rapprochée d'un AUTRE mouvement (l'écran ne propose que celles qu'aucun ne paie)
// et l'écriture validée. Un mouvement déjà rapproché d'une échéance n'est pas refusé : un nouveau
// rapprochement remplace le précédent.
//
// UNE ÉCHÉANCE PAYÉE DEPUIS LE COMPTE PERSONNEL ne se paie pas aussi par un mouvement (lib/cotisationPersonnelle.ts) :
// la base le refuse au moment où le mouvement la désignerait — le déclencheur `garder_mouvement_paiement_personnel`,
// après tous les refus de la fonction —, d'où ce refus en dernier, sous ses mots.
//
// UN MOUVEMENT IGNORÉ ne paie pas une échéance (REGLES-Q1 ; la migration `sens_des_regles_ignorees`, préparée,
// lib/sensDesReglesIgnorees.ts) : le refus neuf de la base, après celui d'un mouvement classé — un virement personnel,
// « ignoré » lui aussi, garde ces mots-là — et avant celui du zéro. Le drapeau baissé, rien de plus : la base d'aujourd'hui
// rapproche encore un mouvement ignoré, et l'écran ne dit pas un refus qu'elle ne fait pas.
export function refusRapprochementCotisationSelon(
  parSens: boolean,
  ligne: MouvementBancaire,
  cotisation: Pick<CotisationDeclaree, 'montant_verse' | 'montant_appele' | 'montant_csg_crds' | 'montant_autres_impots' | 'paiement_personnel_le'>,
  mode: ModeComptable,
): string | null {
  if (ligne.reglement_groupe) return REFUS_REGLE_EN_GROUPE
  const surUnCompteDeBilan = refusEcritSurUnCompteDeBilan(ligne)
  if (surUnCompteDeBilan) return surUnCompteDeBilan
  const paieUneDeclaration = refusPaieUneDeclarationTva(ligne)
  if (paieUneDeclaration) return paieUneDeclaration
  if (ligne.piece_id || ligne.categorie_id || ligne.emprunt_id || ligne.ventilee || ligne.prelevement_personnel) {
    return REFUS_COTISATION_CLASSEE
  }
  if (parSens && ligne.statut === 'ignoree') return REFUS_MOUVEMENT_IGNORE.message
  if (ligne.montant === 0) return 'Un mouvement de zéro euro n’a rien à écrire.'
  const montant = montantDeLEcheance(cotisation)
  if (montant === 0) return 'Une échéance de zéro euro ne se rapproche pas.'
  if (montant > 0 && ligne.montant > 0) {
    return 'Ce mouvement est un encaissement : il ne paie pas un appel de cotisation. Un remboursement se rapproche d’une échéance négative.'
  }
  if (montant < 0 && ligne.montant < 0) {
    return 'Cette échéance est négative — un remboursement : un prélèvement ne la paie pas.'
  }
  const csg = csgDeLEcriture(cotisation, mode)
  if (!auCentime(csg)) return 'La CSG-CRDS de cette échéance n’est pas au centime.'
  if (centimes(csg) > centimes(Math.abs(ligne.montant))) {
    return `La CSG-CRDS de cette échéance (${formatMoney(csg)}) dépasse le mouvement (${formatMoney(Math.abs(ligne.montant))}).`
  }
  // La part, saisie et le drapeau levé seulement : sans elle, rien de plus que les refus de la CSG-CRDS.
  const impots = autresImpotsDeLEcriture(cotisation)
  if (impots > 0 && !auCentime(impots)) return REFUS_PART_PAS_AU_CENTIME
  const partage = impots > 0 ? refusDuPartage(csg, impots, Math.abs(ligne.montant)) : null
  if (partage) return partage
  if (cotisation.paiement_personnel_le) {
    return `Cette échéance est payée depuis le compte personnel, le ${formatDate(cotisation.paiement_personnel_le)} : un mouvement ne la paie pas aussi.`
  }
  return null
}

/** Les refus de `rapprocher_cotisation`, dits avant d'écrire, selon le drapeau du module. */
export function refusRapprochementCotisation(
  ligne: MouvementBancaire,
  cotisation: Pick<CotisationDeclaree, 'montant_verse' | 'montant_appele' | 'montant_csg_crds' | 'montant_autres_impots' | 'paiement_personnel_le'>,
  mode: ModeComptable,
): string | null {
  return refusRapprochementCotisationSelon(SENS_DES_REGLES_IGNOREES_EXPORTE, ligne, cotisation, mode)
}

// CE QUI DÉCIDE QU'UN PAIEMENT DEPUIS LE COMPTE PERSONNEL PEUT S'ÉCRIRE, d'après les seuls montants de l'échéance et le
// modèle du dossier : les refus de `enregistrer_paiement_personnel_cotisation` qui ne tiennent qu'à eux, sous ses mots
// et dans son ordre. Ils vivent ici, et non dans lib/cotisationPersonnelle.ts qui les reprend à leur rang, parce que
// `cotisationsComptees` en a besoin : un paiement qui ne PEUT pas s'écrire ne date rien, comme un rapprochement.
export const REFUS_MONTANTS_PAIEMENT_PERSONNEL = [
  { cle: 'echeance_nulle', modele: "Une échéance de zéro euro n'a rien à payer." },
  { cle: 'montant_centime', modele: "Le montant de cette échéance n'est pas au centime." },
  { cle: 'csg_centime', modele: "La CSG-CRDS de cette échéance n'est pas au centime." },
  { cle: 'csg_depasse', modele: 'La CSG-CRDS de cette échéance (% €) dépasse son montant (% €).' },
] as const

// Les trois que la part « autres impôts » ajoute, à la suite, sous les mots de la migration `autres_impots_des_cotisations`
// (préparée) : ils n'existent en base qu'avec elle — la liste du drapeau baissé est celle d'hier, que l'export confronte.
export const REFUS_PART_AUTRES_IMPOTS_PAIEMENT_PERSONNEL = [
  { cle: 'part_centime', modele: "La part « autres impôts » de cette échéance n'est pas au centime." },
  { cle: 'part_depasse', modele: 'La part « autres impôts » de cette échéance (% €) dépasse son montant (% €).' },
  { cle: 'csg_part_depasse', modele: 'La CSG-CRDS et la part « autres impôts » de cette échéance (% €) dépassent son montant (% €).' },
] as const

export type CleRefusMontantsPaiementPersonnel =
  | (typeof REFUS_MONTANTS_PAIEMENT_PERSONNEL)[number]['cle'] | (typeof REFUS_PART_AUTRES_IMPOTS_PAIEMENT_PERSONNEL)[number]['cle']

/** Les refus des montants, dans l'ordre de la fonction, selon le drapeau de la part « autres impôts ». */
export function refusMontantsPaiementPersonnelSelon(prevus: boolean): readonly { cle: CleRefusMontantsPaiementPersonnel; modele: string }[] {
  return prevus ? [...REFUS_MONTANTS_PAIEMENT_PERSONNEL, ...REFUS_PART_AUTRES_IMPOTS_PAIEMENT_PERSONNEL] : REFUS_MONTANTS_PAIEMENT_PERSONNEL
}

export interface RefusMontantsPaiementPersonnel {
  cle: CleRefusMontantsPaiementPersonnel
  message: string
}

// Le montant de l'échéance (le versement saisi, sinon l'appel) ; en trésorerie, sa CSG-CRDS, qui ne peut pas le
// dépasser — sa part au 646000 serait négative. Les montants se comparent en CENTIMES ENTIERS, comme la base.
export function refusMontantsDuPaiementPersonnel(
  cotisation: Pick<CotisationDeclaree, 'montant_verse' | 'montant_appele' | 'montant_csg_crds' | 'montant_autres_impots'>,
  mode: ModeComptable,
): RefusMontantsPaiementPersonnel | null {
  const refus = (cle: CleRefusMontantsPaiementPersonnel, ...valeurs: string[]): RefusMontantsPaiementPersonnel => ({
    cle, message: remplirModele(refusMontantsPaiementPersonnelSelon(true).find((r) => r.cle === cle)!.modele, valeurs),
  })
  const montant = montantDeLEcheance(cotisation)
  if (montant === 0) return refus('echeance_nulle')
  if (!auCentime(montant)) return refus('montant_centime')
  const csg = csgDeLEcriture(cotisation, mode)
  if (!auCentime(csg)) return refus('csg_centime')
  if (centimes(csg) > centimes(Math.abs(montant))) {
    return refus('csg_depasse', euroCommeLaBase(centimes(csg)), euroCommeLaBase(centimes(Math.abs(montant))))
  }
  // La part « autres impôts » (EXP58-Q6) : nulle le drapeau baissé, et rien de plus qu'hier.
  const impots = autresImpotsDeLEcriture(cotisation)
  if (impots > 0 && !auCentime(impots)) return refus('part_centime')
  if (impots > 0 && centimes(csg) + centimes(impots) > centimes(Math.abs(montant))) {
    return csg === 0
      ? refus('part_depasse', euroCommeLaBase(centimes(impots)), euroCommeLaBase(centimes(Math.abs(montant))))
      : refus('csg_part_depasse', euroCommeLaBase(centimes(csg) + centimes(impots)), euroCommeLaBase(centimes(Math.abs(montant))))
  }
  return null
}

// L'écriture d'une échéance rapprochée, une ligne par compte NON NUL : la base ne compte pas une ligne à
// zéro euro (une échéance faite toute de CSG-CRDS) et refuse l'écriture qui en porterait une. LE SENS
// VIENT DU SIGNE DU MOUVEMENT : un prélèvement débite le 646000 et crédite la banque, un remboursement
// l'inverse. Calculée en centimes, pour que les lignes s'équilibrent exactement. La banque, les cotisations de
// l'exploitant et son compte (la CSG-CRDS) sont ceux du PLAN du dossier, que `rapprocher_cotisation` relit au même plan.
// La part « autres impôts » (EXP58-Q6), saisie le drapeau levé, va au compte du rôle `autres_impots` (637800 par défaut), et
// la cotisation baisse d'autant ; sans elle, sa ligne est à zéro, donc absente : l'écriture d'hier, à l'octet près.
export function ecritureDeLaCotisation(
  ligne: MouvementBancaire,
  cotisation: Pick<CotisationDeclaree, 'montant_csg_crds' | 'montant_autres_impots'>,
  mode: ModeComptable,
  plan: PlanComptable,
): LigneEcritureMouvement[] {
  const total = centimes(Math.abs(ligne.montant))
  const csg = centimes(csgDeLEcriture(cotisation, mode))
  const impots = centimes(autresImpotsDeLEcriture(cotisation))
  const sortie = ligne.montant < 0
  const sensCompte = sortie ? 'debit' : 'credit'
  const lignes: Omit<LigneEcritureMouvement, 'libelle'>[] = [
    { compte: plan.banque, sens: sortie ? 'credit' : 'debit', montant: total / 100 },
    { compte: plan.cotisations_exploitant, sens: sensCompte, montant: (total - csg - impots) / 100 },
    { compte: plan.exploitant, sens: sensCompte, montant: csg / 100 },
    { compte: compteDesAutresImpots(plan), sens: sensCompte, montant: impots / 100 },
  ]
  // Le libellé, de la règle seule (lib/libellesDuReleve.ts, JJ1-Q1) : un remboursement reçu ne recopie pas la banque.
  return libellerLEcritureDuReleve(ligne, lignes.filter((l) => l.montant > 0))
}

export interface CotisationComptee {
  cotisation: CotisationDeclaree
  // La date à laquelle elle compte : celle du mouvement qui la paie, sinon son échéance.
  date: string
  // Ce qu'elle pèse en charge, SIGNÉ : un paiement positif, un remboursement négatif.
  montant: number
  // Sa CSG-CRDS, dans le même sens que `montant` ; nulle quand elle n'est pas saisie — inconnue, surtout
  // pas zéro (voir `partCsgNonDeductible`).
  csgCrds: number | null
  // Sa part « autres impôts » (la CFP et la CURPS, EXP58-Q6), dans le même sens que `montant` : elle sort de BK et de BT et
  // entre en BS. Nulle quand elle n'est pas saisie, ou le drapeau de sa migration baissé — toute l'échéance reste en BK.
  autresImpots: number | null
  // Le mouvement qui la paie, quand le rapprochement le connaît et qu'il s'écrit.
  ligne: MouvementBancaire | null
  // Le jour de son paiement depuis le compte personnel (lib/cotisationPersonnelle.ts), quand c'est lui qui la date —
  // donc quand il peut s'écrire. Jamais avec `ligne` : une échéance se paie par l'un ou par l'autre.
  paiementPersonnel: string | null
  // Pourquoi son rapprochement, ou son paiement depuis le compte personnel, ne s'écrit pas, quand elle en a un qui ne
  // le peut pas : elle reste alors comptée à son échéance, et la concordance de la 2035 le dit au lieu de la croire
  // sans paiement.
  refus: string | null
}

// LA DATE ET LE MONTANT AUXQUELS UNE ÉCHÉANCE COMPTE — pour la 2035, la situation intermédiaire et
// l'estimation, qui ne doivent pas le décider chacune de leur côté.
//
// PAYÉE PAR UN MOUVEMENT RAPPROCHÉ, elle compte à la date de ce mouvement et pour son montant : le
// bénéfice non commercial se détermine sur les dépenses PAYÉES (CGI, art. 93), et c'est la date et le
// montant de l'écriture, donc du FEC. Une échéance de décembre prélevée en janvier compte l'année du
// prélèvement — la 2035 et le FEC disent enfin la même année. Sa CSG-CRDS reste celle saisie sur
// l'échéance, dans le sens du paiement.
//
// PAYÉE DEPUIS LE COMPTE PERSONNEL DE L'EXPLOITANT (lib/cotisationPersonnelle.ts), elle compte au jour de ce paiement,
// pour son montant — le versement saisi, sinon l'appel : c'est la date et le montant de son écriture, face au compte du
// dirigeant. Sa CSG-CRDS est celle saisie, dans le sens du paiement, comme pour un prélèvement.
//
// SANS MOUVEMENT NI PAIEMENT PERSONNEL, elle compte à son échéance, pour le versement saisi ou à défaut l'appel — la
// règle d'avant, qui reste une SUPPOSITION : une échéance que personne n'a rapprochée n'est pas une échéance
// impayée. Et un rapprochement qui ne PEUT pas s'écrire (un encaissement sur un appel, un mouvement de
// zéro euro, une CSG-CRDS qui dépasse le mouvement) ne date rien : l'échéance reste comptée à son
// échéance, et la Checklist dit pourquoi (`rapprochementsCotisationRefuses`). Un paiement personnel qui ne peut pas
// s'écrire non plus (`refusMontantsDuPaiementPersonnel`) — la base l'a vérifié en le posant et fige ensuite les
// montants de l'échéance, mais une sauvegarde restaurée n'a pas eu ce juge.
//
// Le mode comptable est un paramètre OBLIGATOIRE : il décide si la CSG-CRDS passe au 108000, donc si une
// CSG-CRDS qui dépasse le mouvement empêche l'écriture. Seul le MODE compte ici, pas le compte des notes de
// frais : la base le lit de même (`rapprocher_cotisation`).
export function cotisationsComptees(
  cotisations: readonly CotisationDeclaree[],
  lignes: readonly MouvementBancaire[],
  mode: ModeComptable,
): CotisationComptee[] {
  const parCotisation = new Map<string, MouvementBancaire>()
  for (const l of lignes) {
    if (l.statut === 'rapprochee' && l.cotisation_id) parCotisation.set(l.cotisation_id, l)
  }
  return cotisations.map((cotisation) => {
    const ligne = parCotisation.get(cotisation.id)
    const refus = ligne ? refusRapprochementCotisation(ligne, cotisation, mode) : null
    if (ligne && !refus) {
      const montant = -ligne.montant
      const csgCrds = csgDansLeSensDe(montant, cotisation)
      const autresImpots = autresImpotsDansLeSensDe(montant, cotisation)
      return { cotisation, date: ligne.date, montant, csgCrds, autresImpots, ligne, paiementPersonnel: null, refus: null }
    }
    const paiement = !ligne ? cotisation.paiement_personnel_le ?? null : null
    const refusPersonnel = paiement ? refusMontantsDuPaiementPersonnel(cotisation, mode) : null
    if (paiement && !refusPersonnel) {
      const montant = montantDeLEcheance(cotisation)
      const csgCrds = csgDansLeSensDe(montant, cotisation)
      const autresImpots = autresImpotsDansLeSensDe(montant, cotisation)
      return { cotisation, date: paiement, montant, csgCrds, autresImpots, ligne: null, paiementPersonnel: paiement, refus: null }
    }
    const montant = montantDeLEcheance(cotisation)
    return {
      cotisation, date: cotisation.echeance, montant,
      csgCrds: csgDansLeSensDe(montant, cotisation), autresImpots: autresImpotsDansLeSensDe(montant, cotisation),
      ligne: null, paiementPersonnel: null, refus: refus ?? refusPersonnel?.message ?? null,
    }
  })
}

// LA CSG-CRDS D'UNE ÉCHÉANCE, DANS LE SENS DE CE QU'ELLE PÈSE — la même règle pour ses trois façons de compter (un
// mouvement rapproché, le compte personnel, son échéance). Le décompte de l'Urssaf l'imprime en positif, remboursement
// compris : c'est le montant de l'échéance qui dit si elle se paie ou se rembourse. L'échéance comptée à son échéance
// prenait la saisie telle quelle : un remboursement de 300 €, dont 30 € de CSG-CRDS, ôtait 330 € de BK et AJOUTAIT
// 21,03 € de CSG déductible en BV, quand le même remboursement rapproché de son crédit ôtait 270 € et 21,03 €
// (relecture du 31/10/2026). Inconnue, elle reste inconnue (`null`), surtout pas zéro.
export function csgDansLeSensDe(montant: number, cotisation: Pick<CotisationDeclaree, 'montant_csg_crds'>): number | null {
  return cotisation.montant_csg_crds == null ? null : Math.sign(montant) * Math.abs(cotisation.montant_csg_crds)
}

// LA PART « AUTRES IMPÔTS » D'UNE ÉCHÉANCE, DANS LE SENS DE CE QU'ELLE PÈSE — la règle de la CSG-CRDS : saisie en positif, son
// signe est celui du montant (un remboursement la rend). Nulle sans part, ou le drapeau de sa migration baissé.
export function autresImpotsDansLeSensDe(montant: number, cotisation: Pick<CotisationDeclaree, 'montant_autres_impots'>): number | null {
  const part = partAutresImpots(cotisation)
  return part == null ? null : Math.sign(montant) * part
}

// L'échéance compte-t-elle à son échéance, faute de paiement connu qui la date ? Ni un prélèvement rapproché qui
// s'écrit, ni un paiement depuis le compte personnel qui s'écrit : c'est la SUPPOSITION que Clôture liste.
export function compteeASonEcheance(c: Pick<CotisationComptee, 'ligne' | 'paiementPersonnel'>): boolean {
  return c.ligne === null && c.paiementPersonnel === null
}

export interface RapprochementCotisation<L extends MouvementBancaire = MouvementBancaire> {
  ligne: L
  cotisation: CotisationDeclaree
}

// Les mouvements rapprochés d'une échéance LUE, avec elle. Une échéance absente de la liste fournie (une
// lecture partielle, que l'écran signale) écarte le mouvement : on n'écrit pas ce qu'on n'a pas lu.
function rapprochementsDeCotisation<L extends MouvementBancaire>(
  lignes: readonly L[],
  cotisations: readonly CotisationDeclaree[],
): RapprochementCotisation<L>[] {
  const parId = new Map(cotisations.map((c) => [c.id, c]))
  const rapprochements: RapprochementCotisation<L>[] = []
  for (const ligne of lignes) {
    if (ligne.statut !== 'rapprochee' || !ligne.cotisation_id) continue
    const cotisation = parId.get(ligne.cotisation_id)
    if (cotisation) rapprochements.push({ ligne, cotisation })
  }
  return rapprochements
}

// LES ÉCHÉANCES PAYÉES À ÉCRIRE : rapprochées d'un mouvement, et dont l'écriture n'est pas celle que le
// rapprochement produirait aujourd'hui. Le cas réel est l'écriture ABSENTE — une échéance rapprochée avant
// le 01/10/2026, quand le rapprochement n'écrivait rien : elle manque au FEC et à la trésorerie, et rien
// ne le dit. Le reste — un autre compte, un autre montant, un autre sens, une autre date — vient d'une
// CSG-CRDS saisie ou corrigée sur l'échéance APRÈS le rapprochement, ou d'un autre chemin : « Écrire »
// rejoue le rapprochement, et la base remplace l'écriture.
//
// Un rapprochement qui ne PEUT pas s'écrire n'est pas rendu : « Écrire » échouerait. Il est rendu à part,
// avec sa raison (`rapprochementsCotisationRefuses`).
//
// NI UN PAIEMENT D'UN EXERCICE FIGÉ PAR LA VALIDATION : la base n'y écrit plus (« aucune écriture ne s'y passe
// plus »), et le compter dans « Écrire les N » proposerait un geste voué à l'échec — dans la Checklist, un point que
// rien ne lève. Une échéance compte à la date du mouvement qui la paie : c'est elle qui dit l'exercice. Sans valeur
// par défaut : passer `null` revient à tout comparer, ce que fait l'écran qui MONTRE l'état de chaque échéance.
export function cotisationsAEcrire<L extends MouvementBancaire>(
  ecritures: readonly EcritureBrouillon[],
  lignes: readonly L[],
  cotisations: readonly CotisationDeclaree[],
  mode: ModeComptable,
  frontiere: string | null,
  // Le plan du dossier : l'écriture attendue se recompose à ses comptes.
  plan: PlanComptable,
  // La banque de chaque mouvement (MCB5, lib/banqueDuMouvement.ts) : l'écriture attendue se recompose au 512 de SON
  // compte bancaire ; drapeau baissé, le plan lui-même. Un mouvement dont la banque ne se sait pas n'est pas jugé.
  banques: BanquesDuDossier,
): RapprochementCotisation<L>[] {
  return cotisationsAEcrireSelon(COTISATIONS_A_LA_VALIDATION_PREVUES, ecritures, lignes, cotisations, mode, frontiere, plan, banques)
}

// Les deux jugements de l'écriture d'une échéance rapprochée, selon le drapeau de VALID-COTIS-Q1, sans valeur par défaut : le
// test joue les deux. `auCentimeExact` : celui du filet de la base (`garder_cotisations_a_la_validation`) — les lignes propres
// au mouvement, chaque montant au centime et égal à celui de l'écriture composée, à la date du mouvement ; sinon celui d'hier.
export function cotisationsAEcrireSelon<L extends MouvementBancaire>(
  auCentimeExact: boolean,
  ecritures: readonly EcritureBrouillon[],
  lignes: readonly L[],
  cotisations: readonly CotisationDeclaree[],
  mode: ModeComptable,
  frontiere: string | null,
  plan: PlanComptable,
  banques: BanquesDuDossier,
): RapprochementCotisation<L>[] {
  const parLigne = auCentimeExact ? lignesPropresParMouvement(ecritures) : ecrituresSansPieceParMouvement(ecritures)
  const conforme = auCentimeExact ? ecritureExacte : ecritureConforme
  return rapprochementsDeCotisation(lignes, cotisations).filter(({ ligne, cotisation }) => {
    if (estFigee(ligne.date, frontiere) || refusRapprochementCotisation(ligne, cotisation, mode)) return false
    const duMouvement = planPourJuger(plan, ligne, banques)
    return !!duMouvement && !conforme(parLigne.get(ligne.id) ?? [], ecritureDeLaCotisation(ligne, cotisation, mode, duMouvement), ligne.date)
  })
}

// L'EXERCICE OÙ SE JUGE L'ÉCRITURE D'UNE ÉCHÉANCE RAPPROCHÉE, comme le filet de la base (`garder_cotisations_a_la_validation`) :
// celui de son mouvement ; levé, aussi celui où une ligne PROPRE du mouvement est datée. La date d'un mouvement changée après son
// écriture (aucun écran ne la change ; l'API le peut) laisse l'écriture dans l'exercice d'où il est parti : la base refuse de
// valider celui-ci ainsi, sinon le mouvement ne s'écrirait plus jamais (la relecture adverse du 19/12/2026, F4). Un mouvement figé
// par une validation précédente n'est pas rendu par les deux jugements (`estFigee`), comme la base l'excepte. Sans valeur par
// défaut : le test joue les deux états.
export function jugeeDansLExerciceSelon(
  auCentimeExact: boolean,
  ecritures: readonly EcritureBrouillon[],
  dansLExercice: (date: string) => boolean,
): (ligne: Pick<MouvementBancaire, 'id' | 'date'>) => boolean {
  if (!auCentimeExact) return (ligne) => dansLExercice(ligne.date)
  const ecritsDansLExercice = new Set<string>()
  for (const [id, lignes] of lignesPropresParMouvement(ecritures)) {
    if (lignes.some((e) => dansLExercice(e.date))) ecritsDansLExercice.add(id)
  }
  return (ligne) => dansLExercice(ligne.date) || ecritsDansLExercice.has(ligne.id)
}

export function jugeeDansLExercice(
  ecritures: readonly EcritureBrouillon[],
  dansLExercice: (date: string) => boolean,
): (ligne: Pick<MouvementBancaire, 'id' | 'date'>) => boolean {
  return jugeeDansLExerciceSelon(COTISATIONS_A_LA_VALIDATION_PREVUES, ecritures, dansLExercice)
}

// Les lignes PROPRES à chaque mouvement, celles que `rapprocher_cotisation` retire et réécrit (`ligne_bancaire_id` posé, ni
// `piece_id`, ni `facture_id`, ni `encaissement_id`) : un mouvement libéré de ses encaissements garde leurs lignes, qui ne sont
// pas l'écriture de sa cotisation (lib/mouvementsDesVentes.ts, « les fonctions du relevé ne touchent que les lignes propres »).
function lignesPropresParMouvement(ecritures: readonly EcritureBrouillon[]): Map<string, EcritureBrouillon[]> {
  const parLigne = new Map<string, EcritureBrouillon[]>()
  for (const e of ecritures) {
    if (!e.ligne_bancaire_id || e.piece_id || e.facture_id || e.encaissement_id) continue
    const groupe = parLigne.get(e.ligne_bancaire_id)
    if (groupe) groupe.push(e)
    else parLigne.set(e.ligne_bancaire_id, [e])
  }
  return parLigne
}

// L'écriture présente est-elle EXACTEMENT celle attendue — les mêmes lignes en multiensemble (compte, sens, montant au
// centime), toutes à la date du mouvement ? Le jugement du filet de la base, en centimes entiers : un centime d'écart suffit.
function ecritureExacte(presentes: readonly EcritureBrouillon[], attendues: readonly LigneEcritureMouvement[], date: string): boolean {
  if (presentes.length !== attendues.length) return false
  const restantes = [...presentes]
  for (const a of attendues) {
    const i = restantes.findIndex((e) => e.compte === a.compte && e.sens === a.sens && e.date === date
      && auCentime(e.montant) && centimes(e.montant) === centimes(a.montant))
    if (i < 0) return false
    restantes.splice(i, 1)
  }
  return true
}

export interface RapprochementCotisationRefuse<L extends MouvementBancaire = MouvementBancaire> extends RapprochementCotisation<L> {
  raison: string
}

// LES RAPPROCHEMENTS QUI NE S'ÉCRIVENT PAS — posés avant que le rapprochement s'écrive, quand l'écran
// proposait une échéance sans regarder le sens : un encaissement rapproché d'un appel (mesuré le
// 01/10/2026 : deux, dans un bac à sable), un mouvement de zéro euro, ou une CSG-CRDS saisie depuis, qui
// dépasse le mouvement. Ils ne datent rien (`cotisationsComptees`) et n'ont pas d'écriture : le geste est
// d'annuler le rapprochement, ou de corriger l'échéance.
//
// Rien d'un exercice figé par la validation : le mouvement ne change plus, ni l'échéance qu'il paie — aucun des deux
// gestes n'y est plus possible, et le dire serait réclamer ce que la base refuse.
export function rapprochementsCotisationRefuses<L extends MouvementBancaire>(
  lignes: readonly L[],
  cotisations: readonly CotisationDeclaree[],
  mode: ModeComptable,
  frontiere: string | null,
): RapprochementCotisationRefuse<L>[] {
  return rapprochementsDeCotisation(lignes, cotisations).flatMap(({ ligne, cotisation }) => {
    if (estFigee(ligne.date, frontiere)) return []
    const raison = refusRapprochementCotisation(ligne, cotisation, mode)
    return raison ? [{ ligne, cotisation, raison }] : []
  })
}

// CE QUE LE RETRAIT D'UNE ÉCHÉANCE DÉFAIT, dit dans sa confirmation — une confirmation nomme ce qu'on perd.
// `supprimer_echeance_cotisation` remet à traiter le mouvement qui la paie et retire son écriture, dans la
// même transaction. Le mouvement est nommé quand on le connaît ; sur une lecture partielle du relevé, on
// ne sait pas s'il y en a un, et la phrase le dit au conditionnel plutôt que d'affirmer « aucun ».
export function avertissementRetraitEcheance(
  paiement: Pick<MouvementBancaire, 'date' | 'montant'> | null,
  releveLuEnEntier: boolean,
): string {
  if (paiement) {
    const nature = paiement.montant > 0 ? 'Le remboursement' : 'Le prélèvement'
    return `${nature} du ${formatDate(paiement.date)} (${formatMoney(Math.abs(paiement.montant))}) qui la paie redevient à traiter, et son écriture est retirée du brouillon.`
  }
  if (!releveLuEnEntier) return 'Si un mouvement bancaire la paie, il redevient à traiter, et son écriture est retirée du brouillon.'
  return 'Aucun mouvement bancaire ne la paie.'
}
