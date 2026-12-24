import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jouerScenario, jugerScenario, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import {
  CLE_SECRETE, HOTE_PROJET, ID, chargerFonction, decrire, depensesDe, fuitesDans, identifiantGenere, mondeDeReference, muter, prechauffer,
  requeteDe, sourceDe, type Monde,
} from '../test/fonctionsEdge'
import { REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE } from './numerosDeSecuriteSocialeDrapeau'
import { EN_TETE_DU_DOSSIER_DE_LA_RECEPTION } from './pagesLuesALaReception'
import { CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU } from './refusDesNumerosDeSecuriteSociale'

// LE DOCUMENT QUI PORTE UN NUMÉRO DE SÉCURITÉ SOCIALE (PATIENT-DOC-Q1 (A), la préparée 71), en HTTP, sur les vraies sources
// d'extract-piece et de receive-email, servies (leurs deux constantes BAISSÉES) et levées en mémoire (l'état d'après). Ce que ce
// fichier établit :
//   - servies, les deux constantes sont baissées, une fois chacune ; le drapeau de l'application redit celle d'extract-piece, et
//     levé, il exige celle de receive-email levée (elle se lève avant lui) ;
//   - baissée, extract-piece rend une feuille de soins lue comme hier, À L'OCTET : la même réponse et les mêmes demandes au modèle
//     que la fonction sans la branche du refus ;
//   - levée, une lecture qui porte un numéro à clé juste se refuse en 422 sous son code, après Textract (le fichier temporaire
//     retiré de S3) et avant le modèle : rien de cité, rien de rendu — ni le numéro ni le nom dans la réponse ou le journal —,
//     le journal ne disant que le fait ; un numéro à clé fausse n'arrête rien ; un bordereau qui en porte un reste un bordereau ;
//     tout le contrat d'extract-piece passe ;
//   - receive-email devant extract-piece levée : sa constante levée, la pièce jointe s'écarte avant le stockage, consignée sous la
//     raison de la préparée 71, au poids lu, et compte au plafond des lectures ; baissée, elle s'écarte sans trace (la base ne
//     connaît pas la raison), comptée au journal ; toutes les réceptions du contrat rendent leur statut et leurs dépenses d'hier ;
//   - deux défauts plantés prouvent que les épreuves voient : le refus sans son retour, et la clé jamais juste.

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
const journal = (m: Monde) => m.journaux.map((j) => j.texte)

const REFUS_BAISSE = 'const REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE = false'
const REFUS_LEVE = 'const REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE = true'
const ECARTES_BAISSES = 'const NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION = false'
const ECARTES_LEVES = 'const NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION = true'
// La branche du refus, telle qu'extract-piece la porte : la retirer rend la fonction d'avant PATIENT-DOC-Q1 sur ce qu'elle exécute.
const BRANCHE_DU_REFUS = '    if (REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE && porteUnNumeroDeSecuriteSociale(lignes)) {\n'
  + '      console.log("[extract-piece] numéro de sécurité sociale lu : ni citation, ni texte rendu")\n'
  + '      return json({ error: REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU, code: CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU }, 422)\n'
  + '    }\n'
const LU = '[extract-piece] numéro de sécurité sociale lu : ni citation, ni texte rendu'

const EXTRACT = contrat('extract-piece')
const RECEPTION = contrat('receive-email')
const servie = () => sourceDe('extract-piece')
const levee = () => muter(servie(), [[REFUS_BAISSE, REFUS_LEVE]])
const sansLaBranche = () => muter(servie(), [[BRANCHE_DU_REFUS, '']])
const receptionServie = () => sourceDe('receive-email')
const receptionLevee = () => muter(receptionServie(), [[ECARTES_BAISSES, ECARTES_LEVES]])

beforeAll(() => { for (const s of [servie(), levee(), sansLaBranche(), receptionServie(), receptionLevee()]) prechauffer(s) })

