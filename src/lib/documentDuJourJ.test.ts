import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ControleReleveBancaire } from './types'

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

// jour-14#2 (relecture adverse des documents du 01/01/2027) : le § 4.4 ne donnait le remède que pour 2026, alors que 2025, saisie
// d'abord dans le même dossier, tombe dans le même piège — et qu'avec deux comptes sa validation se retient sans solde au 31/12/2025.
// Chaque forme qu'il dit pour 2025, jugée par le vrai module, et la phrase à envoyer au praticien.
describe('le § 4.4 dit les OFX de 2025 comme l’import et la validation les jugent', () => {
  const s44 = () => entre(DOCUMENT, '- **4.4', '- **4.5').replace(/\s+/g, ' ')
  const telecharge = { serveur: '2027-01-15', solde: { date: '2027-01-15', montant: 1000 } }
  const moisDe2025 = { ...telecharge, debut: '2025-03-01', fin: '2025-03-31', operations: [{ date: '2025-03-10', montant: -50 }] }
  const anneeSeule2025 = { ...telecharge, debut: '2025-01-01', fin: '2025-12-31', operations: [{ date: '2025-06-10', montant: -50 }] }
  const depuis2025 = { ...telecharge, debut: '2025-01-01', fin: '2027-01-15',
    operations: [{ date: '2025-06-10', montant: -50 }, { date: '2026-06-10', montant: -30 }, { date: '2027-01-15', montant: -20 }] }
  const controle = (o: Partial<ControleReleveBancaire>): ControleReleveBancaire => ({
    id: 'r1', dossier_id: 'd1', compte_bancaire_id: 'cb', source_fichier: 'depuis-2025.ofx', solde_initial: 0, solde_final: 0,
    somme_mouvements: 0, ecart: 0, coherent: true, periode_debut: null, periode_fin: null, created_at: '2027-01-15T10:00:00Z', ...o,
  })

  it('un OFX mensuel de 2025, ou de la seule année 2025, téléchargé en 2027 ne se contrôle pas, et le document le dit', async () => {
    const { ouvertureDeLOfx } = await import('./controleDeLOfxParLEnchainement')
    expect(ouvertureDeLOfx(moisDe2025, [], 'mars-2025.ofx').etat).toBe('sans_objet')
    expect(ouvertureDeLOfx(anneeSeule2025, [], '2025.ofx').etat).toBe('sans_objet')
    expect(s44()).toMatch(/Douze OFX mensuels de 2025, ou un OFX de la seule année 2025, ne se contrôlent pas/)
  })

  it('sans relevé contrôlé, aucun solde au 31/12/2025 ; avec deux comptes, le document dit la validation retenue', async () => {
    const { relevesAuTrenteEtUn } = await import('./releveAuTrenteEtUn')
    expect(relevesAuTrenteEtUn([], [{ date: '2025-03-10', montant: -50 }], 2025).soldes).toEqual([])
    expect(s44()).toMatch(/avec deux comptes, elle se retient — `ouverture-suivante-retenue` quand le second compte prend son 512 propre au 01\/01\/2026, `banque-partagee-retenue` sinon/)
    expect(s44()).toMatch(/`ouverture-sans-reprise` se tait/)
  })

  it('UN SEUL OFX du 01/01/2025 au jour même demande le solde du 01/01/2025, se contrôle jusqu’à la veille et dit le 31/12/2025', async () => {
    const { controleDeLOfx, ouvertureDeLOfx } = await import('./controleDeLOfxParLEnchainement')
    const { relevesAuTrenteEtUn } = await import('./releveAuTrenteEtUn')
    const ouverture = ouvertureDeLOfx(depuis2025, [], 'depuis-2025.ofx')
    if (ouverture.etat !== 'a_demander') throw new Error(`attendu à demander, rendu ${ouverture.etat}`)
    expect([ouverture.jour, ouverture.jourNonClos]).toEqual(['2025-01-01', '2027-01-15'])
    // Le solde du matin du 01/01/2025 qui boucle : 1 000 − (−50 − 30 − 20) = 1 100 au soir du 15/01/2027, 1 020 au soir du 14.
    const lu = controleDeLOfx(ouverture, depuis2025, { choix: 'saisi', texte: '1 100,00' })
    if (lu === null) throw new Error('attendu un contrôle')
    expect([lu.controle.dateInitiale, lu.controle.dateFinale, lu.controle.coherent, lu.convention]).toEqual(['2025-01-01', '2027-01-14', true, 'matin'])
    // Gardé en base, ce seul contrôle dit le solde au 31/12/2025 : 1 100 − 50.
    const garde = controle({ solde_initial: 1100, solde_final: 1020, somme_mouvements: -80, periode_debut: '2025-01-01', periode_fin: '2027-01-14', convention_du_solde: 'matin' })
    const lignes = [{ date: '2025-06-10', montant: -50 }, { date: '2026-06-10', montant: -30 }, { date: '2027-01-15', montant: -20 }]
    expect(relevesAuTrenteEtUn([garde], lignes, 2025).soldes.map((s) => (s.lu === null ? null : [s.lu, s.centimes]))).toEqual([['corrige', 105000]])
    expect(s44()).toMatch(/UN SEUL OFX du 01\/01\/2025 jusqu'au jour même du téléchargement se contrôle jusqu'à la veille de ce jour/)
    expect(s44()).toMatch(/ce seul contrôle couvre 2025 ET 2026 jusqu'à cette veille, et dit le solde du compte au 31\/12\/2025/)
  })

  it('la phrase à envoyer au praticien nomme les deux années et les trois formes, et écarte les OFX mois par mois', () => {
    const phrase = /\*\*Avant le jour J, le cabinet envoie au praticien\*\* : « ([^»]+) »/.exec(s44())?.[1] ?? ''
    expect(phrase).toMatch(/^Pour 2025 et 2026/)
    expect(phrase).toMatch(/CSV de ta banque qui porte les soldes/)
    expect(phrase).toMatch(/PDF de chaque relevé mensuel/)
    expect(phrase).toMatch(/un seul fichier OFX qui va du 1er janvier 2025 jusqu'au jour où tu le télécharges/)
    expect(phrase).toMatch(/N'envoie pas d'OFX mois par mois/)
  })
})
