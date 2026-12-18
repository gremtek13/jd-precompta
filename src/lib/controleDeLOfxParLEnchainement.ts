import type { ConventionDuSolde } from './couvertureRelue'
import { formatDate, formatMoney } from './format'
import { MONTANT_SIGNE, lireLaSaisie } from './saisieDecimale'
import { controlerSolde, type ControleSolde } from './soldeReleve'

// LE CONTRÔLE D'UN RELEVÉ OFX PAR L'ENCHAÎNEMENT (OFX-COUV-Q1, recommandation (A), posée au cabinet le 18/12/2026, PAS ENCORE
// TRANCHÉE ; préparé derrière `CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU`, BAISSÉ — baissé, rien ne se calcule ni ne s'affiche,
// et l'import d'un OFX est celui d'hier, à l'octet).
//
// LE DÉFAUT. Un OFX ne donne qu'UN solde : LEDGERBAL, le solde comptable à sa date (OFX 2.2, § 11.4.2.2 : « <LEDGERBAL> Ledger
// balance aggregate », « <BALAMT> Ledger balance amount », « <DTASOF> Balance date »). Le contrôle d'un relevé en demande deux
// (`controlerSolde` : ouverture + mouvements = clôture) : aucun OFX n'est contrôlé, aucun de ses mois n'est couvert — ni pour
// « Mon année », ni pour l'alerte du chiffre d'affaires, ni pour le cumul (juin 2025 de « Démonstration », relevé le 18/12/2026).
//
// LE REMÈDE RECOMMANDÉ. Le solde d'ouverture se tire du relevé PRÉCÉDENT du même compte, déjà contrôlé, quand il se termine la
// veille du premier jour de la liste des opérations du fichier — son solde de clôture est alors le solde du matin de ce jour
// (« matin ») —, ou le jour même — son solde est celui du soir de ce jour, et les opérations du fichier datées de ce jour-là, que
// ce relevé compte déjà, ne se comptent pas une seconde fois (« veille au soir ») : la règle de `jonction` (lib/couvertureRelue.ts).
// Sinon le solde d'ouverture se DEMANDE au cabinet, avant le clic, lu sur le relevé de la banque — jamais deviné, jamais par
// défaut —, et le cabinet peut répondre qu'il ne l'a pas : le relevé s'importe alors sans contrôle, comme hier.
//
// LA PÉRIODE DE LA LISTE. Le premier jour est DTSTART de BANKTRANLIST : « the date and time where the server began looking for
// information, not necessarily the date of the earliest returned information » (OFX 2.2, § 3.2.7), donc INCLUS, même sans
// opération ce jour-là. DTEND est « the exclusive date and time in history where the server stopped looking » (même §) ; des
// banques l'écrivent inclus (le dernier jour du mois) : il ne sert qu'à juger que le solde comptable ne compte pas d'opérations
// d'après la liste — daté APRÈS DTEND, il en compte que le fichier ne porte pas (un relevé de décembre exporté le 15 janvier, au
// solde du 15 janvier), et rien ne se contrôle. Les opérations du fichier sont postées et comptées dans LEDGERBAL (§ 11.4.4 :
// « <STMTTRN> is used exclusively for posted (settled) transactions which are finalized and reflected in the <LEDGERBAL>
// balance »). Sans DTSTART ou sans DTEND (des logiciels les omettent), rien ne se contrôle : aucune date ne se suppose.
//
// LA BASE. `controles_releves_bancaires` reçoit ce contrôle tel quel — deux soldes, leur somme, l'écart, la période et la
// convention du solde (`convention_du_solde`, la n° 55, en production depuis le 18/12/2026) — : aucune migration (vérifié sur
// une réplique le 18/12/2026 : le chef du cabinet y écrit un contrôle chaîné, cohérent ou non ; rien ne garde la table).
//
// CE QUE LE CABINET TRANCHE ENCORE (OFX-COUV-Q1 et sa suite) : un enchaînement qui ne boucle pas se garde comme tout relevé qui ne
// boucle pas, et retient donc la validation de l'exercice (`releve-incoherent`) — c'est la règle d'un CSV, que ce module suit.

/** OFX-COUV-Q1 (A), pas encore tranchée : baissé, l'import d'un OFX est celui d'hier. */
export const CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU = false

