// LES DÉDUCTIONS PROPRES AU MÉDECIN CONVENTIONNÉ DE SECTEUR I (04/12/2026, conception
// docs/conceptions/67-deductions-du-medecin-conventionne.md). Un module PUR : aucune lecture, aucun branchement — ni le moteur de
// la 2035 (lib/declaration2035*, lib/cases2035.ts) ni un écran ne l'appellent encore. Il rend, pour un exercice, ce que le cabinet
// porterait dans trois cases « dont » de la ligne 43 de la 2035-B (« Divers à déduire », CL), ou la raison pour laquelle une
// déduction ne se pratique pas.
//
// SOURCES, LUES LE 04/12/2026 :
//   - BOFiP, BOI-BNC-SECT-40, « BNC - Régimes sectoriels - Médecins conventionnés », version en vigueur du 28/08/2024
//     (https://bofip.impots.gouv.fr/doctrine/pgp/5962-PGP) : § 20 (les catégories de médecins visées), § 30 (le secteur II
//     exclu), § 90 à 100 (la déclaration contrôlée, le secteur I seul), § 120 à 140 (la déduction de 2 %), § 150 (la société de
//     personnes), § 160 (le groupe III et les 3 %, remarques 1 et 2), § 180 (la déclaration souscrite dans le délai légal), § 200
//     à 220 (biologistes, anatomo-cyto-pathologistes, cabinet de groupe) ; RES n° 2011/20 (FP) du 05/07/2011 (les plus-values
//     hors de l'assiette des 2 %).
//   - BOFiP, BOI-BAREME-000025, « Médecins conventionnés du groupe III - Barème de la déduction opérée », version en vigueur du
//     05/08/2015 (https://bofip.impots.gouv.fr/bofip/6572-PGP.html/identifiant=BOI-BAREME-000025-20150805) : quatre barèmes,
//     recopiés plus bas tranche par tranche.
//   - Notice 2035-NOT-SD 2026, renvois (21) et (26), et formulaire 2035-B-SD 2026, ligne 43 : DF (les 2 %), DG (les 3 %), DH (le
//     groupe III) ; DG et DH rendus au revenu brut social, pas DF (lu par lib/saisies2035.ts et docs/referentiel, NOT-124 à 126 et
//     NOT-142).
//
// CE QUE LE MODULE NE DEVINE PAS. Chaque entrée est OBLIGATOIRE : une entrée absente, d'un mauvais type, ou un montant qui n'est
// pas un nombre entier de centimes positif ou nul REFUSE tout le calcul, et le refus le dit (aucun défaut silencieux). Les deux
// assiettes (les recettes brutes des 2 %, les honoraires conventionnels du groupe III et des 3 %) sont DONNÉES par l'appelant :
// le module ne les tire d'aucune ligne de la 2035, la question est posée au cabinet (MEDS1-Q2 et Q3).
//
// L'ARRONDI. Tout en centimes entiers. Les 2 % et les 3 % s'arrondissent au centime le plus proche, la moitié vers le haut
// (hypothèse H6 de la conception) ; l'arrondi à l'euro est celui de la 2035, pas d'ici.

export type CategorieDuGroupeIII =
  | 'omnipraticien'
  | 'specialiste_medical'
  // Imprimé « Chirurgiens et spécialistes médicaux » au barème ; le § 20 de BOI-BNC-SECT-40 nomme « chirurgiens, spécialistes
  // chirurgicaux ». Lecture retenue par le cabinet le 07/12/2026 (MEDS1-Q4 (A)), la catégorie qu'il choisit.
  | 'chirurgien'
  | 'electroradiologiste_qualifie'

export const CATEGORIES_DU_GROUPE_III: readonly CategorieDuGroupeIII[] = [
  'omnipraticien', 'specialiste_medical', 'chirurgien', 'electroradiologiste_qualifie',
]

/** Une tranche du barème : honoraires conventionnels jusqu'à `jusqua` centimes inclus (null : au-delà), et la déduction. */
interface Tranche {
  jusqua: number | null
  deduction: number
}

