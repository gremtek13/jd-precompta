// LE DRAPEAU DU SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ (BANQUE-NEUF-Q1 (A), conception 72), à part de
// lib/soldeDOuvertureDUnCompteAjoute.ts, qui le réexporte : le plan de sauvegarde et la lecture de la fiche des comptes bancaires le
// lisent sans tirer le module et ce qu'il importe. Une feuille : aucun import.

/** La préparée n° 69 (`solde_d_ouverture_d_un_compte_ajoute`) en base : la lecture de la colonne, la carte, le préalable et la
 *  sauvegarde ne se branchent qu'avec elle. LEVÉ le 29/12/2026 sur la réponse du cabinet (« oui lève les deux et redéploie l'assistant ») :
 *  la n° 69 collée (349, sous 20261224200000 : supabase/schema/20261224200000_solde_d_ouverture_d_un_compte_ajoute.sql), avec sa
 *  jumelle de l'assistant. Baissé (le drapeau d'abord, puis le retour de la 69), l'état d'hier, éprouvé par les tests. */
export const SOLDE_D_OUVERTURE_PREVU = true
