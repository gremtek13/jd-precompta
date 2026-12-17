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

import { relireLesControles, type ControleARelire, type ConventionDuSolde, lectureIncomplete, type MouvementARelire } from './couvertureRelue'
import { formatDate, formatMoney } from './format'
import { accorder } from './pluriel'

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
