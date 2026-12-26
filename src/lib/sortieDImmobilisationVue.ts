import type { BienAmortissable } from './amortissements'
import type { EtatDeLaSortieEcrite } from './etatDeLaSortieEcrite'
import { anneeDe, formatDate, formatMoney } from './format'
import { lireLesCentimes, MONTANT_POSITIF } from './saisieDecimale'
import {
  deduitsAnneeParAnnee, LIBELLES_DES_SORTIES, memeTaux, partsDesAnneesDuBien, plusEtMoinsValuesPourLa2035, propositionDe151Septies,
  REFUS_DE_DEUX_PARTS_D_UNE_ANNEE, sortieDUnBienAvecSesParts, tauxRetenuDeLaSortie, type ConditionsDe151Septies,
  type Fraction, type NatureDeLaSortie, type PartsDesAnneesDesBiens, type PlusEtMoinsValuesDeLa2035, type PropositionDe151Septies,
  type SortieAJuger, type SortieDUnBien,
} from './sortieDImmobilisation'
import { REFUS_DE_LA_GARDE_DES_SORTIES, type SortieEnBase } from './sortieDImmobilisationEnBase'
import { REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES } from './partProfessionnelleDesBiens'
import type { LectureDesRecettesDAvantLaReprise } from './recettesDAvantLaReprise'
import type { Immobilisation } from './types'
import { dateFigee } from './validationExercice'

// L'ÉCRAN DE LA SORTIE D'UN BIEN, SA RÈGLE ET SES MOTS (conception 63, § 6, SORTIE2). Pur : il lit une saisie, la juge par le module
// (`sortieDUnBien`) puis par les mots de la garde (`REFUS_DE_LA_GARDE_DES_SORTIES`), compose la ligne à écrire, et dit le calcul AVANT
// le clic. Il n'importe ni la base ni le réseau ; l'écran (pages/dossier/SortieDUnBien.tsx) n'en est que l'affichage.
//
// LES CHOIX, CHACUN EN UN ENDROIT (les réponses recommandées, en attendant le cabinet) :
// - SORTIE-Q1 (A), le jour de la sortie n'est pas amorti : `rangDeLaVeille` (lib/sortieDImmobilisation.ts) ;
// - SORTIE-Q2 (A), Q3 (A), Q4 (A), Q5 (A) : le module (`sortieDUnBien`, `amortissementsDeduits`) ;
// - SORTIE-Q6 (A) et Q7 (A), les conditions de 151 septies lues (le début d'activité, la case AD validée) : `conditionsDe151Septies` ;
// - SORTIE2-Q1 (B), qui remplace SORTIE-Q8 (B) : l'exonération retenue se garde avec la sortie, son taux (`tauxDeLaSaisie`), la même
//   pour toutes les sorties de l'exercice (`exerciceEtProposition` : un autre choix se dit, la 2035 les refuse toutes et
//   `sorties-a-reprendre` retient la validation), et la 2035 l'applique : `PHRASE_DU_CHOIX_DE_L_EXONERATION` ; SORTIE2Q1-Q2 (A) : de
//   plein droit (CGI, art. 151 septies, II), la case est cochée d'emblée au taux proposé, décochable (`exerciceEtProposition`), et
//   une exonération proposée mais non retenue se dit en attention (lib/sortiesDeLaValidation.ts, `exonerationsNonRetenues`) ;
// - SORTIE-Q9 (A), les écritures au FEC sous des rôles neufs, attendent leur migration : `PHRASE_DES_ECRITURES` ;
// - SORTIE-Q10 (A), l'étalement non traité : `PHRASE_DE_L_ETALEMENT` ;
// - les biens à usage mixte (conception 71, tranchées par le cabinet le 21/12/2026) : MIXTE2-Q2 (A) et Q3 (A), une année sans part
//   à la quote-part de la sortie, le résultat à la quote-part que la sortie garde (`sortieDUnBienAvecSesParts`) ; MIXTE3-Q1 (A), la
//   quote-part et son calcul dits avant le clic (`calculAvecLesParts`) ; MIXTE3-Q2 (A), une sortie datée d'une année qui précède une
//   part se refuse, aux mots de la garde inverse de la préparée 65 (`jugerLaSaisie`).

