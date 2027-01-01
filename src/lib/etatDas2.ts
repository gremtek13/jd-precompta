// L'ÉTAT PRÉPARATOIRE DE LA DÉCLARATION DES HONORAIRES VERSÉS (DAS2 ; référentiel BNC-065, CHG-026, GRP-049 à GRP-056 ;
// comparaison-1-bnc.txt, rang 08). Un praticien qui verse des honoraires, des rétrocessions ou des commissions à des personnes
// qui ne sont pas ses salariés — un remplaçant, un confrère, un expert-comptable, un avocat — les déclare chaque année, par
// bénéficiaire, au-delà d'un seuil (CGI, art. 240). L'application remplit la case AC de la 2035 ; elle ne produisait rien pour
// la DAS2. Ce module en tire un ÉTAT que le cabinet recopie : jamais le dépôt, qui se fait sur impots.gouv.fr (espace
// professionnel, service « Tiers déclarants »), rien d'écrit en base.
//
// Sources publiques (lues le 04/12/2026) :
//   [B140] BOI-BIC-DECLA-30-70-20 (version du 12/02/2025, 8661-PGP) § 140 : « À compter des revenus 2024 déclarés en 2025,
//          seules sont portées sur la déclaration les sommes supérieures à 2 400 € versées par an pour un même bénéficiaire.
//          Remarque : Antérieurement, le seuil de déclaration était de 1 200 € » ;
//   [B160] même texte, § 160 : « Ne sont à déclarer que les sommes effectivement mises à la disposition du bénéficiaire au
//          cours de l'année civile » — la date du PAIEMENT, la règle de la 2035 (lib/rattachement.ts) ;
//   [B380] § 380 : la déclaration mentionne les nom, prénoms, profession ou qualité et adresse des bénéficiaires, et le montant
//          des sommes versées à chacun, par catégorie ;
//   [B400] § 400 : souscrite « dans le courant du mois de janvier de l'année suivant celle où les rémunérations ont été
//          payées » ; par la DSN (CSS, art. L. 133-5-3), « par tolérance administrative jusqu'à la déclaration sociale nominative
//          déposée durant le mois d'avril de l'année suivant le paiement des rémunérations » ; hors DSN, « par dérogation, en même
//          temps que la déclaration de résultats » ; non tenu d'une déclaration de résultat, « au plus tard le deuxième jour
//          ouvré suivant le 1er mai de l'année suivant celle du versement des sommes » (relu le 04/12/2026 ; la condition de
//          l'échéance du calendrier le dit, `echeancesDeLaDas2`) ;
//   [DAS2] formulaire DAS2-T-SD n° 10144*30 (revenus 2025, impots.gouv.fr) : « MONTANT DES SOMMES VERSÉES (toutes taxes
//          comprises) » ; « Lorsque les bénéficiaires ne sont pas soumis à la TVA, les sommes sont déclarées nettes de taxe » ;
//          zone 3, la profession complétée du N° SIRET s'il est connu ; « N'indiquez que les sommes supérieures à 2 400 euros
//          par an et par bénéficiaire (BOI-BIC-DECLA-30-70-20, § 140) ».
//
// LES CHOIX, dits ici et à l'écran :
//   - la somme d'un bénéficiaire est le TTC VERSÉ dans l'année : la part payée de chaque pièce, à la date de chaque paiement, par
//     la règle de la 2035 (`centimesParDateSelon` sur `paiementsDesPieces`), jamais une seconde règle ; le TTC et non le
//     montant retenu (HT d'un assujetti), parce que le formulaire dit « toutes taxes comprises » [DAS2] ;
//   - la part d'une pièce que rien ne paie (« sans paiement connu ») n'est PAS une somme versée [B160] : comptée à part, jamais
//     additionnée — là où la 2035 la date à sa facture par supposition ;
//   - ce que la 2035 compte sous ces postes SANS pièce (das2#1, relecture adverse du 01/01/2027 : l'état ne lisait que les pièces, et
//     Clôture disait « rien à déclarer » devant douze virements au remplaçant classés sur le relevé, que la 2035 portait en AC) : un
//     débit du relevé affecté ou ventilé sous une de ces catégories (`partsDuReleve`, à la date du mouvement, le TTC du relevé), une
//     ligne d'écriture libre de l'expert-comptable sous un de ces postes (`lignesDeResultatLibres`, à sa date, l'extourne comprise).
//     Comptés au total, dits à part, « bénéficiaire à identifier » : le libellé de la banque n'est pas un bénéficiaire, et l'en
//     tirer serait une règle que le cabinet n'a pas posée ; rien ne se réunit à une ligne, qui peut alors passer le seuil ;
//   - le bénéficiaire est la clé d'identité du fournisseur (`cleFournisseur`, mot à mot) ; une clé qui réunit plusieurs noms lus
//     se DIT, le cabinet tranche ; une pièce sans bénéficiaire lu ne s'additionne à personne ;
//   - deux clés DISTINCTES qui partagent un mot du nom (hors civilités, titres et formes juridiques : la liste de `cleFournisseur`
//     par `motsDIdentite`, plus les titres d'un praticien qu'elle ne connaît pas) se signalent « peut-être le même bénéficiaire »,
//     avec leur somme réunie et ce qu'elle serait au seuil — « MARTIN Claire » (clé « martin ») et « Dr Claire Martin » (clé
//     « claire ») : deux lignes sous le seuil peuvent cacher un bénéficiaire à déclarer. Rien ne se réunit seul : deux homonymes,
//     ou deux personnes d'un même prénom, se signalent aussi, et le cabinet tranche sur les pièces ;
//   - les postes : les honoraires rétrocédés (case AC) et les honoraires ne constituant pas des rétrocessions (ligne 21, sous BH).
//     Aucune catégorie de l'application ne distingue les commissions ni les courtages : ils ne sont pas cherchés, et l'écran le
//     dit. Les redevances de collaboration (BW) restent dehors : le référentiel les range dans les sommes à déclarer avec un
//     point d'interrogation (GRP-051), quand la doctrine les dit des loyers (GRP-042). DAS2-Q2 (B), réponse du cabinet : une
//     colonne à elles « après confirmation par une source publique ». Relu le 10/12/2026, aucune ne la donne :
//     BOI-BNC-SECT-70-30 (12/09/2012) § 20, côté collaborateur, « des loyers versés en contrepartie » des locaux, du matériel et
//     d'une partie de la clientèle, qui « ne sauraient, en aucune façon, s'analyser en des rétrocessions d'honoraires », et § 10,
//     côté titulaire, des « recettes commerciales » ; BOI-BIC-DECLA-30-70-20 (12/02/2025) § 270 vise les rémunérations d'actes
//     non commerciaux et § 290 écarte des sommes de relations commerciales, sans nommer ni loyer ni redevance de collaboration ;
//     seule l'actualité ACTU-2014-00236 les dit « rétrocessions d'honoraires », pour la CVAE seule (CGI, art. 1586 sexies). La
//     colonne n'est donc pas écrite : une question au cabinet (DAS2Q2-Q1) ;
//   - la date limite retenue est la plus prudente des deux dates de la tolérance : le deuxième jour ouvré qui suit le 1er mai
//     (la date de la 2035 sans ses quinze jours de télédéclaration), le principe restant janvier [B400].
//
// Rien ici ne lit le réseau ni l'heure : « aujourd'hui » vient de l'appelant (le jour de Paris).
import { accorderLeGroupe, formeDuGroupe } from './pluriel'
import { centimesParDateSelon, type PaiementsDesPieces } from './rattachement'
import { lignesDeResultatLibres } from './ecrituresLibresDeLa2035'
import { referenceDeLEcritureLibre, type EcrituresLibresDesExports } from './ecrituresLibresDesExports'
import type { PartDuReleve } from './partsDuReleve'
import { clePoste, caseDuPoste } from './cases2035'
import { ajouterJours, cleFournisseur, formatMoney, motsDIdentite } from './format'
import { deuxiemeJourOuvreApresLePremierMai, euros, type EcheanceFiscale } from './echeancesFiscales'
import { ligneCsvPourTableur, nombreCsv, type CelluleCsv } from './csvPourTableur'
import { phraseCourteDesSanctionsDeLaDas2 } from './sanctionsDeLaDas2'
import type { Categorie, Piece } from './types'

