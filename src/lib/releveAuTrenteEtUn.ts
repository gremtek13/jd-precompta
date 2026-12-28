import { conventionsDesSoldes, relireLesControles, type ConventionDuSolde } from './couvertureRelue'
import type { ControleReleveBancaire, LigneBancaire } from './types'

// LE SOLDE DE LA BANQUE AU 31 DÉCEMBRE, LU SUR LES RELEVÉS CONTRÔLÉS (`controles_releves_bancaires`). Un module PUR, écrit une
// fois pour les deux écrans qui le comptent : la preuve du relevé de la Révision (lib/revisionPreuves.ts, `preuveDuReleve`) et
// la confrontation du compte de banque au relevé avant la validation (lib/prealablesValidation.ts, MVPD7-Q2). Deux règles qui
// diraient deux soldes différents du même relevé se contrediraient à l'écran.
//
// LA RÈGLE (conception de la révision, § 3.6) : le relevé dont la période finit le 31 décembre (son solde final), sinon
// celui qui couvre la FIN de ce jour — sa période commence au plus tard le 1er janvier suivant et finit après le 31 décembre :
// son solde initial, s'il commence le 1er janvier, sinon son solde initial et ceux de ses mouvements datés au plus tard du 31.
// Les dates d'un contrôle sont celles de ses deux lignes de solde (lib/soldeReleve.ts). Seul un relevé qui BOUCLE donne un
// solde ; celui qui ne boucle pas se regarde (il se dit) sans rien prouver.
//
// SES MOUVEMENTS SONT CEUX DU COMPTE DATÉS DE SA PÉRIODE, SOUS SA CONVENTION (relecture adverse du 26/12/2026,
// couverture-relue#1) : la règle de lib/couvertureRelue.ts (`relireLesControles`), jamais le nom du fichier importé — le
// dédoublonnage range un mouvement commun à deux relevés sous le nom du PREMIER fichier, et deux relevés fidèles qui se
// recouvrent se disaient « mouvement retiré ou ajouté ». Les lignes et les contrôles reçus sont ceux d'UN compte. La convention
// est celle que le contrôle garde, sinon celle du chaînage (`conventionsDesSoldes`) ; inconnue, le relevé se relit sous les
// deux : s'il tient sous les deux, ses mouvements du premier jour s'annulent et les deux lectures disent le même solde.
//
// LE RELEVÉ OUVERT LE 1ER JANVIER « LA VEILLE AU SOIR » (couverture-relue#2) : son solde initial est celui du soir du 1er
// janvier, pas de la fin du 31 décembre ; il ne couvre pas la fin de ce jour, et ne se regarde pas.
//
// Les montants sont en CENTIMES ENTIERS, Math.round(montant × 100), jamais une somme de flottants.

const centimes = (montant: number) => Math.round(montant * 100)

/** L'ordre des relevés : par début de période, puis par identifiant — un ordre total. */
export function parPeriode(a: ControleReleveBancaire, b: ControleReleveBancaire): number {
  return (a.periode_debut ?? '').localeCompare(b.periode_debut ?? '') || a.id.localeCompare(b.id)
}

/** Ce qu'un relevé qui boucle dit du solde au 31 décembre, ou pourquoi il ne le dit pas. */
export type SoldeDuReleve =
  // Il finit le 31 décembre : son solde final. `mouvementsModifies` : les mouvements du compte datés de sa période ne font
  // plus la somme contrôlée à l'import — le solde final reste celui du relevé.
  | { controle: ControleReleveBancaire; lu: 'solde_final'; centimes: number; mouvementsModifies: boolean }
  // Il commence le 1er janvier suivant : son solde initial est celui de la fin du 31 décembre.
  | { controle: ControleReleveBancaire; lu: 'solde_initial'; centimes: number }
  // Il couvre le 31 décembre : son solde initial et ses mouvements datés au plus tard de ce jour.
  | { controle: ControleReleveBancaire; lu: 'corrige'; centimes: number }
  // Il couvre le 31 décembre, mais les mouvements du compte datés de sa période ne font plus la somme contrôlée à l'import :
  // son solde de ce jour ne se calcule pas.
  | { controle: ControleReleveBancaire; lu: null; raison: 'mouvements_modifies' }

export interface RelevesAuTrenteEtUn {
  /** Les relevés dont la période finit le 31 décembre, dans l'ordre des périodes. */
  finissent: ControleReleveBancaire[]
  /** Ceux qui couvrent la fin du 31 décembre, dans l'ordre des périodes. */
  couvrent: ControleReleveBancaire[]
  /** Ceux qu'on a regardés : ceux qui finissent le 31 décembre, et, faute de l'un d'eux qui boucle, ceux qui couvrent ce jour. */
  regardes: ControleReleveBancaire[]
  /** Ce que dit chaque relevé retenu — qui boucle —, dans l'ordre des périodes. */
  soldes: SoldeDuReleve[]
}

/** Les relevés qui disent le solde de la banque au 31 décembre de `annee`, et ce que chacun en dit. */
export function relevesAuTrenteEtUn(
  controles: readonly ControleReleveBancaire[],
  lignes: readonly Pick<LigneBancaire, 'montant' | 'date'>[],
  annee: number,
): RelevesAuTrenteEtUn {
  const fin = `${annee}-12-31`
  const lecture = lectureDuCompte(controles, lignes, annee)
  const finissent = controles.filter((c) => c.periode_fin === fin).sort(parPeriode)
  const couvrent = controles.filter(lecture.couvreLaFin).sort(parPeriode)
  const bouclentEtFinissent = finissent.filter((c) => c.coherent)
  const candidats = bouclentEtFinissent.length > 0 ? bouclentEtFinissent : couvrent.filter((c) => c.coherent)
  const regardes = bouclentEtFinissent.length > 0 ? finissent : [...finissent, ...couvrent]
  return { finissent, couvrent, regardes, soldes: candidats.map(lecture.solde) }
}

