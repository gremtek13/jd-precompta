// LA PART NON DÉDUCTIBLE D'UNE PIÈCE DE DÉPENSE — la règle, en centimes entiers (conception 64,
// docs/conceptions/64-part-non-deductible-d-une-piece.md). Un module pur : ni lecture, ni écriture, aucun import de supabase.ts.
//
// Deux raisons, une liste FERMÉE, et rien d'autre ne retranche une part d'une pièce :
//
// 1. LES REPAS PRIS SUR LE LIEU D'EXERCICE (BOI-BNC-BASE-40-60-60, § 40 à § 170). Seuls les frais SUPPLÉMENTAIRES se déduisent :
//    la valeur du repas pris au domicile est une dépense personnelle (§ 120, § 130), et ce qui passe la limite d'un repas normal
//    aussi, sauf circonstances exceptionnelles que le contribuable justifie (§ 140 à § 160). Le déductible est donc la différence
//    entre la limite et la valeur du domicile (§ 170) — et, sous la limite, entre la dépense et la valeur du domicile. Les deux
//    montants sont TOUTES TAXES COMPRISES et changent chaque année : ils vivent ICI SEULEMENT (`MONTANTS_DES_REPAS`), jamais
//    recopiés en base, dans l'assistant ni dans un écran — le barème kilométrique en a eu trois copies, confrontées par deux
//    tests ; la base garde, sur la pièce, les deux montants APPLIQUÉS (la trace du calcul), et vérifie l'arithmétique, pas eux.
//    Un millésime absent se refuse : jamais l'année d'avant en silence. Un repas d'affaires, avec un client ou un confrère, ou
//    pris au cours d'un déplacement (§ 10), n'est pas un « frais supplémentaire de repas » : aucune part ne s'y pose.
//
// 2. LA DÉPENSE À USAGE MIXTE (BOI-BNC-BASE-40-10, § 240) : seule la part d'utilisation professionnelle est une charge — le local
//    au domicile, le téléphone, l'électricité, l'abonnement à internet. La part se dit en fraction EXACTE (173/441 de la surface,
//    l'exemple du Conseil d'État que cite le § 240) ou en pourcentage entier (70 % = 70/100) ; jamais en décimal.
//
// L'ARRONDI, DIT : la part déductible se calcule exactement puis s'arrondit au centime LE PLUS PROCHE, un demi-centime exact
// allant à la part personnelle (on ne déduit jamais un demi-centime que la règle ne donne pas) ; la part personnelle est le
// reste, pour que les deux fassent la pièce au centime. Le sens de l'arrondi se rend avec la part, et l'écran le dit.
//
// La base redit ces deux calculs en entiers (supabase/schema/…_part_personnelle_des_pieces.sql : la fonction qui
// pose la part et la contrainte de la pièce) ; partNonDeductible.test.ts les confronte au texte de la migration.

/**
 * LE DRAPEAU DU BRANCHEMENT (conception 64, § 8), LEVÉ avec la migration `part_personnelle_des_pieces` (PARTND-migration (A),
 * PARTNDM-Q2 (A) : les écritures d'abord, puis la levée). Baissé, rien ne lisait ses colonnes ni n'appelait ses fonctions — la fiche d'une pièce ne monte pas la section de la part
 * (pages/dossier/PartNonDeductibleDeLaPiece.tsx), et sa lecture (lib/partNonDeductibleLecture.ts) ne part pas. Il se lève le
 * jour du collage, AVEC les moteurs (la 2035, la CA3, les écritures, le FEC) : une part posée qu'aucun moteur ne lirait serait
 * dite « hors de la charge » sans l'être.
 */
export const PART_NON_DEDUCTIBLE_PREVUE = true

export type RaisonPartNonDeductible = 'repas' | 'usage_mixte'

/** Les deux montants d'un millésime, en centimes TTC, et d'où ils viennent. */
export interface MontantsDesRepas {
  readonly millesime: number
  /** La valeur forfaitaire du repas pris au domicile (§ 130). */
  readonly valeurDomicileCentimes: number
  /** La limite au-delà de laquelle la dépense est excessive (§ 170). */
  readonly limiteCentimes: number
  readonly source: string
}

// UNE ligne par millésime, ajoutée à la main sur la publication du BOFiP de l'année (le texte est mis à jour en février).
// La liste est figée par son test : ajouter une année est un acte explicite, et une valeur changée se voit.
export const MONTANTS_DES_REPAS: readonly MontantsDesRepas[] = [
  {
    millesime: 2025, valeurDomicileCentimes: 545, limiteCentimes: 2110,
    source: 'BOI-BNC-BASE-40-60-60-20250219, § 130 (5,45 € TTC) et § 170 (21,10 € TTC)',
  },
  {
    millesime: 2026, valeurDomicileCentimes: 550, limiteCentimes: 2140,
    source: 'BOI-BNC-BASE-40-60-60-20260218, § 130 (5,50 € TTC) et § 170 (21,40 € TTC), repris par la version du 22/07/2026',
  },
]

