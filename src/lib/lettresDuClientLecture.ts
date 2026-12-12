import { supabase } from './supabase'
import { messageErreur } from './messageErreur'
import { motifDeLaLecture } from './motifAuClient'
import { CONNEXION_COUPEE, estUneCoupureDuReseau } from './coupureDuReseau'
import {
  REFUS_DES_LETTRES_DU_CLIENT, lettresDuClientRendues, type LettreDuClient,
} from './lettresDuClient'

// LA LECTURE de « Mes lettres de mission » (LM6, ligne 47) : par la fonction `lettres_de_mission_du_client` seule (le client
// ne lit aucune des deux tables). Elle NE REJETTE JAMAIS : une réponse refusée se dit refusée (la case « Documents » relue
// à la base), une valeur qu'on ne reconnaît pas ENTIÈRE se dit illisible, jamais « aucune lettre ». Gardée avec le dossier
// lu : l'écran n'affiche une lecture que pour le dossier qu'il montre. Le nom de la fonction s'écrit en toutes lettres dans
// l'appel : les gardes du dépôt (verrousEcritures.test.ts, ecransAvantLecture.test.tsx) ne reconnaissent que lui ;
// lettresDuClientLecture.test.ts le confronte à `FONCTION_DES_LETTRES_DU_CLIENT`, que la migration définit.

export type LettresDuClientLues =
  | { etat: 'lue'; dossierId: string; dossierDuCabinetDesigne: boolean; lettres: LettreDuClient[] }
  | { etat: 'refusee'; dossierId: string; motif: string }
  | { etat: 'illisible'; dossierId: string; motif: string }

// Le motif d'une lecture ratée, sur la forme de `motifDeLaLecture` : une phrase pour le client, puis le message de la base entre
// parenthèses, que l'écran met en infobulle (`scinderLeMotif`). Il recopiait le message tel quel : « Tes lettres de mission n’ont
// pas pu être lues : TypeError: Load failed. », au téléphone du praticien (relecture adverse du 12/12/2026).
function motifIllisible(erreur: unknown): string {
  return motifDeLaLecture(estUneCoupureDuReseau(erreur) ? CONNEXION_COUPEE : 'la demande n’a pas abouti', erreur)
}

export async function lireLesLettresDuClient(dossierId: string): Promise<LettresDuClientLues> {
  try {
    const { data, error } = await supabase.rpc('lettres_de_mission_du_client', { p_dossier_id: dossierId })
    if (error) {
      const code = (error as { code?: unknown }).code
      return code === REFUS_DES_LETTRES_DU_CLIENT.code
        ? { etat: 'refusee', dossierId, motif: messageErreur(error, REFUS_DES_LETTRES_DU_CLIENT.acces) }
        : { etat: 'illisible', dossierId, motif: motifIllisible(error) }
    }
    const rendues = lettresDuClientRendues(data)
    if (rendues === null) return { etat: 'illisible', dossierId, motif: 'la réponse ne se lit pas telle quelle' }
    return { etat: 'lue', dossierId, dossierDuCabinetDesigne: rendues.dossierDuCabinetDesigne, lettres: rendues.lettres }
  } catch (e) {
    return { etat: 'illisible', dossierId, motif: motifIllisible(e) }
  }
}
