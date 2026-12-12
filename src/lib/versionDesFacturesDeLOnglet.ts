import { useState } from 'react'

// LES FACTURES DE L'ONGLET, RELUES (relecture adverse du 12/12/2026, ligne 47). « À facturer » (LM7) et « Honoraires déposés chez
// les clients » (LM8) reçoivent les factures que l'onglet a lues, mais lisent eux-mêmes les liens d'honoraires
// (`honoraires_factures`) — une seule fois, puis après leur propre geste. Un brouillon d'honoraires supprimé dans la liste emporte
// ses liens (`on delete cascade`) : « À facturer » le disait encore « facturé par une facture qui n'est pas dans la liste lue » et
// ne reproposait pas ses jours ; un brouillon tiré par « Facturer » puis validé n'entrait pas dans la carte du dépôt, dont les liens
// lus d'avant ne le rattachaient à aucun client. La version rendue ici — les identifiants des factures lues, triés — change quand
// une facture entre ou sort de la liste (une création, une suppression, un avoir), jamais à une simple relecture ni à une
// validation ; les cartes la mettent dans la clé de leur lecture, qui se refait alors. `null` tant que la liste n'a jamais été
// lue : la carte ne lit rien avant elle. Pendant une relecture de l'onglet (`lues` nul), la dernière version reste.

/** Les factures de l'onglet telles qu'une carte les reçoit : `null` tant qu'elles se lisent. */
type Lues = { factures: readonly { id: string }[] } | null

/** La version des factures de l'onglet : leurs identifiants triés, la dernière fois qu'elles ont été lues ; `null` avant. */
export function useVersionDesFacturesDeLOnglet(lues: Lues): string | null {
  const [derniere, setDerniere] = useState<string | null>(null)
  const actuelle = lues === null ? null : lues.factures.map((f) => f.id).sort().join(',')
  // Un état dérivé des propriétés, posé pendant le rendu (React le rejoue aussitôt) : la version survit à `lues` nul.
  if (actuelle !== null && actuelle !== derniere) setDerniere(actuelle)
  return actuelle ?? derniere
}