const t = (jusquaEuros: number | null, deductionEuros: number): Tranche => ({
  jusqua: jusquaEuros === null ? null : jusquaEuros * 100,
  deduction: deductionEuros * 100,
})

// BOI-BAREME-000025, au mot près pour les bornes : « N'excédant pas X », « Compris entre X et Y », « Supérieur à Z ». Une borne
// commune à deux tranches (12 150 € est la fin de l'une et le début de l'autre) se range dans la PREMIÈRE : la tranche suivante
// commence au-delà, comme « N'excédant pas » et « Supérieur à » le disent aux deux bouts (hypothèse H5, MEDS1-Q5).
export const BAREME_DU_GROUPE_III: Readonly<Record<CategorieDuGroupeIII, readonly Tranche[]>> = {
  omnipraticien: [
    t(9_100, 770), t(12_150, 920), t(15_200, 1_220), t(18_250, 1_530), t(21_300, 1_830),
    t(24_350, 2_140), t(27_400, 2_440), t(30_450, 2_750), t(null, 3_050),
  ],
  specialiste_medical: [
    t(9_100, 770), t(12_150, 920), t(16_750, 1_220), t(19_800, 1_530), t(22_850, 1_830),
    t(25_900, 2_140), t(28_950, 2_440), t(32_000, 2_750), t(null, 3_050),
  ],
  chirurgien: [
    t(9_100, 770), t(15_200, 920), t(18_250, 1_220), t(22_850, 1_530), t(27_400, 1_830),
    t(30_450, 2_140), t(33_500, 2_440), t(36_550, 2_750), t(null, 3_050),
  ],
  electroradiologiste_qualifie: [
    t(15_200, 770), t(24_350, 920), t(33_500, 1_220), t(41_150, 1_530), t(48_750, 1_830),
    t(51_800, 2_140), t(57_900, 2_440), t(64_000, 2_750), t(null, 3_050),
  ],
}

// Les années que le module sait juger. Avant 2023, le groupe III et les 3 % ne se cumulaient pas avec l'absence de majoration de
// 25 % (BOI-BNC-SECT-40 § 160, remarques 1 et 2 : condition sans objet depuis les revenus de 2023, écartée pour le passé non
// prescrit par la CEDH) : hors du module. Après 2026, aucune règle lue. 2026 : la doctrine lue est en vigueur au 04/12/2026, mais
// la loi de finances pour 2026 promulguée n'a pas été lue sur Légifrance (MEDS1-Q1) — dit en avertissement, jamais tu.
export const PREMIERE_ANNEE_JUGEE = 2023
export const DERNIERE_ANNEE_JUGEE = 2026
export const ANNEES_A_CONFIRMER: readonly number[] = [2026]

export type Secteur = 'secteur_1' | 'secteur_2' | 'non_conventionne'
export type Regime = 'declaration_controlee' | 'micro_bnc'
export type Exercice = 'individuel' | 'societe_de_personnes'
export type DepotDeLa2035 = 'deposee_dans_le_delai' | 'deposee_hors_delai' | 'pas_encore_deposee'

export interface EntreeDesDeductions {
  annee: number
  secteur: Secteur
  regime: Regime
  exercice: Exercice
  depot: DepotDeLa2035
  categorie: CategorieDuGroupeIII
  /** Le médecin a choisi la déduction de 2 % pour l'année (BOI-BNC-SECT-40 § 130 : a priori, au 1er janvier). */
  option2Pourcent: boolean
  /** Les frais couverts par les 2 % (représentation, réception…) inscrits à un poste de CHARGES de l'année, en centimes. */
  fraisCouvertsEnChargesCentimes: number
  /** L'assiette des 2 % : les recettes brutes, dépassements DE et DP compris, plus-values exclues, en centimes. */
  recettesBrutesCentimes: number
  /** L'assiette du groupe III et des 3 % : le total des honoraires conventionnels, en centimes. */
  honorairesConventionnelsCentimes: number
}

export type Deduction =
  | { retenue: true; centimes: number }
  | { retenue: false; raison: string }

