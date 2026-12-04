import { amortissementCumuleCentimes, compteAmortissement, dotationAEcrire, rang360, refusDuCumulRepris, type BienAmortissable } from './amortissements'
import { anneeDe, formatDate } from './format'
import type { DefinitionRoleComptable } from './planComptable'
import { LIBELLES_DES_SORTIES, refusDeLaSortie, type SortieAJuger } from './sortieDImmobilisation'
import type { ModeComptable } from './types'

// LES ÉCRITURES DE LA SORTIE D'UNE IMMOBILISATION (conception 63, § 8 et § 9 ; SORTIE-Q9 (A) : au FEC dès la sortie, sous des
// rôles neufs). Un module PUR, en centimes entiers : il compose l'écriture que `ecrire_sortie_d_immobilisation` (la migration
// préparée n° 30, supabase/preparees/20261205000000_ecritures_des_sorties.sql) recompose en entiers et compare en multiensemble ;
// il ne lit rien et n'écrit rien. Rien ne le branche encore : la fonction n'est pas en base (`ECRITURES_DES_SORTIES_PREVUES`).
//
// LA RÈGLE, ses sources publiques :
// - PCG (règlement ANC n° 2014-03 modifié par le n° 2022-06, exercices ouverts depuis le 1er janvier 2025), commentaire de la classe
//   2 (recueil des normes comptables françaises, version du 1er janvier 2025, p. 530) : « Lors des cessions, la valeur d'entrée des
//   éléments cédés et les amortissements correspondants sont sortis des comptes où ils figurent. Le montant net en résultant est
//   porté au débit du compte 657 "Valeurs comptables des immobilisations incorporelles et corporelles cédées". Simultanément, le
//   compte 757 "Produits des cessions d'immobilisations incorporelles et corporelles" est crédité par le débit du compte 462
//   "Créances sur cessions d'immobilisations" pour le prix de cession. » — les anciens 675 et 775 ne portent plus ces cessions.
// - La dotation de l'année de sortie court jusqu'à la VEILLE (SORTIE-Q1 (A), BOI-BNC-BASE-30-20, § 90) : le moteur du registre
//   (`amortissementCumuleCentimes`, 30/360, le cumul arrondi), comme `sortieDUnBien`.
//
// L'ÉCRITURE, datée du jour de la sortie, une seule source (`ecritures_brouillon.sortie_id`) :
//   1. le complément de dotation, du 1er janvier (ou de la mise en service) à la veille : le compte des dotations du plan au débit,
//      le compte d'amortissement du bien (28…, `compteAmortissement`) au crédit — la dotation du 31 décembre de cette année ne
//      s'écrit plus (`dotationAEcrireAvecSortie`, la base la refuse) ;
//   2. la sortie de l'actif : les amortissements pratiqués jusqu'à la veille au débit du 28…, la valeur nette au débit du rôle
//      `valeur_des_immobilisations_cedees` (657), la valeur d'origine au crédit du compte du bien ;
//   3. le prix : une REPRISE DANS LE PATRIMOINE PRIVÉ, la valeur vénale au crédit des produits des cessions (757) face au compte de
//      l'exploitant (BOI-BNC-BASE-30-10, § 90 : le transfert est une réalisation) ; une cession ou un rebut qui rapporte, en
//      ENGAGEMENT, le prix au crédit du 757 face à la créance sur cession (462), que le règlement soldera ; en TRÉSORERIE, rien ici —
//      le prix entre quand il est encaissé, par le crédit du relevé (ou la caisse) classé au 757, jamais en recette (ligne 6 de la
//      2035-A exclue).
// Le bien entier, toujours : la quote-part d'un bien mixte et la base plafonnée d'un véhicule ne jouent que dans la 2035 (SORTIE-Q2
// (A)). Aucune ligne nulle. Aucun compte en dur : ceux du plan du dossier (`ComptesDeLaSortie`), et ceux du bien (sa nature).

/** Le drapeau de la migration n° 30 (`ecritures_des_sorties`) : levé le jour de son collage, dans le même commit que la lecture des
 *  rôles neufs au plan (`rolesLusAuPlan`) et l'écran. Jusque-là, rien ne lit ce module. */
export const ECRITURES_DES_SORTIES_PREVUES: boolean = false

// LES TROIS RÔLES NEUFS du catalogue (`roles_comptables`), au plan de chaque dossier par défaut — tels que la migration les insère
// (ecrituresDeLaSortie.test.ts les confronte). Les racines suivent la numérotation du règlement ANC n° 2022-06 (657, 757, 462), seule.
export const ROLES_DE_LA_SORTIE = [
  { role: 'valeur_des_immobilisations_cedees', racines: ['657'], compteDefaut: '657000', libelleDefaut: 'Valeurs comptables des immobilisations incorporelles et corporelles cédées', prefixeAuxiliaireDefaut: null, ordre: 360 },
  { role: 'produits_des_cessions', racines: ['757'], compteDefaut: '757000', libelleDefaut: "Produits des cessions d'immobilisations incorporelles et corporelles", prefixeAuxiliaireDefaut: null, ordre: 370 },
  { role: 'creances_sur_cessions', racines: ['462'], compteDefaut: '462000', libelleDefaut: "Créances sur cessions d'immobilisations", prefixeAuxiliaireDefaut: null, ordre: 380 },
] as const satisfies readonly DefinitionRoleComptable[]

export type CleRoleDeLaSortie = (typeof ROLES_DE_LA_SORTIE)[number]['role']

