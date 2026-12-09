import { montantsDuDocument, type LigneCii } from './factureCii'
import { centimesDeLaLigneRemisee, lignePorteUneRemise } from './remiseParLigne'

// LES MONTANTS D'UN DOCUMENT, NETS DES REMISES DE SES LIGNES (RL5, 09/12/2026 ; docs/conceptions/68-remise-par-ligne.md, § 6).
// La base compte chaque ligne nette de sa remise (`montants_par_taux_facture` par `centimes_ligne_remisee`, préparée n° 42) : les
// plafonds d'encaissement, les écritures d'une vente facturée, la CA3 et l'e-reporting en dépendent. Les lectures TypeScript qui
// refont ce calcul — les ventes facturées, les encaissements, l'e-reporting — passent par ici.
//
// Un document dont AUCUNE ligne ne porte de remise rend la réponse de `montantsDuDocument` elle-même (le calcul d'hier, à
// l'identique ; drapeau baissé, aucune lecture ne nomme la colonne, et c'est toujours ce chemin). Un document remisé se compte
// ligne à ligne par `centimesDeLaLigneRemisee`, la jumelle du calcul de la base, et se regroupe par taux comme la facture
// électronique le fait (du plus fort au plus faible). Quand la facture électronique saura les remises (RL4), ce module la suivra
// sans rien changer à ce qu'il rend : montantsNetsDuDocument.test.ts confronte les deux chemins sur des lignes sans remise.

/** Une ligne telle que le calcul la lit : celle de la facture électronique, et sa remise quand la lecture l'a rendue. */
export type LigneNette = Pick<LigneCii, 'ordre' | 'designation' | 'quantite' | 'prix_unitaire_ht' | 'taux_tva'> & {
  remise_centimes?: number | null
}

/** Les montants d'un taux, dans le sens du document (un avoir en positif), en centimes. */
export interface GroupeNet {
  taux: number
  baseCentimes: number
  tvaCentimes: number
}

export interface MontantsNets {
  groupes: GroupeNet[]
  htCentimes: number
  tvaCentimes: number
  ttcCentimes: number
}

/** Les montants d'un document dans le sens du document, nets des remises de ses lignes, par taux du plus fort au plus faible. */
export function montantsNetsDuDocument(facture: { type: 'facture' | 'avoir' }, lignes: readonly LigneNette[]): MontantsNets {
  if (!lignes.some(lignePorteUneRemise)) {
    const m = montantsDuDocument(facture, [...lignes], null)
    return {
      groupes: m.groupes.map((g) => ({ taux: g.taux, baseCentimes: g.baseCentimes, tvaCentimes: g.tvaCentimes })),
      htCentimes: m.htCentimes,
      tvaCentimes: m.tvaCentimes,
      ttcCentimes: m.ttcCentimes,
    }
  }
  return montantsLigneALigne(facture, lignes)
}

/** Le chemin des documents remisés, exporté pour que le test le confronte à `montantsDuDocument` sur des lignes sans remise. */
export function montantsLigneALigne(facture: { type: 'facture' | 'avoir' }, lignes: readonly LigneNette[]): MontantsNets {
  const avoir = facture.type === 'avoir'
  const groupes: GroupeNet[] = []
  let ht = 0
  let tva = 0
  for (const l of [...lignes].sort((a, b) => a.ordre - b.ordre)) {
    const c = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, avoir, l.remise_centimes ?? null)
    // La catégorie de la facture électronique tient au taux (S au-dessus de zéro, E à zéro) : le taux suffit à regrouper.
    let g = groupes.find((x) => x.taux === l.taux_tva)
    if (!g) {
      g = { taux: l.taux_tva, baseCentimes: 0, tvaCentimes: 0 }
      groupes.push(g)
    }
    g.baseCentimes += c.ht
    g.tvaCentimes += c.tva
    ht += c.ht
    tva += c.tva
  }
  groupes.sort((a, b) => b.taux - a.taux)
  return { groupes, htCentimes: ht, tvaCentimes: tva, ttcCentimes: ht + tva }
}
