import { telechargerLesOctets, suivreUneAdresseEnTelechargement } from './telechargement'
import { supabase } from './supabase'
import { messageErreur } from './messageErreur'
import { cheminDuDossier, MOTIF_CHEMIN_HORS_DU_DOSSIER } from './cheminDuDossier'

// POINT UNIQUE D'OUVERTURE D'UN FICHIER DU STOCKAGE, dans un nouvel onglet, via une URL signée
// temporaire (aucun des trois seaux n'est public).
//
// Il existait en CINQ copies — `depot.ts::ouvrirJustificatif`, `CotisationsTab.voirDocument`,
// `DocumentsTab.voir`, `PacksTab.download`, `InformationsTab` — et elles avaient divergé sur les
// trois points qui comptent :
//
// 1. **La raison de l'échec.** Trois disaient « Aperçu indisponible » sans jamais passer par
//    `messageErreur`, donc sans dire s'il fallait corriger, réessayer ou appeler l'administrateur.
//    `PacksTab.download` faisait pire : il LISAIT son erreur puis faisait `return` — le bouton de
//    téléchargement d'un pack ne faisait alors visiblement RIEN, sur le livrable qu'on envoie au
//    comptable. C'est mot pour mot le défaut corrigé la veille sur l'export d'`InformationsTab`,
//    resté entier sur l'autre chemin de téléchargement du MÊME fichier.
// 2. **`noopener`.** Une seule des cinq le passait.
// 3. **Le bloqueur de fenêtres.** AUCUNE ne lisait le retour de `window.open`. Or un `window.open`
//    appelé APRÈS un `await` sort de la fenêtre d'activation transitoire du navigateur : il est
//    alors bloqué, il rend `null`, et il ne se passe rien — ni onglet, ni message. Les cinq sites
//    sont dans ce cas, puisque tous ouvrent une URL signée qu'ils viennent d'attendre. (Depuis le
//    18/12/2026, l'onglet s'ouvre vide DANS le geste, avant l'attente : voir plus bas.)
//
// ET C'EST `noopener` QUI RENDAIT LE POINT 3 INDÉTECTABLE, ce qui est le piège à retenir :
// `window.open(url, '_blank', 'noopener')` rend `null` **même quand il réussit** (la spécification
// HTML refuse de donner une référence à l'ouvrant). Succès et blocage y sont donc indiscernables.
// On ouvre sans le mot-clé, on teste le retour, PUIS on coupe la référence par `opener = null` —
// qui protège autant et laisse le blocage visible.
export interface ApercuOuvert { ok: true }
// `cause` dit POURQUOI sans relire la phrase : l'espace client (lib/ouvertureDeMesPieces.ts) dit l'échec à ses mots, et une
// phrase du cabinet retouchée en route ne doit pas l'aveugler. « chemin » : refusé avant le stockage (CFCS-Q1) ; « lien » : le
// stockage n'a pas signé ; « bloquee » : le navigateur a refusé la fenêtre ; « telechargement » : le PDF tiré ici.
export type CauseDuRefus = 'chemin' | 'lien' | 'bloquee' | 'telechargement'
export interface ApercuRefuse { ok: false; message: string; cause: CauseDuRefus }
export type ResultatApercu = ApercuOuvert | ApercuRefuse

// LA FENÊTRE S'OUVRE DANS LE GESTE, L'ADRESSE ARRIVE ENSUITE (18/12/2026, Safari iOS). Le praticien du premier dossier réel et le
// cabinet travaillent sur iPhone. Ouvrir l'onglet APRÈS l'attente de l'adresse signée (ce que faisait ce module) sortait de
// l'activation transitoire : Chrome et Firefox de bureau le toléraient souvent, Safari iOS le refuse — `window.open` rend `null`,
// et le message demandait un réglage « pour ce site » qu'iOS n'a pas. Désormais l'onglet s'ouvre VIDE, de façon SYNCHRONE, dans
// le clic, avant toute attente ; l'adresse lui est donnée quand elle arrive ; il se referme si elle est refusée.
//
// Les deux règles d'avant tiennent : (1) pas de `noopener` — le retour de `window.open` reste lu, et `null` dit le blocage ;
// (2) la référence de l'onglet vers cette page est coupée (`opener = null`), et ce AVANT qu'il quitte `about:blank` : l'adresse
// du stockage ne le trouve jamais lié à nous. Couper `opener` ne coupe que le lien de l'onglet vers nous ; cette page garde sa
// référence à l'onglet, et c'est par elle qu'elle le navigue (`location.replace`, qui ne laisse pas l'onglet vide dans
// l'historique).
//
// UN APPELANT QUI DOIT ATTENDRE AUTRE CHOSE AVANT DE CONNAÎTRE LE CHEMIN (l'original d'une facture reprise, lu en base) réserve
// l'onglet lui-même, AVANT son attente (`reserverUnOnglet`), le remet à `ouvrirApercuDans`, ou le referme (`fermerLOnglet`)
// s'il n'a rien à y montrer. Tout autre appelant passe par `ouvrirApercu`, qui doit être appelé DANS le gestionnaire du clic,
// sans attente avant lui.

