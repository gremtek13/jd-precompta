import {
  dateDeLaCellule, dateUniverselleAuJourDeParis, enTeteEnTempsUniversel, enTetesSuivants, jourUniversel, libelleDeLigne, montantDeLigne, parseDateBancaire,
  parseMontantBancaire, type ColumnMapping, type ReglageDesMontants,
} from './csv'
import { lireDateDeValeur, type DatesDeValeurDuFichier, type LectureDeLaDateDeValeur } from './dateDeValeur'
import { formatDate, formatMoney } from './format'
import {
  aLaFormeDUnSolde, controlerSolde, lignesATrancherSelonLeGenre, lignesDeSolde, soldesAuJourDeLImport, type GenreATrancher,
  type SoldesAuJourDeLImport,
} from './soldeReleve'
import { accorder, accorderLeGroupe, formeDuGroupe, forme } from './pluriel'
import { REMEDE_DU_RELEVE_PREVU } from './remedeDuReleve'

// L'IMPORT D'UN RELEVÉ BANCAIRE PAR FICHIER, ce qui se décide avant d'écrire : l'interprétation des lignes (opérations,
// soldes, lignes écartées et leur raison), le dédoublonnage contre le relevé déjà en base, le recouvrement d'une période
// déjà importée. Aucun écran ne supprime une ligne de `lignes_bancaires` : un import faux est définitif, et chaque règle
// d'ici tombe du côté sûr — refuser, ou dire, plutôt que deviner. Les montants et les dates se lisent par `csv.ts` seul ;
// l'aperçu et l'import passent par les mêmes fonctions, pour que ce qui est montré soit ce qui s'écrit.

// Le réglage des colonnes tel que l'écran le tient : celui que la détection propose (`detectColumnMapping`), corrigé par
// le cabinet. `colSolde` : la colonne du solde courant, qui n'est jamais un montant.
export interface ReglageDeLImport extends ReglageDesMontants {
  colDate: number
  colLibelle: number
  hasHeader: boolean
  colSolde: number | null
  // La colonne de la DATE DE VALEUR (EXP58-Q4, `lib/dateDeValeur.ts`), facultative : absente ou nulle, aucune — l'import
  // d'hier, à l'octet. L'écran ne la pose que sous `DATE_DE_VALEUR_PREVUE`.
  colDateValeur?: number | null
}

// Un réglage qui ne peut que faire entrer de faux montants se refuse avant l'import, et le dit.
export function refusDuReglage(r: ReglageDeLImport): string | null {
  const montants = r.format === 'signe' ? [r.colMontant] : [r.colDebit, r.colCredit]
  if (r.colSolde !== null && montants.includes(r.colSolde)) {
    return `La colonne ${r.colSolde + 1} est celle du solde courant du compte : prise pour un montant, chaque mouvement entrerait `
      + 'au solde du compte. Choisissez la colonne des montants, ou retirez la colonne du solde si la détection s’est trompée.'
  }
  if (r.format === 'debit_credit' && r.colDebit === r.colCredit) {
    return 'La colonne Débit et la colonne Crédit sont la même : choisissez deux colonnes distinctes.'
  }
  // La date de valeur lue dans une colonne déjà lue pour autre chose garderait une fausse date (celle de l'opération) ou
  // n'en lirait aucune.
  if (r.colDateValeur != null) {
    const lue = r.colDateValeur === r.colDate ? 'la date d’opération' : r.colDateValeur === r.colLibelle ? 'le libellé'
      : montants.includes(r.colDateValeur) ? 'un montant' : r.colDateValeur === r.colSolde ? 'le solde courant' : null
    if (lue) {
      return `La colonne ${r.colDateValeur + 1} est déjà lue comme ${lue} : choisissez la colonne de la date de valeur, ou « Aucune ».`
    }
  }
  return null
}

// Le mapping que lisent `libelleDeLigne` et `lignesDeSolde` : les colonnes de montants qui ne sont pas lues comme le
// montant (Débit, Crédit, solde courant) n'entrent pas dans un libellé reconstitué.
export function mappingDuReglage(r: ReglageDeLImport): ColumnMapping {
  const autres = [...(r.format === 'signe' ? [] : [r.colDebit, r.colCredit]), ...(r.colSolde === null ? [] : [r.colSolde])]
  return {
    colDate: r.colDate, colLibelle: r.colLibelle, hasHeader: r.hasHeader,
    colMontant: r.format === 'signe' ? r.colMontant : r.colDebit, autresMontants: autres,
    ...(r.colDateValeur == null ? {} : { colDateValeur: r.colDateValeur }),
  }
}

// Pourquoi une ligne du fichier ne s'importe pas. « montant nul » : une opération à 0,00 € n'est pas un mouvement (une
// ligne de solde, elle, peut valoir zéro). Deux raisons qui distinguent, parmi les lignes sans date, celles qui ne pouvaient
// pas être un mouvement (28/11/2026) : « texte seul », ni date ni montant — la suite d'un libellé que la Société Générale
// écrit sur les lignes suivantes (« ;DE: … », « ;MOTIF: … », OpenFlyers et wiki de Gestan) —, et « solde sans date », une
// ligne qui a la forme d'un solde sans en porter la date (« Solde en début de période;;;;50544,01; » de la Caisse
// d'Épargne) : comptées « date illisible », elles faisaient craindre au cabinet des opérations perdues.
// « date à venir » (IMPORT-FUTUR-Q1 (A), réponse du cabinet du 12/12/2026) : une opération datée après aujourd'hui (le jour
// de Paris) — une opération en attente de la banque, ou « 01/01/69 » lu 2069 (le pivot de `parseDateBancaire` est à 70) —
// entrerait dans un exercice qui n'est pas le sien ; elle s'écarte, se compte, et se dit avant le clic. Une opération
// réellement en attente revient à l'import suivant, sa date passée. Un solde daté à venir (le solde de fin de mois d'un
// relevé exporté avant sa fin) n'est pas un mouvement : il se garde pour le contrôle.
// « ignorée à la main » (IMPORT-TOTAL-Q1 (A)) : une ligne à trancher que le cabinet a dit d'ignorer.
export type RaisonDEcart =
  | 'date illisible' | 'texte seul' | 'solde sans date' | 'sans montant' | 'montant illisible' | 'débit et crédit à la fois' | 'montant nul'
  | 'date à venir' | 'ignorée à la main'
const ORDRE_DES_RAISONS: readonly RaisonDEcart[] = [
  'date illisible', 'texte seul', 'solde sans date', 'sans montant', 'montant illisible', 'débit et crédit à la fois', 'montant nul',
  'date à venir', 'ignorée à la main',
]

// `valeur` : sur une opération, ce que la colonne de la date de valeur en dit — absente quand le réglage n'en lit aucune.
export type LigneInterpretee =
  | { index: number; nature: 'operation' | 'solde' | 'a trancher'; date: string; libelle: string; montant: number; valeur?: LectureDeLaDateDeValeur }
  | { index: number; nature: 'ecartee'; libelle: string; raison: RaisonDEcart }

export interface OperationDuFichier {
  date: string
  libelle: string
  montant: number
  // La ligne telle qu'elle est dans le fichier, gardée à part (`libelle_brut`) pour remonter à la source.
  brut: string
  // La date de valeur gardée (`date_valeur`), ou `null` — absente quand le réglage n'en lit aucune (l'import d'hier).
  dateValeur?: string | null
}

