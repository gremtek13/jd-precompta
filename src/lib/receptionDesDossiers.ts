import { ligneCsvPourTableur } from './csvPourTableur'
import { etatDeLaFactureElectronique } from './etatFactureElectronique'
import type { LectureDeLEtat } from './etatFactureElectroniqueLecture'
import { formatDate } from './format'
import type { DossierTab } from './ongletsDossier'
import { accorder, accorderLeGroupe } from './pluriel'
import { DEBUT_RECEPTION } from './statutTva'

// LA RÉCEPTION DES FACTURES ÉLECTRONIQUES, DOSSIER PAR DOSSIER, SUR LE TABLEAU DE BORD DU CABINET (FE-013, rang 1 de « À
// PRODUIRE D'ABORD », docs/referentiel/comparaison-2-facturation.txt). Depuis le 1er septembre 2026, tout assujetti doit
// pouvoir RECEVOIR ses factures par une plateforme agréée ; l'encart « Facture électronique » de la Vue d'ensemble le dit
// d'UN dossier. Cette carte répond, pour tous les dossiers que le compte suit, à « lesquels de mes clients sont prêts ? ».
//
// Un module PUR : il ne lit rien, n'appelle personne, ne lit pas l'horloge — le jour de Paris, l'appelant le DONNE. La lecture
// est celle de l'encart (`lireLEtatDuDossier`, lib/etatFactureElectroniqueLecture.ts : `etat_facture_electronique`, ouverte au
// cabinet du dossier par `gere_les_ventes`, jamais un secret), et le jugement celui de l'encart (`etatDeLaFactureElectronique`) :
// une plateforme agréée ou Super PDP reliée, une adresse de réception déclarée et en vigueur au jour de Paris. AUCUNE RÈGLE
// RECOPIÉE : ce module range ce que dit `etatDeLaFactureElectronique` (« active », ou ce qui manque, par sa clé) en cinq états.
//
// PAS DE « NON CONCERNÉ ». Le référentiel (FE-007, FE-013, FE-016) et lib/statutTva.ts (`obligationsFacturationElectronique`)
// disent la réception DUE pour tout statut — redevable, franchise, exonéré, et même « à préciser » : « Tout assujetti y est
// tenu, même exonéré ou en franchise ». Un exonéré de l'article 261, 4, 1° reste un assujetti. Aucun dossier de l'application
// n'est hors du champ de la TVA par une valeur qu'elle lise : aucune règle lue ne fonde un « non concerné », et la carte n'en
// dit aucun (la question est posée au cabinet).
//
// LE VIDE EST UNE AFFIRMATION. Une lecture refusée ou d'une forme inattendue est « illisible », jamais « prêt » ni « rien » ;
// le décompte par état ne se dit que lorsque CHAQUE dossier a été lu — un dossier illisible, pas encore calculé ou en cours de
// lecture le tait, et la phrase dit pourquoi.

/** La carte est offerte (sans migration : la fonction de l'état est en production depuis A6a et C3). */
export const RECEPTION_DES_DOSSIERS_OFFERTE = true

/**
 * Au plus tant de dossiers lus par ouverture, puis par clic sur « Calculer les suivants » : la règle de l'alerte du chiffre
 * d'affaires (`PLAFOND_DU_TABLEAU_DE_BORD`, lib/hausseDuChiffreDAffaires.ts) — le tableau de bord ne lance pas cent lectures
 * à son ouverture. Une lecture est un appel de fonction (une ligne rendue) : bon marché, mais une par dossier.
 */
export const PLAFOND_DE_LA_RECEPTION = 10

/** Au plus tant d'appels à la fois (lib/reservoir.ts) : un lot de dix part par trois. */
export const LECTURES_SIMULTANEES = 3

export const TITRE_DE_LA_RECEPTION = 'Facture électronique : où en sont vos dossiers'

export const RAPPEL_DE_L_OBLIGATION =
  `Depuis le ${formatDate(DEBUT_RECEPTION)}, tout assujetti — même exonéré ou en franchise — doit pouvoir recevoir ses factures `
  + 'par une plateforme agréée : une plateforme reliée et une adresse de réception en vigueur.'

