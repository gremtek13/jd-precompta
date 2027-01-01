import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LigneFec, NumerotationFec } from '../../lib/fec'
import type { ReglagesDExport } from '../../lib/types'
import { ecriture } from '../../test/revision'

// LE PROFIL « TEXTE DÉLIMITÉ PARAMÉTRABLE » À L'ÉCRAN (EXP5), le drapeau `PROFIL_DELIMITE_OFFERT` joué par un accesseur :
// baissé, le choix du logiciel ne l'offre pas ; levé (le vrai), sa section prend la place de celle d'ACD — tout « à choisir »,
// la phrase qui dit que rien n'est mémorisé, les codes des journaux lus des réglages gardés pour ACD (jamais un enregistrement),
// un préréglage qui remplit sans tout remplir et dit « à éprouver », l'aperçu des premières lignes avant le clic, le verrou
// (deux clics, un fichier), le fichier tel qu'il part, l'archive dont la colonne « Justificatif » nomme le fichier joint, une
// colonne retirée refusée avant le clic, la période. La mise en forme est gardée par lib/profilDelimite.test.ts.

const faux = vi.hoisted(() => ({
  fichiers: [] as { nom: string; blob: Blob }[],
  telechargements: 0,
  stockage: new Map<string, Uint8Array | null>(),
  // Une porte par appel à `list` (la mesure du poids) : un appel qui en trouve une l'attend ; sans porte, il répond aussitôt.
  portesDeLaListe: [] as Promise<void>[],
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    storage: {
      from: () => ({
        download: async (chemin: string) => {
          const o = faux.stockage.get(chemin)
          return o ? { data: new Blob([o as Uint8Array<ArrayBuffer>]), error: null } : { data: null, error: { status: 404 } }
        },
        list: async (repertoire: string) => {
          const porte = faux.portesDeLaListe.shift()
          if (porte !== undefined) await porte
          return {
            data: [...faux.stockage].filter(([c, o]) => o !== null && c.startsWith(`${repertoire}/`))
              .map(([c, o]) => ({ name: c.slice(repertoire.length + 1), metadata: { size: o!.length } })),
            error: null,
          }
        },
      }),
    },
  },
}))

const drapeau = vi.hoisted(() => ({ leve: undefined as undefined | boolean }))
vi.mock('../../lib/profilDelimite', async (original) => {
  const vrai = await original<typeof import('../../lib/profilDelimite')>()
  return { ...vrai, get PROFIL_DELIMITE_OFFERT() { return drapeau.leve ?? vrai.PROFIL_DELIMITE_OFFERT } }
})
const reglagesDuDossier = vi.hoisted(() => ({ lus: [] as string[], enregistres: 0, gardes: null as unknown }))
vi.mock('../../lib/reglagesDExportLecture', () => ({
  lireLesReglagesDExport: async (dossierId: string, logiciel: string) => {
    reglagesDuDossier.lus.push(logiciel)
    return { dossierId, logiciel, etat: 'lus', gardes: reglagesDuDossier.gardes }
  },
  enregistrerLesReglagesDExport: async () => { reglagesDuDossier.enregistres++; return { ok: true, version: 1 } },
}))
vi.mock('../../lib/exportParPeriodeLecture', () => ({
  lireLesMoisRecusDuReleve: async () => ({ ok: true, recu: () => true }),
}))

import ExportVersUnLogiciel from './ExportVersUnLogiciel'

const ENTETE = 'JournalCode\tJournalLib\tEcritureNum\tEcritureDate\tCompteNum\tCompteLib\tCompAuxNum\tCompAuxLib\tPieceRef\tPieceDate\t'
  + 'EcritureLib\tDebit\tCredit\tEcritureLet\tDateLet\tValidDate\tMontantdevise\tIdevise'
const ligne = (num: string, date: string, compte: string, ref: string, libelle: string, debit: string, credit: string) =>
  ['AC', 'Achats', num, date, compte, 'Compte', '', '', ref, date, libelle, debit, credit, '', '', date, '', ''].join('\t')
