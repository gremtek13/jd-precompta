import { gesteDuCabinetCoupe, estUneCoupureDuReseau } from './coupureDuReseau'
import { gesteDuClientCoupe } from './gesteDuClientCoupe'
import type { EspaceVentes } from './espaceVentes'

// UNE FACTURE OU UN AVOIR PARTI SANS RÉPONSE (relecture adverse de la fenêtre d'une facture et d'un avoir, 12/12/2026). La
// fenêtre recopiait la phrase commune d'une coupure et restait ouverte, son bouton offert : la base a pu enregistrer la facture,
// la valider sous un numéro ou créer l'avoir sans que la réponse revienne, et un second clic sur une facture NEUVE ou sur un
// avoir en créait un second — un autre numéro de la suite annuelle, une facture validée qui ne se retire plus, un second avoir
// que la base n'accepte que s'il dépasse ce qui reste à créditer. La phrase dit ce qui est peut-être fait, aux mots de l'espace
// (le cabinet vouvoyé, le client tutoyé) ; nulle pour toute autre erreur, que l'appelant dit comme avant.
export type GesteDeVente = 'brouillon' | 'validation' | 'avoir'

const PEUT_ETRE_AU_CABINET: Record<GesteDeVente, string> = {
  brouillon: 'le brouillon est peut-être enregistré',
  validation: 'la facture est peut-être validée, sous son numéro',
  avoir: 'l’avoir est peut-être créé, sous son numéro',
}

/** La phrase d'une facture ou d'un avoir dont la réponse n'est pas revenue (connexion coupée), aux mots de l'espace ; sinon nul. */
export function venteCoupee(espace: EspaceVentes, erreur: unknown, geste: GesteDeVente): string | null {
  if (espace === 'cabinet') return gesteDuCabinetCoupe(erreur, PEUT_ETRE_AU_CABINET[geste])
  return estUneCoupureDuReseau(erreur) ? gesteDuClientCoupe(geste) : null
}
