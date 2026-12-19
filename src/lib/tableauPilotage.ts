import type { EcritureBrouillon } from './types'
import type { OuvertureBanque } from './planTresorerie'
import { nomDuMois } from './exportParPeriode'
import { formatMoney } from './format'

export interface MoisPilotage {
  mois: string // 'YYYY-MM'
  encaissements: number
  decaissements: number
  /** Un mois sans écriture au compte de la banque, entre deux qui en ont (STATS-MOIS-Q1) : montré « non couvert », sans barre. */
  nonCouvert?: true
}

// UN MOIS SANS ÉCRITURE DE BANQUE N'EST PLUS SAUTÉ (STATS-MOIS-Q1 (A), réponse du cabinet du 14/12/2026) : la tendance reliait
// les mois voisins comme si rien ne manquait. Comme dans « Mon année », le mois se montre non couvert et la courbe se coupe.
// Les mois du calendrier, du premier au dernier de la série, chacun une fois ; rien entre eux d'inventé.

/** Le mois civil qui précède `mois` ('YYYY-MM'). */
function moisPrecedent(mois: string): string {
  const annee = Number(mois.slice(0, 4))
  const m = Number(mois.slice(5, 7))
  return m === 1 ? `${annee - 1}-12` : `${annee}-${String(m - 1).padStart(2, '0')}`
}

/**
 * Les `nb` derniers mois civils jusqu'à `dernier`, sans remonter avant `premier`, dans l'ordre chronologique. Parcourus à
 * rebours depuis la fin : une écriture égarée des années plus tôt n'allonge pas la boucle.
 */
function derniersMois(premier: string, dernier: string, nb: number): string[] {
  const tous: string[] = []
  for (let m = dernier; m >= premier && tous.length < nb; m = moisPrecedent(m)) tous.push(m)
  return tous.reverse()
}

/**
 * Les soldes de fin de mois avec leurs mois manquants, à `null` (la courbe s'y coupe), les `nbMois` derniers. Un mois sans
 * écriture n'a pas de solde affirmé ici : la série ne le dit pas égal au précédent.
 */
export function soldesAvecLesMoisNonCouverts(
  soldes: readonly { mois: string; solde: number }[], nbMois: number,
): { mois: string; solde: number | null }[] {
  if (soldes.length === 0) return []
  const parMois = new Map(soldes.map((s) => [s.mois, s.solde]))
  return derniersMois(soldes[0].mois, soldes[soldes.length - 1].mois, nbMois)
    .map((mois) => ({ mois, solde: parMois.get(mois) ?? null }))
}

// Encaissements/décaissements mensuels réels du compte banque (512), pour le tableau de pilotage de
// l'onglet Balance des comptes (voir StatistiquesTab) — même source que la trésorerie affichée dans
// Financement, juste regroupée mois par mois plutôt qu'en un solde unique. Volontairement indépendant
// de l'exercice sélectionné en en-tête (voir AnneeContext) : une tendance récente reste utile même en
// consultant une année passée, comme le plan de trésorerie de Financement.
// Solde du compte banque (512) à la fin de chacun des N derniers mois d'activité, dans l'ordre
// chronologique — alimente la tuile de trésorerie de la Vue d'ensemble (voir ChecklistTab).
//
// SANS ouverture, c'est un solde cumulé depuis la première écriture du brouillon, donc RELATIF (pas le
// solde réel du compte, que seul le relevé connaît) : la pente compte, pas le niveau. AVEC des
// à-nouveaux (voir lib/aNouveaux.ts), le niveau devient réel : la série part du solde repris, et les
// écritures antérieures à l'ouverture en sont écartées — elles y sont déjà. C'est la règle de
// `soldeBanqueADate` (lib/planTresorerie.ts), écriture du jour de l'ouverture comprise : sans elle, la
// tuile de la Vue d'ensemble comptait l'ouverture pour rien et passait au ROUGE sur un dossier repris
// dont la trésorerie, dans Financement, est positive.
//
// L'ouverture est un paramètre OBLIGATOIRE, nul quand le dossier n'en a pas : un appelant qui
// l'oublierait retomberait sur l'ancien calcul sans que rien ne le dise.
//
// La banque est celle du PLAN du dossier (ligne 43, conception § 2.4), paramètre obligatoire, comme dans
// `calculerEvolutionMensuelle` : sous un plan qui la tient ailleurs qu'au compte par défaut, la série serait vide. ET LE
// 512 PROPRE DE CHAQUE COMPTE BANCAIRE (MCB5, quatrième partie) : `banque` est l'ensemble des comptes de la banque du
// dossier (`banqueDesLecteurs`, lib/banqueDuMouvement.ts), le rôle seul drapeau baissé — la série d'hier. La trésorerie du
// dossier est la somme de ses comptes ; un virement interne y passe au 580 des deux côtés, et ne la change pas. Des comptes
// qui ne se savent pas n'ont pas de série : l'appelant ne la calcule pas (il la dirait fausse en taisant un compte).
export function soldesFinDeMois(
  ecritures: EcritureBrouillon[],
  nbMois: number,
  ouverture: OuvertureBanque | null,
  banque: ReadonlySet<string>,
): { mois: string; solde: number }[] {
  // En centimes : un cumul de flottants dérive sur une longue série.
  const parMois = new Map<string, number>()
  const ajouter = (mois: string, centimes: number) => parMois.set(mois, (parMois.get(mois) ?? 0) + centimes)
  for (const e of ecritures) {
    if (!banque.has(e.compte)) continue
    if (ouverture && e.date < ouverture.date) continue
    ajouter(e.date.slice(0, 7), (e.sens === 'debit' ? 1 : -1) * Math.round(e.montant * 100))
  }
  // Le mois de l'ouverture existe même sans écriture : un dossier qu'on vient d'ouvrir a un solde.
  if (ouverture) ajouter(ouverture.date.slice(0, 7), Math.round(ouverture.solde * 100))
  let cumul = 0
  const cumules = [...parMois.keys()].sort().map((mois) => {
    cumul += parMois.get(mois) ?? 0
    return { mois, solde: cumul / 100 }
  })
  return cumules.slice(-nbMois)
}

