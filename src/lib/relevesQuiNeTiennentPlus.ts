// LES RELEVÉS QUI NE TIENNENT PLUS DEPUIS LEUR IMPORT (REL-BQ1-Q4 (A), décision du cabinet du 17/12/2026 : « la ligne sous le
// contrôle et une attention, qui ne retient pas la validation ; l'import de réparation dans un second temps »). Un relevé
// contrôlé à l'import, cohérent, dont la somme des mouvements de sa période, en base et sous la convention de son solde
// d'ouverture, n'est plus celle de l'import (lib/couvertureRelue.ts, `mouvements_changes`) : un mouvement retiré, ajouté ou
// changé depuis. Onglet Banque, une carte à côté de « Un relevé ne boucle pas » ; Vue d'ensemble, l'attention
// `releves-qui-ne-tiennent-plus` (lib/pointsDeLaChecklist.ts), jamais un préalable de la validation. Module PUR.
//
// DERRIÈRE `COUVERTURE_RELUE_PREVUE`, que les appelants lisent : baissé, ni la carte ni l'attention n'existent.
//
// MUET plutôt que faux : une part qu'il manque de quoi relire (`lectureIncomplete` : une somme, un solde ou un montant non lu)
// tait TOUT le calcul (`null`), comme une lecture partielle du relevé ou des contrôles, que l'appelant tait avant d'appeler.
// Un relevé dont la convention ne se dit pas (`convention_inconnue`) ne se relit pas : il n'est pas dit « ne tient plus ».
//
// LA RÉPARATION n'est pas ici : un second temps (REL-BQ1-Q4 (A)). La phrase dit ce qui a changé, jamais ce qu'il faut faire.
//
// LA VALIDATION RETENUE (VALID-RELEVE-Q1, décision du cabinet du 19/12/2026 : « Bloquer la validation, comme un relevé qui ne
// boucle pas à l'import », qui renverse REL-BQ1-Q4 (A) pour la validation). Un relevé qui cesse de boucler après son import est la
// même anomalie qu'un relevé qui ne boucle pas dès son import (`releve-incoherent`, qui retient déjà) : le préalable
// `releves-qui-ne-tiennent-plus-retenus` (lib/prealablesValidation.ts) retient l'exercice de chaque jour que le relevé couvrirait
// s'il tenait, sous sa convention (`joursQuIlCouvrirait`, la règle de `couverture_du_releve`) : un relevé à cheval retient les deux
// exercices, celui de janvier ouvert « la veille au soir » du 31 décembre le seul exercice de janvier ; un exercice validé, jamais
// (la validation d'un exercice validé se refuse déjà, et rien ne se rouvre). Règle d'ÉCRAN : la base ne relit pas les contrôles.
//
// DERRIÈRE `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU`, BAISSÉ. La condition d'origine (un écran qui retire un mouvement en trop) est
// remplie depuis le 20/12/2026 (REL-BQ1-Q10 (A), `REMEDE_DU_RELEVE_PREVU` levé), mais la relecture adverse du 24/12/2026 a établi
// que le remède ne couvre pas tout relevé qui ne tient plus : il ne retire qu'un mouvement qu'une PREUVE désigne et dont le retrait
// rapproche l'écart de zéro (REMEDE-Q2 (A)). Levé tel quel, le préalable retiendrait sans AUCUN geste à l'écran (une impasse) :
//   - un mouvement entré deux fois par un fichier du MÊME nom (`phraseSansMouvementEnTrop` : « rien ne se retire d'ici ») ;
//   - un mouvement importé AVANT le relevé sans jumeau prouvé — aucun mouvement du relevé au même jour et au même montant, un tout
//     autre libellé, ou un fichier qui ne date pas ses opérations comme le relevé (REMEDE2-Q1, ouverte : un OFX sans contrôle
//     importé d'abord) ;
//   - un mouvement de la connexion bancaire (`id_externe`), ou qu'une écriture ou un échange de précisions cite ;
//   - un relevé à cheval dont le mouvement en trop est daté d'un exercice déjà validé (il ne se retire plus ; l'exercice suivant
//     resterait retenu à jamais) ; aucun écran ne retire non plus un contrôle de relevé.
// Gardés par relevesQuiNeTiennentPlusRetenus.test.ts (« les impasses »). Lever attend VALID-RELEVE-Q2 (le cabinet : retenir seulement
// là où la carte offre un retrait, ou un geste de sortie). La réponse (A), recommandée, est PRÉPARÉE derrière ce même drapeau
// (24/12/2026, lib/relevesRetenusParLeRemede.ts) : levé, seul retient un relevé dont la carte offre un « Retirer ce mouvement », par le
// calcul de la carte ; les impasses deviennent un avertissement de la validation qui dit pourquoi aucun geste ne s'offre. Ignorer un mouvement ne le retire pas du relevé (la relecture compte tout
// mouvement de la période, quel que soit son statut) ; un mouvement qui MANQUE se répare (le fichier réimporté sous son nom).
// Baissé : rien ne change, au caractère près — l'attention de la Vue d'ensemble et la carte de Banque d'hier.

