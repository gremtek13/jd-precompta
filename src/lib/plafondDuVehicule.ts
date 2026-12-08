import { amortissementCumuleCentimes, rang360, type BienAmortissable } from './amortissements'

// LE VÉHICULE DE TOURISME D'UN BNC AUX FRAIS RÉELS : LE PLAFOND DE L'AMORTISSEMENT, LA PART DE LOYER NON DÉDUCTIBLE, LA PART
// PROFESSIONNELLE DE L'ANNÉE (conception 65, docs/conceptions/65-vehicule-plafond-et-part-professionnelle.md). Un module pur,
// en centimes entiers : ni lecture, ni écriture, aucun import de supabase.ts ; la 2035 l'appelle par lib/vehiculesAuReelDeLa2035.ts
// (absent tant que `VEHICULES_AU_REEL_PREVUS` est baissé) ; l'écran est un lot à venir (conception 65, § 8).
//
// SOURCES LUES (le 04/12/2026) :
//   - CGI art. 39, 4, 1° et 2° (Légifrance, version en vigueur depuis le 21/02/2026, loi n° 2026-103 du 19/02/2026) : 18 300 €,
//     portés à 30 000 € ou 20 300 €, ramenés à 9 900 € ; a) les véhicules immatriculés selon la méthode WLTP, b) les autres ;
//     2° les loyers, hors des locations de trois mois au plus non renouvelables ;
//   - BOI-BIC-AMT-20-40-50 (18/12/2019), § 10 à § 310 : le tableau des seuils par année d'acquisition, la fraction non déductible
//     = annuité × (prix − plafond) / prix (§ 120, § 150), les exemples § 150, § 160 (deux véhicules), § 300 et § 310 (les
//     loyers), les véhicules hors du plafond (§ 20, § 50), la première mise en circulation après le 1er juin 2004 (§ 110) ;
//   - notice 2035-NOT-SD 2026 (impots.gouv.fr, 2035-sd_5385.pdf), renvoi (17) de CC : le tableau des plafonds jusqu'en 2016 et
//     de 2017 à 2021, et « les véhicules relevant du nouveau dispositif d'immatriculation, qui s'entendent de ceux dont la
//     première immatriculation intervient à compter du 1er mars 2020 » (WLTP : 20 g, 50 g, 165 g puis 160 g à compter de 2021) ;
//     l'avantage en nature de l'usage personnel (amortissement, assurance, entretien, carburant) dans la même case ;
//   - BOI-BNC-BASE-40-60-40-20 (21/08/2019), § 40, § 70 et § 210 : les loyers d'un BNC, la ventilation d'un usage mixte, la
//     réintégration sur la ligne « Divers » au prorata du temps de disposition, « un mois en cours étant compté pour un mois
//     entier » (la règle du BNC ; le BIC compte en jours, BOI-BIC-AMT-20-40-50, § 300) ;
//   - BOI-BNC-BASE-30-20 (02/11/2016), § 80 à § 100 : à la cession, les amortissements linéaires sur le prix entier ; le
//     véhicule mixte réduit ENSUITE à sa part professionnelle (l'ordre : le plafond, puis la part — conception 65, H2) ;
//   - lus le 08/12/2026 pour le montant des loyers (VEHLOC2-Q1 (B), `montantDesLoyers`) : CGI, ann. II, art. 206 (Légifrance,
//     version en vigueur depuis le 08/07/2024, décret n° 2024-711 du 05/07/2024), I et II — le coefficient de déduction est le
//     produit des coefficients d'assujettissement (la proportion d'utilisation pour des opérations imposables), de taxation et
//     d'admission —, IV-2-6° — le coefficient d'admission est nul pour les véhicules conçus pour transporter des personnes ou à
//     usages mixtes, hors des exceptions a à g — et 10° — nul aussi pour la location de ces biens ; BOI-TVA-DED-30-30-20
//     (23/07/2025), § 35 (un véhicule de catégorie N n'est pas exclu) et § 36 (un pick-up l'est dès deux rangs de places assises).
//
// CE QUE LE MODULE TAIT, et dit : un véhicule acquis avant 2017 (la notice seule en donne le tableau, sans les conditions de
// date de l'ancien texte), mis en circulation avant le 2 juin 2004, au taux de CO2 ou à la norme non dits, ou dont la norme
// contredit la date de première immatriculation. Jamais un défaut : un refus, avec ses mots.

