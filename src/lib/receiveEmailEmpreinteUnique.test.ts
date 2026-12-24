import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, EMPREINTE_AUTRE_UNIQUE, EMPREINTE_DEUX_IDENTIQUES, EMPREINTE_EN_COURSE_DOCUMENT, EMPREINTE_EN_COURSE_PIECE,
  jouerScenario, jugerScenario, reservationsAchevees, type Contexte, type ContratFonction, type Scenario,
} from '../test/contratsFonctions'
import { HOTE_PROJET, decrire, depensesDe, fuitesDans, muter, prechauffer, sourceDe, type Monde } from '../test/fonctionsEdge'
import { EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE } from './empreinteUniqueAuDossier'

// LA RÉCEPTION PAR E-MAIL DEVANT LA PRÉPARÉE 72 (COURSES-BASE-Q1 (A), 24/12/2026), en HTTP, sur la vraie source de receive-email,
// servie (sa constante BAISSÉE : le contrat de edgeFunctionsHttp.test.ts la joue, quatre scénarios de la 72 compris, la réception
// d'hier) et levée en mémoire (l'état d'après). Ce que ce fichier établit, levée :
//   - le même fichier arrivé au dossier pendant la lecture (le 23505 de `pieces_empreinte_unique_au_dossier`, sous la contrainte
//     tenue par le faux PostgREST) : ni perte ni consignation — le fichier déposé retiré, la réservation achevée, un doublon compté
//     au journal, sans l'empreinte ni le dossier que le `details` recopie ; le rejeu de Resend rend 200 sans rien refaire ;
//   - de même pour un document (`documents_divers_empreinte_unique_au_dossier`), et quand le retrait du fichier est refusé (le reste
//     compté, rien de consigné) ;
//   - tout autre 23505 (`pieces_flux_unique`) garde son sort d'hier, et tout le reste du contrat passe à l'identique ;
//   - un défaut planté — le 23505 reconnu à son code seul — est vu.

const contexte: Contexte = { entetesDuNavigateur: [] }
const RECEPTION: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'receive-email')
  if (!c) throw new Error('le contrat de receive-email manque')
  return c
})()
const scenario = (nom: string): Scenario => {
  const s = RECEPTION.scenarios.find((x) => x.nom === nom)
  if (!s) throw new Error(`le scénario « ${nom} » manque au contrat de receive-email`)
  return s
}

const BAISSEE = 'const EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE = false'
const LEVEE = 'const EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE = true'
const servie = () => sourceDe('receive-email')
const levee = () => muter(servie(), [[BAISSEE, LEVEE]])
// Le défaut que la règle refuse : le 23505 reconnu à son code, sans le nom de la contrainte.
const parLeCodeSeul = () => muter(levee(), [[
  "  return code === '23505' && typeof message === 'string' && AU_NOM_D_UNE_CONTRAINTE.test(message)\n",
  "  return code === '23505' && typeof message === 'string'\n",
]])

beforeAll(() => { for (const s of [servie(), levee(), parLeCodeSeul()]) prechauffer(s) })

const PIECE = scenario(EMPREINTE_EN_COURSE_PIECE)
const DOCUMENT = scenario(EMPREINTE_EN_COURSE_DOCUMENT)
const AUTRE = scenario(EMPREINTE_AUTRE_UNIQUE)
const DEUX = scenario(EMPREINTE_DEUX_IDENTIQUES)
const NOMS_DE_LA_72 = [EMPREINTE_EN_COURSE_PIECE, EMPREINTE_EN_COURSE_DOCUMENT]

const journal = (m: Monde) => m.journaux.map((j) => j.texte)
const consignees = (m: Monde) => (m.base.pieces_jointes_ecartees ?? []).length
const fuites = (m: Monde, texte: string) => [...fuitesDans(texte, m, true), ...m.journaux.flatMap((j) => fuitesDans(j.texte, m, true))]
const DEJA_AU_DOSSIER = "[receive-email] 1 pièce(s) jointe(s) de l'e-mail courriel-du-harnais déjà au dossier, vue(s) par la base à l'insertion"
const LECTURE = ['Resend piece-jointe', 'réseau GET pieces-jointes.resend.invalid/pj-0']

