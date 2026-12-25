import { lireTout } from './lectureComplete'
import { PAIEMENT_DE_LA_DETTE_REPRISE_PREVU, type DetteRepriseDeLEcran } from './paiementDeLaDetteReprise'
import { supabase } from './supabase'
import type { ANouveau, EcritureBrouillon, Immobilisation } from './types'

// CE QUE LE GESTE DU PAIEMENT DE LA DETTE REPRISE LIT (BIENREPRIS-Q1 (C), lib/paiementDeLaDetteReprise.ts), derrière
// `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU` : drapeau baissé, elle rend « sans objet » sans toucher au réseau. Les à-nouveaux (l'ouverture et la dette reprise), les
// biens du registre (leurs factures, leur date d'acquisition) et les lignes du brouillon qui citent un mouvement sur la facture d'un
// bien — le déjà payé de la dette et l'écriture de ce paiement. Chaque collection lue EN ENTIER, triée jusqu'à sa clé : lue en
// partie ou refusée, la lecture le dit, et la fiche n'offre aucun geste (une lecture partielle ne commande aucune écriture).

export type LigneDuPaiementLue = Pick<EcritureBrouillon, 'id' | 'piece_id' | 'ligne_bancaire_id' | 'date' | 'compte' | 'sens' | 'montant'
  | 'statut' | 'facture_id' | 'encaissement_id'>

/** Ne rejette jamais : refusée ou partielle, elle revient « illisible », avec son motif. */
export async function lireLaDetteReprise(dossierId: string): Promise<DetteRepriseDeLEcran> {
  if (!PAIEMENT_DE_LA_DETTE_REPRISE_PREVU) return { etat: 'sans_objet' }
  try {
    return await lire(dossierId)
  } catch {
    return { etat: 'illisible', motif: 'la lecture n’a pas abouti' }
  }
}

async function lire(dossierId: string): Promise<DetteRepriseDeLEcran> {
  const [aNouveaux, immobilisations] = await Promise.all([
    lireTout<Pick<ANouveau, 'id' | 'date' | 'compte' | 'sens' | 'montant'>>((debut, fin) =>
      supabase.from('a_nouveaux').select('id, date, compte, sens, montant', { count: 'exact' })
        .eq('dossier_id', dossierId).order('date').order('id').range(debut, fin)),
    lireTout<Pick<Immobilisation, 'id' | 'piece_id' | 'date_acquisition'>>((debut, fin) =>
      supabase.from('immobilisations').select('id, piece_id, date_acquisition', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin)),
  ])
  if (!aNouveaux.complete) return { etat: 'illisible', motif: `à-nouveaux : ${aNouveaux.motif ?? 'lecture incomplète'}` }
  if (!immobilisations.complete) return { etat: 'illisible', motif: `registre : ${immobilisations.motif ?? 'lecture incomplète'}` }
  const ouverture = aNouveaux.lignes.length === 0 ? null : aNouveaux.lignes.map((a) => a.date).sort()[0]
  const pieces = [...new Set(immobilisations.lignes.flatMap((b) => (b.piece_id ? [b.piece_id] : [])))]
  if (pieces.length === 0) return { etat: 'lue', ouverture, aNouveaux: aNouveaux.lignes, immobilisations: immobilisations.lignes, lignes: [] }
  const lignes = await lireTout<LigneDuPaiementLue>((debut, fin) =>
    supabase.from('ecritures_brouillon')
      .select('id, piece_id, ligne_bancaire_id, date, compte, sens, montant, statut, facture_id, encaissement_id', { count: 'exact' })
      .eq('dossier_id', dossierId).in('piece_id', pieces).not('ligne_bancaire_id', 'is', null).order('id').range(debut, fin))
  if (!lignes.complete) return { etat: 'illisible', motif: `brouillon : ${lignes.motif ?? 'lecture incomplète'}` }
  return { etat: 'lue', ouverture, aNouveaux: aNouveaux.lignes, immobilisations: immobilisations.lignes, lignes: lignes.lignes }
}
