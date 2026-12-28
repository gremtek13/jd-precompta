import type { PlanComptable } from './planComptable'
// Le TYPE seul : lib/sortieDImmobilisation.ts importe ce module, et une valeur tirée d'elle ici ferait un cycle à l'exécution.
import type { SortiesDuRegistre } from './sortieDImmobilisation'
import { BIEN_REPRIS_APRES_LA_VALIDATION_PREVU } from './bienReprisApresLaValidationDrapeau'
import { anneeDe, formatDate, jourDe, moisDe } from './format'
import { montantRetenu } from './montantRetenu'
import { lireLaSaisie, PRIX_SIGNE } from './saisieDecimale'
import type { EcritureBrouillon, Immobilisation, NatureImmobilisation, Piece } from './types'
import { estFigee } from './validationExercice'

// LES DOTATIONS AUX AMORTISSEMENTS (ligne 26.6 de la feuille de route, étape b).
//
// La 2035 comptait la dotation d'un bien en case CH depuis le registre, et rien ne l'écrivait : ni 681100
// ni compte 28 au brouillon, donc rien au FEC — un vérificateur qui additionne le fichier ne retrouvait
// pas la déclaration. Elle s'écrit désormais, une écriture par bien et par exercice, au 31 décembre.
//
// LE CALCUL EST CELUI DE LA RÈGLE FISCALE : linéaire, PRORATA TEMPORIS depuis la MISE EN SERVICE, les jours
// comptés en mois de trente jours (30/360, la convention des amortissements linéaires). La première
// annuité d'un bien mis en service en cours d'année est réduite, et le reliquat se déduit une année de
// plus, après la durée. L'application comptait jusqu'ici l'annuité pleine dès l'année d'acquisition, et le
// disait (« à reprendre à la main avant de signer ») : l'écrire au FEC aurait gravé une dotation connue
// pour fausse. Sans date de mise en service saisie, l'amortissement part de la date d'acquisition.
//
// LE CUMUL S'ARRONDIT, PAS L'ANNUITÉ : l'amortissement cumulé au soir d'un jour vaut la valeur × les jours
// en service ÷ (360 × la durée), au centime, le demi-centime vers le haut, plafonné à la valeur ; la
// dotation d'un exercice est l'écart de deux cumuls. La somme des dotations fait donc EXACTEMENT la valeur,
// sans « dernière annuité qui rattrape les arrondis ».
//
// LE MÊME CALCUL QU'EN BASE, EN ENTIERS, ET C'EST CE QUI LE REND ÉCRIVABLE : `ecrire_dotation_amortissement`
// refait le calcul (`amortissement_cumule_centimes`) et REFUSE une écriture qui ne vaut pas sa dotation au
// centime. Un arrondi qui différerait d'un centime d'un côté ferait refuser une écriture juste, et personne
// ne comprendrait pourquoi. Les centimes sont donc des entiers (BigInt, comme le `bigint` de la base), et
// la parité est éprouvée par amortissements.test.ts sur une table relevée en base.
//
// LE PLAN CONTINUÉ DEPUIS UN CUMUL REPRIS (EXP58-Q5, décision du cabinet du 17/11/2026 ; la migration préparée
// `cumul_repris_des_biens`, supabase/schema/20261119080000_cumul_repris_des_biens.sql). Un bien acquis avant la reprise du
// dossier peut porter le cumul de ses amortissements au 31 décembre qui précède l'année de l'ouverture, tel que l'ancien
// tableau le porte (`cumul_repris`, `cumul_repris_au`). Ses dotations suivantes partent alors de la valeur nette restante,
// répartie sur les jours qui restent du plan — au lieu du recalcul depuis la mise en service, qui s'écartait du 28 repris quand
// l'ancien logiciel comptait autrement. La même règle : le cumul s'arrondit, pas l'annuité, et la dernière annuité solde. Sans
// cumul repris, le calcul d'hier, au caractère près. Le moteur lit le cumul de tout bien qui en porte un, sans drapeau : sans
// la migration, aucun n'en porte (l'écran, lui, attend `CUMUL_REPRIS_PREVU`, src/lib/cumulRepris.ts).

export type BienAmortissable = Pick<Immobilisation,
  'valeur' | 'duree_annees' | 'date_acquisition' | 'date_mise_en_service' | 'cumul_repris' | 'cumul_repris_au'>

/** Le jour d'où part l'amortissement : la mise en service, sinon l'acquisition — la base fait de même. */
export function miseEnService(bien: Pick<Immobilisation, 'date_acquisition' | 'date_mise_en_service'>): string {
  return bien.date_mise_en_service ?? bien.date_acquisition
}

// Le rang d'un jour en mois de trente jours, le 31 compté comme le 30 — `rang_360` en base. Un 28 février
// est le 58e jour de l'année, un 1er mars le 61e : la convention saute le 29 et le 30 février.
export function rang360(date: string): number {
  return anneeDe(date) * 360 + (moisDe(date) - 1) * 30 + Math.min(jourDe(date), 30) - 1
}

const valeurEnCentimes = (bien: Pick<Immobilisation, 'valeur'>) => BigInt(Math.round(bien.valeur * 100))
const enEuros = (centimes: bigint) => Number(centimes) / 100

