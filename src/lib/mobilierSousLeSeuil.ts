import { clePoste } from './cases2035'
import { formatMoney } from './format'
import { POSTE_DU_PETIT_OUTILLAGE } from './petitOutillageAuDelaDuSeuil'

// LE MOBILIER SOUS LE SEUIL DES 500 € : L'ÉQUIPEMENT INITIAL ET LE RENOUVELLEMENT COMPLET (référentiel des règles, FRA-060 et
// FRA-061 ; docs/referentiel/comparaison-8-bnc-complement.txt). Un praticien qui s'installe meuble son cabinet — bureau, sièges de
// la salle d'attente, armoires — souvent par pièces de moins de 500 € chacune, que le cabinet range sous le poste « Petit
// outillage » (ligne 19 de la 2035-A, déduite d'un coup). La tolérance des 500 € ne couvre pourtant pas ces meubles-là.
//
// SOURCE, LUE LE 05/12/2026 : BOI-BNC-BASE-40-60-30-20120912 (bofip.impots.gouv.fr, 4659-PGP, « version en vigueur du 12/09/2012 à
// aujourd'hui »).
//   § 180 : « Sont également concernés les achats de meubles « meublants » de bureau », limités, pour un bien donné, à un petit
//           nombre d'unités par exercice ;
//   § 190 : « Ces achats doivent donc résulter du renouvellement constant du mobilier installé. La mesure n'est notamment
//           applicable ni à l'équipement initial en mobilier d'un immeuble de bureaux, ni au renouvellement complet de ce mobilier,
//           même si la valeur unitaire de chaque meuble est inférieure à 500 € HT. Toutefois, cet aspect ne sera pas examiné
//           lorsque le total des acquisitions de l'exercice n'excède pas cette limite. »
//
// CE QUE LE MODULE FAIT. L'application ne sait pas quelles pièces sont des meubles : la catégorie n'en dit rien. Elle sait le
// montant que la 2035 compte au poste « Petit outillage » d'un exercice. Quand ce montant n'excède pas 500 €, les acquisitions de
// mobilier qu'il contient n'excèdent pas non plus 500 € HT — le montant compté n'est jamais moindre que le hors taxe (hors taxe
// d'un dossier qui déduit la TVA, TVA comprise sinon) —, et l'aspect « n'est pas examiné » (FRA-061) : le module se tait. Au-delà,
// il le DIT, sous la 2035 de Clôture : la règle, et le montant du poste. Un constat, jamais un préalable de la validation ; le
// cabinet seul sait si des meubles de l'équipement initial ou d'un renouvellement complet y figurent. Les comparaisons en centimes.

/** La limite du § 190, en centimes : « le total des acquisitions de l'exercice n'excède pas cette limite » (500 € HT). */
export const LIMITE_DES_ACQUISITIONS_DE_MOBILIER_CENTIMES = 50_000

/** Ce que le module lit d'une 2035 : son exercice et ses lignes de dépenses. */
export interface DeclarationDuMobilier {
  annee: number
  depenses: readonly { poste: string; nature: 'recette' | 'depense'; montant: number }[]
}

/** Un exercice dont le poste « Petit outillage » dépasse 500 € : le montant compté, en centimes. */
export interface PetitOutillageAExaminer {
  annee: number
  centimes: number
}

/** Le poste « Petit outillage » d'un exercice, s'il dépasse la limite du § 190 ; nul sinon, ou sur un montant illisible. */
export function petitOutillageAExaminer(declaration: DeclarationDuMobilier): PetitOutillageAExaminer | null {
  const cle = clePoste(POSTE_DU_PETIT_OUTILLAGE)
  let centimes = 0
  for (const l of declaration.depenses) {
    if (l.nature !== 'depense' || clePoste(l.poste) !== cle) continue
    if (!Number.isFinite(l.montant)) return null
    centimes += Math.round(l.montant * 100)
  }
  return centimes > LIMITE_DES_ACQUISITIONS_DE_MOBILIER_CENTIMES ? { annee: declaration.annee, centimes } : null
}

/**
 * Les exercices à examiner, dans l'ordre des déclarations reçues. RELU55-Q2 (A), réponse du cabinet du 07/12/2026 : le risque
 * visé tient à l'installation (« l'équipement initial », § 190) ; le début d'activité connu (onglet Cotisations, `AAAA-MM-JJ`),
 * seuls l'exercice du début et le suivant se disent, le renouvellement complet, rare, restant au jugement du cabinet. Le début
 * inconnu (`null` : non saisi, ou non lu), chaque exercice se dit comme hier — on ne tait pas ce qu'on ne sait pas écarter.
 */
export function exercicesDuMobilierAExaminer(
  declarations: readonly DeclarationDuMobilier[], debutActivite: string | null,
): PetitOutillageAExaminer[] {
  const debut = debutActivite !== null && /^\d{4}-\d{2}-\d{2}$/.test(debutActivite) ? Number(debutActivite.slice(0, 4)) : null
  return declarations.map(petitOutillageAExaminer)
    .filter((x): x is PetitOutillageAExaminer => x !== null && (debut === null || x.annee === debut || x.annee === debut + 1))
}

/** La phrase sous la 2035 de Clôture ; nulle quand aucun exercice n'est à examiner. */
export function phraseDuMobilierSousLeSeuil(aExaminer: readonly PetitOutillageAExaminer[]): string | undefined {
  if (aExaminer.length === 0) return undefined
  const montants = aExaminer.map((x) => `${formatMoney(x.centimes / 100)} en ${x.annee}`).join(', ')
  return `Le poste « Petit outillage » compte ${montants}. La tolérance des 500 € HT ne couvre les meubles de bureau que pour `
    + 'un renouvellement courant, limité à un petit nombre d’unités d’un même bien dans l’année : ni l’équipement initial en '
    + 'mobilier ni son renouvellement complet n’en relèvent, même si chaque meuble vaut moins de 500 € HT — ces meubles '
    + 's’inscrivent au registre et s’amortissent. Cet aspect n’est pas examiné quand le total des acquisitions de l’exercice '
    + 'n’excède pas 500 € HT (BOI-BNC-BASE-40-60-30, § 180 et 190).'
}
