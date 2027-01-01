import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { CONTRATS, jouerScenario, type Contexte } from '../test/contratsFonctions'
import { muter } from '../test/fonctionsEdge'
import { BAREMES, BAREMES_A_CONFIRMER, avisDuBaremeAConfirmer } from './baremeKilometrique'

// LE BARÈME KILOMÉTRIQUE REPRIS DE L'ANNÉE D'AVANT, DIT AU MODÈLE (an-assistant#2). Le barème des revenus 2026 n'est pas publié :
// l'application applique celui de 2025, sur la confirmation du cabinet, et la carte Véhicules le dit (`avisDuBaremeAConfirmer`).
// L'assistant jugeait le forfait de 2026 au même barème, et sa consigne parlait du « barème kilométrique de l'année » sans réserve :
// le modèle pouvait confirmer, en janvier 2027, un forfait « au barème 2026 ». `agent-comptable` recopie la liste des millésimes
// repris et la phrase de l'écran dans son bloc FORFAIT ; ce test les confronte à src/lib, puis lit la consigne que le modèle
// reçoit, horloge au 15/01/2027 — et, la liste vidée dans la source, la consigne d'hier, au caractère près.

const SOURCE = readFileSync(new URL('../../supabase/functions/agent-comptable/index.ts', import.meta.url), 'utf8')

interface Copie {
  BAREMES_KM: readonly { annee: number }[]
  BAREMES_A_CONFIRMER: ReadonlyMap<number, { fondement: string; attendue: string }>
  avisDuBaremeAConfirmer: (annee: number) => string | null
  baremesAConfirmerDansLaConsigne: () => string
}

/** Le bloc FORFAIT, transpilé puis exécuté seul : ce qu'il déclare au niveau du module ne lit rien d'un autre bloc. */
function extraire(source: string): Copie {
  const debut = '// ── DÉBUT FORFAIT'
  const fin = '// ── FIN FORFAIT'
  expect(source.split(debut).length - 1, `« ${debut} » introuvable ou en double — garde à remettre à jour`).toBe(1)
  expect(source.split(fin).length - 1, `« ${fin} » introuvable ou en double`).toBe(1)
  const code = source.slice(source.indexOf(debut), source.indexOf(fin))
  const js = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return new Function(`"use strict";\n${js}\nreturn { BAREMES_KM, BAREMES_A_CONFIRMER, avisDuBaremeAConfirmer, baremesAConfirmerDansLaConsigne }`)() as Copie
}

// La liste vidée dans la source : ce que la fonction dira le jour où la publication aura été relue et l'entrée retirée.
const LISTE_DE_LA_SOURCE = '  [2026, { fondement: "sur la confirmation du cabinet (septembre 2026)", attendue: "au printemps 2027" }],\n'
const sansLaListe = (source: string) => muter(source, [[LISTE_DE_LA_SOURCE, '']])

describe('agent-comptable : les millésimes du barème kilométrique repris de l’année d’avant (copie de src/lib)', () => {
  const copie = extraire(SOURCE)

  it('la liste et la phrase sont celles de src/lib, année par année, et les années du barème aussi', () => {
    expect([...copie.BAREMES_A_CONFIRMER]).toEqual([...BAREMES_A_CONFIRMER])
    expect(copie.BAREMES_KM.map((b) => b.annee)).toEqual(BAREMES.map((b) => b.annee))
    for (let annee = 2015; annee <= 2035; annee++) expect(copie.avisDuBaremeAConfirmer(annee), String(annee)).toBe(avisDuBaremeAConfirmer(annee))
    // La preuve n'est pas vide : au moins un millésime repris aujourd'hui, et sa phrase.
    expect(avisDuBaremeAConfirmer(2026)).toContain('n’est pas encore publié')
  })

  it('la consigne reçoit l’avis de chaque millésime repris, une fois ; la liste vide, rien', () => {
    const ajout = copie.baremesAConfirmerDansLaConsigne()
    for (const annee of BAREMES_A_CONFIRMER.keys()) {
      const avis = avisDuBaremeAConfirmer(annee)
      if (avis === null) continue
      expect(ajout.split(avis).length - 1, String(annee)).toBe(1)
      expect(ajout).toContain(`jamais le présenter comme le barème publié de ${annee}.`)
    }
    expect(extraire(sansLaListe(SOURCE)).baremesAConfirmerDansLaConsigne()).toBe('')
  })

  it('un millésime de la liste dont le barème n’est pas saisi ne se dit pas, comme à l’écran', () => {
    expect(BAREMES.some((b) => b.annee === 2030), 'l’année d’essai a désormais un barème : en choisir une autre').toBe(false)
    const c = extraire(muter(SOURCE, [[LISTE_DE_LA_SOURCE, `${LISTE_DE_LA_SOURCE}  [2030, { fondement: "fondement", attendue: "attendue" }],\n`]]))
    expect(c.BAREMES_A_CONFIRMER.has(2030)).toBe(true)
    expect(c.avisDuBaremeAConfirmer(2030)).toBeNull()
    expect(c.baremesAConfirmerDansLaConsigne()).toBe(copie.baremesAConfirmerDansLaConsigne())
  })
})

describe('agent-comptable : la consigne que le modèle reçoit le 15/01/2027 dit que le barème de 2026 est repris', () => {
  const contexte: Contexte = { entetesDuNavigateur: [] }
  const contrat = CONTRATS.find((c) => c.slug === 'agent-comptable')!
  let consigne: string | null = null
  let consigneDHier: string | null = null

  /** La consigne du premier scénario qui atteint le modèle, jouée sur `source` (la vraie, sans elle). */
  async function consigneDe(source?: string): Promise<{ nom: string; consigne: string } | null> {
    for (const scenario of contrat.scenarios) {
      const { monde, r } = await jouerScenario(contrat, scenario, contexte, source === undefined ? {} : { source })
      const demandes = (monde.notes.demandesAuModele ?? []) as { system?: unknown }[]
      if (r.statut === 200 && demandes.length > 0) return { nom: scenario.nom, consigne: String(demandes[0].system ?? '') }
    }
    return null
  }

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-15T10:00:00Z'))
    const vraie = await consigneDe()
    expect(vraie, 'aucun scénario n’atteint le modèle : la preuve serait vide').not.toBeNull()
    consigne = vraie!.consigne
    const hier = await consigneDe(sansLaListe(SOURCE))
    consigneDHier = hier?.nom === vraie!.nom ? hier.consigne : null
  }, 300_000)
  afterAll(() => { vi.useRealTimers() })

  it('la phrase du forfait porte l’avis de l’écran, et ce qu’il demande au modèle', () => {
    const avis = avisDuBaremeAConfirmer(2026)!
    expect(consigne).toContain(`avec le barème kilométrique de l'année pour justificatif. ${avis} Un forfait de 2026 se calcule donc `
      + 'sur un barème repris, pas encore confirmé : le dire en le citant, jamais le présenter comme le barème publié de 2026. Il compte en case BJ')
  })

  it('la liste vidée, la consigne d’hier, au caractère près', () => {
    expect(consigneDHier, 'le même scénario doit atteindre le modèle sous les deux sources').not.toBeNull()
    expect(consigneDHier).not.toContain('pas encore publié')
    expect(consigne!.replace(extraire(SOURCE).baremesAConfirmerDansLaConsigne(), '')).toBe(consigneDHier)
  })
})
