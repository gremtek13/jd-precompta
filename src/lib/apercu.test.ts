import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Le JOURNAL ordonné de ce qui se passe : c'est l'ordre qui prouve que l'onglet s'ouvre DANS le geste, avant toute attente.
const faux = vi.hoisted(() => ({
  url: 'https://exemple/fichier.pdf' as string | null,
  erreur: null as { message: string } | null,
  leve: false,
  /** Retenue, la signature ne revient qu'à `liberer()`. */
  retenir: false,
  liberer: null as null | (() => void),
  appels: [] as { seau: string; chemin: string; secondes: number; options?: { download?: string } }[],
  journal: [] as string[],
}))

vi.mock('./supabase', () => ({
  supabase: {
    storage: {
      from: (seau: string) => ({
        createSignedUrl: (chemin: string, secondes: number, options?: { download?: string }) => {
          faux.appels.push({ seau, chemin, secondes, ...(options ? { options } : {}) })
          faux.journal.push('signer')
          if (faux.leve) return Promise.reject(new Error('Failed to fetch'))
          const reponse = faux.erreur || !faux.url
            ? { data: null, error: faux.erreur }
            : { data: { signedUrl: faux.url }, error: null }
          if (!faux.retenir) return Promise.resolve(reponse)
          return new Promise((r) => { faux.liberer = () => r(reponse) })
        },
      }),
    },
  },
}))

const { ouvrirApercu, telechargerDuStockage, ouvrirApercuDans, reserverUnOnglet, fermerLOnglet, OUVERTURE_BLOQUEE_AU_CABINET } = await import('./apercu')

// Ce que `window.open` a reçu, ce qu'il a rendu, et ce qu'est devenu l'onglet. Le RETOUR est tout l'enjeu : c'est le seul
// signal qu'un navigateur donne quand il refuse une fenêtre surgissante.
interface Onglet { opener: unknown; closed: boolean; adresse: string | null; openerALaNavigation: unknown }
const ouvert = { appels: [] as { url: string; options?: string }[], bloque: false, onglets: [] as Onglet[] }

beforeEach(() => {
  faux.url = 'https://exemple/fichier.pdf'
  faux.erreur = null
  faux.leve = false
  faux.retenir = false
  faux.liberer = null
  faux.appels = []
  faux.journal = []
  ouvert.appels = []
  ouvert.bloque = false
  ouvert.onglets = []
  vi.stubGlobal('window', {
    // Le faux MODÉLISE la règle du navigateur qui décide de toute la conception de ce module : avec
    // le mot-clé `noopener`, la spécification HTML refuse de rendre une référence à l'ouvrant, donc
    // `window.open` rend `null` MÊME QUAND IL RÉUSSIT. Sans cette fidélité-là, remettre `noopener`
    // passerait inaperçu — et le module perdrait silencieusement sa seule façon de voir un blocage.
    open: (url: string, _cible?: string, options?: string) => {
      ouvert.appels.push({ url, options })
      faux.journal.push(`ouvrir(${JSON.stringify(url)})`)
      if (ouvert.bloque || (options ?? '').includes('noopener')) return null
      const onglet: Onglet = { opener: 'la page ouvrante', closed: false, adresse: null, openerALaNavigation: undefined }
      ouvert.onglets.push(onglet)
      return {
        get opener() { return onglet.opener },
        set opener(v: unknown) { onglet.opener = v },
        get closed() { return onglet.closed },
        close: () => { onglet.closed = true; faux.journal.push('fermer') },
        location: {
          replace: (adresse: string) => {
            onglet.adresse = adresse
            onglet.openerALaNavigation = onglet.opener
            faux.journal.push(`mener(${adresse})`)
          },
        },
      }
    },
  })
})

afterEach(() => { vi.unstubAllGlobals() })