/** Le cumul repris d'un bien (EXP58-Q5) : ses centimes et le 31 décembre auquel il est arrêté — ou rien, et le plan part de la
 *  mise en service. Les deux colonnes vont ensemble (contrainte `immobilisations_cumul_repris_date`). */
export function cumulRepris(bien: Pick<Immobilisation, 'cumul_repris' | 'cumul_repris_au'>): { centimes: bigint; au: string } | null {
  if (bien.cumul_repris == null || bien.cumul_repris_au == null) return null
  return { centimes: BigInt(Math.round(bien.cumul_repris * 100)), au: bien.cumul_repris_au }
}

/** Le jour auquel le cumul repris d'un bien s'arrête : le 31 décembre qui précède l'année de l'ouverture du dossier — celui
 *  de l'ancien tableau d'amortissement, et le seul sur lequel `ecrire_dotation_amortissement` écrit. */
export const dateDuCumulRepris = (ouverture: string) => `${anneeDe(ouverture) - 1}-12-31`

/** LE CUMUL D'UN BIEN OUBLIÉ À LA REPRISE (BIENREPRIS2-Q1 (B)), le jumeau de `cumul_repris_apres_la_validation` (la préparée
 *  n° 142) : arrêté APRÈS le 31 décembre qui précède l'ouverture du dossier, à un 31 décembre validé ou avant (`frontiere`, la
 *  fin du dernier exercice validé). Faux sans ouverture, sans exercice validé ou sans date. La règle seule, sans le drapeau : ses
 *  appelants le lisent. */
export function cumulReprisApresLaValidation(cumulAu: string | null | undefined, ouverture: string | null, frontiere: string | null): boolean {
  if (cumulAu == null || ouverture === null || frontiere === null) return false
  return cumulAu > dateDuCumulRepris(ouverture) && cumulAu <= frontiere
}

/** Un exercice que le cumul repris d'un bien COUVRE — son 31 décembre au plus tard le jour du cumul — n'a pas de dotation à
 *  compter : elle est dans le cumul. Le drapeau levé seulement (`BIEN_REPRIS_APRES_LA_VALIDATION_PREVU`) : la dotation d'un
 *  exercice validé qu'un bien oublié à la reprise couvre ne s'écrit pas (`ecrire_dotation_amortissement` remplacée par la n° 142)
 *  et la 2035 ne la compte pas ; pour un cumul d'hier, ces exercices précèdent l'ouverture (dans les comptes repris, jamais
 *  validés). Baissé, rien : le calcul d'hier, la part du cumul répartie sur ces années. */
export function dotationDansLeCumulRepris(bien: Pick<Immobilisation, 'cumul_repris' | 'cumul_repris_au'>, annee: number): boolean {
  return BIEN_REPRIS_APRES_LA_VALIDATION_PREVU && cumulRepris(bien) !== null && `${annee}-12-31` <= bien.cumul_repris_au!
}

// L'amortissement cumulé au soir du jour de rang `rang`, en centimes : la valeur × les jours en service (le
// jour de mise en service compris) ÷ (360 × la durée), le demi-centime vers le haut, plafonné à la valeur.
// `amortissement_cumule_centimes` en base, au caractère près de la formule.
//
// AVEC UN CUMUL REPRIS (EXP58-Q5), `amortissement_cumule_continue_centimes` en base, au caractère près de la formule :
// - à partir de son jour, le cumul repris plus la valeur nette restante × les jours écoulés depuis le premier jour amorti
//   après lui (le lendemain, ou la mise en service si elle suit) ÷ les jours qui restent du plan — au moins un : un plan fini au
//   jour du cumul solde le lendemain —, le demi-centime vers le haut ; à la fin du plan, la valeur exacte ;
// - avant son jour, le cumul repris réparti sur les jours en service jusqu'à lui, pour qu'une année reprise s'affiche sans
//   saut : aucune écriture ne s'en sert (une dotation d'avant l'ouverture ne s'écrit pas, `dotationAEcrire`).
export function amortissementCumuleCentimes(bien: BienAmortissable, rang: number): bigint {
  const repris = cumulRepris(bien)
  if (!repris) {
    const duree = BigInt(bien.duree_annees)
    const jours = BigInt(Math.min(Math.max(rang - rang360(miseEnService(bien)) + 1, 0), 360 * bien.duree_annees))
    return (2n * valeurEnCentimes(bien) * jours + 360n * duree) / (720n * duree)
  }
  const service = rang360(miseEnService(bien))
  const rangDuCumul = rang360(repris.au)
  if (rang < rangDuCumul) {
    const enService = rangDuCumul - service + 1
    if (enService <= 0) return 0n
    const jours = BigInt(Math.min(Math.max(rang - service + 1, 0), enService))
    return (2n * repris.centimes * jours + BigInt(enService)) / (2n * BigInt(enService))
  }
  const debut = Math.max(rangDuCumul + 1, service)
  const restants = Math.max(service + 360 * bien.duree_annees - debut, 1)
  const jours = BigInt(Math.min(Math.max(rang - debut + 1, 0), restants))
  return repris.centimes + (2n * (valeurEnCentimes(bien) - repris.centimes) * jours + BigInt(restants)) / (2n * BigInt(restants))
}

