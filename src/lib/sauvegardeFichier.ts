import { dateLocaleDe, slugify } from './format'
import type { Manifeste, SauvegardeDossier } from './sauvegardeDonnees'
import { VERSION_SAUVEGARDE, incoherencesDesLogos, type FichierDeSauvegarde } from './sauvegardeLogos'

// Le fichier de sauvegarde lui-même : ce qui sort de la plateforme, et ce qui permettra d'y rentrer.
//
// Ce module ne parle ni au réseau ni à la base — il ne connaît de `sauvegardeDonnees` que ses TYPES,
// importés en `import type`, donc effacés à la compilation. C'est ce qui le rend testable sans
// simuler quoi que ce soit.
//
// Trois choix de format, et chacun répond à la même question : ce fichier doit être lisible dans dix
// ans, éventuellement sans cette application.
//
//   - Du JSON, en clair, indenté. Pas d'archive, pas de compression, pas de format binaire. Une
//     sauvegarde compressée ajoute un mode de panne (l'archive illisible) à la chose dont le seul but
//     est de survivre ; et le jour où on en a besoin, on n'a pas forcément l'outil qui l'a écrite.
//     Le coût est la taille, et c'est le bon échange.
//   - Une empreinte SHA-256, parce qu'une fois le fichier parti — disque externe, service tiers,
//     courriel — plus rien ne garantit qu'il revienne intact. Un octet retourné ne se voit pas à
//     l'œil, et se verrait à la restauration sous la forme d'une erreur incompréhensible.
//   - Cette empreinte porte sur une forme CANONIQUE, clés triées et sans espaces, pas sur le texte du
//     fichier. Sans cela, ouvrir la sauvegarde dans un éditeur et l'enregistrer suffirait à la faire
//     déclarer corrompue — et un contrôle qui accuse à tort finit désactivé, ce qui est bien pire que
//     de ne pas l'avoir.
//
// Le format 2 (étape A5c2b) ajoute les FICHIERS des logos des factures, en base64, à la fin (`fichiers`), toujours dans ce
// seul JSON : un fichier de sauvegarde reste un fichier, lisible sans outil. L'empreinte ne les couvre pas, et c'est voulu :
// chaque logo se vérifie par la sienne — son nom EST son SHA-256, que les lignes couvertes par l'empreinte désignent —, et
// un logo abîmé se dit à la restauration sans faire déclarer corrompu ce qui ne l'est pas ; un code qui ne connaît que le
// format 1 lit encore le fichier, et la restauration le refuse sur sa version, en le disant.

/** Ce qui est réellement écrit sur le disque. */
export interface EnveloppeSauvegarde {
  manifeste: Manifeste
  /** SHA-256 de la forme canonique de `contenu`. Recalculée et comparée à la lecture. */
  empreinte: string
  contenu: Record<string, Record<string, unknown>[]>
  /** Format 2 : les fichiers des logos des factures ; absent au format 1. */
  fichiers?: FichierDeSauvegarde[]
}

