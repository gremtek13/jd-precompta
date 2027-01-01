import type { NumerotationFec } from './fec'
import type { JournalCode } from './types'

// LE JOURNAL DE L'ONGLET ÉCRITURES, LU ÉCRITURE PAR ÉCRITURE (04/12/2026, parcours de la démonstration) : un expert-comptable lit une
// écriture d'un bloc — ses lignes à la suite, sous sa date, son journal et sa pièce, débit égal au crédit —, pas une liste plate où
// les lignes de deux pièces du même jour se mêlent. LA RÈGLE DE REGROUPEMENT N'EST PAS ÉCRITE ICI : c'est celle du FEC
// (`numeroterFec`, lib/fec.ts — une pièce et sa date, un mouvement justifié par le relevé, une dotation, une opération de caisse,
// une vente facturée rattachée… ; ou ce que la validation a figé, `numerotationValidee`). Ce module ne fait que lire sa
// numérotation : deux lignes sont de la même écriture quand elles portent le même journal et le même numéro, et l'ordre du
// tableau est celui du fichier. Une ligne que la numérotation ne range pas (`horsFec` : le reste d'une pièce supprimée, une vente
// à réécrire), ou qu'elle scinde entre deux écritures, se dit à part, en fin de liste. Pur : ni base, ni horloge.

/** L'en-tête d'une écriture, tel que le FEC la porte : sa date, son journal, sa pièce, et ses totaux au centime (l'écriture
 *  entière, quelles que soient les lignes que la recherche montre). */
export interface EnTeteDEcriture {
  cle: string
  date: string
  journal: JournalCode
  pieceRef: string
  debitCentimes: number
  creditCentimes: number
}

export interface RegroupementDesEcritures {
  /** Le rang de chaque ligne dans le fichier. */
  rang: ReadonlyMap<string, number>
  /** L'écriture de chaque ligne. */
  ecriture: ReadonlyMap<string, EnTeteDEcriture>
}

export function regroupementDuJournal(numerotation: Pick<NumerotationFec, 'lignes'>): RegroupementDesEcritures {
  const rang = new Map<string, number>()
  const ecriture = new Map<string, EnTeteDEcriture>()
  const parCle = new Map<string, EnTeteDEcriture>()
  const scindees = new Set<string>()
  numerotation.lignes.forEach((l, i) => {
    const cle = `${l.journal}|${l.numero}`
    let enTete = parCle.get(cle)
    if (enTete === undefined) {
      enTete = { cle, date: l.ecriture.date, journal: l.journal, pieceRef: l.pieceRef, debitCentimes: 0, creditCentimes: 0 }
      parCle.set(cle, enTete)
    }
    // Une écriture ne porte qu'une date (`numeroterFec`) ; la plus ancienne, si jamais le fichier en portait deux.
    if (l.ecriture.date < enTete.date) enTete.date = l.ecriture.date
    const centimes = Math.round(l.ecriture.montant * 100)
    if (l.ecriture.sens === 'debit') enTete.debitCentimes += centimes
    else enTete.creditCentimes += centimes
    // UNE LIGNE SCINDÉE ENTRE DEUX ÉCRITURES (nl-18#1, relecture du 01/01/2027) : le repli `scinderParMode` d'un brouillon à
    // régénérer (une charge payée le même jour au relevé et par la caisse) tire d'une ligne deux lignes dérivées sous le MÊME
    // identifiant, une par écriture. Rangée sous la dernière, elle s'y montrait à son montant entier sous un en-tête qui n'en compte
    // qu'une part. Elle n'appartient à aucun bloc : elle passe hors des blocs, avec les lignes que le fichier ne range pas. Les
    // en-têtes gardent l'écriture entière du fichier.
    if (scindees.has(l.ecriture.id)) return
    const deja = ecriture.get(l.ecriture.id)
    if (deja !== undefined && deja.cle !== cle) {
      scindees.add(l.ecriture.id)
      rang.delete(l.ecriture.id)
      ecriture.delete(l.ecriture.id)
      return
    }
    rang.set(l.ecriture.id, i)
    ecriture.set(l.ecriture.id, enTete)
  })
  return { rang, ecriture }
}

/** Une ligne du tableau, et l'en-tête qui la précède quand elle ouvre un bloc : son écriture, ou `'hors-fec'` pour la première
 *  des lignes que le fichier ne range pas ; `null` au milieu d'un bloc. */
export interface LigneRegroupee<T> {
  ligne: T
  enTete: EnTeteDEcriture | 'hors-fec' | null
}

/** Les lignes AFFICHÉES (déjà filtrées par la recherche) dans l'ordre du fichier, chaque bloc ouvert par son en-tête ; les lignes
 *  hors du fichier ensuite, dans leur ordre d'arrivée. Sans regroupement (`null`), la liste telle quelle, sans en-tête. */
export function lignesRegroupees<T extends { id: string }>(
  lignes: readonly T[],
  regroupement: RegroupementDesEcritures | null,
): LigneRegroupee<T>[] {
  if (regroupement === null) return lignes.map((ligne) => ({ ligne, enTete: null }))
  const rangees = lignes.filter((l) => regroupement.rang.has(l.id))
    .sort((a, b) => regroupement.rang.get(a.id)! - regroupement.rang.get(b.id)!)
  const dehors = lignes.filter((l) => !regroupement.rang.has(l.id))
  const rendu: LigneRegroupee<T>[] = []
  let precedente: string | null = null
  for (const ligne of rangees) {
    const enTete = regroupement.ecriture.get(ligne.id)!
    rendu.push({ ligne, enTete: enTete.cle === precedente ? null : enTete })
    precedente = enTete.cle
  }
  dehors.forEach((ligne, i) => rendu.push({ ligne, enTete: i === 0 ? 'hors-fec' : null }))
  return rendu
}
