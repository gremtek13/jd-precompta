import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jouerScenario, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import {
  CLE_SECRETE, ID, PAGES_RENDUES_BAISSEES, PAGES_RENDUES_LEVEES, chargerFonction, decrire, depensesDe, mondeDeReference,
  muter, pagesRenduesLevees, prechauffer, requeteDe, sourceDe, type Monde,
} from '../test/fonctionsEdge'
import { EN_TETE_DU_DOSSIER_DE_LA_RECEPTION, PAGES_AU_PIRE_D_UN_PDF } from './pagesLuesALaReception'
import {
  FONCTION_DES_PAGES_RENDUES, PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE, PLAFOND_DES_PAGES_RENDUES_PAR_JOUR, REFUS_D_EMBLEE_DE_TEXTRACT,
} from './pagesRenduesAuRefusDEmblee'

// LA RÉSERVATION RENDUE D'UNE LECTURE QUE TEXTRACT REFUSE D'EMBLÉE (PAGES-Q3 (B), la préparée 67), en HTTP, sur la vraie source
// d'extract-piece, servie (la constante BAISSÉE : la migration n'est pas en base) et levée en mémoire (l'état d'après). Ce que ce
// fichier établit :
//   - servie, la constante est baissée, une fois, et le drapeau jumeau de l'application la redit ; baissée, un refus d'emblée garde
//     son pire, comme hier, et `rendre_des_pages` n'est jamais appelée ;
//   - levée, un PDF que StartDocumentTextDetection refuse sous l'une des trois erreurs du document, ou une image que
//     DetectDocumentText refuse, rend sa réservation sous la clé du service — le compte revient d'autant, les pages rendues
//     avancent —, la réponse et le journal disant l'erreur comme hier, le fichier temporaire retiré de S3 ;
//   - levée, tout le reste garde son pire : un travail FAILED, une erreur du sondage (la lecture a commencé), le débit, une panne ;
//     au plafond des pages rendues, la réservation se garde et le journal le dit ; un rendu refusé ne change rien à la réponse ; un
//     compte ne réserve ni ne rend rien ;
//   - levée, tout le contrat d'extract-piece passe, et la réception par e-mail rend ce qu'elle rendait ; une pièce jointe refusée
//     d'emblée se dépose sans lecture, sa réservation rendue ;
//   - deux défauts plantés prouvent que les épreuves voient : rendre sur toute erreur, et le refus non noté à l'appel qui ouvre la
//     lecture.

const contexte: Contexte = { entetesDuNavigateur: [] }
const contrat = (slug: string): ContratFonction => {
  const c = CONTRATS.find((x) => x.slug === slug)
  if (!c) throw new Error(`le contrat de ${slug} manque`)
  return c
}
const scenario = (c: ContratFonction, nom: string): Scenario => {
  const s = c.scenarios.find((x) => x.nom === nom)
  if (!s) throw new Error(`le scénario « ${nom} » manque au contrat de ${c.slug}`)
  return s
}
const FONCTIONS_SQL = ['reserver_des_pages', 'regler_des_pages', FONCTION_DES_PAGES_RENDUES]
const pagesRpc = (m: Monde) => m.journal.filter((e) => e.genre === 'rpc' && FONCTIONS_SQL.includes(e.nom)).map(decrire)
const journal = (m: Monde) => m.journaux.map((j) => j.texte)

const EXTRACT = contrat('extract-piece')
const RECEPTION = contrat('receive-email')
const servie = () => sourceDe('extract-piece')
const levee = () => pagesRenduesLevees(servie())
const receptionServie = () => sourceDe('receive-email')

beforeAll(() => { for (const s of [servie(), levee(), receptionServie()]) prechauffer(s) })

const PDF = new TextEncoder().encode('%PDF-1.4 document fictif du harnais')
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const D = ID.dossier
const RENDUE = "[extract-piece] document refusé d'emblée par Textract : sa réservation est rendue"

/** Le scénario, rejoué par la clé secrète de receive-email sur ces octets, avec le dossier de la réception. */
function parLaCle(s: Scenario, octets: Uint8Array<ArrayBuffer>): Scenario {
  return {
    ...s,
    requete: (slug) => requeteDe(slug, { corpsBrut: octets, apikey: CLE_SECRETE, entetes: { [EN_TETE_DU_DOSSIER_DE_LA_RECEPTION]: D } }),
  }
}

