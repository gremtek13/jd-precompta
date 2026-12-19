// LE MORCEAU PÉRIMÉ (05/12/2026). Les écrans se chargent à leur première visite (App.tsx, `lazy`), chacun dans un fichier au nom
// haché. Le site se republie à chaque fusion : un onglet resté ouvert sur l'ancienne version demande un fichier qui n'existe plus, et
// l'import dynamique lève. Seule CETTE erreur se reconnaît ici ; toute autre se relance telle quelle (components/LimiteDuChargement.tsx).
//
// Les trois moteurs ne disent pas la même chose : Chromium « Failed to fetch dynamically imported module », Firefox « error loading
// dynamically imported module », WebKit « Importing a module script failed » ; Vite, une feuille de style du morceau introuvable,
// « Unable to preload CSS ». L'erreur se lit par sa forme (un objet qui porte un message), jamais par `instanceof Error`
// (erreursSupabase.test.ts).
//
// SAFARI ET UN MORCEAU SERVI EN HTML (relecture iPhone du 19/12/2026). GitHub Pages rend un 404 pour un fichier disparu, que WebKit
// dit « Importing a module script failed » ; mais un hébergeur ou un relais qui répond au nom disparu par une page HTML en 200 (une
// page de repli, un portail captif d'un Wi-Fi public) fait dire à WebKit « 'text/html' is not a valid JavaScript MIME type » — la
// même panne pour qui la voit, reconnue de même (https://vite.dev/guide/troubleshooting.html, « Failed to fetch dynamically
// imported module » : un morceau périmé après un déploiement, ou une réponse qui n'est pas du JavaScript).
//
// Le moteur ne dit pas si la page a été mise à jour ou si la connexion a manqué (un iPhone dans un tunnel) : la phrase dit les deux.
// React garde le refus d'un `lazy` pour toujours, et le navigateur celui d'un module (la même page de Vite : un import dynamique
// raté ne se réessaie pas) : seul le rechargement remet l'écran, une fois la connexion revenue.
const MOTIFS = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /unable to preload css/i,
  /is not a valid javascript mime type/i,
]

export function estUnMorceauPerime(erreur: unknown): boolean {
  if (typeof erreur !== 'object' || erreur === null || !('message' in erreur)) return false
  const message = (erreur as { message: unknown }).message
  return typeof message === 'string' && MOTIFS.some((m) => m.test(message))
}

// Une phrase neutre, valable pour les deux espaces (ni « tu » ni « vous ») ; le rechargement attend le clic : une saisie en cours
// serait perdue sans le dire.
export const PHRASE_DU_MORCEAU_PERIME =
  'Cet écran n’a pas pu être chargé : l’application a été mise à jour, ou la connexion est coupée. Recharger la page pour continuer, une fois la connexion revenue.'