describe('ouvrirApercu', () => {
  it('ouvre l’onglet VIDE de façon synchrone, avant toute attente, puis lui donne l’adresse quand elle arrive (Safari iOS)', async () => {
    faux.retenir = true
    // PAS d'`await` ici : ce qui est au journal au retour de l'appel s'est fait DANS le geste. Safari iOS refuse toute fenêtre
    // ouverte après une attente ; ouvrir après la signature (le code d'avant le 18/12/2026) laisserait ici le journal à
    // ['signer'], sans onglet.
    const promesse = ouvrirApercu('pieces', 'd1/facture.pdf', 300, 'd1')
    expect(faux.journal).toEqual(['ouvrir("")', 'signer'])
    expect(ouvert.onglets).toHaveLength(1)
    expect(ouvert.onglets[0].adresse).toBeNull()
    // La référence de l'onglet vers cette page est coupée dès son ouverture, pendant qu'il est encore vide.
    expect(ouvert.onglets[0].opener).toBeNull()

    faux.liberer!()
    expect(await promesse).toEqual({ ok: true })
    expect(faux.journal).toEqual(['ouvrir("")', 'signer', 'mener(https://exemple/fichier.pdf)'])
    expect(faux.appels).toEqual([{ seau: 'pieces', chemin: 'd1/facture.pdf', secondes: 300 }])
    // Et elle l'était encore quand l'adresse du stockage y est arrivée : jamais l'adresse signée liée à nous.
    expect(ouvert.onglets[0].openerALaNavigation).toBeNull()
  })

  it('ouvre sans `noopener` : le retour de `window.open` reste lisible', async () => {
    await ouvrirApercu('pieces', 'd1/facture.pdf', 300, 'd1')
    expect(ouvert.appels).toHaveLength(1)
    expect(ouvert.appels[0].options ?? '').not.toMatch(/noopener/)
  })

  it('ne signe jamais un chemin hors du dossier, ne le recopie pas, et n’ouvre aucun onglet (CFCS-Q1)', async () => {
    for (const chemin of ['d2/facture.pdf', 'd1/../d2/facture.pdf', 'd1', '/d1/facture.pdf']) {
      const r = await ouvrirApercu('pieces', chemin, 300, 'd1')
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.message).not.toContain('facture.pdf')
      if (!r.ok) expect(r.cause).toBe('chemin')
    }
    expect(faux.appels).toEqual([])
    expect(ouvert.appels).toEqual([])
  })

  it('DIT que le navigateur a bloqué, au lieu de rendre « ok », sans rien demander au stockage', async () => {
    // LE DÉFAUT D'ORIGINE, sur les cinq copies : personne ne lisait le retour de `window.open`. Un bouton cassé a exactement
    // la même tête qu'une fenêtre refusée.
    ouvert.bloque = true
    const r = await ouvrirApercu('pieces', 'd1/facture.pdf', 300, 'd1')
    expect(r.ok).toBe(false)
    expect(r.ok === false && r.cause).toBe('bloquee')
    expect(r.ok === false && r.message).toBe(OUVERTURE_BLOQUEE_AU_CABINET)
    expect(faux.appels).toEqual([])
  })

  it('la phrase du blocage est juste sur iPhone comme sur ordinateur, et vouvoie le cabinet', () => {
    expect(OUVERTURE_BLOQUEE_AU_CABINET).toMatch(/bloquée par le navigateur/)
    // iOS n'a pas de réglage « pour ce site » : l'option de Safari est nommée.
    expect(OUVERTURE_BLOQUEE_AU_CABINET).toMatch(/iPhone.*désactivez « Bloquer les pop-up » dans les réglages de Safari/)
    expect(OUVERTURE_BLOQUEE_AU_CABINET).toMatch(/sur ordinateur, autorisez .* pour ce site/)
    // Le message nomme la SORTIE, sinon il dit seulement qu'on a perdu.
    expect(OUVERTURE_BLOQUEE_AU_CABINET).toMatch(/réessayez : le fichier, lui, est bien là/)
    expect(OUVERTURE_BLOQUEE_AU_CABINET).not.toMatch(/\b(tu|ton|ta|tes|autorise|réessaie)\b/i)
  })

  it('rend la RAISON quand l’URL signée échoue, et referme l’onglet resté vide', async () => {
    // Trois des cinq copies disaient « Aperçu indisponible. » sans passer par `messageErreur`.
    faux.erreur = { message: 'Object not found' }
    const r = await ouvrirApercu('packs', 'd1/p/pack.zip', 60, 'd1')
    expect(r.ok).toBe(false)
    expect(r.ok === false && r.message).toMatch(/Object not found/)
    expect(r.ok === false && r.cause).toBe('lien')
    // L'onglet ouvert dans le geste ne reste pas vide à l'écran : il se referme, et n'a été mené nulle part.
    expect(faux.journal).toEqual(['ouvrir("")', 'signer', 'fermer'])
    expect(ouvert.onglets[0].adresse).toBeNull()
  })

  it('referme l’onglet et laisse remonter l’erreur quand la signature lève (le réseau coupé)', async () => {
    faux.leve = true
    await expect(ouvrirApercu('pieces', 'd1/facture.pdf', 300, 'd1')).rejects.toThrow('Failed to fetch')
    expect(ouvert.onglets[0].closed).toBe(true)
    expect(ouvert.onglets[0].adresse).toBeNull()
  })

  it('passe la durée de validité telle qu’on la lui donne', async () => {
    // Exigée sans valeur par défaut : 300 s pour consulter un justificatif, 60 s pour un téléchargement immédiat.
    await ouvrirApercu('packs', 'd1/p/pack.zip', 60, 'd1')
    expect(faux.appels[0].secondes).toBe(60)
  })
})

