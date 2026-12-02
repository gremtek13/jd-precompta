// LES BORDEREAUX DE TÉLÉTRANSMISSION DE LA DÉMONSTRATION (02/12/2026, DEMO5) — un PDF FICTIF que le cabinet importe en séance
// dans la section « Facturé à l'assurance maladie » (BOR4, components/FactureAssuranceMaladie.tsx), lu par BOR1
// (lib/bordereauDeTeletransmission.ts) et agrégé par BOR2 (lib/factureAssuranceMaladie.ts).
//
// LA FORME n'est pas devinée : c'est celle de src/test/bordereauFictif.ts, tirée de la page réelle que le cabinet a montrée le
// 18/11/2026 (titre seul sur sa ligne, une ligne d'en-tête par champ, les neuf colonnes, « TOTAL: LOT de N Factures » et ses
// quatre montants, le pied), celle que BOR1 lit. Deux bordereaux, un par page, dans un seul fichier (BOR1 : « plusieurs
// bordereaux dans un fichier, chacun rendu à part »).
//
// LES CHIFFRES ne sont pas tirés une seconde fois : ils viennent de l'export des paiements de décembre
// (`fichiers/paiements-assurance-maladie-2026-12.csv`, écrit par script.mts depuis la graine 20262). Chaque ligne de l'export
// (une facture payée) devient une ligne de facture d'un lot ; le lot d'une journée comptable est créé TROIS jours avant elle ;
// la colonne « Caisse » d'une ligne est sa part obligatoire, « Mutuelle » sa part complémentaire, « Assuré » nulle (tiers payant
// intégral). Le facturé de décembre est donc, au centime, ce que les paiements de décembre versent : 4 331,90 €. Aucun tirage
// ici : le même export donne le même PDF, à l'octet près (les dates du document sont fixées).
//
// RIEN N'EST RÉEL : le praticien, la caisse (« CPAM - DEMONSTRATION FICTIVE », sous le code 751 de l'export), les bénéficiaires
// (« PATIENT FICTIF 01 »…), les numéros d'assuré (des zéros), les dates de naissance (01/01/1900), les numéros de facture
// (9000xxxxx) et les lots. Aucune mention d'un éditeur de logiciel : le pied ne porte que la date d'impression et « k/n ».
import { PDFDocument, StandardFonts } from 'pdf-lib'

/** Le nom du fichier, dans `outils/demonstration/fichiers/`. */
export const FICHIER_DES_BORDEREAUX = 'bordereaux-teletransmission-2026-12.pdf'
/** L'export des paiements dont les bordereaux reprennent les lignes. */
export const FICHIER_DES_PAIEMENTS = 'paiements-assurance-maladie-2026-12.csv'

/** Le premier numéro de lot de la démonstration ; les suivants se suivent. */
const PREMIER_LOT = 301
/** Le lot d'une journée comptable est créé trois jours avant elle (télétransmis, puis payé). */
const JOURS_AVANT_LA_JOURNEE = 3
/** La caisse et son libellé imprimé : le code de l'export, un libellé qui dit qu'il est fictif. */
const CAISSE_FICTIVE = 'CPAM - DEMONSTRATION FICTIVE'

const ENTETE_DE_L_EXPORT = 'Journée comptable;Régime;Caisse;Part obligatoire;Part complémentaire;Statut'

export interface FactureDuLot { obligatoire: number; complementaire: number }
export interface LotDeLaDemonstration {
  numero: number
  /** AAAA-MM-JJ */
  creeLe: string
  caisse: string
  /** La journée comptable qui l'a payé (AAAA-MM-JJ). */
  journee: string
  /** En centimes, une entrée par facture, dans l'ordre de l'export. */
  factures: FactureDuLot[]
}

