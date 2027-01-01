import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EtatDas2, MillesimeDas2, PieceDas2, SommeSansPieceDas2 } from '../../lib/etatDas2'

// L'ÉCRAN DE L'ÉTAT PRÉPARATOIRE DE LA DAS2 : la section ne lit rien, elle rend l'état que Clôture lui passe. Le drapeau
// `ETAT_DAS2_OFFERT` est joué par un accesseur, levé puis baissé ; l'export est intercepté pour juger qu'il porte l'état
// ENTIER, jamais l'ordre de l'affichage.
const drapeau = vi.hoisted(() => ({ offert: undefined as boolean | undefined }))
vi.mock('../../lib/etatDas2', async (original) => {
  const vrai = await original<typeof import('../../lib/etatDas2')>()
  return { ...vrai, get ETAT_DAS2_OFFERT() { return drapeau.offert ?? vrai.ETAT_DAS2_OFFERT } }
})
const telechargements = vi.hoisted(() => [] as { nom: string; contenu: string }[])
vi.mock('../../lib/fec', async (original) => {
  const vrai = await original<typeof import('../../lib/fec')>()
  return { ...vrai, telechargerTexte: (nom: string, contenu: string) => { telechargements.push({ nom, contenu }) } }
})

import { PHRASE_DE_LA_DAS2_DE_CESSATION } from '../../lib/das2DeCessation'
import EtatDas2Card from './EtatDas2Card'
import { etatDas2EnCsv } from '../../lib/etatDas2'

afterEach(() => { cleanup(); drapeau.offert = undefined; telechargements.length = 0 })

const MILLESIME: MillesimeDas2 = {
  annee: 2025, seuil: 2400, datePrincipe: '2026-01-31', dateLimite: '2026-05-05', source: 'BOI-BIC-DECLA-30-70-20',
}

const piece = (id: string, centimes: number): PieceDas2 => ({ id, tiers: 'Nom lu', date_piece: '2025-06-01', nature: 'honoraires', centimes })

const ETAT: Extract<EtatDas2, { etat: 'calcule' }> = {
  etat: 'calcule', annee: 2025, millesime: MILLESIME,
  aDeclarer: [{
    cle: 'claire', noms: ['Claire Martin'], plusieursNoms: false, retrocessionsCentimes: 270_000, honorairesCentimes: 0,
    totalCentimes: 270_000, sirenLu: null, aSaisir: ['profession', 'adresse', 'SIRET'], pieces: [piece('p1', 270_000)], peutEtreLeMeme: [],
  }],
  pourMemoire: [{
    cle: 'dupuis', noms: ['Cabinet Dupuis', 'Dupuis expertise'], plusieursNoms: true, retrocessionsCentimes: 0,
    honorairesCentimes: 180_000, totalCentimes: 180_000, sirenLu: '123456789', aSaisir: ['profession', 'adresse', 'SIRET'],
    pieces: [piece('p2', 90_000), piece('p3', 90_000)], peutEtreLeMeme: [],
  }],
  sansBeneficiaire: [{ id: 'p4', tiers: null, date_piece: '2025-03-04', nature: 'honoraires', centimes: 50_000 }],
  sansPaiementConnu: [], sansMontant: [], horsDesPieces: [],
  totalCentimes: 500_000,
}

