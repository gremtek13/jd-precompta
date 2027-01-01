import type { NumerotationFec } from './fec'
import { cheminDuDossier, MOTIF_CHEMIN_HORS_DU_DOSSIER } from './cheminDuDossier'
import { fichierAMontrer } from './fichiersPiece'
import { accorderLeGroupe } from './pluriel'

// L'EXPORT VERS LE LOGICIEL COMPTABLE D'UN EXPERT-COMPTABLE (EXP1, demande du cabinet du 17/11/2026 ; la recherche :
// docs/conceptions/57-exports-vers-les-logiciels-comptables.md, § 3.1 ACD, § 4 les justificatifs, § 5 l'ordre).
//
// UN SEUL MOTEUR, DES PROFILS QUI METTENT EN FORME. Le fichier part du FEC RÉGLEMENTAIRE tel que l'onglet Écritures le
// produit (`numeroterFec`, le rendu des banques, puis `formaterFec`) : ce module le RELIT colonne par colonne et ne fait que
// le réécrire selon le profil — l'encodage, la longueur des comptes, les codes des journaux, la numérotation continue, les
// quatre champs du BNC, les à-nouveaux, la forme des comptes de tiers. Il ne recalcule aucune écriture, aucun montant, aucune
// date, aucune pièce : un export qui contredirait le FEC contredirait ce que la validation fige. Le FEC lui-même ne change pas
// d'un octet. Les réglages d'un dossier, gardés en base (EXP-Q4 (A)), se lisent et se jugent dans lib/reglagesDExport.ts.
//
// LE PROFIL « ACD » (relevé sur un FEC produit par ACD pour un BNC, 17/11/2026, § 3.1 de la recherche) : tabulation, CRLF,
// Windows-1252, décimale à virgule et dates AAAAMMJJ (celles du FEC, inchangées), comptes complétés de zéros à la longueur
// du dossier ACD (huit dans le fichier relevé), EcritureNum un entier continu sur tout le fichier. Ce que nous NE
// recopions PAS d'ACD : sa PieceRef « AAAA-JJJJ-NNNNNN » (la nôtre est la référence neutre de la pièce, JJ1Q1-Q3, que le
// nom du justificatif reprend), et sa lettre de ModeRglt (R, V, B, P), dont la table n'est publiée nulle part : on ne la
// devine pas (EXP-E5).
//
// Rien de ce module n'écrit ni ne lit la base : pur, sans `supabase.ts`. La lecture des justificatifs et le ZIP vivent dans
// lib/exportVersUnLogicielLecture.ts.

/**
 * Le drapeau de l'écran : baissé, l'onglet Écritures ne montre rien de cet export. LEVÉ le 17/11/2026 sur la demande du
 * cabinet, pour l'essayer sur le dossier fictif, avant l'essai d'import chez l'expert-comptable (EXP-E1, EXP-E4) ; EXP-Q2 et
 * EXP-Q5 restent ouvertes, l'écran garde leurs options recommandées (les justificatifs sur une case, nos valeurs par défaut).
 */
export const EXPORT_VERS_UN_LOGICIEL_OFFERT: boolean = true

// ── L'ENCODAGE WINDOWS-1252 ──────────────────────────────────────────────────────────────────────────────────────────

// Les octets 0x80 à 0x9F de Windows-1252 (table de l'éditeur, « cp1252 », reprise par le WHATWG Encoding Standard, index
// « windows-1252 ») : le reste de la page — 0x00 à 0x7F et 0xA0 à 0xFF — est l'identité avec Unicode. Cinq octets n'y
// désignent aucun caractère (0x81, 0x8D, 0x8F, 0x90, 0x9D) : on ne les écrit jamais.
const HAUTS_DE_WINDOWS_1252: ReadonlyMap<number, number> = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87],
  [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e],
  [0x2018, 0x91], [0x2019, 0x92], [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
])

/** L'octet Windows-1252 d'un point de code, ou null s'il n'y en a pas (jamais un « ? » à sa place). */
export function octetWindows1252(pointDeCode: number): number | null {
  if (pointDeCode < 0x80 || (pointDeCode >= 0xa0 && pointDeCode <= 0xff)) return pointDeCode
  return HAUTS_DE_WINDOWS_1252.get(pointDeCode) ?? null
}

/** Le premier caractère d'un texte qui n'existe pas en Windows-1252, ou null. */
export function horsDeWindows1252(texte: string): string | null {
  for (const c of texte) if (octetWindows1252(c.codePointAt(0)!) === null) return c
  return null
}

/** Le texte en Windows-1252. Lève sur un caractère qui n'y existe pas : l'appelant les a refusés avant (`horsDeWindows1252`). */
export function encoderWindows1252(texte: string): Uint8Array {
  const octets: number[] = []
  for (const c of texte) {
    const o = octetWindows1252(c.codePointAt(0)!)
    if (o === null) throw new RangeError(`Le caractère ${pointDeCode(c)} n’existe pas en Windows-1252.`)
    octets.push(o)
  }
  return Uint8Array.from(octets)
}

/** « U+0103 », pour nommer un caractère qu'on ne sait pas toujours afficher. */
export function pointDeCode(c: string): string {
  return `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`
}

