import { estUnMorceauPerime } from './morceauPerime'

// UNE CONNEXION COUPÉE, DITE EN FRANÇAIS (relecture adverse de l'espace du praticien, 12/12/2026). Le praticien dépose et saisit
// au téléphone, souvent sous un réseau qui tombe. Une requête que le navigateur n'a pas pu mener ne rend aucun refus de la base :
// supabase-js porte le message du moteur — « TypeError: Load failed » (Safari, celui de l'iPhone), « TypeError: Failed to fetch »
// (Chromium), « NetworkError when attempting to fetch resource. » (Firefox) — sur un objet d'erreur ordinaire, et l'écran le
// recopiait tel quel : « facture.jpg : Vérification des doublons impossible : TypeError: Load failed. ». Reconnu ici à ces seules
// formes, sur le texte BRUT de l'erreur (un message composé qui l'enchâsse compris) ; toute autre erreur reste la sienne.
//
// À LA SOURCE (12/12/2026, après huit relectures d'écran qui corrigeaient le même défaut une à une) : `messageErreur`, `lireTout` et
// `extraireErreurFonction` rendent désormais les phrases de ce module au lieu du message du moteur. Ce module ne dépend donc d'aucun
// d'eux (il lit le texte brut lui-même) ; il reconnaît aussi ses propres phrases, pour qu'une erreur recomposée de `messageErreur`
// (`new Error(\`… : ${messageErreur(e)}\`)`) se reconnaisse encore comme une coupure.
export const MESSAGES_D_UNE_COUPURE = /(?:\bTypeError:\s*)?\b(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource|Network request failed|fetch failed)\b\.?/i

/** Le texte que porte l'erreur, sans traduction : une chaîne levée, ou le `message` d'un objet (instance d'`Error` ou objet nu). */
function texteBrut(erreur: unknown): string {
  if (typeof erreur === 'string') return erreur
  if (erreur && typeof erreur === 'object') {
    const message = (erreur as { message?: unknown }).message
    if (typeof message === 'string') return message
  }
  return ''
}

/**
 * Vrai quand l'erreur est celle d'une requête que le navigateur n'a pas pu mener (connexion coupée), jamais d'un refus rendu, ni
 * d'un morceau de l'application qui n'a pas pu être chargé (`estUnMorceauPerime`, qui a sa phrase).
 */
export function estUneCoupureDuReseau(erreur: unknown): boolean {
  if (estUnMorceauPerime(erreur)) return false
  const texte = texteBrut(erreur)
  const minuscules = texte.toLowerCase()
  return MESSAGES_D_UNE_COUPURE.test(texte) || minuscules.includes(COUPURE_AVANT_LA_REPONSE_SEULE) || minuscules.includes(COUPURE_D_UNE_LECTURE)
    || estUneErreurDePasserelle(erreur) || minuscules.includes(PASSERELLE_AVANT_LA_REPONSE_SEULE)
}

// UNE ERREUR DE PASSERELLE EST UNE RÉPONSE PERDUE (COUP-Q1 (A), 14/12/2026). Un relais en amont du service (502 à 530 : la
// passerelle de Supabase, celle de Cloudflare) répond à sa place : la demande a pu atteindre la base avant que la réponse ne se perde,
// comme sous une connexion coupée. `estUneCoupureDuReseau` la reconnaît donc aussi, et chaque geste qui écrit dit « peut-être fait »
// et relit avant de trancher, partout. Reconnue sur ce que l'erreur PORTE : le statut d'auth-js (`AuthRetryableFetchError`) ou du
// stockage (`__isStorageError`), sinon le corps que postgrest-js recopie dans `message` faute de JSON (la page ou le texte du relais,
// ou le message JSON de la passerelle de Supabase). Une erreur 503 de PostgREST lui-même (un code PGRST, un JSON à elle) n'en est pas.
const estUnStatutDePasserelle = (statut: number | null) => statut !== null && statut >= 502 && statut <= 530
const STATUT_DE_PASSERELLE = '(?:50[2-9]|51\\d|52\\d|530)'
const TEXTES_DE_PASSERELLE: readonly RegExp[] = [
  new RegExp(`^\\s*error code:\\s*${STATUT_DE_PASSERELLE}\\s*$`, 'i'),
  new RegExp(`<title>[^<]*\\b${STATUT_DE_PASSERELLE}\\b[^<]*</title>`, 'i'),
  new RegExp(`^\\s*${STATUT_DE_PASSERELLE}\\s+(?:Bad Gateway|Service (?:Temporarily )?Unavailable|Gateway Time-?out)\\.?\\s*$`, 'i'),
  /^\s*An invalid response was received from the upstream server\.?\s*$/i,
  /^\s*The upstream server is timing out\.?\s*$/i,
]