describe('reserverUnOnglet, ouvrirApercuDans, fermerLOnglet : l’appelant qui attend avant de connaître le chemin', () => {
  it('l’onglet réservé reçoit l’adresse ; refusé par le navigateur, il se dit sans signature', async () => {
    const onglet = reserverUnOnglet()
    expect(ouvert.onglets[0].opener).toBeNull()
    expect(await ouvrirApercuDans(onglet, 'ventes', 'd1/imports/a.pdf', 60, 'd1')).toEqual({ ok: true })
    expect(ouvert.onglets[0].adresse).toBe('https://exemple/fichier.pdf')

    ouvert.bloque = true
    const refuse = reserverUnOnglet()
    expect(refuse).toBeNull()
    const r = await ouvrirApercuDans(refuse, 'ventes', 'd1/imports/a.pdf', 60, 'd1')
    expect(r.ok === false && r.cause).toBe('bloquee')
    expect(faux.appels).toHaveLength(1)
  })

  it('un chemin hors du dossier referme l’onglet réservé, sans rien demander au stockage', async () => {
    const onglet = reserverUnOnglet()
    const r = await ouvrirApercuDans(onglet, 'ventes', 'd2/imports/a.pdf', 60, 'd1')
    expect(r.ok === false && r.cause).toBe('chemin')
    expect(ouvert.onglets[0].closed).toBe(true)
    expect(faux.appels).toEqual([])
  })

  it('fermerLOnglet referme un onglet ouvert, et ne fait rien d’un onglet refusé ou déjà fermé', () => {
    fermerLOnglet(null)
    const onglet = reserverUnOnglet()
    fermerLOnglet(onglet)
    fermerLOnglet(onglet)
    expect(faux.journal).toEqual(['ouvrir("")', 'fermer'])
  })
})

// LA RÈGLE DEVIENT UN TEST, comme `retraitsStockage` et `verrousExecution` avant elle.
//
// Cinq copies avaient divergé sur trois points (la raison de l'échec, `noopener`, le retour de
// `window.open`), et rien ne pouvait le voir. Le scanner part de TOUTE source de production de
// `src/` : un sixième appelant écrit demain est examiné sans que personne ait à y penser.
// L'EXCEPTION PORTE UN NOMBRE, PAS SEULEMENT UNE RAISON — la leçon de `datesUtc.test.ts`, portée
// ici le 22/09/2026 parce qu'elle manquait. Dispenser un FICHIER dispense TOUT le fichier : mesuré,
// un second `window.open` planté dans `apercu.ts` laissait les neuf tests VERTS, et le point unique
// cessait d'être unique en silence.
// Le compte doit tomber JUSTE : une de plus est une rechute, une de moins est une raison morte.
const EXCEPTIONS: Record<string, { nombre: number; raison: string }> = {
  'lib/apercu.ts': {
    nombre: 1,
    raison:
      "c'est le point unique lui-même : l'unique `window.open` du dépôt, celui dont tous les autres "
      + "écrans dépendent. C'est lui qui lit le retour, coupe `opener` et rend la raison de l'échec",
  },
}

