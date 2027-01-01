import { supabase } from './supabase'
import { extraireErreurFonction } from './invokeErreur'
import { issueDeLEnvoiInconnue } from './envoisReserves'

// L'ENVOI D'UN DEVIS ÉMIS PAR E-MAIL (espace client, étape P6c3 ; modèle : components/EnvoyerEmailModal.tsx pour la facture).
// `send-email`, modèle « devis » : le cabinet du dossier ou un accès « Ventes » ; elle n'envoie qu'un devis émis du dossier, et
// refuse en 400 (corps, brouillon), 404 (dossier ou devis introuvable), 429 (plafond d'un accès client), 503 ou 500. `invoke()`
// lève avant de lire le corps : le message de la fonction se lit par `extraireErreurFonction`, jamais sur `data`. Rien ne se
// dit envoyé sans le `ok: true` de la fonction. L'écran tient le verrou et la confirmation (DevisVue.tsx).
//
// UN ENVOI DONT L'ISSUE N'EST PAS CONNUE (envoyer-email#1, relecture adverse du 01/01/2027) : la connexion coupée avant la réponse, le
// délai dépassé, ou send-email qui dit que Resend n'a pas dit si l'e-mail est parti. La phrase levée est française, et l'écran ne
// reconnaissait plus la coupure sur elle : « Envoyer » redevenait offert, et un second e-mail partait au client (DEVQ-1 (B)).
// L'erreur levée porte désormais `issueInconnue`, que l'écran lit par `estUnEnvoiSansIssueConnue`.

type EnvoiSansIssueConnue = Error & { issueInconnue: true }

function sansIssueConnue(phrase: string): EnvoiSansIssueConnue {
  return Object.assign(new Error(phrase), { issueInconnue: true as const })
}

/** Vrai quand l'erreur levée par `envoyerDevisParEmail` laisse l'issue de l'envoi inconnue : l'e-mail a pu partir. */
export function estUnEnvoiSansIssueConnue(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { issueInconnue?: unknown }).issueInconnue === true
}

/**
 * Envoie le devis : `send-email` seule. Lève la raison de la fonction (sous ses mots), ou un refus à dire si elle n'a pas
 * confirmé l'envoi. `message` vide : le message par défaut de l'e-mail.
 */
export async function envoyerDevisParEmail(dossierId: string, devisId: string, destinataire: string, message: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke<{ ok?: unknown; error?: unknown }>('send-email', {
    body: { dossierId, type: 'devis', devisId, destinataire: destinataire.trim(), message: message.trim() || undefined },
  })
  if (error) {
    const phrase = await extraireErreurFonction(error, 'Le devis n’a pas pu être envoyé.')
    throw (await issueDeLEnvoiInconnue(error)) ? sansIssueConnue(phrase) : new Error(phrase)
  }
  if (data?.ok !== true) {
    if (typeof data?.error === 'string' && data.error.trim() !== '') throw new Error(data.error)
    throw sansIssueConnue('La fonction n’a pas confirmé l’envoi du devis : l’e-mail a pu partir, à vérifier auprès du destinataire avant de recommencer.')
  }
}