/** Vrai quand un relais en amont du service a répondu à sa place (502 à 530) : la réponse du service s'est perdue. */
export function estUneErreurDePasserelle(erreur: unknown): boolean {
  if (erreur && typeof erreur === 'object') {
    const e = erreur as { name?: unknown; status?: unknown; statusCode?: unknown; __isStorageError?: unknown }
    const statut = typeof e.status === 'number' ? e.status
      : typeof e.statusCode === 'string' && /^\d{3}$/.test(e.statusCode) ? Number(e.statusCode) : null
    if ((e.name === 'AuthRetryableFetchError' || e.__isStorageError === true) && estUnStatutDePasserelle(statut)) return true
  }
  const texte = texteBrut(erreur)
  return texte !== '' && TEXTES_DE_PASSERELLE.some((motif) => motif.test(texte))
}

const PASSERELLE_AVANT_LA_REPONSE_SEULE = 'le service n’a pas rendu sa réponse'

// LE SERVICE, PAS LA CONNEXION (erreurs-coupures#2, 01/01/2027). Sous une erreur de passerelle, la connexion de l'utilisateur tient :
// c'est le service qui n'a pas répondu. Les phrases d'un geste coupé (`echecDuGeste`, `gesteDuCabinetCoupe`, `gesteDImportCoupe`) le
// disent donc du service, comme `messageErreur` — « la connexion à internet s'est coupée… une fois le réseau revenu » envoyait
// vérifier le wifi. Reconnue brute, ou déjà dite par `messageErreur` puis recomposée (« Le dépôt : Le service n'a pas rendu… »).
const RELAIS_EN_TETE = `Le${PASSERELLE_AVANT_LA_REPONSE_SEULE.slice(2)} (un relais en amont a répondu à sa place)`

/** Vrai quand un relais a répondu à la place du service, l'erreur brute ou sa phrase déjà recomposée : la connexion tient. */
export function estUneReponsePerdueParLeService(erreur: unknown): boolean {
  return estUneErreurDePasserelle(erreur) || texteBrut(erreur).toLowerCase().includes(PASSERELLE_AVANT_LA_REPONSE_SEULE)
}

/**
 * La coupure, sans s'adresser à personne (sans majuscule ni point final, comme les autres refus du dépôt) : elle ne dit pas ce que
 * la base a fait ou non — une requête partie peut avoir abouti sans que sa réponse revienne ; l'appelant ajoute ce qu'il en sait.
 */
export const CONNEXION_COUPEE = 'la connexion à internet s’est coupée'

/** La même, en tête de phrase : suivie d'une issue que l'appelant dit lui-même (« faute de réponse, on ne sait pas si… »). */
export const CONNEXION_COUPEE_EN_TETE = `La${CONNEXION_COUPEE.slice(2)}`

/** Le refus d'un dépôt dont une requête n'a pas abouti, la ligne n'ayant pas été tentée : le fichier est à renvoyer. */
export const DEPOT_SANS_CONNEXION = `${CONNEXION_COUPEE} : le fichier est à renvoyer une fois le réseau revenu`

// UN IMPORT OU UN RETRAIT PARTI SANS RÉPONSE (relecture adverse de « Ma banque », 12/12/2026). Les sections de l'assurance maladie
// servent les deux espaces ; leur refus recopiait le message du navigateur (« TypeError: Load failed », au téléphone du praticien).
// La base a pu écrire sans que la réponse revienne : la phrase le dit, et renvoie à la liste des imports avant de refaire le geste.
const GESTES_COUPES: Record<'import' | 'retrait', Record<'cabinet' | 'client', { fait: string; relire: string }>> = {
  import: {
    client: { fait: 'ton import est peut-être fait', relire: 'Regarde tes imports' },
    cabinet: { fait: 'l’import est peut-être fait', relire: 'Relisez les imports' },
  },
  retrait: {
    client: { fait: 'ton retrait est peut-être fait', relire: 'Regarde tes imports' },
    cabinet: { fait: 'le retrait est peut-être fait', relire: 'Relisez les imports' },
  },
}

/**
 * Le message d'un import ou d'un retrait dont la réponse n'est pas revenue, aux mots de l'espace : une connexion coupée (la phrase
 * d'hier, à l'octet), ou un relais qui a répondu à la place du service, sans « une fois le réseau revenu » (erreurs-coupures#2).
 */
export function gesteDImportCoupe(geste: 'import' | 'retrait', espace: 'cabinet' | 'client', erreur: unknown): string {
  const { fait, relire } = GESTES_COUPES[geste][espace]
  return estUneReponsePerdueParLeService(erreur)
    ? `${RELAIS_EN_TETE} : ${fait}. ${relire} avant de le refaire.`
    : `La connexion à internet s’est coupée avant la réponse : ${fait}. ${relire} une fois le réseau revenu, avant de le refaire.`
}