// Une ligne nommée à l'écran : un solde retenu, ou une ligne à trancher. `ligne` : la ligne du fichier elle-même, qui sert
// de clé à la décision du cabinet (elle survit à la case « en-tête », qui décale les indices).
export interface LigneNommee { ligne: readonly string[]; date: string; libelle: string; montant: number }

// Ce que le cabinet a tranché pour une ligne à trancher — un libellé qui dit « solde » sans en avoir la forme, ou qui a la
// forme d'un total : un solde (le contrôle), une opération (un mouvement), ou une ligne à ignorer (IMPORT-TOTAL-Q1 (A) :
// un total n'est ni l'un ni l'autre ; elle s'écarte et se compte « ignorée à la main »).
export type DecisionDeSolde = 'solde' | 'operation' | 'ignorer'
export const AUCUNE_DECISION: ReadonlyMap<readonly string[], DecisionDeSolde> = new Map()

export interface ReleveInterprete {
  lignes: LigneInterpretee[]
  operations: OperationDuFichier[]
  soldes: { date: string; montant: number }[]
  // Les soldes NOMMÉS, pour que le cabinet voie ce qui ne s'importera pas (« SOLDE DU COMPTE » pris pour un solde serait
  // une opération perdue) ; et les lignes à trancher, chacune avec la décision du cabinet (`null` : pas encore tranchée,
  // ce qui retient l'import) — toutes, tranchées ou non, pour que le choix reste visible et se change.
  soldesNommes: LigneNommee[]
  aTrancher: (LigneNommee & { genre: GenreATrancher; decision: DecisionDeSolde | null })[]
  ecartees: { raison: RaisonDEcart; nombre: number }[]
  // Les opérations écartées « date à venir », avec leur date et leur montant : ni le dédoublonnage ni le contrôle de solde ne
  // les comptent (elles ne sont pas au relevé), mais l'aperçu dit, avant le clic, ce qu'elles font au contrôle
  // (`phraseDuControleSansLesDatesAVenir`).
  operationsAVenir: { date: string; libelle: string; montant: number }[]
  // Le compte des dates de valeur des opérations — absent quand le réglage n'en lit aucune.
  datesDeValeur?: DatesDeValeurDuFichier
  // Les deux soldes que reçoit le contrôle (`controlerSolde`), pour l'aperçu comme pour l'import : ceux que tire la colonne
  // du solde courant quand elle SUIT (IMPORT-Q1), sinon les lignes de solde (`soldes`), comme hier — le solde de clôture daté
  // après aujourd'hui ramené au jour de l'import (IMPORT-FUTUR-Q2 (A), `soldesAuJourDeLImport`).
  soldesDuControle: { date: string; montant: number }[]
  // Ce que ce ramènement a fait, que l'aperçu dit avant le clic (`phraseDuSoldeAuJourDeLImport`).
  soldesAuJour: Pick<SoldesAuJourDeLImport, 'ramene' | 'sansControle'>
  // Ce que la colonne du solde courant prouve — absent quand le réglage n'en lit aucune (IMPORT-Q1).
  soldeCourant?: SoldeCourant
  // La période du préambule qui date les soldes de début et de fin de période de la Caisse d'Épargne — absente quand ces
  // lignes ne se lisent pas (BANQ-Q2).
  periodeDuPreambule?: { du: string; au: string }
  // Les dates en temps universel ramenées au jour de Paris — absent quand l'en-tête de la colonne de la date ne dit pas
  // « UTC » (BANQ-Q3) : combien d'opérations, et combien ont changé de jour.
  datesEnTempsUniversel?: { ramenees: number; changeesDeJour: number }
}

// ── La colonne du solde courant (IMPORT-Q1 (A), 28/11/2026) ──────────────────────────────────────────────────────────────
// Quand le fichier porte le solde du compte après chaque opération (CIC, Crédit Mutuel ; wiki de Gestan, OpenFlyers), il
// porte aussi le contrôle du relevé : le solde d'ouverture est celui de la première opération moins son montant, le solde de
// clôture celui de la dernière. Mais une colonne nommée « Solde » n'est pas toujours un solde COURANT : BoursoBank écrit sur
// chaque ligne le solde du compte au jour de l'export (`accountBalance`, le connecteur de Cozy), d'autres le solde du
// préambule. La colonne n'alimente donc le contrôle que PROUVÉE courante — chaque solde égal au précédent plus le montant
// signé de sa ligne, au centime, sur toutes les lignes, les lignes de solde comprises (leur montant est le solde du compte),
// les dates jamais à rebours —, dans l'ordre du fichier ou dans l'ordre inverse (certaines banques exportent du plus récent
// au plus ancien) : l'ordre s'établit par la preuve, jamais par supposition. Ce qui ne se prouve pas se tait et se dit :
//   - « muet » : rien ne peut se prouver — une ligne qui pouvait être un mouvement a été écartée (sa date ou son montant ne
//     se lit pas : son montant manquerait à l'arithmétique), une opération n'a pas de solde lisible, la colonne porte le même
//     solde partout, une seule opération, ou les deux ordres se vérifient et ne donnent pas les mêmes soldes ;
//   - « rompu » : la colonne ne suit pas les montants à partir d'une ligne, dite avec sa date avant le clic.
// Ni muette ni rompue, la colonne ne commande rien : le relevé s'importe avec les seules lignes de solde, comme hier — la
// même issue qu'un relevé dont l'arithmétique ne boucle pas, qui s'importe et le dit, sans jamais que l'import se refuse sur
// une colonne dont on ne sait pas ce qu'elle est.
export type SoldeCourant =
  | { etat: 'suit'; ordre: 'fichier' | 'inverse'; ouverture: { date: string; montant: number }; cloture: { date: string; montant: number } }
  | { etat: 'rompu'; genre: 'operation' | 'solde'; date: string; montant: number }
  | { etat: 'muet'; raison: 'lignes écartées'; nombre: number }
  | { etat: 'muet'; raison: 'solde absent'; date: string; montant: number }
  | { etat: 'muet'; raison: 'constante' | 'une opération au plus' | 'deux ordres' }

type MailleDuSolde =
  | { genre: 'operation'; date: string; montant: number; solde: number | null }
  | { genre: 'solde'; date: string; montant: number }

type Parcours =
  | { prouve: true; liens: number; ouverture: { date: string; montant: number }; cloture: { date: string; montant: number } }
  | { prouve: false; liens: number; maille: MailleDuSolde }

const centimes = (n: number) => Math.round(n * 100)

// Les mailles dans l'ordre CHRONOLOGIQUE supposé : chaque solde suit le précédent, au centime, et aucune date ne recule.
function parcourir(mailles: readonly MailleDuSolde[]): Parcours {
  let solde: number | null = null
  let liens = 0
  let ouverture: { date: string; montant: number } | null = null
  let datePrecedente: string | null = null
  for (const m of mailles) {
    if (datePrecedente !== null && m.date < datePrecedente) return { prouve: false, liens, maille: m }
    const apres = m.genre === 'operation' ? centimes(m.solde as number) : centimes(m.montant)
    if (solde === null) {
      ouverture = { date: m.date, montant: m.genre === 'operation' ? (apres - centimes(m.montant)) / 100 : m.montant }
    } else if ((m.genre === 'operation' ? solde + centimes(m.montant) : solde) !== apres) {
      return { prouve: false, liens, maille: m }
    } else liens++
    solde = apres
    datePrecedente = m.date
  }
  if (ouverture === null || solde === null || datePrecedente === null) return { prouve: true, liens: 0, ouverture: { date: '', montant: 0 }, cloture: { date: '', montant: 0 } }
  return { prouve: true, liens, ouverture, cloture: { date: datePrecedente, montant: solde / 100 } }
}