/** La dotation d'un exercice, en euros : l'écart des cumuls au 31 décembre de l'exercice et du précédent. */
export function dotationDeLExercice(bien: BienAmortissable, annee: number): number {
  return enEuros(
    amortissementCumuleCentimes(bien, rang360(`${annee}-12-31`))
    - amortissementCumuleCentimes(bien, rang360(`${annee - 1}-12-31`)),
  )
}

// La dotation d'une PÉRIODE, bornes comprises : l'écart du cumul au soir de la fin et de celui de la veille
// du début. C'est ce que la situation intermédiaire compte (« du 1er janvier au … ») : une charge
// rapportée à sa période, sans rien supposer de l'année — une période à cheval sur deux exercices est juste
// elle aussi.
export function dotationSurPeriode(bien: BienAmortissable, debut: string, fin: string): number {
  if (fin < debut) return 0
  return enEuros(amortissementCumuleCentimes(bien, rang360(fin)) - amortissementCumuleCentimes(bien, rang360(debut) - 1))
}

export interface AnnuiteAmortissement {
  annee: number
  dotation: number
  /** L'amortissement cumulé au 31 décembre. */
  cumul: number
  /** Ce qui reste à amortir au 31 décembre. */
  valeurNette: number
}

// Le tableau d'amortissement d'un bien : de l'exercice de sa mise en service jusqu'à celui où le cumul
// atteint la valeur — la durée, plus l'exercice du reliquat quand la mise en service n'est pas un 1er
// janvier. Un exercice à dotation nulle au milieu reste dans le tableau (un bien de quelques centimes
// amorti sur cinq ans), puisque le tableau est le justificatif des dotations écrites.
//
// UN BIEN QUI PORTE UN CUMUL REPRIS (EXP58-Q5) : le tableau commence l'année qui suit le cumul (ou celle de la mise en service,
// si elle vient après) — les années d'avant sont celles de l'ancien tableau, que l'écran résume en une ligne (`cumulRepris`) —
// et finit l'année du dernier jour du plan, ou l'année qui suit le cumul quand le plan était fini à son jour (la dernière
// annuité solde). Un bien entièrement amorti à la reprise y garde une ligne, à dotation nulle.
export function planAmortissement(bien: BienAmortissable): AnnuiteAmortissement[] {
  const valeur = valeurEnCentimes(bien)
  const repris = cumulRepris(bien)
  const plan: AnnuiteAmortissement[] = []
  const ligne = (annee: number) => {
    const cumul = amortissementCumuleCentimes(bien, rang360(`${annee}-12-31`))
    plan.push({ annee, dotation: dotationDeLExercice(bien, annee), cumul: enEuros(cumul), valeurNette: enEuros(valeur - cumul) })
    return cumul >= valeur
  }
  if (!repris) {
    const premiere = anneeDe(miseEnService(bien))
    for (let annee = premiere; annee <= premiere + bien.duree_annees; annee++) if (ligne(annee)) break
    return plan
  }
  const premiere = Math.max(anneeDe(repris.au) + 1, anneeDe(miseEnService(bien)))
  // L'année du dernier jour du plan : son rang en 30/360, la mise en service plus la durée, moins un jour.
  const derniere = Math.max(premiere, Math.floor((rang360(miseEnService(bien)) + 360 * bien.duree_annees - 1) / 360))
  for (let annee = premiere; annee <= derniere; annee++) if (ligne(annee)) break
  return plan
}

// LE COMPTE D'AMORTISSEMENT D'UN COMPTE D'IMMOBILISATION : 28 suivi du compte sans son 2, « même ventilation que
// celle du compte 20 » ou « du compte 21 » (PCG, art. 1121-1, comptes 280 et 281), sans ses zéros de fin, qui ne font
// que regrouper (art. 1131-2), puis complété à six chiffres comme tous les comptes de l'application : 218300 → 281830,
// 205000 → 280500. Un sixième chiffre significatif se GARDE, et le compte en prend un septième : 218311 → 2818311. Il
// était tronqué (`28` et les chiffres 2 à 5), et 218310 comme 218311 rendaient 281831 : deux comptes de biens amortis
// sur un seul. Le même calcul que `compte_amortissement` en base, qui vérifie la dotation : amortissements.test.ts le
// confronte à une table relevée en base.
export function compteAmortissement(compteImmobilisation: string): string {
  return `28${compteImmobilisation.slice(1)}`.replace(/0+$/, '').padEnd(6, '0')
}

/** Le 31 décembre d'un exercice : la date de sa dotation. */
export const dateDeLaDotation = (annee: number) => `${annee}-12-31`

