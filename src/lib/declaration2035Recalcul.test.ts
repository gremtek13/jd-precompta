import { describe, expect, it } from 'vitest'
import { calculerDeclaration2035 } from './declaration2035'
import { arrondirPourFormulaire, valeursDesCases } from './cases2035'
import { calculer2035SD } from './declaration2035SD'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { paiementsDesPieces } from './rattachement'
import { partsDuReleve } from './partsDuReleve'
import { cotisationsComptees } from './cotisationRapprochee'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { Categorie, CotisationDeclaree, Immobilisation, LigneBancaire, Piece, VehiculeDossier } from './types'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { entierTire, tirage } from '../test/encaissementsBatterie'

// UN RECALCUL INDÉPENDANT DE LA 2035 D'UN BNC EN TRÉSORERIE, NON ASSUJETTI (relecture adverse du 12/12/2026). Une année fictive
// tirée d'une graine fixe — le praticien exonéré du premier dossier réel : des honoraires au relevé, des dépenses payées dans
// l'année, l'année suivante, en deux fois à cheval sur le 31 décembre, rejetées puis reprises, un avoir, une part personnelle, un
// paiement partiel, une note de frais, les trois natures de cotisations, un bien amorti, un bien sorti, un véhicule au barème —
// recalculée ICI, en centimes entiers, sans aucune fonction du moteur ni de ses modules de calcul (seules les fonctions qui
// PRÉPARENT ses entrées, comme l'écran les prépare, sont appelées), puis confrontée case par case : au centime avant l'arrondi
// (`valeursDesCases`), à l'euro après (`arrondirPourFormulaire`), et la ligne 1 de la 2035-SD.
//
// LES RÈGLES RECALCULÉES, leurs sources :
// - recettes encaissées et dépenses payées dans l'année (CGI, art. 93, 1) ; TVA comprise pour un non-assujetti
//   (BOI-BNC-BASE-40-60-20, § 90) ; un rejet défait le paiement qu'il suit, à sa date ;
// - le reste d'un paiement partiel compte à la date de la facture (la supposition que l'application dit, `sans_paiement`) ;
// - la CSG déductible : 6,8 points des 9,7 de la CSG-CRDS (CGI, art. 154 quinquies, II), la CSG-CRDS entière hors de BK ;
// - la dotation linéaire prorata temporis en mois de 30 jours (BOI-BIC-AMT-20-20-20-10), arrêtée à la veille de la sortie ;
// - la plus-value d'un bien détenu moins de deux ans, toute à court terme (CGI, art. 39 duodecies ; BOI-BNC-BASE-30-30-10) ;
// - le barème kilométrique des revenus 2025, reconduit pour 2026 (5 CV : d × 0,357 + 1 395 de 5 001 à 20 000 km) ;
// - « ne pas porter les centimes » (2035-A-SD) ; la fraction d'euro égale à 0,50 comptée pour 1 (notice 2033-NOT-SD 2026, la
//   règle générale des tableaux fiscaux) ; chaque case alimentée arrondie seule, les totaux refaits sur les cases arrondies.

const ANNEE = 2026
const D = 'd-recalcul'

const CAT = {
  recettes: { id: 'c-rec', compte_comptable: '706000', poste_2035: 'Recettes' },
  retro: { id: 'c-retro', compte_comptable: '622100', poste_2035: 'Honoraires rétrocédés' },
  frais: { id: 'c-frais', compte_comptable: '627000', poste_2035: 'Autres frais divers de gestion' },
  achats: { id: 'c-achats', compte_comptable: '601000', poste_2035: 'Achats' },
  fournitures: { id: 'c-fourn', compte_comptable: '606400', poste_2035: 'Fournitures de bureau' },
  assurance: { id: 'c-assur', compte_comptable: '616000', poste_2035: "Primes d'assurance" },
  loyer: { id: 'c-loyer', compte_comptable: '613200', poste_2035: 'Loyers et charges locatives' },
  syndicale: { id: 'c-synd', compte_comptable: '628100', poste_2035: 'Cotisations syndicales et professionnelles' },
  madelin: { id: 'c-madelin', compte_comptable: '646400', poste_2035: 'Cotisations facultatives Madelin' },
} as const
const categories = Object.values(CAT).map((c) => ({ ...c, dossier_id: D, libelle: c.poste_2035, code: c.id } as unknown as Categorie))