function suivreLeSoldeCourant(mailles: readonly MailleDuSolde[], ecarteesQuiComptent: number): SoldeCourant {
  if (ecarteesQuiComptent > 0) return { etat: 'muet', raison: 'lignes écartées', nombre: ecarteesQuiComptent }
  const operations = mailles.filter((m): m is Extract<MailleDuSolde, { genre: 'operation' }> => m.genre === 'operation')
  const sansSolde = operations.find((o) => o.solde === null)
  if (sansSolde) return { etat: 'muet', raison: 'solde absent', date: sansSolde.date, montant: sansSolde.montant }
  if (operations.length >= 2 && operations.every((o) => o.solde === operations[0].solde)) return { etat: 'muet', raison: 'constante' }
  const avant = parcourir(mailles)
  const arriere = parcourir([...mailles].reverse())
  const prouve = (p: Parcours) => p.prouve && p.liens >= 1 && operations.length >= 1
  if (prouve(avant) && prouve(arriere)) {
    const a = avant as Extract<Parcours, { prouve: true }>
    const b = arriere as Extract<Parcours, { prouve: true }>
    const memes = a.ouverture.date === b.ouverture.date && centimes(a.ouverture.montant) === centimes(b.ouverture.montant)
      && a.cloture.date === b.cloture.date && centimes(a.cloture.montant) === centimes(b.cloture.montant)
    return memes ? { etat: 'suit', ordre: 'fichier', ouverture: a.ouverture, cloture: a.cloture } : { etat: 'muet', raison: 'deux ordres' }
  }
  if (prouve(avant) && avant.prouve) return { etat: 'suit', ordre: 'fichier', ouverture: avant.ouverture, cloture: avant.cloture }
  if (prouve(arriere) && arriere.prouve) return { etat: 'suit', ordre: 'inverse', ouverture: arriere.ouverture, cloture: arriere.cloture }
  if (avant.prouve || arriere.prouve) return { etat: 'muet', raison: 'une opération au plus' }
  // Rompue dans les deux ordres : la rupture dite est celle de l'ordre qui va le plus loin (celui du fichier à égalité).
  const rupture = arriere.liens > avant.liens ? arriere : avant
  const m = (rupture as Extract<Parcours, { prouve: false }>).maille
  return { etat: 'rompu', genre: m.genre, date: m.date, montant: m.montant }
}

// Ce que l'aperçu et l'alerte d'après l'import disent d'une colonne du solde courant qui ne contrôle pas le relevé, ou rien.
export function phraseDuSoldeCourant(sc: SoldeCourant | undefined): string | null {
  if (!sc || sc.etat === 'suit') return null
  const suite = ' : elle ne contrôle pas ce relevé, qui s’importe sans contrôle tiré d’elle.'
  if (sc.etat === 'rompu') {
    return `La colonne du solde courant ne suit pas les montants à partir de ${sc.genre === 'operation' ? 'l’opération' : 'la ligne de solde'} `
      + `du ${formatDate(sc.date)} (${formatMoney(sc.montant)})${suite} Vérifiez que le fichier est complet et que la colonne choisie `
      + 'est bien celle du solde après chaque opération.'
  }
  switch (sc.raison) {
    case 'lignes écartées':
      return `La colonne du solde courant se tait : ${accorderLeGroupe(sc.nombre, 'ligne[s] écartée[s]')} (date ou montant illisible, ou date à venir) `
        + `${formeDuGroupe(sc.nombre, '[pouvait être un mouvement|pouvaient être des mouvements]')}, et ${forme(sc.nombre, 'son', 'leur')} montant manquerait à l’arithmétique${suite}`
    case 'solde absent':
      return `La colonne du solde courant se tait : l’opération du ${formatDate(sc.date)} (${formatMoney(sc.montant)}) n’y porte `
        + `pas de solde lisible${suite}`
    case 'constante':
      return 'La colonne du solde porte le même montant sur chaque ligne : c’est le solde du compte au jour de l’export, pas '
        + `un solde après chaque opération${suite}`
    case 'une opération au plus':
      return `La colonne du solde courant se tait : sur une seule opération, rien ne prouve qu’elle suive les montants${suite}`
    case 'deux ordres':
      return 'La colonne du solde courant se tait : ses soldes suivent les montants dans l’ordre du fichier comme dans l’ordre '
        + `inverse, et les deux lectures ne donnent pas les mêmes soldes${suite}`
  }
}

// D'où viennent les deux soldes du contrôle, quand ce ne sont pas deux lignes de solde datées : dit avant le clic.
export function phraseDeLOrigineDesSoldes(r: Pick<ReleveInterprete, 'soldeCourant' | 'periodeDuPreambule'>): string | null {
  if (r.soldeCourant?.etat === 'suit') {
    const { ouverture, cloture, ordre } = r.soldeCourant
    return `Soldes tirés de la colonne du solde courant, qui suit chaque montant au centime ${ordre === 'fichier' ? 'dans l’ordre du fichier'
      : 'du plus récent au plus ancien'} : ${formatMoney(ouverture.montant)} au matin du ${formatDate(ouverture.date)}, `
      + `${formatMoney(cloture.montant)} au soir du ${formatDate(cloture.date)}.`
  }
  if (r.periodeDuPreambule) {
    return '« Solde en début de période » et « Solde en fin de période » datés par la période du préambule, du '
      + `${formatDate(r.periodeDuPreambule.du)} au ${formatDate(r.periodeDuPreambule.au)}.`
  }
  return null
}

// Ce que l'aperçu dit des dates en temps universel (BANQ-Q3).
export function phraseDesDatesUniverselles(d: ReleveInterprete['datesEnTempsUniversel']): string | null {
  if (!d) return null
  return `Dates en temps universel (UTC), ramenées au jour de Paris : ${accorder(d.ramenees, 'opération')}`
    + (d.changeesDeJour > 0 ? `, dont ${d.changeesDeJour} ${forme(d.changeesDeJour, 'change', 'changent')} de jour (une heure tardive en temps universel est déjà le lendemain à Paris).` : ', aucune ne change de jour.')
}

// ── Les soldes de début et de fin de période de la Caisse d'Épargne (BANQ-Q2 (A), 28/11/2026) ──────────────────────────────
// L'export 2020 de la Caisse d'Épargne écrit « Solde en fin de période;;;;montant; » avant l'en-tête et « Solde en début de
// période;;;;montant; » en dernière ligne, sans date ; son préambule dit la période (« Date de début de téléchargement :
// JJ/MM/AAAA;Date de fin de téléchargement : JJ/MM/AAAA », wiki de Gestan, « CYBERBANQUE », panneau « Caisse d'Épargne
// nouveau format 2020 » ; OpenFlyers, « Modèle d'import de relevé bancaire CSV CE avec virgule »). Les mots « début » et
// « fin » disent lequel est lequel, le préambule les date : l'ouverture au matin du premier jour, la clôture au soir du
// dernier. Seulement si les deux lignes et les deux dates sont là, une fois chacune, la ligne réduite à sa phrase et à un
// montant lu par le réglage des montants ; sinon rien, comme hier (le solde de début reste « solde sans date »).
const normaliserTexte = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