/** Le drapeau de l'écran : LEVÉ, rien en base (un état calculé sur ce que l'onglet lit déjà). */
export const ETAT_DAS2_OFFERT = true

/** Ce que la table dit d'une année de versements. */
export interface MillesimeDas2 {
  /** L'année civile des versements (la DAS2 déposée l'année suivante). */
  annee: number
  /** Le seuil par bénéficiaire et par an, en euros : seules les sommes SUPÉRIEURES se déclarent [B140]. */
  seuil: number
  /** La date du principe : le 31 janvier de l'année suivante [B400]. */
  datePrincipe: string
  /** La date limite retenue : avec la déclaration de résultats, au plus prudent [B400]. */
  dateLimite: string
  source: string
}

const SOURCE_DU_SEUIL_2400 = 'BOI-BIC-DECLA-30-70-20 (12/02/2025) § 140 ; formulaire DAS2-T-SD n° 10144*30'
const SOURCE_DU_SEUIL_1200 = 'BOI-BIC-DECLA-30-70-20 (12/02/2025) § 140, remarque : le seuil antérieur'

function millesime(annee: number, seuil: number, source: string): MillesimeDas2 {
  return {
    annee, seuil, source: `${source} ; délai : § 400`,
    datePrincipe: `${annee + 1}-01-31`,
    dateLimite: deuxiemeJourOuvreApresLePremierMai(annee + 1),
  }
}

/** LA TABLE, une ligne par année de versements, chacune avec sa source. Une année absente n'a pas de seuil connu : l'état
 *  le dit et ne classe rien. La version du BOFiP lue est celle du 12/02/2025, toujours en vigueur le 04/12/2026 ; le
 *  formulaire des revenus 2025 porte le même seuil. 2026 se reprend du même texte, à revoir à la parution du formulaire. */
export const MILLESIMES_DAS2: readonly MillesimeDas2[] = [
  millesime(2023, 1_200, SOURCE_DU_SEUIL_1200),
  millesime(2024, 2_400, SOURCE_DU_SEUIL_2400),
  millesime(2025, 2_400, SOURCE_DU_SEUIL_2400),
  millesime(2026, 2_400, SOURCE_DU_SEUIL_2400),
]