/** La catégorie fiscale du véhicule : une voiture particulière (le plafond s'applique) ; ou un véhicule hors du plafond — hors
 *  de la catégorie des voitures particulières (un utilitaire), ou nécessaire à l'activité par son objet même (taxi, ambulance,
 *  auto-école, loueur) : BOI-BIC-AMT-20-40-50, § 20 et § 50. */
export type GenreFiscal = 'voiture_particuliere' | 'hors_du_plafond'

/** La méthode de mesure du taux de CO2 lu sur le certificat d'immatriculation (rubrique V.7) : WLTP, ou l'ancienne (NEDC). */
export type NormeCo2 = 'wltp' | 'nedc'

export interface CaracteristiquesDuVehicule {
  genre: GenreFiscal
  norme: NormeCo2 | null
  /** Le taux d'émission de CO2, en grammes par kilomètre, entier. */
  co2: number | null
  /** La date de première mise en circulation (AAAA-MM-JJ). */
  premiereMiseEnCirculation: string | null
  /** La date d'acquisition (AAAA-MM-JJ) — celle du BAILLEUR pour un véhicule loué (BOI-BIC-AMT-20-40-50, § 280). */
  dateAcquisition: string
}

export type PlafondDuVehicule =
  | { sorte: 'plafond'; centimes: number; source: string }
  | { sorte: 'sans_plafond'; raison: string }
  | { sorte: 'refus'; raison: string }

// Les seuils au-delà desquels le plafond tombe à 9 900 €, pour les véhicules qui ne relèvent pas du nouveau dispositif
// d'immatriculation (CGI art. 39, 4, 1°, b ; BOI-BIC-AMT-20-40-50, § 80 ; notice 2035-NOT-SD 2026, renvoi 17) : strictement
// au-dessus, par année d'acquisition. UNE table, une ligne par année ; la dernière vaut « à compter de ».
export const SEUILS_9900_ANCIENNE_NORME: readonly { annee: number; seuil: number }[] = [
  { annee: 2017, seuil: 155 },
  { annee: 2018, seuil: 150 },
  { annee: 2019, seuil: 140 },
  { annee: 2020, seuil: 135 },
  { annee: 2021, seuil: 130 },
]

// Le nouveau dispositif d'immatriculation (WLTP) : CGI art. 39, 4, 1°, a ; notice 2035-NOT-SD 2026, renvoi 17. Le plafond de
// 9 900 € au-delà de 165 g pour un véhicule acquis avant le 1er janvier 2021, de 160 g à compter de cette date.
export const SEUILS_9900_WLTP: readonly { acquisDepuis: string; seuil: number }[] = [
  { acquisDepuis: '2020-03-01', seuil: 165 },
  { acquisDepuis: '2021-01-01', seuil: 160 },
]

export const PREMIERE_IMMATRICULATION_WLTP = '2020-03-01'
export const PREMIERE_CIRCULATION_COUVERTE = '2004-06-02'
export const ACQUISITION_COUVERTE = '2017-01-01'