/** Un onglet ouvert vide dans le geste, sa référence vers cette page déjà coupée ; `null` : le navigateur l'a refusé. */
export type OngletReserve = Window | null

/**
 * Ouvre, de façon SYNCHRONE, un onglet vide. À appeler dans le gestionnaire du clic, avant toute attente : c'est ce qui le
 * garde dans l'activation transitoire du navigateur (Safari iOS n'en tolère aucune sortie).
 */
export function reserverUnOnglet(): OngletReserve {
  // Sans `noopener` : avec lui, `window.open` rend `null` même quand il réussit, et le blocage deviendrait indiscernable.
  const onglet = window.open('', '_blank')
  if (!onglet) return null
  // Coupée tout de suite, tant que l'onglet est encore vide : l'équivalent de `noopener`, sans masquer le blocage.
  onglet.opener = null
  return onglet
}

/** Referme un onglet réservé qui n'aura rien à montrer (un refus, une erreur). Sans effet sur un onglet refusé ou déjà fermé. */
export function fermerLOnglet(onglet: OngletReserve): void {
  if (onglet && !onglet.closed) onglet.close()
}

function refusDuChemin(): ApercuRefuse {
  return { ok: false, cause: 'chemin', message: `Le fichier n'a pas été ouvert : ${MOTIF_CHEMIN_HORS_DU_DOSSIER}.` }
}

// La phrase du CABINET (qui se vouvoie) ; le client a la sienne, tirée de la cause (lib/ouvertureDeMesPieces.ts). Elle nomme la
// cause ET la sortie, juste sur iPhone comme sur ordinateur : iOS n'a pas de réglage « pour ce site », mais un réglage de Safari.
export const OUVERTURE_BLOQUEE_AU_CABINET = "L'ouverture a été bloquée par le navigateur (fenêtre surgissante refusée). "
  + "Sur iPhone ou iPad, désactivez « Bloquer les pop-up » dans les réglages de Safari ; sur ordinateur, autorisez les "
  + "fenêtres surgissantes pour ce site depuis la barre d'adresse. Puis réessayez : le fichier, lui, est bien là."

// `validiteSecondes` est EXIGÉ, sans valeur par défaut : les appelants ne veulent pas la même chose
// (300 s pour consulter un justificatif à l'écran, 60 s pour un téléchargement immédiat), et un
// paramètre par défaut est un angle mort des tests que ce dépôt a déjà payé.
//
// `dossierId` est EXIGÉ aussi (CFCS-Q1, 12/11/2026) : le chemin vient souvent d'une ligne que le client peut écrire
// (`pieces.storage_path`, `documents_divers.storage_path`), que la base ne lie pas à son dossier ; aux droits du cabinet,
// il ouvrirait le fichier d'un autre dossier. Un chemin hors du dossier n'est pas demandé au stockage, et le refus ne le
// recopie pas. Les quatre seaux qui passent ici (`pieces`, `packs`, `ventes`, `documents-cabinet`) ont tous le dossier
// pour premier segment.
//
// À APPELER DANS LE GESTIONNAIRE DU CLIC, sans attente avant : le chemin se juge, puis l'onglet s'ouvre, tous deux avant le
// premier `await` (le corps d'une fonction `async` court de façon synchrone jusqu'à lui). Un chemin hors du dossier n'ouvre
// donc aucun onglet.
export async function ouvrirApercu(seau: string, chemin: string, validiteSecondes: number, dossierId: string): Promise<ResultatApercu> {
  if (!cheminDuDossier(chemin, dossierId)) return refusDuChemin()
  return ouvrirApercuDans(reserverUnOnglet(), seau, chemin, validiteSecondes, dossierId)
}