const PDF = new TextEncoder().encode('%PDF-1.4 document fictif du harnais')
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const D = ID.dossier

// UNE FEUILLE DE SOINS LUE (inventée) : l'exemple de numéro que publie l'INSEE (1 21 12 77 131 232, clé 50), un nom d'assuré
// inventé, qu'aucune réponse ni aucun journal ne doit porter la constante levée, et la clé fausse de son témoin.
const NUMERO_GROUPE = '1 21 12 77 131 232 50'
const NUMERO_COLLE = '121127713123250'
const ASSURE = 'Ostrevane Quilmordin'
const FEUILLE_DE_SOINS = ['Feuille de soins', `Assuré : ${ASSURE}`, `N° d’immatriculation ${NUMERO_GROUPE}`, 'Total 23,00 €']
const CLE_FAUSSE = ['Feuille de soins', `Assuré : ${ASSURE}`, 'N° d’immatriculation 1 21 12 77 131 232 51', 'Total 23,00 €']
const BORDEREAU_NUMEROTE = ['Bordereau de Teletransmission', 'Lot : 412 créé le 03/11/2026', `${ASSURE} ${NUMERO_COLLE}`,
  'TOTAL: LOT de 1 Factures 23,00 16,10 6,90 0,00']

/** Textract lit ces lignes, à l'image (DetectDocumentText) comme au PDF (le travail asynchrone). */
const lit = (lignes: readonly string[], sensibles = true) => (m: Monde) => {
  if (sensibles) m.sensibles.push(NUMERO_GROUPE, NUMERO_COLLE, ASSURE)
  m.textract = (commande) => {
    if (commande === 'StartDocumentTextDetection') return { JobId: 'travail-du-harnais' }
    return { JobStatus: 'SUCCEEDED', Blocks: lignes.map((Text) => ({ BlockType: 'LINE', Text, Confidence: 99 })) }
  }
}

/** Les demandes faites au modèle, gardées telles qu'elles partent. */
function demandesAuModele(m: Monde): unknown[] {
  const demandes: unknown[] = []
  const repondre = m.modele
  m.modele = (demande, options) => { demandes.push(JSON.parse(JSON.stringify(demande))); return repondre?.(demande, options) }
  return demandes
}

/** Le scénario, rejoué par la clé secrète de receive-email sur ces octets, avec le dossier de la réception. */
function parLaCle(s: Scenario, octets: Uint8Array<ArrayBuffer>): Scenario {
  return {
    ...s,
    requete: (slug) => requeteDe(slug, { corpsBrut: octets, apikey: CLE_SECRETE, entetes: { [EN_TETE_DU_DOSSIER_DE_LA_RECEPTION]: D } }),
  }
}

/** Ni le numéro ni le nom, dans la réponse ni dans aucune ligne du journal. */
function fuites(m: Monde, texte: string): string[] {
  return [...fuitesDans(texte, m, true), ...m.journaux.flatMap((j) => fuitesDans(j.texte, m, true))]
}

const image = scenario(EXTRACT, 'une image : Textract puis le modèle, et le tiers cité revient à l’écran')
const pdf = scenario(EXTRACT, 'un PDF : déposé sur S3, lu par Textract asynchrone, puis retiré de S3')

describe('les deux constantes et leur jumeau de l’application', () => {
  it('servies, baissées, une fois exactement ; levées en mémoire, rien d’autre ne change ; le drapeau les redit', () => {
    expect(servie().split(REFUS_BAISSE)).toHaveLength(2)
    expect(servie()).not.toContain(REFUS_LEVE)
    expect(levee().replace(REFUS_LEVE, REFUS_BAISSE)).toBe(servie())
    expect(servie().includes(REFUS_LEVE)).toBe(REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE)
    expect(receptionServie().split(ECARTES_BAISSES)).toHaveLength(2)
    expect(receptionServie()).not.toContain(ECARTES_LEVES)
    // receive-email se lève avant extract-piece et le drapeau, et se rebaisse après eux : levé, le drapeau l'exige levée.
    if (REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE) expect(receptionServie()).toContain(ECARTES_LEVES)
    // La branche, une fois, et la seule lecture de la règle hors de sa copie.
    expect(servie().split(BRANCHE_DU_REFUS)).toHaveLength(2)
    expect(sansLaBranche()).not.toContain('porteUnNumeroDeSecuriteSociale(lignes)')
  })
})