/** Ce que l'exonération de 151 septies lit du dossier (lib/sortiesDImmobilisationsLecture.ts). */
export interface ConditionsLues {
  debutActivite: string | null
  /** Les recettes (AD) de chaque exercice validé, en centimes ; un exercice sans instantané lisible y vaut nul. Le drapeau
   *  `RECETTES_D_AVANT_LA_REPRISE_PREVUES` levé, complétées des recettes saisies des deux années qui précèdent la première année
   *  tenue (SORTIE151-Q1 (A), lib/recettesDAvantLaReprise.ts, `recettesAvecCellesDAvantLaReprise`). */
  recettes: ReadonlyMap<number, number | null>
  /** Pourquoi une condition manque à la lecture (et non au dossier), sinon nul. */
  motif: string | null
  /** La lecture des recettes d'avant la reprise, d'où l'écran les offre ; absente le drapeau baissé (rien n'est lu). */
  avantLaReprise?: LectureDesRecettesDAvantLaReprise
}

/** La saisie, telle que le formulaire la tient : du texte, jugé au clic comme avant. */
export interface SaisieDeLaSortie {
  nature: NatureDeLaSortie
  date: string
  prix: string
  /** Vide : l'usage entier ; « 2/3 » ; « 80 % ». */
  quotePart: string
  /** Vide : sans limitation. */
  baseDeductible: string
  /** « 2023, 2024 » ; vide : aucune. */
  anneesSousBareme: string
  /** Vide : non dite. */
  deduitsDuCumulRepris: string
  /** SORTIE2-Q1 (B) : l'exonération de l'article 151 septies retenue, au taux que les conditions donnent. Nulle tant que le cabinet
   *  n'a pas touché la case : elle suit alors la proposition, cochée d'emblée quand l'exercice la propose (SORTIE2Q1-Q2 (A)). */
  exonerationRetenue: boolean | null
}

export const SAISIE_DE_SORTIE_VIDE: SaisieDeLaSortie = {
  nature: 'cession', date: '', prix: '', quotePart: '', baseDeductible: '', anneesSousBareme: '', deduitsDuCumulRepris: '',
  exonerationRetenue: null,
}

const enEurosSaisis = (centimes: number) => (centimes / 100).toFixed(2).replace('.', ',')

/** La sortie gardée, remise dans le formulaire pour « Corriger ». */
export function saisieDeLaSortieEnBase(l: SortieEnBase): SaisieDeLaSortie {
  const entier = l.quote_part_numerateur === l.quote_part_denominateur
  return {
    nature: l.nature, date: l.date_sortie, prix: enEurosSaisis(Math.round(l.prix * 100)),
    quotePart: entier ? '' : `${l.quote_part_numerateur}/${l.quote_part_denominateur}`,
    baseDeductible: l.base_deductible == null ? '' : enEurosSaisis(Math.round(l.base_deductible * 100)),
    anneesSousBareme: l.annees_sous_bareme.join(', '),
    deduitsDuCumulRepris: l.deduits_du_cumul_repris == null ? '' : enEurosSaisis(Math.round(l.deduits_du_cumul_repris * 100)),
    exonerationRetenue: l.exoneration_numerateur != null,
  }
}

const sansEspaces = (t: string) => t.replace(/[\s  ]/g, '').replace(',', '.')

/** Des euros saisis (« 18 000,50 ») en centimes entiers, par la règle commune des nombres saisis (lib/saisieDecimale.ts,
 *  `REGLES_D_UN_MONTANT_DE_SORTIE`) ; vide : nul ; illisible : `undefined`. Jamais un arrondi muet. */
export function centimesSaisis(texte: string): number | null | undefined {
  const lu = lireLesCentimes(texte, REGLES_D_UN_MONTANT_DE_SORTIE)
  return lu.etat === 'vide' ? null : lu.etat === 'lu' ? lu.centimes : undefined
}

/** La règle des champs de montant de la sortie d'un bien (et des honoraires conventionnels d'un médecin) : positifs, au centime. */
export const REGLES_D_UN_MONTANT_DE_SORTIE = MONTANT_POSITIF

/** La quote-part saisie : vide, l'usage entier ; une fraction « n/d » ; un pourcentage à deux décimales au plus (en dix-millièmes). */
export function quotePartSaisie(texte: string): Fraction | undefined {
  const t = sansEspaces(texte)
  if (t === '') return { numerateur: 1, denominateur: 1 }
  const fraction = /^(\d{1,5})\/(\d{1,5})$/.exec(t)
  if (fraction) return { numerateur: Number(fraction[1]), denominateur: Number(fraction[2]) }
  const pourcentage = /^(\d{1,3}(?:\.\d{1,2})?)%$/.exec(t)
  if (pourcentage) return { numerateur: centimesSaisis(pourcentage[1])!, denominateur: 10_000 }
  return undefined
}

