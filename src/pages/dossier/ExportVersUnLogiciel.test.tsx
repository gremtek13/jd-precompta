import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LigneFec, NumerotationFec } from '../../lib/fec'
import { ecriture } from '../../test/revision'

// L'ÉCRAN DE L'EXPORT VERS UN LOGICIEL COMPTABLE (EXP1) : le refus d'un caractère hors de Windows-1252 dit avant le clic, le
// verrou (deux clics, un export), le fichier relu tel qu'il part — décodé en Windows-1252 —, la correspondance d'un journal,
// et l'archive avec ses justificatifs : chacun sous la référence de sa pièce, ce qui manque dit dans le bilan. La mise en
// forme est gardée par lib/profilsDExport.test.ts ; le drapeau, par EcrituresTab.test.tsx.

const faux = vi.hoisted(() => ({
  fichiers: [] as { nom: string; type: string; blob: Blob }[],
  telechargements: 0,
  stockage: new Map<string, Uint8Array | null>(),
  demandes: [] as string[],
  // Une porte par appel à `list` (la mesure du poids) : un appel qui en trouve une l'attend ; sans porte, il répond aussitôt.
  portesDeLaListe: [] as Promise<void>[],
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    storage: {
      from: () => ({
        download: async (chemin: string) => {
          faux.demandes.push(chemin)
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

// LES RÉGLAGES GARDÉS DU DOSSIER (EXP-Q4 (A)) : le drapeau `REGLAGES_D_EXPORT_PREVUS` joué par un accesseur — baissé par défaut,
// quel que soit le vrai, pour garder l'écran d'hier éprouvé tant que son code existe ; levé par le bloc qui joue les réglages
// gardés — et la lecture et l'écriture des réglages remplacées par des réponses que chaque cas prépare (une file : la lecture à
// l'ouverture, puis la relecture après l'enregistrement).
const drapeauReglages = vi.hoisted(() => ({ leve: undefined as undefined | boolean }))
vi.mock('../../lib/reglagesDExport', async (original) => {
  const vrai = await original<typeof import('../../lib/reglagesDExport')>()
  return { ...vrai, get REGLAGES_D_EXPORT_PREVUS() { return drapeauReglages.leve ?? vrai.REGLAGES_D_EXPORT_PREVUS } }
})
const reglagesDuDossier = vi.hoisted(() => ({
  lectures: [] as unknown[],
  lus: [] as { dossierId: string; logiciel: string }[],
  issue: null as unknown,
  enregistres: [] as unknown[][],
}))
vi.mock('../../lib/reglagesDExportLecture', () => ({
  lireLesReglagesDExport: async (dossierId: string, logiciel: string) => {
    reglagesDuDossier.lus.push({ dossierId, logiciel })
    const reponse = reglagesDuDossier.lectures.shift()
    return reponse === undefined ? { dossierId, logiciel, etat: 'illisibles', motif: 'aucune réponse prévue par le cas' } : await reponse
  },
  enregistrerLesReglagesDExport: async (...args: unknown[]) => {
    reglagesDuDossier.enregistres.push(args)
    return reglagesDuDossier.issue ?? { ok: true, version: 1 }
  },
}))

// L'EXPORT PAR PÉRIODE (EXP-Q3 (A)) : le drapeau `EXPORT_PAR_PERIODE_OFFERT` joué par un accesseur (levé ou baissé par le cas,
// le vrai sinon), et la lecture des mois couverts par un relevé contrôlé remplacée par une réponse que le cas prépare.
const periode = vi.hoisted(() => ({ offert: undefined as undefined | boolean, couvertures: [] as unknown[], lectures: 0 }))
vi.mock('../../lib/exportParPeriode', async (original) => {
  const vrai = await original<typeof import('../../lib/exportParPeriode')>()
  return { ...vrai, get EXPORT_PAR_PERIODE_OFFERT() { return periode.offert ?? vrai.EXPORT_PAR_PERIODE_OFFERT } }
})
vi.mock('../../lib/exportParPeriodeLecture', () => ({
  lireLesMoisRecusDuReleve: async () => {
    periode.lectures++
    return periode.couvertures.shift() ?? { ok: false, motif: 'aucune réponse prévue par le cas' }
  },
}))

// LE JOURNAL DES EXPORTS (EXP-Q3 (A)) : le drapeau `JOURNAL_DES_EXPORTS_PREVU` joué par un accesseur — baissé par défaut, quel
// que soit le vrai, pour garder l'écran d'hier éprouvé tant que son code existe ; levé par le bloc qui joue le journal —, la
// lecture remplacée par des réponses que chaque cas prépare (une file : la lecture à l'ouverture, puis la relecture après une
// note), et la note retenue avec ce qu'elle reçoit. L'empreinte des lignes que l'ÉCRAN calcule attend, quand le cas la pose, une
// porte qu'il ouvre (celle de la note, calculée dans le module, ne l'attend pas).
const journalDesExports = vi.hoisted(() => ({
  leve: undefined as undefined | boolean,
  lectures: [] as unknown[],
  lus: [] as { dossierId: string; logiciel: string; exercice: unknown }[],
  notes: [] as unknown[][],
  issue: null as unknown,
  porte: null as null | Promise<void>,
}))
vi.mock('../../lib/journalDesExports', async (original) => {
  const vrai = await original<typeof import('../../lib/journalDesExports')>()
  return {
    ...vrai,
    get JOURNAL_DES_EXPORTS_PREVU() { return journalDesExports.leve ?? vrai.JOURNAL_DES_EXPORTS_PREVU },
    empreinteDesLignes: async (...args: Parameters<typeof vrai.empreinteDesLignes>) => {
      if (journalDesExports.porte !== null) await journalDesExports.porte
      return vrai.empreinteDesLignes(...args)
    },
  }
})
vi.mock('../../lib/journalDesExportsLecture', () => ({
  lireLeJournalDesExports: async (dossierId: string, logiciel: string, exercice: unknown) => {
    journalDesExports.lus.push({ dossierId, logiciel, exercice })
    const reponse = journalDesExports.lectures.shift()
    return reponse === undefined ? { etat: 'illisible', dossierId, logiciel, motif: 'aucune réponse prévue par le cas' } : await reponse
  },
  noterLExport: async (...args: unknown[]) => {
    journalDesExports.notes.push(args)
    return journalDesExports.issue ?? { ok: true, id: 'n1', exporteLe: '2026-12-04T10:00:00Z' }
  },
}))

import ExportVersUnLogiciel from './ExportVersUnLogiciel'
import { REFUS_DE_LA_BASE, REGLAGES_PEUT_ETRE_ENREGISTRES } from '../../lib/reglagesDExport'
import { empreinteDesLignes, EXPORT_PEUT_ETRE_NOTE, REFUS_DE_LA_BASE as REFUS_DU_JOURNAL, sha256Hex } from '../../lib/journalDesExports'
import { COUPURE_AVANT_LA_REPONSE, COUPURE_D_UNE_LECTURE } from '../../lib/coupureDuReseau'
import type { ExportVersUnLogiciel as ExportNote, ReglagesDExport } from '../../lib/types'

const ENTETE = 'JournalCode\tJournalLib\tEcritureNum\tEcritureDate\tCompteNum\tCompteLib\tCompAuxNum\tCompAuxLib\tPieceRef\tPieceDate\t'
  + 'EcritureLib\tDebit\tCredit\tEcritureLet\tDateLet\tValidDate\tMontantdevise\tIdevise'
const ligne = (num: string, compte: string, ref: string, libelle: string, debit: string, credit: string) =>
  ['AC', 'Achats', num, '20260105', compte, 'Compte', '', '', ref, '20260105', libelle, debit, credit, '', '', '20260105', '', ''].join('\t')
const REF = '20260105-0a1b2c3d'
const FEC = [ENTETE,
  ligne('AC00001', '606100', REF, 'Fournitures — été', '100,00', '0,00'),
  ligne('AC00001', '512000', REF, 'Fournitures — été', '0,00', '100,00'),
  ligne('AC00002', '626000', '20260106-eeeeeeee', 'Téléphone', '20,00', '0,00'),
  ligne('AC00002', '512000', '20260106-eeeeeeee', 'Téléphone', '0,00', '20,00'),
].join('\r\n')

const ligneFec = (numero: number, pieceId: string, pieceRef: string): LigneFec => ({
  ecriture: ecriture({ id: `e${numero}-${pieceId}`, piece_id: pieceId }), journal: 'AC', numero, pieceRef, pieceDate: '2026-01-05',
  compteLib: 'Compte', compAuxNum: null, compAuxLib: null, validDate: '2026-01-05', champsBnc: null,
})
const NUMEROTATION: NumerotationFec = {
  aNouveaux: [], champsBnc: 'non_calcules', horsFec: [],
  lignes: [ligneFec(1, 'p1', REF), ligneFec(2, 'p2', '20260106-eeeeeeee')],
}
const PIECES = [{ id: 'p1', storage_path: 'd1/1787-Facture Mme Dupont.pdf', lisible_path: null }, { id: 'p2', storage_path: 'd1/1788-Telephone.pdf', lisible_path: null }]
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])

const decoder = new TextDecoder('windows-1252')

beforeEach(() => {
  periode.offert = undefined
  periode.couvertures = []
  periode.lectures = 0
  // L'écran d'hier se joue drapeau BAISSÉ, quel que soit le vrai (levé le jour de la migration) ; le bloc du drapeau levé le lève.
  drapeauReglages.leve = false
  journalDesExports.leve = false
  journalDesExports.lectures = []
  journalDesExports.lus = []
  journalDesExports.notes = []
  journalDesExports.issue = null
  journalDesExports.porte = null
  reglagesDuDossier.lectures = []
  reglagesDuDossier.lus = []
  reglagesDuDossier.issue = null
  reglagesDuDossier.enregistres = []
  faux.fichiers = []
  faux.telechargements = 0
  faux.demandes = []
  faux.portesDeLaListe = []
  faux.stockage = new Map([['d1/1787-Facture Mme Dupont.pdf', PDF], ['d1/1788-Telephone.pdf', null]])
  URL.createObjectURL = (b: Blob | MediaSource) => {
    const blob = b as Blob
    faux.fichiers.push({ nom: '', type: blob.type, blob })
    return 'blob:export'
  }
  URL.revokeObjectURL = () => {}
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    faux.telechargements++
    faux.fichiers[faux.fichiers.length - 1].nom = this.download
  }
  // jsdom ne fournit pas toujours `arrayBuffer()` sur un Blob : on le pose, en gardant les OCTETS (comme BalanceCard.test.tsx).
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

function monter(fec: string = FEC, exerciceValide = false, utilisateur: string | null = null) {
  render(
    <ExportVersUnLogiciel utilisateur={utilisateur} exercice={{ debut: '2026-01-01', fin: '2026-12-31' }} exerciceValide={exerciceValide} dossierId="d1" nomDuFec="123456789FEC20261231.txt" pieces={PIECES} indisponible={null}
      fec={() => ({ contenu: fec, numerotation: NUMEROTATION })} />,
  )
  fireEvent.click(screen.getByRole('button', { name: /Exporter vers un logiciel comptable/ }))
}

const octetsDe = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())

describe('l’export vers un logiciel comptable, à l’écran', () => {
  it('indisponible : le bouton le dit et ne s’ouvre pas', () => {
    render(<ExportVersUnLogiciel utilisateur={null} exercice={{ debut: '2026-01-01', fin: '2026-12-31' }} exerciceValide={false} dossierId="d1" nomDuFec="x.txt" pieces={[]} indisponible="brouillon lu en partie" fec={() => null} />)
    const bouton = screen.getByRole('button', { name: /Exporter vers un logiciel comptable/ }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    expect(bouton.title).toBe('brouillon lu en partie')
  })

  it('un caractère hors de Windows-1252 se refuse AVANT le clic, nommé par sa ligne ; rien ne part', () => {
    monter(FEC.replace('Téléphone', 'Téléphone ă'))
    expect(screen.getByRole('alert').textContent).toMatch(/Ligne 4 du fichier \(écriture AC00002, colonne EcritureLib\) : le caractère « ă » \(U\+0103\)/)
    expect((screen.getByRole('button', { name: 'Télécharger le fichier' }) as HTMLButtonElement).disabled).toBe(true)
    expect(faux.telechargements).toBe(0)
  })

  it('LPF-014 : un compte hors du plan général se nomme avant le clic, sans rien retenir ; un FEC au plan n’en dit rien', () => {
    monter(FEC.replace('\t626000\t', '\t659000\t'))
    expect(screen.getByText(/^Comptes hors du plan général : 659000\./)).toBeDefined()
    expect((screen.getByRole('button', { name: 'Télécharger le fichier' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('l’aperçu dit les comptes et les journaux tels qu’ils partiront, et les deux avertissements', () => {
    monter()
    expect(screen.queryByText(/Comptes hors du plan général/)).toBeNull()
    expect(screen.getByText('60610000')).toBeDefined()
    expect(screen.getByText(/2 écritures, 4 lignes, dix-huit colonnes, en Windows-1252/)).toBeDefined()
    expect(screen.getByText(/importé deux fois double les écritures/)).toBeDefined()
    expect(screen.getByText(/peuvent doubler ceux que le logiciel tient déjà/)).toBeDefined()
    fireEvent.change(screen.getByRole('textbox', { name: 'Code du journal AC dans le logiciel' }), { target: { value: 'HA' } })
    const journaux = screen.getByRole('table', { name: /Les journaux/ })
    expect(journaux.textContent).toContain('HA')
    fireEvent.change(screen.getByRole('spinbutton', { name: /Longueur des comptes/ }), { target: { value: '13' } })
    expect(screen.getByRole('alert').textContent).toMatch(/de 6 à 12/)
  })

  it('un exercice validé (EXPACD-Q2 (A)) : le caractère se remplace, nommé avant le clic ; non validé, le refus d’hier', async () => {
    const avecUnCaractere = FEC.replace(/Téléphone/g, 'Téléphone ă')
    monter(avecUnCaractere, true)
    const note = screen.getByRole('note', { name: 'Caractères remplacés' })
    expect(note.textContent).toContain('L’exercice est validé : ses libellés ne se corrigent plus.')
    expect(note.textContent).toContain('Le caractère « ă » (U+0103) devient « a », 2 fois, dans l’écriture AC00002.')
    expect(screen.queryByRole('alert')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    const lignes = decoder.decode(await octetsDe(faux.fichiers[0].blob)).replace(/\r\n$/, '').split('\r\n').slice(1).map((l) => l.split('\t'))
    expect(lignes.map((l) => l[10])).toEqual(['Fournitures — été', 'Fournitures — été', 'Téléphone a', 'Téléphone a'])
    cleanup()
    monter(avecUnCaractere, false)
    expect(screen.queryByRole('note', { name: 'Caractères remplacés' })).toBeNull()
    expect(screen.getByRole('alert').textContent).toMatch(/le caractère « ă » \(U\+0103\) n’existe pas en Windows-1252/)
  })

  it('sans les à-nouveaux (REVUE-Q2 (A)) : un caractère d’une ligne AN seulement ne s’annonce plus', () => {
    const an = ['AN', 'À-nouveaux', 'AN00001', '20260101', '512000', 'Banque', '', '', 'AN-1', '20260101', 'Reprise ă', '5,00', '0,00', '', '', '20260101', '', ''].join('\t')
    const an2 = ['AN', 'À-nouveaux', 'AN00001', '20260101', '101000', 'Capital', '', '', 'AN-1', '20260101', 'Reprise ă', '0,00', '5,00', '', '', '20260101', '', ''].join('\t')
    monter(`${FEC}\r\n${an}\r\n${an2}`, true)
    expect(screen.getByRole('note', { name: 'Caractères remplacés' }).textContent).toContain('« ă » (U+0103) devient « a », 2 fois, dans l’écriture AN00001.')
    const case_ = screen.getByRole('checkbox', { name: /Sans le journal des à-nouveaux/ }) as HTMLInputElement
    if (!case_.checked) fireEvent.click(case_)
    expect(screen.queryByRole('note', { name: 'Caractères remplacés' })).toBeNull()
    fireEvent.click(case_)
    expect(screen.getByRole('note', { name: 'Caractères remplacés' })).toBeDefined()
  })

  it('deux journaux sous un même code (EXPACD-Q1 (A)) : accepté, la réunion dite avant le clic, un seul libellé dans le fichier', async () => {
    monter(FEC.replace(/^AC\tAchats\t(AC00002.*)$/gm, 'BQ\tBanque\t$1'))
    fireEvent.change(screen.getByRole('textbox', { name: 'Code du journal AC dans le logiciel' }), { target: { value: 'HA' } })
    expect(screen.queryByText(/partent sous le même code/)).toBeNull()
    fireEvent.change(screen.getByRole('textbox', { name: 'Code du journal BQ dans le logiciel' }), { target: { value: 'HA' } })
    expect(screen.getByText('Les journaux AC (Achats) et BQ (Banque) partent sous le même code HA, sous un seul libellé de journal : '
      + '« Achats », celui du premier journal du fichier qui porte ce code.')).toBeDefined()
    expect(screen.queryByRole('alert')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    const lignes = decoder.decode(await octetsDe(faux.fichiers[0].blob)).replace(/\r\n$/, '').split('\r\n').slice(1).map((l) => l.split('\t'))
    expect(lignes.map((l) => [l[0], l[1]])).toEqual([['HA', 'Achats'], ['HA', 'Achats'], ['HA', 'Achats'], ['HA', 'Achats']])
  })

  it('deux clics dans le même act : un seul fichier, relu en Windows-1252 tel que l’aperçu l’a montré', async () => {
    monter()
    fireEvent.change(screen.getByRole('textbox', { name: 'Code du journal AC dans le logiciel' }), { target: { value: 'HA' } })
    const bouton = screen.getByRole('button', { name: 'Télécharger le fichier' })
    await act(async () => {
      fireEvent.click(bouton)
      fireEvent.click(bouton)
    })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    expect(faux.fichiers).toHaveLength(1)
    expect(faux.fichiers[0].nom).toBe('123456789FEC20261231.txt')
    const octets = await octetsDe(faux.fichiers[0].blob)
    // Le tiret cadratin et le « é » sont chacun UN octet : du Windows-1252, pas de l'UTF-8.
    expect([...octets]).toContain(0x97)
    expect([...octets]).toContain(0xe9)
    const texte = decoder.decode(octets)
    expect(texte.endsWith('\r\n')).toBe(true)
    const lignes = texte.replace(/\r\n$/, '').split('\r\n').map((l) => l.split('\t'))
    expect(lignes[0].join('\t')).toBe(ENTETE)
    expect(lignes.slice(1).map((l) => [l[0], l[2], l[4], l[8], l[11]])).toEqual([
      ['HA', '1', '60610000', REF, '100,00'],
      ['HA', '1', '51200000', REF, '0,00'],
      ['HA', '2', '62600000', '20260106-eeeeeeee', '20,00'],
      ['HA', '2', '51200000', '20260106-eeeeeeee', '0,00'],
    ])
    expect(lignes[1][10]).toBe('Fournitures — été')
    expect(screen.getByRole('status').textContent).toMatch(/Fichier téléchargé : 2 écritures, 4 lignes/)
  })

  it('une relecture de l’onglet revenue en partie, l’aperçu ouvert : rien ne part, même au second clic, et l’écran dit pourquoi', async () => {
    // Relecture adverse du 12/12/2026 : l'aperçu ouvert, une relecture de l'onglet revient en partie. Le premier clic disait
    // « les écritures ont changé » et ADOPTAIT le FEC amputé comme aperçu ; le second le téléchargeait.
    const FEC_AMPUTE = [ENTETE,
      ligne('AC00001', '606100', REF, 'Fournitures — été', '100,00', '0,00'),
      ligne('AC00001', '512000', REF, 'Fournitures — été', '0,00', '100,00'),
    ].join('\r\n')
    const proprietes = {
      utilisateur: null, exercice: { debut: '2026-01-01', fin: '2026-12-31' }, exerciceValide: false, dossierId: 'd1',
      nomDuFec: '123456789FEC20261231.txt', pieces: PIECES,
    }
    const { rerender } = render(
      <ExportVersUnLogiciel {...proprietes} indisponible={null} fec={() => ({ contenu: FEC, numerotation: NUMEROTATION })} />)
    fireEvent.click(screen.getByRole('button', { name: /Exporter vers un logiciel comptable/ }))
    rerender(<ExportVersUnLogiciel {...proprietes} indisponible="lecture incomplète"
      fec={() => ({ contenu: FEC_AMPUTE, numerotation: NUMEROTATION })} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    expect(faux.telechargements).toBe(0)
    expect(screen.getAllByRole('alert').map((a) => a.textContent).join(' ')).toMatch(/Rien ne peut partir : lecture incomplète/)
    expect(screen.queryByText(/Les écritures ont changé depuis l’aperçu/)).toBeNull()
  })

  it('avec les justificatifs : combien partent, pèsent combien ; l’archive les porte sous leur référence, ce qui manque se dit', async () => {
    monter()
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /Avec les justificatifs/ })) })
    await screen.findByText(/2 justificatifs partent/)
    expect(screen.getByText(/0 écriture n’en a pas/).textContent).toMatch(/0 Mio, plus 1 fichier de taille inconnue/)
    const bouton = screen.getByRole('button', { name: 'Télécharger l’archive' })
    await act(async () => {
      fireEvent.click(bouton)
      fireEvent.click(bouton)
    })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    expect(faux.fichiers[0].nom).toBe('123456789FEC20261231.zip')
    expect(faux.demandes).toEqual(['d1/1787-Facture Mme Dupont.pdf', 'd1/1788-Telephone.pdf'])
    const zip = decoder.decode(await octetsDe(faux.fichiers[0].blob))
    expect(zip).toContain('123456789FEC20261231.txt')
    expect(zip).toContain(`${REF}.pdf`)
    expect(zip).not.toContain('Dupont')
    expect(zip).not.toContain('20260106-eeeeeeee.pdf')
    expect(screen.getByRole('status').textContent)
      .toMatch(/le fichier d’écritures et 1 justificatif — 1 justificatif n’y est PAS : 20260106-eeeeeeee : le stockage ne l’a pas rendu\./)
  })

  // export-logiciel#1 : la case cochée pendant un refus ne mesurait jamais le poids, et l'écran disait « poids en cours de mesure »
  // pour toujours. Elle ne se coche plus sans justificatifs connus, et se décoche quand ceux qui partent changent.
  it('la case des justificatifs ne se coche pas sous un refus, et se décoche quand ce qui part change', async () => {
    monter()
    const longueur = () => screen.getByRole('spinbutton', { name: /Longueur des comptes/ })
    const caseJ = () => screen.getByRole('checkbox', { name: /Avec les justificatifs/ }) as HTMLInputElement
    fireEvent.change(longueur(), { target: { value: '13' } })
    expect(caseJ().disabled).toBe(true)
    await act(async () => { fireEvent.click(caseJ()) })
    fireEvent.change(longueur(), { target: { value: '8' } })
    expect(document.body.textContent).not.toContain('en cours de mesure')
    expect(caseJ().disabled).toBe(false)
    expect(caseJ().checked).toBe(false)
    // Cochée, puis un refus, puis le retour : décochée, rien d'un poids d'avant.
    await act(async () => { fireEvent.click(caseJ()) })
    await screen.findByText(/2 justificatifs partent/)
    fireEvent.change(longueur(), { target: { value: '13' } })
    fireEvent.change(longueur(), { target: { value: '8' } })
    expect(caseJ().checked).toBe(false)
    expect(screen.queryByText(/2 justificatifs partent/)).toBeNull()
  })

  it('le drapeau des réglages gardés baissé : aucune lecture, aucun enregistrement, huit chiffres proposés comme hier', () => {
    monter()
    expect(reglagesDuDossier.lus).toEqual([])
    expect(screen.queryByRole('button', { name: 'Enregistrer ces réglages' })).toBeNull()
    expect((screen.getByRole('spinbutton', { name: /Longueur des comptes/ }) as HTMLInputElement).value).toBe('8')
    expect((screen.getByRole('textbox', { name: 'Code du journal AC dans le logiciel' }) as HTMLInputElement).value).toBe('AC')
    expect(screen.queryByText(/Les comptes de tiers/)).toBeNull()
  })
})

// ── Les réglages gardés du dossier (EXP-Q4 (A)), le drapeau levé ──
const garde = (o: Partial<ReglagesDExport> = {}): ReglagesDExport => ({
  id: 'r1', dossier_id: 'd1', logiciel: 'acd', longueur_des_comptes: 8, forme_des_tiers: 'sans_auxiliaires',
  journal_ac: 'HA', journal_ve: null, journal_bq: null, journal_od: null, journal_an: null, version: 2, regle_par: 'u1',
  regle_le: '2026-11-24T10:00:00Z', ...o,
})
const lus = (gardes: ReglagesDExport | null) => ({ dossierId: 'd1', logiciel: 'acd', etat: 'lus', gardes })
const champ = (nom: string) => screen.getByRole('textbox', { name: nom }) as HTMLInputElement
const longueur = () => screen.getByRole('spinbutton', { name: /Longueur des comptes/ }) as HTMLInputElement
const boutonEnregistrer = () => screen.getByRole('button', { name: /Enregistrer ces réglages|Enregistrement…/ }) as HTMLButtonElement
const boutonFichier = () => screen.getByRole('button', { name: 'Télécharger le fichier' }) as HTMLButtonElement

async function monterAvecLesReglages() {
  monter()
  await screen.findByText(/Rien ne peut partir|écritures?, \d+ lignes?/)
}

describe('les réglages gardés du dossier, le drapeau levé (EXP-Q4 (A))', () => {
  beforeEach(() => { drapeauReglages.leve = true })

  it('« Lecture… » tant que les réglages ne sont pas revenus : ni formulaire ni téléchargement', async () => {
    let rendre: (v: unknown) => void = () => {}
    reglagesDuDossier.lectures = [new Promise((r) => { rendre = r })]
    monter()
    expect(screen.getByRole('status').textContent).toMatch(/Lecture des réglages que le dossier garde pour ce logiciel/)
    expect(screen.queryByRole('button', { name: 'Télécharger le fichier' })).toBeNull()
    expect(screen.queryByRole('spinbutton', { name: /Longueur des comptes/ })).toBeNull()
    expect(reglagesDuDossier.lus).toEqual([{ dossierId: 'd1', logiciel: 'acd' }])
    await act(async () => { rendre(lus(garde())) })
    expect(longueur().value).toBe('8')
  })

  it('gardés, ils préremplissent le formulaire, partent tels quels, et rien n’est à enregistrer', async () => {
    reglagesDuDossier.lectures = [lus(garde())]
    await monterAvecLesReglages()
    expect(longueur().value).toBe('8')
    expect(champ('Code du journal AC dans le logiciel').value).toBe('HA')
    expect((screen.getByRole('radio', { name: /Sans compte auxiliaire/ }) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByText(/version 2\) sont préremplis/)).toBeDefined()
    expect(boutonEnregistrer().disabled).toBe(true)
    expect(screen.getByText('Ces réglages sont ceux que le dossier garde : rien à enregistrer.')).toBeDefined()
    await act(async () => { fireEvent.click(boutonFichier()) })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    const lignes = decoder.decode(await octetsDe(faux.fichiers[0].blob)).replace(/\r\n$/, '').split('\r\n').slice(1).map((l) => l.split('\t'))
    expect(lignes.map((l) => [l[0], l[4]])).toEqual([['HA', '60610000'], ['HA', '51200000'], ['HA', '62600000'], ['HA', '51200000']])
  })

  it('sans ligne gardée, tout est à saisir — ni huit chiffres, ni nos codes — et l’export le refuse en le nommant', async () => {
    reglagesDuDossier.lectures = [lus(null)]
    await monterAvecLesReglages()
    expect(longueur().value).toBe('')
    expect(champ('Code du journal AC dans le logiciel').value).toBe('')
    expect(screen.getByText(/Aucun réglage n’est gardé pour ce dossier/)).toBeDefined()
    expect(screen.getByText('Rien n’est saisi : rien à enregistrer.')).toBeDefined()
    expect(screen.getByRole('alert').textContent).toContain('La longueur des comptes dans le logiciel : à saisir.')
    expect(screen.getByRole('alert').textContent).toContain('La forme des comptes de tiers : à saisir.')
    expect(screen.getByRole('alert').textContent).toContain('Le code du journal AC (Achats) dans le logiciel : à saisir.')
    expect(boutonFichier().disabled).toBe(true)
    expect(boutonEnregistrer().disabled).toBe(true)
    // Saisis à la main, ils partent — l'export d'aujourd'hui reste possible —, et s'offrent à l'enregistrement.
    fireEvent.change(longueur(), { target: { value: '8' } })
    fireEvent.click(screen.getByRole('radio', { name: /Nos comptes auxiliaires/ }))
    fireEvent.change(champ('Code du journal AC dans le logiciel'), { target: { value: 'HA' } })
    expect(boutonFichier().disabled).toBe(false)
    expect(boutonEnregistrer().disabled).toBe(false)
  })

  it('un réglage que la base refuserait se dit avant le clic, sous ses mots, et ne s’enregistre pas', async () => {
    reglagesDuDossier.lectures = [lus(garde())]
    await monterAvecLesReglages()
    fireEvent.change(longueur(), { target: { value: '13' } })
    expect(screen.getByText(REFUS_DE_LA_BASE.longueur)).toBeDefined()
    expect(boutonEnregistrer().disabled).toBe(true)
    fireEvent.change(longueur(), { target: { value: '8' } })
    fireEvent.change(champ('Code du journal AC dans le logiciel'), { target: { value: 'H A' } })
    expect(screen.getByText(REFUS_DE_LA_BASE.code)).toBeDefined()
    expect(boutonEnregistrer().disabled).toBe(true)
    expect(reglagesDuDossier.enregistres).toEqual([])
  })

  it('deux clics dans le même act : un seul enregistrement, contre la version lue, puis la liste relue', async () => {
    reglagesDuDossier.lectures = [lus(garde()), lus(garde({ journal_ac: 'ACH', version: 3 }))]
    reglagesDuDossier.issue = { ok: true, version: 3 }
    await monterAvecLesReglages()
    fireEvent.change(champ('Code du journal AC dans le logiciel'), { target: { value: ' ACH ' } })
    await act(async () => {
      fireEvent.click(boutonEnregistrer())
      fireEvent.click(boutonEnregistrer())
    })
    await screen.findByText('Réglages enregistrés pour ce dossier (version 3).')
    expect(reglagesDuDossier.enregistres).toHaveLength(1)
    const [dossierId, logiciel, saisie, versionLue] = reglagesDuDossier.enregistres[0]
    expect([dossierId, logiciel, versionLue]).toEqual(['d1', 'acd', 2])
    expect(saisie).toMatchObject({ longueurDesComptes: '8', formeDesTiers: 'sans_auxiliaires', journaux: { AC: ' ACH ' } })
    expect(reglagesDuDossier.lus).toHaveLength(2)
    // Recalée sur ce que la base garde : le code rogné, et plus rien à enregistrer.
    expect(champ('Code du journal AC dans le logiciel').value).toBe('ACH')
    expect(boutonEnregistrer().disabled).toBe(true)
    // « Réglages enregistrés » suffit : la phrase de « rien à enregistrer » se tait juste après (EXPQ4E-Q1).
    expect(screen.queryByText(/rien à enregistrer/)).toBeNull()
  })

  it('refusé parce qu’un autre compte les a changés : le refus se dit, et le formulaire repart de ce que la base garde', async () => {
    reglagesDuDossier.lectures = [lus(garde()), lus(garde({ longueur_des_comptes: 10, journal_ac: 'AUTRE', version: 3 }))]
    reglagesDuDossier.issue = { ok: false, erreur: REFUS_DE_LA_BASE.version }
    await monterAvecLesReglages()
    fireEvent.change(champ('Code du journal AC dans le logiciel'), { target: { value: 'ACH' } })
    await act(async () => { fireEvent.click(boutonEnregistrer()) })
    await screen.findByText(REFUS_DE_LA_BASE.version)
    expect(champ('Code du journal AC dans le logiciel').value).toBe('AUTRE')
    expect(longueur().value).toBe('10')
    expect(screen.getByText(/version 3\) sont préremplis/)).toBeDefined()
  })

  it('un enregistrement dont la réponse se perd : « peut-être enregistrés », dit même quand la relecture ne revient pas', async () => {
    // Relecture adverse du 12/12/2026 : la phrase de la coupure vivait sous le bouton, que la relecture ratée retirait — l'écran
    // se taisait sur un enregistrement peut-être fait.
    reglagesDuDossier.lectures = [lus(garde()), { dossierId: 'd1', logiciel: 'acd', etat: 'illisibles', motif: COUPURE_D_UNE_LECTURE }]
    reglagesDuDossier.issue = { ok: false, erreur: COUPURE_AVANT_LA_REPONSE }
    await monterAvecLesReglages()
    fireEvent.change(champ('Code du journal AC dans le logiciel'), { target: { value: 'ACH' } })
    await act(async () => { fireEvent.click(boutonEnregistrer()) })
    await waitFor(() => expect(reglagesDuDossier.lus).toHaveLength(2))
    expect(screen.getByText(REGLAGES_PEUT_ETRE_ENREGISTRES)).toBeDefined()
    expect(screen.queryByText(/n’ont pas pu être enregistrés/)).toBeNull()
    // Ce qui est tapé reste : la relecture n'a rien rendu.
    expect(champ('Code du journal AC dans le logiciel').value).toBe('ACH')
  })

  it('une lecture ratée ou partielle ne préremplit rien, le dit, n’offre pas l’enregistrement ; l’export à la main reste possible', async () => {
    reglagesDuDossier.lectures = [{ dossierId: 'd1', logiciel: 'acd', etat: 'illisibles', motif: 'lecture incomplète' }]
    await monterAvecLesReglages()
    expect(screen.getByText(/n’ont pas pu être lus \(lecture incomplète\) : rien n’est prérempli et rien ne s’enregistre/)).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Enregistrer ces réglages' })).toBeNull()
    expect(longueur().value).toBe('')
    fireEvent.change(longueur(), { target: { value: '8' } })
    fireEvent.click(screen.getByRole('radio', { name: /Nos comptes auxiliaires/ }))
    fireEvent.change(champ('Code du journal AC dans le logiciel'), { target: { value: 'HA' } })
    await act(async () => { fireEvent.click(boutonFichier()) })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    expect(reglagesDuDossier.enregistres).toEqual([])
  })
})

// ── L'export par période (EXP-Q3 (A)) ──
// Deux écritures : AC00001 en janvier, AC00002 en février.
const FEC_DEUX_MOIS = FEC.replace(/^(AC\tAchats\tAC00002\t)20260105(.*)$/gm, (_l, debut: string, reste: string) =>
  `${debut}20260210${reste.replaceAll('20260105', '20260210')}`)
const choisirLaPeriode = (valeur: string) =>
  act(async () => { fireEvent.change(screen.getByRole('combobox', { name: 'Écritures exportées' }), { target: { value: valeur } }) })
const lignesDuFichier = async (i: number) =>
  decoder.decode(await octetsDe(faux.fichiers[i].blob)).replace(/\r\n$/, '').split('\r\n').map((l) => l.split('\t'))

describe('l’export par période (EXP-Q3 (A))', () => {
  it('« Exercice entier » d’emblée : le fichier, son nom et ses octets sont ceux du drapeau baissé, et rien ne se lit', async () => {
    periode.offert = false
    monter(FEC_DEUX_MOIS)
    expect(screen.queryByRole('group', { name: 'La période' })).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    cleanup()
    periode.offert = true
    monter(FEC_DEUX_MOIS)
    expect((screen.getByRole('combobox', { name: 'Écritures exportées' }) as HTMLSelectElement).value).toBe('exercice')
    expect(screen.queryByLabelText('La période exportée')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    await waitFor(() => expect(faux.telechargements).toBe(2))
    expect(faux.fichiers.map((f) => f.nom)).toEqual(['123456789FEC20261231.txt', '123456789FEC20261231.txt'])
    expect([...await octetsDe(faux.fichiers[1].blob)]).toEqual([...await octetsDe(faux.fichiers[0].blob)])
    expect(periode.lectures).toBe(0)
  })

  it('un mois : ses seules écritures, au numéro de l’exercice, son nom, son total, ses justificatifs et le mois non couvert', async () => {
    periode.offert = true
    periode.couvertures = [{ ok: true, recu: (m: string) => m === '2026-01' }]
    faux.stockage.set('d1/1788-Telephone.pdf', PDF)
    monter(FEC_DEUX_MOIS)
    await choisirLaPeriode('mois:2026-02')
    expect(periode.lectures).toBe(1)
    const resume = screen.getByLabelText('La période exportée').textContent
    expect(resume).toMatch(/Pour février 2026 : 1 écriture, 2 lignes ; 20,00\s€ au débit et autant au crédit\./)
    expect(resume).toMatch(/de 2 à 2/)
    expect(resume).toContain('123456789FEC20261231_20260201-20260228.txt')
    expect(screen.getByText(/1 écriture, 2 lignes, dix-huit colonnes/)).toBeDefined()
    expect(screen.getByText('Le mois de février 2026 n’est pas couvert jusqu’à sa fin par un relevé contrôlé : des écritures de banque peuvent y manquer encore.')).toBeDefined()
    expect(screen.getByText(/ne garde pas encore la trace des périodes déjà exportées/)).toBeDefined()
    // Les comptes de la période seulement : le 606100 de janvier n'y est pas.
    expect(screen.getByRole('table', { name: /Les comptes/ }).textContent).not.toContain('60610000')
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /Avec les justificatifs/ })) })
    await screen.findByText(/1 justificatif part,/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger l’archive' })) })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    expect(faux.fichiers[0].nom).toBe('123456789FEC20261231_20260201-20260228.zip')
    const zip = decoder.decode(await octetsDe(faux.fichiers[0].blob))
    expect(zip).toContain('123456789FEC20261231_20260201-20260228.txt')
    expect(zip).toContain('20260106-eeeeeeee.pdf')
    expect(zip).not.toContain(`${REF}.pdf`)
    // Une seconde période ne relit pas la couverture.
    await choisirLaPeriode('mois:2026-01')
    expect(periode.lectures).toBe(1)
    expect(screen.queryByText(/n’est pas couvert/)).toBeNull()
  })

  it('le poids mesuré pour une période quittée ne remplace pas celui de la période choisie', async () => {
    // Relecture adverse du 12/12/2026 : la mesure de l'exercice entier, revenue après celle du mois choisi depuis, l'écrasait —
    // « plus 1 fichier de taille inconnue », celui d'une pièce de février, sous l'export de janvier.
    periode.offert = true
    periode.couvertures = [{ ok: true, recu: () => true }]
    let ouvrir: () => void = () => {}
    faux.portesDeLaListe = [new Promise<void>((r) => { ouvrir = r })]
    monter(FEC_DEUX_MOIS)
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /Avec les justificatifs/ })) })
    await choisirLaPeriode('mois:2026-01')
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /Avec les justificatifs/ })) })
    await screen.findByText(/1 justificatif part,.*0 Mio\./)
    await act(async () => { ouvrir() })
    expect(screen.getByText(/1 justificatif part,/).textContent).not.toMatch(/taille inconnue/)
  })

  // export-logiciel#3 : d'un exercice validé, les caractères remplacés se nommaient et se comptaient sur tout l'exercice, même
  // pour le fichier d'un mois ; ils se disent sur les seules écritures de la période.
  it('un exercice validé exporté par mois : les caractères remplacés se disent sur les seules écritures de la période', async () => {
    periode.offert = true
    periode.couvertures = [{ ok: true, recu: () => true }]
    monter(FEC_DEUX_MOIS.replace(/Téléphone/g, 'Téléphone ă').replace(/Fournitures — été/g, 'Fournitures ă'), true)
    const note = () => screen.getByRole('note', { name: 'Caractères remplacés' }).textContent
    expect(note()).toContain('Le caractère « ă » (U+0103) devient « a », 4 fois, dans les écritures AC00001 et AC00002.')
    await choisirLaPeriode('mois:2026-01')
    expect(note()).toContain('Le caractère « ă » (U+0103) devient « a », 2 fois, dans l’écriture AC00001.')
    await choisirLaPeriode('mois:2026-02')
    expect(note()).toContain('Le caractère « ă » (U+0103) devient « a », 2 fois, dans l’écriture AC00002.')
  })

  it('le fichier d’un mois : les lignes du fichier de l’exercice, à l’octet, sous le même en-tête', async () => {
    periode.offert = true
    monter(FEC_DEUX_MOIS)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    await choisirLaPeriode('mois:2026-02')
    expect(screen.getByText(/Les relevés contrôlés n’ont pas pu se lire \(aucune réponse prévue par le cas\)/)).toBeDefined()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    await waitFor(() => expect(faux.telechargements).toBe(2))
    const exercice = await lignesDuFichier(0)
    const fevrier = await lignesDuFichier(1)
    expect(fevrier[0]).toEqual(exercice[0])
    expect(fevrier.slice(1)).toEqual(exercice.slice(1).filter((l) => l[3] === '20260210'))
    expect(fevrier.slice(1).map((l) => l[2])).toEqual(['2', '2'])
    expect(screen.getByRole('status').textContent).toMatch(/1 écriture, 2 lignes, en Windows-1252 — février 2026\./)
  })

  it('des bornes hors de l’exercice, ou une période vide, se refusent avant le clic ; rien ne part', async () => {
    periode.offert = true
    monter(FEC_DEUX_MOIS)
    await choisirLaPeriode('bornes')
    expect(screen.getByRole('alert').textContent).toMatch(/à saisir/)
    await act(async () => { fireEvent.change(screen.getByLabelText('Du'), { target: { value: '2025-12-01' } }) })
    await act(async () => { fireEvent.change(screen.getByLabelText('Au'), { target: { value: '2026-01-31' } }) })
    expect(screen.getByRole('alert').textContent).toMatch(/un export ne couvre jamais deux exercices/)
    expect((screen.getByRole('button', { name: 'Télécharger le fichier' }) as HTMLButtonElement).disabled).toBe(true)
    await choisirLaPeriode('mois:2026-07')
    expect(screen.getByRole('alert').textContent).toMatch(/Aucune écriture dans cette période/)
    expect((screen.getByRole('button', { name: 'Télécharger le fichier' }) as HTMLButtonElement).disabled).toBe(true)
    expect(faux.telechargements).toBe(0)
  })
})

