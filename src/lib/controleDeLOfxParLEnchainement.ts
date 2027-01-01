import type { ConventionDuSolde } from './couvertureRelue'
import { formatDate, formatMoney } from './format'
import { accorderLeGroupe, formeDuGroupe } from './pluriel'
import { MONTANT_SIGNE, lireLaSaisie } from './saisieDecimale'
import { controlerSolde, type ControleSolde } from './soldeReleve'

// LE CONTRÔLE D'UN RELEVÉ OFX PAR L'ENCHAÎNEMENT (OFX-COUV-Q1 (A), tranchée par le cabinet le 20/12/2026, avec OFXV-Q1 (A) et
// OFXV-Q3 (B) ; `CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU` LEVÉ le 20/12/2026 — baissé, rien ne se calcule ni ne s'affiche, et
// l'import d'un OFX est celui d'hier, à l'octet : l'état que les tests gardent par un accesseur tant que son code existe).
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
// LE DERNIER JOUR DE LA LISTE N'EST PAS UN JOUR CLOS (relecture adverse du 19/12/2026, la rencontre avec VALID-BANQUE-Q1,
// lib/banqueAuReleveRetenue.ts). Le solde comptable d'un OFX est celui de l'instant où la banque répond — DTASOF est presque
// toujours le jour du téléchargement —, pas celui de la fin de sa journée : une opération de ce jour-là, postée après le
// téléchargement, n'est ni dans le fichier ni dans ce solde, et le fichier suivant l'apporte. Tenu pour le solde du soir, ce
// solde faisait d'un OFX téléchargé le 31 décembre au soir la PREUVE du 512 au 31 décembre : l'opération du 31 postée plus tard,
// importée en janvier, retenait à tort la validation (sous le remède d'un mois entré deux fois), et le relevé de janvier, enchaîné
// « veille au soir », ne bouclait plus. Quand le solde comptable est daté du DERNIER jour de la liste (DTASOF = DTEND, en dates
// civiles : rien ne dit que la banque avait clos ce jour), le contrôle s'arrête donc à la VEILLE, sur le solde comptable moins
// les opérations du fichier datées de ce jour : l'arithmétique est la même (ouverture + opérations = solde comptable), mais aucun
// jour n'est dit couvert au-delà de la veille, et aucun solde final n'est celui d'une journée que la banque n'a peut-être pas
// close. Il en va de même quand DTEND le dépasse (relecture adverse du 26/12/2026, import-releve-ofx#1) : DTEND est exclusif,
// et un OFX téléchargé le 31 au soir porte souvent une liste « jusqu'au 1er janvier » — seul DTSERVER dit le jour clos.
// Les opérations de ce jour s'importent comme les autres, hors de la période contrôlée ; le relevé suivant, qui commence
// ce jour-là, s'enchaîne au matin. Le jour du solde n'est tenu pour clos que si la banque a répondu APRÈS lui (DTSERVER, la date
// de sa réponse, OFX 2.2, § 2.5.1.2, postérieure à DTASOF) : le relevé d'avril téléchargé en mai, au solde du 30 avril, reste
// contrôlé jusqu'au 30 avril, comme hier. DTSERVER absent ou illisible (il est obligatoire) : le doute, la veille. Dans le
// doute, l'avertissement : jamais la preuve.
//
// CE QUE LE CABINET A TRANCHÉ LE 20/12/2026 :
//   - OFX-COUV-Q1 (A) : l'enchaînement quand il existe, sinon le solde d'ouverture demandé. Un enchaînement qui ne boucle pas se
//     garde comme tout relevé qui ne boucle pas, et retient donc la validation de l'exercice (`releve-incoherent`) — la règle d'un
//     CSV : le cabinet n'y a rien saisi, l'écart vient des fichiers.
//   - OFXV-Q1 (A) : enchaîné « veille au soir », les opérations du fichier datées du jour de jonction, que le relevé précédent compte
//     déjà, NE S'IMPORTENT PAS (`sansLesOperationsDeLaJonction`), et l'aperçu le dit avant le clic — entre un CSV et un OFX, les
//     libellés diffèrent, le dédoublonnage les laissait passer en double, et le relevé précédent ne tenait plus.
//   - OFXV-Q3 (B) : un solde d'ouverture SAISI qui ne fait pas boucler le relevé retient l'import (`refusDeLOuverture`), dit avant le
//     clic avec l'écart ; « je n'ai pas ce solde » reste offert (le relevé s'importe alors sans contrôle). Une faute de frappe ne
//     s'importe plus en relevé qui ne boucle pas, dont aucun écran ne corrige ensuite le contrôle.