// La case de chaque catégorie de pièce, et sa case « dont ».
const CASE_DE: Record<string, { porteuse: string; dont?: string }> = {
  [CAT.achats.id]: { porteuse: 'BA' },
  [CAT.fournitures.id]: { porteuse: 'BM' },
  [CAT.assurance.id]: { porteuse: 'BH' },
  [CAT.loyer.id]: { porteuse: 'BF' },
  [CAT.syndicale.id]: { porteuse: 'BM', dont: 'BY' },
  [CAT.madelin.id]: { porteuse: 'BK', dont: 'BZ' },
}
const CATEGORIES_DE_PIECES = [CAT.achats.id, CAT.fournitures.id, CAT.assurance.id, CAT.loyer.id, CAT.syndicale.id, CAT.madelin.id]

// ── Arithmétique indépendante, en entiers ───────────────────────────────────────────────────────────────────────────────
const deuxChiffres = (n: number) => String(n).padStart(2, '0')
const date = (a: number, m: number, j: number) => `${a}-${deuxChiffres(m)}-${deuxChiffres(j)}`
const euros = (centimes: number) => centimes / 100
/** a × n / d au plus proche, le demi vers le haut, en entiers (a, n, d positifs). */
const prorata = (a: number, n: number, d: number) => Number((2n * BigInt(a) * BigInt(n) + BigInt(d)) / (2n * BigInt(d)))
/** L'euro le plus proche d'un montant en centimes, 0,50 € compté pour 1, un négatif comme sa valeur absolue. */
const aLEuro = (centimes: number) => Math.sign(centimes) * Math.floor((Math.abs(centimes) + 50) / 100)
// Le jour en mois de trente jours, le 31 compté comme le 30 (BOI-BIC-AMT-20-20-20-10, § 70 : l'année de 360 jours admise).
const jour360 = (iso: string) => {
  const [a, m, j] = iso.split('-').map(Number)
  return a * 360 + (m - 1) * 30 + Math.min(j, 30) - 1
}
// La veille d'un jour du 2 au 28 du mois (les seuls que le tirage donne), en mois de trente jours.
const veille360 = (iso: string) => jour360(iso) - 1
/** L'amortissement cumulé au soir du jour `rang`, en centimes : valeur × jours en service ÷ (360 × durée), plafonné. */
const cumul = (valeurCentimes: number, service: string, duree: number, rang: number) => {
  const jours = Math.min(Math.max(rang - jour360(service) + 1, 0), 360 * duree)
  return prorata(valeurCentimes, jours, 360 * duree)
}

// ── L'année tirée ───────────────────────────────────────────────────────────────────────────────────────────────────────
interface AnneeTiree {
  lignes: LigneBancaire[]
  pieces: Piece[]
  cotisations: CotisationDeclaree[]
  immobilisations: Immobilisation[]
  sorties: SortieEnBase[]
  vehicules: VehiculeDossier[]
  parts: Map<string, number>
  /** Le recalcul : la valeur de chaque case alimentée, en centimes, avant arrondi. */
  attendu: Map<string, number>
  /** Le nombre de scénarios tirés, pour le compte rendu. */
  scenarios: number
}

