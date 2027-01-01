import {
  COUPURE_AVANT_LA_REPONSE, estUneCoupureDuReseau, estUneErreurDePasserelle, estUneReponsePerdueParLeService, MORCEAU_NON_CHARGE,
  PASSERELLE_AVANT_LA_REPONSE, remplacerLaCoupure,
} from './coupureDuReseau'
import { montantsAuFormatDeLApplication } from './montantsDesRefus'
import { estUnMorceauPerime } from './morceauPerime'

// Le pendant Postgrest de `invokeErreur.ts`, et il répare le même genre de panne : un vrai message
// d'erreur remplacé par un repli plausible, sur tout un pan de l'application, sans que rien ne le
// signale.
//
// LE FAIT QUI DÉCIDE, et qu'aucune relecture ne donne — il est dans la source de
// @supabase/postgrest-js, pas dans la documentation : sur le chemin NON levant (celui qu'utilise
// toute cette application, `const { error } = await supabase…`), la bibliothèque fait
// `error = JSON.parse(body)`. Ce qu'on reçoit est donc un OBJET NU `{ message, details, hint, code }`,
// jamais une instance d'`Error`. La classe `PostgrestError extends Error` existe bien, mais elle
// n'est construite que sur les branches `shouldThrowOnError`, que ce dépôt n'active nulle part.
//
// Conséquence, et c'est le défaut : le réflexe `catch (err) { err instanceof Error ? err.message :
// repli }` est FAUX dès que l'erreur vient de la base. Le test échoue, le repli s'affiche, et la
// raison — « new row violates row-level security policy », « duplicate key value violates unique
// constraint », « violates foreign key constraint » — est jetée. L'opérateur lit « Une erreur est
// survenue. » et n'a aucun moyen de savoir s'il doit rappeler l'administrateur, corriger une
// saisie, ou simplement réessayer. Quarante-six sites le faisaient.
//
// Trois choix dans l'implémentation :
//
//   - **Une seule branche pour les deux formes.** `message` est une propriété PROPRE d'une instance
//     d'`Error` comme d'un objet nu : les distinguer par `instanceof` est précisément l'erreur
//     qu'on corrige. On regarde ce que la valeur PORTE, pas ce dont elle hérite.
//   - **Le type est vérifié.** `{ message: 42 }` retombe sur le repli plutôt que d'afficher « 42 » :
//     une valeur d'un autre type ne vient pas de Postgres, et l'afficher serait pire que le repli.
//   - **`details` et `hint` ne sont PAS repris.** Ils sont souvent plus précis (« Key (a,b)=(1,2)
//     already exists »), et souvent longs et internes. Le titre suffit à décider quoi faire ;
//     l'appelant qui voudra le détail le lira dans la console. Une décision à rouvrir si un message
//     de contrainte se révèle indéchiffrable sans lui, pas avant.
//
// ET JAMAIS L'ANGLAIS D'UNE CONNEXION COUPÉE (12/12/2026, à la source, après huit relectures d'écran qui le corrigeaient une à une).
// Une requête que le navigateur n'a pas pu mener porte le message du moteur (« TypeError: Failed to fetch », « Load failed »,
// « NetworkError when attempting to fetch resource. ») : il est remplacé par la phrase de `coupureDuReseau.ts`, qui dit l'issue
// INCONNUE (la requête a pu aboutir), jamais « rien n'a été fait ». Un morceau de l'application qui n'a pas pu être chargé (un
// écran, pdf-lib, exceljs…) a la sienne. Enchâssé dans un message composé, seul le fragment du moteur est remplacé.
//
// ET LES MONTANTS DE LA BASE AU FORMAT DE L'APPLICATION (18/12/2026). Un refus d'une fonction SQL écrit ses montants par
// `replace(to_char(x, 'FM999999999990.00'), '.', ',')` — « 5000,00 € », sans séparateur de milliers — dans trente-huit
// `raise exception` distincts de l'export (le registre des encaissements, la ventilation d'un mouvement, la cotisation
// rapprochée, les règlements groupés, les devis et leurs acomptes, la caisse, la source de la vente, la validation…), que
// messageErreur.test.ts balaye un à un. Tout refus de la base qui atteint un
// écran passe par ici : c'est donc ici, un seul endroit, que ses montants prennent la forme de `formatMoney` (« 5 000,00 € »),
// par `montantsAuFormatDeLApplication`, qui ne reconnaît que cette forme exacte et laisse tout autre texte à l'octet. Un écran
// qui compare un refus à un texte (`receptionPlateforme`, le nom d'une contrainte) ne lit pas de montant ; les modules qui
// redisent un refus avant le clic gardent le texte de la base, à l'octet, et passent par la même réécriture à l'affichage.
export function messageErreur(erreur: unknown, repli = 'Une erreur est survenue.'): string {
  // Un `throw 'texte'` est rare mais légal, et son texte vaut mieux que n'importe quel repli.
  // Une erreur de passerelle (502 à 530) : jamais la page du relais ni « Bad Gateway », l'issue inconnue (COUP-Q1 (A)).
  if (estUneErreurDePasserelle(erreur)) return PASSERELLE_AVANT_LA_REPONSE
  if (typeof erreur === 'string') return erreur.trim() ? montantsAuFormatDeLApplication(remplacerLaCoupure(erreur)) : repli
  if (erreur && typeof erreur === 'object') {
    const stockage = refusDuStockage(erreur)
    if (stockage) return stockage
    if (estUnMorceauPerime(erreur)) return MORCEAU_NON_CHARGE
    const message = (erreur as { message?: unknown }).message
    // Un message vide n'apprend rien et laisse l'écran sans explication : le repli, lui, en donne
    // au moins une. Même garde que dans `extraireErreurFonction`.
    if (typeof message === 'string' && message.trim()) return montantsAuFormatDeLApplication(remplacerLaCoupure(message))
  }
  return repli
}