/** Textract lève sous ce nom à cette commande ; les autres commandes répondent comme le scénario les prépare. */
const refusA = (commande: string, nom: string) => (m: Monde) => {
  const lire = m.textract
  m.textract = (c, entree) => {
    if (c === commande) throw Object.assign(new Error('Request has invalid document fictif du harnais'), { name: nom })
    return lire?.(c, entree)
  }
}

const pdf = scenario(EXTRACT, 'un PDF : déposé sur S3, lu par Textract asynchrone, puis retiré de S3')
const image = scenario(EXTRACT, 'une image : Textract puis le modèle, et le tiers cité revient à l’écran')
const echec = scenario(EXTRACT, 'Textract échoue sur un PDF : 500 qui le dit, et le fichier temporaire est retiré quand même')

describe('la constante d’extract-piece et son jumeau de l’application', () => {
  it('servie, baissée, une fois exactement ; levée en mémoire, rien d’autre ne change ; le drapeau la redit', () => {
    expect(servie().split(PAGES_RENDUES_BAISSEES)).toHaveLength(2)
    expect(servie()).not.toContain(PAGES_RENDUES_LEVEES)
    expect(levee().replace(PAGES_RENDUES_LEVEES, PAGES_RENDUES_BAISSEES)).toBe(servie())
    expect(servie().includes(PAGES_RENDUES_LEVEES)).toBe(PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE)
  })

  it('le refus se note aux deux appels qui ouvrent une lecture, et à eux seuls, sans être relevé ; le rendu, dans le catch', () => {
    const source = servie()
    // Le nom, sa définition, sa doc et ses deux branchements : un regard à côté de l'attente, jamais `throw err` (erreursSupabase.test.ts).
    expect(source.match(/ouverture\.catch\(marquerLeRefusDEmblee\)/g)).toHaveLength(2)
    // Les deux appels partent sous la borne de la lecture (`appelDeLaLecture`, extract-piece-1#1) : le regard se pose sur la promesse
    // qu'elle rend, le rejet d'AWS tel quel (le même objet, noté par son identité), jamais sur sa traduction.
    expect(source).toContain('    const ouverture = appelDeLaLecture((signal) => textract.send(\n'
      + '      new StartDocumentTextDetectionCommand({ DocumentLocation: { S3Object: { Bucket: bucket, Name: key } } }), { abortSignal: signal },\n'
      + '    ), finLecture)\n    ouverture.catch(marquerLeRefusDEmblee)\n    const start = await ouverture\n')
    expect(source).toContain('      const ouverture = appelDeLaLecture((signal) => textract.send(new DetectDocumentTextCommand({ Document: { Bytes: fileBytes } }), { abortSignal: signal }), finLecture)\n'
      + '      ouverture.catch(marquerLeRefusDEmblee)\n      return (await ouverture).Blocks ?? []\n')
    expect(source.match(/new DetectDocumentTextCommand\(/g)).toHaveLength(1)
    expect(source.match(/new StartDocumentTextDetectionCommand\(/g)).toHaveLength(1)
    for (const ligne of source.split('\n').filter((l) => l.includes('GetDocumentTextDetectionCommand('))) {
      expect(ligne).not.toContain('marquerLeRefusDEmblee')
    }
    const gestionnaire = source.slice(source.indexOf('Deno.serve('))
    expect(gestionnaire.indexOf('rendreAuRefusDEmblee = (err) =>')).toBeLessThan(gestionnaire.indexOf('const blocks = isPdf(fileBytes)'))
    expect(gestionnaire.indexOf('await reglerLesPagesDeLaReception(')).toBeGreaterThan(gestionnaire.indexOf('const blocks = isPdf(fileBytes)'))
    // Le rendu reçoit le rejet tel que l'appel l'a levé (`levee`), avant sa traduction : le refus noté l'est par son identité.
    const leCatch = gestionnaire.slice(gestionnaire.lastIndexOf('} catch (levee) {'))
    expect(leCatch.indexOf('if (rendreAuRefusDEmblee) await rendreAuRefusDEmblee(levee)')).toBeGreaterThan(0)
    expect(leCatch.indexOf('if (rendreAuRefusDEmblee) await rendreAuRefusDEmblee(levee)')).toBeLessThan(leCatch.indexOf('const err = levee instanceof AppelSansReponse'))
    expect(leCatch.indexOf('if (rendreAuRefusDEmblee) await rendreAuRefusDEmblee(levee)')).toBeLessThan(leCatch.indexOf('return json('))
  })
})

describe('extract-piece, baissée (servie)', () => {
  it('un PDF refusé d’emblée garde son pire, comme hier : aucun rendu', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, {
      source: servie(), apres: refusA('StartDocumentTextDetection', 'BadDocumentException'),
    })
    expect(r.statut).toBe(500)
    expect(pagesRpc(monde)).toEqual(['rpc reserver_des_pages (service)'])
    expect(monde.pagesDuJour).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
    expect(monde.pagesRenduesDuJour).toEqual({})
  })
})