// ── LE CARACTÈRE HORS DE WINDOWS-1252 D'UN EXERCICE VALIDÉ (EXPACD-Q2 (A)) ────────────────────────────────────────────

// Un exercice NON validé : le caractère se refuse, nommé par sa ligne, et le cabinet corrige le libellé dans l'application (la
// mise en forme de chaque profil). Un exercice VALIDÉ : son libellé est figé par la base, il ne se corrige plus, et le refus
// fermerait l'export pour toujours (relecture adverse du 01/12/2026). EXPACD-Q2 (A), écrite le 01/12/2026 sur la recommandation,
// en autonomie (le cabinet n'a pas encore répondu à la fiche) : le caractère se remplace dans le TEXTE que les profils reçoivent —
// par sa forme sans signe diacritique quand elle existe en Windows-1252 (décomposition canonique NFD, marques retirées), sinon par
// « ? » —, et chaque remplacement se nomme à l'écran avant le clic. Le FEC réglementaire, en UTF-8, n'est pas touché : seul le
// fichier du logiciel le porte. Une seule fonction pour les trois profils (ACD, Quadra, TRA), en amont de leur mise en forme :
// leurs refus d'aujourd'hui ne voient plus de caractère hors de Windows-1252.
//
// EXPACD2-Q1 (A), écrite le 01/12/2026 sur la recommandation, en autonomie (le cabinet n'a pas encore répondu à la fiche) : la
// même règle vise l'ASCII strict de Quadra et du TRA, d'un exercice validé — « é » devient « e », toute autre chose hors de
// l'ASCII « ? ». Une lettre dont la forme sans accent n'est pas une lettre de la cible (« œ », « æ », « ß » : aucune
// décomposition canonique ne les sépare, et « oe », « ae », « ss » feraient deux caractères) devient « ? » : un point de code
// pour un point de code, jamais un champ élargi, et les largeurs fixes de Quadra et du TRA tiennent.

/** L'encodage que le texte doit tenir : Windows-1252 (les trois profils), ou l'ASCII strict (Quadra et TRA). */
export type CibleDesRemplacements = 'windows-1252' | 'ascii'

function dansLaCible(c: string, cible: CibleDesRemplacements): boolean {
  const p = c.codePointAt(0)!
  return cible === 'ascii' ? p <= 0x7f : octetWindows1252(p) !== null
}

function horsDeLaCible(texte: string, cible: CibleDesRemplacements): boolean {
  for (const c of texte) if (!dansLaCible(c, cible)) return true
  return false
}

/** Ce qu'un caractère hors de la cible devient : sa forme sans signe diacritique si elle est UNE lettre de la cible, sinon « ? ».
 *  Une LETTRE seulement : un signe diacritique accompagne une lettre. Un symbole que NFD décompose aussi — « ≠ » en « = » et une
 *  barre, « ≮ » en « < » — perdrait sa négation et dirait le contraire : il devient « ? ». */
export function remplacantDans(c: string, cible: CibleDesRemplacements): string {
  const sansMarque = c.normalize('NFD').replace(/\p{M}/gu, '')
  return /^\p{L}$/u.test(c) && /^\p{L}$/u.test(sansMarque) && sansMarque !== c && !horsDeLaCible(sansMarque, cible) ? sansMarque : '?'
}

/** Ce que le refus d'un caractère hors de l'encodage dit de faire, d'un exercice NON validé (EXPACD2-Q1 (A)) : un libellé du
 *  relevé, d'un journal ou composé par l'application ne se corrige pas dans l'application — seul celui d'une saisie ; en
 *  ASCII strict, la lettre accentuée de nos propres libellés se refuserait toujours, d'où Windows-1252 d'abord ; et l'exercice
 *  validé, le caractère se remplace, nommé avant le clic. */
export function remedeDuCaractereHorsDeLEncodage(cible: CibleDesRemplacements): string {
  return (cible === 'ascii' ? 'choisissez l’encodage Windows-1252, ou corrigez ce texte dans l’application s’il vient d’une saisie'
    : 'corrigez ce texte dans l’application s’il vient d’une saisie')
    + ' ; une fois l’exercice validé, il se remplacera, nommé avant le clic.'
}

/** Ce qu'un caractère hors de Windows-1252 devient (`remplacantDans`, cible Windows-1252). */
export function remplacantWindows1252(c: string): string {
  return remplacantDans(c, 'windows-1252')
}

/** Un caractère remplacé : par quoi, combien de fois, dans quelles écritures (l'EcritureNum du FEC, dans l'ordre du fichier). */
export interface RemplacementDeCaractere {
  caractere: string
  par: string
  fois: number
  ecritures: string[]
}

/** Les lignes qui partent dans le fichier d'un profil : toutes, sauf le journal des à-nouveaux quand on l'écarte — la règle
 *  même des trois mises en forme (`sansANouveaux`, ACD, Quadra et TRA). */
/** Une ligne du FEC part-elle dans le fichier ? Son journal, et son EcritureNum : l'export d'une période ne garde que ses écritures
 *  (export-logiciel#3, relecture du 26/12/2026). Le texte remplacé n'en dépend jamais ; seule la liste des remplacements dits. */
