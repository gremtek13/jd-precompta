import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { decoderLeFichier, decouperLeFichier, separateurPropose, tableauDuFichier } from './contactsImportFichier'
import { aLaFormeDUnEnTete, importAEnvoyer, lireLesPaiements, refusDeLImport, refusDuReglage, type ReglageDesColonnes } from './paiementsAssuranceMaladie'
import { decoderReleve, lireReleveOfxQif } from './releveOfxQif'
import { rapprocherLesPaiements, type MouvementDuRapprochement, type PaiementDuRapprochement } from './rapprochementAssuranceMaladie'
import { lireLeBordereauDeTeletransmission, pagesDuPdf, type OuvrirLeBordereau, type TacheDeTextePdfJs } from './bordereauDeTeletransmissionLecture'
import { porteLaFormeDUnBordereau } from './bordereauDeTeletransmission'
import { factureDesBordereaux } from './factureAssuranceMaladie'
import { FICHIER_DES_BORDEREAUX, lotsDeLExport, pdfDesBordereaux } from '../../outils/demonstration/bordereaux.mts'

// LES FICHIERS « SANTÉ » DE LA DÉMONSTRATION (DEMO5, 02/12/2026 ; outils/demonstration/fichiers/, DEROULE.md, partie 2.3) : ce
// que le cabinet importe en séance passe ici par les VRAIS modules purs des écrans, dans l'ordre où l'écran les appelle.
//   - l'export des paiements (NOE4) : décodé, découpé, son en-tête reconnu, le réglage des colonnes que DEROULE.md dit, lu,
//     puis l'import admis par `refusDeLImport` ; ses paiements proposés aux crédits du relevé de décembre (NOE5b), lu en OFX ;
//   - les bordereaux de télétransmission fictifs (BOR4) : ouverts par pdf.js hors navigateur, lus par BOR1, agrégés par BOR2 ;
//     leur facturé est ce que les paiements versent, au centime ; et le dépôt d'une pièce les refuserait (BOR6).
// La date de la séance : le banc la fige au 14/01/2027 (outils/captures/demonstration.mjs).

const ICI = new URL('../../outils/demonstration/fichiers/', import.meta.url)
const lire = (nom: string) => new Uint8Array(readFileSync(new URL(nom, ICI)))
const SEANCE = '2027-01-14'
const ouvrirHorsNavigateur: OuvrirLeBordereau = (octets) => pdfjs.getDocument({ data: octets }) as unknown as TacheDeTextePdfJs

/** L'export, comme la fenêtre d'import de NOE4 le lit (components/PaiementsAssuranceMaladie.tsx). */
function lectureDeLExport() {
  const decode = decoderLeFichier(lire('paiements-assurance-maladie-2026-12.csv'), 'cabinet')
  if ('refus' in decode) throw new Error(decode.refus)
  const decoupe = decouperLeFichier(decode.texte, separateurPropose(decode.texte), 'cabinet')
  if ('refus' in decoupe) throw new Error(decoupe.refus)
  expect(aLaFormeDUnEnTete(decoupe.enregistrements[0].cellules)).toBe(true)
  const tableau = tableauDuFichier(decoupe.enregistrements, true)
  const col = (nom: string) => {
    const i = tableau.colonnes.indexOf(nom)
    expect(i, nom).toBeGreaterThanOrEqual(0)
    return i
  }
  // Le réglage que DEROULE.md (2.3) fait choisir, colonne par colonne.
  const reglage: ReglageDesColonnes = {
    parts: [
      { part: 'obligatoire', journee: col('Journée comptable'), montant: col('Part obligatoire'), statut: col('Statut'), regime: col('Régime'), caisse: col('Caisse') },
      { part: 'complementaire', journee: col('Journée comptable'), montant: col('Part complémentaire'), statut: col('Statut'), regime: null, caisse: null },
    ],
  }
  expect(refusDuReglage(reglage, tableau.colonnes.length)).toBeNull()
  return { tableau, lecture: lireLesPaiements(tableau.lignes, reglage) }
}

