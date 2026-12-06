// LE MORCEAU PÉRIMÉ (05/12/2026). Les écrans se chargent à leur première visite (App.tsx, `lazy`), chacun dans un fichier au nom
// haché. Le site se republie à chaque fusion : un onglet resté ouvert sur l'ancienne version demande un fichier qui n'existe plus, et
// l'import dynamique lève. Seule CETTE erreur se reconnaît ici ; toute autre se relance telle quelle (components/LimiteDuChargement.tsx).
//
// Les trois moteurs ne disent pas la même chose : Chromium « Failed to fetch dynamically imported module », Firefox « error loading
// dynamically imported module », WebKit « Importing a module script failed » ; Vite, une feuille de style du morceau introuvable,
// « Unable to preload CSS ». L'erreur se lit par sa forme (un objet qui porte un message), jamais par `instanceof Error`
// (erreursSupabase.test.ts).
const MOTIFS = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /unable to preload css/i,
]

export function estUnMorceauPerime(erreur: unknown): boolean {
  if (typeof erreur !== 'object' || erreur === null || !('message' in erreur)) return false
  const message = (erreur as { message: unknown }).message
  return typeof message === 'string' && MOTIFS.some((m) => m.test(message))
}

// Une phrase neutre, valable pour les deux espaces (ni « tu » ni « vous ») ; le rechargement attend le clic : une saisie en cours
// serait perdue sans le dire.
export const PHRASE_DU_MORCEAU_PERIME = 'L’application a été mise à jour. Recharger la page pour continuer.'
