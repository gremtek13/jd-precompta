import { accorder, estAuPluriel, forme } from './pluriel'
import { REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES, refusDeLaPose } from './categoriesCouvertesEnBase'

// LA MARQUE « COUVERT PAR LES 2 % », À L'ÉCRAN (conception 67, § 6, point 2, MEDS3 ; MEDS1-Q9 (A)) : la règle et les mots de la
// liste que la section des déductions du médecin (onglet Clôture) montre, purs — ni lecture, ni écriture, ni horloge. Trois choses :
//   1. la forme des lignes lues (une catégorie, une marque), et ce que la liste offre pour chaque catégorie de dépense : poser la
//      marque (le refus de la garde redit avant le clic par `refusDeLaPose`, une catégorie commune comprise), ou la retirer ;
//   2. les confirmations, qui nomment la catégorie et ce que la marque change ;
//   3. l'attention du renoncement (BOI-BNC-SECT-40, § 130) : l'option des 2 % choisie pour l'année ET des dépenses de l'année
//      classées sous une catégorie marquée — « l'inscription des frais correspondants à un poste de charges vaut renoncement à
//      l'option ». Une attention d'écran, jamais un refus ni un calcul : la somme des frais couverts inscrits en charges, qui ferait
//      tomber DF, attend MEDS4 (la loi de finances pour 2026 promulguée, MEDS1-Q1 (A)).

/** Une catégorie lue : la sienne ou une commune (`dossier_id` nul). */
export interface CategorieDeLaListe {
  id: string
  dossier_id: string | null
  libelle: string
  compte_comptable: string | null
}

/** Une marque lue : sa présence EST la marque. */
export interface MarqueLue {
  id: string
  dossier_id: string
  categorie_id: string
}

/** Une dépense de l'année classée sous une catégorie : une pièce (hors des ventes) ou un débit du relevé. */
export interface DepenseClassee {
  origine: 'piece' | 'mouvement'
  categorie_id: string
}

export const COLONNES_DES_CATEGORIES = 'id, dossier_id, libelle, compte_comptable, ordre'
export const COLONNES_DES_MARQUES = 'id, dossier_id, categorie_id'
export const COLONNES_DES_PIECES = 'id, categorie_id, date_piece, type_piece'
export const COLONNES_DES_MOUVEMENTS = 'id, categorie_id, date, montant'

const texteOuNul = (v: unknown): v is string | null => v === null || typeof v === 'string'

export function categorieDeLaLigne(l: unknown, dossierId: string): CategorieDeLaListe | null {
  if (typeof l !== 'object' || l === null) return null
  const r = l as Record<string, unknown>
  if (typeof r.id !== 'string' || !(r.dossier_id === null || r.dossier_id === dossierId) || typeof r.libelle !== 'string'
      || !texteOuNul(r.compte_comptable)) return null
  return { id: r.id, dossier_id: r.dossier_id, libelle: r.libelle, compte_comptable: r.compte_comptable }
}

export function marqueDeLaLigne(l: unknown, dossierId: string): MarqueLue | null {
  if (typeof l !== 'object' || l === null) return null
  const r = l as Record<string, unknown>
  if (typeof r.id !== 'string' || r.dossier_id !== dossierId || typeof r.categorie_id !== 'string') return null
  return { id: r.id, dossier_id: r.dossier_id, categorie_id: r.categorie_id }
}

/** Une pièce lue de l'année, en dépense classée, ou `null` (une vente, une pièce sans catégorie) ; `undefined` : d'une autre forme. */
export function depenseDeLaPiece(l: unknown): DepenseClassee | null | undefined {
  if (typeof l !== 'object' || l === null) return undefined
  const r = l as Record<string, unknown>
  if (typeof r.id !== 'string' || !texteOuNul(r.categorie_id) || typeof r.type_piece !== 'string') return undefined
  if (r.categorie_id === null || r.type_piece === 'vente') return null
  return { origine: 'piece', categorie_id: r.categorie_id }
}

/** Un mouvement lu de l'année, en dépense classée (un débit), ou `null` ; `undefined` : d'une autre forme. */
export function depenseDuMouvement(l: unknown): DepenseClassee | null | undefined {
  if (typeof l !== 'object' || l === null) return undefined
  const r = l as Record<string, unknown>
  if (typeof r.id !== 'string' || !texteOuNul(r.categorie_id) || typeof r.montant !== 'number' || !Number.isFinite(r.montant)) return undefined
  if (r.categorie_id === null || r.montant >= 0) return null
  return { origine: 'mouvement', categorie_id: r.categorie_id }
}

/**
 * Une catégorie de dépense : son compte en classe 6 (PC7-Q2 : la base refuse une catégorie du dossier hors des classes 6 et 7). La
 * garde ne juge pas la nature (le compte peut changer après la pose) : l'écran n'offre la pose que sur une dépense, et garde le
 * retrait d'une marque posée sur une catégorie qui n'en est plus une.
 */