const PAIEMENTS_ATTENDUS = [
  { date_journee_comptable: '2026-12-04', regime: 1, caisse: 751, organisme_complementaire: null, part: 'obligatoire', montant_centimes: 201737, regularisations_centimes: 0, nombre_de_factures: 8 },
  { date_journee_comptable: '2026-12-10', regime: null, caisse: null, organisme_complementaire: null, part: 'complementaire', montant_centimes: 6806, regularisations_centimes: 0, nombre_de_factures: 4 },
  { date_journee_comptable: '2026-12-10', regime: 1, caisse: 751, organisme_complementaire: null, part: 'obligatoire', montant_centimes: 224647, regularisations_centimes: 0, nombre_de_factures: 5 },
]

describe('l’export des paiements de l’assurance maladie de décembre (NOE4)', () => {
  it('se lit sous le réglage de DEROULE.md : trois paiements, 4 331,90 €, rien d’écarté, et l’import est admis', () => {
    const { tableau, lecture } = lectureDeLExport()
    expect(tableau.lignes).toHaveLength(13)
    expect(lecture.ecartees).toEqual([])
    expect(lecture.enAttente).toBe(0)
    expect(lecture.rejets).toEqual({ nombre: 0, montant_centimes: 0 })
    expect(lecture.paiements).toEqual(PAIEMENTS_ATTENDUS)
    expect(lecture.paiements.reduce((s, p) => s + p.montant_centimes, 0)).toBe(433190)
    expect(lecture.periode).toEqual({ du: '2026-12-04', au: '2026-12-10' })
    const imp = importAEnvoyer(lecture)
    expect(refusDeLImport(imp, SEANCE)).toBeNull()
  })

  it('chaque paiement est proposé au crédit de décembre qui le verse, et à lui seul (NOE5b)', () => {
    const { lecture } = lectureDeLExport()
    const releve = decoderReleve(lire('releve-2026-12.ofx'))
    const lu = lireReleveOfxQif(releve.texte)
    if (lu === null || lu.refus !== null) throw new Error('le relevé de décembre ne se lit pas')
    // Les lignes d'un OFX : la date ISO, le libellé, le montant signé ; les lignes de solde que le module ajoute s'écartent.
    const mouvements: MouvementDuRapprochement[] = lu.lignes.filter((l) => !/^Solde/.test(l[1])).map((l, i) => ({
      id: `m${i + 1}`, date: l[0], libelle: l[1], libelle_brut: null, montant: Number(l[2].replace(',', '.')), statut: 'non_rapprochee',
      prelevement_personnel: false, encaissements_de_factures: false,
    }))
    expect(mouvements).toHaveLength(17)
    const paiements: PaiementDuRapprochement[] = lecture.paiements.map((p, i) => ({ ...p, id: `p${i + 1}` }))
    const r = rapprocherLesPaiements({
      mouvements: { lignes: mouvements, complete: true }, paiements: { lignes: paiements, complete: true },
      associations: { lignes: [], complete: true }, retenusParLesVentes: new Set(), anneesValidees: new Set([2025]), jour: SEANCE,
    })
    if (r.etat !== 'calcule') throw new Error(r.raison)
    const proposition = (libelle: string) => {
      const m = mouvements.find((x) => x.libelle === libelle)!
      const e = r.parMouvement.get(m.id)
      return e?.genre === 'propose' ? { date: m.date, paiements: e.proposition.paiementIds, reference: e.proposition.reference, joursApres: e.proposition.joursApres, autres: e.autres.length } : e
    }
    // p1 : l'obligatoire du 04/12 ; p2 : la complémentaire du 10/12 ; p3 : l'obligatoire du 10/12.
    expect(proposition('VIR CPAM 751 261204')).toEqual({ date: '2026-12-06', paiements: ['p1'], reference: true, joursApres: 2, autres: 0 })
    expect(proposition('VIR CPAM 751 261210')).toEqual({ date: '2026-12-12', paiements: ['p3'], reference: true, joursApres: 2, autres: 0 })
    expect(proposition('VIR MUTUELLE FICTIVE TIERS PAYANT')).toEqual({ date: '2026-12-14', paiements: ['p2'], reference: false, joursApres: 4, autres: 0 })
    // Aucun autre mouvement ne se voit proposer un paiement ; les deux crédits de la CPAM ont les trois signaux du lot.
    expect([...r.parMouvement.values()].filter((e) => e.genre === 'propose')).toHaveLength(3)
    expect(r.concordances.map((c) => c.paiementIds)).toEqual([['p1'], ['p3']])
  })
})