// ── Le journal des exports (EXP-Q3 (A)) ──
const note = (n: Partial<ExportNote>): ExportNote => ({
  id: 'x1', dossier_id: 'd1', logiciel: 'acd', annee: 2026, du: '2026-01-01', au: '2026-12-31', sans_a_nouveaux: false,
  nb_ecritures: 2, nb_lignes: 4, empreinte_du_fichier: 'a'.repeat(64), empreinte_des_lignes: 'b'.repeat(64),
  exporte_par: 'u-autre', exporte_le: '2026-12-01T10:00:00Z', ...n,
})
const journalLu = (exports: ExportNote[], equipe: [string, string][] = []) =>
  ({ etat: 'lu', dossierId: 'd1', logiciel: 'acd', exports, equipe: new Map(equipe) })
const journalDuDossier = () => screen.getByLabelText('Le journal des exports')
const phrasesDuJournal = () => [...journalDuDossier().querySelectorAll('p')].map((p) => p.textContent)
const empreinteDeLExercice = async (fec: string = FEC): Promise<string> => {
  const empreinte = await empreinteDesLignes(fec, { du: '2026-01-01', au: '2026-12-31', sansANouveaux: false })
  if (empreinte === null) throw new Error('le FEC de l’essai ne se relit pas')
  return empreinte
}

