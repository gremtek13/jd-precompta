import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ADRESSE_DE_L_APPLICATION,
  DOMAINE_DE_L_APPLICATION,
  DOMAINE_DES_EMAILS,
  NOM_DU_PRODUIT,
} from './identiteDuProduit'
import { ADRESSE_DE_RETOUR } from './recuperationMotDePasse'
import { DOMAINE_COLLECTE_EMAIL } from './adresseCollecte'
import { NOM_DE_L_APPLICATION } from './nomDeLaCoque'

// LIMITE ADMISE. Comme `cabinetEnDur.test.ts`, ce scanner lit le TEXTE de la source, jamais ce qu'elle calcule : un nom ou
// un domaine composé de morceaux (`'compta.' + 'exemple.fr'`) lui échappe. Ce qui la couvre : la relecture d'une demande de
// fusion. Un vert ne prouve que l'absence de la forme écrite en clair.

// L'IDENTITÉ DU PRODUIT EN UN SEUL ENDROIT (NEUFQ3-Q1 (A), 03/12/2026 ; `lib/identiteDuProduit.ts`). Le scanner part de TOUT
// le code et de la configuration que l'application sert ou exécute — `src/`, `supabase/functions/`, `public/`, `.github/`,
// `index.html`, `vite.config.ts`, `package.json`, `supabase/config.toml` et les `.env` versionnés —, cherche chaque VALEUR
// (le nom, le domaine de l'application, le domaine des e-mails) hors des commentaires, et exige que toute occurrence soit
// ou bien dans le module, ou bien dans `EXCEPTIONS`, où chaque fichier porte sa RAISON et son NOMBRE exact. Un fichier qui
// porte une valeur sans être listé, un nombre qui diffère (en plus comme en moins : l'exception périmée se dit), un domaine
// d'une forme inconnue (`…@jdarnis.fr`, un sous-domaine neuf) sont des fautes. Les documents (`*.md`) et `outils/` sont hors
// du champ : aucun ne sert l'application, et leur liste vit dans `docs/changement-de-nom.md`.

const RACINE = new URL('../../', import.meta.url).pathname

const RACINES_LUES = [
  'src', 'supabase/functions', 'public', '.github', 'index.html', 'vite.config.ts', 'package.json', 'supabase/config.toml',
  '.env.example', '.env.production',
]
const MODULE = 'src/lib/identiteDuProduit.ts'
const BINAIRE = /\.(png|jpe?g|svg|ico|woff2?|pdf|xlsx|zip)$/i

type Valeur = 'nom' | 'application' | 'emails' | 'inconnue'
type Decompte = Record<Valeur, number>

// Les valeurs, dans leur forme écrite en clair. « compta.… » ne vaut que s'il n'est pas la fin de « precompta.… ».
const MOTIFS: Record<Exclude<Valeur, 'inconnue'>, RegExp> = {
  nom: /JD Pr[eé]compta/gi,
  application: /(?<![a-z])compta\.jdarnis\.fr/gi,
  emails: /precompta\.jdarnis\.fr/gi,
}
const SOUS_DOMAINE_PERSONNEL = /jdarnis\.fr/gi

const compter = (texte: string, motif: RegExp): number => texte.match(motif)?.length ?? 0

// Le code sans ses commentaires, selon la sorte du fichier : un commentaire peut raconter le nom, une chaîne, un gabarit ou
// du texte JSX non.
function sansCommentaires(chemin: string, texte: string): string {
  if (/\.(tsx?|css)$/.test(chemin)) {
    return texte.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n')
  }
  if (/\.ya?ml$/.test(chemin)) return texte.split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n')
  if (/\.html$/.test(chemin)) return texte.replace(/<!--[\s\S]*?-->/g, '')
  return texte
}

function decompter(chemin: string, texte: string): Decompte {
  const code = sansCommentaires(chemin, texte)
  const nom = compter(code, MOTIFS.nom)
  const application = compter(code, MOTIFS.application)
  const emails = compter(code, MOTIFS.emails)
  // Tout « jdarnis.fr » qui n'est ni le domaine de l'application ni celui des e-mails : une forme inconnue.
  return { nom, application, emails, inconnue: compter(code, SOUS_DOMAINE_PERSONNEL) - application - emails }
}

function parcourir(chemin: string): string[] {
  const absolu = join(RACINE, chemin)
  if (!existsSync(absolu)) return []
  if (statSync(absolu).isDirectory()) return readdirSync(absolu).flatMap((nom) => parcourir(`${chemin}/${nom}`))
  return BINAIRE.test(chemin) ? [] : [chemin]
}

