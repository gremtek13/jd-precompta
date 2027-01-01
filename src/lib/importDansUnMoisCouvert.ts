import { relireLesControles, type ControleARelire, type MouvementARelire } from './couvertureRelue'
import { formatDate } from './format'
import { accorderLeGroupe, forme, formeDuGroupe } from './pluriel'
import { duMois } from './projectionAttendLeReleve'

// UNE OPÉRATION IMPORTÉE DANS UN MOIS QU'UN RELEVÉ CONTRÔLÉ COUVRE DÉJÀ (IMPORT-TARDIF-Q1 (A), réponse du cabinet du 25/12/2026 :
// « Prévenir avant le clic, importer si le cabinet confirme »).
//
// LE DÉFAUT. Un relevé de février qui porte une opération datée de décembre s'importait sans un mot ; le relevé de décembre,
// contrôlé et cohérent, cessait de tenir (sa somme relue n'est plus celle de l'import, lib/couvertureRelue.ts), et seule la carte
// « Un relevé ne tient plus depuis son import » le disait — après coup, une fois l'opération en base.
//
// LA RÈGLE. Les opérations qui PARTIRAIENT — après le dédoublonnage et les jumeaux écartés (`partageDuFichier`, dont l'appelant
// passe les nouvelles), hors des jours figés — dont la date tombe dans les jours qu'un relevé contrôlé du compte couvre ENCORE
// (`relireLesControles` : cohérent, daté, sa somme relue juste, sous sa convention), relevé par relevé et mois par mois. Le relevé
// du fichier lui-même ne compte pas : réimporté sous le même nom, son contrôle refait remplace l'ancien (`enregistrerControleReleve`,
// un upsert sur le nom du fichier) — c'est le remède d'un mouvement qui manque. Un relevé qui ne tient déjà plus ne se dit pas
// ici : la carte le montre. Un fichier qui n'écrit aucun contrôle ne remplace rien : le relevé du même nom se juge comme les
// autres. Un module PUR, aux mots du cabinet (vouvoyé) ; l'écran confirme avant d'écrire, rien ne part sans le oui.

/** Un relevé contrôlé que l'import ferait cesser de tenir : son fichier, les jours qu'il couvre, et les opérations par mois. */
export interface ReleveControleAtteint {
  /** Nul : un contrôle sans nom de fichier. */
  source: string | null
  du: string
  au: string
  mois: { mois: string; operations: number }[]
}

/**
 * Les relevés contrôlés du compte dont un jour couvert recevrait une opération de `dates` (celles qui partiraient), triés par
 * premier jour couvert. `controles` et `mouvements` : ceux du COMPTE, lus en entier ; `fichier` : le nom sous lequel le fichier
 * s'importe, dont le contrôle se remplace — nul quand l'import n'écrit aucun contrôle (un fichier sans ses soldes) : l'ancien
 * contrôle du même nom reste alors, et se juge comme les autres (import-par-compte#1).
 */
export function relevesControlesAtteints<C extends ControleARelire & { source_fichier: string | null }>(
  dates: readonly string[], controles: readonly C[], mouvements: readonly MouvementARelire[], fichier: string | null,
): ReleveControleAtteint[] {
  if (dates.length === 0 || controles.length === 0) return []
  const atteints: ReleveControleAtteint[] = []
  for (const relu of relireLesControles(controles, mouvements)) {
    if (!relu.tient || relu.couvre === null || (fichier !== null && relu.controle.source_fichier === fichier)) continue
    const { debut, fin } = relu.couvre
    const parMois = new Map<string, number>()
    for (const date of dates) {
      if (date < debut || date > fin) continue
      const mois = date.slice(0, 7)
      parMois.set(mois, (parMois.get(mois) ?? 0) + 1)
    }
    if (parMois.size === 0) continue
    atteints.push({
      source: relu.controle.source_fichier, du: debut, au: fin,
      mois: [...parMois].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([mois, operations]) => ({ mois, operations })),
    })
  }
  return atteints.sort((a, b) => {
    const [x, y] = [a.source ?? '', b.source ?? '']
    return a.du < b.du ? -1 : a.du > b.du ? 1 : x < y ? -1 : x > y ? 1 : 0
  })
}

/** L'avis quand les contrôles des relevés du dossier n'ont pas pu être lus (relecture adverse du 25/12/2026, avant fusion) : l'écran ne
 *  sait pas si une opération du fichier tombe dans les jours d'un relevé contrôlé ; il le dit et l'import se confirme, du côté fermé
 *  de la règle (A) — jamais le silence d'un « rien à dire ». Un fichier qui écrit un contrôle est déjà refusé par son nom
 *  (`refusDuNomDUnAutreReleve`) ; ceci couvre le fichier sans solde. */
export const PHRASE_DES_CONTROLES_NON_LUS = 'Les relevés contrôlés du dossier n’ont pas pu être lus en entier : l’import ne sait pas si une '
  + 'opération de ce fichier tombe dans des jours qu’un relevé contrôlé couvre déjà, qu’elle ferait cesser de tenir. Rechargez la page, '
  + 'ou vérifiez avant d’importer.'

// La même phrase pour l'import par la connexion bancaire (relecture adverse du 01/01/2027, banque-connexion#1) : il n'a pas de fichier.
export const PHRASE_DES_CONTROLES_NON_LUS_A_LA_CONNEXION = 'Les relevés contrôlés du dossier n’ont pas pu être lus en entier : l’import ne '
  + 'sait pas si une opération récupérée de la banque tombe dans des jours qu’un relevé contrôlé couvre déjà, qu’elle ferait cesser de '
  + 'tenir. Rechargez la page, ou vérifiez avant d’importer.'

/** L'avis de l'aperçu et de la confirmation, ou nul : combien d'opérations, de quels mois, dans quel relevé, et ce qu'il en coûte.
 *  `origine` : un fichier choisi, ou la connexion bancaire, qui n'en a pas. */
export function phraseDesRelevesControlesAtteints(atteints: readonly ReleveControleAtteint[], origine: 'fichier' | 'connexion'): string | null {
  if (atteints.length === 0) return null
  const total = atteints.reduce((s, r) => s + r.mois.reduce((t, m) => t + m.operations, 0), 0)
  const releves = atteints.map((r) => `${r.source === null ? 'un relevé sans nom de fichier' : `« ${r.source} »`} (du ${formatDate(r.du)} au ${formatDate(r.au)}) : `
    + r.mois.map((m) => `${accorderLeGroupe(m.operations, 'opération[s]')} ${duMois(m.mois, true)}`).join(', '))
  return `${accorderLeGroupe(total, origine === 'fichier' ? 'opération[s] de ce fichier [tombe|tombent]' : 'opération[s] récupérée[s] de la banque [tombe|tombent]')} dans des jours qu’un relevé contrôlé couvre déjà — `
    + `${releves.join(' ; ')}. ${forme(total, 'Importée', 'Importées')}, `
    + `${formeDuGroupe(atteints.length, '[ce relevé ne tiendra|ces relevés ne tiendront]')} plus : la carte « Un relevé ne tient plus `
    + `depuis son import » le dira, et ${formeDuGroupe(atteints.length, '[ses|leurs]')} jours ne compteront plus comme couverts. `
    + `${formeDuGroupe(total, '[Une telle opération est|De telles opérations sont]')} le plus souvent déjà au relevé sous une autre `
    + 'date ou un autre libellé : vérifiez avant d’importer.'
}
