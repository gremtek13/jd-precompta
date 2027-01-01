import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// docs-jour-j#1 à #4 (relecture adverse du 01/01/2027) : docs/jour-j-premier-dossier-reel.md confronté au dépôt, là où le dépôt
// tranche. outils/repetition/jourJEnBase.mts le rejoue en base (une réplique, la veille) ; ce test tient en CI ce qui se lit sans base :
//  - la chaîne recopiée au § 1.1 est celle de outils/preparees/tableau.json, et chaque puce est une préparée du tableau ;
//  - chaque constante que le § 1.5 dit baissée vaut `false` dans le dépôt, chaque constante qu'il dit levée vaut `true` ;
//  - le bloc G ne rend qu'une copie des fichiers ATTESTÉE (son manifeste rechargé, `rangee_le` posé) ;
//  - une fonction que CLAUDE.md dit « à redéployer » a son geste au § 1.2.

const RACINE = new URL('../../', import.meta.url)
const lire = (chemin: string) => readFileSync(new URL(chemin, RACINE), 'utf8')
const DOCUMENT = lire('docs/jour-j-premier-dossier-reel.md')
const TABLEAU = JSON.parse(lire('outils/preparees/tableau.json')) as { ordre_de_la_chaine: string[]; preparees: { no: string }[] }

function entre(texte: string, debut: string, fin: string): string {
  const d = texte.indexOf(debut)
  expect(d, `« ${debut} » introuvable`).toBeGreaterThanOrEqual(0)
  const f = texte.indexOf(fin, d + debut.length)
  expect(f, `« ${fin} » introuvable après « ${debut} »`).toBeGreaterThan(d)
  return texte.slice(d + debut.length, f)
}

/** Toutes les sources TypeScript de src/lib et des Edge Functions, hors des tests. */
function sources(): string {
  const morceaux: string[] = []
  const parcourir = (dossier: string) => {
    for (const e of readdirSync(new URL(dossier, RACINE), { withFileTypes: true })) {
      const chemin = `${dossier}${e.name}`
      if (e.isDirectory()) parcourir(`${chemin}/`)
      else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) morceaux.push(lire(chemin))
    }
  }
  parcourir('src/lib/')
  parcourir('supabase/functions/')
  return morceaux.join('\n')
}
const SOURCES = sources()
/** Les valeurs qu'une constante en capitales reçoit dans le dépôt (`const X = true`, `export const X: boolean = false`). */
function valeurs(nom: string): boolean[] {
  return [...SOURCES.matchAll(new RegExp(String.raw`\bconst ${nom}(?::\s*boolean)?\s*=\s*(true|false)\b`, 'g'))].map((m) => m[1] === 'true')
}
const constantes = (texte: string) => [...new Set([...texte.matchAll(/`([A-Z][A-Z0-9_]{5,})`/g)].map((m) => m[1]))]

