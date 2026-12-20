// LA PAGE « LICENCES DES COMPOSANTS » : CE QU'ELLE DIT (HEIC-Q4, décision du cabinet du 19/12/2026, « Une page « Licences des
// composants » dans le menu du compte »).
//
// La conversion d'une photo HEIC charge libheif-js (LGPL-3.0), servi avec l'application. Ses mentions, sa licence et ses sources
// sont tenues à la main dans public/licences/COMPOSANTS.txt, que Vite copie tel quel dans dist/licences/ et que
// licencesDesComposants.test.ts confronte au verrouillage et aux fichiers installés. La page ne recopie RIEN de ce fichier : elle
// le LIT (la page l'importe par `?raw`, dans son morceau à elle) et en tire le nom, la version, la licence déclarée, ce que le
// composant fait ici et ce qu'il embarque. Une montée de version ne se reporte donc qu'à un endroit, que le test garde.
//
// Ce module est PUR : il n'importe ni le client Supabase ni le fichier lui-même (le texte arrive en paramètre), et ne fait aucun
// appel réseau. Les liens sont des fichiers statiques servis par l'application, jamais des routes du routeur (`HashRouter`) :
// des adresses ordinaires, sous la base de la construction (`import.meta.env.BASE_URL`, « / » ici).

/** Un composant de tiers tel que COMPOSANTS.txt le décrit. */
export interface ComposantMentionne {
  nom: string
  version: string
  /** La licence que déclare le paquet (« LGPL-3.0 »), lue de la ligne « Paquet npm : … — licence déclarée par le paquet : … ». */
  licence: string
  /** « Ce qu'il fait ici : … », en une phrase. */
  usage: string
  /** Ce qu'il embarque (« libheif 1.23.5, le décodeur… »), une entrée par élément de la liste « Il contient ». */
  contenu: string[]
}

/** Les textes servis avec l'application, dans l'ordre où la page les donne. Chacun est un fichier de public/licences/ ou de dist/. */
export const TEXTES_SERVIS: readonly { fichier: string; titre: string }[] = [
  { fichier: 'COMPOSANTS.txt', titre: 'Les composants de tiers : mentions, licences et sources' },
  { fichier: 'LGPL-3.0.txt', titre: 'GNU Lesser General Public License, version 3 (texte original, en anglais)' },
  { fichier: 'GPL-3.0.txt', titre: 'GNU General Public License, version 3 (texte original, en anglais)' },
  { fichier: 'DEPENDANCES.md', titre: 'Les licences des autres bibliothèques incluses (en anglais, telles que leurs auteurs les publient)' },
]

/** L'adresse d'un texte servi : un fichier statique sous la base de la construction, jamais une route du routeur. */
export function adresseDuTexte(base: string, fichier: string): string {
  return `${base.endsWith('/') ? base : `${base}/`}licences/${fichier}`
}

/** Le nom long d'une licence déclarée, quand la page le connaît ; sinon l'identifiant tel quel. */
export function nomDeLaLicence(identifiant: string): string {
  const noms: Readonly<Record<string, string>> = {
    'LGPL-3.0': 'GNU Lesser General Public License, version 3 (LGPL-3.0)',
    'LGPL-3.0-only': 'GNU Lesser General Public License, version 3 (LGPL-3.0)',
    'LGPL-3.0-or-later': 'GNU Lesser General Public License, version 3 ou ultérieure (LGPL-3.0)',
  }
  return noms[identifiant] ?? identifiant
}

const TITRE = /^== (\S+) (\d+\.\d+\.\d+) ==$/

/**
 * Les composants que décrit COMPOSANTS.txt, dans son ordre. Une section dont une ligne attendue manque (le paquet, sa licence,
 * son usage) n'est pas rendue à moitié : la fonction lève, et le test de la page le voit avant tout déploiement.
 */
