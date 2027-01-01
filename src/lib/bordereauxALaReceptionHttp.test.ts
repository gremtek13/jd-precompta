import { beforeAll, describe, expect, it } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { bordereauFictifEnPdf } from '../test/bordereauFictif'
import {
  BORDEREAUX_ECARTES_BAISSES, BORDEREAUX_ECARTES_LEVES, CONTRATS, jugerScenario, scenariosDesBordereauxBaisses,
  scenariosDesBordereauxLeves, SECONDE_DES_PDF, type ContratFonction, type Contexte, type PdfDesBordereaux,
} from '../test/contratsFonctions'
import { muter, prechauffer, sourceDe } from '../test/fonctionsEdge'

// LE BORDEREAU DE TÉLÉTRANSMISSION ÉCARTÉ À LA RÉCEPTION PAR E-MAIL, LES APPELS HTTP (BOR6, seconde partie ; BOR-Q9 (A)).
// receive-email n'écarte un bordereau que sous `BORDEREAUX_ECARTES_A_LA_RECEPTION`, LEVÉE le 22/11/2026 (la migration
// `pieces_jointes_ecartees_bordereau` en production, l'essai d'un vrai bordereau fait, BOR6R-Q1) : servie, un PDF qui a la forme
// d'un bordereau s'écarte avant le stockage et Textract, une facture et un PDF illisible partent comme avant ; baissée en
// mémoire — l'état d'avant, éprouvé tant que son code existe —, la fonction dépose tout PDF comme avant. Les PDF sont FICTIFS
// (pdf-lib). Les contrôles qui valent partout (ni secret ni valeur sensible au journal — les noms du bordereau fictif compris —,
// aucun hôte non déclaré) s'appliquent à chacun.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'receive-email')
  if (!c) throw new Error('aucun contrat pour receive-email')
  return c
})()
const servie = () => sourceDe('receive-email')
const baissee = () => muter(servie(), [[BORDEREAUX_ECARTES_LEVES, BORDEREAUX_ECARTES_BAISSES]])

async function factureFictive(): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.create()
  const police = await doc.embedFont(StandardFonts.Helvetica)
  const p = doc.addPage([595, 842])
  ;['FACTURE N° F-2026-0042', 'Fournitures Fictives SARL', 'Option : impression du bordereau de télétransmission 5,00', 'Total TTC 54,00']
    .forEach((l, i) => p.drawText(l, { x: 40, y: 800 - 14 * i, size: 9, font: police }))
  return new Uint8Array(await doc.save())
}

const pdf: PdfDesBordereaux = { bordereau: new Uint8Array(0), facture: new Uint8Array(0), illisible: new Uint8Array(0) }
beforeAll(async () => {
  pdf.bordereau = new Uint8Array(await bordereauFictifEnPdf({ pages: 2 }))
  pdf.facture = await factureFictive()
  // Un PDF qui ne se lit pas : sa signature, puis rien qui soit un objet.
  pdf.illisible = new Uint8Array(new TextEncoder().encode('%PDF-1.7\n%illisible du harnais\n'))
  prechauffer(servie())
  prechauffer(baissee())
})

describe('la constante de receive-email', () => {
  it('servie, la constante est levée, une fois exactement ; baissée en mémoire, rien d’autre ne change', () => {
    expect(servie().split(BORDEREAUX_ECARTES_LEVES)).toHaveLength(2)
    expect(servie().includes(BORDEREAUX_ECARTES_BAISSES)).toBe(false)
    expect(baissee().replace(BORDEREAUX_ECARTES_BAISSES, BORDEREAUX_ECARTES_LEVES)).toBe(servie())
  })

  it('baissée en mémoire : le scénario du bordereau écarté tombe — la constante baissée ne lit rien', async () => {
    expect(await jugerScenario(contrat, scenariosDesBordereauxLeves(pdf)[0], contexte, baissee())).not.toEqual([])
  })

  it('servie : le scénario de la constante baissée tombe — le bordereau ne se dépose plus', async () => {
    expect(await jugerScenario(contrat, scenariosDesBordereauxBaisses(pdf)[0], contexte, servie())).not.toEqual([])
  })
})

