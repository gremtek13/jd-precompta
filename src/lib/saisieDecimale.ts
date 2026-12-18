// LA SAISIE D'UN NOMBRE — montant, taux, quantité, kilométrage — LUE PAR UNE SEULE RÈGLE (18/12/2026).
//
// Pourquoi un champ texte analysé, et plus `<input type="number">` : le navigateur lit un champ numérique dans SA langue, pas
// dans celle de la page. Mesuré au banc (Chromium, Cotisations, « Montant appelé ») : sous une interface qui n'est pas en
// français — un Chrome réglé en anglais, ou la langue du système —, « 45,90 » tapé devient « 4590 », sans aucune erreur
// (`validity.badInput` faux), et c'est 4 590 € qui part en base ; « 1 234,56 » devient 123 456. Sous une interface française,
// « 1,234.56 » devient 1,23456. La `locale` du contexte de la page n'y change rien. Safari sur iPhone, au clavier à virgule,
// n'a pas pu être éprouvé ici. Un logiciel de comptabilité ne laisse pas le navigateur décider des décimales : le champ est un
// texte (`components/ChampNombre.tsx`, `inputMode` pour le clavier du téléphone), et ce module seul le lit.
//
// La règle, la même pour tout champ :
//   - la virgule ou le point sépare les décimales, un seul, une seule fois ;
//   - les espaces (ordinaires, insécables, fines insécables) ne séparent que des groupes de trois chiffres, à gauche du
//     séparateur décimal — ce que `formatMoney` écrit, qu'on recopie ;
//   - un « € » (ou un « % » pour un taux) en tête ou en fin s'ignore, si la règle du champ le permet ;
//   - tout le reste se REFUSE, avec sa raison : une virgule et un point à la fois (« 1,234.56 » et « 1.234,56 » se lisent de
//     deux façons), deux séparateurs, des espaces mal groupés, une lettre, plus de décimales que le champ n'en prend, un signe
//     que le champ ne prend pas. Jamais un arrondi, jamais un zéro, jamais une troncature.
// Le nombre rendu est celui que `Number` lit de la forme à point : le même qu'hier pour toute saisie qu'hier lisait juste.

export interface ReglesDeSaisie {
  // Le nombre de décimales que le champ prend (0 : un entier), ou « libre » (un prix unitaire, une quantité au millième).
  readonly decimales: number | 'libre'
  // Un signe moins admis (un avoir, une régularisation, un résultat).
  readonly negatif: boolean
  // Le symbole qu'on peut taper ou coller avec le nombre, et qui s'ignore.
  readonly unite?: '€' | '%'
}

export type LectureDeLaSaisie =
  | { readonly etat: 'vide' }
  // `forme` : le nombre écrit à point, sans espace ni symbole (« -1234.56 ») — pour un module qui le lit en décimal exact.
  | { readonly etat: 'lu'; readonly valeur: number; readonly forme: string }
  | { readonly etat: 'refusee'; readonly raison: string }

// Les règles des familles de champs de l'application, nommées une fois.
export const MONTANT_SIGNE: ReglesDeSaisie = { decimales: 2, negatif: true, unite: '€' }
export const MONTANT_POSITIF: ReglesDeSaisie = { decimales: 2, negatif: false, unite: '€' }
export const PRIX_SIGNE: ReglesDeSaisie = { decimales: 'libre', negatif: true, unite: '€' }
export const PRIX_POSITIF: ReglesDeSaisie = { decimales: 'libre', negatif: false, unite: '€' }
// Une quantité prend les décimales qu'elle porte : celle d'une facture enregistrée se relit telle quelle dans son avoir.
export const QUANTITE_SIGNEE: ReglesDeSaisie = { decimales: 'libre', negatif: true }
export const QUANTITE_POSITIVE: ReglesDeSaisie = { decimales: 'libre', negatif: false }
// Le taux de TVA d'une ligne de facture : deux décimales, celles des taux admis (1,05 % et 1,75 % outre-mer ; `TAUX_ADMIS` de
// lib/factureCii.ts, `articles_taux_check` en base), jamais négatif — le pavé décimal du téléphone (relecture du 18/12/2026 :
// au dixième, « 1,05 » se refusait et la facture d'un article à 1,05 % ne partait plus, ni son avoir).
export const TAUX_DE_TVA: ReglesDeSaisie = { decimales: 2, negatif: false, unite: '%' }
// Une croissance d'un prévisionnel : signée, aux décimales qu'on tape — la lecture d'hier (`parseFloat`) n'en bornait aucune.
export const TAUX_SIGNE: ReglesDeSaisie = { decimales: 'libre', negatif: true, unite: '%' }
export const TAUX_AU_CENTIEME: ReglesDeSaisie = { decimales: 2, negatif: false, unite: '%' }
export const POURCENTAGE_DE_REMISE: ReglesDeSaisie = { decimales: 'libre', negatif: false, unite: '%' }
export const ENTIER_POSITIF: ReglesDeSaisie = { decimales: 0, negatif: false }