export function composantsDesMentions(texte: string): ComposantMentionne[] {
  const lignes = texte.replace(/\r\n/g, '\n').split('\n')
  const composants: ComposantMentionne[] = []
  for (let i = 0; i < lignes.length; i += 1) {
    const titre = TITRE.exec(lignes[i])
    if (titre === null) continue
    const [, nom, version] = titre
    const fin = lignes.findIndex((l, j) => j > i && TITRE.test(l))
    const section = lignes.slice(i + 1, fin < 0 ? undefined : fin)
    const tetePaquet = `Paquet npm : ${nom}, version ${version} — licence déclarée par le paquet : `
    const lignePaquet = section.find((l) => l.startsWith(tetePaquet))
    const licence = lignePaquet?.slice(tetePaquet.length).replace(/\.$/, '').trim() ?? ''
    if (!/^\S+$/.test(licence)) throw new Error(`COMPOSANTS.txt : la ligne « ${tetePaquet}… » manque ou ne dit pas une licence`)
    const usage = paragrapheApres(section, "Ce qu'il fait ici : ")
    if (usage === null) throw new Error(`COMPOSANTS.txt : la ligne « Ce qu'il fait ici : » de ${nom} manque`)
    composants.push({ nom, version, licence, usage, contenu: listeApres(section, /^Il contient/) })
  }
  return composants
}

/** Le paragraphe qui commence par `tete` (ses lignes jusqu'à la première vide), sans `tete`, ses lignes jointes. */
function paragrapheApres(section: readonly string[], tete: string): string | null {
  const debut = section.findIndex((l) => l.startsWith(tete))
  if (debut < 0) return null
  const morceaux: string[] = [section[debut].slice(tete.length)]
  for (let j = debut + 1; j < section.length && section[j].trim() !== ''; j += 1) morceaux.push(section[j].trim())
  return morceaux.join(' ').trim()
}

/** Les éléments de la liste qui suit la ligne `tete` (« - … », leurs lignes de suite jointes), sans leur ponctuation finale. */
function listeApres(section: readonly string[], tete: RegExp): string[] {
  const debut = section.findIndex((l) => tete.test(l))
  if (debut < 0) return []
  const elements: string[] = []
  for (let j = debut + 1; j < section.length; j += 1) {
    const l = section[j]
    if (/^\s+- /.test(l)) elements.push(l.replace(/^\s+- /, '').trim())
    else if (/^\s{3,}\S/.test(l) && elements.length > 0) elements[elements.length - 1] += ` ${l.trim()}`
    else break
  }
  return elements.map((e) => e.replace(/\s*[;.]$/, ''))
}

// ── LES MOTS ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Une seule phrase s'adresse à qui lit : le cabinet se vouvoie, le client se tutoie (NEUF-Q4 (A)) ; le reste est impersonnel
// et sert les deux espaces. Aucun nom d'onglet du cabinet (MOTS_DU_CABINET, lib/espaceVentes.ts).
export type EspaceDesLicences = 'cabinet' | 'client'

export const MOTS_DES_LICENCES = {
  titre: 'Licences des composants',
  presentation: 'Cette application inclut un composant logiciel publié par un tiers sous une licence libre.',
  adresse: {
    cabinet: 'Vous trouverez ci-dessous ce composant, sa licence, l’adresse de ses sources et les textes servis avec l’application.',
    client: 'Tu trouveras ci-dessous ce composant, sa licence, l’adresse de ses sources et les textes servis avec l’application.',
  } satisfies Record<EspaceDesLicences, string>,
  servi: 'Il est servi tel quel, sans modification, dans un fichier séparé du reste de l’application, qui ne se charge que la '
    + 'première fois qu’une photo HEIC doit être convertie ; ce fichier peut être remplacé par une autre version du même composant.',
  sources: 'L’adresse de ses sources, son empreinte et celle du fichier servi sont dans le premier texte ci-dessous.',
  garantie: 'Ce composant est distribué sans aucune garantie, dans les termes de sa licence.',
  textes: 'Les textes servis avec l’application',
} as const
