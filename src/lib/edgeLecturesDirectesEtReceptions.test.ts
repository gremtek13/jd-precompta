import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, RECEPTION_AU_BUDGET, jouerScenario, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import {
  LECTURES_DIRECTES_BAISSEES, LECTURES_DIRECTES_LEVEES, PERSONNES, RECEPTIONS_RESERVEES_BAISSEES, RECEPTIONS_RESERVEES_LEVEES,
  chargerFonction, decrire, depensesDe, lecturesDirectesBaissees, mondeDeReference, muter, prechauffer, receptionsReserveesBaissees,
  sourceDe, type Monde,
} from '../test/fonctionsEdge'
import {
  CODE_DU_PLAFOND_DES_LECTURES, MINUTES_AVANT_REPRISE, PLAFOND_DES_LECTURES_DIRECTES_EN_BASE, PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR,
  RECEPTIONS_RESERVEES_EN_BASE,
} from './lecturesDirectesEtReceptions'

// LE PLAFOND DES LECTURES DIRECTES D'EXTRACT-PIECE (EDGE-Q1 (A)) ET LA RÉSERVATION D'UNE PIÈCE JOINTE PAR RECEIVE-EMAIL (EDGE-Q2
// (A)), en HTTP, sur la vraie source des deux fonctions, servie (les constantes LEVÉES depuis le 03/12/2026, 282) et baissée en mémoire
// (la fonction d'hier, éprouvée tant que son code existe). Ce que ce fichier établit :
//   - servies, les deux constantes sont levées, une fois, et les drapeaux jumeaux de l'application les redisent ;
//   - baissées, ni compteur ni réservation : aucun appel des trois fonctions SQL ;
//   - levées, TOUT le contrat de chaque fonction passe encore (les rejeux de receive-email à part : levée, un rejeu ne refait
//     rien, et c'est ce qui est voulu) ;
//   - levée, extract-piece compte la lecture d'un compte, sous la clé du service, après le corps jugé et avant AWS ; au plafond,
//     429 `plafond` sans rien dépenser ; un compteur qui ne répond pas, 503 sans rien dépenser ; la clé secrète ne se compte pas ;
//   - levée, receive-email réserve chaque pièce jointe avant de la télécharger, sous l'empreinte des pièces jointes écartées,
//     l'achève quand son issue est finale, la laisse ouverte sur un dépôt échoué ou un échec passager ; un rejeu rend 200 sans
//     rien dépenser, et reprend après quatre minutes ce qu'un dépôt échoué a laissé ; une réservation qui ne répond pas est un
//     échec passager, 503, rien de consigné (19/12/2026) ; deux réceptions du même e-mail servies ensemble par un isolat tiennent
//     chacune leurs dépôts échoués et leurs échecs passagers (SECU5).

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
const rpcs = (m: Monde, nom: string) => m.journal.filter((e) => e.genre === 'rpc' && e.nom === nom)
const FONCTIONS_SQL = ['compter_une_lecture_directe', 'reserver_une_reception', 'achever_une_reception']

const EXTRACT = contrat('extract-piece')
const RECEPTION = contrat('receive-email')
const extractServie = () => sourceDe('extract-piece')
const extractLevee = extractServie
const extractBaissee = () => lecturesDirectesBaissees(extractServie())
const receptionServie = () => sourceDe('receive-email')
const receptionLevee = receptionServie
const receptionBaissee = () => receptionsReserveesBaissees(receptionServie())

beforeAll(() => { for (const s of [extractServie(), extractBaissee(), receptionServie(), receptionBaissee()]) prechauffer(s) })