const centimes = (texte: string) => {
  if (texte === '') return 0
  const m = /^(\d+),(\d{2})$/.exec(texte)
  if (m === null) throw new Error(`L’export des paiements porte un montant illisible : « ${texte} ».`)
  return Number(m[1]) * 100 + Number(m[2])
}
const decaler = (iso: string, jours: number) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + jours)
  return d.toISOString().slice(0, 10)
}
const fr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const eur = (c: number) => {
  const [e, d] = (c / 100).toFixed(2).split('.')
  return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${d}`
}

/** Les lots, depuis l'export des paiements : un lot par journée comptable et par caisse, une facture par ligne payée. */
export function lotsDeLExport(csv: string): LotDeLaDemonstration[] {
  const lignes = csv.split(/\r?\n/).filter((l) => l !== '')
  if (lignes[0] !== ENTETE_DE_L_EXPORT) throw new Error('L’export des paiements n’a pas l’en-tête attendu.')
  const lots = new Map<string, LotDeLaDemonstration>()
  for (const ligne of lignes.slice(1)) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4});1;(\d{3});(\d+,\d{2});(\d+,\d{2})?;Payée$/.exec(ligne)
    if (m === null) throw new Error(`L’export des paiements porte une ligne inattendue : « ${ligne} ».`)
    const journee = `${m[3]}-${m[2]}-${m[1]}`
    const cle = `${journee}|${m[4]}`
    const lot = lots.get(cle) ?? { numero: 0, creeLe: decaler(journee, -JOURS_AVANT_LA_JOURNEE), caisse: m[4], journee, factures: [] }
    lot.factures.push({ obligatoire: centimes(m[5]), complementaire: centimes(m[6] ?? '') })
    lots.set(cle, lot)
  }
  return [...lots.values()].sort((a, b) => a.creeLe.localeCompare(b.creeLe) || a.caisse.localeCompare(b.caisse))
    .map((l, i) => ({ ...l, numero: PREMIER_LOT + i }))
}

// La forme de src/test/bordereauFictif.ts : les abscisses des neuf colonnes, les montants alignés à droite.
const COLONNES = [30, 85, 140, 225, 330, 385, 440, 495, 550]
const ENTETES = ['Facture', 'Date prescription', 'Numéro Assuré', 'Nom Bénéficiaire', 'Naissance', 'Total', 'Caisse', 'Mutuelle', 'Assuré']

/** Le PDF des bordereaux : un par page, sous la forme que BOR1 lit. Ses dates sont fixées : le même export, les mêmes octets. */
export async function pdfDesBordereaux(lots: readonly LotDeLaDemonstration[]): Promise<Uint8Array> {
  if (lots.length === 0) throw new Error('Aucun lot : l’export des paiements est vide.')
  const doc = await PDFDocument.create()
  const dernier = lots[lots.length - 1].creeLe
  const instant = new Date(`${dernier}T09:00:00Z`)
  doc.setTitle('Bordereaux de télétransmission fictifs (démonstration)'); doc.setAuthor('Praticien de démonstration (fictif)')
  doc.setCreator('jd-precompta, démonstration'); doc.setProducer('pdf-lib')
  doc.setCreationDate(instant); doc.setModificationDate(instant)
  const police = await doc.embedFont(StandardFonts.Helvetica)
  const taille = 7
  let rangDeFacture = 0
  lots.forEach((lot, rang) => {
    const page = doc.addPage([595, 842])
    let y = 800
    const ecrire = (texte: string, x: number, aDroite = false) => {
      const largeur = police.widthOfTextAtSize(texte, taille)
      page.drawText(texte, { x: aDroite ? x + 40 - largeur : x, y, size: taille, font: police })
    }
    ecrire('Bordereau de Teletransmission', 240); y -= 20
    for (const l of [
      'PRATICIEN DE DEMONSTRATION (FICTIF)', 'DOCUMENT FICTIF ETABLI POUR UNE DEMONSTRATION : AUCUN PATIENT REEL',
      `Lot : ${lot.numero} créé le ${fr(lot.creeLe)}`, 'LOT SECURISE',
      `Organisme assurance maladie destinataire : ${lot.caisse} - ${CAISSE_FICTIVE}`,
      'Destinataire du réglement : Partenaire de santé',
      'CAISSE PRIMAIRE FICTIVE', '1 RUE IMAGINAIRE 99999 NULLEPART',
    ]) { ecrire(l, 30); y -= 12 }
    y -= 8
    ENTETES.forEach((t, c) => ecrire(t, COLONNES[c], c >= 5)); y -= 12
    const sommes = [0, 0, 0, 0]
    lot.factures.forEach((f, i) => {
      rangDeFacture += 1
      const ligne = [f.obligatoire + f.complementaire, f.obligatoire, f.complementaire, 0]
      ligne.forEach((v, k) => { sommes[k] += v })
      const cellules = [
        String(900_000_000 + rangDeFacture), fr(decaler(lot.creeLe, -(10 + i))), '0000000000000 00',
        `PATIENT FICTIF ${String(rangDeFacture).padStart(2, '0')}`, '01/01/1900', ...ligne.map(eur),
      ]
      cellules.forEach((t, c) => ecrire(t, COLONNES[c], c >= 5)); y -= 11
    })
    ecrire(`TOTAL: LOT de ${lot.factures.length} Factures`, 30)
    sommes.forEach((v, k) => ecrire(eur(v), COLONNES[5 + k], true))
    y = 30
    ecrire(fr(dernier), 30)
    ecrire(`${rang + 1}/${lots.length}`, 290)
  })
  return doc.save({ useObjectStreams: false })
}