export function millesimeDas2(annee: number, table: readonly MillesimeDas2[] = MILLESIMES_DAS2): MillesimeDas2 | null {
  return table.find((m) => m.annee === annee) ?? null
}

export type NatureDas2 = 'retrocessions' | 'honoraires'

const CLE_DES_HONORAIRES = clePoste('Honoraires ne constituant pas des rétrocessions')

/** La nature DAS2 d'un poste de la 2035, ou rien : les rétrocessions par leur case (AC, sous tous les libellés que le
 *  rattachement connaît), les honoraires par leur poste exact (BH en regroupe d'autres). */
export function natureDuPoste(poste: string | null): NatureDas2 | null {
  if (!poste) return null
  if (caseDuPoste(poste)?.code === 'AC') return 'retrocessions'
  return clePoste(poste) === CLE_DES_HONORAIRES ? 'honoraires' : null
}

/** Une pièce dans l'état : ce que l'écran montre d'elle. */
export interface PieceDas2 {
  id: string
  tiers: string | null
  date_piece: string | null
  nature: NatureDas2
  /** Le TTC versé dans l'année, en centimes, signé (un remboursement le diminue). Nul pour une pièce sans paiement connu. */
  centimes: number
}

/** Une somme que la 2035 compte sous ces postes SANS pièce (das2#1) : un débit du relevé affecté ou ventilé sous une de ces
 *  catégories, ou une ligne d'écriture libre de l'expert-comptable sous un de ces postes. Aucun bénéficiaire ne s'en lit : à
 *  identifier par le cabinet, jamais réunie à une ligne de l'état. */
export type SommeSansPieceDas2 =
  | { origine: 'releve'; /** Le mouvement. */ id: string; date: string; nature: NatureDas2; centimes: number }
  | {
    origine: 'ecriture_libre'; /** L'écriture. */ id: string; reference: string; extourne: boolean; date: string; nature: NatureDas2
    centimes: number
  }

/** Une autre clé dont le nom partage un mot avec celui-ci : peut-être le même bénéficiaire, écrit autrement. */
export interface PeutEtreLeMemeDas2 {
  /** La clé de l'autre ligne, et les noms lus sous elle. */
  cle: string
  noms: string[]
  /** Les mots du nom que les deux lignes partagent, triés. */
  motsCommuns: string[]
  /** Les deux totaux réunis, en centimes : ce que le bénéficiaire aurait reçu si c'est le même. */
  reunisCentimes: number
  /** Réunies, les deux sommes dépasseraient le seuil (seules les sommes SUPÉRIEURES se déclarent [B140]). */
  auDessusDuSeuil: boolean
}

export interface BeneficiaireDas2 {
  cle: string
  /** Les noms lus sur les pièces, distincts, triés. */
  noms: string[]
  /** Plusieurs noms sous une même clé : le cabinet vérifie que c'est un seul bénéficiaire. */
  plusieursNoms: boolean
  retrocessionsCentimes: number
  honorairesCentimes: number
  totalCentimes: number
  /** Le SIREN lu sur ses factures reçues par une plateforme, s'il n'y en a qu'un. */
  sirenLu: string | null
  /** Ce que l'application ne garde pas et que la déclaration demande [B380, DAS2]. */
  aSaisir: string[]
  pieces: PieceDas2[]
  /** Les autres lignes de l'état dont le nom partage un mot avec le sien : signalées, jamais réunies. Vide le plus souvent. */
  peutEtreLeMeme: PeutEtreLeMemeDas2[]
}

export type EtatDas2 =
  | { etat: 'en_cours' }
  | { etat: 'illisible'; motif: string }
  | { etat: 'sans_seuil'; annee: number }
  | {
    etat: 'calcule'
    annee: number
    millesime: MillesimeDas2
    aDeclarer: BeneficiaireDas2[]
    pourMemoire: BeneficiaireDas2[]
    /** Payées dans l'année, sans bénéficiaire lu : jamais additionnées à un autre. */
    sansBeneficiaire: PieceDas2[]
    /** Une part datée de l'année que rien ne paie : ni versée, ni comptée. */
    sansPaiementConnu: PieceDas2[]
    /** Payées dans l'année, sans montant TTC : rien ne s'en compte. */
    sansMontant: PieceDas2[]
    /** Ce que la 2035 compte dans l'année sous ces postes sans pièce, dans l'ordre des dates : au total, jamais à une ligne. */
    horsDesPieces: SommeSansPieceDas2[]
    /** Tout ce qui est versé dans l'année sous ces postes, bénéficiaires lus ou non, pièces ou non. */
    totalCentimes: number
  }