/** Les années saisies (« 2023, 2024 ») ; vide : aucune ; illisibles : `undefined`. */
export function anneesSaisies(texte: string): number[] | undefined {
  const morceaux = texte.split(/[\s,;]+/).filter((m) => m !== '')
  if (!morceaux.every((m) => /^\d{4}$/.test(m))) return undefined
  return morceaux.map(Number)
}

// La contrainte `sorties_d_immobilisations_quote_part` : un dénominateur de dix mille au plus.
const DENOMINATEUR_MAXIMAL = 10_000

/** Ce que la garde refuserait, dit avant le clic à SES mots (lib/sortieDImmobilisationEnBase.ts) : un exercice validé, les années du
 *  barème. Les autres refus de la garde (l'acquisition, le cumul repris, la part déduite), le module les dit d'abord, aux siens ; le
 *  bien sans nature, `jugerLaSaisie` le dit avant tout. */
export function refusDeLaGardeAvantLeClic(sortie: SortieAJuger, anneesValidees: readonly number[]): string | null {
  const fige = dateFigee(sortie.date, anneesValidees)
  if (fige) return REFUS_DE_LA_GARDE_DES_SORTIES.poseeFigee.replace('%', fige)
  const debut = anneeDe(sortie.bien.date_acquisition)
  const fin = anneeDe(sortie.date)
  const annees = sortie.anneesSousBareme
  if (annees.some((a) => a < debut || a > fin) || new Set(annees).size !== annees.length) {
    return REFUS_DE_LA_GARDE_DES_SORTIES.anneesSousBareme
  }
  return null
}

/** Ce qu'une sortie gardée refuse encore : la corriger ou la retirer, une fois son exercice validé (les mots de la garde). */
export function refusDeLaSortieGardee(l: Pick<SortieEnBase, 'date_sortie'>, anneesValidees: readonly number[]): { corriger: string | null; retirer: string | null } {
  const fige = dateFigee(l.date_sortie, anneesValidees)
  return fige
    ? { corriger: REFUS_DE_LA_GARDE_DES_SORTIES.changeeFigee.replace('%', fige), retirer: REFUS_DE_LA_GARDE_DES_SORTIES.retireeFigee.replace('%', fige) }
    : { corriger: null, retirer: null }
}

export type JugementDeLaSaisie =
  | { sortie: SortieAJuger; calcul: SortieDUnBien; refus: null }
  | { sortie: null; calcul: null; refus: string }

const refuse = (refus: string): JugementDeLaSaisie => ({ sortie: null, calcul: null, refus })

/** La saisie jugée telle qu'elle partira : le bien sans nature d'abord (la garde le refuse, aux mêmes mots : rien d'autre ne se
 *  saisit utilement avant), sa lecture, le module, puis la garde. `partsDesBiens` (conception 71, R6 ; MIXTE4), OBLIGATOIRE : les
 *  parts professionnelles du dossier lues en entier, ou leur absence, dite — le drapeau `PART_PROFESSIONNELLE_DES_BIENS_PREVUE`
 *  baissé, le jugement d'hier au centime près (sans part, `sortieDUnBienAvecSesParts` est `sortieDUnBien`). */