interface SoldeDePeriode { ligne: readonly string[]; index: number | null; date: string; libelle: string; montant: number }

function soldesDeLaPeriode(
  donnees: readonly string[][], avantLesDonnees: readonly (readonly string[])[], reglage: ReglageDeLImport,
): { du: string; au: string; debut: SoldeDePeriode; fin: SoldeDePeriode } | null {
  const dates = (mot: 'debut' | 'fin') => avantLesDonnees.flatMap((row) => row.flatMap((c) => {
    const m = normaliserTexte(c).match(new RegExp(`^date de ${mot} de telechargement ?: ?(\\S+)$`))
    return m ? [parseDateBancaire(m[1])] : []
  }))
  const du = dates('debut')
  const au = dates('fin')
  if (du.length !== 1 || au.length !== 1 || !du[0] || !au[0] || du[0] > au[0]) return null
  const lignes = (phrase: string) => [
    ...avantLesDonnees.map((row) => ({ row, index: null as number | null })), ...donnees.map((row, index) => ({ row, index })),
  ].flatMap(({ row, index }) => {
    const pleines = row.map((c) => c.trim()).filter(Boolean)
    if (pleines.length !== 2 || !pleines.some((c) => normaliserTexte(c) === phrase)) return []
    const lecture = montantDeLigne([...row], reglage)
    return 'montant' in lecture ? [{ ligne: row, index, libelle: pleines.find((c) => normaliserTexte(c) === phrase) as string, montant: lecture.montant }] : []
  })
  const debut = lignes('solde en debut de periode')
  const fin = lignes('solde en fin de periode')
  if (debut.length !== 1 || fin.length !== 1) return null
  return { du: du[0], au: au[0], debut: { ...debut[0], date: du[0] }, fin: { ...fin[0], date: au[0] } }
}