const EUROS = (e: number) => e * 100
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Le plafond de la base amortissable d'un véhicule, en centimes, ou ce qui l'empêche. */
export function plafondDuVehicule(v: CaracteristiquesDuVehicule): PlafondDuVehicule {
  if (v.genre === 'hors_du_plafond') {
    return { sorte: 'sans_plafond', raison: 'Hors de la catégorie des voitures particulières, ou nécessaire à l’activité par son objet même (taxi, ambulance, auto-école, loueur) : aucun plafond (BOI-BIC-AMT-20-40-50, § 20 et § 50).' }
  }
  if (!DATE.test(v.dateAcquisition)) return { sorte: 'refus', raison: 'La date d’acquisition du véhicule n’est pas une date.' }
  if (v.dateAcquisition < ACQUISITION_COUVERTE) {
    return { sorte: 'refus', raison: 'Un véhicule acquis avant 2017 relève d’un ancien texte que l’application ne calcule pas : le plafond se dit à la main.' }
  }
  if (v.premiereMiseEnCirculation === null || !DATE.test(v.premiereMiseEnCirculation)) {
    return { sorte: 'refus', raison: 'La date de première mise en circulation n’est pas dite : elle décide du tableau des plafonds (certificat d’immatriculation, rubrique B).' }
  }
  if (v.premiereMiseEnCirculation < PREMIERE_CIRCULATION_COUVERTE) {
    return { sorte: 'refus', raison: 'Un véhicule mis en circulation avant le 2 juin 2004 n’est pas dans les tableaux selon le CO2 (BOI-BIC-AMT-20-40-50, § 110) : le plafond se dit à la main.' }
  }
  if (v.norme === null || v.co2 === null) {
    return { sorte: 'refus', raison: 'Le taux de CO2 et sa norme ne sont pas dits (certificat d’immatriculation, rubrique V.7).' }
  }
  if (!Number.isSafeInteger(v.co2) || v.co2 < 0 || v.co2 > 999) {
    return { sorte: 'refus', raison: 'Le taux de CO2 est un nombre entier de grammes par kilomètre.' }
  }
  const nouveauDispositif = v.premiereMiseEnCirculation >= PREMIERE_IMMATRICULATION_WLTP
  if (nouveauDispositif !== (v.norme === 'wltp')) {
    return {
      sorte: 'refus',
      raison: nouveauDispositif
        ? 'Un véhicule immatriculé pour la première fois depuis le 1er mars 2020 relève du nouveau dispositif : son taux de CO2 se lit en norme WLTP.'
        : 'Un véhicule immatriculé pour la première fois avant le 1er mars 2020 ne relève pas du nouveau dispositif : son taux de CO2 se lit dans l’ancienne norme.',
    }
  }
  const co2 = v.co2
  if (nouveauDispositif) {
    const seuil = [...SEUILS_9900_WLTP].reverse().find((s) => v.dateAcquisition >= s.acquisDepuis)?.seuil
      ?? SEUILS_9900_WLTP[0].seuil
    const source = 'CGI art. 39, 4, 1°, a (WLTP) ; notice 2035-NOT-SD 2026, renvoi 17'
    if (co2 < 20) return { sorte: 'plafond', centimes: EUROS(30000), source }
    if (co2 < 50) return { sorte: 'plafond', centimes: EUROS(20300), source }
    if (co2 > seuil) return { sorte: 'plafond', centimes: EUROS(9900), source }
    return { sorte: 'plafond', centimes: EUROS(18300), source }
  }
  const annee = Number(v.dateAcquisition.slice(0, 4))
  const ligne = [...SEUILS_9900_ANCIENNE_NORME].reverse().find((s) => annee >= s.annee)
  if (!ligne) return { sorte: 'refus', raison: 'Un véhicule acquis avant 2017 relève d’un ancien texte que l’application ne calcule pas : le plafond se dit à la main.' }
  const source = 'CGI art. 39, 4, 1°, b ; BOI-BIC-AMT-20-40-50, § 80'
  if (co2 < 20) return { sorte: 'plafond', centimes: EUROS(30000), source }
  if (co2 < 60) return { sorte: 'plafond', centimes: EUROS(20300), source }
  if (co2 > ligne.seuil) return { sorte: 'plafond', centimes: EUROS(9900), source }
  return { sorte: 'plafond', centimes: EUROS(18300), source }
}

/** La part professionnelle de l'année : une fraction EXACTE, jamais un décimal — les kilomètres (12 000 / 20 000) ou un
 *  pourcentage entier (70 / 100). La base tient les mêmes bornes (la contrainte `vehicules_au_reel_part_pro`). */
export interface FractionProfessionnelle { numerateur: number; denominateur: number }
export const DENOMINATEUR_MAXIMUM = 1_000_000

export function refusDeLaFraction(f: FractionProfessionnelle): string | null {
  if (!Number.isSafeInteger(f.numerateur) || !Number.isSafeInteger(f.denominateur)) return 'La part professionnelle se dit en nombres entiers (des kilomètres, ou un pourcentage).'
  if (f.denominateur <= 0 || f.denominateur > DENOMINATEUR_MAXIMUM) return 'Le total de la part professionnelle va de 1 à 1 000 000.'
  if (f.numerateur <= 0 || f.numerateur > f.denominateur) return 'La part professionnelle est plus que rien et au plus le tout.'
  return null
}