/** Ce que le fichier OFX dit de lui-même (lib/releveOfxQif.ts) et ce que l'import en écrirait. */
export interface OfxAControler {
  /** DTSTART de la liste des opérations, en date civile ; nul s'il manque ou ne se lit pas. */
  debut: string | null
  /** DTEND, de même. */
  fin: string | null
  /** Le solde comptable (LEDGERBAL) : BALAMT au DTASOF ; nul s'il manque ou ne se lit pas. */
  solde: { date: string; montant: number } | null
  /** Les opérations que l'import écrirait (l'interprétation du relevé) : leur date et leur montant. */
  operations: readonly { date: string; montant: number }[]
}

/** Un contrôle d'un relevé déjà importé, du compte du fichier, tel que la base le rend. */
export interface ControleVoisin {
  source_fichier: string | null
  coherent: boolean
  periode_debut: string | null
  periode_fin: string | null
  solde_final: number
}

export type OuvertureDeLOfx =
  // Rien ne se contrôle : le fichier ne le permet pas. Le relevé s'importe sans contrôle, comme hier.
  | { etat: 'sans_objet'; raison: string }
  // Le solde d'ouverture tiré du relevé précédent du compte, et le contrôle qu'il donne, cohérent ou non.
  | {
    etat: 'par_l_enchainement'
    precedent: { fichier: string | null; jour: string; solde: number }
    convention: ConventionDuSolde
    controle: ControleSolde
  }
  // Le solde du matin de `jour` se demande au cabinet ; `raison` dit pourquoi l'enchaînement ne le donne pas.
  | { etat: 'a_demander'; jour: string; raison: string }

/** La réponse du cabinet à la question : le solde saisi (texte tel que tapé), ou « je n'ai pas ce solde ». */
export type ReponseDeLOuverture = { choix: 'saisi'; texte: string } | { choix: 'sans_controle' }

export const REFUS_SANS_OUVERTURE = 'Le solde d’ouverture de ce relevé est demandé ci-dessus : saisissez-le, ou importez le relevé sans '
  + 'contrôle. L’import l’attend.'
export const REFUS_OUVERTURE_ILLISIBLE = 'Le solde d’ouverture saisi ne se lit pas comme un montant (par exemple « 1 234,56 » ou '
  + '« -12,30 ») : l’import l’attend.'

const centimes = (montant: number) => Math.round(montant * 100)

/** La veille d'une date civile, sur le calendrier civil (jamais un fuseau). */
function veilleDe(jour: string): string {
  const [a, m, j] = jour.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1, j - 1))
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

const SANS_CONTROLE = ' Le relevé s’importe sans contrôle de son arithmétique, et aucun de ses jours ne compte comme couvert.'

/**
 * Le solde d'ouverture d'un OFX : tiré du relevé précédent du compte (`controles`, ceux du compte du fichier lus en entier ;
 * `null`, illisibles : rien ne s'enchaîne, la question se pose), sinon à demander, sinon sans objet. `fichier` : le nom du
 * fichier, dont un contrôle déjà en base ne s'enchaîne pas avec lui-même (le même relevé importé de nouveau le remplace).
 */