/** Les montants d'un millésime, ou null s'ils ne sont pas saisis. */
export function montantsDesRepas(millesime: number): MontantsDesRepas | null {
  return MONTANTS_DES_REPAS.find((m) => m.millesime === millesime) ?? null
}

// Les bornes que la base tient aussi (la contrainte `pieces_part_personnelle`) : au-delà, la saisie est une faute de frappe.
export const NOMBRE_DE_REPAS_MAXIMUM = 1000
export const DENOMINATEUR_MAXIMUM = 10000

export type Arrondi = 'aucun' | 'au_centime_inferieur' | 'au_centime_superieur'

export type PartCalculee =
  | {
      readonly ok: true
      readonly raison: RaisonPartNonDeductible
      /** Ce qui reste en charge (signé comme la pièce). */
      readonly deductibleCentimes: number
      /** Ce qui sort de la charge : un prélèvement de l'exploitant (signé comme la pièce). */
      readonly personnelleCentimes: number
      /** Le sens de l'arrondi de la part déductible. */
      readonly arrondi: Arrondi
    }
  | { readonly ok: false; readonly refus: string }

export type PartDesRepas =
  | (Extract<PartCalculee, { ok: true }> & {
      readonly montants: MontantsDesRepas
      readonly nombre: number
      /** La part personnelle qui est la valeur du repas pris au domicile (§ 120). */
      readonly dontDomicileCentimes: number
      /** La part personnelle qui passe la limite d'un repas normal (§ 160). */
      readonly dontExcedentCentimes: number
    })
  | { readonly ok: false; readonly refus: string }

const entier = (n: number) => Number.isSafeInteger(n)

// LES REPAS : le montant TTC de la note, le nombre de repas qu'elle paie (dit, jamais un défaut : une note mensuelle d'un
// restaurant en porte vingt), le millésime (l'année du repas, la date de la pièce — la base le vérifie).
// Plusieurs repas sur une note : la règle s'applique au total, N valeurs du domicile et N limites (conception 64, H2) — exacte
// quand les repas ont un prix comparable ; un repas sous la valeur du domicile ou au-delà de la limite se pose à part.
export function partDesRepas(entree: { ttcCentimes: number; nombreDeRepas: number; millesime: number }): PartDesRepas {
  const { ttcCentimes: ttc, nombreDeRepas: n, millesime } = entree
  if (!entier(ttc) || !entier(n) || !entier(millesime)) return { ok: false, refus: 'Les montants se donnent en centimes entiers, le nombre de repas et l\'année en entiers.' }
  if (n < 1 || n > NOMBRE_DE_REPAS_MAXIMUM) {
    return { ok: false, refus: `Le nombre de repas de la note va de 1 à ${NOMBRE_DE_REPAS_MAXIMUM}.` }
  }
  if (ttc <= 0) return { ok: false, refus: 'Une note de repas a un montant TTC positif : un avoir ne porte pas de part de repas.' }
  const montants = montantsDesRepas(millesime)
  if (!montants) {
    return { ok: false, refus: `Les montants des repas de ${millesime} ne sont pas saisis dans l'application : la part ne se calcule pas (jamais avec ceux d'une autre année).` }
  }
  const plafond = n * montants.limiteCentimes
  const domicile = n * montants.valeurDomicileCentimes
  const deductible = Math.max(0, Math.min(ttc, plafond) - domicile)
  return {
    ok: true, raison: 'repas', deductibleCentimes: deductible, personnelleCentimes: ttc - deductible, arrondi: 'aucun',
    montants, nombre: n, dontDomicileCentimes: Math.min(ttc, domicile), dontExcedentCentimes: Math.max(0, ttc - plafond),
  }
}

export interface FractionProfessionnelle {
  readonly numerateur: number
  readonly denominateur: number
}

/** Un pourcentage entier, 70 → 70/100 ; null pour un pourcentage qui n'est pas un entier de 1 à 99. */
export function fractionDuPourcentage(pourcentage: number): FractionProfessionnelle | null {
  if (!entier(pourcentage) || pourcentage < 1 || pourcentage > 99) return null
  return { numerateur: pourcentage, denominateur: 100 }
}

// La part au centime d'un montant entier : `centimes × n / d`, exact, puis au plus proche, la moitié vers le bas (en valeur
// absolue : vers la part personnelle). Le signe suit le montant. La base fait le même calcul en `bigint`.
// En BigInt : le produit d'une TVA par un TTC passe 2^53 bien avant les montants qu'une colonne `numeric(12,2)` admet.
export function partAuCentime(centimes: number, fraction: FractionProfessionnelle): { centimes: number; arrondi: Arrondi } {
  const produit = BigInt(Math.abs(centimes)) * BigInt(fraction.numerateur)
  const d = BigInt(fraction.denominateur)
  const quotient = produit / d
  const reste = produit % d
  const haut = 2n * reste > d
  const absolu = Number(quotient + (haut ? 1n : 0n))
  const arrondi: Arrondi = reste === 0n ? 'aucun' : haut ? 'au_centime_superieur' : 'au_centime_inferieur'
  return { centimes: centimes < 0 ? -absolu : absolu, arrondi }
}

