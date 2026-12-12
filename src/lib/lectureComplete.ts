import { COUPURE_D_UNE_LECTURE, estUneCoupureDuReseau } from './coupureDuReseau'

// Lire une collection ENTIÈRE, et savoir si on y est arrivé.
//
// Le client Supabase passe par PostgREST, qui plafonne le nombre de lignes rendues par requête
// (réglage « Max rows » du projet, 1 000 par défaut). Ce plafond ne se signale PAS : la réponse est
// une liste valide, simplement plus courte que la réalité. Un écran qui lit
// `.select('*').eq('dossier_id', …)` affiche donc un sous-ensemble sans le savoir — et ce qu'on en
// calcule derrière (une balance, un FEC, une piste d'audit) est faux sans qu'aucune alerte ne
// paraisse. C'est la version « transport » du piège que ce projet connaît déjà côté stockage, où
// `list()` plafonne à 100 entrées en silence.
//
// **Mesuré le 20/09/2026** : `lignes_bancaires` porte 954 lignes pour le cabinet, dont 385 sur le
// dossier vivant. Personne n'a encore franchi le plafond ; le prochain relevé importé peut le faire.
// C'est exactement la situation que décrit la règle du projet : un mécanisme dont la justesse dépend
// de la petitesse des données tombera le jour où elles grandissent.
//
// Trois décisions :
//
// 1. **On avance de ce qui a été RENDU, pas de la taille demandée.** Si le plafond du serveur est
//    plus petit que la tranche demandée, une tranche « courte » n'est pas la fin de la table — s'en
//    servir comme condition d'arrêt perdrait tout le reste. C'est la limite de la pagination du
//    socle de sauvegarde, qui s'arrête sur une tranche courte et se rattrape en REFUSANT (elle peut
//    se le permettre : une sauvegarde incomplète ne vaut rien). Un écran, lui, doit continuer.
//
// 2. **Le compte annoncé fait foi** (`count: 'exact'`, qui ne rapatrie aucune ligne). Il dit quand
//    s'arrêter, et surtout il dit si on a tout eu. Sans lui, « rien de plus à lire » et « le serveur
//    ne veut plus rien rendre » sont indiscernables.
//
// 3. **L'appelant reçoit `complete`, jamais une liste muette.** Un livrable fiscal (FEC, piste
//    d'audit) se refuse sur une lecture incomplète — le format est rigide, il ne peut pas porter
//    l'avertissement — et un écran de consultation l'affiche. C'est à l'appelant de trancher, mais
//    il ne peut plus l'ignorer par omission.
export interface TrancheLue<T> {
  data: T[] | null
  // `code` : celui de PostgREST ou de Postgres (« 42501 », « PGRST301 »), seul dit au motif ; le message ne l'est jamais.
  error: { message: string; code?: unknown } | null
  count: number | null
}

export interface LectureComplete<T> {
  lignes: T[]
  complete: boolean
  // Ce qui a manqué, en clair, quand `complete` est faux. Null sinon.
  motif: string | null
}

export const TAILLE_TRANCHE = 500

// L'accord d'un mot avec un nombre : le pluriel commence à deux (« 1 ligne lue », « 2 lignes lues »).
function accordDe(n: number, mot: string): string {
  return n >= 2 ? `${mot}s` : mot
}

// UN REFUS DE LA BASE NE SE RECOPIE PAS (12/12/2026). Le motif s'affiche tel quel sur les écrans des deux espaces : le message du
// moteur (« permission denied for table memberships ») y mettait de l'anglais et le nom d'une table. Le motif dit une phrase
// française, impersonnelle, et le seul CODE de l'erreur, qui suffit au diagnostic ; un code qui n'en a pas la forme n'est pas
// recopié. Aucun appelant ne lit le message retiré pour décider (relevé le 12/12/2026) ; la coupure garde sa phrase, que
// `estUneCoupureDuReseau` reconnaît dans le motif.
const FORME_D_UN_CODE = /^[A-Za-z0-9_]{1,40}$/

/** La cause d'une tranche refusée, en français : « la base n'a pas rendu la suite de la liste, code 42501 ». */
function causeDuRefus(error: { code?: unknown }): string {
  // Le code suit une virgule, jamais une parenthèse : les écrans enchâssent le motif dans la leur (« … n'a pas pu être lue en
  // entier (lecture interrompue …) »), et une parenthèse dans la parenthèse se lit mal (DossiersList.test.tsx la refuse).
  const code = typeof error.code === 'string' && FORME_D_UN_CODE.test(error.code) ? `code ${error.code}` : 'code inconnu'
  return `la base n’a pas rendu la suite de la liste, ${code}`
}

export async function lireTout<T>(
  tranche: (debut: number, fin: number) => PromiseLike<TrancheLue<T>>,
  taille: number = TAILLE_TRANCHE,
): Promise<LectureComplete<T>> {
  const lignes: T[] = []
  let annonce: number | null = null

  for (;;) {
    const { data, error, count } = await tranche(lignes.length, lignes.length + taille - 1)
    if (error) {
      return {
        lignes,
        complete: false,
        // Une connexion coupée se dit en français, jamais par le message du moteur (« TypeError: Failed to fetch ») : une lecture
        // n'écrit rien, il suffit de la refaire (12/12/2026). Tout autre refus, par son seul code (`causeDuRefus`).
        motif: `lecture interrompue après ${lignes.length} ${accordDe(lignes.length, 'ligne')} : ${
          estUneCoupureDuReseau(error) ? COUPURE_D_UNE_LECTURE : causeDuRefus(error)}`,
      }
    }
    if (count != null) annonce = count
    const lot = data ?? []
    lignes.push(...lot)

    // Une tranche vide est le seul arrêt sûr quand le serveur ne rend plus rien : sans elle, un
    // compte annoncé trop grand ferait tourner la boucle indéfiniment.
    if (lot.length === 0) break
    if (annonce != null && lignes.length >= annonce) break
    // Sans compte annoncé, une tranche plus courte que demandée est le seul indice de fin — il est
    // faible (un plafond serveur plus bas la produirait aussi), d'où le `complete` ci-dessous qui ne
    // s'engage que sur un compte réellement annoncé.
    if (annonce == null && lot.length < taille) break
  }

  if (annonce == null) {
    return { lignes, complete: false, motif: `la base n'a pas annoncé de total : ${lignes.length} ${accordDe(lignes.length, 'ligne')} ${accordDe(lignes.length, 'lue')}, sans garantie que ce soit tout` }
  }
  if (lignes.length !== annonce) {
    return {
      lignes,
      complete: false,
      motif: `${lignes.length} ${accordDe(lignes.length, 'ligne')} ${accordDe(lignes.length, 'lue')} sur ${annonce} ${accordDe(annonce, 'annoncée')}`,
    }
  }
  return { lignes, complete: true, motif: null }
}