export function ouvertureDeLOfx(ofx: OfxAControler, controles: readonly ControleVoisin[] | null, fichier: string | null): OuvertureDeLOfx {
  const cloture = ofx.solde
  if (cloture === null) return { etat: 'sans_objet', raison: `Le fichier ne donne pas de solde comptable lisible (LEDGERBAL).${SANS_CONTROLE}` }
  if (ofx.debut === null || ofx.fin === null) {
    return { etat: 'sans_objet', raison: `Le fichier ne dit pas la période de sa liste d’opérations (DTSTART et DTEND).${SANS_CONTROLE}` }
  }
  const debut = ofx.debut
  if (cloture.date < debut) {
    return { etat: 'sans_objet', raison: `Le solde comptable du fichier est daté du ${formatDate(cloture.date)}, avant le début de sa `
      + `liste d’opérations (le ${formatDate(debut)}).${SANS_CONTROLE}` }
  }
  if (cloture.date > ofx.fin) {
    return { etat: 'sans_objet', raison: `Le solde comptable du fichier est daté du ${formatDate(cloture.date)}, après la fin de sa liste `
      + `d’opérations (le ${formatDate(ofx.fin)}) : il compte des opérations que le fichier ne porte pas.${SANS_CONTROLE}` }
  }
  if (ofx.operations.some((o) => o.date < debut)) {
    return { etat: 'sans_objet', raison: `Le fichier porte des opérations datées avant le début qu’il annonce (le ${formatDate(debut)}).${SANS_CONTROLE}` }
  }
  if (ofx.operations.some((o) => o.date > cloture.date)) {
    return { etat: 'sans_objet', raison: `Le fichier porte des opérations datées après son solde comptable (le ${formatDate(cloture.date)}) : `
      + `ce solde ne les compte peut-être pas.${SANS_CONTROLE}` }
  }
  if (controles === null) {
    return { etat: 'a_demander', jour: debut, raison: 'Les relevés déjà importés de ce compte n’ont pas pu être lus en entier : '
      + 'l’enchaînement avec le relevé précédent ne se juge pas.' }
  }
  const veille = veilleDe(debut)
  // Le soir du jour même ne s'enchaîne que si le fichier va au-delà de ce jour : sinon, il n'y aurait rien à contrôler.
  const candidats = controles.filter((c) => c.coherent && c.periode_debut !== null && c.periode_fin !== null
    && !(fichier !== null && c.source_fichier === fichier)
    && (c.periode_fin === veille || (c.periode_fin === debut && cloture.date > debut)))
  if (candidats.length === 0) {
    return { etat: 'a_demander', jour: debut, raison: `Aucun relevé contrôlé de ce compte ne se termine le ${formatDate(veille)} : le solde `
      + 'd’ouverture ne se tire d’aucun relevé précédent.' }
  }
  // Le relevé qui va le plus loin : celui du soir du jour même, s'il y en a un, sinon celui de la veille.
  const jour = candidats.some((c) => c.periode_fin === debut) ? debut : veille
  const retenus = candidats.filter((c) => c.periode_fin === jour)
  if (new Set(retenus.map((c) => centimes(c.solde_final))).size > 1) {
    return { etat: 'a_demander', jour: debut, raison: `Plusieurs relevés contrôlés de ce compte se terminent le ${formatDate(jour)} sur des `
      + 'soldes différents : aucun ne se retient.' }
  }
  const [precedent] = retenus
  const convention: ConventionDuSolde = jour === veille ? 'matin' : 'veille_au_soir'
  // Au soir du jour même, les opérations du fichier datées de ce jour sont dans le solde du relevé précédent : elles ne se comptent
  // pas, et le contrôle garde la convention qui le dit (sa période commence le lendemain, `relireLesControles`).
  const mouvements = convention === 'matin' ? ofx.operations : ofx.operations.filter((o) => o.date > debut)
  const controle = controlerSolde([{ date: debut, montant: precedent.solde_final }, { date: cloture.date, montant: cloture.montant }], [...mouvements])
  if (controle === null) throw new Error('Deux soldes donnent toujours un contrôle.')
  return { etat: 'par_l_enchainement', precedent: { fichier: precedent.source_fichier, jour, solde: precedent.solde_final }, convention, controle }
}

/** Le montant de la réponse saisie, ou nul : il se lit par la règle commune des nombres saisis (lib/saisieDecimale.ts), signé. */
function montantSaisi(reponse: ReponseDeLOuverture | null): number | null {
  if (reponse?.choix !== 'saisi') return null
  const lu = lireLaSaisie(reponse.texte, MONTANT_SIGNE)
  return lu.etat === 'lu' ? lu.valeur : null
}

/** Ce qui retient l'import avant le clic : une question sans réponse, ou un solde saisi illisible ; sinon nul. */
export function refusDeLOuverture(ouverture: OuvertureDeLOfx | null, reponse: ReponseDeLOuverture | null): string | null {
  if (ouverture?.etat !== 'a_demander') return null
  if (reponse === null) return REFUS_SANS_OUVERTURE
  if (reponse.choix === 'saisi' && montantSaisi(reponse) === null) return REFUS_OUVERTURE_ILLISIBLE
  return null
}