const EXEMPLE = 'par exemple 1 234,56'

// Les espaces que l'on tape ou que l'on recopie d'un montant affiché.
const ESPACES = /[ \u00a0\u202f\u2009]/g

export function lireLaSaisie(texte: string, regles: ReglesDeSaisie): LectureDeLaSaisie {
  const cite = `« ${texte.trim()} »`
  let t = texte.trim()
  if (t === '') return { etat: 'vide' }
  if (regles.unite !== undefined) {
    if (t.endsWith(regles.unite)) t = t.slice(0, -1).trim()
    else if (t.startsWith(regles.unite)) t = t.slice(1).trim()
  }
  let negatif = false
  if (t.startsWith('-') || t.startsWith('\u2212')) {
    negatif = true
    t = t.slice(1).trim()
  }
  if (t === '') return { etat: 'refusee', raison: `${cite} n’est pas un nombre (${EXEMPLE}).` }
  if (!/^[0-9 \u00a0\u202f\u2009.,]+$/.test(t)) return { etat: 'refusee', raison: `${cite} n’est pas un nombre (${EXEMPLE}).` }
  const virgules = (t.match(/,/g) ?? []).length
  const points = (t.match(/\./g) ?? []).length
  if (virgules > 0 && points > 0) {
    return { etat: 'refusee', raison: `${cite} se lit de deux façons : une virgule et un point à la fois. Un seul séparateur, pour les décimales (${EXEMPLE}).` }
  }
  if (virgules + points > 1) {
    return { etat: 'refusee', raison: `${cite} porte plusieurs séparateurs : un seul, pour les décimales (${EXEMPLE}).` }
  }
  const [gauche, droite = ''] = t.split(/[.,]/)
  if (/[ \u00a0\u202f\u2009]/.test(droite)) {
    return { etat: 'refusee', raison: `${cite} : aucun espace dans les décimales (${EXEMPLE}).` }
  }
  const entiers = gauche.trim()
  if (/[ \u00a0\u202f\u2009]/.test(entiers) && !/^\d{1,3}(?:[ \u00a0\u202f\u2009]\d{3})+$/.test(entiers)) {
    return { etat: 'refusee', raison: `${cite} : les espaces ne séparent que des groupes de trois chiffres (${EXEMPLE}).` }
  }
  const chiffres = entiers.replace(ESPACES, '')
  if (chiffres === '' && droite === '') return { etat: 'refusee', raison: `${cite} n’est pas un nombre (${EXEMPLE}).` }
  if (regles.decimales !== 'libre' && droite.length > regles.decimales) {
    const raison = regles.decimales === 0
      ? `${cite} : un nombre entier, sans décimales.`
      : regles.decimales === 1
        ? `${cite} : une décimale au plus.`
        : `${cite} : ${regles.decimales} décimales au plus${regles.decimales === 2 && regles.unite === '€' ? ' (au centime)' : ''}.`
    return { etat: 'refusee', raison }
  }
  const forme = `${chiffres === '' ? '0' : chiffres}${droite === '' ? '' : `.${droite}`}`
  const valeur = Number(forme)
  if (!Number.isFinite(valeur)) return { etat: 'refusee', raison: `${cite} n’est pas un nombre (${EXEMPLE}).` }
  if (negatif && valeur !== 0 && !regles.negatif) return { etat: 'refusee', raison: `${cite} : un nombre positif.` }
  if (regles.decimales === 0 && !Number.isSafeInteger(valeur)) return { etat: 'refusee', raison: `${cite} : un nombre trop grand.` }
  const signe = negatif && valeur !== 0
  return { etat: 'lu', valeur: signe ? -valeur : valeur, forme: signe ? `-${forme}` : forme }
}

