// LA RÉDUCTION DE PRIX NOMMÉE COMME TELLE, AU TAUX DE L'OPÉRATION QU'ELLE DIMINUE (FAC-037 et FAC-060 du référentiel,
// comparaison n° 2, rang 11 de « À produire d'abord », 05/12/2026).
//
// Sources, relues le 05/12/2026 :
// - CGI, ann. II, art. 242 nonies A, I-9° : la facture mentionne les rabais, remises, ristournes ou escomptes acquis et
//   chiffrables lors de l'opération et directement liés à elle. Le BOFiP qui le commente (BOI-TVA-DECLA-30-20-20-10, version en
//   vigueur depuis le 18/10/2013) : ils « doivent figurer sur chaque ligne de facture », sauf lorsqu'ils ne peuvent être connus
//   qu'en fin de facture — une remise liée au montant global, un escompte pour paiement anticipé (§ 240) ; ils doivent « être
//   directement liées à l'opération à laquelle elles se rapportent » (§ 250).
// - C. com., art. L441-9, tel que le référentiel le lit (FAC-060) : la facture mentionne toute réduction de prix acquise à la
//   date de la vente ou de la prestation et directement liée à elle, à l'exclusion des escomptes non prévus sur la facture.
// - CGI, art. 267, II-1°, tel que le BOFiP le cite (BOI-TVA-BASE-10-10-30) : les escomptes, remises, rabais et ristournes
//   consentis au client sont des réductions du prix de la vente elle-même, qui se déduisent de la base imposable de
//   l'opération à laquelle ils se rapportent — donc à son taux.
//
// L'application saisit une réduction comme une ligne à prix unitaire négatif (lib/factureCii.ts la transmet en quantité
// négative, au même montant). Hier, rien ne disait qu'une telle ligne doit se NOMMER comme une réduction, ni qu'elle se
// rattache à une opération de la facture. Ce module DIT, il ne retient rien : sur les lignes TELLES QU'ELLES PARTENT d'une
// facture (jamais un avoir, dont les lignes sont ce qu'il crédite ; jamais la reprise d'un acompte, posée par la base), une
// ligne de montant négatif
// - dont la désignation ne dit ni remise, ni rabais, ni ristourne, ni escompte, ni réduction : « non nommée » ;
// - dont le taux n'est celui d'aucune ligne positive de la facture : elle ne diminue aucune opération qu'elle porte.
// Une réduction nommée, au taux d'une ligne de la facture, ne dit rien : qu'elle soit connue dès l'opération (sur sa ligne) ou
// seulement en fin de facture (en pied) reste au jugement de qui facture — l'avis le rappelle quand il parle. Rien n'est lu ni
// écrit ; une facture validée garde ce qu'elle imprime, et le CII d'hier ne change pas. La phrase ne tutoie ni ne vouvoie : le
// formulaire sert les deux espaces.

export interface LigneDeLaFacture {
  designation: string
  quantite: number
  prix_unitaire_ht: number
  taux_tva: number
  // La reprise d'un acompte (P5b5b), posée par la base : jamais jugée.
  reprise_facture_id?: string | null
}

export interface FactureAJugerPourSesRemises {
  type: 'facture' | 'avoir'
  lignes: readonly LigneDeLaFacture[]
}

const SOURCE = '(CGI, ann. II, art. 242 nonies A, I-9° ; BOI-TVA-DECLA-30-20-20-10, § 240 et § 250 ; C. com., art. L441-9 ; '
  + 'CGI, art. 267, II-1°)'

// Les mots qui nomment une réduction de prix, sans accents ni capitales, au début d'un mot (« Remise 10 % », « rabais »,
// « Ristourne annuelle », « Escompte », « Réduction fidélité ») ; et, relecture du 05/12/2026, l'abrégé « Réduc. » — jamais
// « réducteur ». « Geste commercial » aussi : en usage, c'est un rabais (RELU55-Q1 (A), réponse du cabinet du 07/12/2026).
const NOMS_DE_REDUCTION = /(^|[^a-z])(remises?|rabais|ristournes?|escomptes?|reductions?|reduc|gestes? commercia(l|ux))([^a-z]|$)/

// Une reprise d'acompte saisie à la main (« Acompte versé », « Déduction acompte ») n'est pas une réduction de prix : elle
// diminue ce qui reste dû, non le prix de l'opération ; l'avis, qui ne parle que de réductions, s'en tait (relecture du
// 05/12/2026). La reprise posée par la base (reprise_facture_id) l'était déjà.
const NOM_D_ACOMPTE = /(^|[^a-z])acomptes?([^a-z]|$)/

function sansAccents(texte: string): string {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** La désignation nomme-t-elle une réduction de prix ? */
export function nommeUneReduction(designation: string): boolean {
  return NOMS_DE_REDUCTION.test(sansAccents(designation))
}

function montantEnCentimes(l: LigneDeLaFacture): number {
  return Math.round(l.quantite * l.prix_unitaire_ht * 100)
}

function taux(t: number): string {
  return `${String(t).replace('.', ',')} %`
}

/**
 * Ce que chaque ligne de réduction mal posée dit, dans l'ordre des lignes, ou une liste vide. Une ligne se désigne par sa
 * désignation, jamais par un numéro : les lignes écartées et les reprises décaleraient le compte de ce que l'écran montre.
 */
export function remisesMalPosees(f: FactureAJugerPourSesRemises): string[] {
  if (f.type !== 'facture') return []
  const jugees = f.lignes.filter((l) => l.reprise_facture_id == null)
  const tauxDesOperations = new Set(jugees.filter((l) => montantEnCentimes(l) > 0).map((l) => l.taux_tva))
  const dits: string[] = []
  jugees.forEach((l) => {
    if (!(montantEnCentimes(l) < 0) || NOM_D_ACOMPTE.test(sansAccents(l.designation))) return
    const nom = `La ligne « ${l.designation.trim()} »`
    if (!nommeUneReduction(l.designation)) {
      dits.push(`${nom} : un montant négatif qui n’est pas nommé comme une réduction de prix (remise, rabais, ristourne, `
        + 'escompte).')
    }
    if (Number.isFinite(l.taux_tva) && !tauxDesOperations.has(l.taux_tva)) {
      dits.push(`${nom} : une réduction au taux de ${taux(l.taux_tva)}, qu’aucune ligne de la facture ne porte — elle se `
        + 'déduit de la base de l’opération qu’elle diminue, à son taux.')
    }
  })
  return dits
}

/** L'avis du formulaire, ou null. */
export function avisDesRemises(f: FactureAJugerPourSesRemises): string | null {
  const dits = remisesMalPosees(f)
  if (dits.length === 0) return null
  return `${dits.join(' ')} Une réduction acquise et chiffrable lors de l’opération se nomme comme telle et se porte sur la `
    + 'ligne qu’elle diminue ; en pied de facture, seulement celle qui ne se connaît qu’en fin de facture (une remise sur le '
    + `montant global, un escompte pour paiement anticipé), chaque catégorie à part ${SOURCE}.`
}