export type QuiPart = (journalCode: string, ecritureNum: string) => boolean

export function lignesQuiPartent(sansANouveaux: boolean): (journalCode: string) => boolean {
  return (journal) => !(sansANouveaux && journal === 'AN')
}

/** Le FEC (le texte de `formaterFec`) sans caractère hors de la cible hors de son en-tête, et ce qui a été remplacé sur les
 *  lignes qui PARTENT (REVUE-Q2 (A), écrite le 01/12/2026 sur la recommandation, en autonomie : le cabinet n'a pas encore
 *  répondu). Le texte ne dépend pas de `partent` — toutes ses lignes se remplacent, le profil écarte ensuite les siennes, et le
 *  fichier ne change pas d'un octet —, la liste si : exporté sans les à-nouveaux, un caractère d'une ligne AN seulement ne
 *  s'annonce plus. Un FEC qui n'en porte aucun revient à l'identique ; une ligne qui en porte se recompose d'abord (NFC). */
export function remplacerHorsDe(
  fec: string, cible: CibleDesRemplacements, partent: QuiPart = () => true,
): { texte: string; remplacements: RemplacementDeCaractere[] } {
  const lignes = fec.split('\r\n')
  const entete = (lignes[0] ?? '').split('\t')
  const iNum = entete.indexOf('EcritureNum')
  const iJournal = entete.indexOf('JournalCode')
  const parCaractere = new Map<string, RemplacementDeCaractere>()
  const sortie = lignes.map((brute, rang) => {
    if (rang === 0 || !horsDeLaCible(brute, cible)) return brute
    // La forme composée d'abord (relecture adverse du 01/12/2026) : « e » suivi de l'accent combinant U+0301 est le « é » que
    // Windows-1252 écrit ; remplacé point de code par point de code, l'accent isolé devenait « ? » (« Cafe? »).
    const ligne = brute.normalize('NFC')
    const champs = ligne.split('\t')
    const numero = iNum >= 0 ? champs[iNum] ?? '' : ''
    const partira = partent(iJournal >= 0 ? champs[iJournal] ?? '' : '', numero)
    let neuve = ''
    for (const c of ligne) {
      if (dansLaCible(c, cible)) { neuve += c; continue }
      const par = remplacantDans(c, cible)
      if (partira) {
        const r = parCaractere.get(c) ?? { caractere: c, par, fois: 0, ecritures: [] }
        parCaractere.set(c, r)
        r.fois++
        if (numero !== '' && !r.ecritures.includes(numero)) r.ecritures.push(numero)
      }
      neuve += par
    }
    return neuve
  })
  return { texte: sortie.join('\r\n'), remplacements: [...parCaractere.values()] }
}

/** Le FEC sans caractère hors de Windows-1252 (`remplacerHorsDe`, cible Windows-1252) : le texte que les trois profils reçoivent. */
export function remplacerHorsDeWindows1252(
  fec: string, partent?: QuiPart,
): { texte: string; remplacements: RemplacementDeCaractere[] } {
  return remplacerHorsDe(fec, 'windows-1252', partent)
}

/** La phrase d'un remplacement, dite avant le clic. */
export function phraseDUnRemplacement(r: RemplacementDeCaractere): string {
  const nommees = r.ecritures.slice(0, REFUS_NOMMES_AU_PLUS)
  const reste = r.ecritures.length - nommees.length
  const ecritures = nommees.length === 0 ? ''
    : `, dans ${r.ecritures.length === 1 ? 'l’écriture' : 'les écritures'} ${nommees.length === 1 ? nommees[0] : `${nommees.slice(0, -1).join(', ')} et ${nommees.at(-1)}`}`
      + (reste > 0 ? ` (et ${accorderLeGroupe(reste, 'autre[s]')})` : '')
  return `Le caractère « ${r.caractere} » (${pointDeCode(r.caractere)}) devient « ${r.par} », ${r.fois} fois${ecritures}.`
}

/** L'avis qui précède la liste des remplacements. */
export function avisDesRemplacements(cible: CibleDesRemplacements): string {
  return 'L’exercice est validé : ses libellés ne se corrigent plus. Dans le fichier du logiciel, les caractères qui n’existent '
    + `pas en ${cible === 'ascii' ? 'ASCII strict' : 'Windows-1252'} se remplacent par leur forme sans accent, sinon par « ? » ; `
    + 'le FEC réglementaire, en UTF-8, les garde.'
}
export const AVIS_DES_REMPLACEMENTS = avisDesRemplacements('windows-1252')

// ── LES PROFILS ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Les logiciels qui ont un profil. La liste est OUVERTE : un profil s'ajoute à l'essai d'un cabinet qui a le logiciel. */
export const PROFILS_D_EXPORT = [
  { id: 'acd', libelle: 'ACD (i-Suite Expert, Comptabilité Expert)' },
] as const
export type ProfilDExport = (typeof PROFILS_D_EXPORT)[number]['id']

/**
 * Les quatre champs d'un BNC en trésorerie dans le fichier (EXP-Q5, pas encore tranchée) : `nos_valeurs` (A, le défaut,
 * ceux du FEC), `sans_natop_ni_idclient` (B, comme ACD les produit : NatOp et IdClient vides, DateRglt et ModeRglt les
 * nôtres — jamais une lettre devinée), `vides` (C, les quatre vides). Sans objet pour un fichier à dix-huit colonnes.
 */