// CE QUE LA FACTURE D'UN BIEN ÉCRIT (lib/ecritures.ts, `piecesAComptabiliser`) : son ACQUISITION, au compte
// d'immobilisation de sa NATURE, non à celui de sa catégorie — ou rien, et pourquoi :
// - `sans_nature` : son compte n'est pas connu, et rien ne s'écrit avant qu'on la choisisse ;
// - `repris` : le bien est acquis AVANT l'ouverture d'un dossier repris (lib/aNouveaux.ts). La balance reprise
//   porte déjà sa valeur brute, en classe 2 : l'écrire encore la compterait deux fois. C'est la règle de ses
//   dotations d'avant l'ouverture (`dotationAEcrire`), pour la même raison. La date qui décide est celle du
//   REGISTRE — l'acquisition —, pas celle d'un paiement que le relevé de l'application ne porte pas.
// Un bien dont la facture a été supprimée (`piece_id` nul) n'a pas d'acquisition à écrire.
export type AcquisitionDuBien =
  | { compte: string; motif: null }
  | { compte: null; motif: 'sans_nature' | 'repris' }

/** Le bien est-il acquis avant l'ouverture du dossier — donc dans ses à-nouveaux ? */
export function bienRepris(bien: Pick<Immobilisation, 'date_acquisition'>, ouverture: string | null): boolean {
  return ouverture != null && bien.date_acquisition < ouverture
}

// La pièce de chaque bien du registre, et ce que sa facture écrit. `ouverture` : la date des à-nouveaux,
// nulle pour un dossier qui n'a pas été repris — sans valeur par défaut : oubliée, elle ferait écrire une
// seconde fois chaque bien que la balance reprise porte déjà.
export function acquisitionsDesBiens(
  immobilisations: readonly Pick<Immobilisation, 'piece_id' | 'nature_id' | 'date_acquisition'>[],
  natures: readonly Pick<NatureImmobilisation, 'id' | 'compte_immobilisation'>[],
  ouverture: string | null,
): Map<string, AcquisitionDuBien> {
  const compteParNature = new Map(natures.map((n) => [n.id, n.compte_immobilisation]))
  const acquisitions = new Map<string, AcquisitionDuBien>()
  for (const bien of immobilisations) {
    if (!bien.piece_id) continue
    if (bienRepris(bien, ouverture)) {
      acquisitions.set(bien.piece_id, { compte: null, motif: 'repris' })
      continue
    }
    const compte = (bien.nature_id ? compteParNature.get(bien.nature_id) : undefined) ?? null
    acquisitions.set(bien.piece_id, compte ? { compte, motif: null } : { compte: null, motif: 'sans_nature' })
  }
  return acquisitions
}

// LA VALEUR D'UN BIEN QUI NE SUIT PLUS SA FACTURE. L'acquisition s'écrit au montant de la FACTURE — le hors
// taxe pour un dossier assujetti, le TTC sinon (`montantRetenu`) —, les dotations sur la valeur du REGISTRE :
// quand les deux diffèrent, le compte du bien ne se recoupe plus avec son amortissement, et le FEC le montre
// à qui l'additionne. La valeur se saisit au montant retenu à l'enregistrement ; elle diverge quand on la
// modifie, ou quand la facture porte autre chose que le bien — elle s'écrit alors en entier sur le compte du
// bien, l'application n'ayant qu'une pièce par bien. Rend le montant de la facture quand il diffère au
// centime, nul sinon — et nul sans facture lue ou sans montant, qui n'ont rien à comparer. Nul aussi pour un
// bien REPRIS : son acquisition ne s'écrit pas (`acquisitionsDesBiens`), la balance reprise porte sa valeur.
export function montantDeFactureDifferent(
  bien: Pick<Immobilisation, 'valeur' | 'date_acquisition'>, facture: Pick<Piece, 'montant_ttc' | 'montant_ht' | 'montant_tva'> | undefined,
  assujettiTva: boolean, ouverture: string | null,
): number | null {
  if (bienRepris(bien, ouverture)) return null
  const montant = facture && facture.montant_ttc != null ? montantRetenu(facture, assujettiTva) : null
  if (montant == null) return null
  return Math.round(montant * 100) === Math.round(bien.valeur * 100) ? null : Math.round(montant * 100) / 100
}

// La dotation à ÉCRIRE pour un exercice : celle du calcul, sauf avant l'ouverture du dossier — ses
// à-nouveaux portent déjà l'amortissement cumulé des exercices repris, et l'écrire encore le compterait deux
// fois. La base fait le même refus (`ecrire_dotation_amortissement`).
export function dotationAEcrire(bien: BienAmortissable, annee: number, ouverture: string | null): number {
  if (ouverture && dateDeLaDotation(annee) < ouverture) return 0
  // Le drapeau levé (BIENREPRIS2-Q1 (B)) : un exercice que le cumul repris couvre n'écrit rien, comme la base de la n° 142.
  if (dotationDansLeCumulRepris(bien, annee)) return 0
  return dotationDeLExercice(bien, annee)
}

// LA DOTATION DU 31 DÉCEMBRE D'UN BIEN QUI SORT DU REGISTRE (conception 63, § 8 ; SORTIE3-Q1, SORTIE5-Q1) : rien l'année de sa
// sortie — l'écriture de la sortie porte la dotation de cette année, du 1er janvier (ou de la mise en service) à la VEILLE
// (lib/ecrituresDeLaSortie.ts), et la compter ici la doublerait — ni les années qui suivent : le bien n'est plus au registre. Le
// jumeau de `ecrire_dotation_amortissement` remplacée par la migration préparée n° 30 (sa branche `v_sortie`). Sans sortie, la
// dotation d'hier (`dotationAEcrire`), au caractère près.
export function dotationAEcrireAvecSortie(bien: BienAmortissable, annee: number, ouverture: string | null, dateSortie: string | null): number {
  if (dateSortie != null && annee >= anneeDe(dateSortie)) return 0
  return dotationAEcrire(bien, annee, ouverture)
}

