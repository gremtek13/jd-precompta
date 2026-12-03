// L'ORDRE D'ORIGINE DE LA LISTE DES FACTURES (banc de la démonstration, 03/12/2026) : deux factures de même date
// s'affichaient dans l'ordre de leur clé primaire, un identifiant tiré au hasard — M2026-0040 avant M2026-0039, et l'inverse
// dans un autre dossier. La lecture (lib/ventesLecture.ts) garde son tri total en base, date puis clé primaire, que
// `lireTout` exige ; le tri par numéro se fait ici, à l'affichage, parce qu'un numéro est un TEXTE : en base, « M2026-10000 »
// passerait avant « M2026-9999 », et la série de l'ancien logiciel (A9) a la forme qu'elle avait.
//
// Un ordre TOTAL : la date d'émission décroissante ; à la même date, la facture sans numéro (un brouillon) en tête, puis le
// numéro décroissant, les nombres dans l'ordre des nombres ; enfin la clé primaire. C'est l'ordre d'origine que reçoit le
// tri par un clic sur l'en-tête (`useTriDuTableau`) : il ne touche ni une sélection, ni un total, ni un export.

type FactureOrdonnable = { id: string; numero: string | null; date_emission: string }

export function ordreDOrigineDesFactures<T extends FactureOrdonnable>(factures: readonly T[]): T[] {
  // Le collateur se crée à chaque appel, jamais au chargement du module ; « numeric » : 0039 avant 0040, 9999 avant 10000.
  const collateur = new Intl.Collator('fr', { sensitivity: 'base', numeric: true })
  return [...factures].sort((a, b) => {
    if (a.date_emission !== b.date_emission) return a.date_emission < b.date_emission ? 1 : -1
    if (a.numero === null || b.numero === null) {
      if (a.numero !== b.numero) return a.numero === null ? -1 : 1
    } else {
      const parNumero = collateur.compare(b.numero, a.numero)
      if (parNumero !== 0) return parNumero
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}
