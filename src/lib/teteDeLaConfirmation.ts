// LA TÊTE DE LA CONFIRMATION D'UNE VALIDATION (FACT-CONFIRM-Q1 (A), réponse du cabinet du 14/12/2026).
//
// La confirmation d'une facture ou d'un avoir nommait ce qui se fige (l'émetteur, les mentions, le RIB), jamais la pièce
// elle-même : on pouvait figer une facture sans relire, dans la fenêtre, à qui et pour combien. Sa première ligne dit désormais
// le client, le total TTC et la date d'émission, TELS QU'ILS PARTENT : l'en-tête que l'écran envoie à la base.
//
// Un avoir se dit en valeur absolue : la base le stocke négatif (lib/factures.ts, `avoirQuiPart`), le document imprime un
// crédit. La phrase ne tutoie ni ne vouvoie : le formulaire des factures sert les deux espaces.
import { formatDate, formatMoney } from './format'

export interface TeteDeLaConfirmation {
  type: 'facture' | 'avoir'
  client: string | null
  montantTtc: number
  // « AAAA-MM-JJ », ou vide.
  dateEmission: string
}

const DATE_CIVILE = /^\d{4}-\d{2}-\d{2}$/

export function teteDeLaConfirmation(t: TeteDeLaConfirmation): string {
  const nom = t.client?.trim() ?? ''
  const piece = t.type === 'avoir' ? 'Avoir' : 'Facture'
  const aQui = nom === '' ? `${piece} sans client nommé` : `${piece} à ${nom}`
  const date = t.dateEmission.trim()
  const quand = DATE_CIVILE.test(date) ? `${t.type === 'avoir' ? 'daté' : 'datée'} du ${formatDate(date)}` : 'sans date d’émission'
  return `${aQui}, ${formatMoney(Math.abs(t.montantTtc))} TTC, ${quand}.`
}