/**
 * Donne à un onglet réservé dans le geste l'adresse signée du fichier. L'onglet se referme sur tout refus (le chemin, le
 * stockage) et sur toute erreur levée ; un onglet `null` (refusé par le navigateur) se dit sans rien demander au stockage.
 */
export async function ouvrirApercuDans(
  onglet: OngletReserve, seau: string, chemin: string, validiteSecondes: number, dossierId: string,
): Promise<ResultatApercu> {
  // Rejugé ici aussi : un appelant qui a réservé l'onglet n'a pas encore vu le chemin.
  if (!cheminDuDossier(chemin, dossierId)) {
    fermerLOnglet(onglet)
    return refusDuChemin()
  }
  if (!onglet) return { ok: false, cause: 'bloquee', message: OUVERTURE_BLOQUEE_AU_CABINET }

  try {
    const { data, error } = await supabase.storage.from(seau).createSignedUrl(chemin, validiteSecondes)
    if (error || !data) {
      fermerLOnglet(onglet)
      return {
        ok: false,
        cause: 'lien',
        message: `Le lien d'ouverture n'a pas pu être créé (${messageErreur(error, 'raison inconnue')}).`,
      }
    }
    onglet.location.replace(data.signedUrl)
    return { ok: true }
  } catch (e) {
    // Le réseau coupé sous la signature : l'onglet vide ne reste pas ouvert ; l'appelant dit l'erreur (il la rattrape).
    fermerLOnglet(onglet)
    throw e
  }
}

// UN FICHIER DU STOCKAGE QUI SE TÉLÉCHARGE, JAMAIS UN ONGLET (19/12/2026) : un ZIP ou un XLSX (les packs) ne s'affiche dans aucun
// navigateur ; l'onglet que `ouvrirApercu` ouvre vide dans le geste y resterait vide. Le chemin se juge d'abord contre son dossier
// (rien n'est demandé au stockage sinon, comme `ouvrirApercu`), l'adresse est signée avec `download: nom` (le stockage répond
// `Content-Disposition: attachment`, sous le nom donné, qui est celui de l'APPELANT : jamais une saisie), puis suivie par un lien
// `<a download>` cliqué dans le document courant — aucun `window.open`, donc rien que le bloqueur de fenêtres puisse refuser.
export async function telechargerDuStockage(
  seau: string, chemin: string, validiteSecondes: number, dossierId: string, nom: string,
): Promise<ResultatApercu> {
  if (!cheminDuDossier(chemin, dossierId)) return refusDuChemin()
  const { data, error } = await supabase.storage.from(seau).createSignedUrl(chemin, validiteSecondes, { download: nom })
  if (error || !data) {
    return {
      ok: false,
      cause: 'lien',
      message: `Le lien de téléchargement n'a pas pu être créé (${messageErreur(error, 'raison inconnue')}).`,
    }
  }
  try {
    suivreUneAdresseEnTelechargement(data.signedUrl, nom)
    return { ok: true }
  } catch (e) {
    return { ok: false, cause: 'telechargement', message: messageErreur(e, 'le fichier n’a pas pu être téléchargé') }
  }
}

// UN PDF TIRÉ PAR L'APPLICATION (la lettre de mission du client, LM6) : il n'est dans aucun seau, il se TÉLÉCHARGE. Un lien
// `download` cliqué, jamais `window.open` (qu'un `await` — le tirage du PDF — placerait hors de l'activation transitoire, et
// que le navigateur bloquerait sans rien dire) ; l'adresse locale se libère après une minute. Une erreur se dit.
export function telechargerUnPdf(octets: Uint8Array, nom: string): ResultatApercu {
  try {
    telechargerLesOctets(nom, octets, 'application/pdf')
    return { ok: true }
  } catch (e) {
    return { ok: false, cause: 'telechargement', message: messageErreur(e,'le PDF n’a pas pu être téléchargé') }
  }
}