// ── Ce qui ne peut pas importer le module, ou qui fige la valeur d'aujourd'hui : chaque fichier, sa raison, son nombre ──────
interface Exception { raison: string; nom?: number; application?: number; emails?: number }

const RAISON_HTML = 'un HTML statique n’importe rien : copie à changer à la main, confrontée au module ci-dessous'
const RAISON_EDGE = 'Edge Function auto-portée (aucun import de `src/`) : UNE constante nommée, confrontée au module ci-dessous'
const RAISON_TEST = 'le test fige la valeur d’aujourd’hui comme oracle : il doit virer au rouge le jour du changement de nom, pour qu’on le relise'

const EXCEPTIONS: Record<string, Exception> = {
  'index.html': { raison: `${RAISON_HTML} (<title> et apple-mobile-web-app-title)`, nom: 2 },
  'public/manifest.webmanifest': { raison: `${RAISON_HTML} (name et short_name)`, nom: 2 },
  'public/CNAME': { raison: 'le domaine personnalisé de GitHub Pages, un fichier d’une ligne : copie confrontée au module', application: 1 },
  'supabase/functions/banque-connexion/index.ts': { raison: `${RAISON_EDGE} (URL_RETOUR, déclarée aussi chez Enable Banking)`, application: 1 },
  'supabase/functions/receive-email/index.ts': { raison: `${RAISON_EDGE} (DOMAINE_COLLECTE)`, emails: 1 },
  'supabase/functions/send-email/index.ts': { raison: `${RAISON_EDGE} (DOMAINE_ENVOI)`, emails: 1 },
  'src/test/fonctionsEdge.ts': { raison: 'harnais des Edge Functions : l’origine factice d’un appel de test', application: 1 },
  'src/test/contratsFonctions.ts': { raison: `${RAISON_TEST} (les adresses de collecte et l’expéditeur que les contrats attendent)`, emails: 11 },
  'src/App.doubleAuthentification.test.tsx': { raison: RAISON_TEST, application: 2 },
  'src/App.test.tsx': { raison: RAISON_TEST, application: 1 },
  'src/components/BoutonInstallation.test.tsx': { raison: RAISON_TEST, nom: 7 },
  'src/components/Layout.test.tsx': { raison: RAISON_TEST, nom: 4 },
  'src/lib/adresseCollecte.test.ts': { raison: RAISON_TEST, emails: 9 },
  'src/lib/manifesteCabinet.test.ts': { raison: RAISON_TEST, nom: 2, application: 1 },
  'src/lib/piecesJointesEcarteesClient.test.ts': { raison: RAISON_TEST, emails: 1 },
  'src/pages/ClientUpload.adresse.test.tsx': { raison: RAISON_TEST, emails: 2 },
  'src/pages/Login.test.tsx': { raison: RAISON_TEST, application: 1 },
  'src/pages/PiecesJointesEcarteesClient.test.tsx': { raison: RAISON_TEST, emails: 2 },
  'src/pages/dossier/AccesTab.test.tsx': { raison: RAISON_TEST, application: 2, emails: 1 },
}

/** Les fautes d'un jeu de fichiers {chemin → texte} : toute occurrence hors du module doit être comptée, au nombre près. */
function fautesDuDecompte(textes: Map<string, string>): string[] {
  const fautes: string[] = []
  for (const [chemin, texte] of textes) {
    if (chemin === MODULE) continue
    const lu = decompter(chemin, texte)
    if (lu.inconnue !== 0) fautes.push(`${chemin} : ${lu.inconnue} occurrence(s) d’un domaine du cabinet d’une forme inconnue`)
    const attendu = EXCEPTIONS[chemin]
    for (const [valeur, cle] of [['nom', 'nom'], ['application', 'application'], ['emails', 'emails']] as const) {
      const n = attendu?.[cle] ?? 0
      if (lu[valeur] !== n) fautes.push(`${chemin} : « ${valeur} » lu ${lu[valeur]} fois, attendu ${n}${attendu ? '' : ' (fichier non listé)'}`)
    }
  }
  // Une exception dont le fichier n'existe plus : périmée.
  for (const chemin of Object.keys(EXCEPTIONS)) if (!textes.has(chemin)) fautes.push(`${chemin} : listé en exception, introuvable`)
  return fautes
}

const lus = new Map<string, string>(
  RACINES_LUES.flatMap(parcourir).map((chemin): [string, string] => [chemin, readFileSync(join(RACINE, chemin), 'utf8')]),
)