export function jugerLaSaisie(
  bien: BienAmortissable & Pick<Immobilisation, 'nature_id'> & { id: string }, saisie: SaisieDeLaSortie, anneesValidees: readonly number[],
  partsDesBiens: PartsDesAnneesDesBiens,
): JugementDeLaSaisie {
  if (!bien.nature_id) return refuse(REFUS_DE_LA_GARDE_DES_SORTIES.sansNature)
  const prix = centimesSaisis(saisie.prix)
  if (prix === undefined) return refuse('Le prix se saisit en euros, deux décimales au plus.')
  const quotePart = quotePartSaisie(saisie.quotePart)
  if (!quotePart) return refuse('La quote-part professionnelle se saisit en fraction (2/3) ou en pourcentage (80 %) ; vide, l’usage est entier.')
  if (quotePart.denominateur > DENOMINATEUR_MAXIMAL) return refuse('La quote-part se dit en dix-millièmes au plus.')
  const base = centimesSaisis(saisie.baseDeductible)
  if (base === undefined) return refuse('La base amortissable admise se saisit en euros, deux décimales au plus.')
  const annees = anneesSaisies(saisie.anneesSousBareme)
  if (!annees) return refuse('Les années sous le barème se saisissent sur quatre chiffres, séparées par des virgules.')
  const deduits = centimesSaisis(saisie.deduitsDuCumulRepris)
  if (deduits === undefined) return refuse('La part déduite du cumul repris se saisit en euros, deux décimales au plus.')
  const sortie: SortieAJuger = {
    bien, nature: saisie.nature, date: saisie.date, prixCentimes: prix, quotePart, baseDeductibleCentimes: base,
    anneesSousBareme: annees, deduitsDuCumulReprisCentimes: deduits,
  }
  // Les parts de chaque année du bien, comme la 2035 les lit (`plusEtMoinsValuesPourLa2035`) : deux parts d'une année se refusent.
  const partsDuBien = partsDesAnneesDuBien(partsDesBiens, bien.id)
  if (partsDuBien === null) return refuse(REFUS_DE_DEUX_PARTS_D_UNE_ANNEE)
  const jugement = sortieDUnBienAvecSesParts(sortie, partsDuBien)
  if (jugement.refus !== null) return refuse(jugement.refus)
  const garde = refusDeLaGardeAvantLeClic(sortie, anneesValidees)
  if (garde) return refuse(garde)
  // MIXTE3-Q2 (A) : la garde inverse de la préparée 65, qui suit celle des sorties, refuse une sortie datée d'une année qui précède
  // une part du bien, la première année en cause nommée ; ses mots, avant le clic.
  const apres = [...partsDuBien.keys()].filter((a) => a > anneeDe(sortie.date))
  if (apres.length > 0) return refuse(REFUS_DE_LA_GARDE_DES_PARTS_PROFESSIONNELLES.sortieAvantUnePart.replace('%', String(Math.min(...apres))))
  return { sortie, calcul: jugement.sortie, refus: null }
}

/** Les colonnes qu'une sortie jugée écrit (la table, ses montants en euros), et le taux de l'exonération retenue (nul : non retenue). */
export function colonnesDeLaSortie(s: SortieAJuger, exoneration: Fraction | null): Omit<SortieEnBase, 'id' | 'dossier_id' | 'immobilisation_id' | 'modifiee_le'> {
  return {
    nature: s.nature, date_sortie: s.date, prix: s.prixCentimes! / 100,
    quote_part_numerateur: s.quotePart.numerateur, quote_part_denominateur: s.quotePart.denominateur,
    base_deductible: s.baseDeductibleCentimes == null ? null : s.baseDeductibleCentimes / 100,
    annees_sous_bareme: [...s.anneesSousBareme],
    deduits_du_cumul_repris: s.deduitsDuCumulReprisCentimes == null ? null : s.deduitsDuCumulReprisCentimes / 100,
    exoneration_numerateur: exoneration?.numerateur ?? null, exoneration_denominateur: exoneration?.denominateur ?? null,
  }
}

/** Les plus et moins-values de l'exercice de la sortie saisie, les autres sorties du dossier comprises (elle remplace la sienne) ;
 *  sous les parts professionnelles des biens que la 2035 lit (`partsDesBiens`, obligatoire : leur absence, le drapeau baissé). */
export function exerciceAvecLaSaisie(
  immobilisations: readonly (BienAmortissable & { id: string; libelle: string })[],
  sorties: readonly SortieEnBase[], bienId: string, dossierId: string, s: SortieAJuger, exoneration: Fraction | null,
  partsDesBiens: PartsDesAnneesDesBiens,
): PlusEtMoinsValuesDeLa2035 {
  const saisie: SortieEnBase = { id: 'saisie', dossier_id: dossierId, immobilisation_id: bienId, ...colonnesDeLaSortie(s, exoneration), modifiee_le: '' }
  return plusEtMoinsValuesPourLa2035(anneeDe(s.date), immobilisations, [...sorties.filter((l) => l.immobilisation_id !== bienId), saisie],
    partsDesBiens)
}

/** SORTIE-Q6 (A), SORTIE-Q7 (A) : le début d'activité de Cotisations, la case AD des deux 2035 validées qui précèdent. */
export function conditionsDe151Septies(annee: number, c: ConditionsLues): ConditionsDe151Septies {
  return { debutActivite: c.debutActivite, recettesDesDeuxAnnees: [c.recettes.get(annee - 2) ?? null, c.recettes.get(annee - 1) ?? null] }
}

