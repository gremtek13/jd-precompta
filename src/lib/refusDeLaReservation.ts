// LA RÉSERVATION D'UNE TRANSMISSION REFUSÉE PAR LA GARDE DE SA TABLE (25/12/2026). superpdp-emit et plateforme-agreee RÉSERVENT
// la transmission d'une facture (`transmissions_factures`) avant de rien envoyer ; la garde de la table
// (`garder_transmission_facture`, exportée en dernier par supabase/schema/20261010123950_ventes_du_client.sql) refuse l'insertion
// dans quatre cas, tous levés par plpgsql en 23514, sans nom de contrainte : une facture qui n'est pas validée dans son dossier,
// une facture qu'une transmission a vu rejeter, une facture refusée ou rejetée sur sa plateforme (210, 213), et l'avoir qui annule
// une telle facture. Les deux fonctions répondaient 500 en recopiant le TEXTE de la base, contre la règle du lot 4 (CLAUDE.md,
// « Une réponse perdue n'est pas un échec » : côté Edge Functions, le code ou le statut seul). Rien ne partait, et la base gardait
// bien ; c'est la réponse qui mentait sur la nature du refus : définitif, il se dit en 409, comme le refus voisin d'une
// transmission déjà active, sous une phrase écrite ici, qui dit le remède quand il existe.
//
// Le refus se reconnaît au code 23514 ET à sa raison, au mot près, telle que la garde exportée la lève — refusDeLaReservation.test.ts
// confronte chaque raison au corps de la garde, et la liste à ses refus d'insertion. Une raison qui changerait en base retomberait
// en 500, le code seul : jamais une phrase fausse, jamais le texte de la base. Le 23505 (la transmission active, l'index unique)
// reste à chaque fonction, sous sa phrase à elle.
//
// Les phrases parlent à qui transmet, le cabinet ou le client « Ventes » : impersonnelles, sans pronom ni impératif
// (registreDesEdgeFunctions.test.ts), et l'écran les passe par `pourLEspaceSiTexte`.

// ── DÉBUT COPIE refusDeLaReservation ─────────────────────────────────────────────────────────────────────────────────────
// Copié À L'IDENTIQUE dans superpdp-emit et plateforme-agreee, auto-portées ; refusDeLaReservationCopie.test.ts compare chaque
// copie à ce bloc, la compile seule et l'exécute contre ce module.
/** Les refus de la garde des transmissions à l'insertion : la raison que lève la base, au mot près, et la phrase rendue en 409. */
export const REFUS_DE_LA_GARDE_DES_TRANSMISSIONS: readonly { raison: string; phrase: string }[] = [
  {
    raison: "Seule une facture validée de son dossier se transmet.",
    phrase: "Seule une facture validée se transmet, et celle-ci ne l'est pas : rien n'a été envoyé.",
  },
  {
    raison: "Une facture rejetée ne repart pas : elle s'annule par un avoir interne, qui ne se transmet pas, puis une nouvelle facture.",
    phrase: "Cette facture a été rejetée par la plateforme qui l'a reçue : elle ne repart pas. Elle s'annule par un avoir interne, "
      + "qui ne se transmet pas, puis par une nouvelle facture. Rien n'a été envoyé.",
  },
  {
    raison: "Une facture refusée ou rejetée sur sa plateforme ne part pas : elle s'annule par un avoir interne, qui ne se transmet pas, "
      + "puis une nouvelle facture.",
    phrase: "Cette facture a été refusée par son acheteur, ou rejetée, sur sa plateforme : elle ne repart pas. Elle s'annule par un "
      + "avoir interne, qui ne se transmet pas, puis par une nouvelle facture. Rien n'a été envoyé.",
  },
  {
    raison: "Cet avoir annule une facture rejetée ou refusée : c'est un avoir interne, qui ne se transmet pas.",
    phrase: "Cet avoir annule une facture rejetée ou refusée : c'est un avoir interne, il ne se transmet pas. Rien n'a été envoyé.",
  },
]

/**
 * La réponse d'une réservation refusée, hors du 23505 que chaque fonction dit elle-même : un refus connu de la garde (23514 ET sa
 * raison au mot près) en 409 sous sa phrase ; tout autre refus, une panne ou une insertion qui ne rend aucune ligne, en 500 sous le
 * code seul — jamais le message de la base.
 */
export function refusDeLaReservation(erreur: unknown): { statut: 409 | 500; error: string } {
  const { code, message } = (erreur !== null && typeof erreur === "object" ? erreur : {}) as { code?: unknown; message?: unknown }
  if (code === "23514" && typeof message === "string") {
    const connu = REFUS_DE_LA_GARDE_DES_TRANSMISSIONS.find((r) => r.raison === message)
    if (connu) return { statut: 409, error: connu.phrase }
  }
  const cite = typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)
    ? `code ${code}`
    : erreur !== null && erreur !== undefined ? "erreur sans code" : "aucune ligne rendue"
  return { statut: 500, error: `La transmission n'a pas pu être réservée (${cite}) : rien n'a été envoyé.` }
}
// ── FIN COPIE refusDeLaReservation ───────────────────────────────────────────────────────────────────────────────────────