describe('l’identité du produit : toute occurrence est dans le module ou comptée', () => {
  it('lit tout ce que l’application sert ou exécute (plancher : un scanner aveugle n’est pas un scanner vert)', () => {
    expect(lus.size).toBeGreaterThan(300)
    for (const chemin of [
      MODULE, 'index.html', 'public/CNAME', 'public/manifest.webmanifest', 'public/retour-banque.html', 'vite.config.ts',
      'src/components/Layout.tsx', 'src/lib/nomDeLaCoque.ts', 'src/lib/adresseCollecte.ts', 'src/lib/recuperationMotDePasse.ts',
      'supabase/functions/send-email/index.ts', 'supabase/functions/receive-email/index.ts',
      'supabase/functions/banque-connexion/index.ts', 'supabase/functions/agent-comptable/index.ts',
    ]) expect(lus.has(chemin), chemin).toBe(true)
    // Le nombre d'exceptions et leur total : un plancher contre une liste vidée en silence.
    expect(Object.keys(EXCEPTIONS).length).toBe(19)
    const total = Object.values(EXCEPTIONS).reduce((s, e) => s + (e.nom ?? 0) + (e.application ?? 0) + (e.emails ?? 0), 0)
    expect(total).toBe(2 + 2 + 1 + 1 + 1 + 1 + 1 + 11 + 2 + 1 + 7 + 4 + 9 + 3 + 1 + 2 + 1 + 2 + 3)
  })

  it('ne trouve aucune occurrence hors du module qui ne soit comptée, au nombre près', () => {
    expect(fautesDuDecompte(lus)).toEqual([])
  })

  it('chaque exception dit sa raison', () => {
    for (const [chemin, e] of Object.entries(EXCEPTIONS)) expect(e.raison.length, chemin).toBeGreaterThan(20)
  })

  // Le scanner sait voir : on plante, on constate la faute ; on retire, on constate le retour au vert.
  describe('éprouvé par des défauts plantés', () => {
    const avec = (chemin: string, f: (texte: string) => string): Map<string, string> => {
      const copie = new Map(lus)
      copie.set(chemin, f(copie.get(chemin) ?? ''))
      return copie
    }
    // Les valeurs se composent ici pour que ce fichier ne les porte pas en clair.
    const NOM = ['JD', 'Precompta'].join(' ')
    const APP = ['compta', 'jdarnis', 'fr'].join('.')
    const AUTRE = ['jdarnis', 'fr'].join('.')

    it('voit une occurrence plantée dans un module qui n’en portait pas', () => {
      const fautes = fautesDuDecompte(avec('src/lib/nomDeLaCoque.ts', (t) => `${t}\nexport const PLANTE = '${NOM}'\n`))
      expect(fautes).toEqual(['src/lib/nomDeLaCoque.ts : « nom » lu 1 fois, attendu 0 (fichier non listé)'])
    })

    it('voit une occurrence de plus dans un fichier excepté, et une de moins', () => {
      const plus = fautesDuDecompte(avec('src/pages/Login.test.tsx', (t) => `${t}\nconst a = 'https://${APP}/'\n`))
      expect(plus).toEqual(['src/pages/Login.test.tsx : « application » lu 2 fois, attendu 1'])
      const moins = fautesDuDecompte(avec('src/pages/Login.test.tsx', (t) => t.replaceAll(APP, 'exemple.test')))
      expect(moins).toEqual(['src/pages/Login.test.tsx : « application » lu 0 fois, attendu 1'])
    })

    it('voit un domaine d’une forme inconnue, un gabarit et du texte JSX, et ignore un commentaire', () => {
      expect(fautesDuDecompte(avec('src/lib/nomDeLaCoque.ts', (t) => `${t}\nconst a = 'jeremy@${AUTRE}'\n`)).length).toBe(1)
      expect(fautesDuDecompte(avec('src/lib/nomDeLaCoque.ts', (t) => `${t}\nconst a = \`bienvenue sur ${NOM}\`\n`)).length).toBe(1)
      expect(fautesDuDecompte(avec('src/pages/Login.tsx', (t) => `${t}\nconst b = <p>${NOM}</p>\n`)).length).toBe(1)
      expect(fautesDuDecompte(avec('src/lib/nomDeLaCoque.ts', (t) => `${t}\n// le nom ${NOM}, ${APP}\n/* ${NOM} */\n`))).toEqual([])
    })

    it('voit une exception dont le fichier a disparu', () => {
      const copie = new Map(lus)
      copie.delete('public/CNAME')
      expect(fautesDuDecompte(copie)).toEqual(['public/CNAME : listé en exception, introuvable'])
    })

    it('ne confond pas « compta. » avec la fin de « precompta. »', () => {
      expect(decompter('a.ts', `'${APP}'`)).toEqual({ nom: 0, application: 1, emails: 0, inconnue: 0 })
      expect(decompter('a.ts', `'${DOMAINE_DES_EMAILS}'`)).toEqual({ nom: 0, application: 0, emails: 1, inconnue: 0 })
    })
  })
})