export interface EntreesDas2 {
  annee: number
  /** Les pièces VALIDÉES lues en entier (la règle de la 2035 : une pièce à valider ne compte pas). */
  pieces: readonly Pick<Piece, 'id' | 'tiers' | 'date_piece' | 'montant_ttc' | 'type_piece' | 'statut' | 'categorie_id'
    | 'created_at' | 'identite_siren_vendeur'>[]
  categories: readonly Pick<Categorie, 'id' | 'poste_2035'>[]
  paiements: PaiementsDesPieces
  /** Les parts du relevé RAPPROCHÉ telles que la 2035 les reçoit (`partsDuReleve`, les ventilations lues en entier) : un débit
   *  classé sous une de ces catégories sans pièce (das2#1). Sans valeur par défaut. */
  partsDuReleve: readonly Pick<PartDuReleve, 'ligne' | 'nature' | 'poste' | 'montantReleve'>[]
  /** Les écritures libres telles que la 2035 les reçoit ; nulles tant qu'elles ne sont pas revenues : aucun état (une lecture
   *  ratée passe son motif par `motifDeLecture`). Sans valeur par défaut. */
  ecrituresLibres: EcrituresLibresDesExports | null
  /** Nul : tout est lu en entier ; sinon le motif, et l'état se tait. Sans valeur par défaut. */
  motifDeLecture: string | null
  table?: readonly MillesimeDas2[]
}

const LES_TROIS_A_SAISIR = ['profession', 'adresse', 'SIRET'] as const

/** Les titres et formes d'exercice d'un bénéficiaire d'honoraires que la liste de `cleFournisseur` ne connaît pas (elle écarte
 *  déjà « madame », « monsieur », « cabinet », les formes juridiques et tout mot de moins de quatre lettres, dont « dr », « me »,
 *  « scp ») : sans eux, « Docteur Martin » et « Docteur Dubois » se signaleraient l'un l'autre par leur seul titre. Propre à
 *  l'état : la clé de toute l'application ne change pas. */
const TITRES_ET_FORMES_DU_BENEFICIAIRE = new Set([
  'docteur', 'docteure', 'maitre', 'professeur', 'professeure', 'mademoiselle',
  'selas', 'selafa', 'selca', 'association', 'centre', 'medical', 'medicale', 'paramedical',
])

function motsDuBeneficiaire(noms: Iterable<string>): Set<string> {
  const mots = new Set<string>()
  for (const nom of noms) for (const m of motsDIdentite(nom)) if (!TITRES_ET_FORMES_DU_BENEFICIAIRE.has(m)) mots.add(m)
  return mots
}

/** Pour chaque ligne, les autres lignes dont le nom partage un mot : chaque paire se dit des deux côtés. */
function signalerLesMemesBeneficiaires(beneficiaires: BeneficiaireDas2[], seuilCentimes: number): void {
  const mots = beneficiaires.map((b) => motsDuBeneficiaire(b.noms))
  for (let i = 0; i < beneficiaires.length; i++) {
    for (let j = i + 1; j < beneficiaires.length; j++) {
      const communs = [...mots[i]].filter((m) => mots[j].has(m)).sort()
      if (communs.length === 0) continue
      const a = beneficiaires[i]
      const b = beneficiaires[j]
      const reunisCentimes = a.totalCentimes + b.totalCentimes
      const auDessusDuSeuil = reunisCentimes > seuilCentimes
      a.peutEtreLeMeme.push({ cle: b.cle, noms: b.noms, motsCommuns: communs, reunisCentimes, auDessusDuSeuil })
      b.peutEtreLeMeme.push({ cle: a.cle, noms: a.noms, motsCommuns: communs, reunisCentimes, auDessusDuSeuil })
    }
  }
}

/** Ce que la 2035 compte dans l'année sous ces postes sans pièce (das2#1) : en DÉPENSE seulement (AC n'en accepte pas d'autre ;
 *  une rétrocession reçue est une recette), signé comme la dépense — un débit la porte, un remboursement ou une extourne la
 *  diminue —, au TTC du relevé [DAS2], en centimes. */
function sommesSansPiece(e: EntreesDas2): SommeSansPieceDas2[] {
  const dansLAnnee = (date: string) => date.startsWith(`${e.annee}-`)
  const sommes: SommeSansPieceDas2[] = []
  for (const p of e.partsDuReleve) {
    const nature = p.nature === 'depense' ? natureDuPoste(p.poste) : null
    // `0 -` : un zéro positif, jamais le -0 d'un mouvement nul.
    const centimes = 0 - Math.round(p.montantReleve * 100)
    if (nature === null || !dansLAnnee(p.ligne.date) || centimes === 0) continue
    sommes.push({ origine: 'releve', id: p.ligne.id, date: p.ligne.date, nature, centimes })
  }
  for (const l of e.ecrituresLibres === null ? [] : lignesDeResultatLibres(e.ecrituresLibres)) {
    const nature = l.nature === 'depense' ? natureDuPoste(l.poste) : null
    if (nature === null || !dansLAnnee(l.date) || l.centimes === 0) continue
    sommes.push({
      origine: 'ecriture_libre', id: l.ecriture.id, reference: referenceDeLEcritureLibre(l.ecriture), extourne: l.extourne,
      date: l.date, nature, centimes: l.centimes,
    })
  }
  return sommes.sort((a, b) => a.date.localeCompare(b.date) || a.origine.localeCompare(b.origine) || a.id.localeCompare(b.id))
}

