import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// AUCUN ÉCRAN À `espace` NE DIT AU CLIENT LE MESSAGE BRUT DE LA BASE (PRAT4-Q1, 02/12/2026). Les écrans qui servent les deux
// espaces disaient, côté client, « Tes articles ne s’affichent pas : permission denied for table articles. » : le motif d'une
// lecture ratée, interpolé tel quel. La règle (PRAT-Q1) : au cabinet la phrase puis le message, au client la phrase seule, le
// message en infobulle — `motifSelonLEspace` (lib/motifAuClient.ts), ou `scinderLeMotif`, ou `BandeauLecturePartielle` sous
// `technique`. Le scanner part de TOUT : chaque `.tsx` de `src/` (hors des tests) qui distingue les deux espaces, et dans
// chacun :
//  1. toute interpolation rendue d'un `….echec` ou d'un `….motif` — `{x.motif}` dans le JSX, `${x.motif}` dans un gabarit —
//     est une faute (un attribut `motif={…}` ne l'est pas : il passe à un composant qui juge l'espace) ;
//  2. toute lecture ratée gardée par son message (`echec: messageErreur(`) est une faute : l'échec garde l'erreur, et l'écran
//     la compose sous la phrase de son espace.
// Une exception porte sa raison ET son nombre ; un plancher distingue « zéro faute » d'« aveugle ».

const RACINE = join(__dirname, '..', '..')

function sources(dossier: string): string[] {
  const rendu: string[] = []
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) {
      if (nom === 'node_modules' || chemin === join(RACINE, 'src', 'test')) continue
      rendu.push(...sources(chemin))
    } else if (/\.tsx$/.test(nom) && !/\.test\.tsx$/.test(nom)) {
      rendu.push(chemin)
    }
  }
  return rendu
}

/** Un écran qui distingue les deux espaces : il compare `espace`, ou le reçoit typé. */
function distingueLesEspaces(texte: string): boolean {
  return /espace === '(client|cabinet)'|espace: EspaceVentes|espace: 'cabinet' \| 'client'|espace: 'client' \| 'cabinet'/.test(texte)
}