// Les lignes du fichier (en-tête retiré), une à une : une opération, un solde, une ligne à trancher, ou une ligne écartée
// avec sa raison — jamais un montant deviné. Une ligne écartée se COMPTE, et l'écran le dit avant comme après l'import.
// `decisions` : ce que le cabinet a tranché des lignes à trancher (`AUCUNE_DECISION` avant tout choix). `avantLesDonnees` : les
// lignes retirées avant les données (`lignesDeDonnees`), le préambule puis l'en-tête — ce qui date les soldes de la Caisse
// d'Épargne (BANQ-Q2) et dit si les dates sont en temps universel (BANQ-Q3) ; `[]` pour un fichier sans en-tête.
// `aujourdhui` : le jour civil de Paris (`aujourdHuiAParis`, AAAA-MM-JJ), lu par l'appelant et jamais ici — au-delà, une
// opération est « date à venir » (IMPORT-FUTUR-Q1 (A)). Sans défaut : un test choisit son jour.
export function interpreterReleve(
  dataRows: readonly string[][], reglage: ReglageDeLImport, decisions: ReadonlyMap<readonly string[], DecisionDeSolde>,
  avantLesDonnees: readonly (readonly string[])[], aujourdhui: string,
): ReleveInterprete {
  const mapping = mappingDuReglage(reglage)
  const indicesSolde = new Set(lignesDeSolde([...dataRows], mapping).map((l) => l.index))
  const genresATrancher = new Map(lignesATrancherSelonLeGenre([...dataRows], mapping).map((l) => [l.index, l.genre]))
  const lignes: LigneInterpretee[] = []
  const operations: OperationDuFichier[] = []
  const soldes: { date: string; montant: number }[] = []
  const soldesNommes: LigneNommee[] = []
  const aTrancher: ReleveInterprete['aTrancher'] = []
  const operationsAVenir: ReleveInterprete['operationsAVenir'] = []
  const compte = new Map<RaisonDEcart, number>()
  const colValeur = reglage.colDateValeur ?? null
  const datesDeValeur: DatesDeValeurDuFichier = { gardees: 0, sans: 0, illisibles: 0, eloignees: 0 }
  const colSolde = reglage.colSolde
  const mailles: MailleDuSolde[] = []
  // L'en-tête est la dernière ligne retirée ; c'est lui seul qui dit le temps universel de la colonne de la date.
  const enTete = avantLesDonnees.length > 0 ? avantLesDonnees[avantLesDonnees.length - 1] : null
  const universelle = enTete !== null && enTeteEnTempsUniversel(enTete[reglage.colDate] ?? '')
  // La date de valeur sous un en-tête « UTC » se ramène au jour de Paris comme la date du mouvement ; sans heure, illisible.
  const valeurUniverselle = colValeur != null && enTete !== null && enTeteEnTempsUniversel(enTete[colValeur] ?? '')
  const datesUniverselles = { ramenees: 0, changeesDeJour: 0 }
  const periode = soldesDeLaPeriode(dataRows, avantLesDonnees, reglage)
  // Les deux soldes de période, retenus comme le fichier les écrit (la fin AVANT le début, à la Caisse d'Épargne), puis rangés le
  // début d'abord (plus bas) : le contrôle les trie par date, et deux soldes du même jour — un relevé d'un seul jour — gardaient
  // l'ordre du fichier, la fin prise pour l'ouverture (répétition en base du 25/12/2026).
  const soldesDePeriode = new Map<{ date: string; montant: number }, 'debut' | 'fin'>()
  const retenirUnSolde = (ligne: readonly string[], date: string, libelle: string, montant: number, rang: 'debut' | 'fin' | null = null) => {
    const solde = { date, montant }
    soldes.push(solde)
    if (rang !== null) soldesDePeriode.set(solde, rang)
    soldesNommes.push({ ligne, date, libelle, montant })
  }
  const rangDe = (p: SoldeDePeriode) => (periode && p === periode.debut ? 'debut' : 'fin')
  // Le solde de période lu AVANT les données (celui de fin, dans le préambule de la Caisse d'Épargne) : il n'est pas une
  // ligne de l'aperçu, mais il se nomme et entre au contrôle.
  if (periode) for (const p of [periode.debut, periode.fin]) if (p.index === null) retenirUnSolde(p.ligne, p.date, p.libelle, p.montant, rangDe(p))
  const ecarter = (index: number, libelle: string, raison: RaisonDEcart) => {
    lignes.push({ index, nature: 'ecartee', libelle, raison })
    compte.set(raison, (compte.get(raison) ?? 0) + 1)
  }
  const soldeDeLaColonne = (row: readonly string[]) => (colSolde === null ? null : parseMontantBancaire((row[colSolde] ?? '').trim()))
  for (const [index, row] of dataRows.entries()) {
    const dePeriode = periode ? [periode.debut, periode.fin].find((p) => p.index === index) : undefined
    if (dePeriode) {
      lignes.push({ index, nature: 'solde', date: dePeriode.date, libelle: dePeriode.libelle, montant: dePeriode.montant })
      retenirUnSolde(row, dePeriode.date, dePeriode.libelle, dePeriode.montant, rangDe(dePeriode))
      mailles.push({ genre: 'solde', date: dePeriode.date, montant: dePeriode.montant })
      continue
    }
    const celluleDate = row[reglage.colDate] ?? ''
    const date = dateDeLaCellule(celluleDate, universelle)
    // Certaines banques laissent la colonne Libellé vide sur une partie des lignes : `libelleDeLigne` reconstitue alors le
    // texte depuis les autres colonnes (hors date et montants) ; le générique ne sert que si rien d'autre ne dit la ligne.
    const libelle = libelleDeLigne(row, mapping) || 'Mouvement bancaire'
    const lecture = montantDeLigne(row, reglage)
    if (!date) {
      // Sans montant non plus, la ligne ne pouvait pas être un mouvement ; avec un montant, elle l'est peut-être, et reste
      // « date illisible » — sauf la ligne qui a la forme d'un solde et ne porte aucune date.
      const raison: RaisonDEcart = 'ecart' in lecture && lecture.ecart === 'absent' ? 'texte seul'
        // Le mot peut être dans la colonne de la date elle-même (« Solde en début de période;;;;2104,33; »), que le libellé
        // reconstitué ne reprend pas.
        : 'montant' in lecture && (aLaFormeDUnSolde(libelle) || aLaFormeDUnSolde(celluleDate))
          && !/\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(celluleDate) ? 'solde sans date'
        : 'date illisible'
      ecarter(index, libelle, raison)
      continue
    }
    if ('ecart' in lecture) {
      // « SOLDE PRECEDENT » dont le montant n'est que dans la colonne du solde courant (IMPORT-Q1) : une ligne de solde, plus
      // une ligne « sans montant » — son montant est le solde du compte, qu'elle date.
      const soldeLu = lecture.ecart === 'absent' && aLaFormeDUnSolde(libelle) ? soldeDeLaColonne(row) : null
      if (soldeLu !== null) {
        lignes.push({ index, nature: 'solde', date, libelle, montant: soldeLu })
        retenirUnSolde(row, date, libelle, soldeLu)
        mailles.push({ genre: 'solde', date, montant: soldeLu })
        continue
      }
      ecarter(index, libelle, lecture.ecart === 'absent' ? 'sans montant' : lecture.ecart === 'illisible' ? 'montant illisible' : 'débit et crédit à la fois')
      continue
    }
    const montant = lecture.montant
    const genre = genresATrancher.get(index)
    const decision = genre !== undefined ? (decisions.get(row) ?? null) : undefined
    if (genre !== undefined && decision !== undefined) aTrancher.push({ ligne: row, date, libelle, montant, genre, decision })
    if (decision === null) {
      lignes.push({ index, nature: 'a trancher', date, libelle, montant })
      continue
    }
    if (decision === 'ignorer') { ecarter(index, libelle, 'ignorée à la main'); continue }
    if (indicesSolde.has(index) || decision === 'solde') {
      lignes.push({ index, nature: 'solde', date, libelle, montant })
      retenirUnSolde(row, date, libelle, montant)
      mailles.push({ genre: 'solde', date, montant })
      continue
    }
    if (montant === 0) { ecarter(index, libelle, 'montant nul'); continue }
    if (dateAVenir(date, aujourdhui)) {
      ecarter(index, libelle, 'date à venir')
      operationsAVenir.push({ date, libelle, montant })
      continue
    }
    if (universelle) {
      datesUniverselles.ramenees++
      if (jourUniversel(celluleDate) !== date) datesUniverselles.changeesDeJour++
    }
    mailles.push({ genre: 'operation', date, montant, solde: soldeDeLaColonne(row) })
    if (colValeur == null) {
      lignes.push({ index, nature: 'operation', date, libelle, montant })
      operations.push({ date, libelle, montant, brut: row.join(' | ') })
      continue
    }
    // La date de valeur, lue comme la date d'opération et jamais devinée : vide, il n'y en a pas ; illisible ou trop loin
    // de la date d'opération, elle s'écarte et se compte, et le mouvement s'importe sans elle.
    const brutValeur = row[colValeur] ?? ''
    const ramenee = valeurUniverselle && brutValeur.trim() ? dateUniverselleAuJourDeParis(brutValeur) : null
    const valeur: LectureDeLaDateDeValeur = !valeurUniverselle || !brutValeur.trim() ? lireDateDeValeur(brutValeur, date)
      : ramenee === null ? { ecart: 'illisible' } : lireDateDeValeur(ramenee, date)
    if (valeur === null) datesDeValeur.sans++
    else if ('date' in valeur) datesDeValeur.gardees++
    else if (valeur.ecart === 'illisible') datesDeValeur.illisibles++
    else datesDeValeur.eloignees++
    lignes.push({ index, nature: 'operation', date, libelle, montant, valeur })
    operations.push({ date, libelle, montant, brut: row.join(' | '), dateValeur: valeur && 'date' in valeur ? valeur.date : null })
  }
  const ecartees = ORDRE_DES_RAISONS.filter((r) => compte.has(r)).map((raison) => ({ raison, nombre: compte.get(raison)! }))
  // Les lignes écartées qui pouvaient être des mouvements : leur montant manquerait à l'arithmétique du solde courant.
  // Une opération datée à venir aussi : la colonne du solde courant compte son montant (IMPORT-FUTUR-Q1).
  const ecarteesQuiComptent = (['date illisible', 'montant illisible', 'débit et crédit à la fois', 'date à venir'] as const)
    .reduce((n, r) => n + (compte.get(r) ?? 0), 0)
  const soldeCourant = colSolde === null ? undefined : suivreLeSoldeCourant(mailles, ecarteesQuiComptent)
  // Le début de période avant la fin, à leur place dans les soldes ; les autres soldes ne bougent pas.
  const places = soldes.flatMap((x, i) => (soldesDePeriode.has(x) ? [i] : []))
  const ranges = places.map((i) => soldes[i]).sort((a, b) => (soldesDePeriode.get(a) === 'debut' ? 0 : 1) - (soldesDePeriode.get(b) === 'debut' ? 0 : 1))
  places.forEach((i, k) => { soldes[i] = ranges[k] })
  const auJour = soldesAuJourDeLImport(soldeCourant?.etat === 'suit' ? [soldeCourant.ouverture, soldeCourant.cloture] : soldes, aujourdhui)
  const soldesDuControle = auJour.soldes
  const soldesAuJour = { ramene: auJour.ramene, sansControle: auJour.sansControle }
  return {
    lignes, operations, soldes, soldesNommes, aTrancher, ecartees, operationsAVenir, soldesDuControle, soldesAuJour,
    ...(colValeur == null ? {} : { datesDeValeur }),
    ...(soldeCourant ? { soldeCourant } : {}),
    ...(periode ? { periodeDuPreambule: { du: periode.du, au: periode.au } } : {}),
    ...(universelle ? { datesEnTempsUniversel: datesUniverselles } : {}),
  }
}