// Le premier refus d'une liste de champs, sous le nom du champ ; null si tous se lisent (ou sont vides). À appeler avant tout
// envoi : un écran qui écrit n'envoie jamais un champ refusé.
export function refusDesSaisies(champs: ReadonlyArray<readonly [libelle: string, texte: string, regles: ReglesDeSaisie]>): string | null {
  for (const [libelle, texte, regles] of champs) {
    const lu = lireLaSaisie(texte, regles)
    if (lu.etat === 'refusee') return `${libelle} : ${lu.raison}`
  }
  return null
}

// Le nombre d'un champ déjà jugé par `refusDesSaisies`, ou null s'il est vide. Un champ refusé LÈVE : l'appelant aurait dû
// le juger avant — on ne fait jamais partir un zéro à sa place.
export function nombreSaisi(texte: string, regles: ReglesDeSaisie): number | null {
  const lu = lireLaSaisie(texte, regles)
  if (lu.etat === 'refusee') throw new Error(lu.raison)
  return lu.etat === 'vide' ? null : lu.valeur
}

// Pour un CALCUL AFFICHÉ pendant la saisie (un total de lignes, un TTC recalculé) : le nombre lu, sinon null — vide ou
// refusé. Jamais pour ce qui part : le champ refusé se dit sous lui-même (`ChampNombre`) et l'envoi passe `refusDesSaisies`.
export function nombreAffichable(texte: string, regles: ReglesDeSaisie): number | null {
  const lu = lireLaSaisie(texte, regles)
  return lu.etat === 'lu' ? lu.valeur : null
}

export type LectureEnCentimes =
  | { readonly etat: 'vide' }
  | { readonly etat: 'lu'; readonly centimes: number }
  | { readonly etat: 'refusee'; readonly raison: string }

/** Un montant saisi, en CENTIMES EXACTS : lu par la même règle (`lireLaSaisie`), puis compté sur sa forme écrite — jamais un
 *  flottant multiplié par cent. Pour des règles au centime au plus (`decimales` 0, 1 ou 2) ; au-delà des entiers sûrs, refusé. */
export function lireLesCentimes(texte: string, regles: ReglesDeSaisie): LectureEnCentimes {
  if (regles.decimales === 'libre' || regles.decimales > 2) throw new Error('lireLesCentimes : une règle au centime au plus.')
  const lu = lireLaSaisie(texte, regles)
  if (lu.etat !== 'lu') return lu
  const negatif = lu.forme.startsWith('-')
  const [entiers, decimales = ''] = (negatif ? lu.forme.slice(1) : lu.forme).split('.')
  const centimes = Number(entiers) * 100 + Number(decimales.padEnd(2, '0'))
  if (!Number.isSafeInteger(centimes)) return { etat: 'refusee', raison: `« ${texte.trim()} » : un nombre trop grand.` }
  return { etat: 'lu', centimes: negatif ? -centimes : centimes }
}

/** Un nombre lu en base, ou calculé, écrit dans son champ à la française : « 120,5 », jamais « 120.5 » — un `<input
 *  type="number">` l'affichait ainsi sous une interface française, le champ texte ne le fait plus de lui-même. `decimales` :
 *  le nombre de décimales écrites (« 120,50 »), sinon celles du nombre. Relu par `lireLaSaisie`, il rend le même nombre. */
export function nombreEnSaisie(n: number, decimales?: number): string {
  const texte = decimales === undefined ? String(n) : n.toFixed(decimales)
  return texte.replace('.', ',')
}

/** Le clavier du téléphone pour un champ : décimal pour un positif à décimales, numérique pour un entier positif ; un champ
 *  signé garde le clavier entier, le seul qui porte le « − » sur un iPhone (`components/ChampNombre.tsx`). */
export function modeDeSaisie(regles: ReglesDeSaisie): 'decimal' | 'numeric' | undefined {
  if (regles.negatif) return undefined
  return regles.decimales === 0 ? 'numeric' : 'decimal'
}
