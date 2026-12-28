// LES REFUS DE LA BASE SANS LE NOM D'UN CONTACT (PATIENTSQL-Q2 (A), réponse du cabinet du 28/12/2026 : une préparée par famille ;
// la n° 204 `refus_sans_nom_de_contact`, en production depuis le 28/12/2026, 342, par l'outil, sur l'accord du cabinet :
// supabase/schema/20261228190834_refus_sans_nom_de_contact.sql).
// Deux refus de la base nommaient l'autre contact d'un SIRET déjà rangé par son nom (« … déjà celui du contact « Dupont » … »),
// dans `enregistrer_contact` et dans `delier_fiche_liee` ; `importer_contacts` relaie le premier. Un refus part aussi au journal
// de la base, et le nom d'un client peut être celui d'une personne (une entreprise individuelle). Sous la n° 204, la base nomme
// ce contact par son CODE (« C00003 », posé à sa création, `codes_des_clients`), suivi de « (retiré) » quand il l'est.
//
// Ce module dit ce que la base met à la place du contact ; les modules qui redisent ces refus avant le clic (lib/contacts.ts,
// lib/fichesLiees.ts) portent leurs mots des deux états, et choisissent par ce drapeau. Pur : il n'importe jamais `supabase.ts`.
// Confronté à la préparée, à son essai et à l'écran : src/lib/refusSansNomDeContact.test.ts.

/**
 * La n° 204 est-elle en base ? LEVÉ avec la migration rangée dans l'export (28/12/2026, REFUSSANSCONTACT-migration (A)) :
 * refusSansNomDeContact.test.ts le tient égal à ce rangement. Baissé — son état d'avant, que les tests jouent par les fonctions
 * « …Selon » —, l'écran dit les mots d'hier ; son retour (supabase/preparees/retour/) se joue après l'avoir baissé.
 */
export const REFUS_SANS_NOM_DE_CONTACT_EN_BASE: boolean = true

/** La forme du code qu'un contact reçoit de la base (`contacts.code_client`, `^C[0-9]{5}$`). */
const FORME_DU_CODE = /^C\d{5}$/

/**
 * Ce que la base met à la place de l'autre contact sous la n° 204 : son code, tel que la base le garde. Un code que l'écran n'a
 * pas lu (une lecture qui ne le portait pas) ne s'invente pas : « (code non lu) », que la base ne dit jamais — l'écran ne
 * prétend pas redire ce qu'il n'a pas vu.
 */
export function leContactSansSonNom(contact: { code_client?: string | null }): string {
  const code = contact.code_client
  return typeof code === 'string' && FORME_DU_CODE.test(code) ? code : '(code non lu)'
}