export interface LigneEcritureDotation {
  compte: string
  sens: 'debit' | 'credit'
  montant: number
  libelle: string
}

// L'écriture d'une dotation : le 681100 au débit, le compte d'amortissement du bien au crédit, au 31
// décembre. RIEN quand la dotation est nulle — l'appel à la base retire alors celle qui aurait été écrite. Le compte des
// dotations est celui du PLAN du dossier, que `ecrire_dotation_amortissement` relit au même plan ; celui de
// l'amortissement suit le compte du bien et ne se règle jamais (PCG, art. 1131-3).
export function ecritureDeLaDotation(
  bien: BienAmortissable & Pick<Immobilisation, 'libelle'>,
  compteImmobilisation: string,
  annee: number,
  ouverture: string | null,
  plan: PlanComptable,
): LigneEcritureDotation[] {
  const montant = dotationAEcrire(bien, annee, ouverture)
  if (montant <= 0) return []
  const libelle = `Dotation ${annee} — ${bien.libelle}`
  return [
    { compte: plan.dotations_amortissements, sens: 'debit', montant, libelle },
    { compte: compteAmortissement(compteImmobilisation), sens: 'credit', montant, libelle },
  ]
}

export const REFUS_DOTATION_SANS_NATURE = 'Choisissez la nature de ce bien : c’est elle qui donne son compte d’amortissement.'

// UN CUMUL REPRIS QUI N'EST LE DÉPART D'AUCUN PLAN (EXP58-Q5) : daté d'un autre jour que le 31 décembre qui précède l'année de
// l'ouverture — la balance reprise a changé de date depuis sa saisie —, ou dans un dossier sans ouverture. La base n'écrit
// aucune dotation sur lui (`ecrire_dotation_amortissement`, ses deux refus, mot pour mot) : il se corrige dans la fiche du
// bien. Rien quand le bien n'en porte pas, ou qu'il est daté du bon jour.
export function refusDuCumulRepris(bien: Pick<Immobilisation, 'cumul_repris_au'>, ouverture: string | null): string | null {
  const au = bien.cumul_repris_au
  if (au == null) return null
  if (ouverture === null) {
    return `Le cumul repris de ce bien, au ${formatDate(au)}, suppose un dossier ouvert par une balance reprise : ce dossier n’en a pas.`
  }
  const attendu = dateDuCumulRepris(ouverture)
  if (au === attendu) return null
  return `Le cumul repris de ce bien est daté du ${formatDate(au)} : l’ouverture du dossier, le ${formatDate(ouverture)}, `
    + `en demande un au ${formatDate(attendu)}.`
}

/** LE REFUS DU CUMUL REPRIS, SELON LA N° 142 (BIENREPRIS2-Q1 (B)) : le cumul d'un bien oublié à la reprise, arrêté à un 31 décembre
 *  validé (`cumulReprisApresLaValidation`, la frontière étant la fin du dernier exercice validé), est le départ du plan, le drapeau
 *  levé — `ecrire_dotation_amortissement`, `ecrire_sortie_d_immobilisation` et le filet `garder_sorties_a_la_validation` de la
 *  préparée ne le refusent plus, sous la même condition (`cumul_repris_apres_la_validation`). Tout autre cumul, et tout cumul le
 *  drapeau baissé : le refus d'hier (`refusDuCumulRepris`), au caractère près. Le seul endroit où les moteurs (les dotations,
 *  l'écriture d'une sortie, la concordance) jugent ce cumul : sans valeur par défaut. */
export function refusDuCumulReprisSelon(
  bien: Pick<Immobilisation, 'cumul_repris_au'>, ouverture: string | null, frontiere: string | null,
): string | null {
  if (BIEN_REPRIS_APRES_LA_VALIDATION_PREVU && cumulReprisApresLaValidation(bien.cumul_repris_au, ouverture, frontiere)) return null
  return refusDuCumulRepris(bien, ouverture)
}

// Pourquoi la dotation de cet exercice ne peut pas s'écrire, dit AVANT le clic — les refus de la base, dans
// son ordre. `nature` est celle que l'écran a lue : introuvable alors que le bien en désigne une, c'est
// une lecture qui a manqué quelque chose, et on ne compose pas d'écriture sur un compte deviné.
export function refusDotation(
  bien: BienAmortissable & Pick<Immobilisation, 'nature_id'>,
  annee: number,
  anneeCourante: number,
  presentes: readonly Pick<EcritureBrouillon, 'statut'>[],
  nature: Pick<NatureImmobilisation, 'compte_immobilisation'> | undefined,
  ouverture: string | null,
  // La fin du dernier exercice validé : le cumul d'un bien oublié à la reprise s'y juge (BIENREPRIS2-Q1 (B)).
  frontiere: string | null,
): string | null {
  return refusDotationSelon(bien, annee, anneeCourante, presentes, nature, ouverture, dotationAEcrire(bien, annee, ouverture), frontiere)
}