// Sérialisation canonique : clés triées à tous les niveaux, aucun espace. Deux sauvegardes du même
// contenu rendent la même chaîne, quel que soit l'ordre dans lequel PostgREST a rendu ses colonnes —
// et c'est précisément ce que l'empreinte doit mesurer.
export function serialiserCanonique(valeur: unknown): string {
  if (valeur === null || typeof valeur !== 'object') return JSON.stringify(valeur) ?? 'null'
  if (Array.isArray(valeur)) return `[${valeur.map(serialiserCanonique).join(',')}]`
  const entrees = Object.entries(valeur as Record<string, unknown>)
    // `undefined` n'a pas de représentation JSON : le laisser passer rendrait une chaîne invalide,
    // et l'écarter ici le fait de la même façon que `JSON.stringify` l'écarterait à l'écriture.
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entrees.map(([c, v]) => `${JSON.stringify(c)}:${serialiserCanonique(v)}`).join(',')}}`
}

/** SHA-256 d'un texte, en hexadécimal. */
export async function empreinte(texte: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Le nom du fichier : le dossier et le jour, de quoi s'y retrouver dans un répertoire de sauvegardes. */
export function nomFichierSauvegarde(manifeste: Manifeste): string {
  // `faiteLe` est un INSTANT ; le nom de fichier veut un jour, celui de qui regarde le répertoire.
  const jour = dateLocaleDe(manifeste.faiteLe)
  return `sauvegarde_${slugify(manifeste.dossierNom) || manifeste.dossierId}_${jour}.json`
}

export async function serialiserSauvegarde(sauvegarde: SauvegardeDossier): Promise<string> {
  const enveloppe: EnveloppeSauvegarde = {
    manifeste: sauvegarde.manifeste,
    empreinte: await empreinte(serialiserCanonique(sauvegarde.contenu)),
    contenu: sauvegarde.contenu,
    // En dernier : les octets des logos, longs et illisibles à l'œil, ne cachent pas le manifeste et les lignes.
    ...(sauvegarde.fichiers !== undefined ? { fichiers: sauvegarde.fichiers } : {}),
  }
  // Indenté : une sauvegarde se lit aussi à l'œil, pour vérifier qu'on tient bien le bon dossier
  // avant d'écraser quoi que ce soit.
  return JSON.stringify(enveloppe, null, 2)
}

// Relit un fichier de sauvegarde, et REFUSE tout ce qu'il ne peut pas garantir.
//
// Le danger que ces refus écartent : un fichier tronqué — téléchargement interrompu, copie sur une
// clé retirée trop tôt, disque qui a vieilli — reste souvent du JSON valide, ou le redevient après un
// `}` de trop. Lu sans contrôle, il rend une sauvegarde d'apparence normale mais amputée de ses
// dernières tables. On ne s'en apercevrait qu'en restaurant, c'est-à-dire le jour où il est trop tard
// pour en refaire une.
export async function lireSauvegarde(texte: string): Promise<SauvegardeDossier> {
  let brut: unknown
  try {
    brut = JSON.parse(texte)
  } catch {
    throw new Error("Ce fichier n'est pas une sauvegarde lisible : le JSON est illisible ou tronqué.")
  }

  const enveloppe = brut as Partial<EnveloppeSauvegarde>
  if (!enveloppe || typeof enveloppe !== 'object' || !enveloppe.manifeste || !enveloppe.contenu) {
    throw new Error("Ce fichier n'est pas une sauvegarde : il lui manque son manifeste ou son contenu.")
  }

  // Le format AVANT l'empreinte : un format plus récent peut l'écrire autrement, et se dirait « corrompu » à tort. Celui
  // qu'on ne connaît pas se refuse ici, en le disant ; l'interpréter quand même ferait lire ses fichiers sous des règles
  // qui ne sont plus les siennes.
  const version = (enveloppe.manifeste as { version?: unknown }).version
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
    throw new Error("Ce fichier n'est pas une sauvegarde lisible : son format (« version ») manque ou n'est pas un entier.")
  }
  if (version > VERSION_SAUVEGARDE) {
    throw new Error(
      `Cette sauvegarde est au format ${version}, ce code n'en connaît que ${VERSION_SAUVEGARDE} : elle porte peut-être ce que ` +
        'cette version ne saurait pas réinsérer. Restaurer avec une version à jour de l’application.',
    )
  }

  // LA FORME DE CE QUE L'ÉCRAN ET LA RESTAURATION LISENT (relecture adverse du 12/12/2026). L'empreinte ne couvre que le contenu :
  // un manifeste retouché ou mal écrit, sans `comptes` ou sans `horsPerimetre`, passait la lecture et faisait tomber l'écran de
  // la restauration sur une erreur de JavaScript, en anglais, au lieu de le refuser ici ; une table du contenu qui n'est pas une
  // liste de lignes (une chaîne de même longueur que son compte) passait aussi le contrôle des comptes.
  const malFormes = champsMalFormes(enveloppe.manifeste, enveloppe.contenu)
  if (malFormes.length > 0) {
    throw new Error(`Ce fichier n'est pas une sauvegarde lisible : son manifeste ou son contenu est mal formé (${malFormes.join(', ')}). `
      + 'Le fichier a été modifié ou mal écrit ; il ne se restaure pas.')
  }

  const attendue = enveloppe.empreinte
  const calculee = await empreinte(serialiserCanonique(enveloppe.contenu))
  if (attendue !== calculee) {
    throw new Error(
      `Sauvegarde corrompue : l'empreinte enregistrée (${String(attendue).slice(0, 12)}…) ne correspond pas au ` +
        `contenu relu (${calculee.slice(0, 12)}…). Le fichier a été modifié ou abîmé depuis son écriture.`,
    )
  }

  // Le second contrôle, et il ne fait pas double emploi : l'empreinte dit que le contenu est celui
  // qu'on a écrit, le manifeste dit ce qu'on CROYAIT écrire. Les deux peuvent diverger si la
  // sauvegarde a été écrite par une version fautive — auquel cas l'empreinte, elle, sera parfaite.
  const ecarts: string[] = []
  for (const [table, nb] of Object.entries(enveloppe.manifeste.lignesParTable ?? {})) {
    const reel = enveloppe.contenu[table]?.length ?? 0
    if (reel !== nb) ecarts.push(`${table} : ${nb} annoncées, ${reel} présentes`)
  }
  for (const table of Object.keys(enveloppe.contenu)) {
    if (!(table in (enveloppe.manifeste.lignesParTable ?? {}))) {
      ecarts.push(`${table} : présente dans le contenu, absente du manifeste`)
    }
  }
  // Les logos (format 2) : chaque fichier porté annoncé tel quel et désigné par une version, chaque logo désigné porté ou
  // dit manquant (src/lib/sauvegardeLogos.ts). Les octets se vérifient à la restauration, chacun par son empreinte.
  ecarts.push(...incoherencesDesLogos(version, enveloppe.manifeste.logos, enveloppe.fichiers, enveloppe.contenu))
  if (ecarts.length > 0) {
    throw new Error(`Sauvegarde incohérente avec son manifeste :\n- ${ecarts.join('\n- ')}`)
  }

  return {
    manifeste: enveloppe.manifeste,
    contenu: enveloppe.contenu,
    ...(enveloppe.fichiers !== undefined ? { fichiers: enveloppe.fichiers } : {}),
  }
}