/** Les kilomètres professionnels sur les kilomètres de l'année : la fraction, ou un refus. */
export function fractionDesKilometres(kmProfessionnels: number, kmTotaux: number): FractionProfessionnelle | { refus: string } {
  const f = { numerateur: kmProfessionnels, denominateur: kmTotaux }
  const refus = refusDeLaFraction(f)
  return refus ? { refus } : f
}

// `a × n / d` au centime le plus proche. `versLeHaut` : la moitié exacte va vers le haut (un montant NON déductible : on ne
// déduit jamais un demi-centime que la règle ne donne pas) ; sinon vers le bas (un montant déductible). BigInt : le produit
// d'un cumul par un prix passe 2^53 avant les montants qu'admet une colonne `numeric(14,2)`.
function produitAuCentime(a: bigint, n: bigint, d: bigint, versLeHaut: boolean): bigint {
  const signe = a < 0n ? -1n : 1n
  const p = (a < 0n ? -a : a) * n
  const q = p / d
  const r2 = 2n * (p % d)
  const plus = r2 > d || (r2 === d && versLeHaut)
  return signe * (plus ? q + 1n : q)
}

/** La part déductible d'un montant et la part personnelle, pour une fraction professionnelle (la moitié vers le personnel). */
export function partsSelonLaFraction(centimes: number, f: FractionProfessionnelle): { deductible: number; partPersonnelle: number } | { refus: string } {
  const refus = refusDeLaFraction(f)
  if (refus) return { refus }
  if (!Number.isSafeInteger(centimes)) return { refus: 'Le montant n’est pas un nombre entier de centimes.' }
  const deductible = Number(produitAuCentime(BigInt(centimes), BigInt(f.numerateur), BigInt(f.denominateur), false))
  return { deductible, partPersonnelle: centimes - deductible }
}

/** Les frais réels d'un véhicule de l'année (carburant, entretien, assurance, réparations) : la part professionnelle déductible
 *  et la part personnelle, l'« avantage en nature » que le renvoi 17 de CC réintègre (BOI-BNC-BASE-40-60-40-20, § 70). */
export const partsDesFrais = partsSelonLaFraction

export interface PartsDeLaDotation {
  /** La dotation de l'année au registre, telle que la 2035 la porte en CH (le cumul arrondi, jamais l'annuité). */
  dotation: number
  /** La fraction de l'annuité afférente au prix au-delà du plafond (art. 39, 4) : à réintégrer en CC. */
  horsPlafond: number
  /** La part personnelle de la fraction admise (l'usage privé de l'année) : à réintégrer en CC. */
  partPersonnelle: number
  /** Ce qui reste déduit : l'annuité sur la base plafonnée, à proportion de l'usage professionnel. */
  deductible: number
}

/** La part admise d'un cumul : `cumul × plafond / prix`, la moitié vers le bas (vers le non déductible). */
function cumulAdmis(cumul: bigint, plafond: bigint, prix: bigint): bigint {
  return prix <= plafond ? cumul : produitAuCentime(cumul, plafond, prix, false)
}

/** La dotation d'un véhicule du registre, son année, partagée : hors du plafond, part personnelle, déductible. Le plafond
 *  d'abord (la fraction du prix au-delà du plafond ne se déduit jamais, quel que soit l'usage), puis la part professionnelle sur
 *  la fraction admise (conception 65, H2). Les deux arrondis se prennent sur le CUMUL, comme la dotation elle-même : sur la vie du
 *  bien, la part hors du plafond fait exactement le prix moins le plafond. `plafondCentimes` nul : aucun plafond. `sortieLe` :
 *  la date de sortie du bien (conception 63), dont l'année n'amortit que jusqu'à la veille (H1 de la conception 63, le BOFiP
 *  comptant 150 jours pour une cession du 1er juin, BOI-BNC-BASE-30-20, § 90) ; nulle, l'année entière. */