export interface DeductionsDuMedecin {
  /** Case DF : la déduction de 2 %. */
  df: Deduction
  /** Case DG : la déduction complémentaire de 3 %. */
  dg: Deduction
  /** Case DH : la déduction du groupe III. */
  dh: Deduction
  /** Ce qui ne refuse rien mais se dit (la 2035 pas encore déposée, l'année à confirmer). */
  avertissements: string[]
}

export type ResultatDesDeductions =
  | { ok: true; deductions: DeductionsDuMedecin }
  | { ok: false; refus: string[] }

const SECTEURS: readonly Secteur[] = ['secteur_1', 'secteur_2', 'non_conventionne']
const REGIMES: readonly Regime[] = ['declaration_controlee', 'micro_bnc']
const EXERCICES: readonly Exercice[] = ['individuel', 'societe_de_personnes']
const DEPOTS: readonly DepotDeLa2035[] = ['deposee_dans_le_delai', 'deposee_hors_delai', 'pas_encore_deposee']

const estCentimes = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

/** `pourcent` % de `centimes`, arrondi au centime le plus proche, la moitié vers le haut (entiers seulement). */
export function pourcentArrondi(centimes: number, pourcent: number): number {
  return Math.floor((centimes * pourcent + 50) / 100)
}

/** La déduction du groupe III d'une catégorie pour des honoraires conventionnels en centimes (BOI-BAREME-000025). */
export function deductionDuGroupeIII(categorie: CategorieDuGroupeIII, honorairesCentimes: number): number {
  const bareme = BAREME_DU_GROUPE_III[categorie]
  for (const tranche of bareme) {
    if (tranche.jusqua === null || honorairesCentimes <= tranche.jusqua) return tranche.deduction
  }
  // Inatteignable : la dernière tranche de chaque barème est ouverte.
  throw new Error(`barème du groupe III sans tranche ouverte : ${categorie}`)
}

/** Les refus de FORME : une entrée absente ou hors de son domaine. Vide quand l'entrée est complète. */
function refusDeForme(e: Partial<Record<keyof EntreeDesDeductions, unknown>>): string[] {
  const refus: string[] = []
  if (typeof e.annee !== 'number' || !Number.isInteger(e.annee)) refus.push('l’année de l’exercice manque')
  else if (e.annee < PREMIERE_ANNEE_JUGEE || e.annee > DERNIERE_ANNEE_JUGEE) {
    refus.push(`l’année ${e.annee} n’est pas jugée : seules les années ${PREMIERE_ANNEE_JUGEE} à ${DERNIERE_ANNEE_JUGEE} le sont`)
  }
  if (!SECTEURS.includes(e.secteur as Secteur)) refus.push('le secteur conventionnel du médecin manque')
  if (!REGIMES.includes(e.regime as Regime)) refus.push('le régime d’imposition manque')
  if (!EXERCICES.includes(e.exercice as Exercice)) refus.push('le mode d’exercice (individuel ou en société) manque')
  if (!DEPOTS.includes(e.depot as DepotDeLa2035)) refus.push('l’état du dépôt de la déclaration n° 2035 manque')
  if (!CATEGORIES_DU_GROUPE_III.includes(e.categorie as CategorieDuGroupeIII)) refus.push('la catégorie du médecin au barème du groupe III manque')
  if (typeof e.option2Pourcent !== 'boolean') refus.push('le choix de la déduction de 2 % manque')
  if (!estCentimes(e.fraisCouvertsEnChargesCentimes)) refus.push('les frais couverts par les 2 % inscrits en charges manquent, ou ne sont pas un montant en centimes positif ou nul')
  if (!estCentimes(e.recettesBrutesCentimes)) refus.push('les recettes brutes manquent, ou ne sont pas un montant en centimes positif ou nul')
  if (!estCentimes(e.honorairesConventionnelsCentimes)) refus.push('les honoraires conventionnels manquent, ou ne sont pas un montant en centimes positif ou nul')
  return refus
}

/**
 * Les trois déductions d'un médecin conventionné pour un exercice. Un refus de forme refuse tout ; une condition du BOFiP qui
 * manque écarte chaque déduction qu'elle touche, avec sa raison.
 */