const estUnObjet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const listeDeTextes = (v: unknown): boolean => Array.isArray(v) && v.every((x) => typeof x === 'string')

/** Les champs du manifeste et du contenu qui n'ont pas la forme que la lecture, l'écran et la restauration supposent ; vide sinon. */
function champsMalFormes(manifeste: unknown, contenu: unknown): string[] {
  const m = estUnObjet(manifeste) ? manifeste : {}
  const fautes: string[] = []
  if (typeof m.dossierId !== 'string' || m.dossierId.trim() === '') fautes.push('« dossierId »')
  if (typeof m.dossierNom !== 'string') fautes.push('« dossierNom »')
  if (typeof m.cabinetId !== 'string' || m.cabinetId.trim() === '') fautes.push('« cabinetId »')
  if (typeof m.faiteLe !== 'string' || Number.isNaN(Date.parse(m.faiteLe))) fautes.push('« faiteLe »')
  if (!estUnObjet(m.lignesParTable) || !Object.values(m.lignesParTable).every((n) => Number.isSafeInteger(n) && (n as number) >= 0)) {
    fautes.push('« lignesParTable »')
  }
  // Ce que l'écran lit des comptes (`obligatoires`) ; le reste du manifeste que la restauration recalcule du contenu (les
  // références externes, les liens perdus) n'est pas exigé : une sauvegarde d'avant qui l'écrirait autrement reste lisible.
  if (!estUnObjet(m.comptes) || !listeDeTextes(m.comptes.obligatoires)) fautes.push('« comptes »')
  if (!listeDeTextes(m.horsPerimetre)) fautes.push('« horsPerimetre »')
  if (!estUnObjet(contenu)) fautes.push('le contenu')
  else {
    for (const [table, lignes] of Object.entries(contenu)) {
      if (!Array.isArray(lignes) || !lignes.every(estUnObjet)) fautes.push(`la table « ${table} » du contenu`)
    }
  }
  return fautes
}