/** OFX-COUV-Q1 (A), tranchée le 20/12/2026 : levé. Baissé, l'import d'un OFX est celui d'hier. */
export const CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU = true

/** Ce que le fichier OFX dit de lui-même (lib/releveOfxQif.ts) et ce que l'import en écrirait. */
export interface OfxAControler {
  /** DTSTART de la liste des opérations, en date civile ; nul s'il manque ou ne se lit pas. */
  debut: string | null
  /** DTEND, de même. */
  fin: string | null
  /** Le solde comptable (LEDGERBAL) : BALAMT au DTASOF ; nul s'il manque ou ne se lit pas. */
  solde: { date: string; montant: number } | null
  /** Le jour de la réponse de la banque (DTSERVER) ; nul s'il manque ou ne se lit pas. */
  serveur: string | null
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
  // `jourNonClos` : le jour du solde comptable, dernier de la liste, hors du contrôle (arrêté à sa veille) ; nul sinon.
  | {
    etat: 'par_l_enchainement'
    precedent: { fichier: string | null; jour: string; solde: number }
    convention: ConventionDuSolde
    controle: ControleSolde
    jourNonClos: string | null
  }
  // Le solde du matin de `jour` se demande au cabinet ; `raison` dit pourquoi l'enchaînement ne le donne pas.
  | { etat: 'a_demander'; jour: string; raison: string; jourNonClos: string | null }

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
// LE REMÈDE D'UN OFX TÉLÉCHARGÉ APRÈS SA PÉRIODE (an-jour-j#2, relecture adverse du 01/01/2027) : son solde comptable est
// d'ordinaire celui du jour du téléchargement, et aucun de ses jours ne se couvre — douze OFX mensuels de 2026 téléchargés en
// janvier 2027 laissaient l'année entière non couverte, sans que l'aperçu dise quoi demander. Un texte, aucune règle changée.
const REMEDE_DU_SOLDE_APRES_LA_PERIODE = ' Pour que ses jours comptent comme couverts, demandez à la banque le CSV qui porte les soldes, '
  + 'ou le PDF de chaque relevé, ou un seul OFX qui va jusqu’au jour même : il se contrôle jusqu’à la veille, enchaîné au relevé précédent ou par le solde d’ouverture saisi.'

/**
 * La fin du contrôle d'un OFX : le solde comptable et les opérations qu'il compte quand la banque a répondu après le jour de ce
 * solde (`serveur`) ; sinon — qu'il soit daté de DTEND ou de la veille d'un DTEND exclusif —, la veille de ce jour, sur ce solde
 * moins les opérations du fichier datées de ce jour, qui restent hors du contrôle.
 */
function clotureDuControle(ofx: OfxAControler): { date: string; montant: number; operations: { date: string; montant: number }[]; jourNonClos: string | null } | null {
  const cloture = ofx.solde
  if (cloture === null) return null
  // Le jour du solde n'est clos que si la banque a répondu après lui — jamais parce que DTEND le dépasse : DTEND est exclusif
  // (§ 3.2.7), et un OFX téléchargé le 31 au soir porte souvent une liste « jusqu'au 1er janvier » (import-releve-ofx#1).
  if (ofx.serveur !== null && ofx.serveur > cloture.date) return { date: cloture.date, montant: cloture.montant, operations: [...ofx.operations], jourNonClos: null }
  const duJour = ofx.operations.filter((o) => o.date === cloture.date).reduce((t, o) => t + centimes(o.montant), 0)
  return {
    date: veilleDe(cloture.date), montant: (centimes(cloture.montant) - duJour) / 100,
    operations: ofx.operations.filter((o) => o.date < cloture.date), jourNonClos: cloture.date,
  }
}

// ── Le solde comptable d'un OFX daté après le jour de l'import (IMPORT-FUTUR-Q3 (A), tranchée par le cabinet le 28/12/2026) ────
// La règle d'IMPORT-FUTUR-Q2 (A) pour le CSV, le QIF et le PDF (`soldesAuJourDeLImport`, lib/soldeReleve.ts) : un solde de
// clôture daté après aujourd'hui (le jour civil de Paris de l'import, lu par l'appelant) est RAMENÉ à aujourd'hui, son montant
// gardé — au jour de l'export, c'est le solde du jour —, et l'aperçu le dit avant le clic. D'un OFX, la date de son solde
// comptable (DTASOF) est d'ordinaire l'instant du téléchargement : aucun cas n'est constaté, la règle vaut pour tous les formats.
// Ramené, le solde est celui d'un jour qui n'est pas fini : la réponse de la banque (DTSERVER) ne peut pas le dire clos, elle
// est ramenée au même jour, et le contrôle s'arrête à la veille (`clotureDuControle`, le jour non clos, dit par l'aperçu).
// Le côté fermé quand la liste des opérations elle-même commence après aujourd'hui (DTSTART) : aucune période du relevé n'est
// passée, le solde n'entre dans aucun contrôle (`sansControle`), et la raison le dit. Rien ne change d'un solde daté
// d'aujourd'hui ou d'avant.
export interface OfxAuJourDeLImport {
  /** Ce que l'import contrôle : le fichier tel quel, ou son solde ramené au jour de l'import (sans solde, sous `sansControle`). */
  ofx: OfxAControler
  /** La date du solde comptable lue dans le fichier et le jour où il est ramené ; `null` : rien de ramené. */
  ramene: { imprime: string; jour: string } | null
  /** La liste commence après aujourd'hui : la raison pour laquelle rien ne se contrôle ; `null` sinon. */
  sansControle: string | null
}

export function ofxAuJourDeLImport(ofx: OfxAControler, aujourdhui: string): OfxAuJourDeLImport {
  const solde = ofx.solde
  if (solde === null || solde.date <= aujourdhui) return { ofx, ramene: null, sansControle: null }
  if (ofx.debut !== null && ofx.debut > aujourdhui) {
    return {
      ofx: { ...ofx, solde: null }, ramene: null,
      sansControle: `La liste d’opérations du fichier commence le ${formatDate(ofx.debut)} et son solde comptable est daté du `
        + `${formatDate(solde.date)}, après aujourd’hui (${formatDate(aujourdhui)}) : aucune période de ce relevé n’est encore passée.${SANS_CONTROLE}`,
    }
  }
  return {
    ofx: {
      ...ofx,
      solde: { date: aujourdhui, montant: solde.montant },
      serveur: ofx.serveur !== null && ofx.serveur > aujourdhui ? aujourdhui : ofx.serveur,
    },
    ramene: { imprime: solde.date, jour: aujourdhui },
    sansControle: null,
  }
}

/** Ce que l'aperçu dit, avant le clic, d'un solde comptable ramené au jour de l'import ; nul quand rien n'est ramené. */
export function phraseDuSoldeDeLOfxAuJourDeLImport(r: Pick<OfxAuJourDeLImport, 'ramene'>): string | null {
  if (r.ramene === null) return null
  return `Le solde comptable du fichier est daté du ${formatDate(r.ramene.imprime)}, après aujourd’hui (${formatDate(r.ramene.jour)}) : `
    + 'il est tenu pour celui d’aujourd’hui, et le contrôle s’arrête à aujourd’hui au plus tard. Les jours qui suivent attendent le '
    + 'relevé suivant.'
}

/**
 * L'ouverture d'un OFX au jour de l'import : celle d'`ouvertureDeLOfx` sur le fichier ramené (`ofxAuJourDeLImport`), sinon, la
 * liste commencée après aujourd'hui, rien à contrôler, sous sa raison.
 */
export function ouvertureDeLOfxAuJourDeLImport(
  auJour: OfxAuJourDeLImport, controles: readonly ControleVoisin[] | null, fichier: string | null,
): OuvertureDeLOfx {
  if (auJour.sansControle !== null) return { etat: 'sans_objet', raison: auJour.sansControle }
  return ouvertureDeLOfx(auJour.ofx, controles, fichier)
}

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
      + `d’opérations (le ${formatDate(ofx.fin)}) : il compte des opérations que le fichier ne porte pas.${SANS_CONTROLE}`
      + REMEDE_DU_SOLDE_APRES_LA_PERIODE }
  }
  if (ofx.operations.some((o) => o.date < debut)) {
    return { etat: 'sans_objet', raison: `Le fichier porte des opérations datées avant le début qu’il annonce (le ${formatDate(debut)}).${SANS_CONTROLE}` }
  }
  if (ofx.operations.some((o) => o.date > cloture.date)) {
    return { etat: 'sans_objet', raison: `Le fichier porte des opérations datées après son solde comptable (le ${formatDate(cloture.date)}) : `
      + `ce solde ne les compte peut-être pas.${SANS_CONTROLE}` }
  }
  const arret = clotureDuControle(ofx) as NonNullable<ReturnType<typeof clotureDuControle>>
  const { jourNonClos } = arret
  if (arret.date < debut) {
    return { etat: 'sans_objet', raison: `Le solde comptable du fichier est daté du ${formatDate(cloture.date)}, premier et dernier jour de sa `
      + 'liste d’opérations : ce jour n’est peut-être pas clos à la banque (le solde est souvent celui de l’instant du téléchargement), '
      + `et le fichier ne porte aucun jour avant lui.${SANS_CONTROLE}` }
  }
  if (controles === null) {
    return { etat: 'a_demander', jour: debut, jourNonClos, raison: 'Les relevés déjà importés de ce compte n’ont pas pu être lus en entier : '
      + 'l’enchaînement avec le relevé précédent ne se juge pas.' }
  }
  const veille = veilleDe(debut)
  // Le soir du jour même ne s'enchaîne que si le contrôle va au-delà de ce jour : sinon, il n'y aurait rien à contrôler.
  const candidats = controles.filter((c) => c.coherent && c.periode_debut !== null && c.periode_fin !== null
    && !(fichier !== null && c.source_fichier === fichier)
    && (c.periode_fin === veille || (c.periode_fin === debut && arret.date > debut)))
  if (candidats.length === 0) {
    return { etat: 'a_demander', jour: debut, jourNonClos, raison: `Aucun relevé contrôlé de ce compte ne se termine le ${formatDate(veille)} : le solde `
      + 'd’ouverture ne se tire d’aucun relevé précédent.' }
  }
  // Le relevé qui va le plus loin : celui du soir du jour même, s'il y en a un, sinon celui de la veille.
  const jour = candidats.some((c) => c.periode_fin === debut) ? debut : veille
  const retenus = candidats.filter((c) => c.periode_fin === jour)
  if (new Set(retenus.map((c) => centimes(c.solde_final))).size > 1) {
    return { etat: 'a_demander', jour: debut, jourNonClos, raison: `Plusieurs relevés contrôlés de ce compte se terminent le ${formatDate(jour)} sur des `
      + 'soldes différents : aucun ne se retient.' }
  }
  const [precedent] = retenus
  const convention: ConventionDuSolde = jour === veille ? 'matin' : 'veille_au_soir'
  // Au soir du jour même, les opérations du fichier datées de ce jour sont dans le solde du relevé précédent : elles ne se comptent
  // pas, et le contrôle garde la convention qui le dit (sa période commence le lendemain, `relireLesControles`).
  const mouvements = convention === 'matin' ? arret.operations : arret.operations.filter((o) => o.date > debut)
  const controle = controlerSolde([{ date: debut, montant: precedent.solde_final }, { date: arret.date, montant: arret.montant }], mouvements)
  if (controle === null) throw new Error('Deux soldes donnent toujours un contrôle.')
  return { etat: 'par_l_enchainement', precedent: { fichier: precedent.source_fichier, jour, solde: precedent.solde_final }, convention, controle, jourNonClos }
}