export function propositionDeLExercice(e: PlusEtMoinsValuesDeLa2035, c: ConditionsLues): PropositionDe151Septies {
  return propositionDe151Septies(e.annee, e.courtTermeNet, e.longTermeNet, conditionsDe151Septies(e.annee, c))
}

const euros = (centimes: number) => formatMoney(centimes / 100)

// SORTIE2-Q1 (B) : le taux se garde avec la sortie, figé avec elle ; la 2035 l'applique. SORTIE2Q1-Q2 (A) : l'exonération est de
// plein droit (CGI, art. 151 septies, II : « sont […] exonérées ») — la case cochée d'emblée au taux proposé, décochable, une
// exonération décochée dite en attention.
export const PHRASE_DU_CHOIX_DE_L_EXONERATION =
  'L’exonération s’applique de plein droit (CGI, art. 151 septies, II) : la case est cochée d’emblée au taux proposé, gardé avec '
  + 'la sortie, le même pour toutes les sorties de l’exercice ; décochée, la Vue d’ensemble le signale. Retenue, sa part à court '
  + 'terme se déduit en CL dont CQ et revient au revenu brut social par DE ; sa part à long terme va en page 1 de la 2035-SD, que '
  + 'l’application n’imprime pas encore.'

export const REFUS_DE_L_EXONERATION_NON_PROPOSEE =
  'L’exonération de l’article 151 septies n’est pas proposée pour cet exercice : décochez-la pour enregistrer la sortie.'

/** L'avis d'un choix autre que celui des autres sorties de l'exercice : il part, la 2035 les refusant toutes jusqu'à ce qu'elles le
 *  suivent (`sorties-a-reprendre` retient la validation d'ici là). */
export const avisDesExonerationsEnDesaccord = (annee: number) =>
  `D’autres sorties de ${annee} gardent un autre choix de l’exonération de l’article 151 septies : tant qu’elles ne suivent pas `
  + 'celui-ci, la 2035 tait CB et CK et la validation reste retenue (« sorties à reprendre ») — corrigez-les ensuite.'

/** L'exercice de la saisie, la proposition (calculée sur les plus-values nettes, quel que soit le choix gardé des autres sorties), la
 *  case telle qu'elle s'affiche (`retenue` : un choix nul suit la proposition, SORTIE2Q1-Q2 (A)), le taux qui partira, ce qui le refuse avant le clic — une exonération cochée sans proposition — et ce qui se dit sans refuser : un
 *  choix autre que celui des autres sorties de l'exercice. Le refuser enfermait le cabinet (deux sorties de l'exercice ne pouvaient
 *  changer de choix ni l'une ni l'autre, ni suivre une proposition qui change) ; la 2035 les refuse toutes d'ici là, et le préalable
 *  `sorties-a-reprendre` retient la validation (lib/sortiesDeLaValidation.ts). */
export function exerciceEtProposition(
  immobilisations: readonly (BienAmortissable & { id: string; libelle: string })[], sorties: readonly SortieEnBase[], bienId: string,
  dossierId: string, s: SortieAJuger, choisie: boolean | null, conditions: ConditionsLues, partsDesBiens: PartsDesAnneesDesBiens,
): {
  exercice: PlusEtMoinsValuesDeLa2035; proposition: PropositionDe151Septies | null; retenue: boolean; taux: Fraction | null
  refusDuTaux: string | null; avisDuTaux: string | null
} {
  const sansChoix = sorties.map((l) => ({ ...l, exoneration_numerateur: null, exoneration_denominateur: null }))
  const pourProposer = exerciceAvecLaSaisie(immobilisations, sansChoix, bienId, dossierId, s, null, partsDesBiens)
  const proposition = pourProposer.refus.length === 0 ? propositionDeLExercice(pourProposer, conditions) : null
  const retenue = choisie ?? proposition?.proposee === true
  const taux = retenue && proposition?.proposee ? proposition.taux : null
  const exercice = exerciceAvecLaSaisie(immobilisations, sorties, bienId, dossierId, s, taux, partsDesBiens)
  const autres = sorties.filter((l) => l.immobilisation_id !== bienId && anneeDe(l.date_sortie) === exercice.annee)
  const refusDuTaux = retenue && !proposition?.proposee ? REFUS_DE_L_EXONERATION_NON_PROPOSEE : null
  const avisDuTaux = refusDuTaux === null && autres.some((l) => !memeTaux(tauxRetenuDeLaSortie(l), taux))
    ? avisDesExonerationsEnDesaccord(exercice.annee) : null
  return { exercice, proposition, retenue, taux, refusDuTaux, avisDuTaux }
}