const REF = '20260105-0a1b2c3d'
const FEC = [ENTETE,
  ligne('AC00001', '20260105', '606100', REF, 'Fournitures ; été', '100,00', '0,00'),
  ligne('AC00001', '20260105', '512000', REF, 'Fournitures ; été', '0,00', '100,00'),
  ligne('AC00002', '20260306', '626000', '20260306-eeeeeeee', 'Téléphone', '20,00', '0,00'),
  ligne('AC00002', '20260306', '512000', '20260306-eeeeeeee', 'Téléphone', '0,00', '20,00'),
].join('\r\n')
const ligneFec = (numero: number, pieceId: string, pieceRef: string): LigneFec => ({
  ecriture: ecriture({ id: `e${numero}-${pieceId}`, piece_id: pieceId }), journal: 'AC', numero, pieceRef, pieceDate: '2026-01-05',
  compteLib: 'Compte', compAuxNum: null, compAuxLib: null, validDate: '2026-01-05', champsBnc: null,
})
const NUMEROTATION: NumerotationFec = {
  aNouveaux: [], champsBnc: 'non_calcules', horsFec: [],
  lignes: [ligneFec(1, 'p1', REF), ligneFec(2, 'p2', '20260306-eeeeeeee')],
}
const PIECES = [{ id: 'p1', storage_path: 'd1/1787-Facture Mme Dupont.pdf', lisible_path: null }, { id: 'p2', storage_path: 'd1/1788-Telephone.pdf', lisible_path: null }]
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
const garde = (o: Partial<ReglagesDExport> = {}): ReglagesDExport => ({
  id: 'r1', dossier_id: 'd1', logiciel: 'acd', longueur_des_comptes: 10, forme_des_tiers: 'sans_auxiliaires',
  journal_ac: 'HA', journal_ve: null, journal_bq: null, journal_od: null, journal_an: null, version: 2, regle_par: 'u1',
  regle_le: '2026-11-24T10:00:00Z', ...o,
})

beforeEach(() => {
  drapeau.leve = undefined
  reglagesDuDossier.lus = []
  reglagesDuDossier.enregistres = 0
  reglagesDuDossier.gardes = null
  faux.fichiers = []
  faux.telechargements = 0
  faux.portesDeLaListe = []
  faux.stockage = new Map([['d1/1787-Facture Mme Dupont.pdf', PDF], ['d1/1788-Telephone.pdf', null]])
  URL.createObjectURL = (b: Blob | MediaSource) => { faux.fichiers.push({ nom: '', blob: b as Blob }); return 'blob:export' }
  URL.revokeObjectURL = () => {}
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    faux.telechargements++
    faux.fichiers[faux.fichiers.length - 1].nom = this.download
  }
  if (typeof Blob.prototype.arrayBuffer !== 'function') {
    Blob.prototype.arrayBuffer = function (this: Blob) {
      return new Promise<ArrayBuffer>((resoudre) => {
        const lecteur = new FileReader()
        lecteur.onload = () => resoudre(lecteur.result as ArrayBuffer)
        lecteur.readAsArrayBuffer(this)
      })
    }
  }
})