// Les mêmes refus, la dotation à écrire donnée : celle d'un bien qui sort du registre est nulle (`dotationAEcrireAvecSortie`), et
// la base, qui n'attend alors qu'une liste vide, ne juge ni la nature ni le cumul repris.
function refusDotationSelon(
  bien: BienAmortissable & Pick<Immobilisation, 'nature_id'>,
  annee: number,
  anneeCourante: number,
  presentes: readonly Pick<EcritureBrouillon, 'statut'>[],
  nature: Pick<NatureImmobilisation, 'compte_immobilisation'> | undefined,
  ouverture: string | null,
  montant: number,
  frontiere: string | null,
): string | null {
  if (annee > anneeCourante) return 'La dotation d’un exercice à venir ne s’écrit pas encore.'
  if (presentes.some((e) => e.statut !== 'proposee')) return `La dotation ${annee} de ce bien est validée : elle ne se remplace plus.`
  if (montant > 0) {
    // Le cumul d'un bien oublié à la reprise, arrêté à un 31 décembre validé, est le départ du plan, le drapeau levé : la base de
    // la n° 142 ne le refuse plus. Tout autre cumul daté d'un autre jour que celui d'hier, comme hier.
    const cumul = refusDuCumulReprisSelon(bien, ouverture, frontiere)
    if (cumul) return cumul
    if (!bien.nature_id) return REFUS_DOTATION_SANS_NATURE
    if (!nature) return 'La nature de ce bien est introuvable.'
  }
  return null
}

// L'écriture présente est-elle EXACTEMENT celle attendue — mêmes lignes, dans n'importe quel ordre, au 31
// décembre, AU CENTIME ? Pas de tolérance ici, à la différence d'une écriture de pièce : la base écrit la
// dotation au centime de son calcul, donc un écart d'un centime est un registre qui a bougé depuis.
export function dotationConforme(
  presentes: readonly Pick<EcritureBrouillon, 'compte' | 'sens' | 'montant' | 'date'>[],
  attendues: readonly LigneEcritureDotation[],
  annee: number,
): boolean {
  if (presentes.length !== attendues.length) return false
  const restantes = [...presentes]
  for (const a of attendues) {
    const i = restantes.findIndex((e) => e.compte === a.compte && e.sens === a.sens && e.date === dateDeLaDotation(annee)
      && Math.round(e.montant * 100) === Math.round(a.montant * 100))
    if (i < 0) return false
    restantes.splice(i, 1)
  }
  return true
}

// L'état d'une dotation du registre au regard du brouillon :
//   - `a_ecrire`    : le calcul en donne une, aucune n'est écrite ;
//   - `a_reecrire`  : une est écrite, et ce n'est plus celle du calcul (valeur, durée, mise en service ou
//                     nature changées depuis) ;
//   - `a_retirer`   : une est écrite, et le calcul n'en donne plus (mise en service repoussée, exercice
//                     repris dans les à-nouveaux) ;
//   - `ecrite`      : celle du calcul est écrite ;
//   - `validee`     : une écrite VALIDÉE qui n'est plus celle du calcul — la base refuse de la remplacer. Elle
//                     est dans un exercice validé (`figee`), donc ne se réclame plus : une erreur trouvée après la
//                     validation se corrige sur l'exercice suivant.
export type EtatDotation = 'a_ecrire' | 'a_reecrire' | 'a_retirer' | 'ecrite' | 'validee'

export interface DotationDuRegistre {
  immobilisation: Immobilisation
  annee: number
  /** Ce que la dotation de l'exercice doit valoir — 0 avant l'ouverture du dossier. */
  montant: number
  /** L'écriture à écrire ; nulle quand elle ne peut pas se composer (voir `refus`). */
  attendues: LigneEcritureDotation[] | null
  presentes: EcritureBrouillon[]
  etat: EtatDotation
  /** Pourquoi la base refuserait de l'écrire, dit avant le clic. */
  refus: string | null
  /** L'exercice est figé par la validation (lib/validationExercice.ts) : la base n'y écrit, n'y réécrit ni n'y retire
   *  plus rien. `etat` dit encore ce qu'il en est, pour que l'écran le montre ; aucun geste ne la propose, et la
   *  Checklist ne la réclame pas. */
  figee: boolean
}