/** La proposition de l'article 151 septies, dite ; elle ne s'applique que par la case, gardée avec la sortie. */
export function phraseDeLaProposition(p: PropositionDe151Septies, motifDeLecture: string | null): string {
  // Une minuscule après les deux-points, sauf nom propre : les motifs sont des phrases, qu'aucun ne commence par un nom propre.
  if (!p.proposee) return `Article 151 septies : ${p.motif.charAt(0).toLowerCase()}${p.motif.slice(1)}${motifDeLecture ? ` (à la lecture : ${motifDeLecture}.)` : ''}`
  const taux = p.totale ? 'en totalité' : `à hauteur de ${p.taux.numerateur}/${p.taux.denominateur}`
  return `Article 151 septies : l’exercice remplit les conditions d’une exonération ${taux} — ${euros(p.courtTermeExonere)} à court `
    + `terme, ${euros(p.longTermeExonere)} à long terme. ${PHRASE_DU_CHOIX_DE_L_EXONERATION}`
}

// SORTIE-Q10 (A).
export const PHRASE_DE_L_ETALEMENT =
  'L’étalement sur trois ans d’une plus-value nette à court terme (BOI-BNC-BASE-30-30-10, § 80 à 130) n’est pas traité : '
  + 'la plus-value se compte entière dans l’exercice de la sortie.'

// SORTIE-Q9 (A), en attendant la migration des écritures (conception 63, § 8).
export const PHRASE_DES_ECRITURES =
  'Les écritures de la sortie ne s’écrivent pas encore : le bien et ses amortissements restent à l’actif de la balance et au FEC, '
  + 'et la dotation de l’année s’écrit entière au brouillon, la base ne connaissant pas la sortie. La 2035 arrête la dotation '
  + 'à la veille et compte la plus ou moins-value ; la concordance montre l’écart de la dotation de ce bien. Le prix encaissé au '
  + 'relevé se classe hors des recettes, jamais en ligne 1 : il compterait deux fois.'

// Le drapeau des écritures levé (SORTIE3), la phrase d'avant mentirait — l'écriture de la sortie se dit alors par son état
// (lib/etatDeLaSortieEcrite.ts) — ; seule reste vraie sa dernière phrase, que l'écran dit seule (vu au banc le 04/12/2026).
export const PHRASE_DU_PRIX_ENCAISSE = 'Le prix encaissé au relevé se classe hors des recettes, jamais en ligne 1 : il compterait deux fois.'

/** Le calcul, ligne par ligne, tel qu'il s'affiche avant le clic (les colonnes du cadre II de la 2035-SD, puis le partage). */
export function lignesDuCalcul(s: SortieDUnBien, quotePart: Fraction): { libelle: string; valeur: string }[] {
  const mixte = quotePart.numerateur !== quotePart.denominateur
  return [
    { libelle: 'Valeur d’origine (colonne 1)', valeur: euros(s.valeurOrigine) },
    { libelle: `Amortissements pratiqués jusqu’à la veille (colonne 2), dont ${s.annee}`, valeur: `${euros(s.amortissementsPratiques)} (${euros(s.dotationDeLAnnee)})` },
    { libelle: 'Valeur nette (colonne 3)', valeur: euros(s.valeurNette) },
    { libelle: s.nature === 'retrait' ? 'Valeur vénale (colonne 4)' : 'Prix (colonne 4)', valeur: euros(s.prix) },
    ...(mixte ? [{ libelle: 'Résultat du bien entier', valeur: euros(s.resultatDuBien) }] : []),
    { libelle: mixte ? `Résultat, part professionnelle (${quotePart.numerateur}/${quotePart.denominateur})` : 'Résultat', valeur: euros(s.resultat) },
    { libelle: 'Amortissements déduits', valeur: s.amortissementsDeduits == null ? 'non dits (sans effet sur le partage)' : euros(s.amortissementsDeduits) },
    { libelle: 'Détention', valeur: s.detenuDepuisDeuxAnsAuMoins ? 'deux ans au moins' : 'moins de deux ans' },
    { libelle: 'Court terme (colonne 5)', valeur: euros(s.courtTerme) },
    { libelle: 'Long terme (colonne 6)', valeur: euros(s.longTerme) },
  ]
}