export function deductionsDuMedecinConventionne(entree: EntreeDesDeductions): ResultatDesDeductions {
  const forme = refusDeForme(entree ?? {})
  if (forme.length > 0) return { ok: false, refus: forme }
  const e = entree

  // Les conditions communes aux trois : le secteur I (§ 30, § 100), la déclaration contrôlée (§ 90 ; le micro-BNC n'a que son
  // abattement), la 2035 souscrite dans le délai légal (§ 180). Le cabinet de groupe et la société de personnes sont hors du
  // module (§ 150, § 220 : une part par associé, une société composée de seuls médecins de secteur I ; MEDS1-Q6).
  const commune = e.secteur !== 'secteur_1'
    ? (e.secteur === 'secteur_2'
      ? 'un médecin de secteur II n’y a pas droit (BOI-BNC-SECT-40 § 30)'
      : 'un médecin non conventionné n’y a pas droit (BOI-BNC-SECT-40 § 10 et 100)')
    : e.regime !== 'declaration_controlee'
      ? 'ces déductions sont des modalités de la déclaration contrôlée ; au micro-BNC, seul l’abattement du régime s’applique (BOI-BNC-SECT-40 § 90 à 110)'
      : e.depot === 'deposee_hors_delai'
        ? 'la déclaration n° 2035 n’a pas été souscrite dans le délai légal : le régime particulier est perdu, même régularisé (BOI-BNC-SECT-40 § 180)'
        : e.exercice !== 'individuel'
          ? 'l’exercice en société ou en cabinet de groupe se calcule associé par associé (BOI-BNC-SECT-40 § 150 et 220) : hors du calcul de l’application'
          : null

  const avertissements: string[] = []
  if (commune === null && e.depot === 'pas_encore_deposee') {
    avertissements.push('déductions perdues si la déclaration n° 2035 n’est pas souscrite dans le délai légal (BOI-BNC-SECT-40 § 180)')
  }
  if (commune === null && ANNEES_A_CONFIRMER.includes(e.annee)) {
    avertissements.push(`année ${e.annee} : la doctrine lue (BOI-BNC-SECT-40 du 28/08/2024, BOI-BAREME-000025 du 05/08/2015) est en vigueur, mais la loi de finances pour ${e.annee} n’a pas été lue sur Légifrance — à confirmer`)
  }

  if (commune !== null) {
    const ecartee: Deduction = { retenue: false, raison: commune }
    return { ok: true, deductions: { df: ecartee, dg: ecartee, dh: ecartee, avertissements } }
  }

  // Les 2 % (§ 120 à 130) : sur option, pour l'année entière ; exclusifs des frais réels qu'ils couvrent — une inscription en
  // charges vaut renoncement.
  const df: Deduction = !e.option2Pourcent
    ? { retenue: false, raison: 'le médecin n’a pas choisi la déduction de 2 % pour cette année : ses frais se déduisent pour leur montant réel' }
    : e.fraisCouvertsEnChargesCentimes > 0
      ? { retenue: false, raison: 'des frais que couvrent les 2 % sont inscrits en charges : cette inscription vaut renoncement à l’option pour l’année (BOI-BNC-SECT-40 § 130)' }
      : { retenue: true, centimes: pourcentArrondi(e.recettesBrutesCentimes, 2) }

  // Le groupe III et les 3 %, sur la même assiette (§ 160) ; ni option ni lien avec les 2 %.
  const dh: Deduction = { retenue: true, centimes: deductionDuGroupeIII(e.categorie, e.honorairesConventionnelsCentimes) }
  const dg: Deduction = { retenue: true, centimes: pourcentArrondi(e.honorairesConventionnelsCentimes, 3) }
  // La première tranche n'a pas de plancher : sur des honoraires conventionnels faibles, le barème rend plus qu'eux. Lu tel quel,
  // dit (MEDS1-Q7).
  if (dh.centimes > e.honorairesConventionnelsCentimes) {
    avertissements.push('la déduction du groupe III dépasse les honoraires conventionnels de l’année : le barème n’a pas de plancher, à vérifier')
  }

  return { ok: true, deductions: { df, dg, dh, avertissements } }
}