import { relireLesControles, type ControleARelire, type ConventionDuSolde, lectureIncomplete, type MouvementARelire } from './couvertureRelue'
import { formatDate, formatMoney } from './format'
import { accorder } from './pluriel'
import { REMEDE_DU_RELEVE_PREVU } from './remedeDuReleve'

/** VALID-RELEVE-Q1, tranchée le 19/12/2026 (« Bloquer la validation ») : BAISSÉ tant que VALID-RELEVE-Q2 n'est pas tranchée — le
 *  remède de REL-BQ1-Q10, levé, laisse des relevés qui ne tiennent plus sans aucun geste (voir plus haut). Levé, un relevé de l'exercice qui ne tient plus en retient la validation ;
 *  baissé, l'état d'hier, que relevesQuiNeTiennentPlusRetenus.test.ts joue aussi par un accesseur. */
export const RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU: boolean = false

/** Un relevé qui ne tient plus : son contrôle, le nom de son compte (dès deux comptes, sinon nul), la convention sous laquelle
 *  il a été relu et l'écart, en centimes, de la somme des mouvements de sa période en base à celle de l'import. */
export interface ReleveQuiNeTientPlus<C> {
  controle: C
  nomDuCompte: string | null
  convention: ConventionDuSolde
  ecartCentimes: number
}

/** Les contrôles et les mouvements d'UN compte (lib/releveParCompte.ts, `PartDuReleve`) et le nom à dire. */
export interface PartARelire<C extends ControleARelire> {
  nom: string | null
  lignes: readonly MouvementARelire[]
  controles: readonly C[]
}

type ControleNomme = ControleARelire & { source_fichier?: string | null }

/**
 * Les relevés qui ne tiennent plus, compte après compte, rangés par début, fin et identifiant ; `null` dès qu'une part ne se
 * relit pas en entier (ce qu'il faut taire). Les parts reçues sont celles d'un relevé et de contrôles lus EN ENTIER.
 */
export function relevesQuiNeTiennentPlus<C extends ControleNomme>(parts: readonly PartARelire<C>[]): ReleveQuiNeTientPlus<C>[] | null {
  if (parts.some((p) => lectureIncomplete(p.controles, p.lignes) !== null)) return null
  const dits: ReleveQuiNeTientPlus<C>[] = []
  for (const part of parts) {
    for (const r of relireLesControles(part.controles, part.lignes)) {
      if (!r.tient && r.raison === 'mouvements_changes') {
        dits.push({ controle: r.controle, nomDuCompte: part.nom, convention: r.convention, ecartCentimes: r.ecartCentimes })
      }
    }
  }
  const cle = (r: ReleveQuiNeTientPlus<C>) => `${r.controle.periode_debut ?? ''}|${r.controle.periode_fin ?? ''}|${r.controle.id}`
  return dits.sort((a, b) => (cle(a) < cle(b) ? -1 : cle(a) > cle(b) ? 1 : 0))
}

const periode = (k: ControleNomme) => `du ${formatDate(k.periode_debut ?? '')} au ${formatDate(k.periode_fin ?? '')}`
const ecart = (centimes: number) => `${formatMoney(Math.abs(centimes) / 100)} ${centimes > 0 ? 'de plus' : 'de moins'}`

/** La ligne de l'onglet Banque : le relevé, sa période, son fichier, son compte et l'écart depuis l'import. */
export function phraseDuReleveQuiNeTientPlus(r: ReleveQuiNeTientPlus<ControleNomme>): string {
  const fichier = r.controle.source_fichier ? ` (« ${r.controle.source_fichier} »)` : ''
  const compte = r.nomDuCompte === null ? '' : `, compte « ${r.nomDuCompte} »`
  return `Le relevé ${periode(r.controle)}${fichier}${compte} ne tient plus depuis son import : les mouvements de sa période font `
    + `${ecart(r.ecartCentimes)} qu’à l’import.`
}

/** Le détail de l'attention de la Vue d'ensemble : les trois premiers, puis le compte des autres. */
export function detailDesRelevesQuiNeTiennentPlus(releves: readonly ReleveQuiNeTientPlus<ControleNomme>[]): string | undefined {
  if (releves.length === 0) return undefined
  const dits = releves.slice(0, 3).map((r) => `${r.nomDuCompte === null ? '' : `compte « ${r.nomDuCompte} », `}`
    + `${periode(r.controle)} : ${ecart(r.ecartCentimes)} qu’à l’import`)
  return dits.join(' ; ') + (releves.length > 3 ? ` ; et ${accorder(releves.length - 3, 'autre')}` : '') + '.'
}

const JOUR_MS = 86_400_000
function lendemain(date: string): string {
  const d = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) + JOUR_MS)
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

/** Les jours que le relevé couvrirait s'il tenait : du matin de son premier jour, ou du lendemain sous la convention « la veille au
 *  soir » (lib/couvertureRelue.ts, `relireLesControles`) ; nuls pour un relevé d'un seul jour lu la veille au soir. */