describe('extract-piece, baissée (servie) : la fonction d’hier, à l’octet', () => {
  it('une feuille de soins lue : la même réponse et les mêmes demandes au modèle que la fonction sans la branche du refus', async () => {
    for (const [nom, s] of [['image', image], ['PDF', parLaCle(pdf, PDF)]] as const) {
      let hier: unknown[] = []
      let maintenant: unknown[] = []
      const avant = await jouerScenario(EXTRACT, s, contexte, {
        source: sansLaBranche(), apres: (m) => { lit(FEUILLE_DE_SOINS, false)(m); hier = demandesAuModele(m) },
      })
      const apres = await jouerScenario(EXTRACT, s, contexte, {
        source: servie(), apres: (m) => { lit(FEUILLE_DE_SOINS, false)(m); maintenant = demandesAuModele(m) },
      })
      expect(apres.r.statut, nom).toBe(200)
      expect(apres.r.statut, nom).toBe(avant.r.statut)
      expect(apres.r.texte, nom).toBe(avant.r.texte)
      expect(hier.length, nom).toBeGreaterThan(0)
      expect(JSON.stringify(maintenant), nom).toBe(JSON.stringify(hier))
      expect(JSON.stringify(maintenant), nom).toContain(NUMERO_GROUPE)
      expect(depensesDe(apres.monde.journal).map(decrire), nom).toEqual(depensesDe(avant.monde.journal).map(decrire))
      expect(journal(apres.monde), nom).not.toContain(LU)
    }
  })
})

describe('extract-piece, levée', () => {
  it('une image : 422 sous son code, Textract seul, rien au modèle, ni le numéro ni le nom rendus ou journalisés', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, image, contexte, { source: levee(), apres: lit(FEUILLE_DE_SOINS) })
    expect(r.statut).toBe(422)
    expect(Object.keys(r.json as object).sort()).toEqual(['code', 'error'])
    expect((r.json as { code: string }).code).toBe(CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU)
    expect((r.json as { error: string }).error).toBe('Ce document porte un numéro de sécurité sociale : il peut porter des données de santé, '
      + 'et ne se dépose pas au dossier, qui n\'est pas hébergé pour elles. Rien n\'en est rendu.')
    expect(depensesDe(monde.journal).map(decrire)).toEqual(['AWS textract DetectDocumentText'])
    expect(journal(monde)).toContain(LU)
    expect(fuites(monde, r.texte)).toEqual([])
  })

  it('un PDF par la clé secrète de receive-email : S3 et Textract, le fichier temporaire retiré, aucun modèle', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, parLaCle(pdf, PDF), contexte, { source: levee(), apres: lit(FEUILLE_DE_SOINS) })
    expect(r.statut).toBe(422)
    expect((r.json as { code: string }).code).toBe(CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU)
    expect(depensesDe(monde.journal).map(decrire)).toEqual(
      ['AWS s3 PutObject', 'AWS textract StartDocumentTextDetection', 'AWS textract GetDocumentTextDetection', 'AWS s3 DeleteObject'])
    expect(fuites(monde, r.texte)).toEqual([])
  })

  it('un numéro à clé fausse n’arrête rien : lu et cité comme hier', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, image, contexte, { source: levee(), apres: lit(CLE_FAUSSE, false) })
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toContain('modèle')
    expect(journal(monde)).not.toContain(LU)
  })

  it('un bordereau qui porte un numéro reste un bordereau : son code, sa phrase', async () => {
    const { monde, r } = await jouerScenario(EXTRACT, image, contexte, { source: levee(), apres: lit(BORDEREAU_NUMEROTE) })
    expect(r.statut).toBe(422)
    expect((r.json as { code: string }).code).toBe('bordereau')
    expect(journal(monde)).not.toContain(LU)
    expect(fuites(monde, r.texte)).toEqual([])
  })

  it('tout le contrat d’extract-piece passe, levée', async () => {
    const fautes: string[] = []
    for (const s of EXTRACT.scenarios) for (const f of await jugerScenario(EXTRACT, s, contexte, levee())) fautes.push(`${s.nom} — ${f}`)
    expect(fautes).toEqual([])
  })

  it('un défaut planté : le refus sans son retour — le modèle recevrait la feuille de soins', async () => {
    const plante = muter(levee(), [[
      '      return json({ error: REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU, code: CODE_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU }, 422)\n', '']])
    const { monde, r } = await jouerScenario(EXTRACT, image, contexte, { source: plante, apres: lit(FEUILLE_DE_SOINS, false) })
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toContain('modèle')
  })

  it('un défaut planté : la clé jamais juste — la feuille de soins passerait', async () => {
    const plante = muter(levee(), [['  return Number(cle) === 97 - reste\n', '  return false\n']])
    const { monde, r } = await jouerScenario(EXTRACT, image, contexte, { source: plante, apres: lit(FEUILLE_DE_SOINS, false) })
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toContain('modèle')
  })
})