export function partsDeLaDotation(
  bien: BienAmortissable,
  plafondCentimes: number | null,
  annee: number,
  partPro: FractionProfessionnelle,
  sortieLe: string | null,
): PartsDeLaDotation | { refus: string } {
  const refus = refusDeLaFraction(partPro)
  if (refus) return { refus }
  if (plafondCentimes !== null && (!Number.isSafeInteger(plafondCentimes) || plafondCentimes <= 0)) {
    return { refus: 'Le plafond est un nombre entier et positif de centimes.' }
  }
  if (sortieLe !== null && !DATE.test(sortieLe)) return { refus: 'La date de sortie du bien n’est pas une date.' }
  if (sortieLe !== null && sortieLe < `${annee}-01-01`) return { refus: 'Le bien est sorti avant cette année : il n’a plus de dotation.' }
  const prix = BigInt(Math.round(bien.valeur * 100))
  const rangDeFin = sortieLe !== null && sortieLe <= `${annee}-12-31` ? rang360(sortieLe) - 1 : rang360(`${annee}-12-31`)
  const fin = amortissementCumuleCentimes(bien, rangDeFin)
  const debut = amortissementCumuleCentimes(bien, rang360(`${annee - 1}-12-31`))
  const plafond = plafondCentimes === null ? prix : BigInt(plafondCentimes)
  const admisFin = cumulAdmis(fin, plafond, prix)
  const admisDebut = cumulAdmis(debut, plafond, prix)
  const admis = Number(admisFin - admisDebut)
  const parts = partsSelonLaFraction(admis, partPro)
  if ('refus' in parts) return parts
  return {
    dotation: Number(fin - debut),
    horsPlafond: Number((fin - admisFin) - (debut - admisDebut)),
    partPersonnelle: parts.partPersonnelle,
    deductible: parts.deductible,
  }
}

/** La base admise d'un véhicule plafonné (ce que la sortie attend, conception 63 : `base_deductible`) : le plafond, quand le
 *  prix le passe ; nulle sinon (aucune limitation). */
export function baseAdmise(prixCentimes: number, plafond: PlafondDuVehicule): number | null {
  return plafond.sorte === 'plafond' && prixCentimes > plafond.centimes ? plafond.centimes : null
}

/** La part ANNUELLE du loyer non déductible, quand le contrat ne la dit pas (BOI-BIC-AMT-20-40-50, § 280 et § 300) : l'annuité
 *  d'amortissement du bailleur × (prix TTC − plafond) / prix TTC, augmentée de la TVA du loyer (une fraction : 20 / 100). Un
 *  seul arrondi, au centime le plus proche, la moitié vers le haut (un montant non déductible). Le BOFiP arrondit à l'euro en
 *  chemin (§ 310 : 5 437 puis 6 524) ; le module garde les centimes (6 525,00). */
export function partAnnuelleDuLoyer(e: {
  annuiteDuBailleurCentimes: number
  prixTtcCentimes: number
  plafondCentimes: number
  tva: { numerateur: number; denominateur: number }
}): number | { refus: string } {
  const { annuiteDuBailleurCentimes: a, prixTtcCentimes: t, plafondCentimes: p, tva } = e
  if (![a, t, p, tva.numerateur, tva.denominateur].every(Number.isSafeInteger) || a < 0 || t <= 0 || p <= 0
      || tva.numerateur < 0 || tva.denominateur <= 0) {
    return { refus: 'Les montants du bailleur sont des nombres entiers et positifs de centimes.' }
  }
  if (t <= p) return 0
  const n = BigInt(t - p) * BigInt(tva.denominateur + tva.numerateur)
  const d = BigInt(t) * BigInt(tva.denominateur)
  return Number(produitAuCentime(BigInt(a), n, d, true))
}

/** Les mois de l'année où le véhicule loué était à disposition, « un mois en cours étant compté pour un mois entier »
 *  (BOI-BNC-BASE-40-60-40-20, § 210). `fin` nulle : toujours loué au 31 décembre. */