describe('EtatDas2Card', () => {
  it('drapeau baissé : la section ne se montre pas', () => {
    drapeau.offert = false
    const { container } = render(<EtatDas2Card dossierId="d1" etat={ETAT} aValider={1} />)
    expect(container.textContent).toBe('')
  })

  it('avant la lecture : « Chargement… », aucun tableau ni export', () => {
    render(<EtatDas2Card dossierId="d1" etat={{ etat: 'en_cours' }} aValider={2} />)
    // DAS2-Q5 (B) : la ligne des pièces à valider ne se dit que sous un état calculé.
    expect(screen.queryByTestId('das2-a-valider')).toBeNull()
    expect(screen.getByText('Chargement…')).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByRole('button', { name: /Exporter/ })).toBeNull()
  })

  it('une lecture partielle : le bandeau, aucun état ni export', () => {
    render(<EtatDas2Card dossierId="d1" etat={{ etat: 'illisible', motif: 'paiements lus en partie' }} aValider={null} />)
    expect(document.body.textContent).toContain('aucun état de la DAS2 n’est rendu')
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByRole('button', { name: /Exporter/ })).toBeNull()
  })

  it('un millésime sans seuil connu le dit et ne classe rien', () => {
    render(<EtatDas2Card dossierId="d1" etat={{ etat: 'sans_seuil', annee: 2031 }} aValider={null} />)
    expect(document.body.textContent).toContain('2031')
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('l’état calculé : les deux statuts, les sommes, ce qui reste à saisir et les pièces à part', () => {
    render(<EtatDas2Card dossierId="d1" etat={ETAT} aValider={1} />)
    // DAS2-Q5 (B) : la pièce à valider dite à part, sans être comptée.
    expect(screen.getByTestId('das2-a-valider').textContent).toMatch(/^1 pièce à valider sous ces catégories/)
    const lignes = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(lignes).toHaveLength(2)
    expect(lignes[0].textContent).toContain('À déclarer')
    expect(lignes[0].textContent).toContain('Claire Martin')
    expect(lignes[0].textContent).toContain('2\u202f700,00\u00a0€')
    expect(lignes[1].textContent).toContain('Pour mémoire')
    expect(lignes[1].textContent).toContain('SIREN lu : 123456789')
    expect(lignes[1].textContent).toContain('vérifiez qu’il s’agit d’un seul bénéficiaire')
    expect(document.body.textContent).toContain('1 bénéficiaire à déclarer')
    // DEMO10 : la somme des bénéficiaires à déclarer suit leur nombre ; le total de l'année (pour mémoire et sans bénéficiaire lu
    // compris) se dit dans sa propre phrase, jamais collé au nombre.
    const entete = screen.getByText('1 bénéficiaire à déclarer').parentElement!.textContent
    expect(entete).toBe('1 bénéficiaire à déclarer, pour 2 700,00 €. Total versé en 2025 sous ces deux catégories, tous '
      + 'bénéficiaires confondus (pour mémoire et sans bénéficiaire lu compris) : 5 000,00 €.')
    expect(document.body.textContent).toContain('Payées sans bénéficiaire lu — à compléter, comptées à part (1)')
    // Aucune paire signalée : aucune attention.
    expect(document.body.textContent).not.toContain('peut-être d’un même bénéficiaire')
    // GRP-054 à GRP-056 (lib/sanctionsDeLaDas2.ts) : les deux amendes chiffrées sur le seul bénéficiaire à déclarer, 2 700 €.
    expect(document.body.textContent).toContain('l’amende est égale à 50 % des sommes non déclarées (CGI, art. 1736, I-1 ; '
      + 'BOI-BIC-DECLA-30-70-20, § 420) : 1\u202f350,00\u00a0€ sur les 2\u202f700,00\u00a0€ à déclarer ci-dessus')
    expect(document.body.textContent).toContain('première infraction')
    expect(document.body.textContent).toContain('(CGI, art. 1738, 2 ; même BOFiP, § 430) : 15,00\u00a0€ pour 1 bénéficiaire.')
    // GRP-053 (lib/das2DeCessation.ts) : le délai d'une cessation ou d'un décès, sous la phrase du seuil.
    const cessation = screen.getByText(PHRASE_DE_LA_DAS2_DE_CESSATION)
    expect(cessation.previousElementSibling!.textContent).toContain('Seuil :')
  })

  it('deux lignes peut-être d’un même bénéficiaire : l’attention, la somme réunie et le seuil, sur chacune ; l’export la porte', () => {
    const ligne = (cle: string, nom: string, autre: string, autreNom: string) => ({
      cle, noms: [nom], plusieursNoms: false, retrocessionsCentimes: 150_000, honorairesCentimes: 0, totalCentimes: 150_000,
      sirenLu: null, aSaisir: ['profession', 'adresse', 'SIRET'], pieces: [piece(`p-${cle}`, 150_000)],
      peutEtreLeMeme: [{ cle: autre, noms: [autreNom], motsCommuns: ['claire', 'martin'], reunisCentimes: 300_000, auDessusDuSeuil: true }],
    })
    const etat: Extract<EtatDas2, { etat: 'calcule' }> = {
      ...ETAT, aDeclarer: [], sansBeneficiaire: [], totalCentimes: 300_000,
      pourMemoire: [ligne('claire', 'Dr Claire Martin', 'martin', 'MARTIN Claire'), ligne('martin', 'MARTIN Claire', 'claire', 'Dr Claire Martin')],
    }
    render(<EtatDas2Card dossierId="d1" etat={etat} aValider={null} />)
    const note = screen.getByRole('note')
    expect(note.textContent).toContain('1 paire de lignes peut-être d’un même bénéficiaire — dont 1 qui, réunie, dépasserait le seuil.')
    expect(note.textContent).toContain('homonymes')
    const lignes = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(lignes[0].textContent).toContain('Peut-être le même bénéficiaire que « MARTIN Claire » (mot commun : claire, martin) — réunies : 3\u202f000,00\u00a0€, au-dessus du seuil.')
    expect(lignes[1].textContent).toContain('que « Dr Claire Martin »')
    fireEvent.click(screen.getByRole('button', { name: 'Exporter l’état (CSV)' }))
    expect(telechargements[0].contenu).toContain('réunies : 3000,00 €, au-dessus du seuil')
  })

  it('le tri ordonne l’affichage, jamais l’export, qui porte l’état entier', () => {
    render(<EtatDas2Card dossierId="d1" etat={ETAT} aValider={null} />)
    // Un clic sur « Total TTC versé » trie du plus petit au plus grand : l'ordre de l'écran (le plus grand d'abord) s'inverse.
    fireEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'Total TTC versé' }))
    const lignes = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(lignes[0].textContent).toContain('Cabinet Dupuis')
    fireEvent.click(screen.getByRole('button', { name: 'Exporter l’état (CSV)' }))
    expect(telechargements).toEqual([{ nom: 'etat-das2-2025.csv', contenu: etatDas2EnCsv(ETAT) }])
    expect(telechargements[0].contenu.startsWith('\uFEFF')).toBe(true)
    expect(telechargements[0].contenu).toContain('Sans bénéficiaire lu')
  })

  // das2#1 (relecture adverse du 01/01/2027) : douze virements au remplaçant classés sur le relevé, sans pièce. La 2035 les porte en
  // AC ; la carte disait « rien à déclarer d'après les pièces validées », sans export.
  it('des sommes classées sans pièce : jamais « rien à déclarer », dites à part, comptées au total, l’export offert', () => {
    const horsDesPieces = Array.from({ length: 12 }, (_, i) => ({
      origine: 'releve' as const, id: `l${i}`, date: `2026-${String(i + 1).padStart(2, '0')}-05`, nature: 'retrocessions' as const,
      centimes: 250_000,
    }))
    const etat: Extract<EtatDas2, { etat: 'calcule' }> = {
      ...ETAT, annee: 2026, aDeclarer: [], pourMemoire: [], sansBeneficiaire: [], horsDesPieces, totalCentimes: 3_000_000,
    }
    render(<EtatDas2Card dossierId="d1" etat={etat} aValider={null} />)
    expect(document.body.textContent).not.toContain('rien à déclarer')
    expect(screen.getByText('Aucun bénéficiaire à déclarer').parentElement!.textContent).toBe('Aucun bénéficiaire à déclarer. Total '
      + 'versé en 2026 sous ces deux catégories, tous bénéficiaires confondus (pour mémoire, sans bénéficiaire lu et sans pièce '
      + 'compris) : 30\u202f000,00\u00a0€.')
    const liste = screen.getByText(/^Classées sans pièce/).parentElement!
    expect(liste.querySelector('strong')!.textContent).toBe('Classées sans pièce, sur le relevé ou par une écriture libre — '
      + 'bénéficiaire à identifier, comptées à part (12)')
    expect(within(liste).getAllByRole('listitem')[0].textContent).toBe('Mouvement du relevé du 05/01/2026 — Rétrocessions — '
      + '2\u202f500,00\u00a0€')
    expect(liste.textContent).toContain('peut alors passer le seuil')
    fireEvent.click(screen.getByRole('button', { name: 'Exporter l’état (CSV)' }))
    expect(telechargements[0].contenu).toContain('Sans pièce — bénéficiaire à identifier')
  })

  it('rien de versé sous ces catégories : la phrase, aucun export', () => {
    const vide: Extract<EtatDas2, { etat: 'calcule' }> = { ...ETAT, aDeclarer: [], pourMemoire: [], sansBeneficiaire: [], totalCentimes: 0 }
    render(<EtatDas2Card dossierId="d1" etat={vide} aValider={null} />)
    expect(document.body.textContent).toContain('rien à déclarer d’après les pièces validées')
    expect(document.body.textContent).not.toContain('amende')
    expect(screen.queryByRole('button', { name: /Exporter/ })).toBeNull()
  })
})