// UN GESTE DU CABINET PARTI SANS RÉPONSE (relecture adverse de l'onglet Cotisations, 12/12/2026). L'onglet recopiait le message du
// navigateur sous « n’a pas pu être retirée » ou « n’a pas pu être déclaré » : de l'anglais, et peut-être faux — la base a pu écrire
// sans que la réponse revienne. `peutEtre` dit ce qui l'est (« l’échéance est peut-être enregistrée ») ; nul pour toute autre erreur,
// que l'appelant dit comme avant.
// `aRelire` nomme ce que le cabinet relit (12/12/2026) : « la liste » sonnait faux sous un écran qui n'en est pas une — le plan
// du dossier, le modèle du cabinet, une carte de réglage. Omis, la phrase d'hier à l'octet.
// Sous une erreur de passerelle, la phrase le dit du service, sans « une fois le réseau revenu » (erreurs-coupures#2, 01/01/2027).
/** La phrase d'un geste du cabinet dont la réponse n'est pas revenue (connexion coupée, ou relais à la place du service), sinon nul. */
export function gesteDuCabinetCoupe(erreur: unknown, peutEtre: string, aRelire = 'la liste'): string | null {
  if (estUneReponsePerdueParLeService(erreur)) return `${RELAIS_EN_TETE} : ${peutEtre}. Relisez ${aRelire} avant de recommencer.`
  return estUneCoupureDuReseau(erreur)
    ? `La connexion à internet s’est coupée avant la réponse : ${peutEtre}. Relisez ${aRelire} une fois le réseau revenu, avant de recommencer.`
    : null
}

// LE CAS COMMUN, SANS SAVOIR POUR QUI NI POUR QUOI (12/12/2026). `messageErreur` sert les deux espaces, les lectures comme les
// écritures : sa phrase est IMPERSONNELLE (ni « vous » ni « tu », aucun impératif), et elle ne dit jamais « rien n'a été fait » —
// la requête a pu atteindre la base et sa réponse seule se perdre. Les variantes par espace ou par geste (ci-dessus, `caisseClient`,
// `caisseEcran`, `depot`) restent à leurs appelants.
// Une lecture n'écrit rien : elle se refait ; une écriture a pu aboutir : elle se vérifie. La phrase dit les deux, faute de savoir.
const SUITE_DE_LA_COUPURE = 'une lecture se refait simplement, mais un enregistrement a peut-être abouti, à vérifier avant de recommencer.'
const COUPURE_AVANT_LA_REPONSE_SEULE = 'la connexion à internet s’est coupée avant la réponse'

/** Ce que `messageErreur` rend d'une coupure seule : l'issue inconnue, à vérifier avant de recommencer. */
export const COUPURE_AVANT_LA_REPONSE = `La${COUPURE_AVANT_LA_REPONSE_SEULE.slice(2)} : ${SUITE_DE_LA_COUPURE}`

/** Ce que `messageErreur` rend d'une erreur de passerelle (COUP-Q1 (A)) : la même issue inconnue, sans parler de la connexion. */
export const PASSERELLE_AVANT_LA_REPONSE = `${RELAIS_EN_TETE} : ${SUITE_DE_LA_COUPURE}`

/**
 * Le texte d'une erreur dont le message du moteur est remplacé par la phrase française : seul, la phrase entière ; enchâssé dans un
 * message composé (« Restauration interrompue sur « x » : TypeError: Failed to fetch »), le préfixe gardé et la phrase à la suite.
 */
export function remplacerLaCoupure(texte: string): string {
  const trouve = MESSAGES_D_UNE_COUPURE.exec(texte)
  if (trouve === null) return texte
  const avant = texte.slice(0, trouve.index)
  const apres = texte.slice(trouve.index + trouve[0].length).replace(/^\s*[.]?\s*/, '')
  if (avant.trim() === '') return apres === '' ? COUPURE_AVANT_LA_REPONSE : `${COUPURE_AVANT_LA_REPONSE} ${apres}`
  const phrase = `${COUPURE_AVANT_LA_REPONSE_SEULE} — ${SUITE_DE_LA_COUPURE}`
  return apres === '' ? `${avant}${phrase}` : `${avant}${phrase} ${apres}`
}

/** Le motif d'une lecture coupée : rien n'a pu s'écrire, il suffit de relire (sans « vous » ni « tu » : les deux espaces lisent). */
export const COUPURE_D_UNE_LECTURE = `${CONNEXION_COUPEE} pendant la lecture : il suffit de relire, ou de recharger la page`

/**
 * UN MORCEAU DE L'APPLICATION QUI N'A PAS PU ÊTRE CHARGÉ (12/12/2026). Un écran (`lazy`) ou une bibliothèque (pdf-lib, pdfjs,
 * exceljs, jszip) se charge à la demande ; l'import qui échoue — réseau coupé, ou site republié depuis — lève « Failed to fetch
 * dynamically imported module » (`estUnMorceauPerime`). Rien de la base n'a été touché par cet import : la phrase le dit sans
 * inquiéter, impersonnelle.
 */
export const MORCEAU_NON_CHARGE =
  'Un morceau de l’application n’a pas pu être chargé : la connexion est peut-être coupée, ou l’application a été mise à jour. Il faut vérifier la connexion et réessayer, ou recharger la page.'
