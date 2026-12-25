import { beforeAll, describe, expect, it } from 'vitest'
import { detectColumnMapping, lignesDeDonnees, parseCsv } from './csv'
import { AUCUNE_DECISION, interpreterReleve, refusDesTableauxSuivants, refusDuReglage, type ReglageDeLImport } from './importReleve'
import { entierTire, tirage } from '../test/encaissementsBatterie'

// L'IMPORT D'UN RELEVÉ, TIRÉ (relecture adverse de l'entrée des données, 02/12/2026). Trois mille relevés tirés d'une graine
// fixe, sous neuf formes d'export — montant signé à la française ou à l'américaine, Débit / Crédit (débits positifs ou
// négatifs, avec ou sans solde courant), signe en fin, parenthèses, sans en-tête, année sur deux chiffres —, des séparateurs
// de milliers (point, espace, insécable, fine insécable), des libellés qui portent un séparateur, un guillemet, un retour à
// la ligne, une date ou un nombre, des lignes de total, un ordre inversé, une ligne vide, la tabulation : passés par le
// chemin de l'écran (`parseCsv`, `detectColumnMapping`, `lignesDeDonnees`, `interpreterReleve`, les refus). L'invariant : les
// opérations lues SONT celles du fichier (date, montant au centime, libellé), ou l'aperçu dit un écart, une ligne à trancher,
// un doute ou un refus — et alors ce qui s'importerait reste une partie du fichier, jamais un mouvement faux.

interface Op { date: string; libelle: string; cents: number }

const MOTS = ['CB', 'PHARMACIE', 'VIR', 'SEPA', 'PRLV', 'URSSAF', 'CARPIMKO', 'LOYER', 'Café', 'Hôpital', 'É.D.F', 'O\'NEIL',
  'REF', 'FACT', 'N°', 'TPE', 'DAB', 'RETRAIT', 'CHQ', 'Mme', 'DUPONT', 'M.', 'X4974', 'ABONNEMENT']

function libelleTire(t: () => number, special: boolean): string {
  const n = 1 + entierTire(t, 5)
  const mots = Array.from({ length: n }, () => MOTS[entierTire(t, MOTS.length)])
  if (special) {
    const k = entierTire(t, 8)
    if (k === 0) mots.push('A;B')
    if (k === 1) mots.push('"guillemet"')
    if (k === 2) mots.push('ligne\nsuite')
    if (k === 3) mots.push('12/03')
    if (k === 4) mots.push('1,234')
    if (k === 5) mots.push(String(entierTire(t, 99999)))
    if (k === 6) mots.push('a,b')
    if (k === 7) mots.push('15/01/2025')
  }
  return mots.join(' ')
}

function dateTiree(t: () => number): string {
  const d = new Date(Date.UTC(2024, 0, 1) + entierTire(t, 731) * 86400000)
  return d.toISOString().slice(0, 10)
}

type Forme = 'fr-signe' | 'us-signe' | 'fr-dc' | 'fr-dc-solde' | 'fr-fin' | 'fr-paren' | 'fr-sans-entete' | 'fr-dc-neg' | 'fr-annee2'

function fr(cents: number, milliers: string): string {
  const a = Math.abs(cents)
  const e = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, milliers)
  return `${e},${String(a % 100).padStart(2, '0')}`
}
function us(cents: number): string {
  const a = Math.abs(cents)
  const e = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${cents < 0 ? '-' : ''}${e}.${String(a % 100).padStart(2, '0')}`
}
function q(v: string, sep: string): string {
  return /["\n\r]/.test(v) || v.includes(sep) ? `"${v.replace(/"/g, '""')}"` : v
}
function dfr(iso: string, deux = false): string {
  const [a, m, j] = iso.split('-')
  return `${j}/${m}/${deux ? a.slice(2) : a}`
}

function ecrire(ops: Op[], forme: Forme, t: () => number): string {
  const sep = forme === 'us-signe' ? ',' : ';'
  const milliers = ['', ' ', ' ', ' ', '.'][entierTire(t, 5)]
  const lignes: string[] = []
  let solde = 100000
  if (forme === 'fr-dc-solde') lignes.push('Date;Libellé;Débit;Crédit;Solde')
  else if (forme.startsWith('fr-dc')) lignes.push('Date;Libellé;Débit;Crédit')
  else if (forme === 'us-signe') lignes.push('Date,Description,Amount')
  else if (forme !== 'fr-sans-entete') lignes.push('Date;Libellé;Montant')
  for (const o of ops) {
    const d = forme === 'us-signe' ? o.date : dfr(o.date, forme === 'fr-annee2')
    const l = q(o.libelle, sep)
    if (forme === 'us-signe') lignes.push([d, l, q(us(o.cents), sep)].join(sep))
    else if (forme.startsWith('fr-dc')) {
      solde += o.cents
      const debit = o.cents < 0 ? (forme === 'fr-dc-neg' ? '-' : '') + fr(o.cents, milliers) : ''
      const credit = o.cents > 0 ? fr(o.cents, milliers) : ''
      const cols = [d, l, debit, credit]
      if (forme === 'fr-dc-solde') cols.push((solde < 0 ? '-' : '') + fr(solde, milliers))
      lignes.push(cols.join(sep))
    } else if (forme === 'fr-fin') lignes.push([d, l, fr(o.cents, milliers) + (o.cents < 0 ? '-' : '')].join(sep))
    else if (forme === 'fr-paren') lignes.push([d, l, o.cents < 0 ? `(${fr(o.cents, milliers)})` : fr(o.cents, milliers)].join(sep))
    else lignes.push([d, l, (o.cents < 0 ? '-' : '') + fr(o.cents, milliers)].join(sep))
  }
  const extra = entierTire(t, 6)
  if (extra === 1 && lignes.length > 3) lignes.splice(2, 0, sep === ';' ? 'Total des opérations;;' + fr(12345, '') : 'Total,,123.45')
  if (extra === 2) { const tete = forme === 'fr-sans-entete' ? [] : lignes.splice(0, 1); lignes.reverse(); lignes.unshift(...tete) }
  if (extra === 3 && sep === ';' && !lignes.some((l) => l.includes('"'))) for (let i = 0; i < lignes.length; i++) lignes[i] = lignes[i].replace(/;/g, '\t')
  if (extra === 4 && lignes.length > 3) lignes.splice(3, 0, '')
  const fin = ['\n', '\r\n'][entierTire(t, 2)]
  return lignes.join(fin) + (entierTire(t, 2) ? fin : '')
}