function anneeTiree(graine: number): AnneeTiree {
  const suivant = tirage(graine)
  const entier = (n: number) => entierTire(suivant, n)
  const entre = (a: number, b: number) => a + entier(b - a + 1)
  const parmi = <T>(l: readonly T[]): T => l[entier(l.length)]
  const montant = (min: number, max: number) => entre(min, max) // en centimes

  const lignes: LigneBancaire[] = []
  const pieces: Piece[] = []
  const cotisations: CotisationDeclaree[] = []
  const parts = new Map<string, number>()
  const attendu = new Map<string, number>()
  const ajouter = (code: string, centimes: number) => attendu.set(code, (attendu.get(code) ?? 0) + centimes)
  let n = 0
  let scenarios = 0
  const id = (prefixe: string) => `${prefixe}-${++n}`

  const ligne = (o: Partial<LigneBancaire> & Pick<LigneBancaire, 'date' | 'montant'>): LigneBancaire => {
    const l: LigneBancaire = {
      id: id('l'), dossier_id: D, compte_bancaire_id: 'cb', libelle: 'MVT', statut: 'rapprochee',
      piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
      libelle_brut: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
      reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: `${o.date}T09:00:00Z`,
      encaissements_de_factures: false, ...o,
    }
    lignes.push(l)
    return l
  }
  const piece = (categorie: string, datePiece: string, ttc: number, o: Partial<Piece> = {}): Piece => {
    const p = {
      id: id('p'), dossier_id: D, statut: 'validee', type_piece: 'achat', date_piece: datePiece, categorie_id: categorie,
      montant_ht: null, montant_tva: null, montant_ttc: euros(ttc), created_at: `${datePiece}T10:00:00Z`, ...o,
    } as Piece
    pieces.push(p)
    return p
  }
  const payer = (p: Piece, jour: string, centimes: number) => ligne({ date: jour, montant: euros(centimes), piece_id: p.id })
  const compter = (p: Piece, centimes: number) => {
    const c = CASE_DE[p.categorie_id!]
    ajouter(c.porteuse, centimes)
    if (c.dont) ajouter(c.dont, centimes)
  }
  const mois = () => entre(1, 12)
  const jour = () => entre(1, 28)

  // LES RECETTES DU RELEVÉ : des crédits affectés aux honoraires, de l'année et des deux voisines ; un remboursement à un
  // patient (un débit sur la même catégorie, qui diminue AA).
  for (let i = 0; i < 40; i++) {
    const a = parmi([ANNEE - 1, ANNEE, ANNEE, ANNEE, ANNEE + 1])
    const m = montant(2_000, 400_000)
    ligne({ date: date(a, mois(), jour()), montant: euros(m), categorie_id: CAT.recettes.id })
    if (a === ANNEE) ajouter('AA', m)
  }
  for (let i = 0; i < 3; i++) {
    const m = montant(500, 9_000)
    ligne({ date: date(ANNEE, mois(), jour()), montant: -euros(m), categorie_id: CAT.recettes.id })
    ajouter('AA', -m)
  }
  // Une rétrocession à une remplaçante (AC, une dépense qui se retranche des recettes) et des frais bancaires (BM).
  for (let i = 0; i < 2; i++) {
    const m = montant(50_000, 300_000)
    ligne({ date: date(ANNEE, mois(), jour()), montant: -euros(m), categorie_id: CAT.retro.id })
    ajouter('AC', m)
  }
  for (let i = 0; i < 12; i++) {
    const m = montant(100, 3_500)
    const a = parmi([ANNEE, ANNEE, ANNEE - 1])
    ligne({ date: date(a, mois(), jour()), montant: -euros(m), categorie_id: CAT.frais.id })
    if (a === ANNEE) ajouter('BM', m)
  }

  // LES ÉCHÉANCES D'UN EMPRUNT, de décembre d'avant à janvier suivant : les intérêts en BN, l'assurance en BH, le capital
  // nulle part (un remboursement de dette), à la date du prélèvement ; un déblocage (un crédit) ne compte pas.
  ligne({ date: date(ANNEE - 1, 11, 2), montant: euros(montant(1_000_000, 3_000_000)), emprunt_id: 'e-1' })
  for (let k = 0; k < 14; k++) {
    const a = k === 0 ? ANNEE - 1 : k === 13 ? ANNEE + 1 : ANNEE
    const m = k === 0 ? 12 : k === 13 ? 1 : k
    const capital = montant(40_000, 90_000); const interets = montant(0, 9_000); const assurance = montant(0, 2_500)
    ligne({
      date: date(a, m, 5), montant: -euros(capital + interets + assurance), emprunt_id: 'e-1', emprunt_echeance: k + 1,
      emprunt_interets: euros(interets), emprunt_assurance: euros(assurance),
    })
    if (a === ANNEE) { ajouter('BN', interets); ajouter('BH', assurance) }
  }

  // LES DÉPENSES PAR PIÈCE, scénario par scénario, chacune dans une catégorie tirée.
  const SCENARIOS = [
    // payée dans l'année
    () => { const t = montant(1_000, 200_000); const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE, mois(), jour()), t); payer(p, date(ANNEE, 12, 31), -t); compter(p, t) },
    // facture de décembre payée en janvier suivant : rien
    () => { const t = montant(1_000, 200_000); const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE, 12, entre(1, 31)), t); payer(p, date(ANNEE + 1, 1, entre(1, 15)), -t) },
    // facture de décembre d'avant payée en janvier : toute
    () => { const t = montant(1_000, 200_000); const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE - 1, 12, entre(1, 31)), t); payer(p, date(ANNEE, 1, entre(1, 15)), -t); compter(p, t) },
    // en deux fois, à cheval sur le 31 décembre de l'année : la première
    () => {
      const t = montant(2_000, 200_000); const a = entre(1, t - 1)
      const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE, 11, jour()), t)
      payer(p, date(ANNEE, 12, entre(1, 31)), -a); payer(p, date(ANNEE + 1, 1, entre(1, 31)), -(t - a)); compter(p, a)
    },
    // en deux fois, à cheval sur le 31 décembre d'avant : la seconde
    () => {
      const t = montant(2_000, 200_000); const a = entre(1, t - 1)
      const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE - 1, 11, jour()), t)
      payer(p, date(ANNEE - 1, 12, entre(1, 31)), -a); payer(p, date(ANNEE, 1, entre(1, 31)), -(t - a)); compter(p, t - a)
    },
    // prélevée en décembre d'avant, rejetée, reprise en janvier : toute dans l'année
    () => {
      const t = montant(1_000, 200_000); const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE - 1, 12, 1), t)
      payer(p, date(ANNEE - 1, 12, 20), -t); payer(p, date(ANNEE - 1, 12, 28), t); payer(p, date(ANNEE, 1, 5), -t); compter(p, t)
    },
    // prélevée en décembre, rejetée en décembre, reprise en janvier suivant : rien
    () => {
      const t = montant(1_000, 200_000); const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE, 12, 1), t)
      payer(p, date(ANNEE, 12, 10), -t); payer(p, date(ANNEE, 12, 18), t); payer(p, date(ANNEE + 1, 1, 6), -t)
    },
    // prélevée, rejetée et reprise dans l'année : toute
    () => {
      const t = montant(1_000, 200_000); const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE, 3, 1), t)
      payer(p, date(ANNEE, 3, 10), -t); payer(p, date(ANNEE, 3, 18), t); payer(p, date(ANNEE, 4, 6), -t); compter(p, t)
    },
    // l'avoir d'un fournisseur, remboursé par un crédit de l'année : il diminue les achats
    () => { const t = montant(100, 900); const p = piece(CAT.achats.id, date(ANNEE, mois(), jour()), -t); payer(p, date(ANNEE, 12, 30), t); compter(p, -t) },
    // une part personnelle (un usage mixte), payée dans l'année : la part professionnelle seule
    () => {
      const t = montant(1_000, 200_000); const perso = entre(1, t - 1)
      const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE, mois(), jour()), t); parts.set(p.id, perso)
      payer(p, date(ANNEE, 12, 31), -t); compter(p, t - perso)
    },
    // une part personnelle, payée en deux fois à cheval : la part professionnelle au prorata du premier paiement
    () => {
      const t = montant(2_000, 200_000); const perso = entre(1, t - 1); const a = entre(1, t - 1)
      const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE, 11, jour()), t); parts.set(p.id, perso)
      payer(p, date(ANNEE, 12, 15), -a); payer(p, date(ANNEE + 1, 1, 15), -(t - a)); compter(p, prorata(t - perso, a, t))
    },
    // payée en partie (moins de 98 %), le reste sans paiement : la facture de l'année compte toute — le paiement à sa date,
    // le reste à celle de la facture
    () => {
      const t = montant(10_000, 200_000); const a = entre(1, Math.floor(t * 0.9))
      const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE, 5, 10), t); payer(p, date(ANNEE, 6, 1), -a); compter(p, t)
    },
    // une facture d'avant payée en partie dans l'année : ce paiement seul
    () => {
      const t = montant(10_000, 200_000); const a = entre(1, Math.floor(t * 0.9))
      const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE - 1, 10, 10), t); payer(p, date(ANNEE, 2, 1), -a); compter(p, a)
    },
    // sans date de facture, payée en partie dans l'année : ce paiement seul — le reste, que rien ne date, n'entre nulle part
    // (l'écriture le porte au jour du dépôt, de la même année ici ; la 2035 l'ôte, et dit la pièce « sans date »)
    () => {
      const t = montant(10_000, 200_000); const a = entre(1, Math.floor(t * 0.9))
      const p = piece(parmi(CATEGORIES_DE_PIECES), date(ANNEE, 1, 1), t, { date_piece: null, created_at: `${date(ANNEE, 9, 20)}T10:00:00Z` })
      payer(p, date(ANNEE, 3, 3), -a); compter(p, a)
    },
    // une note de frais de l'exploitant, sans paiement : à sa date
    () => {
      const t = montant(500, 20_000); const a = parmi([ANNEE - 1, ANNEE])
      const p = piece(parmi([CAT.fournitures.id, CAT.achats.id]), date(a, mois(), jour()), t, { type_piece: 'note_frais' })
      if (a === ANNEE) compter(p, t)
    },
    // une pièce à valider, payée : rien
    () => { const t = montant(1_000, 50_000); const p = piece(CAT.achats.id, date(ANNEE, mois(), jour()), t, { statut: 'a_valider' }); payer(p, date(ANNEE, 7, 1), -t) },
  ]
  // Chaque scénario au moins une fois, puis au hasard.
  for (const s of SCENARIOS) { s(); scenarios++ }
  for (let i = 0; i < 25; i++) { parmi(SCENARIOS)(); scenarios++ }

  // LES COTISATIONS : l'Urssaf (CSG-CRDS et part « autres impôts »), la caisse de retraite (sans CSG), un remboursement.
  const echeance = (o: Partial<CotisationDeclaree> & Pick<CotisationDeclaree, 'echeance' | 'montant_appele'>): CotisationDeclaree => {
    const c = {
      id: id('cot'), dossier_id: D, montant_verse: null, montant_csg_crds: null, montant_autres_impots: null, previsionnel: false,
      created_at: '2026-01-01T00:00:00Z', paiement_personnel_le: null, ...o,
    } as CotisationDeclaree
    cotisations.push(c)
    return c
  }
  let csgDeLAnnee = 0
  const compterCotisation = (m: number, csg: number, impots: number) => {
    ajouter('BK', m - csg - impots); ajouter('BT', m - csg - impots); ajouter('BS', impots); csgDeLAnnee += csg
  }
  for (let i = 0; i < 14; i++) {
    const m = montant(30_000, 400_000)
    const avecCsg = entier(3) > 0
    const csg = avecCsg ? entre(1, Math.floor(m * 0.4)) : 0
    const impots = avecCsg && entier(2) === 0 ? entre(1, Math.min(30_000, m - csg)) : 0
    const quand = entier(6)
    // 0, 1, 2 : à l'échéance de l'année, payée le même mois ; 3 : échéance d'avant payée en janvier ; 4 : échéance de décembre
    // payée en janvier suivant ; 5 : sans paiement, à son échéance de l'année.
    const ech = quand === 3 ? date(ANNEE - 1, 12, 20) : quand === 4 ? date(ANNEE, 12, 20) : date(ANNEE, mois(), 5)
    const c = echeance({ echeance: ech, montant_appele: euros(m), montant_csg_crds: avecCsg ? euros(csg) : null, montant_autres_impots: impots ? euros(impots) : null })
    if (quand < 3) ligne({ date: ech.slice(0, 8) + '15', montant: -euros(m), cotisation_id: c.id })
    if (quand === 3) ligne({ date: date(ANNEE, 1, 8), montant: -euros(m), cotisation_id: c.id })
    if (quand === 4) ligne({ date: date(ANNEE + 1, 1, 8), montant: -euros(m), cotisation_id: c.id })
    if (quand !== 4) compterCotisation(m, csg, impots)
  }
  {
    // Un remboursement de l'Urssaf, son crédit dans l'année : il diminue BK, BT et la CSG déductible.
    const m = montant(5_000, 60_000); const csg = entre(1, Math.floor(m * 0.3))
    const c = echeance({ echeance: date(ANNEE, 9, 5), montant_appele: -euros(m), montant_csg_crds: euros(csg) })
    ligne({ date: date(ANNEE, 9, 12), montant: euros(m), cotisation_id: c.id })
    compterCotisation(-m, -csg, 0)
  }
  // BV : 6,8 / 9,7 de la CSG-CRDS de l'année, au centime le plus proche (jamais un demi : 97 ne divise pas 2).
  ajouter('BV', Math.sign(csgDeLAnnee) * prorata(Math.abs(csgDeLAnnee), 68, 97))

  // LES IMMOBILISATIONS : un bien amorti, un bien acquis dans l'année (sa facture payée, hors des charges), un bien cédé.
  const immobilisations: Immobilisation[] = []
  const bien = (o: Partial<Immobilisation> & Pick<Immobilisation, 'valeur' | 'duree_annees' | 'date_acquisition'>): Immobilisation => {
    const b = { id: id('immo'), dossier_id: D, libelle: 'Bien', piece_id: null, date_mise_en_service: null, cumul_repris: null, cumul_repris_au: null, ...o } as Immobilisation
    immobilisations.push(b)
    return b
  }
  const dotation = (v: number, service: string, duree: number, fin: number, debut: number) =>
    cumul(v, service, duree, fin) - cumul(v, service, duree, debut)
  {
    const v = montant(60_000, 900_000); const duree = entre(3, 7); const service = date(ANNEE - entre(1, 3), mois(), jour())
    bien({ valeur: euros(v), duree_annees: duree, date_acquisition: service })
    ajouter('CH', dotation(v, service, duree, jour360(`${ANNEE}-12-31`), jour360(`${ANNEE - 1}-12-31`)))
  }
  {
    const v = montant(60_000, 900_000); const duree = entre(3, 5); const service = date(ANNEE, mois(), jour())
    const p = piece(CAT.achats.id, service, v); payer(p, service, -v)
    bien({ valeur: euros(v), duree_annees: duree, date_acquisition: service, piece_id: p.id })
    ajouter('CH', dotation(v, service, duree, jour360(`${ANNEE}-12-31`), jour360(`${ANNEE - 1}-12-31`)))
  }
  const sorties: SortieEnBase[] = []
  {
    // Acquis moins de deux ans avant sa cession : la plus ou moins-value est toute à court terme.
    const v = montant(100_000, 900_000); const duree = 5; const service = date(ANNEE - 1, entre(2, 12), jour())
    const b = bien({ valeur: euros(v), duree_annees: duree, date_acquisition: service })
    const dateSortie = date(ANNEE, entre(2, 11), entre(2, 28))
    const prix = montant(0, v)
    const veille = veille360(dateSortie)
    ajouter('CH', dotation(v, service, duree, veille, jour360(`${ANNEE - 1}-12-31`)))
    const pv = prix - (v - cumul(v, service, duree, veille))
    if (pv > 0) ajouter('CB', pv)
    if (pv < 0) ajouter('CK', -pv)
    sorties.push({
      id: id('s'), dossier_id: D, immobilisation_id: b.id, nature: 'cession', date_sortie: dateSortie, prix: euros(prix),
      quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
      exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: '2026-12-01T00:00:00Z',
    })
  }

  // LE VÉHICULE AU BARÈME : une voiture thermique de 5 CV, la tranche choisie sur le kilométrage total.
  const km = entre(800, 30_000)
  const vehicules = [{ id: id('v'), dossier_id: D, annee: ANNEE, type: 'voiture', puissance_fiscale: 5, motorisation: 'thermique', km_professionnel: km } as VehiculeDossier]
  // En millièmes d'euro, puis au centime le plus proche.
  const millimes = km <= 5000 ? km * 636 : km <= 20000 ? km * 357 + 1_395_000 : km * 427
  ajouter('BJ', Math.floor((millimes + 5) / 10))

  return { lignes, pieces, cotisations, immobilisations, sorties, vehicules, parts, attendu, scenarios }
}