/** Les fautes d'un texte : chaque interpolation rendue d'un motif ou d'un échec, chaque échec gardé par son message. */
function fautesDuTexte(texte: string): string[] {
  const fautes: string[] = []
  // `{x.motif}` hors d'un attribut (`motif={x.motif}` : le `{` suit un `=`), et `${x.motif}` d'un gabarit.
  for (const m of texte.matchAll(/(\$?)\{\s*([A-Za-z_][\w?.]*\.(?:echec|motif))\s*\}/g)) {
    const avant = texte[(m.index ?? 0) - 1]
    if (m[1] === '' && avant === '=') continue
    fautes.push(`${m[1]}{${m[2]}}`)
  }
  for (const m of texte.matchAll(/echec:\s*messageErreur\(/g)) fautes.push(m[0])
  return fautes
}

// Les exceptions : le fichier, ce qui s'y lit, sa raison, et son nombre exact.
const EXCEPTIONS: { fichier: string; forme: string; nombre: number; raison: string }[] = [
  {
    fichier: 'src/pages/dossier/DevisApercu.tsx', forme: '${apercu.motif}', nombre: 1,
    raison: 'le motif est une phrase de l’application (lib/devis.ts, `ceQueLeDevisImprime`), jamais un message de la base',
  },
  {
    fichier: 'src/pages/dossier/EncaissementsFactureModal.tsx', forme: '${etape.motif}', nombre: 1,
    raison: 'le motif de la contre-passation, saisi par le cabinet lui-même, que la confirmation lui relit',
  },
  {
    fichier: 'src/components/FactureAssuranceMaladie.tsx', forme: '${lu.motif}', nombre: 1,
    raison: 'la branche du cabinet seul ; celle du client passe par `scinderLeMotif`, le message en infobulle',
  },
  {
    fichier: 'src/components/PaiementsAssuranceMaladie.tsx', forme: '${lu.motif}', nombre: 1,
    raison: 'la branche du cabinet seul ; celle du client passe par `scinderLeMotif`, le message en infobulle',
  },
  {
    fichier: 'src/pages/dossier/FacturesTab.tsx', forme: '${original.motif}', nombre: 1,
    raison: 'l’original d’une facture reprise ne s’ouvre qu’au cabinet (`originalOuvrable` exige `espace === \'cabinet\'`, FACT-REPRISE-Q1) : le client ne voit jamais ce motif',
  },
  {
    fichier: 'src/pages/dossier/PlateformeClientModal.tsx', forme: '{liste.motif}', nombre: 1,
    raison: 'la liste à importer, sous `auCabinet` : la réception reste au cabinet, le client ne la voit jamais',
  },
  {
    fichier: 'src/pages/dossier/PlateformeClientModal.tsx', forme: '{ventesDuBilan.motif}', nombre: 1,
    raison: 'le bilan d’un import, sous `auCabinet` : la réception reste au cabinet, le client ne le voit jamais',
  },
  {
    fichier: 'src/pages/dossier/TransmissionFactureModal.tsx', forme: '${lecture.motif}', nombre: 1,
    raison: 'le motif se compose en parenthèse finale (PRAT3-Q1), puis se rend par `motifSelonLEspace`',
  },
]

describe('aucun écran à `espace` ne dit au client le message brut de la base (PRAT4-Q1)', () => {
  const ecrans = sources(join(RACINE, 'src'))
    .map((chemin) => ({ fichier: relative(RACINE, chemin).split('\\').join('/'), texte: readFileSync(chemin, 'utf8') }))
    .filter((e) => distingueLesEspaces(e.texte))

  it('le plancher : le scanner voit les écrans des ventes, ceux de l’assurance maladie, et leurs formes', () => {
    expect(ecrans.length).toBeGreaterThanOrEqual(30)
    const vus = new Set(ecrans.map((e) => e.fichier))
    for (const f of ['src/pages/dossier/ArticlesVue.tsx', 'src/pages/dossier/ContactsVue.tsx', 'src/pages/dossier/ReglementsSection.tsx',
      'src/pages/dossier/DevisVue.tsx', 'src/pages/dossier/DevisSaisieModal.tsx', 'src/pages/dossier/FactureFormModal.tsx',
      'src/pages/dossier/AdresseReceptionModal.tsx']) expect(vus, f).toContain(f)
    // Les exceptions sont vues : un scanner aveugle à `${x.motif}` ne les trouverait pas.
    expect(ecrans.reduce((n, e) => n + fautesDuTexte(e.texte).length, 0)).toBe(EXCEPTIONS.reduce((n, x) => n + x.nombre, 0))
  })

  it('aucune faute hors des exceptions, chacune à son nombre exact', () => {
    const rendu: Record<string, number> = {}
    for (const e of ecrans) for (const f of fautesDuTexte(e.texte)) rendu[`${e.fichier} ${f}`] = (rendu[`${e.fichier} ${f}`] ?? 0) + 1
    expect(rendu).toEqual(Object.fromEntries(EXCEPTIONS.map((x) => [`${x.fichier} ${x.forme}`, x.nombre])))
  })

  it('un défaut planté se voit : l’échec interpolé, le motif d’un gabarit, l’échec gardé par son message', () => {
    expect(fautesDuTexte("<p>{espace === 'client' ? 'Tes articles' : 'Les articles'} : {courante.echec}.</p>")).toEqual(['{courante.echec}'])
    expect(fautesDuTexte('`Les devis ne s’affichent pas : ${lu.motif}.`')).toEqual(['${lu.motif}'])
    expect(fautesDuTexte("setLecture({ cle, echec: messageErreur(e, 'les articles n’ont pas pu être lus') })")).toEqual(['echec: messageErreur('])
    expect(fautesDuTexte('(<span>{lecture?.echec}</span>)')).toEqual(['{lecture?.echec}'])
    // Un attribut passe à un composant qui juge l'espace : pas une faute.
    expect(fautesDuTexte('<BandeauLecturePartielle motif={lu.imports.motif} technique={false} />')).toEqual([])
    expect(distingueLesEspaces("const client = espace === 'client'")).toBe(true)
    expect(distingueLesEspaces('const x = 1')).toBe(false)
  })
})