// LES DEUX REFUS DES BORNES D'UN SEAU (ligne 22.6), dits en français. L'application vérifie les bornes AVANT l'envoi
// (lib/bornesStockage.ts) ; le stockage ne les oppose donc qu'à un écart entre elle et la migration, ou sous un plafond
// global du projet plus bas que la borne d'un seau. Il rend alors une phrase anglaise — « The object exceeded the maximum
// allowed size », « mime type … is not supported » (supabase/storage, `ERRORS.EntityTooLarge`, `ERRORS.InvalidMimeType`) —
// que storage-js (2.112.4, `handleError`) porte sur une `StorageApiError` : `status` 413 ou 415, `code` `EntityTooLarge`
// ou `InvalidMimeType`. Lu sur ce que la valeur PORTE (`__isStorageError`, posé par le constructeur du SDK), jamais sur
// sa classe ; un 413 d'une passerelle, sans corps JSON, arrive sur la même classe avec le seul statut.
function refusDuStockage(erreur: object): string | null {
  const e = erreur as { __isStorageError?: unknown; status?: unknown; statusCode?: unknown; code?: unknown }
  if (e.__isStorageError !== true) return null
  if (e.code === 'EntityTooLarge' || e.status === 413 || e.statusCode === '413') {
    return 'Le stockage refuse ce fichier : il dépasse la taille admise pour ce dépôt'
  }
  if (e.code === 'InvalidMimeType' || e.status === 415 || e.statusCode === '415') {
    return 'Le stockage refuse ce fichier : son format n’est pas admis pour ce dépôt'
  }
  return null
}

// UNE PHRASE QUI FINIT DÉJÀ N'EN REPREND PAS UN SECOND POINT (28/11/2026, vu au banc des gestes). Un refus de la base est une
// phrase française finie (`raise exception '…plus.'`), et l'écran qui l'enchâssait dans la sienne en y ajoutant son propre point final
// disait « …n’a pas été enregistrée.. ». Le point s'ajoute ici, seulement quand le message ne finit pas déjà une phrase.
export function finDePhrase(message: string): string {
  return /[.!?…]\s*$/.test(message) ? message.trimEnd() : `${message}.`
}

// LE CONSTAT D'UN ÉCHEC QU'UNE COUPURE CONTREDIRAIT (12/12/2026). Un écran qui écrit « Le rapprochement n'a pas pu être enregistré :
// <raison> » affirme l'échec ; devant une connexion coupée, l'issue est inconnue (la base a pu écrire, la réponse seule s'est
// perdue) et le constat serait faux. Sur une coupure, la phrase de `coupureDuReseau.ts` SEULE, qui dit l'issue inconnue ; sinon le
// constat et la raison, comme hier. Le constat ne doit dire qu'un échec simple : « X est fait, mais Y n'a pas pu… » garde sa forme.
// Sous une erreur de passerelle, la phrase du relais, celle de `messageErreur` : la connexion tient (erreurs-coupures#2, 01/01/2027).
export function echecDuGeste(constat: string, erreur: unknown, repli = 'raison inconnue'): string {
  if (estUneReponsePerdueParLeService(erreur)) return PASSERELLE_AVANT_LA_REPONSE
  return estUneCoupureDuReseau(erreur) ? COUPURE_AVANT_LA_REPONSE : `${constat} : ${messageErreur(erreur, repli)}`
}