/** L'état d'un dossier lu. */
export type EtatDeReception = 'rien' | 'plateforme_a_relier' | 'adresse_a_declarer' | 'illisible' | 'pret'

/** L'état d'une ligne de la carte : celui du dossier, ou celui de sa lecture. */
export type EtatDeLaLigne = EtatDeReception | 'en_cours' | 'non_calcule'

/** L'ordre de la carte : ceux qui demandent un geste d'abord, les illisibles, puis les prêts ; ce qui n'est pas lu en dernier. */
export const ORDRE_DES_LIGNES: readonly EtatDeLaLigne[] = [
  'rien', 'plateforme_a_relier', 'adresse_a_declarer', 'illisible', 'pret', 'en_cours', 'non_calcule',
]

export const LIBELLES_DES_ETATS: Readonly<Record<EtatDeLaLigne, string>> = {
  rien: 'Ni plateforme reliée ni adresse déclarée',
  plateforme_a_relier: 'Adresse déclarée, plateforme à relier',
  adresse_a_declarer: 'Plateforme reliée, adresse à déclarer',
  illisible: 'État illisible',
  pret: 'Prêt à recevoir',
  en_cours: 'Lecture en cours',
  non_calcule: 'Non calculé',
}

/** La pastille de chaque état (index.css, `.check-dot`) : le statut se lit à sa couleur. */
export const PASTILLES_DES_ETATS: Readonly<Record<EtatDeLaLigne, string>> = {
  rien: 'check-dot check-manque',
  plateforme_a_relier: 'check-dot check-attention',
  adresse_a_declarer: 'check-dot check-attention',
  illisible: 'check-dot check-inconnu',
  pret: 'check-dot',
  en_cours: 'check-dot check-inconnu',
  non_calcule: 'check-dot check-inconnu',
}

export interface ReceptionDUnDossier {
  etat: EtatDeLaLigne
  /** Ce que l'état ne dit pas seul : une adresse déclarée qui ne prend effet que plus tard. */
  precision: string | null
  /** Le motif d'une lecture refusée, pour l'infobulle — jamais dans la phrase. */
  motif: string | null
}

const majuscule = (texte: string) => texte.charAt(0).toUpperCase() + texte.slice(1)

/**
 * L'état d'un dossier, depuis sa lecture (celle de l'encart) et le jour de Paris. `null` : le dossier n'a pas été demandé
 * (au-delà du plafond).
 */
export function receptionDuDossier(lecture: LectureDeLEtat | null, aujourdhui: string): ReceptionDUnDossier {
  if (lecture === null) return { etat: 'non_calcule', precision: null, motif: null }
  if (lecture.etat === 'en_cours') return { etat: 'en_cours', precision: null, motif: null }
  if (lecture.etat === 'refusee') return { etat: 'illisible', precision: null, motif: lecture.motif }
  if (lecture.etat === 'illisible') return { etat: 'illisible', precision: null, motif: 'la base a répondu sous une forme inattendue' }
  const jugement = etatDeLaFactureElectronique(lecture.lu, aujourdhui)
  if (jugement.etat === 'active') return { etat: 'pret', precision: null, motif: null }
  const cles = new Set(jugement.manque.map((m) => m.cle))
  const plateformeManque = cles.has('aucune_plateforme')
  const adresseManque = cles.has('aucune_adresse') || cles.has('adresse_a_venir')
  const aVenir = jugement.manque.find((m) => m.cle === 'adresse_a_venir')
  const precision = aVenir ? majuscule(aVenir.libelle) : null
  const etat: EtatDeReception = plateformeManque && adresseManque ? 'rien' : plateformeManque ? 'plateforme_a_relier' : 'adresse_a_declarer'
  return { etat, precision, motif: null }
}

export interface DossierDeLaReception {
  id: string
  nom: string
}

export interface LigneDeLaReception<D extends DossierDeLaReception = DossierDeLaReception> extends ReceptionDUnDossier {
  dossier: D
}

/**
 * Les lignes de la carte, dans l'ordre de `ORDRE_DES_LIGNES`, et dans l'ordre de la liste à état égal (un tri stable). Un dossier
 * absent de `lectures` n'a pas été demandé : « Non calculé ».
 */