describe('les constantes des deux fonctions et leurs jumeaux de l’application', () => {
  it('servies, levées, une fois exactement ; baissées en mémoire, rien d’autre ne change', () => {
    expect(extractServie().split(LECTURES_DIRECTES_LEVEES)).toHaveLength(2)
    expect(extractBaissee().replace(LECTURES_DIRECTES_BAISSEES, LECTURES_DIRECTES_LEVEES)).toBe(extractServie())
    expect(receptionServie().split(RECEPTIONS_RESERVEES_LEVEES)).toHaveLength(2)
    expect(receptionBaissee().replace(RECEPTIONS_RESERVEES_BAISSEES, RECEPTIONS_RESERVEES_LEVEES)).toBe(receptionServie())
  })

  it('les drapeaux de l’application redisent les constantes servies, et le plafond est le même', () => {
    expect(extractServie().includes(LECTURES_DIRECTES_LEVEES)).toBe(PLAFOND_DES_LECTURES_DIRECTES_EN_BASE)
    expect(receptionServie().includes(RECEPTIONS_RESERVEES_LEVEES)).toBe(RECEPTIONS_RESERVEES_EN_BASE)
    expect(extractServie()).toContain(`const PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR = ${PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR}\n`)
    expect(extractServie()).toContain(`const CODE_DU_PLAFOND_DES_LECTURES = "${CODE_DU_PLAFOND_DES_LECTURES}"\n`)
  })

  it('le compte se fait après le corps jugé, avant Textract ; la réservation avant le téléchargement', () => {
    const gestionnaire = extractServie().slice(extractServie().indexOf('Deno.serve('))
    const compte = gestionnaire.indexOf('refusDuPlafondDesLectures(')
    expect(compte).toBeGreaterThan(gestionnaire.indexOf('if (fileBytes.byteLength === 0)'))
    expect(compte).toBeLessThan(gestionnaire.indexOf('new TextractClient('))
    const boucle = receptionServie().slice(receptionServie().indexOf('  for (const fichier of fichiers) {'))
    expect(boucle.indexOf('reserverLaPieceJointe(')).toBeGreaterThan(0)
    expect(boucle.indexOf('reserverLaPieceJointe(')).toBeLessThan(boucle.indexOf('resend.emails.receiving.attachments.get('))
  })
})