/**
 * Le contrôle que l'import garde pour un OFX, et sa convention, ou nul : rien à contrôler, le cabinet sans ce solde, ou la
 * question sans réponse lisible (`refusDeLOuverture` le dit). Le solde saisi est celui du MATIN du premier jour : la question
 * le demande ainsi, et la convention le garde.
 */
export function controleDeLOfx(
  ouverture: OuvertureDeLOfx | null, ofx: OfxAControler, reponse: ReponseDeLOuverture | null,
): { controle: ControleSolde; convention: ConventionDuSolde } | null {
  if (ouverture === null || ouverture.etat === 'sans_objet') return null
  if (ouverture.etat === 'par_l_enchainement') return { controle: ouverture.controle, convention: ouverture.convention }
  const montant = montantSaisi(reponse)
  if (montant === null || ofx.solde === null) return null
  const controle = controlerSolde([{ date: ouverture.jour, montant }, ofx.solde], [...ofx.operations])
  return controle === null ? null : { controle, convention: 'matin' }
}

/**
 * Ce que le solde saisi donne, dit sous la question AVANT le clic (relecture adverse du 18/12/2026) : sans elle, une faute de
 * frappe s'importait en relevé qui ne boucle pas — gardé en base, il retient la validation de l'exercice, et aucun écran ne
 * réécrit le contrôle d'un relevé déjà importé (le même fichier réimporté n'écrit plus rien : ses opérations sont déjà là). Nul
 * hors de la question, ou tant que la réponse n'est pas un montant lisible (`refusDeLOuverture` le dit).
 */
export function phraseDuSoldeSaisi(ouverture: OuvertureDeLOfx | null, ofx: OfxAControler, reponse: ReponseDeLOuverture | null): string | null {
  if (ouverture?.etat !== 'a_demander') return null
  const lu = controleDeLOfx(ouverture, ofx, reponse)
  if (lu === null) return null
  const { controle } = lu
  return controle.coherent
    ? `Avec le solde saisi et les opérations du fichier, le relevé retrouve le solde comptable du ${formatDate(controle.dateFinale)} : `
      + 'il boucle, et ses jours compteront comme couverts.'
    : `Avec le solde saisi (${formatMoney(controle.soldeInitial)}) et les opérations du fichier, le relevé donne `
      + `${formatMoney(controle.attendu)}, alors que le solde comptable du ${formatDate(controle.dateFinale)} indique `
      + `${formatMoney(controle.soldeFinal)} : écart de ${formatMoney(Math.abs(controle.ecart))}. Vérifiez le solde saisi : le relevé `
      + 's’importerait comme un relevé qui ne boucle pas, et retiendrait la validation de l’exercice ; son contrôle ne se corrige plus '
      + 'ensuite depuis l’import.'
}

/** Ce que l'aperçu dit avant le clic, hors de la question (que l'écran pose à part) ; nul pour une question. */
export function phraseDeLOuverture(ouverture: OuvertureDeLOfx): string | null {
  if (ouverture.etat === 'sans_objet') return ouverture.raison
  if (ouverture.etat === 'a_demander') return null
  const { precedent, controle, convention } = ouverture
  const nom = precedent.fichier ? ` (« ${precedent.fichier} »)` : ''
  const jourMeme = convention === 'veille_au_soir'
    ? ` ; les opérations du fichier datées du ${formatDate(precedent.jour)} y sont déjà comptées, et ne se comptent pas une seconde fois` : ''
  const debut = `Le solde d’ouverture de ce relevé est celui du relevé précédent de ce compte${nom}, clos le ${formatDate(precedent.jour)} `
    + `sur ${formatMoney(precedent.solde)}${jourMeme}.`
  return controle.coherent
    ? `${debut} Avec les opérations du fichier, il retrouve le solde comptable du ${formatDate(controle.dateFinale)} : le relevé `
      + 'boucle, et ses jours compteront comme couverts.'
    : `${debut} Avec les opérations du fichier, il donne ${formatMoney(controle.attendu)}, alors que le solde comptable du `
      + `${formatDate(controle.dateFinale)} indique ${formatMoney(controle.soldeFinal)} : écart de ${formatMoney(Math.abs(controle.ecart))}. `
      + 'Le relevé s’importera comme un relevé qui ne boucle pas, et retiendra la validation de l’exercice.'
}