export type QuatreChampsDansLExport = 'nos_valeurs' | 'sans_natop_ni_idclient' | 'vides'

export const QUATRE_CHAMPS_DANS_L_EXPORT: readonly { id: QuatreChampsDansLExport; libelle: string }[] = [
  { id: 'nos_valeurs', libelle: 'Les valeurs du FEC de l’application' },
  { id: 'sans_natop_ni_idclient', libelle: 'NatOp et IdClient vides, comme ACD les écrit' },
  { id: 'vides', libelle: 'Les quatre champs vides' },
]

/**
 * La forme des comptes de tiers dans le fichier (EXP-Q4 (A), le troisième réglage du dossier, § 0 point 12 de la recherche) :
 * `nos_auxiliaires`, CompAuxNum et CompAuxLib comme le FEC les écrit (la racine du plan du dossier, F, FI ou C, puis la clé du
 * tiers — l'import du logiciel a ses propres cases pour les racines) ; `sans_auxiliaires`, les deux colonnes vides, chaque
 * ligne sur son compte collectif, comme ACD écrit le FEC d'un BNC (relevé du 17/11/2026 : « aucun auxiliaire »). Une autre
 * forme — des racines remplacées par celles du logiciel — attend un fichier d'exemple (EXP-E1) : on ne la devine pas.
 */
export type FormeDesTiers = 'nos_auxiliaires' | 'sans_auxiliaires'

export const FORMES_DES_TIERS: readonly { id: FormeDesTiers; libelle: string }[] = [
  { id: 'nos_auxiliaires', libelle: 'Nos comptes auxiliaires, comme le FEC les écrit' },
  { id: 'sans_auxiliaires', libelle: 'Sans compte auxiliaire (CompAuxNum et CompAuxLib vides), comme ACD écrit le FEC d’un BNC' },
]

export interface ReglagesDuProfil {
  /** Le nombre de caractères d'un compte général dans le logiciel, de 6 à 12 ; les comptes se complètent de zéros à droite. */
  longueurDesComptes: number
  /** Nos codes de journaux → ceux du logiciel. Un code absent garde le nôtre. */
  journaux: Readonly<Record<string, string>>
  quatreChamps: QuatreChampsDansLExport
  /** Sans le journal des à-nouveaux : le logiciel a déjà ses propres à-nouveaux, les importer les doublerait. */
  sansANouveaux: boolean
  formeDesTiers: FormeDesTiers
}

export const LONGUEUR_DES_COMPTES_MIN = 6
export const LONGUEUR_DES_COMPTES_MAX = 12

/**
 * Ce que l'écran PROPOSE pour ACD tant que les réglages ne se gardent pas en base (`REGLAGES_D_EXPORT_PREVUS` baissé,
 * lib/reglagesDExport.ts) : huit chiffres (le FEC relevé), nos codes de journaux, nos valeurs, les à-nouveaux, nos
 * auxiliaires. Les réglages gardés, eux, n'ont aucune valeur par défaut (EXP-Q4 (A)).
 */
export const REGLAGES_PROPOSES_ACD: ReglagesDuProfil = {
  longueurDesComptes: 8,
  journaux: {},
  quatreChamps: 'nos_valeurs',
  sansANouveaux: false,
  formeDesTiers: 'nos_auxiliaires',
}

/**
 * Les comptes que le bourrage de zéros rendrait égaux (relecture adverse du 28/11/2026) : « 512 » — un à-nouveau repris d'une
 * balance à trois chiffres, dont la table admet trois chiffres et plus — et « 512000 », la banque du plan, deviennent tous deux
 * « 51200000 » à huit ; de même une catégorie « 6064 » et une autre « 606400 », que la base admet aussi (`^[67][0-9]{2}`). Le
 * logiciel n'y verrait qu'UN compte : un seul solde, un seul poste de la 2035 là où l'application en tient deux, et, pour ACD,
 * deux CompteLib sous un même CompteNum, ce que la validation refuse au FEC lui-même. Rien ne se réunit en silence : chaque
 * compte du fichier qui en réunirait plusieurs se nomme, et l'export se refuse. `comptes` : nos comptes → ceux du fichier.
 */
export function comptesConfondus(comptes: ReadonlyMap<string, string>): string[] {
  const parCompteDuFichier = new Map<string, string[]>()
  for (const [nous, eux] of comptes) parCompteDuFichier.set(eux, [...(parCompteDuFichier.get(eux) ?? []), nous])
  return [...parCompteDuFichier]
    .filter(([, nous]) => nous.length > 1)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([eux, nous]) => {
      const tries = [...nous].sort()
      const noms = `${tries.slice(0, -1).join(', ')} et ${tries.at(-1)}`
      return `Les comptes ${noms} du FEC deviendraient ${tries.length === 2 ? 'tous deux' : 'tous'} ${eux} dans le fichier : `
        + 'deux comptes distincts s’y confondraient (un seul solde, un seul poste de la 2035 chez le logiciel) — renumérotez l’un '
        + 'd’eux dans l’application, ou, s’il n’est que dans les à-nouveaux, exportez sans eux.'
    })
}

