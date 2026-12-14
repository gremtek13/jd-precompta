import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jouerScenario, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import {
  CLE_SECRETE, HOTE_PROJET, ID, chargerFonction, decrire, depensesDe, mondeDeReference, muter, prechauffer, requeteDe, sourceDe,
  type Monde,
} from '../test/fonctionsEdge'
import {
  CODE_DU_PLAFOND_DES_PAGES, EN_TETE_DU_DOSSIER_DE_LA_RECEPTION, PAGES_AU_PIRE_D_UN_PDF, PAGES_LUES_A_LA_RECEPTION_EN_BASE,
  PLAFOND_DES_PAGES_PAR_JOUR,
} from './pagesLuesALaReception'

// LES PAGES LUES À LA RÉCEPTION (EXTRACT-PAGES-Q1 (B), la préparée 53), en HTTP, sur la vraie source d'extract-piece et de
// receive-email, servies (les constantes BAISSÉES jusqu'à la migration) et levées en mémoire. Ce que ce fichier établit :
//   - servies, les deux constantes sont baissées, une fois, et le drapeau jumeau de l'application les redit ; baissées, ni
//     réservation ni règlement, et receive-email n'envoie pas l'en-tête du dossier ;
//   - levée, tout le contrat d'extract-piece passe encore, hors de la lecture par la clé secrète sans dossier — refusée, et c'est
//     voulu ; avec son dossier, elle passe ;
//   - levée, une lecture par la clé secrète réserve le pire de ses pages (3 000 pour un PDF, une pour une image) sous la clé du
//     service, avant tout client AWS, et le règle aux blocs `PAGE` que Textract rend, avant le refus d'un bordereau ; au plafond,
//     429 sous son code sans rien dépenser ; sous le plafond, la lecture passe, et le compte ne dépasse jamais le plafond plus un
//     document ; un compteur qui ne répond pas, 503 ; sans dossier lisible, 400 ; une lecture qui échoue, ou dont Textract ne rend
//     pas les pages, garde son pire ; un règlement refusé ne retient pas la lecture ; un compte ne réserve rien ;
//   - levée, receive-email dit le dossier de la pièce jointe à extract-piece ; les deux levées, la réception rend ce qu'elle
//     rendait, et au plafond la pièce jointe se dépose sans lecture.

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
const FONCTIONS_SQL = ['reserver_des_pages', 'regler_des_pages']
const pagesRpc = (m: Monde) => m.journal.filter((e) => e.genre === 'rpc' && FONCTIONS_SQL.includes(e.nom)).map(decrire)

const BAISSEE = 'const PAGES_LUES_A_LA_RECEPTION_EN_BASE = false'
const LEVEE = 'const PAGES_LUES_A_LA_RECEPTION_EN_BASE = true'
const EXTRACT = contrat('extract-piece')
const RECEPTION = contrat('receive-email')
const extractServie = () => sourceDe('extract-piece')
const extractLevee = () => muter(extractServie(), [[BAISSEE, LEVEE]])
const receptionServie = () => sourceDe('receive-email')
const receptionLevee = () => muter(receptionServie(), [[BAISSEE, LEVEE]])

beforeAll(() => { for (const s of [extractServie(), extractLevee(), receptionServie(), receptionLevee()]) prechauffer(s) })

// Les octets du harnais : un PDF et une image PNG, tels que les juge extract-piece (leurs premiers octets).
const PDF = new TextEncoder().encode('%PDF-1.4 document fictif du harnais')
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])

/** Le scénario, rejoué par la clé secrète de receive-email sur ces octets, avec (ou sans) le dossier de la réception. */
function parLaCle(s: Scenario, octets: Uint8Array<ArrayBuffer>, dossier: string | null = ID.dossier): Scenario {
  return {
    ...s,
    requete: (slug) => requeteDe(slug, {
      corpsBrut: octets, apikey: CLE_SECRETE, entetes: dossier === null ? {} : { [EN_TETE_DU_DOSSIER_DE_LA_RECEPTION]: dossier },
    }),
  }
}