export function lignesDeLaReception<D extends DossierDeLaReception>(
  dossiers: readonly D[], lectures: ReadonlyMap<string, LectureDeLEtat>, aujourdhui: string,
): LigneDeLaReception<D>[] {
  const rang = (e: EtatDeLaLigne) => ORDRE_DES_LIGNES.indexOf(e)
  return dossiers
    .map((dossier, i) => ({ i, ligne: { dossier, ...receptionDuDossier(lectures.get(dossier.id) ?? null, aujourdhui) } }))
    .sort((a, b) => rang(a.ligne.etat) - rang(b.ligne.etat) || a.i - b.i)
    .map((x) => x.ligne)
}

/** Les dossiers à demander au prochain lot : ceux de la liste qui n'ont pas été demandés, dans son ordre, au plus le plafond. */
export function prochainLot<D extends DossierDeLaReception>(dossiers: readonly D[], demandes: ReadonlySet<string>, plafond: number): D[] {
  return dossiers.filter((d) => !demandes.has(d.id)).slice(0, plafond)
}

export type DecompteDeLaReception =
  | { etat: 'compte'; total: number; parEtat: Readonly<Record<EtatDeReception, number>> }
  | { etat: 'muet'; illisibles: number; nonCalcules: number; enCours: number }

/** Le décompte par état, seulement quand chaque dossier a été lu ; sinon ce qui le tait. */
export function decompteDeLaReception(lignes: readonly ReceptionDUnDossier[]): DecompteDeLaReception {
  const compter = (e: EtatDeLaLigne) => lignes.filter((l) => l.etat === e).length
  const illisibles = compter('illisible')
  const nonCalcules = compter('non_calcule')
  const enCours = compter('en_cours')
  if (illisibles > 0 || nonCalcules > 0 || enCours > 0) return { etat: 'muet', illisibles, nonCalcules, enCours }
  return {
    etat: 'compte', total: lignes.length,
    parEtat: {
      rien: compter('rien'), plateforme_a_relier: compter('plateforme_a_relier'), adresse_a_declarer: compter('adresse_a_declarer'),
      illisible: 0, pret: compter('pret'),
    },
  }
}

/** La phrase sous le titre : le décompte, ou pourquoi il ne se dit pas. */
export function phraseDuDecompte(decompte: DecompteDeLaReception): string {
  if (decompte.etat === 'compte') {
    const { total, parEtat } = decompte
    if (total === 0) return 'Aucun dossier suivi.'
    const prets = parEtat.pret
    const aFaire = total - prets - parEtat.illisible
    if (total === 1) return prets === 1 ? 'Le dossier suivi est prêt à recevoir.' : 'Le dossier suivi n’est pas prêt à recevoir : il demande un geste.'
    if (prets === total) return `Les ${total} dossiers suivis sont prêts à recevoir.`
    const debut = prets === 0
      ? `Aucun des ${total} dossiers suivis n’est prêt à recevoir`
      : `${prets} sur ${total} dossiers ${prets > 1 ? 'sont prêts' : 'est prêt'} à recevoir`
    return `${debut} ; ${accorder(aFaire, 'dossier')} ${aFaire > 1 ? 'demandent' : 'demande'} un geste.`
  }
  const raisons: string[] = []
  if (decompte.enCours > 0) raisons.push(`${accorder(decompte.enCours, 'dossier')} en cours de lecture`)
  if (decompte.illisibles > 0) raisons.push(`${accorder(decompte.illisibles, 'dossier')} dont l’état n’a pas pu être lu`)
  if (decompte.nonCalcules > 0) raisons.push(`${accorder(decompte.nonCalcules, 'dossier')} pas encore ${decompte.nonCalcules > 1 ? 'calculés' : 'calculé'}`)
  return `Le décompte ne se dit pas : ${raisons.join(', ')}.`
}

// LES NON-CALCULÉS REPLIÉS SOUS UNE LIGNE DE COMPTE (la relecture du tableau de bord, 12/12/2026) : à 250 dossiers, la carte
// montrait 240 lignes grises « Non calculé » sous les dix lus. Ils ne se listent plus un par un — l'export, lui, les porte tous —,
// une seule ligne les compte, avec « Calculer les suivants ». Un compte de dossiers NON LUS : il ne dit rien de leur état.