// LA VARIATION DE LA TUILE « TRÉSORERIE (BROUILLON) » NOMME SON MOIS (parcours du cabinet rejoué au 15/01/2027, 19/12/2026) : elle
// compare les deux derniers soldes de `soldesFinDeMois`, ceux des deux derniers mois qui ont une écriture de banque — en janvier,
// ceux d'un relevé de septembre resté le dernier importé. « −4 446,70 € sur le mois » se lisait alors comme janvier, le mois du
// jour ; le mois du dernier solde se dit donc en toutes lettres. Nul sans deux soldes, comme la tuile qui n'en dit rien.
export function variationDuDernierMois(soldes: readonly { mois: string; solde: number }[]): { texte: string; positif: boolean } | null {
  if (soldes.length < 2) return null
  const dernier = soldes[soldes.length - 1]
  // En centimes, comme les soldes : une différence de flottants dirait « −0,00 € ».
  const centimes = Math.round(dernier.solde * 100) - Math.round(soldes[soldes.length - 2].solde * 100)
  return {
    texte: `${centimes >= 0 ? '+' : '−'}${formatMoney(Math.abs(centimes) / 100)} sur ${nomDuMois(dernier.mois)}`,
    positif: centimes >= 0,
  }
}

// La banque, l'ensemble de ses comptes, comme pour `soldesFinDeMois`. Un virement interne entre deux comptes y paraît une
// fois en encaissement, une fois en décaissement (chaque jambe passe par le 580) : la tendance reste juste en solde.
export function calculerEvolutionMensuelle(ecritures: EcritureBrouillon[], nbMois: number, banque: ReadonlySet<string>): MoisPilotage[] {
  const lignesBanque = ecritures.filter((e) => banque.has(e.compte))
  const parMois = new Map<string, { encaissements: number; decaissements: number }>()
  for (const l of lignesBanque) {
    const mois = l.date.slice(0, 7)
    const cur = parMois.get(mois) ?? { encaissements: 0, decaissements: 0 }
    if (l.sens === 'debit') cur.encaissements += l.montant
    else cur.decaissements += l.montant
    parMois.set(mois, cur)
  }
  const moisTries = [...parMois.keys()].sort()
  if (moisTries.length === 0) return []
  // Les mois sans écriture entre deux qui en ont : non couverts, jamais sautés (STATS-MOIS-Q1).
  return derniersMois(moisTries[0], moisTries[moisTries.length - 1], nbMois).map((mois): MoisPilotage => {
    const valeurs = parMois.get(mois)
    if (!valeurs) return { mois, encaissements: 0, decaissements: 0, nonCouvert: true }
    return {
      mois,
      encaissements: Math.round(valeurs.encaissements * 100) / 100,
      decaissements: Math.round(valeurs.decaissements * 100) / 100,
    }
  })
}
