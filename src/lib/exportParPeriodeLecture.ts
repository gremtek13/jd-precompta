import { supabase } from './supabase'
import type { ControleAnalyse } from './analyseDeMaBanque'
import { lireLesComptesDuClient } from './banqueClientLecture'
import { lireLesComptesDuDossier } from './comptesBancairesLecture'
import { COMPTES_BANCAIRES_PREVUS } from './comptesBancaires'
import { COUVERTURE_RELUE_PREVUE } from './couvertureRelue'
import { comptesCouverts, moisRecusDuReleve } from './hausseDuChiffreDAffaires'
import { lireTout } from './lectureComplete'
import { comptesDeLaProjection, type CompteDeLaProjection } from './projectionAttendLeReleve'
import { messageErreur } from './messageErreur'
import type { LigneBancaire } from './types'

// LES MOIS QU'UN RELEVÉ CONTRÔLÉ COUVRE, POUR L'EXPORT PAR PÉRIODE (EXP-Q3 (A), lib/exportParPeriode.ts) : la règle de « Mon
// année » et de l'alerte du chiffre d'affaires (`moisRecusDuReleve`, COTISR-Q2 (A)), sur les comptes bancaires du dossier, les
// dates de TOUS ses mouvements (qui datent l'ouverture d'un compte qui ne la dit pas) et les contrôles de ses relevés, lus en
// entier. Lue au choix d'une période, jamais au chargement. Une lecture refusée ou partielle rend son motif : l'écran dit alors
// qu'il ne sait rien des mois couverts — une attention qui se tait ne prétend jamais qu'un mois est couvert. Ne rejette jamais.
// Le drapeau `COUVERTURE_RELUE_PREVUE` levé (REL-BQ1 (A), lib/couvertureRelue.ts), les montants des mouvements et les soldes et
// la somme de chaque contrôle sont lus aussi : chaque contrôle se revérifie, et un montant ou une somme non lu est une lecture ratée.

//
// `premierJourControle` : le premier jour qu'un relevé contrôlé cohérent du dossier couvre, sur tous ses comptes, ou nul s'il n'y
// en a aucun — la projection (SIM-COUV-Q1 (A), lib/projectionAttendLeReleve.ts) n'attend pas un relevé d'avant lui. `lecteur` : le
// client « Banque » (« Ma simulation ») lit les comptes par les colonnes que « Ma banque » lui montre (`lireLesComptesDuClient`),
// jamais leur compte du plan ; le cabinet, par la lecture des comptes du dossier.
// `parCompte` (SIM-COUV-Q2, préparée le 25/12/2026) : les mêmes comptes, un par un, chacun avec SON premier jour contrôlé et son nom
// (dès deux comptes, le libellé que « Ma banque » montre) ; calculé des mêmes lectures, sans requête de plus, et lu par la projection
// le seul drapeau `PROJECTION_ATTEND_PAR_COMPTE_PREVUE` levé.

export type MoisRecus =
  | { ok: true; recu: (mois: string) => boolean; premierJourControle: string | null; parCompte: readonly CompteDeLaProjection[] }
  | { ok: false; motif: string }

export async function lireLesMoisRecusDuReleve(dossierId: string, lecteur: 'cabinet' | 'client'): Promise<MoisRecus> {
  try {
    const [comptes, lignes, controles] = await Promise.all([
      lecteur === 'cabinet' ? lireLesComptesDuDossier(dossierId)
        : COMPTES_BANCAIRES_PREVUS ? lireLesComptesDuClient(dossierId) : Promise.resolve({ etat: 'sans_objet' as const }),
      lireTout<Pick<LigneBancaire, 'id' | 'date' | 'compte_bancaire_id'> & Partial<Pick<LigneBancaire, 'montant'>>>((debut, fin) =>
        // Deux chaînes littérales chaque fois (supabase-js lit le type de chacune) : le drapeau levé, ce que la relecture
        // demande ; baissé, les colonnes d'hier.
        COUVERTURE_RELUE_PREVUE
          ? supabase.from('lignes_bancaires').select('id, date, montant, compte_bancaire_id', { count: 'exact' })
            .eq('dossier_id', dossierId).order('id').range(debut, fin)
          : supabase.from('lignes_bancaires').select('id, date, compte_bancaire_id', { count: 'exact' })
            .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      lireTout<ControleAnalyse & { compte_bancaire_id: string | null }>((debut, fin) =>
        COUVERTURE_RELUE_PREVUE
          ? supabase.from('controles_releves_bancaires').select('id, coherent, periode_debut, periode_fin, solde_initial, solde_final, somme_mouvements, convention_du_solde, compte_bancaire_id', { count: 'exact' })
            .eq('dossier_id', dossierId).order('id').range(debut, fin)
          : supabase.from('controles_releves_bancaires').select('id, coherent, periode_debut, periode_fin, compte_bancaire_id', { count: 'exact' })
            .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
    ])
    if (!lignes.complete) return { ok: false, motif: lignes.motif ?? 'lecture incomplète des mouvements du relevé' }
    if (!controles.complete) return { ok: false, motif: controles.motif ?? 'lecture incomplète des relevés contrôlés' }
    const couverts = comptesCouverts(comptes, lignes.lignes, controles.lignes)
    if (!couverts.ok) return { ok: false, motif: couverts.motif }
    const debuts = controles.lignes.filter((c) => c.coherent && c.periode_debut !== null && c.periode_fin !== null)
      .map((c) => c.periode_debut as string).sort()
    // `comptesCouverts` rend les comptes lus dans leur ordre : le nom se reprend au même rang, dès deux comptes seulement.
    const noms = comptes.etat === 'lus' && comptes.comptes.length > 1 ? comptes.comptes.map((c) => c.libelle) : []
    const parCompte = comptesDeLaProjection(couverts.comptes.map((c, i) => ({ ...c, nom: noms[i] ?? null })))
    return { ok: true, recu: moisRecusDuReleve(couverts.comptes), premierJourControle: debuts[0] ?? null, parCompte }
  } catch (erreur) {
    return { ok: false, motif: messageErreur(erreur, 'la lecture des relevés contrôlés a échoué') }
  }
}
