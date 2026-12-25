// CE QU'UNE EDGE FUNCTION CITE D'UNE ERREUR QU'ELLE N'A PAS ÉCRITE (25/12/2026). La règle du lot 4 (CLAUDE.md, « Une réponse
// perdue n'est pas un échec ») : côté Edge Functions, ni message de la base, du stockage, du service d'authentification, d'AWS,
// du modèle ou d'un prestataire à l'écran ni au journal — le code ou le statut seul. Le relevé du 25/12/2026 en comptait encore
// une soixantaine (« La facture n'a pas pu être lue (${erreurFacture.message}) ») : un message de PostgREST ou de Postgres est
// de l'anglais, change d'une version à l'autre, et CITE ce qu'il a lu — un 22P02 le texte refusé, un 23505 la clé en double, une
// garde la valeur qu'elle juge ; celui d'un prestataire peut citer la facture. La phrase de la fonction reste ; entre ses
// parenthèses, ce bloc seul.
//
// Ce qui se cite : le CODE de l'erreur s'il a la forme d'un mot fermé (un SQLSTATE, PGRST116, `validation_failed` du service
// d'authentification, `NoSuchKey` de S3), puis son STATUT HTTP s'il est un entier de 100 à 599 (`status` de PostgREST et de
// l'auth, `statusCode` de Resend et du stockage) ; sans l'un ni l'autre, le NOM d'une exception (`TypeError`, `AbortError`), et
// rien d'autre ; sinon « erreur sans code ». Aucune erreur (nulle ou absente) : « aucune erreur rendue », qu'un appelant qui sait
// mieux remplace (`x ? citationDeLErreur(x) : "facture introuvable"`). Un mot de plus de quarante caractères, ou qui porte autre
// chose que des lettres non accentuées, des chiffres et le souligné, ne se cite pas : il pourrait être une valeur.
//
// Le scanner messagesDesErreursDesFonctions.test.ts tient la règle sur toutes les fonctions ; les scénarios HTTP du harnais
// (src/test/contratsFonctions.ts) jugent qu'aucun message d'une panne posée ne revient dans une réponse ni dans un journal.

// ── DÉBUT COPIE citationDeLErreur ────────────────────────────────────────────────────────────────────────────────────────
// Copié À L'IDENTIQUE dans les Edge Functions qui citent une erreur reçue ; citationDeLErreurCopie.test.ts compare chaque copie
// à ce bloc, la compile seule et l'exécute contre ce module.
/** Le code, le statut ou le nom d'une erreur reçue, jamais son message : ce qu'une réponse ou un journal en dit. */
export function citationDeLErreur(erreur: unknown): string {
  if (erreur === null || erreur === undefined) return "aucune erreur rendue"
  if (typeof erreur !== "object") return "erreur sans code"
  const { code, status, statusCode, name } = erreur as { code?: unknown; status?: unknown; statusCode?: unknown; name?: unknown }
  const mot = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_]{1,40}$/.test(v) ? v : null)
  const leCode = mot(code)
  const leStatut = [status, statusCode].find((v) => typeof v === "number" && Number.isInteger(v) && v >= 100 && v <= 599)
  const parties = [leCode === null ? null : `code ${leCode}`, leStatut === undefined ? null : `statut ${leStatut}`]
    .filter((p): p is string => p !== null)
  if (parties.length > 0) return parties.join(", ")
  const leNom = mot(name)
  return leNom !== null && leNom !== "Error" ? `erreur ${leNom}` : "erreur sans code"
}
// ── FIN COPIE citationDeLErreur ──────────────────────────────────────────────────────────────────────────────────────────
