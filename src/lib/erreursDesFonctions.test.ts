import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// L'ERREUR D'UN `functions.invoke()` NE S'AFFICHE QUE PAR lib/invokeErreur.ts (12/12/2026).
//
// supabase-js rend sur un refus une `FunctionsHttpError`, une `FunctionsRelayError` ou une `FunctionsFetchError`, dont le
// `message` est de l'anglais de bibliothèque (« Edge Function returned a non-2xx status code », « Failed to send a request to
// the Edge Function ») ; sur une réponse 2xx illisible, l'erreur d'un `JSON.parse`. La phrase de la fonction n'est que dans le
// corps de la réponse, et la cause d'un refus sans phrase (la session expirée, le délai de la plateforme, la connexion perdue)
// dans son statut : `extraireErreurFonction` lit les deux, et l'assistant y passe ses mots (`messageDErreurDeLAssistant`).
//
// Le scanner part de TOUT `src/` (hors tests) : chaque `functions.invoke` y est un site. Le nom sous lequel il destructure son
// erreur se lit dans l'instruction (`const { data, error: invokeError } = await supabase.functions.invoke…`) ; une autre forme
// est une forme NON RECONNUE, en faute sauf inscrite avec sa raison et son nombre. Dans le corps qui suit — jusqu'au prochain
// `functions.invoke`, `.from(` ou `.rpc(`, qui peuvent rendre une autre `error`, et quarante lignes au plus —, l'erreur doit
// passer par le module, et ne jamais s'afficher par son `message`, `messageErreur` (fait pour les erreurs de la base), `String`,
// un gabarit, ni être levée telle quelle.

function sources(racine: string): string[] {
  return readdirSync(racine).flatMap((nom) => {
    const chemin = join(racine, nom)
    if (statSync(chemin).isDirectory()) return sources(chemin)
    if (!/\.tsx?$/.test(nom) || nom.includes('.test.')) return []
    return [chemin]
  })
}

/** Le texte sans ses lignes de commentaire (remplacées par des lignes vides : les numéros restent justes). */
function sansCommentaires(texte: string): string {
  return texte.split('\n').map((ligne) => (/^\s*(\/\/|\*|\/\*)/.test(ligne) ? '' : ligne)).join('\n')
}