export function moisDeDisposition(debut: string, fin: string | null, annee: number): number | { refus: string } {
  if (!DATE.test(debut) || (fin !== null && !DATE.test(fin))) return { refus: 'Les dates de la location ne sont pas des dates.' }
  if (fin !== null && fin < debut) return { refus: 'La location finit avant de commencer.' }
  const premier = debut < `${annee}-01-01` ? 1 : debut.slice(0, 4) === String(annee) ? Number(debut.slice(5, 7)) : 13
  const dernier = fin === null || fin > `${annee}-12-31` ? 12 : fin.slice(0, 4) === String(annee) ? Number(fin.slice(5, 7)) : 0
  return Math.max(dernier - premier + 1, 0)
}

/** La part du loyer à réintégrer pour l'année : la part annuelle × les mois de disposition / 12, la moitié vers le haut. */
export function partDuLoyerDeLAnnee(annuelleCentimes: number, mois: number): number | { refus: string } {
  if (!Number.isSafeInteger(annuelleCentimes) || annuelleCentimes < 0) return { refus: 'La part annuelle est un nombre entier et positif de centimes.' }
  if (!Number.isSafeInteger(mois) || mois < 0 || mois > 12) return { refus: 'Les mois de disposition vont de 0 à 12.' }
  return Number(produitAuCentime(BigInt(annuelleCentimes), BigInt(mois), 12n, true))
}

/** Les loyers de l'année partagés : la part hors du plafond (entière, quel que soit l'usage), puis, sur le reste, la part
 *  professionnelle déductible et la part personnelle (le même ordre que la dotation, conception 65, H2). Les loyers sont ceux
 *  que leurs pièces retiennent en charge (`montantDesLoyers`) : le calcul ne les convertit pas. */
export function partsDuLoyer(loyersCentimes: number, horsPlafondCentimes: number, partPro: FractionProfessionnelle):
  { horsPlafond: number; partPersonnelle: number; deductible: number } | { refus: string } {
  if (!Number.isSafeInteger(loyersCentimes) || !Number.isSafeInteger(horsPlafondCentimes) || horsPlafondCentimes < 0) {
    return { refus: 'Les loyers et leur part non déductible sont des nombres entiers de centimes.' }
  }
  if (horsPlafondCentimes > loyersCentimes) return { refus: 'La part non déductible passe les loyers de l’année : relire le contrat.' }
  const parts = partsSelonLaFraction(loyersCentimes - horsPlafondCentimes, partPro)
  if ('refus' in parts) return parts
  return { horsPlafond: horsPlafondCentimes, ...parts }
}

/** Le montant des loyers de l'année qu'une location tient (VEHLOC2-Q1 (B), tranchée par le cabinet le 08/12/2026 : « hors taxe
 *  quand le dossier est redevable et que la TVA des loyers se déduit ; TTC sinon ») : celui que ses pièces de loyer retiennent
 *  en charge (lib/montantRetenu.ts), pour que la part personnelle se tire de la base même de la charge qu'elle corrige.
 *  - Une voiture particulière : `ttc`. La TVA de sa location ne se déduit pas (CGI, ann. II, art. 206, IV-2-6° et 10° :
 *    coefficient d'admission nul ; ses exceptions a à g — la revente, la location par le loueur, l'enseignement de la conduite,
 *    le transport public… — ne visent pas la voiture d'un praticien),
 *    et la part non déductible de l'art. 39, 4 se calcule TVA comprise (BOI-BIC-AMT-20-40-50, § 280 et § 300).
 *  - Hors du plafond : `selon_la_deduction` — hors taxe quand le dossier est redevable et déduit la TVA de ces loyers (un
 *    utilitaire de catégorie N, BOI-TVA-DED-30-30-20, § 35), TTC sinon (un pick-up à deux rangs de places assises, § 36 ; un
 *    dossier exonéré ou en franchise).
 *  La base ne le sait pas sûrement : rien ne lie une pièce de loyer à sa ligne, et le genre ne dit pas la catégorie du véhicule.
 *  Le libellé le dit donc au cabinet, sans colonne de plus, et le calcul (`partsDuLoyer`) est le même. */
export type MontantDesLoyers = 'ttc' | 'selon_la_deduction'

export function montantDesLoyers(genre: GenreFiscal): MontantDesLoyers {
  return genre === 'voiture_particuliere' ? 'ttc' : 'selon_la_deduction'
}