/** Textract rend aussi `n` blocs `PAGE`, un par page lue (la documentation d'AWS : « one or more PAGE blocks »). */
const avecPages = (n: number) => (m: Monde) => {
  const lire = m.textract
  if (!lire) throw new Error('le scénario ne prépare pas Textract')
  m.textract = (commande, entree) => {
    const rendu = lire(commande, entree) as { Blocks?: unknown[] }
    if (commande === 'StartDocumentTextDetection' || !rendu || typeof rendu !== 'object') return rendu
    return { ...rendu, Blocks: [...Array.from({ length: n }, (_v, i) => ({ BlockType: 'PAGE', Id: `page-${i}` })), ...(rendu.Blocks ?? [])] }
  }
}

describe('les constantes des deux fonctions et leur jumeau de l’application', () => {
  it('servies, baissées, une fois exactement ; levées en mémoire, rien d’autre ne change', () => {
    for (const source of [extractServie(), receptionServie()]) {
      expect(source.split(BAISSEE)).toHaveLength(2)
      expect(source).not.toContain(LEVEE)
    }
    expect(extractLevee().replace(LEVEE, BAISSEE)).toBe(extractServie())
    expect(receptionLevee().replace(LEVEE, BAISSEE)).toBe(receptionServie())
  })

  it('le drapeau de l’application redit les constantes servies', () => {
    expect(extractServie().includes(LEVEE)).toBe(PAGES_LUES_A_LA_RECEPTION_EN_BASE)
    expect(receptionServie().includes(LEVEE)).toBe(PAGES_LUES_A_LA_RECEPTION_EN_BASE)
  })

  it('la réservation après le corps jugé et le plafond d’un compte, avant tout client AWS ; le règlement avant le refus d’un bordereau', () => {
    const gestionnaire = extractServie().slice(extractServie().indexOf('Deno.serve('))
    const reservation = gestionnaire.indexOf('await reserverLesPagesDeLaReception(')
    expect(reservation).toBeGreaterThan(gestionnaire.indexOf('if (!formatLisibleParTextract(fileBytes)) {'))
    expect(reservation).toBeGreaterThan(gestionnaire.indexOf('refusDuPlafondDesLectures('))
    expect(reservation).toBeLessThan(gestionnaire.indexOf('new TextractClient('))
    const reglement = gestionnaire.indexOf('await reglerLesPagesDeLaReception(')
    expect(reglement).toBeGreaterThan(gestionnaire.indexOf('const blocks = isPdf(fileBytes)'))
    expect(reglement).toBeLessThan(gestionnaire.indexOf('if (porteLaFormeDUnBordereau([{ lignes }])) {'))
  })
})