// Le refus d'un fichier qui porte un second tableau sous son propre en-tête (`enTetesSuivants`, 28/11/2026) : les opérations
// d'un autre compte, ou d'une carte, entreraient au relevé de ce compte. Comme un OFX à deux comptes (`releveOfxQif.ts`),
// rien ne se devine : le cabinet exporte un compte à la fois. `donnees` : les lignes après l'en-tête (`lignesDeDonnees`).
export function refusDesTableauxSuivants(donnees: readonly (readonly string[])[]): string | null {
  const suivants = enTetesSuivants(donnees)
  if (suivants.length === 0) return null
  const ligne = donnees[suivants[0]].map((c) => c.trim()).filter(Boolean).join(' ; ')
  return `Le fichier porte un second tableau, sous son propre en-tête (« ${ligne.length > 60 ? `${ligne.slice(0, 60)}…` : ligne} ») : `
    + 'les opérations d’un autre compte ou d’une carte entreraient au relevé de ce compte. Exportez un compte à la fois.'
}

// Le refus de l'import tant qu'une ligne à trancher ne l'est pas, dit avant le clic : celles qui disent « solde », puis
// celles qui ont la forme d'un total (IMPORT-TOTAL-Q1 (A)).
export function refusDesLignesATrancher(aTrancher: ReleveInterprete['aTrancher']): string | null {
  const restent = (genre: GenreATrancher) => aTrancher.filter((l) => l.genre === genre && l.decision === null).length
  const soldes = restent('solde')
  const totaux = restent('total')
  const phrases: string[] = []
  if (soldes > 0) {
    phrases.push(`${soldes === 1 ? 'Une ligne dit' : `${soldes} lignes disent`} « solde » sans en avoir la forme : `
      + 'dites pour chacune si c’est un solde ou une opération avant d’importer. Prise pour un solde, une recette disparaîtrait ; '
      + 'prise pour une opération, le solde du compte entrerait comme un mouvement.')
  }
  if (totaux > 0) {
    phrases.push(`${totaux === 1 ? 'Une ligne a' : `${totaux} lignes ont`} la forme d’un total : `
      + 'dites pour chacune si c’est un mouvement, un solde, ou une ligne à ignorer avant d’importer. Prise pour un mouvement, '
      + 'la somme des opérations entrerait une seconde fois au relevé.')
  }
  return phrases.length === 0 ? null : phrases.join(' ')
}

// Une opération datée après le jour civil de Paris de l'appelant (`aujourdHuiAParis`) ne s'importe pas (IMPORT-FUTUR-Q1 (A)).
// La règle d'un CSV, d'un OFX ou d'un QIF (`interpreterReleve`) et celle d'un PDF (`operationsDuPdf`, IMPORT-FUTUR-PDF (A)) :
// écrite ici seulement.
export function dateAVenir(date: string, aujourdhui: string): boolean {
  return date > aujourdhui
}

// Ce que l'aperçu dit, avant le clic, des opérations datées à venir (IMPORT-FUTUR-Q1 (A)) : écartées, et pourquoi. Le même
// objet pour un CSV, un OFX, un QIF (`interpreterReleve`) et un PDF (`operationsDuPdf`, IMPORT-FUTUR-PDF (A)).
export function phraseDesDatesAVenir(r: Pick<ReleveInterprete, 'operationsAVenir'>, aujourdhui: string): string | null {
  const nombre = r.operationsAVenir.length
  if (nombre === 0) return null
  return `${accorderLeGroupe(nombre, 'opération[s] datée[s]')} après aujourd’hui (${formatDate(aujourdhui)}) : `
    + `${forme(nombre, 'elle ne s’importe pas', 'elles ne s’importent pas')}. Une opération en attente de la banque reviendra à l’import `
    + 'suivant, sa date passée ; une date mal lue (« 01/01/69 » lu 2069) se corrige dans le fichier.'
}

// ── Le contrôle de solde d'un fichier dont une opération est datée à venir (IMPORT-FUTUR-Q1 (A), 14/12/2026) ──────────────
// L'opération écartée n'entre ni au relevé ni au contrôle : le contrôle porte sur ce qui s'importe, et rien d'autre — l'y
// ajouter dirait « cohérent » un relevé auquel il manque, en base, ce mouvement. C'est le côté FERMÉ : quand le solde de
// clôture du fichier compte déjà l'opération à venir (une banque qui arrête son solde après une opération en attente), le
// relevé ne boucle pas, et son contrôle se garde « ne boucle pas » ; l'import ne se refuse pas pour autant (un relevé qui ne
// boucle pas s'importe et le dit, comme hier). L'écart, lui, ne doit pas se lire « il manque des opérations dans le
// fichier » : la phrase le dit avant le clic et après l'import, et donne le remède — réimporter le MÊME fichier, sa date
// passée : le dédoublonnage n'importe que l'opération devenue passée, et le contrôle du fichier, refait sur toutes ses
// opérations, remplace l'ancien (`controles_releves_bancaires`, une ligne par dossier et par nom de fichier). Rien à dire
// quand le relevé boucle sans elles (le solde de clôture ne les compte pas), ni quand il ne boucle pas même avec elles (la
// phrase du relevé qui ne boucle pas suffit), ni sans les deux soldes d'un contrôle.
// Les opérations n'ont à porter que leur montant : celles d'un PDF (`operationsDuPdf`, IMPORT-FUTUR-PDF (A)) n'ont pas de `brut`.
export function phraseDuControleSansLesDatesAVenir(
  r: Pick<ReleveInterprete, 'soldesDuControle' | 'operationsAVenir'> & { operations: { montant: number }[] },
): string | null {
  const n = r.operationsAVenir.length
  if (n === 0) return null
  const sans = controlerSolde(r.soldesDuControle, r.operations)
  if (!sans || sans.coherent) return null
  const avec = controlerSolde(r.soldesDuControle, [...r.operations, ...r.operationsAVenir])
  if (!avec?.coherent) return null
  const noms = r.operationsAVenir.map((o) => `le ${formatDate(o.date)}, « ${o.libelle} », ${formatMoney(o.montant)}`).join(' ; ')
  return `Le solde de clôture du fichier compte déjà ${forme(n, 'l’opération datée', `les ${n} opérations datées`)} après aujourd’hui `
    + `(${noms}) : sans ${forme(n, 'elle', 'elles')}, le relevé ne boucle pas, et son contrôle sera gardé « ne boucle pas » — jamais `
    + `« cohérent » pour ${forme(n, 'une opération qui n’est', 'des opérations qui ne sont')} pas au relevé. L’import n’est pas refusé. `
    + `Une fois ${forme(n, 'sa', 'leur')} date passée, réimportez ce fichier sous le même nom : ${forme(n, 'elle seule s’importera', 'elles seules s’importeront')}, `
    + 'et son contrôle, refait, remplacera celui-ci.'
}

// « 3 ignorée(s) (1 date illisible, 2 montant illisible) », ou rien.
export function phraseDesEcartees(ecartees: ReleveInterprete['ecartees']): string | null {
  const total = ecartees.reduce((s, e) => s + e.nombre, 0)
  if (total === 0) return null
  return `${accorderLeGroupe(total, 'ignorée[s]')} (${ecartees.map((e) => `${e.nombre} ${e.raison}`).join(', ')})`
}

