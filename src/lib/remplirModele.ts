// LA MISE EN FORME D'UN REFUS DE LA BASE, COMME RAISE L'ÉCRIT : une feuille sans import, que lib/encaissementsFactures.ts
// réexporte sous le même nom. Le tableau de bord du cabinet la lit par l'adresse de réception (lib/adressesReception.ts), sans
// tirer les encaissements, la validation ni le rapprochement (tableauDeBordSansModuleLourd.test.ts).

// La mise en forme de RAISE en PL/pgSQL : chaque « % » reçoit la valeur suivante, « %% » s'écrit « % ». Un compte de
// valeurs qui ne tombe pas juste est une faute de ce module, que la base aurait refusée à la création de la fonction.
export function remplirModele(modele: string, valeurs: readonly string[]): string {
  let i = 0
  const texte = modele.replace(/%%|%/g, (m) => (m === '%%' ? '%' : valeurs[i++] ?? ''))
  if (i !== valeurs.length) throw new Error(`${valeurs.length} valeur(s) pour ${i} « % » : ${modele}`)
  return texte
}
