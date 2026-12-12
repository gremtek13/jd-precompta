import { supabase } from './supabase'
import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { estUneCoupureDuReseau } from './coupureDuReseau'
import type { PieceCommentaire } from './types'
import { AUCUNE_LIGNE_RETIREE } from './versionLue'

// Commentaires portés sur une pièce ou un document déposé.
//
// Le besoin qui les justifie : l'OCR lit « BOULANGER MARSEILLE, 199,99 € » et s'arrête là. Il ne dira
// jamais si c'est le four de la salle d'attente ou un cadeau — or c'est précisément ce « pourquoi »
// qui décide de la catégorie, parfois de la déductibilité. Le seul qui le sache est le client, à la
// seconde où il prend la photo ; deux mois plus tard, personne au cabinet ne peut le reconstituer.
//
// Trois règles portent la valeur de ce fil, et aucune n'est cosmétique :
//
//   1. **L'auteur et la date font partie du commentaire.** « Le client dit que c'est le four de la
//      salle d'attente » et « l'opérateur suppose que c'est du matériel » n'ont pas le même poids
//      devant un contrôle. Un champ texte unique perdrait les deux.
//   2. **On ajoute, on ne réécrit pas.** Aucune policy UPDATE n'existe en base : un commentaire est
//      une déclaration faite à un moment, la réécrire après coup lui retirerait toute valeur de
//      preuve. Une correction est un commentaire de plus.
//   3. **`origine` n'est pas déclarative.** Elle découle du droit de l'auteur sur le dossier, et la
//      policy d'insertion le vérifie : un client ne peut pas signer « cabinet ». Elle est figée à
//      l'écriture parce que le rôle d'un auteur peut changer, mais ce qu'il était quand il a écrit,
//      non.
//
// Et la limite, qui ne doit jamais s'effacer : un commentaire est une information, pas une décision.
// Le client peut se tromper ou arranger les choses ; l'arbitrage reste celui du cabinet — même
// contrat que partout ailleurs, « je préremplis, tu corriges ».

// Un commentaire porte sur une pièce OU un document, jamais sur les deux ni sur rien. Un relevé CSV
// atterrit en `documents_divers` : sans cette seconde branche, un « il manque octobre » déposé avec
// le fichier serait perdu en silence.
export type CibleCommentaire =
  | { type: 'piece'; id: string }
  | { type: 'document'; id: string }

export type OrigineCommentaire = PieceCommentaire['origine']

// Clé d'indexation d'une cible. Le type fait partie de la clé : rien ne garantit qu'une pièce et un
// document n'aient pas le même identifiant, et les confondre afficherait le commentaire de l'un sous
// l'autre.
export function cleCible(cible: CibleCommentaire): string {
  return `${cible.type}:${cible.id}`
}

export function cleDuCommentaire(c: PieceCommentaire): string {
  return c.piece_id ? `piece:${c.piece_id}` : `document:${c.document_id}`
}

// Un commentaire vide n'apprend rien et encombre le fil. Refusé ici plutôt que par la contrainte de
// la base, dont l'erreur serait illisible pour un client.
export function texteExploitable(texte: string): string | null {
  const propre = texte.trim()
  return propre.length > 0 ? propre : null
}

export async function chargerCommentaires(
  dossierId: string,
): Promise<{ commentaires: PieceCommentaire[]; motif: string | null }> {
  // Lue par tranches (voir lib/lectureComplete.ts) : un fil par pièce, et plusieurs messages par
  // fil. Tronquée, elle ferait disparaître la précision du client sur les pièces les plus
  // récentes — précisément celles qu'on est en train d'arbitrer.
  //
  // ET CETTE MISE EN GARDE ÉTAIT ÉCRITE AU-DESSUS D'UN CODE QUI JETAIT LE DRAPEAU permettant de la
  // voir : seul `lignes` était repris, `complete` partait à la poubelle. La fonction nommait donc le
  // dégât sans pouvoir le signaler — et une liste plus courte ne se distingue en rien d'un client
  // qui n'a rien écrit. Le `motif` remonte maintenant jusqu'à l'écran, qui porte déjà le bandeau.
  const { lignes, complete, motif } = await lireTout<PieceCommentaire>((debut, fin) =>
    supabase.from('piece_commentaires').select('*', { count: 'exact' })
      .eq('dossier_id', dossierId).order('created_at').order('id').range(debut, fin),
  )
  return { commentaires: lignes, motif: complete ? null : motif }
}