// Ce que l'aperçu dit d'un sens qui ne se vérifie pas : en montant signé, un relevé sans aucun débit est presque toujours un
// export à deux colonnes lu comme une seule — chaque débit entrerait comme un encaissement.
export function douteDuSens(r: Pick<ReglageDeLImport, 'format'>, operations: readonly { montant: number }[]): string | null {
  if (r.format !== 'signe' || operations.length < 3 || operations.some((o) => o.montant < 0)) return null
  return `Aucun débit parmi les ${operations.length} opérations lues : si la banque écrit ses débits en positif dans une colonne à `
    + 'part, choisissez « Deux colonnes (Débit / Crédit séparées) » — sinon chaque débit entrerait comme un encaissement.'
}

// ── Le dédoublonnage ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Deux mouvements sont « le même » quand ils ont même date, même libellé et même montant au centime.
export interface MouvementSigne { date: string; libelle: string; montant: number }

export function signatureMouvement(l: MouvementSigne): string {
  return `${l.date}|${l.libelle}|${l.montant.toFixed(2)}`
}

// Par MULTIPLICITÉ : une signature présente n fois dans le fichier et m fois au relevé en base fait importer n − m lignes
// (aucune si m ≥ n), jamais dédoublonnée à l'intérieur du fichier. Deux passages à la même pharmacie le même jour pour le
// même montant sont deux opérations ; l'ancienne règle prenait la seconde pour un doublon de la première, et le contrôle de
// solde, qui somme toutes les lignes du fichier, enregistrait cohérent un relevé auquel il manquait ce montant. Un relevé
// redéposé, lui, retrouve en base chacune de ses lignes autant de fois qu'il les porte : rien ne s'importe deux fois.
export function partagerParMultiplicite<T extends MouvementSigne>(
  fichier: readonly T[], existantes: readonly MouvementSigne[],
): { nouvelles: T[]; dejaPresentes: number } {
  const enBase = new Map<string, number>()
  for (const l of existantes) {
    const s = signatureMouvement(l)
    enBase.set(s, (enBase.get(s) ?? 0) + 1)
  }
  const nouvelles: T[] = []
  let dejaPresentes = 0
  for (const l of fichier) {
    const s = signatureMouvement(l)
    const reste = enBase.get(s) ?? 0
    if (reste > 0) { enBase.set(s, reste - 1); dejaPresentes++; continue }
    nouvelles.push(l)
  }
  return { nouvelles, dejaPresentes }
}

// ── Les lignes d'un relevé PDF ───────────────────────────────────────────────────────────────────────────────────────────
// L'aperçu PDF se corrige à la main : un montant effacé y devient 0, une date effacée une chaîne vide. Une opération nulle
// n'est pas un mouvement, une date absente ne s'écrit pas : elles s'écartent et se COMPTENT, comme dans un CSV. Les lignes
// cochées « solde » ne s'importent pas et servent au contrôle. Une opération datée à venir s'écarte et se compte par la règle
// du CSV (`dateAVenir`, IMPORT-FUTUR-PDF (A)), dans le même ordre (après le montant nul) : `operationsAVenir` a la forme de
// celle d'`interpreterReleve`, que `phraseDesDatesAVenir` et `phraseDuControleSansLesDatesAVenir` lisent telles quelles, avec
// `soldes` pour `soldesDuControle`. `aujourdhui` : le jour civil de Paris, lu par l'appelant, sans défaut.
// `soldesDuControle` : les lignes de solde, celle de clôture datée après aujourd'hui ramenée au jour de l'import, comme d'un CSV
// (IMPORT-FUTUR-Q2 (A)) ; `soldes` les garde telles que cochées, pour les compter.
// `illisibles` : les lignes au montant illisible (`montantIllisible`, R1-colle) dont le montant n'a pas été saisi dans l'aperçu,
// comptées à part et hors du contrôle, même cochées « solde » — un solde de zéro fausserait le contrôle.
export function operationsDuPdf<T extends MouvementSigne & { estSolde?: boolean; montantIllisible?: boolean }>(lignes: readonly T[], aujourdhui: string): {
  operations: T[]; soldes: { date: string; montant: number }[]; nulles: number; sansDate: number; illisibles: number
  operationsAVenir: ReleveInterprete['operationsAVenir']
  soldesDuControle: { date: string; montant: number }[]; soldesAuJour: ReleveInterprete['soldesAuJour']
} {
  const operations: T[] = []
  const soldes: { date: string; montant: number }[] = []
  const operationsAVenir: ReleveInterprete['operationsAVenir'] = []
  let nulles = 0
  let sansDate = 0
  let illisibles = 0
  for (const l of lignes) {
    if (l.montantIllisible && (l.montant === 0 || !Number.isFinite(l.montant))) { illisibles++; continue }
    if (l.estSolde) { soldes.push({ date: l.date, montant: l.montant }); continue }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(l.date)) { sansDate++; continue }
    if (!Number.isFinite(l.montant) || l.montant === 0) { nulles++; continue }
    if (dateAVenir(l.date, aujourdhui)) { operationsAVenir.push({ date: l.date, libelle: l.libelle, montant: l.montant }); continue }
    operations.push(l)
  }
  const auJour = soldesAuJourDeLImport(soldes, aujourdhui)
  return {
    operations, soldes, nulles, sansDate, illisibles, operationsAVenir,
    soldesDuControle: auJour.soldes, soldesAuJour: { ramene: auJour.ramene, sansControle: auJour.sansControle },
  }
}

// Ce que l'aperçu d'un relevé PDF dit des lignes au montant illisible (R1-colle) encore sans montant saisi : chacune par sa date
// et le texte imprimé, le remède, et l'effet sur le contrôle du relevé. Nulle quand il n'y en a pas.
export function phraseDesMontantsIllisiblesDuPdf(lignes: readonly { date: string; libelle: string; montant: number; montantIllisible?: boolean }[]): string | null {
  const illisibles = lignes.filter((l) => l.montantIllisible && (l.montant === 0 || !Number.isFinite(l.montant)))
  const n = illisibles.length
  if (n === 0) return null
  const dites = illisibles.slice(0, 5).map((l) => `${formatDate(l.date)} — « ${l.libelle} »`)
  const reste = n - dites.length
  return `${accorderLeGroupe(n, 'ligne[s] datée[s]')} dont le montant ne se lit pas, et qu’aucune lecture ne devine : ${dites.join(' ; ')}`
    + `${reste > 0 ? ` ; et ${accorder(reste, 'autre')}` : ''}. Saisissez le montant à la main dans le tableau, ou retirez la ligne : `
    + `tant qu’il manque, ${formeDuGroupe(n, '[elle|elles] ne s’importe[nt]')} pas, et le contrôle du relevé ${formeDuGroupe(n, '[la|les]')} voit manquer.`
}

// ── Le recouvrement d'une période déjà importée ──────────────────────────────────────────────────────────────────────────
// Le dédoublonnage ne reconnaît que les mêmes date, libellé et montant : le même mois importé une fois en PDF puis en CSV
// (deux libellés pour chaque mouvement), ou récupéré par la connexion bancaire puis importé, entrerait deux fois. Le relevé
// déjà en base dit, fichier par fichier, quelle période il couvre — un relevé importé laisse toujours ses lignes, là où un
// contrôle de solde (`controles_releves_bancaires`) n'existe que pour un fichier qui porte ses deux soldes. Recouvrir une
// période se dit avant l'import et se confirme, sans se refuser : un fichier qui complète un import partiel est légitime.
export interface Recouvrement {
  // Le fichier d'origine des mouvements recouverts ; `null` : des mouvements sans fichier (connexion bancaire, import
  // ancien).
  source: string | null
  du: string
  au: string
  mouvements: number
}