export function joursQuIlCouvrirait(r: ReleveQuiNeTientPlus<ControleARelire>): { debut: string; fin: string } | null {
  const debut = r.controle.periode_debut ?? null
  const fin = r.controle.periode_fin
  if (!debut || !fin) return null
  const premier = r.convention === 'veille_au_soir' ? lendemain(debut) : debut
  return premier <= fin ? { debut: premier, fin } : null
}

/**
 * Les relevés qui ne tiennent plus et retiennent la validation de l'exercice `annee` : ceux dont un jour qu'ils couvriraient est de
 * l'exercice. `null` quand une part ne se relit pas en entier : le préalable se tait (une lecture partielle du relevé ou des
 * contrôles retient déjà la validation, `lecture-partielle` et `releves-inconnus`).
 */
export function relevesQuiRetiennentLaValidation<C extends ControleNomme>(
  parts: readonly PartARelire<C>[], annee: number,
): ReleveQuiNeTientPlus<C>[] | null {
  const releves = relevesQuiNeTiennentPlus(parts)
  if (releves === null) return null
  const debut = `${annee}-01-01`
  const fin = `${annee}-12-31`
  return releves.filter((r) => {
    const jours = joursQuIlCouvrirait(r)
    return jours !== null && jours.debut <= fin && jours.fin >= debut
  })
}

/** Le message du préalable (le nombre en tête, accordé par l'écran). */
export const MESSAGE_DES_RELEVES_QUI_NE_TIENNENT_PLUS = 'relevé[s] bancaire[s] de l’exercice qui ne [tient|tiennent] plus depuis [son|leur] '
  + 'import — un mouvement de [sa|leur] période a été ajouté, retiré ou changé : comme un relevé qui ne boucle pas, [il retient|ils retiennent] '
  + 'la validation.'

/**
 * Le détail du préalable : chaque relevé, comme la carte de Banque le dit (sa période, son fichier, son compte, l'écart), puis ce
 * que le cabinet peut faire à l'écran — jamais un geste qui n'existe pas. Un mouvement qui manque revient en réimportant le fichier
 * du relevé sous son nom (le dédoublonnage n'importe que ce qui manque, et le contrôle refait remplace l'ancien, lib/importReleve.ts) ;
 * un mouvement en trop ne se retire que par le remède de REL-BQ1-Q10, drapeau levé. Ignorer un doublon le sort du compte de banque
 * (ce que `banque-au-releve-retenue` attend), jamais du relevé : la phrase le dit, pour que les deux préalables ne se contredisent pas.
 *
 * LE SIGNE DE L'ÉCART NE DIT PAS LA CAUSE (la répétition a2 : avril réimporté en OFX, ses doublons surtout des débits, fait « 1 826,11 €
 * de moins qu'à l'import » — des mouvements EN TROP) : les deux remèdes se disent toujours, jamais choisis d'après le signe.
 */
export function detailDuPrealable<R extends ReleveQuiNeTientPlus<ControleNomme>>(
  releves: readonly R[], complement: (r: R) => string = () => '',
): string {
  const retrait = REMEDE_DU_RELEVE_PREVU
    ? ' Un mouvement en trop — le plus souvent la même opération entrée deux fois par deux fichiers, un OFX après un CSV — se montre '
      + 'dans Banque, sous la carte « Un relevé ne tient plus depuis son import », et « Retirer ce mouvement » retire celui qu’une preuve '
      + 'désigne et dont le retrait rapproche l’écart de zéro. Ignorer un doublon le sort du compte de banque, pas du relevé : le relevé n’en tiendrait pas davantage.'
    : ' Un mouvement en trop — le plus souvent la même opération entrée deux fois par deux fichiers, un OFX après un CSV — ne se retire '
      + 'aujourd’hui d’aucun écran. Ignorer un doublon le sort du compte de banque, pas du relevé : le relevé n’en tiendrait pas davantage.'
  const reimport = ' Un mouvement qui manque revient en réimportant le fichier du relevé sous le même nom : seul ce qui manque s’importe, et le '
    + 'contrôle refait remplace l’ancien.'
  return releves.map((r) => phraseDuReleveQuiNeTientPlus(r) + complement(r)).join(' ') + retrait + reimport
}

/** La phrase de la carte de Banque sur ce que le relevé retient, selon `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU` que l'appelant
 *  lit (un accesseur forcé par un test l'atteint ainsi) : rien hier ; levé, la validation de son exercice là seulement où un
 *  mouvement en trop s'en retire d'ici (VALID-RELEVE-Q2 (A), lib/relevesRetenusParLeRemede.ts, la ligne de chaque relevé le dit). */
export function ceQueRetientLeReleve(bloquant: boolean): string {
  return bloquant
    ? 'Tant qu’il ne tient pas de nouveau, il retient la validation de l’exercice qu’il couvre si un mouvement en trop s’en retire '
      + 'd’ici ; sinon il reste une attention, et la ligne sous lui le dit.'
    : 'Rien n’est bloqué.'
}