/** Ce que l'écran dit, avant le clic, de la sortie d'un bien qui porte des parts professionnelles (MIXTE3-Q1 (A)). */
export interface CalculAvecLesParts {
  /** Les amortissements déduits, année par année : chacune à sa part, sinon à la quote-part de la sortie ; leur somme est la ligne
   *  « Amortissements déduits » du calcul. Vides quand ils ne se savent pas (un cumul repris sans sa part déduite dite). */
  lignes: { libelle: string; valeur: string }[]
  /** La quote-part du résultat, celle que la sortie garde, et les parts lues des années. */
  phrase: string
  /** Un usage mixte que les parts disent, la sortie à l'usage entier : un avis, jamais un refus. */
  avis: string | null
}

const partEcrite = (f: Fraction) => `${f.numerateur}/${f.denominateur}`

/** MIXTE3-Q1 (A), tranchée par le cabinet le 21/12/2026 : la quote-part et son calcul se disent avant le clic, pour un bien dont des
 *  années portent leur part professionnelle (les parts que la 2035 lit) ; nul pour un bien sans part — l'écran d'hier, à l'octet, le
 *  drapeau baissé comme levé. La quote-part n'est pas tirée des parts : MIXTE2-Q3 (A) la laisse à la sortie, saisie par le cabinet
 *  (BOI-BNC-BASE-30-20, § 10 : « l'usage professionnel qui a été fait de l'élément ») ; les parts ne comptent que les déduits. */
export function calculAvecLesParts(
  bienId: string, sortie: SortieAJuger, partsDesBiens: PartsDesAnneesDesBiens,
): CalculAvecLesParts | null {
  const parts = partsDesAnneesDuBien(partsDesBiens, bienId)
  if (parts === null) return null
  const dites = [...parts].filter(([a]) => a <= anneeDe(sortie.date)).sort(([a], [b]) => a - b)
  if (dites.length === 0) return null
  const detail = deduitsAnneeParAnnee(sortie, parts)
  const valeur = Math.round(sortie.bien.valeur * 100)
  const lignes = detail === null ? [] : [
    ...(detail.repris ? [{
      libelle: `Déduits du cumul repris, arrêté au ${formatDate(detail.repris.au)}${detail.repris.dite ? ' (la part que vous dites)' : ''}`,
      valeur: euros(detail.repris.centimes),
    }] : []),
    ...detail.annees.map((a) => ({
      libelle: `Déduits de ${a.annee} : ${euros(a.dotation)} de dotation`
        + (a.baseAdmise === null ? '' : ` × ${euros(a.baseAdmise)} admis sur ${euros(valeur)}`)
        + ` × ${partEcrite(a.part)}, ${a.source === 'annee' ? 'la part professionnelle de l’année' : 'la quote-part de la sortie (l’année ne porte pas de part)'}`,
      valeur: euros(a.deduits),
    })),
  ]
  const q = sortie.quotePart
  const entiere = q.numerateur === q.denominateur
  const phrase = `La quote-part du résultat est celle de la sortie, ${entiere ? 'l’usage entier (champ vide)' : partEcrite(q)} : l’usage `
    + 'professionnel qui a été fait du bien, que vous dites (BOI-BNC-BASE-30-20, § 10). Les parts professionnelles des années '
    + `(${dites.map(([a, f]) => `${a} : ${partEcrite(f)}`).join(' ; ')}) ne la remplacent pas : elles comptent les amortissements `
    + 'déduits, année par année, ci-dessus.'
  const avis = entiere && dites.some(([, f]) => f.numerateur !== f.denominateur)
    ? 'Les parts des années disent un usage en partie privé, et la quote-part de la sortie est l’usage entier : tout le résultat est '
      + 'professionnel. Saisissez la quote-part de l’usage professionnel qui a été fait du bien, si elle est moindre.'
    : null
  return { lignes, phrase, avis }
}

/** Le report de l'exercice à la 2035-B, toutes ses sorties compensées. */
export function phraseDuReport(e: PlusEtMoinsValuesDeLa2035): string {
  const report = e.report2035B === null
    ? 'aucune plus ou moins-value nette à court terme : ni CB ni CK'
    : e.report2035B.case === 'CB'
      ? `une plus-value nette à court terme de ${euros(e.report2035B.montant)} en CB (ligne 35)`
      : `une moins-value nette à court terme de ${euros(e.report2035B.montant)} en CK (ligne 42)`
  const long = e.longTermeNet > 0 ? ` ; ${euros(e.longTermeNet)} de plus-value nette à long terme, en page 1 de la 2035-SD (12,8 %)` : ''
  return `L’exercice ${e.annee}, ses sorties compensées : ${report}${long}.`
}