/** La somme sans pièce, nommée pour l'écran et l'export : son origine et sa date, jamais le libellé de la banque. */
export function origineDeLaSommeSansPiece(x: SommeSansPieceDas2): string {
  return x.origine === 'releve'
    ? `Mouvement du relevé du ${jourCivil(x.date)}`
    : `Écriture libre ${x.reference}${x.extourne ? ' (extourne)' : ''} du ${jourCivil(x.date)}`
}

export function calculerEtatDas2(e: EntreesDas2): EtatDas2 {
  if (e.motifDeLecture !== null) return { etat: 'illisible', motif: e.motifDeLecture }
  if (e.ecrituresLibres === null) return { etat: 'en_cours' }
  const m = millesimeDas2(e.annee, e.table)
  if (m === null) return { etat: 'sans_seuil', annee: e.annee }
  const posteDe = new Map(e.categories.map((c) => [c.id, c.poste_2035]))
  const groupes = new Map<string, { pieces: PieceDas2[]; noms: Set<string>; sirens: Set<string> }>()
  const sansBeneficiaire: PieceDas2[] = []
  const sansPaiementConnu: PieceDas2[] = []
  const sansMontant: PieceDas2[] = []
  for (const p of e.pieces) {
    if (p.statut !== 'validee' || p.type_piece === 'vente') continue
    const nature = natureDuPoste(p.categorie_id ? posteDe.get(p.categorie_id) ?? null : null)
    if (nature === null) continue
    const paiements = e.paiements.get(p.id) ?? []
    const base = { id: p.id, tiers: p.tiers, date_piece: p.date_piece, nature }
    if (p.montant_ttc === null) {
      // Sans montant, rien ne se compte : dite seulement si un paiement tombe dans l'année.
      if (paiements.some((x) => x.date.startsWith(`${e.annee}-`))) sansMontant.push({ ...base, centimes: 0 })
      continue
    }
    // La part VERSÉE dans l'année : la règle de la 2035, sans la part que rien ne paie (`paiementsSeuls`).
    const centimes = centimesParDateSelon(p, p.montant_ttc, paiements, true)
      .filter((x) => x.date.startsWith(`${e.annee}-`))
      .reduce((s, x) => s + x.centimes - x.centimesSansDate, 0)
    // La part que rien ne paie, datée de l'année par la 2035 : dite à part.
    const nonPayee = centimesParDateSelon(p, p.montant_ttc, paiements, false)
      .filter((x) => x.date.startsWith(`${e.annee}-`))
      .reduce((s, x) => s + x.centimes - x.centimesSansDate, 0) - centimes
    if (nonPayee !== 0) sansPaiementConnu.push({ ...base, centimes: 0 })
    if (centimes === 0) continue
    const cle = cleFournisseur(p.tiers)
    const piece: PieceDas2 = { ...base, centimes }
    if (cle === null) {
      sansBeneficiaire.push(piece)
      continue
    }
    const g = groupes.get(cle) ?? { pieces: [], noms: new Set<string>(), sirens: new Set<string>() }
    g.pieces.push(piece)
    if (p.tiers) g.noms.add(p.tiers.trim())
    if (p.identite_siren_vendeur) g.sirens.add(p.identite_siren_vendeur)
    groupes.set(cle, g)
  }
  const beneficiaires: BeneficiaireDas2[] = [...groupes.entries()].map(([cle, g]) => {
    const somme = (n: NatureDas2) => g.pieces.filter((x) => x.nature === n).reduce((s, x) => s + x.centimes, 0)
    const retrocessionsCentimes = somme('retrocessions')
    const honorairesCentimes = somme('honoraires')
    const noms = [...g.noms].sort((a, b) => a.localeCompare(b, 'fr'))
    const sirenLu = g.sirens.size === 1 ? [...g.sirens][0] : null
    return {
      cle, noms, plusieursNoms: new Set(noms.map((n) => n.toLowerCase())).size > 1,
      retrocessionsCentimes, honorairesCentimes, totalCentimes: retrocessionsCentimes + honorairesCentimes,
      sirenLu, aSaisir: [...LES_TROIS_A_SAISIR], pieces: g.pieces, peutEtreLeMeme: [],
    }
  }).sort((a, b) => b.totalCentimes - a.totalCentimes || a.cle.localeCompare(b.cle))
  const seuilCentimes = m.seuil * 100
  signalerLesMemesBeneficiaires(beneficiaires, seuilCentimes)
  const horsDesPieces = sommesSansPiece(e)
  const total = beneficiaires.reduce((s, b) => s + b.totalCentimes, 0) + sansBeneficiaire.reduce((s, x) => s + x.centimes, 0)
    + horsDesPieces.reduce((s, x) => s + x.centimes, 0)
  return {
    etat: 'calcule', annee: e.annee, millesime: m,
    aDeclarer: beneficiaires.filter((b) => b.totalCentimes > seuilCentimes),
    pourMemoire: beneficiaires.filter((b) => b.totalCentimes <= seuilCentimes),
    sansBeneficiaire, sansPaiementConnu, sansMontant, horsDesPieces, totalCentimes: total,
  }
}