function sources(): { chemin: string; texte: string }[] {
  const racine = new URL('../', import.meta.url)
  const trouves: { chemin: string; texte: string }[] = []
  const parcourir = (dossier: URL, prefixe: string) => {
    for (const entree of readdirSync(dossier, { withFileTypes: true })) {
      if (entree.name === 'test') continue
      const suivant = new URL(`${entree.name}${entree.isDirectory() ? '/' : ''}`, dossier)
      if (entree.isDirectory()) { parcourir(suivant, `${prefixe}${entree.name}/`); continue }
      if (!/\.tsx?$/.test(entree.name) || /\.test\.tsx?$/.test(entree.name)) continue
      trouves.push({ chemin: `${prefixe}${entree.name}`, texte: readFileSync(suivant, 'utf8') })
    }
  }
  parcourir(racine, '')
  return trouves
}

// Les lignes ENTIÈREMENT en commentaire sont retirées : ce dépôt CITE la forme fautive pour
// l'expliquer — `apercu.ts` le fait en toutes lettres. On ne coupe jamais un commentaire de fin de
// ligne, le code fautif serait alors avant le `//` et couper là rendrait le scanner aveugle.
function sansCommentairesPleins(texte: string): string {
  return texte.split('\n').map((l) => {
    const t = l.trimStart()
    return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') ? '' : l
  }).join('\n')
}