function monter(contenu = FEC) {
  render(
    <ExportVersUnLogiciel utilisateur={null} exercice={{ debut: '2026-01-01', fin: '2026-12-31' }} exerciceValide={false} dossierId="d1" nomDuFec="123456789FEC20261231.txt"
      pieces={PIECES} indisponible={null} fec={() => ({ contenu, numerotation: NUMEROTATION })} />,
  )
  fireEvent.click(screen.getByRole('button', { name: /Exporter vers un logiciel comptable/ }))
}
async function monterSurLeTexteDelimite(contenu = FEC) {
  monter(contenu)
  const logiciel = await screen.findByRole('combobox', { name: 'Logiciel' })
  await act(async () => { fireEvent.change(logiciel, { target: { value: 'delimite' } }) })
  await waitFor(() => expect(screen.queryByText(/Lecture des codes que le dossier garde/)).toBeNull())
}
const radio = (nom: RegExp) => screen.getByRole('radio', { name: nom }) as HTMLInputElement
function choisirLePrereglage(id: string) {
  fireEvent.change(screen.getByRole('combobox', { name: 'Préréglage' }), { target: { value: id } })
}
function completer() {
  fireEvent.click(radio(/^Virgule \(1234,56\)/))
  fireEvent.click(radio(/^Si nécessaire/))
  fireEvent.change(screen.getByRole('spinbutton', { name: /Longueur des comptes/ }), { target: { value: '8' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Code du journal AC dans le logiciel' }), { target: { value: 'HA' } })
}
const octetsDe = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())

describe('le texte délimité, à l’écran', () => {
  it('le drapeau baissé : le choix du logiciel ne l’offre pas', async () => {
    drapeau.leve = false
    monter()
    const logiciel = await screen.findByRole('combobox', { name: 'Logiciel' })
    expect([...(logiciel as HTMLSelectElement).options].map((o) => o.value)).not.toContain('delimite')
  })

  it('levé : tout est à choisir, rien n’est préchoisi ni mémorisé, rien ne part ; les réglages d’ACD se lisent, rien ne s’enregistre', async () => {
    await monterSurLeTexteDelimite()
    const refus = screen.getByRole('alert').textContent ?? ''
    for (const m of ['Le séparateur des colonnes : à choisir.', 'L’encodage : à choisir.', 'La longueur des comptes dans le logiciel : à saisir.',
      'Aucune colonne n’est choisie']) expect(refus).toContain(m)
    expect(screen.getAllByRole('radio').some((r) => (r as HTMLInputElement).checked)).toBe(false)
    expect(screen.getByText(/Ces réglages ne sont pas mémorisés/)).toBeDefined()
    expect((screen.getByRole('textbox', { name: 'Code du journal AC dans le logiciel' }) as HTMLInputElement).value).toBe('')
    expect((screen.getByRole('button', { name: 'Télécharger le fichier' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Enregistrer ces réglages' })).toBeNull()
    expect(reglagesDuDossier.lus.at(-1)).toBe('acd')
    expect(reglagesDuDossier.enregistres).toBe(0)
  })

  it('les codes des journaux viennent des réglages gardés pour ACD, la longueur reste à saisir', async () => {
    reglagesDuDossier.gardes = garde()
    await monterSurLeTexteDelimite()
    expect((screen.getByRole('textbox', { name: 'Code du journal AC dans le logiciel' }) as HTMLInputElement).value).toBe('HA')
    expect((screen.getByRole('spinbutton', { name: /Longueur des comptes/ }) as HTMLInputElement).value).toBe('')
  })

  it('un préréglage remplit ce que sa source dit, le reste à choisir, et dit « à éprouver » ; complété, l’aperçu ; deux clics, un fichier', async () => {
    await monterSurLeTexteDelimite()
    choisirLePrereglage('myunisoft')
    const note = screen.getByRole('note', { name: 'Le préréglage' })
    expect(note.textContent).toContain('À éprouver sur un import réel')
    expect(note.textContent).toContain('github.com/MyUnisoft/api-partenaires')
    expect(radio(/^Point-virgule/).checked).toBe(true)
    expect(radio(/^UTF-8, avec BOM/).checked).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('Le séparateur décimal : à choisir.')
    expect(screen.getByRole('alert').textContent).toContain('Les guillemets : à choisir.')
    completer()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText(/2 écritures, 4 lignes, 12 colonnes ; 120,00/)).toBeDefined()
    expect(screen.getByText('123456789ECRITURES20261231.csv')).toBeDefined()
    const apercu = screen.getByRole('table', { name: 'L’aperçu du fichier' })
    expect(within(apercu).getAllByRole('columnheader').map((c) => c.textContent).slice(0, 4)).toEqual(['JournalCode', 'EcritureDate', 'CompteNum', 'EcritureLib'])
    expect(within(apercu).getAllByRole('row')).toHaveLength(5)
    expect(within(apercu).getByText('60610000')).toBeDefined()
    const bouton = screen.getByRole('button', { name: 'Télécharger le fichier' })
    await act(async () => {
      fireEvent.click(bouton)
      fireEvent.click(bouton)
    })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    expect(faux.fichiers[0].nom).toBe('123456789ECRITURES20261231.csv')
    const octets = await octetsDe(faux.fichiers[0].blob)
    expect([...octets.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    const lignes = new TextDecoder('utf-8').decode(octets).replace(/\n$/, '').split('\n')
    expect(lignes).toHaveLength(5)
    expect(lignes[0]).toBe('JournalCode;EcritureDate;CompteNum;EcritureLib;Piece 1;Piece 2;Debit;Credit;Auxiliaire;DateEcheance;LibelleCompte;CodeLettrage')
    expect(lignes[1]).toBe(`HA;20260105;60610000;"Fournitures ; été";${REF};;100,00;0,00;;;Compte;`)
    expect(screen.getByRole('status').textContent).toMatch(/Fichier téléchargé : 2 écritures, 4 lignes\./)
  })

  it('une colonne retirée se refuse avant le clic ; montée, elle change de rang', async () => {
    await monterSurLeTexteDelimite()
    choisirLePrereglage('myunisoft')
    completer()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la colonne 2' }))
    expect(screen.getByRole('alert').textContent).toMatch(/« Date de l’écriture » manque/)
    expect((screen.getByRole('button', { name: 'Télécharger le fichier' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByRole('combobox', { name: 'Ajouter une colonne' }), { target: { value: 'date' } })
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Monter la colonne 12' }))
    expect((screen.getByRole('combobox', { name: 'Colonne 11' }) as HTMLSelectElement).value).toBe('date')
  })

  // export-logiciel#1 : la case cochée avant que l'export soit possible laissait « poids en cours de mesure » pour toujours.
  it('la case des justificatifs ne se coche pas tant que rien ne peut partir, et se décoche quand ce qui part change', async () => {
    await monterSurLeTexteDelimite()
    choisirLePrereglage('tiime')
    const caseJ = () => screen.getByRole('checkbox', { name: /Avec les justificatifs/ }) as HTMLInputElement
    expect(caseJ().disabled).toBe(true)
    await act(async () => { fireEvent.click(caseJ()) })
    fireEvent.click(radio(/^CRLF/))
    fireEvent.click(radio(/^Non$/))
    fireEvent.click(radio(/^Si nécessaire/))
    fireEvent.change(screen.getByRole('spinbutton', { name: /Longueur des comptes/ }), { target: { value: '8' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Code du journal AC dans le logiciel' }), { target: { value: 'HA' } })
    expect(caseJ().disabled).toBe(false)
    expect(caseJ().checked).toBe(false)
    expect(document.body.textContent).not.toContain('en cours de mesure')
    await act(async () => { fireEvent.click(caseJ()) })
    await screen.findByText(/2 justificatifs partent/)
    fireEvent.change(screen.getByRole('spinbutton', { name: /Longueur des comptes/ }), { target: { value: '' } })
    fireEvent.change(screen.getByRole('spinbutton', { name: /Longueur des comptes/ }), { target: { value: '8' } })
    expect(caseJ().checked).toBe(false)
    expect(screen.queryByText(/2 justificatifs partent/)).toBeNull()
  })

  it('le poids mesuré pour une période quittée ne remplace pas celui de la période choisie', async () => {
    // Relecture adverse du 12/12/2026 : la mesure de l'exercice entier, revenue après celle du mois choisi depuis, l'écrasait.
    await monterSurLeTexteDelimite()
    choisirLePrereglage('tiime')
    fireEvent.click(radio(/^CRLF/))
    fireEvent.click(radio(/^Non$/))
    fireEvent.click(radio(/^Si nécessaire/))
    fireEvent.change(screen.getByRole('spinbutton', { name: /Longueur des comptes/ }), { target: { value: '8' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Code du journal AC dans le logiciel' }), { target: { value: 'HA' } })
    let ouvrir: () => void = () => {}
    faux.portesDeLaListe = [new Promise<void>((r) => { ouvrir = r })]
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /Avec les justificatifs/ })) })
    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Écritures exportées' }), { target: { value: 'mois:2026-01' } })
    })
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /Avec les justificatifs/ })) })
    await screen.findByText(/1 justificatif part,.*0 Mio\./)
    await act(async () => { ouvrir() })
    expect(screen.getByText(/1 justificatif part,/).textContent).not.toMatch(/taille inconnue/)
  })

  it('Tiime et ses justificatifs : l’archive porte le fichier, NumDoc nomme le justificatif joint, celui qui manque ne l’est pas', async () => {
    await monterSurLeTexteDelimite()
    choisirLePrereglage('tiime')
    fireEvent.click(radio(/^CRLF/))
    fireEvent.click(radio(/^Non$/))
    fireEvent.click(radio(/^Si nécessaire/))
    fireEvent.change(screen.getByRole('spinbutton', { name: /Longueur des comptes/ }), { target: { value: '8' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Code du journal AC dans le logiciel' }), { target: { value: 'HA' } })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText(/La colonne « Justificatif » ne se remplit que dans l’archive/)).toBeDefined()
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /Avec les justificatifs/ })) })
    await screen.findByText(/2 justificatifs partent/)
    const bouton = screen.getByRole('button', { name: 'Télécharger l’archive' })
    await act(async () => {
      fireEvent.click(bouton)
      fireEvent.click(bouton)
    })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    expect(faux.fichiers[0].nom).toBe('123456789ECRITURES20261231.zip')
    const zip = new TextDecoder('utf-8').decode(await octetsDe(faux.fichiers[0].blob))
    expect(zip).toContain('123456789ECRITURES20261231.txt')
    expect(zip).toContain(`HA\tAchats\t05/01/2026\t60610000\tCompte\t${REF}\tFournitures ; été\t100,00\t0,00\t\t${REF}.pdf\r\n`)
    expect(zip).toContain('HA\tAchats\t06/03/2026\t62600000\tCompte\t20260306-eeeeeeee\tTéléphone\t20,00\t0,00\t\t\r\n')
    expect(zip).not.toContain('Dupont')
    expect(screen.getByRole('status').textContent).toMatch(/le fichier d’écritures et 1 justificatif — 1 justificatif n’y est PAS/)
  })

  it('une période : les écritures du mois, le nom qui la porte ; un mois sans écriture se refuse', async () => {
    await monterSurLeTexteDelimite()
    choisirLePrereglage('myunisoft')
    completer()
    fireEvent.change(screen.getByRole('combobox', { name: 'Écritures exportées' }), { target: { value: 'mois:2026-03' } })
    expect(await screen.findByText(/Pour .*mars 2026 : 1 écriture, 2 lignes, 12 colonnes ; 20,00/)).toBeDefined()
    expect(screen.getByText('123456789ECRITURES20261231_20260301-20260331.csv')).toBeDefined()
    expect(screen.getByText(/de 2 à 2/)).toBeDefined()
    fireEvent.change(screen.getByRole('combobox', { name: 'Écritures exportées' }), { target: { value: 'mois:2026-02' } })
    expect(screen.getByRole('alert').textContent).toMatch(/Rien ne peut partir/)
  })

  it('une période sans les à-nouveaux : la phrase dit le numéro que l’écriture a dans l’exercice, à-nouveaux compris (filet-exports-profils#1)', async () => {
    // Les à-nouveaux du 1er janvier sont l'écriture 1 de l'exercice ; AC00001 la 2, AC00002 (mars) la 3. Écartés, ils comptent
    // encore : avant la correction, mars sans eux portait 2, le numéro de janvier exporté avec eux.
    const an = (compte: string, debit: string, credit: string) =>
      ['AN', 'A nouveaux', 'AN00001', '20260101', compte, 'Compte', '', '', 'AN', '20260101', 'A nouveaux', debit, credit, '', '', '20260101', '', ''].join('\t')
    const [entete, ...corps] = FEC.split('\r\n')
    await monterSurLeTexteDelimite([entete, an('512000', '500,00', '0,00'), an('101000', '0,00', '500,00'), ...corps].join('\r\n'))
    choisirLePrereglage('myunisoft')
    completer()
    fireEvent.click(screen.getByRole('checkbox', { name: /Sans le journal des à-nouveaux/ }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Écritures exportées' }), { target: { value: 'mois:2026-03' } })
    expect(await screen.findByText(/Pour .*mars 2026 : 1 écriture, 2 lignes/)).toBeDefined()
    expect(screen.getByText(/à-nouveaux compris \(de 3 à 3\)/)).toBeDefined()
  })
})