function importer(texte: string) {
  const rows = parseCsv(texte)
  const d = detectColumnMapping(rows)
  const reglage: ReglageDeLImport = {
    colDate: d.colDate, colLibelle: d.colLibelle, hasHeader: d.hasHeader, format: d.format, colMontant: d.colMontant,
    colDebit: d.colDebit, colCredit: d.colCredit, colSolde: d.colSolde,
  }
  const { donnees, retirees } = lignesDeDonnees(rows, d.hasHeader, d.ligneEnTete)
  return { r: interpreterReleve(donnees, reglage, AUCUNE_DECISION, retirees, '2099-12-31'), d, reglage, donnees }
}

const FORMES: Forme[] = ['fr-signe', 'us-signe', 'fr-dc', 'fr-dc-solde', 'fr-fin', 'fr-paren', 'fr-sans-entete', 'fr-dc-neg', 'fr-annee2']

describe('fuzz', () => {
  // Les trois mille relevés se tirent, s'écrivent et se lisent une fois, dans un `beforeAll` au délai large : dans le test, ce
  // calcul passait 2 s sur une machine calme, près du délai d'un test sous la charge de la mise en ligne (25/12/2026). Les
  // attentes restent dans le test.
  const fautes: string[] = []
  let justes = 0
  beforeAll(() => {
    for (let graine = 1; graine <= 3000; graine++) {
      const t = tirage(graine)
      const forme = FORMES[entierTire(t, FORMES.length)]
      const n = 1 + entierTire(t, 40)
      const special = entierTire(t, 2) === 1
      const grand = entierTire(t, 3)
      const ops: Op[] = Array.from({ length: n }, () => {
        const signe = entierTire(t, 3) === 0 ? 1 : -1
        const cents = (1 + entierTire(t, grand === 0 ? 999 : grand === 1 ? 99999 : 99999999)) * signe
        return { date: dateTiree(t), libelle: libelleTire(t, special), cents }
      })
      const texte = ecrire(ops, forme, t)
      const { r, d, reglage, donnees } = importer(texte)
      const refus = refusDesTableauxSuivants(donnees) ?? refusDuReglage(reglage)
      const lus = r.operations.map((o) => `${o.date}|${Math.round(o.montant * 100)}|${o.libelle}`)
      const attendus = ops.map((o) => `${o.date}|${o.cents}|${o.libelle.trim()}`)
      const ok = !refus && JSON.stringify([...lus].sort()) === JSON.stringify([...attendus].sort())
      if (ok) justes++
      const signale = refus || r.ecartees.length > 0 || r.aTrancher.length > 0 || d.doute
      if (!ok && !signale) {
        fautes.push(`${graine} ${forme} silencieux\n${JSON.stringify(texte.slice(0, 500))}\nDIFF ${JSON.stringify(lus.filter((l) => !attendus.includes(l)))} VS ${JSON.stringify(attendus.filter((l) => !lus.includes(l)))}`)
      } else if (!ok) {
        // Dit, mais ce qui s'importe doit rester une partie de ce que le fichier porte : jamais un mouvement faux.
        const reste = [...attendus]
        for (const l of lus) {
          const i = reste.indexOf(l)
          if (i === -1) { fautes.push(`${graine} ${forme} FAUX-DIT ${l}\n${texte.slice(0, 400)}`); break }
          reste.splice(i, 1)
        }
      }
    }
  }, 120_000)

  it('rend ce que le fichier porte, ou le dit — jamais un mouvement faux', () => {
    expect(fautes.slice(0, 6)).toEqual([])
    // Le plancher : un tirage qui ne rendrait plus rien de juste ne prouverait rien (sur 3 000, 2 400 environ le sont ; le
    // reste porte une ligne de total, un réordonnancement ou une ligne vide que l'aperçu dit).
    expect(justes).toBeGreaterThan(2000)
  })
})