// LES DOTATIONS DU REGISTRE, exercice par exercice, comparées au brouillon. Pour chaque bien, les exercices
// de sa mise en service à l'exercice en cours, plus ceux où une dotation est écrite — même hors de cette
// plage (une mise en service repoussée laisse derrière elle une dotation à retirer). Un exercice où le
// calcul ne donne rien et où rien n'est écrit n'est pas rendu.
//
// L'exercice EN COURS est rendu comme les autres : sa dotation peut s'écrire dès aujourd'hui, au 31
// décembre. C'est à l'appelant de décider s'il la réclame — la Checklist ne réclame que les exercices
// révolus (`dotationsEnDefaut`), une dotation de l'année ne manquant qu'une fois l'année finie.
//
// UN EXERCICE FIGÉ PAR LA VALIDATION est rendu aussi, marqué `figee` : sa dotation, écrite ou non, ne bouge plus —
// la base refuse toute écriture au plus tard à la frontière. Sans valeur par défaut : un appelant qui oublie la
// frontière proposerait d'écrire une dotation que la base refuse, ou la réclamerait pour toujours.
//
// LES SORTIES DU REGISTRE (conception 63, SORTIE5), en DERNIER paramètre OBLIGATOIRE : un bien sorti n'a plus de dotation du 31
// décembre l'année de sa sortie ni après (`dotationAEcrireAvecSortie`) — celle déjà écrite est « à retirer », validée elle reste
// `validee` — ; sinon `dotations-a-ecrire` retiendrait pour toujours la validation d'une dotation que la base refuse. Leur absence
// se DIT (`SORTIES_ABSENTES`, lib/sortieDImmobilisation.ts) : le calcul d'hier, au caractère près — l'état à passer tant que
// `ecrire_dotation_amortissement` n'est pas remplacée (la migration n° 30, `ECRITURES_DES_SORTIES_PREVUES`) : c'est elle qui écrit.
export function dotationsDuRegistre(
  immobilisations: readonly Immobilisation[],
  natures: readonly NatureImmobilisation[],
  ecritures: readonly EcritureBrouillon[],
  ouverture: string | null,
  anneeCourante: number,
  frontiere: string | null,
  // Le plan du dossier : la dotation attendue se recompose à ses comptes.
  plan: PlanComptable,
  sorties: SortiesDuRegistre,
): DotationDuRegistre[] {
  const natureParId = new Map(natures.map((n) => [n.id, n]))
  const sortieParBien = new Map(sorties.etat === 'lues' ? sorties.sorties.map((s) => [s.immobilisation_id, s.date_sortie]) : [])
  const ecrituresParBien = new Map<string, EcritureBrouillon[]>()
  for (const e of ecritures) {
    if (!e.immobilisation_id) continue
    ecrituresParBien.set(e.immobilisation_id, [...(ecrituresParBien.get(e.immobilisation_id) ?? []), e])
  }

  const resultat: DotationDuRegistre[] = []
  for (const bien of immobilisations) {
    const nature = bien.nature_id ? natureParId.get(bien.nature_id) : undefined
    const sesEcritures = ecrituresParBien.get(bien.id) ?? []
    const annees = new Set<number>()
    for (let a = anneeDe(miseEnService(bien)); a <= anneeCourante; a++) annees.add(a)
    for (const e of sesEcritures) annees.add(anneeDe(e.date))

    for (const annee of [...annees].sort((a, b) => a - b)) {
      const presentes = sesEcritures.filter((e) => anneeDe(e.date) === annee)
      const montant = dotationAEcrireAvecSortie(bien, annee, ouverture, sortieParBien.get(bien.id) ?? null)
      if (montant <= 0 && presentes.length === 0) continue
      const refus = refusDotationSelon(bien, annee, anneeCourante, presentes, nature, ouverture, montant, frontiere)
      const attendues = montant <= 0 ? [] : nature ? ecritureDeLaDotation(bien, nature.compte_immobilisation, annee, ouverture, plan) : null
      let etat: EtatDotation
      if (presentes.length === 0) etat = 'a_ecrire'
      else if (attendues && dotationConforme(presentes, attendues, annee)) etat = 'ecrite'
      else if (presentes.some((e) => e.statut !== 'proposee')) etat = 'validee'
      else etat = montant <= 0 ? 'a_retirer' : 'a_reecrire'
      resultat.push({ immobilisation: bien, annee, montant, attendues, presentes, etat, refus, figee: estFigee(dateDeLaDotation(annee), frontiere) })
    }
  }
  return resultat
}

// Ce que la Checklist réclame : une dotation d'un exercice RÉVOLU qui n'est pas écrite, et toute dotation
// écrite qui ne suit plus le registre — quel que soit l'exercice, une écriture fausse l'est dès
// aujourd'hui.
//
// RIEN D'UN EXERCICE FIGÉ PAR LA VALIDATION, qu'elle y manque ou qu'elle diverge : la base n'y écrit plus, et un point
// que rien ne peut lever resterait en erreur pour toujours (lib/validationExercice.ts — « ce qu'un exercice validé a
// figé ne se compare plus »). Une écriture validée ne vivant que dans un exercice validé, l'état `validee` ne se
// réclame donc plus : une erreur trouvée après la validation se corrige sur l'exercice suivant.
export function dotationsEnDefaut(dotations: readonly DotationDuRegistre[], anneeCourante: number): DotationDuRegistre[] {
  return dotations.filter((d) => !d.figee && d.etat !== 'ecrite' && (d.etat !== 'a_ecrire' || d.annee < anneeCourante))
}

// La valeur d'un bien telle que le formulaire la donne, en texte : la virgule française vaut le point, et
// ce qui n'est pas un nombre rend NaN. Une seule lecture pour le refus et pour l'écriture — deux lectures
// finiraient par ne plus s'accorder, et l'écran écrirait autre chose que ce qu'il a accepté.
// Lu par la règle de tout champ de nombre (`lib/saisieDecimale.ts` : la virgule ou le point, les espaces des milliers, le
// « € ») ; vide ou refusé, NaN, que les refus d'ici disent sous leurs mots.
export function valeurSaisie(texte: string): number {
  const lu = lireLaSaisie(texte, PRIX_SIGNE)
  return lu.etat === 'lu' ? lu.valeur : Number.NaN
}