describe('receive-email servie (constante levée) : le bordereau écarté avant tout dépôt', () => {
  it('chaque scénario de la constante levée est joué ci-dessous', () => {
    expect(scenariosDesBordereauxLeves(pdf)).toHaveLength(13)
  })

  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])('scénario %i', async (i) => {
    const s = scenariosDesBordereauxLeves(pdf)[i]
    expect(await jugerScenario(contrat, s, contexte, servie()), s.nom).toEqual([])
  })
})

// RECEP2-Q1a (C), 14/12/2026 : un PDF à ses octets se dépose sous son vrai type et passe en lecture, quel que soit son nom.
describe('receive-email : le PDF renommé « .csv » (RECEP2-Q1a), les défauts plantés se voient', () => {
  const scenario = (nom: string) => {
    const s = scenariosDesBordereauxLeves(pdf).find((x) => x.nom.startsWith(nom))
    if (!s) throw new Error(`scénario introuvable : ${nom}`)
    return s
  }
  it.each([
    ['le type du nom', '  if (typeParSignature(debut) === "application/pdf") return "application/pdf"\n', ''],
    ['la lecture décidée par le nom', '      const releveSansLecture = type === "text/csv" || type === TYPE_D_UN_RELEVE_OFX_QIF\n',
      '      const releveSansLecture = nomFichier.toLowerCase().endsWith(".csv")\n'],
  ])('%s : les deux scénarios tombent', async (_q, avant, apres) => {
    const mutee = muter(servie(), [[avant, apres]])
    expect(mutee).not.toBe(servie())
    for (const nom of ['un PDF illisible renommé « .csv »', 'un bordereau numérisé (illisible sans lecture) renommé « .csv »']) {
      expect(await jugerScenario(contrat, scenario(nom), contexte, mutee), nom).not.toEqual([])
    }
  })
})

// SCEN-DEPOT-MAIL#1 (relecture adverse du 01/01/2027) : la seconde des PDF comptée en temps de lecture seulement, et commune.
describe('receive-email : la seconde de lecture des PDF (scen-depot-mail#1), les défauts plantés se voient', () => {
  const scenario = (suite: string) => {
    const s = scenariosDesBordereauxLeves(pdf).find((x) => x.nom === `${SECONDE_DES_PDF} — ${suite}`)
    if (!s) throw new Error(`scénario introuvable : ${suite}`)
    return s
  }
  const APRES_L_IMAGE = 'au-delà du plafond, après une image longue à télécharger : le bordereau écarté quand même'
  const APRES_LA_FACTURE = 'après une facture que la lecture met deux secondes à lire : le bordereau écarté quand même'
  const COMMUNE = 'la seconde reste commune : un premier PDF qui la prend toute, le second déposé comme avant'
  it.each([
    ['l’échéance d’horloge posée avant la boucle', [
      ['  let resteDesLecturesPdfMs = LECTURE_DES_PDF_MS\n', '  const finDesLecturesMs = performance.now() + LECTURE_DES_PDF_MS\n'],
      ['await formeDUnBordereauDansLePdf(bytes, debutDeLaLecture + resteDesLecturesPdfMs)', 'await formeDUnBordereauDansLePdf(bytes, finDesLecturesMs)'],
      ['        resteDesLecturesPdfMs -= performance.now() - debutDeLaLecture\n', ''],
    ], [APRES_L_IMAGE, APRES_LA_FACTURE]],
    ['une seconde entière pour chaque PDF', [['        resteDesLecturesPdfMs -= performance.now() - debutDeLaLecture\n', '']], [COMMUNE]],
  ] as const)('%s : ses scénarios tombent', async (_q, remplacements, noms) => {
    const mutee = muter(servie(), remplacements.map(([a, b]) => [a, b] as [string, string]))
    expect(mutee).not.toBe(servie())
    for (const nom of noms) expect(await jugerScenario(contrat, scenario(nom), contexte, mutee), nom).not.toEqual([])
  })
})

describe('receive-email, constante baissée en mémoire : l’état d’avant, rien ne change', () => {
  it('le bordereau se dépose comme avant', async () => {
    const s = scenariosDesBordereauxBaisses(pdf)[0]
    expect(await jugerScenario(contrat, s, contexte, baissee()), s.nom).toEqual([])
  })
})