/** Combien de refus l'écran nomme un par un ; le reste se compte. */
export const REFUS_NOMMES_AU_PLUS = 12

export interface CompteDeLExport { nous: string; eux: string }
export interface JournalDeLExport { nous: string; eux: string; libelle: string }

/**
 * Plusieurs de nos journaux sous un même code du logiciel (EXPACD-Q1 (A), 01/12/2026, écrite sur la recommandation, en autonomie :
 * le cabinet n'a pas encore répondu à la fiche). L'export reste accepté — réunir deux journaux est un choix du cabinet — mais un
 * code ne porte qu'UN libellé de journal dans le fichier : celui du premier journal du fichier qui porte ce code (un logiciel
 * qui crée le journal à l'import le nommerait de deux façons, ou refuserait la seconde). `journaux` : les nôtres, dans l'ordre
 * du fichier, chacun avec le libellé que le FEC lui donne.
 */
export interface JournauxReunis {
  eux: string
  libelle: string
  journaux: readonly { nous: string; libelleDuFec: string }[]
}

/** La phrase que l'écran dit, avant le clic, d'un code qui réunit plusieurs de nos journaux. */
export function phraseDesJournauxReunis(r: JournauxReunis): string {
  const noms = r.journaux.map((j) => `${j.nous} (${j.libelleDuFec})`)
  const liste = `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}`
  return `Les journaux ${liste} partent sous le même code ${r.eux}, sous un seul libellé de journal : « ${r.libelle} », celui du `
    + 'premier journal du fichier qui porte ce code.'
}

export type ExportMisEnForme =
  | {
    ok: true
    /** Le texte du fichier, avant son encodage. */
    texte: string
    /** Le fichier en Windows-1252, tel qu'il part. */
    octets: Uint8Array
    /** Le nombre d'écritures (EcritureNum distincts) et de lignes du fichier, en-tête exclu. */
    ecritures: number
    lignes: number
    /** Les EcritureNum du FEC, dans l'ordre du fichier, avec le numéro continu qu'ils prennent. */
    numeros: ReadonlyMap<string, number>
    comptes: CompteDeLExport[]
    journaux: JournalDeLExport[]
    /** Les codes du logiciel qui réunissent plusieurs de nos journaux, dans l'ordre du fichier ; vide le plus souvent. */
    reunis: JournauxReunis[]
    /** Le fichier porte les vingt-deux colonnes d'un BNC en trésorerie. */
    vingtDeux: boolean
  }
  | { ok: false; refus: string[] }

const COLONNES_REQUISES = ['JournalCode', 'JournalLib', 'EcritureNum', 'CompteNum'] as const
const CODE_DE_JOURNAL = /^[A-Za-z0-9]+$/

function plafonner(refus: string[]): string[] {
  if (refus.length <= REFUS_NOMMES_AU_PLUS) return refus
  return [...refus.slice(0, REFUS_NOMMES_AU_PLUS), `… et ${accorderLeGroupe(refus.length - REFUS_NOMMES_AU_PLUS, 'autre[s]')} du même genre.`]
}

/**
 * Le FEC réglementaire (le texte de `formaterFec`) mis en forme pour ACD. Refuse, AVANT tout fichier, ce qui ne passerait
 * pas : une longueur de comptes hors de 6 à 12, un code de journal vide ou qui n'est pas fait de lettres et de chiffres, un
 * compte plus long que la longueur choisie, un caractère qui n'existe pas en Windows-1252 — chacun nommé par sa ligne du
 * fichier. Rien ne se remplace en silence : ni un caractère, ni un compte tronqué. Deux de nos journaux sous un même code du
 * logiciel : accepté, ce code n'écrit qu'un libellé de journal, celui du premier journal du fichier qui le porte, et le résultat
 * le dit (`reunis`, EXPACD-Q1 (A)) ; sans code partagé, le fichier est celui d'hier, à l'octet.
 */