describe('extract-piece', () => {
  const image = scenario(EXTRACT, 'une image : Textract puis le modèle, et le tiers cité revient à l’écran')
  const parLaCle = scenario(EXTRACT, 'un PDF numérisé d’un bordereau (lu par la clé secrète de receive-email) : S3 et Textract, le fichier retiré de S3, aucun modèle')
  const vide = scenario(EXTRACT, 'chef : admis — un corps vide rend « Fichier vide. », sans le moindre client AWS')
  const client = PERSONNES.client.id
  const cle = () => client

  it('baissée (servie) : la lecture d’hier, aucun compteur', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, image, contexte, { source: extractBaissee() })
    expect(r.statut).toBe(200)
    expect(monde.journal.filter((e) => e.genre === 'rpc' && FONCTIONS_SQL.includes(e.nom))).toEqual([])
  })

  it('levée : tout le contrat de la fonction passe encore', async () => {
    const source = extractLevee()
    const fautes: string[] = []
    for (const s of EXTRACT.scenarios) {
      for (const f of await jugerScenario(EXTRACT, s, contexte, source)) fautes.push(`${s.nom} — ${f}`)
    }
    expect(fautes).toEqual([])
  })

  it('levée : la lecture d’un compte se compte une fois, sous la clé du service, et la lecture se fait', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, image, contexte, { source: extractLevee() })
    expect(r.statut).toBe(200)
    expect(rpcs(monde, 'compter_une_lecture_directe').map((e) => decrire(e))).toEqual(['rpc compter_une_lecture_directe (service)'])
    expect(monde.lecturesDirectes).toEqual({ [cle()]: 1 })
  })

  it('levée : la dernière lecture du plafond passe, la suivante se refuse en 429 « plafond » sans rien dépenser', async () => {
    const avant = await jouerScenario(EXTRACT, image, contexte, {
      source: extractLevee(), apres: (m) => { m.lecturesDirectes[cle()] = PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR - 1 },
    })
    expect(avant.r.statut).toBe(200)
    expect(avant.monde.lecturesDirectes[cle()]).toBe(PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR)
    const { monde, r, fonction } = await jouerScenario(EXTRACT, image, contexte, {
      source: extractLevee(), apres: (m) => { m.lecturesDirectes[cle()] = PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR },
    })
    expect(r.statut).toBe(429)
    const corps = r.json as { error: string; code: string }
    expect(corps.code).toBe(CODE_DU_PLAFOND_DES_LECTURES)
    expect(fonction.source).toContain(corps.error)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(monde.journal.some((e) => e.genre === 'client-aws')).toBe(false)
    expect(monde.lecturesDirectes[cle()]).toBe(PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR)
    expect(monde.journaux.map((j) => j.texte)).toContain('[extract-piece] plafond des lectures directes du jour atteint : lecture refusée')
  })

  it('levée : le plafond d’un compte ne retient pas un autre compte', async () => {
    const { r } = await jouerScenario(EXTRACT, image, contexte, {
      source: extractLevee(), apres: (m) => { m.lecturesDirectes[PERSONNES.chef.id] = PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR },
    })
    expect(r.statut).toBe(200)
  })

  it('levée : un compteur qui ne répond pas, 503, sans rien dépenser — jamais une lecture à l’aveugle', async () => {
    const { monde, r, fonction } = await jouerScenario(EXTRACT, image, contexte, {
      source: extractLevee(), apres: (m) => { m.pannes.push({ rpc: 'compter_une_lecture_directe', erreur: { message: 'délai dépassé', code: '57014' } }) },
    })
    expect(r.statut).toBe(503)
    expect(fonction.source).toContain((r.json as { error: string }).error)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(monde.journal.some((e) => e.genre === 'client-aws')).toBe(false)
    expect(monde.journaux.map((j) => j.texte)).toContain('[extract-piece] compteur des lectures directes illisible (code 57014)')
  })

  it('levée : la clé secrète de receive-email ne se compte pas ; un corps vide ne se compte pas', async () => {
    for (const s of [parLaCle, vide]) {
      const { monde } = await jouerScenario(EXTRACT, s, contexte, { source: extractLevee() })
      expect(rpcs(monde, 'compter_une_lecture_directe'), s.nom).toEqual([])
      expect(monde.lecturesDirectes, s.nom).toEqual({})
    }
  })

  it('un défaut planté : le compte avant le corps jugé — un corps vide se compterait', async () => {
    const plante = extractLevee().replace(
      '    if (fileBytes.byteLength === 0) {\n      return json({ error: "Fichier vide." }, 400)\n    }\n',
      '    if (fileBytes.byteLength === 0 && compteDeLAppelant !== null) {\n'
      + '      await refusDuPlafondDesLectures(createClient(Deno.env.get("SUPABASE_URL")!, cleSecrete), compteDeLAppelant)\n'
      + '      return json({ error: "Fichier vide." }, 400)\n    }\n',
    )
    expect(plante).not.toBe(extractLevee())
    const { monde } = await jouerScenario(EXTRACT, vide, contexte, { source: plante })
    expect(rpcs(monde, 'compter_une_lecture_directe')).toHaveLength(1)
  })
})