// Fil de discussion par cible, du plus ancien au plus récent — l'ordre de lecture d'une conversation.
// Les commentaires arrivent déjà triés de la base ; le regroupement préserve cet ordre.
export function commentairesParCible(commentaires: PieceCommentaire[]): Map<string, PieceCommentaire[]> {
  const parCible = new Map<string, PieceCommentaire[]>()
  for (const c of commentaires) {
    const cle = cleDuCommentaire(c)
    parCible.set(cle, [...(parCible.get(cle) ?? []), c])
  }
  return parCible
}

// Le dernier mot du fil, celui qu'on montre sur la ligne d'arbitrage. C'est le plus récent qui
// compte : quand l'opérateur a rappelé le client, sa note vaut mieux que la précision initiale.
export function dernierCommentaire(fil: PieceCommentaire[]): PieceCommentaire | null {
  return fil.length > 0 ? fil[fil.length - 1] : null
}

export type ResultatAjout = { ok: true; commentaire: PieceCommentaire } | { ok: false; message: string }

// Écrit un commentaire. `origine` est déduite du droit de l'auteur et jamais reçue de l'appelant :
// un écran qui la passerait pourrait signer à la place d'un autre. La base le refuserait de toute
// façon, mais une application qui envoie ce qu'elle sait faux est une application qu'on finit par
// croire.
//
// `dejaLus` : les identifiants du fil que l'écran montre. Sous une connexion coupée, ils distinguent la précision qui vient de
// partir d'une précision identique écrite avant (relecture adverse du 12/12/2026).
export async function ajouterCommentaire(params: {
  dossierId: string
  cible: CibleCommentaire
  texte: string
  estCabinet: boolean
  dejaLus: readonly string[]
}): Promise<ResultatAjout> {
  const texte = texteExploitable(params.texte)
  if (!texte) return { ok: false, message: 'Le commentaire est vide.' }

  const { data: userData, error: erreurSession } = await supabase.auth.getUser()
  // La session se relit au serveur : sous une coupure, elle revient nulle, et « session expirée » ferait se reconnecter pour rien.
  // Rien n'est parti : la saisie reste, à renvoyer (relecture adverse du 12/12/2026).
  if (erreurSession && estUneCoupureDuReseau(erreurSession)) return { ok: false, message: COUPURES[params.estCabinet ? 'cabinet' : 'client'].avantLEnvoi }
  const auteurId = userData.user?.id ?? null
  // L'auteur est obligatoire côté base (`auteur_id = auth.uid()`). Sans session, inutile d'écrire
  // pour se faire refuser par une erreur de policy que personne ne saura lire.
  // Le cabinet se vouvoie, le client se tutoie (NEUF-Q4 (A) ; relecture adverse du 12/12/2026) : l'espace de qui écrit le dit.
  if (!auteurId) {
    return { ok: false, message: params.estCabinet ? 'Session expirée : reconnectez-vous pour commenter.' : 'Session expirée — reconnecte-toi pour commenter.' }
  }

  const { data, error } = await supabase
    .from('piece_commentaires')
    .insert({
      dossier_id: params.dossierId,
      piece_id: params.cible.type === 'piece' ? params.cible.id : null,
      document_id: params.cible.type === 'document' ? params.cible.id : null,
      auteur_id: auteurId,
      origine: params.estCabinet ? 'cabinet' : 'client',
      texte,
    })
    .select()
    .single()

  // UNE RÉPONSE PERDUE (relecture adverse du 12/12/2026) : la précision est peut-être écrite. La saisie restait, et un second envoi
  // la doublait dans un fil qui ne se réécrit pas (le client ne retire rien). Le fil se relit d'abord : la précision y est, elle
  // s'ajoute à l'écran comme un envoi réussi ; elle n'y est pas, elle reste à renvoyer ; le fil illisible, « peut-être envoyée ».
  if (error && estUneCoupureDuReseau(error)) return apresLaCoupure(params, auteurId, texte)
  if (error || !data) return { ok: false, message: messageErreur(error, "Le commentaire n'a pas été enregistré.") }
  return { ok: true, commentaire: data }
}