export function mettreEnFormePourAcd(fec: string, reglages: ReglagesDuProfil): ExportMisEnForme {
  const refus: string[] = []
  const longueur = reglages.longueurDesComptes
  if (!Number.isInteger(longueur) || longueur < LONGUEUR_DES_COMPTES_MIN || longueur > LONGUEUR_DES_COMPTES_MAX) {
    refus.push(`La longueur des comptes va de ${LONGUEUR_DES_COMPTES_MIN} à ${LONGUEUR_DES_COMPTES_MAX} caractères.`)
  }
  for (const [nous, eux] of Object.entries(reglages.journaux)) {
    if (!CODE_DE_JOURNAL.test(eux)) {
      refus.push(`Le code du journal qui remplace « ${nous} » doit être fait de lettres et de chiffres, sans espace (« ${eux} »).`)
    }
  }
  if (refus.length > 0) return { ok: false, refus }

  const lignesDuFec = fec.split('\r\n')
  const entete = lignesDuFec[0]?.split('\t') ?? []
  const colonne = (nom: string) => entete.indexOf(nom)
  if (COLONNES_REQUISES.some((c) => colonne(c) < 0)) {
    return { ok: false, refus: ['Le FEC relu n’a pas les colonnes attendues : rien ne part.'] }
  }
  const iJournal = colonne('JournalCode')
  const iJournalLib = colonne('JournalLib')
  const iNum = colonne('EcritureNum')
  const iCompte = colonne('CompteNum')
  const vingtDeux = entete.length === 22 && colonne('NatOp') >= 0
  const iDateRglt = colonne('DateRglt')
  const iModeRglt = colonne('ModeRglt')
  const iNatOp = colonne('NatOp')
  const iIdClient = colonne('IdClient')
  const iCompAuxNum = colonne('CompAuxNum')
  const iCompAuxLib = colonne('CompAuxLib')

  const numeros = new Map<string, number>()
  // Le numéro continu de chaque écriture de l'exercice, à-nouveaux compris (EXPPER-Q4) ; `numeros` ne garde que celles qui partent.
  const numerosDeLExercice = new Map<string, number>()
  const comptes = new Map<string, string>()
  const journaux = new Map<string, JournalDeLExport>()
  // Le libellé de chaque code du logiciel : celui du premier journal du fichier qui le porte (EXPACD-Q1 (A)).
  const libelleDuCode = new Map<string, string>()
  const libellesDuFec = new Map<string, string>()
  const tropLongs = new Map<string, string>()
  const horsEncodage: string[] = []
  const sortie: string[] = [entete.join('\t')]
  const caractereDeLEntete = horsDeWindows1252(sortie[0])
  if (caractereDeLEntete) horsEncodage.push(`Ligne 1 du fichier (l’en-tête) : le caractère ${pointDeCode(caractereDeLEntete)} n’existe pas en Windows-1252.`)

  for (const brute of lignesDuFec.slice(1)) {
    if (brute === '') continue
    // La forme composée (NFC) d'abord (relecture adverse du 12/12/2026) : « e » suivi de l'accent combinant U+0301 — un nom de
    // balance venu d'un Mac, un libellé lu par l'OCR — est le « é » que Windows-1252 écrit ; jugé point de code par point de
    // code, l'accent isolé se refusait, d'un exercice non validé, sous un caractère que le cabinet ne voit pas. Windows-1252 ne
    // porte aucune marque combinante ni aucun caractère qu'une composition canonique change : un texte qui n'en porte pas
    // revient à l'identique, et le fichier d'hier ne change pas d'un octet. `remplacerHorsDe` fait de même pour un exercice validé.
    const champs = brute.normalize('NFC').split('\t')
    if (champs.length !== entete.length) return { ok: false, refus: ['Une ligne du FEC relu n’a pas le nombre de colonnes de son en-tête : rien ne part.'] }
    const journal = champs[iJournal]
    // LA NUMÉROTATION COMPTE TOUJOURS LES À-NOUVEAUX (EXPPER-Q4 (A), réponse du cabinet du 14/12/2026) : le numéro continu d'une
    // écriture est celui qu'elle a dans l'exercice, journal des à-nouveaux compris, qu'on l'écarte ou non. Sans eux, la suite
    // repartait de 1 et décalait d'un cran toute période : janvier avec eux portait 1 à 10, février sans eux 10 à 19 — le 10 dans
    // deux fichiers. Le fichier annuel sans à-nouveaux commence donc au numéro de sa première écriture qui reste (2 quand les
    // à-nouveaux sont une écriture), et les numéros ne changent plus d'un export à l'autre.
    const numeroDuFec = champs[iNum]
    if (!numerosDeLExercice.has(numeroDuFec)) numerosDeLExercice.set(numeroDuFec, numerosDeLExercice.size + 1)
    if (reglages.sansANouveaux && journal === 'AN') continue
    const numero = numerosDeLExercice.get(numeroDuFec)!
    numeros.set(numeroDuFec, numero)
    const numeroDeLigne = sortie.length + 1

    const eux = reglages.journaux[journal] ?? journal
    if (!libelleDuCode.has(eux)) libelleDuCode.set(eux, champs[iJournalLib])
    const libelleDuJournal = libelleDuCode.get(eux)!
    if (!journaux.has(journal)) {
      journaux.set(journal, { nous: journal, eux, libelle: libelleDuJournal })
      libellesDuFec.set(journal, champs[iJournalLib])
    }
    champs[iJournal] = eux
    champs[iJournalLib] = libelleDuJournal
    champs[iNum] = String(numero)

    const compte = champs[iCompte]
    if (compte.length > longueur) {
      if (!tropLongs.has(compte)) {
        tropLongs.set(compte, `Ligne ${numeroDeLigne} du fichier (écriture ${numeroDuFec}) : le compte ${compte} a ${compte.length} caractères, `
          + `plus que la longueur choisie (${longueur}) — il ne se tronque pas.`)
      }
    } else {
      const complete = compte.padEnd(longueur, '0')
      comptes.set(compte, complete)
      champs[iCompte] = complete
    }

    if (vingtDeux && reglages.quatreChamps !== 'nos_valeurs') {
      champs[iNatOp] = ''
      champs[iIdClient] = ''
      if (reglages.quatreChamps === 'vides') { champs[iDateRglt] = ''; champs[iModeRglt] = '' }
    }
    // Sans auxiliaire : la ligne reste sur son compte collectif (le 401, le 411 du plan), ses montants et sa pièce inchangés.
    if (reglages.formeDesTiers === 'sans_auxiliaires') {
      if (iCompAuxNum >= 0) champs[iCompAuxNum] = ''
      if (iCompAuxLib >= 0) champs[iCompAuxLib] = ''
    }

    const ligne = champs.join('\t')
    const c = horsDeWindows1252(ligne)
    if (c) {
      const nomDeLaColonne = entete[champs.findIndex((v) => horsDeWindows1252(v) !== null)]
      horsEncodage.push(`Ligne ${numeroDeLigne} du fichier (écriture ${numeroDuFec}, colonne ${nomDeLaColonne}) : le caractère « ${c} » `
        + `(${pointDeCode(c)}) n’existe pas en Windows-1252 — ${remedeDuCaractereHorsDeLEncodage('windows-1252')}`)
    }
    sortie.push(ligne)
  }

  const tousLesRefus = [...plafonner([...tropLongs.values()]), ...plafonner(comptesConfondus(comptes)), ...plafonner(horsEncodage)]
  if (tousLesRefus.length > 0) return { ok: false, refus: tousLesRefus }
  if (sortie.length === 1) return { ok: false, refus: ['Aucune écriture à exporter.'] }

  // Le fichier finit par une fin de ligne, comme celui qu'ACD produit lui-même (relevé du 17/11/2026) : sa dernière écriture
  // se termine comme les autres.
  const texte = sortie.join('\r\n') + '\r\n'
  return {
    ok: true, texte, octets: encoderWindows1252(texte), ecritures: numeros.size, lignes: sortie.length - 1, numeros,
    comptes: [...comptes].map(([nous, euxCompte]) => ({ nous, eux: euxCompte })).sort((a, b) => a.nous.localeCompare(b.nous)),
    journaux: [...journaux.values()],
    reunis: journauxReunis([...journaux.values()], libellesDuFec),
    vingtDeux,
  }
}