describe('les modules de src/ lisent le module, les valeurs d’hier sont gardées', () => {
  it('garde les valeurs d’hier', () => {
    // Composées ici : ce fichier, lu par le scanner, ne porte aucune valeur en clair.
    expect(NOM_DU_PRODUIT).toBe(['JD', 'Precompta'].join(' '))
    expect(DOMAINE_DE_L_APPLICATION).toBe(['compta', 'jdarnis', 'fr'].join('.'))
    expect(ADRESSE_DE_L_APPLICATION).toBe(`https://${['compta', 'jdarnis', 'fr'].join('.')}/`)
    expect(DOMAINE_DES_EMAILS).toBe(['precompta', 'jdarnis', 'fr'].join('.'))
  })

  it('calcule les constantes existantes depuis lui', () => {
    expect(NOM_DE_L_APPLICATION).toBe(NOM_DU_PRODUIT)
    expect(DOMAINE_COLLECTE_EMAIL).toBe(DOMAINE_DES_EMAILS)
    expect(ADRESSE_DE_RETOUR).toBe(ADRESSE_DE_L_APPLICATION)
  })

  it('ne ferme l’adresse de l’application que par une barre, sans fragment', () => {
    expect(ADRESSE_DE_L_APPLICATION).toMatch(/^https:\/\/[^/#]+\/$/)
  })
})

describe('les copies hors de src/ disent la valeur du module', () => {
  const texte = (chemin: string): string => lus.get(chemin) ?? ''

  // Une constante d'une Edge Function, lue dans son texte : UNE seule, entre guillemets, sans calcul.
  function constanteDe(chemin: string, nom: string): string {
    const trouvees = [...sansCommentaires(chemin, texte(chemin)).matchAll(new RegExp(`const ${nom}\\s*=\\s*"([^"]+)"`, 'g'))]
    expect(trouvees.length, `${nom} dans ${chemin}`).toBe(1)
    return trouvees[0][1]
  }

  it('index.html : le titre et le titre de l’application installée', () => {
    const html = sansCommentaires('index.html', texte('index.html'))
    expect([...html.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1])).toEqual([NOM_DU_PRODUIT])
    expect([...html.matchAll(/<meta name="apple-mobile-web-app-title" content="([^"]*)"/g)].map((m) => m[1])).toEqual([NOM_DU_PRODUIT])
  })

  it('le manifeste : name et short_name', () => {
    const manifeste = JSON.parse(texte('public/manifest.webmanifest')) as { name: string; short_name: string }
    expect(manifeste.name).toBe(NOM_DU_PRODUIT)
    expect(manifeste.short_name).toBe(NOM_DU_PRODUIT)
  })

  it('public/CNAME : le domaine de l’application, seul sur sa ligne', () => {
    expect(texte('public/CNAME').trim()).toBe(DOMAINE_DE_L_APPLICATION)
  })

  it('send-email : le domaine d’envoi', () => {
    expect(constanteDe('supabase/functions/send-email/index.ts', 'DOMAINE_ENVOI')).toBe(DOMAINE_DES_EMAILS)
  })

  it('receive-email : le domaine de collecte', () => {
    expect(constanteDe('supabase/functions/receive-email/index.ts', 'DOMAINE_COLLECTE')).toBe(DOMAINE_DES_EMAILS)
  })

  it('banque-connexion : l’adresse de retour, sous le domaine de l’application', () => {
    expect(constanteDe('supabase/functions/banque-connexion/index.ts', 'URL_RETOUR')).toBe(`${ADRESSE_DE_L_APPLICATION}retour-banque.html`)
  })

  it('retour-banque.html : un chemin relatif, aucune adresse complète à changer', () => {
    expect(decompter('public/retour-banque.html', texte('public/retour-banque.html'))).toEqual({ nom: 0, application: 0, emails: 0, inconnue: 0 })
    expect(texte('public/retour-banque.html')).toContain("location.replace('/#/retour-banque'")
  })
})