describe('les bordereaux de télétransmission fictifs de décembre (BOR4)', () => {
  it('sont ceux que l’outil écrit depuis l’export, à l’octet près', async () => {
    const lots = lotsDeLExport(new TextDecoder().decode(lire('paiements-assurance-maladie-2026-12.csv')))
    expect(Buffer.from(await pdfDesBordereaux(lots)).equals(Buffer.from(lire(FICHIER_DES_BORDEREAUX)))).toBe(true)
  })

  it('se lisent par BOR1 et s’agrègent par BOR2 : le facturé de décembre est ce que les paiements versent', async () => {
    const lu = await lireLeBordereauDeTeletransmission(new Blob([lire(FICHIER_DES_BORDEREAUX)]), ouvrirHorsNavigateur)
    expect(lu).toEqual({
      etat: 'lu',
      bordereaux: [
        { lot: 301, creeLe: '2026-12-01', securise: true, organisme: { code: '751', libelle: 'CPAM - DEMONSTRATION FICTIVE' }, nombreDeFactures: 8,
          totaux: { totalCentimes: 201737, caisseCentimes: 201737, mutuelleCentimes: 0, assureCentimes: 0 } },
        { lot: 302, creeLe: '2026-12-07', securise: true, organisme: { code: '751', libelle: 'CPAM - DEMONSTRATION FICTIVE' }, nombreDeFactures: 5,
          totaux: { totalCentimes: 231453, caisseCentimes: 224647, mutuelleCentimes: 6806, assureCentimes: 0 } },
      ],
    })
    if (lu.etat !== 'lu') return
    // Aucune cellule d'une ligne de facture ne sort de la lecture.
    expect(JSON.stringify(lu)).not.toMatch(/PATIENT|FICTIF \d|9000000|01\/01\/1900/)
    const facture = factureDesBordereaux(lu.bordereaux, { aujourdHui: SEANCE, regimesChoisis: [] })
    if (facture.etat !== 'pret') throw new Error(facture.etat === 'refuse' ? facture.raison : 'un régime reste à choisir')
    expect(facture.resume).toEqual({
      nombreDeLots: 2, nombreDeFactures: 13, premiereDate: '2026-12-01', derniereDate: '2026-12-07',
      obligatoireCentimes: 426384, complementaireCentimes: 6806, duCentimes: 433190,
    })
    expect(facture.identificationDesLots.nombre).toBe(2)
    expect(facture.agregats).toEqual(expect.arrayContaining([
      { date: '2026-12-01', part: 'obligatoire', regime: 1, caisse: 751, montantCentimes: 201737, nombreDeLots: 1, nombreDeFactures: 8 },
      { date: '2026-12-07', part: 'obligatoire', regime: 1, caisse: 751, montantCentimes: 224647, nombreDeLots: 1, nombreDeFactures: 5 },
      { date: '2026-12-07', part: 'complementaire', organismeComplementaire: 'non_dit', montantCentimes: 6806, nombreDeLots: 1, nombreDeFactures: 5 },
    ]))
    expect(facture.agregats).toHaveLength(3)
    // Chaque part facturée d'un lot est la part payée de la journée comptable trois jours après sa création.
    for (const p of PAIEMENTS_ATTENDUS) {
      const lot = new Date(`${p.date_journee_comptable}T12:00:00Z`); lot.setUTCDate(lot.getUTCDate() - 3)
      const a = facture.agregats.find((x) => x.date === lot.toISOString().slice(0, 10) && x.part === p.part)
      expect(a?.montantCentimes, `${p.date_journee_comptable} ${p.part}`).toBe(p.montant_centimes)
    }
  })

  it('ont la forme d’un bordereau : déposés comme une pièce, ils se refuseraient (BOR6)', async () => {
    const pages = await pagesDuPdf(new Blob([lire(FICHIER_DES_BORDEREAUX)]), ouvrirHorsNavigateur, { pagesMax: null })
    if (pages.etat !== 'lu') throw new Error(pages.raison)
    expect(porteLaFormeDUnBordereau(pages.pages)).toBe(true)
  })
})