describe('extract-piece', () => {
  const pdf = scenario(EXTRACT, 'un PDF : déposé sur S3, lu par Textract asynchrone, puis retiré de S3')
  const image = scenario(EXTRACT, 'une image : Textract puis le modèle, et le tiers cité revient à l’écran')
  const echec = scenario(EXTRACT, 'Textract échoue sur un PDF : 500 qui le dit, et le fichier temporaire est retiré quand même')
  const bordereau = scenario(EXTRACT, 'un PDF numérisé d’un bordereau (lu par la clé secrète de receive-email) : S3 et Textract, le fichier retiré de S3, aucun modèle')
  const D = ID.dossier

  it('baissée (servie) : la lecture d’hier par la clé, l’en-tête non lu, aucun compteur', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, { source: extractServie(), apres: avecPages(2) })
    expect(r.statut).toBe(200)
    expect(pagesRpc(monde)).toEqual([])
    expect(monde.pagesDuJour).toEqual({})
  })

  // La lecture par la clé secrète SANS dossier se refuse, levée : c'est la règle (une extract-piece levée ne lit pour la réception
  // que ce qu'elle peut compter). Un seul scénario du contrat la fait avec un corps lisible ; avec son dossier, il passe.
  const SANS_DOSSIER = [bordereau.nom]
  it('levée : tout le contrat passe encore, hors de la lecture par la clé sans dossier, qui passe avec le sien', async () => {
    const source = extractLevee()
    const fautes: string[] = []
    for (const s of EXTRACT.scenarios.filter((x) => !SANS_DOSSIER.includes(x.nom))) {
      for (const f of await jugerScenario(EXTRACT, s, contexte, source)) fautes.push(`${s.nom} — ${f}`)
    }
    for (const f of await jugerScenario(EXTRACT, parLaCle(bordereau, PDF), contexte, source)) fautes.push(`${bordereau.nom} (avec son dossier) — ${f}`)
    expect(fautes).toEqual([])
    const { r } = await jouerScenario(EXTRACT, bordereau, contexte, { source })
    expect(r.statut).toBe(400)
  })

  it('levée : un PDF réserve 3 000 pages sous la clé du service avant AWS, puis se règle aux deux pages rendues', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, { source: extractLevee(), apres: avecPages(2) })
    expect(r.statut).toBe(200)
    expect(pagesRpc(monde)).toEqual(['rpc reserver_des_pages (service)', 'rpc regler_des_pages (service)'])
    // La réservation avant tout client AWS ; le règlement après la dernière demande à Textract, avant le modèle.
    const ordre = monde.journal.filter((e) => (e.genre === 'rpc' && FONCTIONS_SQL.includes(e.nom)) || e.genre === 'client-aws' || e.genre === 'aws'
      || e.genre === 'modele').map(decrire)
    expect(ordre[0]).toBe('rpc reserver_des_pages (service)')
    const reglement = ordre.indexOf('rpc regler_des_pages (service)')
    expect(reglement).toBeGreaterThan(ordre.findLastIndex((d) => d.startsWith('AWS textract ')))
    expect(reglement).toBeLessThan(ordre.indexOf('modèle'))
    expect(monde.pagesDuJour).toEqual({ [D]: 2 })
  })

  it('levée : une image réserve une page, qu’une page rendue laisse telle quelle — aucun règlement', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(image, PNG), contexte, { source: extractLevee(), apres: avecPages(1) })
    expect(r.statut).toBe(200)
    expect(pagesRpc(monde)).toEqual(['rpc reserver_des_pages (service)'])
    expect(monde.pagesDuJour).toEqual({ [D]: 1 })
  })

  it('levée : au plafond, 429 sous son code, sans rien dépenser ni créer de client AWS', async () => {
    const { monde, r, fonction } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, {
      source: extractLevee(), apres: (m) => { avecPages(2)(m); m.pagesDuJour[D] = PLAFOND_DES_PAGES_PAR_JOUR },
    })
    expect(r.statut).toBe(429)
    const corps = r.json as { error: string; code: string }
    expect(corps.code).toBe(CODE_DU_PLAFOND_DES_PAGES)
    expect(fonction.source).toContain(corps.error)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(monde.journal.some((e) => e.genre === 'client-aws')).toBe(false)
    expect(monde.pagesDuJour[D]).toBe(PLAFOND_DES_PAGES_PAR_JOUR)
    expect(monde.journaux.map((j) => j.texte)).toContain('[extract-piece] plafond des pages lues à la réception atteint : lecture refusée')
  })

  it('levée : une page sous le plafond, la lecture passe ; le compte ne dépasse jamais le plafond plus un document', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, {
      source: extractLevee(),
      apres: (m) => {
        m.pagesDuJour[D] = PLAFOND_DES_PAGES_PAR_JOUR - 1
        // La réservation tenue pendant la lecture : le pire entier, sous le plafond plus un document.
        const lire = m.textract
        m.textract = (commande, entree) => {
          expect(m.pagesDuJour[D]).toBe(PLAFOND_DES_PAGES_PAR_JOUR - 1 + PAGES_AU_PIRE_D_UN_PDF)
          return lire?.(commande, entree)
        }
        avecPages(2)(m)
      },
    })
    expect(r.statut).toBe(200)
    expect(monde.pagesDuJour[D]).toBe(PLAFOND_DES_PAGES_PAR_JOUR - 1 + 2)
    expect(monde.pagesDuJour[D]).toBeLessThan(PLAFOND_DES_PAGES_PAR_JOUR + PAGES_AU_PIRE_D_UN_PDF)
  })

  it('levée : le plafond d’un dossier ne retient pas un autre dossier', async () => {
    const { r, monde } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF, ID.dossierVoisin), contexte, {
      source: extractLevee(), apres: (m) => { avecPages(2)(m); m.pagesDuJour[D] = PLAFOND_DES_PAGES_PAR_JOUR },
    })
    expect(r.statut).toBe(200)
    expect(monde.pagesDuJour[ID.dossierVoisin]).toBe(2)
  })

  it('levée : un compteur qui ne répond pas, 503, sans rien dépenser — jamais une lecture à l’aveugle', async () => {
    const { monde, r, fonction } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, {
      source: extractLevee(), apres: (m) => { m.pannes.push({ rpc: 'reserver_des_pages', erreur: { message: 'délai dépassé', code: '57014' } }) },
    })
    expect(r.statut).toBe(503)
    expect(fonction.source).toContain((r.json as { error: string }).error)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(monde.journal.some((e) => e.genre === 'client-aws')).toBe(false)
    expect(monde.journaux.map((j) => j.texte)).toContain('[extract-piece] compteur des pages de la réception illisible (57014)')
  })

  it('levée : par la clé sans dossier, ou sous un dossier mal formé, 400 — ni compteur ni dépense', async () => {
    for (const dossier of [null, 'pas-un-dossier', `${ID.dossier}x`]) {
      const { monde, r, fonction } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF, dossier), contexte, { source: extractLevee() })
      expect(r.statut, String(dossier)).toBe(400)
      expect(fonction.source).toContain((r.json as { error: string }).error)
      expect(pagesRpc(monde), String(dossier)).toEqual([])
      expect(depensesDe(monde.journal).map(decrire), String(dossier)).toEqual([])
    }
  })

  it('levée : un compte ne réserve rien, même s’il présente l’en-tête — son plafond reste en documents', async () => {
    const enCompte: Scenario = {
      ...pdf,
      requete: (slug) => requeteDe(slug, { personne: 'chef', corpsBrut: PDF, entetes: { [EN_TETE_DU_DOSSIER_DE_LA_RECEPTION]: D } }),
    }
    const { monde, r } = await jouerScenario(EXTRACT, enCompte, contexte, { source: extractLevee(), apres: avecPages(2) })
    expect(r.statut).toBe(200)
    expect(pagesRpc(monde)).toEqual([])
    expect(monde.pagesDuJour).toEqual({})
  })

  it('levée : Textract échoue — la réservation garde son pire, rien ne se règle', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(echec, PDF), contexte, { source: extractLevee() })
    expect(r.statut).toBe(500)
    expect(pagesRpc(monde)).toEqual(['rpc reserver_des_pages (service)'])
    expect(monde.pagesDuJour).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
  })

  it('levée : Textract ne rend aucun bloc PAGE — le pire reste compté, et le journal le dit', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, { source: extractLevee() })
    expect(r.statut).toBe(200)
    expect(monde.pagesDuJour).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
    expect(monde.journaux.map((j) => j.texte)).toContain('[extract-piece] pages de la lecture non rendues par Textract : le pire reste compté')
  })

  it('levée : un règlement refusé ne retient pas la lecture ; le pire reste compté, et le journal ne dit que le code', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, {
      source: extractLevee(), apres: (m) => { avecPages(2)(m); m.pannes.push({ rpc: 'regler_des_pages', erreur: { message: 'délai dépassé', code: '57014' } }) },
    })
    expect(r.statut).toBe(200)
    expect(monde.pagesDuJour).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
    expect(monde.journaux.map((j) => j.texte))
      .toContain('[extract-piece] règlement des pages de la réception refusé (57014) : le pire reste compté')
  })

  it('levée : un bordereau lu par la clé — ses pages réglées avant le refus 422', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(bordereau, PDF), contexte, { source: extractLevee(), apres: avecPages(2) })
    expect(r.statut).toBe(422)
    expect(monde.pagesDuJour).toEqual({ [D]: 2 })
  })

  it('un défaut planté : le règlement après le refus d’un bordereau — le pire resterait compté', async () => {
    const ligne = '    if (pagesReservees) await reglerLesPagesDeLaReception(createClient(Deno.env.get("SUPABASE_URL")!, cleSecrete), pagesReservees, blocks)\n'
    const refus = '      return json({ error: REFUS_D_UN_BORDEREAU_LU, code: CODE_D_UN_BORDEREAU_LU }, 422)\n    }\n'
    const plante = muter(extractLevee(), [[ligne, ''], [refus, `${refus}${ligne}`]])
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(bordereau, PDF), contexte, { source: plante, apres: avecPages(2) })
    expect(r.statut).toBe(422)
    expect(monde.pagesDuJour).toEqual({ [D]: PAGES_AU_PIRE_D_UN_PDF })
  })

  it('un défaut planté : la réservation sans le pire d’un PDF — le compte passerait le plafond de plus d’un document', async () => {
    const plante = muter(extractLevee(), [['  const pire = isPdf(fichier) ? PAGES_AU_PIRE_D_UN_PDF : PAGES_AU_PIRE_D_UNE_IMAGE\n',
      '  const pire = PAGES_AU_PIRE_D_UNE_IMAGE\n']])
    const { monde } = await jouerScenario(EXTRACT, parLaCle(echec, PDF), contexte, { source: plante })
    expect(monde.pagesDuJour).toEqual({ [D]: 1 })
  })
})