describe('receive-email devant extract-piece levée', () => {
  const deposee = scenario(RECEPTION, 'une pièce jointe : lue par la vraie extract-piece — clé secrète en `apikey`, rien en porteur — puis posée « à valider »')

  /** Une réception jouée avec ces deux sources. */
  async function recevoir(s: Scenario, extract: string, reception: string, apres?: (m: Monde) => void) {
    const monde = mondeDeReference()
    s.preparer?.(monde, (slug) => chargerFonction(slug, monde, slug === 'extract-piece' ? { source: extract } : {}))
    apres?.(monde)
    const fonction = chargerFonction('receive-email', monde, { source: reception })
    if (s.dejaRecue) {
      await fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })
      monde.journal.length = 0
    }
    const r = await fonction.appeler(s.requete('receive-email', contexte), { passerelle: s.passerelle })
    return { monde, r }
  }
  const lignesDe = (m: Monde, table: string) => (m.base[table] ?? []) as Record<string, unknown>[]
  const LECTURE = ['Resend piece-jointe', 'réseau GET pieces-jointes.resend.invalid/pj-0', `réseau POST ${HOTE_PROJET}/functions/v1/extract-piece`]

  // Chaque scénario du contrat de receive-email joué deux fois (une centaine, dont deux pièces jointes de 20 Mio) : plus d'une
  // seconde seul, au risque des 5 000 ms d'un test sous la charge de la suite entière. Le calcul se paie ici, sous un délai à lui ;
  // le test ne fait que lire les écarts (CLAUDE.md, « Tests » : jamais en relevant le délai d'un test).
  let ecarts: string[] | null = null
  let scenariosJoues = 0
  beforeAll(async () => {
    const trouves: string[] = []
    for (const s of RECEPTION.scenarios) {
      const hier = await recevoir(s, servie(), receptionServie())
      const apres = await recevoir(s, levee(), receptionLevee())
      if (apres.r.statut !== hier.r.statut) trouves.push(`${s.nom} — statut ${apres.r.statut} au lieu de ${hier.r.statut}`)
      const avant = JSON.stringify(depensesDe(hier.monde.journal).map(decrire))
      const maintenant = JSON.stringify(depensesDe(apres.monde.journal).map(decrire))
      if (maintenant !== avant) trouves.push(`${s.nom} — dépenses ${maintenant} au lieu de ${avant}`)
      scenariosJoues++
    }
    ecarts = trouves
  }, 120_000)

  it('chaque réception du contrat rend son statut et ses dépenses de la servie, les deux constantes levées', () => {
    expect(scenariosJoues).toBe(RECEPTION.scenarios.length)
    expect(ecarts).toEqual([])
  })

  it('levée : la feuille de soins s’écarte avant le stockage, consignée sous sa raison au poids lu, sans rien d’elle', async () => {
    const { monde, r } = await recevoir(deposee, levee(), receptionLevee(), lit(FEUILLE_DE_SOINS))
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([...LECTURE, 'AWS textract DetectDocumentText', 'écriture upsert pieces_jointes_ecartees'])
    const traces = lignesDe(monde, 'pieces_jointes_ecartees')
    expect(traces).toHaveLength(1)
    expect(Object.keys(traces[0]).sort()).toEqual(['dossier_id', 'empreinte', 'id', 'octets', 'raison'])
    expect(traces[0]).toMatchObject({ dossier_id: D, raison: 'numero_de_securite_sociale', octets: PNG.byteLength })
    expect(monde.fichiers.size).toBe(0)
    expect(lignesDe(monde, 'pieces')).toEqual([])
    expect(journal(monde)).toContain('Pièce jointe écartée, lecture d\'un numéro de sécurité sociale : pj-0')
    expect(fuites(monde, r.texte)).toEqual([])
    expect(JSON.stringify(traces)).not.toContain(NUMERO_COLLE)
  })

  it('baissée (servie) devant extract-piece levée : écartée sans trace — ni stockage, ni pièce, ni consignation —, comptée au journal', async () => {
    const { monde, r } = await recevoir(deposee, levee(), receptionServie(), lit(FEUILLE_DE_SOINS))
    expect(r.statut).toBe(200)
    expect(depensesDe(monde.journal).map(decrire)).toEqual([...LECTURE, 'AWS textract DetectDocumentText'])
    expect(lignesDe(monde, 'pieces_jointes_ecartees')).toEqual([])
    expect(monde.fichiers.size).toBe(0)
    expect(lignesDe(monde, 'pieces')).toEqual([])
    expect(journal(monde).filter((t) => t.includes('écartées sans trace (la raison n\'est pas en base) : 1'))).toHaveLength(1)
    expect(fuites(monde, r.texte)).toEqual([])
  })

  it('les deux servies : la feuille de soins se lit et se dépose comme hier, son texte gardé', async () => {
    const { monde, r } = await recevoir(deposee, servie(), receptionServie(), lit(FEUILLE_DE_SOINS, false))
    expect(r.statut).toBe(200)
    const depenses = depensesDe(monde.journal).map(decrire)
    expect(depenses).toContain('modèle')
    expect(depenses).toContain('stockage upload pieces')
    expect(lignesDe(monde, 'pieces')).toHaveLength(1)
    expect(lignesDe(monde, 'pieces_jointes_ecartees')).toEqual([])
  })

  it('le plafond des lectures du jour : cent numéros écartés aujourd’hui le font, la constante levée ; baissée, ils ne comptent pas', async () => {
    const maintenant = new Date().toISOString()
    const cent = (m: Monde) => {
      ;(m.base.pieces_jointes_ecartees ??= []).push(...Array.from({ length: 100 }, () => ({
        id: identifiantGenere(), dossier_id: D, raison: 'numero_de_securite_sociale', octets: 4120, recue_le: maintenant,
      })))
    }
    const levees = await recevoir(deposee, levee(), receptionLevee(), cent)
    expect(depensesDe(levees.monde.journal).map(decrire)).not.toContain(`réseau POST ${HOTE_PROJET}/functions/v1/extract-piece`)
    expect(journal(levees.monde).some((t) => t.includes('plafond de 100 lectures par jour atteint'))).toBe(true)
    const baissees = await recevoir(deposee, servie(), receptionServie(), cent)
    expect(depensesDe(baissees.monde.journal).map(decrire)).toContain(`réseau POST ${HOTE_PROJET}/functions/v1/extract-piece`)
  })
})