/**
 * DAS2-Q5 (B), réponse du cabinet du 07/12/2026 : les pièces encore à valider sous les catégories de la DAS2, datées de l'année,
 * se disent à part en une ligne, sans être comptées (la règle de la 2035 : une pièce à valider ne compte pas). Sur des pièces à
 * valider lues EN ENTIER seulement : l'appelant passe `null` sinon, et rien ne se dit.
 */
export function piecesAValiderSousLaDas2(e: {
  annee: number
  pieces: readonly Pick<Piece, 'statut' | 'type_piece' | 'categorie_id' | 'date_piece'>[] | null
  categories: readonly Pick<Categorie, 'id' | 'poste_2035'>[]
}): number | null {
  if (e.pieces === null) return null
  const posteDe = new Map(e.categories.map((c) => [c.id, c.poste_2035]))
  return e.pieces.filter((p) => p.statut === 'a_valider' && p.type_piece !== 'vente'
    && p.date_piece !== null && p.date_piece.startsWith(`${e.annee}-`)
    && natureDuPoste(p.categorie_id ? posteDe.get(p.categorie_id) ?? null : null) !== null).length
}

/** La ligne à part ; nulle sur zéro ou sur une lecture partielle. */
export function phraseDesPiecesAValiderDas2(n: number | null): string | null {
  if (n === null || n === 0) return null
  return `${accorderLeGroupe(n, 'pièce[s] à valider sous ces catégories, datée[s] de l’année, [n’est|ne sont] pas comptée[s]')} : `
    + 'une pièce à valider ne compte pas, comme dans la 2035.'
}

// ── Les mots ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const enEurosCsv = (centimes: number) => (centimes / 100).toFixed(2).replace('.', ',')

export const PHRASE_DE_L_ETAT =
  'État préparatoire, à recopier : la DAS2 se dépose dans l’espace professionnel d’impots.gouv.fr (service « Tiers déclarants »), '
  + 'ou avec la DSN. Les sommes sont le TTC versé dans l’année, à la date de chaque paiement, sous les catégories des honoraires '
  + 'rétrocédés et des honoraires ne constituant pas des rétrocessions ; aucune catégorie ne distingue les commissions ni les '
  + 'courtages, qui ne sont pas cherchés.'

export function phraseDuMillesime(m: MillesimeDas2): string {
  return `Seuil : les sommes supérieures à ${euros(m.seuil)} versées dans `
    + `l’année à un même bénéficiaire (${m.source}). Délai : en principe en janvier ${m.annee + 1} ; au plus tard avec la `
    + `déclaration de résultats, retenu ici au ${jourCivil(m.dateLimite)}.`
}

/**
 * L'EN-TÊTE DE L'ÉTAT CALCULÉ (DEMO10, 04/12/2026). Avant : « 1 bénéficiaire à déclarer — total versé sous ces catégories :
 * 3 450,00 € », le total de TOUS les bénéficiaires (pour mémoire et sans bénéficiaire lu compris) collé au nombre de ceux à
 * déclarer, qu'on lisait comme leur somme (3 000,00 € dans la démonstration). Désormais deux phrases : le nombre à déclarer et
 * leur somme, puis le total de l'année, dit pour ce qu'il est. Les mots du nombre restent seuls en tête (en gras à l'écran).
 */
export function phrasesDuTotalDas2(etat: Extract<EtatDas2, { etat: 'calcule' }>): { nombre: string; suite: string } {
  const n = etat.aDeclarer.length
  const sommeADeclarer = etat.aDeclarer.reduce((s, b) => s + b.totalCentimes, 0)
  const nombre = n === 0 ? 'Aucun bénéficiaire à déclarer' : n === 1 ? '1 bénéficiaire à déclarer' : `${n} bénéficiaires à déclarer`
  const premiere = n === 0 ? '.' : `, pour ${formatMoney(sommeADeclarer / 100)}.`
  // Tout le versé est à déclarer : le total redirait la même somme.
  const sansPiece = etat.horsDesPieces.length > 0
  if (etat.pourMemoire.length === 0 && etat.sansBeneficiaire.length === 0 && !sansPiece) return { nombre, suite: premiere }
  return { nombre, suite: `${premiere} Total versé en ${etat.annee} sous ces deux catégories, tous bénéficiaires confondus `
    + `(${sansPiece ? 'pour mémoire, sans bénéficiaire lu et sans pièce' : 'pour mémoire et sans bénéficiaire lu'} compris) : `
    + `${formatMoney(etat.totalCentimes / 100)}.` }
}

export function phraseSansSeuil(annee: number): string {
  return `Aucun seuil n’est connu de l’application pour les versements de ${annee} : l’état ne classe rien. Le seuil se lit dans `
    + 'le BOFiP (BOI-BIC-DECLA-30-70-20, § 140) et s’ajoute à la table de lib/etatDas2.ts.'
}

function jourCivil(date: string): string {
  const [a, mo, j] = date.split('-')
  return `${j}/${mo}/${a}`
}

export const PHRASE_A_SAISIR =
  'L’application ne garde ni la profession, ni l’adresse, ni le SIRET d’un fournisseur : « à saisir » sur l’état. Un SIREN lu '
  + 'sur une facture reçue par la plateforme est rappelé.'