/** Les comptes du PLAN du dossier que l'écriture emploie ; aucun n'a de défaut ici. */
export interface ComptesDeLaSortie {
  readonly dotations_amortissements: string
  readonly exploitant: string
  readonly valeur_des_immobilisations_cedees: string
  readonly produits_des_cessions: string
  readonly creances_sur_cessions: string
}

export interface LigneDeLaSortie {
  compte: string
  sens: 'debit' | 'credit'
  /** En euros, tiré de centimes entiers : la base compare ce nombre au sien, au centime. */
  montant: number
  libelle: string
}

/** Ce que la composition demande. Aucun champ n'a de défaut : un mode, une ouverture ou un « aujourd'hui » oubliés feraient une
 *  écriture fausse sans rien dire. */
export interface DemandeDeLEcritureDeLaSortie {
  sortie: SortieAJuger
  libelleDuBien: string
  /** Le compte d'immobilisation de la NATURE du bien ; nul sans nature. */
  compteImmobilisation: string | null
  mode: ModeComptable
  /** Le premier jour des à-nouveaux du dossier ; nul sans balance reprise. */
  ouverture: string | null
  /** Le jour de Paris. */
  aujourdhui: string
  comptes: ComptesDeLaSortie
}

export type EcritureDeLaSortie = { lignes: readonly LigneDeLaSortie[]; refus: null } | { lignes: null; refus: string }

// LES REFUS de `ecrire_sortie_d_immobilisation`, mot pour mot (l'apostrophe typographique y est doublée), dits avant le clic.
export const REFUS_DE_L_ECRITURE_DE_LA_SORTIE = {
  avantSonJour: (date: string) => `La sortie du ${formatDate(date)} ne s’écrit pas avant son jour.`,
  sansNature: 'Choisissez la nature de ce bien : c’est elle qui donne ses comptes.',
  dotationEncoreEcrite: (annee: number) =>
    `La dotation ${annee} de ce bien est encore écrite : retirez-la d’abord, l’écriture de la sortie porte la dotation jusqu’à la veille.`,
  validee: 'L’écriture de cette sortie est validée : elle ne se remplace plus.',
  nonConforme: 'L’écriture proposée ne correspond pas à la sortie de ce bien.',
} as const

type Brute = readonly [compte: string, sens: 'debit' | 'credit', centimes: bigint, libelle: string]

/** L'écriture de la sortie d'un bien — ou pourquoi elle ne s'écrit pas. Une sortie d'avant l'ouverture du dossier n'écrit rien :
 *  elle est dans les à-nouveaux (la règle des dotations, `dotationAEcrire`). */
export function ecritureDeLaSortie(d: DemandeDeLEcritureDeLaSortie): EcritureDeLaSortie {
  const { sortie: s, comptes } = d
  const refus = refusDeLaSortie(s)
  if (refus) return { lignes: null, refus }
  if (s.date > d.aujourdhui) return { lignes: null, refus: REFUS_DE_L_ECRITURE_DE_LA_SORTIE.avantSonJour(s.date) }
  if (d.ouverture != null && s.date < d.ouverture) return { lignes: [], refus: null }
  const refusDuCumul = refusDuCumulRepris(s.bien, d.ouverture)
  if (refusDuCumul) return { lignes: null, refus: refusDuCumul }
  if (!d.compteImmobilisation) return { lignes: null, refus: REFUS_DE_L_ECRITURE_DE_LA_SORTIE.sansNature }

  const bien: BienAmortissable = s.bien
  const annee = anneeDe(s.date)
  const valeur = BigInt(Math.round(bien.valeur * 100))
  const pratiques = amortissementCumuleCentimes(bien, rang360(s.date) - 1)
  const auDebut = amortissementCumuleCentimes(bien, rang360(`${annee - 1}-12-31`))
  const complement = pratiques - auDebut
  const nette = valeur - pratiques
  const prix = BigInt(s.prixCentimes!)
  const amortissement = compteAmortissement(d.compteImmobilisation)
  const contrepartie = s.nature === 'retrait' ? comptes.exploitant
    : d.mode === 'engagement' ? comptes.creances_sur_cessions : null
  const libelle = `${LIBELLES_DES_SORTIES[s.nature]} — ${d.libelleDuBien}`
  const libelleDotation = `Dotation ${annee} jusqu’à la sortie — ${d.libelleDuBien}`
  const brutes: Brute[] = [
    [comptes.dotations_amortissements, 'debit', complement, libelleDotation],
    [amortissement, 'credit', complement, libelleDotation],
    [amortissement, 'debit', pratiques, libelle],
    [comptes.valeur_des_immobilisations_cedees, 'debit', nette, libelle],
    [d.compteImmobilisation, 'credit', valeur, libelle],
  ]
  if (contrepartie) {
    brutes.push([contrepartie, 'debit', prix, libelle], [comptes.produits_des_cessions, 'credit', prix, libelle])
  }
  return {
    refus: null,
    lignes: brutes.filter(([, , c]) => c > 0n).map(([compte, sens, c, l]) => ({ compte, sens, montant: Number(c) / 100, libelle: l })),
  }
}

/** La dotation du 31 décembre à écrire pour un bien qui sort du registre : rien l'année de sa sortie (elle est dans l'écriture de
 *  la sortie, arrêtée à la veille) ni après — le jumeau de `ecrire_dotation_amortissement` remplacée par la migration n° 30. */
export function dotationAEcrireAvecSortie(bien: BienAmortissable, annee: number, ouverture: string | null, dateSortie: string | null): number {
  if (dateSortie != null && annee >= anneeDe(dateSortie)) return 0
  return dotationAEcrire(bien, annee, ouverture)
}
