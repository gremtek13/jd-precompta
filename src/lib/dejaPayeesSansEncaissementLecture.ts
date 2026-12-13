import { DEJA_PAYEES_SANS_OBJET, type DejaPayeesDesControles } from './dejaPayeesSansEncaissement'
import { FACTURE_DEJA_PAYEE_PREVUE } from './factureDejaPayee'
import { lireLesVentesDuDossier } from './ventesLecture'

// CE QUE LA VUE D'ENSEMBLE ET LES PRÉALABLES DE LA VALIDATION LISENT POUR DIRE UNE FACTURE DÉJÀ PAYÉE SANS SON PAIEMENT AU
// REGISTRE (MANQ2Q1-Q5 (A) ; lib/dejaPayeesSansEncaissement.ts) : les listes de l'onglet Factures, par sa lecture même
// (lib/ventesLecture.ts) — une lecture que deux écrans comptent s'écrit une fois, et la pastille « À encaisser » ne doit pas
// diverger de l'attention. Le drapeau `FACTURE_DEJA_PAYEE_PREVUE` baissé, la colonne `deja_payee` n'est pas en base : sans objet,
// sans un appel au réseau — la Vue d'ensemble et la validation d'hier. Ne rejette jamais : une lecture qui lève revient lue en
// partie, avec son motif, et le point se tait.
export async function lireLesDejaPayeesDesControles(dossierId: string): Promise<DejaPayeesDesControles> {
  if (!FACTURE_DEJA_PAYEE_PREVUE) return DEJA_PAYEES_SANS_OBJET
  try {
    const v = await lireLesVentesDuDossier(dossierId)
    return {
      etat: 'lues', factures: v.factures, lignes: v.lignes, encaissements: v.encaissements, parts: v.parts,
      incomplete: v.facturesIncompletes ?? v.encaissementsIncomplets,
    }
  } catch (err) {
    console.error(err)
    return {
      etat: 'lues', factures: [], lignes: [], encaissements: [], parts: [],
      incomplete: 'les factures du dossier et leurs encaissements n’ont pas pu être lus',
    }
  }
}