export const PHRASE_DU_MEME_BENEFICIAIRE =
  'Le seuil se juge par bénéficiaire : deux lignes dont les noms partagent un mot (hors civilités, titres et formes juridiques) '
  + 'sont peut-être une même personne écrite deux fois, et deux sommes sous le seuil peuvent, réunies, le dépasser. Rien n’est '
  + 'réuni par l’application : vérifiez sur les pièces. Deux homonymes, ou deux personnes d’un même prénom, se signalent aussi.'

/** Le nombre de PAIRES signalées (chaque paire est portée par ses deux lignes), et celles qui, réunies, dépasseraient le seuil. */
export function pairesPeutEtreLeMeme(etat: Extract<EtatDas2, { etat: 'calcule' }>): { paires: number; auDessusDuSeuil: number } {
  const lignes = [...etat.aDeclarer, ...etat.pourMemoire]
  const toutes = lignes.flatMap((b) => b.peutEtreLeMeme.map((x) => ({ ...x, de: b.cle })))
  return { paires: toutes.length / 2, auDessusDuSeuil: toutes.filter((x) => x.auDessusDuSeuil).length / 2 }
}

function enMotsDuMeme(x: PeutEtreLeMemeDas2, montant: (centimes: number) => string): string {
  return `peut-être le même bénéficiaire que « ${x.noms.join(' / ') || x.cle} » (mot commun : ${x.motsCommuns.join(', ')}) — `
    + `réunies : ${montant(x.reunisCentimes)}, ${x.auDessusDuSeuil ? 'au-dessus du seuil' : 'sous le seuil'}`
}