const INVOKE = /\bfunctions\s*\.\s*invoke\s*[<(]/g
const FIN_DU_CORPS = /\bfunctions\s*\.\s*invoke\s*[<(]|\.from\(|\.rpc\(/
const LIGNES_DU_CORPS = 40

interface Site {
  ligne: number
  /** Le nom de l'erreur destructurée, ou nul : une forme non reconnue. */
  nom: string | null
  /** L'erreur passe par `extraireErreurFonction` ou `messageDErreurDeLAssistant`. */
  lue: boolean
  fautes: string[]
}

function nomDeLErreur(avant: string): string | null {
  const destructure = /const\s*\{([^{}]*)\}\s*=\s*await\s+supabase\s*\.\s*$/.exec(avant)
  if (!destructure) return null
  const renommee = /\berror\s*:\s*([A-Za-z_$][\w$]*)/.exec(destructure[1])
  if (renommee) return renommee[1]
  return /\berror\b/.test(destructure[1]) ? 'error' : null
}

function sitesDe(texteBrut: string): Site[] {
  const texte = sansCommentaires(texteBrut)
  const sites: Site[] = []
  for (const m of texte.matchAll(INVOKE)) {
    const debut = m.index
    const ligne = texte.slice(0, debut).split('\n').length
    const nom = nomDeLErreur(texte.slice(Math.max(0, debut - 400), debut))
    const suite = texte.slice(debut + m[0].length)
    const fin = suite.search(FIN_DU_CORPS)
    const corps = (fin < 0 ? suite : suite.slice(0, fin)).split('\n').slice(0, LIGNES_DU_CORPS).join('\n')
    if (nom === null) { sites.push({ ligne, nom, lue: false, fautes: [] }); continue }
    const n = nom.replace(/\$/g, '\\$')
    const lue = new RegExp(`\\b(?:extraireErreurFonction|messageDErreurDeLAssistant)\\(\\s*${n}\\b`).test(corps)
    const fautes = [
      new RegExp(`\\b${n}\\s*\\??\\.\\s*message\\b`),
      new RegExp(`\\bmessageErreur\\(\\s*${n}\\b`),
      new RegExp(`\\bString\\(\\s*${n}\\s*\\)`),
      new RegExp(`\\$\\{\\s*${n}\\b`),
      new RegExp(`\\bthrow\\s+${n}\\b`),
    ].flatMap((motif) => corps.split('\n').filter((l) => motif.test(l)).map((l) => l.trim()))
    sites.push({ ligne, nom, lue, fautes })
  }
  return sites
}

/** Les sites dont la forme n'est pas reconnue, par fichier, au nombre près, chacun avec la raison qui les rend sûrs. */
const FORMES_ADMISES: Record<string, { nombre: number; raison: string }> = {
  'src/pages/dossier/TransmissionFactureModal.tsx': {
    nombre: 1,
    raison: 'dans un `Promise.all` : son résultat `statutSuperpdp` porte l’erreur, que `extraireErreurFonction` lit (lireCanaux).',
  },
}

/** Les sites dont l'erreur n'est jamais affichée, par fichier, au nombre près. */
const ERREURS_TUES: Record<string, { nombre: number; raison: string }> = {
  'src/lib/tauxChange.ts': {
    nombre: 1,
    raison: 'le taux absent rend nul et se journalise : la pièce s’enregistre sans conversion, signalée (lib/controles.ts).',
  },
}

const tous = sources('src').map((fichier) => ({ fichier, sites: sitesDe(readFileSync(fichier, 'utf8')) })).filter((f) => f.sites.length > 0)

function parFichier(filtre: (s: Site) => boolean): Record<string, number> {
  const vus: Record<string, number> = {}
  for (const { fichier, sites } of tous) {
    const n = sites.filter(filtre).length
    if (n > 0) vus[fichier] = n
  }
  return vus
}

const nombres = (admis: Record<string, { nombre: number }>) => Object.fromEntries(Object.entries(admis).map(([f, a]) => [f, a.nombre]))

describe('l’erreur d’un `functions.invoke()` ne s’affiche que par lib/invokeErreur.ts', () => {
  it('le balayage atteint les sites — sinon « zéro faute » ne voudrait rien dire', () => {
    const sites = tous.flatMap((f) => f.sites)
    expect(sites.length).toBeGreaterThanOrEqual(20)
    expect(sites.filter((s) => s.lue).length).toBeGreaterThanOrEqual(18)
  })

  it('chaque site destructure son erreur sous un nom, hors des formes inscrites, au nombre près', () => {
    expect(parFichier((s) => s.nom === null)).toEqual(nombres(FORMES_ADMISES))
  })

  it('chaque erreur passe par le module, hors des erreurs tues inscrites, au nombre près', () => {
    expect(parFichier((s) => s.nom !== null && !s.lue)).toEqual(nombres(ERREURS_TUES))
  })

  it('aucune n’est affichée par son message, `messageErreur`, `String`, un gabarit, ni levée telle quelle', () => {
    const enFaute = tous.flatMap(({ fichier, sites }) => sites.flatMap((s) => s.fautes.map((f) => `${fichier}:${s.ligne} :: ${f}`)))
    expect(enFaute).toEqual([])
  })

  it('et le scanner voit encore quelque chose — défauts PLANTÉS, et leurs voisins corrects', () => {
    const fautif = [
      "  const { data, error: invokeError } = await supabase.functions.invoke<{ ok?: boolean }>('send-email', {",
      '    body: { dossierId },',
      '  })',
      '  if (invokeError) setErreur(invokeError.message)',
    ].join('\n')
    expect(sitesDe(fautif)).toEqual([{ ligne: 1, nom: 'invokeError', lue: false, fautes: ['if (invokeError) setErreur(invokeError.message)'] }])

    const autresFautes = [
      "  const { error } = await supabase.functions.invoke('send-email', { body: {} })",
      '  if (error) throw error',
      '  setErreur(messageErreur(error, "repli"))',
      '  setErreur(`Échec : ${error}`)',
      '  setErreur(String(error))',
    ].join('\n')
    expect(sitesDe(autresFautes)[0].fautes).toHaveLength(4)

    const juste = [
      "  const { data, error } = await supabase.functions.invoke('send-email', { body: {} })",
      "  if (error) setErreur(await extraireErreurFonction(error, 'Échec de l’envoi.'))",
      '  // setErreur(error.message) — cité pour l’expliquer',
    ].join('\n')
    expect(sitesDe(juste)).toEqual([{ ligne: 1, nom: 'error', lue: true, fautes: [] }])

    // Le corps s'arrête à la lecture suivante, dont l'`error` est une autre : elle ne compte ni pour ni contre le site.
    const lectureSuivante = [
      "  const { error } = await supabase.functions.invoke('send-email', { body: {} })",
      "  const { error: e2 } = await supabase.from('pieces').select('id')",
      '  setErreur(error.message)',
    ].join('\n')
    expect(sitesDe(lectureSuivante)[0]).toMatchObject({ lue: false, fautes: [] })

    expect(sitesDe("  const [a, b] = await Promise.all([lire(), supabase.functions.invoke('x', {})])")).toEqual([
      { ligne: 1, nom: null, lue: false, fautes: [] },
    ])
  })
})