/** Les codes du logiciel qui portent plusieurs de nos journaux, dans l'ordre du fichier. */
function journauxReunis(journaux: readonly JournalDeLExport[], libellesDuFec: ReadonlyMap<string, string>): JournauxReunis[] {
  const parCode = new Map<string, JournalDeLExport[]>()
  for (const j of journaux) {
    const groupe = parCode.get(j.eux)
    if (groupe) groupe.push(j)
    else parCode.set(j.eux, [j])
  }
  return [...parCode].filter(([, groupe]) => groupe.length > 1).map(([eux, groupe]) => ({
    eux, libelle: groupe[0].libelle, journaux: groupe.map((j) => ({ nous: j.nous, libelleDuFec: libellesDuFec.get(j.nous) ?? '' })),
  }))
}

/** Les codes de journaux d'un FEC, dans l'ordre du fichier : ceux que l'écran propose de faire correspondre. */
export function journauxDuFec(fec: string): { code: string; libelle: string }[] {
  const lignes = fec.split('\r\n')
  const entete = lignes[0]?.split('\t') ?? []
  const iCode = entete.indexOf('JournalCode')
  const iLib = entete.indexOf('JournalLib')
  if (iCode < 0 || iLib < 0) return []
  const vus = new Map<string, string>()
  for (const l of lignes.slice(1)) {
    const c = l.split('\t')
    if (c.length === entete.length && !vus.has(c[iCode])) vus.set(c[iCode], c[iLib])
  }
  return [...vus].map(([code, libelle]) => ({ code, libelle }))
}

// ── LES JUSTIFICATIFS (EXP-Q2, recommandation (A), pas encore tranchée : une case décochée par défaut) ────────────────

/** La forme de la référence neutre d'une pièce (`referenceDUnePiece`) : la seule qui nomme un fichier dans le ZIP. */
const REFERENCE_NEUTRE = /^\d{8}-[0-9a-f]{8}$/

/** Le poids des justificatifs avant sa mesure, ou pendant. */
export type PoidsInconnu = 'a_mesurer' | 'en_cours'

/**
 * Ce que l'export lit d'une pièce. `lisible_path` : la version lisible (un PDF) d'une facture reçue d'une plateforme dont
 * l'original est un XML, rangé en texte brut (lib/receptionPlateforme.ts) ; nulle pour toute autre pièce. Obligatoire, pour
 * qu'un appelant ne l'oublie pas : c'est elle qui part (`fichierAMontrer`, lib/fichiersPiece.ts — nl-10#1, 01/01/2027).
 */
export interface PieceDesJustificatifs { id: string; storage_path: string; lisible_path: string | null }

/**
 * Un fichier en texte brut du seau des pièces (`.txt`, ou `.xml` sous une clé d'avant PATIENT-Q2) : l'original XML d'une facture
 * reçue d'une plateforme, ou le résumé d'une facture reçue de Super PDP — rien que le profil sache joindre (PDF, JPEG, PNG, CSV).
 */
function estUnTexte(chemin: string): boolean {
  return /\.(txt|xml)$/i.test(chemin)
}

export interface JustificatifAJoindre {
  pieceId: string
  /** La PieceRef de la pièce dans le fichier : le nom du justificatif, son extension en plus. */
  reference: string
  /** Le chemin du stockage : pour le télécharger, JAMAIS écrit dans le ZIP. */
  chemin: string
}