describe('extract-piece, levée', () => {
  it('les trois erreurs du document, au démarrage d’un PDF : la réservation rendue, le fichier temporaire retiré, la réponse d’hier', async () => {
    for (const nom of REFUS_D_EMBLEE_DE_TEXTRACT) {
      const hier = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, { source: servie(), apres: refusA('StartDocumentTextDetection', nom) })
      const { monde, r } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, {
        source: levee(), apres: refusA('StartDocumentTextDetection', nom),
      })
      expect(r.statut, nom).toBe(500)
      expect(r.json, nom).toEqual(hier.r.json)
      expect(String((r.json as { error: string }).error), nom).toContain(`(${nom})`)
      expect(pagesRpc(monde), nom).toEqual(['rpc reserver_des_pages (service)', 'rpc rendre_des_pages (service)'])
      expect(monde.pagesDuJour, nom).toEqual({ [D]: 0 })
      expect(monde.pagesRenduesDuJour, nom).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
      expect(depensesDe(monde.journal).map(decrire), nom).toContain('AWS s3 DeleteObject')
      expect(journal(monde), nom).toContain(RENDUE)
      expect(journal(monde), nom).toContain(`[extract-piece] lecture interrompue (${nom})`)
    }
  })

  it('une image que DetectDocumentText refuse : sa page rendue', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(image, PNG), contexte, {
      source: levee(), apres: refusA('DetectDocumentText', 'UnsupportedDocumentException'),
    })
    expect(r.statut).toBe(500)
    expect(monde.pagesDuJour).toEqual({ [D]: 0 })
    expect(monde.pagesRenduesDuJour).toEqual({ [D]: 1 })
  })

  it('un travail lancé puis FAILED garde son pire : la lecture avait commencé', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(echec, PDF), contexte, { source: levee() })
    expect(r.statut).toBe(500)
    expect(pagesRpc(monde)).toEqual(['rpc reserver_des_pages (service)'])
    expect(monde.pagesDuJour).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
    expect(monde.pagesRenduesDuJour).toEqual({})
  })

  it('le débit, une panne, ou une erreur du sondage — même sous le nom d’un refus du document — gardent le pire', async () => {
    const cas: [string, string][] = [
      ['StartDocumentTextDetection', 'ThrottlingException'], ['StartDocumentTextDetection', 'LimitExceededException'],
      ['StartDocumentTextDetection', 'ProvisionedThroughputExceededException'], ['StartDocumentTextDetection', 'InternalServerError'],
      ['StartDocumentTextDetection', 'InvalidS3ObjectException'], ['GetDocumentTextDetection', 'BadDocumentException'],
      ['GetDocumentTextDetection', 'ThrottlingException'],
    ]
    for (const [commande, nom] of cas) {
      const { monde, r } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, { source: levee(), apres: refusA(commande, nom) })
      expect(r.statut, `${commande} ${nom}`).toBe(500)
      expect(pagesRpc(monde), `${commande} ${nom}`).toEqual(['rpc reserver_des_pages (service)'])
      expect(monde.pagesDuJour, `${commande} ${nom}`).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
    }
    const image = await jouerScenario(EXTRACT, parLaCle(scenario(EXTRACT, 'une image : Textract puis le modèle, et le tiers cité revient à l’écran'), PNG),
      contexte, { source: levee(), apres: refusA('DetectDocumentText', 'ThrottlingException') })
    expect(image.monde.pagesDuJour).toEqual({ [D]: 1 })
    expect(image.monde.pagesRenduesDuJour).toEqual({})
  })

  it('le plafond des pages rendues : rendu jusqu’à lui, gardé au-delà, et le journal le dit', async () => {
    const aLaBorne = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, {
      source: levee(),
      apres: (m) => { refusA('StartDocumentTextDetection', 'BadDocumentException')(m); m.pagesRenduesDuJour[D] = PLAFOND_DES_PAGES_RENDUES_PAR_JOUR - PAGES_AU_PIRE_D_UN_PDF },
    })
    expect(aLaBorne.monde.pagesRenduesDuJour).toEqual({ [D]: PLAFOND_DES_PAGES_RENDUES_PAR_JOUR })
    expect(aLaBorne.monde.pagesDuJour).toEqual({ [D]: 0 })
    const auDela = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, {
      source: levee(),
      apres: (m) => { refusA('StartDocumentTextDetection', 'BadDocumentException')(m); m.pagesRenduesDuJour[D] = PLAFOND_DES_PAGES_RENDUES_PAR_JOUR - PAGES_AU_PIRE_D_UN_PDF + 1 },
    })
    expect(auDela.r.statut).toBe(500)
    expect(auDela.monde.pagesDuJour).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
    expect(auDela.monde.pagesRenduesDuJour).toEqual({ [D]: PLAFOND_DES_PAGES_RENDUES_PAR_JOUR - PAGES_AU_PIRE_D_UN_PDF + 1 })
    expect(journal(auDela.monde)).toContain('[extract-piece] plafond des pages rendues atteint : le pire du refus d\'emblée reste compté')
  })

  it('un rendu refusé ne change rien à la réponse : le pire reste compté, et le journal ne dit que le code', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, {
      source: levee(),
      apres: (m) => {
        refusA('StartDocumentTextDetection', 'BadDocumentException')(m)
        m.pannes.push({ rpc: 'rendre_des_pages', erreur: { message: 'délai dépassé', code: '57014' } })
      },
    })
    expect(r.statut).toBe(500)
    expect(monde.pagesDuJour).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
    expect(journal(monde)).toContain('[extract-piece] réservation d\'un refus d\'emblée non rendue (code 57014) : le pire reste compté')
  })

  it('un compte ne réserve ni ne rend rien', async () => {
    const enCompte: Scenario = { ...pdf, requete: (slug) => requeteDe(slug, { personne: 'chef', corpsBrut: PDF }) }
    const { monde, r } = await jouerScenario(EXTRACT, enCompte, contexte, {
      source: levee(), apres: refusA('StartDocumentTextDetection', 'BadDocumentException'),
    })
    expect(r.statut).toBe(500)
    expect(pagesRpc(monde)).toEqual([])
    expect(monde.pagesRenduesDuJour).toEqual({})
  })

  it('tout le contrat d’extract-piece passe, levée', async () => {
    const fautes: string[] = []
    for (const s of EXTRACT.scenarios) for (const f of await jugerScenario(EXTRACT, s, contexte, levee())) fautes.push(`${s.nom} — ${f}`)
    expect(fautes).toEqual([])
  })

  it('un défaut planté : rendre sur toute erreur — le travail FAILED rendrait son pire', async () => {
    const plante = muter(levee(), [['|| !refusDEmblee.has(err)) return', ') return']])
    const { monde } = await jouerScenario(EXTRACT, parLaCle(echec, PDF), contexte, { source: plante })
    expect(monde.pagesDuJour).toEqual({ [D]: 0 })
  })

  it('un défaut planté : le refus non noté au démarrage — le PDF refusé garderait son pire', async () => {
    const plante = muter(levee(), [['    ouverture.catch(marquerLeRefusDEmblee)\n    const start = await ouverture\n', '    const start = await ouverture\n']])
    const { monde } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, {
      source: plante, apres: refusA('StartDocumentTextDetection', 'BadDocumentException'),
    })
    expect(monde.pagesDuJour).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
  })

  it('un défaut planté : le refus non noté à la lecture d’une image — l’image refusée garderait sa page', async () => {
    const plante = muter(levee(), [['      ouverture.catch(marquerLeRefusDEmblee)\n      return (await ouverture).Blocks ?? []\n', '      return (await ouverture).Blocks ?? []\n']])
    const { monde } = await jouerScenario(EXTRACT, parLaCle(image, PNG), contexte, {
      source: plante, apres: refusA('DetectDocumentText', 'UnsupportedDocumentException'),
    })
    expect(monde.pagesDuJour).toEqual({ [D]: 1 })
    expect(monde.pagesRenduesDuJour).toEqual({})
  })

  it('un défaut planté : le rendu oublié dans le catch — le PDF refusé garderait son pire', async () => {
    const plante = muter(levee(), [['    if (rendreAuRefusDEmblee) await rendreAuRefusDEmblee(levee)\n', '']])
    const { monde } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, {
      source: plante, apres: refusA('StartDocumentTextDetection', 'BadDocumentException'),
    })
    expect(monde.pagesDuJour).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
  })
})