// Le formulaire recalculé : les cases alimentées, puis les totaux de la 2035-A et de la 2035-B (lignes 4, 7, 33 à 47, cadre 8).
function totaux(v: Map<string, number>): Map<string, number> {
  const r = new Map(v)
  const g = (c: string) => r.get(c) ?? 0
  r.set('AD', g('AA') - g('AB') - g('AC'))
  r.set('AG', g('AD') + g('AE') + g('AF'))
  r.set('BR', ['BA', 'BB', 'BC', 'BD', 'JY', 'BS', 'BV', 'BF', 'BG', 'BH', 'BJ', 'BK', 'BM', 'BN', 'BP'].reduce((s, c) => s + g(c), 0))
  r.set('CA', Math.max(0, g('AG') - g('BR')))
  r.set('CF', Math.max(0, g('BR') - g('AG')))
  r.set('CE', g('CA') + g('CB') + g('CC') + g('CD'))
  r.set('CN', g('CF') + g('CG') + g('CH') + g('CK') + g('CL') + g('CM'))
  r.set('CP', Math.max(0, g('CE') - g('CN')))
  r.set('CR', Math.max(0, g('CN') - g('CE')))
  const brut = g('CE') - g('CN') + g('BK') + g('BV') + g('DE') - g('DB')
  r.set('DD', Math.max(0, brut))
  r.set('DC', Math.max(0, -brut))
  return r
}

