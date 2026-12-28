import { amortissementCumuleCentimes, compteAmortissement, rang360, refusDuCumulReprisSelon, type BienAmortissable } from './amortissements'
import { anneeDe, formatDate } from './format'
import { LIBELLES_DES_SORTIES, refusDeLaSortie, type SortieAJuger } from './sortieDImmobilisation'
import type { ModeComptable, NatureImmobilisation } from './types'

// LES ÉCRITURES DE LA SORTIE D'UNE IMMOBILISATION (conception 63, § 8 et § 9 ; SORTIE-Q9 (A) : au FEC dès la sortie, sous des
// rôles neufs). Un module PUR, en centimes entiers : il compose l'écriture que `ecrire_sortie_d_immobilisation` (la migration
// n° 30, `ecritures_des_sorties`, rangée dans l'export, supabase/schema/) recompose en entiers et compare en multiensemble ;
// il ne lit rien et n'écrit rien. Ses appelants ne le jouent que la fonction en base (`ECRITURES_DES_SORTIES_PREVUES` levé).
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

// Le drapeau et les trois rôles vivent dans lib/rolesDeLaSortie.ts, que la lecture du plan (lib/planComptable.ts) importe sans tirer
// ce module ni le moteur du registre ; ils se redisent ici pour les appelants d'hier.
export { ECRITURES_DES_SORTIES_PREVUES, ROLES_DE_LA_SORTIE, type CleRoleDeLaSortie } from './rolesDeLaSortie'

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

/** Le bien cite une nature que la lecture ne rend pas (retirée, ou hors de portée) : la base dit alors « introuvable », jamais
 *  « choisissez » — le bien en a une. */
export const NATURE_INTROUVABLE: Readonly<{ introuvable: true }> = Object.freeze({ introuvable: true as const })

/** Le compte d'immobilisation de la NATURE du bien, tel que la composition le reçoit : le compte, nul sans nature, ou
 *  `NATURE_INTROUVABLE`. Les deux refus de `ecrire_sortie_d_immobilisation` (et du filet de la validation, la migration 313). */
export type CompteDeLaNature = string | null | typeof NATURE_INTROUVABLE

/** Le compte de la nature d'un bien parmi les natures lues : nul sans nature, `NATURE_INTROUVABLE` quand elle n'y est pas. */
export function compteDeLaNature(natureId: string | null, natures: ReadonlyMap<string, Pick<NatureImmobilisation, 'compte_immobilisation'>>): CompteDeLaNature {
  if (!natureId) return null
  return natures.get(natureId)?.compte_immobilisation ?? NATURE_INTROUVABLE
}

/** Ce que la composition demande. Aucun champ n'a de défaut : un mode, une ouverture ou un « aujourd'hui » oubliés feraient une
 *  écriture fausse sans rien dire. */
export interface DemandeDeLEcritureDeLaSortie {
  sortie: SortieAJuger
  libelleDuBien: string
  /** Le compte d'immobilisation de la NATURE du bien ; nul sans nature ; `NATURE_INTROUVABLE` si le bien en cite une absente. */
  compteImmobilisation: CompteDeLaNature
  mode: ModeComptable
  /** Le premier jour des à-nouveaux du dossier ; nul sans balance reprise. */
  ouverture: string | null
  /** La fin du dernier exercice validé ; nulle sans exercice validé. Le cumul d'un bien oublié à la reprise, arrêté à elle ou
   *  avant, est le départ du plan, la n° 142 en base (BIENREPRIS2-Q1 (B), `refusDuCumulReprisSelon`). */
  frontiere: string | null
  /** Le jour de Paris. */
  aujourdhui: string
  comptes: ComptesDeLaSortie
}

export type EcritureDeLaSortie = { lignes: readonly LigneDeLaSortie[]; refus: null } | { lignes: null; refus: string }

// LES REFUS de `ecrire_sortie_d_immobilisation`, mot pour mot (l'apostrophe typographique y est doublée), dits avant le clic.
export const REFUS_DE_L_ECRITURE_DE_LA_SORTIE = {
  avantSonJour: (date: string) => `La sortie du ${formatDate(date)} ne s’écrit pas avant son jour.`,
  sansNature: 'Choisissez la nature de ce bien : c’est elle qui donne ses comptes.',
  natureIntrouvable: 'La nature de ce bien est introuvable.',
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
  const refusDuCumul = refusDuCumulReprisSelon(s.bien, d.ouverture, d.frontiere)
  if (refusDuCumul) return { lignes: null, refus: refusDuCumul }
  // Dans l'ordre de la base : sans nature, puis une nature citée qu'elle ne trouve pas.
  const compteDuBien = d.compteImmobilisation
  if (compteDuBien === null || compteDuBien === '') return { lignes: null, refus: REFUS_DE_L_ECRITURE_DE_LA_SORTIE.sansNature }
  if (typeof compteDuBien !== 'string') return { lignes: null, refus: REFUS_DE_L_ECRITURE_DE_LA_SORTIE.natureIntrouvable }

  const bien: BienAmortissable = s.bien
  const annee = anneeDe(s.date)
  const valeur = BigInt(Math.round(bien.valeur * 100))
  const pratiques = amortissementCumuleCentimes(bien, rang360(s.date) - 1)
  const auDebut = amortissementCumuleCentimes(bien, rang360(`${annee - 1}-12-31`))
  const complement = pratiques - auDebut
  const nette = valeur - pratiques
  const prix = BigInt(s.prixCentimes!)
  const amortissement = compteAmortissement(compteDuBien)
  const contrepartie = s.nature === 'retrait' ? comptes.exploitant
    : d.mode === 'engagement' ? comptes.creances_sur_cessions : null
  const libelle = `${LIBELLES_DES_SORTIES[s.nature]} — ${d.libelleDuBien}`
  const libelleDotation = `Dotation ${annee} jusqu’à la sortie — ${d.libelleDuBien}`
  const brutes: Brute[] = [
    [comptes.dotations_amortissements, 'debit', complement, libelleDotation],
    [amortissement, 'credit', complement, libelleDotation],
    [amortissement, 'debit', pratiques, libelle],
    [comptes.valeur_des_immobilisations_cedees, 'debit', nette, libelle],
    [compteDuBien, 'credit', valeur, libelle],
  ]
  if (contrepartie) {
    brutes.push([contrepartie, 'debit', prix, libelle], [comptes.produits_des_cessions, 'credit', prix, libelle])
  }
  return {
    refus: null,
    lignes: brutes.filter(([, , c]) => c > 0n).map(([compte, sens, c, l]) => ({ compte, sens, montant: Number(c) / 100, libelle: l })),
  }
}

// La dotation du 31 décembre à écrire pour un bien qui sort du registre vit dans lib/amortissements.ts, que `dotationsDuRegistre`
// lit (SORTIE5) ; redite ici pour les appelants d'hier.
export { dotationAEcrireAvecSortie } from './amortissements'