/** Le montant de la réponse saisie, ou nul : il se lit par la règle commune des nombres saisis (lib/saisieDecimale.ts), signé. */
function montantSaisi(reponse: ReponseDeLOuverture | null): number | null {
  if (reponse?.choix !== 'saisi') return null
  const lu = lireLaSaisie(reponse.texte, MONTANT_SIGNE)
  return lu.etat === 'lu' ? lu.valeur : null
}

/**
 * Ce qui retient l'import avant le clic : une question sans réponse, un solde saisi illisible, ou un solde saisi qui ne fait pas
 * boucler le relevé (OFXV-Q3 (B), tranchée le 20/12/2026 : l'import attend un solde qui boucle, ou « je n'ai pas ce solde ») ;
 * sinon nul. L'enchaînement qui ne boucle pas ne retient rien ici : le cabinet n'a rien saisi, le relevé se garde « qui ne boucle
 * pas » (OFX-COUV-Q1 (A), la règle d'un CSV).
 */
export function refusDeLOuverture(ouverture: OuvertureDeLOfx | null, ofx: OfxAControler, reponse: ReponseDeLOuverture | null): string | null {
  if (ouverture?.etat !== 'a_demander') return null
  if (reponse === null) return REFUS_SANS_OUVERTURE
  if (reponse.choix !== 'saisi') return null
  if (montantSaisi(reponse) === null) return REFUS_OUVERTURE_ILLISIBLE
  const lu = controleDeLOfx(ouverture, ofx, reponse)
  if (lu === null || lu.controle.coherent) return null
  return refusDuSoldeQuiNeBouclePas(lu.controle)
}