export function ouverturesDirectes(fichiers: { chemin: string; texte: string }[]): string[] {
  const trouves: string[] = []
  for (const { chemin, texte } of fichiers) {
    const propre = sansCommentairesPleins(texte)
    const global = /window\s*\.\s*open\s*\(/g
    let m: RegExpExecArray | null
    while ((m = global.exec(propre)) !== null) {
      trouves.push(`${chemin}:${propre.slice(0, m.index).split('\n').length}`)
    }
  }
  return trouves
}

const SOURCE_FAUTIVE = `
export async function voir(chemin: string) {
  const { data } = await supabase.storage.from('pieces').createSignedUrl(chemin, 300)
  window.open(data.signedUrl, '_blank')
}
`

// La MÊME faute, coupée par le formatage normal du dépôt — la forme qui aveugle un scanner lisant
// « la ligne », et que ce projet s'est déjà fait servir quatre fois.
const SOURCE_FAUTIVE_MULTILIGNE = `
export function voir(url: string) {
  window
    .open(url, '_blank')
}
`

const SOURCE_SAINE = `
import { ouvrirApercu } from '../../lib/apercu'
export async function voir(chemin: string) {
  const r = await ouvrirApercu('pieces', chemin, 300)
  if (!r.ok) window.alert(r.message)
}
`

const SOURCE_COMMENTEE = `
// Jamais \`window.open(url)\` en direct : le retour n'y est pas lu.
export function ok() { return 1 }
`

describe('aucune ouverture de fenêtre hors du point unique', () => {
  const toutes = sources()

  it('balaie toutes les sources de production de src/', () => {
    expect(toutes.some((s) => s.chemin.startsWith('pages/'))).toBe(true)
    expect(toutes.some((s) => s.chemin.startsWith('lib/'))).toBe(true)
    expect(toutes.length).toBeGreaterThan(80)
  })

  /** Les ouvertures par fichier — c'est la granularité à laquelle le compte se compare. */
  const parFichier = (): Map<string, string[]> => {
    const m = new Map<string, string[]>()
    for (const o of ouverturesDirectes(toutes)) {
      const f = o.split(':')[0]
      m.set(f, [...(m.get(f) ?? []), o])
    }
    return m
  }

  it('ne laisse aucun `window.open` en dehors de lib/apercu.ts', () => {
    const fautifs: string[] = []
    for (const [fichier, ouvertures] of parFichier()) {
      const exception = EXCEPTIONS[fichier]
      // Le compte doit être EXACT : une exception plus étroite que la réalité laisse les sites en
      // trop remonter, avec de quoi comprendre pourquoi.
      if (exception && ouvertures.length === exception.nombre) continue
      const surplus = exception ? ` (exception déclarée pour ${exception.nombre}, trouvé ${ouvertures.length})` : ''
      fautifs.push(...ouvertures.map((o) => `${o}${surplus}`))
    }
    expect(fautifs).toEqual([])
  })

  it('chaque exception porte sa raison ET son compte', () => {
    for (const [chemin, { nombre, raison }] of Object.entries(EXCEPTIONS)) {
      expect(raison.length, `${chemin} : une exception sans raison est une dette muette`).toBeGreaterThan(80)
      expect(nombre, `${chemin} : une exception sans compte dispense tout le fichier`).toBeGreaterThan(0)
    }
  })

  it('n’a aucune exception morte, ni plus LARGE que ce qu’elle couvre', () => {
    const vues = parFichier()
    for (const [chemin, { nombre }] of Object.entries(EXCEPTIONS)) {
      expect(vues.has(chemin), `exception inventée : ${chemin}`).toBe(true)
      expect(
        vues.get(chemin)?.length,
        `${chemin} : l’exception annonce ${nombre} ouverture(s) dispensée(s)`,
      ).toBe(nombre)
    }
  })

  it('attrape la forme fautive, y compris coupée sur plusieurs lignes', () => {
    expect(ouverturesDirectes([{ chemin: 'faux.ts', texte: SOURCE_FAUTIVE }])).toHaveLength(1)
    expect(ouverturesDirectes([{ chemin: 'faux.ts', texte: SOURCE_FAUTIVE_MULTILIGNE }])).toHaveLength(1)
  })

  it('laisse passer l’appel au point unique, et le défaut CITÉ dans un commentaire', () => {
    expect(ouverturesDirectes([{ chemin: 'sain.ts', texte: SOURCE_SAINE }])).toEqual([])
    expect(ouverturesDirectes([{ chemin: 'commente.ts', texte: SOURCE_COMMENTEE }])).toEqual([])
  })
})

describe('telechargerDuStockage : un fichier qui se télécharge, sans onglet', () => {
  // Un faux document : le lien créé, son adresse, son nom, et le fait qu'il est cliqué entre son entrée et sa sortie.
  const liens: { href: string; download: string; clics: number; dansLeDocument: boolean }[] = []
  beforeEach(() => {
    liens.length = 0
    vi.stubGlobal('document', {
      createElement: () => {
        const lien = { href: '', download: '', clics: 0, dansLeDocument: false, click() { lien.clics += lien.dansLeDocument ? 1 : 0 } }
        liens.push(lien)
        return lien
      },
      body: {
        appendChild: (l: { dansLeDocument: boolean }) => { l.dansLeDocument = true },
        removeChild: (l: { dansLeDocument: boolean }) => { l.dansLeDocument = false },
      },
    })
  })

  it('signe avec le nom demandé, puis clique un lien vers l’adresse signée : aucun window.open', async () => {
    const r = await telechargerDuStockage('packs', 'd1/p/pack.zip', 60, 'd1', 'pack.zip')
    expect(r).toEqual({ ok: true })
    expect(faux.appels).toEqual([{ seau: 'packs', chemin: 'd1/p/pack.zip', secondes: 60, options: { download: 'pack.zip' } }])
    expect(liens).toHaveLength(1)
    expect(liens[0]).toMatchObject({ href: 'https://exemple/fichier.pdf', download: 'pack.zip', clics: 1, dansLeDocument: false })
    expect(ouvert.appels).toEqual([])
  })

  it('refuse un chemin hors du dossier sans toucher au stockage ni au document', async () => {
    for (const chemin of ['d2/pack.zip', 'd1/../d2/pack.zip', 'd1']) {
      const r = await telechargerDuStockage('packs', chemin, 60, 'd1', 'pack.zip')
      expect(r.ok).toBe(false)
      if (!r.ok) { expect(r.cause).toBe('chemin'); expect(r.message).not.toContain('pack.zip') }
    }
    expect(faux.appels).toEqual([])
    expect(liens).toEqual([])
  })

  it('rend la raison quand le stockage refuse de signer, sans créer de lien', async () => {
    faux.erreur = { message: 'Object not found' }
    const r = await telechargerDuStockage('packs', 'd1/p/pack.zip', 60, 'd1', 'pack.zip')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.cause).toBe('lien')
    expect(liens).toEqual([])
    expect(ouvert.appels).toEqual([])
  })
})