describe('receive-email', () => {
  const deposee = scenario(RECEPTION, 'une pièce jointe : lue par la vraie extract-piece — clé secrète en `apikey`, rien en porteur — puis posée « à valider »')
  const horsFormat = scenario(RECEPTION, 'deux pièces jointes hors format au même contenu : chacune sa trace, sans nom ni contenu au journal ni dans la trace')
  const telechargementRate = scenario(RECEPTION, 'le téléchargement de la pièce jointe échoue : un dépôt échoué au poids inconnu, consigné, rien au stockage')
  const rejeuDUnDepotEchoue = scenario(RECEPTION, 'Resend rejoue le webhook d’un dépôt échoué, lu cette fois et refusé à son format : rien de plus ne se consigne, sans erreur')

  /** Joue la requête du scénario deux fois dans le même monde, `entre` amendant le monde entre les deux. */
  async function deuxFois(s: Scenario, source: string, entre: (m: Monde) => void = () => {}) {
    const monde = mondeDeReference()
    s.preparer?.(monde, (slug) => chargerFonction(slug, monde))
    const fonction = chargerFonction('receive-email', monde, { source })
    const premiere = await fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })
    entre(monde)
    monde.journal.length = 0
    const seconde = await fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })
    return { monde, premiere, seconde }
  }

  it('baissée (servie) : la réception d’hier, aucune réservation', async () => {
    const { monde, r } = await jouerScenario(RECEPTION, deposee, contexte, { source: receptionBaissee() })
    expect(r.statut).toBe(200)
    expect(monde.journal.filter((e) => e.genre === 'rpc' && FONCTIONS_SQL.includes(e.nom))).toEqual([])
    expect(monde.receptionsReservees).toEqual({})
  })

  it('levée : tout le contrat de la fonction passe encore, hors des rejeux', async () => {
    const source = receptionLevee()
    const fautes: string[] = []
    const rejeux = RECEPTION.scenarios.filter((s) => s.dejaRecue)
    expect(rejeux.length).toBeGreaterThanOrEqual(3)
    for (const s of RECEPTION.scenarios.filter((x) => !x.dejaRecue)) {
      for (const f of await jugerScenario(RECEPTION, s, contexte, source)) fautes.push(`${s.nom} — ${f}`)
    }
    expect(fautes).toEqual([])
  })

  // Un rejeu ne dépense rien ; il rend 200 quand la première réception a tout achevé, 503 quand elle a laissé une réservation
  // ouverte (un dépôt échoué) — une prise pas achevée, que le rejeu ne distingue pas d'une réception en cours (relecture adverse
  // du 12/12/2026, sans migration : la table ne dit pas pourquoi une réservation est ouverte). Resend rejoue alors, et la reprend
  // après quatre minutes.
  it('levée : un rejeu, dans les quatre minutes, ne dépense rien ni ne consigne rien, et le dit au journal — 503 sur une réservation ouverte', async () => {
    const statuts: number[] = []
    for (const s of RECEPTION.scenarios.filter((x) => x.dejaRecue)) {
      const { monde, r } = await jouerScenario(RECEPTION, s, contexte, { source: receptionLevee() })
      const ouverte = Object.values(monde.receptionsReservees).some((x) => x.acheveeLe === null)
      statuts.push(r.statut)
      expect(r.statut, s.nom).toBe(ouverte ? 503 : 200)
      expect(monde.journaux.some((j) => j.texte.includes('réception inachevée')), s.nom).toBe(ouverte)
      expect(depensesDe(monde.journal).map(decrire), s.nom).toEqual([])
      expect(monde.exceptions, s.nom).toEqual([])
      expect(monde.journaux.some((j) => /^\[receive-email\] \d+ pièce\(s\) jointe\(s\) de l'e-mail .+ déjà prise\(s\) par une autre réception$/.test(j.texte)), s.nom).toBe(true)
    }
    // Les deux issues sont jouées : un plancher, que la liste ne devienne pas aveugle à l'une.
    expect(statuts).toContain(200)
    expect(statuts).toContain(503)
  })

  it('levée : la pièce jointe déposée est réservée avant son téléchargement, puis achevée', async () => {
    const { monde, r } = await jouerScenario(RECEPTION, deposee, contexte, { source: receptionLevee() })
    expect(r.statut).toBe(200)
    const ordre = monde.journal.filter((e) => (e.genre === 'rpc' && FONCTIONS_SQL.includes(e.nom)) || e.genre === 'resend').map(decrire)
      .filter((d) => d !== 'Resend verifier')
    expect(ordre[0]).toBe('rpc reserver_une_reception (service)')
    expect(ordre[1]).toBe('Resend piece-jointe')
    expect(ordre.at(-1)).toBe('rpc achever_une_reception (service)')
    const reservations = Object.values(monde.receptionsReservees)
    expect(reservations).toHaveLength(1)
    expect(reservations[0].acheveeLe).not.toBeNull()
    expect((monde.base.pieces ?? []).length).toBe(1)
  })

  it('levée : la réservation porte l’empreinte de la pièce jointe écartée, rien d’autre', async () => {
    const { monde } = await jouerScenario(RECEPTION, horsFormat, contexte, { source: receptionLevee() })
    const ecartees = (monde.base.pieces_jointes_ecartees ?? []).map((l) => l.empreinte).sort()
    expect(ecartees).toHaveLength(2)
    expect(Object.keys(monde.receptionsReservees).sort()).toEqual(ecartees)
    // Et c'est celle des deux identifiants de Resend, sans rien d'autre.
    expect(ecartees).toContain(createHash('sha256').update(JSON.stringify(['courriel-du-harnais', 'pj-0'])).digest('hex'))
  })

  it('levée : un dépôt échoué laisse sa réservation ouverte ; un rejeu dans les quatre minutes ne fait rien, après, il reprend', async () => {
    const tot = await deuxFois(telechargementRate, receptionLevee())
    expect(tot.premiere.statut).toBe(200)
    // La réservation ouverte ne se distingue pas d'une réception en cours : 503, Resend rejouera.
    expect(tot.seconde.statut).toBe(503)
    expect(depensesDe(tot.monde.journal).map(decrire)).toEqual([])
    expect(Object.values(tot.monde.receptionsReservees).map((x) => x.acheveeLe)).toEqual([null])

    const tard = await deuxFois(rejeuDUnDepotEchoue, receptionLevee(), (m) => {
      for (const x of Object.values(m.receptionsReservees)) x.reserveeLe -= (MINUTES_AVANT_REPRISE * 60 + 1) * 1000
    })
    expect(tard.seconde.statut).toBe(200)
    // Repris : téléchargé cette fois, écarté pour son format — la trace d'origine tient, et la réservation s'achève.
    expect(depensesDe(tard.monde.journal).map(decrire)).toEqual(['Resend piece-jointe', expect.stringMatching(/^réseau GET /), 'écriture upsert pieces_jointes_ecartees'])
    expect(Object.values(tard.monde.receptionsReservees).map((x) => x.acheveeLe === null)).toEqual([false])
  })

  it('levée : une réception concurrente qui tient la pièce jointe — sautée, rien de téléchargé', async () => {
    const { monde, r } = await jouerScenario(RECEPTION, deposee, contexte, {
      source: receptionLevee(),
      apres: (m) => {
        const empreinte = createHash('sha256').update(JSON.stringify(['courriel-du-harnais', 'pj-0'])).digest('hex')
        m.receptionsReservees[empreinte] = { dossier: String(m.base.dossiers[0].id), reserveeLe: Date.now(), acheveeLe: null }
      },
    })
    // Pas achevée : 503, que Resend rejoue — la réception concurrente peut être coupée par le mur de la plateforme.
    expect(r.statut).toBe(503)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(rpcs(monde, 'achever_une_reception')).toEqual([])
    expect(monde.journal.flatMap((e) => e.genre === 'lecture' && e.table === 'receptions_reservees' ? [e.role] : [])).toEqual(['service'])
  })

  // LE BUDGET DE TEMPS (relecture adverse du 12/12/2026) : une réception arrêtée par son budget rend 503 ; le rejeu saute ce
  // qu'elle a achevé, reprend ce qu'elle n'a pas engagé, et rend 200.
  it('levée : le rejeu d’une réception arrêtée par son budget reprend la suite, sans refaire ce qui est achevé', async () => {
    const s = scenario(RECEPTION, RECEPTION_AU_BUDGET)
    const monde = mondeDeReference()
    s.preparer?.(monde, (slug) => chargerFonction(slug, monde))
    const fonction = chargerFonction('receive-email', monde, { source: receptionLevee() })
    expect((await fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })).statut).toBe(503)
    monde.journal.length = 0
    const rejeu = await fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })
    expect(rejeu.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire).filter((d) => d.startsWith('réseau GET '))).toEqual([expect.stringMatching(/\/pj-1$/)])
    expect((monde.base.pieces ?? []).length).toBe(2)
    expect(Object.values(monde.receptionsReservees).map((x) => x.acheveeLe !== null)).toEqual([true, true])
  })

  // SECU5 (relecture de sécurité du 02/12/2026) : les dépôts échoués d'une réception sont À ELLE. Un ensemble du module, que
  // l'isolat partage entre les requêtes qu'il sert en même temps, laissait le rejeu de Resend — arrivé pendant que la première
  // réception lit encore, le cas même d'EDGE-Q2 — effacer, en finissant, la marque du dépôt échoué de la première : celle-ci
  // achevait alors la réservation de la pièce jointe perdue, et le rejeu tardif que le cabinet demande ne la reprenait plus.
  const empreinteDe = (pj: string) => createHash('sha256').update(JSON.stringify(['courriel-du-harnais', pj])).digest('hex')

  /**
   * La première réception d'un e-mail à deux pièces jointes perd pj-0, puis attend au téléchargement de pj-1, que le test
   * retient ; le rejeu de Resend, servi par le MÊME isolat pendant ce temps, trouve les deux prises, rend 503 ; puis la première
   * reprend et finit. Perte DÉFINITIVE (`passager` faux) : le téléchargement de pj-0 rend 404 — un dépôt échoué consigné, 200.
   * Perte PASSAGÈRE (19/12/2026) : il lève (le réseau coupé) — rien de consigné, 503, Resend rejouera.
   */
  async function rejeuPendantLaPremiere(source: string, passager = false): Promise<Monde> {
    const s = scenario(RECEPTION, 'le téléchargement lève (le réseau coupé) : un échec passager, rien de consigné, et la suivante se dépose — 503')
    const monde = mondeDeReference()
    s.preparer?.(monde, (slug) => chargerFonction(slug, monde))
    const hote = 'pieces-jointes.resend.invalid'
    const telecharger = monde.hotes[hote]
    expect(telecharger).toBeTypeOf('function')
    let liberer = () => {}
    const retenue = new Promise<void>((r) => { liberer = r })
    let atteinte = () => {}
    const pj1Demandee = new Promise<void>((r) => { atteinte = r })
    monde.hotes[hote] = async (requete) => {
      const chemin = new URL(requete.url).pathname
      if (chemin === '/pj-0' && !passager) return new Response('introuvable', { status: 404 })
      if (chemin === '/pj-1') { atteinte(); await retenue }
      return telecharger(requete)
    }
    const fonction = chargerFonction('receive-email', monde, { source })
    const premiere = fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })
    await pj1Demandee
    const rejeu = await fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })
    // Les deux pièces jointes tenues par la première, pas achevées : 503, Resend rejouera (relecture adverse du 12/12/2026) —
    // c'est le cas d'une première réception que le mur de la plateforme couperait.
    expect(rejeu.statut).toBe(503)
    expect(monde.journaux.map((j) => j.texte)).toContain('[receive-email] 2 pièce(s) jointe(s) de l\'e-mail courriel-du-harnais déjà prise(s) par une autre réception')
    liberer()
    expect((await premiere).statut).toBe(passager ? 503 : 200)
    expect(monde.exceptions).toEqual([])
    expect((monde.base.pieces_jointes_ecartees ?? []).map((l) => [l.raison, l.octets])).toEqual(passager ? [] : [['depot', null]])
    expect((monde.base.pieces ?? []).length).toBe(1)
    return monde
  }

  it('levée : le rejeu servi pendant la première réception n’efface pas son dépôt échoué — la réservation reste ouverte', async () => {
    const monde = await rejeuPendantLaPremiere(receptionLevee())
    // pj-0 perdue : sa réservation reste ouverte, un rejeu après quatre minutes la reprendra ; pj-1 déposée : achevée.
    expect(monde.receptionsReservees[empreinteDe('pj-0')]?.acheveeLe).toBeNull()
    expect(monde.receptionsReservees[empreinteDe('pj-1')]?.acheveeLe).toBeTypeOf('number')
  })

  it('levée : le rejeu servi pendant la première réception n’achève pas la pièce jointe de son échec passager', async () => {
    const monde = await rejeuPendantLaPremiere(receptionLevee(), true)
    expect(monde.receptionsReservees[empreinteDe('pj-0')]?.acheveeLe).toBeNull()
    expect(monde.receptionsReservees[empreinteDe('pj-1')]?.acheveeLe).toBeTypeOf('number')
  })

  // Une réservation qui ne répond pas est un échec PASSAGER (19/12/2026) : la base reviendra, Resend rejoue. Hier, un dépôt
  // échoué consigné et 200 — la pièce jointe perdue sur un hoquet de la base.
  it('levée : une réservation qui ne répond pas — rien de téléchargé ni de consigné, 503, Resend rejouera', async () => {
    const { monde, r } = await jouerScenario(RECEPTION, deposee, contexte, {
      source: receptionLevee(), apres: (m) => { m.pannes.push({ rpc: 'reserver_une_reception', erreur: { message: 'délai dépassé' } }) },
    })
    expect(r.statut).toBe(503)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([])
    expect(monde.base.pieces_jointes_ecartees ?? []).toEqual([])
    expect(rpcs(monde, 'achever_une_reception')).toEqual([])
  })

  it('un défaut planté : les échecs passagers tenus par le module — le rejeu servi pendant la première les efface, la réservation s’achève', async () => {
    const plante = muter(receptionLevee(), [
      ['  const echecsPassagers = new Set<string>()\n', ''],
      [`${RECEPTIONS_RESERVEES_LEVEES}\n`, `${RECEPTIONS_RESERVEES_LEVEES}\nconst echecsPassagers = new Set<string>()\n`],
      ['  if (nbDejaPrises > 0) {\n', '  for (const fichier of fichiers) echecsPassagers.delete(fichier.id)\n  if (nbDejaPrises > 0) {\n'],
    ])
    await expect(rejeuPendantLaPremiere(plante, true)).rejects.toThrow(/expected 200 to be 503/)
  })

  it('un défaut planté : la réservation achevée sur un dépôt échoué — le rejeu tardif ne reprendrait plus', async () => {
    const plante = receptionLevee().replace(
      '    if (!depotsEchoues.has(pieceJointe) && !echecsPassagers.has(pieceJointe)) await acheverLaPieceJointe(',
      '    if (!echecsPassagers.has(pieceJointe)) await acheverLaPieceJointe(',
    )
    expect(plante).not.toBe(receptionLevee())
    const { monde } = await deuxFois(telechargementRate, plante)
    expect(Object.values(monde.receptionsReservees).map((x) => x.acheveeLe === null)).toEqual([false])
  })

  it('un défaut planté : les dépôts échoués tenus par le module, oubliés en fin de réception — le rejeu efface la marque', async () => {
    const plante = muter(receptionLevee(), [
      ['  const depotsEchoues = new Set<string>()\n', ''],
      [`${RECEPTIONS_RESERVEES_LEVEES}\n`, `${RECEPTIONS_RESERVEES_LEVEES}\nconst depotsEchoues = new Set<string>()\n`],
      ['  if (nbDejaPrises > 0) {\n', '  for (const fichier of fichiers) depotsEchoues.delete(fichier.id)\n  if (nbDejaPrises > 0) {\n'],
    ])
    const monde = await rejeuPendantLaPremiere(plante)
    expect(monde.receptionsReservees[empreinteDe('pj-0')]?.acheveeLe).toBeTypeOf('number')
  })
})