// Les fichiers du relevé dont la période recouvre celle des mouvements à importer, bornes COMPRISES : janvier importé en
// PDF (du 02/01 au 31/01) puis un CSV du 31/01 au 28/02 partagent le 31 janvier, et les mouvements de ce jour entreraient
// deux fois. Les dates comparées sont celles des opérations seules (jamais des soldes) ; `dates` ne porte que les
// mouvements qui restent à importer APRÈS le dédoublonnage — un relevé redéposé tel quel ne recouvre donc rien. Le même nom
// de fichier ne protège de rien : le dédoublonnage dépend du libellé, qu'un autre réglage des colonnes reconstitue
// autrement, et ses mouvements entreraient deux fois.
export function recouvrements(
  dates: readonly string[], existantes: readonly { date: string; source_fichier: string | null }[],
): Recouvrement[] {
  if (dates.length === 0) return []
  const du = dates.reduce((a, b) => (b < a ? b : a))
  const au = dates.reduce((a, b) => (b > a ? b : a))
  const parSource = new Map<string | null, Recouvrement>()
  for (const l of existantes) {
    const g = parSource.get(l.source_fichier)
    if (!g) parSource.set(l.source_fichier, { source: l.source_fichier, du: l.date, au: l.date, mouvements: 1 })
    else {
      g.mouvements++
      if (l.date < g.du) g.du = l.date
      if (l.date > g.au) g.au = l.date
    }
  }
  return [...parSource.values()]
    .filter((g) => du <= g.au && au >= g.du)
    .sort((a, b) => a.du.localeCompare(b.du) || (a.source ?? '').localeCompare(b.source ?? ''))
}

// `jumeaux` : les jumeaux à l'import (lib/jumeauxALImport.ts, `JUMEAUX_A_L_IMPORT_PREVUS`, levé le 20/12/2026 sur JUMEAUX-Q1 (A)),
// que l'appelant passe — un paramètre sans défaut plutôt qu'une lecture du drapeau ici : lib/jumeauxALImport.ts lit ce module, et
// le lire d'ici ferait un cycle. Levés, l'aperçu liste sous une case l'opération au jour et au montant d'un mouvement déjà au
// relevé sous un autre libellé : « ses mouvements entreraient deux fois » ne vaut plus que pour ce qui n'y est pas (un autre format
// qui date autrement, une case cochée). Baissés, la phrase d'hier, à l'octet.
export function phraseDesRecouvrements(liste: readonly Recouvrement[], jumeaux: boolean): string | null {
  if (liste.length === 0) return null
  const noms = liste.map((r) => `${r.source === null ? 'des mouvements sans fichier d’origine (connexion bancaire, import ancien)' : `« ${r.source} »`}`
    + ` — ${accorder(r.mouvements, 'mouvement')} du ${formatDate(r.du)} au ${formatDate(r.au)}`)
  return `La période de ce relevé recouvre celle d’un relevé déjà importé : ${noms.join(' ; ')}. Si c’est le même relevé sous un `
    + (jumeaux
      ? 'autre format (PDF puis CSV, par exemple), le dédoublonnage n’écarte que les mêmes date, libellé et montant ; une opération au '
        + 'jour et au montant d’un mouvement déjà au relevé, sous un autre libellé, est listée sous une case ; toute autre — datée '
        + 'autrement par ce format — entrerait deux fois, '
      : 'autre format (PDF puis CSV, par exemple), ses mouvements entreraient deux fois : le dédoublonnage ne reconnaît que les '
        + 'mêmes date, libellé et montant, ')
    // REL-BQ1-Q10 (A), tranchée le 20/12/2026, drapeau levé (lib/remedeDuReleve.ts) : levé, un mouvement entré deux fois se retire, mais seulement
    // depuis la carte d'un relevé contrôlé qui ne tient plus. Baissé, la phrase d'hier, à l'octet.
    + (REMEDE_DU_RELEVE_PREVU
      ? 'et un mouvement entré deux fois ne se retire ensuite que depuis la carte d’un relevé contrôlé qui ne tient plus.'
      : 'et aucun écran ne retire un mouvement importé.')
}

// ── La dernière ligne peut-être tronquée (IMPREL-Q2 (A), 02/12/2026) ─────────────────────────────────────────────────────
// Un fichier coupé en route (un téléchargement interrompu, une copie partielle) perd sa fin : la dernière ligne s'arrête au
// milieu de son montant, « -12 » pour « -12,50 », et se lit comme un montant juste. Rien ne le prouve, mais trois indices
// ensemble le font craindre : le fichier ne finit pas par une fin de ligne (`finSansRetour`, lu sur le texte décodé), aucun
// contrôle de solde ne le rattraperait (moins de deux soldes pour `controlerSolde`), et le montant de la dernière opération
// est le seul sans décimales parmi au moins trois. L'écran le dit, l'import ne se refuse pas : un relevé peut honnêtement
// finir par un montant rond.
function aDesDecimales(cellule: string): boolean {
  // Le signe, la devise ou un espace qui suivent le nombre ne comptent pas ; « 1.234 » (trois chiffres) est un millier.
  return /[.,]\d{1,2}$/.test(cellule.trim().replace(/[^\d]+$/, ''))
}

function celluleDuMontant(row: readonly string[], r: ReglageDesMontants): string {
  if (r.format === 'signe') return (row[r.colMontant] ?? '').trim()
  const debit = (row[r.colDebit] ?? '').trim()
  // La cellule qui porte le montant : celle qui n'est ni vide ni un zéro de remplissage.
  if (debit && parseMontantBancaire(debit) !== 0) return debit
  return (row[r.colCredit] ?? '').trim()
}

export function douteDeLaDerniereLigne(
  dataRows: readonly (readonly string[])[], reglage: ReglageDesMontants,
  releve: Pick<ReleveInterprete, 'lignes' | 'soldesDuControle'>, finSansRetour: boolean,
): string | null {
  if (!finSansRetour || releve.soldesDuControle.length >= 2) return null
  const operations = releve.lignes.filter((l) => l.nature === 'operation')
  if (operations.length < 3) return null
  const derniere = operations[operations.length - 1]
  if (derniere.nature === 'ecartee') return null
  // La dernière opération doit être la dernière ligne remplie du fichier : c'est elle seule qu'une coupure aurait atteinte.
  const derniereRemplie = dataRows.reduce((d, row, i) => (row.some((c) => c.trim() !== '') ? i : d), -1)
  if (derniere.index !== derniereRemplie) return null
  const cellules = operations.map((l) => celluleDuMontant(dataRows[l.index] ?? [], reglage))
  if (aDesDecimales(cellules[cellules.length - 1])) return null
  if (!cellules.slice(0, -1).every(aDesDecimales)) return null
  return `La dernière ligne (« ${derniere.libelle} », ${formatMoney(derniere.montant)}) est la seule dont le montant n’a pas de `
    + 'décimales, et le fichier ne finit pas par une fin de ligne : il a peut-être été coupé en route, et aucun solde du fichier '
    + 'ne permet de le contrôler. Vérifiez ce montant sur le relevé de la banque avant d’importer.'
}