/** Le refus d'un solde saisi qui ne fait pas boucler le relevé (OFXV-Q3 (B)) : l'écart, et les deux réponses qui rendent l'import. */
export function refusDuSoldeQuiNeBouclePas(controle: ControleSolde): string {
  return `Avec le solde d’ouverture saisi, le relevé ne boucle pas (écart de ${formatMoney(Math.abs(controle.ecart))}) : l’import `
    + 'l’attend. Vérifiez le solde saisi sur le relevé de la banque, ou répondez « Je n’ai pas ce solde » pour importer le relevé sans '
    + 'contrôle.'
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
  const arret = clotureDuControle(ofx)
  if (montant === null || arret === null) return null
  const controle = controlerSolde([{ date: ouverture.jour, montant }, { date: arret.date, montant: arret.montant }], arret.operations)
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
  const solde = soldeDit(controle, ouverture.jourNonClos)
  return (controle.coherent
    ? `Avec le solde saisi et les opérations du fichier, le relevé retrouve ${solde} : `
      + 'il boucle, et ses jours compteront comme couverts.'
    : `Avec le solde saisi (${formatMoney(controle.soldeInitial)}) et les opérations du fichier, le relevé donne `
      + `${formatMoney(controle.attendu)}, alors que ${solde} indique `
      + `${formatMoney(controle.soldeFinal)} : écart de ${formatMoney(Math.abs(controle.ecart))}. Vérifiez le solde saisi : tant `
      + 'que le relevé ne boucle pas, l’import est retenu (un relevé importé ainsi retiendrait la validation de l’exercice, et son '
      + 'contrôle ne se corrigerait plus ensuite depuis l’import).') + phraseDuJourNonClos(controle, ouverture.jourNonClos)
}