/** La phrase d'une ligne, à l'écran : chaque autre ligne qui porte peut-être le même bénéficiaire. */
export function phraseDuMemeBeneficiaire(b: BeneficiaireDas2): string | null {
  if (b.peutEtreLeMeme.length === 0) return null
  const phrase = b.peutEtreLeMeme.map((x) => enMotsDuMeme(x, (c) => formatMoney(c / 100))).join(' ; ')
  return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}.`
}

/** L'export CSV de l'état ENTIER (une recherche ou un tri ne le filtrent jamais) : BOM UTF-8, point-virgule, virgule décimale. */
export function etatDas2EnCsv(etat: Extract<EtatDas2, { etat: 'calcule' }>): string {
  const enTete = ['Statut', 'Clé du bénéficiaire', 'Noms lus', 'Rétrocessions TTC', 'Honoraires TTC', 'Total TTC versé', 'SIREN lu', 'À saisir',
    'Peut-être le même bénéficiaire']
  // Les montants déclarés `nombreCsv` restent des nombres ; tout texte (un nom lu par l'OCR, une clé) passe par
  // `ligneCsvPourTableur`, qui neutralise ce qui commencerait comme une formule.
  const eurosCsv = (centimes: number): CelluleCsv => nombreCsv(enEurosCsv(centimes))
  const ligne = (statut: string, b: BeneficiaireDas2): CelluleCsv[] => [
    statut, b.cle, b.noms.join(' / '), eurosCsv(b.retrocessionsCentimes), eurosCsv(b.honorairesCentimes), eurosCsv(b.totalCentimes),
    b.sirenLu ?? '', b.aSaisir.join(', '), b.peutEtreLeMeme.map((x) => enMotsDuMeme(x, (c) => `${enEurosCsv(c)} €`)).join(' ; '),
  ]
  const lignes: CelluleCsv[][] = [
    ...etat.aDeclarer.map((b) => ligne('À déclarer', b)),
    ...etat.pourMemoire.map((b) => ligne('Pour mémoire', b)),
    ...etat.sansBeneficiaire.map((x) => [
      'Sans bénéficiaire lu', '', x.tiers ?? '', x.nature === 'retrocessions' ? eurosCsv(x.centimes) : eurosCsv(0),
      x.nature === 'honoraires' ? eurosCsv(x.centimes) : eurosCsv(0), eurosCsv(x.centimes), '', 'nom, profession, adresse, SIRET', '',
    ]),
    ...etat.horsDesPieces.map((x) => [
      'Sans pièce — bénéficiaire à identifier', '', origineDeLaSommeSansPiece(x),
      x.nature === 'retrocessions' ? eurosCsv(x.centimes) : eurosCsv(0), x.nature === 'honoraires' ? eurosCsv(x.centimes) : eurosCsv(0),
      eurosCsv(x.centimes), '', 'bénéficiaire, profession, adresse, SIRET', '',
    ]),
  ]
  return '\uFEFF' + [enTete, ...lignes].map(ligneCsvPourTableur).join('\r\n') + '\r\n'
}

// ── L'attention de la Vue d'ensemble ─────────────────────────────────────────────────────────────────────────────────

/** Le nombre de bénéficiaires à déclarer pour les versements de l'année précédente, tant que la date limite retenue n'est pas
 *  passée ; zéro sinon (rien à dire, ou l'état illisible : le point se tait plutôt que d'affirmer). */
export function beneficiairesADeclarerAvantLaDateLimite(etat: EtatDas2, aujourdHui: string): number {
  if (etat.etat !== 'calcule') return 0
  return aujourdHui <= etat.millesime.dateLimite ? etat.aDeclarer.length : 0
}

export const LIBELLE_DU_POINT_DAS2 = 'bénéficiaire[s] d’honoraires ou de rétrocessions versés l’an dernier au-delà du seuil de la DAS2'

export function detailDuPointDas2(etat: EtatDas2): string | undefined {
  if (etat.etat !== 'calcule' || etat.aDeclarer.length === 0) return undefined
  return `${etat.aDeclarer.map((b) => `${b.noms[0] ?? b.cle} (${formatMoney(b.totalCentimes / 100)})`).join(', ')}. `
    + `La DAS2 des versements de ${etat.annee} se dépose au plus tard le ${jourCivil(etat.millesime.dateLimite)} ; l’état `
    + 'préparatoire est dans l’onglet Clôture. '
    + phraseDesSommesSansPiece(etat)
    // GRP-054 à GRP-056 (comparaison n° 8) : ce qu'il en coûte de ne pas la déposer, chiffré sur les mêmes bénéficiaires.
    + (phraseCourteDesSanctionsDeLaDas2(etat.aDeclarer) ?? '')
}

/** Les sommes que la 2035 compte sans pièce, rappelées en une phrase (das2#1) ; vide quand il n'y en a pas. */
export function phraseDesSommesSansPiece(etat: Extract<EtatDas2, { etat: 'calcule' }>): string {
  const n = etat.horsDesPieces.length
  if (n === 0) return ''
  const somme = etat.horsDesPieces.reduce((s, x) => s + x.centimes, 0)
  return `${accorderLeGroupe(n, 'somme[s] classée[s] sans pièce')} (${formatMoney(somme / 100)}), bénéficiaire à identifier, `
    + `${formeDuGroupe(n, '[s’ajoute|s’ajoutent]')} peut-être à l’un d’eux. `
}

// ─── LA DAS2 AU CALENDRIER DU CABINET (comparaison n° 5, CHG-026 : « la DAS2 n'est pas au calendrier, seulement dans
// l'attention ») ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Une échéance par année de dépôt, à la date même que l'état préparatoire retient (`MillesimeDas2.dateLimite` : la plus
// prudente des deux dates de la tolérance [B400], le deuxième jour ouvré qui suit le 1er mai), sous une condition qui dit à qui
// elle s'adresse : rien ici ne lit le dossier, ni ses honoraires versés ni ses bénéficiaires — l'état de Clôture le fait, et
// l'attention `das2-a-deposer` dit un dossier qui doit la déposer. Au CABINET SEUL, comme la taxe sur les salaires : hors
// d'`echeancesFiscales` et de `prochainesEcheances`, que « Mon échéancier » du client relaie. Une année de versements absente
// de la table n'a pas de seuil connu : l'échéance garde sa date (celle de la tolérance) et le dit.

/** L'échéance de l'année civile `annee` : la DAS2 des sommes versées en `annee - 1`. */
export function echeancesDeLaDas2(annee: number, table: readonly MillesimeDas2[] = MILLESIMES_DAS2): EcheanceFiscale[] {
  const versements = annee - 1
  const m = millesimeDas2(versements, table)
  const date = m?.dateLimite ?? deuxiemeJourOuvreApresLePremierMai(annee)
  const seuil = m
    ? `Seules se déclarent les sommes supérieures à ${euros(m.seuil)} versées dans l’année à un même bénéficiaire (${m.source}).`
    : `Aucun seuil n’est connu de l’application pour les versements de ${versements} (BOI-BIC-DECLA-30-70-20, § 140).`
  return [{
    id: `das2-${annee}`, date, impot: 'DAS2',
    libelle: `DAS2 des honoraires, commissions et rétrocessions versés en ${versements} (DAS2-T-SD)`,
    condition: `Si des honoraires, des rétrocessions, des commissions ou des courtages ont été versés en ${versements} à des `
      + `personnes qui ne sont pas des salariés — un remplaçant, un confrère, un avocat, un expert-comptable (CGI, art. 240). `
      + `${seuil} En principe en janvier ${annee} ; au plus tard avec la déclaration de résultats, retenu ici au plus prudent, `
      + `comme l’état préparatoire de l’onglet Clôture. `
      // [B400], relu le 04/12/2026 : la date retenue est postérieure à la limite d'un employeur qui la souscrit par la DSN.
      + `Un employeur qui la souscrit par la DSN a, par tolérance, jusqu’à la DSN déposée en avril ${annee}, avant cette date ; `
      + `hors DSN, en même temps que la déclaration de résultats, ou, sans déclaration de résultats, au plus tard le deuxième `
      + `jour ouvré suivant le 1er mai (BOI-BIC-DECLA-30-70-20, § 400).`,
  }]
}

/** Les échéances de la DAS2 dans les douze mois à venir, la fenêtre de `prochainesEcheances`. Pour la Checklist du cabinet seule. */
export function prochainesEcheancesDeLaDas2(aujourdHui: string, table: readonly MillesimeDas2[] = MILLESIMES_DAS2): EcheanceFiscale[] {
  const annee = Number(aujourdHui.slice(0, 4))
  const limite = ajouterJours(aujourdHui, 365)
  return [...echeancesDeLaDas2(annee, table), ...echeancesDeLaDas2(annee + 1, table)]
    .filter((e) => e.date >= aujourdHui && e.date < limite)
}
