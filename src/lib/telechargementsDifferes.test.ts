import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// UN TÉLÉCHARGEMENT NE LIBÈRE SON ADRESSE QU'APRÈS UNE MINUTE (12/12/2026, relecture de l'onglet Écritures). Neuf copies d'un
// même geste — un lien `download` cliqué — révoquaient l'adresse locale juste après `a.click()` : Safari sur iPhone, où le
// cabinet suit l'application, peut alors annuler le téléchargement sans rien dire. Le geste vit désormais dans
// `lib/telechargement.ts` seul, qui libère l'adresse après `DELAI_AVANT_LIBERATION_MS`.
//
// Le scanner part de TOUT `src/` hors des tests : `revokeObjectURL` n'y apparaît que dans le module, et dans les exceptions
// nommées ci-dessous, chacune avec sa raison et son nombre d'occurrences au compte près. Une copie nouvelle — ou une exception
// qui gagne une révocation — est une faute. Un plancher dit que le scanner a bien lu.

const racine = (chemin: string) => new URL(`../../${chemin}`, import.meta.url)

const MODULE = 'src/lib/telechargement.ts'

/** Les fichiers qui révoquent une adresse locale hors d'un téléchargement : un APERÇU, libéré quand il quitte l'écran. */
const EXCEPTIONS: Record<string, { raison: string; nombre: number }> = {
  'src/components/ApercuDuFichier.tsx': {
    raison: 'l’aperçu d’un fichier local choisi, libéré au démontage de l’aperçu (aucun téléchargement)', nombre: 1,
  },
  'src/pages/CabinetBrandingPage.tsx': {
    raison: 'l’aperçu du logo choisi, libéré quand le choix change ou que la page part', nombre: 1,
  },
  'src/pages/dossier/LogoDesFactures.tsx': {
    raison: 'l’aperçu du logo des factures, libéré quand il est remplacé ou que la carte part', nombre: 3,
  },
  'src/pages/dossier/FactureApercu.tsx': {
    raison: 'le logo vérifié d’une facture affichée, libéré quand l’aperçu part', nombre: 1,
  },
  'src/lib/conversionHeic.ts': {
    raison: 'la photo HEIC décodée par un élément <img>, son adresse libérée avec l’image décodée (aucun téléchargement)', nombre: 1,
  },
  'src/lib/branding.ts': {
    raison: 'le manifeste de l’application installée, remplacé par celui du cabinet suivant (une adresse vivante, pas un fichier)',
    nombre: 2,
  },
}

function sources(): Map<string, string> {
  const lus = new Map<string, string>()
  for (const f of readdirSync(racine('src/'), { recursive: true }) as string[]) {
    if (/\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)) lus.set(`src/${f.replaceAll('\\', '/')}`, readFileSync(racine(`src/${f}`), 'utf8'))
  }
  return lus
}

const compter = (texte: string, motif: RegExp) => (texte.match(motif) ?? []).length

describe('les téléchargements passent par lib/telechargement.ts', () => {
  const lus = sources()

  it('lit tout src/ (plancher)', () => {
    expect(lus.size).toBeGreaterThan(500)
    expect(lus.has(MODULE)).toBe(true)
    // Un seul APPEL dans le module (son en-tête nomme la fonction sans l'appeler).
    expect(compter(lus.get(MODULE) ?? '', /revokeObjectURL\(/g)).toBe(1)
    expect(lus.get(MODULE)).toMatch(/setTimeout\(/)
  })

  it('aucune révocation hors du module, sauf les aperçus nommés, au compte près', () => {
    const trouvees: Record<string, number> = {}
    for (const [chemin, texte] of lus) {
      if (chemin === MODULE) continue
      const n = compter(texte, /revokeObjectURL/g)
      if (n > 0) trouvees[chemin] = n
    }
    expect(trouvees).toEqual(Object.fromEntries(Object.entries(EXCEPTIONS).map(([c, e]) => [c, e.nombre])))
  })

  it('aucun lien `download` posé hors du module', () => {
    const fautes = [...lus].filter(([chemin, texte]) => chemin !== MODULE && /\.download\s*=/.test(texte)).map(([c]) => c)
    expect(fautes).toEqual([])
  })

  it('le scanner voit une copie plantée', () => {
    const plantee = 'a.click()\nURL.revokeObjectURL(url)\n'
    expect(compter(plantee, /revokeObjectURL/g)).toBe(1)
    expect(/\.download\s*=/.test('lien.download = nom')).toBe(true)
  })
})