/** Le solde final du contrôle, nommé : le solde comptable du fichier, ou, arrêté à la veille, ce qu'il en reste à ce soir-là. */
function soldeDit(controle: ControleSolde, jourNonClos: string | null): string {
  return jourNonClos === null ? `le solde comptable du ${formatDate(controle.dateFinale)}`
    : `le solde du soir du ${formatDate(controle.dateFinale)} (le solde comptable du ${formatDate(jourNonClos)}, moins les opérations `
      + 'du fichier datées de ce jour)'
}

/** Pourquoi le contrôle s'arrête à la veille du solde comptable : nul quand il ne s'y arrête pas. */
function phraseDuJourNonClos(controle: ControleSolde, jourNonClos: string | null): string {
  return jourNonClos === null ? ''
    // « Est celui du » : daté de ce jour, ou ramené à ce jour, celui de l'import (IMPORT-FUTUR-Q3 (A), `ofxAuJourDeLImport`).
    : ` Le solde comptable est celui du ${formatDate(jourNonClos)} : rien ne dit que la banque avait clos ce `
      + 'jour (le solde est souvent celui de l’instant du téléchargement). Le relevé se contrôle donc jusqu’au '
      + `${formatDate(controle.dateFinale)} ; les opérations du ${formatDate(jourNonClos)} s’importent sans compter comme couvertes, et le `
      + 'relevé suivant, qui commence ce jour-là, s’enchaînera au matin.'
}

