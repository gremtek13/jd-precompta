import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// ci-workflows#2 (relecture adverse du 01/01/2027) : les minutes d'Actions que le cabinet ménage (décision du 16/12/2026,
// docs/passage-en-prive.md). Deux gardes, lus dans le TEXTE des flux — aucun analyseur YAML n'est au dépôt :
//  - un push sur une demande de fusion ouverte coupe le `verifier` qu'il rend dépassé, et rien d'autre : ni `main`, ni le
//    contrôle de la semaine, ni un lancement à la main (leur groupe est leur propre lancement, `github.run_id`) ;
//  - chaque job porte une durée maximale : sans elle, une suite qui ne rend pas la main occupe la machine six heures.

const RACINE = new URL('../../', import.meta.url)
const lire = (chemin: string) => readFileSync(new URL(chemin, RACINE), 'utf8')
const FLUX = ['.github/workflows/tests.yml', '.github/workflows/deploy.yml', '.github/workflows/deployer-fonction.yml'] as const

/** Les jobs d'un flux : chaque clé indentée de deux espaces sous `jobs:`, avec son bloc jusqu'au job suivant. */
function jobs(texte: string): Map<string, string> {
  const apres = texte.split(/^jobs:\s*$/m)[1]
  expect(apres, 'le flux n’a pas de bloc jobs').toBeDefined()
  const res = new Map<string, string>()
  const lignes = apres.split('\n')
  let nom: string | null = null
  let bloc: string[] = []
  for (const l of lignes) {
    const m = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(l)
    if (m) {
      if (nom) res.set(nom, bloc.join('\n'))
      nom = m[1]
      bloc = []
    } else if (nom) bloc.push(l)
  }
  if (nom) res.set(nom, bloc.join('\n'))
  return res
}

/** Le bloc `concurrency:` de tête d'un flux (hors des jobs), ou nul. */
function concurrenceDuFlux(texte: string): string | null {
  const tete = texte.split(/^jobs:\s*$/m)[0]
  const m = /^concurrency:\s*\n((?: {2}.*\n?)+)/m.exec(tete)
  return m ? m[1] : null
}

describe('les flux d’Actions ménagent les minutes (ci-workflows#2)', () => {
  it('tests.yml coupe le lancement dépassé d’une même demande de fusion, et lui seul', () => {
    const c = concurrenceDuFlux(lire('.github/workflows/tests.yml'))
    expect(c, 'tests.yml n’a pas de bloc concurrency').not.toBeNull()
    const groupe = /group:\s*(.+)/.exec(c!)?.[1] ?? ''
    const coupe = /cancel-in-progress:\s*(.+)/.exec(c!)?.[1] ?? ''
    // Le groupe d'une demande de fusion est son numéro ; celui de tout autre lancement, le lancement lui-même, qui ne se
    // heurte à aucun autre (un `github.ref` partagé remplacerait un contrôle de la semaine en attente par un lancement à la main).
    expect(groupe).toContain('github.event.pull_request.number')
    expect(groupe).toContain('github.run_id')
    expect(groupe).not.toMatch(/github\.ref\b/)
    // La coupure ne vaut que pour une demande de fusion.
    expect(coupe.trim()).toBe("${{ github.event_name == 'pull_request' }}")
  })

  it('deploy.yml garde son groupe « pages », inchangé', () => {
    const c = concurrenceDuFlux(lire('.github/workflows/deploy.yml'))
    expect(c).toMatch(/group:\s*pages/)
  })

  it.each(FLUX)('chaque job de %s porte une durée maximale', (chemin) => {
    const js = jobs(lire(chemin))
    expect(js.size).toBeGreaterThan(0)
    for (const [nom, bloc] of js) {
      expect(bloc, `${chemin} › ${nom} n’a pas de timeout-minutes`).toMatch(/^ {4}timeout-minutes:\s*\S+/m)
    }
  })

  it('la durée maximale de `verifier` dépend du lancement : plus large pour les quatre fuseaux', () => {
    const bloc = jobs(lire('.github/workflows/tests.yml')).get('verifier')!
    const ligne = /^ {4}timeout-minutes:\s*(.+)$/m.exec(bloc)?.[1] ?? ''
    const m = /\$\{\{ github\.event_name == 'pull_request' && (\d+) \|\| (\d+) \}\}/.exec(ligne)
    expect(m, ligne).not.toBeNull()
    const [demande, semaine] = [Number(m![1]), Number(m![2])]
    // Mesuré du 20 au 29/12/2026 : une demande de fusion de 20 à 32 minutes, le contrôle de la semaine de 58 à 63.
    expect(demande).toBeGreaterThanOrEqual(45)
    expect(semaine).toBeGreaterThanOrEqual(90)
    expect(semaine).toBeGreaterThan(demande)
  })
})