export interface JustificatifsDeLExport {
  aJoindre: JustificatifAJoindre[]
  /** Ce qui ne se joint pas, dit sans le nom du fichier ni son chemin. */
  ecartes: string[]
  /** Les écritures du fichier qui ne citent aucun justificatif joint (le relevé, la caisse, une dotation, la CA3…). */
  ecrituresSansJustificatif: number
}

/**
 * Les fichiers à joindre : chaque pièce que cite une écriture du fichier, une fois, sous sa PieceRef — la référence
 * neutre, jamais `pieces.nom_fichier`, qui nomme souvent un patient (RGPD.md, § 8.7). Une PieceRef qui n'a pas la forme
 * neutre (figée par une validation d'avant JJ1Q1-Q3), une pièce introuvable ou hors de son dossier, deux pièces sous la même
 * référence : écartées
 * et dites. `numeros` vient de la mise en forme : seules les écritures qui partent comptent.
 */
export function justificatifsDeLExport(
  dossierId: string, numerotation: NumerotationFec, pieces: readonly PieceDesJustificatifs[], numeros: ReadonlyMap<string, number>,
): JustificatifsDeLExport {
  const parId = new Map(pieces.map((p) => [p.id, p]))
  const aJoindre: JustificatifAJoindre[] = []
  const ecartes: string[] = []
  const vues = new Set<string>()
  // Les pièces dont le fichier part VRAIMENT : une pièce écartée à sa première citation ne justifie ni les autres lignes de son
  // écriture, ni une autre écriture qui la cite (relecture adverse du 28/11/2026 — elles se comptaient justifiées).
  const jointes = new Set<string>()
  const references = new Map<string, string>()
  const ecrituresJustifiees = new Set<string>()
  for (const l of numerotation.lignes) {
    const numero = `${l.journal}${String(l.numero).padStart(5, '0')}`
    const pieceId = l.ecriture.piece_id
    if (!pieceId || !numeros.has(numero)) continue
    if (vues.has(pieceId)) { if (jointes.has(pieceId)) ecrituresJustifiees.add(numero); continue }
    vues.add(pieceId)
    const piece = parId.get(pieceId)
    if (!piece) { ecartes.push(`Écriture ${numero} : sa pièce n’a pas été lue, aucun fichier joint.`); continue }
    if (!REFERENCE_NEUTRE.test(l.pieceRef)) {
      ecartes.push(`Écriture ${numero} : sa référence de pièce n’a pas la forme neutre (date et empreinte), aucun fichier joint.`)
      continue
    }
    // Le fichier qui part est celui que la fiche de la pièce et le pack montrent : sa version lisible quand elle en a une (une
    // facture reçue en XML d'une plateforme, son PDF), sinon son original (`fichierAMontrer`). L'original XML, du texte brut, ne
    // se joint pas : sans version lisible, la pièce s'écarte ici, avant le clic, sous ce qu'elle est (nl-10#1, 01/01/2027 — elle
    // partait au téléchargement, comptée en poids, puis manquait sous « son type n’est pas un de ceux que l’application accepte »).
    const { chemin } = fichierAMontrer(piece)
    if (!piece.lisible_path && estUnTexte(chemin)) {
      ecartes.push(`Écriture ${numero} : son fichier est un texte (une facture électronique reçue d’une plateforme) sans version lisible en PDF, que le profil ne joint pas.`)
      continue
    }
    // Un chemin qu'un client a pu poser hors de ce dossier ne se demande pas aux droits du cabinet (CFCS-Q1) : dit avant le
    // clic, et la fabrication le rejuge (lib/exportVersUnLogicielLecture.ts).
    if (!cheminDuDossier(chemin, dossierId)) { ecartes.push(`Écriture ${numero} : ${MOTIF_CHEMIN_HORS_DU_DOSSIER}.`); continue }
    const autre = references.get(l.pieceRef)
    if (autre !== undefined && autre !== pieceId) {
      ecartes.push(`Écriture ${numero} : une autre pièce porte la même référence (${l.pieceRef}), aucun second fichier joint.`)
      continue
    }
    references.set(l.pieceRef, pieceId)
    aJoindre.push({ pieceId, reference: l.pieceRef, chemin })
    jointes.add(pieceId)
    ecrituresJustifiees.add(numero)
  }
  const ecrituresSansJustificatif = [...numeros.keys()].filter((n) => !ecrituresJustifiees.has(n)).length
  return { aJoindre, ecartes, ecrituresSansJustificatif }
}

/** L'extension d'un justificatif d'après le type que l'application a décidé (`typeDUnePiece`, lib/bornesStockage.ts). */
export function extensionDuType(type: string | null): string | null {
  switch (type) {
    case 'application/pdf': return 'pdf'
    case 'image/jpeg': return 'jpg'
    case 'image/png': return 'png'
    case 'text/csv': return 'csv'
    default: return null
  }
}

/** Le nom de l'archive : celui du FEC, en `.zip`. */
export function nomDeLArchive(nomDuFec: string): string {
  return nomDuFec.replace(/\.txt$/, '.zip')
}