describe('le document du jour J dit l’état du dépôt', () => {
  const s11 = entre(DOCUMENT, '- **1.1', '- **1.2')

  it('§ 1.1 : la chaîne recopiée est celle du tableau, et chaque puce une préparée du tableau', () => {
    const recopiee = entre(s11, 'tableau.json` :', ';').split(',').flatMap((m) => {
      const plage = /^\s*(\d+) à (\d+)\s*$/.exec(m)
      return plage ? Array.from({ length: Number(plage[2]) - Number(plage[1]) + 1 }, (_, i) => String(Number(plage[1]) + i)) : [m.trim()]
    })
    expect(recopiee).toEqual(TABLEAU.ordre_de_la_chaine)
    const puces = s11.split(/\*\*(\d+)\*\*(?= `?[a-z_(])/).filter((_, i) => i % 2 === 1)
    const horsDuDossier = ['12', '13', '14', '15', '16', '17', '18', '29', '20']
    expect(puces).toEqual(TABLEAU.ordre_de_la_chaine.filter((n) => !horsDuDossier.includes(n)))
    for (const no of puces) expect(TABLEAU.preparees.map((p) => p.no), no).toContain(no)
  })

  it('§ 1.5 : les constantes dites baissées valent false, les levées true', () => {
    const s15 = entre(DOCUMENT, '- **1.5', '## 2.')
    const baisses = constantes(entre(s15, '**Baissés**', '**Levés**'))
    const leves = constantes(s15.slice(s15.indexOf('**Levés**')))
    expect(baisses.length).toBeGreaterThan(10)
    expect(leves.length).toBeGreaterThan(10)
    for (const nom of baisses) {
      const v = valeurs(nom)
      expect(v.length, `${nom} introuvable dans le dépôt`).toBeGreaterThan(0)
      expect(v, `${nom}, dite baissée`).not.toContain(true)
    }
    for (const nom of leves) {
      const v = valeurs(nom)
      expect(v.length, `${nom} introuvable dans le dépôt`).toBeGreaterThan(0)
      expect(v, `${nom}, dite levée`).not.toContain(false)
    }
  })

  it('le bloc G ne rend qu’une copie des fichiers attestée (rangee_le posé)', () => {
    const g = entre(DOCUMENT, '-- G.', '-- H.')
    expect(g).toMatch(/from copies_des_fichiers\s+where rangee_le is not null/)
    expect(g).toMatch(/select [^;]*\brangee_le\b/)
  })

  it('une fonction que CLAUDE.md dit à redéployer a son geste au § 1.2', () => {
    const claude = lire('CLAUDE.md')
    const s12 = entre(DOCUMENT, '- **1.2', '- **1.3')
    // RECEP-BUDGET-Q1 (A) : la garde de receive-email, au dépôt et pas en production (v40, d'avant elle).
    if (/RECEP-BUDGET-Q1 \(A\), à redéployer/.test(claude)) {
      expect(s12).toContain('`receive-email` à redéployer')
      expect(s12).toContain('RECEP-BUDGET-Q1')
      expect(entre(DOCUMENT, '## 6.', '## 7.')).toMatch(/redéploiement de `receive-email`/)
    }
  })
})

// an-jour-j#2 (relecture du passage à 2027) : le § 4.4 disait qu'un OFX se contrôle par l'enchaînement, sans le cas d'un OFX d'un
// mois passé téléchargé plus tard, au solde du jour du téléchargement. Les deux cas qu'il dit, jugés par le vrai module.
describe('le § 4.4 dit les OFX de 2026 comme l’import les contrôle', () => {
  const s44 = () => entre(DOCUMENT, '- **4.4', '- **4.5').replace(/\s+/g, ' ')
  const mois = { debut: '2026-01-01', fin: '2026-01-31', serveur: '2027-01-15', solde: { date: '2027-01-15', montant: 1000 },
    operations: [{ date: '2026-01-10', montant: -50 }] }
  const annee = { debut: '2026-01-01', fin: '2027-01-15', serveur: '2027-01-15', solde: { date: '2027-01-15', montant: 1000 },
    operations: [{ date: '2026-06-10', montant: -50 }, { date: '2027-01-15', montant: -20 }] }
  const fin2025 = { source_fichier: 'releve-2025-12.csv', coherent: true, periode_debut: '2025-12-01', periode_fin: '2025-12-31', solde_final: 1070 }

  it('l’OFX d’un mois téléchargé le 15/01/2027 ne se contrôle pas, même enchaînable, et le document le dit', async () => {
    const { ouvertureDeLOfx } = await import('./controleDeLOfxParLEnchainement')
    expect(ouvertureDeLOfx(mois, [fin2025], 'janvier.ofx').etat).toBe('sans_objet')
    expect(s44()).toMatch(/Un OFX d'un mois passé, téléchargé plus tard, ne se contrôle d'ordinaire PAS/)
    expect(s44()).toMatch(/Douze OFX mensuels de 2026 téléchargés le 15\/01\/2027 laissent ainsi toute l'année non couverte/)
  })

  it('UN SEUL OFX du 01/01/2026 au jour même se contrôle jusqu’à la veille, enchaîné à 2025 ou par le solde saisi', async () => {
    const { ouvertureDeLOfx } = await import('./controleDeLOfxParLEnchainement')
    const enchaine = ouvertureDeLOfx(annee, [fin2025], 'annee.ofx')
    if (enchaine.etat !== 'par_l_enchainement') throw new Error(`attendu enchaîné, rendu ${enchaine.etat}`)
    expect([enchaine.controle.dateInitiale, enchaine.controle.dateFinale, enchaine.jourNonClos]).toEqual(['2026-01-01', '2027-01-14', '2027-01-15'])
    expect(enchaine.controle.coherent).toBe(true)
    expect(ouvertureDeLOfx(annee, [], 'annee.ofx').etat).toBe('a_demander')
    expect(s44()).toMatch(/UN SEUL OFX qui va du 01\/01\/2026 jusqu'au jour même du téléchargement/)
    expect(s44()).toMatch(/le contrôle s'arrête à la veille/)
  })
})