describe('le journal des exports (EXP-Q3 (A))', () => {
  it('drapeau baissé : l’écran d’hier — rien ne se lit, rien ne se note, la phrase d’une période le dit', async () => {
    periode.offert = true
    monter(FEC_DEUX_MOIS)
    expect(screen.queryByLabelText('Le journal des exports')).toBeNull()
    await choisirLaPeriode('mois:2026-02')
    expect(screen.getByText(/ne garde pas encore la trace des périodes déjà exportées/)).toBeDefined()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    await waitFor(() => expect(faux.telechargements).toBe(1))
    expect(screen.getByRole('status').textContent).not.toMatch(/journal/)
    expect(journalDesExports.lus).toEqual([])
    expect(journalDesExports.notes).toEqual([])
  })

  it('levé, aucun export noté : « Lecture… », puis le vide d’un journal lu ; le fichier parti se note, d’un seul clic, et le journal se relit', async () => {
    journalDesExports.leve = true
    let rendre: (v: unknown) => void = () => {}
    journalDesExports.lectures = [new Promise((r) => { rendre = r }), journalLu([note({ exporte_par: 'U-MOI' })])]
    monter(FEC, false, 'u-moi')
    expect(journalDuDossier().textContent).toBe('Lecture du journal des exports…')
    await act(async () => { rendre(journalLu([])) })
    expect(journalDuDossier().textContent).toBe('Aucun export de cette période n’est noté dans le journal du dossier.')
    expect(screen.queryByText(/ne garde pas encore la trace/)).toBeNull()
    expect(journalDesExports.lus).toEqual([{ dossierId: 'd1', logiciel: 'acd', exercice: { debut: '2026-01-01', fin: '2026-12-31' } }])
    const bouton = screen.getByRole('button', { name: 'Télécharger le fichier' })
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton) })
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/L’export est noté dans le journal du dossier\.$/))
    expect(faux.telechargements).toBe(1)
    const octets = await octetsDe(faux.fichiers[0].blob)
    expect(journalDesExports.notes).toEqual([['d1', {
      logiciel: 'acd', annee: 2026, du: '2026-01-01', au: '2026-12-31', sansANouveaux: false, nbEcritures: 2, nbLignes: 4,
      empreinteDuFichier: await sha256Hex(octets), empreinteDesLignes: await empreinteDeLExercice(),
    }]])
    // Relu après la note : l'export qu'on vient de faire se dit, « par vous » (l'identifiant comparé sans la casse).
    expect(journalDesExports.lus).toHaveLength(2)
    await waitFor(() => expect(phrasesDuJournal()[0]).toMatch(/^Déjà exportée le 01\/12\/2026 par vous : cette période même \(2 écritures, 4 lignes\)\./))
  })

  it('une période déjà exportée se dit, par l’adresse que la session lit ; ce que les lignes d’aujourd’hui disent de son empreinte, sans rien bloquer', async () => {
    journalDesExports.leve = true
    journalDesExports.lectures = [journalLu([note({ empreinte_des_lignes: await empreinteDeLExercice() })], [['u-autre', 'compta@cabinet.test']])]
    monter()
    await waitFor(() => expect(phrasesDuJournal()).toEqual([
      'Déjà exportée le 01/12/2026 par compta@cabinet.test : cette période même (2 écritures, 4 lignes). '
      + 'Aucune écriture de cette période n’a changé depuis.',
    ]))
    cleanup()
    // Une écriture changée depuis (une autre empreinte), un membre dont la session ne lit pas l'adresse, les à-nouveaux écartés.
    journalDesExports.lectures = [journalLu([note({ empreinte_des_lignes: 'c'.repeat(64), sans_a_nouveaux: true })])]
    monter()
    await waitFor(() => expect(phrasesDuJournal()).toEqual([
      'Déjà exportée le 01/12/2026 par le cabinet : cette période même (2 écritures, 4 lignes, sans les à-nouveaux). '
      + 'Une écriture de cette période a changé depuis : le logiciel ne la porte pas telle qu’elle est aujourd’hui.',
    ]))
    expect((screen.getByRole('button', { name: 'Télécharger le fichier' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('un mois noté recoupe l’exercice entier, pas le mois d’après ; le plus récent d’abord', async () => {
    journalDesExports.leve = true
    periode.offert = true
    const janvier = note({ id: 'x1', du: '2026-01-01', au: '2026-01-31', nb_ecritures: 1, nb_lignes: 2, exporte_le: '2026-02-03T10:00:00Z' })
    const exercice = note({ id: 'x2', exporte_le: '2026-12-01T10:00:00Z' })
    journalDesExports.lectures = [journalLu([janvier, exercice])]
    monter(FEC_DEUX_MOIS)
    await waitFor(() => expect(phrasesDuJournal()).toHaveLength(2))
    expect(phrasesDuJournal()[0]).toMatch(/^Déjà exportée le 01\/12\/2026 par le cabinet : cette période même/)
    expect(phrasesDuJournal()[1]).toMatch(
      /^Déjà exportée le 03\/02\/2026 par le cabinet : la période du 01\/01\/2026 au 31\/01\/2026, qui recoupe celle-ci \(1 écriture, 2 lignes\)\./)
    await choisirLaPeriode('mois:2026-02')
    expect(phrasesDuJournal()).toEqual([
      expect.stringMatching(/^Déjà exportée le 01\/12\/2026 par le cabinet : la période du 01\/01\/2026 au 31\/12\/2026, qui recoupe celle-ci/),
    ])
  })

  it('un journal illisible le dit et ne dit rien des périodes ; une note refusée se dit, le fichier parti, jamais « Rien n’est parti »', async () => {
    journalDesExports.leve = true
    journalDesExports.lectures = [{ etat: 'illisible', dossierId: 'd1', logiciel: 'acd', motif: 'lecture incomplète' }]
    journalDesExports.issue = { ok: false, erreur: REFUS_DU_JOURNAL.acces }
    monter()
    await waitFor(() => expect(phrasesDuJournal()).toEqual([
      'Le journal des exports n’a pas pu se lire (lecture incomplète) : rien n’est dit des périodes déjà exportées.',
    ]))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(
      /Le fichier est parti, mais l’export n’a pas pu se noter \(Accès refusé à ce dossier\) : le journal ne le dira pas au prochain export\.$/))
    expect(faux.telechargements).toBe(1)
    expect(screen.queryByText(/Rien n’est parti/)).toBeNull()
    // Rien ne se relit après une note refusée.
    expect(journalDesExports.lus).toHaveLength(1)
  })

  // UNE CONNEXION COUPÉE pendant la note (relecture adverse du 12/12/2026) : la note a pu s'écrire sans que la réponse revienne.
  // L'écran disait « n’a pas pu se noter … le journal ne le dira pas » — peut-être faux — et ne relisait pas le journal.
  it('une note dont la réponse se perd : « peut-être noté », jamais « n’a pas pu se noter » ; le journal se relit', async () => {
    journalDesExports.leve = true
    journalDesExports.lectures = [journalLu([]), journalLu([note({})])]
    journalDesExports.issue = { ok: false, erreur: COUPURE_AVANT_LA_REPONSE }
    monter()
    await waitFor(() => expect(journalDuDossier().textContent).toBe('Aucun export de cette période n’est noté dans le journal du dossier.'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/l’export est peut-être noté/))
    expect(screen.getByRole('status').textContent?.endsWith(` ${EXPORT_PEUT_ETRE_NOTE}`)).toBe(true)
    expect(screen.getByRole('status').textContent).not.toMatch(/n’a pas pu se noter|Failed to fetch/)
    expect(faux.telechargements).toBe(1)
    expect(journalDesExports.lus).toHaveLength(2)
  })

  it('un exercice validé : l’empreinte des lignes est celle du FEC réglementaire, d’avant les remplacements du fichier', async () => {
    journalDesExports.leve = true
    journalDesExports.lectures = [journalLu([]), journalLu([])]
    const avecUneFleche = FEC.replace('Téléphone', 'Téléphone → mobile')
    monter(avecUneFleche, true)
    await waitFor(() => expect(phrasesDuJournal()).toEqual(['Aucun export de cette période n’est noté dans le journal du dossier.']))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    await waitFor(() => expect(journalDesExports.notes).toHaveLength(1))
    const { empreinteDesLignes: noteeDesLignes } = journalDesExports.notes[0][1] as { empreinteDesLignes: string }
    expect(noteeDesLignes).toBe(await empreinteDeLExercice(avecUneFleche))
    expect(decoder.decode(await octetsDe(faux.fichiers[0].blob))).not.toContain('→')
  })

  it('une empreinte calculée pour un autre FEC ne se montre pas : les écritures changées depuis l’aperçu se comparent de nouveau', async () => {
    journalDesExports.leve = true
    journalDesExports.lectures = [journalLu([note({ empreinte_des_lignes: await empreinteDeLExercice() })])]
    let courant = FEC
    render(
      <ExportVersUnLogiciel utilisateur={null} exercice={{ debut: '2026-01-01', fin: '2026-12-31' }} exerciceValide={false} dossierId="d1"
        nomDuFec="123456789FEC20261231.txt" pieces={PIECES} indisponible={null} fec={() => ({ contenu: courant, numerotation: NUMEROTATION })} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Exporter vers un logiciel comptable/ }))
    await waitFor(() => expect(phrasesDuJournal()[0]).toMatch(/Aucune écriture de cette période n’a changé depuis\.$/))
    let ouvrir: () => void = () => {}
    journalDesExports.porte = new Promise<void>((r) => { ouvrir = r })
    courant = FEC.replace('Téléphone', 'Téléphone mobile')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger le fichier' })) })
    expect(screen.getByRole('alert').textContent).toMatch(/Les écritures ont changé depuis l’aperçu/)
    expect(phrasesDuJournal()[0]).toMatch(/Les écritures d’aujourd’hui se comparent à cet export…$/)
    await act(async () => { ouvrir() })
    await waitFor(() => expect(phrasesDuJournal()[0]).toMatch(/Une écriture de cette période a changé depuis : le logiciel ne la porte pas telle qu’elle est aujourd’hui\.$/))
    expect(faux.telechargements).toBe(0)
    expect(journalDesExports.notes).toEqual([])
  })
})
