import type { ControleVoisin, OfxAControler, OuvertureDeLOfx } from './controleDeLOfxParLEnchainement'
import { ajouterJours, formatDate } from './format'
import { libelleDuMois, moisDeLaPeriode } from './hausseDuChiffreDAffaires'
import { enumererAuPlus, formeDuGroupe } from './pluriel'
import type { ControleSolde } from './soldeReleve'

// LE JOUR QU'UN OFX LAISSE OUVERT, DIT AVANT LE CLIC (OFXJOUR-Q1 (B), préparée le 24/12/2026 derrière `JOUR_LAISSE_OUVERT_DIT_PREVU`,
// levé le 25/12/2026, lib/jourLaisseOuvertDrapeau.ts).
//
// LE CONSTAT (la répétition de l'année sous l'horloge de 2027, HISTORIQUE.md, 24/12/2026). Un OFX téléchargé le dernier jour d'un
// mois, au solde comptable de ce jour, se contrôle jusqu'à la VEILLE (lib/controleDeLOfxParLEnchainement.ts, `clotureDuControle` :
// rien ne dit que la banque avait clos ce jour). Si le fichier suivant commence le 1er, le dernier jour du mois n'est dans aucun
// contrôle : le mois n'est jamais « couvert » — ni pour « Mon année », ni pour l'alerte du chiffre d'affaires, ni pour la
// projection —, sans que rien ne l'ait dit.
//
// LA RÉPONSE (B), TRANCHÉE LE 25/12/2026 : la règle d'import ne change pas ; l'aperçu le DIT. Au premier fichier, le jour laissé ouvert et ce
// que le fichier suivant doit faire (`phraseDuJourLaisseOuvert`) ; au fichier suivant, quand il commence APRÈS le dernier jour
// que couvre un relevé contrôlé du compte, les jours que rien ne couvre (`joursSansReleve`, `phraseDesJoursSansReleve`). Deux
// attentions : l'import reste offert. Un module PUR, aux mots du cabinet (vouvoyé).

/**
 * Le jour que le contrôle d'un OFX laisse ouvert et dit, ou nul : son solde comptable daté du dernier jour de la liste sans que
 * la banque ait répondu après (`jourNonClos`), et un contrôle gardé qui boucle (`controle`, celui que l'import garde : un relevé
 * qui ne boucle pas ne couvre aucun jour, et sans contrôle, aucun ne l'est non plus).
 */
export function phraseDuJourLaisseOuvert(ouverture: OuvertureDeLOfx | null, controle: ControleSolde | null): string | null {
  if (ouverture === null || ouverture.etat === 'sans_objet' || ouverture.jourNonClos === null) return null
  if (controle === null || !controle.coherent) return null
  const jour = ouverture.jourNonClos
  // L'aperçu vient de dire pourquoi le contrôle s'arrête à la veille (`phraseDuJourNonClos`) : l'attention ne le redit pas, elle dit
  // ce que le prochain fichier doit faire, et ce qu'il en coûte sinon (relecture au banc du 24/12/2026, à 390 px).
  return `Le prochain fichier de ce compte doit commencer le ${formatDate(jour)} : s’il commence plus tard, ce jour ne sera couvert `
    + `par aucun relevé, et ${libelleDuMois(jour.slice(0, 7))} ne comptera jamais comme couvert.`
}

/** Les jours, du premier au dernier, qu'aucun relevé contrôlé du compte ne couvre avant le fichier ; nul s'il n'y en a pas. */
export interface JoursSansReleve { debut: string; fin: string }

/**
 * Les jours qu'aucun relevé contrôlé cohérent du compte ne couvre entre le dernier qui finit avant le fichier et le premier jour
 * de sa liste : nuls si l'ouverture ne se demande pas (un fichier enchaîné, ou rien à contrôler), si les relevés du compte ne
 * sont pas lus (`controles` nul), s'il n'y a aucun relevé avant, ou si un relevé contrôlé couvre déjà ces jours. `fichier` : le
 * nom du fichier, dont un contrôle déjà en base ne compte pas (le même relevé importé de nouveau le remplace).
 */
export function joursSansReleve(
  ofx: OfxAControler, ouverture: OuvertureDeLOfx | null, controles: readonly ControleVoisin[] | null, fichier: string | null,
): JoursSansReleve | null {
  if (ouverture?.etat !== 'a_demander') return null
  return joursSansReleveAvant(ofx.debut, controles, fichier)
}

/**
 * Le cœur de `joursSansReleve`, pour un fichier de tout format (vague du 26/12/2026 : l'attention ne valait que pour un OFX, et un
 * CSV ou un PDF qui suit un OFX arrêté à la veille taisait le jour laissé ouvert) : `debutDuFichier`, le premier jour que le fichier
 * couvre, ou nul s'il n'est pas connu (rien ne se dit alors).
 */
export function joursSansReleveAvant(
  debutDuFichier: string | null, controles: readonly ControleVoisin[] | null, fichier: string | null,
): JoursSansReleve | null {
  if (controles === null || debutDuFichier === null) return null
  const voisins = controles.filter((c): c is ControleVoisin & { periode_debut: string; periode_fin: string } => c.coherent
    && c.periode_debut !== null && c.periode_fin !== null && !(fichier !== null && c.source_fichier === fichier))
  const avant = voisins.filter((c) => c.periode_fin < debutDuFichier).map((c) => c.periode_fin).sort()
  if (avant.length === 0) return null
  const debut = ajouterJours(avant[avant.length - 1], 1)
  const fin = ajouterJours(debutDuFichier, -1)
  if (debut > fin) return null
  if (voisins.some((c) => c.periode_debut <= fin && c.periode_fin >= debut)) return null
  return { debut, fin }
}

/** Ce que l'aperçu dit des jours qu'aucun relevé contrôlé ne couvre, avant le clic : une attention, l'import reste offert. */
export function phraseDesJoursSansReleve(jours: JoursSansReleve): string {
  if (jours.debut === jours.fin) {
    return `Le ${formatDate(jours.debut)} n’est couvert par aucun relevé contrôlé de ce compte : le relevé précédent s’arrête la `
      + `veille, et ce fichier commence le lendemain. Retéléchargez le relevé à partir de ce jour (le ${formatDate(jours.debut)}) : `
      + `sinon, ${libelleDuMois(jours.debut.slice(0, 7))} ne comptera jamais comme couvert. L’import de ce fichier reste possible.`
  }
  // Les mois nommés, jamais « les mois de ces jours » (relecture au banc du 24/12/2026) ; quatre au plus, puis « et N autres ».
  const mois = moisDeLaPeriode(jours.debut, jours.fin)
  return `Du ${formatDate(jours.debut)} au ${formatDate(jours.fin)}, aucun jour n’est couvert par un relevé contrôlé de ce compte. `
    + `Retéléchargez le relevé à partir du ${formatDate(jours.debut)} : sinon, ${enumererAuPlus(mois.map(libelleDuMois), 4)} `
    + `${formeDuGroupe(mois.length, 'ne compter[a|ont] jamais comme couvert[s]')}. L’import de ce fichier reste possible.`
}