/** La confirmation : elle nomme le bien, la sortie et ce qu'elle déclare. */
export function confirmationDeLaSortie(libelle: string, s: SortieDUnBien, corrige: boolean): string {
  const resultat = s.resultat >= 0 ? `une plus-value de ${euros(s.resultat)}` : `une moins-value de ${euros(-s.resultat)}`
  return `${corrige ? 'Corriger la sortie' : 'Sortir du registre'} « ${libelle} » : ${LIBELLES_DES_SORTIES[s.nature].toLowerCase()} le `
    + `${formatDate(s.date)}, valeur nette ${euros(s.valeurNette)}, ${resultat} (${euros(s.courtTerme)} à court terme, `
    + `${euros(s.longTerme)} à long terme). Elle se fige avec l’exercice ${s.annee}.`
}

// La suppression emporte en cascade les lignes de l'écriture de la sortie au brouillon (`ecritures_brouillon.sortie_id`) : la
// confirmation le nomme, sous condition quand l'état ne le dit pas. L'état validé n'offre pas le retrait.
function sortDeLEcriture(ecriture: EtatDeLaSortieEcrite | null): string {
  if (ecriture?.etat === 'a_ecrire' || ecriture?.etat === 'rien_a_ecrire') return ''
  if (ecriture?.etat === 'a_jour' || ecriture?.etat === 'a_reecrire' || ecriture?.etat === 'a_retirer') {
    return ' Son écriture au brouillon part avec elle : les dotations de l’année restent à écrire.'
  }
  return ' S’il en est une au brouillon, son écriture part avec elle.'
}

export function confirmationDuRetrait(
  libelle: string, l: Pick<SortieEnBase, 'nature' | 'date_sortie'>, ecriture: EtatDeLaSortieEcrite | null,
): string {
  return `Retirer la sortie de « ${libelle} » (${LIBELLES_DES_SORTIES[l.nature].toLowerCase()} le ${formatDate(l.date_sortie)}) ? `
    + `Le bien revient au registre, ses dotations reprennent, et sa plus ou moins-value quitte la 2035.${sortDeLEcriture(ecriture)}`
}

// UN BIEN SORTI DU REGISTRE NE SE MODIFIE NI NE SE RETIRE PLUS (SORTIE5, une règle d'ÉCRAN : la garde en base sur `immobilisations`
// attend sa migration, SORTIE5-Q3). Sa valeur, ses dates, sa durée ou sa nature changées fausseraient la sortie déjà jugée (la valeur
// nette, le court et le long terme, l'écriture) ; le retirer laisserait une sortie sans bien. Pour le corriger, on retire d'abord sa
// sortie (« Sortie », tant que son exercice n'est pas validé), puis on la ressaisit. Une lecture des sorties ratée ne dit pas quel bien
// est sorti : aucun geste sur aucun bien. Le drapeau baissé, rien (`sortiePrevue`, lu par l'appelant à l'appel).
export const phraseDuBienSorti = (dateSortie: string) =>
  `Sorti du registre le ${formatDate(dateSortie)} : ce bien ne se modifie ni ne se retire plus. Pour le corriger, retirez d’abord sa `
  + 'sortie (« Sortie »), puis ressaisissez-la.'

export const PHRASE_DES_SORTIES_ILLISIBLES =
  'Les sorties du registre n’ont pas été lues en entier : aucun bien ne se modifie ni ne se retire. Rechargez la page.'

/** Pourquoi un bien ne se modifie ni ne se retire, du fait des sorties ; nul sinon. `sorties` nulles : la lecture a échoué. */
export function refusDuBienSorti(sortiePrevue: boolean, sorties: readonly Pick<SortieEnBase, 'immobilisation_id' | 'date_sortie'>[] | null, immobilisationId: string): string | null {
  if (!sortiePrevue) return null
  if (sorties === null) return PHRASE_DES_SORTIES_ILLISIBLES
  const sortie = sorties.find((s) => s.immobilisation_id === immobilisationId)
  return sortie ? phraseDuBienSorti(sortie.date_sortie) : null
}
