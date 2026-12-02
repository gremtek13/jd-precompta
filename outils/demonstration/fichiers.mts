// LES PIÈCES D'UNE DÉMONSTRATION EN DIRECT — six factures de fournisseurs INVENTÉS, en PDF au texte réel (l'OCR les lit comme
// un PDF de facture ordinaire), dont les débits sont au relevé de décembre 2026 (outils/demonstration/fichiers/). Les noms, les
// adresses et les numéros sont fictifs ; aucun ne désigne une entreprise réelle (« fictif » ou « démo » est dans chaque nom).
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

/** Les fournisseurs de l'année tirée (« Fournisseur n » de la répétition), inventés. */
export const FOURNISSEURS = [
  'Médifourni Fictif', 'Papeterie des Tilleuls Fictive', 'Hygiène Plus Démo', 'Orthomat Fictif', 'Énergie Imaginaire',
  'Pharmadémo', 'Linge Blanc Fictif', 'Bureautique Démo', 'Équipements Santé Fictifs', 'Désinfect Démo',
  'Fournitures Médicales Imaginaires', 'Informatique Fictive',
] as const

export interface PieceDeDecembre {
  fichier: string; fournisseur: string; adresse: string; siret: string; numero: string; date: string; paiement: string
  lignes: { designation: string; quantite: number; prixHt: number }[]; ht: number; tva: number; ttc: number
}
const piece = (fichier: string, fournisseur: string, adresse: string, siret: string, numero: string, date: string, paiement: string,
  lignes: PieceDeDecembre['lignes']): PieceDeDecembre => {
  const ht = Math.round(lignes.reduce((s, l) => s + l.quantite * l.prixHt * 100, 0)) / 100
  const tva = Math.round(ht * 20) / 100
  return { fichier, fournisseur, adresse, siret, numero, date, paiement, lignes, ht, tva, ttc: Math.round((ht + tva) * 100) / 100 }
}
// Les SIRET sont faits de zéros et de neufs : ils n'ont pas la clé de Luhn d'un vrai SIRET.
export const PIECES_DE_DECEMBRE: readonly PieceDeDecembre[] = [
  piece('facture-medifourni-fictif.pdf', 'Médifourni Fictif', '12 rue Imaginaire, 99000 Villefictive', '000 000 000 00009', 'MF-2026-1207', '2026-12-02', '2026-12-04',
    [{ designation: 'Compresses stériles (boîte de 100)', quantite: 6, prixHt: 8.4 }, { designation: 'Gants nitrile (boîte de 200)', quantite: 4, prixHt: 11.9 }]),
  piece('facture-papeterie-tilleuls-fictive.pdf', 'Papeterie des Tilleuls Fictive', '3 place des Tilleuls, 99100 Bourg-Démo', '000 000 000 00019', 'PT-48211', '2026-12-03', '2026-12-07',
    [{ designation: 'Ramettes de papier A4', quantite: 10, prixHt: 4.95 }, { designation: 'Enveloppes C5 (lot de 50)', quantite: 2, prixHt: 6.5 }]),
  piece('facture-hygiene-plus-demo.pdf', 'Hygiène Plus Démo', '45 avenue Fictive, 99200 Cité-Exemple', '000 000 000 00029', 'HPD-2026-0931', '2026-12-08', '2026-12-10',
    [{ designation: 'Solution hydroalcoolique 5 L', quantite: 2, prixHt: 24.0 }, { designation: 'Lingettes désinfectantes', quantite: 5, prixHt: 7.2 }]),
  piece('facture-orthomat-fictif.pdf', 'Orthomat Fictif', '8 impasse du Modèle, 99300 Exempleville', '000 000 000 00039', 'OF-77812', '2026-12-10', '2026-12-14',
    [{ designation: 'Coussin de positionnement', quantite: 1, prixHt: 89.0 }, { designation: 'Bandes de contention', quantite: 3, prixHt: 12.5 }]),
  piece('facture-informatique-fictive.pdf', 'Informatique Fictive', '21 boulevard Inventé, 99400 Démoville', '000 000 000 00049', 'IF-2026-552', '2026-12-14', '2026-12-16',
    [{ designation: 'Abonnement logiciel de télétransmission (décembre)', quantite: 1, prixHt: 29.9 }, { designation: 'Assistance à distance', quantite: 1, prixHt: 15.0 }]),
  piece('facture-energie-imaginaire.pdf', 'Énergie Imaginaire', '1 rue du Courant Fictif, 99500 Voltaville', '000 000 000 00059', 'EI-2026-12-0042', '2026-12-15', '2026-12-18',
    [{ designation: 'Électricité du cabinet, novembre 2026', quantite: 1, prixHt: 64.17 }]),
]

const eur = (n: number) => `${n.toFixed(2).replace('.', ',')} €`
const fr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

/** Le PDF d'une facture : un texte réel (Helvetica), que l'OCR lit et que le modèle cite. Daté et sans horodatage variable. */
export async function pdfDUneFacture(p: PieceDeDecembre): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const instant = new Date(`${p.date}T09:00:00Z`)
  doc.setTitle(`Facture ${p.numero}`); doc.setAuthor(p.fournisseur); doc.setCreator('jd-precompta, démonstration'); doc.setProducer('pdf-lib')
  doc.setCreationDate(instant); doc.setModificationDate(instant)
  const page = doc.addPage([595.28, 841.89])
  const normal = await doc.embedFont(StandardFonts.Helvetica)
  const gras = await doc.embedFont(StandardFonts.HelveticaBold)
  let y = 790
  const ecrire = (t: string, x: number, taille = 10, police = normal) => page.drawText(t, { x, y, size: taille, font: police, color: rgb(0.1, 0.1, 0.1) })
  ecrire('FACTURE', 50, 22, gras); y -= 34
  ecrire(p.fournisseur, 50, 13, gras); y -= 16
  ecrire(p.adresse, 50); y -= 14
  ecrire(`SIRET ${p.siret} (fictif)`, 50); y -= 30
  ecrire(`Facture n° ${p.numero}`, 50, 11, gras); y -= 15
  ecrire(`Date : ${fr(p.date)}`, 50); y -= 14
  ecrire('Client : Cabinet de démonstration (fictif)', 50); y -= 30
  ecrire('Désignation', 50, 10, gras); ecrire('Qté', 340, 10, gras); ecrire('Prix HT', 390, 10, gras); ecrire('Total HT', 480, 10, gras); y -= 16
  for (const l of p.lignes) {
    ecrire(l.designation, 50); ecrire(String(l.quantite), 345); ecrire(eur(l.prixHt), 390); ecrire(eur(Math.round(l.quantite * l.prixHt * 100) / 100), 480); y -= 15
  }
  y -= 20
  ecrire('Total HT', 390); ecrire(eur(p.ht), 480); y -= 15
  ecrire('TVA 20 %', 390); ecrire(eur(p.tva), 480); y -= 15
  ecrire('Total TTC', 390, 11, gras); ecrire(eur(p.ttc), 480, 11, gras); y -= 40
  ecrire(`Payée par carte le ${fr(p.paiement)}.`, 50); y -= 14
  ecrire('Document fictif, établi pour une démonstration : il ne désigne aucune entreprise réelle.', 50, 8)
  return doc.save({ useObjectStreams: false })
}