// Ce que la base refuserait d'un bien saisi ou modifié, dit avant d'enregistrer — et ce qui, sans être
// refusé par elle, n'a pas de sens : une mise en service qui précède l'acquisition ferait amortir le bien
// avant qu'il n'existe. Les montants arrivent du formulaire en texte, virgule comprise.
export function refusBien(saisie: {
  libelle: string; valeur: string; dateAcquisition: string; dateMiseEnService: string; duree: string
}): string | null {
  if (!saisie.libelle.trim()) return 'Donnez un libellé au bien.'
  const valeur = valeurSaisie(saisie.valeur)
  if (!Number.isFinite(valeur) || valeur <= 0) return 'La valeur du bien doit être un montant positif.'
  if (Math.abs(valeur * 100 - Math.round(valeur * 100)) > 1e-6) return 'La valeur du bien se saisit au centime.'
  if (!/^\d+$/.test(saisie.duree.trim()) || Number(saisie.duree) < 1) return 'La durée d’amortissement est un nombre entier d’années, au moins un.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(saisie.dateAcquisition)) return 'Donnez la date d’acquisition du bien.'
  if (saisie.dateMiseEnService && saisie.dateMiseEnService < saisie.dateAcquisition) {
    return 'La mise en service ne précède pas l’acquisition : le bien serait amorti avant d’exister.'
  }
  return null
}

// UN BIEN REPRIS, INSCRIT SANS PIÈCE (IMMO-Q2, relecture des immobilisations du 03/11/2026, D6 ; écrite sur la recommandation le
// 04/11/2026). Un bien ne s'inscrivait au registre que depuis une pièce validée de 500 € ou plus : un bien d'avant la reprise
// dont la facture est perdue, ou que l'ancien logiciel immobilisait sous 500 €, ne s'inscrivait pas, et sa dotation manquait en
// case CH. Il s'inscrit désormais SANS PIÈCE, à une condition : être acquis AVANT l'ouverture du dossier. La balance reprise
// porte sa valeur et son amortissement antérieur — son acquisition ne s'écrit pas (`acquisitionsDesBiens` n'en voit aucune,
// faute de pièce, comme pour un bien `repris`), ses dotations à partir de l'ouverture, si. Acquis depuis, un bien se justifie
// par sa facture, qui s'écrit : il s'inscrit depuis elle, parmi les candidates. La base admet un `piece_id` nul (la clé
// `immobilisations_piece_id_unique` tient les NULL pour distincts) ; ce refus est celui de l'application, dit avant le clic, et
// la base refuse d'elle-même un bien acquis dans un exercice validé (`garder_bien_valide`), que l'écran dit aussi.
export function refusBienRepris(
  saisie: { libelle: string; natureId: string; valeur: string; dateAcquisition: string; dateMiseEnService: string; duree: string },
  ouverture: string | null,
): string | null {
  if (ouverture === null) {
    return 'Un bien repris s’inscrit dans un dossier ouvert par une balance reprise (onglet Informations) : ce dossier n’en a pas. '
      + 'Un bien acquis depuis s’inscrit depuis sa facture, parmi les candidates.'
  }
  const refus = refusBien(saisie)
  if (refus) return refus
  if (saisie.dateAcquisition >= ouverture) {
    const [a, m, j] = ouverture.split('-')
    return `Un bien repris est acquis avant l’ouverture du dossier, le ${j}/${m}/${a} : un bien acquis depuis s’inscrit depuis `
      + 'sa facture, parmi les candidates.'
  }
  if (!saisie.natureId) return 'Choisissez la nature du bien : c’est elle qui donne son compte d’amortissement.'
  return null
}

/** Le bien est-il un bien repris inscrit sans pièce : acquis avant l'ouverture, et sans facture au registre ? */
export function bienReprisSansPiece(bien: Pick<Immobilisation, 'piece_id' | 'date_acquisition'>, ouverture: string | null): boolean {
  return bien.piece_id == null && bienRepris(bien, ouverture)
}

// Ce que la base refuserait d'une nature créée pour le dossier : son compte est un compte d'immobilisation
// de six chiffres, incorporelle (20…) ou corporelle (21…) — c'est de lui que la dotation tire son compte 28.
export const FORMAT_COMPTE_IMMOBILISATION = /^2[01]\d{4}$/

export function refusNature(saisie: { libelle: string; duree: string; compte: string }): string | null {
  if (!saisie.libelle.trim()) return 'Donnez un nom à la nature.'
  if (!/^\d+$/.test(saisie.duree.trim()) || Number(saisie.duree) < 1) return 'La durée usuelle est un nombre entier d’années, au moins un.'
  if (!FORMAT_COMPTE_IMMOBILISATION.test(saisie.compte.trim())) {
    return 'Le compte d’une nature est un compte d’immobilisation de six chiffres, commençant par 20 (incorporelle) ou 21 (corporelle).'
  }
  return null
}