const CASES_CALCULEES = ['AD', 'AG', 'BR', 'CA', 'CF', 'CE', 'CN', 'CP', 'CR', 'DD', 'DC']
const DONT = ['BT', 'BZ', 'BY']

function laDeclaration(a: AnneeTiree) {
  return calculerDeclaration2035(
    ANNEE, a.pieces, categories, a.immobilisations, cotisationsComptees(a.cotisations, a.lignes, 'tresorerie'), a.vehicules, false,
    paiementsDesPieces(a.lignes, [], [], []), partsDuReleve(a.lignes, categories, [], false), [], PLAN_PAR_DEFAUT, ventesFactureesVides(D),
    { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, { etat: 'lues', parPiece: a.parts },
    { etat: 'lues', sorties: a.sorties }, VEHICULES_AU_REEL_ABSENTS,
  )
}

const GRAINES = Array.from({ length: 60 }, (_, i) => 20261212 + i * 7919)

describe('la 2035 d’un BNC exonéré en trésorerie, recalculée de façon indépendante', () => {
  it.each(GRAINES)('graine %i : chaque case au centime, puis à l’euro, et la ligne 1 de la 2035-SD', (graine) => {
    const a = anneeTiree(graine)
    const declaration = laDeclaration(a)
    // Rien d'écarté : chaque pièce de l'année a une catégorie à poste, un montant et une date.
    expect(declaration.exclusions.sansPoste).toEqual([])
    expect(declaration.exclusions.sansMontant).toEqual([])
    expect(declaration.exclusions.partsNonPartagees).toEqual([])
    expect(declaration.plusEtMoinsValues?.refus).toEqual([])

    const { valeurs, postesSansCase } = valeursDesCases(declaration, AUCUNE_SAISIE_2035)
    expect(postesSansCase).toEqual([])
    const attendu = totaux(a.attendu)

    // AU CENTIME, avant l'arrondi : chaque case que le recalcul connaît, et toutes les autres à zéro.
    for (const [code, centimes] of valeurs) {
      expect.soft(Math.round(centimes * 100), `case ${code}`).toBe(attendu.get(code) ?? 0)
    }
    // Le résultat du moteur, celui que l'écran montre : le bénéfice avant les plus-values (CE − CN sans CB ni CK, CH compris).
    const g = (c: string) => attendu.get(c) ?? 0
    expect(Math.round(declaration.resultat * 100)).toBe(g('AG') - g('BR') - g('CH'))

    // À L'EURO : chaque case alimentée arrondie seule (0,50 compté pour 1), les totaux refaits sur les cases arrondies.
    const formulaire = arrondirPourFormulaire(valeurs, ANNEE)
    const alimentees = new Map([...a.attendu].map(([c, x]) => [c, aLEuro(x)]))
    const attenduALEuro = totaux(alimentees)
    for (const [code, euro] of formulaire) {
      if (DONT.includes(code)) continue
      expect.soft(euro, `case ${code} à l’euro`).toBe(attenduALEuro.get(code) ?? 0)
    }
    // Les « dont » : leur arrondi ou l'euro en dessous (l'ajustement qui les garde sous leur porteuse), et jamais au-dessus d'elle.
    for (const code of DONT) {
      expect([aLEuro(a.attendu.get(code) ?? 0), aLEuro(a.attendu.get(code) ?? 0) - 1]).toContain(formulaire.get(code))
    }
    expect((formulaire.get('BT') ?? 0) + (formulaire.get('BZ') ?? 0)).toBeLessThanOrEqual(formulaire.get('BK') ?? 0)
    expect(formulaire.get('BY') ?? 0).toBeLessThanOrEqual(formulaire.get('BM') ?? 0)
    for (const code of CASES_CALCULEES) expect(formulaire.has(code)).toBe(true)

    // LA LIGNE 1 DE LA 2035-SD : CP ou CR de la 2035-B imprimée.
    const sd = calculer2035SD({ annee: ANNEE, formulaire, immobilisations: a.immobilisations, assujettiTva: false, vehiculesSousLeBareme: 0 })
    expect(sd.benefice).toBe(attenduALEuro.get('CP'))
    expect(sd.deficit).toBe(attenduALEuro.get('CR'))
  })
})
