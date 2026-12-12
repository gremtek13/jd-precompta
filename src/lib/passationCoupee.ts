import type { ecritureLibrePourLaBase } from './ecritureLibre'
import type { LectureDesEcrituresLibres } from './ecrituresLibresVue'

// UNE ÉCRITURE LIBRE NEUVE DONT LA RÉPONSE SE PERD (relecture adverse de l'onglet Écritures, 12/12/2026). Une écriture neuve part sans
// identifiant : la base lui donne son numéro. Si la connexion se coupe avant la réponse, elle a pu être passée — et le formulaire,
// resté ouvert sur sa saisie, la passait une seconde fois au clic suivant, deux numéros pour un même geste, jusque dans le FEC et la
// 2035. L'écran relit donc la liste et JUGE : l'écriture qu'il vient d'envoyer, au même contenu, est-elle apparue ? Une modification
// ou un retrait se rejouent sans risque (la version lue les refuse) : seule la création a besoin de ce verdict.

export type VerdictDUnePassation = 'passee' | 'absente' | 'inconnue'

/** L'écriture telle que `enregistrer_ecriture_libre` l'a reçue (`p_ecriture`). */
export type EcritureEnvoyee = ReturnType<typeof ecritureLibrePourLaBase>

/**
 * `passee` : une écriture absente de la liste d'avant le geste porte le contenu envoyé ; `absente` : la liste, lue en entier, n'en
 * porte aucune ; `inconnue` : la liste n'a pas pu se lire (partielle, refusée, ou la table hors de portée) — rien ne se juge, et rien ne
 * se repasse.
 */
export function verdictDUnePassationCoupee(
  relue: LectureDesEcrituresLibres, idsAvant: ReadonlySet<string>, envoyee: EcritureEnvoyee,
): VerdictDUnePassation {
  if (relue.etat !== 'lues') return 'inconnue'
  const lignesEnvoyees = JSON.stringify(envoyee.lignes.map((l) => [l.compte, l.sens, l.centimes]))
  const retrouvee = relue.ecritures.some((e) =>
    !idsAvant.has(e.id)
    && e.date === envoyee.date && e.libelle === envoyee.libelle && e.motif === envoyee.motif
    && (e.piece_citee_id ?? null) === (envoyee.piece_citee_id ?? null) && e.avec_extourne === envoyee.avec_extourne
    && JSON.stringify(e.lignes.map((l) => [l.compte, l.sens, l.centimes])) === lignesEnvoyees)
  return retrouvee ? 'passee' : 'absente'
}
