import { beforeEach, describe, expect, it, vi } from 'vitest'
import JSZip from 'jszip'
import { ecriture } from '../test/revision'
import type { LigneFec, NumerotationFec } from './fec'
import { justificatifsDeLExport } from './profilsDExport'
import { fabriquerLArchive, mesurerLesJustificatifs } from './exportVersUnLogicielLecture'

// L'ARCHIVE DE L'EXPORT VERS UN LOGICIEL COMPTABLE, POUR UNE FACTURE REÇUE D'UNE PLATEFORME EN XML (nl-10#1, relecture adverse du
// 01/01/2027). L'original part au seau en texte brut, sous une clé « .txt » (lib/receptionPlateforme.ts) ; sa version lisible,
// un PDF, sous `lisible_path`. La pièce, validée et rapprochée, est citée par une écriture de la période : l'archive doit porter
// son PDF sous sa PieceRef — elle la comptait manquante, « son type n’est pas un de ceux que l’application accepte » — et le
// poids dit avant le clic doit être celui du PDF, pas du XML qui ne part pas.

const faux = vi.hoisted(() => ({ stockage: new Map<string, Uint8Array>(), demandes: [] as string[] }))

vi.mock('./supabase', () => ({
  supabase: {
    storage: {
      from: () => ({
        download: async (chemin: string) => {
          faux.demandes.push(chemin)
          const o = faux.stockage.get(chemin)
          return o ? { data: new Blob([o as Uint8Array<ArrayBuffer>]), error: null } : { data: null, error: { status: 404 } }
        },
        list: async (repertoire: string) => ({
          data: [...faux.stockage].filter(([c]) => c.startsWith(`${repertoire}/`))
            .map(([c, o]) => ({ name: c.slice(repertoire.length + 1), metadata: { size: o.length } })),
          error: null,
        }),
      }),
    },
  },
}))

const XML = 'd1/1700000000000-0123456789abcdef0123456789abcdef.txt'
const PDF = 'd1/1700000000000-fedcba9876543210fedcba9876543210.pdf'
const octetsXml = new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?><rsm:CrossIndustryInvoice>' + ' '.repeat(500) + '</rsm:CrossIndustryInvoice>')
const octetsPdf = new TextEncoder().encode('%PDF-1.7\n% facture lisible\n%%EOF')

const ligne = (o: Partial<LigneFec>): LigneFec => ({
  ecriture: ecriture({}), journal: 'AC', numero: 1, pieceRef: '20260105-0a1b2c3d', pieceDate: '2026-01-05', compteLib: 'Achats',
  compAuxNum: null, compAuxLib: null, validDate: '2026-01-05', champsBnc: null, ...o,
})
const numerotation: NumerotationFec = {
  aNouveaux: [], champsBnc: 'non_calcules', horsFec: [],
  lignes: [
    ligne({ ecriture: ecriture({ id: 'a', piece_id: 'recue' }) }),
    ligne({ ecriture: ecriture({ id: 'b', piece_id: 'recue' }) }),
  ],
}
const numeros = new Map([['AC00001', 1]])

beforeEach(() => {
  faux.stockage = new Map([[XML, octetsXml], [PDF, octetsPdf]])
  faux.demandes = []
})

describe('l’archive porte la version lisible d’une facture reçue en XML (nl-10#1)', () => {
  it('le PDF part sous la PieceRef, jamais le XML ; le poids est celui du PDF', async () => {
    const j = justificatifsDeLExport('d1', numerotation, [{ id: 'recue', storage_path: XML, lisible_path: PDF }], numeros)
    expect(j.ecartes).toEqual([])
    const poids = await mesurerLesJustificatifs('d1', j.aJoindre)
    expect(poids).toEqual({ octets: octetsPdf.length, inconnus: 0 })
    const issue = await fabriquerLArchive('d1', { nom: 'FEC.txt', octets: new Uint8Array([65]) }, j.aJoindre, new Date('2026-06-01T10:00:00Z'))
    expect(issue.ok).toBe(true)
    if (!issue.ok) return
    expect(issue.bilan.manquants).toEqual([])
    expect(issue.bilan.joints).toBe(1)
    expect(faux.demandes).toEqual([PDF])
    const zip = await JSZip.loadAsync(issue.bilan.zip)
    expect(Object.keys(zip.files).sort()).toEqual(['20260105-0a1b2c3d.pdf', 'FEC.txt'])
    expect(await zip.file('20260105-0a1b2c3d.pdf')!.async('string')).toBe(new TextDecoder().decode(octetsPdf))
  })

  it('sans version lisible, rien n’est téléchargé : l’écart est dit avant le clic, sous un motif vrai', async () => {
    const j = justificatifsDeLExport('d1', numerotation, [{ id: 'recue', storage_path: XML, lisible_path: null }], numeros)
    expect(j.aJoindre).toEqual([])
    expect(j.ecartes).toEqual([expect.stringContaining('son fichier est un texte (une facture électronique reçue d’une plateforme) sans version lisible en PDF')])
    expect(j.ecrituresSansJustificatif).toBe(1)
    expect(await mesurerLesJustificatifs('d1', j.aJoindre)).toEqual({ octets: 0, inconnus: 0 })
    expect(faux.demandes).toEqual([])
  })
})