describe('la constante et ses jumelles', () => {
  it('servie, baissée, une fois exactement ; levée en mémoire, rien d’autre ne change ; égale au drapeau et à plateforme-agreee', () => {
    expect(servie().split(BAISSEE)).toHaveLength(2)
    expect(servie()).not.toContain(LEVEE)
    expect(levee().replace(LEVEE, BAISSEE)).toBe(servie())
    expect(servie().includes(LEVEE)).toBe(EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE)
    const plateforme = readFileSync(new URL('../../supabase/functions/plateforme-agreee/index.ts', import.meta.url), 'utf8')
    expect(plateforme.includes(LEVEE)).toBe(EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE)
    // La seule lecture de la règle, à l'insertion, sous la constante.
    expect(servie().match(/estLeDoublonDeLEmpreinte\(insertError, EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE\)/g)).toHaveLength(1)
    expect(servie().match(/estLeDoublonDeLEmpreinte\(/g)).toHaveLength(2)
  })
})

describe('receive-email levée devant la préparée 72', () => {
  it('le même fichier arrivé au dossier pendant la lecture : retiré, rien de consigné, la réservation achevée, un doublon compté', async () => {
    const { monde, r, fonction } = await jouerScenario(RECEPTION, PIECE, contexte, { source: levee() })
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([
      ...LECTURE, `réseau POST ${HOTE_PROJET}/functions/v1/extract-piece`, 'AWS textract DetectDocumentText', 'modèle',
      'stockage upload pieces', 'écriture insert pieces', 'stockage remove pieces',
    ])
    expect(consignees(monde)).toBe(0)
    expect(monde.fichiers.size).toBe(0)
    expect((monde.base.pieces ?? []).length).toBe(1)
    expect(reservationsAchevees(monde, { 'pj-0': true })).toEqual([])
    expect(journal(monde)).toContain('Pièce jointe déjà présente (la base a vu son empreinte au dossier), ignorée: pj-0')
    expect(journal(monde)).toContain(DEJA_AU_DOSSIER)
    expect(journal(monde).some((t) => t.startsWith('Insertion échouée'))).toBe(false)
    expect(journal(monde).some((t) => t.includes('fichier laissé'))).toBe(false)
    expect(fuites(monde, r.texte)).toEqual([])
    // Le rejeu de Resend (la réponse perdue, ou le même e-mail renvoyé) : la réservation achevée, rien de refait — ni Resend, ni
    // Textract, ni dépôt.
    monde.journal.length = 0
    const rejeu = await fonction.appeler(PIECE.requete('receive-email', contexte), {})
    expect(rejeu.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
  })

  it('baissée (servie), le même fichier : consigné en dépôt échoué, la réservation à reprendre — la règle d’hier', async () => {
    const { monde, r } = await jouerScenario(RECEPTION, PIECE, contexte, { source: servie() })
    expect(r.statut).toBe(200)
    expect(consignees(monde)).toBe(1)
    expect(reservationsAchevees(monde, { 'pj-0': false })).toEqual([])
    expect(journal(monde)).not.toContain(DEJA_AU_DOSSIER)
  })

  it('un document : retiré, rien de consigné, la réservation achevée, aucune lecture', async () => {
    const { monde, r } = await jouerScenario(RECEPTION, DOCUMENT, contexte, { source: levee() })
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([...LECTURE, 'stockage upload pieces', 'écriture insert documents_divers', 'stockage remove pieces'])
    expect(consignees(monde)).toBe(0)
    expect(monde.fichiers.size).toBe(0)
    expect(reservationsAchevees(monde, { 'pj-0': true })).toEqual([])
    expect(journal(monde)).toContain(DEJA_AU_DOSSIER)
    expect(fuites(monde, r.texte)).toEqual([])
  })

  it('le retrait du fichier refusé : le reste compté au journal, sans chemin, et rien de consigné — la pièce jointe n’est pas perdue', async () => {
    const { monde, r } = await jouerScenario(RECEPTION, PIECE, contexte, {
      source: levee(), apres: (m) => { m.pannes.push({ stockage: 'remove', erreur: { message: 'Le seau ne répond pas', status: 503 } }) },
    })
    expect(r.statut).toBe(200)
    expect(consignees(monde)).toBe(0)
    expect(monde.fichiers.size).toBe(1)
    expect(journal(monde)).toContain('[receive-email] 1 fichier laissé dans le stockage sans pièce qui le désigne, la pièce jointe déjà au dossier (retrait refusé) : pj-0')
    expect(reservationsAchevees(monde, { 'pj-0': true })).toEqual([])
    expect(fuites(monde, r.texte)).toEqual([])
  })

  it('un autre 23505 (`pieces_flux_unique`) : consigné en dépôt échoué, comme la constante baissée', async () => {
    const { monde, r } = await jouerScenario(RECEPTION, AUTRE, contexte, { source: levee() })
    expect(r.statut).toBe(200)
    expect(consignees(monde)).toBe(1)
    expect(journal(monde)).not.toContain(DEJA_AU_DOSSIER)
  })

  it('deux pièces jointes identiques : une lecture, une pièce, rien de consigné (la relecture, sans la base)', async () => {
    expect(await jugerScenario(RECEPTION, DEUX, contexte, levee())).toEqual([])
  })

  it('tout le reste du contrat de receive-email passe, levée — ses statuts, dépenses et jugements d’hier', async () => {
    const fautes: string[] = []
    let joues = 0
    for (const s of RECEPTION.scenarios) {
      // Les rejeux (`dejaRecue`) se jouent sur la réservation baissée (edgeFunctionsHttp.test.ts) : hors de ce fichier.
      if (NOMS_DE_LA_72.includes(s.nom) || s.dejaRecue) continue
      for (const f of await jugerScenario(RECEPTION, s, contexte, levee())) fautes.push(`${s.nom} — ${f}`)
      joues++
    }
    expect(joues).toBeGreaterThan(90)
    expect(fautes).toEqual([])
  }, 120_000)

  it('un défaut planté : le 23505 reconnu à son code seul — l’autre contrainte passerait pour un doublon, la pièce jointe tue', async () => {
    const { monde } = await jouerScenario(RECEPTION, AUTRE, contexte, { source: parLeCodeSeul() })
    expect(consignees(monde)).toBe(0)
    expect(journal(monde)).toContain(DEJA_AU_DOSSIER)
  })
})