/** Ce que l'aperçu dit avant le clic, hors de la question (que l'écran pose à part) ; nul pour une question. */
export function phraseDeLOuverture(ouverture: OuvertureDeLOfx): string | null {
  if (ouverture.etat === 'sans_objet') return ouverture.raison
  if (ouverture.etat === 'a_demander') return null
  const { precedent, controle, convention, jourNonClos } = ouverture
  const nom = precedent.fichier ? ` (« ${precedent.fichier} »)` : ''
  const jourMeme = convention === 'veille_au_soir'
    ? ` ; les opérations du fichier datées du ${formatDate(precedent.jour)} y sont déjà comptées : elles ne se comptent pas une seconde `
      + 'fois, et ne s’importent pas' : ''
  const debut = `Le solde d’ouverture de ce relevé est celui du relevé précédent de ce compte${nom}, clos le ${formatDate(precedent.jour)} `
    + `sur ${formatMoney(precedent.solde)}${jourMeme}.`
  const solde = soldeDit(controle, jourNonClos)
  return (controle.coherent
    ? `${debut} Avec les opérations du fichier, il retrouve ${solde} : le relevé `
      + 'boucle, et ses jours compteront comme couverts.'
    : `${debut} Avec les opérations du fichier, il donne ${formatMoney(controle.attendu)}, alors que `
      + `${solde} indique ${formatMoney(controle.soldeFinal)} : écart de ${formatMoney(Math.abs(controle.ecart))}. `
      + 'Le relevé s’importera comme un relevé qui ne boucle pas, et retiendra la validation de l’exercice.') + phraseDuJourNonClos(controle, jourNonClos)
}

/**
 * Le jour dont les opérations du fichier ne s'importent pas (OFXV-Q1 (A), tranchée le 20/12/2026) : le jour de jonction d'un OFX
 * enchaîné « veille au soir » — le relevé précédent se termine ce jour-là, son solde est celui du soir, et ses opérations de ce
 * jour y sont déjà ; nul sinon (enchaîné au matin, solde saisi, rien à contrôler : tout s'importe, comme hier).
 */
export function jourDeLaJonction(ouverture: OuvertureDeLOfx | null): string | null {
  return ouverture?.etat === 'par_l_enchainement' && ouverture.convention === 'veille_au_soir' ? ouverture.precedent.jour : null
}

/** Les opérations que l'import écrit : celles du fichier, moins celles du jour de jonction (`jourDeLaJonction`), dans leur ordre. */
export function sansLesOperationsDeLaJonction<O extends { date: string }>(operations: readonly O[], ouverture: OuvertureDeLOfx | null): O[] {
  const jour = jourDeLaJonction(ouverture)
  return jour === null ? [...operations] : operations.filter((o) => o.date !== jour)
}

/** Ce que l'aperçu dit, avant le clic, des opérations du jour de jonction écartées de l'import ; nul quand aucune ne l'est. */
export function phraseDesOperationsDeLaJonction(operations: readonly { date: string }[], ouverture: OuvertureDeLOfx | null): string | null {
  const jour = jourDeLaJonction(ouverture)
  if (jour === null) return null
  const n = operations.filter((o) => o.date === jour).length
  if (n === 0) return null
  const fichier = ouverture?.etat === 'par_l_enchainement' && ouverture.precedent.fichier ? ` « ${ouverture.precedent.fichier} »` : ''
  return `${accorderLeGroupe(n, 'opération[s] du fichier datée[s]')} du ${formatDate(jour)} ${formeDuGroupe(n, 'ne [s’importe|s’importent] pas')} : `
    + `le relevé précédent${fichier}, clos le soir de ce jour, ${formeDuGroupe(n, '[la|les]')} compte déjà (sous un autre libellé, le `
    + `dédoublonnage ne ${formeDuGroupe(n, '[la|les]')} reconnaîtrait pas, et ce relevé ne tiendrait plus).`
}