// jourd-7#1 et jourd-8#3 : un débit du relevé ventilé en deux parts (ou une écriture libre à deux lignes sous ces postes) donne
// deux sommes sans pièce de même origine, même identifiant et même date ; chacune a sa ligne, sans clé en double.
describe('EtatDas2Card — deux sommes sans pièce d’un même mouvement ventilé', () => {
  it('deux lignes, aucun avertissement de clé en double, y compris après un nouveau rendu', () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const horsDesPieces: SommeSansPieceDas2[] = [
        { origine: 'releve', id: 'm1', date: '2025-03-10', nature: 'retrocessions', centimes: 150_000 },
        { origine: 'releve', id: 'm1', date: '2025-03-10', nature: 'honoraires', centimes: 50_000 },
        { origine: 'ecriture_libre', id: 'e1', reference: 'OD-1', extourne: false, date: '2025-04-01', nature: 'retrocessions', centimes: 100_000 },
        { origine: 'ecriture_libre', id: 'e1', reference: 'OD-1', extourne: false, date: '2025-04-01', nature: 'retrocessions', centimes: 100_000 },
      ]
      const etat = { ...ETAT, horsDesPieces }
      const { rerender } = render(<EtatDas2Card dossierId="d1" etat={etat} aValider={null} />)
      const liste = () => screen.getByText(/^Classées sans pièce/).parentElement!.querySelectorAll('li')
      expect(liste().length).toBe(4)
      rerender(<EtatDas2Card dossierId="d1" etat={{ ...etat, horsDesPieces: [...horsDesPieces] }} aValider={null} />)
      expect(liste().length).toBe(4)
      const enDouble = erreurs.mock.calls.filter((c) => c.some((a) => typeof a === 'string' && /same key/.test(a)))
      expect(enDouble).toEqual([])
    } finally {
      erreurs.mockRestore()
    }
  })
})