/** Le compte de la ligne qui replie les dossiers non calculés : « 240 dossiers non calculés », « 1 dossier non calculé ». */
export function compteDesNonCalcules(n: number): string {
  return accorderLeGroupe(n, 'dossier[s] non calculé[s]')
}

/** Ce que fera « Calculer les suivants », sous le compte des non-calculés. */
export function phraseDuProchainLot(n: number, plafond: number): string {
  return n === 1 ? '« Calculer les suivants » le lit.' : `« Calculer les suivants » en lit ${Math.min(n, plafond)} de plus.`
}

// RELIRE LES ILLISIBLES (FE-ILLISIBLES-Q1 (A), réponse du cabinet du 14/12/2026) : « Calculer les suivants » ne reprend que les
// dossiers jamais demandés ; un dossier dont la lecture a été refusée ou rendue sous une forme inattendue restait illisible, et le
// décompte muet, jusqu'au rechargement de la page. Le bouton relit ceux-là, au plus le plafond, dans l'ordre de la liste.

/** Les dossiers à relire : ceux dont la lecture est revenue refusée ou illisible, dans l'ordre de la liste, au plus le plafond. */
export function illisiblesARelire<D extends DossierDeLaReception>(
  dossiers: readonly D[], lectures: ReadonlyMap<string, LectureDeLEtat>, plafond: number,
): D[] {
  return dossiers.filter((d) => {
    const lecture = lectures.get(d.id)
    return lecture !== undefined && (lecture.etat === 'refusee' || lecture.etat === 'illisible')
  }).slice(0, plafond)
}

/** Ce que fera « Relire les illisibles », à côté du compte des dossiers illisibles. */
export function phraseDesIllisibles(n: number, plafond: number): string {
  const compte = accorderLeGroupe(n, 'dossier[s] dont l’état n’a pas pu être lu')
  if (n <= plafond) return `${compte}.`
  return `${compte} ; « Relire les illisibles » en relit ${plafond} à la fois.`
}

export const BOUTON_RELIRE_LES_ILLISIBLES = 'Relire les illisibles'
export const BOUTON_CALCULER_LES_SUIVANTS = 'Calculer les suivants'
export const BOUTON_EXPORTER = 'Exporter la liste (CSV)'

/**
 * Où mène une ligne : l'onglet Justificatifs, où la plateforme se relie et l'adresse se déclare, quand un geste est à faire et
 * que le module « Facture électronique » du cabinet est ouvert ; sinon la Vue d'ensemble du dossier, dont l'encart dit l'état
 * (et, module fermé, pourquoi rien ne se règle).
 */
export function ongletDeLaLigne(etat: EtatDeLaLigne, moduleOuvert: boolean): DossierTab {
  const geste = etat === 'rien' || etat === 'plateforme_a_relier' || etat === 'adresse_a_declarer'
  return geste && moduleOuvert ? 'pieces' : 'checklist'
}

// ── L'export ───────────────────────────────────────────────────────────────────────────────────────────────────────────
// Comme les autres exports de l'application (lib/analyseClient.ts, la piste d'audit) : BOM UTF-8, point-virgule, chaque champ
// par `ligneCsvPourTableur` (le nom d'un dossier qui commencerait comme une formule est neutralisé). La liste ENTIÈRE, dans l'ordre de la carte : un dossier non calculé ou illisible le dit, jamais un vide.

export function csvDeLaReception(lignes: readonly LigneDeLaReception[]): string {
  const corps = lignes.map((l) => [l.dossier.nom, LIBELLES_DES_ETATS[l.etat], l.precision ?? ''])
  return String.fromCharCode(0xfeff) + [['Dossier', 'État de la réception', 'Précision'], ...corps].map(ligneCsvPourTableur).join('\r\n')
}

/** « reception-des-dossiers-2026-12-04.csv » : le jour, jamais le nom d'un dossier. */
export function nomDuFichierDeLaReception(aujourdhui: string): string {
  return `reception-des-dossiers-${aujourdhui}.csv`
}