export const estUneDepense = (c: CategorieDeLaListe) => c.compte_comptable !== null && c.compte_comptable.trim().startsWith('6')

/** Ce que la liste offre pour une catégorie. */
export type LigneDeLaListe =
  | { categorie: CategorieDeLaListe; marque: MarqueLue; geste: 'retirer' }
  | { categorie: CategorieDeLaListe; marque: null; geste: 'poser' }
  | { categorie: CategorieDeLaListe; marque: null; geste: null; refus: string }

/**
 * Les lignes de la liste : chaque catégorie de dépense du dossier (posable, ou marquée et retirable), chaque catégorie marquée qui
 * n'est plus une dépense (retirable), et les catégories communes de dépense, sous le refus de la garde redit avant le clic — la
 * base ne les marque pas (une marque du cabinet d'un dossier vaudrait pour tous). Dans l'ordre de la lecture.
 */
export function lignesDeLaListe(dossierId: string, categories: readonly CategorieDeLaListe[], marques: readonly MarqueLue[]): LigneDeLaListe[] {
  const parCategorie = new Map(marques.map((m) => [m.categorie_id, m]))
  const marquees = new Set(parCategorie.keys())
  const lignes: LigneDeLaListe[] = []
  for (const categorie of categories) {
    const marque = parCategorie.get(categorie.id)
    if (marque !== undefined) { lignes.push({ categorie, marque, geste: 'retirer' }); continue }
    if (!estUneDepense(categorie)) continue
    const refus = refusDeLaPose(dossierId, categorie, marquees)
    lignes.push(refus === null ? { categorie, marque: null, geste: 'poser' } : { categorie, marque: null, geste: null, refus })
  }
  return lignes
}

/** Une marque dont la catégorie n'est pas dans la lecture (que la base n'écrit pas : la cascade l'emporterait). */
export function marquesSansCategorie(categories: readonly CategorieDeLaListe[], marques: readonly MarqueLue[]): MarqueLue[] {
  const ids = new Set(categories.map((c) => c.id))
  return marques.filter((m) => !ids.has(m.categorie_id))
}

export const PHRASE_DES_COMMUNES = REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES.categorieHorsDuDossier

export function confirmationDeLaPoseDeLaMarque(c: CategorieDeLaListe): string {
  return `Marquer « ${c.libelle} » couvert par les 2 % ?\n`
    + 'Les frais qu’elle range sont de ceux que couvre la déduction forfaitaire de 2 % (BOI-BNC-SECT-40, § 120) : une année où '
    + 'l’option est choisie, une dépense classée sous elle se dira en attention, son inscription en charges valant renoncement '
    + 'à l’option (§ 130).\nLa marque n’appartient à aucun exercice : elle vaut pour toutes les années ouvertes.'
}

export function confirmationDuRetraitDeLaMarque(c: CategorieDeLaListe): string {
  return `Retirer la marque « couvert par les 2 % » de « ${c.libelle} » ? Ses dépenses ne se diront plus en attention les années `
    + 'où l’option est choisie ; la date et l’auteur de la pose sont perdus.'
}

/**
 * L'attention du renoncement : l'option choisie pour l'année (`option` vrai), et des dépenses de l'année classées sous une
 * catégorie marquée. `null` quand rien n'est à dire ; une option non dite ou non choisie ne dit rien.
 */
export function attentionDuRenoncement(
  annee: number, option: boolean | null, marques: readonly MarqueLue[], depenses: readonly DepenseClassee[],
): string | null {
  if (option !== true) return null
  const marquees = new Set(marques.map((m) => m.categorie_id))
  const dedans = depenses.filter((d) => marquees.has(d.categorie_id))
  if (dedans.length === 0) return null
  const pieces = dedans.filter((d) => d.origine === 'piece').length
  const mouvements = dedans.length - pieces
  const parties = [
    ...(pieces > 0 ? [accorder(pieces, 'pièce de dépense', 'pièces de dépense')] : []),
    ...(mouvements > 0 ? [accorder(mouvements, 'débit du relevé', 'débits du relevé')] : []),
  ]
  const n = dedans.length
  const classe = mouvements === 0 ? forme(n, 'classée', 'classées') : forme(n, 'classé', 'classés')
  return `L’option des 2 % est choisie pour ${annee}, et ${parties.join(' et ')} de ${annee} `
    + `${estAuPluriel(n) ? 'sont' : 'est'} ${classe} sous une catégorie marquée « couvert par les 2 % » : l’inscription de ces `
    + 'frais en charges vaut renoncement à l’option (BOI-BNC-SECT-40, § 130), et les deux feraient double emploi. Reclassez-les '
    + 'au compte de l’exploitant, ou renoncez à l’option.'
}