describe('receive-email', () => {
  const deposee = scenario(RECEPTION, 'une pièce jointe : lue par la vraie extract-piece — clé secrète en `apikey`, rien en porteur — puis posée « à valider »')

  /** Une réception jouée avec ces deux sources, l'en-tête que receive-email présente à extract-piece noté. */
  async function recevoir(s: Scenario, sources: { reception: string; extract: string }, apres?: (m: Monde) => void) {
    const monde = mondeDeReference()
    s.preparer?.(monde, (slug) => chargerFonction(slug, monde, slug === 'extract-piece' ? { source: sources.extract } : {}))
    const projet = monde.hotes[HOTE_PROJET]
    const entetes: { dossier: string | null; apikey: string | null; autorisation: string | null }[] = []
    if (projet) {
      monde.hotes[HOTE_PROJET] = (requete) => {
        entetes.push({
          dossier: requete.headers.get(EN_TETE_DU_DOSSIER_DE_LA_RECEPTION),
          apikey: requete.headers.get('apikey'), autorisation: requete.headers.get('Authorization'),
        })
        return projet(requete)
      }
    }
    apres?.(monde)
    const fonction = chargerFonction('receive-email', monde, { source: sources.reception })
    if (s.dejaRecue) {
      await fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })
      monde.journal.length = 0
    }
    const r = await fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })
    return { monde, r, entetes }
  }

  it('baissée (servie) : l’appel d’hier, sans l’en-tête du dossier', async () => {
    const { r, entetes } = await recevoir(deposee, { reception: receptionServie(), extract: extractServie() })
    expect(r.statut).toBe(200)
    expect(entetes).toEqual([{ dossier: null, apikey: CLE_SECRETE, autorisation: null }])
  })

  it('levée : le dossier de la pièce jointe dit à extract-piece, la clé en `apikey`, rien en porteur — et une extract-piece baissée lit comme hier', async () => {
    const { monde, r, entetes } = await recevoir(deposee, { reception: receptionLevee(), extract: extractServie() })
    expect(r.statut).toBe(200)
    expect(entetes).toEqual([{ dossier: ID.dossier, apikey: CLE_SECRETE, autorisation: null }])
    expect(pagesRpc(monde)).toEqual([])
    expect((monde.base.pieces ?? []).length).toBe(1)
  })

  // Les rejeux à part, comme dans edgeLecturesDirectesEtReceptions.test.ts : depuis EDGE-Q2 (282), un rejeu ne refait rien, et le
  // contrat les juge sur la réception d'avant — ils se comparent plus bas, les deux constantes levées contre les deux baissées.
  it('levée : tout le contrat de receive-email passe encore devant une extract-piece baissée (l’ordre du déploiement), hors des rejeux', async () => {
    const source = receptionLevee()
    const fautes: string[] = []
    const rejeux = RECEPTION.scenarios.filter((s) => s.dejaRecue)
    expect(rejeux.length).toBeGreaterThanOrEqual(3)
    for (const s of RECEPTION.scenarios.filter((x) => !x.dejaRecue)) {
      for (const f of await jugerScenario(RECEPTION, s, contexte, source)) fautes.push(`${s.nom} — ${f}`)
    }
    expect(fautes).toEqual([])
  })

  it('les deux levées : chaque réception rend son statut et ses dépenses d’hier, ses pages comptées', async () => {
    const ecarts: string[] = []
    let comptees = 0
    for (const s of RECEPTION.scenarios) {
      const hier = await recevoir(s, { reception: receptionServie(), extract: extractServie() })
      const levees = await recevoir(s, { reception: receptionLevee(), extract: extractLevee() })
      if (levees.r.statut !== hier.r.statut) ecarts.push(`${s.nom} — statut ${levees.r.statut} au lieu de ${hier.r.statut}`)
      const avant = depensesDe(hier.monde.journal).map(decrire)
      const apres = depensesDe(levees.monde.journal).map(decrire)
      if (JSON.stringify(apres) !== JSON.stringify(avant)) ecarts.push(`${s.nom} — dépenses ${JSON.stringify(apres)} au lieu de ${JSON.stringify(avant)}`)
      if (levees.entetes.some((e) => e.dossier === null)) ecarts.push(`${s.nom} — un appel sans le dossier`)
      if (Object.keys(levees.monde.pagesDuJour).length > 0) comptees++
    }
    expect(ecarts).toEqual([])
    // Un plancher : des réceptions qui lisent, donc qui comptent — la comparaison n'est pas aveugle.
    expect(comptees).toBeGreaterThanOrEqual(5)
  })

  it('les deux levées, au plafond : la pièce jointe se dépose sans lecture, rien chez AWS, et le journal dit le refus', async () => {
    const { monde, r } = await recevoir(deposee, { reception: receptionLevee(), extract: extractLevee() },
      (m) => { m.pagesDuJour[ID.dossier] = PLAFOND_DES_PAGES_PAR_JOUR })
    expect(r.statut).toBe(200)
    expect(monde.journal.some((e) => e.genre === 'aws' || e.genre === 'modele')).toBe(false)
    const pieces = monde.base.pieces ?? []
    expect(pieces).toHaveLength(1)
    expect(pieces[0].tiers ?? null).toBeNull()
    expect(monde.journaux.map((j) => j.texte)).toContain('[receive-email] extract-piece a répondu 429 : pièce jointe déposée sans lecture')
    expect(monde.pagesDuJour[ID.dossier]).toBe(PLAFOND_DES_PAGES_PAR_JOUR)
  })
})