/**
 * Ce que disent du 31 décembre de `annee` les relevés qui BOUCLENT et COUVRENT la fin de ce jour sans finir ce jour-là — ceux que
 * `relevesAuTrenteEtUn` ne regarde que faute d'un relevé qui finit le 31 et boucle. Leurs conventions se lisent sur TOUS les
 * contrôles du compte (`controles`), celui qui finit le 31 compris : c'est souvent leur précédent, qui dit leur convention.
 */
export function soldesDesRelevesQuiCouvrent(
  controles: readonly ControleReleveBancaire[],
  lignes: readonly Pick<LigneBancaire, 'montant' | 'date'>[],
  annee: number,
): SoldeDuReleve[] {
  const lecture = lectureDuCompte(controles, lignes, annee)
  return controles.filter((c) => c.coherent && lecture.couvreLaFin(c)).sort(parPeriode).map(lecture.solde)
}

/** La lecture des relevés d'un compte au 31 décembre de `annee` : qui couvre la fin de ce jour, et ce que chacun en dit. */
function lectureDuCompte(
  controles: readonly ControleReleveBancaire[],
  lignes: readonly Pick<LigneBancaire, 'montant' | 'date'>[],
  annee: number,
) {
  const fin = `${annee}-12-31`
  const lendemain = `${annee + 1}-01-01`
  const conventions = conventionsDesSoldes(controles)
  const tient = (c: ControleReleveBancaire, convention: ConventionDuSolde) =>
    relireLesControles([{ ...c, convention_du_solde: convention }], lignes)[0].tient
  // La convention sous laquelle le relevé tient sur les mouvements du compte, ou `null` s'il ne tient plus.
  const conventionQuiTient = (c: ControleReleveBancaire): ConventionDuSolde | null => {
    const connue = conventions.get(c) ?? null
    const essais: ConventionDuSolde[] = connue !== null ? [connue] : ['matin', 'veille_au_soir']
    return essais.find((e) => tient(c, e)) ?? null
  }
  // Ouvert le 1er janvier sous « la veille au soir », gardée ou lue au chaînage — ou, inconnue, la seule sous laquelle il tient.
  const ouvertLeSoirDuPremier = (c: ControleReleveBancaire) => {
    if (c.periode_debut !== lendemain) return false
    const connue = conventions.get(c) ?? null
    return connue !== null ? connue === 'veille_au_soir' : !tient(c, 'matin') && tient(c, 'veille_au_soir')
  }
  const couvreLaFin = (c: ControleReleveBancaire) => c.periode_debut !== null && c.periode_fin !== null
    && c.periode_debut <= lendemain && c.periode_fin > fin && !ouvertLeSoirDuPremier(c)
  const centimesDe = (debut: string, au: string) =>
    lignes.reduce((s, l) => (l.date.slice(0, 10) >= debut && l.date.slice(0, 10) <= au ? s + centimes(l.montant) : s), 0)
  const solde = (c: ControleReleveBancaire): SoldeDuReleve => {
    const convention = conventionQuiTient(c)
    if (c.periode_fin === fin) {
      return { controle: c, lu: 'solde_final', centimes: centimes(c.solde_final), mouvementsModifies: convention === null }
    }
    if ((c.periode_debut as string) > fin) return { controle: c, lu: 'solde_initial', centimes: centimes(c.solde_initial) }
    if (convention === null) return { controle: c, lu: null, raison: 'mouvements_modifies' }
    // Le solde initial, puis les mouvements du compte de sa période jusqu'au 31 : du premier jour sous « matin », du lendemain
    // sous « la veille au soir » (un relevé ouvert le 31 au soir ne leur ajoute rien).
    const debut = c.periode_debut as string
    const depuis = convention === 'matin' ? debut : lendemainDe(debut)
    return { controle: c, lu: 'corrige', centimes: centimes(c.solde_initial) + centimesDe(depuis, fin) }
  }
  return { couvreLaFin, solde }
}

const lendemainDe = (jour: string) => {
  const d = new Date(Date.UTC(Number(jour.slice(0, 4)), Number(jour.slice(5, 7)) - 1, Number(jour.slice(8, 10)) + 1))
  const deux = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}`
}

/**
 * LE PREMIER RELEVÉ DE LA TENUE DU DOSSIER : celui qui commence au plus tôt parmi ceux qui finissent APRÈS le jour de la
 * reprise (`reprise`, nulle sans balance reprise). Un relevé plus ancien est dans les comptes repris, et son solde initial ne
 * dit rien de l'ouverture ; celui qui finit le jour même aussi : son solde de clôture, daté de ce jour, est l'ouverture.
 */
export function premierReleveDeLaTenue(
  controles: readonly ControleReleveBancaire[],
  reprise: string | null,
): ControleReleveBancaire | undefined {
  return controles
    .filter((c) => c.periode_debut !== null && (reprise === null || c.periode_fin === null || c.periode_fin > reprise))
    .sort(parPeriode)[0]
}