describe('receive-email devant extract-piece levée', () => {
  const deposee = scenario(RECEPTION, 'une pièce jointe : lue par la vraie extract-piece — clé secrète en `apikey`, rien en porteur — puis posée « à valider »')

  /** Une réception jouée avec la receive-email servie et cette extract-piece. */
  async function recevoir(s: Scenario, extract: string, apres?: (m: Monde) => void) {
    const monde = mondeDeReference()
    s.preparer?.(monde, (slug) => chargerFonction(slug, monde, slug === 'extract-piece' ? { source: extract } : {}))
    apres?.(monde)
    const fonction = chargerFonction('receive-email', monde, { source: receptionServie() })
    if (s.dejaRecue) {
      await fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })
      monde.journal.length = 0
    }
    const r = await fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })
    return { monde, r }
  }

  // Chaque scénario du contrat de receive-email joué deux fois (une centaine, dont deux pièces jointes de 20 Mio) : deux secondes
  // seul, au-delà des 5 000 ms d'un test sous la charge de la suite entière. Le calcul se paie ici, sous un délai à lui ; le test
  // ne fait que lire les écarts (CLAUDE.md, « Tests » : jamais en relevant le délai d'un test).
  let ecarts: string[] | null = null
  let scenariosJoues = 0
  beforeAll(async () => {
    const trouves: string[] = []
    for (const s of RECEPTION.scenarios) {
      const hier = await recevoir(s, servie())
      const apres = await recevoir(s, levee())
      if (apres.r.statut !== hier.r.statut) trouves.push(`${s.nom} — statut ${apres.r.statut} au lieu de ${hier.r.statut}`)
      const avant = JSON.stringify(depensesDe(hier.monde.journal).map(decrire))
      const maintenant = JSON.stringify(depensesDe(apres.monde.journal).map(decrire))
      if (maintenant !== avant) trouves.push(`${s.nom} — dépenses ${maintenant} au lieu de ${avant}`)
      scenariosJoues++
    }
    ecarts = trouves
  }, 120_000)

  it('chaque réception rend son statut et ses dépenses de la servie', () => {
    expect(scenariosJoues).toBe(RECEPTION.scenarios.length)
    expect(ecarts).toEqual([])
  })

  it('une pièce jointe (une image) refusée d’emblée : déposée sans lecture, sa réservation rendue', async () => {
    const { monde, r } = await recevoir(deposee, levee(), refusA('DetectDocumentText', 'BadDocumentException'))
    expect(r.statut).toBe(200)
    expect(monde.base.pieces ?? []).toHaveLength(1)
    expect(journal(monde)).toContain('[receive-email] extract-piece a répondu 500 : pièce jointe déposée sans lecture')
    expect(Object.values(monde.pagesRenduesDuJour)).toEqual([1])
    expect(Object.values(monde.pagesDuJour)).toEqual([0])
  })
})