// L'USAGE MIXTE : le montant de la pièce (TTC, signé : l'avoir d'une facture mixte se partage comme elle) et la fraction
// professionnelle, strictement entre rien et le tout — une dépense entièrement personnelle n'est pas une pièce du cabinet, une
// dépense entièrement professionnelle n'a pas de part à poser.
export function partDUsageMixte(entree: { ttcCentimes: number; fraction: FractionProfessionnelle }): PartCalculee {
  const { ttcCentimes: ttc, fraction } = entree
  if (!entier(ttc) || !entier(fraction.numerateur) || !entier(fraction.denominateur)) {
    return { ok: false, refus: 'Le montant se donne en centimes entiers, la part professionnelle en fraction d\'entiers.' }
  }
  if (ttc === 0) return { ok: false, refus: 'Une pièce de zéro euro n\'a rien à partager.' }
  if (fraction.denominateur < 2 || fraction.denominateur > DENOMINATEUR_MAXIMUM
      || fraction.numerateur < 1 || fraction.numerateur >= fraction.denominateur) {
    return { ok: false, refus: `La part professionnelle est une fraction strictement entre 0 et 1, d'un dénominateur d'au plus ${DENOMINATEUR_MAXIMUM}.` }
  }
  const pro = partAuCentime(ttc, fraction)
  return { ok: true, raison: 'usage_mixte', deductibleCentimes: pro.centimes, personnelleCentimes: ttc - pro.centimes, arrondi: pro.arrondi }
}

// CE QUE LA PART FAIT À L'ÉCRITURE D'UNE PIÈCE (le lot du branchement, conception 64, § 5) : la part personnelle est TTC et
// sort ENTIÈRE vers le compte de l'exploitant, sa TVA comprise — pour un assujetti, la TVA de la part personnelle ne se déduit
// pas (le coefficient d'assujettissement, CGI ann. II art. 206, II ; BOI-TVA-DED-20-10-10, § 1 et § 10). La TVA déductible est
// la part professionnelle de la TVA, au centime le plus proche, la moitié vers la part personnelle ; la charge, le reste du
// professionnel. Charge + TVA déductible + part personnelle = TTC, au centime. Pour un dossier non assujetti, la charge est le
// TTC professionnel et aucune TVA ne se ventile (lib/montantRetenu.ts). Une pièce d'assujetti dont HT + TVA ≠ TTC se refuse :
// ce n'est pas ici qu'on devine laquelle des trois est fausse (`remedeDuDesequilibre`).
export type PartageDeLaPiece =
  | { readonly ok: true; readonly chargeCentimes: number; readonly tvaDeductibleCentimes: number; readonly personnelleCentimes: number }
  | { readonly ok: false; readonly refus: string }

export function partageDeLaPiece(entree: {
  htCentimes: number | null; tvaCentimes: number | null; ttcCentimes: number; personnelleCentimes: number; assujettiTva: boolean
}): PartageDeLaPiece {
  const { htCentimes: ht, tvaCentimes: tva, ttcCentimes: ttc, personnelleCentimes: perso, assujettiTva } = entree
  if (ttc === 0 || Math.sign(perso) * Math.sign(ttc) < 0 || Math.abs(perso) > Math.abs(ttc)) {
    return { ok: false, refus: 'La part personnelle va de zéro au montant TTC de la pièce, dans son sens.' }
  }
  const pro = ttc - perso
  if (!assujettiTva) return { ok: true, chargeCentimes: pro, tvaDeductibleCentimes: 0, personnelleCentimes: perso }
  if (ht == null || tva == null || ht + tva !== ttc) {
    return { ok: false, refus: 'Le hors taxe et la TVA de la pièce ne font pas son TTC : corrigez la pièce avant d\'en partager la TVA.' }
  }
  if (tva === 0) return { ok: true, chargeCentimes: pro, tvaDeductibleCentimes: 0, personnelleCentimes: perso }
  // La TVA professionnelle : tva × pro / ttc, en entiers (les deux sont du même signe que la pièce).
  const tvaPro = partAuCentime(tva, { numerateur: Math.abs(pro), denominateur: Math.abs(ttc) }).centimes
  return { ok: true, chargeCentimes: pro - tvaPro, tvaDeductibleCentimes: tvaPro, personnelleCentimes: perso }
}

// La phrase de l'arrondi, pour l'écran : rien quand le calcul tombe juste.
export function phraseDeLArrondi(arrondi: Arrondi): string | null {
  if (arrondi === 'aucun') return null
  return arrondi === 'au_centime_superieur'
    ? 'La part déductible est arrondie au centime supérieur, le plus proche ; la part personnelle en est le reste.'
    : 'La part déductible est arrondie au centime inférieur (le plus proche, ou un demi-centime laissé à la part personnelle) ; la part personnelle en est le reste.'
}