// Les phrases d'une coupure, par espace : le cabinet se vouvoie, le client se tutoie (NEUF-Q4 (A)).
const COUPURES: Record<'cabinet' | 'client', { avantLEnvoi: string; absente: string; peutEtre: string }> = {
  cabinet: {
    avantLEnvoi: 'La connexion à internet s’est coupée : la précision n’est pas partie, et reste dans la saisie. Renvoyez-la une fois le réseau revenu.',
    absente: 'La connexion à internet s’est coupée avant la réponse, et le fil relu ne porte pas cette précision : elle n’a pas été '
      + 'enregistrée, et reste dans la saisie. Renvoyez-la une fois le réseau revenu.',
    peutEtre: 'La connexion à internet s’est coupée avant la réponse : la précision est peut-être envoyée, et le fil n’a pas pu être '
      + 'relu. Rechargez la page pour le relire avant de la renvoyer : elle reste dans la saisie.',
  },
  client: {
    avantLEnvoi: 'La connexion à internet s’est coupée : ta précision n’est pas partie, et reste dans la saisie. Renvoie-la une fois le réseau revenu.',
    absente: 'La connexion à internet s’est coupée avant la réponse, et le fil relu ne porte pas ta précision : elle n’a pas été '
      + 'enregistrée, et reste dans la saisie. Renvoie-la une fois le réseau revenu.',
    peutEtre: 'La connexion à internet s’est coupée avant la réponse : ta précision est peut-être envoyée, et le fil n’a pas pu être '
      + 'relu. Recharge la page pour le relire avant de la renvoyer : elle reste dans la saisie.',
  },
}

// Le fil de la cible relu, les précisions de cet auteur seules : celle qui porte ce texte et que l'écran ne montrait pas est celle
// qui vient de partir. Une précision identique écrite avant est dans `dejaLus` ; lue en partie, l'absence ne prouve rien.
async function apresLaCoupure(
  params: { dossierId: string; cible: CibleCommentaire; estCabinet: boolean; dejaLus: readonly string[] },
  auteurId: string,
  texte: string,
): Promise<ResultatAjout> {
  const phrases = COUPURES[params.estCabinet ? 'cabinet' : 'client']
  const colonne = params.cible.type === 'piece' ? 'piece_id' : 'document_id'
  const { lignes, complete } = await lireTout<PieceCommentaire>((debut, fin) =>
    supabase.from('piece_commentaires').select('*', { count: 'exact' })
      .eq('dossier_id', params.dossierId).eq(colonne, params.cible.id).eq('auteur_id', auteurId)
      .order('created_at').order('id').range(debut, fin),
  )
  const connus = new Set(params.dejaLus)
  const envoyee = lignes.filter((c) => c.auteur_id === auteurId && c.texte === texte && !connus.has(c.id)).at(-1)
  if (envoyee) return { ok: true, commentaire: envoyee }
  return { ok: false, message: complete ? phrases.absente : phrases.peutEtre }
}

export async function supprimerCommentaire(id: string): Promise<string | null> {
  const { data: retire, error } = await supabase.from('piece_commentaires').delete().eq('id', id).select('id').maybeSingle()
  const refus = error ?? (retire ? null : AUCUNE_LIGNE_RETIREE)
  // Par `messageErreur` : une connexion coupée se dit en français, jamais « TypeError: Failed to fetch » (12/12/2026).
  return refus ? messageErreur(refus) : null
}
